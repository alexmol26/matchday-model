// The free weekly email.
//   POST {email, adult, company}  signs up. Sends a confirm link (double opt-in), so nobody can sign up someone else.
//   GET  ?c=<token>               confirms, adds the address to Resend's contacts (and segment NEWSLETTER_SEGMENT_ID if set),
//                                 then sends the visitor back to the site.
// Every address is also kept in the Blobs store "newsletter" (n/<sha256 of email>), so the list is never only in Resend.
// Issues are written and sent from Resend > Broadcasts, which adds the unsubscribe link and handles unsubscribes.
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { json, body, okEmail, sign, verify, origin, mailReady, sendMail, clientIp, env } from '../lib/auth.mjs';
import { bump, ipKey, prep } from '../lib/users.mjs';
const nstore = () => getStore({ name: 'newsletter', consistency: 'strong' });
const nkey = (e) => 'n/' + crypto.createHash('sha256').update(e).digest('hex');
const back = (req, state) => Response.redirect(`${origin(req)}/?news=${state}#newsletter`, 303);

async function addToResend(email) {
  const key = env('RESEND_API_KEY'); if (!key) return false;
  const h = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  try {
    const r = await fetch('https://api.resend.com/contacts', { method: 'POST', headers: h, body: JSON.stringify({ email, unsubscribed: false }) });
    if (!r.ok && r.status !== 409 && r.status !== 422) console.error('contact', r.status, await r.text());
    const seg = env('NEWSLETTER_SEGMENT_ID');
    if (seg) { const s = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(email)}/segments/${encodeURIComponent(seg)}`, { method: 'POST', headers: h }); if (!s.ok) console.error('segment', s.status, await s.text()); }
    return true;
  } catch (e) { console.error('contact', e.message); return false; }
}

export default async (req) => {
  await prep();
  const st = nstore();
  if (req.method === 'GET') {
    const t = verify(new URL(req.url).searchParams.get('c') || '');
    if (!t || t.t !== 'news' || !okEmail(t.e)) return back(req, 'expired');
    const rec = (await st.get(nkey(t.e), { type: 'json' })) || { email: t.e, created: Date.now() };
    if (!rec.confirmed) { rec.confirmed = Date.now(); rec.resend = await addToResend(t.e); await st.setJSON(nkey(t.e), rec); }
    return back(req, 'confirmed');
  }
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  if (b.company) return json({ ok: true, sent: true }); // a hidden field only bots fill in
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email)) return json({ error: 'Please enter a valid email address.' }, 400);
  if (b.adult !== true) return json({ error: 'The weekly email is for adults aged 18 or over only.' }, 400);
  const hour = new Date().toISOString().slice(0, 13);
  if (!(await bump(`news/${hour}/${ipKey(clientIp(req))}`, 5))) return json({ error: 'Too many sign-ups from this connection. Please try again in an hour.' }, 429);
  const old = await st.get(nkey(email), { type: 'json' });
  if (old && old.confirmed) return json({ ok: true, already: true });
  await st.setJSON(nkey(email), { email, created: old?.created || Date.now(), adult: true, confirmed: null, src: String(b.src || 'site').slice(0, 30) });
  if (!mailReady()) return json({ ok: true, sent: false });
  const link = `${origin(req)}/api/newsletter?c=${encodeURIComponent(sign({ t: 'news', e: email, x: Date.now() + 7 * 864e5 }))}`;
  await sendMail({ to: email, subject: 'Confirm your Sixty Forty weekly email',
    text: `Tap this link to confirm and get the free weekly email from Sixty Forty:\n\n${link}\n\nEvery Friday: last week's results (the misses too) and one free prediction for the weekend.\n\nIf you didn't ask for this, ignore this email and you won't hear from us.\n\nSixty Forty. 18+ only. gamblingcare.ie`,
    html: `<p>Tap the button to confirm and get the free weekly email from Sixty Forty.</p><p><a href="${link}" style="display:inline-block;background:#ffd400;color:#111;padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none">Confirm my email</a></p><p>Every Friday: last week's results (the misses too) and one free prediction for the weekend.</p><p>If you didn't ask for this, ignore this email and you won't hear from us.</p><p style="color:#666">Sixty Forty. 18+ only. <a href="https://gamblingcare.ie">gamblingcare.ie</a></p>` });
  return json({ ok: true, sent: true });
};
export const config = { path: '/api/newsletter' };

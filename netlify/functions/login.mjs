// Sign in on another device: POST an email to get a one-time link; the link (GET ?t=) signs this device in.
import { stripe, stripeKey, sign, verify, sessionCookie, tierOf, hasActive, json, origin, okEmail, mailReady } from '../lib/auth.mjs';
const env = (k) => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
export default async (req) => {
  const site = origin(req);
  if (req.method === 'GET') {
    const t = verify(new URL(req.url).searchParams.get('t'));
    if (!t || t.t !== 'login' || !t.c) return Response.redirect(site + '/account.html?link=expired', 302);
    let tr = 'free'; try { tr = await tierOf(t.c); } catch {}
    return new Response(null, { status: 302, headers: { Location: site + '/account.html?signedin=1', 'Set-Cookie': sessionCookie({ c: t.c, e: t.e, t: tr, k: Date.now() }) } });
  }
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!stripeKey() || !mailReady()) return json({ error: 'Email sign-in is not switched on yet.' }, 503);
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email)) return json({ error: 'Please enter a valid email address.' }, 400);
  try {
    const ex = await stripe(`customers?email=${encodeURIComponent(email)}&limit=5`);
    let cust = null; for (const c of ex.data || []) if (await hasActive(c.id)) { cust = c.id; break; }
    if (cust) {
      const link = `${site}/api/login?t=${encodeURIComponent(sign({ t: 'login', c: cust, e: email, x: Date.now() + 30 * 60e3 }))}`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env('MAIL_FROM'), to: email, subject: 'Your Matchday Model sign-in link',
          text: `Open this link within 30 minutes to unlock your membership on this device:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.\n\nMatchday Model. 18+ only. gamblingcare.ie`,
          html: `<p>Open this link within 30 minutes to unlock your membership on this device:</p><p><a href="${link}">Sign in to Matchday Model</a></p><p>If you didn't ask for this, you can ignore this email.</p><p style="color:#666">Matchday Model. 18+ only. <a href="https://gamblingcare.ie">gamblingcare.ie</a></p>` }),
      });
      if (!r.ok) console.error('login mail', r.status, await r.text());
    }
  } catch (e) { console.error('login', e.message); }
  // Same answer either way, so nobody can check who is a member.
  return json({ ok: true });
};
export const config = { path: '/api/login' };

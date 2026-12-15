// Every 3 hours: marks open picks right or wrong from the latest results and pays out tokens.
import { loadSections } from '../lib/sections.mjs';
import { pstore, settle } from '../lib/picks.mjs';
export default async () => {
  const t0 = Date.now(); const secs = await loadSections(); const st = pstore();
  let seen = 0, changed = 0;
  const { blobs } = await st.list({ prefix: 'p/' });
  for (const b of blobs) {
    if (Date.now() - t0 > 22000) break;
    const p = await st.get(b.key, { type: 'json' }); seen++;
    if (p && p.picks.some((x) => x.status === 'open') && settle(p, secs)) { await st.setJSON(b.key, p); changed++; }
  }
  return new Response(`settled ${changed} of ${seen} players`);
};
export const config = { schedule: '50 */3 * * *' };

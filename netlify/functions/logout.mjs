import { clearCookies, json } from '../lib/auth.mjs';
export default async (req) => req.method === 'POST' ? json({ ok: true }, 200, { 'Set-Cookie': clearCookies() }) : json({ error: 'Use POST' }, 405);
export const config = { path: '/api/logout' };

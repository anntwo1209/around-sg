// Limits who can call these functions. Counts are per server instance, so this slows abuse rather than ending it.
const hits = new Map();
const WINDOW = 60e3;

export function guard(req, res, name, limit) {
  const fail = (status, error) => { res.status(status).json({ error }); return false; };
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method not allowed');
  // Browsers say when another website is making the call
  if (req.headers?.['sec-fetch-site'] === 'cross-site') return fail(403, 'Open Around SG to use this');
  const ip = req.headers?.['x-real-ip'] || String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const now = Date.now(), key = `${name}:${ip}`;
  let entry = hits.get(key);
  if (!entry || now >= entry.reset) {
    if (hits.size > 5000) hits.clear();
    hits.set(key, entry = { count: 0, reset: now + WINDOW });
  }
  if (++entry.count > limit) {
    res.setHeader('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
    return fail(429, 'Too many requests. Wait a minute and try again.');
  }
  return true;
}

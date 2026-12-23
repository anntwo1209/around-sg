import { guard } from './_guard.js';
import { onemap } from './_onemap.js';

export default async function handler(req, res) {
  if (!guard(req, res, 'search', 120)) return;
  const q = String(req.query.q || '').trim();
  if (q.length < 3 || q.length > 100) return res.status(400).json({ error: 'Type at least 3 characters' });
  try {
    const d = await onemap(`common/elastic/search?searchVal=${encodeURIComponent(q)}&returnGeom=Y&getAddrDetails=Y&pageNum=1`);
    res.setHeader('Cache-Control', 's-maxage=86400');
    res.json((d.results || []).slice(0, 6).map((p) => ({ name: p.SEARCHVAL, address: p.ADDRESS, lat: Number(p.LATITUDE), lng: Number(p.LONGITUDE) })));
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Search is unavailable right now' });
  }
}

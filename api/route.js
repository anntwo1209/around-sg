import { onemap } from './_onemap.js';

const point = (v) => {
  const [a, b, extra] = String(v || '').split(',').map(Number);
  return extra === undefined && a > 1.1 && a < 1.5 && b > 103.5 && b < 104.2 ? `${a},${b}` : null;
};

export default async function handler(req, res) {
  const start = point(req.query.start), end = point(req.query.end);
  if (!start || !end) return res.status(400).json({ error: 'Choose two places in Singapore' });
  // OneMap wants Singapore time as MM-DD-YYYY and HH:MM:SS
  const t = new Date(Date.now() + 8 * 3600e3).toISOString();
  const date = `${t.slice(5, 7)}-${t.slice(8, 10)}-${t.slice(0, 4)}`;
  try {
    const d = await onemap(`public/routingsvc/route?start=${start}&end=${end}&routeType=pt&date=${date}&time=${encodeURIComponent(t.slice(11, 19))}&mode=TRANSIT&maxWalkDistance=1000&numItineraries=3`);
    const itineraries = (d.plan?.itineraries || []).sort((a, b) => a.transfers - b.transfers || a.duration - b.duration);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ itineraries });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Routes are unavailable right now' });
  }
}

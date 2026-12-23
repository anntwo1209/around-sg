import { guard } from './_guard.js';
import { onemap } from './_onemap.js';

const point = (v) => {
  const [a, b, extra] = String(v || '').split(',').map(Number);
  return extra === undefined && a > 1.1 && a < 1.5 && b > 103.5 && b < 104.2 ? `${a},${b}` : null;
};

export default async function handler(req, res) {
  if (!guard(req, res, 'route', 40)) return;
  const start = point(req.query.start), end = point(req.query.end);
  if (!start || !end) return res.status(400).json({ error: 'Choose two places in Singapore' });
  // OneMap wants Singapore time as MM-DD-YYYY and HH:MM:SS. It gives three routes at most,
  // so ask again a few minutes on to find later departures of the same route.
  const plan = (minutes) => {
    const t = new Date(Date.now() + 8 * 3600e3 + minutes * 60e3).toISOString();
    const date = `${t.slice(5, 7)}-${t.slice(8, 10)}-${t.slice(0, 4)}`;
    return onemap(`public/routingsvc/route?start=${start}&end=${end}&routeType=pt&date=${date}&time=${encodeURIComponent(t.slice(11, 19))}&mode=TRANSIT&maxWalkDistance=1000&numItineraries=3`);
  };
  try {
    const [now, later] = await Promise.allSettled([plan(0), plan(8)]);
    if (now.status === 'rejected') throw now.reason;
    const key = (it) => it.legs.filter((l) => l.mode !== 'WALK').map((l) => `${l.route}:${l.from.stopCode}:${l.to.stopCode}`).join('|');
    const found = new Map();
    for (const it of now.value.plan?.itineraries || []) {
      const same = found.get(key(it));
      if (!same) found.set(key(it), { ...it, later: [] });
      else same.later.push(it.startTime);
    }
    for (const it of later.value?.plan?.itineraries || []) found.get(key(it))?.later.push(it.startTime);
    for (const it of found.values()) it.later = [...new Set(it.later)].filter((t) => t > it.startTime + 60e3).sort().slice(0, 3);
    const itineraries = [...found.values()].sort((a, b) => a.transfers - b.transfers || a.duration - b.duration);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ itineraries });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Routes are unavailable right now' });
  }
}

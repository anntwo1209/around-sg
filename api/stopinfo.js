import { guard } from './_guard.js';
import { busRoutes } from './_busroutes.js';
import '../trip.js';

// ?stop=  first and last bus of each service here
// ?stop=&service=&to=  which call at this stop goes on to `to` (for loop services)
export default async function handler(req, res) {
  if (!guard(req, res, 'stopinfo', 120)) return;
  const stop = String(req.query.stop || ''), to = String(req.query.to || ''), service = String(req.query.service || '');
  if (!/^\d{5}$/.test(stop) || (to && (!/^\d{5}$/.test(to) || !/^[0-9A-Za-z]{1,5}$/.test(service))))
    return res.status(400).json({ error: 'Use a 5-digit bus stop code' });
  try {
    const { byStop, byService } = await busRoutes();
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    if (to) return res.json({ visit: globalThis.Trip.visitFor(byService.get(service) || [], stop, to)?.visit ?? null });
    const services = {};
    for (const no of new Set((byStop.get(stop) || []).map((r) => r.no))) {
      const all = byService.get(no);
      const here = all.filter((r) => r.no === no && r.stop === stop);
      // A route that ends here shows arrival times, so leave it out when another one departs from here
      const departs = here.filter((r) => all.some((x) => x.dir === r.dir && x.seq > r.seq));
      const rows = departs.length ? departs : here;
      services[no] = Object.fromEntries(['wd', 'sat', 'sun'].map((d) => [d, globalThis.Trip.span(rows.map((r) => r[d]))]));
    }
    res.json({ services });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'First and last bus times are unavailable' });
  }
}

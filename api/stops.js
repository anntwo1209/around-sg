import { guard } from './_guard.js';
import { lta } from './_lta.js';

export default async function handler(req, res) {
  if (!guard(req, res, 'stops', 30)) return;
  try {
    const stops = [];
    // LTA sends 500 stops per page. Ask one page at a time, with one retry.
    for (let skip = 0; skip < 20000; skip += 500) {
      const path = `BusStops?$skip=${skip}`;
      const page = await lta(path).catch(() => lta(path));
      for (const s of page.value) stops.push([s.BusStopCode, s.Description, s.RoadName, s.Latitude, s.Longitude]);
      if (page.value.length < 500) break;
    }
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.json(stops);
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Stop list is unavailable right now' });
  }
}

import { lta } from './_lta.js';

export default async function handler(req, res) {
  try {
    const stops = [];
    // LTA sends 500 stops per page
    for (let skip = 0; skip < 20000; skip += 2500) {
      const pages = await Promise.all([0, 500, 1000, 1500, 2000].map((n) => lta(`BusStops?$skip=${skip + n}`)));
      for (const p of pages) for (const s of p.value)
        stops.push([s.BusStopCode, s.Description, s.RoadName, s.Latitude, s.Longitude]);
      if (pages.some((p) => p.value.length < 500)) break;
    }
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.json(stops);
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Stop list is unavailable right now' });
  }
}

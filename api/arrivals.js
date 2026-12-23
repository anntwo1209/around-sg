import { guard } from './_guard.js';
import { lta } from './_lta.js';

const bus = (b) => b?.EstimatedArrival
  ? { time: b.EstimatedArrival, live: Number(b.Monitored) === 1, load: b.Load, type: b.Type, wab: b.Feature === 'WAB', visit: Number(b.VisitNumber) || 1 }
  : null;

export default async function handler(req, res) {
  if (!guard(req, res, 'arrivals', 300)) return;
  const stop = String(req.query.stop || '');
  if (!/^\d{5}$/.test(stop)) return res.status(400).json({ error: 'Use a 5-digit bus stop code' });
  try {
    const data = await lta(`v3/BusArrival?BusStopCode=${stop}`);
    const services = (data.Services || []).map((s) => ({
      no: s.ServiceNo,
      to: s.NextBus?.DestinationCode,
      buses: [s.NextBus, s.NextBus2, s.NextBus3].map(bus).filter(Boolean),
    })).sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));
    res.setHeader('Cache-Control', 's-maxage=15');
    res.json({ fetchedAt: new Date().toISOString(), services });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Bus times are unavailable right now' });
  }
}

import { guard } from './_guard.js';
import { lta } from './_lta.js';
import '../trip.js';

const LINES = { NS: 'NSL', EW: 'EWL', CG: 'CGL', NE: 'NEL', CC: 'CCL', CE: 'CEL', DT: 'DTL', TE: 'TEL', BP: 'BPL', SK: 'SLRT', PG: 'PLRT' };

export default async function handler(req, res) {
  if (!guard(req, res, 'crowd', 120)) return;
  const lines = [...new Set(String(req.query.lines || '').split(',').map(globalThis.Trip.crowdLine))].filter((l) => Object.hasOwn(LINES, l)).slice(0, 6);
  if (!lines.length) return res.status(400).json({ error: 'Name a train line' });
  const results = await Promise.allSettled(lines.map((l) => lta(`PCDRealTime?TrainLine=${LINES[l]}`)));
  if (results.every((r) => r.status === 'rejected')) return res.status(502).json({ error: 'Station crowd levels are unavailable' });
  const levels = {};
  for (const r of results) for (const s of r.value?.value || []) levels[s.Station] = s.CrowdLevel;
  res.setHeader('Cache-Control', 's-maxage=60');
  res.json({ levels });
}

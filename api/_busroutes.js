import { lta } from './_lta.js';

// LTA only hands out the whole bus route table, 500 rows at a time. Keep it for a day.
let cache, loadedAt = 0, loading;
const PAGE = 500, TOGETHER = 4;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function page(skip) {
  for (let attempt = 0; ; attempt++) {
    try { return (await lta(`BusRoutes?$skip=${skip}`)).value; }
    catch (e) { if (attempt === 2) throw e; await wait(500 * (attempt + 1)); }
  }
}

async function download() {
  const byStop = new Map(), byService = new Map();
  for (let skip = 0, done = false; !done && skip < 60000; skip += PAGE * TOGETHER) {
    const pages = await Promise.all(Array.from({ length: TOGETHER }, (_, i) => page(skip + i * PAGE)));
    for (const rows of pages) {
      if (rows.length < PAGE) done = true;
      for (const r of rows) {
        const row = {
          no: r.ServiceNo, dir: r.Direction, seq: r.StopSequence, stop: r.BusStopCode,
          wd: [r.WD_FirstBus, r.WD_LastBus], sat: [r.SAT_FirstBus, r.SAT_LastBus], sun: [r.SUN_FirstBus, r.SUN_LastBus],
        };
        for (const [map, key] of [[byStop, row.stop], [byService, row.no]]) {
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(row);
        }
      }
    }
  }
  if (!byStop.size) throw new Error('LTA returned no bus routes');
  return { byStop, byService };
}

export async function busRoutes() {
  if (cache && Date.now() - loadedAt < 864e5) return cache;
  loading ||= download().then((d) => { cache = d; loadedAt = Date.now(); return d; }).finally(() => { loading = null; });
  return loading;
}

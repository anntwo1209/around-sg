// Serves the Wikimedia Commons system map by Aforl (CC BY-SA 3.0) from our own address
const URL_SVG = 'https://upload.wikimedia.org/wikipedia/commons/6/68/Singapore_MRT_and_LRT_System_Map.svg';

export default async function handler(req, res) {
  try {
    const r = await fetch(URL_SVG, { headers: { 'User-Agent': 'AroundSG/1.0 (https://around-sg.vercel.app)' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Wikimedia returned ${r.status}`);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Cache-Control', 's-maxage=604800, stale-while-revalidate=2592000');
    res.end(await r.text());
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'The map is unavailable right now' });
  }
}

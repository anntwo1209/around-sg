export async function lta(path) {
  const key = process.env.LTA_ACCOUNT_KEY;
  if (!key) throw new Error('LTA_ACCOUNT_KEY is not set');
  const r = await fetch(`https://datamall2.mytransport.sg/ltaodataservice/${path}`, {
    headers: { AccountKey: key, accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`LTA returned ${r.status}`);
  return r.json();
}

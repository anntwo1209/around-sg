const BASE = 'https://www.onemap.gov.sg/api';
let token, expires = 0;

async function getToken() {
  if (token && Date.now() < expires - 60000) return token;
  const { ONEMAP_EMAIL: email, ONEMAP_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('OneMap settings are missing');
  const r = await fetch(`${BASE}/auth/post/getToken`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`OneMap sign-in returned ${r.status}`);
  const d = await r.json();
  token = d.access_token;
  expires = Number(d.expiry_timestamp) * 1000;
  return token;
}

export async function onemap(path) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${BASE}/${path}`, { headers: { Authorization: await getToken() }, signal: AbortSignal.timeout(15000) });
    if (r.status === 401 && attempt === 0) { token = null; continue; }
    if (!r.ok && r.status !== 404) throw new Error(`OneMap returned ${r.status}`);
    return r.json();
  }
}

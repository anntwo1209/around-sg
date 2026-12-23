import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { guard } from '../api/_guard.js';
import crowd from '../api/crowd.js';
import stopinfo from '../api/stopinfo.js';

const reply = () => ({
  code: 200, body: null, headers: {},
  status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; },
  setHeader(k, v) { this.headers[k] = v; },
});
const req = (query = {}, headers = {}) => ({ method: 'GET', query, headers });

test('guard limits each visitor and refuses other websites', () => {
  for (let i = 0; i < 3; i++) assert.equal(guard(req({}, { 'x-real-ip': '1' }), reply(), 't', 3), true);
  const res = reply();
  assert.equal(guard(req({}, { 'x-real-ip': '1' }), res, 't', 3), false);
  assert.equal(res.code, 429);
  assert.equal(guard(req({}, { 'x-real-ip': '2' }), reply(), 't', 3), true);
  const other = reply();
  assert.equal(guard(req({}, { 'sec-fetch-site': 'cross-site' }), other, 't', 3), false);
  assert.equal(other.code, 403);
});

test('crowd asks LTA for the right LRT lines', async () => {
  process.env.LTA_ACCOUNT_KEY = 'test';
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(new URL(url).searchParams.get('TrainLine')); return { ok: true, json: async () => ({ value: [] }) }; };
  await crowd(req({ lines: 'SW,SE,PE' }), reply());
  assert.deepEqual(asked, ['SLRT', 'PLRT']);
});

test('stop info gives first and last bus, and the call to take on a loop', async () => {
  const row = (seq, code, first, last) => ({ ServiceNo: '15', Direction: 1, StopSequence: seq, BusStopCode: code,
    WD_FirstBus: first, WD_LastBus: last, SAT_FirstBus: first, SAT_LastBus: last, SUN_FirstBus: first, SUN_LastBus: last });
  globalThis.fetch = async (url) => ({ ok: true, json: async () => ({ value: String(url).endsWith('skip=0')
    ? [row(1, '11111', '0500', '2300'), row(2, '22222', '0505', '2305'), row(3, '11111', '0600', '2400')] : [] }) });
  const a = reply();
  await stopinfo(req({ stop: '11111' }), a);
  assert.deepEqual(a.body.services['15'].wd, ['05:00', '23:00']);
  const b = reply();
  await stopinfo(req({ stop: '11111', service: '15', to: '22222' }), b);
  assert.equal(b.body.visit, 1);
  const bad = reply();
  await stopinfo(req({ stop: 'abc' }), bad);
  assert.equal(bad.code, 400);
});

test('the app loads no code from other websites, and the map copy has none', () => {
  assert.doesNotMatch(fs.readFileSync('index.html', 'utf8'), /<script[^>]+src="https?:/);
  assert.doesNotMatch(fs.readFileSync('mrt-map.svg', 'utf8'), /<script|foreignObject|\son[a-z]+=|javascript:/i);
});

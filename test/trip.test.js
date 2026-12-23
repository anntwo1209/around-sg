import test from 'node:test';
import assert from 'node:assert/strict';
import '../trip.js';
const { crowdLine, retime, visitFor, span, dayType } = globalThis.Trip;

const NOW = Date.parse('2026-12-23T13:00:00Z');
const at = (min) => NOW + min * 60e3;
const bus = (min, extra) => ({ time: new Date(at(min)).toISOString(), live: true, load: 'SEA', visit: 1, ...extra });
const walk = (start, len) => ({ mode: 'WALK', startTime: at(start), endTime: at(start + len), duration: len * 60 });
const ride = (mode, start, len, stop = '10149') => ({ mode, route: mode === 'BUS' ? '15' : 'TE', from: { stopCode: stop }, to: { stopCode: '06029' }, startTime: at(start), endTime: at(start + len), duration: len * 60 });
const stop = (...buses) => ({ 10149: { services: [{ no: '15', buses }] } });

test('LRT loop names map to the crowd data codes', () => {
  assert.deepEqual(['SW', 'SE', 'PE', 'PW', 'BP', 'TE'].map(crowdLine), ['SK', 'SK', 'PG', 'PG', 'BP', 'TE']);
});

test('a bus that leaves before you arrive is never used', () => {
  const t = retime({ legs: [walk(0, 5), ride('BUS', 6, 10), walk(16, 2)] }, stop(bus(2), bus(4), bus(12), bus(20)), NOW);
  assert.equal(t.legs[1].start, at(12));
  assert.equal(t.legs[1].missed, 2);
  assert.equal(t.legs[1].catchable.length, 2);
  assert.equal(t.start, at(7), 'leave just in time for the bus');
  assert.equal(t.end, at(24));
  assert.equal(t.live, true);
});

test('when every listed bus is too soon, the estimate is not earlier than the last one', () => {
  const t = retime({ legs: [walk(0, 10), ride('BUS', 10, 10)] }, stop(bus(1), bus(5), bus(8)), NOW);
  assert.equal(t.legs[1].bus, null);
  assert.ok(t.legs[1].start >= at(10));
  assert.equal(t.live, false);
});

test('without arrivals the timetable is used', () => {
  const t = retime({ legs: [walk(0, 3), ride('BUS', 5, 10)] }, {}, NOW);
  assert.equal(t.legs[1].known, false);
  assert.equal(t.end, at(15));
});

test('a late bus pushes the following train back', () => {
  const it = { legs: [walk(0, 2), ride('BUS', 3, 10), ride('SUBWAY', 15, 8)] };
  const t = retime(it, stop(bus(9)), NOW);
  assert.equal(t.legs[2].start, at(21), '19 min off the bus plus the planned 2 min wait');
  assert.equal(t.end, at(29));
});

test('loop service: the call that reaches the destination is chosen', () => {
  const rows = ['A', 'B', 'C', 'B', 'D'].map((s, seq) => ({ dir: 1, seq, stop: s }));
  assert.equal(visitFor(rows, 'B', 'C').visit, 1);
  assert.equal(visitFor(rows, 'B', 'D').visit, 2);
  assert.equal(visitFor(rows, 'D', 'A'), null);
  const t = retime({ legs: [ride('BUS', 0, 5)] }, stop(bus(3), bus(9, { visit: 2 })), NOW, { 0: 2 });
  assert.equal(t.legs[0].start, at(9));
});

test('first and last bus allow for times after midnight', () => {
  assert.deepEqual(span([['0530', '2350'], ['0600', '0030'], ['-', '-']]), ['05:30', '00:30']);
  assert.deepEqual(span([['-', '-']]), [null, null]);
});

test('timetable day follows Singapore time, with small hours counted as the day before', () => {
  assert.equal(dayType(Date.parse('2026-12-26T02:00:00+08:00')), 'wd');
  assert.equal(dayType(Date.parse('2026-12-26T12:00:00+08:00')), 'sat');
  assert.equal(dayType(Date.parse('2026-12-27T12:00:00+08:00')), 'sun');
});

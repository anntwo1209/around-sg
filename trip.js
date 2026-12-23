// Trip and timetable rules shared by the app, the server and the tests
((root) => {
  // OneMap names each LRT loop; LTA's crowd data uses one code per town
  const LRT = { SW: 'SK', SE: 'SK', PE: 'PG', PW: 'PG' };
  const crowdLine = (route) => LRT[route] || route;

  // Times for one bus service at a stop, earliest first. A loop can call twice, so a visit can be picked.
  const busesFor = (services, no, visit) => (services || []).filter((s) => s.no === no).flatMap((s) => s.buses)
    .filter((b) => !visit || !b.visit || b.visit === visit)
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));

  // Re-times a planned route from now, using the first bus you can actually reach.
  // Walks and rides keep the planner's length. Train times stay timetable estimates.
  function retime(it, arrivals, now, visits = {}) {
    let t = now, before = 0, start = null;
    const legs = it.legs.map((l, i) => {
      const length = l.duration * 1000;
      if (l.mode === 'WALK') {
        const leg = { start: t, end: t + length };
        t = leg.end;
        if (start === null) before += length;
        return leg;
      }
      const leg = { live: false, bus: null, catchable: [], missed: 0, known: false };
      let board = Math.max(t, l.startTime);
      if (l.mode === 'BUS') {
        const data = arrivals[l.from.stopCode];
        if (data) {
          leg.known = true;
          const all = busesFor(data.services, l.route, visits[i]);
          leg.catchable = all.filter((b) => Date.parse(b.time) >= t);
          leg.missed = all.length - leg.catchable.length;
          if (leg.catchable.length) {
            leg.bus = leg.catchable[0];
            board = Date.parse(leg.bus.time);
            leg.live = leg.bus.live;
          } else if (all.length) board = Math.max(board, Date.parse(all.at(-1).time));
        }
      } else if (t > l.startTime) {
        // The planned train has gone: allow the planned wait, between 2 and 7 minutes
        const planned = l.startTime - (it.legs[i - 1]?.endTime ?? l.startTime);
        board = t + Math.min(Math.max(planned, 120e3), 420e3);
      }
      if (start === null) start = board - before;
      t = board + length;
      return Object.assign(leg, { start: board, end: t });
    });
    // Time the first walk so that you leave just in time
    const shift = start === null ? 0 : start - now;
    for (let i = 0; i < legs.length && it.legs[i].mode === 'WALK'; i++) { legs[i].start += shift; legs[i].end += shift; }
    return { start: start ?? now, end: t, legs, live: legs.some((l) => l.live) };
  }

  // Which call at `from` leads to `to`. rows: [{dir, seq, stop}] for one service.
  function visitFor(rows, from, to) {
    let best = null;
    for (const dir of new Set(rows.map((r) => r.dir))) {
      const path = rows.filter((r) => r.dir === dir).sort((a, b) => a.seq - b.seq).map((r) => r.stop);
      let visit = 0;
      path.forEach((stop, i) => {
        if (stop !== from) return;
        visit++;
        const j = path.indexOf(to, i + 1);
        if (j > i && (!best || j - i < best.stops)) best = { visit, dir, stops: j - i };
      });
    }
    return best;
  }

  // Minutes after the start of the service day; buses after midnight belong to the day before
  const serviceMinutes = (s) => {
    if (!/^\d{4}$/.test(s || '')) return null;
    const h = Number(s.slice(0, 2)), m = Number(s.slice(2));
    return (h < 3 ? h + 24 : h) * 60 + m;
  };
  // Earliest first bus and latest last bus from [first, last] pairs of 'HHMM' strings
  function span(pairs) {
    const pick = (i, better) => pairs.map((p) => p[i]).filter((s) => serviceMinutes(s) !== null)
      .reduce((a, b) => (a === null || better(serviceMinutes(b), serviceMinutes(a)) ? b : a), null);
    const show = (s) => (s ? `${s.slice(0, 2) === '24' ? '00' : s.slice(0, 2)}:${s.slice(2)}` : null);
    return [show(pick(0, (a, b) => a < b)), show(pick(1, (a, b) => a > b))];
  }
  // Which of LTA's three timetables applies now, in Singapore time
  const dayType = (now) => {
    const day = new Date(now + 5 * 3600e3).getUTCDay(); // UTC+8, less 3 hours for after-midnight buses
    return day === 0 ? 'sun' : day === 6 ? 'sat' : 'wd';
  };

  root.Trip = { crowdLine, busesFor, retime, visitFor, span, dayType };
})(globalThis);

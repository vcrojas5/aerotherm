// Browser keyboard pilot for the browser tests (and manual play-testing).
// Injected into the page; it plays like a person at a keyboard: every
// `react` seconds it looks at the game and presses or releases keys, as
// real KeyboardEvents on window, so the game's own input code handles
// them. The Node twin is test/support/kbpilot.js.
window.__kb = (() => {
  const A = window.__aerotherm;
  const held = new Set();
  const press = (c, on) => {
    if (on && !held.has(c)) { held.add(c); window.dispatchEvent(new KeyboardEvent("keydown", { code: c })); }
    if (!on && held.has(c)) { held.delete(c); window.dispatchEvent(new KeyboardEvent("keyup", { code: c })); }
  };
  const releaseAll = () => { for (const c of [...held]) press(c, false); };

  // What the player is heading for, read off the HUD's objective.
  function objective(s, opts) {
    const p = s.player.flight.pos;
    const racer = s.playerRacer;
    // a pickup or drop-off pad (a gate course: the pickup first, the drop-off after the gates)
    const ob = s.objective ? s.objective(racer) : null;
    if (ob?.kind === "stop") {
      const st = ob.stop;
      return { kind: "pad", x: st.x, z: st.z, roof: st.roof, cruise: s.world.gates.length && !s.world.course.courier ? st.roof + 8 : 32, land: opts.landOnPads ?? true, padR: 3 };
    }
    const g = s.world.gates[racer.nextGate];
    if (g) {
      let ring = g.rings[0];
      if (g.quiz !== undefined) ring = g.rings[opts.answer(s.questions[g.quiz], g)];
      return { kind: "ring", x: ring.x, y: ring.y, z: ring.z, n: g.normal, side: g.side, g };
    }
    const f = s.world.finish;
    return { kind: "pad", x: f.x, z: f.z, roof: f.roof, cruise: Math.max(f.roof + 8, s.tasks ? 32 : f.roof + 8), land: true, padR: 4.5 };
  }

  let bumpsSeen = 0, backUntil = 0, lastSession = null;
  function decide(s, opts) {
    if (s !== lastSession) { lastSession = s; bumpsSeen = 0; backUntil = 0; } // a new flight starts clean
    const f = s.player.flight;
    const p = f.pos, v = f.vel;
    const o = objective(s, opts);
    // opts.corners: a quiz gate's rings stand side by side in a square;
    // fly down the middle of the street until the square, then pick the ring
    if (opts.corners && o.kind === "ring" && o.g.quiz !== undefined && (p.x - o.g.center.x) * o.n.x + (p.z - o.g.center.z) * o.n.z < -60) { o.x = o.g.center.x; o.z = o.g.center.z; }
    let tx = o.x, tz = o.z;
    // rings: line up on the approach axis, then fly through
    if (o.kind === "ring") {
      const along = (p.x - o.x) * o.n.x + (p.z - o.z) * o.n.z; // < 0 before the ring
      const lead = Math.min(25, Math.max(4, -along * 0.5));
      if (along < 0) { tx = o.x + o.n.x * 10; tz = o.z + o.n.z * 10; if (-along > 30) { tx = o.x - o.n.x * lead + o.n.x * 10; tz = o.z - o.n.z * lead + o.n.z * 10; } }
      else { tx = o.x - o.n.x * 40; tz = o.z - o.n.z * 40; } // overshot: come back round
      // opts.corners: line up with the street first (aim at the gate's own line)
      if (opts.corners && along < 0) {
        const lat = (p.x - o.x) * o.side.x + (p.z - o.z) * o.side.z;
        if (Math.abs(lat) > 2.5) { const a2 = Math.abs(lat) > 6 ? along : Math.min(along + 12, 10); tx = o.x + o.n.x * a2; tz = o.z + o.n.z * a2; }
      }
    }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    // In wind (flight.js F8) the drone drifts while the stick is deflected:
    // crab into it by the wind-correction angle, as src/sim/autopilot.js does
    let crab = 0;
    const wn = s.wind ? s.player.windNow : null, windy = !!wn && (wn.x !== 0 || wn.z !== 0);
    if (windy) { const b = Math.atan2(-dx, -dz), wc = wn.x * Math.cos(b) - wn.z * Math.sin(b); crab = Math.asin(Math.max(-0.9, Math.min(0.9, wc / 16))); }
    const want = Math.atan2(-dx, -dz) + crab;
    let e = want - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
    const deg = (e * 180) / Math.PI;
    const tol = opts.yawTol;
    press("KeyQ", deg > tol); press("KeyE", deg < -tol);
    const sp = Math.hypot(v.x, v.z);
    // body-frame velocity
    const sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
    const vFwd = -sin * v.x - cos * v.z;
    const right = crab ? Math.cos(f.yaw - crab) * dx - Math.sin(f.yaw - crab) * dz : cos * dx - sin * dz;
    let fwd = 0, side = 0, vert = 0;
    if (o.kind === "ring") {
      fwd = Math.abs(deg) < 40 ? 1 : 0;
      const dist = Math.hypot(o.x - p.x, o.z - p.z);
      if (dist < 90 && Math.abs(right) > 2.5) side = Math.sign(right);
      const dy = o.y - p.y;
      vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0;
      // A pacing player taps Space: climbs only as fast as needed to arrive level.
      // opts.corners: brake before a sharp turn at the next gate (to opts.corners m/s)
      if (opts.corners) {
        const ng = s.world.gates[s.playerRacer.nextGate + 1];
        const nx = ng ? ng.center.x : s.world.finish.x, nz = ng ? ng.center.z : s.world.finish.z;
        const ax = o.x - p.x, az = o.z - p.z, bx = nx - o.x, bz = nz - o.z;
        let cosT = (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);
        // in wind the drone is off the street's line: judge the corner by the streets too (last gate -> this -> next)
        if (windy) { const pg = s.world.gates[s.playerRacer.nextGate - 1]?.center; if (pg) { const cx = o.g.center.x - pg.x, cz = o.g.center.z - pg.z; cosT = Math.min(cosT, (cx * bx + cz * bz) / ((Math.hypot(cx, cz) * Math.hypot(bx, bz)) || 1)); } }
        if (cosT < 0.6 && dist < 10 + sp * 1.6) fwd = sp > opts.corners ? -1 : sp < opts.corners - 2 ? fwd : 0;
      }
      if (opts.pace && vert > 0 && dist > 60) {
        const need = dy / Math.max(1, (dist - 30) / Math.max(6, sp));
        vert = v.y < need ? 1 : 0;
      }
      // in wind: ease off when a tailwind would carry it in too high; lift off a roof it was blown onto
      if (windy && dy < -3 && dist / Math.max(1, sp) < -dy / 4.5) fwd = Math.min(fwd, 0);
      if (!f.airborne && s.player.status !== "parked") vert = 1;
    } else {
      const stop = sp * 1.0 + (sp * sp) / 9;
      if (d > Math.max(2, stop + 1.5) && Math.abs(deg) < 30) fwd = 1;
      else if (vFwd > 0.6 && d < stop + 1) fwd = -1;
      if (d < 25 && Math.abs(right) > 1.5) side = Math.sign(right);
      const over = d < (o.padR ?? 3) && sp < 1.6;
      let wantY = o.cruise;
      if (over) wantY = o.land ? o.roof - 5 : o.roof + 5;
      else if (d < 12) wantY = o.roof + 6;
      // climb out first before transiting when low (rooftops)
      if (p.y < o.cruise - 6 && d > (opts.climbOnTheWay ? 0 : 30) && !(opts.climbOnTheWay && d > 45)) fwd = Math.min(fwd, 0);
      const dy = wantY - p.y;
      vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0;
      if (over && !o.land && Math.abs(dy) < 2) vert = 0;
    }
    // opts.corners: after a bump, back off the wall for a moment
    if (opts.corners && s.player.bumps > bumpsSeen) { bumpsSeen = s.player.bumps; backUntil = s.time + 0.8; }
    if (opts.corners && s.time < backUntil) fwd = -1;
    press("KeyW", fwd > 0); press("KeyS", fwd < 0);
    press("KeyD", side > 0); press("KeyA", side < 0);
    press("Space", vert > 0); press("ShiftLeft", vert < 0);
  }

  // Fly for up to `seconds` of game time (or until the mission ends).
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  function fly(seconds, opts = {}) {
    opts = { react: 0.15, yawTol: 5, landOnPads: true, answer: (q) => q.answer, ...opts };
    if (opts.seed) seed = opts.seed;
    const s = A.game.session;
    let t = 0;
    while (t < seconds && !s.done && A.game.state === "play") {
      decide(s, opts);
      const step = opts.react * (0.8 + rnd() * 0.4);
      A.advance(step); t += step;
    }
    releaseAll();
    return t;
  }
  return { fly, releaseAll, held, press };
})();

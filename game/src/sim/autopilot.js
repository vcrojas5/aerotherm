// ============================================================
// The keyboard autopilot: flies a level the way a person at a keyboard
// does. It holds or releases the same keys a player would (forward/back,
// slide, turn, climb/descend: each fully on or off), turns them into
// stick values with the same 0.18 s ramp as src/ui/input.js, and
// re-decides every `react` seconds (human reaction time).
//
// The playability tests (test/playability.test.js, through
// test/support/kbpilot.js) calibrate every level with it, and the level
// setup's test flight (src/sim/trial.js) uses it to fly the player's
// chosen fans and heat sink before the real flight. It only produces
// stick inputs; the physics is the same Session every flight uses.
// ============================================================
import { Session, DT } from "./session.js";
import { diveFly } from "./divePilot.js";

// full stick deflection in 0.18 s, as src/ui/input.js RAMP (a test checks they agree)
export const KEY_RAMP = 1 / 0.18;

// Fly `mission` to the end. Returns the finished session and its result.
export function autoFly(mission, opts = {}) {
  // the water level has its own jobs (dive, cave, breach): its own pilot
  if (mission.aquatic) return diveFly(mission, opts);
  opts = { react: 0.15, yawTol: 5, answer: (q) => q.answer, pace: false, pauses: 0, wait: 0, seed: 1, ...opts };
  let seed = opts.seed; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const s = new Session(mission, { strategy: opts.strategy ?? mission.defaultStrategy, design: opts.design ?? null });
  const keys = { fwd: 0, side: 0, yaw: 0, vert: 0 };
  const stick = { forward: 0, right: 0, yaw: 0, climb: 0 };
  const paused = new Set();
  const misses = [];
  let next = 0, pauseUntil = 0, switched = false;
  while (!s.done) {
    // a player who switches the fans once, when the ESCs reach `esc` °C or
    // at `t` seconds of mission time (opts.switchAt = { esc | t, strategy })
    const sw = opts.switchAt;
    if (sw && !switched && (s.player.temps[1] >= (sw.esc ?? Infinity) || s.time >= (sw.t ?? Infinity))) { s.player.setStrategy(sw.strategy); switched = true; }
    if (s.time >= next) {
      next = s.time + opts.react * (0.8 + rnd() * 0.4);
      const f = s.player.flight, p = f.pos, v = f.vel;
      const racer = s.playerRacer;
      let o;
      const ob = s.objective(racer);
      if (ob.kind === "stop") { const st = ob.stop; o = { kind: "pad", x: st.x, z: st.z, roof: st.roof, cruise: s.world.gates.length && !s.world.course.courier ? st.roof + 8 : 32, land: opts.land ?? true, padR: 3 }; }
      else if (s.world.gates[racer.nextGate]) { const g = s.world.gates[racer.nextGate]; let ring = g.rings[0]; if (g.quiz !== undefined) ring = g.rings[opts.answer(s.questions[g.quiz], g)]; o = { kind: "ring", x: ring.x, y: ring.y, z: ring.z, n: g.normal, g };
        if (opts.pauses && g.quiz !== undefined && !paused.has(g.index) && paused.size < opts.pauses && Math.hypot(g.center.x - p.x, g.center.z - p.z) < 200) { paused.add(g.index); pauseUntil = s.time + 8; } }
      else { const fi = s.world.finish; o = { kind: "pad", x: fi.x, z: fi.z, roof: fi.roof, cruise: Math.max(fi.roof + 8, s.tasks ? 32 : fi.roof + 8), land: true, padR: 4.5 }; }
      // opts.corners: a quiz gate's rings stand side by side in a square;
      // fly down the middle of the street until the square opens, then pick the ring
      if (opts.corners && o.kind === "ring" && o.g.quiz !== undefined && (p.x - o.g.center.x) * o.n.x + (p.z - o.g.center.z) * o.n.z < -(s.mission.route.quizPlaza ? s.mission.route.quizPlaza.before + 15 : 60)) { o.x = o.g.center.x; o.z = o.g.center.z; }
      let tx = o.x, tz = o.z;
      if (o.kind === "ring") { const along = (p.x - o.x) * o.n.x + (p.z - o.z) * o.n.z; const lead = Math.min(25, Math.max(4, -along * 0.5));
        if (along < 0) { tx = o.x + o.n.x * 10; tz = o.z + o.n.z * 10; if (-along > 30) { tx = o.x - o.n.x * lead + o.n.x * 10; tz = o.z - o.n.z * lead + o.n.z * 10; } } else { tx = o.x - o.n.x * 40; tz = o.z - o.n.z * 40; }
        // opts.corners: line up with the street first (aim at the gate's own line, just ahead)
        if (opts.corners && along < 0) { const sd = o.g.side, lat = (p.x - o.x) * sd.x + (p.z - o.z) * sd.z; if (Math.abs(lat) > 2.5) { const a2 = Math.abs(lat) > 6 ? along : Math.min(along + 12, 10); tx = o.x + o.n.x * a2; tz = o.z + o.n.z * a2; } } }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      // In wind (flight.js F8) a deflected stick flies the air, so the drone
      // drifts downwind. Like a pilot who sees the drift (the windsocks, the
      // HUD's wind arrow), it crabs: it points the nose upwind of the target
      // by the wind-correction angle asin(crosswind / airspeed), so the
      // ground track runs at the target. Calm maps (no s.wind): crab = 0, and
      // every number below is what it always was.
      let crab = 0;
      const wn = s.wind ? s.player.windNow : null, windy = !!wn && (wn.x !== 0 || wn.z !== 0);
      if (windy) { const b = Math.atan2(-dx, -dz), wc = wn.x * Math.cos(b) - wn.z * Math.sin(b); crab = Math.asin(Math.max(-0.9, Math.min(0.9, wc / 16))); }
      let e = Math.atan2(-dx, -dz) + crab - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const deg = (e * 180) / Math.PI;
      keys.yaw = deg > opts.yawTol ? 1 : deg < -opts.yawTol ? -1 : 0;
      // (sideways error measured across the track, not across the crabbed nose)
      const sp = Math.hypot(v.x, v.z), sin = Math.sin(f.yaw), cos = Math.cos(f.yaw); const vFwd = -sin * v.x - cos * v.z;
      const right = crab ? Math.cos(f.yaw - crab) * dx - Math.sin(f.yaw - crab) * dz : cos * dx - sin * dz;
      let fwd = 0, side = 0, vert = 0;
      if (o.kind === "ring") { fwd = Math.abs(deg) < 40 ? 1 : 0; const dist = Math.hypot(o.x - p.x, o.z - p.z); if (dist < 90 && Math.abs(right) > 2.5) side = Math.sign(right); const dy = o.y - p.y; vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0;
        // opts.corners: brake before a sharp turn at the next gate, like a
        // player in a street canyon (tap back until slow, then carry on)
        if (opts.corners) { const ng = s.world.gates[racer.nextGate + 1]; const nx = ng ? ng.center.x : s.world.finish.x, nz = ng ? ng.center.z : s.world.finish.z;
          const ax = o.x - p.x, az = o.z - p.z, bx = nx - o.x, bz = nz - o.z; let cosT = (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);
          // in wind the drone is off the street's line: judge the corner by the streets too (last gate -> this -> next)
          if (windy) { const pg = s.world.gates[racer.nextGate - 1]?.center; if (pg) { const cx = o.g.center.x - pg.x, cz = o.g.center.z - pg.z; cosT = Math.min(cosT, (cx * bx + cz * bz) / ((Math.hypot(cx, cz) * Math.hypot(bx, bz)) || 1)); } }
          if (cosT < 0.6 && dist < 10 + sp * 1.6) fwd = sp > opts.corners ? -1 : sp < opts.corners - 2 ? fwd : 0; }
        if (opts.pace && vert > 0 && dist > 60) { const need = dy / Math.max(1, (dist - 30) / Math.max(6, sp)); vert = v.y < need ? 1 : 0; }
        // in wind, a tailwind carries it to the gate faster than it can sink
        // (5 m/s): like a player who sees it will arrive too high, ease off
        if (windy && dy < -3 && dist / Math.max(1, sp) < -dy / 4.5) fwd = Math.min(fwd, 0);
        // landed with a gate next: lift off first (a landed drone can't fly
        // down to a lower ring). This is how the pilot leaves a pickup pad
        // that is higher than the first gate (New York's statue deck, the
        // Sphinx's head), and it also frees a drone blown onto a roof.
        if (!f.airborne && s.player.status !== "parked") vert = 1; }
      else { const stop = sp + (sp * sp) / 9; if (d > Math.max(2, stop + 1.5) && Math.abs(deg) < 30) fwd = 1; else if (vFwd > 0.6 && d < stop + 1) fwd = -1; if (d < 25 && Math.abs(right) > 1.5) side = Math.sign(right);
        const over = d < o.padR && sp < 1.6; let wantY = o.cruise; if (over) wantY = o.land ? o.roof - 5 : o.roof + 5; else if (d < 12) wantY = o.roof + 6;
        // opts.loiter: a pilot who hovers over each pad for that many seconds before letting down
        if (opts.loiter && over) { const k = `${o.x},${o.z}`; keys.loit ??= {}; keys.loit[k] ??= s.time; if (s.time - keys.loit[k] < opts.loiter) wantY = p.y; } if (p.y < o.cruise - 6 && d > (opts.climbOnTheWay ? 0 : 30) && !(opts.climbOnTheWay && d > 45)) fwd = Math.min(fwd, 0);
        const dy = wantY - p.y; vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0; if (over && !o.land && Math.abs(dy) < 2) vert = 0; }
      // boost: "always", "straights" (only when lined up and far from the target), or off
      const far = Math.hypot(o.x - p.x, o.z - p.z) > (opts.boostFar ?? 120);
      keys.boost = opts.boost === "always" ? fwd > 0 : opts.boost === "straights" ? fwd > 0 && Math.abs(deg) < 8 && far : false;
      Object.assign(keys, { fwd, side, vert });
      // opts.corners: after a bump, back off the wall for a moment
      if (opts.corners && s.player.bumps > (keys.bumpsSeen ?? 0)) { keys.bumpsSeen = s.player.bumps; keys.backUntil = s.time + 0.8; }
      if (opts.corners && s.time < (keys.backUntil ?? 0)) keys.fwd = -1;
      if (s.time < pauseUntil || s.time < opts.wait) Object.assign(keys, { fwd: 0, side: 0, vert: 0, yaw: 0 });
    }
    for (const [axis, k] of [["forward", "fwd"], ["right", "side"], ["yaw", "yaw"], ["climb", "vert"]]) { const want = keys[k], st = KEY_RAMP * DT; stick[axis] = Math.abs(want - stick[axis]) <= st ? want : stick[axis] + Math.sign(want - stick[axis]) * st; }
    const gBefore = s.world.gates[s.playerRacer.nextGate];
    const pb = { ...s.player.flight.pos };
    s.step({ ...stick, boost: !!keys.boost });
    if (gBefore && s.world.gates[s.playerRacer.nextGate] === gBefore) {
      const pa = s.player.flight.pos, n = gBefore.normal;
      const da = (pb.x - gBefore.center.x) * n.x + (pb.z - gBefore.center.z) * n.z, db = (pa.x - gBefore.center.x) * n.x + (pa.z - gBefore.center.z) * n.z;
      if (da < 0 && db >= 0) misses.push({ gate: gBefore.index, t: s.time });
    }
    if (s.time > 900) break;
  }
  s.result.misses = misses;
  return { session: s, result: s.result };
}

// The result only (the playability tests' interface).
export const kbRun = (mission, opts = {}) => autoFly(mission, opts).result;

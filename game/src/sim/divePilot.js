// ============================================================
// The keyboard test pilot for the water level (sim/autopilot.js hands
// the level to it). Like that pilot it only holds or releases keys
// (W/S, A/D, Q/E, Space/Shift each fully on or off, ramped like
// src/ui/input.js), re-decides every `react` seconds, and presses B for
// the ballast the way a player would. It flies the level's jobs in order:
//   dive     cruise to the marker, come down slowly (a soft entry), go under
//   gates    swim through the answer ring of each quiz gate
//   pod      follow the cave's line through the squeeze to the pocket's
//            pool, breach into its air, land on the ledge by the diver
//   out      over the pool and down into it, flood, along the sea door's
//            line, blow, climb held: the breach
//   land     fly to the boat and land on its deck
// Options (as autoFly): react, yawTol, seed, answer(q), plus
//   loiter   seconds to hover in the hot air before heading out
//   cruise   air cruise height (m)
//   blowFirst  blow the tank on the way up the shaft (B) if it was flooded
// `rate`: the playback rate this step is played at (sim/warp.js; set by
// the caller each step). A player reacts and ramps the keys on the wall
// clock, so at FF_RATE the pilot re-decides FF_RATE times fewer times per
// second of sim time, its keys ramp FF_RATE times slower in sim time, and
// its yaw is scaled as a player's is (warp.js fastStick).
// ============================================================

import { Session, DT, lineLength, pointOnLine } from "./session.js";
import { polylineDist3 } from "./sea.js";
import { propDepth } from "../physics/swim.js";
import { fastForwardState, fastStick, FF_RATE } from "./warp.js";

const KEY_RAMP = 1 / 0.18;   // as autopilot.js and src/ui/input.js

// The pilot itself: call input(session) once per physics step; it
// returns the stick (and presses B through the drone, as the key does).
// The browser's play-test hook flies the same pilot (src/main.js).
export class DivePilot {
  constructor(opts = {}) {
    this.opts = { react: 0.15, yawTol: 5, answer: (q) => q.answer, seed: 1, loiter: 0, cruise: 16, ...opts };
    this.seed = this.opts.seed;
    this.keys = { fwd: 0, side: 0, yaw: 0, vert: 0 };
    this.stick = { forward: 0, right: 0, yaw: 0, climb: 0 };
    this.next = 0; this.loiterUntil = null; this.easing = false; this.rate = 1;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  input(s) {
    const opts = this.opts, keys = this.keys, stick = this.stick, mission = s.mission;
    const Z = mission.dive, line = Z.line, door = Z.door, D = s.player;
    const pointAt = (u, L = line) => pointOnLine(L, u);
    const sOf = (tag, L = line) => lineLength(L.slice(0, L.findIndex((p) => p.tag === tag) + 1));
    let breach = false, sink = false;
    if (s.time >= this.next) {
      this.next = s.time + opts.react * this.rate * (0.8 + this.rnd() * 0.4);
      const f = D.flight, p = f.pos, v = f.vel, racer = s.playerRacer, ob = s.objective(racer);
      const water = D.mode === "water";
      let tgt, mode;            // mode: "air" (cruise and land), "swim"
      if (ob.kind === "stop" && ob.task.kind === "dive") { tgt = { x: ob.stop.x, y: 0, z: ob.stop.z }; mode = water ? "swim" : "dive"; }
      else if (ob.kind === "gate") {
        const g = ob.gate;
        const ring = g.quiz !== undefined ? g.rings[opts.answer(s.questions[g.quiz], g)] : g.rings[0];
        const along = (p.x - ring.x) * g.normal.x + (p.z - ring.z) * g.normal.z;
        // line up behind the ring, then through it
        const lead = along < -6 ? Math.min(12, -along * 0.5) : -6;
        tgt = { x: ring.x - g.normal.x * lead, y: ring.y, z: ring.z - g.normal.z * lead };
        mode = water ? "swim" : "dive";
      } else if (ob.kind === "stop" && ob.task.kind === "pod") {
        if (water) {
          // into the cave: along its line, 7 m ahead of where the drone is on it (slower in the
          // squeeze: 4 m); at the pool, straight up through the surface (the climb held)
          const q = polylineDist3(p.x, p.y, p.z, line), sq = Z.squeeze, pool = sOf("pool");
          // (with 4 m of hysteresis: a slow drone drifting back over the line where the careful
          // squeeze mode starts would otherwise flip between the two modes for a minute)
          const inSqueeze = q.s > sq.s0 - (this.squeezing ? 16 : 12) && q.s < sq.s1 + 2;
          if (q.d > 14) tgt = pointAt(0);                                 // not in it yet: to the approach point
          else tgt = pointAt(Math.min(lineLength(line), q.s + (inSqueeze ? 3 : 7)));
          if (q.d < 6 && q.s > pool - 2) { const e = line[line.length - 1]; tgt = { x: e.x, y: 3, z: e.z }; breach = "pocket"; }
          this.squeezing = inSqueeze;
          // (in it: the line's own height where the drone is, and how far off the line it is)
          this.onLine = inSqueeze ? { off: q.d, c: pointAt(q.s) } : null;
          mode = "swim";
        } else {
          // in the pocket: to the ledge beside the diver, land there and keep still
          const seat = Z.seat;
          tgt = { x: seat.x - 1.8, y: seat.y, z: seat.z + 1.6 };
          mode = "cave";
        }
      } else {
        const inPocket = !water && !!s.world.sea.desc.airPocket?.(p);
        const qd = polylineDist3(p.x, p.y, p.z, door), Ld = lineLength(door);
        if (inPocket) {
          // the pod handed over: over the pool, then down into it (the motors stop above the water)
          const e = line[line.length - 1]; tgt = { x: e.x, y: -1, z: e.z }; mode = "cave"; sink = true;
        } else if (water) {
          // out by the sea door: under from the pool, along the door's line, then up: the breach
          if (qd.s < 2.5 && p.y > -2.4) { tgt = pointAt(4, door); sink = true; }
          else tgt = pointAt(Math.min(Ld, qd.s + 6), door);
          if (qd.s > Ld - 2) { const e = door[door.length - 1]; tgt = { x: e.x, y: 3, z: e.z }; breach = true; }
          mode = "swim";
        } else { const fi = s.world.finish; tgt = { x: fi.x, y: fi.roof, z: fi.z }; mode = "land"; }
      }

      const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz);
      let e = Math.atan2(-dx, -dz) - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const deg = (e * 180) / Math.PI;
      const sin = Math.sin(f.yaw), cos = Math.cos(f.yaw), right = cos * dx - sin * dz, vFwd = -sin * v.x - cos * v.z;
      const sp = Math.hypot(v.x, v.z);
      let fwd = 0, side = 0, vert = 0, yaw = deg > opts.yawTol ? 1 : deg < -opts.yawTol ? -1 : 0;
      if (mode === "swim") {
        const dy = tgt.y - p.y;
        // straight up the shaft: no turning needed once over the hole
        if (d < 1.5) yaw = 0;
        const stop = sp * 1.2 + 0.5;
        fwd = Math.abs(deg) < 35 && d > stop ? 1 : vFwd > 0.4 && d < stop ? -1 : 0;
        // in the squeeze: careful, held on the line (its height where the drone
        // is, and sideways onto it) before going on, at walking pace
        const tol = this.squeezing ? 0.3 : 0.8;
        if ((d < 6 || this.squeezing) && Math.abs(right) > tol) side = Math.sign(right);
        vert = dy > tol ? 1 : dy < -tol ? -1 : 0;
        if (this.squeezing && this.onLine) {
          const L = this.onLine, ey = L.c.y - p.y, cx = L.c.x - p.x, cz = L.c.z - p.z, cr = cos * cx - sin * cz;
          // (a key held only while the drone isn't already heading there at 0.5 m/s: as a
          // player taps it; held regardless, the slower drive overshoots the band both ways)
          vert = ey > 0.25 ? (v.y < 0.5 ? 1 : 0) : ey < -0.25 ? (v.y > -0.5 ? -1 : 0) : 0;
          if (L.off > 0.6) { fwd = Math.min(fwd, 0); side = Math.abs(cr) > 0.25 ? Math.sign(cr) : 0; }
          if (sp > 1.5) fwd = Math.min(fwd, 0);
        }
        // like a player who reads "Motors hot · ease off": under 6 °C from the
        // limit, let go of W until 10 °C under (opts.ease false: never)
        const mm = D.margins().find((m) => m.label === "Motor").margin;
        if (opts.ease !== false) { if (mm < 6) this.easing = true; else if (mm > 10) this.easing = false; if (this.easing) fwd = Math.min(fwd, 0); }
        if (breach) vert = d < 3 ? 1 : vert;                              // the breach: climb held
        if (sink && dy < 0.8) vert = -1;
        // floating at the surface with the props clear: flood the tank to go under
        if (water && propDepth(p.y, 0) < 0.19 && Math.abs(v.y) < 0.25 && D.ballast !== "flood" && !breach) D.setBallast("flood");
        // flooded on the way up to a breach: blow it (a lighter drone in the air:
        // in the pocket it hovers cooler, and lands)
        if (breach && D.ballast === "flood") D.setBallast("blow");
      } else if (mode === "dive") {
        // cruise, then over the marker come down; under 8 m slow the sink to under 1 m/s (a soft entry)
        const over = d < 6;
        const alt = p.y;
        if (!f.airborne && D.status === "parked") vert = 1;
        if (opts.loiter && this.loiterUntil === null && alt > opts.cruise - 2) this.loiterUntil = s.time + opts.loiter;
        const loitering = this.loiterUntil !== null && s.time < this.loiterUntil;
        const brake = sp + (sp * sp) / 9;
        if (!over && !loitering) { fwd = Math.abs(deg) < 30 && d > brake + 1.5 ? 1 : vFwd > 0.6 && d < brake + 1 ? -1 : 0; if (d < 25 && Math.abs(right) > 1.5) side = Math.sign(right); }
        if (loitering) yaw = 0;
        if (over && sp < 2) vert = alt > 8 ? -1 : v.y < -0.9 ? 0 : -1;
        else { const dy = opts.cruise - alt; vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0; if (alt < opts.cruise - 6 && !over) fwd = Math.min(fwd, 0); }
      } else if (mode === "cave") {
        // in the air pocket: low over the ledge and the pool (its dome is 5.6 m up), then down
        const over = d < 1.2 && sp < 1.0, brake = sp + (sp * sp) / 6;
        fwd = Math.abs(deg) < 30 && d > brake + 0.6 ? 1 : vFwd > 0.4 && d < brake + 0.4 ? -1 : 0;
        if (sp > 1.5) fwd = Math.min(fwd, 0);                                // walking pace under the dome
        if (d < 6 && Math.abs(right) > 0.6) side = Math.sign(right);
        if (d < 1.2) yaw = 0;
        const wantY = sink ? (d < 2 ? tgt.y - 2 : Z.seat.y + 1.3) : over ? tgt.y - 2 : Z.seat.y + 1.3;
        const dy = wantY - p.y; vert = dy > 0.4 ? 1 : dy < -0.4 ? -1 : 0;
        if (vert < 0 && v.y < -0.6) vert = 0;                               // down slowly: onto the ledge, or a soft entry into the pool
        if (vert > 0 && v.y > 1.2) vert = 0;                                // and up gently: the dome is 6 m over the pool
        if (!sink && p.y < 1.4 && !(over && d < 1.2)) vert = 1;                  // just out of the pool: keep climbing
        if (sink && p.y < 0.6) vert = Math.min(vert, 0);
        // a soft entry (all of the speed counts, §5.6): low over the pool, stop moving first
        // (off the pool's centre and all but stopped, creep toward it: resting on the pool's rock
        // lip, holding down alone never gets it in)
        if (sink && p.y < 1.6 && d < 2) {
          const creep = d > 0.8 && sp < 0.25;
          fwd = vFwd > 0.25 ? -1 : vFwd < -0.25 ? 1 : creep && Math.abs(deg) < 60 ? 1 : 0;
          side = creep && Math.abs(right) > 0.3 ? Math.sign(right) : 0;
          if (sp > 0.4) vert = Math.max(vert, 0);
        }              // down at the pool (under the ledge's top): never back up out of it
        if (!f.airborne && !sink && d < 1.5) { fwd = 0; side = 0; vert = 0; yaw = 0; }   // landed by the diver: keep still
      } else {
        // the boat: climb out, cruise, let down onto the deck
        const over = d < 3 && sp < 1.6, brake = sp + (sp * sp) / 9;
        fwd = Math.abs(deg) < 30 && d > brake + 1.5 ? 1 : vFwd > 0.6 && d < brake + 1 ? -1 : 0;
        if (d < 25 && Math.abs(right) > 1.5) side = Math.sign(right);
        const cruise = Math.max(tgt.y + 8, opts.cruise);
        let wantY = over ? tgt.y - 5 : d < 12 ? tgt.y + 6 : cruise;
        if (p.y < cruise - 6 && d > 30) fwd = Math.min(fwd, 0);
        const dy = wantY - p.y; vert = dy > 1.2 ? 1 : dy < -1.2 ? -1 : 0;
      }
      Object.assign(keys, { fwd, side, vert, yaw });
    }
    for (const [axis, k] of [["forward", "fwd"], ["right", "side"], ["yaw", "yaw"], ["climb", "vert"]]) { const want = keys[k], st = (KEY_RAMP * DT) / this.rate; stick[axis] = Math.abs(want - stick[axis]) <= st ? want : stick[axis] + Math.sign(want - stick[axis]) * st; }
    return fastStick({ ...stick, boost: false }, this.rate);
  }
}

// Flies the level step by step, as a player who leaves the fast-forward
// on: once the first gate is passed (and the slow-water card read), the
// stretches sim/warp.js allows play at FF_RATE, this same pilot flying
// them (at the wall-clock pace a player would: see `rate` above);
// everything else at real time. result.wall: the seconds of wall clock
// that takes (opts.ff false: no fast-forward).
export function diveFly(mission, opts = {}) {
  const s = new Session(mission, { strategy: opts.strategy ?? mission.defaultStrategy, refit: opts.refit ?? null, drive: opts.drive ?? null, gear: opts.gear ?? null });
  const pilot = new DivePilot(opts), D = s.player;
  const log = [];
  let wall = 0, ffTime = 0;
  while (!s.done) {
    const ff = opts.ff !== false && fastForwardState(s).on;
    wall += ff ? DT / FF_RATE : DT;
    if (ff) ffTime += DT;
    pilot.rate = ff ? FF_RATE : 1;
    s.step(pilot.input(s));
    if (opts.trace && Math.round(s.time / DT) % Math.round(opts.trace / DT) === 0) log.push({ t: s.time, ff, mode: D.mode, medium: D.medium, pos: { ...D.flight.pos }, temps: D.temps.slice(), task: s.objective().kind === "stop" ? s.objective().task.kind : s.objective().kind, gate: s.playerRacer.nextGate });
    if (s.time > 900) break;
  }
  if (s.result) { s.result.trace = log; s.result.wall = wall; s.result.ffTime = ffTime; }
  return { session: s, result: s.result };
}

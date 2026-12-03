// ============================================================
// The keyboard test pilot for the water level (sim/autopilot.js hands
// the level to it). Like that pilot it only holds or releases keys
// (W/S, A/D, Q/E, Space/Shift each fully on or off, ramped like
// src/ui/input.js), re-decides every `react` seconds, and presses B for
// the ballast the way a player would. It flies the level's jobs in order:
//   dive     cruise to the marker, come down slowly (a soft entry), go under
//   gates    swim through the answer ring of each quiz gate
//   pod      follow the cave's line to the chamber, stop by the diver
//   escort   follow the line on through the sump to the foot of the shaft
//   out      straight up the shaft, climb held: the breach
//   land     fly to the yacht and land on its helideck
// Options (as autoFly): react, yawTol, seed, answer(q), plus
//   loiter   seconds to hover in Dubai air before heading out
//   cruise   air cruise height (m)
//   blowFirst  blow the tank on the way up the shaft (B) if it was flooded
// ============================================================

import { Session, DT } from "./session.js";
import { polylineDist3 } from "./sea.js";
import { propDepth } from "../physics/swim.js";
import { fastForwardState, FF_RATE } from "./warp.js";

const KEY_RAMP = 1 / 0.18;   // as autopilot.js and src/ui/input.js

// The pilot itself: call input(session) once per physics step; it
// returns the stick (and presses B through the drone, as the key does).
// The browser's play-test hook flies the same pilot (src/main.js).
export class DivePilot {
  constructor(opts = {}) {
    this.opts = { react: 0.15, yawTol: 5, answer: (q) => q.answer, seed: 1, loiter: 0, cruise: 22, ...opts };
    this.seed = this.opts.seed;
    this.keys = { fwd: 0, side: 0, yaw: 0, vert: 0 };
    this.stick = { forward: 0, right: 0, yaw: 0, climb: 0 };
    this.next = 0; this.loiterUntil = null; this.easing = false;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  input(s) {
    const opts = this.opts, keys = this.keys, stick = this.stick, mission = s.mission;
    const line = mission.dive.line, D = s.player;
    const pointAt = (u) => s.diver.pointAt(u);
    const sOf = (tag) => s.diver.S[line.findIndex((p) => p.tag === tag)];
    if (s.time >= this.next) {
      this.next = s.time + opts.react * (0.8 + this.rnd() * 0.4);
      const f = D.flight, p = f.pos, v = f.vel, racer = s.playerRacer, ob = s.objective(racer);
      const water = D.mode === "water";
      let tgt, mode;            // mode: "air" (cruise and land), "swim"
      if (ob.kind === "stop" && ob.task.kind === "dive") { tgt = { x: ob.stop.x, y: 0, z: ob.stop.z }; mode = water ? "swim" : "dive"; }
      else if (ob.kind === "gate") {
        const g = ob.gate, ring = g.quiz !== undefined ? g.rings[opts.answer(s.questions[g.quiz], g)] : g.rings[0];
        const along = (p.x - ring.x) * g.normal.x + (p.z - ring.z) * g.normal.z;
        // line up behind the ring, then through it
        const lead = along < -6 ? Math.min(12, -along * 0.5) : -6;
        tgt = { x: ring.x - g.normal.x * lead, y: ring.y, z: ring.z - g.normal.z * lead };
        mode = water ? "swim" : "dive";
      } else if (ob.kind === "stop" && (ob.task.kind === "pod" || ob.task.kind === "escort")) {
        // into the cave: along its line, 7 m ahead of where the drone is on it
        const q = polylineDist3(p.x, p.y, p.z, line);
        const goal = ob.task.kind === "pod" ? sOf("chamber") : sOf("shaft") + 4;
        if (q.d > 14) tgt = pointAt(0);                                   // not in it yet: to the approach point
        else tgt = pointAt(Math.min(goal, q.s + 7));
        // the pod: swim at the diver along the line, and stop 2-3 m short (below), facing them
        if (ob.task.kind === "pod" && q.s > goal - 12) tgt = pointAt(goal);
        mode = "swim";
      } else {
        // finish: up and out of the water first, then the yacht
        if (water) { const e = line[line.length - 1]; tgt = { x: e.x, y: 3, z: e.z }; mode = "swim"; }
        else { const fi = s.world.finish; tgt = { x: fi.x, y: fi.roof, z: fi.z }; mode = "land"; }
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
        if (d < 6 && Math.abs(right) > 0.8) side = Math.sign(right);
        vert = dy > 0.8 ? 1 : dy < -0.8 ? -1 : 0;
        // like a player who reads "Motors hot · ease off": under 6 °C from the
        // limit, let go of W until 10 °C under (opts.ease false: never)
        const mm = D.margins().find((m) => m.label === "Motor").margin;
        if (opts.ease !== false) { if (mm < 6) this.easing = true; else if (mm > 10) this.easing = false; if (this.easing) fwd = Math.min(fwd, 0); }
        if (ob.kind === "finish") vert = d < 3 ? 1 : vert;                // the breach: climb held
        // the pod: stop beside the diver and keep still while the hand-over runs
        if (ob.kind === "stop" && ob.task.kind === "pod" && Math.hypot(dx, dz, tgt.y - p.y) < 3) { fwd = vFwd > 0.3 ? -1 : vFwd < -0.3 ? 1 : 0; side = 0; vert = 0; yaw = 0; }
        // floating at the surface with the props clear: flood the tank to go under
        if (water && propDepth(p.y, 0) < 0.19 && Math.abs(v.y) < 0.25 && D.ballast !== "flood" && ob.kind !== "finish") D.setBallast("flood");
        // heavy (the pod gone) or flooded on the way out: blow it (a lighter drone in the air)
        if (ob.kind === "finish" && D.ballast === "flood") D.setBallast("blow");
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
      } else {
        // the yacht: climb out, cruise, let down onto the deck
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
    for (const [axis, k] of [["forward", "fwd"], ["right", "side"], ["yaw", "yaw"], ["climb", "vert"]]) { const want = keys[k], st = KEY_RAMP * DT; stick[axis] = Math.abs(want - stick[axis]) <= st ? want : stick[axis] + Math.sign(want - stick[axis]) * st; }
    return { ...stick, boost: false };
  }
}

// Flies the level step by step. Also counts the wall clock a player would
// spend on it with the level's fast-forward (sim/warp.js) left on
// (opts.ff false: off): result.wall, seconds.
export function diveFly(mission, opts = {}) {
  const s = new Session(mission, { strategy: opts.strategy ?? mission.defaultStrategy, refit: opts.refit ?? null });
  const pilot = new DivePilot(opts), D = s.player;
  const log = [];
  let wall = 0;
  while (!s.done) {
    wall += opts.ff === false || !fastForwardState(s).on ? DT : DT / FF_RATE;
    s.step(pilot.input(s));
    if (opts.trace && Math.round(s.time / DT) % Math.round(opts.trace / DT) === 0) log.push({ t: s.time, mode: D.mode, medium: D.medium, pos: { ...D.flight.pos }, temps: D.temps.slice(), task: s.objective().kind === "stop" ? s.objective().task.kind : s.objective().kind, gate: s.playerRacer.nextGate });
    if (s.time > 900) break;
  }
  if (s.result) { s.result.trace = log; s.result.wall = wall; }
  return { session: s, result: s.result };
}

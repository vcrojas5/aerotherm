// ============================================================
// The lost cave diver (the water level). Not physics: a guided figure
// that moves along the cave's centreline (map CAVE.line), so it can never
// pass through rock and can never be left stuck.
//
//  lost       waits in the chamber, out of gas and line, in the silt
//  following  after the rescue pod (light, reel, spare gas) is handed
//             over: scooters after the drone along the line, keeping
//             `follow` metres behind its light, at most `speed` m/s
//  safe       at the foot of the shaft: the daylight and the fixed line
//             up to the blue hole. From there the diver ascends alone at
//             the recreational limit of 9 m/min, to a stop at 5 m:
//             a diver who has been at 31-40 m must not be towed up 30 m
//             (decompression), so the drone goes on alone.
//
// Speed: cave divers travel long passages on scooters (diver propulsion
// vehicles). Listed top speeds: 65 m/min (1.1 m/s, Suex VR-X) to
// 100 m/min (1.7 m/s, Suex Goldfinder XK); `speed` is set in the
// mission (an estimate inside that range).
// ============================================================

import { polylineDist3 } from "./sea.js";

export const ASCENT_RATE = 9 / 60;     // m/s: 9 m/min, the recreational maximum ascent rate
export const SAFETY_STOP = 5;          // m below the surface

export class Diver {
  constructor({ line, start = "chamber", end = "shaft", speed = 1.5, follow = 3, level = 0 }) {
    this.line = line;
    this.S = [0];
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; this.S.push(this.S[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); }
    const at = (tag) => { const i = line.findIndex((p) => p.tag === tag); if (i < 0) throw new Error(`The cave line has no "${tag}"`); return this.S[i]; };
    this.s0 = this.s = at(start);
    this.sEnd = at(end);
    this.length = this.S[this.S.length - 1];
    this.speed = speed;
    this.follow = follow;
    this.level = level;
    this.state = "lost";
    this.lead = this.s;         // how far along the line the drone's light is
    this.t = 0;
    this.pos = this.pointAt(this.s);
  }

  get following() { return this.state === "following"; }
  get safe() { return this.state === "safe"; }
  // metres of line between the drone's light and the diver
  get gap() { return this.lead - this.s; }

  pointAt(s) {
    const L = this.line, S = this.S;
    if (s <= 0) return { x: L[0].x, y: L[0].y, z: L[0].z };
    for (let i = 1; i < L.length; i++) if (S[i] >= s) {
      const k = (s - S[i - 1]) / (S[i] - S[i - 1]), a = L[i - 1], b = L[i];
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
    }
    const e = L[L.length - 1];
    return { x: e.x, y: e.y, z: e.z };
  }
  // direction of travel along the line at s (unit, for drawing)
  heading(s = this.s) {
    const a = this.pointAt(Math.max(0, s - 1)), b = this.pointAt(Math.min(this.length, s + 1));
    return Math.atan2(-(b.x - a.x), -(b.z - a.z));
  }

  rescue() { if (this.state === "lost") this.state = "following"; }

  step(dt, drone) {
    this.t += dt;
    if (this.state === "following") {
      const p = drone.flight.pos, q = polylineDist3(p.x, p.y, p.z, this.line);
      if (q.d < 16) this.lead = q.s;                 // the drone is in the passage
      const target = Math.min(this.lead - this.follow, this.sEnd);
      if (target > this.s) this.s = Math.min(target, this.s + this.speed * dt);
      if (this.s >= this.sEnd - 1e-6) { this.s = this.sEnd; this.state = "safe"; }
    } else if (this.state === "safe") {
      // up the shaft's line at 9 m/min, to the 5 m stop
      const top = this.pointAt(this.length).y;
      const here = this.pointAt(this.s).y;
      if (here < this.level - SAFETY_STOP && top > here) this.s = Math.min(this.length, this.s + ASCENT_RATE * dt * ((this.S[this.S.length - 1] - this.sEnd) / Math.max(1e-6, top - this.pointAt(this.sEnd).y)));
    }
    this.pos = this.pointAt(this.s);
    return this.pos;
  }
}

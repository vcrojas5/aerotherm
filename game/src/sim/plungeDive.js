// ============================================================
// Plunge Dive (docs/aquatic_model.md §5.9): fly Imperial College's
// AquaMAV [A5] toward a sample buoy off Bass Rock, fold its wings at the
// right moment, and dive beside a northern gannet.
//
// The physics is src/physics/plunge.js (the Python's port, PD1-PD9).
// This file is the challenge: the heights offered, the approach to the
// buoy, the fold, both dives as functions of time, the stars and the
// results. Nothing here changes the physics: a fold only decides WHERE
// the AquaMAV's dive starts, never how it goes (the dive from a height is
// the same wherever it starts), so every dive is precomputed once per
// height and played back.
//
// The AquaMAV cruises level at its 10 m/s ([A5] Table 2) at the chosen
// height; the player folds; it falls ballistically (no lift, PD2) and
// coasts along its entry path under water (PD3). The gannet folds at the
// same moment from the same height, straight down from rest (the
// convention behind its 24 m/s from 30 m, §5.9), in its own lane.
//
// Game rules (PL1-PL3, in §5.9):
//   PL1  the buoy is 70 m ahead at the start; a fold later than 10 m past
//        it is a miss (the drone flies on, out of the area)
//   PL2  "on target": the AquaMAV hits the water within 3 m of the buoy
//   PL3  "a sample": its dive reaches 0.60 m; the third star asks for both
//        from the lowest offered height that reaches 0.60 m (15 m)
// ============================================================

import { aquamavDive, gannetDive, AQUAMAV, GANNET, AQUAMAV_CRUISE, GANNET_DRAG_AREA, BASS_ROCK, BASS_ROCK_AIR } from "../physics/plunge.js";

export const HEIGHTS = [5, 10, 15, 20, 30, 45];   // m, fold heights offered
export const APPROACH = 70;                        // m to the buoy at the start (PL1)
export const OVERSHOOT = 10;                       // m past the buoy: too late to fold (PL1)
export const HIT_RADIUS = 3;                       // m (PL2)
export const SAMPLE_DEPTH = 0.6;                   // m (PL3)
export const AFTER_STOP = 1.2;                     // s shown after both divers stop
export const SEA = BASS_ROCK;
export const AIR_TEMP = BASS_ROCK_AIR;

const cache = new Map();
// Both dives from a height, with their paths (every RK4 step), computed once.
export function divesAt(h) {
  if (!cache.has(h)) {
    const mav = aquamavDive(h, { traces: true }), gan = gannetDive(h, { traces: true });
    cache.set(h, { mav, gan, mavPath: pathOf(mav), ganPath: pathOf(gan) });
  }
  return cache.get(h);
}

// A dive's path as [t, x, z, v] rows from the fold (x forward, z up, the
// surface at z = 0): the air trace, then the water trace along the entry
// direction (PD3).
function pathOf(r) {
  const rows = r.airTrace.map(([t, x, z, vx, vz]) => [t, x, z, Math.hypot(vx, vz)]);
  const t0 = r.air.time, x0 = r.air.horizontal, a = (r.entry_angle * Math.PI) / 180;
  const cot = Math.cos(a) / Math.sin(a);
  for (const [t, depth, v] of r.waterTrace) rows.push([t0 + t, x0 + depth * cot, -depth, v]);
  return rows;
}

// Interpolate a path at time t (clamped to its ends).
export function at(path, t) {
  if (t <= path[0][0]) return path[0];
  const last = path[path.length - 1];
  if (t >= last[0]) return last;
  let lo = 0, hi = path.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (path[mid][0] <= t) lo = mid; else hi = mid; }
  const a = path[lo], b = path[hi], f = (t - a[0]) / (b[0] - a[0]);
  return a.map((v, i) => v + f * (b[i] - v));
}

// The lowest offered height whose dive reaches the sample depth.
export const lowestSampleHeight = () => HEIGHTS.find((h) => divesAt(h).mav.depth >= SAMPLE_DEPTH);

export const PLUNGE_STARS = [
  { id: "target", label: `Hit the water within ${HIT_RADIUS} m of the sample buoy` },
  { id: "sample", label: `Take the sample: dive to ${SAMPLE_DEPTH.toFixed(1)} m` },
  { id: "least", label: "Both, from the lowest height that can" },
];

// One run: cruise toward the buoy, fold, both dives, done.
export class PlungeRun {
  constructor(height) {
    if (!HEIGHTS.includes(height)) throw new RangeError(`height ${height} is not offered`);
    this.height = height;
    this.dives = divesAt(height);
    this.t = 0;              // s since the start
    this.foldT = null;       // s, when the player folded
    this.foldX = null;       // m along the approach where the fold happened
    this.phase = "cruise";   // cruise | dive | done | missed
  }

  get x() { return this.foldT == null ? AQUAMAV_CRUISE * this.t : this.foldX; }

  fold() {
    if (this.phase !== "cruise") return false;
    this.foldT = this.t;
    this.foldX = AQUAMAV_CRUISE * this.t;
    this.phase = "dive";
    return true;
  }

  // The time the run ends: both divers stopped, plus a moment.
  get endT() {
    const { mav, gan } = this.dives;
    return this.foldT + Math.max(mav.air.time + mav.water.time, gan.air.time + gan.water.time) + AFTER_STOP;
  }

  step(dt) {
    if (this.phase === "done" || this.phase === "missed") return;
    this.t += dt;
    if (this.phase === "cruise" && AQUAMAV_CRUISE * this.t > APPROACH + OVERSHOOT) { this.phase = "missed"; return; }
    if (this.phase === "dive" && this.t >= this.endT) this.phase = "done";
  }

  // Where each diver is now: x from the start of the approach, z up from
  // the surface, speed, and whether its wings are folded and it is wet.
  state() {
    const { mavPath, ganPath, mav, gan } = this.dives;
    if (this.foldT == null) {
      return {
        mav: { x: this.x, z: this.height, v: AQUAMAV_CRUISE, vx: AQUAMAV_CRUISE, vz: 0, folded: false, wet: false, depth: 0 },
        gan: { x: APPROACH, z: this.height, v: 0, vx: 0, vz: 0, folded: false, wet: false, depth: 0 },
      };
    }
    const s = this.t - this.foldT;
    const pose = (path, r, x0) => {
      const p = at(path, s), q = at(path, s + 0.01);
      return { x: x0 + p[1], z: p[2], v: p[3], vx: (q[1] - p[1]) / 0.01, vz: (q[2] - p[2]) / 0.01, folded: true,
        wet: s >= r.air.time, depth: Math.max(0, -p[2]), stopped: s >= r.air.time + r.water.time };
    };
    return { mav: pose(mavPath, mav, this.foldX), gan: pose(ganPath, gan, APPROACH) };
  }

  result() {
    if (this.phase === "missed") return { missed: true, height: this.height, stars: PLUNGE_STARS.map((s) => ({ ...s, earned: false })) };
    const { mav, gan } = this.dives;
    const impactX = this.foldX + mav.air.horizontal;
    const miss = impactX - APPROACH;                  // + long, - short
    const onTarget = Math.abs(miss) <= HIT_RADIUS;
    const sampled = mav.depth >= SAMPLE_DEPTH;
    const least = onTarget && sampled && this.height === lowestSampleHeight();
    const earned = [onTarget, sampled, least];
    return {
      missed: false,
      height: this.height,
      miss,
      onTarget,
      sampled,
      foldBefore: APPROACH - this.foldX,              // m before the buoy the fold came
      mav: summary(mav, AQUAMAV),
      gan: summary(gan, GANNET),
      stars: PLUNGE_STARS.map((s, k) => ({ ...s, earned: earned[k] })),
      starCount: earned.filter(Boolean).length,
    };
  }
}

// What the results screen shows for one diver: the dive and its First-Law
// ledger, every joule of the start accounted for.
function summary(r, d) {
  const a = r.air, w = r.water;
  return {
    mass: d.mass,
    dragArea: d.cd_water * d.ref_area_water,
    entrySpeed: r.entry_speed,
    entryAngle: r.entry_angle,
    range: a.horizontal,
    fallTime: a.time,
    depth: r.depth,
    waterTime: w.time,
    ledger: {
      start: r.energy_start,
      air: a.drag_work,
      slam: w.slam_loss,
      water: w.drag_work,
      buoyancy: w.buoyancy_work - w.gravity_work,   // stored, given back on the way up
    },
    residual: r.energy_start - (a.drag_work + w.slam_loss + w.drag_work + w.buoyancy_work - w.gravity_work),
    entropy: r.entropy_generated,
  };
}

// Every offered height for both divers (the results table).
export const heightTable = () => HEIGHTS.map((h) => {
  const { mav, gan } = divesAt(h);
  return { h, mav: mav.depth, gan: gan.depth, mavSpeed: mav.entry_speed, ganSpeed: gan.entry_speed };
});

// For the brief: the drag areas and masses (the reason, §5.9).
export const DIVERS = {
  mav: { name: AQUAMAV.name, mass: AQUAMAV.mass, dragArea: AQUAMAV.cd_water * AQUAMAV.ref_area_water,
    source: "Siddall, Ortega Ancel & Kovač, Interface Focus, 2017", url: "https://doi.org/10.1098/rsfs.2016.0085" },
  gan: { name: GANNET.name, mass: GANNET.mass, dragArea: GANNET_DRAG_AREA,
    source: "Ropert-Coudert et al., J. Avian Biol., 2009", url: "https://doi.org/10.1111/j.1600-048X.2008.04592.x" },
};

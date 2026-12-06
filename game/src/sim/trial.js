// ============================================================
// Test flight: before the real flight, the level setup flies the level
// once with the keyboard autopilot (src/sim/autopilot.js, the same pilot
// the playability tests calibrate every level with), using the player's
// fan setting and heat sink, and reports what happened to the drone.
//
// Rivals are left out: they fly their own drones and never touch yours,
// so your drone's flight is identical without them (checked on every
// level in test/trial.test.js), and the run is two to three times faster.
// Nothing here changes the physics: it is an ordinary Session.
// ============================================================

import { autoFly } from "./autopilot.js";
import { STATUS } from "./droneSim.js";
import { isBaseline } from "./design.js";
import { DEFAULT_REFIT } from "./refit.js";

// One steady pilot: quick reactions, brakes for corners, and in a race
// boosts on the straights only,
// the line test/playability.test.js shows is fast and keeps the motors alive.
export function trialPilot(mission) {
  return { react: 0.15, yawTol: 5, seed: 7919, corners: 8, boost: mission.boost ? "straights" : undefined };
}

const PARTS = [["battery", 0, "Battery"], ["esc", 1, "ESC"], ["motor", 2, "Motor"]];

// The water level flies a refit kit (options.refit, a REFITS preset name;
// the standard kit when none is given), with the dive pilot autoFly hands
// it to (src/sim/divePilot.js).
export function trialFlight(mission, { strategy = mission.defaultStrategy, design = null, refit = null, drive = null } = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const solo = { ...mission, rivals: [] };
  const { session: s, result: r } = autoFly(solo, { ...trialPilot(mission), strategy, design, ...(mission.aquatic ? { refit, drive } : {}) });
  if (!s.done) s.finish();
  const p = s.player;
  const lim = { battery: p.P.battery.temp_limit, esc: p.P.esc.temp_limit, motor: p.P.motor.temp_limit };
  // one point a second (the drone's own history), starting from its
  // hand-over state, ending at the moment it delivered or cut out
  const start = p.prewarm?.temps ?? [s.ambient, s.ambient, s.ambient];
  const series = [{ t: 0, battery: start[0], esc: start[1], motor: start[2] }];
  // (the water level's points also say where the drone was: air, surface, water)
  for (const h of p.history) series.push({ t: h.t, battery: h.temps[0], esc: h.temps[1], motor: h.temps[2], ...(h.medium ? { medium: h.medium } : {}) });
  const peaks = Object.fromEntries(PARTS.map(([k, i]) => [k, p.peak[i]]));
  const margins = PARTS.map(([k, , label]) => ({ key: k, label, peak: peaks[k], limit: lim[k], margin: lim[k] - peaks[k] }));
  const closest = margins.reduce((a, b) => (b.margin < a.margin ? b : a));
  const f = p.failure;
  return {
    missionId: mission.id, strategy, design: s.design,
    passed: r.delivered,
    outcome: r.delivered ? "delivered" : f ? (f.kind === "battery" ? "battery" : "overheated") : "timeout",
    failure: f ? { kind: f.kind, component: f.component, t: f.t, limit: f.limit } : null,
    time: p.t, timeLimit: s.timeLimit,
    peaks, limits: lim, margins, closest,
    socStart: p.prewarm ? s.player.prewarm.soc : 1, soc: p.soc, reserve: p.P.battery.minimum_soc,
    coolingWh: r.coolingWh,                          // whole flight (a relay's earlier leg included)
    fanWh: (p.y[6] - p.chargeBaseJ) / 3600,            // this flight only: what your fan setting used
    charge: r.charge,
    fanFailAt: s.fanFailAt,
    sinkMassG: r.sinkMassG,
    series,
    ms: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
    status: p.status === STATUS.DELIVERED ? "delivered" : p.status,
    // the water level: the kit, and the dive (depth, time under water, the swim's peak current)
    ...(r.dive ? { refit: r.dive.refit, drive: r.dive.drive, dive: { maxDepth: r.dive.maxDepth, waterTime: r.dive.waterTime, peakCurrentA: r.dive.peakCurrentA, podDelivered: r.dive.podDelivered, diverSafe: r.dive.diverSafe } } : {}),
  };
}

// Cache: the same level, fans and heat sink always fly the same way.
const cache = new Map();
export const trialKey = (mission, strategy, design, refit = null, drive = null) => JSON.stringify([mission.id, strategy, design && !isBaseline(design) ? [design.n_fins, design.fin_height_mm, design.pad_thickness_mm] : null, ...(mission.aquatic ? [refit ?? DEFAULT_REFIT, drive ?? "direct"] : [])]);
export function cachedTrial(mission, opts) {
  const k = trialKey(mission, opts.strategy ?? mission.defaultStrategy, opts.design ?? null, opts.refit ?? null, opts.drive ?? null);
  if (!cache.has(k)) {
    if (cache.size >= 64) cache.delete(cache.keys().next().value);
    cache.set(k, trialFlight(mission, opts));
  }
  return cache.get(k);
}
export const peekTrial = (mission, strategy, design, refit = null, drive = null) => cache.get(trialKey(mission, strategy, design ?? null, refit, drive)) ?? null;

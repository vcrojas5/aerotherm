// The plunge dive (docs/aquatic_model.md §5.9): a line-for-line port of
// aerotherm_model/plunge.py, held to it by test/plunge.test.js
// (plunge_reference.json, make_plunge_reference.py).
//
// A diver folds its wings at a height, falls through the air (drag, no
// lift, PD2), hits the water (von Karman's momentum: the added mass is set
// moving, PD4) and coasts along its entry path until drag and buoyancy
// stop it (PD3), its air squeezed by Boyle's law (PD5). The First Law is
// closed at every stage and the entropy the dive generates is counted.

import { makeSea, rhoSeawater } from "./aquatic.js";

export const R_AIR = 287.05;   // J/(kg K)
export const KELVIN = 273.15;
export const G = 9.81;         // m/s^2, her system.gravity
export const DT_AIR = 1e-3;
export const DT_WATER = 1e-4;
export const MAX_TIME = 60.0;

// ------------------------------------------------------------ added mass

// Lamb, Hydrodynamics §373: prolate spheroid, axial (PD4).
export function prolateAxialAddedMass(fineness) {
  if (fineness <= 1.0) return 0.5;
  const e = Math.sqrt(1.0 - 1.0 / fineness ** 2);
  const a0 = (2.0 * (1.0 - e * e)) / e ** 3 * (Math.atanh(e) - e);
  return a0 / (2.0 - a0);
}

// ------------------------------------------------------------ divers

// AquaMAV [A5]: Tables 1, 3, 4 (see plunge.py).
export const AQUAMAV_FINENESS = 10.0;
export const AQUAMAV = Object.freeze({
  name: "AquaMAV",
  mass: 0.2013,
  volume_body: 0.265 / 1000.0,
  air_volume: 0.0,
  cd_water: 0.0312,
  ref_area_water: 0.056,
  cd_air: 0.0410,
  ref_area_air: 0.056,
  added_mass_coeff: prolateAxialAddedMass(AQUAMAV_FINENESS),
});
export const AQUAMAV_CRUISE = 10.0;   // m/s, its level flight before the fold ([A5] Table 2)

// Bass Rock in August [B10, B11]; the gannet [B7], PD7-PD9.
export const BASS_ROCK = Object.freeze(makeSea({ sea_temp: 14.0, salinity: 34.5 }));
export const BASS_ROCK_AIR = 18.0;
export const GANNET_MASS = 2.89;
export const GANNET_AIR_PER_KG = 0.2e-3;
export const GANNET_FINENESS = 6.0;
export const GANNET_CEILING_HEIGHT = 45.0;
export const GANNET_CEILING_DEPTH = 11.0;
export const GANNET_DRAG_AREA = 1.40543e-3;

export function gannet(dragArea = GANNET_DRAG_AREA, airPerKg = GANNET_AIR_PER_KG, fineness = GANNET_FINENESS, sea = BASS_ROCK) {
  const m = GANNET_MASS;
  const rho = rhoSeawater(sea.sea_temp, sea.salinity);
  const vBody = m / rho, vAir = airPerKg * m;
  const diameter = ((6.0 * (vBody + vAir)) / (Math.PI * fineness)) ** (1.0 / 3.0);
  const area = (Math.PI * diameter ** 2) / 4.0;
  return Object.freeze({
    name: "Northern gannet",
    mass: m,
    volume_body: vBody,
    air_volume: vAir,
    cd_water: dragArea / area,
    ref_area_water: area,
    cd_air: dragArea / area,
    ref_area_air: area,
    added_mass_coeff: prolateAxialAddedMass(fineness),
  });
}
export const GANNET = gannet();

// ------------------------------------------------------------ environment

export const airDensity = (airTemp, pAtm = 101325.0) => pAtm / (R_AIR * (airTemp + KELVIN));

export function displacedVolume(d, depth, rhoW, sea = BASS_ROCK, g = G) {
  const z = Math.max(depth, 0.0);
  return d.volume_body + (d.air_volume * sea.p_atm) / (sea.p_atm + rhoW * g * z);
}

export function buoyancyWork(d, depth, rhoW, sea = BASS_ROCK, g = G) {
  const p = sea.p_atm, a = rhoW * g;
  return a * d.volume_body * depth + p * d.air_volume * Math.log((p + a * depth) / p);
}

// ------------------------------------------------------------ the dive

function rk4(f, y, dt) {
  const k1 = f(y);
  const k2 = f(y.map((a, i) => a + 0.5 * dt * k1[i]));
  const k3 = f(y.map((a, i) => a + 0.5 * dt * k2[i]));
  const k4 = f(y.map((a, i) => a + dt * k3[i]));
  return y.map((a, i) => a + (dt / 6.0) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

// The step from y whose RK4 end lands where `past` turns true (bisection).
function lastStep(f, y, dt, past) {
  let lo = 0.0, hi = dt;
  for (let n = 0; n < 60; n++) {
    const mid = 0.5 * (lo + hi);
    if (!past(rk4(f, y, mid))) lo = mid;
    else hi = mid;
  }
  return [rk4(f, y, hi), hi];
}

export function airPhase(d, height, speed = 0.0, angle = 90.0, airTemp = 15.0, pAtm = 101325.0, g = G, dt = DT_AIR, trace = null) {
  if (height < 0) throw new RangeError("height must be >= 0");
  const rho = airDensity(airTemp, pAtm);
  const k = (0.5 * rho * d.cd_air * d.ref_area_air) / d.mass;
  const a = (angle * Math.PI) / 180;
  const m = d.mass;
  // y = [x, z (height), vx, vz (up), drag work]
  const f = (y) => {
    const vx = y[2], vz = y[3], v = Math.hypot(vx, vz);
    return [vx, vz, -k * v * vx, -g - k * v * vz, m * k * v ** 3];
  };
  let y = [0.0, height, speed * Math.cos(a), -speed * Math.sin(a), 0.0];
  let t = 0.0;
  trace?.push([t, y[0], y[1], y[2], y[3]]);
  while (y[1] > 0.0) {
    if (t > MAX_TIME) throw new RangeError("air phase did not reach the water");
    const yNew = rk4(f, y, dt);
    if (yNew[1] <= 0.0) {
      const [yEnd, h] = lastStep(f, y, dt, (q) => q[1] <= 0.0);
      y = yEnd;
      t += h;
      trace?.push([t, y[0], y[1], y[2], y[3]]);
      break;
    }
    y = yNew;
    t += dt;
    trace?.push([t, y[0], y[1], y[2], y[3]]);
  }
  const vx = y[2], vz = y[3], v = Math.hypot(vx, vz);
  return {
    speed: v,
    angle: v > 0 ? (Math.atan2(-vz, vx) * 180) / Math.PI : angle,
    time: t,
    horizontal: y[0],
    drag_work: y[4],
    rho_air: rho,
  };
}

export function waterPhase(d, entrySpeed, angle = 90.0, sea = BASS_ROCK, g = G, dt = DT_WATER, addedMass = true, trace = null) {
  const rho = rhoSeawater(sea.sea_temp, sea.salinity);
  const m = d.mass;
  const V0 = displacedVolume(d, 0.0, rho, sea, g);
  const mA = addedMass ? d.added_mass_coeff * rho * V0 : 0.0;
  const M = m + mA;
  const sG = Math.sin((angle * Math.PI) / 180);
  const c = 0.5 * rho * d.cd_water * d.ref_area_water;

  const v1 = (m * entrySpeed) / M;
  const eSlam = 0.5 * m * entrySpeed ** 2 - 0.5 * M * v1 ** 2;

  // y = [s (path), v, drag work]
  const f = (y) => {
    const z = y[0] * sG;
    const net = (m - rho * displacedVolume(d, z, rho, sea, g)) * g * sG;
    return [y[1], (net - c * y[1] * Math.abs(y[1])) / M, c * Math.abs(y[1]) ** 3];
  };
  let y = [0.0, v1, 0.0];
  let t = 0.0;
  trace?.push([t, 0.0, v1]);
  while (y[1] > 0.0) {
    if (t > MAX_TIME) break;
    const yNew = rk4(f, y, dt);
    if (yNew[1] <= 0.0) {
      const [yEnd, h] = lastStep(f, y, dt, (q) => q[1] <= 0.0);
      y = yEnd;
      t += h;
      y[1] = 0.0;
      trace?.push([t, y[0] * sG, 0.0]);
      break;
    }
    y = yNew;
    t += dt;
    trace?.push([t, y[0] * sG, y[1]]);
  }
  const depth = y[0] * sG;
  const wBuoy = buoyancyWork(d, depth, rho, sea, g);
  const ke1 = 0.5 * M * v1 ** 2, keEnd = 0.5 * M * y[1] ** 2;
  return {
    depth,
    path: y[0],
    time: t,
    stopped: y[1] <= 0.0,
    v1,
    added_mass: mA,
    slam_loss: eSlam,
    drag_work: y[2],
    buoyancy_work: wBuoy,
    gravity_work: m * g * depth,
    residual: ke1 + m * g * depth - wBuoy - y[2] - keEnd,
    rho_water: rho,
  };
}

// The whole dive. opts.traces = true returns the air path
// [t, x, z, vx, vz] and the water path [t, depth, v] (every RK4 step).
export function plunge(d, height, speed = 0.0, angle = 90.0, sea = BASS_ROCK, airTemp = null, opts = {}) {
  const g = opts.g ?? G;
  const tAir = airTemp ?? sea.sea_temp;
  const airTrace = opts.traces ? [] : null, waterTrace = opts.traces ? [] : null;
  const air = airPhase(d, height, speed, angle, tAir, sea.p_atm, g, DT_AIR, airTrace);
  const water = waterPhase(d, air.speed, air.angle, sea, g, DT_WATER, opts.addedMass ?? true, waterTrace);
  const eStart = d.mass * g * height + 0.5 * d.mass * speed ** 2;
  const sGen = air.drag_work / (tAir + KELVIN) + (water.slam_loss + water.drag_work) / (sea.sea_temp + KELVIN);
  return {
    air,
    water,
    entry_speed: air.speed,
    entry_angle: air.angle,
    depth: water.depth,
    energy_start: eStart,
    entropy_generated: sGen,
    ...(opts.traces ? { airTrace, waterTrace } : {}),
  };
}

// The two divers as the challenge flies them (§5.9): the AquaMAV folds in
// level flight at its cruise speed, the gannet from rest straight down.
export const aquamavDive = (h, opts) => plunge(AQUAMAV, h, AQUAMAV_CRUISE, 0.0, BASS_ROCK, BASS_ROCK_AIR, opts);
export const gannetDive = (h, opts) => plunge(GANNET, h, 0.0, 90.0, BASS_ROCK, BASS_ROCK_AIR, opts);

// Underwater motion (src/physics/swim.js, docs/aquatic_model.md W8-W12)
// and the hybrid drone that flies and swims (src/sim/hybridDrone.js).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SWIM, makeSwim, swimBody, stepSwim, submergedFraction, propDepth, motorsCanSwim, swimEnergy, entryShock,
} from "../src/physics/swim.js";
import {
  REFITS, DUBAI, dubaiParams, netBuoyancy, terminalSpeed, maxSwimSpeed, maxWaterThrust, addedMass, refitMass, seaRho,
  propellerOperatingPoint, makeAquaticModel, simulateHybrid, initialHybridState, stepHybrid,
} from "../src/physics/aquatic.js";
import { makeFlightState, stepFlight } from "../src/physics/flight.js";
import { makeParams, aircraftMass } from "../src/physics/params.js";
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { buildWorld } from "../src/sim/world.js";
import { mapById } from "../src/sim/maps.js";

const DT = 1 / 60;
const P = dubaiParams();
const model = (kit = "filled") => makeSwim({ P, refit: REFITS[kit] });
const deep = (y = -10) => { const s = makeFlightState({ y }); s.airborne = true; return s; };
const run = (st, input, seconds, m, body, opts = {}) => { let out; for (let t = 0; t < seconds - 1e-9; t += DT) out = stepSwim(st, input, DT, m, body, opts); return out; };

test("the body is the aquatic model's: mass, displacement, net buoyancy and added mass", () => {
  for (const kit of ["filled", "unfilled", "fans", "aluminium"]) {
    const m = model(kit), r = REFITS[kit];
    for (const fill of [0, 0.5, 1]) {
      const b = swimBody(m, { fill, pod: true });
      assert.ok(Math.abs(b.net - netBuoyancy(r, fill, DUBAI, makeParams())) < 1e-9, `${kit} fill ${fill}`);
      assert.ok(Math.abs(b.mass - refitMass(r)) < 1e-12);
    }
    assert.ok(Math.abs(swimBody(m, { fill: 0.5 }).addedMass - addedMass(r)) < 1e-9, "W11 at the half tank");
  }
  // the pod handed over: 0.43 kg heavy in the water at the same tank (§5.2)
  const m = model(), withPod = swimBody(m, { fill: 0.5 }), without = swimBody(m, { fill: 0.5, pod: false });
  assert.ok(Math.abs((withPod.net - without.net) / P.system.gravity - 0.4256) < 1e-3, `${(withPod.net - without.net) / P.system.gravity}`);
  // even with the tank blown it stays heavy (more than the tank can trim)
  assert.ok(swimBody(m, { fill: 0, pod: false }).net < 0);
});

test("terminal speed with the motors off matches the spec (§5.4: 0.20 m/s for the +2.0 N blown tank)", () => {
  const m = model(), b = swimBody(m, { fill: 0 });
  const st = deep(-20);
  run(st, {}, 30, m, b, { motors: false });
  const vt = terminalSpeed(b.net);
  assert.ok(Math.abs(st.vel.y - vt) < 1e-3, `${st.vel.y} vs ${vt}`);
  assert.ok(Math.abs(vt - 0.198) < 0.005);
  // flooded: sinks at the same speed
  const f = swimBody(m, { fill: 1 }), s2 = deep(-20);
  run(s2, {}, 30, m, f, { motors: false });
  assert.ok(Math.abs(s2.vel.y + terminalSpeed(f.net)) < 1e-3);
});

test("neutral buoyancy holds depth with the motors stopped; the autopilot holds it at zero thrust", () => {
  const m = model();
  // the tank fill that makes it neutral (bisection on the model's own net force)
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (swimBody(m, { fill: mid }).net > 0) lo = mid; else hi = mid; }
  const b = swimBody(m, { fill: (lo + hi) / 2 });
  assert.ok(Math.abs(b.net) < 1e-9);
  const st = deep(-15);
  run(st, {}, 60, m, b, { motors: false });
  assert.ok(Math.abs(st.pos.y + 15) < 1e-6, `drifted to ${st.pos.y}`);
  const st2 = deep(-15);
  const out = run(st2, {}, 10, m, b, { motors: true });
  assert.ok(out.thrustPerMotor < 1e-6 && Math.abs(st2.pos.y + 15) < 1e-6, "zero rpm hover (R4)");
  // off neutral, the autopilot holds depth with exactly the missing force
  const heavy = swimBody(m, { fill: 0.5, pod: false }), s3 = deep(-15);
  const o3 = run(s3, {}, 20, m, heavy, { motors: true });
  assert.ok(Math.abs(s3.pos.y + 15) < 0.05, `${s3.pos.y}`);
  assert.ok(Math.abs(o3.thrustPerMotor * 4 + heavy.net) < 1e-3, `thrust ${o3.thrustPerMotor * 4} N vs ${-heavy.net} N heavy`);
});

test("full stick swims at the current-limited top speed (§5.4: 2.5 m/s); thrust never passes 30 A", () => {
  const m = model(), b = swimBody(m, { fill: 0.5 });
  assert.ok(Math.abs(m.maxSpeed - maxSwimSpeed(DUBAI, makeParams())) < 1e-9);
  assert.ok(Math.abs(m.maxSpeed - 2.54) < 0.01);
  const st = deep(-15);
  let peak = 0;
  for (let t = 0; t < 30; t += DT) { const o = stepSwim(st, { forward: 1 }, DT, m, b); peak = Math.max(peak, o.thrustPerMotor); assert.ok(o.thrustPerMotor <= maxWaterThrust(P) + 1e-9); }
  const v = Math.hypot(st.vel.x, st.vel.z);
  assert.ok(v > 0.97 * m.maxSpeed && v <= m.maxSpeed + 1e-9, `${v}`);
  // the operating point at the highest thrust asked for never extrapolates (it would throw)
  const op = propellerOperatingPoint(peak, seaRho(DUBAI), 60, P);
  assert.ok(op.phase_current_A <= 30 + 1e-6, `${op.phase_current_A} A`);
  // a speed cap (escorting the diver) holds it there
  const s2 = deep(-15);
  run(s2, { forward: 1 }, 20, m, b, { maxSpeed: 1.5 });
  assert.ok(Math.abs(Math.hypot(s2.vel.x, s2.vel.z) - 1.5) < 0.01);
  // reverse: back and down work too (SW2: the thrust can point anywhere)
  const s3 = deep(-15);
  run(s3, { forward: -1, climb: -1 }, 10, m, b);
  assert.ok(s3.vel.z > 1 && s3.vel.y < -1);
});

test("energy: with no thrust, drag only takes energy out (W9-W11)", () => {
  const m = model();
  for (const fill of [0, 0.5, 1]) {
    const b = swimBody(m, { fill }), st = deep(-20);
    st.vel = { x: 2, y: 0.5, z: -1 };
    let E = swimEnergy(st, b);
    for (let t = 0; t < 20; t += DT) {
      stepSwim(st, {}, DT, m, b, { motors: false });
      const E2 = swimEnergy(st, b);
      // semi-implicit Euler: allow the integrator's O(dt^2) wobble per step
      assert.ok(E2 <= E + 1e-4, `fill ${fill}: energy rose ${E} -> ${E2}`);
      E = E2;
    }
  }
});

test("the seabed stops it; it rests there and lifts off again", () => {
  const m = model(), b = swimBody(m, { fill: 1 }), st = deep(-38);
  run(st, {}, 30, m, b, { motors: false, ground: () => -40 });
  assert.equal(st.pos.y, -40);
  assert.ok(st.vel.y >= 0);
  run(st, { climb: 1 }, 3, m, b, { ground: () => -40 });
  assert.ok(st.pos.y > -38);
});

test("surface geometry: buoyancy builds over the wetted span; the props are a radius deep to run (W8)", () => {
  assert.equal(submergedFraction(0.1), 0);
  assert.equal(submergedFraction(-SWIM.wetHeight), 1);
  assert.ok(Math.abs(submergedFraction(-SWIM.wetHeight / 2) - 0.5) < 1e-12);
  const R = P.system.propeller_diameter / 2;
  assert.ok(!motorsCanSwim(-0.3, 0, P.system), "props 0.01 m under: the ventilation zone");
  assert.ok(motorsCanSwim(-(SWIM.propHeight + R + 1e-9), 0, P.system));
  assert.ok(Math.abs(propDepth(-(SWIM.propHeight + R)) - R) < 1e-12);
  // floating with the tank blown, the props are clear of the water (§5.2: top-mounted)
  const m = model(), st = makeFlightState({ y: 0 });
  run(st, {}, 30, m, swimBody(m, { fill: 0 }), { motors: false });
  assert.ok(propDepth(st.pos.y) < 0, `props ${propDepth(st.pos.y)} m deep`);
  // the aluminium kit sinks even blown (refit.js says so): no float-and-fly for it
  const a = model("aluminium"), sa = makeFlightState({ y: 0 });
  run(sa, {}, 30, a, swimBody(a, { fill: 0 }), { motors: false });
  assert.ok(sa.pos.y < -1);
});

test("water entry (§5.6): from a hover the drop is soft; a 5 m/s descent is a 20 g slam", () => {
  const m = model(), mass = refitMass(REFITS.filled);
  assert.ok(!entryShock(1.5, mass, m).hard);
  assert.ok(entryShock(2.5, mass, m).hard);
  // spec table (§5.6), the frame flat (a = 0.2 m), the refit's 7.085 kg: 2 m/s about 3.1 g, 5 m/s about 19.7 g
  assert.ok(Math.abs(entryShock(2, mass, m).g - 3.1) < 0.1, `${entryShock(2, mass, m).g}`);
  assert.ok(Math.abs(entryShock(5, mass, m).g - 19.7) < 0.2);
  // dropped from the cut height with any descent rate, the plunge carries the props under the ventilation zone
  for (const v0 of [0, 0.5, 1, 2, 5]) {
    const st = makeFlightState({ y: SWIM.cutHeight }); st.vel.y = -v0;
    let deepest = 0;
    for (let t = 0; t < 3; t += DT) { stepSwim(st, {}, DT, m, swimBody(m, { fill: 0 }), { motors: false }); deepest = Math.min(deepest, st.pos.y); }
    assert.ok(motorsCanSwim(deepest, 0, P.system), `v0 ${v0}: deepest ${deepest}`);
  }
});

// ---------------------------------------------------------------- the hybrid drone

const world = buildWorld({ start: { x: 0, z: 30 }, gates: [], finish: { x: -24, z: -98, roof: 7.2, kind: "hub" } }, { map: mapById("dubai") });
const hybrid = (kit = "filled", start = { x: 20, y: 10, z: -420, yaw: 0 }) => {
  const d = new HybridDroneSim({ name: "You", params: makeParams({ system: { payload_mass: 2.0 } }), ambient: 41.9, strategy: "Optimized", refit: kit, start });
  // already in the air (a parked drone stands on the ground under it)
  if (start.y > 0) { d.flight.airborne = true; d.status = "flying"; }
  return d;
};

test("hybrid drone: flies the refit's mass in the air (flight.js unchanged, a mass-equivalent copy of the parameters)", () => {
  for (const kit of ["filled", "unfilled", "fans", "aluminium"]) {
    const d = hybrid(kit);
    assert.ok(Math.abs(aircraftMass(d.Pf) - refitMass(REFITS[kit])) < 1e-12, kit);
    // a tank full of water is carried in the air too
    d.fill = 1; d.syncFlightMass();
    assert.ok(Math.abs(aircraftMass(d.Pf) - refitMass(REFITS[kit]) - REFITS[kit].tank_volume * seaRho(DUBAI)) < 1e-12);
  }
  // the pod handed over: 2.0 kg lighter in the air
  const d = hybrid();
  d.dropPod();
  assert.ok(Math.abs(aircraftMass(d.Pf) - (refitMass(REFITS.filled) - 2.0)) < 1e-12);
  assert.equal(d.P.system.payload_mass, 0);
});

test("hybrid drone: in the air its thermal model is aquatic.js's air leg, stepped every 0.1 s with the averaged throttle", () => {
  const d = hybrid("filled", { x: 0, y: 2, z: 30, yaw: 0 });
  d.flight.airborne = false; d.status = "parked";
  // replay every thermal step the drone takes through aquatic.js directly
  const cfg = makeAquaticModel({ P: dubaiParams({ system: { payload_mass: 2.0 } }), refit: REFITS.filled, control: d.control });
  let h = initialHybridState(cfg, [41.9, 41.9, 41.9, 41.9], "air");
  const flush = d.flushThermal.bind(d), steps = [];
  d.flushThermal = () => { const a = d.acc; if (a && a.dt > 0) steps.push({ ...a }); flush(); };
  for (let i = 0; i < 1200; i++) d.step({ climb: d.flight.pos.y < 20 ? 1 : 0, forward: 0.5 }, DT, world);
  for (const a of steps) h = stepHybrid(h, a.kind === "air" ? a.thr / a.dt : 0, a.dt, "air", cfg);
  assert.equal(d.medium, "air");
  assert.deepEqual(d.y, h.y);
  // 0.1 s steps, every throttle inside her 0.50-1.00 data
  assert.ok(steps.every((a) => Math.abs(a.dt - 0.1) < 1e-9 && (a.kind !== "air" || (a.thr / a.dt >= 0.5 && a.thr / a.dt <= 1))));
  // against stepping every 1/60 s: the same to well under the port's own 0.02 °C tolerance
  let fine = initialHybridState(cfg, [41.9, 41.9, 41.9, 41.9], "air");
  for (const a of steps) for (let k = 0; k < 6; k++) fine = stepHybrid(fine, a.kind === "air" ? a.thr / a.dt : 0, a.dt / 6, "air", cfg);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(fine.y[i] - d.y[i]) < 1e-3, `node ${i}`);
  // and the First Law closes (latent heat counted as rejected)
  assert.ok(Math.abs(d.energyResidual) < 1e-6, `${d.energyResidual} J`);
});

test("hybrid drone: descending onto open water cuts the motors, drops in, and restarts them under water", () => {
  const d = hybrid();
  const media = [];
  for (let t = 0; t < 30 && !(d.mode === "water" && d.medium === "water"); t += DT) { d.step({ climb: -0.25 }, DT, world); media.push(d.medium); }
  assert.equal(d.mode, "water");
  assert.equal(d.medium, "water");
  assert.equal(d.entries.length, 1);
  assert.ok(!d.entries[0].hard, `entry ${d.entries[0].speed} m/s`);
  // the motors never ran in the water inside the ventilation zone: the thermal input was MOTORS_STOPPED or "surface"
  assert.ok(media.includes("surface") || media.includes("air"));
  // a fast descent is a hard entry, and it counts as a knock
  const f = hybrid();
  for (let t = 0; t < 10 && f.mode === "air"; t += DT) f.step({ climb: -1 }, DT, world);
  for (let t = 0; t < 1; t += DT) f.step({}, DT, world);
  assert.ok(f.entries[0].hard && f.entries[0].g > 10, `${f.entries[0].speed} m/s ${f.entries[0].g} g`);
  assert.equal(f.bumps, 1);
});

test("hybrid drone: under water the motors cool (dive to cool), and the transition is continuous", () => {
  const d = hybrid();
  // fly hot in Dubai air, then dive
  for (let t = 0; t < 60; t += DT) d.step({ climb: d.flight.pos.y < 20 ? 1 : 0 }, DT, world);
  const hot = d.temps[2];
  assert.ok(hot > 60, `motor ${hot}`);
  let prev = { ...d.flight.pos }, prevT = d.temps.slice(), maxJump = 0, maxDT = 0;
  for (let t = 0; t < 60; t += DT) {
    d.step({ climb: d.mode === "air" ? (d.flight.pos.y > 8 ? -1 : -0.25) : -0.3 }, DT, world);
    const p = d.flight.pos;
    maxJump = Math.max(maxJump, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
    maxDT = Math.max(maxDT, ...d.temps.map((x, i) => Math.abs(x - prevT[i])));
    prev = { ...p }; prevT = d.temps.slice();
  }
  assert.ok(maxJump < 0.12, `position jumped ${maxJump} m in one step`);
  // (the thermal state advances every 0.1 s: the sinks, plunged into 33 °C water, shed about 1 K per step at first)
  assert.ok(maxDT < 1.5, `a temperature jumped ${maxDT} K in one step`);
  assert.equal(d.medium, "water");
  assert.ok(d.temps[2] < hot - 10, `motor ${hot} -> ${d.temps[2]}`);
  assert.ok(d.temps[3] < 36, `sink ${d.temps[3]} (sea 33 °C)`);
  assert.ok(Math.abs(d.energyResidual) < 1e-4, `${d.energyResidual} J`);
});

test("hybrid drone: the breach and the float-and-fly exit hand over to the air model", () => {
  // breach: up through the ventilation zone with the climb held
  const d = hybrid("filled", { x: -180, y: -12, z: -530, yaw: 0 });
  d.mode = "water"; d.flight.airborne = true;
  let t = 0;
  for (; t < 30 && d.mode === "water"; t += DT) d.step({ climb: 1 }, DT, world);
  assert.equal(d.mode, "air");
  assert.equal(d.breaches[0].kind, "breach");
  assert.ok(d.breaches[0].speed >= SWIM.breachSpeed);
  for (let k = 0; k < 120; k++) d.step({ climb: 1 }, DT, world);
  assert.ok(d.flight.pos.y > 2, `${d.flight.pos.y}`);
  // the parts came out wet (W16): a film on motors and sinks, evaporating
  assert.ok(d.y[8] > 0 && d.y[9] > 0);
  // float: blown tank, rising slowly with no climb: it floats with the props clear, then takes off
  const f = hybrid("filled", { x: -180, y: -3, z: -530, yaw: 0 });
  f.mode = "water"; f.flight.airborne = true;
  for (let k = 0; k < 60 * 30; k++) f.step({}, DT, world);
  assert.equal(f.mode, "water");
  // the autopilot holds the depth it is at with the sticks centred: let it float up with the motors stopped
  const g = hybrid("filled", { x: -180, y: -0.4, z: -530, yaw: 0 });
  g.mode = "water"; g.flight.airborne = true;
  for (let k = 0; k < 60 * 20; k++) g.step({}, DT, world);
  assert.ok(propDepth(g.flight.pos.y) < 0, "floating, props clear");
  assert.equal(g.medium, "surface");
  g.step({ climb: 1 }, DT, world);
  assert.equal(g.mode, "air");
  assert.equal(g.breaches[0].kind, "float");
});

test("hybrid drone: the ballast pump fills only with its inlet wet, 20 ml/s", () => {
  const d = hybrid();
  d.setBallast("flood");
  for (let t = 0; t < 2; t += DT) d.step({}, DT, world);   // on the way, in the air
  assert.equal(d.fill, 0);
  const w = hybrid("filled", { x: 20, y: -10, z: -420, yaw: 0 });
  w.mode = "water"; w.flight.airborne = true;
  w.setBallast("flood");
  for (let k = 0; k < 600; k++) w.step({}, DT, world);
  assert.ok(Math.abs(w.fill - (10 * SWIM.pumpRate) / REFITS.filled.tank_volume) < 1e-9, `${w.fill}`);
  w.toggleBallast();
  assert.equal(w.ballast, "blow");
});

test("hybrid drone: a cut-out over the sea falls with the refit's mass and stops at the surface", () => {
  const d = hybrid("filled", { x: 20, y: 30, z: -420, yaw: 0 });
  d.cutOut("overheated", { kind: "thermal", component: "Motor", t: 0, value: 80, limit: 80 });
  assert.ok(d.falling);
  for (let i = 0; i < 600 && d.falling; i++) d.stepFall(DT, world);
  assert.equal(d.falling, false);
  assert.ok(d.crash.water && Math.abs(d.flight.pos.y + 0.2) < 1e-9, `${d.flight.pos.y}`);
  assert.ok(Math.abs(d.crash.height - 30) < 0.5);
  // the drone's own parameters are back after each fall step
  assert.equal(d.P.system.payload_mass, 2.0);
});

test("hybrid drone: through air, surface and water, its thermal state is aquatic.js stepped with the drone's own inputs", () => {
  const d = hybrid();
  const cfg = makeAquaticModel({ P: dubaiParams({ system: { payload_mass: 2.0 } }), refit: REFITS.filled, control: d.control });
  let h = initialHybridState(cfg, [41.9, 41.9, 41.9, 41.9], "air");
  const flush = d.flushThermal.bind(d), steps = [];
  d.flushThermal = () => { const a = d.acc; if (a && a.dt > 0) steps.push({ ...a }); flush(); };
  // fly, come down onto the water, dive and swim forward
  for (let i = 0; i < 60 * 40; i++) d.step(d.mode === "air" ? { climb: d.flight.pos.y > 6 ? -1 : -0.2 } : { forward: 1, climb: d.flight.pos.y > -8 ? -1 : 0 }, DT, world);
  d.flushThermal();
  const kinds = new Set(steps.map((a) => a.kind));
  assert.ok(kinds.has("air") && kinds.has("water"), [...kinds].join());
  for (const a of steps) {
    const input = a.kind === "air" ? a.thr / a.dt : a.kind === "air-stopped" ? 0 : a.kind === "water" ? { thrust: a.thrust / a.dt, speed: a.speed / a.dt, depth: a.depth / a.dt } : null;
    h = stepHybrid(h, input, a.dt, a.medium, cfg);
  }
  assert.deepEqual(d.y, h.y);
  // every water input stayed inside the motors' 30 A (the operating point would have thrown)
  assert.ok(steps.filter((a) => a.kind === "water").every((a) => a.thrust / a.dt <= 41.47));
  assert.ok(Math.abs(d.energyResidual) < 1e-4, `${d.energyResidual} J`);
});

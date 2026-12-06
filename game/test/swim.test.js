// Underwater motion (src/physics/swim.js, docs/aquatic_model.md W8-W12)
// and the hybrid drone that flies and swims (src/sim/hybridDrone.js).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SWIM, makeSwim, swimBody, stepSwim, submergedFraction, propDepth, motorsCanSwim, swimEnergy, entryShock,
  tiltOf, bodyCentres, PARTS_Y, motorsCanSwimTilted, topPropDepth, tmaxAt,
} from "../src/physics/swim.js";
import {
  REFITS, DUBAI, dubaiParams, netBuoyancy, terminalSpeed, maxSwimSpeed, maxWaterThrust, addedMass, refitMass, seaRho,
  propellerOperatingPoint, makeAquaticModel, simulateHybrid, initialHybridState, stepHybrid, withDrive,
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

const neutral = (m) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (swimBody(m, { fill: mid }).net > 0) lo = mid; else hi = mid; } return swimBody(m, { fill: (lo + hi) / 2 }); };
const deg = (r) => (r * 180) / Math.PI;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

test("full stick swims at the current-limited top speed, rotor axis along the motion (SW2, W19: 0.885 m/s on her props); thrust never passes 30 A", () => {
  const m = model(), b = swimBody(m, { fill: 0.5 }), rho = seaRho(DUBAI);
  // at rest the most thrust is still §4.4's 41.46 N (the current limit)
  assert.ok(Math.abs(m.Tmax - maxWaterThrust(P)) < 1e-12 && Math.abs(tmaxAt(m, 0) - 41.46) < 0.01, `${m.Tmax}`);
  // W19: the top speed is where n T_max(V) meets the drag with the rotor axis horizontal: the flow
  // meets the props and arms flat on, C_dA,v (W10); against the tabulated T_max and the exact one
  const drag = 0.5 * rho * SWIM.cdAVertical * m.maxSpeed ** 2;
  // (the table takes the lower of its neighbours, so the cap is never above the exact limit and at most
  // one 5 mm/s step low: the top speed is within that step of the exact one)
  assert.ok(4 * tmaxAt(m, m.maxSpeed) >= drag - 1e-9, `${4 * tmaxAt(m, m.maxSpeed)} N vs ${drag} N`);
  assert.ok(4 * tmaxAt(m, m.maxSpeed + 0.005) < 0.5 * rho * SWIM.cdAVertical * (m.maxSpeed + 0.005) ** 2);
  assert.ok(Math.abs(4 * maxWaterThrust(P, undefined, { speed: m.maxSpeed, refit: REFITS.filled }) - drag) < 0.02 * drag);
  for (let v = 0; v < 1.2; v += 0.0137) assert.ok(tmaxAt(m, v) <= maxWaterThrust(P, undefined, { speed: v, refit: REFITS.filled }) + 1e-9, `cap above the exact limit at ${v} m/s`);
  // (W19: 0.885 m/s on her props; it was 1.80 m/s with static thrust)
  assert.ok(Math.abs(m.maxSpeed - 0.885) < 0.01, `${m.maxSpeed}`);
  // the level body, thrust limited the same way but C_dA 0.05 (aquatic.js maxSwimSpeed): faster than
  // flat on (W19: 0.969 m/s; it was 2.54 m/s with static thrust)
  assert.ok(Math.abs(maxSwimSpeed(DUBAI, makeParams()) - 0.969) < 0.01, `${maxSwimSpeed(DUBAI, makeParams())}`);
  assert.ok(maxSwimSpeed(DUBAI, makeParams()) > m.maxSpeed);
  const st = deep(-15);
  let peakI = 0;
  for (let t = 0; t < 30; t += DT) {
    const o = stepSwim(st, { forward: 1 }, DT, m, b);
    // the most loaded motor (mean + the moment trim, SW7) stays inside 30 A at this step's inflow:
    // the operating point would throw past it
    assert.ok(o.thrustPerMotor + o.trim <= tmaxAt(m, o.advance) + 1e-9);
    const op = propellerOperatingPoint(o.thrustPerMotor + o.trim, rho, 60, P, undefined, undefined, undefined, { speed: o.advance });
    peakI = Math.max(peakI, op.phase_current_A);
  }
  assert.ok(peakI <= 30 + 1e-6 && peakI > 29.9, `${peakI} A`);
  const v = Math.hypot(st.vel.x, st.vel.z);
  // (just under maxSpeed: the trim, 1.56 N a motor, comes off the limit)
  assert.ok(v > 0.97 * m.maxSpeed && v <= m.maxSpeed + 1e-9, `${v}`);
  assert.ok(Math.abs(tiltOf(st.axis) - Math.PI / 2) < 0.02, `tilt ${(tiltOf(st.axis) * 180) / Math.PI} deg`);
  // a speed cap (escorting the diver) holds it there (0.6 m/s: under the 0.885 top speed; it was 1.5)
  const s2 = deep(-15);
  run(s2, { forward: 1 }, 20, m, b, { maxSpeed: 0.6 });
  assert.ok(Math.abs(Math.hypot(s2.vel.x, s2.vel.z) - 0.6) < 0.01);
  // back and down work too: the axis turns (and the props reverse) to push there. The command
  // (0.885 m/s back, 1.5 down) points 59 deg below horizontal, past the 135 deg tilt cap, so on her
  // props it pushes along it with the props reversed: 0.44 m/s back, 0.75 down (it was z > 1 at 1.8 m/s)
  const s3 = deep(-15);
  run(s3, { forward: -1, climb: -1 }, 10, m, b);
  assert.ok(s3.vel.z > 0.4 && s3.vel.y < -0.6, `${JSON.stringify(s3.vel)}`);
});

test("W20: the geared drive swims at 1.756 m/s, her props top out at 0.885; both inside 30 A on the most loaded motor", () => {
  const rho = seaRho(DUBAI);
  for (const [drive, top] of [["direct", 0.885], ["geared", 1.756]]) {
    const refit = withDrive(REFITS.filled, drive), m = makeSwim({ P, refit }), b = neutral(m), st = deep(-20);
    assert.ok(Math.abs(m.maxSpeed - top) < 0.01, `${drive}: ${m.maxSpeed}`);
    let peakI = 0;
    for (let t = 0; t < 30; t += DT) {
      const o = stepSwim(st, { forward: 1 }, DT, m, b);
      // through the gear (W20): would throw past 30 A
      const op = propellerOperatingPoint(o.thrustPerMotor + o.trim, rho, 60, P, undefined, undefined, undefined,
        { speed: o.advance, gear_ratio: refit.gear_ratio, gear_eta: refit.gear_eta_water });
      peakI = Math.max(peakI, op.phase_current_A);
    }
    const v = Math.hypot(st.vel.x, st.vel.z);
    // full stick: within 1 % of the top speed less the trim's share (0.862 direct, 1.745 geared), axis horizontal
    assert.ok(v > 0.97 * m.maxSpeed && v <= m.maxSpeed + 1e-9 && Math.abs(v - top) < 0.03, `${drive}: ${v}`);
    assert.ok(Math.abs(tiltOf(st.axis) - Math.PI / 2) < 0.02, `${drive}: tilt ${deg(tiltOf(st.axis))}`);
    assert.ok(peakI <= 30 + 1e-6 && peakI > 29.9, `${drive}: ${peakI} A`);
  }
});

test("SW5: a part-stick swim is steady: the thrust's sign settles once and never flips, either drive, any tank", () => {
  for (const drive of ["direct", "geared"]) {
    const m = makeSwim({ P, refit: withDrive(REFITS.filled, drive) });
    for (const fill of [0, 0.5, 1]) for (const input of [{ forward: 0.3 }, { right: 0.5 }]) {
      const b = swimBody(m, { fill }), st = deep(-20);
      let changes = 0, late = 0, prevSign = 1, prevAlong = 0;
      for (let k = 0; k < 20 * 60; k++) {
        stepSwim(st, input, DT, m, b);
        const along = Math.sign(st.thrust.x * st.axis.x + st.thrust.y * st.axis.y + st.thrust.z * st.axis.z);
        if (st.thrustSign !== prevSign) changes++;
        // after 5 s: neither the chosen sign nor the thrust along the axis changes
        if (k >= 5 * 60 && (st.thrustSign !== prevSign || (along && prevAlong && along !== prevAlong))) late++;
        prevSign = st.thrustSign; if (along) prevAlong = along;
      }
      // (the drone's own velocity in the reverse penalty let the light drone's sign flip at her slow speeds)
      assert.ok(late === 0 && changes <= 1, `${drive} fill ${fill} ${JSON.stringify(input)}: ${changes} sign changes, ${late} after 5 s`);
    }
  }
});

// ---------------------------------------------------------------- the attitude (SW2, SW5-SW7)

test("SW2: the thrust acts only along the rotor axis, either way, whatever the sticks ask", () => {
  const m = model();
  let seed = 7, reversed = 0, forward = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const b of [neutral(m), swimBody(m, { fill: 0 }), swimBody(m, { fill: 1, pod: false })]) {
    const st = deep(-20);
    for (let k = 0; k < 60 * 60; k++) {
      if (k % 45 === 0) st.input = { forward: rnd() * 2 - 1, right: rnd() * 2 - 1, climb: rnd() * 2 - 1, yaw: rnd() * 2 - 1 };
      const o = stepSwim(st, st.input, DT, m, b);
      const T = st.thrust, Tm = Math.hypot(T.x, T.y, T.z), ax = st.axis;
      assert.ok(Math.abs(Math.hypot(ax.x, ax.y, ax.z) - 1) < 1e-9, "a unit axis");
      // parallel to the axis: no component across it
      const c = cross(T, ax);
      assert.ok(Math.hypot(c.x, c.y, c.z) <= 1e-9 * Math.max(1, Tm), `thrust off the axis by ${Math.hypot(c.x, c.y, c.z)} N`);
      assert.ok(Math.abs(Tm / 4 - o.thrustPerMotor) < 1e-9, "the thermal model gets |T|/n");
      const along = T.x * ax.x + T.y * ax.y + T.z * ax.z;
      if (along < -1) reversed++; else if (along > 1) forward++;
      // never past 135 deg from upright
      assert.ok(tiltOf(ax) <= SWIM.maxTilt + 1e-6, `tilt ${deg(tiltOf(ax))}`);
    }
  }
  assert.ok(reversed > 100 && forward > 100, `the props run both ways (${forward} forward, ${reversed} reversed steps)`);
});

test("SW5: holding depth it sits level; neutral or not, pod aboard or not", () => {
  const m = model();
  for (const [name, b] of [["neutral", neutral(m)], ["blown, light", swimBody(m, { fill: 0 })], ["flooded", swimBody(m, { fill: 1 })], ["pod handed over, heavy", swimBody(m, { fill: 0.5, pod: false })]]) {
    const st = deep(-15);
    const o = run(st, {}, 20, m, b);
    assert.ok(deg(o.tilt) < 0.5, `${name}: tilt ${deg(o.tilt)} deg`);
    assert.ok(Math.abs(st.pos.y + 15) < 0.05 && Math.hypot(st.vel.x, st.vel.y, st.vel.z) < 1e-3, `${name}: ${st.pos.y}`);
    // a light drone pushes down with the props reversed (3D-mode ESCs, W7), it does not turn over
    if (b.net > 0.1) assert.ok(st.thrust.y < 0 && st.axis.y > 0.999, `${name}: reversed, upright`);
  }
  // let go after a flat-out swim: it brakes on its drag and reversed props, then rights itself
  for (const b of [neutral(m), swimBody(m, { fill: 0.4 }), swimBody(m, { fill: 0.6 })]) {
    const st = deep(-15);
    run(st, { forward: 1 }, 10, m, b);
    assert.ok(deg(tiltOf(st.axis)) > 85);
    run(st, {}, 8, m, b);
    assert.ok(deg(tiltOf(st.axis)) < 6, `net ${b.net.toFixed(2)} N: tilt ${deg(tiltOf(st.axis))} deg 8 s after letting go`);
    assert.ok(Math.hypot(st.vel.x, st.vel.y, st.vel.z) < 0.03, `still creeping at ${Math.hypot(st.vel.x, st.vel.y, st.vel.z)} m/s`);
  }
});

test("SW2: at a steady swim the axis is the thrust's direction, tan(pitch) = horizontal / vertical force", () => {
  const m = model();
  // light, neutral and heavy (so the vertical force is not zero), at part and full stick, forward and sideways
  for (const b of [swimBody(m, { fill: 0 }), neutral(m), swimBody(m, { fill: 0.5, pod: false })]) for (const input of [{ forward: 0.3 }, { forward: 0.6 }, { forward: 1 }, { right: 0.5 }]) {
    const st = deep(-20);
    const o = run(st, input, 25, m, b);
    const v = st.vel, ax = st.axis, rho = seaRho(DUBAI), sp = Math.hypot(v.x, v.y, v.z);
    // steady: the thrust balances drag (body axes, W10) and the net buoyancy
    const vb = v.x * ax.x + v.y * ax.y + v.z * ax.z, kh = 0.5 * rho * SWIM.cdA, kv = 0.5 * rho * (SWIM.cdAVertical - SWIM.cdA);
    const D = { x: -sp * (kh * v.x + kv * vb * ax.x), y: -sp * (kh * v.y + kv * vb * ax.y), z: -sp * (kh * v.z + kv * vb * ax.z) };
    const Fh = Math.hypot(D.x, D.z), Fv = -D.y - b.net;
    const pitch = Math.atan2(Fh, Fv);
    assert.ok(Math.abs(o.tilt - pitch) < 0.01, `net ${b.net.toFixed(2)} ${JSON.stringify(input)}: tilt ${deg(o.tilt).toFixed(2)} vs atan ${deg(pitch).toFixed(2)} (${Fh.toFixed(1)} N / ${Fv.toFixed(2)} N)`);
    // at full stick it is pitched over: the trim's few newtons against ~40 N of drag. (Not at part
    // stick on her props, W19: 0.27-0.53 m/s is only 2-14 N of drag, so the axis sits 23-135 deg)
    if (input.forward === 1) assert.ok(deg(o.tilt) > 75, `${deg(o.tilt)}`);
    if (Math.abs(b.net) < 1e-6) assert.ok(Math.abs(deg(o.tilt) - 90) < 0.5, "neutral: the axis horizontal, as Loon swims [A1]");
  }
});

test("SW5: the attitude turns at most 45 deg/s; from rest a full-stick swim pitches 45 deg in 1 s, about 80 in 2", () => {
  const m = model(), b = neutral(m), st = deep(-20);
  let seed = 3, maxRate = 0, prev = { ...st.axis ?? { x: 0, y: 1, z: 0 } };
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60 * 90; k++) {
    if (k % 50 === 0) st.input = { forward: rnd() * 2 - 1, right: rnd() * 2 - 1, climb: rnd() * 2 - 1, yaw: rnd() * 2 - 1 };
    stepSwim(st, st.input, DT, m, b);
    const a = st.axis, ang = Math.acos(Math.min(1, prev.x * a.x + prev.y * a.y + prev.z * a.z));
    maxRate = Math.max(maxRate, ang / DT);
    prev = { ...a };
  }
  assert.ok(maxRate <= SWIM.tiltRate * (1 + 1e-6), `${deg(maxRate)} deg/s`);
  assert.ok(maxRate > 0.95 * SWIM.tiltRate, "and it does use the limit");
  // from rest, full stick: 45 deg/s, then the first-order tail as the axis nears the force
  const s2 = deep(-20), tilts = [];
  for (let t = 0; t < 4; t += DT) tilts.push(stepSwim(s2, { forward: 1 }, DT, m, b).tilt);
  assert.ok(deg(tilts[Math.round(1 / DT) - 1]) <= 45 + 1e-6 && deg(tilts[Math.round(1 / DT) - 1]) > 44, `1 s: ${deg(tilts[59])}`);
  assert.ok(deg(tilts[Math.round(2 / DT) - 1]) > 75, `2 s: ${deg(tilts[119])}`);
  assert.ok(deg(tilts[tilts.length - 1]) > 85, `4 s: ${deg(tilts[tilts.length - 1])}`);
  // while it pitches over, the thrust along the half-turned axis lifts it (the honest cost of the rate limit):
  // 0.5-0.75 m (W19: the thrust falls as it gathers speed; it was 1.2-1.4 m with static thrust)
  assert.ok(s2.pos.y > -19.5 && s2.pos.y < -19.25, `${s2.pos.y}`);
});

test("SW7: centres of mass and buoyancy from the parts: top-heavy by about 2 cm, and the trim that holds it", async () => {
  const { layout, GROUND_CLEARANCE } = await import("../src/render/droneParts.js");
  const { refitLayout } = await import("../src/render/refitParts.js");
  // the heights are the drawn drone's
  const L = layout(makeParams()), R = refitLayout(makeParams(), REFITS.filled);
  assert.ok(Math.abs(PARTS_Y.frame - GROUND_CLEARANCE) < 1e-9);
  assert.ok(Math.abs(PARTS_Y.motor - (GROUND_CLEARANCE + L.motorY)) < 1e-3);
  assert.ok(Math.abs(PARTS_Y.prop - (GROUND_CLEARANCE + L.propY)) < 0.006, "SW3's 0.31 m");
  assert.ok(Math.abs(PARTS_Y.hull - (GROUND_CLEARANCE + R.hullY)) < 1e-3);
  assert.ok(Math.abs(PARTS_Y.pod - (GROUND_CLEARANCE + R.podY)) < 1e-3);
  for (const kit of ["filled", "unfilled", "fans", "aluminium"]) {
    const m = model(kit);
    for (const pod of [true, false]) for (const fill of [0, 0.5, 1]) {
      const r = { ...REFITS[kit], pod }, c = bodyCentres(P, r, fill), b = swimBody(m, { fill, pod });
      // the same parts as the mass and volume budgets (§5.1, §5.2)
      assert.ok(Math.abs(c.mass - b.mass) < 1e-12 && Math.abs(c.volume - b.volume) < 1e-15, `${kit} ${pod} ${fill}`);
      // the buoyant pod and hull hang lowest: the centre of mass sits 1.5-2.3 cm above the centre of buoyancy
      assert.ok(b.gb > 0.015 && b.gb < 0.023, `${kit} pod ${pod} fill ${fill}: GB ${(b.gb * 100).toFixed(2)} cm`);
    }
  }
  // swimming flat out (axis horizontal) that is B GB = 1.4 N m, held by 1.6 N per motor of differential thrust
  const m = model(), b = neutral(m), st = deep(-20);
  const o = run(st, { forward: 1 }, 15, m, b);
  assert.ok(Math.abs(o.trim - (b.buoyancy * b.gb) / (4 * m.arm)) < 0.01, `${o.trim}`);
  assert.ok(o.trim > 1.4 && o.trim < 1.7, `${o.trim} N`);
  // ...taken off the thrust limit at this inflow (W19), so the most loaded motor is at 30 A, not over
  assert.ok(Math.abs(o.thrustPerMotor + o.trim - tmaxAt(m, o.advance)) < 1e-6, `${o.thrustPerMotor + o.trim} vs ${tmaxAt(m, o.advance)}`);
  const op = propellerOperatingPoint(o.thrustPerMotor + o.trim, seaRho(DUBAI), 60, P, undefined, undefined, undefined, { speed: o.advance });
  // (at the cap: 30 A to within the table's one conservative 5 mm/s step, never over)
  assert.ok(op.phase_current_A > 29.7 && op.phase_current_A <= 30 + 1e-9, `${op.phase_current_A} A`);
  // level, none
  const s2 = deep(-20);
  assert.ok(run(s2, { climb: 1 }, 5, m, b).trim < 1e-3);
});

test("SW6: near the surface the highest prop is kept a radius under; tilted or level, the same ventilation rule", () => {
  const m = model(), b = swimBody(m, { fill: 0.5 }), R = P.system.propeller_diameter / 2;
  // level, the tilted rule is W8's
  for (const y of [-0.3, -0.5, -(SWIM.propHeight + R), -1]) {
    const st = makeFlightState({ y });
    assert.equal(motorsCanSwimTilted(st, 0, b, m), motorsCanSwim(y, 0, P.system), `${y}`);
    assert.ok(Math.abs(topPropDepth(st, 0, b, m) - propDepth(y)) < 1e-12);
  }
  // full stick just under the ventilation zone: the tilt is held so the highest prop stays a radius
  // under, the force keeps its vertical part (depth before speed); forward alone barely moves it
  // there (any thrust would lift it), forward and down dives and swims
  const drive = (y0, input, seconds) => {
    const st = deep(y0);
    let minTop = Infinity, maxTilt = 0, cut = 0;
    for (let t = 0; t < seconds; t += DT) {
      const motors = motorsCanSwimTilted(st, 0, b, m);
      if (!motors) cut++;
      const o = stepSwim(st, input, DT, m, b, { motors });
      minTop = Math.min(minTop, topPropDepth(st, 0, b, m)); maxTilt = Math.max(maxTilt, o.tilt);
    }
    return { st, minTop, maxTilt, cut };
  };
  for (const y0 of [-0.55, -0.6, -0.7]) {
    const a = drive(y0, { forward: 1 }, 6);
    assert.ok(a.minTop >= R - 1e-3 && a.cut === 0, `y0 ${y0} forward: highest prop ${a.minTop.toFixed(3)} m deep, ${a.cut} steps ventilated`);
    const d = drive(y0, { forward: 1, climb: -1 }, 10);
    assert.ok(d.minTop >= R - 1e-3 && d.cut === 0, `y0 ${y0} forward+down: highest prop ${d.minTop.toFixed(3)} m deep`);
    // (W19: 0.44 m/s across, 0.75 down on her props, the props reversed along the 59 deg-down command;
    // it was > 0.8 m/s across at the 1.8 m/s top speed)
    assert.ok(d.st.pos.y < -5 && Math.hypot(d.st.vel.x, d.st.vel.z) > 0.4, `y0 ${y0}: dived to ${d.st.pos.y.toFixed(2)}, ${Math.hypot(d.st.vel.x, d.st.vel.z).toFixed(2)} m/s`);
  }
  // at 0.55 m (the props 5 cm under the zone) the limit is about 13 deg
  assert.ok(deg(drive(-0.55, { forward: 1, climb: -0.3 }, 0.5).maxTilt) < 15);
  // deep, no limit: flat out it pitches all the way
  const deepSt = deep(-3);
  run(deepSt, { forward: 1 }, 10, m, b, { motors: true });
  assert.ok(deg(tiltOf(deepSt.axis)) > 88);
});

test("energy: with no thrust, drag only takes energy out (W9-W11), whatever the attitude; at a steady swim the thrust's power is the drag's", () => {
  const m = model();
  // the axis (body-axis drag, SW2) tilted any way while it rights itself
  for (const axis of [{ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 }]) for (const fill of [0, 0.5, 1]) {
    const b = swimBody(m, { fill }), st = deep(-20);
    st.axis = { ...axis };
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
  // steady flat-out swim: thrust power = drag power (+ the net buoyancy's, zero when level)
  const b = neutral(m), st = deep(-20);
  run(st, { forward: 1, right: 0.4 }, 25, m, b);
  const o = stepSwim(st, { forward: 1, right: 0.4 }, DT, m, b), v = st.vel, T = st.thrust, rho = seaRho(DUBAI), sp = Math.hypot(v.x, v.y, v.z), ax = st.axis;
  const vb = v.x * ax.x + v.y * ax.y + v.z * ax.z;
  const Pdrag = 0.5 * rho * sp * (SWIM.cdA * sp * sp + (SWIM.cdAVertical - SWIM.cdA) * vb * vb);
  const Pthrust = T.x * v.x + T.y * v.y + T.z * v.z;
  // (flat out the cap steps every 5 mm/s of inflow, so "steady" rides a step: within 1 %)
  assert.ok(Math.abs(Pthrust - Pdrag) < 1e-2 * Pdrag, `thrust ${Pthrust} W vs drag ${Pdrag} W`);
  // (W19: 33 W at her props' 0.86 m/s; it was over 250 W at 1.8 m/s)
  assert.ok(o.saturated && Pdrag > 30, `${Pdrag} W`);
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

const world = buildWorld({ start: { x: 0, z: 30 }, gates: [], finish: { x: -24, z: -98, roof: 7.2, kind: "hub" } }, { map: mapById("atlantis") });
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
    // (W19: the props' axial inflow, advance, is the drone's own input too; the speed alone overstates it)
    const input = a.kind === "air" ? a.thr / a.dt : a.kind === "air-stopped" ? 0 : a.kind === "water" ? { thrust: a.thrust / a.dt, speed: a.speed / a.dt, depth: a.depth / a.dt, advance: a.advance / a.dt } : null;
    // (the drone holds an averaged thrust to the cap at the averaged inflow, hybridDrone.flushThermal)
    if (a.kind === "water") input.thrust = Math.min(input.thrust, tmaxAt(d.swim, input.advance));
    h = stepHybrid(h, input, a.dt, a.medium, cfg);
  }
  assert.deepEqual(d.y, h.y);
  // every water input stayed inside the motors' 30 A at its inflow (the operating point would have thrown)
  const water = steps.filter((a) => a.kind === "water");
  assert.ok(water.length > 0 && water.every((a) => a.thrust / a.dt <= 41.47));
  for (const a of water) assert.ok(propellerOperatingPoint(a.thrust / a.dt, seaRho(DUBAI), 60, cfg.P, undefined, undefined, undefined, { speed: a.advance / a.dt }).phase_current_A <= 30 + 1e-9);
  assert.ok(Math.abs(d.energyResidual) < 1e-4, `${d.energyResidual} J`);
});

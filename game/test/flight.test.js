// Flight dynamics tests: equilibrium, limits, edge cases.

import { test } from "node:test";
import assert from "node:assert/strict";

import { makeParams, aircraftMass } from "../src/physics/params.js";
import { makeFlightState, stepFlight, hoverThrottle, thrustLimits, attitude, FLIGHT } from "../src/physics/flight.js";
import { THROTTLE_MIN, THROTTLE_MAX } from "../src/physics/params.js";

const DT = 1 / 60;

function fly(state, input, seconds, P, ground) {
  const throttles = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) throttles.push(stepFlight(state, input, DT, P, ground));
  return throttles;
}

test("parked drone keeps motors stopped (throttle 0) until climb is commanded", () => {
  const P = makeParams();
  const s = makeFlightState();
  const thr = fly(s, { forward: 1, right: 1, yaw: 0 }, 2, P);
  assert.ok(thr.every((t) => t === 0));
  assert.equal(s.airborne, false);
  assert.equal(s.pos.x, 0);
});

test("hover settles exactly at the published-data hover throttle (5.70 kg -> 0.5697)", () => {
  const P = makeParams();
  assert.ok(Math.abs(aircraftMass(P) - 5.70468) < 1e-5);
  const s = makeFlightState();
  fly(s, { climb: 1 }, 3, P);
  const thr = fly(s, { climb: 0 }, 8, P);
  const last = thr[thr.length - 1];
  assert.ok(Math.abs(last - hoverThrottle(P)) < 1e-4, `hover throttle ${last} vs ${hoverThrottle(P)}`);
  assert.ok(Math.abs(hoverThrottle(P) - 0.569733) < 1e-5);
  assert.ok(Math.abs(s.vel.y) < 1e-3, "vertical speed ~0 in hover");
});

test("throttle never leaves the published data range while airborne", () => {
  const P = makeParams();
  const s = makeFlightState();
  const inputs = [
    { climb: 1 }, { forward: 1, climb: 1 }, { forward: -1, right: 1 }, { climb: -1 },
    { forward: 1, climb: -1 }, { right: -1, yaw: 1 }, {},
  ];
  for (const inp of inputs) {
    const thr = fly(s, inp, 4, P, () => 0);
    for (const t of thr) {
      if (t === 0) continue; // landed
      assert.ok(t >= THROTTLE_MIN && t <= THROTTLE_MAX && Number.isFinite(t), `throttle ${t}`);
    }
  }
});

test("climb: spin-up thrust matches m(g + a_cmd); climb rate respects the command", () => {
  const P = makeParams();
  const s = makeFlightState();
  const thr = fly(s, { climb: 1 }, DT, P); // exactly one step
  // First step: a = 4 m/s / 0.6 s = 6.67 m/s^2 -> T = m (g + a) = 94.0 N < 102.8 N max
  const m = aircraftMass(P);
  const expectedT = m * (9.81 + FLIGHT.maxClimbRate / FLIGHT.velocityTau);
  assert.ok(Math.abs(Math.hypot(s.thrust.x, s.thrust.y, s.thrust.z) - expectedT) < 1e-9, "thrust = m(g+a)");
  assert.ok(thr[0] > hoverThrottle(P) && thr[0] < THROTTLE_MAX);
  // Heavy payload: the same command now saturates at 100 % throttle.
  const H = makeParams({ system: { payload_mass: 3.5 } });
  const sh = makeFlightState();
  assert.equal(fly(sh, { climb: 1 }, 0.05, H)[0], THROTTLE_MAX, "heavy drone saturates");
  fly(s, { climb: 1 }, 6, P);
  assert.ok(Math.abs(s.vel.y - FLIGHT.maxClimbRate) < 0.05, `climb rate ${s.vel.y}`);
});

test("below the lowest test point: dynamics may brake to idle (F3b), thermal stays at 0.50 (F3)", () => {
  const P = makeParams();
  const s = makeFlightState();
  fly(s, { climb: 1 }, 10, P);
  fly(s, {}, 8, P); // settle into hover so no climb-power (F7) is involved
  const thr = fly(s, { climb: -1 }, 0.5, P);
  assert.ok(thr.every((t) => t >= THROTTLE_MIN - 1e-12), "thermal never sees throttle below the data");
  assert.ok(thr.some((t) => t === THROTTLE_MIN), "held at the 0.50 point while braking");
  assert.ok(s.belowData, "flagged as below the test data");
  const { min, dataMin } = thrustLimits(P);
  assert.ok(min < dataMin);
  // idle = straight-line extension of the first data segment to throttle 0.30
  const k = P.system.n_motors * P.system.newtons_per_kgf;
  assert.ok(Math.abs(min / k - (1.25 - ((1.63 - 1.25) / 0.15) * 0.2)) < 1e-12);
  const aMax = (aircraftMass(P) * 9.81 - min) / aircraftMass(P);
  assert.ok(aMax > 3 && aMax < 6, `max sink acceleration ${aMax} m/s^2`);
});

test("releasing climb stops the drone within a few metres (playability, 1.4-4.0 kg)", () => {
  for (const payload of [1.4, 2.0, 3.0, 4.0]) {
    const P = makeParams({ system: { payload_mass: payload } });
    const s = makeFlightState();
    fly(s, { climb: 1 }, 6, P);
    const y0 = s.pos.y;
    fly(s, {}, 6, P);
    assert.ok(s.pos.y - y0 < 3.5, `${payload} kg overshoot ${s.pos.y - y0} m`);
    assert.ok(Math.abs(s.vel.y) < 0.1);
  }
});

test("forward flight tilts nose-down, needs more throttle than hover, tilt <= 35 deg", () => {
  const P = makeParams();
  const s = makeFlightState();
  fly(s, { climb: 1 }, 3, P);
  fly(s, {}, 5, P); // settle into hover first
  const thr = fly(s, { forward: 1 }, 1.0, P);
  const att = attitude(s);
  assert.ok(att.pitch < 0, "nose down when accelerating forward (heading -z)");
  assert.ok(Math.abs(att.pitch) <= FLIGHT.maxTiltRad + 1e-9);
  assert.ok(Math.max(...thr) > hoverThrottle(P));
  fly(s, { forward: 1 }, 12, P);
  const speed = Math.hypot(s.vel.x, s.vel.z);
  assert.ok(speed > 14 && speed <= FLIGHT.maxHorizontalSpeed + 0.05, `cruise speed ${speed}`);
  assert.ok(s.vel.z < 0 && Math.abs(s.vel.x) < 1e-6, "flies along heading");
});

test("heavier payload raises the hover throttle (mass -> heat link)", () => {
  const light = makeParams({ system: { payload_mass: 1.5 } });
  const heavy = makeParams({ system: { payload_mass: 3.5 } });
  assert.ok(hoverThrottle(heavy) > hoverThrottle(light));
  // Without enough payload the hover point falls below the published
  // data (T < 1.25 kgf per motor), which the game must not allow.
  assert.ok(Number.isNaN(hoverThrottle(makeParams({ system: { payload_mass: 0 } }))));
});

test("landing: touching down slowly stops the motors; ground is never penetrated", () => {
  const P = makeParams();
  const s = makeFlightState();
  fly(s, { climb: 1 }, 2, P);
  const thr = fly(s, { climb: -1 }, 30, P);
  assert.equal(s.airborne, false);
  assert.equal(thr[thr.length - 1], 0);
  assert.equal(s.pos.y, 0);
});

test("rooftop ground function: drone lands on a raised surface", () => {
  const P = makeParams();
  const roof = (x, z) => (Math.abs(x) < 50 && Math.abs(z) < 50 ? 20 : 0);
  const s = makeFlightState({ y: 20 });
  fly(s, { climb: 1 }, 3, P, roof);
  fly(s, { climb: -1 }, 20, P, roof);
  assert.equal(s.pos.y, 20);
  assert.equal(s.airborne, false);
});

test("deterministic: identical inputs give identical trajectories", () => {
  const P = makeParams();
  const a = makeFlightState(), b = makeFlightState();
  const seq = [{ climb: 1 }, { forward: 1, yaw: 0.5 }, { right: -1, climb: -0.3 }];
  for (const inp of seq) { fly(a, inp, 2, P); fly(b, inp, 2, P); }
  assert.deepEqual(a, b);
});

// ---------------- F7: momentum-theory climb power ----------------
import { climbPowerRatio, powerForThrustAndClimb, maxThrustPerMotorAtClimb } from "../src/physics/flight.js";
import { propulsion, throttleForThrust } from "../src/physics/thermal.js";
import { propellerDiskArea } from "../src/physics/params.js";

test("F7: climb power ratio is 1 in hover and matches momentum theory", () => {
  const P = makeParams();
  const T = (aircraftMass(P) * 9.81) / 4;
  assert.equal(climbPowerRatio(T, 0, P), 1);
  const vh = Math.sqrt(T / (2 * 1.184 * propellerDiskArea(P.system)));
  // Closed form for Vc = vh: 1/2 + sqrt(1/4 + 1)
  assert.ok(Math.abs(climbPowerRatio(T, vh, P) - (0.5 + Math.sqrt(1.25))) < 1e-12);
  // Ideal climb power is never less than the work rate T*Vc
  for (const vc of [0.5, 2, 4, 8]) assert.ok(climbPowerRatio(T, vc, P) * T * vh >= T * vc);
});

test("F7: a steady 4 m/s climb needs more throttle than hover; hover is unchanged", () => {
  const P = makeParams();
  const s = makeFlightState();
  fly(s, { climb: 1 }, 8, P);
  const thrClimb = fly(s, { climb: 1 }, 1, P).at(-1);
  assert.ok(Math.abs(s.vel.y - 4) < 0.01, "steady climb");
  fly(s, {}, 8, P);
  const thrHover = fly(s, {}, 1, P).at(-1);
  assert.ok(Math.abs(thrHover - hoverThrottle(P)) < 1e-4, `hover ${thrHover}`);
  assert.ok(thrClimb > thrHover + 0.05, `climb ${thrClimb} vs hover ${thrHover}`);
});

test("F7: climb throttle delivers exactly static power x momentum-theory ratio", () => {
  const P = makeParams();
  const s = makeFlightState();
  fly(s, { climb: 1 }, 8, P);
  const thr = fly(s, { climb: 1 }, DT, P)[0];
  const T = Math.hypot(s.thrust.x, s.thrust.y, s.thrust.z) / 4;
  const pStatic = propulsion(throttleForThrust(T, P.system), P.system).power;
  const pClimb = propulsion(thr, P.system).power;
  // vAxial is taken before the step, when vy was ~4 m/s
  assert.ok(Math.abs(pClimb / pStatic - climbPowerRatio(T, 4, P)) < 1e-4, `ratio ${pClimb / pStatic}`);
});

test("F7: power cap — a heavy drone climbs slower and never exceeds 100 % throttle", () => {
  // 5.5 kg payload -> 9.2 kg aircraft, thrust-to-weight 1.14
  const H = makeParams({ system: { payload_mass: 5.5 } });
  const s = makeFlightState();
  const thr = fly(s, { climb: 1 }, 15, H);
  assert.ok(thr.every((t) => t <= 1.0 + 1e-12 && t >= 0.5));
  assert.ok(s.vel.y < 4 && s.vel.y > 0.5, `power-limited climb rate ${s.vel.y}`);
  assert.ok(Math.abs(thr.at(-1) - 1.0) < 1e-9, `throttle ${thr.at(-1)}`);
  // At the steady power-limited climb, the thrust equals the cap and
  // the cap's power equals the published maximum.
  const vAx = s.vel.y;
  const cap = maxThrustPerMotorAtClimb(vAx, H);
  assert.ok(Math.abs(powerForThrustAndClimb(cap, vAx, H) - 415.14) < 1e-6);
});

// ------------------------------------------------------------ F8 wind (PosHold)
// A deflected stick flies relative to the AIR (the steady state of a
// lean-angle stick, as ArduPilot's PosHold mode); centred, the autopilot
// holds the ground position. Calm air must be untouched, bit for bit.
const windFly = (wind, script, P = makeParams({ system: { payload_mass: 2.1 } })) => {
  const s = makeFlightState({ y: 20 }); s.airborne = true;
  const thr = [];
  for (let i = 0; i < script.length; i++) thr.push(stepFlight(s, script[i], DT, P, () => 0, wind));
  return { s, thr };
};
// every stick size, including those inside the PosHold blend (< FLIGHT.airStick)
const SCRIPT = Array.from({ length: 1800 }, (_, i) => ({ forward: [0, 0.03, 0.1, 0.15, 0.6, 1, -0.4, 0][Math.floor(i / 225)], right: i > 900 ? 0.07 : 0, climb: i < 120 ? 0.5 : 0, yaw: i > 400 && i < 500 ? 1 : 0, boost: i > 1200 && i < 1300 }));

test("F8: no wind (null) and a zero wind give bit-identical flights at every stick size", () => {
  const a = windFly(null, SCRIPT), b = windFly({ x: 0, y: 0, z: 0 }, SCRIPT);
  // deepStrictEqual tells -0 from +0: identical to the last bit
  assert.deepStrictEqual(b.s, a.s);
  assert.deepStrictEqual(b.thr, a.thr);
});

test("F8: sticks centred hold position in the wind, leaning into it", () => {
  const { s } = windFly({ x: 6, y: 0, z: 0 }, Array(1200).fill({ forward: 0 }));
  assert.ok(Math.hypot(s.vel.x, s.vel.z) < 0.01 && Math.abs(s.pos.x) < 0.5, `drifted ${s.pos.x.toFixed(2)} m`);
  // the thrust's upwind component balances the drag of the 6 m/s airflow (F4)
  const P = makeParams(); const drag = 0.5 * P.system.air_density * FLIGHT.cdA * 36;
  assert.ok(Math.abs(-s.thrust.x - drag) < 0.01, `${-s.thrust.x} vs ${drag}`);
});

test("F8: a deflected stick flies the air: headwind slows, tailwind speeds, crosswind drifts", () => {
  const go = (wind) => windFly(wind, Array(1200).fill({ forward: 1 })).s;   // north = -z
  const calm = go(null), head = go({ x: 0, y: 0, z: 6 }), tail = go({ x: 0, y: 0, z: -6 }), cross = go({ x: 5, y: 0, z: 0 });
  assert.ok(Math.abs(-calm.vel.z - 16) < 0.01);
  assert.ok(Math.abs(-head.vel.z - 10) < 0.01, `headwind ground speed ${-head.vel.z}`);
  assert.ok(Math.abs(-tail.vel.z - 22) < 0.01, `tailwind ground speed ${-tail.vel.z}`);
  // a westerly crosswind carries it east at the wind speed while it keeps 16 m/s north
  assert.ok(Math.abs(cross.vel.x - 5) < 0.01 && Math.abs(-cross.vel.z - 16) < 0.01);
  // airspeed is what the stick sets: 16 m/s in every case, so the drag and power are calm-air's
  for (const [st, w] of [[head, 6], [tail, -6]]) assert.ok(Math.abs(Math.hypot(st.vel.x, st.vel.z - w) - 16) < 0.01);
});

test("F8: the PosHold blend is continuous: no wind under a centred stick, all of it from airStick up", () => {
  const drift = (f) => windFly({ x: 4, y: 0, z: 0 }, Array(1200).fill({ forward: f })).s.vel.x;
  assert.ok(Math.abs(drift(0)) < 1e-9);
  assert.ok(Math.abs(drift(FLIGHT.airStick / 2) - 2) < 0.01, `half the blend: ${drift(FLIGHT.airStick / 2)}`);
  assert.ok(Math.abs(drift(FLIGHT.airStick) - 4) < 0.01 && Math.abs(drift(1) - 4) < 0.01);
  // a tiny stick barely moves the target: no jump at the edge of the deadband
  assert.ok(Math.abs(drift(0.001) - 4 * (0.001 / FLIGHT.airStick)) < 0.01);
});

test("F8: letting go in a tailwind brakes to a stop and holds; landing in the wind still touches down", () => {
  const P = makeParams({ system: { payload_mass: 2.1 } });
  const s = makeFlightState({ y: 20 }); s.airborne = true;
  const w = { x: 0, y: 0, z: -7 };   // blowing north, behind a drone flying north
  for (let i = 0; i < 600; i++) stepFlight(s, { forward: 1 }, DT, P, () => 0, w);
  assert.ok(-s.vel.z > 22.9);
  const z0 = s.pos.z;
  for (let i = 0; i < 600; i++) stepFlight(s, { forward: 0 }, DT, P, () => 0, w);
  assert.ok(Math.hypot(s.vel.x, s.vel.z) < 0.01, "stopped");
  const brake = z0 - s.pos.z;
  assert.ok(brake > 20 && brake < 80, `braking distance ${brake.toFixed(1)} m`);
  // descend with the sticks centred: it lands where it stopped (a few cm:
  // the first instant of a full-rate descent drops the thrust to idle, F3b)
  const x1 = s.pos.x, z1 = s.pos.z;
  for (let i = 0; i < 60 * 15 && s.airborne; i++) stepFlight(s, { climb: -1 }, DT, P, () => 0, w);
  assert.equal(s.airborne, false);
  const off = Math.hypot(s.pos.x - x1, s.pos.z - z1);
  assert.ok(off < 0.1, `landed ${off.toFixed(3)} m from where it stopped`);
});

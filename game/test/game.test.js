// Game-layer tests: world geometry, quiz truthfulness, missions,
// AI pilots, scoring, input validation.

import { test } from "node:test";
import assert from "node:assert/strict";

import { makeParams } from "../src/physics/params.js";
import { rates, makeControl } from "../src/physics/thermal.js";
import { hoverThrottle, FLIGHT } from "../src/physics/flight.js";
import { buildWorld, ringCrossed, RING_RADIUS, onPad } from "../src/sim/world.js";
import { buildQuestions, modelFacts, levelThrottle } from "../src/sim/quiz.js";
import { MISSIONS, TEST_RANGE, ROUTE_CITY, ROUTE_MESA_TOUR, missionById, loadedPayload } from "../src/sim/missions.js";
import { Session, DT, validateSetup } from "../src/sim/session.js";
import { AIPilot } from "../src/sim/ai.js";
import { DroneSim, STATUS } from "../src/sim/droneSim.js";

// ---------------------------------------------------------------- world

for (const [name, route] of [["city", ROUTE_CITY], ["tour", ROUTE_MESA_TOUR]]) {
  test(`world (${name}): no building blocks a ring or the straight line between gates`, () => {
    const w = buildWorld(route);
    const blocks = w.buildings.filter((b) => b.kind !== "hospital");
    const inside = (p, b, m) => Math.abs(p.x - b.x) < b.w / 2 + m && Math.abs(p.z - b.z) < b.d / 2 + m && p.y < b.h + m;
    for (const g of w.gates) for (const r of g.rings) for (const b of w.buildings) {
      assert.ok(!inside(r, b, 1.5), `ring at ${JSON.stringify(r)} hits building`);
    }
    const pts = [{ x: route.start.x, y: 10, z: route.start.z }, ...w.gates.map((g) => g.center),
      { x: w.finish.x, y: w.finish.roof + 10, z: w.finish.z }];
    for (let i = 0; i < pts.length - 1; i++) {
      for (let k = 0; k <= 50; k++) {
        const t = k / 50;
        const p = { x: pts[i].x + t * (pts[i + 1].x - pts[i].x), y: pts[i].y + t * (pts[i + 1].y - pts[i].y), z: pts[i].z + t * (pts[i + 1].z - pts[i].z) };
        for (const b of blocks) assert.ok(!inside(p, b, 4), `segment ${i} blocked at ${JSON.stringify(p)}`);
      }
    }
    // Start pad on open ground; hospital roof is the landing surface
    assert.equal(w.groundHeight(route.start.x, route.start.z, 0), 0);
    assert.equal(w.groundHeight(w.finish.x, w.finish.z, w.finish.roof + 5), w.finish.roof);
    assert.ok(w.buildings.length > 60, "city has buildings");
  });
}

test("world is deterministic (same seed, same city)", () => {
  assert.deepEqual(buildWorld(ROUTE_CITY).buildings, buildWorld(ROUTE_CITY).buildings);
});

test("ringCrossed: through ring A/B/C, outside, and backwards", () => {
  const w = buildWorld(ROUTE_CITY);
  const g = w.gates.find((x) => x.quiz !== undefined);
  for (const ring of g.rings) {
    const a = { x: ring.x - g.normal.x * 3, y: ring.y, z: ring.z - g.normal.z * 3 };
    const b = { x: ring.x + g.normal.x * 3, y: ring.y + 1, z: ring.z + g.normal.z * 3 };
    assert.equal(ringCrossed(g, a, b)?.label, ring.label);
    assert.equal(ringCrossed(g, b, a), null, "backwards crossing does not count");
  }
  const c = g.rings[1];
  const high = { y: c.y + RING_RADIUS + 0.5 };
  assert.equal(ringCrossed(g, { x: c.x - g.normal.x * 3, y: high.y, z: c.z - g.normal.z * 3 }, { x: c.x + g.normal.x * 3, y: high.y, z: c.z + g.normal.z * 3 }), null, "above the ring");
});

test("collision: flying into a wall stops the drone outside the building", () => {
  const w = buildWorld(ROUTE_CITY);
  // a building with an open street on its west side (the drone starts there)
  const b = w.buildings.find((x) => x.kind === "block" && x.h > 25 && [2, 6, 10, 14].every((k) => w.groundHeight(x.x - x.w / 2 - k, x.z) === 0));
  const d = new DroneSim({ start: { x: b.x - b.w / 2 - 8, y: 0, z: b.z, yaw: -Math.PI / 2 } }); // facing +x
  for (let i = 0; i < 60 * 3; i++) d.step({ climb: 1 }, DT, w);
  for (let i = 0; i < 60 * 8; i++) d.step({ forward: 1 }, DT, w);
  assert.ok(d.flight.pos.x < b.x - b.w / 2, "stayed outside the wall");
  assert.equal(d.bumps, 1, "pressing on one wall for seconds is one bump, not one per step");
});

// ----------------------------------------------------------------- quiz

test("quiz: every claim matches the physics model", () => {
  for (const [ambient, payload] of [[25, 2.0], [40, 3.5]]) {
    const P = makeParams({ system: { ambient_temp: ambient, initial_temp: ambient, payload_mass: payload } });
    const q = buildQuestions(P);
    const f = modelFacts(P);
    for (const [id, item] of Object.entries(q)) {
      assert.equal(item.options.length, 3, id);
      assert.equal(new Set(item.options).size, 3, `${id}: options distinct`);
      assert.ok(item.answer >= 0 && item.answer < 3, id);
      assert.ok(item.explain.length > 20 && !item.explain.includes("NaN") && !item.prompt.includes("NaN"), id);
    }
    // heat-source: motors make the most heat
    assert.ok(f.motorHeat > f.escHeat && f.motorHeat > f.batteryHeat);
    // fan-law: half speed = one eighth of the power
    const y = [ambient, 60, 60, 55, 0, 0, 0, 0];
    const full = rates(y, f.hover, makeControl({ mode: "constant", speed: 1 }), P);
    const half = rates(y, f.hover, makeControl({ mode: "constant", speed: 0.5 }), P);
    assert.ok(Math.abs(half.cooling_power_W / full.cooling_power_W - 1 / 8) < 1e-12);
    // fans-cool: motor cooling does not depend on the fans
    const off = rates(y, f.hover, makeControl({ mode: "passive", speed: 0 }), P);
    assert.equal(off.motor_rejection_W, full.motor_rejection_W);
    assert.ok(off.sink_rejection_W < full.sink_rejection_W);
    // sssf: the stated outlet temperature is Q/(mdot cp) above inlet
    assert.ok(Math.abs(f.airOut - (ambient + f.sinkQ / (f.mdot * 1005))) < 1e-9, "forced path dominates at full fan");
    // payload: heavier => higher hover throttle
    const heavier = makeParams({ system: { payload_mass: payload + 0.5 } });
    assert.ok(hoverThrottle(heavier) > hoverThrottle(P));
    // climb-power: momentum theory says more power, but < 2x at 4 m/s
    assert.ok(f.climbRatio4 > 1.2 && f.climbRatio4 < 1.4);
    // translational lift: cruising at 12 m/s needs clearly less than hover
    assert.ok(f.cruise12 > 0.55 && f.cruise12 < 0.85, `cruise ratio ${f.cruise12}`);
    // drag-cube: drag power is 1/2 rho CdA v^3, so 1.5 times the speed is
    // 1.5^3 times the power; the options are the square, the cube, the 4th power
    const k = FLIGHT.boostSpeed / FLIGHT.maxHorizontalSpeed;
    assert.ok(Math.abs(f.drag1 / f.drag0 - k ** 3) < 1e-12);
    assert.ok(Math.abs(f.drag0 - 0.5 * P.system.air_density * FLIGHT.cdA * FLIGHT.maxHorizontalSpeed ** 3) < 1e-9);
    assert.deepEqual(q["drag-cube"].options, [k ** 2, k ** 3, k ** 4].map((x) => `${Math.round(x * 10) / 10} times`));
    assert.equal(q["drag-cube"].options[q["drag-cube"].answer], `${Math.round(k ** 3 * 10) / 10} times`);
    // boost-heat: the motor heat at full stick and on boost, in steady level
    // flight, from the thermal model (it does not depend on the fans)
    const heat = (V, fan) => rates(y, levelThrottle(P, V), makeControl({ mode: "constant", speed: fan }), P).motor_heat_W;
    assert.equal(heat(FLIGHT.boostSpeed, 0), heat(FLIGHT.boostSpeed, 1), "the fans don't touch the motors' heat");
    const pct = Math.round((heat(FLIGHT.boostSpeed, 1) / heat(FLIGHT.maxHorizontalSpeed, 1) - 1) * 100);
    assert.ok(pct > 30 && pct < 100, `boost heat +${pct} %`);
    assert.equal(q["boost-heat"].options[q["boost-heat"].answer], `About ${pct} % more`);
    // ...and less than the drag's growth: drag is only part of the power
    assert.ok(heat(FLIGHT.boostSpeed, 1) / heat(FLIGHT.maxHorizontalSpeed, 1) < f.drag1 / f.drag0);
  }
});

// ------------------------------------------------------------- missions

function flyWithAI(mission, pilotOpts, sessionOpts = {}) {
  const s = new Session(mission, sessionOpts);
  const pilot = new AIPilot(pilotOpts);
  const racer = s.playerRacer;
  let steps = 0;
  while (!s.done && steps++ < (mission.timeLimit + 5) / DT) {
    // the same input rule the rivals fly by: land on pads, fly through gates
    s.step(pilot.input(s.player, s.targetFor(racer), s.objective(racer).kind !== "gate"));
  }
  return { s, r: s.result };
}

test("First Delivery: a steady pilot delivers with all gates passed and comfortable margins", () => {
  const m = missionById("first-delivery");
  const { s, r } = flyWithAI(m, { aggression: 0.85, climbStyle: "paced" });
  assert.equal(r.status, STATUS.DELIVERED);
  assert.equal(s.playerRacer.nextGate, s.world.gates.length);
  assert.equal(r.answers.length, 5, "passed all five quiz gates");
  assert.ok(r.minMargin > 15, `margin ${r.minMargin}`);
  assert.ok(r.time < m.timeLimit);
  // picked up at the statue, dropped on the hospital roof's pad
  assert.ok(r.orders[0].pickupT > 0 && r.orders[0].dropT === r.time);
  assert.ok(onPad(s.world, s.player.flight.pos));
  assert.ok(r.total > 1000 && r.stars[0].earned && r.stars[2].earned);
});

test("forward flight (Glauert): power bucket with minimum below hover and rising again at high speed", async () => {
  const { levelFlightRatio } = await import("../src/sim/quiz.js");
  const { inducedVelocity } = await import("../src/physics/flight.js");
  const P = makeParams();
  const r = [0, 4, 8, 12, 16, 25, 35].map((V) => levelFlightRatio(P, V));
  assert.equal(r[0], 1);
  assert.ok(r[1] < 1 && r[2] < r[1] && r[3] < r[2], "drops with speed");
  assert.ok(r[6] > r[3], "parasite drag makes very high speed cost more again");
  // Glauert residual is solved to machine precision
  for (const [vh, va, ve] of [[6.9, 0, 12], [6.9, 2, 16], [8, 4, 0]]) {
    const vi = inducedVelocity(vh, va, ve);
    assert.ok(Math.abs(vi * Math.sqrt(ve * ve + (va + vi) ** 2) - vh * vh) < 1e-9);
  }
});

test("rivals obey the same physics: identical setup -> identical result to a player drone", () => {
  const m = missionById("street-race");
  const a = flyWithAI(m, { aggression: 0.8, climbStyle: "paced", heatCaution: 10 }, { strategy: "Optimized" }).r;
  const frost = a.racers.find((x) => x.name === "Frost");
  assert.equal(a.status, frost.status);
  assert.ok(Math.abs(a.time - frost.time) < 2, `${a.time} vs Frost ${frost.time}`); // only start offset differs
});

test("AI recovers after missing a gate", () => {
  // the gate mechanics alone: First Delivery's gates without its pickup
  const fd = missionById("first-delivery");
  const m = { ...fd, rivals: [], delivery: undefined, payload: loadedPayload(fd), route: { ...fd.route, stops: undefined } };
  const s = new Session(m);
  const pilot = new AIPilot({ aggression: 0.85 });
  const racer = s.playerRacer;
  const g0 = s.world.gates[0];
  // Fly far over the first gate's ring by forcing a climb first
  for (let i = 0; i < 60 * 14; i++) s.step({ climb: 1 });   // ~50 m, well above the 22 m ring
  for (let i = 0; i < 60 * 16; i++) s.step({ forward: 1 });
  assert.ok(s.player.flight.pos.y > g0.center.y + RING_RADIUS + 10, "flew over the ring");
  const past = (s.player.flight.pos.z - g0.center.z) * g0.normal.z;
  assert.equal(racer.nextGate, 0, "missed gate 0 (flew over it)");
  assert.ok(past > 8, "is past the gate plane");
  let steps = 0;
  while (racer.nextGate === 0 && steps++ < 120 / DT) s.step(pilot.input(s.player, s.targetFor(racer), false));
  assert.equal(racer.nextGate, 1, "came back and threaded the ring");
});

test("free test range never ends on its own and has no rivals", () => {
  const s = new Session(TEST_RANGE);
  for (let i = 0; i < 60 * 30; i++) s.step({ climb: i < 300 ? 1 : 0 });
  assert.equal(s.done, false);
  assert.equal(s.racers.length, 1);
});

test("setup validation rejects payloads outside the published thrust data and bad ambients", () => {
  assert.throws(() => validateSetup({ payload: 0.5, ambient: 25 }), /Payload/);
  assert.throws(() => validateSetup({ payload: 4.5, ambient: 25 }), /Payload/);
  assert.throws(() => validateSetup({ payload: NaN, ambient: 25 }), /Payload/);
  assert.throws(() => validateSetup({ payload: 2, ambient: 60 }), /Ambient/);
  assert.throws(() => new Session(MISSIONS[0], { payload: "3" }), /Payload/);
  validateSetup({ payload: 1.4, ambient: 0 });
  validateSetup({ payload: 4.0, ambient: 50 });
  // Every allowed payload hovers inside the published data
  for (let p = 1.4; p <= 4.0001; p += 0.1) assert.ok(Number.isFinite(hoverThrottle(makeParams({ system: { payload_mass: p } }))));
});

test("failed mission scores no delivery points; overheating ends the mission", () => {
  const m = missionById("fan-failure");
  const s = new Session({ ...m, rivals: [] });
  for (let i = 0; i < 60 * 5; i++) s.step({ climb: 1 });
  let steps = 0;
  while (!s.done && steps++ < 400 / DT) s.step({});
  const r = s.result;
  assert.equal(r.delivered, false);
  assert.equal(r.parts.delivery, 0);
  assert.ok(r.stars.every((x) => !x.earned));
  assert.ok(r.failure.value > r.failure.limit);
});

test("sessions are deterministic", () => {
  const m = missionById("first-delivery");
  const a = flyWithAI(m, { aggression: 0.85 }).r;
  const b = flyWithAI(m, { aggression: 0.85 }).r;
  assert.deepEqual(a, b);
});

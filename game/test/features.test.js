// Tests for the second build: maps, delivery, Test Lab changes,
// explanations, lessons, hangar, badges, progress and skins.

import { test } from "node:test";
import assert from "node:assert/strict";

import { makeParams, aircraftMass, propellerDiskArea, THROTTLE_DATA, POWER_DATA } from "../src/physics/params.js";
import { rates, makeControl, interp, CONTROLLERS } from "../src/physics/thermal.js";
import { hoverThrottle, climbPowerRatio } from "../src/physics/flight.js";
import { buildWorld, RING_RADIUS, STOP_SIZE, landmarkPad } from "../src/sim/world.js";
import { MAPS, mapById } from "../src/sim/maps.js";
import { MISSIONS, FLIGHTS, TEST_RANGE, ROUTE_CITY, DINNER_RUSH, DELIVERY_POD_KG, missionById, loadedPayload } from "../src/sim/missions.js";
import { Session, DT, BOOST_LOCKED } from "../src/sim/session.js";
import { DroneSim, PAYLOAD_RANGE, STATUS } from "../src/sim/droneSim.js";
import { AIPilot } from "../src/sim/ai.js";
import { hoverPoint, explainChange } from "../src/sim/explain.js";
import { LESSONS, energyFlow, rotorAxis, sinkAtFanSpeed, powerCurves, payloadHover, escWarmup } from "../src/sim/lessons.js";
import { buildHangar, tryPlace, stageComplete, massBudget } from "../src/sim/hangar.js";
import { BADGES, SKINS, badgesForFlight, badgesFromProgress, skinUnlocked, skinById, badgeById, LEVEL_QUIZ_IDS } from "../src/sim/badges.js";
import { Progress, memoryStorage, STORAGE_KEY } from "../src/sim/progress.js";
import { ALL_QUIZ_IDS, buildQuestions } from "../src/sim/quiz.js";
import { flightCsv, CSV_COLUMNS, csvFilename } from "../src/sim/export.js";
import { storedThermal, stateOfCharge, throttleForThrust } from "../src/physics/thermal.js";
import { checkDesign, BASELINE_DESIGN } from "../src/sim/design.js";
import { autoFly } from "../src/sim/autopilot.js";

// ---------------------------------------------------------------- helpers

// Autopilot that flies any mission: gates (choosing a quiz answer),
// delivery stops (cruising above the rooftops) and the final landing.
function autopilot(mission, { pilot = { aggression: 0.85, climbStyle: "paced", heatCaution: 8 }, strategy = "Optimized", answer = (q) => q.answer, onStep = null } = {}) {
  // a courier shift with a quiz hoop on every leg (Dinner Rush): the keyboard pilot
  if (mission.route?.courier) {
    const step = Session.prototype.step;
    Session.prototype.step = function (i) { const r = step.call(this, i); onStep?.(this); return r; };
    try { return autoFly(mission, { corners: 8, seed: 7919, strategy, answer }).session; } finally { Session.prototype.step = step; }
  }
  const s = new Session(mission, { strategy });
  const ai = new AIPilot(pilot);
  const racer = s.playerRacer;
  let steps = 0;
  while (!s.done && steps++ < 60 * 900) {
    const pos = s.player.flight.pos;
    let target, landing;
    if (s.tasks) {
      ({ target, landing } = s.guidance());
    } else if (racer.nextGate < s.world.gates.length) {
      const g = s.world.gates[racer.nextGate];
      target = s.targetFor(racer); landing = false;
      if (g.quiz !== undefined && !racer.recover) {
        const ring = g.rings[answer(s.questions[g.quiz])];
        target = { x: ring.x + g.normal.x * 6, y: ring.y, z: ring.z + g.normal.z * 6 };
      }
    } else {
      const f = s.world.finish;
      target = { x: f.x, y: f.roof, z: f.z }; landing = true;
    }
    s.step(ai.input(s.player, target, landing));
    onStep?.(s);
  }
  return s;
}

// ---------------------------------------------------------------- maps & worlds

test("every mission names a real map and a consistent route", () => {
  for (const m of [...FLIGHTS, TEST_RANGE]) {
    assert.ok(MAPS[m.map], `${m.id} map`);
    const quizGates = (m.route.gates ?? []).filter((g) => g.quiz !== undefined).length;
    if (!m.free) assert.equal(quizGates, m.quiz.length, `${m.id} quiz gates`);
    for (const id of m.quiz) assert.ok(ALL_QUIZ_IDS.includes(id), `${m.id} quiz ${id}`);
    assert.equal(missionById(m.id), m);
  }
  assert.equal(new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
  // Thermo Scholar asks for exactly the questions some level flies (the
  // bank in quiz.js can hold questions no level asks since the 5-level
  // map: those can't be answered in a flight, so they can't be required)
  const used = new Set(MISSIONS.flatMap((m) => m.quiz));
  assert.deepEqual([...LEVEL_QUIZ_IDS].sort(), [...used].sort());
  assert.ok(LEVEL_QUIZ_IDS.length >= 5, `${LEVEL_QUIZ_IDS.length} questions flown`);
  assert.throws(() => mapById("moon"));
});

test("a route with mismatched quiz gates is rejected", () => {
  assert.throws(() => new Session({ ...MISSIONS[0], quiz: ["fan-law"] }), /quiz gates/);
});

for (const m of FLIGHTS) {
  test(`world (${m.id} on ${m.map}): rings and flight lines are clear of buildings`, () => {
    const w = buildWorld(m.route, { map: MAPS[m.map] });
    const blocks = w.buildings.filter((b) => b.kind === "block" || b.kind === "rock");
    // a raised solid (y0 > 0: a billboard over a street, a bridge deck) is solid only from y0 up
    const inside = (p, b, margin) => Math.abs(p.x - b.x) < b.w / 2 + margin && Math.abs(p.z - b.z) < b.d / 2 + margin && p.y < b.h + margin && !(b.y0 > 0 && p.y <= b.y0 - margin);
    // every ring's rim is at least 1.5 m from every building (rings stand in streets and squares)
    for (const g of w.gates) for (const r of g.rings) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const p = { x: r.x + g.side.x * Math.cos(a) * RING_RADIUS, y: r.y + Math.sin(a) * RING_RADIUS, z: r.z + g.side.z * Math.cos(a) * RING_RADIUS };
      for (const b of w.buildings) assert.ok(!inside(p, b, 1.5), `${m.id} gate ${g.index} ring ${r.label ?? ""} touches a ${b.kind}`);
    }
    // (the water level's dive, cave and breach are checked against the rock too: test/dive.test.js)
    if (m.aquatic) return;
    if (w.stops.length && w.gates.length && !w.course.courier) {
      // A gate course: the take-off leg to the pickup is clear at the
      // pilot's cruise (it climbs to the pad's height + 2-8 m before it
      // leaves, see sim/autopilot.js), up to the pad's winch zone; the
      // pickup and drop-off pads are landable and open to the sky.
      // (the leg into the pickup: from the start, or from the last gate
      // before it, as the Street Race's two quiz gates on the way)
      const st = w.stops[0];
      const from = w.pathPoints[w.pathPoints.findIndex((q) => q.x === st.x && q.z === st.z) - 1];
      for (let k = 0; k <= 60; k++) {
        const t = k / 60;
        const p = { x: from.x + t * (st.x - from.x), y: st.roof + 2, z: from.z + t * (st.z - from.z) };
        if (Math.hypot(p.x - st.x, p.z - st.z) < 6) continue;
        for (const b of w.buildings) assert.ok(!inside(p, b, 1.5), `${m.id} pickup leg blocked at ${JSON.stringify(p)} by ${b.kind}`);
      }
      for (const s of w.stops) {
        assert.ok(Math.abs(w.groundHeight(s.x, s.z, s.roof + 3) - s.roof) < 1e-9, `${s.id} pad is landable`);
        for (let y = s.roof + 0.5; y <= s.roof + 14; y += 0.5) assert.ok(!w.solidAt(s.x, y, s.z, 0.45), `${s.id}: open above the pad at ${y} m`);
      }
    } else if (w.stops.length) {
      // Delivery: every leg at the 30 m cruise height is clear, and no
      // building crowds a stop's roof.
      const legs = [{ x: w.start.x, z: w.start.z }, ...w.stops, { x: w.finish.x, z: w.finish.z }];
      for (let i = 0; i < legs.length - 1; i++) {
        for (let k = 0; k <= 60; k++) {
          const t = k / 60;
          const p = { x: legs[i].x + t * (legs[i + 1].x - legs[i].x), y: 30, z: legs[i].z + t * (legs[i + 1].z - legs[i].z) };
          for (const b of w.buildings) assert.ok(!inside(p, b, 3), `${m.id} leg ${i} blocked at ${JSON.stringify(p)} by ${b.kind}`);
        }
      }
      for (const st of w.stops) {
        assert.equal(w.groundHeight(st.x, st.z, st.roof + 3), st.roof, "stop roof is landable");
        // the neighbours are lower than the stop's roof (you let down onto it from above)
        for (const b of blocks) {
          const gapX = Math.abs(b.x - st.x) - b.w / 2 - STOP_SIZE / 2, gapZ = Math.abs(b.z - st.z) - b.d / 2 - STOP_SIZE / 2;
          assert.ok(Math.max(gapX, gapZ) >= 1.9, `${st.id} overlapped`);
          if (Math.max(gapX, gapZ) < 16) assert.ok(b.h < st.roof, `${st.id} crowded by a ${b.h.toFixed(1)} m building`);
        }
      }
      assert.equal(w.finish.roof, 0);
      assert.ok(!w.buildings.some((b) => b.kind === "hospital"), "no hospital on a hub route");
    } else {
      const pts = [{ x: w.start.x, y: 10, z: w.start.z }, ...w.gates.map((g) => g.center), { x: w.finish.x, y: w.finish.roof + 10, z: w.finish.z }];
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k <= 50; k++) {
        const t = k / 50;
        const p = { x: pts[i].x + t * (pts[i + 1].x - pts[i].x), y: pts[i].y + t * (pts[i + 1].y - pts[i].y), z: pts[i].z + t * (pts[i + 1].z - pts[i].z) };
        for (const b of blocks) assert.ok(!inside(p, b, 4), `${m.id} segment ${i} blocked`);
      }
      assert.equal(w.groundHeight(w.finish.x, w.finish.z, w.finish.roof + 5), w.finish.roof);
    }
    assert.equal(w.groundHeight(w.start.x, w.start.z, 0), 0, "start pad on the ground");
    assert.ok(w.buildings.length > 60, "the city has buildings");
    const water = MAPS[m.map].city.water;
    if (water) assert.ok(!w.buildings.some((b) => b.x + b.w / 2 > water.xMin), "nothing built in the harbor");
    if (MAPS[m.map].city.rocks) assert.ok(w.buildings.some((b) => b.kind === "rock"));
  });
}

test("Downtown is the default city (same seed, same layout), built lot by lot", () => {
  const a = buildWorld(ROUTE_CITY), b = buildWorld(ROUTE_CITY, { map: MAPS.downtown });
  assert.deepEqual(a.buildings, b.buildings);
  assert.ok(a.buildings.length > 900, `${a.buildings.length} buildings`);
});

// ---------------------------------------------------------------- in-flight changes

test("setPayload: range enforced, mass and hover throttle follow", () => {
  const d = new DroneSim({ params: makeParams({ system: { payload_mass: 1.4 } }) });
  assert.throws(() => d.setPayload(1.3), RangeError);
  assert.throws(() => d.setPayload(4.01), RangeError);
  assert.throws(() => d.setPayload(NaN), RangeError);
  d.setPayload(3.0);
  assert.equal(d.payload, 3.0);
  assert.equal(aircraftMass(d.P), aircraftMass(makeParams({ system: { payload_mass: 3.0 } })));
  // Hover in place after the change: the flight throttle settles on the
  // hover throttle for the new mass.
  for (let i = 0; i < 60 * 3; i++) d.step({ climb: 1 }, DT);
  for (let i = 0; i < 60 * 8; i++) d.step({}, DT);
  assert.ok(Math.abs(d.flight.throttle - hoverThrottle(d.P)) < 0.002, `${d.flight.throttle} vs ${hoverThrottle(d.P)}`);
});

test("setAmbient: the energy balance still closes after in-flight changes", () => {
  const d = new DroneSim({ ambient: 25 });
  assert.throws(() => d.setAmbient(-1), RangeError);
  assert.throws(() => d.setAmbient(51), RangeError);
  let worst = 0;
  for (let i = 0; i < 60 * 240; i++) {
    if (i === 60 * 60) d.setAmbient(45);
    if (i === 60 * 120) d.setPayload(3.5);
    if (i === 60 * 150) d.setAmbient(5);
    if (i === 60 * 180) d.setStrategy(0.3);
    d.step({ forward: i % 600 < 300 ? 1 : 0.2, climb: i < 180 ? 1 : 0 }, DT);
    worst = Math.max(worst, Math.abs(d.energyResidual));
  }
  const used = d.y[4];
  assert.ok(used > 1e5, "energy was used");
  assert.ok(worst / used < 1e-9, `relative First Law residual ${worst / used}`);
});

test("warmer air: temperatures rise toward a shifted steady state, heat generation unchanged", () => {
  // Constant fan speed keeps every conductance fixed, so the model is
  // linear in air temperature and each node relaxes toward +15 °C.
  const a = new DroneSim({ ambient: 20, strategy: "Continuous" }), b = new DroneSim({ ambient: 20, strategy: "Continuous" });
  for (let i = 0; i < 60 * 900; i++) {
    if (i === 60 * 30) b.setAmbient(35);
    const inp = { climb: i < 180 ? 1 : 0, forward: 0.8 };
    a.step(inp, DT); b.step(inp, DT);
  }
  assert.ok(Math.abs(a.lastRates.motor_heat_W - b.lastRates.motor_heat_W) < 1e-9, "heat generation independent of temperature");
  for (const i of [0, 1, 2, 3]) {
    const shift = b.y[i] - a.y[i];
    assert.ok(shift > 0 && shift <= 15 + 1e-6, `node ${i} shift ${shift}`);
  }
  assert.ok(b.y[2] - a.y[2] > 14.99, "the motor (fast node) has shifted the full 15 °C");
  for (const i of [1, 3]) assert.ok(b.y[i] - a.y[i] > 10, `ESC / sink node ${i} most of the way`);
});

test("warmer air with an adaptive controller: never more than the air's shift", () => {
  const a = new DroneSim({ ambient: 20 }), b = new DroneSim({ ambient: 20 });
  for (let i = 0; i < 60 * 900; i++) {
    if (i === 60 * 30) b.setAmbient(35);
    const inp = { climb: i < 180 ? 1 : 0, forward: 0.8 };
    a.step(inp, DT); b.step(inp, DT);
    for (const k of [0, 1, 2, 3]) assert.ok(b.y[k] - a.y[k] <= 15 + 1e-9);
  }
});

// ---------------------------------------------------------------- explanations

test("hoverPoint: momentum theory and Bernoulli numbers are self-consistent", () => {
  for (const payload of [1.4, 2.0, 3.0, 4.0]) {
    const P = makeParams({ system: { payload_mass: payload } });
    const h = hoverPoint(P);
    const A = propellerDiskArea(P.system), rho = P.system.air_density;
    assert.ok(Math.abs(h.thrustPerRotor * 4 - aircraftMass(P) * P.system.gravity) < 1e-9);
    assert.ok(Math.abs(h.diskLoading * A - h.thrustPerRotor) < 1e-9, "dP * A = T");
    assert.ok(Math.abs(2 * rho * A * h.inducedVelocity ** 2 - h.thrustPerRotor) < 1e-9, "T = 2 rho A vi^2");
    assert.ok(Math.abs(h.pressureBelow - h.pressureAbove - h.diskLoading) < 1e-9, "jump across disk = T/A");
    assert.ok(h.pressureAbove < 0 && h.pressureBelow > 0);
    assert.equal(h.throttle, hoverThrottle(P));
    const r = rates([25, 25, 25, 25, 0, 0, 0, 0], h.throttle, makeControl({ mode: "passive", speed: 0 }), P);
    assert.equal(h.motorHeat, r.motor_heat_W);
    assert.equal(h.branchPower, interp(h.throttle, THROTTLE_DATA, POWER_DATA));
    // the rate model's own induced velocity agrees with momentum theory
    assert.ok(Math.abs(r.induced_velocity_m_s - h.inducedVelocity) / h.inducedVelocity < 1e-6, `${r.induced_velocity_m_s} vs ${h.inducedVelocity}`);
  }
  assert.equal(hoverPoint(makeParams({ system: { payload_mass: 1.0 } })).ok, false, "below the data: flagged, not extrapolated");
});

test("explainChange produces cause-and-effect lines with the right direction", () => {
  const a = hoverPoint(makeParams({ system: { payload_mass: 1.4 } }));
  const b = hoverPoint(makeParams({ system: { payload_mass: 3.0 } }));
  const up = explainChange("pickup", 1.4, 3.0, a, b);
  assert.equal(up.length, 4);
  assert.match(up[3], /hotter/);
  assert.match(explainChange("dropoff", 3.0, 1.4, b, a)[3], /lower/);
  assert.match(explainChange("ambient", 20, 35, a, a).join(" "), /up by up to 15/);
  assert.match(explainChange("fan", "Passive", "Continuous", a, a).join(" "), /cube/);
  assert.deepEqual(explainChange("nothing", 0, 0, a, a), []);
});

// ---------------------------------------------------------------- delivery

test("delivery: setup rules", () => {
  const m = missionById("dinner-rush");
  assert.throws(() => new Session(m, { payload: 2.0 }), /pod/);
  const s = new Session(m);
  assert.equal(s.tasks.length, 8);
  assert.deepEqual(s.tasks.map((t) => t.kind), ["pickup", "dropoff", "pickup", "dropoff", "pickup", "dropoff", "pickup", "dropoff"]);
  for (const o of DINNER_RUSH.orders) assert.ok(DELIVERY_POD_KG + o.mass <= PAYLOAD_RANGE.max);
  assert.ok(DELIVERY_POD_KG >= PAYLOAD_RANGE.min);
  assert.throws(() => new Session({ ...m, delivery: { ...DINNER_RUSH, orders: [{ id: "x", from: "nowhere", to: "h1", mass: 1, promise: 60 }] } }), /unknown stop/);
});

// ---------------------------------------------------------------- the shared delivery mechanic

test("every level is a delivery: a pickup, the gates, then the drop-off (Dinner Rush: its orders)", () => {
  for (const m of FLIGHTS) {
    if (m.aquatic) {
      // the water level's jobs: dive, the gates, the pod to the diver, the escort (test/dive.test.js)
      assert.deepEqual(new Session(m).tasks.map((t) => [t.kind, t.afterGates]), [["dive", false], ["pod", true], ["escort", false]]);
      continue;
    }
    assert.ok(m.delivery, `${m.id} has a delivery job`);
    assert.equal(m.payload, m.delivery.pod, `${m.id} takes off with the empty pod`);
    assert.deepEqual({ hold: m.delivery.hold, zone: m.delivery.zone }, { hold: DINNER_RUSH.hold, zone: DINNER_RUSH.zone }, `${m.id}: the same winch everywhere`);
    const s = new Session(m);
    if (m.route.gates.length && !m.route.courier) {
      // the pickup comes first, unless gates are flown on the way to it
      // (gate.leg 0: the Street Race's first two quiz gates)
      const before = m.route.gates.some((g) => g.leg === 0);
      assert.deepEqual(s.tasks.map((t) => [t.kind, t.afterGates]), [["pickup", before], ["dropoff", true]], m.id);
      assert.equal(s.tasks[1].stop.at, "finish", `${m.id}: the drop-off is at the finish`);
      assert.equal(s.objective().kind, before ? "gate" : "stop", `${m.id}: the first objective`);
      assert.equal(before, m.id === "street-race", "only the race flies gates before its pickup");
    } else assert.equal(s.tasks.length, 2 * m.delivery.orders.length);
  }
});

test("the gates only count once the parcel is aboard; the drop-off at the finish ends the flight", () => {
  const m = missionById("first-delivery");
  const s = new Session(m);
  const g = s.world.gates[0], f = s.player.flight;
  // through the first ring before the pickup: nothing
  f.airborne = true; s.player.status = STATUS.FLYING;
  f.pos = { x: g.center.x - g.normal.x * 3, y: g.center.y, z: g.center.z - g.normal.z * 3 };
  for (let i = 0; i < 30; i++) { f.vel = { x: g.normal.x * 10, y: 0, z: g.normal.z * 10 }; s.step({}); }
  assert.equal(s.playerRacer.nextGate, 0, "no gate before the pickup");
  assert.equal(s.events.filter((e) => e.type === "gate-missed" || e.type === "quiz").length, 0);
  // hover in the pickup's zone: after 3 s the parcel is aboard and the mass changes
  const up = s.world.stops[0];
  f.pos = { x: up.x, y: up.roof + 4, z: up.z }; f.vel = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 3.2 / DT; i++) { f.pos = { x: up.x, y: up.roof + 4, z: up.z }; f.vel = { x: 0, y: 0, z: 0 }; s.step({}); }
  assert.equal(s.taskIndex, 1);
  assert.ok(Math.abs(s.player.payload - loadedPayload(m)) < 1e-9);
  assert.equal(s.objective().kind, "gate");
  // the same pass through the ring now counts
  f.pos = { x: g.center.x - g.normal.x * 3, y: g.center.y, z: g.center.z - g.normal.z * 3 };
  for (let i = 0; i < 30; i++) { f.vel = { x: g.normal.x * 10, y: 0, z: g.normal.z * 10 }; s.step({}); }
  assert.equal(s.playerRacer.nextGate, 1);
  // the drop-off is not open until every gate is flown
  const drop = s.world.stops[1];
  for (let i = 0; i < 4 / DT; i++) { f.pos = { x: drop.x, y: drop.roof + 3, z: drop.z }; f.vel = { x: 0, y: 0, z: 0 }; s.step({}); }
  assert.equal(s.taskIndex, 1, "no drop before the gates");
  s.playerRacer.nextGate = s.world.gates.length;
  for (let i = 0; i < 3.2 / DT && !s.done; i++) { f.pos = { x: drop.x, y: drop.roof + 3, z: drop.z }; f.vel = { x: 0, y: 0, z: 0 }; s.step({}); }
  assert.ok(s.done && s.result.delivered, "the drop-off delivers");
  assert.equal(s.player.payload, m.delivery.pod);
  assert.equal(s.events.filter((e) => e.type === "player-delivered").length, 1);
});

test("a pickup on a landmark is read off the map: it follows the landmark, on a flat top open to the sky", () => {
  const L = MAPS["new-york"].city.landmarks.map((l) => ({ ...l, d: l.d ?? l.w }));
  const deck = L.find((b) => b.kind === "liberty-deck");
  const a = landmarkPad(L, { kind: "liberty-deck" });
  assert.ok(a && a.roof === deck.h && Math.abs(a.x - deck.x) <= deck.w / 2 && Math.abs(a.z - deck.z) <= deck.d / 2);
  // move every solid of the statue 100 m east: the pad moves with it
  const moved = L.map((b) => (b.kind.startsWith("liberty") ? { ...b, x: b.x + 100 } : b));
  const b = landmarkPad(moved, { kind: "liberty-deck" });
  assert.ok(Math.abs(b.x - (a.x + 100)) < 1e-9 && b.z === a.z && b.roof === a.roof);
  // a solid over the pad makes it go elsewhere; no flat top at all is no pad
  const roofed = [...L, { kind: "x", x: a.x, z: a.z, w: 3, d: 3, h: a.roof + 20, y0: a.roof + 5 }];
  const c = landmarkPad(roofed, { kind: "liberty-deck" });
  assert.ok(!c || Math.hypot(c.x - a.x, c.z - a.z) > 1.5 + 1.5);
  assert.equal(landmarkPad(L, { kind: "no-such-thing" }), null);
  assert.throws(() => buildWorld({ ...missionById("first-delivery").route, stops: [{ id: "p", kind: "pickup", name: "x", landmark: "no-such-thing" }] }, { map: MAPS["new-york"] }), /no flat, open top/);
});

test("delivery: winch zone needs low, slow and over the pad", () => {
  const s = new Session(missionById("dinner-rush"));
  s.playerRacer.nextGate = 1;   // the quiz hoop on the way to the first pad is flown
  const st = s.currentTask.stop;
  const f = s.player.flight;
  const set = (dx, above, v) => { f.pos = { x: st.x + dx, y: st.roof + above, z: st.z }; f.vel = { x: v, y: 0, z: 0 }; };
  set(0, 6, 0); assert.ok(s.inZone(st));
  set(0, 0, 0); assert.ok(s.inZone(st), "landed on the pad counts");
  set(0, 15, 0); assert.ok(!s.inZone(st), "too high");
  set(6, 6, 0); assert.ok(!s.inZone(st), "off the pad");
  set(0, 6, 2); assert.ok(!s.inZone(st), "moving too fast");
  set(0, -2, 0); assert.ok(!s.inZone(st), "below the roof (beside the building)");
});

test("Dinner Rush: full autopilot run delivers all orders; mass steps follow the orders", () => {
  const masses = [];
  let worstResidual = 0;
  const s = autopilot(missionById("dinner-rush"), {
    onStep: (ss) => {
      const m = ss.player.payload;
      if (masses[masses.length - 1] !== m) masses.push(m);
      worstResidual = Math.max(worstResidual, Math.abs(ss.player.energyResidual));
    },
  });
  const r = s.result;
  assert.equal(r.status, STATUS.DELIVERED);
  assert.equal(r.orders.length, 4);
  assert.ok(r.orders.every((o) => o.pickupT !== null && o.dropT > o.pickupT));
  const pod = DINNER_RUSH.pod;
  assert.deepEqual(masses.map((x) => Math.round(x * 100) / 100), [pod, ...DINNER_RUSH.orders.flatMap((o) => [pod + o.mass, pod])].map((x) => Math.round(x * 100) / 100));
  assert.equal(s.player.payload, pod);
  assert.ok(worstResidual / s.player.y[4] < 1e-9, "First Law closes through every pickup");
  assert.ok(r.grade.score > 0 && r.completed && r.feasible);
  assert.ok(r.parts.delivery === 4 * 300 + 100);
  assert.equal(r.bumps, 0, "a clean autopilot flight touches no building");
  assert.equal(r.stars.length, 3);
});

test("bumps: each drone counts its own; rivals never cost the player", () => {
  const s = new Session(missionById("street-race"));
  // push a rival into a wall
  const rival = s.racers[1].drone;
  const b = s.world.buildings.find((x) => x.kind === "block" && x.h > 30) ?? s.world.buildings.find((x) => x.shape !== "pyramid" && x.h > 20);
  rival.flight.pos = { x: b.x - b.w / 2 - 2, y: 10, z: b.z }; rival.flight.airborne = true; rival.status = STATUS.FLYING;
  for (let i = 0; i < 120; i++) rival.step({ right: 1, climb: 0 }, DT, s.world);
  rival.flight.yaw = Math.PI / 2;
  for (let i = 0; i < 120; i++) rival.step({ forward: -1 }, DT, s.world);
  assert.ok(rival.bumps >= 1);
  assert.equal(s.player.bumps, 0);
});

test("missing a gate (passing its plane outside the rings) is reported once", () => {
  // the gate mechanics alone: First Delivery's gates without its pickup
  const fd = missionById("first-delivery");
  const s = new Session({ ...fd, delivery: undefined, payload: loadedPayload(fd), route: { ...fd.route, stops: undefined } });
  const g = s.world.gates[0];
  const f = s.player.flight;
  f.airborne = true; s.player.status = STATUS.FLYING;
  f.pos = { x: g.center.x - g.normal.x * 3, y: g.center.y + 9, z: g.center.z - g.normal.z * 3 }; // above the ring
  for (let i = 0; i < 30; i++) { f.vel = { x: g.normal.x * 10, y: 0, z: g.normal.z * 10 }; s.step({ forward: 0 }); }
  const missed = s.events.filter((e) => e.type === "gate-missed");
  assert.equal(missed.length, 1);
  assert.equal(missed[0].above, true);
  assert.equal(s.playerRacer.nextGate, 0, "the gate still has to be flown");
});

test("Street Race quiz gates: a wrong ring locks your boost until the next gate; a right one never does; other levels never lock", () => {
  const m = missionById("street-race");
  assert.ok(m.wrongRingLocksBoost && m.quiz.length === m.route.gates.length, "every gate of the race is a quiz gate");
  const through = (s, ring) => {
    const g = s.world.gates[s.playerRacer.nextGate], f = s.player.flight;
    f.airborne = true; s.player.status = STATUS.FLYING;
    f.pos = { x: ring.x - g.normal.x * 3, y: ring.y, z: ring.z - g.normal.z * 3 };
    for (let i = 0; i < 30 && s.world.gates[s.playerRacer.nextGate] === g; i++) { f.vel = { x: g.normal.x * 10, y: 0, z: g.normal.z * 10 }; s.step({ forward: 0 }); }
    assert.notEqual(s.world.gates[s.playerRacer.nextGate], g, "flew through the gate");
    return s.events.filter((e) => e.type === "quiz").at(-1);
  };
  const boostFor = (s, secs) => { const b0 = s.stats.boostTime; for (let t = 0; t < secs; t += DT) s.step({ forward: 1, boost: true }); return s.stats.boostTime - b0; };
  const s = new Session(m);
  const g0 = s.world.gates[0], q0 = s.questions[0];
  const wrong = through(s, g0.rings[(q0.answer + 1) % 3]);
  assert.equal(wrong.correct, false); assert.equal(wrong.boostLocked, true);
  assert.ok(wrong.question.explain.startsWith(BOOST_LOCKED), "the answer toast says why the boost stopped");
  assert.equal(s.questions[0].explain.startsWith(BOOST_LOCKED), false, "the question itself is unchanged");
  assert.equal(s.answers[0].boostLocked, true);
  assert.equal(boostFor(s, 1), 0, "no boost while locked");
  // the next gate, answered right, gives it back
  const right = through(s, s.world.gates[1].rings[s.questions[1].answer]);
  assert.equal(right.correct, true); assert.equal(right.boostLocked, false);
  assert.ok(boostFor(s, 1) > 0.9, "boost again after the next gate");
  // the rivals fly the middle ring and are never asked
  assert.ok(s.answers.every((a) => a.question === s.questions[a.gate].id) && s.answers.length === 2);
  // a level without boost never locks anything
  const fd = missionById("first-delivery");
  const s2 = new Session({ ...fd, delivery: undefined, payload: loadedPayload(fd), route: { ...fd.route, stops: undefined } });
  const e2 = through(s2, s2.world.gates[0].rings[(s2.questions[0].answer + 1) % 3]);
  assert.equal(e2.boostLocked, false); assert.equal(s2.playerRacer.boostLocked, false);
});

test("race splits and live standings", () => {
  const m = missionById("street-race");
  const s = new Session(m);
  const ai = new AIPilot({ aggression: 1, climbStyle: "rush", heatCaution: -Infinity, cornerSpeed: 0.8 });
  let splits = [];
  while (!s.done && s.time < 120) {
    const g = s.guidance(); s.step(ai.input(s.player, g.target, g.landing));
    splits.push(...s.events.filter((e) => e.type === "split")); s.events.length = 0;
    const st = s.standings();
    assert.equal(st.length, s.racers.length);
    assert.equal(new Set(st).size, s.racers.length);
  }
  assert.ok(s.racers.length >= 3, "a race has rivals");
  assert.ok(splits.length >= Math.min(3, s.world.gates.length), `${splits.length} splits`);
  for (const e of splits) if (e.leader) assert.ok(Number.isFinite(e.gap) && e.gap >= 0);
  // whoever has passed more gates ranks higher (while nobody has finished)
  const st = s.standings();
  for (let i = 1; i < st.length; i++) if (st[i].finishTime === null && st[i - 1].finishTime === null && !st[i].drone.finished && !st[i - 1].drone.finished) assert.ok(st[i - 1].nextGate >= st[i].nextGate);
});

test("Dinner Rush: the drone cannot finish at the hub before delivering", () => {
  const s = new Session(missionById("dinner-rush"));
  for (let i = 0; i < 60 * 3; i++) s.step({ climb: 1 });
  for (let i = 0; i < 60 * 30 && s.player.status !== STATUS.LANDED; i++) s.step({ climb: -1 });
  assert.equal(s.player.status, STATUS.LANDED);
  assert.ok(!s.done, "landing back at the hub early does not end the mission");
});

test("pickup event carries before/after hover numbers that match the new mass", () => {
  const s = new Session(missionById("dinner-rush"));
  s.playerRacer.nextGate = 1;   // the quiz hoop on the way to the first pad is flown
  const st = s.currentTask.stop;
  s.player.flight.airborne = true; s.player.status = STATUS.FLYING;
  s.player.flight.pos = { x: st.x, y: st.roof + 5, z: st.z };
  for (let i = 0; i < 60 * 4 && s.taskIndex === 0; i++) { s.player.flight.vel = { x: 0, y: 0, z: 0 }; s.stepDelivery(); }
  const e = s.events.find((x) => x.type === "pickup");
  assert.ok(e, "pickup happened after holding 3 s");
  assert.equal(e.after.payload, DINNER_RUSH.pod + e.order.mass);
  assert.ok(e.after.throttle > e.before.throttle && e.after.motorHeat > e.before.motorHeat);
  assert.equal(e.after.throttle, hoverThrottle(s.player.P));
});

// ---------------------------------------------------------------- missions

test("quiz questions are true on a cool night (15 °C, 2.5 kg)", () => {
  const P = makeParams({ system: { ambient_temp: 15, initial_temp: 15, payload_mass: 2.5 } });
  const q = buildQuestions(P);
  for (const id of ALL_QUIZ_IDS) {
    assert.equal(q[id].options.length, 3);
    assert.equal(new Set(q[id].options).size, 3, id);
  }
});

test("Test Lab: changes only in free flight, logged, and a pilot-ended flight is scored", () => {
  assert.throws(() => new Session(missionById("first-delivery")).applyLab("ambient", 30), /Test Lab/);
  const s = new Session(TEST_RANGE);
  for (let i = 0; i < 60 * 3; i++) s.step({ climb: 1 });
  const e = s.applyLab("payload", 3.2);
  assert.equal(e.before.payload, 2.0); assert.equal(e.after.payload, 3.2);
  s.applyLab("ambient", 35);
  s.applyLab("fan", 0.4);
  assert.equal(s.player.control.speed, 0.4);
  assert.equal(s.applyLab("fan", "Passive").from, 0.4);
  assert.throws(() => s.applyLab("gravity", 3));
  assert.throws(() => s.applyLab("payload", 9), RangeError);
  for (let i = 0; i < 60 * 20; i++) s.step({ forward: 1 });
  s.endTest();
  assert.ok(s.done && s.result.completed && s.result.feasible);
  assert.equal(s.result.labChanges, 4);
  assert.ok(s.result.grade.score > 0);
  s.endTest(); // second call is harmless
});

// ---------------------------------------------------------------- lessons

test("lessons: well-formed, every check has 3 distinct options and a valid answer", () => {
  assert.ok(LESSONS.length >= 6);
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  for (const l of LESSONS) {
    assert.ok(l.steps.length >= 2, l.id);
    for (const st of l.steps) assert.ok(!/NaN|undefined|Infinity/.test(st.body), `${l.id}: ${st.body}`);
    assert.equal(l.check.options.length, 3);
    assert.equal(new Set(l.check.options).size, 3);
    assert.ok(l.check.answer >= 0 && l.check.answer < 3);
    assert.ok(!/NaN|undefined/.test(l.check.explain));
  }
  assert.ok(LESSONS.find((l) => l.id === "bernoulli"));
});

test("lesson: energy flow conserves power in each branch", () => {
  const P = makeParams();
  for (const t of [0.5, 0.65, 0.8, 1.0]) {
    const f = energyFlow(P, t);
    assert.ok(Math.abs(f.escLoss + f.motorLoss + f.shaft - f.branch) < 1e-9, `throttle ${t}`);
    assert.ok(f.motorLoss > f.escLoss, "the motor loses more than the ESC (lesson's check answer)");
  }
});

test("lesson: rotor axis runs 0 -> vi -> 2vi, pressure drops above and jumps by T/A at the disk", () => {
  const ax = rotorAxis(makeParams());
  const at = (zR) => ax.points.reduce((a, b) => (Math.abs(b.zR - zR) < Math.abs(a.zR - zR) ? b : a));
  assert.ok(Math.abs(at(0).v - ax.vi) < 1e-9);
  assert.ok(ax.points[0].v < 0.05 * ax.vi, "still air far above");
  assert.ok(ax.points[ax.points.length - 1].v > 1.9 * ax.vi, "approaches 2 vi far below");
  for (let i = 1; i < ax.points.length; i++) assert.ok(ax.points[i].v >= ax.points[i - 1].v, "speeds up monotonically");
  const above = ax.points.filter((p) => p.zR > 0), below = ax.points.filter((p) => p.zR <= 0);
  assert.ok(above.every((p) => p.p <= 0), "suction above");
  assert.ok(Math.abs(below[0].p - ax.hover.pressureBelow) < 1e-9);
  assert.ok(below.every((p) => p.p > 0));
});

test("lesson: fan claims (h fixed, more heat shed, cooler outlet, big step from off to on)", () => {
  const P = makeParams();
  const s = [0, 0.1, 0.25, 0.5, 1].map((x) => sinkAtFanSpeed(P, x));
  for (let i = 2; i < s.length; i++) {
    assert.ok(Math.abs(s[i].h - s[1].h) < 1e-12, "laminar fully developed: h does not depend on speed");
    assert.ok(s[i].q > s[i - 1].q, "more air sheds more heat");
    assert.ok(s[i].tOut < s[i - 1].tOut, "outlet gets cooler");
    assert.ok(s[i].laminar);
  }
  assert.ok(s[1].q - s[0].q > s[4].q - s[3].q, "off -> 10 % gains more than 50 % -> 100 %");
  assert.ok(Math.abs(s[3].fanPowerAll - s[4].fanPowerAll / 8) < 1e-12, "half speed costs one eighth");
});

test("lesson: power curve bucket and climb cost", () => {
  const P = makeParams();
  const c = powerCurves(P);
  assert.ok(c.best.ratio < 0.75 && c.best.V >= 10 && c.best.V <= 14, JSON.stringify(c.best));
  const T = (aircraftMass(P) * P.system.gravity) / 4;
  assert.equal(c.climb[c.climb.length - 1].ratio, climbPowerRatio(T, 4, P));
  assert.ok(c.level.every((p) => p.ratio <= 1 + 1e-12), "level flight never needs more than hover in this range");
});

test("lesson: heavy hover at 40 °C hits the motor limit, the lightest does not", () => {
  const heavy = payloadHover(4.0, 40), light = payloadHover(1.4, 40);
  assert.ok(heavy.secondsToMotorLimit > 60 && heavy.secondsToMotorLimit < 300, `${heavy.secondsToMotorLimit}`);
  assert.equal(light.secondsToMotorLimit, null);
  assert.ok(heavy.motorHeat > 1.8 * light.motorHeat);
});

test("lesson: ESC levels off with fans, passes its limit without them (30 min hover)", () => {
  const P = makeParams();
  const passive = escWarmup(P, "Passive", 1800), opt = escWarmup(P, "Optimized", 1800), cont = escWarmup(P, "Continuous", 1800);
  const n = opt.length;
  const lastRise = (w) => w[n - 1].esc - w[n - 61].esc; // last 5 minutes (5 s samples)
  assert.ok(lastRise(opt) < 0.5 && lastRise(cont) < 1, "levels off");
  assert.ok(opt[n - 1].esc < P.esc.temp_limit && cont[n - 1].esc < opt[n - 1].esc);
  const hit = passive.find((r) => r.esc >= P.esc.temp_limit);
  assert.ok(hit && hit.t > 600 && hit.t < 1200, `passive hits the limit at ${hit?.t}`);
  for (let i = 1; i < n; i++) assert.ok(passive[i].esc >= passive[i - 1].esc);
  const L = LESSONS.find((l) => l.id === "first-law");
  assert.match(L.steps.map((s) => s.body).join(" "), /passes its 85 °C limit after 1[0-9] min/);
});

// ---------------------------------------------------------------- hangar

test("hangar: every stage can be solved, wrong placements explain why", () => {
  const stages = buildHangar();
  assert.equal(stages.length, 3);
  for (const st of stages) {
    const placed = {};
    for (const piece of st.pieces) {
      const slot = st.slots.find((s) => !placed[s.id] && tryPlace(st, piece, s, placed).ok);
      assert.ok(slot, `${st.id}: ${piece.id} has a slot`);
      placed[slot.id] = piece.id;
    }
    assert.ok(stageComplete(st, placed), st.id);
    // A wrong slot gives a hint
    const piece = st.pieces[0];
    const wrong = st.slots.find((s) => !tryPlace(st, piece, s, {}).ok);
    if (wrong) assert.ok(tryPlace(st, piece, wrong, {}).hint.length > 20);
  }
  const props = stages[1];
  const cw = props.pieces.find((p) => p.dir === "CW"), ccw = props.pieces.find((p) => p.dir === "CCW");
  const fl = props.slots.find((s) => s.id === "prop-fl"), fr = props.slots.find((s) => s.id === "prop-fr");
  assert.ok(tryPlace(props, cw, fl, {}).ok && !tryPlace(props, ccw, fl, {}).ok);
  assert.ok(tryPlace(props, ccw, fr, {}).ok && !tryPlace(props, cw, fr, {}).ok);
  // Diagonals share a direction (torques cancel)
  const dir = Object.fromEntries(props.slots.map((s) => [s.id, s.dir]));
  assert.equal(dir["prop-fl"], dir["prop-rr"]); assert.equal(dir["prop-fr"], dir["prop-rl"]);
  assert.notEqual(dir["prop-fl"], dir["prop-fr"]);
  // An occupied slot is refused
  assert.ok(!tryPlace(props, cw, fl, { "prop-fl": "x" }).ok);
  // The decoy only goes in the bin
  const cooling = stages[2];
  const decoy = cooling.pieces.find((p) => p.type === "spare");
  assert.deepEqual(cooling.slots.filter((s) => tryPlace(cooling, decoy, s, {}).ok).map((s) => s.id), ["bin"]);
});

test("hangar: mass budget adds up to the simulated aircraft mass", () => {
  const P = makeParams();
  const b = massBudget(P);
  const sum = b.rows.reduce((a, [, kg]) => a + kg, 0);
  assert.ok(Math.abs(sum - aircraftMass(P, false)) < 1e-12);
  assert.ok(Math.abs(b.total - b.empty - P.system.payload_mass) < 1e-12);
});

// ---------------------------------------------------------------- progress, badges, skins

test("progress: round trip, corrupt storage, blocked storage", () => {
  const st = memoryStorage();
  const p = new Progress(st);
  p.record("first-delivery", { stars: [{ earned: true }, { earned: false }], total: 900 });
  p.record("first-delivery", { stars: [{ earned: true }, { earned: true }], total: 500 });
  assert.deepEqual(p.best("first-delivery"), { stars: 2, total: 500 });
  assert.equal(p.totalStars(), 2);
  assert.deepEqual(p.award(["liftoff", "engineer"]), ["liftoff", "engineer"]);
  assert.deepEqual(p.award(["liftoff"]), [], "no double awards");
  p.completeLesson("bernoulli"); p.completeHangar(2); p.completeHangar(0);
  assert.deepEqual(p.hangar(), { done: true, perfect: true });
  p.recordQuiz(["fan-law", "sssf"]); p.recordQuiz(["fan-law"]);
  assert.deepEqual(p.quizCorrectIds().sort(), ["fan-law", "sssf"]);
  for (let i = 0; i < 8; i++) p.addTestRun({ i });
  assert.equal(p.testRuns().length, 6); assert.equal(p.testRunCount(), 8);
  assert.equal(p.addToBoard("x", { name: "A", total: 5 }).length, 1);
  st.setItem(STORAGE_KEY, "{not json");
  assert.deepEqual(p.load(), {});
  st.setItem(STORAGE_KEY, "[1,2]");
  assert.deepEqual(p.load(), {});
  const blocked = new Progress({ getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() {} });
  assert.equal(blocked.best("x"), null);
  assert.equal(blocked.addToBoard("x", { total: 1 }), null);
  assert.deepEqual(blocked.award(["liftoff"]), []); // nothing saved, nothing claimed
});

test("badges: unique, complete, and awarded by the right flights", () => {
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);
  for (const b of BADGES) assert.ok(b.name && b.how && b.teaches && b.icon, b.id);
  const prog = new Progress();
  const base = { delivered: true, place: 1, bumps: 0, quizTotal: 3, quizCorrect: 3, minMargin: 25, grade: { score: 100 }, coolingWh: 0, orders: [], failure: null, labChanges: 0, stats: { airTime: 60, fastTime: 40 } };
  const got = badgesForFlight({ mission: missionById("first-delivery"), result: base, progress: prog });
  for (const id of ["liftoff", "signed-for", "clean-line", "gate-ace", "cool-head", "full-marks", "fan-free", "translational"]) assert.ok(got.includes(id), id);
  assert.ok(!got.includes("street-king"));
  assert.equal(badgeById("sand-runner"), undefined, "Pyramid Run's badge left with the level");
  assert.ok(badgesForFlight({ mission: missionById("street-race"), result: { ...base, quizTotal: 0 }, progress: prog }).includes("street-king"));
  assert.ok(!badgesForFlight({ mission: missionById("street-race"), result: { ...base, quizTotal: 0, place: 2 }, progress: prog }).includes("street-king"));
  const failed = badgesForFlight({ mission: missionById("street-race"), result: { ...base, delivered: false, failure: { kind: "thermal" }, grade: { score: 0 }, stats: { airTime: 2, fastTime: 0 } }, progress: prog });
  assert.deepEqual(failed, ["hard-way"]);
  const rush = badgesForFlight({ mission: missionById("dinner-rush"), result: { ...base, quizTotal: 0, orders: [{ onTime: true }, { onTime: true }, { onTime: false }] }, progress: prog });
  assert.ok(!rush.includes("five-star"));
  const lab = badgesForFlight({ mission: TEST_RANGE, result: { ...base, delivered: false, labChanges: 3 }, progress: prog });
  assert.ok(lab.includes("experimenter") && !lab.includes("clean-line"));
  // Progress-based badges
  for (const id of ALL_QUIZ_IDS) prog.recordQuiz([id]);
  for (const l of LESSONS) prog.completeLesson(l.id);
  prog.completeHangar(0);
  for (let i = 0; i < 3; i++) prog.addTestRun({});
  for (const m of MISSIONS) prog.record(m.id, { stars: [{ earned: true }, { earned: true }, { earned: true }], total: 1 });
  const all = badgesFromProgress(prog);
  for (const id of ["thermo-scholar", "lab-scientist", "engineer", "perfect-fit", "bernoulli", "graduate", "star-collector", "mission-master"]) assert.ok(all.includes(id), id);
  assert.deepEqual(badgesFromProgress(new Progress()), []);
});

test("skins: paint only, unlocked by badge count", () => {
  assert.equal(new Set(SKINS.map((s) => s.id)).size, SKINS.length);
  assert.equal(SKINS[0].need, 0);
  assert.ok(SKINS.every((s, i) => i === 0 || s.need > SKINS[i - 1].need));
  assert.ok(SKINS[SKINS.length - 1].need <= BADGES.length);
  assert.ok(skinUnlocked(SKINS[0], 0) && !skinUnlocked(SKINS[1], 0));
  assert.equal(skinById("nope").id, "courier");
});

test("CSV export: website column names, one row per second, values match the model state", () => {
  const s = autopilot(missionById("dinner-rush"));
  const csv = flightCsv(s.player, { mission: "Dinner Rush", strategy: "Optimized" });
  const lines = csv.trim().split("\n");
  assert.match(lines[0], /^# AeroTherm flight export/);
  const head = lines[1].split(",");
  assert.deepEqual(head, CSV_COLUMNS);
  for (const c of ["time_s", "battery_C", "esc_C", "motor_C", "sink_C", "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J", "rejected_heat_J"]) assert.ok(head.includes(c), c);
  const rows = lines.slice(2).map((l) => l.split(",").map(Number));
  assert.equal(rows.length, s.player.history.length);
  const col = (name) => head.indexOf(name);
  for (let i = 1; i < rows.length; i++) assert.ok(Math.abs(rows[i][col("time_s")] - rows[i - 1][col("time_s")] - 1) <= 1 / 60 + 0.011, "1 s rows (within one physics step plus rounding)");
  // spot-check a row against the stored model state
  const k = Math.floor(rows.length / 2), h = s.player.history[k];
  assert.ok(Math.abs(rows[k][col("motor_C")] - h.y[2]) < 1e-3);
  assert.ok(Math.abs(rows[k][col("soc_percent")] - 100 * stateOfCharge(h.y, s.player.P)) < 1e-2);
  assert.ok(rows.every((r) => Math.abs(r[col("energy_residual_J")]) < 1e-3), "First Law closes in every row");
  // payload steps from the orders appear in the data
  assert.ok(new Set(rows.map((r) => r[col("payload_kg")])).size >= 4);
  assert.match(csvFilename("dinner-rush", new Date(2026, 11, 1, 9, 5)), /^aerotherm_dinner-rush_20261201_0905\.csv$/);
});

test("thermal forecast agrees with actually flying on at the same power", async () => {
  const { timeToLimit } = await import("../src/sim/forecast.js");
  const { MOTORS_STOPPED } = await import("../src/physics/thermal.js");
  // hover at 40 °C with 3.5 kg: the forecast must match the time the motor really crosses 80 °C
  const d = new DroneSim({ params: makeParams({ system: { payload_mass: 3.5 } }), ambient: 40 });
  for (let i = 0; i < 60 * 3; i++) d.step({ climb: 1 }, DT);
  for (let i = 0; i < 60 * 6; i++) d.step({}, DT);
  const f = timeToLimit(d);
  assert.equal(f.component, "Motor");
  const t0 = d.t;
  while (!d.finished) d.step({}, DT);
  const actual = d.failure.t - t0;
  assert.equal(d.failure.component, "Motor");
  assert.ok(Math.abs(actual - f.seconds) < 2, `forecast ${f.seconds} s vs actual ${actual.toFixed(1)} s`);
  // a cool, light hover never reaches a limit within the horizon
  const e = new DroneSim({ ambient: 15 });
  for (let i = 0; i < 60 * 3; i++) e.step({ climb: 1 }, DT);
  assert.equal(timeToLimit(e), null);
  assert.equal(typeof MOTORS_STOPPED, "number");
});

// ------------------------------------------------------------ Design Lab sessions

test("Design Lab: any level flies a heat-sink design, only the player's drone, and only if the model accepts it", () => {
  const big = { n_fins: 12, fin_height_mm: 20, pad_thickness_mm: 0.3 };
  for (const m of FLIGHTS) {
    const s = new Session(m, { design: big });
    assert.deepEqual(s.design, big, m.id);
    assert.equal(s.player.P.heatsink.n_fins, 12, m.id);
    // rivals fly the baseline drone
    for (const r of s.racers.filter((x) => !x.isPlayer)) assert.equal(r.drone.P.heatsink.n_fins, BASELINE_DESIGN.n_fins, `${m.id} ${r.drone.name}`);
    // refused designs are refused in every level, with the model's reason
    assert.throws(() => new Session(m, { design: { n_fins: 4, fin_height_mm: 10, pad_thickness_mm: 0.6 } }), /laminar/, m.id);
    assert.throws(() => new Session(m, { design: { n_fins: 7, fin_height_mm: 10, pad_thickness_mm: 0.6 } }), /Fin count/, m.id);
  }
  // the baseline design is simply "no design", everywhere
  for (const m of FLIGHTS) assert.equal(new Session(m, { design: { ...BASELINE_DESIGN } }).design, null);
  assert.throws(() => new Session(TEST_RANGE, { design: { n_fins: 4, fin_height_mm: 10, pad_thickness_mm: 0.6 } }), /laminar/);
  const s = new Session(TEST_RANGE, { design: big });
  assert.equal(s.player.P.heatsink.n_fins, 12);
  assert.equal(s.player.P.heatsink.fin_height, 0.020);
  assert.equal(s.player.P.esc.interface_thickness, 0.0003);
  assert.deepEqual(s.score().design, big);
  // a different sink changes the take-off mass (heat-sink mass counts) and nothing else
  const base = new Session(TEST_RANGE);
  assert.ok(aircraftMass(s.player.P) > aircraftMass(base.player.P));
  for (const k of ["system", "battery", "motor", "fan"]) assert.deepEqual(s.player.P[k], base.player.P[k], k);
});

test("Design Lab: every accepted design hovers inside the motor data over the whole payload range", () => {
  for (const n of [4, 6, 8, 10, 12]) for (const h of [5, 10, 15, 20, 25]) for (const pad of [0.3, 1.2]) {
    const d = { n_fins: n, fin_height_mm: h, pad_thickness_mm: pad };
    if (!checkDesign(d).valid) continue;
    for (const payload of [PAYLOAD_RANGE.min, PAYLOAD_RANGE.max]) {
      const s = new Session(TEST_RANGE, { design: d, payload });
      const P = s.player.P;
      assert.ok(Number.isFinite(throttleForThrust((aircraftMass(P) * P.system.gravity) / P.system.n_motors, P.system)), `${n}x${h} ${payload} kg`);
    }
  }
});

test("Design Lab: a bigger sink and thinner pad really run the ESC cooler in a Test Lab flight", () => {
  const fly = (design) => {
    const s = new Session(TEST_RANGE, { design, ambient: 35, payload: 3.0, strategy: "Continuous" });
    for (let t = 0; t < 240; t += DT) s.step({ forward: s.player.flight.pos.y > 20 ? 0.6 : 0, right: 0, yaw: 0, climb: s.player.flight.pos.y < 20 ? 1 : 0 });
    return s.player.temps;
  };
  const base = fly(null), big = fly({ n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 }), small = fly({ n_fins: 6, fin_height_mm: 15, pad_thickness_mm: 1.2 });
  assert.ok(big[1] < base[1] && base[1] < small[1], `ESC big ${big[1]} base ${base[1]} small ${small[1]}`);
  // the motor only feels the sink through its extra mass (about 80 g here): slightly warmer, never cooler
  assert.ok(big[2] >= base[2] && big[2] - base[2] < 1, `motor big ${big[2]} base ${base[2]}`);
});


test("Test Lab forecast: 5 minutes of hover in the thermal model; fans cool the ESC and cost energy", async () => {
  const { hoverForecast } = await import("../src/sim/forecast.js");
  const base = { ambient: 25, payload: 2.0, design: BASELINE_DESIGN };
  const off = hoverForecast({ ...base, strategy: "Passive" });
  const max = hoverForecast({ ...base, strategy: "Continuous" });
  assert.equal(off.fanWh, 0, "fans off use no energy");
  assert.ok(max.fanWh > 0.1, `fans on full use energy (${max.fanWh} Wh)`);
  assert.ok(max.esc.temp < off.esc.temp - 3, "fans cool the ESC");
  assert.ok(Math.abs(max.motor.temp - off.motor.temp) < 0.01, "fans don't cool the motors");
  assert.ok(Math.abs(off.esc.spare - (85 - off.esc.temp)) < 1e-9);
  // same numbers as stepping the model by hand
  const P = makeParams({ system: { payload_mass: 2.0, ambient_temp: 25 } });
  const { rk4Step, initialState, capacitances } = await import("../src/physics/thermal.js");
  let y = initialState(P, 25); const caps = capacitances(P), th = hoverThrottle(P);
  for (let t = 0; t < 300; t += 0.5) y = rk4Step(y, 0.5, th, CONTROLLERS.Continuous, P, { ambient: 25 }, caps);
  assert.ok(Math.abs(y[1] - max.esc.temp) < 1e-9 && Math.abs(y[2] - max.motor.temp) < 1e-9);
  // a hot day with fans off: the forecast flags the limits
  const hot = hoverForecast({ ambient: 45, payload: 3.5, design: BASELINE_DESIGN, strategy: "Passive" });
  assert.ok(hot.esc.spare < 0 && hot.motor.spare < 0);
});

// ---------------------------------------------------------------- FT-05 in every level's setup

test("FT-05 is no longer a level: every level on the map is a flight, and Street Race follows Dinner Rush", async () => {
  const { ROADMAP, unlockedIds } = await import("../src/ui/roadmap.js");
  assert.equal(missionById("every-gram"), undefined);
  assert.ok(!ROADMAP.some((r) => r.id === "every-gram"));
  assert.deepEqual(FLIGHTS, MISSIONS);
  assert.deepEqual(ROADMAP.map((r) => r.id).sort(), MISSIONS.map((m) => m.id).sort(), "one pin per level");
  assert.ok(MISSIONS.every((m) => !m.bench && m.route), "no workshop level left");
  const open = unlockedIds((id) => (id === "first-delivery" || id === "cool-budget" || id === "dinner-rush" ? 1 : 0));
  assert.ok(open.has("street-race") && !open.has("fan-failure"));
  assert.ok(!MISSIONS.some((m) => m.id === "canyon-run" || m.id === "pyramid-run"), "the two retired levels are gone");
});

test("Every Gram Counts badge: deliver any level with four sinks at or under FT-05's 95.04 g", async () => {
  const { FT05 } = await import("../src/sim/flightTest.js");
  assert.equal(FT05.massTargetG, 95.04);
  const prog = new Progress();
  const base = { delivered: true, place: 1, bumps: 1, quizTotal: 0, quizCorrect: 0, minMargin: 5, grade: { score: 50 }, coolingWh: 1, orders: [], failure: null, labChanges: 0, stats: { airTime: 60, fastTime: 0 } };
  const award = (m, r) => badgesForFlight({ mission: missionById(m) ?? m, result: { ...base, ...r }, progress: prog }).includes("every-gram");
  // the masses the game really computes for four sinks
  const g = (d) => 4 * checkDesign(d).sinkMassG;
  assert.ok(Math.abs(g(BASELINE_DESIGN) - 103.68) < 1e-9);
  assert.ok(Math.abs(g({ n_fins: 10, fin_height_mm: 10, pad_thickness_mm: 0.6 }) - 95.04) < 1e-9);
  assert.equal(award("first-delivery", { sinkMassG: g(BASELINE_DESIGN) }), false, "the baseline is too heavy");
  assert.equal(award("fan-failure", { sinkMassG: g({ n_fins: 10, fin_height_mm: 10, pad_thickness_mm: 0.6 }) }), true, "exactly on target counts");
  assert.equal(award("street-race", { sinkMassG: g({ n_fins: 8, fin_height_mm: 10, pad_thickness_mm: 0.3 }) }), true);
  assert.equal(award("street-race", { sinkMassG: 86.4, delivered: false, failure: { kind: "thermal" } }), false, "it has to deliver");
  assert.equal(award(TEST_RANGE, { sinkMassG: 86.4 }), false, "a level, not the Test Lab");
  // and a real session reports the mass it flew
  const s = new Session(missionById("first-delivery"), { design: { n_fins: 10, fin_height_mm: 10, pad_thickness_mm: 0.6 } });
  assert.ok(Math.abs(s.score().sinkMassG - 95.04) < 1e-9);
});

test("relay and warm-up levels fly the earlier leg with the same heat sinks, and the First Law still closes", () => {
  const big = { n_fins: 12, fin_height_mm: 25, pad_thickness_mm: 0.3 };
  for (const m of MISSIONS.filter((x) => x.prewarm)) {
    const base = new Session(m), s = new Session(m, { design: big });
    const d = s.player;
    assert.ok(d.prewarm.temps[1] < base.player.prewarm.temps[1], `${m.id}: a bigger sink hands over a cooler ESC (${d.prewarm.temps[1]} vs ${base.player.prewarm.temps[1]})`);
    assert.ok(Math.abs(d.energyResidual) < 1e-6 * d.y[4], `${m.id} residual ${d.energyResidual}`);
    for (let t = 0; t < 20; t += DT) s.step({ forward: d.flight.pos.y > 20 ? 0.6 : 0, right: 0, yaw: 0, climb: d.flight.pos.y < 20 ? 1 : 0 });
    assert.ok(Math.abs(d.energyResidual) < 1e-6 * d.y[4], `${m.id} residual in flight ${d.energyResidual}`);
    // the leg is computed once per set of inputs: a second session reuses it and gets the same state
    assert.deepEqual(new Session(m, { design: big }).player.y, new Session(m, { design: { ...big } }).player.y);
  }
});

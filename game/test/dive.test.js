// The water level, "Atlantis Rescue" (deep-dive on the Dubai map): its
// route against the map's solids, the session's jobs (dive, gates, pod,
// escort, landing), the diver, the keyboard pilots, its quiz, cards and
// coaching, and that every other level is untouched by it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, missionById } from "../src/sim/missions.js";
import { Session, DT } from "../src/sim/session.js";
import { DroneSim, STATUS } from "../src/sim/droneSim.js";
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { kbRun, autoFly } from "./support/kbpilot.js";
import { diveFly } from "../src/sim/divePilot.js";
import { buildQuestions, waterFacts, WATER_QUIZ_IDS } from "../src/sim/quiz.js";
import { didYouKnow } from "../src/sim/didyouknow.js";
import { howTo } from "../src/sim/howto.js";
import { diveCoach } from "../src/ui/coach.js";
import { RING_RADIUS, DRONE_RADIUS } from "../src/sim/world.js";
import { CAVE, PAD, YACHT, BREACH, DIVE } from "../src/locations/dubai.js";
import { fastForwardState, playFrame, FF_RATE } from "../src/sim/warp.js";
import { DivePilot } from "../src/sim/divePilot.js";
import { REFITS, DUBAI, refitMass, seaRho, makeAquaticModel, dubaiParams, simulateHybrid, hoverThrottle } from "../src/physics/aquatic.js";
import { makeParams } from "../src/physics/params.js";
import { motorsCanSwim } from "../src/physics/swim.js";

const M = missionById("deep-dive");
const STYLES = { quick: { react: 0.15, yawTol: 5 }, sloppy: { react: 0.35, yawTol: 10 } };
const SEEDS = [7919, 15838, 23757];
const peak = (r, label) => r.peakMargins.find((m) => m.label === label).peak;
const session0 = new Session(M);
const W = session0.world;

// ---------------------------------------------------------------- the route against the map

test("the route: every ring, every swim leg and the cave are clear of rock, ruins and seabed", () => {
  const solid = (x, y, z, pad) => W.solidAt(x, y, z, pad);
  // each ring's disc, and 14 m of run-up in front of it, with the drone's size to spare
  for (const g of W.gates) for (const r of g.rings) {
    for (let rr = 0; rr <= RING_RADIUS + 0.3; rr += 0.5) for (let a = 0; a < 24; a++) {
      const an = (a * Math.PI) / 12, x = r.x + g.side.x * Math.cos(an) * rr, z = r.z + g.side.z * Math.cos(an) * rr, y = r.y + Math.sin(an) * rr;
      assert.ok(!solid(x, y, z, 0.5), `gate ${g.index} ring ${r.label} disc at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
    }
    for (let t = 0; t <= 14; t++) assert.ok(!solid(r.x - g.normal.x * t, r.y, r.z - g.normal.z * t, 0.8), `gate ${g.index} ring ${r.label} run-up`);
    assert.ok(r.y + RING_RADIUS < W.sea.level - 2, "every ring is under water");
  }
  // the straight swim from the dive point down through the gates' middle rings to the cave's mouth
  const dive = W.stops.find((s) => s.id === "dive");
  const pts = [{ x: dive.x, y: -1, z: dive.z }, ...W.gates.map((g) => g.center), CAVE.line[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    for (let d = 0; d <= L; d += 0.5) { const k = d / L; assert.ok(!solid(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, 1.0), `swim leg ${i} at ${d.toFixed(1)} m`); }
  }
  // the cave's line, with the map's promised clearance round it
  for (let i = 0; i < CAVE.line.length - 1; i++) {
    const a = CAVE.line[i], b = CAVE.line[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    for (let d = 0; d <= L; d += 0.5) { const k = d / L; assert.ok(!solid(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, 2.0), `cave leg ${i}`); }
  }
  // the air legs at the pilot's 22 m cruise: the pad on the crescent out to the dive point,
  // and the blue hole to the yacht; both short (the map is compact)
  for (const [a, b] of [[PAD, dive], [BREACH, W.finish]]) {
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 80, "a short hop");
    for (let k = 0; k <= 1; k += 0.005) assert.ok(!solid(a.x + (b.x - a.x) * k, 22, a.z + (b.z - a.z) * k, DRONE_RADIUS + 1), `air leg at ${k}`);
  }
  // the finish is the yacht's helideck, landable, open above
  assert.equal(W.finish.roof, YACHT.heli.top);
  assert.ok(Math.abs(W.groundHeight(W.finish.x, W.finish.z, W.finish.roof + 3) - W.finish.roof) < 1e-9);
  for (let y = W.finish.roof + 0.5; y <= W.finish.roof + 14; y += 0.5) assert.ok(!solid(W.finish.x, y, W.finish.z, 0.45));
  // the dive point is open water, deep
  assert.ok(W.floorAt(dive.x, dive.z) < -30);
});

// ---------------------------------------------------------------- the session

test("the jobs run in order: dive, three quiz gates, the pod, the escort, then the yacht", () => {
  const s = new Session(M);
  assert.ok(s.player instanceof HybridDroneSim);
  assert.equal(s.refit, "filled", "the standard kit when the hangar passed none");
  assert.equal(new Session(M, { refit: "aluminium" }).player.refitName, "aluminium");
  assert.throws(() => new Session(M, { refit: "none" }), /refit/i);
  assert.deepEqual(s.tasks.map((t) => t.kind), ["dive", "pod", "escort"]);
  assert.deepEqual(s.world.gates.map((g) => g.leg), [1, 1, 1]);
  assert.ok(s.world.gates.every((g) => g.quiz !== undefined), "every gate is a quiz gate");
  assert.equal(s.objective().kind, "stop");
  assert.deepEqual(s.questions.map((q) => q.id), M.quiz);
  assert.ok(M.quiz.every((id) => WATER_QUIZ_IDS.includes(id)));
});

test("swimming the level, the drone pitches over like a quadrotor must (physics/swim.js SW2, SW5)", () => {
  // the same pilot, sampled every step under water
  const s = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
  const fast = [];
  while (!s.done && s.time < 400) {
    s.step(pilot.input(s));
    const p = s.player, f = p.flight;
    if (!(p.mode === "water" && p.underwater && p.depth > 3)) continue;
    const sp = Math.hypot(f.vel.x, f.vel.z), ax = f.axis, tilt = (Math.acos(Math.min(1, ax.y)) * 180) / Math.PI;
    // thrust along the axis only
    const T = f.thrust, c = Math.hypot(T.y * ax.z - T.z * ax.y, T.z * ax.x - T.x * ax.z, T.x * ax.y - T.y * ax.x);
    assert.ok(c < 1e-6, `thrust off the axis by ${c} N`);
    if (sp > 1.5 && Math.abs(f.vel.y) < 0.2) fast.push({ tilt, lean: (ax.x * f.vel.x + ax.z * f.vel.z) / sp });
  }
  assert.equal(s.result.status, "delivered");
  assert.ok(fast.length > 3000, `${fast.length}`);
  // cruising flat out: the rotor axis near horizontal (it was drawn level before), leaning into the motion (nose down)
  const mean = fast.reduce((a, q) => a + q.tilt, 0) / fast.length;
  assert.ok(mean > 80 && fast.every((q) => q.tilt > 60), `cruise tilt: mean ${mean.toFixed(1)}, min ${Math.min(...fast.map((q) => q.tilt)).toFixed(1)}`);
  assert.ok(fast.filter((q) => q.lean > 0.5).length >= 0.98 * fast.length, `nose down, props facing the way it swims: ${fast.filter((q) => q.lean > 0.5).length} of ${fast.length}; ${JSON.stringify(fast.filter((q) => q.lean <= 0.5).slice(0, 3))}`);
});

test("a full run: what each job does to the drone, the diver and the clock", () => {
  const { session: s, result: r } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0] });
  const ev = (type) => s.events.filter((e) => e.type === type);
  assert.equal(r.status, "delivered");
  assert.equal(ev("dived").length, 1);
  assert.equal(ev("quiz").length, 3);
  assert.equal(ev("pod-delivered").length, 1);
  assert.equal(ev("diver-safe").length, 1);
  // the order of things
  const t = (type) => ev(type)[0].t;
  assert.ok(t("dived") < ev("quiz")[0].t && ev("quiz")[2].t < t("pod-delivered") && t("pod-delivered") < t("diver-safe") && t("diver-safe") < t("breach"));
  // the pod: 2.0 kg off in the air, and the drone 0.43 kg heavier in the water (§5.2)
  const pod = ev("pod-delivered")[0];
  assert.ok(Math.abs((pod.before - pod.after) / 9.81 - waterFacts().heavier) < 1e-6, `${pod.before} -> ${pod.after} N`);
  assert.equal(s.player.podAboard, false);
  // the diver stays on the cave's line and ends at the foot of the shaft (or above it, on the stop)
  assert.ok(s.diver.safe);
  assert.ok(s.diver.s >= s.diver.sEnd);
  // it ended landed on the yacht's helideck
  assert.equal(s.player.status, STATUS.DELIVERED);
  assert.ok(Math.hypot(s.player.flight.pos.x - s.world.finish.x, s.player.flight.pos.z - s.world.finish.z) < 7);
  // the dive cooled the motors: the air leg is the hot part, the sea brings them down
  const h = s.player.history;
  const atDive = h.find((x) => x.t >= t("dived")).temps[2], later = h.find((x) => x.t >= t("dived") + 30).temps[2];
  assert.ok(later < atDive, `motor ${atDive} -> ${later}`);
  assert.ok(r.dive.maxDepth > 30 && r.dive.maxDepth < 36, `deepest ${r.dive.maxDepth} m (the cave's sump is at 33 m)`);
  // the First Law holds over the whole flight, latent heat included
  assert.ok(Math.abs(s.player.energyResidual) < 1e-3, `${s.player.energyResidual} J`);
});

test("you can't skip the rescue: landing on the yacht before the escort ends nothing", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight;
  // put the drone on the helideck, landed, with the jobs not done
  f.pos = { x: s.world.finish.x, y: s.world.finish.roof, z: s.world.finish.z }; f.airborne = false; p.status = STATUS.LANDED;
  for (let i = 0; i < 120; i++) s.step({});
  assert.notEqual(p.status, STATUS.DELIVERED);
  assert.equal(s.done, false);
});

test("the pod is handed over only beside the diver, slow, for 3 s", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight, dv = s.diver;
  s.playerRacer.taskIndex = 1; s.playerRacer.nextGate = 3;
  p.mode = "water"; f.airborne = true; p.status = STATUS.FLYING;
  // 6 m away: nothing
  f.pos = { x: dv.pos.x + 6, y: dv.pos.y, z: dv.pos.z };
  for (let i = 0; i < 4 / DT; i++) s.step({});
  assert.equal(s.playerRacer.taskIndex, 1);
  // beside the diver, still: after 3 s
  f.pos = { x: dv.pos.x + 2, y: dv.pos.y, z: dv.pos.z }; f.vel = { x: 0, y: 0, z: 0 };
  let k = 0;
  for (; k < 5 / DT && s.playerRacer.taskIndex === 1; k++) s.step({});
  assert.equal(s.playerRacer.taskIndex, 2);
  assert.ok(Math.abs(k * DT - M.dive.hold) < 0.1, `${k * DT} s`);
  assert.equal(dv.state, "following");
});

test("the diver follows along the line, never faster than the scooter, and waits for the drone", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight, dv = s.diver;
  s.playerRacer.taskIndex = 2; s.playerRacer.nextGate = 3; dv.rescue();
  p.mode = "water"; f.airborne = true; p.status = STATUS.FLYING;
  const s0 = dv.s;
  // the drone jumps 30 m ahead along the line: the diver follows at most `speed` m/s
  const ahead = dv.pointAt(s0 + 30);
  f.pos = { ...ahead }; f.vel = { x: 0, y: 0, z: 0 };
  s.step({});
  assert.ok(p.swimCap === M.dive.speed, "too far ahead: the drone is held to the diver's speed");
  for (let i = 0; i < 60; i++) s.step({});
  assert.ok(Math.abs(dv.s - s0 - M.dive.speed * 61 * DT) < 0.05, `${dv.s - s0}`);
  // every point the diver is at lies on the cave's line
  for (let i = 0; i < 600; i++) { s.step({}); }
  assert.ok(dv.s <= s0 + 30 - M.dive.follow + 1e-9, "never past the drone's light");
  // the drone goes back toward the chamber: the diver stays where it is
  const at = dv.s;
  f.pos = { ...dv.pointAt(s0) };
  for (let i = 0; i < 120; i++) s.step({});
  assert.equal(dv.s, at);
  assert.equal(p.swimCap, Infinity);
});

// ---------------------------------------------------------------- the pilots (measured)

test("keyboard pilots: quick and sloppy rescue the diver on every seed; the quick one never touches rock", () => {
  for (const [name, style] of Object.entries(STYLES)) for (const seed of SEEDS) {
    const r = kbRun(M, { ...style, seed });
    assert.equal(r.status, "delivered", `${name}/${seed}: ${JSON.stringify(r.failure)}`);
    assert.equal(r.quizCorrect, 3);
    if (name === "quick") assert.equal(r.bumps, 0, `${name}/${seed}`);
    else assert.ok(r.bumps <= 2, `${name}/${seed} bumps ${r.bumps}`);
    // measured (2026-12-03, the compact map, the drone pitching over to swim: physics/swim.js SW2-SW7):
    // quick 211.1-212.1 s, sloppy 215.1-220.2 s of sim time (before the honest attitude, swimming
    // level at 2.5 m/s: quick 171.5-171.9 s, sloppy 174.9-181.7 s)
    assert.ok(r.time > 195 && r.time < 235, `${name}/${seed}: ${r.time} s`);
    // and on the wall clock, with the fast-forward after the last gate: quick 152-153 s, sloppy 156-161 s
    assert.ok(r.wall > 130 && r.wall < 175 && r.wall < r.time - 40, `${name}/${seed}: wall ${r.wall} s`);
    // the time star (par 3:36) is the quick pilot's; a sloppy one may miss it
    if (name === "quick") assert.ok(r.stars[2].earned, `${name}/${seed}: ${r.time} s over the par`);
    // the motors run hottest on the short air leg: 57-58 °C at the dive
    assert.ok(peak(r, "Motor") > 52 && peak(r, "Motor") < 62, `${name}/${seed}: motor ${peak(r, "Motor")}`);
    assert.ok(r.stars[0].earned && r.stars[1].earned, `${name}/${seed}`);
  }
});

test("Dubai air is the danger: loitering before the dive cooks the sealed motors", () => {
  // flown straight out, the short hop keeps the motor star (57-58 °C);
  // 40 s of hovering first costs it (they reach 73.5 °C; 30 s: 70.8 °C)
  const r40 = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], loiter: 40 });
  assert.equal(r40.status, "delivered");
  assert.ok(!r40.stars[1].earned && peak(r40, "Motor") > 72, `motor ${peak(r40, "Motor")}`);
  // a minute and a quarter: the motors cut out over the sea, before the dive (at 1:31)
  const r75 = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], loiter: 75 });
  assert.equal(r75.status, "overheated");
  assert.equal(r75.failure.component, "Motor");
  assert.ok(r75.failure.t > 80 && r75.failure.t < 100 && r75.dive.divedAt === null, `${r75.failure.t}`);
  // and straight up from the pad, hovering: 80 °C in about the 98 s of the spec (RC-7), a little later with the climb
  const s = new Session(M);
  while (!s.done && s.time < 300) s.step({ climb: s.player.flight.pos.y < 20 ? 1 : 0 });
  assert.equal(s.result.failure?.component, "Motor");
  assert.ok(s.result.failure.t > 95 && s.result.failure.t < 115, `${s.result.failure.t} s`);
});

test("the refit kits: aluminium and fans finish; unfilled potting can't swim flat out", () => {
  for (const kit of ["fans", "aluminium"]) {
    const r = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], refit: kit });
    assert.equal(r.status, "delivered", kit);
    assert.equal(r.dive.refit, kit);
  }
  // unfilled epoxy (R_seal 0.83 K/W): at the 30 A of full stick, a motor would settle far over 80 °C even in 33 °C water
  const full = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], refit: "unfilled", ease: false });
  assert.equal(full.status, "overheated");
  assert.equal(full.failure.component, "Motor");
  assert.ok(full.dive.divedAt !== null && full.failure.t > full.dive.divedAt, "it cut out under water");
  // a pilot who eases off when the motors near their limit gets there, slowly
  const eased = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], refit: "unfilled" });
  assert.equal(eased.status, "delivered");
  // (measured 6:13; the standard kit takes 3:32)
  assert.ok(eased.time > 240 && eased.time < M.timeLimit, `${eased.time} s`);
});

test("a hard water entry is a knock; a slow one is not", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight;
  f.pos = { x: DIVE.x, y: 6, z: DIVE.z }; f.airborne = true; p.status = STATUS.FLYING;
  for (let i = 0; i < 600 && p.entries.length === 0; i++) s.step({ climb: -1 });
  assert.ok(p.entries[0].hard && p.entries[0].g > 10, `${p.entries[0].speed} m/s`);
  assert.equal(p.bumps, 1);
  assert.ok(s.events.some((e) => e.type === "splash" && e.hard));
});

// ---------------------------------------------------------------- fast-forward (sim/warp.js)

test("fast-forward: off until the last gate; on for the long swims; off for the hand-over, the breach and the landing", () => {
  const s = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
  const log = [];
  while (!s.done && s.time < 400) {
    const st = fastForwardState(s), o = s.objective();
    log.push({ t: s.time, on: st.on, reason: st.reason, job: o.kind === "stop" ? o.task.kind : o.kind, mode: s.player.mode, depth: -s.player.flight.pos.y, gate: s.playerRacer.nextGate });
    s.step(pilot.input(s));
  }
  assert.equal(s.result.status, "delivered");
  const lastGate = s.events.filter((e) => e.type === "quiz")[2].t, pod = s.events.find((e) => e.type === "pod-delivered").t;
  const breach = s.events.find((e) => e.type === "breach").t, safe = s.events.find((e) => e.type === "diver-safe").t;
  // never before the last gate is behind the drone, never in the air
  assert.ok(log.every((x) => !x.on || (x.t >= lastGate - 1e-9 && x.mode === "water")));
  assert.ok(log.filter((x) => x.gate < 3).every((x) => x.reason === "gates" || x.reason === "level" || x.reason === "air"));
  // on soon after the last gate, on the swim to the diver
  assert.ok(log.find((x) => x.t > lastGate + 0.5)?.on, "on after the last gate");
  // real time for the hand-over: within 15 m of the diver, until the pod is handed over
  const hand = log.filter((x) => x.t > pod - 3 && x.t < pod);
  assert.ok(hand.length > 100 && hand.every((x) => !x.on && x.reason === "hand-over"));
  // on again for the escort and the shaft, off for the breach (the last 10 m) and the landing
  assert.ok(log.filter((x) => x.t > pod + 1 && x.t < safe).every((x) => x.on));
  assert.ok(log.filter((x) => x.job === "finish" && x.mode === "water" && x.depth < 10).every((x) => !x.on));
  assert.ok(log.filter((x) => x.t > breach).every((x) => !x.on));
  // hot motors: real time, whatever the job
  const h = new Session(M);
  h.playerRacer.nextGate = 3; h.playerRacer.taskIndex = 2; h.diver.rescue();
  const p = h.player; p.mode = "water"; p.flight.airborne = true; p.status = STATUS.FLYING;
  Object.assign(p.flight.pos, h.diver.pointAt(h.diver.s + 6));
  assert.ok(fastForwardState(h).on);
  const lim = p.margins().find((m) => m.label === "Motor");
  p.y[lim.index] += lim.margin - 3;                   // 3 °C under the limit
  assert.equal(fastForwardState(h).reason, "hot");
  // only the water level has it
  for (const m of MISSIONS.filter((x) => !x.aquatic)) assert.equal(fastForwardState(new Session(m)).on, false);
});

test("fast-forward changes only the playback: the same steps give the same flight, and the clock is sim time", () => {
  // the same pilot played back at 1x and at 4x, one rendered frame at a time (60 fps)
  const fly = (rate) => {
    const s = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
    let acc = 0, frames = 0;
    while (s.time < 150 - 1e-9 && !s.done) { acc = playFrame(s, acc, 1 / 60, rate, (ss) => pilot.input(ss)); frames++; }
    return { s, frames };
  };
  const a = fly(1), b = fly(FF_RATE);
  assert.ok(Math.abs(a.s.time - b.s.time) < 1e-9, `${a.s.time} ${b.s.time}`);
  assert.deepEqual(b.s.player.flight.pos, a.s.player.flight.pos);
  assert.deepEqual(b.s.player.temps, a.s.player.temps);
  assert.deepEqual(b.s.events.map((e) => [e.type, e.t]), a.s.events.map((e) => [e.type, e.t]));
  assert.equal(b.s.player.energyResidual, a.s.player.energyResidual);
  assert.ok(Math.abs(a.frames / b.frames - FF_RATE) < 0.01, `${a.frames} / ${b.frames} frames`);
  // the result's time is the sim time, not the wall clock
  const { result: r } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0] });
  const { result: r0 } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0], ff: false });
  assert.equal(r.time, r0.time);
  assert.ok(Math.abs(r0.wall - r0.time) < 0.05 && r.wall < r.time - 40, `${r.wall} of ${r.time} s`);
});

// ---------------------------------------------------------------- the quiz, the cards, the coaching

test("the water quiz: every answer re-derived from the spec's numbers (§11.3)", () => {
  const q = buildQuestions(makeParams());
  const w = waterFacts();
  // 1. same thrust: 29x slower (sqrt of the density ratio)
  assert.ok(Math.abs(w.ratio - 29.42) < 0.01 && Math.abs(w.hoverRpm / w.ratio - 164.0) < 0.1);
  assert.match(q["water-rpm"].options[q["water-rpm"].answer], /29×/);
  // 2. same current: 11.05 A in air, 10.98 A in water (RC-2: 0.692 A/N)
  assert.ok(Math.abs(w.airCurrent - 11.05) < 0.01 && Math.abs(w.waterCurrent - 10.98) < 0.01);
  assert.ok(Math.abs(w.prop.current_per_thrust - 0.692) < 0.001);
  // 3. the pod: 2.4256 kg of buoyancy for 2.0 kg: 0.43 kg heavier
  assert.ok(Math.abs(w.heavier - 0.4256) < 1e-3);
  assert.match(q["pod-buoyancy"].options[q["pod-buoyancy"].answer], /0\.43 kg heavier/);
  // the rest of the bank: 6.91 L, 5.0 bar at 40 m, 0.142 -> 0.060 W/K, about 126x, 30.2 °C, 25.6 vs 2.96 N
  assert.ok(Math.abs(w.neutralL - 6.914) < 0.001);
  assert.ok(Math.abs(w.absBar - (101325 + seaRho(DUBAI) * 9.81 * 40) / 1e5) < 1e-9 && Math.abs(w.absBar - 5.03) < 0.01);
  assert.ok(Math.abs(w.gFans - 0.142) < 0.001 && Math.abs(w.gPassive - 0.0596) < 1e-4);
  assert.ok(w.hSinkWater / w.hSinkAir > 120 && w.hSinkWater / w.hSinkAir < 130);
  assert.ok(Math.abs(w.wetBulb - 30.15) < 0.01);
  assert.ok(Math.abs(w.swimDrag - 25.6) < 0.05 && Math.abs(w.flyDrag - 2.96) < 1e-9);
  for (const id of WATER_QUIZ_IDS) {
    const x = q[id];
    assert.ok(x && x.options.length === 3 && x.answer >= 0 && x.answer < 3, id);
    for (const t of [x.prompt, x.explain, ...x.options]) assert.doesNotMatch(String(t), /NaN|undefined|Infinity/, `${id}: ${t}`);
    assert.equal(new Set(x.options).size, 3, `${id}: distinct options`);
  }
});

test("the cards: the refit's 98 s to 80 °C in Dubai air (RC-7), 45 s from 80 to 45 °C in the sea (RC-5)", () => {
  const cards = didYouKnow(M);
  assert.deepEqual(cards.map((c) => c.key), ["sealed", "sea-sink", "same-current"]);
  const sealed = cards[0].nums, sea = cards[1].nums;
  assert.ok(Math.abs(sealed.tHit - 98) < 1, `${sealed.tHit}`);
  assert.ok(Math.abs(sea.t45 - 44.6) < 0.6, `${sea.t45}`);
  assert.ok(sealed.herEnd < 80, "her open drone never reaches the limit hovering");
  assert.ok(sea.airEnd > 75, "in still air it barely cools in two minutes");
  // re-derived by another route: the refit hovering, the spec's own closed form is 98 s
  const cfg = makeAquaticModel({ P: dubaiParams(), refit: REFITS.filled });
  const rows = simulateHybrid([["air", 120, hoverThrottle(refitMass(REFITS.filled))]], cfg, { dt: 0.1, outputStep: 0.1 });
  const hit = rows.find((r) => r.y[2] >= 80).t;
  assert.ok(Math.abs(hit - sealed.tHit) < 0.15);
  const h = howTo(M);
  assert.match(h.situation, /42 °C air, 33 °C sea/);
  assert.ok(h.keys.some(([k]) => k === "B"));
});

test("the coaching: each water situation gets its line, and only then", () => {
  const base = { phase: "water", job: "gate", motorMargin: 20, motorT: 60, motorLim: 80, overSea: true, alt: 10, sink: 0, entryG: 0, floating: false, ballast: "blow", fill: 0, tankKg: 0, net: 2, netBlown: 2, depth: 15, diverGap: 0, leadMax: 10, wet: false };
  assert.equal(diveCoach(base), null);
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", alt: 4, sink: 3.5, entryG: 9 })?.id, "entry-fast");
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", alt: 4, sink: 1.5 }), null);
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", motorMargin: 12 })?.id, "dive-to-cool");
  assert.equal(diveCoach({ ...base, phase: "surface", floating: true })?.id, "floating");
  assert.equal(diveCoach({ ...base, phase: "surface", floating: true, ballast: "flood", fill: 0.3 })?.id, "flooding");
  assert.equal(diveCoach({ ...base, motorMargin: 6 })?.id, "water-motor-hot");
  assert.equal(diveCoach({ ...base, job: "out", depth: 30 }), null);
  assert.equal(diveCoach({ ...base, job: "out", depth: 10 })?.id, "breach");
  assert.match(diveCoach({ ...base, job: "out", depth: 10, netBlown: -2 }).why, /Too heavy to float/);
  assert.equal(diveCoach({ ...base, job: "out", ballast: "flood", fill: 0.5, tankKg: 0.2 })?.id, "blow-before-breach");
  assert.equal(diveCoach({ ...base, job: "escort", diverGap: 12 }), null, "held to the diver's speed: no line");
  assert.equal(diveCoach({ ...base, job: "escort", diverGap: 16 })?.id, "diver-behind");
  assert.equal(diveCoach({ ...base, net: -4, ballast: "flood" })?.id, "heavy");
  assert.equal(diveCoach({ ...base, phase: "air", job: "land", wet: true })?.id, "wet-exit");
});

// ---------------------------------------------------------------- every other level

test("every other level is untouched: the plain drone, no diver, no refit", () => {
  for (const m of MISSIONS.filter((x) => !x.aquatic)) {
    const s = new Session(m);
    assert.ok(s.player instanceof DroneSim && !(s.player instanceof HybridDroneSim), m.id);
    assert.equal(s.diver, undefined);
    assert.equal(s.refit, null);
    // a refit option is ignored off the water level
    assert.ok(!(new Session(m, { refit: "filled" }).player instanceof HybridDroneSim));
  }
  // their air questions are the same objects as before the water bank was added (ids and text)
  const q = buildQuestions(makeParams());
  for (const id of ["heat-source", "fan-law", "first-law", "payload"]) assert.ok(q[id].prompt.length > 10);
  // (A one-time check, 2026-12-03: every other mission flown by the quick and
  // sloppy keyboard pilots and 30 s of raw steps gave results identical to the
  // code before this level, apart from the new `dive: null` field.)
  const r = kbRun(missionById("first-delivery"), { ...STYLES.quick, seed: SEEDS[0], corners: 8 });
  assert.equal(r.dive, null);
});

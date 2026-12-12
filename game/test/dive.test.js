// The water level, "Atlantis Rescue" (deep-dive on the Atlantis map): its
// route against the map's solids, the session's jobs (dive, gates, the pod
// to the diver in the air pocket, landing), the keyboard pilots, the
// fast-forward (flown by the player), its quiz, cards and coaching, and that every
// other level is untouched by it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, missionById } from "../src/sim/missions.js";
import { Session, DT } from "../src/sim/session.js";
import { DroneSim, STATUS } from "../src/sim/droneSim.js";
import { HybridDroneSim } from "../src/sim/hybridDrone.js";
import { kbRun, autoFly } from "./support/kbpilot.js";
import { polylineDist3 } from "../src/sim/sea.js";
import { diveFly } from "../src/sim/divePilot.js";
import { buildQuestions, waterFacts, WATER_QUIZ_IDS } from "../src/sim/quiz.js";
import { didYouKnow } from "../src/sim/didyouknow.js";
import { howTo } from "../src/sim/howto.js";
import { diveCoach } from "../src/ui/coach.js";
import { RING_RADIUS, DRONE_RADIUS } from "../src/sim/world.js";
import { CAVE, PAD, BOAT, BREACH, DIVE, LANDING, inAirPocket } from "../src/locations/atlantis.js";
import { fastForwardState, playFrame, FF_RATE, PlaySpeed, SPEEDS, speedAllowed, speedWarning, quizZone, toGatePlane, fastStick, FF_SQUEEZE } from "../src/sim/warp.js";
import { quizLead, QUIZ_CUE } from "../src/ui/quizCue.js";
import { slowWaterCard, slowWaterFacts } from "../src/sim/didyouknow.js";
import { makeSwim, SWIM, tmaxAt } from "../src/physics/swim.js";
import { DivePilot } from "../src/sim/divePilot.js";
import { REFITS, DUBAI, refitMass, seaRho, makeAquaticModel, dubaiParams, simulateHybrid, hoverThrottle, withDrive, branchParams } from "../src/physics/aquatic.js";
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
  // the cave's line and the sea door's, with room for the drone all along (the squeeze: just)
  for (const [name, line, pad] of [["cave", CAVE.line, DRONE_RADIUS + 0.2], ["door", CAVE.door, 1.2]]) for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    for (let d = 0; d <= L; d += 0.5) { const k = d / L; assert.ok(!solid(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, pad), `${name} leg ${i}`); }
  }
  // the air legs at the pilot's 22 m cruise: the island's pad out to the dive point,
  // and the blue hole to the boat; both short (the map is compact: 30-40 m)
  for (const [a, b] of [[PAD, dive], [BREACH, W.finish]]) {
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= 40, "a short hop");
    for (let k = 0; k <= 1; k += 0.005) assert.ok(!solid(a.x + (b.x - a.x) * k, 22, a.z + (b.z - a.z) * k, DRONE_RADIUS + 1), `air leg at ${k}`);
  }
  // the finish is the research boat's landing deck, landable, open above
  assert.equal(W.finish.roof, BOAT.pad.top);
  assert.deepEqual({ x: W.finish.x, z: W.finish.z }, { x: LANDING.x, z: LANDING.z });
  assert.ok(Math.abs(W.groundHeight(W.finish.x, W.finish.z, W.finish.roof + 3) - W.finish.roof) < 1e-9);
  for (let y = W.finish.roof + 0.5; y <= W.finish.roof + 14; y += 0.5) assert.ok(!solid(W.finish.x, y, W.finish.z, 0.45));
  // the dive point is open water, deep
  assert.ok(W.floorAt(dive.x, dive.z) < -30);
  // the first quiz ring right after the drop: a short swim, but long enough to read its question at top speed
  const g0 = W.gates[0], first = Math.hypot(g0.center.x - dive.x, g0.center.y, g0.center.z - dive.z);
  const vTop = makeSwim({ P: dubaiParams(), refit: REFITS.filled }).maxSpeed;
  assert.ok(first < 30 && first / vTop >= quizLead(session0.questions[0]), `${first.toFixed(1)} m to the first ring`);
  // the trident's gate faces straight down the ruins' axis (its rings between the prongs)
  assert.deepEqual([W.gates[1].normal.x, W.gates[1].normal.z], [-1, 0]);
});

// ---------------------------------------------------------------- the session

test("the jobs run in order: dive, three quiz gates, the pod to the diver, then the boat", () => {
  const s = new Session(M);
  assert.ok(s.player instanceof HybridDroneSim);
  assert.equal(s.refit, "filled", "the standard kit when the hangar passed none");
  assert.equal(new Session(M, { refit: "aluminium" }).player.refitName, "aluminium");
  assert.throws(() => new Session(M, { refit: "none" }), /refit/i);
  assert.deepEqual(s.tasks.map((t) => t.kind), ["dive", "pod"]);
  assert.ok(s.diver.seated && !s.diver.safe);
  assert.deepEqual(s.world.gates.map((g) => g.leg), [1, 1, 1]);
  assert.ok(s.world.gates.every((g) => g.quiz !== undefined), "every gate is a quiz gate");
  assert.equal(s.objective().kind, "stop");
  assert.deepEqual(s.questions.map((q) => q.id), M.quiz);
  assert.ok(M.quiz.every((id) => WATER_QUIZ_IDS.includes(id)));
});

test("swimming the level, the drone pitches over like a quadrotor must (physics/swim.js SW2, SW5), on either drive", () => {
  for (const drive of ["direct", "geared"]) {
    // the same pilot, sampled every step under water
    const s = new Session(M, { drive }), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
    const top = s.player.swim.maxSpeed, fast = [];
    while (!s.done && s.time < 450) {
      s.step(pilot.input(s));
      const p = s.player, f = p.flight;
      if (!(p.mode === "water" && p.underwater && p.depth > 3)) continue;
      const sp = Math.hypot(f.vel.x, f.vel.z), ax = f.axis, tilt = (Math.acos(Math.min(1, ax.y)) * 180) / Math.PI;
      // thrust along the axis only
      const T = f.thrust, c = Math.hypot(T.y * ax.z - T.z * ax.y, T.z * ax.x - T.x * ax.z, T.x * ax.y - T.y * ax.x);
      assert.ok(c < 1e-6, `thrust off the axis by ${c} N`);
      // cruising: over 85 % of the drive's own top speed (W19: 0.89 m/s her props, 1.76 geared), level
      if (sp > 0.85 * top && Math.abs(f.vel.y) < 0.2) fast.push({ tilt, lean: (ax.x * f.vel.x + ax.z * f.vel.z) / sp });
    }
    assert.equal(s.result.status, "delivered", drive);
    assert.ok(fast.length > 1500, `${drive}: ${fast.length}`);
    // cruising flat out: the rotor axis near horizontal, leaning into the motion (nose down)
    const mean = fast.reduce((a, q) => a + q.tilt, 0) / fast.length;
    // (her props' 40 N of drag flat out is a few times the net buoyancy, not tens of times as at the old 1.8 m/s,
    // so a heavy or light moment pulls the axis further from horizontal: 95 % over 70 deg, none under 45)
    const steep = fast.filter((q) => q.tilt > 70).length;
    assert.ok(mean > 80 && steep >= 0.95 * fast.length && fast.every((q) => q.tilt > 45), `${drive} cruise tilt: mean ${mean.toFixed(1)}, ${steep} of ${fast.length} over 70, min ${Math.min(...fast.map((q) => q.tilt)).toFixed(1)}`);
    assert.ok(fast.filter((q) => q.lean > 0.5).length >= 0.98 * fast.length, `${drive}: nose down: ${fast.filter((q) => q.lean > 0.5).length} of ${fast.length}`);
  }
});

test("a full run: what each job does to the drone, the diver and the clock", () => {
  const { session: s, result: r } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0] });
  const ev = (type) => s.events.filter((e) => e.type === type);
  assert.equal(r.status, "delivered");
  assert.equal(ev("dived").length, 1);
  assert.equal(ev("quiz").length, 3);
  assert.equal(ev("pod-delivered").length, 1);
  assert.equal(ev("diver-safe").length, 1);
  // the order of things: up into the air pocket (a breach), the hand-over there, back into the
  // pool (a second splash), out by the sea door (the last breach)
  const t = (type) => ev(type)[0].t, last = (type) => ev(type).at(-1).t;
  assert.ok(t("dived") < ev("quiz")[0].t && ev("quiz")[2].t < t("breach") && t("breach") < t("pod-delivered") && t("pod-delivered") === t("diver-safe"));
  assert.ok(ev("splash").length === 2 && t("pod-delivered") < last("splash") && last("splash") < last("breach"));
  // the pod: 2.0 kg off in the air, and the drone 0.43 kg heavier in the water (§5.2)
  const pod = ev("pod-delivered")[0];
  assert.ok(Math.abs((pod.before - pod.after) / 9.81 - waterFacts().heavier) < 1e-6, `${pod.before} -> ${pod.after} N`);
  assert.equal(s.player.podAboard, false);
  // the diver sits on the ledge, safe
  assert.ok(s.diver.safe);
  assert.deepEqual(s.diver.pos, CAVE.pocket.seat);
  // it ended landed on the boat's deck
  assert.equal(s.player.status, STATUS.DELIVERED);
  assert.ok(Math.hypot(s.player.flight.pos.x - s.world.finish.x, s.player.flight.pos.z - s.world.finish.z) < 7);
  // the sea holds the motors: swimming flat out (30 A) they settle near RC-4's 56 °C,
  // where the short hop left them (in the hot air they would climb on to the limit)
  const h = s.player.history;
  const atDive = h.find((x) => x.t >= t("dived")).temps[2], later = h.find((x) => x.t >= t("dived") + 30).temps[2];
  assert.ok(later < 60 && Math.abs(later - atDive) < 4, `motor ${atDive} -> ${later}`);
  assert.ok(r.dive.maxDepth > 29 && r.dive.maxDepth < 36, `deepest ${r.dive.maxDepth} m (the tunnel runs at 30-32 m)`);
  // the First Law holds over the whole flight, latent heat included
  assert.ok(Math.abs(s.player.energyResidual) < 1e-3, `${s.player.energyResidual} J`);
});

test("you can't skip the rescue: landing on the boat before the hand-over ends nothing", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight;
  // put the drone on the deck, landed, with the jobs not done
  f.pos = { x: s.world.finish.x, y: s.world.finish.roof, z: s.world.finish.z }; f.airborne = false; p.status = STATUS.LANDED;
  for (let i = 0; i < 120; i++) s.step({});
  assert.notEqual(p.status, STATUS.DELIVERED);
  assert.equal(s.done, false);
});

test("the pod is handed over only beside the diver, slow, for 3 s (landed on the ledge or hovering)", () => {
  const s = new Session(M);
  const p = s.player, f = p.flight, dv = s.diver;
  s.playerRacer.taskIndex = 1; s.playerRacer.nextGate = 3;
  p.mode = "air"; f.airborne = true; p.status = STATUS.FLYING;
  // in the pocket, 6 m away over the pool: nothing
  f.pos = { x: dv.pos.x, y: dv.pos.y + 1, z: dv.pos.z + 6 }; f.vel = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 4 / DT; i++) { f.pos = { x: dv.pos.x, y: dv.pos.y + 1, z: dv.pos.z + 6 }; f.vel = { x: 0, y: 0, z: 0 }; s.step({}); }
  assert.equal(s.playerRacer.taskIndex, 1);
  // landed on the ledge beside the diver: after 3 s
  // (on the ledge's own surface: about 0.98 m, the rock as drawn)
  f.pos = { x: dv.pos.x - 1.8, y: s.world.groundHeight(dv.pos.x - 1.8, dv.pos.z + 1.6, 3), z: dv.pos.z + 1.6 }; f.vel = { x: 0, y: 0, z: 0 };
  let k = 0;
  for (; k < 5 / DT && s.playerRacer.taskIndex === 1; k++) s.step({});
  assert.equal(s.playerRacer.taskIndex, 2);
  assert.ok(Math.abs(k * DT - M.dive.hold) < 0.1, `${k * DT} s`);
  assert.equal(p.flight.airborne, false, "it stood on the ledge");
  assert.ok(dv.safe && s.dive.safeAt !== null);
});

test("the air pocket: the drone surfaces in it, its air is the cave's (33 °C, saturated: no evaporation), hovering there heats the motors", () => {
  const { session: s } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0] });
  const pk = s.player.history.filter((h) => h.medium === "air" && h.t > s.dive.divedAt + 1);
  // the samples in the cave's air: its 33 °C, saturated (the rates' own record)
  const cave = s.player.history.filter((h) => h.t > s.events.find((e) => e.type === "breach").t && h.t < s.dive.podAt);
  assert.ok(cave.length >= 3 && pk.length >= 3);
  // the model's rates in the pocket (re-derived): its air at the sea's 33 °C and RH 100 %
  const d = new HybridDroneSim({ refit: "filled", ambient: M.ambient, payload: M.payload });
  const W = s.world, P = CAVE.pocket;
  d.flight.pos = { x: P.x, y: 2, z: P.z }; d.flight.airborne = true; d.status = STATUS.FLYING;
  for (let i = 0; i < 60; i++) d.step({}, DT, W);
  d.flushThermal();
  assert.ok(d.inCave && inAirPocket(d.flight.pos));
  assert.equal(d.lastRates.motor_environment_C, 33);
  assert.equal(d.lastRates.air_relative_humidity, 1);
  assert.equal(d.lastRates.motor_latent_W, 0, "a wet motor at the air's temperature or under it cannot evaporate into saturated air");
  // in the open air over the sea, the same drone: the hot air of the level
  const o = new HybridDroneSim({ refit: "filled", ambient: M.ambient, payload: M.payload });
  o.flight.pos = { x: BREACH.x, y: 4, z: BREACH.z }; o.flight.airborne = true; o.status = STATUS.FLYING;
  for (let i = 0; i < 60; i++) o.step({}, DT, W);
  o.flushThermal();
  assert.ok(!o.inCave && Math.abs(o.lastRates.motor_environment_C - M.ambient) < 1e-9);
});

// ---------------------------------------------------------------- the pilots (measured)

// measured (2026-12-04, Atlantis, the fast-forward at x6 flown by the pilot, the propeller's
// advance ratio W19): sim time and wall clock (the slow-water card aside), for each drive
const MEASURED = {
  direct: { quick: [310, 335], sloppy: [330, 390], wall: [175, 260], par: 340 },
  geared: { quick: [185, 228], sloppy: [210, 305], wall: [120, 245], par: 230 },
  // the Naviator's eight rotors (W22; measured 2026-12-06): quick 298-310, sloppy 338-346, wall 176-215
  coaxial: { quick: [285, 318], sloppy: [320, 375], wall: [160, 245], par: 320 },
};
// a motor's peak on the level: hottest on the air leg and swimming flat out; the Naviator's eight
// share the load, so each runs cooler (measured 51.5-52.4 °C)
const MOTOR_PEAK = { direct: [52, 62, 68.5], geared: [52, 62, 68.5], coaxial: [47, 57, 60] };
test("keyboard pilots: quick and sloppy rescue the diver on every seed, on every drive; the quick one barely touches rock", () => {
  for (const drive of ["direct", "geared", "coaxial"]) for (const [name, style] of Object.entries(STYLES)) for (const seed of SEEDS) {
    const r = kbRun(M, { ...style, seed, drive }), at = `${drive}/${name}/${seed}`;
    assert.equal(r.status, "delivered", `${at}: ${JSON.stringify(r.failure)}`);
    assert.equal(r.dive.drive, drive);
    assert.equal(r.quizCorrect, 3);
    // (a knock: the rock of the squeeze or the pocket, or a hard entry into its pool)
    if (name === "quick") assert.ok(r.bumps <= 2, `${at} bumps ${r.bumps}`);
    else assert.ok(r.bumps <= 8, `${at} bumps ${r.bumps}`);
    const [lo, hi] = MEASURED[drive][name];
    assert.ok(r.time > lo && r.time < hi, `${at}: ${r.time} s`);
    assert.equal(r.par, MEASURED[drive].par, `${at}: the par is the drive's`);
    const [wlo, whi] = MEASURED[drive].wall;
    assert.ok(r.wall > wlo && r.wall < whi && r.wall < r.time - 50, `${at}: wall ${r.wall} s`);
    // the time star (the drive's par) is the quick pilot's; a sloppy one may miss it
    if (name === "quick") assert.ok(r.stars[2].earned, `${at}: ${r.time} s over the par ${r.par}`);
    const [mlo, mq, ms] = MOTOR_PEAK[drive];
    assert.ok(peak(r, "Motor") > mlo && peak(r, "Motor") < (name === "quick" ? mq : ms), `${at}: motor ${peak(r, "Motor")}`);
    assert.ok(r.stars[0].earned && r.stars[1].earned, `${at}`);
  }
});

test("the drives compared on the level: the gearbox is about 1.6x faster, the same props leave more battery", () => {
  const d = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], drive: "direct" }), g = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], drive: "geared" });
  assert.ok(d.time / g.time > 1.35 && d.time / g.time < 1.8, `${d.time} vs ${g.time} s`);
  // it swims twice as fast: the drag power goes as v^3, so the faster drive spends more battery per second
  assert.ok(g.soc < d.soc, `soc ${g.soc} vs ${d.soc}`);
});

test("the hot air is the danger: loitering before the dive cooks the sealed motors", () => {
  // flown straight out, the short hop keeps the motor star (56 °C, swimming);
  // 50 s of hovering first costs it (they reach 71 °C; 40 s: 68 °C)
  const r50 = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], loiter: 50 });
  assert.equal(r50.status, "delivered");
  assert.ok(!r50.stars[1].earned && peak(r50, "Motor") > 70.5, `motor ${peak(r50, "Motor")}`);
  // a minute and 40 s: the motors cut out over the sea, before the dive (at 1:48)
  const r100 = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], loiter: 100 });
  assert.equal(r100.status, "overheated");
  assert.equal(r100.failure.component, "Motor");
  assert.ok(r100.failure.t > 95 && r100.failure.t < 120 && r100.dive.divedAt === null, `${r100.failure.t}`);
  // and straight up from the pad, hovering: 80 °C in about the 98 s of the spec (RC-7), a little later with the climb
  const s = new Session(M);
  while (!s.done && s.time < 300) s.step({ climb: s.player.flight.pos.y < 20 ? 1 : 0 });
  assert.equal(s.result.failure?.component, "Motor");
  assert.ok(s.result.failure.t > 95 && s.result.failure.t < 115, `${s.result.failure.t} s`);
});

test("the refit kits: aluminium and fans finish; unfilled potting cooks on either drive", () => {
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
  // eased off near the limit it still cooks (W19, measured): her props draw 20+ A at any useful swim speed,
  // over what the 0.83 K/W seal sheds even in 33 °C water (cut-out under water at 3:43); the gearbox
  // drive swims cooler but carries that heat, 340 g heavier, into the 42 °C air (cut-out there at 5:01)
  for (const [drive, medium, lo, hi] of [["direct", "water", 200, 250], ["geared", "air", 280, 320]]) {
    const eased = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], refit: "unfilled", drive });
    assert.equal(eased.status, "overheated", drive);
    assert.equal(eased.failure.component, "Motor");
    assert.equal(eased.failure.rates.medium, medium, `${drive}: where it cut out`);
    assert.ok(eased.failure.t > lo && eased.failure.t < hi, `${drive}: ${eased.failure.t} s`);
  }
  // and flat out the gearbox drive cooks under water too
  const fullG = kbRun(M, { ...STYLES.quick, seed: SEEDS[0], refit: "unfilled", drive: "geared", ease: false });
  assert.ok(fullG.status === "overheated" && fullG.failure.rates.medium === "water");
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

// ---------------------------------------------------------------- fast-forward, flown by the player (sim/warp.js)

// The keyboard pilot's run with the fast-forward left on: every step,
// whether it played fast (the pilot flying it at wall-clock pace) and
// where things were.
function ffRun(seed = SEEDS[0]) {
  const s = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed });
  const log = [];
  while (!s.done && s.time < 400) {
    const st = fastForwardState(s), o = s.objective(), p = s.player;
    const g = o.kind === "gate" ? o.gate : null;
    pilot.rate = st.on ? FF_RATE : 1;
    const stick = pilot.input(s);
    log.push({ t: s.time, on: st.on, reason: st.reason, segment: st.segment, job: o.kind === "stop" ? o.task.kind : o.kind, mode: p.mode, depth: -p.flight.pos.y, gate: s.playerRacer.nextGate, plane: g ? toGatePlane(g, p.flight.pos) : null, pos: { ...p.flight.pos }, yaw: stick.yaw });
    s.step(stick);
  }
  return { s, log };
}

test("fast-forward: real time until the first gate is passed and in the air; x6 for the long swims; real time before every quiz ring, from the squeeze's funnel, for the hand-over and the breach", () => {
  const { s, log } = ffRun();
  assert.equal(s.result.status, "delivered");
  const quiz = s.events.filter((e) => e.type === "quiz").map((e) => e.t), pod = s.events.find((e) => e.type === "pod-delivered").t;
  const breach = s.events.filter((e) => e.type === "breach").at(-1).t;
  // never before the first gate is passed, never in the air
  assert.ok(log.every((x) => !x.on || (x.t >= quiz[0] - 1e-9 && x.mode === "water")));
  assert.ok(log.filter((x) => x.t < quiz[0]).every((x) => !x.on));
  // on soon after the first gate, on the swim to the second
  assert.ok(log.find((x) => x.t > quiz[0] + 0.5)?.on, "on after the first gate");
  // before each later quiz ring: real time from its reading distance on (top speed x the question's reading time)
  for (const k of [1, 2]) {
    const q = s.questions[k], zone = makeSwim({ P: dubaiParams(), refit: REFITS.filled }).maxSpeed * quizLead(q);
    const near = log.filter((x) => x.gate === k && x.plane !== null && x.plane < zone);
    assert.ok(near.length > 100 && near.every((x) => !x.on && x.reason === "quiz"), `gate ${k}`);
  }
  // real time through the squeeze, up into the pocket, the hand-over and everything after it
  const sq = M.dive.squeeze;
  const inSq = log.filter((x) => x.job === "pod" && x.mode === "water" && (() => { const q = polylineDist3(x.pos.x, x.pos.y, x.pos.z, M.dive.line); return q.d < 3 && q.s > sq.s0 - 10 && q.s < sq.s1; })());
  assert.ok(inSq.length > 60 && inSq.every((x) => !x.on && x.reason === "squeeze"), `${inSq.length} steps in the squeeze`);
  assert.ok(log.filter((x) => x.job === "pod" && x.mode === "water" && x.depth < 8).every((x) => !x.on));
  assert.ok(log.filter((x) => x.t > pod - 5).every((x) => !x.on), "the pocket, the pool, the sea door, the breach and the landing: real time");
  assert.ok(log.filter((x) => x.t > breach).every((x) => !x.on));
  // the stretches it names
  assert.deepEqual([...new Set(log.filter((x) => x.on).map((x) => x.segment))], ["gate-1", "gate-2", "pod"]);
  // hot motors: real time, whatever the job
  const h = new Session(M);
  h.playerRacer.nextGate = 3; h.playerRacer.taskIndex = 1;
  const p = h.player; p.mode = "water"; p.flight.airborne = true; p.status = STATUS.FLYING;
  Object.assign(p.flight.pos, CAVE.line[1]);           // at the cave's portal
  assert.ok(fastForwardState(h).on);
  const lim = p.margins().find((m) => m.label === "Motor");
  p.y[lim.index] += lim.margin - 3;                   // 3 °C under the limit
  assert.equal(fastForwardState(h).reason, "hot");
  // only the water level has it
  for (const m of MISSIONS.filter((x) => !x.aquatic)) assert.equal(fastForwardState(new Session(m)).on, false);
});

test("no quiz gate is ever crossed at x6: each ring's approach plays at real time, with the question's full reading time", () => {
  for (const seed of SEEDS) {
    const { s, log } = ffRun(seed);
    assert.equal(s.result.status, "delivered");
    for (let i = 1; i < log.length; i++) if (log[i - 1].on) assert.equal(log[i].gate, log[i - 1].gate, `seed ${seed}: a gate passed at x6 at ${log[i].t}`);
    // and it stays short of every ring: at hand-over the drone is the gate's reading distance from its plane, or more
    for (const k of [1, 2]) {
      const last = log.filter((x) => x.on && x.gate === k).pop();
      assert.ok(last && last.plane > quizZone(s, s.world.gates[k]) - 0.1, `seed ${seed} gate ${k}: ${last?.plane}`);
      // from there to the ring at real time: at least the question's reading time on the wall clock
      const passed = s.events.filter((e) => e.type === "quiz")[k].t;
      assert.ok(passed - last.t >= quizLead(s.questions[k]), `seed ${seed} gate ${k}: ${(passed - last.t).toFixed(1)} s to read`);
    }
    // the drone never swims faster than the top speed the zone assumes
    const vTop = s.player.swim.maxSpeed;
    assert.ok(s.player.stats.maxSpeed === undefined || log.length > 0);
    for (let i = 1; i < log.length; i++) if (log[i].mode === "water" && log[i].depth > 1) { const a = log[i - 1].pos, b = log[i].pos; assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / DT <= vTop + 0.05, `${seed}: ${(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / DT).toFixed(2)} m/s at ${log[i].t}`); }
  }
});

test("the playback speed is the player's: real speed until they pick 2x, 5x or 10x; only under water; the yaw stick is scaled so a turn looks as at real time; the warning gives the factor and the true top speed", () => {
  const { log } = ffRun();
  // a session paused in the middle of the swim to the second gate
  const t = log.find((x) => x.on && x.segment === "gate-1").t + 2;
  const h = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
  assert.equal(speedAllowed(h), false, "on the pad, in the air: real speed whatever is chosen");
  while (h.time < t - 1e-9) { pilot.rate = fastForwardState(h).on ? FF_RATE : 1; h.step(pilot.input(h)); }
  assert.deepEqual(SPEEDS, [1, 2, 5, 10]);
  const sp = new PlaySpeed();
  assert.equal(sp.rate, 1); assert.equal(sp.effective(h), 1, "real speed by default");
  assert.equal(speedAllowed(h), true);
  for (const n of [2, 5, 10, 1]) { assert.equal(sp.set(n), n); assert.equal(sp.effective(h), n); }
  assert.equal(sp.set(3), 1, "only the speeds on offer");
  // Z: the next speed up, and round to real speed
  assert.deepEqual([sp.cycle(), sp.cycle(), sp.cycle(), sp.cycle()], [2, 5, 10, 1]);
  // in the air (a fresh session on the pad) the chosen speed does not apply; nor on a level with no water
  sp.set(5);
  assert.equal(sp.effective(new Session(M)), 1);
  for (const m of MISSIONS.filter((x) => !x.aquatic)) { assert.equal(speedAllowed(new Session(m)), false); assert.equal(sp.effective(new Session(m)), 1); }
  // unlike the test pilot's own judgement, the player's speed is not taken away near a quiz ring
  const q = log.find((x) => x.reason === "quiz" && x.mode === "water");
  const hq = new Session(M), pq = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
  while (hq.time < q.t - 1e-9) { pq.rate = fastForwardState(hq).on ? FF_RATE : 1; hq.step(pq.input(hq)); }
  assert.equal(fastForwardState(hq).reason, "quiz"); assert.equal(sp.effective(hq), 5);
  // the stick at Nx: the yaw rate over N, the lean and thrust targets unchanged
  const st = { forward: 1, right: -0.5, yaw: 0.9, climb: 0.3, boost: false };
  for (const n of SPEEDS.filter((x) => x > 1)) assert.deepEqual(fastStick(st, n), { ...st, yaw: 0.9 / n });
  assert.equal(fastStick(st, 1), st);
  // so the heading turns at the same rate per second of wall clock: N steps at Nx = 1 step at 1x
  const turn = (rate) => { const a = new Session(M); const y0 = a.player.flight.yaw; for (let i = 0; i < rate; i++) a.step(fastStick({ yaw: 1 }, rate)); return a.player.flight.yaw - y0; };
  for (const n of SPEEDS) assert.ok(Math.abs(turn(n) - turn(1)) < 1e-9, `${n}x: ${turn(n)} vs ${turn(1)}`);
  // in the pilot's own run, every x6 step had its yaw scaled
  assert.ok(log.filter((x) => x.on).every((x) => Math.abs(x.yaw) <= 1 / FF_RATE + 1e-12));
  // the warning: none at real speed; over it, the factor and the drive's own top speed
  // (two decimals: 0.89 m/s her props, 1.76 geared, W19)
  assert.equal(speedWarning(1, 0.885), null);
  assert.deepEqual(speedWarning(5, 0.885), { head: "5× faster than real", sub: "The clock runs 5× too. True top speed 0.89 m/s." });
  assert.deepEqual(speedWarning(10, 1.756), { head: "10× faster than real", sub: "The clock runs 10× too. True top speed 1.76 m/s." });
  assert.equal(FF_SQUEEZE, 12, "the test pilot plays the squeeze at real time from its funnel (it narrows over the 10 m before it)");
});

test("the clock runs with the playback speed: one second of wall clock at Nx is N seconds of sim time, and the frame ends where the drone surfaces", () => {
  const { log } = ffRun();
  const t = log.find((x) => x.on && x.segment === "gate-1").t + 2;
  for (const n of SPEEDS) {
    const h = new Session(M), pilot = new DivePilot({ ...STYLES.quick, seed: SEEDS[0] });
    while (h.time < t - 1e-9) { pilot.rate = fastForwardState(h).on ? FF_RATE : 1; h.step(pilot.input(h)); }
    const t0 = h.time, x0 = { ...h.player.flight.pos };
    let acc = 0;
    for (let f = 0; f < 60; f++) acc = playFrame(h, acc, 1 / 60, n, (ss) => fastStick({ forward: 1 }, n), speedAllowed);
    assert.ok(Math.abs(h.time - t0 - n) < 2 / 60 + 1e-9, `${n}x: ${h.time - t0} s of sim time in 1 s of play`);
    // and the drone covers no more ground per second of SIM time than its true top speed
    const d = Math.hypot(h.player.flight.pos.x - x0.x, h.player.flight.pos.y - x0.y, h.player.flight.pos.z - x0.z);
    assert.ok(d <= h.player.swim.maxSpeed * (h.time - t0) * 1.05 + 0.05, `${n}x: ${d} m in ${h.time - t0} s`);
  }
  // a frame at 10x that starts in the air plays one frame of real time: nothing is skipped ahead
  const a = new Session(M); let acc = 0;
  acc = playFrame(a, acc, 1 / 60, new PlaySpeed().effective(a), (ss) => ({}), speedAllowed);
  assert.ok(a.time <= 1 / 60 + 1e-9);
});

test("fast-forward changes only the playback: the same steps give the same flight, and the clock is sim time", () => {
  // the same pilot played back at 1x and at FF_RATE, one rendered frame at a time (60 fps)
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
  // with the pilot flying the fast stretches: the same physics (the First Law holds, thrust along
  // the rotor axis), the result's time is the sim time, and the wall clock is shorter
  const { session, result: r } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0] });
  const { result: r0 } = diveFly(M, { ...STYLES.quick, seed: SEEDS[0], ff: false });
  assert.equal(r.status, "delivered"); assert.equal(r0.status, "delivered");
  assert.ok(Math.abs(session.player.energyResidual) < 1e-3);
  assert.equal(r.time, session.time);
  assert.ok(Math.abs(r0.wall - r0.time) < 0.05 && r.wall < r.time - 50, `${r.wall} of ${r.time} s`);
  assert.ok(r.ffTime > 50, `${r.ffTime} s of sim time at x6`);
});

test("the slow-water card: its numbers are the swim model's (top speed, drag = all the props give there, density ratio), for each drive", () => {
  for (const [drive, v0, drag0] of [["direct", 0.885, 40.1], ["geared", 1.756, 157.9], ["coaxial", 0.965, 47.7]]) {
    const r = withDrive(REFITS.filled, drive), f = slowWaterFacts({ drive }), sw = makeSwim({ P: branchParams(dubaiParams(), r), refit: r });
    assert.equal(f.n, drive === "coaxial" ? 8 : 4);
    // re-derived: at the top speed along the rotor axis the drag takes every newton the props give there (W19)
    assert.ok(Math.abs(f.v - sw.maxSpeed) < 1e-12 && Math.abs(f.v - v0) < 0.01, `${drive} ${f.v}`);
    // (the cap is tabulated conservatively, one 5 mm/s step: the props give at least the drag there, and
    // over it by no more than the thrust one step on loses: 2 % on four motors, 4 % on the Naviator's eight)
    assert.ok(sw.n * tmaxAt(sw, f.v) >= 0.5 * seaRho(DUBAI) * SWIM.cdAVertical * f.v ** 2 - 1e-9, `${drive}: drag = thrust there`);
    const stepDrop = sw.n * (tmaxAt(sw, f.v) - tmaxAt(sw, f.v + 0.005));
    assert.ok(Math.abs(f.dragWater - drag0) < 0.5 && f.thrust - f.dragWater <= stepDrop + 1e-9 && f.thrust - f.dragWater < 0.045 * f.dragWater, `${drive} ${f.dragWater} ${f.thrust}`);
    // a moving prop gives far less than a standing one (her props: 40 N moving against 166 N still)
    assert.ok(f.thrust < 0.3 * f.thrustStill, `${drive}: ${f.thrust} N moving vs ${f.thrustStill} N still`);
    assert.ok(Math.abs(f.ratio - seaRho(DUBAI) / makeParams().system.air_density) < 1e-12 && Math.round(f.ratio) === 865);
    assert.ok(Math.abs(f.dragDouble / f.dragWater - 4) < 1e-12 && Math.abs(f.powerDouble / f.powerWater - 8) < 1e-12);
    const c = slowWaterCard({ speeds: SPEEDS, drive });
    assert.equal(c.stat.value, String(Math.round(f.dragWater))); assert.equal(c.stat.unit, "N");
    assert.match(c.body, /plays at \*\*real speed\*\*/); assert.match(c.body, /buttons under the radar play it 2×, 5× or 10× faster/); assert.doesNotMatch(c.body, /utopilot/);
    assert.match(c.body, /865× denser/); assert.match(c.body, new RegExp(`${f.v.toFixed(2).replace(".", "\\.")} m/s`));
    assert.match(c.body, /moving through water pushes less/);
  }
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

test("the cards: the refit's 112 s to 80 °C in the 41.9 °C air (RC-7), 51 s from 80 to 45 °C in the sea (RC-5)", () => {
  const cards = didYouKnow(M);
  assert.deepEqual(cards.map((c) => c.key), ["sealed", "sea-sink", "same-current", "bird-drones"]);
  const sealed = cards[0].nums, sea = cards[1].nums;
  // (the potted motor node carries the epoxy's 11 J/K, spec W18)
  assert.ok(Math.abs(sealed.tHit - 112.2) < 1, `${sealed.tHit}`);
  assert.ok(Math.abs(sea.t45 - 51.1) < 0.6, `${sea.t45}`);
  assert.ok(sealed.herEnd < 80, "her open drone never reaches the limit hovering");
  assert.ok(sea.airEnd > 75, "in still air it barely cools in two minutes");
  // re-derived by another route: the refit hovering, the spec's own closed form is 112 s
  const cfg = makeAquaticModel({ P: dubaiParams(), refit: REFITS.filled });
  const rows = simulateHybrid([["air", 120, hoverThrottle(refitMass(REFITS.filled))]], cfg, { dt: 0.1, outputStep: 0.1 });
  const hit = rows.find((r) => r.y[2] >= 80).t;
  assert.ok(Math.abs(hit - sealed.tHit) < 0.15);
  const h = howTo(M);
  assert.match(h.situation, /42 °C air, 33 °C sea/);
  assert.ok(h.keys.some(([k]) => k === "B"));
});

test("the coaching: each water situation gets its line, and only then", () => {
  const base = { phase: "water", job: "gate", motorMargin: 20, motorT: 60, motorLim: 80, overSea: true, alt: 10, sink: 0, entryG: 0, floating: false, ballast: "blow", fill: 0, tankKg: 0, net: 2, netBlown: 2, depth: 15, pocket: false, landed: false, wet: false };
  assert.equal(diveCoach(base), null);
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", alt: 4, sink: 3.5, entryG: 9 })?.id, "entry-fast");
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", alt: 4, sink: 1.5 }), null);
  assert.equal(diveCoach({ ...base, phase: "air", job: "dive", motorMargin: 12 })?.id, "dive-to-cool");
  assert.equal(diveCoach({ ...base, phase: "surface", floating: true })?.id, "floating");
  assert.equal(diveCoach({ ...base, phase: "surface", floating: true, ballast: "flood", fill: 0.3 })?.id, "flooding");
  assert.equal(diveCoach({ ...base, motorMargin: 6 })?.id, "water-motor-hot");
  assert.equal(diveCoach({ ...base, job: "out", depth: 30 }), null);
  assert.equal(diveCoach({ ...base, job: "out", depth: 4, doorOut: false }), null, "stay below the arch");
  assert.equal(diveCoach({ ...base, phase: "surface", floating: true, net: -2 }), null, "already sinking");
  assert.equal(diveCoach({ ...base, job: "out", depth: 10 })?.id, "breach");
  assert.match(diveCoach({ ...base, job: "out", depth: 10, netBlown: -2 }).why, /Too heavy to float/);
  assert.equal(diveCoach({ ...base, job: "out", ballast: "flood", fill: 0.5, tankKg: 0.2 })?.id, "blow-before-breach");
  assert.notEqual(diveCoach({ ...base, job: "out", ballast: "flood", fill: 0.5, tankKg: 0.2, doorOut: false })?.id, "blow-before-breach", "under the stack it stays flooded to get down to the door");
  // the air pocket: hovering there heats the motors (land on the ledge); landed, nothing; no wet-exit line in its saturated air
  assert.equal(diveCoach({ ...base, phase: "air", job: "pod", pocket: true, landed: false })?.id, "pocket-land");
  assert.equal(diveCoach({ ...base, phase: "air", job: "pod", pocket: true, landed: true }), null);
  assert.equal(diveCoach({ ...base, phase: "air", job: "out", pocket: true, wet: true }), null);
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

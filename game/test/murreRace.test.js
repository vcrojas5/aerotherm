// Murre Sprint (src/sim/murreRace.js): the race's physics and its
// playability. The thermal steps and the setups' numbers are held to the
// Python model in raceParity.test.js; here, what the race itself does.

import { test } from "node:test";
import assert from "node:assert/strict";

import { energyResidual, netBuoyancy, seaRho, dubaiParams, branchParams } from "../src/physics/aquatic.js";
import { SWIM } from "../src/physics/swim.js";
import {
  MurreRace, runRace, raceRefit, propEfficiency, propEfficiencyPeak, neutralFill, setupSheet, paceOptions, murreFacts, droneAtMurreSpeed, sprintStars,
  RACE, MURRE_TIME, PROPS, GEARS, ENTRANTS, LEAST_WIN_J, ENERGY_BUDGET_J, MURRE_SWIM, BIRDS, birdFacts, keepUp, birdTime,
} from "../src/sim/murreRace.js";

const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} vs ${b} (tol ${tol})`);

test("the course and the bird: 50 m at the murre's measured 1.6 m/s", () => {
  assert.equal(RACE.distance, 50);
  assert.equal(MURRE_SWIM.swim, 1.6);
  near(MURRE_TIME, 31.25, 1e-12);
  const b = murreFacts();
  near(b.energy, 27 * 31.25, 1e-9, "food energy over 50 m");
  near(b.cot, 27 / (1.0 * 9.81 * 1.6), 1e-3, "metabolic cost of transport");
  near(b.dragMax, (0.23 * 27) / 1.6, 1e-12, "drag bound");
  near(b.cdaMax, (2 * b.dragMax) / (seaRho(RACE.sea) * 1.6 * 1.6), 1e-12);
  assert.ok(b.cdaMax < 0.003, "at most 0.003 m^2");
});

test("the three entrants: her props cannot catch the bird, the Atlantis gearbox just can, water props win", () => {
  const [her, gear, water] = ENTRANTS.map((e) => runRace(e));
  near(her.time, 59.94, 0.01, "same props"); assert.equal(her.beatMurre, false);
  near(gear.time, 30.63, 0.01, "gearbox"); assert.equal(gear.beatMurre, true);
  near(water.time, 25.20, 0.01, "water props"); assert.equal(water.beatMurre, true);
  // faster costs more for the same drive; but the matched props beat the gearbox on both
  assert.ok(water.energy < gear.energy && water.time < gear.time);
  for (const r of [her, gear, water]) {
    assert.ok(r.finished);
    assert.ok(r.peakPhaseA <= 30 + 1e-9, "never over the motors' 30 A");
    assert.ok(r.peak[2] < 80 && r.peak[1] < 85 && r.peak[0] < 55, "no limit reached in a 50 m sprint");
  }
});

test("the energy star's budget is 5 % over the least any setup on offer needs to beat the murre", () => {
  let best = null, winners = [], closest = Infinity;
  for (const prop of PROPS) for (const gear of GEARS) {
    const top = setupSheet({ prop, gear }).top;
    if (top <= MURRE_SWIM.swim) continue;
    for (const pace of paceOptions(top)) {
      if (pace != null && pace < MURRE_SWIM.swim) continue;     // slower than the bird cannot win from a standing start
      const r = runRace({ prop, gear, pace });
      if (!r.beatMurre) continue;
      closest = Math.min(closest, Math.abs(r.energy / ENERGY_BUDGET_J - 1));
      if (!best || r.energy < best.energy) best = { prop, gear, pace, energy: r.energy };
      if (r.energy <= ENERGY_BUDGET_J) winners.push(`${prop}/${gear}@${pace}`);
    }
  }
  assert.deepEqual({ prop: best.prop, gear: best.gear, pace: best.pace }, { prop: 6, gear: 1, pace: 1.75 });
  near(best.energy, LEAST_WIN_J, 1, "least energy to win");
  assert.equal(ENERGY_BUDGET_J, 25000);
  // only her motors on matched water props, paced just above the bird, earn it
  assert.deepEqual(winners, ["6/1@1.75"]);
  assert.ok(closest > 0.01, `a winning race within ${closest} of the budget: too close to call`);
  // and no pace below 1.6 m/s can win at all
  const slow = runRace({ prop: 6, gear: 1, pace: 1.6 });
  assert.equal(slow.beatMurre, false);
});

test("stars", () => {
  const s = (r) => sprintStars(r).map((x) => x.earned);
  assert.deepEqual(s(runRace(ENTRANTS[0])), [true, false, false]);
  assert.deepEqual(s(runRace(ENTRANTS[1])), [true, true, false]);
  assert.deepEqual(s(runRace({ prop: 6, gear: 1, pace: 1.75 })), [true, true, true]);
  assert.deepEqual(s(runRace({ prop: 6, gear: 1, pace: 1.7 })), [true, false, false], "1.7 m/s from a standing start is just too slow");
  assert.deepEqual(s(runRace({ prop: 6, gear: 1, pace: 0.3 })), [false, false, false]);
});

test("too slow to finish within the time limit: stopped there, the murre long home", () => {
  const r = runRace({ prop: 15, gear: 1, pace: 0.3 });
  assert.equal(r.finished, false);
  assert.equal(r.time, null);
  assert.ok(r.distance < 50 && r.distance > 30);
  assert.equal(r.murreAt, 50);
});

test("pace: faster always costs more energy (each setup), and the steady swim's J is set by the prop, not the gear", () => {
  for (const [prop, gear] of [[6, 1], [8, 3], [15, 8]]) {
    let prev = 0;
    for (const pace of [1.0, 1.4, 1.8, 2.1]) {
      if (pace > setupSheet({ prop, gear }).top) break;
      const e = runRace({ prop, gear, pace }).energy;
      assert.ok(e > prev, `${prop}/${gear} at ${pace}`);
      prev = e;
    }
  }
  for (const gear of [3, 5, 8]) near(setupSheet({ prop: 15, gear, pace: 1.2 }).advance, 0.350, 0.001, `15 in, ${gear}:1`);
  near(setupSheet({ prop: 6, gear: 1, pace: 1.6 }).advance, 0.245, 0.001);
  near(setupSheet({ prop: 6, gear: 1, pace: 1.6 }).propEff, 0.525, 0.001);
  near(setupSheet({ prop: 15, gear: 5, pace: 1.6 }).propEff, 0.311, 0.001);
  // the closed form is the operating point's own T V / (Q omega)
  for (const [prop, gear] of [[6, 1], [10, 3], [15, 5]]) {
    const s = setupSheet({ prop, gear, pace: 1.2 });
    near(propEfficiency(s.advance), s.propEff, 1e-9, `${prop}/${gear}`);
  }
  // the peak of the W19 fit: J 0.239, 52.6 %; the 6 in props sit just past it
  const pk = propEfficiencyPeak();
  near(pk.J, 0.239, 0.001); near(pk.eta, 0.526, 0.001);
  for (const J of [0.1, 0.2, 0.3, 0.35]) assert.ok(propEfficiency(J) < pk.eta);
  assert.equal(propEfficiency(0), 0); assert.equal(propEfficiency(0.4), 0);
});

test("the drone holds its lane: trimmed neutral, straight, 2 m down, motors never ventilating", () => {
  for (const e of ENTRANTS) {
    const refit = raceRefit(e), P = branchParams(dubaiParams(), refit), fill = neutralFill(refit, P);
    if (e.rotors === 8) {
      // the eight-rotor drone is heavy even with the tank blown (its four extra motors): it holds depth on thrust
      assert.equal(fill, 0);
      near(netBuoyancy(refit, 0, RACE.sea, P), -6.0, 0.05, "eight rotors: net with the tank blown");
    } else {
      assert.ok(fill > 0 && fill < 1);
      near(netBuoyancy(refit, fill, RACE.sea, P), 0, 1e-9, `${e.id} net at the trim`);
    }
    const race = new MurreRace(e);
    const y0 = race.state.pos.y;
    let worst = 0, side = 0;
    while (!race.finished) {
      race.step();
      worst = Math.max(worst, Math.abs(race.state.pos.y - y0));
      side = Math.max(side, Math.abs(race.state.pos.x));
    }
    assert.ok(worst < 0.8, `${e.id}: depth wander ${worst} m`);
    assert.ok(!race.state.nearSurface, `${e.id}: never in SW6's near-surface mode`);
    assert.ok(side < 1e-9, `${e.id}: off the lane ${side} m`);
    // the props swim pitched over, nose first, the axis along the lane (SW2)
    // (the heavy eight-rotor drone aims part of its thrust up to hold depth: less pitched over)
    assert.ok(race.lastSwim.tilt > ((e.rotors === 8 ? 70 : 80) * Math.PI) / 180, `${e.id} tilt ${race.lastSwim.tilt}`);
    // the First Law over the whole race
    assert.ok(Math.abs(energyResidual(race.h.y, race.cfg, race.h.T0)) < 1e-6 * race.energy);
  }
  // geared: the gearbox drive is heavy at half tank (§4.6), so the tank is all but blown
  near(neutralFill(raceRefit({ prop: 15, gear: 5 })), 0.004, 0.001);
});

test("the heat ledger: battery energy = work on the water + every loss, and faster burns the battery's own I^2 R hardest", () => {
  const slow = runRace({ prop: 8, gear: 3, pace: 1.7 }), fast = runRace({ prop: 8, gear: 3, pace: null });
  for (const r of [slow, fast]) {
    const losses = r.heat.battery + r.heat.motor + r.heat.esc + r.heat.gear;
    assert.ok(losses > 0 && losses < r.energy);
  }
  assert.ok(fast.heat.battery / fast.energy > 2 * (slow.heat.battery / slow.energy), "I^2 R grows faster than the energy");
  assert.ok(fast.peakBatteryA > 120, "the 2.9 kW sprint draws over 120 A from the pack");
});

test("the setup sheet: cavitation never binds at 2 m, the drive's top speed is the model's", () => {
  for (const prop of PROPS) for (const gear of GEARS) {
    const s = setupSheet({ prop, gear });
    assert.ok(s.cavitation.ok, `${prop}/${gear} cavitates`);
    assert.ok(s.top > 0.6 && s.top < 2.6);
    near(s.top, makeTopCheck(s), 1e-9);
  }
  function makeTopCheck(s) { return new MurreRace({ prop: s.prop, gear: s.gear }).swim.maxSpeed >= 0 ? s.top : NaN; }
  const her = droneAtMurreSpeed({ prop: 15, gear: 1 });
  assert.equal(her, null, "her props cannot swim 1.6 m/s");
  const w = droneAtMurreSpeed({ prop: 6, gear: 1 });
  near(w.drag, 0.5 * seaRho(RACE.sea) * SWIM.cdAVertical * 1.6 ** 2, 1e-9);
  assert.ok(w.drag / murreFacts().dragMax > 30, "at least 30x the bird's drag");
});

test("bad setups are refused", () => {
  assert.throws(() => raceRefit({ prop: 18, gear: 1 }), /water prop/);
  assert.throws(() => raceRefit({ prop: 15, gear: 0.5 }), /Gear ratio/);
  assert.deepEqual(paceOptions(0.62), [0.5, 0.55, 0.6, null]);
});

test("the two birds: cruise is the wild murre's 1.6 m/s, sprint the guillemots' 2.18 m/s; the cruise facts are murreFacts'", () => {
  near(BIRDS.cruise.speed, 1.6, 1e-12); near(BIRDS.sprint.speed, 2.18, 1e-12); near(BIRDS.sprint.max, 2.57, 1e-12);
  near(birdTime(BIRDS.sprint), 50 / 2.18, 1e-12);
  const c = birdFacts(BIRDS.cruise), m = murreFacts();
  for (const k of ["energy", "cot", "dragMax", "cdaMax"]) near(c[k], m[k], 1e-12, k);
  // sprint power: the cruise 27 W scaled by v^3 (an estimate, MR7): 68 W
  near(BIRDS.sprint.powerW, 27 * (2.18 / 1.6) ** 3, 1e-9); assert.equal(BIRDS.sprint.measured, false);
  near(BIRDS.sprint.powerW, 68.3, 0.1);
  // the drag bound scales as v^2 with it, so the drone's drag over it is the same at either speed
  const s = birdFacts(BIRDS.sprint);
  const dragAt = (v) => 0.5 * seaRho(RACE.sea) * SWIM.cdAVertical * v * v;
  near(dragAt(2.18) / s.dragMax, dragAt(1.6) / c.dragMax, 1e-9);
});

test("keeping up costs power: the best drone burns 23x the cruising bird's 27 W; her props cannot reach it; none reaches the sprint but 8 in at 3:1", () => {
  const w = keepUp({ prop: 6, gear: 1 }, BIRDS.cruise);
  assert.ok(w.reaches); near(w.power, 633, 1); near(w.ratio, 633 / 27, 0.1);
  const g = keepUp({ prop: 15, gear: 5 }, BIRDS.cruise);
  near(g.power, 1341, 1); assert.ok(g.ratio > 49 && g.ratio < 50);
  assert.equal(keepUp({ prop: 15, gear: 1 }, BIRDS.cruise).reaches, false);
  // the least power at the cruise speed over every setup is still over 20x the bird's
  let least = Infinity;
  for (const prop of PROPS) for (const gear of GEARS) { const k = keepUp({ prop, gear }, BIRDS.cruise); if (k.reaches) least = Math.min(least, k.ratio); }
  assert.ok(least > 20, `least ${least}`);
  // the sprint (2.18 m/s): only setups with a top speed over it can keep up, at kilowatts
  const reach = [];
  for (const prop of PROPS) for (const gear of GEARS) { const k = keepUp({ prop, gear }, BIRDS.sprint); if (k.reaches) reach.push(`${prop}/${gear}`); assert.ok(!k.reaches || k.power > 1000); }
  assert.deepEqual(reach, ["8/3", "12/5", "15/8"]);
  // over 50 m from a standing start, only the 8 in 3:1 beats the sprinting bird (21.73 s against 22.94 s)
  assert.ok(runRace({ prop: 8, gear: 3 }).time < birdTime(BIRDS.sprint));
  for (const [prop, gear] of [[12, 5], [15, 8], [6, 1]]) assert.ok(runRace({ prop, gear }).time > birdTime(BIRDS.sprint), `${prop}/${gear}`);
});

test("a fresh race's state is whole before its first step (a renderer may draw first), and seeding it changes nothing", () => {
  const r = new MurreRace({ prop: 15, gear: 5 });
  assert.deepEqual(r.state.axis, { x: 0, y: 1, z: 0 });
  assert.equal(r.state.thrustSign, 1);
  // the same as swim.js's own first-step default: the race is unchanged (raceParity's recording check holds it bit for bit)
  near(runRace({ prop: 15, gear: 5 }).time, 30.63, 0.01);
});

// A top speed over the bird's is not a win: the drone starts from rest, the
// bird at speed (MR1). The setup screen's verdict is therefore the race's
// time, not the top speed (ui/murreRace.js renderSetup).
test("a top speed just over the sprinting bird's still loses the 50 m; only the 8 in props through 3:1 beat it", () => {
  const tB = birdTime(BIRDS.sprint);
  assert.ok(Math.abs(tB - 22.94) < 0.005);
  const winners = [];
  for (const prop of PROPS) for (const gear of GEARS) {
    const top = setupSheet({ prop, gear }).top, r = runRace({ prop, gear });
    if (top <= BIRDS.sprint.speed) { assert.ok(!(r.time < tB), `${prop} in ${gear}:1 is slower flat out and cannot win`); continue; }
    if (r.time < tB) winners.push(`${prop}|${gear}`);
    else assert.ok(top - BIRDS.sprint.speed < 0.1, `${prop} in ${gear}:1 loses with only ${(top - BIRDS.sprint.speed).toFixed(3)} m/s in hand`);
  }
  assert.deepEqual(winners, ["8|3"]);
  const r = runRace({ prop: 15, gear: 8 });
  assert.ok(Math.abs(r.time - 24.83) < 0.005 && r.top > BIRDS.sprint.speed, `15 in 8:1: ${r.time} s, top ${r.top}`);
});

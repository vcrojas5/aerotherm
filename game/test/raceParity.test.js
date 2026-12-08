// Murre Sprint (src/sim/murreRace.js) against the Python reference model,
// as diveParity.test.js holds the Atlantis dive to it.
//
// race_inputs.json (record_race.mjs): five races, every stepHybrid call
// the race made and its final state. race_reference.json
// (make_race_reference.py): aerotherm_model/aquatic.py simulate_hybrid
// (solve_ivp) driven by exactly those inputs, and every setup the game
// offers (prop size x water gear, W20/W21): top swim speed and the steady
// swim at the murre's 1.6 m/s.
//
// Regenerate both when the race or the model changes:
//   node test/record_race.mjs && python3 test/make_race_reference.py

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as A from "../src/physics/aquatic.js";
import { MurreRace, raceRefit, setupSheet, PROPS, GEARS, RACE } from "../src/sim/murreRace.js";
import { RACES, recordRace } from "./record_race.mjs";

const rec = JSON.parse(readFileSync(new URL("./race_inputs.json", import.meta.url)));
const ref = JSON.parse(readFileSync(new URL("./race_reference.json", import.meta.url)));

test("the recording is the race as it runs now (re-record if this fails)", () => {
  for (const r of RACES) {
    const now = recordRace(r), was = rec.races[r.id];
    assert.equal(now.n, was.n, r.id);
    assert.ok(Math.abs(now.game.time - was.game.time) < 1e-9, `${r.id}: time ${now.game.time} vs ${was.game.time}`);
    assert.ok(Math.abs(now.game.energy - was.game.energy) < 1e-6, r.id);
  }
});

test("every race's thermal steps through stepHybrid match the Python solver (0.02 °C, 0.05 % energy)", () => {
  let worstT = 0, worstE = 0;
  for (const r of RACES) {
    const data = rec.races[r.id], pyr = ref.races[r.id];
    const refit = raceRefit(r);
    const cfg = A.makeAquaticModel({ P: A.branchParams(A.dubaiParams(), refit), refit, sea: RACE.sea });
    let st = A.initialHybridState(cfg, data.T0, "water");
    const ys = [st.y];
    for (const [m, dt, inp] of data.segs) { st = A.stepHybrid(st, inp, dt, m, cfg); ys.push(st.y); }
    assert.equal(ys.length, pyr.n + 1);
    pyr.steps.forEach((k, i) => {
      const py = pyr.rows[i], y = ys[k];
      for (let j = 0; j < 4; j++) worstT = Math.max(worstT, Math.abs(y[j] - py[j]));
      for (let j = 4; j < 8; j++) if (Math.abs(py[j]) > 100) worstE = Math.max(worstE, Math.abs(y[j] - py[j]) / Math.abs(py[j]));
    });
    // the replay is the game's own state (the recorded inputs are rounded to 12 digits)
    const g = data.game.y;
    for (let j = 0; j < 8; j++) assert.ok(Math.abs(st.y[j] - g[j]) <= 1e-6 * Math.max(1, Math.abs(g[j])), `${r.id} y[${j}]`);
    assert.ok(pyr.max_residual_J < 1e-6, `${r.id}: the Python First Law residual`);
    assert.ok(pyr.peak_phase_A <= 30 + 1e-6, `${r.id}: never over the 30 A rating`);
  }
  if (process.env.RACE_VERBOSE) console.log({ worstT, worstE });
  assert.ok(worstT < 0.02, `worst temperature difference ${worstT} °C`);
  assert.ok(worstE < 5e-4, `worst energy difference ${worstE}`);
});

test("every setup's top speed and steady swim at 1.6 m/s match the Python model", () => {
  assert.equal(ref.grid.length, PROPS.length * GEARS.length + 1);   // and the eight-rotor drone
  assert.ok(ref.grid.some((g) => g.rotors === 8));
  for (const g of ref.grid) {
    const s = setupSheet({ prop: g.prop, gear: g.gear, rotors: g.rotors });
    assert.ok(Math.abs(s.top - g.top) < 1e-9, `${g.prop} in ${g.gear}:1 top ${s.top} vs ${g.top}`);
    if (!g.at) { assert.ok(s.top <= 1.6, `${g.prop} in ${g.gear}:1 cannot swim 1.6 m/s`); continue; }
    const a = setupSheet({ prop: g.prop, gear: g.gear, rotors: g.rotors, pace: 1.6 });
    assert.ok(Math.abs(a.power - g.at.power_W) < 1e-6 * g.at.power_W, `${g.prop}/${g.gear} power`);
    assert.ok(Math.abs(a.motorSteady - g.at.motor_C) < 0.01, `${g.prop}/${g.gear} motor`);
    assert.ok(Math.abs(a.phaseA - g.at.phase_A) < 1e-6, `${g.prop}/${g.gear} current`);
    assert.ok(Math.abs(a.rpm - g.at.rpm) < 1e-6 * g.at.rpm, `${g.prop}/${g.gear} rpm`);
    assert.ok(Math.abs(a.advance - g.at.J) < 1e-9, `${g.prop}/${g.gear} J`);
    assert.ok(Math.abs(a.propEff - g.at.prop_eff) < 1e-9, `${g.prop}/${g.gear} prop efficiency`);
  }
});

test("the race's live peaks are the replay's", () => {
  for (const r of RACES) {
    const race = new MurreRace(r); race.run();
    const p = ref.races[r.id].peak;
    assert.ok(Math.abs(race.peak[2] - p.motor_C) < 0.02, `${r.id} motor peak ${race.peak[2]} vs ${p.motor_C}`);
    assert.ok(Math.abs(race.peak[1] - p.esc_C) < 0.02, `${r.id} ESC peak`);
    assert.ok(Math.abs(race.peak[0] - p.battery_C) < 0.02, `${r.id} battery peak`);
  }
});

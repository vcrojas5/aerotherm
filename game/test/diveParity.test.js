// The game's own dives against the Python reference model, as
// flightTest.test.js holds the Flight Test to live_engine.py.
//
// dive_inputs.json (record_dives.mjs) is the water level flown by its
// keyboard test pilot with each refit kit: every stepHybrid call the
// drone made (medium, step, the averaged input: throttle or
// MOTORS_STOPPED, thrust, swim speed, depth, the ballast pump, the cave
// pocket's air) and its state once a second. dive_reference.json
// (make_dive_reference.py) is aerotherm_model/aquatic.py simulate_hybrid
// (solve_ivp) driven by exactly those inputs.
//
// Regenerate both when the level or the model changes:
//   node test/record_dives.mjs && python3 test/make_dive_reference.py

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as A from "../src/physics/aquatic.js";
import { makeParams } from "../src/physics/params.js";
import { makeControl } from "../src/physics/thermal.js";

const rec = JSON.parse(readFileSync(new URL("./dive_inputs.json", import.meta.url)));
const ref = JSON.parse(readFileSync(new URL("./dive_reference.json", import.meta.url)));
const KITS = ["filled", "unfilled", "aluminium", "fans", "geared", "coaxial"];
const REFIT_OF = { geared: A.REFIT_GEARED, coaxial: A.REFIT_NAVIATOR };

// the game's thermal model for this recording (HybridDroneSim's makeAquaticModel call)
function gameModel(r) {
  return A.makeAquaticModel({
    P: A.branchParams(makeParams({ system: r.system }), REFIT_OF[r.refit] ?? A.REFITS[r.refit]), refit: REFIT_OF[r.refit] ?? A.REFITS[r.refit], sea: A.makeSea(r.sea), control: makeControl(r.control),
  });
}

// the recorded steps through stepHybrid, the state after each one
function replay(r) {
  const cfg = gameModel(r);
  let st = A.initialHybridState(cfg, r.T0, "air");
  const ys = [st.y];
  for (const [medium, dt, input] of r.segs) {
    st = A.stepHybrid(st, input, dt, medium, cfg);
    ys.push(st.y);
  }
  return { cfg, st, ys };
}

const worst = { temp: 0, film: 0, energy: 0, rejected: 0, game: 0 };

test("the recording covers the four kits, the geared drive, the eight rotors, and every kind of step the level makes", () => {
  assert.deepEqual(Object.keys(rec.kits).sort(), [...KITS].sort());
  for (const k of KITS) {
    const r = rec.kits[k];
    // unfilled potting on her props cooks under water even eased off (W19: her props draw 20+ A at
    // any useful swim speed, more than its 0.83 K/W seal can shed in 33 °C water): recorded to its cut-out
    if (k === "unfilled") { assert.equal(r.status, "overheated", "unfilled on her props: a cut-out under water"); assert.equal(r.failure.component, "Motor"); }
    else assert.equal(r.status, "delivered", `${k}: the pilot finished the level`);
    const media = new Set(r.segs.map((s) => s[0]));
    for (const m of ["air", "water", "surface"]) assert.ok(media.has(m), `${k}: some ${m} steps`);
    const stopped = r.segs.some(([m, , i]) => m === "air" && (i === 0 || i?.throttle === 0));
    const cave = r.segs.some(([m, , i]) => m === "air" && i?.rh === 1);
    assert.ok(stopped, `${k}: the motors stopped in the air (bobbing up, or parked)`);
    if (r.status === "delivered") assert.ok(cave, `${k}: the cave's air pocket (saturated, at the sea temperature)`);
  }
  assert.ok(KITS.some((k) => rec.kits[k].segs.some(([, , i]) => i?.pump > 0)), "the ballast pump runs in some dive");
});

for (const kit of KITS) {
  test(`${kit} kit: the recorded steps replay to the game's own states (the replay is the game's stepping)`, () => {
    const r = rec.kits[kit];
    const { ys } = replay(r);
    for (const [k, t, ...y] of r.game) {
      for (let j = 0; j < 4; j++) {
        const d = Math.abs(ys[k][j] - y[j]);
        worst.game = Math.max(worst.game, d);
        assert.ok(d < 1e-6, `${kit} step ${k} (${t} s) node ${j}: replay ${ys[k][j]} vs game ${y[j]}`);
      }
    }
  });

  test(`${kit} kit: the game's dive matches the Python model within 0.02 °C every second; energy, heat and films too`, () => {
    const r = rec.kits[kit], p = ref.kits[kit];
    assert.equal(p.n, r.segs.length, "the reference replays this recording");
    const { cfg, ys } = replay(r);
    const col = Object.fromEntries(p.columns.map((c, i) => [c, i]));
    assert.equal(p.rows.length, r.game.length, "one row a second");
    const peak = [0, 0, 0, 0];
    for (const y of ys) for (let j = 0; j < 4; j++) peak[j] = Math.max(peak[j], y[j]);
    let maxRes = 0;
    for (const row of p.rows) {
      // simulate_hybrid's row at a step boundary is the state with the next step's medium
      // change applied (a film set on leaving the water, cleared going under): the same here
      const k = row[col.step], at = `${kit} at ${row[col.t].toFixed(2)} s (step ${k})`;
      const y = k > 0 && k < r.segs.length ? A.applyTransition(ys[k], r.segs[k - 1][0], r.segs[k][0], cfg) : ys[k];
      ["battery", "esc", "motor", "sink"].forEach((name, j) => {
        const d = Math.abs(y[j] - row[col[name]]);
        worst.temp = Math.max(worst.temp, d);
        assert.ok(d < 0.02, `${name} ${at}: game ${y[j]} vs Python ${row[col[name]]}`);
      });
      for (const [j, name] of [[8, "motor_film_kg"], [9, "sink_film_kg"]]) {
        const d = Math.abs(y[j] - row[col[name]]) * 1000;
        worst.film = Math.max(worst.film, d);
        assert.ok(y[j] >= 0 && d < 0.005, `${name} ${at}: game ${y[j] * 1000} g vs Python ${row[col[name]] * 1000} g`);
      }
      for (const [j, name, key] of [[4, "energy_J", "energy"], [7, "rejected_J", "rejected"]]) {
        const d = Math.abs(y[j] - row[col[name]]);
        worst[key] = Math.max(worst[key], d);
        assert.ok(d <= Math.max(1, 1e-4 * Math.abs(row[col[name]])), `${name} ${at}: game ${y[j]} vs Python ${row[col[name]]}`);
      }
      for (const [j, name] of [[5, "shaft_J"], [6, "cooling_J"]]) {
        assert.ok(Math.abs(y[j] - row[col[name]]) <= Math.max(0.5, 1e-4 * Math.abs(row[col[name]])), `${name} ${at}`);
      }
      maxRes = Math.max(maxRes, Math.abs(A.energyResidual(y, cfg, r.T0)));
    }
    // the First Law closes in both, latent heat and the pump included
    assert.ok(maxRes < 1e-4 && p.final.max_residual_J < 1e-4, `First Law residual: game ${maxRes} J, Python ${p.final.max_residual_J} J`);
    // the peaks the results screen grades, and the limits (none is reached on these flights)
    ["battery_C", "esc_C", "motor_C", "sink_C"].forEach((c, j) => assert.ok(Math.abs(peak[j] - p.peak[c]) < 0.02, `peak ${c}: ${peak[j]} vs ${p.peak[c]}`));
    const lims = { motor: [2, 80], esc: [1, 85], battery: [0, 55] };
    for (const [part, [j, lim]] of Object.entries(lims)) {
      const first = ys.some((y) => y[j] >= lim);
      assert.equal(first, p.first[part] !== null, `${part} over its limit in one model only`);
    }
  });
}

test("dive parity summary", () => {
  console.log(`  ${KITS.length} kits, ${KITS.reduce((n, k) => n + rec.kits[k].segs.length, 0)} game steps: worst |game - Python| `
    + `${worst.temp.toExponential(2)} °C, film ${worst.film.toExponential(2)} g, battery energy ${worst.energy.toFixed(3)} J, `
    + `rejected heat ${worst.rejected.toFixed(3)} J; replay vs game ${worst.game.toExponential(2)} °C`);
  assert.ok(worst.temp < 0.02);
});

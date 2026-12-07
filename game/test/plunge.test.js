// The plunge dive (src/physics/plunge.js) against the Python reference
// model, aerotherm_model/plunge.py (docs/aquatic_model.md §5.9).
//
// plunge_reference.json (make_plunge_reference.py): both divers at every
// fold height the challenge offers, and a grid of bare water entries.
// Regenerate when the model changes:  python3 test/make_plunge_reference.py

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as P from "../src/physics/plunge.js";

const ref = JSON.parse(readFileSync(new URL("./plunge_reference.json", import.meta.url)));
const REL = 1e-9;

function close(a, b, what, rel = REL, abs = 1e-12) {
  assert.ok(Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b)), `${what}: ${a} vs ${b}`);
}

test("Lamb's added mass and the ideal-gas air match the Python", () => {
  for (const [f, k] of Object.entries(ref.lamb)) close(P.prolateAxialAddedMass(Number(f)), k, `k1 at ${f}`, 1e-13);
  for (const [t, rho] of Object.entries(ref.air_density)) close(P.airDensity(Number(t)), rho, `rho_air at ${t}`, 1e-13);
});

test("the divers are the Python's", () => {
  for (const [name, d] of [["aquamav", P.AQUAMAV], ["gannet", P.GANNET]]) {
    for (const [k, v] of Object.entries(ref[name])) {
      if (typeof v === "number") close(d[k], v, `${name}.${k}`, 1e-13);
      else assert.equal(d[k], v);
    }
  }
});

test("every dive the challenge offers matches the Python (both divers, 1-105 m)", () => {
  for (const [list, run] of [[ref.aquamav_dives, P.aquamavDive], [ref.gannet_dives, P.gannetDive]]) {
    for (const want of list) {
      const got = run(want.height);
      for (const [k, v] of Object.entries(want.air)) close(got.air[k], v, `${want.height} m air.${k}`);
      for (const [k, v] of Object.entries(want.water)) close(got.water[k], v, `${want.height} m water.${k}`);
      close(got.energy_start, want.energy_start, "energy");
      close(got.entropy_generated, want.entropy_generated, "entropy");
    }
  }
});

test("bare water entries match the Python (speeds 2-36.6 m/s, 45-90 deg)", () => {
  for (const w of ref.water_grid) {
    const d = w.diver === "aquamav" ? P.AQUAMAV : P.GANNET;
    const got = P.waterPhase(d, w.speed, w.angle, P.BASS_ROCK);
    for (const k of ["depth", "path", "time", "v1", "added_mass", "slam_loss", "drag_work", "buoyancy_work", "gravity_work"]) {
      close(got[k], w[k], `${w.diver} ${w.speed} m/s ${w.angle} deg ${k}`);
    }
  }
});

test("the First Law closes for every offered dive", () => {
  for (const run of [P.aquamavDive, P.gannetDive]) {
    for (const h of [1, 5, 20, 45, 105]) {
      const r = run(h), a = r.air, w = r.water;
      const total = a.drag_work + w.slam_loss + w.drag_work + w.buoyancy_work - w.gravity_work;
      close(total, r.energy_start, `ledger at ${h} m`, 1e-8);
    }
  }
});

test("the traces are the dive: they end at the surface and at the stop", () => {
  const r = P.gannetDive(20, { traces: true });
  const lastAir = r.airTrace.at(-1), lastWater = r.waterTrace.at(-1);
  assert.ok(Math.abs(lastAir[2]) < 1e-9, "air trace ends at the surface");
  close(lastAir[0], r.air.time, "air time");
  close(lastWater[1], r.depth, "stop depth");
  assert.equal(lastWater[2], 0);
  // the same dive with and without traces
  close(P.gannetDive(20).depth, r.depth, "trace-free depth", 0);
});

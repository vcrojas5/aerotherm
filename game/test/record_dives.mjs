// Records the game's own water level, flown by its keyboard test pilot
// (sim/divePilot.js) with each refit kit, as the thermal model sees it:
// every call the drone makes to aquatic.js stepHybrid (the medium, the
// step and the averaged input: throttle or MOTORS_STOPPED, thrust,
// speed, depth, the ballast pump's running fraction, the cave pocket's
// air), and the drone's state vector once a second.
//
// make_dive_reference.py replays these inputs through the Python model
// (aerotherm_model/aquatic.py simulate_hybrid) and diveParity.test.js
// holds the game to it, as flightTest.test.js holds the Flight Test to
// live_engine.py.
//
// Run from the game folder (then the Python, then npm test):
//   node test/record_dives.mjs            all four kits
//   python3 test/make_dive_reference.py
// Writes test/dive_inputs.json.

import { writeFileSync, readFileSync } from "node:fs";
import { missionById } from "../src/sim/missions.js";
import { Session } from "../src/sim/session.js";
import { DivePilot } from "../src/sim/divePilot.js";

// the four kits on her props, and the standard kit on the R5b gearbox drive ("geared")
// and in the R9 Naviator layout ("coaxial", eight rotors)
export const KITS = ["filled", "unfilled", "aluminium", "fans", "geared", "coaxial"];
const SIG = 12;   // significant digits kept (the replay then agrees with the game to ~1e-10 °C)
const num = (v) => (v === null || v === undefined ? null : Number(v.toPrecision(SIG)));
const inputJson = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return num(v);
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = typeof x === "number" ? num(x) : x;
  return o;
};

export function recordDive(refit, { seed = 7919, limit = 900 } = {}) {
  const M = missionById("deep-dive");
  const s = new Session(M, refit === "geared" || refit === "coaxial" ? { refit: "filled", drive: refit } : { refit });
  const pilot = new DivePilot({ react: 0.15, yawTol: 5, seed });
  const d = s.player;
  const control = { ...d.cfg.control };
  const P = d.cfg.P.system;
  const system = { ambient_temp: P.ambient_temp, initial_temp: P.initial_temp, payload_mass: P.payload_mass };
  const segs = [], game = [];
  let t = 0, nextSecond = 1;
  const flush = d.flushThermal.bind(d);
  d.flushThermal = () => {
    const a = d.acc;
    if (!a || a.dt <= 0) return flush();
    const dt = a.dt, medium = a.medium;
    flush();
    if (JSON.stringify(d.cfg.control) !== JSON.stringify(control)) throw new Error("the cooling control changed mid-dive");
    segs.push([medium, num(dt), inputJson(d.hInput)]);
    t += dt;
    if (t >= nextSecond - 1e-9) {           // the state once a second (the step that reaches it)
      game.push([segs.length, num(t), ...d.y.map(num)]);
      nextSecond = Math.floor(t + 1e-9) + 1;
    }
  };
  while (!s.done && s.time < limit) s.step(pilot.input(s));
  d.flushThermal();
  const r = s.result;
  const kinds = {};
  for (const [m, dt, inp] of segs) {
    const k = m === "air" && inp !== null && typeof inp === "object" ? (inp.rh !== undefined && inp.rh !== null ? "air (cave)" : "air (pump)") : m;
    kinds[k] = (kinds[k] ?? 0) + dt;
  }
  return {
    refit, control, system, sea: { ...d.sea }, T0: d.h.T0.slice(), n: segs.length, kinds,
    status: r?.status ?? d.status, failure: d.failure ?? null, segs, game,
    final: { t: d.t, y: d.y.map(num), residual: d.energyResidual, soc: d.soc },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const kits = process.argv.slice(2).length ? process.argv.slice(2) : KITS;
  // (naming some kits re-records only those, keeping the others in the file)
  const prev = process.argv.slice(2).length ? JSON.parse(readFileSync(new URL("./dive_inputs.json", import.meta.url))).kits : {};
  const out = { recorded: "game/src/sim/divePilot.js, seed 7919, mission deep-dive", kits: { ...prev } };
  for (const k of kits) {
    const rec = recordDive(k);
    out.kits[k] = rec;
    console.log(k, rec.n, "thermal steps,", rec.final.t.toFixed(1), "s, status", rec.status, "time by medium",
      Object.fromEntries(Object.entries(rec.kinds).map(([m, v]) => [m, Math.round(v * 10) / 10])));
  }
  writeFileSync(new URL("./dive_inputs.json", import.meta.url), JSON.stringify(out));
}

// Records Murre Sprint races (src/sim/murreRace.js) as the thermal model
// sees them: every stepHybrid call (always "water": the step and the
// averaged thrust, speed, depth and inflow), the state vector after each
// step, and each setup's sheet inputs. make_race_reference.py replays the
// steps through the Python model (aerotherm_model/aquatic.py
// simulate_hybrid) and computes the setups' top speeds and steady swims;
// raceParity.test.js holds the game to both.
//
// Run from the game folder (then the Python, then npm test):
//   node test/record_race.mjs
//   python3 test/make_race_reference.py
// Writes test/race_inputs.json.

import { writeFileSync } from "node:fs";
import { MurreRace, PROPS, GEARS } from "../src/sim/murreRace.js";

const SIG = 12;
const num = (v) => Number(v.toPrecision(SIG));

// the three entrants flat out, the energy star's cheapest win (6 in direct at 1.75 m/s),
// and the most powerful setup flat out (8 in props through a 3:1 gear, 2.9 kW)
export const RACES = [
  { id: "her", prop: 15, gear: 1, pace: null },
  { id: "gearbox", prop: 15, gear: 5, pace: null },
  { id: "water-props", prop: 6, gear: 1, pace: null },
  { id: "budget", prop: 6, gear: 1, pace: 1.75 },
  { id: "fastest", prop: 8, gear: 3, pace: null },
  { id: "eight", prop: 15, gear: 1, pace: null, rotors: 8 },
];

export function recordRace({ prop, gear, pace, rotors = 4 }) {
  const r = new MurreRace({ prop, gear, pace, rotors, record: true });
  const res = r.run();
  return {
    prop, gear, pace, rotors, T0: r.record.T0, n: r.record.segs.length,
    segs: r.record.segs.map(([m, dt, inp]) => [m, num(dt), Object.fromEntries(Object.entries(inp).map(([k, v]) => [k, num(v)]))]),
    game: { y: r.h.y.map(num), time: num(res.time), energy: num(res.energy) },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = { recorded: "game/src/sim/murreRace.js", races: {}, grid: [] };
  for (const race of RACES) out.races[race.id] = recordRace(race);
  for (const prop of PROPS) for (const gear of GEARS) out.grid.push({ prop, gear, rotors: 4 });
  out.grid.push({ prop: 15, gear: 1, rotors: 8 });   // the eight-rotor drone (W22)
  writeFileSync(new URL("./race_inputs.json", import.meta.url), JSON.stringify(out));
  console.log(`wrote race_inputs.json: ${RACES.map((r) => `${r.id} ${out.races[r.id].n} steps`).join(", ")}`);
}

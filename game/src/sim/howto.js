// ============================================================
// "How to play": one card per level, shown on the start line the first
// time you fly it (and from the pause menu). Only what you need to play
// THIS level: the situation, the two or three keys that matter here, the
// one way the level ends badly, and the one trade-off to manage. The
// physics lessons live in the "Did you know?" cards and the Learn tab.
//
// Every claim is checked against the mission data in test/howto.test.js
// (the air temperature, the cooling charge, the battery start, which part
// ends the level).
// ============================================================

import { missionById } from "./missions.js";
import { prewarmState } from "./session.js";

// keys: [[keys shown, what they do here]]
// lose: the cut-out or failure that ends the level; tip: the trade-off
const HOWTO = {
  "first-delivery": (m) => ({
    situation: `A mild ${m.ambient} °C day. Five quiz gates, one block apart, then the hospital roof.`,
    keys: [["W A S D", "Fly"], ["Space / Shift", "Up / down"], ["Q E", "Turn"]],
    lose: "Any part over its temperature limit cuts out, and the drone falls.",
    tip: "Fly through the ring with the right answer: A, B or C.",
  }),
  "cool-budget": (m) => ({
    situation: `${m.ambient} °C, and you take over a drone whose ESCs are already hot. The fans are OFF, and run on a tiny ${Math.round(m.coolingCharge * 1000)} mWh charge.`,
    keys: [["1", "Fans off"], ["2", "Auto: sips the charge"], ["3", "Max: drains it 8× faster"]],
    lose: "ESCs over 85 °C cut out, and the drone falls. An empty charge stops the fans for good.",
    tip: "Turn the fans on (2) as the ESCs near their limit. Don't leave Max on.",
  }),
  "dinner-rush": (m) => ({
    situation: `You take over mid-shift with ${Math.round(prewarmState(m.prewarm, { payload: m.payload, ambient: m.ambient }).soc * 100)} % battery. Three orders to pick up and drop off.`,
    keys: [["Shift", "Land on the pad"], ["Space", "Take off again"], ["W", "Fly to the next stop"]],
    lose: "At 20 % battery the power is cut, and the drone falls.",
    tip: "Land on the pads (the motors stop, no battery used). Hovering drains it fastest.",
  }),
  "street-race": (m) => ({
    situation: `One lap, three gates, ${m.rivals.length + 1} drones. ${m.ambient} °C at night, and every motor is warm from the warm-up lap.`,
    keys: [["B", "Boost: 16 → 24 m/s"], ["W A S D", "Fly"], ["Space / Shift", "Up / down"]],
    lose: "Motors over 80 °C cut out, and the drone falls.",
    tip: "Boost on the straights only. The fans can't cool the motors.",
  }),
  "canyon-run": () => ({
    situation: "Race two drones down a street canyon to a helipad 60 m up.",
    keys: [["S", "Brake before corners"], ["Space", "Climb to the helipad"], ["Q E", "Turn"]],
    lose: "Every wall you hit stops you dead.",
    tip: "Brake before each corner, and climb on the way, not at the end.",
  }),
  "pyramid-run": (m) => ({
    situation: `${m.ambient} °C desert and a ${m.payload} kg crate. Here the MOTORS are the danger.`,
    keys: [["1 – 4", "Fans: cool the ESCs only"], ["W", "Keep moving"], ["Space", "Climb only when needed"]],
    lose: "Motors over 80 °C cut out, and the drone falls.",
    tip: "The fans don't cool the motors. Fly fast and level; hovering and steep climbs overheat them.",
  }),
  "fan-failure": (m) => ({
    situation: `${m.ambient} °C, a hot drone, and the cooling fans will fail ${m.fanFailAfter} s after take-off.`,
    keys: [["W", "Fly fast and level"], ["Space / Shift", "Up / down"], ["Q E", "Turn"]],
    lose: "ESCs over 85 °C cut out, and the drone falls.",
    tip: "Without fans only less power cools the ESCs: don't hover or climb more than you must.",
  }),
};

export const HOWTO_IDS = Object.keys(HOWTO);
export const hasHowto = (mission) => !!mission && !mission.free && Object.prototype.hasOwnProperty.call(HOWTO, mission.id);

export function howTo(mission) {
  if (!hasHowto(mission)) return null;
  return { title: mission.title, ...HOWTO[mission.id](missionById(mission.id) ?? mission) };
}

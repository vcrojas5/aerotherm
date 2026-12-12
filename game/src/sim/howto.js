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
import { DUBAI as GULF } from "../physics/aquatic.js";

// Every level is a delivery: the pickup's name comes from the route.
const pickup = (m) => m.route.stops?.[0]?.name;

// keys: [[keys shown, what they do here]]
// lose: the cut-out or failure that ends the level; tip: the trade-off
const HOWTO = {
  "first-delivery": (m) => ({
    situation: `A mild ${m.ambient} °C day. Pick up the medicine at the ${pickup(m)}, fly five quiz gates, drop it on the hospital roof.`,
    keys: [["↑ ↓", "Forward / brake"], ["Space / Shift", "Up / down"], ["← →", "Turn or move the mouse"]],
    lose: "Any part over its temperature limit cuts out, and the drone falls.",
    tip: "At a pad, hover low or land for 3 s. At a gate, fly through the ring with the right answer.",
  }),
  "cool-budget": (m) => ({
    situation: `${m.ambient} °C, hot ESCs, a parcel at ${pickup(m)}. The fans are OFF, and run on a tiny ${Math.round(m.coolingCharge * 1000)} mWh charge.`,
    keys: [["1", "Fans off"], ["2", "Auto: sips the charge"], ["3", "Max: drains it 8× faster"]],
    lose: "ESCs over 85 °C cut out, and the drone falls. An empty charge stops the fans for good.",
    tip: "Fans on (2) as the ESCs near their limit; don't leave Max on. The sea breeze pushes you: steer into it. Into it you go slower, so more heat per block.",
  }),
  "dinner-rush": (m) => ({
    situation: `You take over mid-shift with ${Math.round(prewarmState(m.prewarm, { payload: m.payload, ambient: m.ambient }).soc * 100)} % battery. ${["One", "Two", "Three", "Four", "Five"][m.delivery.orders.length - 1]} orders to pick up and drop off.`,
    keys: [["Shift", "Land on the pad"], ["Space", "Take off again"], ["↑", "Fly to the next stop"]],
    lose: "At 20 % battery the power is cut, and the drone falls.",
    tip: "Land on the pads (the motors stop, no battery used). Hovering drains it fastest.",
  }),
  "street-race": (m) => ({
    situation: `${m.rivals.length + 1} drones race ${m.route.gates.length} quiz gates, picking up at the ${pickup(m)} on the way. ${m.ambient} °C at night; every motor is warm.`,
    keys: [["B", "Hold to boost · 16 → 24 m/s"], ["↑ ↓", "Forward / brake"], ["Space / Shift", "Up / down"]],
    lose: "Motors over 80 °C cut out, and the drone falls.",
    tip: "Boost on the straights only. The fans can't cool the motors. A wrong ring: no boost until the next gate.",
  }),
  "fan-failure": (m) => ({
    situation: `${m.ambient} °C, a hot drone, antivenom on ${pickup(m).replace(/^The /, "the ")}'s head, and the cooling fans will fail ${m.fanFailAfter} s after take-off.`,
    keys: [["↑", "Fly fast and level"], ["Space / Shift", "Up / down"], ["← →", "Turn or move the mouse"]],
    lose: "ESCs over 85 °C cut out, and the drone falls.",
    tip: "Without fans only less power cools the ESCs: don't hover or climb more than you must.",
  }),
  "deep-dive": (m) => ({
    situation: `${Math.round(m.ambient)} °C air, ${Math.round(GULF.sea_temp)} °C sea. Drop in at the ${pickup(m).toLowerCase()}, swim ${m.route.gates.length} quiz gates into the cave, through the squeeze, up to the diver in the air pocket.`,
    keys: [["Shift", "Tap to lower gently"], ["B", "Press once to fill, again to empty"], ["Space", "Up: hold it to breach"]],
    lose: "Motors over 80 °C cut out. In this hot air the sealed motors heat fast.",
    tip: "Keep the air legs short: the sea cools the motors. Enter the water slowly, under 2 m/s. In the pocket, land to hand over.",
  }),
};

export const HOWTO_IDS = Object.keys(HOWTO);
export const hasHowto = (mission) => !!mission && !mission.free && Object.prototype.hasOwnProperty.call(HOWTO, mission.id);

export function howTo(mission) {
  if (!hasHowto(mission)) return null;
  return { title: mission.title, ...HOWTO[mission.id](missionById(mission.id) ?? mission) };
}

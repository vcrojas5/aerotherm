// ============================================================
// Build the drone (3D hangar): the order you fit the parts, where
// each one goes, and what it does. The heat numbers are computed from
// the thermal model at hover with the default 2 kg delivery, so the
// explanations always match the simulation.
//
// Corners and spin directions are the ones the 3D drone model uses
// (src/render/droneModel.js): diagonal pairs spin the same way so the
// motors' reaction torques cancel.
// ============================================================

import { makeParams, aircraftMass, sinkMass, escContactResistance } from "../physics/params.js";
import { rates, initialState, CONTROLLERS } from "../physics/thermal.js";
import { hoverThrottle } from "../physics/flight.js";

export const CORNERS = [
  { key: "a", sx: -1, sz: -1, dir: "CW" },
  { key: "b", sx: 1, sz: -1, dir: "CCW" },
  { key: "c", sx: 1, sz: 1, dir: "CW" },
  { key: "d", sx: -1, sz: 1, dir: "CCW" },
];

const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const g = (kg) => (kg >= 1 ? `${kg.toFixed(2)} kg` : `${Math.round(kg * 1000)} g`);

// Model numbers at hover: 2 kg payload, 25 °C, fans at full speed.
export function hoverFacts(P = makeParams({ system: { payload_mass: 2.0 } })) {
  const throttle = hoverThrottle(P);
  const r = rates(initialState(P, 25), throttle, CONTROLLERS.Continuous, P, {});
  return {
    throttle,
    mass: aircraftMass(P),
    thrustPerMotor: r.thrust_N,
    rpm: r.rpm,
    motorHeat: r.motor_heat_W,
    shaftPerMotor: r.shaft_power_W / P.system.n_motors,
    escHeat: r.esc_heat_W,
    batteryHeat: r.battery_heat_W,
    current: r.battery_current_A,
    fanPowerEach: r.cooling_power_W / P.system.n_fans,
    padR: escContactResistance(P.esc),
    sinkH: r.sink_h_W_m2K,
    inducedVelocity: r.induced_velocity_m_s,
  };
}

// Steps in build order. `slots` are where parts of this step go; `piles`
// are what's on the bench. `auto`: after the first correct placement the
// remaining identical parts fit themselves (props: once one of each
// direction is placed).
export function buildSteps(P = makeParams({ system: { payload_mass: 2.0 } })) {
  const f = hoverFacts(P);
  const per = (n) => CORNERS.map((c) => ({ id: `${n}-${c.key}`, corner: c, accepts: n, dir: n === "prop" ? c.dir : undefined }));
  return [
    {
      id: "motor", title: "Motors", count: 4,
      ask: "Drag a motor to the end of an arm.",
      short: "Turns electricity into spin. A quarter of it becomes heat.",
      stats: [[`${Math.round(f.shaftPerMotor)} W`, "to the propeller"], [`${r1(f.motorHeat)} W`, "heat, each"], ["75 %", "efficient"]],
      unitMass: P.system.motor_installed_mass, unitHeat: f.motorHeat,
      what: "Brushless motors (T-Motor MN4014) spin the propellers. They turn the battery's electrical power into shaft power.",
      heat: `At hover each motor turns about ${Math.round(f.shaftPerMotor)} W into shaft power and wastes about ${r1(f.motorHeat)} W as heat (75 % efficient). They are the hottest parts on the drone, and only the propeller's own air cools them.`,
      wrong: "Motors go at the very end of each arm, 325 mm from the centre, so the big propellers don't hit each other.",
      piles: [{ type: "motor", label: "Motor", spec: `MN4014 · ${g(P.system.motor_installed_mass)}`, n: 4 }],
      slots: per("motor"), auto: true,
    },
    {
      id: "prop", title: "Propellers", count: 4,
      ask: "Match each propeller to its motor's arrow: white clockwise, violet counter-clockwise.",
      short: "Pushes air down to hold the drone up.",
      stats: [[`${r1(f.thrustPerMotor)} N`, "thrust each"], [`${r1(f.inducedVelocity)} m/s`, "air pushed down"], [`${Math.round(f.rpm / 10) * 10}`, "rpm at hover"]],
      unitMass: P.system.propeller_mass, unitHeat: 0,
      what: `15 × 5 inch propellers push air down at about ${r1(f.inducedVelocity)} m/s; pushing that air down is what holds the drone up (about ${r1(f.thrustPerMotor)} N per rotor at hover).`,
      heat: "Diagonal motors spin the same way, so their twisting torques cancel and the drone doesn't spin. A propeller on the wrong motor pushes air up instead of down.",
      wrong: "That propeller spins the wrong way for this motor. Match the arrow: clockwise propellers on clockwise motors.",
      piles: [
        { type: "prop", dir: "CW", label: "Clockwise prop", spec: `15 × 5 in · ${g(P.system.propeller_mass)}`, n: 2 },
        { type: "prop", dir: "CCW", label: "Counter-clockwise prop", spec: `15 × 5 in · ${g(P.system.propeller_mass)}`, n: 2 },
      ],
      slots: per("prop"), auto: true,
    },
    {
      id: "battery", title: "Battery", count: 1,
      ask: "Drop the battery in the centre bay.",
      short: "Powers everything. Current through it makes heat.",
      stats: [[`${Math.round(f.current)} A`, "at hover"], [`${r1(f.batteryHeat)} W`, "heat (I²R)"], [g(P.battery.mass), "heaviest part"]],
      unitMass: P.battery.mass, unitHeat: f.batteryHeat,
      what: `A ${P.battery.cells}S lithium-polymer battery (${P.battery.capacity} Ah) powers everything. At hover it supplies about ${Math.round(f.current)} A.`,
      heat: `Current through the battery's own resistance makes heat: I²R ≈ ${r1(f.batteryHeat)} W at hover. It's the heaviest part (${g(P.battery.mass)}), so it sits in the centre to keep the drone balanced.`,
      wrong: "The battery is the heaviest part, so it goes in the centre bay, right between the four rotors.",
      piles: [{ type: "battery", label: "Battery", spec: `${P.battery.cells}S · ${g(P.battery.mass)}`, n: 1 }],
      slots: [{ id: "battery", accepts: "battery" }], auto: false,
    },
    {
      id: "esc", title: "Speed controllers (ESCs)", count: 4,
      ask: "Put an ESC on an arm, next to the body.",
      short: "Drives its motor. Tiny, so its heat needs help to escape.",
      stats: [[`${r1(f.escHeat)} W`, "heat, each"], ["97 %", "efficient"], ["40 A", "rated"]],
      unitMass: P.esc.mass, unitHeat: f.escHeat,
      what: "Each ESC switches the battery current on and off very fast to drive its motor at the speed the flight controller asks for.",
      heat: `ESCs are 97 % efficient, but that still leaves about ${r1(f.escHeat)} W of heat each at hover, in a board smaller than a matchbox. This is the heat the fans and heat sinks are for.`,
      wrong: "ESCs mount on the arms, close to the body, between the battery and their motor.",
      piles: [{ type: "esc", label: "ESC", spec: `AIR 40A · ${g(P.esc.mass)}`, n: 4 }],
      slots: per("esc"), auto: true,
    },
    {
      id: "sink", title: "Heat sinks", count: 4,
      ask: "Put a heat sink on top of an ESC.",
      short: "Spreads the ESC's heat over fins so air can carry it off.",
      stats: [[`${P.heatsink.n_fins}`, "fins"], [`${r1(f.padR)} K/W`, "thermal pad"], [g(sinkMass(P.heatsink)), "each"]],
      unitMass: sinkMass(P.heatsink), unitHeat: 0,
      what: `An aluminium heat sink (${P.heatsink.n_fins} fins, ${g(sinkMass(P.heatsink))}) sits on a thin thermal pad on top of each ESC. Heat flows ESC → pad → sink base → fins → air.`,
      heat: `The ${P.esc.interface_thickness * 1000} mm pad fills tiny air gaps but still adds ${r1(f.padR)} K/W of resistance. The fins give the heat a big surface to leave from.`,
      wrong: "Heat sinks sit directly on top of the ESCs, so heat can flow straight up into the fins.",
      piles: [{ type: "sink", label: "Heat sink + pad", spec: `${P.heatsink.n_fins} fins · ${g(sinkMass(P.heatsink))}`, n: 4 }],
      slots: per("sink"), auto: true,
    },
    {
      id: "fan", title: "Cooling fans", count: 4,
      ask: "Put a fan at the inner end of a heat sink.",
      short: "Blows air along the fins. Half speed costs an eighth of the power.",
      stats: [[`${r1(f.fanPowerEach)} W`, "at full speed"], ["⅛", "power at half speed"], ["40 mm", "size"]],
      unitMass: P.fan.mass, unitHeat: 0,
      what: "Each small fan (Noctua 40 mm) blows air along the fin channels, and the air carries the heat out the far end.",
      heat: `At full speed each fan uses only about ${r1(f.fanPowerEach)} W. Fan power grows with the cube of fan speed, so half speed costs about an eighth.`,
      wrong: "Fans go at the inner end of each heat sink, pointing outward, so they blow along the fins.",
      piles: [{ type: "fan", label: "Fan", spec: `40 mm · ${g(P.fan.mass)}`, n: 4 }],
      slots: per("fan"), auto: true,
    },
    {
      id: "pod", title: "Delivery pod", count: 1,
      ask: "Hang the delivery box under the drone.",
      short: "The delivery. More mass needs more thrust, so more heat.",
      stats: [[`${r1(P.system.payload_mass)} kg`, "delivery"], [`${f.mass.toFixed(2)} kg`, "take-off mass"], [`${Math.round(f.throttle * 100)} %`, "hover throttle"]],
      unitMass: P.system.payload_mass, unitHeat: 0,
      what: `The payload hangs under the centre. Empty, the drone weighs ${r1(aircraftMass(P, false))} kg; with a 2 kg delivery it's ${r1(f.mass)} kg.`,
      heat: `More weight needs more thrust, which means more power and more heat in every part. With this load the motors hover at about ${Math.round(f.throttle * 100)} % throttle.`,
      wrong: "The delivery box hangs underneath, right under the centre, so it doesn't tip the drone.",
      piles: [{ type: "pod", label: "Delivery box", spec: "1.4–4.0 kg", n: 1 }],
      slots: [{ id: "pod", accepts: "pod" }], auto: false,
    },
  ];
}

// The build sheet: what's on the stand before any part (frame, avionics,
// wiring, mounts), and the totals once every part is on.
export function buildSheet(P = makeParams({ system: { payload_mass: 2.0 } })) {
  const s = P.system, steps = buildSteps(P);
  const base = s.frame_mass + s.avionics_mass + s.wiring_mass + s.mounting_mass;
  const total = base + steps.reduce((a, st) => a + st.count * st.unitMass, 0);
  const heat = steps.reduce((a, st) => a + st.count * st.unitHeat, 0);
  return { base, total, heat, steps };
}

// Can a part of `type` (and `dir`, for props) go in `slot`?
export function fits(part, slot) {
  return slot.accepts === part.type && (slot.dir === undefined || slot.dir === part.dir);
}

// After a correct placement, which still-open slots fill themselves?
// Props wait until one of each direction has been placed by hand.
export function autoFill(step, placed) {
  if (!step.auto) return [];
  const open = step.slots.filter((s) => !placed[s.id]);
  if (step.id === "prop") {
    const done = step.slots.filter((s) => placed[s.id]).map((s) => s.dir);
    if (!(done.includes("CW") && done.includes("CCW"))) return [];
  } else if (!step.slots.some((s) => placed[s.id])) return [];
  return open;
}

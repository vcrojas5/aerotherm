// ============================================================
// Hangar (Build): assemble the simulated drone like a puzzle.
// Three stages. Every piece is a real part from parameters.py with
// its real mass; a piece only fits the slot where it belongs, and a
// wrong try returns a hint that explains why.
//
// Prop directions follow the standard quad-X layout, the same one
// the 3D model spins: front-left and rear-right clockwise (seen from
// above), front-right and rear-left counter-clockwise. Diagonal
// pairs share a direction so the motors' reaction torques cancel.
// ============================================================

import { makeParams, aircraftMass, sinkMass, escContactResistance } from "../physics/params.js";

const g = (kg) => `${Math.round(kg * 1000)} g`;

export function buildHangar(P = makeParams()) {
  const corners = [
    { key: "fl", name: "front-left", x: -1, z: -1, dir: "CW" },
    { key: "fr", name: "front-right", x: 1, z: -1, dir: "CCW" },
    { key: "rl", name: "rear-left", x: -1, z: 1, dir: "CCW" },
    { key: "rr", name: "rear-right", x: 1, z: 1, dir: "CW" },
  ];
  const Rpad = escContactResistance(P.esc);

  return [
    {
      id: "frame",
      title: "Airframe",
      view: "top",
      intro: "Seen from above. Put the battery, the four motors and the delivery pod where they belong.",
      slots: [
        { id: "battery", accepts: "battery", label: "Centre bay", x: 0, z: 0 },
        ...corners.map((c) => ({ id: `motor-${c.key}`, accepts: "motor", label: `Arm tip, ${c.name}`, x: c.x, z: c.z })),
        { id: "pod", accepts: "pod", label: "Belly mount", x: 0, z: 0, under: true },
      ],
      pieces: [
        { id: "battery", type: "battery", name: "Battery", spec: `Tattu ${P.battery.cells}S ${P.battery.capacity} Ah, ${g(P.battery.mass)}` },
        ...corners.map((c, i) => ({ id: `motor-${i}`, type: "motor", name: "Motor", spec: `T-Motor MN4014, ${g(P.system.motor_installed_mass)}` })),
        { id: "pod", type: "pod", name: "Delivery pod", spec: "Payload, 1.4-4.0 kg" },
      ],
      hints: {
        battery: "The battery is the heaviest part. It sits in the centre bay so the centre of mass stays between the four rotors.",
        motor: "Motors go at the arm tips, 325 mm from the centre, so the 381 mm propellers clear each other and the body.",
        pod: "The payload hangs on the belly mount, under the centre of mass, so it doesn't tip the drone.",
      },
      done: `The battery sits under the centre of mass and each motor 325 mm out on its arm. The payload hangs below.`,
    },
    {
      id: "props",
      title: "Propellers",
      view: "top",
      intro: "Two propellers spin clockwise and two counter-clockwise. Each arm tip shows the direction its motor turns.",
      slots: corners.map((c) => ({ id: `prop-${c.key}`, accepts: "prop", dir: c.dir, label: `${c.name} motor, spins ${c.dir === "CW" ? "clockwise" : "counter-clockwise"}`, x: c.x, z: c.z })),
      pieces: [
        { id: "prop-cw-1", type: "prop", dir: "CW", name: "Prop, clockwise", spec: `15 x 5 in carbon, ${g(P.system.propeller_mass)}` },
        { id: "prop-ccw-1", type: "prop", dir: "CCW", name: "Prop, counter-clockwise", spec: `15 x 5 in carbon, ${g(P.system.propeller_mass)}` },
        { id: "prop-cw-2", type: "prop", dir: "CW", name: "Prop, clockwise", spec: `15 x 5 in carbon, ${g(P.system.propeller_mass)}` },
        { id: "prop-ccw-2", type: "prop", dir: "CCW", name: "Prop, counter-clockwise", spec: `15 x 5 in carbon, ${g(P.system.propeller_mass)}` },
      ],
      hints: {
        prop: "A propeller must match its motor's spin direction, or it pushes air up instead of down. Diagonal motors spin the same way so their reaction torques cancel and the drone doesn't spin.",
      },
      done: "Clockwise on one diagonal, counter-clockwise on the other: the reaction torques cancel. To turn, the flight controller speeds up one pair and slows the other.",
    },
    {
      id: "cooling",
      title: "Cooling stack",
      view: "side",
      intro: "One arm, seen from the side. Build the ESC's cooling path from the board up, and put the fan where it can blow through the fins. One part in the tray is not used on this drone.",
      slots: [
        { id: "esc", accepts: "esc", label: "On the arm", order: 0 },
        { id: "pad", accepts: "pad", label: "On the ESC", order: 1 },
        { id: "sink", accepts: "sink", label: "On the pad", order: 2 },
        { id: "fan", accepts: "fan", label: "Channel inlet", order: 3 },
        { id: "bin", accepts: "spare", label: "Not used on this drone", order: 4 },
      ],
      pieces: [
        { id: "esc", type: "esc", name: "ESC", spec: `T-Motor AIR 40A, ${g(P.esc.mass)}` },
        { id: "pad", type: "pad", name: "Thermal pad", spec: `Bergquist, ${P.esc.interface_thickness * 1000} mm, ${Rpad.toFixed(2)} K/W` },
        { id: "sink", type: "sink", name: "Heat sink", spec: `Aluminium, ${P.heatsink.n_fins} fins, ${g(sinkMass(P.heatsink))}` },
        { id: "fan", type: "fan", name: "Fan", spec: `Noctua NF-A4x20, ${g(P.fan.mass)}` },
        { id: "motor-fan", type: "spare", name: "Motor fan", spec: "A fan aimed at the motor" },
      ],
      hints: {
        esc: "The ESC board is the heat source here. It mounts directly on the arm.",
        pad: `The thermal pad goes between the ESC and the sink. It fills the air gaps, which conduct heat badly; even so it adds ${Rpad.toFixed(2)} K/W of resistance.`,
        sink: "The heat sink sits on top of the pad, so heat flows ESC → pad → sink base → fins.",
        fan: "The fan sits at the inboard end of the channel and blows along the fins, so air carries heat out the far end.",
        spare: "This drone has no motor fans. The motors sit in the propeller's own downwash, which is far stronger than any small fan.",
      },
      done: "Heat flows from the ESC, through the pad, into the sink base and out along the fins, where the fan's air carries it away. The model writes this as two resistances in series.",
    },
  ];
}

// Can `piece` go in `slot`? Returns { ok, hint }.
export function tryPlace(stage, piece, slot, placed = {}) {
  if (placed[slot.id]) return { ok: false, hint: "That spot is already filled." };
  const fits = slot.accepts === piece.type && (slot.dir === undefined || slot.dir === piece.dir);
  if (fits) return { ok: true, hint: null };
  // Explain using the piece's own hint (why it belongs elsewhere)
  return { ok: false, hint: stage.hints[piece.type] ?? stage.hints[slot.accepts] ?? "That part doesn't go there." };
}

export function stageComplete(stage, placed) {
  return stage.slots.every((s) => placed[s.id]);
}

// Mass budget of the assembled drone, from the parameter set.
export function massBudget(P = makeParams()) {
  const s = P.system;
  const rows = [
    ["Frame", s.frame_mass],
    ["Battery", P.battery.mass],
    ["Motors (4)", s.n_motors * s.motor_installed_mass],
    ["Propellers (4)", s.n_motors * s.propeller_mass],
    ["ESCs (4)", s.n_escs * P.esc.mass],
    ["Heat sinks (4)", s.n_heatsinks * sinkMass(P.heatsink)],
    ["Fans (4)", s.n_fans * P.fan.mass],
    ["Avionics, wiring, mounts", s.avionics_mass + s.wiring_mass + s.mounting_mass],
  ];
  const empty = aircraftMass(P, false);
  return { rows, empty, total: aircraftMass(P) };
}

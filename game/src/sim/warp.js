// ============================================================
// Fast-forward (the water level): once the last quiz gate is behind the
// drone, the long, steady stretches (the swim into the cave, leading the
// diver at the scooter's 1.5 m/s, the climb up the shaft) play back
// FF_RATE times faster. Only the playback: the physics still steps at
// the fixed DT of sim time, the clock counts sim time, and the results,
// stars and par all use it. Off where the player needs control: before
// the last gate, in the air (the breach out and the landing), near the
// diver for the hand-over, near the surface for the breach, and whenever
// the motors are within FF_HOT_MARGIN of their limit. Z toggles it.
// ============================================================

import { DT } from "./session.js";

export const FF_RATE = 4;
export const FF_HOT_MARGIN = 4;          // deg C: motors this close to their limit: real time
export const FF_HANDOVER = 15;           // m from the diver: real time for the hand-over
export const FF_BREACH_DEPTH = 10;       // m: shallower than this on the way out: real time

// Why fast-forward is on or off for this session right now (null reason: on).
export function fastForwardState(s) {
  if (!s?.mission?.fastForward || s.done) return { on: false, reason: "level" };
  const p = s.player, racer = s.playerRacer;
  if (racer.nextGate < s.world.gates.length) return { on: false, reason: "gates" };
  if (p.finished || p.mode !== "water") return { on: false, reason: "air" };
  const motor = p.margins().find((m) => m.label === "Motor");
  if (motor && motor.margin < FF_HOT_MARGIN) return { on: false, reason: "hot" };
  const o = s.objective(), pos = p.flight.pos;
  if (o.kind === "stop" && o.task.kind === "pod") {
    const dv = s.diver.pos;
    if (Math.hypot(pos.x - dv.x, pos.y - dv.y, pos.z - dv.z) < FF_HANDOVER) return { on: false, reason: "hand-over" };
  }
  if (o.kind === "finish" && s.world.sea.level - pos.y < FF_BREACH_DEPTH) return { on: false, reason: "breach" };
  return { on: true, reason: null };
}

// One rendered frame of play: `dtReal` seconds of wall clock, played at
// `rate` (1 or FF_RATE) times speed, in fixed DT steps of sim time (at
// most 8 per frame at normal speed, as before). stick(s) gives the
// input for each step. Returns the leftover accumulator.
export function playFrame(s, acc, dtReal, rate, stick) {
  acc += dtReal * rate;
  const cap = 8 * rate;
  let steps = 0;
  while (acc >= DT && steps < cap) { s.step(stick(s)); acc -= DT; steps++; }
  return acc;
}

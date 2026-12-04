// ============================================================
// Fast-forward (the water level), flown by the player. The drone swims at
// the 1.8 m/s its motors' 30 A allow (physics/swim.js SW2): honest, and
// slow to watch. So once the player has passed the first quiz gate and
// read why water is slow (the slow-water card, OK), the rest of the dive
// plays back FF_RATE times faster: time compression, the standard answer
// for slow underwater travel in submarine sims. The player keeps the
// sticks; a tag on screen says it is running FF_RATE times faster than
// real (main.js).
//
// Only the playback changes: the physics still steps at the fixed DT of
// sim time, the clock counts sim time, and the results, stars and par all
// use it. The one change to the player's input: the yaw stick is a turn
// RATE (swim.js: yaw += stick x yawRate x dt), so played back FF_RATE
// times faster it would spin the drone FF_RATE times too fast on screen;
// at FF_RATE it is divided by FF_RATE (fastStick), so a turn looks and
// feels as it does at real time. The other sticks set a lean and a thrust
// (targets, not rates) and pass unchanged.
//
// Real time, always, for:
//  - the air, the plunge and the swim to the first ring (no fast-forward
//    before the first gate is passed);
//  - each quiz ring's approach: from the swim's top speed x the question's
//    reading time (ui/quizCue.js quizLead) + FF_QUIZ_MARGIN in front of the gate's plane,
//    so the player has at least that long at real time to read and choose;
//  - the cave's squeeze: from where its funnel starts to narrow (FF_SQUEEZE before it) to past its end (2.6 m clear);
//  - surfacing in the air pocket, the hand-over on its ledge, the drop
//    back into its pool (shallower than FF_BREACH_DEPTH, or in the air),
//    the way out by the sea door (4 m down), the breach and the landing;
//  - whenever the motors are within FF_HOT_MARGIN of their limit.
// ============================================================

import { DT } from "./session.js";
import { quizLead } from "../ui/quizCue.js";
import { polylineDist3 } from "./sea.js";

// x6: the swim's 1.8 m/s shows as 11 m/s, two thirds of the drone's
// 16 m/s top speed in the air (flight.js), so a swim reads like a brisk
// flight, not a blur (the x4 of the first version still played slowly).
// 6 fixed steps per rendered frame at 60 fps (cap: 48): about 0.3 ms of
// physics a frame (measured in Node, both pilots included).
export const FF_RATE = 6;
export const FF_HOT_MARGIN = 4;          // deg C: motors this close to their limit: real time
export const FF_SQUEEZE = 12;            // m along the cave before the squeeze: real time from where its funnel narrows (10 m before it, atlantis.js) through it
export const FF_BREACH_DEPTH = 8;        // m: shallower than this (rising to a breach): real time
export const FF_QUIZ_MARGIN = 3;         // m added to a quiz gate's reading distance

// How far in front of a quiz gate's plane real time starts (m): the drone's
// top swim speed times the question's reading time, plus a margin.
export function quizZone(s, g) {
  const q = s.questions[g.quiz];
  const v = s.player.swim?.maxSpeed ?? 2;
  return v * quizLead(q) + FF_QUIZ_MARGIN;
}
// Signed distance (m) of a point in front of a gate's plane (positive: still to come).
export const toGatePlane = (g, pos) => -((pos.x - g.center.x) * g.normal.x + (pos.z - g.center.z) * g.normal.z);

// Whether this moment of the session may play fast, and which stretch it
// belongs to. { on, reason, segment }
export function fastForwardState(s) {
  if (!s?.mission?.fastForward || s.done) return { on: false, reason: "level", segment: null };
  const p = s.player, racer = s.playerRacer;
  if (racer.nextGate < 1) return { on: false, reason: "first gate", segment: null };
  if (p.finished || p.mode !== "water" || !p.underwater) return { on: false, reason: "air", segment: null };
  const motor = p.margins().find((m) => m.label === "Motor");
  const o = s.objective(), pos = p.flight.pos;
  let segment;
  if (o.kind === "gate") {
    const g = o.gate;
    segment = `gate-${g.index}`;
    if (g.quiz !== undefined && toGatePlane(g, pos) < quizZone(s, g)) return { on: false, reason: "quiz", segment };
  } else if (o.kind === "stop" && o.task.kind === "pod") {
    segment = "pod";
    const Z = s.mission.dive, q = polylineDist3(pos.x, pos.y, pos.z, Z.line);
    if (q.d < 12 && q.s > Z.squeeze.s0 - FF_SQUEEZE && q.s < Z.squeeze.s1 + 1) return { on: false, reason: "squeeze", segment };
    if (s.world.sea.level - pos.y < FF_BREACH_DEPTH) return { on: false, reason: "surface", segment };
  } else if (o.kind === "finish") {
    segment = "out";
    if (s.world.sea.level - pos.y < FF_BREACH_DEPTH) return { on: false, reason: "breach", segment };
  } else return { on: false, reason: "job", segment: null };
  if (motor && motor.margin < FF_HOT_MARGIN) return { on: false, reason: "hot", segment };
  return { on: true, reason: null, segment };
}

// The player's stick for a step played at `rate`: the yaw rate divided by
// it (so the drone turns on screen as at real time), the rest unchanged.
export const fastStick = (stick, rate) => (rate > 1 && stick?.yaw ? { ...stick, yaw: stick.yaw / rate } : stick);

// The tag on screen while the dive plays (main.js): FF_RATE times faster
// than real, or real speed and why. `vTop`: the drone's true top swim speed.
const REAL_WHY = { quiz: "read the question", squeeze: "the squeeze", surface: "surfacing", breach: "surfacing", hot: "motors hot" };
export function ffLabel(playing, reason, user = true, vTop = 1.8) {
  if (playing) return `<b>×${FF_RATE} faster than real</b> · true top speed ${vTop.toFixed(1)} m/s`;
  if (!user) return `Real speed · Z for ×${FF_RATE}`;
  return `<b>Real speed</b> · ${REAL_WHY[reason] ?? "for now"}`;
}

// The fast-forward's state across frames (main.js keeps one per flight):
//   armed     the player has read the slow-water card (OK)
//   user      the player wants it (Z toggles)
// update() says, for this frame, whether to play fast.
export class FastForward {
  constructor() { this.armed = false; this.user = true; }
  update(s) {
    const st = fastForwardState(s);
    return { on: this.armed && this.user && st.on, state: st };
  }
  // Z: real time (and it stays so) or fast again
  toggle() { this.user = !this.user; }
}

// One rendered frame of play: `dtReal` seconds of wall clock, played at
// `rate` (1 or FF_RATE) times speed, in fixed DT steps of sim time (at
// most 8 per frame at normal speed, as before). stick(s) gives the
// input for each step. `fast(s)`, when given at a rate over 1, is asked
// before every step: once it says no (a quiz ring's zone reached in the
// middle of a frame), the frame ends there and the rest of its fast time
// is dropped, so no step past that point plays fast. Returns the
// leftover accumulator.
export function playFrame(s, acc, dtReal, rate, stick, fast = null) {
  acc += dtReal * rate;
  const cap = 8 * rate;
  let steps = 0;
  while (acc >= DT && steps < cap) {
    if (rate > 1 && fast && !fast(s)) { acc = Math.min(acc, DT); break; }
    s.step(stick(s)); acc -= DT; steps++;
  }
  return acc;
}

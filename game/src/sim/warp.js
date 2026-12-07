// ============================================================
// Playback speed (the water level). The drone swims at the speed its
// motors' 30 A allow (physics/swim.js SW2: 0.89 m/s on her props): honest,
// and slow to watch. The dive plays at REAL speed unless the player asks
// for more: buttons under the radar (ui/hud.js) and the Z key pick
// 1x, 2x, 5x or 10x (SPEEDS). That is time compression, the standard
// answer for slow underwater travel in submarine sims: only the playback
// changes. The physics still steps at the fixed DT of sim time, the clock
// counts sim time (so at 5x it runs 5 times faster, with the drone), and
// the results, stars and par all use it. While it is over 1x a warning
// under the buttons says so, with the drone's true top speed.
//
// The chosen speed applies only while the drone is under water
// (speedAllowed): the air, the plunge, the air pocket, the breach and the
// landing always play at real speed.
//
// The one change to the player's input: the yaw stick is a turn RATE
// (swim.js: yaw += stick x yawRate x dt), so played back N times faster
// it would spin the drone N times too fast on screen; it is divided by N
// (fastStick), so a turn looks and feels as it does at real time. The
// other sticks set a lean and a thrust (targets, not rates) and pass
// unchanged. A turn therefore takes N times more room at Nx: tight places
// (the cave's squeeze) are for 1x.
//
// fastForwardState below is the test pilots' own judgement of where to
// play fast (sim/divePilot.js, sim/trial.js, the play-tests): after the
// first gate, away from each quiz ring's approach (the swim's top speed x
// the question's reading time (ui/quizCue.js quizLead) + FF_QUIZ_MARGIN),
// the cave's squeeze, the surface and hot motors. The player is not held
// to it: the buttons are theirs.
// ============================================================

import { DT } from "./session.js";
import { quizLead } from "../ui/quizCue.js";
import { polylineDist3 } from "./sea.js";

// The speeds on offer. At 10x her props' 0.89 m/s shows as 8.9 m/s, the
// gearbox's 1.76 m/s as 17.6 m/s: near the drone's 16 m/s top speed in the
// air (flight.js), so the fastest setting looks like a brisk flight.
// 10 fixed steps per rendered frame at 60 fps (cap: 80): about 0.5 ms of
// physics a frame.
export const SPEEDS = [1, 2, 5, 10];
// The rate the test pilots play their fast stretches at (divePilot.js, trial.js).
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

// Whether the chosen playback speed applies at this moment: the water
// level, the drone under water, the flight still on.
export function speedAllowed(s) {
  if (!s?.mission?.fastForward || s.done) return false;
  const p = s.player;
  return !p.finished && p.mode === "water" && !!p.underwater;
}

// The warning under the speed buttons while the dive plays faster than
// real. `vTop`: the drone's true top swim speed (m/s).
export const speedWarning = (rate, vTop = 0.89) => (rate > 1 ? { head: `${rate}× faster than real`, sub: `The clock runs ${rate}× too. True top speed ${vTop.toFixed(2)} m/s.` } : null);

// The player's playback speed across frames (main.js keeps one per
// flight): real speed until they choose otherwise.
export class PlaySpeed {
  constructor() { this.rate = 1; }
  set(rate) { if (SPEEDS.includes(rate)) this.rate = rate; return this.rate; }
  // Z: the next speed up, and round to 1x again
  cycle() { this.rate = SPEEDS[(SPEEDS.indexOf(this.rate) + 1) % SPEEDS.length]; return this.rate; }
  // the rate this frame plays at
  effective(s) { return speedAllowed(s) ? this.rate : 1; }
}

// One rendered frame of play: `dtReal` seconds of wall clock, played at
// `rate` times speed, in fixed DT steps of sim time (at
// most 8 per frame at normal speed, as before). stick(s) gives the
// input for each step. `fast(s)`, when given at a rate over 1, is asked
// before every step: once it says no (the drone surfaced in the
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

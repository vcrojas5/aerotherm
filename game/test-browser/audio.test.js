// Sound mix check: the game's real WebAudio graph rendered offline
// (OfflineAudioContext), so levels are measured, not guessed.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const CUES = ["gate", "quiz", "quiz-wrong", "pickup", "dropoff", "warning", "bump", "gate-missed", "player-delivered", "player-failed", "rival-delivered", "fan-failure", "charge-empty", "player-crashed"];

describe("sound mix", { skip: SKIP, timeout: 120000 }, () => {
  let h, levels;
  before(async () => {
    h = await launch();
    const page = await h.page();
    levels = await page.evaluate(async (CUES) => {
      const A = window.__aerotherm, SR = 48000;
      const render = async (setup, secs = 1.6, muted = false) => {
        const off = new OfflineAudioContext(1, Math.round(SR * secs), SR);
        const Orig = window.AudioContext; window.AudioContext = function () { return off; };
        const au = new A.audio.constructor({ muted: () => muted, setMuted() {} });
        au.unlock(); window.AudioContext = Orig; setup(au);
        return (await off.startRendering()).getChannelData(0);
      };
      const st = (d, a, b) => { let pk = 0, ss = 0; const i0 = Math.round(a * SR), i1 = Math.round(b * SR); for (let i = i0; i < i1; i++) { pk = Math.max(pk, Math.abs(d[i])); ss += d[i] * d[i]; } return { pk: 20 * Math.log10(pk || 1e-12), rms: 10 * Math.log10(ss / (i1 - i0) || 1e-24) }; };
      const full = (a) => a.update({ rpm: 9000, throttle: 1, fan: 1, speed: 20, running: true });
      const hover = (a) => a.update({ rpm: 6000, throttle: 0.55, fan: 0.3, speed: 0, running: true });
      const ev = (t) => (t === "quiz-wrong" ? { type: "quiz", correct: false } : { type: t, correct: true, level: "danger" });
      const out = { cues: {} };
      // same window for the bed with and without a duck: a silent 1.4 s
      // cue (volume 0) still ducks the bed from 0.01 s to about 1.1 s
      out.bedFull = st(await render(full), 0.7, 1.05);
      out.bedHover = st(await render(hover), 0.7, 1.05);
      // steady state (all gain ramps settled) for the throttle comparison
      out.steadyFull = st(await render(full, 2.4), 1.4, 2.4);
      out.steadyHover = st(await render(hover, 2.4), 1.4, 2.4);
      out.bedDucked = st(await render((a) => { full(a); a.play([[440, 0, 1.4]], 0); }), 0.7, 1.05);
      for (const t of CUES) out.cues[t] = st(await render((a) => a.handleEvent(ev(t))), 0, 1.2);
      out.worst = st(await render((a) => { full(a); for (const t of CUES) a.handleEvent(ev(t)); a.countdown(true); }), 0, 1.6);
      // pitch: motor alone (no wash/wind/fan noise), autocorrelation of the
      // settled signal; the expected fundamental is rpm / 60 x 2 blades
      out.pitch = [];
      for (const rpm of [4800, 6000, 7800]) {
        const d = await render((a) => { a.update({ rpm, throttle: 0.6, fan: 0, speed: 0, running: true }); a.washGain.disconnect(); a.windGain.disconnect(); a.fanGain.disconnect(); }, 1.2);
        const x = d.subarray(Math.round(0.6 * SR), Math.round(1.2 * SR));
        let best = 0, bestLag = 0;
        for (let lag = Math.round(SR / 400); lag < Math.round(SR / 60); lag++) { let c = 0; for (let i = 0; i < x.length - lag; i++) c += x[i] * x[i + lag]; if (c > best) { best = c; bestLag = lag; } }
        out.pitch.push({ expected: (rpm / 60) * 2, measured: SR / bestLag });
      }
      // clicks come from the gain envelope stepping instead of ramping. To
      // see the envelope itself, the cue's oscillators are swapped for
      // constant (DC) sources, so the output is the sum of the note
      // envelopes. Largest one-sample step relative to the peak: a 12 ms
      // ramp gives well under 1 %, a hard switch gives about 100 %.
      const envJump = (d) => { let pk = 0, j = 0; for (let i = 1; i < d.length; i++) { pk = Math.max(pk, Math.abs(d[i])); j = Math.max(j, Math.abs(d[i] - d[i - 1])); } return j / (pk || 1); };
      const dc = (a) => { a.ctx.createOscillator = () => { const n = a.ctx.createConstantSource(); n.type = "sine"; n.frequency = { value: 0 }; return n; }; };
      out.clicks = {};
      for (const t of CUES) out.clicks[t] = envJump(await render((a) => { dc(a); a.handleEvent(ev(t)); }, 1.6));
      // control: a source switched on and off with no ramp
      out.clickControl = envJump(await render((a) => { const n = a.ctx.createConstantSource(), g = a.ctx.createGain(); g.gain.value = 0.2; n.connect(g); g.connect(a.master); n.start(0.1); n.stop(0.6); }, 1.0));
      out.muted = st(await render((a) => { full(a); a.handleEvent({ type: "gate" }); }, 1.6, true), 0, 1.6);
      return out;
    }, CUES);
    await page.close();
  });
  after(async () => { await h?.close(); });

  test("nothing clips: every cue at once over a full-throttle motor peaks below -1 dBFS", () => {
    assert.ok(levels.worst.pk < -1, `worst-case peak ${levels.worst.pk.toFixed(1)} dBFS`);
  });

  test("the motor hum follows the throttle", () => {
    assert.ok(levels.steadyFull.rms > levels.steadyHover.rms + 2, `full ${levels.steadyFull.rms.toFixed(1)} vs hover ${levels.steadyHover.rms.toFixed(1)} dBFS`);
    assert.ok(levels.steadyFull.rms > -40 && levels.steadyFull.rms < -12, `bed level ${levels.steadyFull.rms.toFixed(1)} dBFS`);
  });

  test("the bed ducks about 6 dB while a cue plays", () => {
    const dip = levels.bedFull.rms - levels.bedDucked.rms;
    assert.ok(dip > 4 && dip < 8, `dip ${dip.toFixed(1)} dB`);
  });

  test("every cue peaks at least 8 dB above the ducked full-throttle motor", () => {
    for (const t of CUES) {
      const margin = levels.cues[t].pk - levels.bedDucked.rms;
      assert.ok(margin >= 8, `${t}: peak ${levels.cues[t].pk.toFixed(1)} dBFS, ${margin.toFixed(1)} dB over the bed`);
    }
  });

  test("the motor hum's pitch is the simulated blade-pass frequency (rpm / 60 x 2)", () => {
    for (const { expected, measured } of levels.pitch) {
      assert.ok(Math.abs(measured - expected) / expected < 0.03, `expected ${expected.toFixed(1)} Hz, measured ${measured.toFixed(1)} Hz`);
    }
  });

  test("cue envelopes ramp in and out, so no clicks (and the check does catch a hard switch)", () => {
    assert.ok(levels.clickControl > 0.5, `control step ${(levels.clickControl * 100).toFixed(0)} %`);
    for (const [t, r] of Object.entries(levels.clicks)) assert.ok(r < 0.02, `${t}: envelope steps ${(r * 100).toFixed(2)} % of its peak in one sample`);
  });

  test("mute is silent", () => {
    assert.ok(levels.muted.pk < -120, `muted peak ${levels.muted.pk}`);
  });
});

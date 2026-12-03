// Background music check: src/ui/music.js rendered offline
// (OfflineAudioContext) in Chrome, through the game's real GameAudio graph
// where it matters, so levels, timing and clicks are measured, not guessed.
//
// The module is bundled straight from src/ with esbuild and injected into
// the test page, so this test does not need main.js to expose it.
// The scheduler is driven the way the real setInterval drives it: the
// offline render is suspended every 25 ms and Music.tick() runs there.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { build } from "esbuild";
import { launch, SKIP } from "./harness.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CUES = ["gate", "quiz", "quiz-wrong", "pickup", "dropoff", "warning", "bump", "gate-missed", "player-delivered", "player-failed", "rival-delivered", "fan-failure"];
const BPM = { menu: 84, flight: 104 };
const UNDER = [6, 11]; // dB the music peak sits under the loudest cue (TRIM 0.1)

describe("background music", { skip: SKIP, timeout: 300000 }, () => {
  let h, R;
  before(async () => {
    const bundle = await build({
      stdin: { contents: 'export { Music, MOODS } from "./src/ui/music.js"; export { GameAudio } from "./src/ui/audio.js";', resolveDir: ROOT },
      bundle: true, format: "iife", globalName: "__music", write: false, logLevel: "warning",
    });
    h = await launch();
    const page = await h.page();
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    R = await page.evaluate(async (CUES) => {
      const { Music, GameAudio, MOODS } = window.__music, SR = 48000;

      // GameAudio built on a given (offline) context: unlock() creates its
      // context with `new AudioContext()`, so hand it ours for that call
      const gameAudio = (c, muted = false) => {
        const O = window.AudioContext;
        window.AudioContext = function () { return c; };
        try { const a = new GameAudio({ muted: () => muted, setMuted() {} }); a.unlock(); return a; } finally { window.AudioContext = O; }
      };
      // DC mode: every oscillator and noise source becomes a constant 1, so
      // the output is the sum of the note envelopes (as in audio.test.js)
      const dcify = (c) => {
        const param = () => c.createGain().gain;
        c.createOscillator = () => { const n = c.createConstantSource(); n.type = "sine"; n.frequency = param(); n.detune = param(); n.setPeriodicWave = () => {}; return n; };
        c.createBufferSource = () => c.createConstantSource();
      };
      // live source count: created minus ended
      const counter = (c) => {
        const k = { created: 0, ended: 0 };
        for (const f of ["createOscillator", "createBufferSource"]) {
          const orig = c[f].bind(c);
          c[f] = (...a) => { const n = orig(...a); k.created++; n.addEventListener("ended", () => k.ended++); return n; };
        }
        return k;
      };
      // Render `secs`; `at` is a list of [time, fn(music, gameAudio)], run
      // at the first 25 ms tick at or after that time, before Music.tick()
      async function render(secs, { game = true, dc = false, count = false, muted = false, at = [] } = {}) {
        const c = new OfflineAudioContext(1, Math.round(SR * secs), SR);
        const au = game ? gameAudio(c, muted) : null;
        if (dc) dcify(c);
        const k = count ? counter(c) : null;
        const m = new Music(c, au ? au.bed : c.destination, { autoTick: false });
        const ev = [...at].sort((a, b) => a[0] - b[0]);
        let i = 0;
        const run = (t) => { while (i < ev.length && ev[i][0] <= t + 1e-6) ev[i++][1](m, au, k); m.tick(); };
        run(0);
        for (let n = 1; n * 0.025 < secs - 1e-6; n++) { const t = n * 0.025; c.suspend(t).then(() => { run(t); c.resume(); }); }
        const d = (await c.startRendering()).getChannelData(0);
        await new Promise((r) => setTimeout(r, 50)); // let the last "ended" events land
        return { d, m, k };
      }
      const st = (d, a, b) => {
        let pk = 0, ss = 0; const i0 = Math.round(a * SR), i1 = Math.min(d.length, Math.round(b * SR));
        for (let i = i0; i < i1; i++) { pk = Math.max(pk, Math.abs(d[i])); ss += d[i] * d[i]; }
        return { pk: 20 * Math.log10(pk || 1e-12), rms: 10 * Math.log10(ss / (i1 - i0) || 1e-24) };
      };
      const envJump = (d) => { let pk = 0, j = 0; for (let i = 1; i < d.length; i++) { pk = Math.max(pk, Math.abs(d[i])); j = Math.max(j, Math.abs(d[i] - d[i - 1])); } return j / (pk || 1); };
      // keep only some of a layer's buses (the others are disconnected)
      const solo = (m, keep) => {
        const L = m.layers[m.layers.length - 1];
        const all = { pad: [L.pump], arp: [L.arpBus], delay: [L.wet], bass: [L.bassBus], kick: [L.kickBus], hat: [L.hatBus] };
        for (const [name, nodes] of Object.entries(all)) if (!keep.includes(name)) for (const n of nodes) n?.disconnect(L.out);
      };
      const out = { moods: Object.fromEntries(Object.entries(MOODS).map(([k, v]) => [k, v.bpm])) };

      // ---- levels, through the real game graph ----
      const ev = (t) => (t === "quiz-wrong" ? { type: "quiz", correct: false } : { type: t, correct: true, level: "danger" });
      out.cues = {};
      for (const t of CUES) out.cues[t] = st((await render(1.6, { at: [[0, (m, a) => a.handleEvent(ev(t))]] })).d, 0, 1.6).pk;
      out.cues.countdown = st((await render(1.6, { at: [[0, (m, a) => a.countdown(true)]] })).d, 0, 1.6).pk;
      out.loudestCue = Math.max(...Object.values(out.cues));
      out.level = {};
      out.windows = {};
      for (const mood of ["menu", "flight"]) for (const I of [0, 1]) {
        const { d } = await render(40, { at: [[0, (m) => { m.setIntensity(I); m.play(mood); }]] });
        out.level[`${mood}@${I}`] = st(d, 0, 40);
        // quietest 2 s window after the fade-in: no dropouts
        let q = Infinity; for (let t = 1; t + 2 <= 40; t += 1) q = Math.min(q, st(d, t, t + 2).rms);
        out.windows[`${mood}@${I}`] = q;
      }
      out.motorHover = st((await render(2.4, { at: [[0, (m, a) => a.update({ rpm: 6000, throttle: 0.55, fan: 0.3, speed: 0, running: true })]] })).d, 1.4, 2.4);
      // worst case: loudest flight music + full-throttle motor + every cue at once
      out.worst = st((await render(12, { at: [[0, (m, a) => { m.setIntensity(1); m.play("flight"); }], [8, (m, a) => {
        a.update({ rpm: 9000, throttle: 1, fan: 1, speed: 20, running: true });
        for (const t of CUES) a.handleEvent(ev(t)); a.countdown(true);
      }]] })).d, 0, 12).pk;
      // mute (GameAudio master at 0) silences the music routed into the bed
      out.muted = st((await render(6, { muted: true, at: [[0, (m) => m.play("menu")]] })).d, 0, 6).pk;

      // ---- duck, volume, and the bed's automatic duck under a cue ----
      const flight = (extra) => render(16, { at: [[0, (m) => m.play("flight")], ...extra] });
      const base = (await flight([])).d;
      const win = (d) => st(d, 11, 14).rms;
      out.duckDip = win(base) - win((await flight([[10, (m) => m.duck(true)]])).d);
      out.volDip = win(base) - win((await flight([[10, (m) => m.setVolume(0.5)]])).d);
      out.unduck = win(base) - win((await flight([[9, (m) => m.duck(true)], [10, (m) => m.duck(false)]])).d);
      // a silent 1.4 s cue still ducks the bed (and so the music) from ~0 to ~1.1 s after it
      out.bedDip = st(base, 10.3, 11).rms - st((await flight([[10, (m, a) => a.play([[440, 0, 1.4]], 0)]])).d, 10.3, 11).rms;

      // ---- crossfade, stop, enable: no clicks, real silence ----
      const script = [[0, (m) => m.play("menu")], [6, (m) => m.play("flight")], [7, (m) => m.play("menu")], [8.5, (m) => m.play("flight")],
        [10, (m) => m.setIntensity(1)], [11, (m) => m.duck(true)], [11.5, (m) => m.duck(false)], [12, (m) => m.setVolume(0.3)], [12.5, (m) => m.setVolume(1)],
        [13, (m) => m.setEnabled(false)], [14, (m) => m.setEnabled(true)], [17, (m) => m.stop()]];
      out.clicks = envJump((await render(20, { dc: true, at: script })).d);
      // control: a source switched on and off with no ramp is caught
      out.clickControl = envJump((await render(2, { game: false, at: [[0, (m) => { const c = m.ctx, n = c.createConstantSource(), g = c.createGain(); g.gain.value = 0.05; n.connect(g); g.connect(m.out); n.start(0.5); n.stop(1.5); }]] })).d);
      const real = await render(20, { at: script });
      const menuOnly = st((await render(6, { at: [[0, (m) => m.play("menu")]] })).d, 1, 6).pk;
      const flightOnly = st((await render(6, { at: [[0, (m) => m.play("flight")]] })).d, 1, 6).pk;
      out.xfade = { peak: st(real.d, 5.9, 10).pk, ref: Math.max(menuOnly, flightOnly), minRms: Math.min(...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5].map((t) => st(real.d, t, t + 0.5).rms)) };
      out.disabled = st(real.d, 13.9, 14).pk; // disable at 13: faded and disposed by 13.7
      out.reenabled = st(real.d, 15, 16.5).rms;
      out.afterStop = st(real.d, 17.8, 20).pk; // stop at 17: disposed by 17.7
      out.stateAfterStop = real.m.stats();

      // ---- tempo: onsets of the kick (flight) and the dry arpeggio (menu) ----
      const onsets = (d) => {
        let mx = 0; for (let i = 1; i < d.length; i++) mx = Math.max(mx, d[i] - d[i - 1]);
        const thr = mx * 0.25, res = []; let last = -1e9;
        for (let i = 1; i < d.length; i++) if (d[i] - d[i - 1] > thr) { if (i - last > SR * 0.05) res.push((i - 1) / SR); last = i; }
        return res;
      };
      out.kicks = onsets((await render(20, { game: false, dc: true, at: [[0, (m) => { m.play("flight"); solo(m, ["kick"]); }]] })).d);
      out.arps = onsets((await render(20, { game: false, dc: true, at: [[0, (m) => { m.play("menu"); solo(m, ["arp"]); }]] })).d);

      // ---- no leaks: live sources over 3 minutes of mood changes ----
      const samples = [], at = [[0, (m) => m.play("menu")]];
      for (let t = 10; t < 170; t += 10) at.push([t, (m) => { m.play((t / 10) % 2 ? "flight" : "menu"); m.setIntensity(((t / 10) % 3) / 2); }]);
      for (let t = 5; t < 170; t += 5) at.push([t, (m, a, k) => samples.push({ t, live: k.created - k.ended, ...m.stats() })]);
      at.push([170, (m) => m.stop()]);
      const leak = await render(175, { game: false, count: true, at });
      out.leak = { samples, final: leak.k.created - leak.k.ended, created: leak.k.created, stats: leak.m.stats() };

      // ---- real time: the setInterval scheduler on a live AudioContext ----
      const ctx = new AudioContext(); await ctx.resume().catch(() => {});
      out.rt = { state: ctx.state };
      if (ctx.state === "running") {
        const an = ctx.createAnalyser(), z = ctx.createGain(); an.fftSize = 2048; z.gain.value = 0; an.connect(z); z.connect(ctx.destination);
        const m = new Music(ctx, an), buf = new Float32Array(2048);
        const rms = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        m.play("flight");
        let loud = 0; for (let i = 0; i < 25; i++) { await wait(100); if (i > 5) loud = Math.max(loud, rms()); }
        out.rt.playing = { loudRms: loud, timer: m.timer !== null, ...m.stats() };
        // a 400 ms main-thread stall: the scheduler skips the missed steps
        // (no burst of stale notes) and carries on
        const t0 = performance.now(); while (performance.now() - t0 < 400) { /* busy */ }
        let after = 0; for (let i = 0; i < 10; i++) { await wait(100); after = Math.max(after, rms()); }
        out.rt.stall = { late: m.stats().late, rms: after, voices: m.stats().voices };
        m.stop(); await wait(1200);
        out.rt.stopped = { rms: rms(), timer: m.timer !== null, ...m.stats() };
        await ctx.close();
      }
      return out;
    }, CUES);
    await page.close();
    console.log(`# music levels (dBFS, through the game graph): loudest cue peak ${R.loudestCue.toFixed(1)};`
      + Object.entries(R.level).map(([k, v]) => ` ${k} peak ${v.pk.toFixed(1)} rms ${v.rms.toFixed(1)}`).join(";")
      + `; motor hover rms ${R.motorHover.rms.toFixed(1)}; worst case peak ${R.worst.toFixed(1)}`);
    // MUSIC_DUMP=path.json writes every measurement, for a closer look
    if (process.env.MUSIC_DUMP) writeFileSync(process.env.MUSIC_DUMP, JSON.stringify(R, null, 1));
  });
  after(async () => { await h?.close(); });

  test("plays in both moods with no dropouts", () => {
    for (const [k, v] of Object.entries(R.level)) assert.ok(v.rms > -60, `${k}: rms ${v.rms.toFixed(1)} dBFS`);
    for (const [k, q] of Object.entries(R.windows)) assert.ok(q > -66, `${k}: quietest 2 s window ${q.toFixed(1)} dBFS`);
  });

  test(`music peaks ${UNDER[0]} to ${UNDER[1]} dB under the loudest game cue, at every intensity`, () => {
    for (const [k, v] of Object.entries(R.level)) {
      const under = R.loudestCue - v.pk;
      assert.ok(under >= UNDER[0] && under <= UNDER[1], `${k}: peak ${v.pk.toFixed(1)} dBFS is ${under.toFixed(1)} dB under the loudest cue (${R.loudestCue.toFixed(1)})`);
    }
  });

  test("nothing clips: loudest music + full-throttle motor + every cue peaks below -1 dBFS", () => {
    assert.ok(R.worst < -1, `worst-case peak ${R.worst.toFixed(1)} dBFS`);
  });

  test("mute (GameAudio master) silences the music", () => {
    assert.ok(R.muted < -120, `muted peak ${R.muted}`);
  });

  test("duck(), setVolume() and the bed's own cue duck lower the music by the stated amounts", () => {
    assert.ok(Math.abs(R.duckDip - 9.1) < 1, `duck dip ${R.duckDip.toFixed(2)} dB (expected 9.1)`);
    assert.ok(Math.abs(R.volDip - 6.0) < 0.5, `setVolume(0.5) dip ${R.volDip.toFixed(2)} dB (expected 6.0)`);
    assert.ok(Math.abs(R.unduck) < 0.5, `after duck(false) the level is back: ${R.unduck.toFixed(2)} dB`);
    assert.ok(R.bedDip > 4 && R.bedDip < 8, `bed duck under a cue ${R.bedDip.toFixed(2)} dB`);
  });

  test("crossfades, duck, volume, disable and stop have no clicks (and the check does catch a hard switch)", () => {
    assert.ok(R.clickControl > 0.5, `control step ${(R.clickControl * 100).toFixed(0)} %`);
    assert.ok(R.clicks < 0.02, `largest envelope step ${(R.clicks * 100).toFixed(2)} % of the peak in one sample`);
  });

  test("a crossfade neither bumps the level nor drops out", () => {
    assert.ok(R.xfade.peak <= R.xfade.ref + 1, `crossfade peak ${R.xfade.peak.toFixed(1)} vs steady ${R.xfade.ref.toFixed(1)} dBFS`);
    assert.ok(R.xfade.minRms > -66, `quietest 0.5 s during the crossfades ${R.xfade.minRms.toFixed(1)} dBFS`);
  });

  test("stop() and setEnabled(false) are true silence; setEnabled(true) resumes", () => {
    assert.ok(R.disabled < -200, `disabled peak ${R.disabled}`);
    assert.ok(R.reenabled > -66, `re-enabled rms ${R.reenabled.toFixed(1)}`);
    assert.ok(R.afterStop < -200, `after stop peak ${R.afterStop}`);
    assert.equal(R.stateAfterStop.layers, 0);
    assert.equal(R.stateAfterStop.voices, 0);
  });

  // onsets sit on the grid of `sub` notes per beat at `bpm`, first note at 0.06 s
  const fit = (ts, bpm, sub) => { const g = 60 / bpm / sub; return Math.max(...ts.map((t) => Math.abs(((t - 0.06) / g) - Math.round((t - 0.06) / g)) * g)); };
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

  test(`flight kick: on the beat grid at ${BPM.flight} bpm (beats 1 and 3)`, () => {
    assert.equal(R.moods.flight, BPM.flight);
    const k = R.kicks;
    assert.ok(k.length >= 14, `${k.length} kicks in 20 s`);
    assert.ok(Math.abs(k[0] - 0.06) < 0.002, `first kick at ${k[0].toFixed(4)} s`);
    // the usual gap is two beats (the extra kick on the "and" of 3 is the exception)
    const bpm = 120 / median(k.slice(1).map((t, i) => t - k[i]));
    assert.ok(Math.abs(bpm - BPM.flight) < 0.2, `measured ${bpm.toFixed(2)} bpm`);
    assert.ok(fit(k, BPM.flight, 2) < 0.002, `kick off the 8th-note grid by ${(fit(k, BPM.flight, 2) * 1000).toFixed(2)} ms`);
    assert.ok(fit(k, BPM.flight * 0.96, 2) > 0.02, "the grid check has power: a 4 % slower grid does not fit");
  });

  test(`menu arpeggio: 8th notes on the grid at ${BPM.menu} bpm`, () => {
    assert.equal(R.moods.menu, BPM.menu);
    const a = R.arps;
    assert.ok(a.length >= 30, `${a.length} arpeggio notes in 20 s`);
    const bpm = 60 / 2 / median(a.slice(1).map((t, i) => t - a[i]));
    assert.ok(Math.abs(bpm - BPM.menu) < 0.2, `measured ${bpm.toFixed(2)} bpm`);
    assert.ok(fit(a, BPM.menu, 2) < 0.002, `arpeggio off the grid by ${(fit(a, BPM.menu, 2) * 1000).toFixed(2)} ms`);
    assert.ok(fit(a, BPM.menu * 0.96, 2) > 0.02, "the grid check has power");
  });

  test("no node leak: live sources stay bounded over 3 minutes of mood changes, and stop() ends them all", () => {
    const s = R.leak.samples, live = s.map((x) => x.live);
    const third = Math.floor(s.length / 3);
    const early = Math.max(...live.slice(0, third)), late = Math.max(...live.slice(-third));
    assert.ok(Math.max(...live) < 120, `peak live sources ${Math.max(...live)}`);
    assert.ok(late <= early * 1.3 + 10, `live sources: first third max ${early}, last third max ${late}`);
    assert.ok(Math.max(...s.map((x) => x.layers)) <= 2, `layers ${Math.max(...s.map((x) => x.layers))}`);
    assert.equal(R.leak.final, 0, `${R.leak.final} of ${R.leak.created} sources never ended`);
    assert.equal(R.leak.stats.layers, 0);
  });

  test("real time: the setInterval scheduler keeps ahead, recovers from a stall, and stop() clears its timer", (t) => {
    if (R.rt.state !== "running") { t.skip(`AudioContext state ${R.rt.state}`); return; }
    assert.ok(R.rt.playing.loudRms > 1e-4, `rms ${R.rt.playing.loudRms}`);
    assert.ok(R.rt.playing.timer, "timer running");
    assert.equal(R.rt.playing.late, 0, "scheduler fell behind");
    assert.ok(R.rt.stall.late >= 1, "the stall was detected");
    assert.ok(R.rt.stall.rms > 1e-4 && R.rt.stall.voices < 30, `after the stall: rms ${R.rt.stall.rms}, ${R.rt.stall.voices} voices`);
    assert.ok(R.rt.stopped.rms < 1e-6, `rms after stop ${R.rt.stopped.rms}`);
    assert.equal(R.rt.stopped.timer, false, "timer cleared");
    assert.equal(R.rt.stopped.layers, 0);
  });
});

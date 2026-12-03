// ============================================================
// Procedural background music (WebAudio, no audio files, no samples).
// Everything is built from oscillators, one noise buffer, filters and
// gain envelopes, and all of the material is original.
//
// API
//   const music = new Music(ctx, destination, opts?)
//       ctx          an existing AudioContext (GameAudio's audio.ctx)
//       destination  the node to feed: audio.bed is recommended (it already
//                    ducks 6 dB under every cue and is muted with master)
//       opts.autoTick  default true: run the lookahead scheduler on a
//                    25 ms setInterval. Tests pass false and call tick().
//   music.play(mood)       "menu" | "flight". Starts the music, or
//                          crossfades from the current mood (about 1.5 s).
//                          The same mood again does nothing. null = stop().
//   music.stop()           fade out (about 0.4 s), then stop and disconnect
//                          every node the music started.
//   music.setEnabled(on)   off: fade out and stop scheduling (CPU idle);
//                          on: resume the last requested mood.
//   music.setVolume(v)     0..1, linear amplitude; 1 = the calibrated level
//                          (music peaks ~16 dB under the loudest cue).
//   music.duck(on)         push the music down 9 dB (on) or back (off).
//   music.setIntensity(x)  0..1: more energy (brighter pads, denser hats,
//                          four-on-the-floor kick, 16th arpeggio at the top).
//   music.tick()           schedule notes due in the next ~0.15 s. Called
//                          by the interval; harmless to call more often.
//   music.stats()          { mood, layers, voices, late } for tests.
//   music.destroy()        stop at once and disconnect the output chain.
//
// Music
//   Key D minor (Aeolian with a Dorian-flavoured C6), 16-bar form, one
//   chord per bar:
//     Dm9 | Bbmaj9 | Fmaj9 | Cadd9 | Gm9 | Bbmaj9 | Am7 | A7sus4 |
//     Dm9 | Bbmaj9 | Fmaj9 | Cadd9 | Gm9 | Bbmaj9 | C6  | A7sus4 |
//   menu    84 bpm (45.7 s per pass): detuned-saw pad through a slowly
//           swept low-pass, a soft plucked arpeggio (8ths) with a
//           dotted-8th feedback delay, a sine sub bass. No drums.
//   flight  104 bpm (36.9 s per pass): the same chords and arpeggio plus a
//           soft pitch-swept sine kick (beats 1 and 3), closed hats from
//           high-passed noise on the off-beat 8ths, an 8th-note bass line
//           (root / octave / fifth) and a gentle kick "pump" on the pad.
//   Variation: the arpeggio pattern is re-picked every 2 bars from five
//   patterns (seeded, so every run is the same), the second half of the
//   form lifts some patterns an octave, notes get small velocity changes,
//   and the pad filter drifts on an LFO that does not divide the form.
//
// Timing follows Chris Wilson's "A Tale of Two Clocks": a 25 ms
// setInterval looks 0.15 s ahead on ctx.currentTime and schedules every
// note due in that window at sample-exact audio times. No setTimeout per
// note. Every gain change is ramped and every envelope starts at 0, so
// nothing clicks; every voice disconnects itself when it ends.
// ============================================================

const LOOKAHEAD = 0.15; // s scheduled ahead of ctx.currentTime
const HIDDEN_LOOKAHEAD = 1.2; // background tabs throttle timers to ~1 s
const TICK_MS = 25;
const FADE_TAU = 0.35; // crossfade time constant: ~98 % done after 1.4 s
const STOP_TAU = 0.08; // stop()/disable fade
const DUCK = 0.35; // -9 dB
// Output trim: sets the level of the whole bus. Calibrated by measurement
// (test-browser/music.test.js) to put the music's peak ~16 dB under the
// loudest game cue through the real GameAudio graph.
const TRIM = 0.1; // +8 dB over the first draft, which the hover motor masked in flight

// MIDI note -> Hz
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// root: bass note; pad: the voicing (rootless where the bass gives the
// root); arp: five chord tones, low to high, that the arpeggio walks.
const CH = {
  Dm9: { root: 38, pad: [53, 57, 60, 64], arp: [62, 65, 69, 72, 76] }, // F A C E over D
  Bbmaj9: { root: 34, pad: [53, 57, 60, 62], arp: [58, 62, 65, 69, 72] }, // F A C D over Bb
  Fmaj9: { root: 41, pad: [57, 60, 64, 67], arp: [65, 69, 72, 76, 79] }, // A C E G over F
  Cadd9: { root: 36, pad: [55, 60, 62, 64], arp: [60, 62, 64, 67, 72] }, // G C D E over C
  Gm9: { root: 43, pad: [58, 62, 65, 69], arp: [58, 62, 65, 67, 69] }, // Bb D F A over G
  Am7: { root: 45, pad: [55, 60, 64, 69], arp: [64, 67, 69, 72, 76] }, // G C E A over A
  A7sus4: { root: 45, pad: [55, 62, 64, 69], arp: [62, 64, 67, 69, 74] }, // G D E A over A
  C6: { root: 36, pad: [55, 57, 60, 64], arp: [60, 64, 67, 69, 72] }, // G A C E over C
};
const FORM = ["Dm9", "Bbmaj9", "Fmaj9", "Cadd9", "Gm9", "Bbmaj9", "Am7", "A7sus4",
  "Dm9", "Bbmaj9", "Fmaj9", "Cadd9", "Gm9", "Bbmaj9", "C6", "A7sus4"].map((n) => CH[n]);

// Arpeggio patterns: 8 eighth notes, index into chord.arp, null = rest
const PATTERNS = [
  [0, 1, 2, 3, 4, 3, 2, 1], // up and down
  [0, 2, 1, 3, 2, 4, 3, 1], // broken thirds
  [0, null, 2, null, 4, 3, null, 1], // sparse
  [2, 4, 1, 4, 0, 4, 1, 3], // pedal on the top note
  [4, 2, 3, 1, 2, 0, 1, null], // falling
];

export const MOODS = {
  menu: { level: 1.75, bpm: 84, padCut: 950, padPeak: 0.05, arpPeak: 0.22, arpDecay: 0.55, subPeak: 0.09, drums: false, lfoHz: 1 / 23 },
  flight: { level: 1, bpm: 104, padCut: 1300, padPeak: 0.042, arpPeak: 0.2, arpDecay: 0.4, subPeak: 0, bassPeak: 0.35, kickPeak: 0.3, hatPeak: 0.18, drums: true, lfoHz: 1 / 17 },
};

// Small seeded PRNG (mulberry32): the same variations on every run
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Glide a parameter to v from its current value, starting now. Only ever
// called at "now" with no future events on the param, so there is nothing
// to cancel and the curve is continuous (no clicks).
const glide = (p, v, t, tau) => p.setTargetAtTime(v, t, tau);

// Note envelope on a fresh gain: 0 -> peak (linear attack), exponential
// decay to -60 dB, then a short linear ramp to exactly 0 before the stop.
// hold: seconds at peak before the decay (pads).
function envelope(g, t, attack, peak, decay, hold = 0) {
  const p = g.gain;
  p.value = 0;
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + attack);
  if (hold > 0) p.setValueAtTime(peak, t + attack + hold);
  const end = t + attack + hold + decay;
  p.exponentialRampToValueAtTime(peak * 0.001, end);
  p.linearRampToValueAtTime(0, end + 0.01);
  return end + 0.02; // stop time
}

export class Music {
  constructor(ctx, destination, { autoTick = true, seed = 0x5eed } = {}) {
    this.ctx = ctx;
    this.autoTick = autoTick;
    this.seed = seed;
    this.mood = null; // requested mood
    this.enabled = true;
    this.volume = 1;
    this.intensity = 0;
    this.ducked = false;
    this.layers = []; // the playing layer last; older ones are fading out
    this.timer = null;
    this.late = 0;
    // output chain: layers -> duck -> volume -> destination
    this.duckGain = ctx.createGain();
    this.out = ctx.createGain();
    this.out.gain.value = TRIM * this.volume;
    this.duckGain.connect(this.out);
    this.out.connect(destination ?? ctx.destination);
    // shared material
    const n = ctx.sampleRate; // 1 s of white noise for the hats
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0), r = rng(seed ^ 0x9e37);
    for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    // soft pluck tone: a few sine harmonics falling off fast
    this.pluckWave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.32, 0.14, 0.06, 0.03]));
  }

  play(mood) {
    if (mood == null) { this.stop(); return; }
    if (!MOODS[mood]) throw new Error(`Music: unknown mood "${mood}"`);
    if (mood === this.mood) return;
    this.mood = mood;
    if (this.enabled) this._start(mood);
  }

  stop() {
    this.mood = null;
    this._fadeAll(STOP_TAU);
  }

  setEnabled(on) {
    on = !!on;
    if (on === this.enabled) return;
    this.enabled = on;
    if (!on) this._fadeAll(STOP_TAU);
    else if (this.mood) this._start(this.mood);
  }

  setVolume(v) {
    this.volume = Math.min(1, Math.max(0, +v || 0));
    glide(this.out.gain, TRIM * this.volume, this.ctx.currentTime, 0.05);
  }

  duck(on) {
    this.ducked = !!on;
    glide(this.duckGain.gain, on ? DUCK : 1, this.ctx.currentTime, on ? 0.03 : 0.25);
  }

  setIntensity(x) {
    this.intensity = Math.min(1, Math.max(0, +x || 0));
    const t = this.ctx.currentTime;
    for (const L of this.layers) if (!L.fading) glide(L.padFilter.frequency, this._cut(L), t, 0.5);
  }

  stats() {
    let voices = 0;
    for (const L of this.layers) voices += L.voices.size;
    return { mood: this.mood, layers: this.layers.length, voices, late: this.late };
  }

  destroy() {
    this.mood = null;
    for (const L of this.layers) this._dispose(L);
    this.layers = [];
    this._stopTimer();
    this.out.disconnect();
    this.duckGain.disconnect();
  }

  // ---- scheduler -------------------------------------------------------

  tick() {
    const now = this.ctx.currentTime;
    const hidden = typeof document !== "undefined" && document.hidden;
    const until = now + (hidden ? HIDDEN_LOOKAHEAD : LOOKAHEAD);
    for (const L of this.layers) {
      if (L.fading) continue;
      // Fell behind (a long main-thread stall): don't burst out stale notes;
      // jump to the next step and restart the current chord from there.
      if (L.next < now) {
        const skip = Math.ceil((now - L.next) / L.spStep);
        L.step += skip; L.next += skip * L.spStep; L.resync = true; this.late++;
      }
      while (L.next < until) { this._step(L, L.step, L.next); L.step++; L.next += L.spStep; }
    }
    // fully faded layers: stop their voices and disconnect everything
    for (const L of this.layers.filter((x) => x.fading && now >= x.disposeAt)) this._dispose(L);
    this.layers = this.layers.filter((x) => !x.disposed);
    if (!this.layers.length && !(this.mood && this.enabled)) this._stopTimer();
  }

  _startTimer() {
    if (this.autoTick && this.timer === null) this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  _stopTimer() {
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
  }

  _cut(L) { return L.cfg.padCut * (1 + 0.6 * this.intensity); }

  _start(mood) {
    const now = this.ctx.currentTime;
    // the new layer picks up the chord the old one is on, so the overlap
    // during the crossfade is consonant; the old one stops adding notes
    const prev = this.layers.find((x) => !x.fading);
    const bar = prev ? Math.floor(Math.max(0, prev.step - 1) / 16) % FORM.length : 0; // its last scheduled bar
    this._fadeAll(FADE_TAU);
    const L = this._layer(mood, bar);
    this.layers.push(L);
    glide(L.out.gain, L.cfg.level, now, prev ? FADE_TAU : 0.05);
    this._startTimer();
    this.tick();
  }

  _fadeAll(tau) {
    const now = this.ctx.currentTime;
    for (const L of this.layers) {
      if (L.fading && L.disposeAt <= now + 8 * tau) continue;
      L.fading = true;
      L.disposeAt = now + 8 * tau; // e^-8: the layer is at -70 dB by then
      glide(L.out.gain, 0, now, tau);
    }
    if (this.layers.length) this._startTimer(); // keep ticking until disposed
  }

  // One mood's persistent graph: buses, filters, delay, LFO
  _layer(mood, bar) {
    const c = this.ctx, cfg = MOODS[mood];
    const spStep = 60 / cfg.bpm / 4; // a 16th note
    const L = { mood, cfg, spStep, step: bar * 16, next: c.currentTime + 0.06, resync: false, fading: false, disposeAt: Infinity, disposed: false,
      firstBar: bar, voices: new Set(), nodes: [], rand: rng(this.seed + bar * 7919 + (mood === "flight" ? 1 : 0)), pattern: PATTERNS[0], lift: 0 };
    const node = (n) => { L.nodes.push(n); return n; };
    L.out = node(c.createGain()); L.out.gain.value = 0; L.out.connect(this.duckGain);

    // pad: shared low-pass with a slow LFO on its cutoff, then a "pump"
    // gain the flight kick dips (side-chain feel)
    L.padFilter = node(c.createBiquadFilter()); L.padFilter.type = "lowpass"; L.padFilter.Q.value = 0.6;
    L.padFilter.frequency.value = this._cut(L);
    L.pump = node(c.createGain()); L.padFilter.connect(L.pump); L.pump.connect(L.out);
    L.lfo = node(c.createOscillator()); L.lfo.frequency.value = cfg.lfoHz;
    const lfoDepth = node(c.createGain()); lfoDepth.gain.value = cfg.padCut * 0.35;
    L.lfo.connect(lfoDepth); lfoDepth.connect(L.padFilter.frequency); L.lfo.start();

    // arpeggio: dry plus a dotted-8th feedback delay, darkened each repeat
    L.arpBus = node(c.createGain()); L.arpBus.connect(L.out);
    const delay = node(c.createDelay(2)); delay.delayTime.value = spStep * 3;
    const fb = node(c.createGain()); fb.gain.value = 0.32;
    const dark = node(c.createBiquadFilter()); dark.type = "lowpass"; dark.frequency.value = 2400;
    const wet = node(c.createGain()); wet.gain.value = 0.3;
    L.arpBus.connect(delay); delay.connect(dark); dark.connect(fb); fb.connect(delay); dark.connect(wet); wet.connect(L.out); L.wet = wet;

    // low end: sub sine (menu) or the bass line (flight), own low-pass
    L.bassBus = node(c.createBiquadFilter()); L.bassBus.type = "lowpass"; L.bassBus.frequency.value = 420; L.bassBus.Q.value = 0.7;
    L.bassBus.connect(L.out);
    if (cfg.drums) {
      L.kickBus = node(c.createGain()); L.kickBus.connect(L.out);
      L.hatBus = node(c.createBiquadFilter()); L.hatBus.type = "highpass"; L.hatBus.frequency.value = 7000; L.hatBus.Q.value = 0.5;
      L.hatBus.connect(L.out);
    }
    return L;
  }

  _dispose(L) {
    if (L.disposed) return;
    L.disposed = true;
    for (const v of [...L.voices]) v.kill();
    L.voices.clear();
    try { L.lfo.stop(); } catch { /* already stopped */ }
    for (const n of L.nodes) n.disconnect();
  }

  // A voice: sources feeding one envelope gain into a bus. It removes
  // itself and disconnects its nodes when its sources end.
  _voice(L, sources, gain, bus, t, stopAt) {
    gain.connect(bus);
    const v = {
      kill: () => { for (const s of sources) { try { s.stop(); } catch { /* not started */ } } },
    };
    sources[0].onended = () => { for (const s of sources) s.disconnect(); gain.disconnect(); L.voices.delete(v); };
    for (const s of sources) { s.connect(gain); s.start(t); s.stop(stopAt); }
    L.voices.add(v);
  }

  _step(L, step, t) {
    const c = this.ctx, cfg = L.cfg, s = step % 16, bar = Math.floor(step / 16);
    const chord = FORM[bar % FORM.length], formBar = bar % FORM.length;
    const barLeft = (16 - s) * L.spStep;
    const x = this.intensity, r = L.rand;

    // a new bar, or catching up after a stall into a bar whose chord was
    // never started (a stall inside a bar keeps the pad already sounding)
    const resync = L.resync;
    L.resync = false;
    if (s === 0 || (resync && L.padBar !== bar)) {
      L.padBar = bar;
      // pad: 4 notes x 2 saws detuned +-8 cents, one envelope
      const g = c.createGain(), oscs = [];
      for (const m of chord.pad) for (const det of [-8, 8]) {
        const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(m); o.detune.value = det; oscs.push(o);
      }
      const attack = Math.min(0.9, barLeft * 0.4);
      const stop = envelope(g, t, attack, cfg.padPeak, 1.6, Math.max(0.01, barLeft - attack));
      this._voice(L, oscs, g, L.padFilter, t, stop);
      // menu: sustained sub sine on the root
      if (cfg.subPeak) {
        const sg = c.createGain(), o = c.createOscillator(); o.type = "sine"; o.frequency.value = hz(chord.root + 12 * (chord.root < 36 ? 1 : 0));
        const sa = Math.min(0.25, barLeft * 0.2);
        this._voice(L, [o], sg, L.bassBus, t, envelope(sg, t, sa, cfg.subPeak, 0.5, Math.max(0.01, barLeft - sa - 0.15)));
      }
      // a fresh arpeggio pattern every 2 bars; the second half of the form
      // sometimes lifts it an octave
      if (bar % 2 === 0 || !L.patternSet) {
        L.patternSet = true;
        L.pattern = PATTERNS[Math.floor(r() * PATTERNS.length)];
        L.lift = formBar >= 8 && r() < 0.4 ? 12 : 0;
      }
    }

    // arpeggio: 8ths, 16ths at high intensity in flight; it enters after
    // the first bar of a layer so a mood change starts calm
    const sixteenths = cfg.drums && x > 0.75;
    if (bar > L.firstBar && (s % 2 === 0 || sixteenths)) {
      const idx = L.pattern[Math.floor(s / 2)];
      const k = s % 2 === 0 ? idx : (idx === null ? null : (idx + 2) % 5);
      if (k !== null) {
        const g = c.createGain(), o = c.createOscillator();
        o.setPeriodicWave(this.pluckWave);
        // the octave lift only where the top of the chord stays under D6
        o.frequency.value = hz(chord.arp[k] + (chord.arp[4] + L.lift <= 86 ? L.lift : 0));
        const vel = (s % 4 === 0 ? 1 : 0.78) * (0.88 + 0.24 * r()) * (s % 2 ? 0.6 : 1);
        this._voice(L, [o], g, L.arpBus, t, envelope(g, t, 0.006, cfg.arpPeak * vel, cfg.arpDecay));
      }
    }

    if (!cfg.drums) return;

    // kick on 1 and 3 (and 2 and 4 at high intensity), an extra push on
    // the "and" of 3 every fourth bar
    const kick = s === 0 || s === 8 || (x > 0.6 && (s === 4 || s === 12)) || (s === 10 && bar % 4 === 3);
    if (kick) {
      const g = c.createGain(), o = c.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      this._voice(L, [o], g, L.kickBus, t, envelope(g, t, 0.003, cfg.kickPeak * (s === 10 ? 0.7 : 1), 0.38));
      // pad pump: dip under the kick and recover
      glide(L.pump.gain, 0.62, t, 0.012);
      glide(L.pump.gain, 1, t + 0.05, 0.11);
    }
    // closed hats: off-beat 8ths, plus soft 16ths above intensity 0.4
    const hat = s % 4 === 2 || (x > 0.4 && s % 2 === 1);
    if (hat) {
      const g = c.createGain(), n = c.createBufferSource(); n.buffer = this.noise;
      const n0 = r() * 0.9;
      const g0 = (s % 4 === 2 ? 1 : 0.45) * (0.85 + 0.3 * r());
      g.gain.value = 0;
      g.connect(L.hatBus);
      const v = { kill: () => { try { n.stop(); } catch { /* not started */ } } };
      n.onended = () => { n.disconnect(); g.disconnect(); L.voices.delete(v); };
      n.connect(g);
      const stop = envelope(g, t, 0.001, cfg.hatPeak * g0, 0.045);
      n.start(t, n0); n.stop(stop);
      L.voices.add(v);
    }
    // bass: 8ths on the root, octave jumps and a fifth for movement
    if (s % 2 === 0) {
      const BASS = [0, 0, 12, 0, 0, 7, 12, 0]; // per 8th
      const BASS_B = [0, 0, 12, 0, 7, 0, 12, 7]; // every other bar (root, fifth and octave are diatonic on every chord)
      const off = (bar % 2 ? BASS_B : BASS)[s / 2];
      const g = c.createGain(), o = c.createOscillator(); o.type = "sawtooth";
      o.frequency.value = hz(chord.root + (chord.root < 36 ? 12 : 0) + off);
      this._voice(L, [o], g, L.bassBus, t, envelope(g, t, 0.008, cfg.bassPeak * (s % 4 === 0 ? 1 : 0.8), L.spStep * 1.2, L.spStep * 0.6));
    }
  }
}

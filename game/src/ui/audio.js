// ============================================================
// Procedural sound (WebAudio, no audio files). The motor hum is
// driven by the simulation: its pitch is the blade-pass frequency
// (rpm / 60 x 2 blades) and its brightness and level follow the
// throttle; the cooling fans whine at their simulated speed; wind
// grows with airspeed. Short synthesised cues mark game events.
// Browsers only allow sound after a real user gesture, so the
// context is created on the first key press or click. M mutes.
// ============================================================

const BLADES = 2;
const DUCK = 0.5; // bed level while a cue plays (-6 dB)

export class GameAudio {
  constructor(prefs) {
    this.prefs = prefs;
    this.muted = prefs?.muted?.() ?? false;
    this.ctx = null;
    this.level = 0.42;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.level;
    this.master.connect(comp);
    // Continuous sounds go through a "bed" bus that dips while a cue
    // plays (ducking), so alerts stay audible over a full-throttle motor.
    this.bed = ctx.createGain();
    this.bed.connect(this.master);

    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = () => { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.start(); return n; };

    // motor: two slightly detuned saws through a low-pass
    this.motorFilter = ctx.createBiquadFilter(); this.motorFilter.type = "lowpass"; this.motorFilter.frequency.value = 600; this.motorFilter.Q.value = 0.7;
    this.motorGain = ctx.createGain(); this.motorGain.gain.value = 0;
    this.osc1 = ctx.createOscillator(); this.osc1.type = "sawtooth"; this.osc1.frequency.value = 150;
    this.osc2 = ctx.createOscillator(); this.osc2.type = "sawtooth"; this.osc2.frequency.value = 151;
    this.osc1.connect(this.motorFilter); this.osc2.connect(this.motorFilter);
    this.motorFilter.connect(this.motorGain); this.motorGain.connect(this.bed);
    this.osc1.start(); this.osc2.start();

    // propeller wash: band-passed noise
    this.washFilter = ctx.createBiquadFilter(); this.washFilter.type = "bandpass"; this.washFilter.frequency.value = 500; this.washFilter.Q.value = 0.8;
    this.washGain = ctx.createGain(); this.washGain.gain.value = 0;
    noise().connect(this.washFilter); this.washFilter.connect(this.washGain); this.washGain.connect(this.bed);

    // wind: low-passed noise rising with speed
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = "lowpass"; this.windFilter.frequency.value = 700;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise().connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.bed);

    // cooling fans: a soft triangle whine
    this.fanOsc = ctx.createOscillator(); this.fanOsc.type = "triangle"; this.fanOsc.frequency.value = 400;
    this.fanGain = ctx.createGain(); this.fanGain.gain.value = 0;
    this.fanOsc.connect(this.fanGain); this.fanGain.connect(this.bed); this.fanOsc.start();
  }

  // Continuous sound from the live simulation state.
  update({ rpm = 0, throttle = 0, fan = 0, speed = 0, running = true, margin = Infinity }) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, k = 0.08;
    // Heat warning: under 8 °C from a limit, a short beep that repeats
    // faster as the margin shrinks (1.2 s apart at 8 °C, 0.18 s at 0 °C).
    if (running && margin < 8 && !this.muted) {
      if (this.nextBeep === undefined || t >= this.nextBeep) {
        const gap = 0.18 + (1.2 - 0.18) * Math.max(0, margin) / 8;
        this.play([[margin < 3 ? 1320 : 1040, 0, 0.07, "square"]], 0.11);
        this.nextBeep = t + gap;
      }
    } else this.nextBeep = undefined;
    const on = running && rpm > 0;
    const f = Math.max(40, (rpm / 60) * BLADES);
    this.osc1.frequency.setTargetAtTime(f, t, k);
    this.osc2.frequency.setTargetAtTime(f * 1.006, t, k);
    this.motorFilter.frequency.setTargetAtTime(350 + 2400 * throttle, t, k);
    this.motorGain.gain.setTargetAtTime(on ? 0.035 + 0.075 * throttle : 0, t, 0.12);
    this.washFilter.frequency.setTargetAtTime(250 + f * 2.2, t, k);
    this.washGain.gain.setTargetAtTime(on ? 0.05 + 0.09 * throttle : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(running ? Math.min(0.16, speed * speed * 0.0006) : 0, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(400 + speed * 60, t, 0.25);
    this.fanOsc.frequency.setTargetAtTime(300 + fan * 900, t, 0.2);
    this.fanGain.gain.setTargetAtTime(running && fan > 0 ? 0.006 + 0.012 * fan : 0, t, 0.2);
  }

  silence() { this.update({ running: false }); }

  // One-shot cue: a list of [freq, start offset, length, type]
  play(notes, vol = 0.18) {
    const c = this.ctx;
    if (!c || this.muted) return;
    const t0 = c.currentTime + 0.01;
    const dur = Math.max(...notes.map(([, at, len]) => at + len));
    this.bed.gain.cancelScheduledValues(t0);
    this.bed.gain.setTargetAtTime(DUCK, t0, 0.02);
    this.bed.gain.setTargetAtTime(1, t0 + dur * 0.8, 0.2);
    for (const [freq, at, len, type = "sine"] of notes) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = freq;
      // start silent: a GainNode defaults to 1, and if the oscillator's start
      // lands a frame before the first automation event, that frame would
      // play at full gain (a click; seen on the quiz chime's third note)
      g.gain.value = 0;
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(vol, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + at + len);
      o.connect(g); g.connect(this.master);
      o.start(t0 + at); o.stop(t0 + at + len + 0.05);
    }
  }

  // Start lights: one low beep per light (A4, with its octave for a
  // brighter, gantry-like tone), then a held tone an octave up on GO,
  // as in kart racers' start signals (same pitch three times, higher on GO).
  countdown(go) { this.play(go ? [[880, 0, 0.6], [1320, 0, 0.6]] : [[440, 0, 0.22], [880, 0, 0.12]], go ? 0.22 : 0.13); }

  handleEvent(e) {
    switch (e.type) {
      case "gate": this.play([[988, 0, 0.18], [1480, 0.07, 0.25]], 0.2); break;
      case "quiz": this.play(e.correct ? [[784, 0, 0.16], [988, 0.08, 0.16], [1319, 0.16, 0.35]] : [[180, 0, 0.32, "sawtooth"], [150, 0.12, 0.3, "sawtooth"]], e.correct ? 0.16 : 0.22); break;
      case "pickup": this.play([[1047, 0, 0.3], [1568, 0.05, 0.5]], 0.2); break;
      case "dropoff": this.play([[784, 0, 0.18], [1047, 0.1, 0.18], [1568, 0.2, 0.45]], 0.16); break;
      case "warning": this.play(e.level === "danger" ? [[1100, 0, 0.12, "square"], [1100, 0.18, 0.12, "square"], [1100, 0.36, 0.12, "square"]] : [[880, 0, 0.12, "square"], [880, 0.2, 0.12, "square"]], 0.16); break;
      case "fan-failure": this.play([[740, 0, 0.16, "square"], [554, 0.18, 0.16, "square"], [740, 0.42, 0.16, "square"], [554, 0.6, 0.16, "square"]], 0.16); break;
      case "bump": this.play([[150, 0, 0.2, "square"], [110, 0.03, 0.2, "triangle"]], 0.2); break;
      case "gate-missed": this.play([[330, 0, 0.2, "triangle"], [262, 0.15, 0.3, "triangle"]], 0.2); break;
      case "player-delivered": this.play([[523, 0, 0.2], [659, 0.12, 0.2], [784, 0.24, 0.2], [1047, 0.36, 0.6]], 0.17); break;
      // a thermal cut-out sounds the alarm; a battery cut powers down
      case "player-failed":
        if (e.failure?.component === "Battery") this.play([[440, 0, 0.3, "sawtooth"], [330, 0.25, 0.3, "sawtooth"], [220, 0.5, 0.6, "sawtooth"]], 0.16);
        else this.play([0, 1, 2, 3, 4, 5].map((i) => [i % 2 ? 660 : 880, i * 0.22, 0.2, "square"]), 0.13);
        break;
      case "player-crashed": this.play([[90, 0, 0.5, "triangle"], [55, 0.03, 0.7, "sine"], [180, 0, 0.1, "square"]], 0.24); break;
      case "charge-empty": this.play([[880, 0, 0.14, "triangle"], [587, 0.15, 0.14, "triangle"], [392, 0.3, 0.14, "triangle"], [262, 0.45, 0.4, "triangle"]], 0.2); break;
      case "rival-delivered": this.play([[660, 0, 0.18, "triangle"], [880, 0.09, 0.2, "triangle"]], 0.14); break;
      default: break;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this.prefs?.setMuted?.(this.muted);
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.level, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}

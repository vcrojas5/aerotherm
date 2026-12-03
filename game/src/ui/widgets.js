// ============================================================
// Interactive figures for Flight School. Each one draws from the
// same model functions the flight uses (see sim/lessons.js), so the
// numbers on screen match the drone. mount(host, P) -> { destroy }.
// ============================================================

import { makeParams, escContactResistance } from "../physics/params.js";
import { energyFlow, rotorAxis, escWarmup, sinkAtFanSpeed, powerCurves, payloadHover } from "../sim/lessons.js";
import { tempToCss } from "../render/thermalColor.js";
import { hoverThrottle } from "../physics/flight.js";

const C = { paper: "#eef3f6", muted: "#a5b6c6", air: "#5fd3f3", gold: "#f2c14e", violet: "#b59cff", warn: "#f98e09", danger: "#ff4d3d", ok: "#7fdc9a", line: "rgba(160,190,215,0.22)" };
const FONT = (px, w = 500) => `${w} ${px}px "Plex Cond", "IBM Plex Sans Condensed", sans-serif`;
const fx = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");

function setup(host, { height = 300, controls = "" } = {}) {
  host.innerHTML = `<canvas></canvas><div class="w-controls">${controls}</div><div class="w-read"></div>`;
  const cv = host.querySelector("canvas");
  const w = host.clientWidth || 420;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(height * dpr);
  cv.style.width = `${w}px`; cv.style.height = `${height}px`;
  const g = cv.getContext("2d");
  g.scale(dpr, dpr);
  return { cv, g, W: w, H: height, read: host.querySelector(".w-read"), q: (s) => host.querySelector(s) };
}

// requestAnimationFrame loop that stops on destroy.
function animate(fn) {
  let id = 0, last = performance.now(), alive = true;
  const loop = (now) => { if (!alive) return; fn(Math.min(0.05, (now - last) / 1000)); last = now; id = requestAnimationFrame(loop); };
  id = requestAnimationFrame(loop);
  return () => { alive = false; cancelAnimationFrame(id); };
}

function slider(label, k, min, max, step, value, unit) {
  return `<label class="slider"><span>${label}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}${unit}</output></label>`;
}
function bindSlider(host, k, unit, fmt, onChange) {
  const inp = host.querySelector(`input[data-k="${k}"]`);
  const out = inp.parentElement.querySelector("output");
  const run = () => { const v = Number(inp.value); out.textContent = `${fmt(v)}${unit}`; onChange(v); };
  inp.addEventListener("input", run);
  run();
  return inp;
}

function axes(g, x0, y0, x1, y1) {
  g.strokeStyle = C.line; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y1); g.lineTo(x1, y1); g.stroke();
}
function text(g, s, x, y, { color = C.muted, size = 12, weight = 500, align = "left", base = "alphabetic" } = {}) {
  g.font = FONT(size, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = base; g.fillText(s, x, y);
}

// ---------------------------------------------------------------- energy flow
function energyFlowWidget(host, P) {
  const ui = setup(host, { height: 250, controls: slider("Throttle", "t", 50, 100, 1, 57, " %") });
  const ref = energyFlow(P, hoverThrottle(P)); // hover, for comparison
  const draw = (t) => {
    const f = energyFlow(P, t / 100);
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const scale = (W - 140) / 415; // full published power fills the width
    const y = 36, h = 34;
    text(g, "One branch, watts", 0, 18, { color: C.paper, weight: 600, size: 13 });
    const parts = [[f.shaft, C.air, "Shaft (thrust)"], [f.motorLoss, C.warn, "Motor heat"], [f.escLoss, C.danger, "ESC heat"]];
    let x = 0;
    for (const [w, col] of parts) { g.fillStyle = col; g.fillRect(x, y, w * scale, h); x += w * scale; }
    g.strokeStyle = "rgba(160,190,215,0.35)"; g.setLineDash([4, 4]); g.strokeRect(0.5, y - 0.5, 415 * scale, h + 1); g.setLineDash([]);
    g.strokeStyle = C.paper; g.lineWidth = 1; g.strokeRect(0, y, f.branch * scale, h);
    text(g, `${fx(f.branch, 0)} W in`, f.branch * scale + 8, y + 22, { color: C.paper, size: 14, weight: 600 });
    let ly = y + h + 26;
    for (const [w, col, name] of parts) {
      g.fillStyle = col; g.fillRect(0, ly - 10, 10, 10);
      text(g, `${name}: ${fx(w, 1)} W (${fx((w / f.branch) * 100, 1)} %)`, 16, ly, { color: C.paper, size: 13 });
      ly += 20;
    }
    text(g, `Battery I²R, whole pack: ${fx(f.batteryHeat, 1)} W at ${fx(f.batteryCurrent, 1)} A`, 0, ly + 8, { color: C.violet, size: 13 });
    text(g, `${fx(f.rpm, 0)} rpm, ${fx(f.thrustN, 1)} N of thrust per rotor`, 0, ly + 28, { size: 12 });
    const pr = f.branch / ref.branch, hr = f.batteryHeat / ref.batteryHeat;
    text(g, `vs hover: power and motor/ESC heat ×${fx(pr, 2)}, battery I²R heat ×${fx(hr, 2)}`, 0, ly + 50, { size: 12, color: C.paper });
  };
  bindSlider(host, "t", " %", (v) => v, draw);
  return { destroy() {} };
}

// ---------------------------------------------------------------- venturi
// Garden-hose example: water (rho = 1000) at 2 m/s in the hose. Continuity
// gives the speed in the nozzle; Bernoulli gives the pressure drop.
function venturiWidget(host) {
  const ui = setup(host, { height: 268, controls: slider("Squeeze", "r", 1, 4, 0.1, 2.5, "×") });
  const rho = 1000, v1 = 2;
  let ratio = 2.5, parts = Array.from({ length: 70 }, (_, i) => ({ x: Math.random(), y: Math.random() - 0.5 }));
  const radius = (x) => { // pipe half-height along x in [0,1]
    const throat = 1 / Math.sqrt(ratio); // area ratio -> radius ratio (round pipe)
    const k = Math.exp(-((x - 0.5) ** 2) / 0.012);
    return 1 - (1 - throat) * k;
  };
  const draw = () => {
    const { g, W, H } = ui;
    g.clearRect(0, 0, W, H);
    const cy = 140, R = 44, x0 = 10, x1 = W - 10;
    // pipe walls
    g.strokeStyle = C.paper; g.lineWidth = 2;
    for (const s of [-1, 1]) { g.beginPath(); for (let i = 0; i <= 100; i++) { const x = i / 100; const px = x0 + x * (x1 - x0), py = cy + s * R * radius(x); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); }
    // particles
    g.fillStyle = C.air;
    for (const p of parts) { const r = radius(p.x); g.beginPath(); g.arc(x0 + p.x * (x1 - x0), cy + p.y * 2 * R * r * 0.9, 2.2, 0, Math.PI * 2); g.fill(); }
    // manometer tubes at inlet and throat
    const v2 = v1 * ratio;
    const dp = 0.5 * rho * (v2 * v2 - v1 * v1);
    const p1 = 60000; // illustrative gauge pressure in the hose, Pa
    const scale = 60 / p1;
    for (const [x, p, lab] of [[0.15, p1, "hose"], [0.5, p1 - dp, "nozzle"]]) {
      const px = x0 + x * (x1 - x0), top = cy - R * radius(x);
      const hgt = Math.max(0, p * scale);
      g.fillStyle = "rgba(95,211,243,0.35)"; g.fillRect(px - 5, top - hgt, 10, hgt);
      g.strokeStyle = C.muted; g.lineWidth = 1; g.strokeRect(px - 5, top - 64, 10, 64);
      text(g, lab, px, top - 70, { align: "center", size: 12 });
    }
    text(g, `Speed ${fx(v1)} → ${fx(v2)} m/s (area ${fx(ratio)}× smaller)`, 10, 216, { color: C.paper, size: 13, weight: 600 });
    text(g, `Pressure drop ½ρ(v₂² − v₁²) = ${fx(dp / 1000, 1)} kPa`, 10, 236, { color: C.paper, size: 13 });
    text(g, "The tubes show the static pressure at each section (water, 2 m/s in the hose).", 10, 256, { size: 12 });
  };
  bindSlider(host, "r", "×", (v) => v.toFixed(1), (v) => { ratio = v; draw(); });
  const stop = animate((dt) => {
    for (const p of parts) { const r = radius(p.x); p.x += (dt * 0.12 * (1 / (r * r))) * 1; if (p.x > 1) { p.x -= 1; p.y = Math.random() - 0.5; } }
    draw();
  });
  return { destroy: stop };
}

// ---------------------------------------------------------------- rotor
function rotorWidget(host) {
  const ui = setup(host, { height: 300, controls: slider("Payload", "m", 1.4, 4.0, 0.1, 2.0, " kg") });
  let ax = null;
  const parts = Array.from({ length: 140 }, () => ({ z: Math.random(), s: Math.random() * 2 - 1 }));
  const draw = () => {
    const { g, W, H } = ui;
    g.clearRect(0, 0, W, H);
    const left = W * 0.52, cx = left / 2, cy = 135, R = 54, zScale = R; // 1 rotor radius = R px
    const h = ax.hover;
    // stream-tube boundary from continuity: r(z) = R sqrt(vi / v(z))
    const pts = ax.points;
    g.strokeStyle = "rgba(95,211,243,0.5)"; g.lineWidth = 1.5;
    for (const sgn of [-1, 1]) {
      g.beginPath();
      let started = false;
      for (const p of pts) {
        if (p.zR > 2.5 || p.zR < -2.5) continue;
        const r = Math.min(2.4 * R, R * Math.sqrt(ax.vi / Math.max(1e-6, p.v)));
        const x = cx + sgn * r, y = cy - p.zR * zScale;
        started ? g.lineTo(x, y) : g.moveTo(x, y); started = true;
      }
      g.stroke();
    }
    // disk
    g.fillStyle = C.paper; g.fillRect(cx - R, cy - 2, 2 * R, 4);
    text(g, "rotor disk", cx + R + 6, cy + 4, { size: 12 });
    // particles coloured by pressure (blue = below ambient, red = above)
    for (const p of parts) {
      const zR = 1.6 - p.z * 4.1;
      const v = ax.vi * (1 + (-zR * ax.R) / Math.sqrt(ax.R * ax.R + (zR * ax.R) ** 2));
      const r = Math.min(2.4 * R, R * Math.sqrt(ax.vi / Math.max(1e-6, v)));
      const pr = zR > 0 ? -0.5 * ax.rho * v * v : 2 * ax.rho * ax.vi * ax.vi - 0.5 * ax.rho * v * v;
      g.fillStyle = pr < 0 ? C.air : C.warn;
      g.globalAlpha = Math.min(1, p.z * 8, (1 - p.z) * 8);
      g.beginPath(); g.arc(cx + p.s * r * 0.92, cy - zR * zScale, 2, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // pressure plot
    const px0 = left + 30, px1 = W - 8, py0 = 20, py1 = 250;
    const pMin = h.pressureAbove * 1.2, pMax = h.pressureBelow * 1.15;
    const X = (p) => px0 + ((p - pMin) / (pMax - pMin)) * (px1 - px0);
    const Y = (zR) => py0 + ((4 - zR) / 8) * (py1 - py0);
    axes(g, px0, py0, px1, py1);
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(X(0), py0); g.lineTo(X(0), py1); g.stroke();
    g.strokeStyle = C.gold; g.lineWidth = 2.5; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p.p), Y(p.zR)) : g.moveTo(X(p.p), Y(p.zR))));
    g.stroke();
    g.strokeStyle = C.paper; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(px0, Y(0)); g.lineTo(px1, Y(0)); g.stroke(); g.setLineDash([]);
    text(g, "pressure vs still air, Pa", px0, 12, { size: 12 });
    text(g, "0", X(0), py1 + 14, { size: 12, align: "center" });
    text(g, `${fx(h.pressureAbove, 0)} Pa`, X(h.pressureAbove), Y(0) - 8, { size: 12, color: C.air, align: "center" });
    text(g, `+${fx(h.pressureBelow, 0)} Pa`, X(h.pressureBelow), Y(0) + 18, { size: 12, color: C.warn, align: "center" });
    text(g, "above the disk", px1, Y(3), { size: 12, align: "right" });
    text(g, "below the disk", px1, Y(-3), { size: 12, align: "right" });
    ui.read.innerHTML = `<b>${fx(h.mass)}</b> kg drone · thrust per rotor <b>${fx(h.thrustPerRotor)}</b> N · pressure jump T/A <b>${fx(h.diskLoading, 0)}</b> Pa · air through the disk <b>${fx(h.inducedVelocity)}</b> m/s · in the wake <b>${fx(h.wakeVelocity)}</b> m/s`;
  };
  bindSlider(host, "m", " kg", (v) => v.toFixed(1), (v) => { ax = rotorAxis(makeParams({ system: { payload_mass: Math.round(v * 10) / 10 } })); draw(); });
  const stop = animate((dt) => {
    for (const p of parts) {
      const zR = 1.6 - p.z * 4.1;
      const v = ax.vi * (1 + (-zR * ax.R) / Math.sqrt(ax.R * ax.R + (zR * ax.R) ** 2));
      p.z += (dt * v) / 16;
      if (p.z > 1) { p.z -= 1; p.s = Math.random() * 2 - 1; }
    }
    draw();
  });
  return { destroy: stop };
}

// ---------------------------------------------------------------- ESC warm-up (First Law)
function warmupWidget(host, P) {
  const strategies = ["Passive", "Optimized", "Continuous"];
  const ui = setup(host, { height: 270, controls: `<div class="w-seg">${strategies.map((s) => `<button data-s="${s}">${s}</button>`).join("")}</div>${slider("Time", "t", 0, 30, 0.5, 5, " min")}` });
  const runs = Object.fromEntries(strategies.map((s) => [s, escWarmup(P, s, 1800)]));
  const Rpad = escContactResistance(P.esc);
  const qin = energyFlow(P, hoverThrottle(P)).escLoss; // ESC heat at hover (independent of temperature)
  let pick = "Optimized", tMin = 5;
  const colors = { Passive: C.danger, Optimized: C.gold, Continuous: C.air };
  const draw = () => {
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const x0 = 34, x1 = W - 8, y0 = 10, y1 = 200;
    const X = (t) => x0 + (t / 1800) * (x1 - x0), Y = (T) => y1 - ((T - 20) / 90) * (y1 - y0);
    axes(g, x0, y0, x1, y1);
    for (const T of [20, 40, 60, 80, 100]) text(g, `${T}°`, x0 - 6, Y(T) + 4, { size: 11, align: "right" });
    for (const m of [0, 10, 20, 30]) text(g, `${m} min`, X(m * 60), y1 + 14, { size: 11, align: m === 0 ? "left" : m === 30 ? "right" : "center" });
    g.strokeStyle = C.danger; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x0, Y(P.esc.temp_limit)); g.lineTo(x1, Y(P.esc.temp_limit)); g.stroke(); g.setLineDash([]);
    text(g, `ESC limit ${P.esc.temp_limit} °C`, x1, Y(P.esc.temp_limit) - 5, { size: 11, align: "right", color: C.danger });
    for (const s of strategies) {
      g.strokeStyle = colors[s]; g.lineWidth = s === pick ? 3 : 1.2; g.globalAlpha = s === pick ? 1 : 0.45;
      g.beginPath(); runs[s].forEach((r, i) => (i ? g.lineTo(X(r.t), Y(r.esc)) : g.moveTo(X(r.t), Y(r.esc)))); g.stroke();
    }
    g.globalAlpha = 1;
    const row = runs[pick].reduce((a, b) => (Math.abs(b.t - tMin * 60) < Math.abs(a.t - tMin * 60) ? b : a));
    g.strokeStyle = C.paper; g.lineWidth = 1; g.beginPath(); g.moveTo(X(row.t), y0); g.lineTo(X(row.t), y1); g.stroke();
    g.fillStyle = colors[pick]; g.beginPath(); g.arc(X(row.t), Y(row.esc), 4.5, 0, Math.PI * 2); g.fill();
    // First Law at the playhead: heat in (constant at hover) vs heat out through the pad
    const qout = (row.esc - row.sink) / Rpad;
    const rate = ((qin - qout) / (P.esc.mass * P.esc.cp)) * 60;
    ui.read.innerHTML = `${pick} at ${fx(row.t / 60, 1)} min: ESC <b>${fx(row.esc)} °C</b> · Q̇ in <b>${fx(qin, 2)}</b> W · Q̇ out to the sink <b>${fx(qout, 2)}</b> W · m·c·dT/dt → <b>${rate >= 0 ? "+" : ""}${fx(rate, 2)} °C/min</b>`;
  };
  host.querySelectorAll("[data-s]").forEach((b) => { b.style.boxShadow = `inset 0 -3px 0 ${colors[b.dataset.s]}`; });
  host.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { pick = b.dataset.s; host.querySelectorAll("[data-s]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); }));
  host.querySelector(`[data-s="${pick}"]`).setAttribute("aria-pressed", "true");
  bindSlider(host, "t", " min", (v) => v.toFixed(1), (v) => { tMin = v; draw(); });
  return { destroy() {} };
}

// ---------------------------------------------------------------- heat sink (SSSF)
function sinkWidget(host, P) {
  const ui = setup(host, { height: 250, controls: slider("Fan speed", "s", 0, 100, 5, 50, " %") });
  const Tsink = 60, Ta = P.system.ambient_temp;
  let k = null;
  const parts = Array.from({ length: 90 }, () => ({ x: Math.random(), lane: Math.floor(Math.random() * (P.heatsink.n_fins - 1)) }));
  const draw = () => {
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const x0 = 70, x1 = W - 70, y0 = 30, y1 = 170;
    const n = P.heatsink.n_fins;
    // sink body coloured at its temperature
    g.fillStyle = "rgba(185,194,204,0.08)"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = tempToCss(Tsink);
    for (let i = 0; i < n; i++) { const y = y0 + (i / (n - 1)) * (y1 - y0); g.fillRect(x0, y - 1.5, x1 - x0, 3); }
    text(g, `${n} fins at ${Tsink} °C`, (x0 + x1) / 2 + 30, y0 - 10, { align: "center", size: 12, color: C.paper });
    // fan
    g.strokeStyle = C.muted; g.strokeRect(x0 - 46, y0, 36, y1 - y0);
    text(g, "fan", x0 - 28, y1 + 16, { align: "center", size: 11 });
    // air: temperature rises along the channel, T(x) = Ts - (Ts - Tin) exp(-NTU x)
    const ntu = k.mdot > 0 ? -Math.log(1 - k.effectiveness) : 0;
    if (k.mdot > 0) {
      // air colour: cyan at the inlet temperature, orange as it nears the sink's
      const airCol = (T) => { const u = Math.max(0, Math.min(1, (T - Ta) / (Tsink - Ta))); return `rgb(${Math.round(95 + 154 * u)},${Math.round(211 - 69 * u)},${Math.round(243 - 234 * u)})`; };
      for (const p of parts) {
        const T = Tsink - (Tsink - Ta) * Math.exp(-ntu * p.x);
        const yy = y0 + ((p.lane + 0.5) / (n - 1)) * (y1 - y0);
        g.fillStyle = airCol(T); g.beginPath(); g.arc(x0 + p.x * (x1 - x0), yy, 2.6, 0, Math.PI * 2); g.fill();
      }
      text(g, `air in ${Ta} °C`, x0 - 46, y0 - 10, { size: 12, color: C.air });
      text(g, `out`, x1 + 6, (y0 + y1) / 2 - 8, { size: 12, color: airCol(k.tOut) });
      text(g, `${fx(k.tOut)} °C`, x1 + 6, (y0 + y1) / 2 + 8, { size: 12, color: airCol(k.tOut), weight: 600 });
    } else {
      text(g, "fans off: natural convection only", (x0 + x1) / 2, y1 + 16, { align: "center", size: 12, color: C.warn });
    }
    ui.read.innerHTML = k.mdot > 0
      ? `air flow <b>${fx(k.mdot * 1000, 2)}</b> g/s · channel speed <b>${fx(k.velocity, 2)}</b> m/s · Re <b>${fx(k.re, 0)}</b> (laminar) · h <b>${fx(k.h)}</b> W/m²K · ε <b>${fx(k.effectiveness, 2)}</b> · sink sheds <b>${fx(k.q, 2)} W</b> · fans use <b>${fx(k.fanPowerAll, 3)}</b> W (all four)`
      : `Natural convection only: the sink sheds <b>${fx(k.q, 2)} W</b> at ${Tsink} °C. Fans use 0 W.`;
  };
  bindSlider(host, "s", " %", (v) => v, (v) => { k = sinkAtFanSpeed(P, v / 100, Tsink); draw(); });
  const stop = animate((dt) => {
    if (k && k.mdot > 0) for (const p of parts) { p.x += dt * k.velocity * 0.35; if (p.x > 1) p.x -= 1; }
    draw();
  });
  return { destroy: stop };
}

// ---------------------------------------------------------------- fan laws
function fanLawWidget(host, P) {
  const ui = setup(host, { height: 230, controls: slider("Fan speed", "s", 0, 100, 5, 50, " %") });
  const full = (P.system.n_fans * P.fan.rated_power) / P.fan.converter_efficiency;
  const draw = (s) => {
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const x0 = 34, x1 = W - 10, y0 = 10, y1 = 170;
    axes(g, x0, y0, x1, y1);
    const X = (u) => x0 + u * (x1 - x0), Y = (u) => y1 - u * (y1 - y0);
    g.lineWidth = 2.5;
    g.strokeStyle = C.air; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1), Y(1)); g.stroke();
    g.strokeStyle = C.warn; g.beginPath(); for (let i = 0; i <= 50; i++) { const u = i / 50; i ? g.lineTo(X(u), Y(u ** 3)) : g.moveTo(X(u), Y(0)); } g.stroke();
    const u = s / 100;
    for (const [val, col] of [[u, C.air], [u ** 3, C.warn]]) { g.fillStyle = col; g.beginPath(); g.arc(X(u), Y(val), 5, 0, Math.PI * 2); g.fill(); }
    text(g, "airflow grows with speed", X(0.5), Y(0.5) - 14, { color: C.air, size: 12, align: "right" });
    text(g, "power grows with speed³", X(0.66), Y(0.18), { color: C.warn, size: 12 });
    text(g, "0", x0 - 6, y1 + 4, { size: 11, align: "right" }); text(g, "100 %", x0 - 4, y0 + 10, { size: 11, align: "right" });
    text(g, "speed →", x1, y1 + 16, { size: 11, align: "right" });
    ui.read.innerHTML = `At <b>${s} %</b> speed: <b>${s} %</b> of the airflow for <b>${fx(u ** 3 * 100, 1)} %</b> of the power, ${fx(u ** 3 * full, 3)} W for all four fans (full speed: ${fx(full, 2)} W).`;
  };
  bindSlider(host, "s", " %", (v) => v, draw);
  return { destroy() {} };
}

// ---------------------------------------------------------------- power curve
function powerCurveWidget(host, P) {
  const ui = setup(host, { height: 250, controls: slider("Forward speed", "v", 0, 16, 0.5, 12, " m/s") + slider("Climb rate", "c", 0, 4, 0.25, 0, " m/s") });
  const cur = powerCurves(P);
  let V = 12, Vc = 0;
  const draw = () => {
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const x0 = 40, x1 = W - 10, y0 = 10, y1 = 190;
    const X = (v) => x0 + (v / 16) * (x1 - x0), Y = (r) => y1 - ((r - 0.5) / 0.9) * (y1 - y0);
    axes(g, x0, y0, x1, y1);
    for (const r of [0.6, 0.8, 1.0, 1.2, 1.4]) text(g, `${Math.round(r * 100)} %`, x0 - 4, Y(r) + 4, { size: 11, align: "right" });
    for (const v of [0, 4, 8, 12, 16]) text(g, `${v}`, X(v), y1 + 14, { size: 11, align: "center" });
    text(g, "forward speed, m/s", x1, y1 + 28, { size: 11, align: "right" });
    g.strokeStyle = C.line; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x0, Y(1)); g.lineTo(x1, Y(1)); g.stroke(); g.setLineDash([]);
    text(g, "hover", x1 - 2, Y(1) - 5, { size: 11, align: "right" });
    g.strokeStyle = C.air; g.lineWidth = 2.5; g.beginPath(); cur.level.forEach((p, i) => (i ? g.lineTo(X(p.V), Y(p.ratio)) : g.moveTo(X(p.V), Y(p.ratio)))); g.stroke();
    const lv = cur.level.reduce((a, b) => (Math.abs(b.V - V) < Math.abs(a.V - V) ? b : a));
    g.fillStyle = C.air; g.beginPath(); g.arc(X(lv.V), Y(lv.ratio), 5, 0, Math.PI * 2); g.fill();
    const cl = cur.climb.reduce((a, b) => (Math.abs(b.Vc - Vc) < Math.abs(a.Vc - Vc) ? b : a));
    if (cl.Vc > 0) {
      g.fillStyle = C.warn; g.beginPath(); g.arc(X(0), Y(cl.ratio), 5, 0, Math.PI * 2); g.fill();
      text(g, `straight climb at ${fx(cl.Vc, 2)} m/s`, X(0) + 10, Y(cl.ratio) - 6, { size: 12, color: C.warn });
    }
    ui.read.innerHTML = `Level flight at <b>${fx(lv.V)}</b> m/s needs <b>${fx(lv.ratio * 100, 0)} %</b> of hover power · climbing straight up at <b>${fx(cl.Vc, 2)}</b> m/s needs <b>${fx(cl.ratio * 100, 0)} %</b> · lowest: ${fx(cur.best.ratio * 100, 0)} % at ${fx(cur.best.V)} m/s`;
  };
  bindSlider(host, "v", " m/s", (v) => v.toFixed(1), (v) => { V = v; draw(); });
  bindSlider(host, "c", " m/s", (v) => v.toFixed(2), (v) => { Vc = v; draw(); });
  return { destroy() {} };
}

// ---------------------------------------------------------------- payload
function payloadWidget(host) {
  const ui = setup(host, { height: 220, controls: slider("Payload", "m", 1.4, 4.0, 0.1, 2.0, " kg") + slider("Air", "a", 0, 50, 1, 40, " °C") });
  let m = 2, a = 40;
  const draw = () => {
    const h = payloadHover(m, a, 900);
    const { g, W } = ui;
    g.clearRect(0, 0, W, ui.H);
    const bar = (y, label, val, max, col, txt) => {
      text(g, label, 0, y + 14, { size: 12, color: C.paper });
      g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(130, y, W - 140, 20);
      const bw = Math.max(0, Math.min(1, val / max)) * (W - 140);
      g.fillStyle = col; g.fillRect(130, y, bw, 20);
      g.font = FONT(12, 600);
      const fits = g.measureText(txt).width + 12 < bw;
      text(g, txt, fits ? 136 : 130 + bw + 6, y + 15, { size: 12, color: fits ? "#0d1824" : C.paper, weight: 600 });
    };
    bar(10, "Hover throttle", h.throttle, 1, C.air, `${fx(h.throttle * 100, 0)} %`);
    bar(42, "Power per branch", h.branchPower, 415, C.paper, `${fx(h.branchPower, 0)} W`);
    bar(74, "Heat per motor", h.motorHeat, 105, C.warn, `${fx(h.motorHeat, 1)} W`);
    const lim = h.secondsToMotorLimit;
    bar(106, "Hover until 80 °C", lim ?? 900, 900, lim ? C.danger : C.ok, lim ? `${Math.floor(lim / 60)} min ${Math.round(lim % 60)} s` : "more than 15 min");
    text(g, `Total mass ${fx(h.mass, 2)} kg, hovering in place at ${a} °C with the Optimized fan controller.`, 0, 160, { size: 12 });
  };
  bindSlider(host, "m", " kg", (v) => v.toFixed(1), (v) => { m = Math.round(v * 10) / 10; draw(); });
  bindSlider(host, "a", " °C", (v) => v, (v) => { a = v; draw(); });
  return { destroy() {} };
}

const WIDGETS = {
  "energy-flow": energyFlowWidget,
  venturi: venturiWidget,
  rotor: rotorWidget,
  warmup: warmupWidget,
  sink: sinkWidget,
  "fan-law": fanLawWidget,
  "power-curve": powerCurveWidget,
  payload: payloadWidget,
};

// Where each figure's numbers come from (shown under it).
export const WIDGET_NOTES = {
  venturi: "Live figure: water in a garden hose, from continuity (A·v constant) and Bernoulli. Drag the slider.",
};
const DEFAULT_NOTE = "Live figure: move the controls. Every number comes from the same model functions that fly the drone.";
export const widgetNote = (name) => WIDGET_NOTES[name] ?? DEFAULT_NOTE;

export function mountWidget(name, host, P = makeParams()) {
  const fn = WIDGETS[name];
  if (!fn) { host.innerHTML = ""; return { destroy() {} }; }
  return fn(host, P);
}

// ============================================================
// "Did you know?" cutscene: two or three cards before a level,
// each one idea, one real number and one animated figure.
//
//   playDidYouKnow(root, mission, { onDone, force, progress })
//
// Shown the first time a level is begun (Progress.markDykSeen), then
// only when replayed with { force: true }. Player-paced: nothing
// advances on a timer (the card waits, like Dragon Quest XI with
// autoplay off), and it can be skipped at any moment (Skip, Esc).
// Next, Enter / Space / → go on; ← goes back. A click elsewhere on the
// card does nothing (selecting its text with a trackpad is a click). Figures are CSS
// animated and hold their final frame under prefers-reduced-motion.
// ============================================================

import { didYouKnow, bodyRuns, fmt } from "../sim/didyouknow.js";
import { Progress, browserStorage } from "../sim/progress.js";
import { tempToCss } from "../render/thermalColor.js";

const INPUT_GUARD_MS = 300;   // a double-click on Begin must not skip card 1

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n1 = (x) => Math.round(x * 10) / 10;

let defaultProgress = null;
const getProgress = (p) => p ?? (defaultProgress ??= new Progress(browserStorage()));

// ---------------------------------------------------------------- figures
// Every figure is an SVG drawn in a 520 x 340 box from the card's numbers.

const W = 520, H = 340;
const svg = (body, label, defs = "") =>
  `<svg class="dyk-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><defs>${defs}</defs>${body}</svg>`;
const txt = (x, y, s, cls = "", anchor = "start") => `<text x="${n1(x)}" y="${n1(y)}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`;
const TONE = { hot: "#ff6b4a", warm: "#f2a64e", air: "#5fd3f3", muted: "#8ea3b5", ok: "#7fdc9a", gold: "#f2c14e" };

// Battery -> ESC -> motor -> propeller, with each loss peeling off as heat.
function figEnergy(f) {
  const band = 150, k = band / f.branch;
  const e = Math.max(3, f.escLoss * k), mo = f.motorLoss * k;
  const y0 = 150, xL = 30, xE = 180, xM = 300, xEnd = 462;
  const ribbon = (x1, yTop, w, R, yEnd) =>
    `M${x1} ${yTop} A${R} ${R} 0 0 0 ${x1 + R} ${yTop - R} L${x1 + R} ${yEnd} L${x1 + R + w} ${yEnd} L${x1 + R + w} ${yTop - R} A${R + w} ${R + w} 0 0 1 ${x1} ${yTop + w} Z`;
  const yS = y0 + e + mo, yB = y0 + band;
  const main = `M${xL} ${y0} L${xE} ${y0} L${xE} ${y0 + e} L${xM} ${y0 + e} L${xM} ${yS} L${xEnd} ${yS} L${xEnd + 22} ${(yS + yB) / 2} L${xEnd} ${yB} L${xL} ${yB} Z`;
  const flows = [0.25, 0.5, 0.75].map((t, i) => {
    const y = yS + (yB - yS) * t;
    return `<path class="dyk-flow" style="--d:${0.9 + i * 0.15}s" d="M${xL + 8} ${y} L${xEnd + 4} ${y}"/>`;
  }).join("");
  const motorTopY = 74, escTopY = 108;
  const embers = (x, w, yTop, n, cls) => Array.from({ length: n }, (_, i) =>
    `<circle class="dyk-ember ${cls}" cx="${n1(x + (w * (i + 0.5)) / n)}" cy="${yTop + 6}" r="${cls === "big" ? 3.2 : 2.2}" style="--d:${(i * 0.37) % 1.4}s"/>`).join("");
  const xMr = xM + 30, xEr = xE + 26;
  return svg(`
    <path d="${main}" fill="url(#dyk-power)"/>
    ${flows}
    <path d="${ribbon(xE, y0, e, 26, escTopY)}" fill="url(#dyk-heat)"/>
    <path d="${ribbon(xM, y0 + e, mo, 30, motorTopY)}" fill="url(#dyk-heat)"/>
    ${embers(xEr, e, escTopY, 2, "")}${embers(xMr, mo, motorTopY, 4, "big")}
    <line x1="${xE}" y1="${y0 - 8}" x2="${xE}" y2="${yB + 8}" class="dyk-node"/>
    <line x1="${xM}" y1="${y0 - 8}" x2="${xM}" y2="${yB + 8}" class="dyk-node"/>
    ${txt(xL, y0 - 14, `${fmt.int(f.branch)} W in`, "dyk-l strong")}
    ${txt(xL, y0 - 32, "Battery, per motor", "dyk-l muted")}
    ${txt(xE, yB + 28, `ESC ${fmt.pct(f.escEff)} %`, "dyk-l", "middle")}
    ${txt(xM, yB + 28, `Motor ${fmt.pct(f.motorEff)} %`, "dyk-l", "middle")}
    ${txt(xEr + e / 2, escTopY - 28, `${fmt.w(f.escLoss)} W`, "dyk-l heat", "middle")}
    ${txt(xMr + mo / 2, motorTopY - 30, `${fmt.w(f.motorLoss)} W heat`, "dyk-l heat big", "middle")}
    ${txt(xEnd + 22, yB + 28, `${fmt.int(f.shaft)} W to the propeller`, "dyk-l strong", "end")}`,
  `Energy flow: ${fmt.int(f.branch)} W in, ${fmt.w(f.escLoss)} W ESC heat, ${fmt.w(f.motorLoss)} W motor heat, ${fmt.int(f.shaft)} W to the propeller`,
  `<linearGradient id="dyk-power" x1="0" x2="1"><stop offset="0" stop-color="#5fd3f3" stop-opacity="0.55"/><stop offset="1" stop-color="#bfefff" stop-opacity="0.8"/></linearGradient>
   <linearGradient id="dyk-heat" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f98e09"/><stop offset="0.7" stop-color="#e5482a"/><stop offset="1" stop-color="#e5482a" stop-opacity="0.15"/></linearGradient>`);
}

// Side view of a rotor: streamlines narrowing through the disk, the low
// pressure above and the high pressure below.
function figRotor(f) {
  const cx = 260, dy = 158, R = 112, wake = R / Math.SQRT2;
  const lines = [-0.92, -0.62, -0.31, 0, 0.31, 0.62, 0.92].map((s, i) =>
    `<path class="dyk-stream" style="--d:${1.1 + (i % 3) * 0.12}s" d="M${n1(cx + s * 170)} 6 C${n1(cx + s * 160)} 70 ${n1(cx + s * R)} 112 ${n1(cx + s * R * 0.97)} ${dy} S${n1(cx + s * wake)} 260 ${n1(cx + s * wake)} 334"/>`).join("");
  return svg(`
    <ellipse cx="${cx}" cy="${dy - 22}" rx="${R + 8}" ry="26" fill="url(#dyk-low)"/>
    <ellipse cx="${cx}" cy="${dy + 24}" rx="${R + 4}" ry="28" fill="url(#dyk-high)"/>
    ${lines}
    <rect x="${cx - R}" y="${dy - 3}" width="${2 * R}" height="6" rx="3" class="dyk-disk"/>
    <rect x="${cx - 13}" y="${dy - 26}" width="26" height="23" rx="4" class="dyk-hub"/>
    <rect x="${cx - 128}" y="${dy - 20}" width="${128 - 13}" height="7" rx="3" class="dyk-arm"/>
    ${txt(24, dy - 36, "Low pressure", "dyk-l cool")}
    ${txt(24, dy - 16, `−${fmt.int(Math.abs(f.above))} Pa`, "dyk-l cool big")}
    ${txt(24, dy + 34, "High pressure", "dyk-l heat")}
    ${txt(24, dy + 54, `+${fmt.int(f.below)} Pa`, "dyk-l heat big")}
    ${txt(500, dy + 5, `${fmt.one(f.vi)} m/s`, "dyk-l strong big", "end")}
    ${txt(500, dy + 23, "through the disk", "dyk-l muted", "end")}
    ${txt(500, 300, `${fmt.int(f.wake)} m/s`, "dyk-l strong big", "end")}
    ${txt(500, 318, "wash below", "dyk-l muted", "end")}`,
  `Rotor: ${fmt.int(f.above)} Pa above the disk, +${fmt.int(f.below)} Pa below, ${fmt.one(f.vi)} m/s through it, ${fmt.int(f.wake)} m/s in the wash`,
  `<radialGradient id="dyk-low"><stop offset="0" stop-color="#5fd3f3" stop-opacity="0.38"/><stop offset="1" stop-color="#5fd3f3" stop-opacity="0"/></radialGradient>
   <radialGradient id="dyk-high"><stop offset="0" stop-color="#f98e09" stop-opacity="0.42"/><stop offset="1" stop-color="#f98e09" stop-opacity="0"/></radialGradient>`);
}

// A temperature-time chart from the model's own run: a legend on top,
// the limit dashed in red, and the moment a part reaches it marked.
function figCurve(f) {
  const x0 = 54, x1 = 470, y0 = 46, y1 = 296;
  const sx = (t) => x0 + ((x1 - x0) * t) / f.xMax;
  const sy = (T) => y1 - ((y1 - y0) * (T - f.yMin)) / (f.yMax - f.yMin);
  const stepMin = f.xMax > 420 ? 2 : 1;
  let grid = "";
  for (let m = 0; m * 60 <= f.xMax + 1e-9; m += stepMin) grid += `<line x1="${n1(sx(m * 60))}" y1="${y1}" x2="${n1(sx(m * 60))}" y2="${y1 + 5}" class="dyk-axis"/>${txt(sx(m * 60), y1 + 20, `${m}`, "dyk-tick", "middle")}`;
  for (let T = Math.ceil(f.yMin / 10) * 10; T <= f.yMax; T += 10) grid += `<line x1="${x0}" y1="${n1(sy(T))}" x2="${x1}" y2="${n1(sy(T))}" class="dyk-grid"/>${txt(x0 - 8, sy(T) + 4, `${T}`, "dyk-tick", "end")}`;
  const lim = `<line x1="${x0}" y1="${n1(sy(f.limit))}" x2="${x1}" y2="${n1(sy(f.limit))}" class="dyk-limit"/>${txt(x0 + 6, sy(f.limit) - 8, f.limitLabel, "dyk-l danger")}`;
  const air = f.air != null ? `<line x1="${x0}" y1="${n1(sy(f.air))}" x2="${x1}" y2="${n1(sy(f.air))}" class="dyk-airline"/>${txt(x1, sy(f.air) - 7, `Air ${f.air} °C`, "dyk-l muted", "end")}` : "";
  let lx = x0;
  const legend = f.series.map((s) => {
    const g = `<line x1="${lx}" x2="${lx + 22}" y1="12" y2="12" stroke="${TONE[s.tone]}" stroke-width="4" stroke-linecap="round"/>${txt(lx + 30, 17, s.label, "dyk-l")}`;
    lx += 46 + s.label.length * 7.2;
    return g;
  }).join("");
  const series = f.series.map((s, i) => {
    const d = s.pts.map(([t, T], k) => `${k ? "L" : "M"}${n1(sx(t))} ${n1(sy(T))}`).join(" ");
    const [te, Te] = s.pts[s.pts.length - 1];
    const hit = Te >= f.limit - 1e-9;
    const end = `<g class="dyk-pop" style="--d:${1.3 + i * 0.25}s"><circle cx="${n1(sx(te))}" cy="${n1(sy(Te))}" r="${hit ? 6 : 5}" fill="${TONE[s.tone]}" class="dyk-dot"/>
      ${hit ? txt(sx(te), sy(f.limit) - 12, fmt.clock(te), "dyk-l strong", "middle") : ""}</g>`;
    return `<path d="${d}" pathLength="1" class="dyk-line" style="--c:${TONE[s.tone]};--d:${0.15 + i * 0.25}s"/>${end}`;
  }).join("");
  return svg(`${legend}${grid}<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" class="dyk-axis"/>${air}${lim}${series}
    ${txt(x1, y1 + 38, "minutes", "dyk-tick", "end")}${txt(x0 - 8, y0 - 12, f.unit, "dyk-tick", "end")}`,
  `Chart of temperature over time: ${f.series.map((s) => s.label).join(", ")}`);
}

// ESC -> pad -> finned sink -> air, fans blowing through the fins.
function figHeatpath(f) {
  const air = (y, i) => `<path class="dyk-air" stroke="url(#dyk-airgrad)" style="--d:${0.8 + (i % 2) * 0.2}s" d="M128 ${y} L492 ${y}"/><path d="M492 ${y - 6} L504 ${y} L492 ${y + 6}" class="dyk-airhead" fill="#f2a64e"/>`;
  const heat = Array.from({ length: 6 }, (_, i) => `<circle class="dyk-hp" cx="${232 + i * 11}" cy="70" r="3.4" style="--d:${i * 0.42}s"/>`).join("");
  const fins = Array.from({ length: 5 }, (_, i) => `<line x1="150" x2="370" y1="${128 + i * 24}" y2="${128 + i * 24}" class="dyk-finline"/>`).join("");
  return svg(`<g transform="translate(0 30)">
    <rect x="150" y="112" width="220" height="124" rx="3" fill="url(#dyk-fin)"/>${fins}
    <rect x="150" y="94" width="220" height="18" rx="2" fill="#9fb1c2"/>
    <rect x="196" y="86" width="128" height="8" rx="2" fill="#c98fa4"/>
    <rect x="200" y="50" width="120" height="36" rx="4" fill="${tempToCss(f.tEsc)}" class="dyk-chip"/>
    ${txt(260, 74, "ESC", "dyk-l chipl", "middle")}
    ${[135, 160, 185, 210].map(air).join("")}
    ${heat}
    <g class="dyk-fan" transform="translate(76 172)"><circle r="40" class="dyk-fanring"/><g class="dyk-blades">${[0, 120, 240].map((a) => `<path d="M0 0 C 10 -12 28 -12 34 -4 C 24 0 10 4 0 0" transform="rotate(${a})"/>`).join("")}</g><circle r="6" class="dyk-fanhub"/></g>
    ${txt(186, 74, `${fmt.int(f.tEsc)} °C`, "dyk-l strong", "end")}
    ${txt(332, 90, "thermal pad", "dyk-l muted")}
    ${txt(380, 114, `sink ${fmt.int(f.tSink)} °C`, "dyk-l")}
    ${txt(76, 240, `Air in ${fmt.int(f.tIn)} °C`, "dyk-l cool", "middle")}
    ${txt(76, 258, `${fmt.one(f.mdot * 1000)} g/s`, "dyk-l muted", "middle")}
    ${txt(504, 240, `Air out ${fmt.one(f.tOut)} °C`, "dyk-l heat", "end")}
    ${txt(504, 258, `carries ${fmt.one(f.q)} W`, "dyk-l muted", "end")}</g>`,
  `Heat path: ESC ${fmt.int(f.tEsc)} °C through a thermal pad to a sink at ${fmt.int(f.tSink)} °C; air in at ${fmt.int(f.tIn)} °C, out at ${fmt.one(f.tOut)} °C`,
  `<linearGradient id="dyk-airgrad" gradientUnits="userSpaceOnUse" x1="128" y1="0" x2="504" y2="0"><stop offset="0" stop-color="#7fdcf5"/><stop offset="0.3" stop-color="#7fdcf5"/><stop offset="1" stop-color="#f2a64e"/></linearGradient>
   <linearGradient id="dyk-fin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tempToCss(f.tSink)}" stop-opacity="0.9"/><stop offset="1" stop-color="#6c7f92" stop-opacity="0.75"/></linearGradient>`);
}

// y = k x^3, with the level's two operating points marked.
function figCube(f) {
  const x0 = 58, x1 = 486, y0 = 26, y1 = 290;
  const yMax = Math.max(f.k * f.xMax ** 3, ...f.points.map((p) => p.y)) * 1.08;
  const sx = (x) => x0 + ((x1 - x0) * x) / f.xMax, sy = (y) => y1 - ((y1 - y0) * y) / yMax;
  const N = 60, curve = Array.from({ length: N + 1 }, (_, i) => { const x = (f.xMax * i) / N; return `${i ? "L" : "M"}${n1(sx(x))} ${n1(sy(f.k * x ** 3))}`; }).join(" ");   // k x^3: x = fan speed fraction, or m/s for drag
  const ticks = f.xFmt === "pct" ? [0, 0.25, 0.5, 0.75, 1] : [0, 8, 16, 24];
  const tl = (x) => (f.xFmt === "pct" ? `${Math.round(x * 100)} %` : `${x}`);
  const ax = ticks.map((x) => `<line x1="${n1(sx(x))}" y1="${y1}" x2="${n1(sx(x))}" y2="${y1 + 5}" class="dyk-axis"/>${txt(sx(x), y1 + 21, tl(x), "dyk-tick", "middle")}`).join("");
  const pts = f.points.map((p, i) => {
    const X = sx(p.x), Y = sy(p.y), hi = i === f.points.length - 1;
    const lx = X - 14, anchor = "end", ly = Y - 30;   // up and left of the point: the curve is never there
    const val = `${p.y < 1 ? p.y.toFixed(2) : p.y < 10 ? p.y.toFixed(1) : Math.round(p.y)} ${f.yUnit}`;
    return `<g class="dyk-pop" style="--d:${1 + i * 0.35}s">
      <path d="M${n1(X)} ${y1} L${n1(X)} ${n1(Y)} L${x0} ${n1(Y)}" class="dyk-drop"/>
      <circle cx="${n1(X)}" cy="${n1(Y)}" r="7" fill="${hi ? TONE.hot : TONE.air}" class="dyk-dot"/>
      ${txt(lx, ly, p.label, "dyk-l strong", anchor)}
      ${txt(lx, ly + 19, p.sub ? `${val} · ${p.sub}` : val, "dyk-l muted", anchor)}</g>`;
  }).join("");
  return svg(`<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" class="dyk-axis"/><line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" class="dyk-axis"/>${ax}
    <path d="${curve}" pathLength="1" class="dyk-line" style="--c:#f2c14e;--d:0.1s"/>
    ${pts}
    ${txt(x1, y1 + 40, f.xFmt === "pct" ? f.xLabel : `${f.xLabel}, m/s`, "dyk-tick", "end")}
    ${txt(x0 + 10, y0 + 6, `${f.yLabel} grows as ${f.xFmt === "pct" ? "speed" : "v"}³`, "dyk-l gold")}`,
  `${f.yLabel} grows with the cube of ${f.xLabel.toLowerCase()}: ${f.points.map((p) => `${p.label} ${n1(p.y)} ${f.yUnit}`).join(", ")}`);
}

// Horizontal bars.
function figBars(f) {
  const n = f.rows.length, rowH = Math.min(74, 250 / n), top = 58 + (250 - rowH * n) / 2;
  const max = Math.max(...f.rows.map((r) => r.value)) * 1.05 || 1;
  const bx = 184, bw = 300;
  const rows = f.rows.map((r, i) => {
    const y = top + i * rowH, w = Math.max(r.value > 0 ? 4 : 0, (bw * r.value) / max);
    const v = `${r.value < 10 && r.value > 0 ? r.value.toFixed(1) : Math.round(r.value)} ${f.unit}`;
    const inside = w > 150 && !r.ghost;   // a dashed (ghost) bar has no fill to sit on
    return `<g>
      ${txt(bx - 14, y + rowH / 2 + 1, r.label, `dyk-l ${r.ghost ? "muted" : ""}`, "end")}
      <rect x="${bx}" y="${n1(y + rowH * 0.18)}" width="${bw}" height="${n1(rowH * 0.64)}" rx="6" class="dyk-track"/>
      ${w > 0 ? `<rect x="${bx}" y="${n1(y + rowH * 0.18)}" width="${n1(w)}" height="${n1(rowH * 0.64)}" rx="6" class="dyk-bar ${r.ghost ? "ghost" : ""}" style="--c:${TONE[r.tone]};--d:${0.15 + i * 0.18}s"/>` : ""}
      <g class="dyk-pop" style="--d:${0.6 + i * 0.18}s">${txt(inside ? bx + w - 10 : bx + w + 10, y + rowH / 2 + (r.sub ? -2 : 5), v, `dyk-l strong ${inside ? "onbar" : ""}`, inside ? "end" : "start")}
      ${r.sub ? txt(inside ? bx + w - 10 : bx + w + 10, y + rowH / 2 + 15, r.sub, `dyk-l small ${inside ? "onbar dim" : "muted"}`, inside ? "end" : "start") : ""}</g></g>`;
  }).join("");
  return svg(`${txt(W / 2, 30, f.caption, "dyk-l muted", "middle")}${rows}`,
    `${f.caption}: ${f.rows.map((r) => `${r.label} ${n1(r.value)} ${f.unit}`).join(", ")}`);
}

// The battery as a budget: drained to the hand-over charge, the reserve in red.
function figBattery(f) {
  const x0 = 40, x1 = 456, y0 = 122, y1 = 242, pad = 10;
  const ix0 = x0 + pad, iw = x1 - x0 - 2 * pad, at = (s) => ix0 + iw * s;
  const res = at(f.reserve), now = at(f.soc);
  return svg(`
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="18" class="dyk-batt"/>
    <rect x="${x1 + 4}" y="${(y0 + y1) / 2 - 24}" width="14" height="48" rx="4" class="dyk-battnub"/>
    <rect x="${ix0}" y="${y0 + pad}" width="${n1(res - ix0)}" height="${y1 - y0 - 2 * pad}" rx="9" fill="url(#dyk-hatch)"/>
    <rect x="${n1(res)}" y="${y0 + pad}" width="${n1(Math.max(0, now - res))}" height="${y1 - y0 - 2 * pad}" rx="4" class="dyk-spend" style="--from:${n1((at(1) - res) / Math.max(1, now - res))}"/>
    <line x1="${n1(res)}" y1="${y0 - 10}" x2="${n1(res)}" y2="${y1 + 10}" class="dyk-limit"/>
    ${txt(res, y1 + 32, `${fmt.pct(f.reserve)} % reserve`, "dyk-l danger", "middle")}
    <line x1="${n1(now)}" y1="${y0 - 10}" x2="${n1(now)}" y2="${y0}" class="dyk-axis"/>
    ${txt(now, y0 - 18, `${fmt.pct(f.soc)} % now`, "dyk-l strong", "middle")}
    ${txt((res + now) / 2, (y0 + y1) / 2 + 7, "To spend", "dyk-l onbar big", "middle")}
    ${txt((now + at(1)) / 2, (y0 + y1) / 2 + 6, "already flown", "dyk-l muted", "middle")}
    ${txt(x1, 70, `${fmt.int(f.wh)} Wh when full`, "dyk-l muted", "end")}
    ${txt(x0, 70, "E = P × t", "dyk-l gold big")}`,
  `Battery at ${fmt.pct(f.soc)} %, reserve at ${fmt.pct(f.reserve)} %: ${fmt.int(f.spend)} Wh to spend of ${fmt.int(f.wh)} Wh`,
  `<pattern id="dyk-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="rgba(255,77,61,0.16)"/><rect width="4" height="10" fill="rgba(255,77,61,0.45)"/></pattern>`);
}

// A drone climbing a tower to the helipad, an energy column filling beside it.
function figClimb(f) {
  const g = 300, top = 66, sy = (h) => g - ((g - top) * h) / f.height;
  const ticks = [0.25, 0.5, 0.75, 1].map((t) => { const h = Math.round(f.height * t); return `<line x1="300" x2="308" y1="${n1(sy(h))}" y2="${n1(sy(h))}" class="dyk-axis"/>${txt(294, sy(h) + 4, `${h} m`, "dyk-tick", "end")}`; }).join("");
  const windows = Array.from({ length: 9 }, (_, r) => Array.from({ length: 3 }, (_, c) => `<rect x="${336 + c * 32}" y="${n1(top + 18 + r * 24)}" width="16" height="10" rx="1" class="dyk-win"/>`).join("")).join("");
  const drone = `<g class="dyk-drone"><rect x="-16" y="-4" width="32" height="8" rx="3"/><rect x="-26" y="-9" width="16" height="3" rx="1.5" class="dyk-prop"/><rect x="10" y="-9" width="16" height="3" rx="1.5" class="dyk-prop"/><rect x="-6" y="4" width="12" height="9" rx="2" class="dyk-box"/></g>`;
  return svg(`
    <line x1="20" y1="${g}" x2="500" y2="${g}" class="dyk-axis"/>
    <rect x="324" y="${top}" width="120" height="${g - top}" class="dyk-tower"/>${windows}
    <rect x="316" y="${top - 6}" width="136" height="6" rx="2" class="dyk-roof"/>
    ${txt(384, top - 14, "H", "dyk-l gold big", "middle")}
    ${ticks}
    <line x1="214" y1="${g - 12}" x2="214" y2="${top - 18}" class="dyk-trail"/>
    <g transform="translate(214 ${g - 14})"><g class="dyk-rise" style="--rise:${-(g - top) + 4}px">${drone}</g></g>
    <rect x="70" y="${top}" width="56" height="${g - top}" rx="8" class="dyk-track"/>
    <rect x="70" y="${top}" width="56" height="${g - top}" rx="8" class="dyk-fillup"/>
    ${txt(98, top - 30, `${fmt.one(f.mgh / 1000)} kJ`, "dyk-l strong big", "middle")}
    ${txt(98, top - 12, "m·g·h", "dyk-l gold", "middle")}
    ${txt(98, g + 24, "stored at the top", "dyk-l muted", "middle")}
    ${txt(214, g + 24, `${fmt.one(f.mass)} kg`, "dyk-l", "middle")}`,
  `Climbing ${f.height} m stores ${fmt.one(f.mgh / 1000)} kJ, at ${fmt.int(f.mgv)} W while climbing`);
}

// Two thermal scales: the gap between the air and the motor's limit.
function figDeltaT(f) {
  const y0 = 46, y1 = 300, sy = (T) => y1 - ((y1 - y0) * T) / 100;
  const col = (cx, air, title, i) => {
    const gap = f.limit - air, mid = (sy(f.limit) + sy(air)) / 2;
    const arrows = Array.from({ length: 3 }, (_, k) => {
      const y = sy(f.limit) + ((sy(air) - sy(f.limit)) * (k + 1)) / 4;
      return `<path d="M${cx + 38} ${n1(y)} q 9 -6 18 0 t 18 0" class="dyk-wave" style="--d:${k * 0.3 + i * 0.15}s;stroke-width:${n1(1.5 + gap / 12)}"/>`;
    }).join("");
    return `<g>
      ${txt(cx, 30, title, "dyk-l strong", "middle")}
      <rect x="${cx - 24}" y="${y0}" width="48" height="${y1 - y0}" rx="6" fill="url(#dyk-inferno)"/>
      <line x1="${cx - 34}" x2="${cx + 34}" y1="${n1(sy(air))}" y2="${n1(sy(air))}" class="dyk-airmark"/>
      ${txt(cx - 40, sy(air) + 5, `Air ${air} °C`, "dyk-l", "end")}
      <g class="dyk-grow" style="--d:${0.2 + i * 0.35}s"><path d="M${cx + 28} ${n1(sy(f.limit))} h7 V${n1(sy(air))} h-7" class="dyk-bracket"/></g>
      ${arrows}
      <g class="dyk-pop" style="--d:${0.6 + i * 0.35}s">${txt(cx + 100, mid + 4, `${gap} °C`, `dyk-l huge ${i ? "heat" : "cool"}`)}
      ${txt(cx + 100, mid + 23, "ΔT", "dyk-l muted")}</g></g>`;
  };
  return svg(`
    ${col(96, f.airs[0], "Mild day", 0)}${col(340, f.airs[1], "Today", 1)}
    <line x1="56" x2="506" y1="${n1(sy(f.limit))}" y2="${n1(sy(f.limit))}" class="dyk-limit"/>
    ${txt(506, sy(f.limit) - 8, `Motor limit ${f.limit} °C`, "dyk-l danger", "end")}`,
  `Gap between motor limit ${f.limit} °C and the air: ${f.limit - f.airs[0]} °C on a mild day, ${f.limit - f.airs[1]} °C today`,
  `<linearGradient id="dyk-inferno" x1="0" y1="1" x2="0" y2="0">${[0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => `<stop offset="${t}" stop-color="${tempToCss(t * 100)}"/>`).join("")}</linearGradient>`);
}

// The standard sink and the biggest one, to scale, shedding heat to still air.
function figSink(f) {
  const s = 3.6; // px per mm
  const draw = (cx, d, title, tone, i) => {
    const w = 40 * s, base = 3 * s, bY = 262, left = cx - w / 2;
    const fins = Array.from({ length: d.fins }, (_, k) => {
      const x = left + ((40 - 1) * k * s) / (d.fins - 1);
      return `<rect x="${n1(x)}" y="${n1(bY - d.h * s)}" width="${n1(s)}" height="${n1(d.h * s)}" class="dyk-finbar"/>`;
    }).join("");
    const nw = Math.max(1, Math.round(d.q * 1.6));
    const waves = Array.from({ length: nw }, (_, k) => {
      const x = left + 10 + ((w - 20) * (k + 0.5)) / nw;
      return `<path d="M${n1(x)} ${n1(bY - d.h * s - 10)} q -6 -10 0 -20 t 0 -20" class="dyk-shimmer" style="--d:${(k * 0.27 + i * 0.1) % 1.2}s"/>`;
    }).join("");
    return `<g>${waves}${fins}<rect x="${n1(left)}" y="${bY}" width="${n1(w)}" height="${n1(base)}" rx="2" class="dyk-finbase"/>
      ${txt(cx, bY + base + 24, title, "dyk-l strong", "middle")}
      ${txt(cx, bY + base + 42, `${fmt.int(d.area)} cm² · ${fmt.one(d.q)} W`, `dyk-l ${tone}`, "middle")}</g>`;
  };
  return svg(`
    ${draw(140, f.small, `${f.small.fins} fins × ${fmt.int(f.small.h)} mm`, "muted", 0)}
    ${draw(380, f.big, `${f.big.fins} fins × ${fmt.int(f.big.h)} mm`, "cool", 1)}
    ${txt(260, 30, "Fans dead: heat to still air", "dyk-l muted", "middle")}`,
  `Standard sink ${fmt.int(f.small.area)} cm² sheds ${fmt.one(f.small.q)} W; big sink ${fmt.int(f.big.area)} cm² sheds ${fmt.one(f.big.q)} W`);
}

const FIGS = { energy: figEnergy, rotor: figRotor, curve: figCurve, heatpath: figHeatpath, cube: figCube, bars: figBars, battery: figBattery, climb: figClimb, deltaT: figDeltaT, sink: figSink };

export function renderFigure(fig) {
  const f = FIGS[fig?.type];
  return f ? f(fig) : "";
}

// ---------------------------------------------------------------- the cutscene

/**
 * Play a mission's "Did you know?" cards over `root` (the #screen element).
 * Calls onDone() when the player finishes or skips. Returns null and calls
 * onDone() at once when the mission has no cards or (without `force`) the
 * player has already seen them. Never throws: a content error just skips.
 */
export function playDidYouKnow(root, mission, { onDone = () => {}, force = false, progress = null, cards: given = null, finalLabel = "Continue", skippable = true } = {}) {
  // (`cards`: show these instead of the level's set, every time, unmarked: the water level's
  // slow-water card in flight; `skippable` false: no Skip, Esc closes it like the button)
  let cards = [];
  try { cards = given ?? didYouKnow(mission); } catch (err) { console.warn("did-you-know cards failed:", err); cards = []; }
  const prog = getProgress(progress);
  if (!root || !cards.length || (!given && !force && prog.dykSeen(mission.id))) { onDone(); return null; }
  if (!given) prog.markDykSeen(mission.id);

  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const prevFocus = doc.activeElement;
  const el = doc.createElement("div");
  el.className = "dyk";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-labelledby", "dyk-title");
  el.dataset.mission = mission.id;
  el.dataset.count = String(cards.length);
  el.innerHTML = `
    <div class="dyk-card">
      <div class="dyk-stage" aria-live="polite"></div>
      <footer class="dyk-foot">
        <button type="button" class="dyk-skip" data-dyk="skip"${skippable ? "" : " hidden"}>Skip <kbd>Esc</kbd></button>
        <div class="dyk-steps"${cards.length > 1 ? "" : " hidden"} role="tablist" aria-label="Cards">${cards.map((c, i) => `<button type="button" role="tab" class="dyk-step" data-i="${i}" aria-label="Card ${i + 1} of ${cards.length}"><i></i></button>`).join("")}</div>
        <button type="button" class="btn primary dyk-next" data-dyk="next"><span>Next</span> <kbd>Enter</kbd></button>
      </footer>
    </div>`;
  // the sheet underneath stays visible but out of reach while the cards are up
  const others = [...root.children].map((c) => [c, c.inert]);
  for (const [c] of others) c.inert = true;
  root.appendChild(el);

  const stage = el.querySelector(".dyk-stage");
  const nextBtn = el.querySelector(".dyk-next");
  const opened = win.performance.now();
  let i = -1, closed = false;

  const show = (k, dir = 1) => {
    if (k === i || k < 0 || k >= cards.length) return;
    i = k;
    const c = cards[i];
    el.dataset.step = String(i);
    stage.innerHTML = `
      <div class="dyk-slide ${dir < 0 ? "back" : ""}" data-key="${esc(c.key)}">
        <div class="dyk-fig">${renderFigure(c.fig)}</div>
        <div class="dyk-text">
          <div class="dyk-kicker"><span class="dyk-tag">Did you know?</span><span class="dyk-level">${esc(mission.title)}</span></div>
          <h2 id="dyk-title">${esc(c.title)}</h2>
          <p class="dyk-body">${bodyRuns(c.body).map((r) => (r.bold ? `<b>${esc(r.text)}</b>` : esc(r.text))).join("")}</p>
          <div class="dyk-stat"><b>${esc(c.stat.value)}${c.stat.unit ? `<small>${esc(c.stat.unit)}</small>` : ""}</b><span>${esc(c.stat.label)}</span></div>
        </div>
      </div>`;
    el.querySelectorAll(".dyk-step").forEach((b, j) => {
      b.classList.toggle("on", j === i); b.classList.toggle("past", j < i);
      b.setAttribute("aria-selected", String(j === i));
    });
    nextBtn.querySelector("span").textContent = i === cards.length - 1 ? finalLabel : "Next";
  };

  const finish = (how) => {
    if (closed) return;
    teardown();
    el.dataset.done = how;
    el.remove();
    if (prevFocus?.isConnected && (doc.activeElement === doc.body || !doc.activeElement)) prevFocus.focus({ preventScroll: true });
    onDone();
  };
  const ready = () => win.performance.now() - opened >= INPUT_GUARD_MS;
  const next = () => { if (!ready()) return; if (i >= cards.length - 1) finish("end"); else show(i + 1, 1); };
  const back = () => { if (ready()) show(i - 1, -1); };
  const skip = () => finish("skip");

  const onKey = (e) => {
    if (closed) return;
    if (!el.isConnected) { teardown(); return; }
    const k = e.key;
    const onButton = e.target instanceof win.HTMLButtonElement && el.contains(e.target);
    let handled = true;
    if (k === "Escape") { if (skippable) skip(); else if (ready()) finish("end"); }
    else if (k === "Tab") {
      // keep focus on the cards
      const f = [...el.querySelectorAll("button")];
      const at = f.indexOf(doc.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    } else if (k === "Enter" || k === " " || k === "Spacebar") {
      if (onButton) { e.stopImmediatePropagation(); return; }   // the button's own click does it
      if (!e.repeat) next();
    } else if (k === "ArrowRight" || k === "PageDown") { if (!e.repeat) next(); }
    else if (k === "ArrowLeft" || k === "PageUp") { if (!e.repeat) back(); }
    else handled = false;
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  const onClick = (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.dyk === "skip") return skip();
    if (b?.dataset.dyk === "next") return next();
    if (b?.classList.contains("dyk-step")) { if (ready()) show(Number(b.dataset.i), Number(b.dataset.i) < i ? -1 : 1); }
    // a click anywhere else does nothing: only Next (or the keys) go on
  };
  // If the screen underneath is replaced while the cards are up, just stop.
  const watch = new win.MutationObserver(() => { if (!el.isConnected) teardown(); });
  function teardown() {
    if (closed) return;
    closed = true;
    win.removeEventListener("keydown", onKey, true);
    el.removeEventListener("click", onClick);
    watch.disconnect();
    for (const [c, was] of others) if (c.isConnected) c.inert = was;
  }

  win.addEventListener("keydown", onKey, true);
  el.addEventListener("click", onClick);
  watch.observe(root, { childList: true });
  show(0);
  nextBtn.focus({ preventScroll: true });
  return { el, next, back, skip, get index() { return i; }, get count() { return cards.length; }, get closed() { return closed; } };
}

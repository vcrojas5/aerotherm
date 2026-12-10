// ============================================================
// The parts every results page shares: the flight levels' debrief
// (ui/screens.js results) and the Murre Sprint's (ui/murreRace.js), so the
// two water levels show the same drone card and the same temperature chart.
// ============================================================

import { fmtClock } from "./hud.js";
import { PART_COLORS } from "./partColors.js";
import { droneSvg, partsByMargin } from "./droneDiagram.js";

// Size a canvas to its on-screen box (crisp at any pixel ratio).
export function prep(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth || 420, H = cv.clientHeight || 170;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = "500 12px 'Plex Cond', sans-serif";
  return { g, W, H };
}

// Axes shared by the results charts: °C on the left, time along the bottom.
export function tempAxes(g, W, H, lo, hi, T, box, clock = fmtClock) {
  const { l, r, t, b } = box;
  const X = (x) => l + (x / T) * (W - l - r);
  const Y = (v) => H - b - ((v - lo) / (hi - lo)) * (H - t - b);
  g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#a5b6c6";
  const step = hi - lo > 60 ? 20 : 10;
  for (let v = lo; v <= hi + 1e-9; v += step) {
    g.fillText(`${v} °C`, l - 6, Y(v));
    g.strokeStyle = "rgba(160,190,215,0.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, Y(v)); g.lineTo(W - r, Y(v)); g.stroke();
  }
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText(clock(0), l, H - 3);
  g.textAlign = "right"; g.fillText(clock(T), W - r, H - 3);
  g.textAlign = "center"; g.fillText(clock(T / 2), (l + W - r) / 2, H - 3);
  g.textAlign = "left";
  return { X, Y };
}

// The water level's medium shading (the drone's history marks where it was)
const MEDIUM_FILL = { water: "rgba(63,169,245,0.16)", surface: "rgba(127,220,230,0.10)" };

// A flight's temperatures (the results page of every level)
export function drawFlightChart(cv, session) {
  const p = session.player;
  drawTempChart(cv, { history: p.history, T: Math.max(10, p.t), P: p.P, floor: Math.min(session.ambient, p.ambient), dive: session.result?.dive ?? null });
}

// The temperature chart itself, for any run with a once-a-step history of
// { t, temps[battery, ESC, motor, sink], medium?, payload? }: the flight's
// above, and the Murre Sprint's race (ui/murreRace.js), so both water
// levels show the same chart. `dive`: { seaTemp, entries, breaches } to
// shade the water and draw the sea line, or null in air. `clock` formats
// the time axis.
export function drawTempChart(cv, { history: h, T, P, floor = Infinity, dive = null, clock = fmtClock }) {
  const { g, W, H } = prep(cv);
  const seaT = dive ? dive.seaTemp : null;
  const lo = Math.floor(Math.min(...h.map((x) => Math.min(...x.temps.slice(0, dive ? 4 : 3))), floor, seaT ?? Infinity) / 10) * 10;
  const hi = 100;
  const box = { l: 46, r: 62, t: dive ? 18 : 8, b: 20 };
  // the water level: where the drone was, shaded behind everything (air left clear)
  if (dive) {
    const X0 = (t) => box.l + (t / T) * (W - box.l - box.r);
    // one rectangle per stretch in the same medium (edges halfway between samples)
    for (let k = 0; k < h.length;) {
      let j = k;
      while (j + 1 < h.length && h[j + 1].medium === h[k].medium) j++;
      const fill = MEDIUM_FILL[h[k].medium];
      if (fill) {
        const t0 = k ? (h[k - 1].t + h[k].t) / 2 : 0, t1 = j < h.length - 1 ? (h[j].t + h[j + 1].t) / 2 : T;
        g.fillStyle = fill; g.fillRect(Math.round(X0(t0)), box.t, Math.round(X0(t1)) - Math.round(X0(t0)), H - box.t - box.b);
      }
      k = j + 1;
    }
  }
  const { X, Y } = tempAxes(g, W, H, lo, hi, T, box, clock);
  // a dashed event line; its label above the plot unless it would overlap the last one
  const marks = [];
  const vmark = (t, label, color) => {
    const px = X(t);
    g.strokeStyle = color; g.globalAlpha = 0.75; g.setLineDash([3, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, box.t - 2); g.lineTo(px, H - box.b); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    const w = g.measureText(label).width;
    if (marks.some((m) => Math.abs(m - px) < w / 2 + 22)) return;
    marks.push(px);
    g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(label, Math.max(box.l + w / 2, px), box.t - 5); g.textAlign = "left";
  };
  // payload changes (pickups / drops / lab; the water level's pod) as faint markers
  let lastLoad = h[0]?.payload, lastLabelX = -Infinity;
  for (const x of h) {
    if (x.payload === lastLoad) continue;
    const dm = x.payload - lastLoad, px = X(x.t);
    lastLoad = x.payload;
    if (dive) { vmark(x.t, "pod", "#f2c14e"); continue; }
    g.strokeStyle = "rgba(242,193,78,0.7)"; g.setLineDash([3, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, box.t + 12); g.lineTo(px, H - box.b); g.stroke(); g.setLineDash([]);
    if (px - lastLabelX > 44) { g.fillStyle = "#f2c14e"; g.textAlign = "center"; g.fillText(`${dm > 0 ? "+" : "−"}${Math.abs(dm).toFixed(1)} kg`, px, box.t + 9); g.textAlign = "left"; lastLabelX = px; }
  }
  if (dive) {
    // every entry ("dive") and exit ("breach", or "lift-off" from floating)
    for (const e of dive.entries) vmark(e.t, e.hard ? "slam" : "dive", "#5fd3f3");
    for (const b of dive.breaches) vmark(b.t, b.kind === "breach" ? "breach" : "lift-off", "#eef3f6");
    // the sea's temperature, dashed
    g.strokeStyle = "#3fa9f5"; g.globalAlpha = 0.8; g.setLineDash([2, 4]); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(box.l, Y(seaT)); g.lineTo(W - box.r, Y(seaT)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }
  const series = [[2, PART_COLORS.motor, P.motor.temp_limit, "Motor"], [1, PART_COLORS.esc, P.esc.temp_limit, "ESC"], [0, PART_COLORS.battery, P.battery.temp_limit, "Battery"]];
  if (dive) series.push([3, PART_COLORS.sink, null, "Sink"]);
  for (const [i, c, lim] of series) {
    if (lim !== null && lim <= hi) { g.strokeStyle = c; g.globalAlpha = 0.55; g.setLineDash([6, 5]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(box.l, Y(lim)); g.lineTo(W - box.r, Y(lim)); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = i === 3 ? 1.6 : 2.2;
    g.beginPath(); h.forEach((x, k) => (k ? g.lineTo(X(x.t), Y(x.temps[i])) : g.moveTo(X(x.t), Y(x.temps[i])))); g.stroke();
  }
  // End labels in the right margin, spread 14 px apart and kept inside the
  // plot (pushed down from the top, then back up from the bottom), so they
  // never overlap even when the lines end together
  const last = h[h.length - 1];
  if (last) {
    const labels = series.map(([i, c, , name]) => ({ c, name, y: Y(last.temps[i]) }));
    if (dive) labels.push({ c: "#3fa9f5", name: "Sea", y: Y(seaT) });
    labels.sort((a, b) => a.y - b.y);
    const top = box.t + 6, bottom = H - box.b - 6, gap = 14;
    for (let k = 0; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, k ? labels[k - 1].y + gap : top);
    for (let k = labels.length - 1; k >= 0; k--) labels[k].y = Math.min(labels[k].y, k < labels.length - 1 ? labels[k + 1].y - gap : bottom);
    g.textBaseline = "middle"; g.textAlign = "left";
    for (const l of labels) { g.fillStyle = l.c; g.fillText(l.name, W - box.r + 6, l.y); }
    g.textBaseline = "alphabetic";
  }
}

// ------------------------------------------------------------ the drone card
// "Your drone": the top-down diagram painted by each part's peak against
// its limit (paintPeaks), the setup as rows, and the closest call.
// rows: [[label, html], ...]; peaks: [battery, ESC, motor, sink] in °C;
// why: a line per part key (motor, esc, battery) on what drives its heat.
export function droneCardHtml({ rows, peaks, P, why = {} }) {
  const close = partsByMargin(peaks, P)[0];
  const spec = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  return `<section class="res-card res-drone" aria-label="Your drone">
    <h3>Your drone</h3>
    <div class="rd-body"><div class="rd-dia">${droneSvg()}<span>Peak vs. limit</span></div><dl class="rd-spec">${spec}</dl></div>
    <p class="rd-close">${close.margin >= 0 ? `Closest call: <b>${close.short} ${close.t.toFixed(1)} °C</b> of ${close.lim} °C <span class="muted">(${close.margin.toFixed(1)} °C to spare)</span>.` : `Over its limit: <b>${close.short} ${close.t.toFixed(1)} °C</b> of ${close.lim} °C.`} ${why[close.key] ?? ""}</p>
  </section>`;
}

// Warning colours only on a part that came near its limit; the closest one
// marked. fans: "fans-none" (sealed), "fans-dead" or "fans-off".
export function paintPeaks(root, peaks, P, fans = "fans-off") {
  const svg = root.querySelector(".res-drone .dd-svg");
  if (!svg) return;
  const cls = (k) => `.dd-${k === "esc" ? "escs" : k === "motor" ? "motors" : "battery"}`;
  const parts = partsByMargin(peaks, P);
  for (const x of parts) svg.querySelector(cls(x.key))?.style.setProperty("--c", x.margin < 5 ? "var(--danger)" : x.margin < 10 ? "var(--warn)" : "#8096ab");
  svg.querySelector(cls(parts[0].key))?.classList.add("top");
  svg.classList.add(fans);
}

// ------------------------------------------------------------ a line chart
// Lines over time, for the Murre Sprint's live chart and its drone
// comparison. series: [{ name, color, pts: [[t, v], ...], width?, dash? }];
// hlines: dashed levels [{ v, color, name? }]; ticks: the values gridded and
// labelled on the left (fmt); the time axis 0..T (clock). Each line's name
// sits at its end in the right margin, spread so none overlap.
export function drawLines(cv, { T, lo, hi, ticks, fmt, series, hlines = [], clock = (s) => `${Math.round(s)} s`, box = { l: 46, r: 92, t: 10, b: 20 }, names = true }) {
  const { g, W, H } = prep(cv);
  const X = (t) => box.l + (Math.min(t, T) / T) * (W - box.l - box.r);
  const Y = (v) => H - box.b - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - box.t - box.b);
  g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#a5b6c6";
  for (const v of ticks) {
    g.fillText(fmt(v), box.l - 6, Y(v));
    g.strokeStyle = "rgba(160,190,215,0.14)"; g.lineWidth = 1; g.beginPath(); g.moveTo(box.l, Y(v)); g.lineTo(W - box.r, Y(v)); g.stroke();
  }
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText(clock(0), box.l, H - 3);
  g.textAlign = "center"; g.fillText(clock(T / 2), (box.l + W - box.r) / 2, H - 3);
  g.textAlign = "right"; g.fillText(clock(T), W - box.r, H - 3); g.textAlign = "left";
  const labels = [];
  for (const l of hlines) {
    g.strokeStyle = l.color; g.globalAlpha = 0.6; g.setLineDash([6, 5]); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(box.l, Y(l.v)); g.lineTo(W - box.r, Y(l.v)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    if (l.name && names) labels.push({ c: l.color, name: l.name, y: Y(l.v) });
  }
  for (const s of series) {
    const pts = s.pts.filter(([t]) => t <= T + 1e-9);
    if (!pts.length) continue;
    g.strokeStyle = s.color; g.lineWidth = s.width ?? 2; g.setLineDash(s.dash ?? []);
    g.beginPath(); pts.forEach(([t, v], k) => (k ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)))); g.stroke(); g.setLineDash([]);
    if (s.name && names) labels.push({ c: s.color, name: s.name, y: Y(pts[pts.length - 1][1]) });
  }
  if (!labels.length) return;
  labels.sort((a, b) => a.y - b.y);
  const top = box.t + 6, bottom = H - box.b - 6, gap = 14;
  for (let k = 0; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, k ? labels[k - 1].y + gap : top);
  for (let k = labels.length - 1; k >= 0; k--) labels[k].y = Math.min(labels[k].y, k < labels.length - 1 ? labels[k + 1].y - gap : bottom);
  g.textBaseline = "middle";
  for (const l of labels) { g.fillStyle = l.c; g.fillText(l.name, W - box.r + 6, l.y); }
  g.textBaseline = "alphabetic";
}

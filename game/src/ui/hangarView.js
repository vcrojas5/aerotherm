// ============================================================
// Hangar (Build) view: an SVG board drawn to scale and a tray of
// real parts. Click a part then a spot, or drag it there. Logic lives
// in sim/hangar.js; this file only draws and routes input.
// ============================================================

import { buildHangar, tryPlace, stageComplete, massBudget } from "../sim/hangar.js";
import { makeParams } from "../physics/params.js";

const NS = "http://www.w3.org/2000/svg";
const S = 0.5656;                 // px per mm on the top view (motor arm 325 mm = 184 px)
const CX = 210, CY = 205;         // centre of the top view
const ARM = 130;                  // px along x and z to each motor (= 325 mm / sqrt 2)

function arc(cx, cy, r, dir) {
  // curved arrow showing spin direction (seen from above)
  const a0 = -2.3, a1 = -0.8;
  const [s0, s1] = dir === "CW" ? [a0, a1] : [a1, a0];
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(s0), [x1, y1] = p(s1);
  const sweep = dir === "CW" ? 1 : 0;
  const ah = p(s1 + (dir === "CW" ? -0.18 : 0.18));
  return `<path class="spin" d="M${x0} ${y0} A${r} ${r} 0 0 ${sweep} ${x1} ${y1}"/><path class="spin head" d="M${x1} ${y1} L${ah[0] + (dir === "CW" ? 6 : -6)} ${ah[1] - 4} M${x1} ${y1} L${ah[0] - 2} ${ah[1] + 8}"/>`;
}

function topFrame() {
  const arms = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => `<line class="arm" x1="${CX}" y1="${CY}" x2="${CX + x * ARM}" y2="${CY + z * ARM}"/>`).join("");
  return `<rect class="plate" x="${CX - 48}" y="${CY - 48}" width="96" height="96" rx="6" transform="rotate(45 ${CX} ${CY})"/>${arms}
    <text class="dir" x="${CX}" y="-24" text-anchor="middle">▲ front</text>`;
}

function pieceShape(piece, slot, P) {
  // what a placed piece looks like in its slot
  if (piece.type === "battery") return `<rect class="p-battery" x="${slot.cx - P.battery.width * 1000 * S / 2}" y="${slot.cy - P.battery.length * 1000 * S / 2}" width="${P.battery.width * 1000 * S}" height="${P.battery.length * 1000 * S}" rx="4"/><text class="lbl" x="${slot.cx}" y="${slot.cy + 4}" text-anchor="middle">6S</text>`;
  if (piece.type === "motor") return `<circle class="p-motor" cx="${slot.cx}" cy="${slot.cy}" r="${(P.motor.diameter * 1000 * S) / 2}"/>`;
  if (piece.type === "pod") return `<rect class="p-pod" x="${slot.cx - 34}" y="${slot.cy - 18}" width="68" height="36" rx="4"/>`;
  if (piece.type === "prop") return `<circle class="p-disc" cx="${slot.cx}" cy="${slot.cy}" r="${(P.system.propeller_diameter * 1000 * S) / 2}"/><line class="p-blade" x1="${slot.cx - 100}" y1="${slot.cy}" x2="${slot.cx + 100}" y2="${slot.cy}" transform="rotate(${piece.dir === "CW" ? 25 : -25} ${slot.cx} ${slot.cy})"/>${arc(slot.cx, slot.cy, 30, piece.dir)}`;
  const box = (cls, label) => `<rect class="${cls}" x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" rx="2"/><text class="lbl" x="${slot.x + slot.w / 2}" y="${slot.y + slot.h / 2 + 4}" text-anchor="middle">${label}</text>`;
  if (piece.type === "esc") return box("p-esc", "ESC");
  if (piece.type === "pad") return box("p-pad", "");
  if (piece.type === "sink") {
    let fins = "";
    // side view along the channels: fins appear as a solid block above the base
    fins = `<rect class="p-sink" x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h - 10}" opacity="0.55"/>`;
    for (let i = 1; i < 6; i++) fins += `<line x1="${slot.x}" x2="${slot.x + slot.w}" y1="${slot.y + i * (slot.h - 10) / 6}" y2="${slot.y + i * (slot.h - 10) / 6}" stroke="#0d1824" stroke-opacity="0.25"/>`;
    return `<rect class="p-sink" x="${slot.x}" y="${slot.y + slot.h - 10}" width="${slot.w}" height="10"/>${fins}<text class="lbl" x="${slot.x + slot.w / 2}" y="${slot.y + 16}" text-anchor="middle" style="fill:#0d1824">heat sink, ${P.heatsink.n_fins} fins</text>`;
  }
  if (piece.type === "fan") return `<rect class="p-fan" x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" rx="3"/><circle class="p-fanhub" cx="${slot.x + slot.w / 2}" cy="${slot.y + slot.h / 2}" r="${Math.min(slot.w, slot.h) / 3}"/><text class="lbl" x="${slot.x + slot.w / 2}" y="${slot.y - 6}" text-anchor="middle">fan</text>`;
  if (piece.type === "spare") return box("p-spare", "motor fan");
  return "";
}

// Slot geometry for each stage (px on the SVG board)
function layout(stage) {
  const corner = { fl: [-1, -1], fr: [1, -1], rl: [-1, 1], rr: [1, 1] };
  const out = {};
  for (const slot of stage.slots) {
    if (stage.view === "top") {
      if (slot.id === "battery") out[slot.id] = { cx: CX, cy: CY, shape: "rect", w: 44, h: 104 };
      else if (slot.id === "pod") out[slot.id] = { cx: CX, cy: 395, shape: "rect", w: 76, h: 44 };
      else { const [x, z] = corner[slot.id.split("-")[1]]; out[slot.id] = { cx: CX + x * ARM, cy: CY + z * ARM, shape: "circle", r: slot.accepts === "prop" ? 60 : 22 }; }
    } else {
      const base = 340, armX0 = 40, armX1 = 390;
      const map = {
        esc: { x: 140, y: base - 24, w: 160, h: 22 },
        pad: { x: 140, y: base - 40, w: 160, h: 14 },
        sink: { x: 140, y: base - 140, w: 160, h: 98 },
        fan: { x: 78, y: base - 140, w: 58, h: 98 },
        bin: { x: 296, y: 34, w: 116, h: 62 },
      };
      out[slot.id] = { ...map[slot.id], cx: map[slot.id].x + map[slot.id].w / 2, cy: map[slot.id].y + map[slot.id].h / 2, shape: "box", armX0, armX1, base };
    }
  }
  return out;
}

export function mountHangar(host, { onFinish, onExit }) {
  const P = makeParams();
  const stages = buildHangar(P);
  let si = 0, placed = {}, selected = null, mistakes = 0, finished = false;

  function render() {
    const st = stages[si];
    const geo = layout(st);
    const used = new Set(Object.values(placed));
    const pieces = st.pieces.filter((p) => !used.has(p.id));
    const slotSvg = st.slots.map((slot) => {
      const g = geo[slot.id];
      const filled = placed[slot.id] ? st.pieces.find((p) => p.id === placed[slot.id]) : null;
      let target;
      if (g.shape === "circle") target = `<circle class="slot-shape" cx="${g.cx}" cy="${g.cy}" r="${g.r}"/>`;
      else if (g.shape === "rect") target = `<rect class="slot-shape" x="${g.cx - g.w / 2}" y="${g.cy - g.h / 2}" width="${g.w}" height="${g.h}" rx="5"/>`;
      else target = `<rect class="slot-shape" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="3"/>`;
      const spin = slot.dir && !filled ? `<g class="spin-${slot.dir}">${arc(g.cx, g.cy, 44, slot.dir)}</g><text class="lbl dirlbl" x="${g.cx}" y="${g.cy + 62}" text-anchor="middle">${slot.dir === "CW" ? "clockwise" : "counter-clockwise"}</text>` : "";
      const side = { esc: "on the arm", pad: "on the ESC", sink: "on the pad", fan: "channel inlet" };
      const label = slot.id === "pod" ? `<text class="lbl" x="${g.cx}" y="${g.cy + 36}" text-anchor="middle">belly mount (underneath)</text>`
        : slot.id === "bin" ? `<text class="lbl" x="${g.cx}" y="${g.y - 6}" text-anchor="middle">not used on this drone</text>`
          : side[slot.id] && !filled ? (slot.id === "fan" ? `<text class="lbl" x="${g.cx}" y="${g.y + g.h + 16}" text-anchor="middle">${side[slot.id]}</text>` : `<text class="lbl" x="${g.x + g.w + 8}" y="${slot.id === "sink" ? g.y + 14 : g.cy + 4}">${side[slot.id]}</text>`) : "";
      return `<g class="slot ${filled ? "filled" : ""}" data-slot="${slot.id}" tabindex="${filled ? -1 : 0}" role="button" aria-label="${slot.label}${filled ? ", filled" : ""}">${target}${spin}${filled ? pieceShape(filled, g, P) : ""}${label}</g>`;
    }).join("");
    let board;
    if (st.view === "top") {
      const motorsIn = stages[0].slots.filter((s) => s.accepts === "motor");
      const prior = si === 1 ? motorsIn.map((s) => { const [x, z] = { fl: [-1, -1], fr: [1, -1], rl: [-1, 1], rr: [1, 1] }[s.id.split("-")[1]]; return `<circle class="p-motor" cx="${CX + x * ARM}" cy="${CY + z * ARM}" r="${(P.motor.diameter * 1000 * S) / 2}"/>`; }).join("")
        + `<rect class="p-battery" x="${CX - 19}" y="${CY - 50}" width="37" height="100" rx="4"/>` : "";
      board = `<svg class="board" viewBox="-30 -40 480 500" role="group" aria-label="${st.title} board">${topFrame()}${prior}${slotSvg}</svg>`;
    } else {
      const g = layout(st).esc;
      board = `<svg class="board" viewBox="0 0 420 430" role="group" aria-label="${st.title} board">
        <rect class="arm-side" x="${g.armX0}" y="${g.base}" width="${g.armX1 - g.armX0}" height="14" rx="7"/>
        <text class="lbl" x="${g.armX0}" y="${g.base + 32}">← body</text><text class="lbl" x="${g.armX1}" y="${g.base + 32}" text-anchor="end">motor →</text>
        <path class="flow" d="M40 ${g.base - 91} H400" marker-end="url(#ah)"/>
        <text class="lbl" x="40" y="420">Side view, one arm. Layers drawn thicker than real (the pad is 0.6 mm).</text>
        <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#5fd3f3"/></marker></defs>
        <text class="lbl air" x="40" y="${g.base - 152}">air from the fan →</text>
        ${slotSvg}</svg>`;
    }
    const tray = pieces.map((p) => `<button class="piece" data-piece="${p.id}" aria-pressed="${selected === p.id}"><b>${p.name}</b><span>${p.spec}</span></button>`).join("");
    const complete = stageComplete(st, placed);
    host.innerHTML = `
      <div class="hangar">
        <div class="h-side">
          <div class="h-steps">${stages.map((x, i) => `<span class="${i < si ? "done" : i === si ? "now" : ""}">${i + 1}. ${x.title}</span>`).join("")}</div>
          <h2>${st.title}</h2>
          <p>${st.intro}</p>
          <div class="tray">${tray || ""}</div>
          <div class="hint" role="status" aria-live="polite"></div>
          ${complete ? `<div class="stage-done"><p>${st.done}</p><button class="btn primary" data-a="next">${si < stages.length - 1 ? "Next stage" : "Finish the build"}</button></div>` : ""}
          <div class="actions"><button class="btn" data-a="exit">Back to menu</button><span class="muted">Wrong tries: ${mistakes}</span></div>
        </div>
        <div class="h-board">${board}</div>
      </div>`;
    bind();
    if (complete) host.querySelector('[data-a="next"]').focus({ preventScroll: true });
  }

  function hint(msg, bad = true) {
    const h = host.querySelector(".hint");
    h.textContent = msg; h.className = `hint ${bad ? "bad" : "good"}`;
  }

  function attempt(pieceId, slotId) {
    const st = stages[si];
    const piece = st.pieces.find((p) => p.id === pieceId);
    const slot = st.slots.find((s) => s.id === slotId);
    if (!piece || !slot) return;
    const res = tryPlace(st, piece, slot, placed);
    if (res.ok) {
      placed[slot.id] = piece.id;
      selected = null;
      render();
      hint(`${piece.name}: placed.`, false);
    } else {
      if (!placed[slot.id]) mistakes += 1;
      render();
      const node = host.querySelector(`[data-slot="${slotId}"]`);
      node?.classList.add("wrong");
      hint(res.hint);
    }
  }

  function bind() {
    host.querySelectorAll(".piece").forEach((b) => {
      b.addEventListener("click", () => { selected = selected === b.dataset.piece ? null : b.dataset.piece; host.querySelectorAll(".piece").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.piece === selected))); if (selected) hint("Now click the spot where it goes.", false); });
      // drag and drop (mouse, pen, touch)
      b.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const id = b.dataset.piece;
        let ghost = null;
        const sx = e.clientX, sy = e.clientY;
        const move = (ev) => {
          if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
            ghost = b.cloneNode(true); ghost.classList.add("ghost"); document.body.append(ghost);
          }
          if (ghost) { ghost.style.left = `${ev.clientX + 8}px`; ghost.style.top = `${ev.clientY + 8}px`; }
        };
        const up = (ev) => {
          window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
          if (!ghost) return;
          ghost.remove();
          const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-slot]");
          if (over) attempt(id, over.dataset.slot);
        };
        window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
      });
    });
    host.querySelectorAll("[data-slot]").forEach((g) => {
      const go = () => { if (selected) attempt(selected, g.dataset.slot); else if (!placed[g.dataset.slot]) hint("Pick a part from the tray first."); };
      g.addEventListener("click", go);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
    host.querySelector('[data-a="exit"]').addEventListener("click", onExit);
    host.querySelector('[data-a="next"]')?.addEventListener("click", () => {
      if (si < stages.length - 1) { si += 1; placed = {}; selected = null; render(); } else summary();
    });
  }

  function summary() {
    finished = true;
    const b = massBudget(P);
    const badges = onFinish(mistakes) ?? [];
    host.innerHTML = `
      <div class="hangar-done">
        <h2>Drone assembled</h2>
        <p class="lede">${mistakes === 0 ? "A perfect build: every part went in on the first try." : `Built with ${mistakes} wrong ${mistakes === 1 ? "try" : "tries"}. Each one came with the reason.`}</p>
        <h3>Mass budget (from parameters.py)</h3>
        <table class="score-table">${b.rows.map(([k, kg]) => `<tr><td>${k}</td><td>${Math.round(kg * 1000)} g</td></tr>`).join("")}
          <tr class="total"><td>Empty drone</td><td>${b.empty.toFixed(3)} kg</td></tr></table>
        <p class="muted" style="margin-top:8px">Add the payload (1.4 to 4.0 kg) and this is the mass every flight in the game lifts.</p>
        ${badges ? `<h3>Badges earned</h3><div class="badge-row">${badges}</div>` : ""}
        <div class="actions"><button class="btn primary" data-a="fly">Fly it in the Test Lab</button><button class="btn" data-a="exit">Back to menu</button></div>
      </div>`;
    host.querySelector('[data-a="exit"]').addEventListener("click", onExit);
    host.querySelector('[data-a="fly"]').addEventListener("click", () => onExit("test"));
  }

  render();
  return { get finished() { return finished; } };
}

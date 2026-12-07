// ============================================================
// Choose your drone: the water level's first screen after its cards,
// before the build (src/ui/refit3d.js). Two drones side by side, as a
// game's character select: her drone sealed for the sea with its props
// straight on the motors (the Loon Copter's way), or with a two-speed
// gearbox (TJ-FlyingFish's). Each card shows the drone turning, the same
// model numbers as bars (sim/refit.js selectFacts: top swim speed, the
// battery and a motor's heat at the same 0.8 m/s swim, the hot air's
// limit, the mass) and its one gain and one cost. Under the cards, why
// water changes the job: it takes heat off the motors better than air,
// but a swim costs more current than a hover.
//
// Keys: left / right pick, Enter builds the picked drone, Esc goes back.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeParams } from "../physics/params.js";
import { REFITS, withDrive } from "../physics/aquatic.js";
import { createDrone } from "../render/droneModel.js";
import { selectFacts, DEFAULT_REFIT } from "../sim/refit.js";
import { icon } from "./icons.js";

const ORDER = ["direct", "geared"];

// The bars: each value against the larger of the two (so the bars compare
// the drones, not an arbitrary scale); "best" marks the better one.
function stats(f) {
  const d = f.drives, s = (x) => `${Math.round(x)} s`;
  return [
    { key: "speed", label: "Top swim speed", fmt: (x) => `${x.toFixed(2)} m/s`, get: (x) => x.topSpeed, better: "high" },
    { key: "power", label: `Battery at ${f.at} m/s`, fmt: (x) => `${Math.round(x)} W`, get: (x) => x.powerW, better: "low" },
    { key: "heat", label: `A motor's heat at ${f.at} m/s`, fmt: (x) => `${Math.round(x)} W`, get: (x) => x.motorHeatW, better: "low" },
    { key: "air", label: `Hovering in ${Math.round(f.ambient)} °C air: motors to 80 °C`, fmt: s, get: (x) => x.airLimitS, better: "high" },
    { key: "mass", label: "Mass", fmt: (x) => `${x.toFixed(2)} kg`, get: (x) => x.mass, better: "low" },
  ].map((st) => {
    const vals = ORDER.map((k) => st.get(d[k])), max = Math.max(...vals);
    const best = st.better === "high" ? Math.max(...vals) : Math.min(...vals);
    return { ...st, rows: Object.fromEntries(ORDER.map((k, i) => [k, { v: vals[i], w: vals[i] / max, best: Math.abs(vals[i] - best) < 1e-9 && vals[0] !== vals[1] }])) };
  });
}

// one gain and one cost per drone, in numbers from the same facts
function tradeOffs(f) {
  const d = f.drives.direct, g = f.drives.geared;
  return {
    direct: {
      plus: `Nothing extra to carry: the lightest, and the coolest hovering in the hot air (${Math.round(d.airLimitS)} s to 80 °C).`,
      minus: `A moving prop pushes less, and the slow, heavy load costs current: ${d.currentA.toFixed(1)} A per motor at ${f.at} m/s, and ${d.topSpeed.toFixed(2)} m/s at most.`,
    },
    geared: {
      plus: `A ${g.ratio}:1 water gear lets each motor spin fast and easy: ${g.currentA.toFixed(1)} A at ${f.at} m/s, a fifth of the heat, twice the speed.`,
      minus: `${Math.round((g.mass - d.mass) * 1000)} g of gearboxes and servos, and a 5 % loss in air: motors at 80 °C in ${Math.round(g.airLimitS)} s hovering.`,
    },
  };
}

export function mountDroneSelect(root, { mission, kicker = "", skin = null, picked = null, onPick, onExit } = {}) {
  const at = Number.isFinite(mission?.ambient) ? { ambient: mission.ambient } : {};
  const f = selectFacts(at), bars = stats(f), why = tradeOffs(f);
  let sel = ORDER.includes(picked) ? picked : "direct", disposed = false;

  const wrap = document.createElement("div");
  wrap.className = "dsel";
  wrap.innerHTML = `
    <button class="icon-btn hg-back dsel-back" data-a="exit" aria-label="Back to the map" data-tip="Back">${icon("back")}</button>
    <header class="dsel-head">
      <div class="dsel-kicker">${kicker}</div>
      <h1>Choose your drone</h1>
      <p>Both are her drone sealed for the sea. They differ in how the props turn under water.</p>
    </header>
    <div class="dsel-cards" role="radiogroup" aria-label="Drone">
      ${ORDER.map((k) => { const x = f.drives[k]; return `
      <article class="dsel-card" role="radio" tabindex="-1" data-d="${k}" aria-checked="false">
        <div class="dsel-portrait"><canvas aria-label="${x.label}, turning"></canvas></div>
        <div class="dsel-name"><h2>${x.label}</h2><small>Like the ${x.source}</small></div>
        <ul class="dsel-stats">${bars.map((b) => { const r = b.rows[k]; return `
          <li class="${r.best ? "best" : ""}"><span class="dsel-l">${b.label}</span><b>${b.fmt(r.v)}</b><i><em style="width:${(r.w * 100).toFixed(1)}%"></em></i></li>`; }).join("")}
        </ul>
        <p class="dsel-plus"><span aria-label="Gain">+</span>${why[k].plus}</p>
        <p class="dsel-minus"><span aria-label="Cost">−</span>${why[k].minus}</p>
      </article>`; }).join("")}
    </div>
    <section class="dsel-why" aria-label="Why water changes the job">
      <div><b>${f.cool.ratio.toFixed(1)}×</b><span>more heat off a motor in the sea than in a hover's prop wash, through its potting</span></div>
      <div><b>${f.drives.direct.currentA.toFixed(1)} A</b><span>a motor swimming ${f.at} m/s on the same props, against ${f.hoverA.toFixed(1)} A hovering in air: the sea cools it, but it works harder</span></div>
    </section>
    <footer class="dsel-foot">
      <span class="dsel-keys">← → pick · Enter build</span>
      <button class="btn primary big" data-a="build"></button>
    </footer>`;
  root.append(wrap);
  const cards = [...wrap.querySelectorAll(".dsel-card")];
  const build = wrap.querySelector('[data-a="build"]');

  function render() {
    for (const c of cards) { const on = c.dataset.d === sel; c.classList.toggle("on", on); c.setAttribute("aria-checked", String(on)); c.tabIndex = on ? 0 : -1; }
    build.textContent = `Build the ${sel === "geared" ? "gearbox" : "same-prop"} drone`;
  }
  function pick(k) { if (ORDER.includes(k)) { sel = k; render(); } }
  function go() { if (!disposed) onPick?.(sel); }
  for (const c of cards) {
    c.addEventListener("click", () => pick(c.dataset.d));
    c.addEventListener("dblclick", () => { pick(c.dataset.d); go(); });
  }
  build.addEventListener("click", go);
  wrap.querySelector('[data-a="exit"]').addEventListener("click", () => onExit?.());
  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const i = ORDER.indexOf(sel) + (e.key === "ArrowRight" ? 1 : -1); pick(ORDER[(i + ORDER.length) % ORDER.length]); cards.find((c) => c.dataset.d === sel)?.focus({ preventScroll: true }); }
    else if (e.key === "Enter") { e.preventDefault(); go(); }
    else if (e.key === "Escape") { e.preventDefault(); onExit?.(); }
  };
  window.addEventListener("keydown", onKey);
  render();

  // ---------------------------------------------------------------- the portraits
  // one renderer a card, the flight's own drone model with its refit (the
  // gearbox drive: its units and servos), turning slowly in a sea light
  const P = makeParams();
  const views = cards.map((c) => {
    const canvas = c.querySelector("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });   // (kept, so a test can read the portrait back)
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x10324a, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.5, 3, 2); scene.add(sun);
    const refit = c.dataset.d === "geared" ? withDrive(REFITS[DEFAULT_REFIT], "geared") : REFITS[DEFAULT_REFIT];
    const model = createDrone({ color: skin?.color ?? 0xc34b30, accent: skin?.accent, params: P, pod: "parcel", refit });
    scene.add(model.group);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
    camera.position.set(0, 0.34, 1.12); camera.lookAt(0, -0.07, 0);   // the model's origin is the frame centre; gear and pod hang 0.26 m under it
    return { canvas, renderer, scene, camera, model, pmrem };
  });
  function resize() {
    for (const v of views) {
      const r = v.canvas.parentElement.getBoundingClientRect();
      v.renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
      v.camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); v.camera.updateProjectionMatrix();
    }
  }
  window.addEventListener("resize", resize);
  resize();
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0, t0 = performance.now();
  const frame = (now) => {
    if (disposed) return;
    const t = (now - t0) / 1000;
    for (const v of views) {
      const on = v.canvas.closest(".dsel-card").dataset.d === sel;
      v.model.group.rotation.y = reduce ? -0.6 : -0.6 + t * (on ? 0.5 : 0.15);
      v.renderer.render(v.scene, v.camera);
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  build.focus({ preventScroll: true });

  return {
    get picked() { return sel; },
    pick,
    build: go,
    facts: f,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", resize);
      for (const v of views) {
        v.scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose?.(); });
        v.scene.environment?.dispose(); v.pmrem.dispose(); v.renderer.dispose(); v.renderer.forceContextLoss?.();
      }
      wrap.remove();
    },
  };
}

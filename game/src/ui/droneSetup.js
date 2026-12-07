// ============================================================
// Set up your drone: the water level's screen after the drone select
// (src/ui/droneSelect.js) and before the build (src/ui/refit3d.js). The
// drone type is chosen; here the player chooses its parts, each a choice
// the validated model already has:
//   the gearbox's water ratio (the gearbox drone only: 3:1, 5:1, 8:1, W20)
//   the motors' potting (filled or plain epoxy: the seal's resistance)
//   the dry box's hull (acrylic or aluminium)
//   the fans (out, or IP68 fans kept in the box)
// Beside the choices, the model's numbers for the setup as bars (under
// water flat out; hovering in the level's hot air), a line per choice on
// what the chosen option costs and gives, and a verdict; a test flight
// (sim/trial.js: the level flown by the keyboard pilot with this setup)
// then gives the real outcome. Every figure is sim/refit.js
// diveSetupView's, held to the Python model in test/setupParity.test.js.
//
// A clearly named button goes back to the drone type selection; the
// primary one builds the drone as set up.
// Keys: Enter builds, Esc goes back.
// ============================================================

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeParams } from "../physics/params.js";
import { createDrone } from "../render/droneModel.js";
import {
  diveSetupView, refitPreset, kitOf, kitParts, GEAR_OPTIONS, DEFAULT_GEAR, DEFAULT_REFIT, ALL_KITS, DRIVE_LABEL, DRIVE_SOURCE,
} from "../sim/refit.js";
import { cachedTrial, peekTrial, diveTrialLine } from "../sim/trial.js";
import { icon } from "./icons.js";

const PLAY = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>`;
const NAME = { direct: "same-prop drone", geared: "gearbox drone", coaxial: "eight-rotor drone" };
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// The choices, in the order shown. `only`: the drone types that have it.
const KNOBS = [
  { id: "gear", label: "Water gear", only: ["geared"], options: GEAR_OPTIONS.map((g) => ({ v: g, label: `${g}:1` })) },
  { id: "potting", label: "Motor potting", options: [{ v: "filled", label: "Filled epoxy" }, { v: "unfilled", label: "Plain epoxy" }] },
  { id: "hull", label: "Dry box hull", options: [{ v: "acrylic", label: "Acrylic" }, { v: "aluminium", label: "Aluminium" }] },
  { id: "fans", label: "Fans", options: [{ v: false, label: "Taken out" }, { v: true, label: "IP68 fans kept" }] },
];

// a number and its unit stay on one line
const tidy = (t) => t.replace(/(\d) (°C|K\/W|W\/K|m\/s|W\b|s\b|g\b|A\b|m\b|%)/g, "$1\u00a0$2");

export function mountDroneSetup(root, { mission, kicker = "", drive = "direct", kit: kit0 = DEFAULT_REFIT, gear: gear0 = null, skin = null, onBack, onBuild } = {}) {
  const at = Number.isFinite(mission?.ambient) ? { ambient: mission.ambient } : {};
  const parts0 = kitParts(ALL_KITS.includes(kit0) ? kit0 : DEFAULT_REFIT);
  const setup = { gear: drive === "geared" ? (GEAR_OPTIONS.includes(gear0) ? gear0 : DEFAULT_GEAR) : null, ...parts0 };
  const knobs = KNOBS.filter((k) => !k.only || k.only.includes(drive));
  let disposed = false, flying = false;
  const kit = () => kitOf(setup);
  const config = () => ({ drive, gear: setup.gear, kit: kit() });
  const trial = () => peekTrial(mission, mission.defaultStrategy, null, kit(), drive, setup.gear);

  const wrap = document.createElement("div");
  wrap.className = "dsel dset";
  wrap.innerHTML = `
    <header class="dsel-head">
      <div class="dsel-kicker">${kicker}</div>
      <h1>Set up the ${NAME[drive]}</h1>
      <p>Choose its parts. Every number is the model's, for this level's ${Math.round(diveSetupView(config(), at).sheet.seaC)} °C sea and ${Math.round(diveSetupView(config(), at).sheet.ambient)} °C air.</p>
    </header>
    <div class="dset-grid">
      <article class="dsel-card on dset-drone">
        <div class="dsel-portrait dset-portrait"><canvas aria-label="${DRIVE_LABEL[drive]}, turning"></canvas></div>
        <div class="dsel-name"><h2>${DRIVE_LABEL[drive]}</h2><small>Like the ${DRIVE_SOURCE[drive]}</small></div>
        <div class="dset-knobs"></div>
      </article>
      <article class="dsel-card dset-sheet">
        <h3>Under water, flat out</h3>
        <ul class="dsel-stats msr-stats" data-g="water"></ul>
        <h3 data-h="air"></h3>
        <ul class="dsel-stats msr-stats" data-g="air"></ul>
        <p class="msr-verdict" data-h="verdict"></p>
      </article>
      <article class="dsel-card dset-test">
        <h3>Test flight</h3>
        <p class="dset-test-note">The autopilot flies the whole level with this setup.</p>
        <button class="btn" data-a="test">${PLAY}<span>Fly test flight</span></button>
        <div class="dset-result" data-h="result" role="status"></div>
      </article>
    </div>
    <footer class="dsel-foot dset-foot">
      <button class="btn big dset-backbtn" data-a="back">${icon("back")}<span>Back to drone type selection</span></button>
      <button class="btn primary big" data-a="build">Build this drone</button>
    </footer>`;
  root.append(wrap);
  const $ = (q) => wrap.querySelector(q);
  const knobHost = $(".dset-knobs"), testBtn = $('[data-a="test"]'), result = $('[data-h="result"]');

  const bars = (rows) => rows.map((r) => `
    <li class="${r.bad ? "bad" : r.good ? "best" : ""}" data-k="${r.k}"><span class="dsel-l">${r.label}</span><b>${r.v}</b><i><em style="width:${(Math.min(1, Math.max(0, r.w)) * 100).toFixed(1)}%"></em>${r.mark != null ? `<s style="left:${(r.mark * 100).toFixed(1)}%"></s>` : ""}</i></li>`).join("");

  function renderResult() {
    const r = trial();
    testBtn.disabled = flying;
    testBtn.querySelector("span").textContent = flying ? "Flying…" : r ? "Fly it again" : "Fly test flight";
    testBtn.hidden = !!r && !flying;
    if (flying) { result.className = "dset-result"; result.innerHTML = ""; return; }
    if (!r) { result.className = "dset-result"; result.innerHTML = ""; return; }
    const l = diveTrialLine(r);
    result.className = `dset-result ${l.ok ? "ok" : "warn"}`;
    result.innerHTML = `<b>${tidy(l.head)}</b><span>${tidy(l.sub)}</span>`;
  }
  function render() {
    const v = diveSetupView(config(), at);
    knobHost.innerHTML = knobs.map((k) => `
      <div class="dset-knob" data-knob="${k.id}">
        <span>${k.label}</span>
        <div class="msr-seg" role="radiogroup" aria-label="${k.label}">${k.options.map((o) => `<button role="radio" aria-checked="${setup[k.id] === o.v}" data-v="${o.v}">${o.label}</button>`).join("")}</div>
        <p>${tidy(v.lines[k.id])}</p>
      </div>`).join("");
    $('[data-g="water"]').innerHTML = bars(v.water);
    $('[data-h="air"]').textContent = `Hovering in the ${Math.round(v.sheet.ambient)} °C air`;
    $('[data-g="air"]').innerHTML = bars(v.air);
    const verdict = $('[data-h="verdict"]');
    verdict.textContent = tidy(v.verdict.text);
    verdict.classList.toggle("warn", v.verdict.warn);
    renderResult();
  }
  function set(id, value) {
    const k = knobs.find((x) => x.id === id), o = k?.options.find((x) => String(x.v) === String(value));
    if (!o || setup[id] === o.v) return;
    setup[id] = o.v;
    render();
    if (id !== "gear") rebuildModel();
  }
  knobHost.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]"); if (!b) return;
    const id = b.closest("[data-knob]").dataset.knob;
    set(id, b.dataset.v);
    knobHost.querySelector(`[data-knob="${id}"] button[aria-checked="true"]`)?.focus({ preventScroll: true });
  });
  function fly() {
    if (flying || disposed) return;
    flying = true; renderResult();
    const c = config();
    // (a frame for the button to say "Flying…": the flight itself takes about a second)
    setTimeout(() => {
      if (disposed) return;
      cachedTrial(mission, { strategy: mission.defaultStrategy, refit: c.kit, drive: c.drive, gear: c.gear });
      flying = false; renderResult();
    }, 40);
  }
  testBtn.addEventListener("click", fly);
  const back = () => { if (!disposed) onBack?.({ kit: kit(), gear: setup.gear }); };
  const build = () => { if (!disposed) onBuild?.({ kit: kit(), gear: setup.gear }); };
  $('[data-a="back"]').addEventListener("click", back);
  $('[data-a="build"]').addEventListener("click", build);
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); back(); }
    else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); build(); }
  };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- the portrait
  // the flight's own drone model with this setup's refit (hull material,
  // IP68 fans, potting, the drive's units), turning slowly in a sea light
  const P = makeParams();
  const canvas = $("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x10324a, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.5, 3, 2); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  camera.position.set(0, 0.34, 1.12); camera.lookAt(0, -0.07, 0);
  let model = null;
  const disposeModel = () => { if (!model) return; scene.remove(model.group); model.group.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose?.(); }); model = null; };
  function rebuildModel() {
    const yaw = model?.group.rotation.y ?? -0.6;
    disposeModel();
    model = createDrone({ color: skin?.color ?? 0xc34b30, accent: skin?.accent, params: P, pod: "parcel", refit: refitPreset(kit(), drive, setup.gear) });
    model.group.rotation.y = yaw;
    scene.add(model.group);
  }
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0, last = performance.now();
  const frame = (now) => {
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (model) {
      if (!reduce) model.group.rotation.y += dt * 0.4;
      if (drive === "geared") model.setSwivel?.(reduce ? 0.35 : 0.45 * Math.sin(now / 1000 * 0.9));
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };

  render();
  rebuildModel();
  resize();
  raf = requestAnimationFrame(frame);
  $('[data-a="build"]').focus({ preventScroll: true });

  return {
    get setup() { return { drive, gear: setup.gear, kit: kit(), ...kitParts(kit()) }; },
    get view() { return diveSetupView(config(), at); },
    get trial() { return trial(); },
    set,
    fly,
    build,
    back,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", resize);
      disposeModel();
      scene.environment?.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

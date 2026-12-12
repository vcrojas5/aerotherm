// ============================================================
// 3D hangar: build the drone by dragging real parts onto the frame.
// Every part is modelled to the dimensions the physics uses (same
// numbers as src/render/droneModel.js). The build order and the facts
// come from src/sim/assembly.js. Drag a part from the bench onto the
// drone; the spots it can go glow while you hold it. Drag empty space
// to turn the drone.
// ============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeParams } from "../physics/params.js";
import { buildSteps, buildSheet, fits, autoFill, CORNERS } from "../sim/assembly.js";
import { massBudget } from "../sim/hangar.js";
import { PART_COLORS } from "./partColors.js";
import { icon } from "./icons.js";
import {
  layout, boxSide, GROUND_CLEARANCE, ESC_Z, frameGeometries, motorGeometry, propGeometry, propDiscGeometry, sinkGeometry,
  fanFrameGeometry, fanRotorGeometry, createCanopy, payloadGeometry, MATERIALS, THERMAL_LOOK,
} from "../render/droneParts.js";

const PAYLOAD = 2.0;
const SNAP = 0.1;           // m: how close a held part must be to a spot to snap
// direction colours, not temperature: white clockwise, violet counter-clockwise
const HEAT_ICON = icon("flame");
const HEAT_IDEA = {
  motor: "A quarter of the motor’s electrical input becomes heat. Watch motor temperature when you climb.",
  prop: "Air pushed down by the propellers carries heat away from the motors.",
  battery: "Battery heat grows with current squared. Double the current and resistive heating quadruples.",
  esc: "Even a small power loss can heat a tiny speed controller quickly. Give that heat a path out.",
  sink: "Heat travels from the controller through the pad and fins to the air. The pad resists that flow.",
  fan: "Half speed uses one-eighth the fan power. Turn the fans up when the speed controllers need cooling.",
  pod: "A heavier payload needs more thrust to hover. The motors draw more power and release more heat.",
};
const KEY_STAT = { motor: 1, prop: 1, battery: 1, esc: 0, sink: 1, fan: 0, pod: 2 };
const CW_COL = 0xeef3f6, CCW_COL = 0xb59cff;

const mat = {
  carbon: () => new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.55, metalness: 0.3 }),
  metal: (c = 0x9aa3ad) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.85 }),
  plastic: (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 }),
  look: (l) => new THREE.MeshStandardMaterial({ color: l.color, roughness: l.roughness, metalness: l.metalness, vertexColors: true }),
};

// ---------------------------------------------------------------- part models
function partModel(type, P, dir) {
  const g = new THREE.Group();
  if (type === "motor") {
    // same MN4014 model as in flight (src/render/droneParts.js)
    g.add(new THREE.Mesh(motorGeometry(P), mat.look(THERMAL_LOOK.motor)));
  } else if (type === "prop") {
    const k = dir === "CW" ? -1 : 1;
    const blades = new THREE.Mesh(propGeometry(P, k), MATERIALS.prop());
    g.add(blades);
    // colour-coded cap, matching the arrow over the motor it belongs on
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 20), mat.plastic(dir === "CW" ? CW_COL : CCW_COL));
    hub.position.y = 0.007;
    g.add(hub);
    // motion-blur disc, shown once the finished drone spins up
    const disc = new THREE.Mesh(propDiscGeometry(P), MATERIALS.disc());
    disc.position.y = 0.002; disc.visible = false;
    g.add(disc);
    g.userData.blades = blades; g.userData.disc = disc;
  } else if (type === "battery") {
    const body = new THREE.Mesh(new RoundedBoxGeometry(P.battery.width, P.battery.height, P.battery.length, 3, 0.006), mat.plastic(0x2a2d33));
    const label = new THREE.Mesh(new THREE.BoxGeometry(P.battery.width * 1.01, P.battery.height * 0.45, P.battery.length * 0.7), mat.plastic(0xd8a531));
    const lead = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.03), mat.plastic(0xc0392b));
    lead.position.set(0.015, P.battery.height / 2 + 0.002, -P.battery.length / 2 + 0.02);
    g.add(body, label, lead);
  } else if (type === "esc") {
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.004, 0.05), mat.plastic(0x1f7a4d));
    for (let i = 0; i < 4; i++) {
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.003, 0.007), mat.plastic(0x111111));
      chip.position.set(i % 2 ? 0.006 : -0.006, 0.0035, i < 2 ? -0.01 : 0.01);
      g.add(chip);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 12), mat.metal(0x7a8899));
    cap.position.set(0, 0.006, 0.02);
    g.add(pcb, cap);
  } else if (type === "sink") {
    const sinkMat = mat.look(THERMAL_LOOK.sink);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.003, 0.052), mat.plastic(0xe58fb0));
    pad.position.y = -0.0015;
    g.add(pad);
    g.add(new THREE.Mesh(sinkGeometry(P), sinkMat));
  } else if (type === "fan") {
    g.add(new THREE.Mesh(fanFrameGeometry(), MATERIALS.fanFrame()));
    const rotor = new THREE.Mesh(fanRotorGeometry(), MATERIALS.fanRotor());
    rotor.position.z = -0.0035;
    g.add(rotor);
    g.userData.rotor = rotor;
  } else if (type === "pod") {
    const s = boxSide(PAYLOAD);
    const box = new THREE.Mesh(payloadGeometry("parcel"), new THREE.MeshStandardMaterial({ color: 0xc49a5e, roughness: 0.92, vertexColors: true }));
    box.scale.setScalar(s);
    g.add(box);
  }
  g.traverse((o) => { if (o.isMesh && o !== g.userData.disc) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// Where each slot sits on the drone (drone-local position + rotation)
// (the same layout as the flight model: src/render/droneParts.js)
function slotTransform(slot, P) {
  const L = layout(P);
  const local = new THREE.Object3D();
  if (slot.accepts === "battery") { local.position.set(0, L.batteryY, 0); return local; }
  if (slot.accepts === "pod") { local.position.set(0, L.podY(PAYLOAD), 0); return local; }
  const c = slot.corner, arm = Math.atan2(c.sx, c.sz);
  const along = { motor: [L.motorY, L.half], prop: [L.propY, L.half], esc: [L.escY, ESC_Z], sink: [L.sinkY, ESC_Z], fan: [L.fanY, L.fanZ] }[slot.accepts];
  local.position.set(Math.sin(arm) * along[1], along[0], Math.cos(arm) * along[1]);
  local.rotation.y = arm;
  return local;
}

// ---------------------------------------------------------------- the hangar
export function mountHangar3D(root, { onFinish, onExit, onDone, paint }) {
  const P = makeParams({ system: { payload_mass: PAYLOAD } });
  const steps = buildSteps(P);
  let si = 0, mistakes = 0, helped = 0, finished = false;
  const placed = {};             // slot id -> true

  // DOM
  const wrap = document.createElement("div");
  wrap.className = "hangar3d";
  wrap.innerHTML = `
    <canvas class="hg-canvas" aria-label="3D workshop: drag parts onto the drone"></canvas>
    <div class="hg-labels"></div>
    <button class="icon-btn hg-back" data-a="exit" aria-label="Back to start" data-tip="Back"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <aside class="hg-panel" data-native-keys aria-live="polite"></aside>
    <div class="hg-hint">Drag empty space to turn the drone.</div>`;
  root.append(wrap);
  const canvas = wrap.querySelector("canvas"), panel = wrap.querySelector(".hg-panel"), labels = wrap.querySelector(".hg-labels");

  // Three.js
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111a26);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.02, 20);
  camera.position.set(0, 1.25, 1.75);
  const look = new THREE.Vector3(0, 0.12, 0.3);
  camera.lookAt(look);

  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x2a2018, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(0.8, 1.6, 0.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 5 });
  key.shadow.bias = -0.0005;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x5fd3f3, 0.8); rim.position.set(-1.2, 0.8, -1); scene.add(rim);

  // workshop floor, stand and bench
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.MeshStandardMaterial({ color: 0x18222f, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(6, 60, 0x2b3a4d, 0x1f2b3a); grid.position.y = 0.001; scene.add(grid);
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.04, 64), new THREE.MeshStandardMaterial({ color: 0x2a3646, roughness: 0.5, metalness: 0.4 }));
  stand.position.y = 0.02; stand.receiveShadow = true; scene.add(stand);
  const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.004, 8, 96), new THREE.MeshBasicMaterial({ color: 0x5fd3f3 }));
  standRing.rotation.x = Math.PI / 2; standRing.position.y = 0.041; scene.add(standRing);
  const bench = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.05, 0.3, 3, 0.012), new THREE.MeshStandardMaterial({ color: 0x3a2f27, roughness: 0.7 }));
  bench.position.set(0, 0.1, 0.62); bench.receiveShadow = true; bench.castShadow = true; scene.add(bench);
  const BENCH_Y = 0.125;

  // the drone: bare frame first
  // the drone: bare frame first (plates, arms, landing gear), the same
  // geometry as the flight model
  const DRONE_Y = 0.04 + GROUND_CLEARANCE;   // skids on the stand
  const drone = new THREE.Group();
  drone.position.y = DRONE_Y;
  scene.add(drone);
  const frameGeo = frameGeometries(P, CORNERS);
  drone.add(new THREE.Mesh(frameGeo.carbon, MATERIALS.carbon()), new THREE.Mesh(frameGeo.hardware, MATERIALS.hardware()));
  // the painted shell drops on at the end
  const canopy = createCanopy(P, { color: 0xc34b30 });
  const lidMat = canopy.shellMat, lidFade = [canopy.shellMat, canopy.accentMat, canopy.gpsMat];
  for (const m of lidFade) m.opacity = 0;
  const lid = canopy.group;
  lid.position.y = 0.25; lid.visible = false; drone.add(lid);
  drone.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // spin arrows over each motor (shown for the propeller step)
  const arrows = CORNERS.map((c) => {
    const col = c.dir === "CW" ? CW_COL : CCW_COL;
    const g = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 6, 32, Math.PI * 1.4), new THREE.MeshBasicMaterial({ color: col }));
    arc.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.022, 12), new THREE.MeshBasicMaterial({ color: col }));
    const end = Math.PI * 1.4;
    head.position.set(Math.cos(end) * 0.05, 0, -Math.sin(end) * 0.05);
    head.rotation.set(0, 0, 0); head.rotation.z = Math.PI / 2; head.rotation.y = -end + (c.dir === "CW" ? Math.PI : 0);
    g.add(arc, head);
    if (c.dir === "CW") g.scale.x = -1;   // mirror: clockwise seen from above
    const t = slotTransform({ accepts: "prop", corner: c }, P);
    g.position.copy(t.position); g.position.y += 0.03;
    g.visible = false;
    drone.add(g);
    return g;
  });

  // snap markers (pulsing) shown while a part is held
  const markers = new Map();
  for (const st of steps) for (const sl of st.slots) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: 0x5fd3f3, transparent: true, opacity: 0.6, depthTest: false }));
    m.renderOrder = 5;
    const t = slotTransform(sl, P);
    m.position.copy(t.position); m.position.y += sl.accepts === "pod" ? 0 : 0.012;
    m.visible = false; drone.add(m); markers.set(sl.id, m);
  }

  // ---------------------------------------------------------------- bench piles
  let piles = [];          // { pile, model, left, home, scale, label }
  const benchScale = { motor: 2.2, esc: 2.2, sink: 2.0, fan: 2.2, battery: 1.3, prop: 0.95, pod: 0.9 };
  function setupBench() {
    for (const p of piles) { scene.remove(p.model); p.label.remove(); }
    piles = [];
    const st = steps[si];
    if (!st) return;
    const n = st.piles.length;
    st.piles.forEach((pile, i) => {
      const model = partModel(pile.type, P, pile.dir);
      const x = n === 1 ? 0 : (i - (n - 1) / 2) * 0.55;
      const home = new THREE.Vector3(x, BENCH_Y + (pile.type === "pod" ? 0.07 : pile.type === "battery" ? 0.04 : 0.03), 0.62);
      const scale = benchScale[pile.type] ?? 1.5;
      model.position.copy(home); model.scale.setScalar(scale);
      if (pile.type === "fan") model.rotation.y = 0.5;
      scene.add(model);
      const label = document.createElement("div");
      label.className = "hg-label";
      labels.append(label);
      piles.push({ pile, model, left: pile.n, home, scale, label, held: false });
      updateLabel(piles[piles.length - 1]);
    });
  }
  function updateLabel(p) {
    const dot = p.pile.type === "prop" ? `<i style="background:#${(p.pile.dir === "CW" ? CW_COL : CCW_COL).toString(16)}"></i>` : "";
    p.label.innerHTML = `<b>${dot}${p.pile.label}</b>${p.left > 1 ? ` ×${p.left}` : ""}<span>${p.pile.spec}</span>`;
    p.label.hidden = p.left <= 0;
  }

  // ---------------------------------------------------------------- panel
  // The panel is built to be glanced at, not read: one instruction, three
  // numbers from the model, one sentence, and a build sheet whose mass and
  // heat bars fill as parts go on. The longer physics is folded away.
  const SHEET = buildSheet(P);
  const HEAT_COL = { motor: PART_COLORS.motor, esc: PART_COLORS.esc, battery: PART_COLORS.battery };
  const HEAT_NAME = { motor: "Motors", esc: "ESCs", battery: "Battery" };
  const placedCount = (st) => st.slots.filter((sl) => placed[sl.id] === true).length;
  function sheetHtml() {
    let mass = SHEET.base, heat = 0;
    for (const st of steps) { const n = placedCount(st); mass += n * st.unitMass; heat += n * st.unitHeat; }
    const segs = steps.filter((st) => st.unitHeat > 0).map((st) => {
      const full = st.count * st.unitHeat, got = placedCount(st) * st.unitHeat;
      return `<span class="hg-seg" style="flex:${full};--c:${HEAT_COL[st.id]}"><i style="width:${(100 * got) / full}%"></i></span>`;
    }).join("");
    const legend = steps.filter((st) => st.unitHeat > 0).map((st) => `<span><i style="background:${HEAT_COL[st.id]}"></i>${HEAT_NAME[st.id]} ${Math.round(placedCount(st) * st.unitHeat)} of ${Math.round(st.count * st.unitHeat)} W</span>`).join("");
    return `
      <div class="hg-row"><span>Mass</span><b>${mass.toFixed(2)}<small> / ${SHEET.total.toFixed(2)} kg</small></b></div>
      <div class="hg-bar"><i style="width:${(100 * mass) / SHEET.total}%"></i></div>
      <div class="hg-row"><span>Heat at hover</span><b>${Math.round(heat)}<small> / ${Math.round(SHEET.heat)} W</small></b></div>
      <div class="hg-heat">${segs}</div>
      <div class="hg-legend">${legend}</div>`;
  }
  function updateSheet() { const el = panel.querySelector(".hg-sheet"); if (el) el.innerHTML = sheetHtml(); }

  let moreOpen = false;
  function renderPanel(feedback = "", kind = "") {
    const st = steps[si];
    const hadFocus = panel.contains(document.activeElement);
    moreOpen = panel.querySelector(".hg-more")?.open ?? moreOpen;
    const dots = steps.map((s, i) => `<span class="${i < si ? "done" : i === si ? "now" : ""}" title="${s.title}"></span>`).join("");
    if (!st) return;
    panel.innerHTML = `
      <div class="hg-dots" aria-label="Step ${si + 1} of ${steps.length}">${dots}</div>
      <div class="hg-step">Build · step ${si + 1} of ${steps.length}</div>
      <h2>${st.title}</h2>
      <p class="hg-ask">${st.ask}<span class="hg-instruction">Hold the mouse button on the part, move it to a glowing spot and let go on green.</span></p>
      <p class="hg-feedback ${kind}" role="status">${feedback}</p>
      <div class="hg-actions"><button class="btn" data-a="help">Place one for me</button></div>
      <section class="hg-idea" aria-label="Why it matters in flight"><h3>${HEAT_ICON}Why it matters in flight</h3><p>${HEAT_IDEA[st.id]}</p></section>
      <div class="hg-tiles">${st.stats.map(([v, l], i) => `<div${i === KEY_STAT[st.id] ? ' class="hg-key-stat"' : ""}><b>${v}</b><span>${l}</span></div>`).join("")}</div>
      <details class="hg-more"${moreOpen ? " open" : ""}><summary>The physics</summary><p>${st.short}</p><p>${st.what}</p><p>${st.heat}</p></details>
      <section class="hg-sheet" aria-label="Build sheet">${sheetHtml()}</section>`;
    const help = panel.querySelector('[data-a="help"]');
    help.addEventListener("click", placeForMe);
    if (hadFocus) help.focus({ preventScroll: true });
  }

  function finishPanel(badgeHtml) {
    const hadFocus = panel.contains(document.activeElement);
    const b = massBudget(P);
    panel.innerHTML = `
      <div class="hg-dots">${steps.map(() => `<span class="done"></span>`).join("")}</div>
      <h2>Your drone is ready</h2>
      <p class="hg-ask">${mistakes === 0 && helped === 0 ? "Perfect build: every part on the first try." : [mistakes ? `${mistakes} wrong ${mistakes === 1 ? "try" : "tries"}` : "", helped ? `${helped} ${helped === 1 ? "part" : "parts"} placed for you` : ""].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) + "."}</p>
      <div class="hg-tiles"><div><b>${b.empty.toFixed(2)} kg</b><span>empty</span></div><div><b>${b.total.toFixed(2)} kg</b><span>with ${PAYLOAD.toFixed(1)} kg delivery</span></div><div><b>${Math.round(SHEET.heat)} W</b><span>heat at hover</span></div></div>
      ${badgeHtml ? `<h3>Badges</h3><div class="badge-row">${badgeHtml}</div>` : ""}
      ${paint ? `<h3>Paint it</h3><div class="hg-paint">${paint.html()}</div>` : ""}
      <div class="hg-actions"><button class="btn primary big" data-a="go">See the deliveries</button></div>`;
    const next = panel.querySelector('[data-a="go"]');
    next.addEventListener("click", () => onDone?.());
    if (hadFocus) next.focus({ preventScroll: true });
    panel.querySelectorAll("[data-skin]").forEach((btn) => btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-disabled") === "true") return;
      const sk = paint.pick(btn.dataset.skin);
      lidMat.color.set(sk.color);
      panel.querySelectorAll("[data-skin]").forEach((x) => x.setAttribute("aria-checked", String(x === btn)));
    }));
  }

  // ---------------------------------------------------------------- placing
  const animations = [];   // { obj, from, to, fromQ, toQ, fromS, toS, t, dur, done }
  function tween(obj, toPos, toQuat, toScale, dur, done) {
    animations.push({ obj, from: obj.position.clone(), to: toPos.clone(), fromQ: obj.quaternion.clone(), toQ: toQuat.clone(), fromS: obj.scale.x, toS: toScale, t: 0, dur, done });
  }
  function slotWorld(sl) {
    const t = slotTransform(sl, P);
    drone.updateMatrixWorld(true);
    const pos = t.position.clone().applyMatrix4(drone.matrixWorld);
    const q = drone.getWorldQuaternion(new THREE.Quaternion()).multiply(t.quaternion);
    return { pos, q };
  }
  function attach(model, sl) {
    // move a model under the drone at the slot's local transform
    const t = slotTransform(sl, P);
    scene.remove(model);
    model.position.copy(t.position); model.quaternion.copy(t.quaternion); model.scale.setScalar(1);
    drone.add(model);
    if (sl.accepts === "prop") model.userData.spin = sl.dir === "CW" ? -1 : 1;   // spins up at the end
    placed[sl.id] = true;
    updateSheet();
  }
  function place(p, sl, then) {
    const { pos, q } = slotWorld(sl);
    p.left -= 1; updateLabel(p);
    const model = p.left > 0 ? partModel(p.pile.type, P, p.pile.dir) : p.model;
    if (p.left > 0) { model.position.copy(p.model.position); model.quaternion.copy(p.model.quaternion); model.scale.copy(p.model.scale); scene.add(model); p.model.position.copy(p.home); p.model.scale.setScalar(p.scale); }
    placed[sl.id] = "pending";
    tween(model, pos, q, 1, 0.22, () => { attach(model, sl); then?.(); });
  }

  function afterPlacement(feedback) {
    const st = steps[si];
    const auto = autoFill(st, placed).filter((s) => placed[s.id] !== "pending");
    auto.forEach((sl, k) => {
      const p = piles.find((x) => x.left > 0 && fits(x.pile, sl));
      if (!p) return;
      setTimeout(() => place(p, sl, check), 260 + k * 170);
      placed[sl.id] = "pending";
    });
    renderPanel(feedback ?? (auto.length ? "Nice. The others fit the same way." : "Nice."), "good");
    check();
  }
  function check() {
    const st = steps[si];
    if (!st || !st.slots.every((s) => placed[s.id] === true)) return;
    if (st.id === "prop") for (const a of arrows) a.visible = false;
    si += 1;
    setTimeout(() => {
      if (si >= steps.length) return complete();
      setupBench(); showStep();
    }, 650);
  }
  function showStep() {
    const st = steps[si];
    for (const a of arrows) a.visible = st?.id === "prop";
    renderPanel();
  }
  function placeForMe() {
    const st = steps[si];
    if (!st) return;
    for (const sl of st.slots) {
      if (placed[sl.id]) continue;
      const p = piles.find((x) => x.left > 0 && fits(x.pile, sl));
      if (p) { helped += 1; place(p, sl, () => afterPlacement("Placed for you.")); return; }
    }
  }
  let liftT = -1;
  function complete() {
    finished = true;
    for (const p of piles) p.label.remove();
    lid.visible = true; liftT = 0;
    bench.visible = false;   // a clean shot of the finished drone
    if (paint) lidMat.color.set(paint.current().color);
    // help counts against a perfect build (the Perfect Fit badge)
    const badgeHtml = onFinish?.(mistakes + helped) ?? "";
    finishPanel(badgeHtml);
    wrap.querySelector(".hg-hint").hidden = true;
  }

  // ---------------------------------------------------------------- pointer
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);
  let held = null, orbit = null, snapTo = null;
  function toNdc(e) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
  function pileAt() {
    const hits = ray.intersectObjects(piles.filter((p) => p.left > 0).map((p) => p.model), true);
    if (!hits.length) return null;
    return piles.find((p) => { let o = hits[0].object; while (o) { if (o === p.model) return true; o = o.parent; } return false; });
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (finished) return;
    toNdc(e);
    const p = pileAt();
    if (p) {
      held = p; canvas.setPointerCapture(e.pointerId); canvas.classList.add("grabbing");
      // drag at the height of this step's spots, so the cursor lines up with them
      const open = steps[si].slots.find((sl) => !placed[sl.id]);
      if (open) dragPlane.constant = -slotWorld(open).pos.y;
      for (const sl of steps[si].slots) markers.get(sl.id).visible = !placed[sl.id];
    } else { orbit = { x: e.clientX, rot: drone.rotation.y }; canvas.setPointerCapture(e.pointerId); }
  });
  canvas.addEventListener("pointermove", (e) => {
    toNdc(e);
    if (orbit) { drone.rotation.y = orbit.rot + (e.clientX - orbit.x) * 0.008; return; }
    if (!held) { canvas.classList.toggle("can-grab", !!pileAt()); return; }
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(dragPlane, hit)) return;
    // nearest open slot of this step
    snapTo = null; let best = SNAP;
    for (const sl of steps[si].slots) {
      if (placed[sl.id]) continue;
      const w = slotWorld(sl).pos;
      const d = Math.hypot(w.x - hit.x, w.z - hit.z);
      if (d < best) { best = d; snapTo = sl; }
    }
    const near = Math.hypot(hit.x, hit.z) < 0.5;
    if (snapTo) {
      const w = slotWorld(snapTo);
      held.model.position.copy(w.pos).add(new THREE.Vector3(0, 0.02, 0));
      held.model.quaternion.copy(w.q);
    } else {
      held.model.position.set(hit.x, hit.y + 0.03, hit.z);
    }
    held.model.scale.setScalar(near ? 1 : held.scale);
    for (const [id, m] of markers) m.material.color.set(snapTo && id === snapTo.id ? (fits(held.pile, snapTo) ? 0x6be38f : 0xff5a4d) : 0x5fd3f3);
  });
  function release() {
    canvas.classList.remove("grabbing");
    for (const m of markers.values()) m.visible = false;
    if (orbit) { orbit = null; return; }
    if (!held) return;
    const p = held; held = null;
    const sl = snapTo; snapTo = null;
    if (sl && fits(p.pile, sl)) { place(p, sl, () => afterPlacement()); return; }
    const overDrone = Math.hypot(p.model.position.x, p.model.position.z) < 0.5;
    if (sl) {
      // a real wrong spot (e.g. a prop on a motor that spins the other way)
      mistakes += 1; renderPanel(steps[si].wrong, "bad"); wrap.classList.remove("shake"); void wrap.offsetWidth; wrap.classList.add("shake");
    } else if (overDrone) renderPanel("Close. Drop it right on a glowing spot.", "");
    tween(p.model, p.home, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.pile.type === "fan" ? 0.5 : 0, 0)), p.scale, 0.3);
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  wrap.querySelector('[data-a="exit"]').addEventListener("click", () => onExit?.());
  const onKey = (e) => { if (e.code === "Escape") onExit?.(); };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- loop
  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the drone centred in the space left of the panel
    const panelW = panel.getBoundingClientRect().width;
    const shift = w > 760 ? panelW / 2 : 0;
    camera.setViewOffset(w, h, shift, 0, w, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  let raf = 0, last = performance.now(), t = 0;
  const v = new THREE.Vector3();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    for (let i = animations.length - 1; i >= 0; i--) {
      const a = animations[i]; a.t += dt; const k = Math.min(1, a.t / a.dur), e = 1 - (1 - k) ** 3;
      a.obj.position.lerpVectors(a.from, a.to, e); a.obj.quaternion.slerpQuaternions(a.fromQ, a.toQ, e); a.obj.scale.setScalar(a.fromS + (a.toS - a.fromS) * e);
      if (k >= 1) { animations.splice(i, 1); a.done?.(); }
    }
    for (const m of markers.values()) if (m.visible) m.scale.setScalar(1 + 0.25 * Math.sin(t * 6));
    for (const a of arrows) if (a.visible) a.rotation.y = 0;
    for (const p of piles) {
      if (p !== held && p.left > 0 && !animations.some((a) => a.obj === p.model)) { p.model.rotation.y += dt * 0.6; p.model.position.y = p.home.y + Math.sin(t * 2 + p.home.x * 5) * 0.006; }
      v.copy(p.home); v.y -= 0.06; v.project(camera);
      p.label.style.left = `${(v.x * 0.5 + 0.5) * wrap.clientWidth}px`; p.label.style.top = `${(-v.y * 0.5 + 0.5) * wrap.clientHeight}px`;
    }
    if (liftT >= 0) {
      liftT += dt;
      for (const m of lidFade) m.opacity = Math.min(1, liftT * 1.5);
      lid.position.y = Math.max(0, 0.25 - liftT * 0.4);
      const up = Math.min(1, Math.max(0, (liftT - 0.8) / 1.6));
      drone.position.y = DRONE_Y + up * 0.06 + (up >= 1 ? Math.sin(t * 2) * 0.008 : 0);
      drone.rotation.y += dt * 0.25;
      drone.traverse((o) => {
        if (o.userData.rotor) o.userData.rotor.rotation.z += dt * 30;
      });
      drone.children.forEach((c) => {
        if (!c.userData.spin) return;
        c.rotation.y += c.userData.spin * dt * 40 * up;
        // spun up: a faint blur disc instead of strobing solid blades
        if (c.userData.disc) { c.userData.disc.visible = up > 0; c.userData.disc.material.opacity = up * 0.9; c.userData.blades.visible = up < 0.35; }
      });
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  setupBench();
  showStep();
  resize();
  raf = requestAnimationFrame(frame);

  return {
    // test / tooling hooks
    get step() { return steps[si]?.id ?? null; },
    get mistakes() { return mistakes; },
    get finished() { return finished; },
    placeForMe,
    // screen position (CSS px) of an open slot / a bench pile: for tests that drag with a real mouse
    slotScreen(id) { const sl = steps[si]?.slots.find((x) => x.id === id); if (!sl) return null; const w = slotWorld(sl).pos.project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (w.x * 0.5 + 0.5) * r.width, y: r.top + (-w.y * 0.5 + 0.5) * r.height }; },
    pileScreen(i) { const p = piles[i]; if (!p) return null; const w = p.model.position.clone().project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (w.x * 0.5 + 0.5) * r.width, y: r.top + (-w.y * 0.5 + 0.5) * r.height, type: p.pile.type, dir: p.pile.dir ?? null, left: p.left }; },
    get openSlots() { return (steps[si]?.slots ?? []).filter((x) => !placed[x.id]).map((x) => ({ id: x.id, accepts: x.accepts, dir: x.dir ?? null })); },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      scene.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose(); });
      scene.environment?.dispose(); pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

// ============================================================
// Waterproof refit workshop: the water level's build step, played
// after its "Did you know?" cards and before the flyover and lights.
// Same workshop as the main build (ui/hangar3d.js): her finished drone
// stands on the stand, you drag what can't get wet into the bin, then
// drag the new parts on. The kit (top bar) is the model's preset: the
// standard refit or one change from it, each with its numbers from the
// model (src/sim/refit.js). The flight can't start until the drone is
// sealed; it then gets the kit name as options.refit.
//
// Geometry: droneParts.js (her parts) and refitParts.js (the refit's),
// the same builders the flight model uses.
// ============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeParams } from "../physics/params.js";
import { REFITS } from "../physics/aquatic.js";
import { CORNERS } from "../sim/assembly.js";
import {
  ALL_KITS, DEFAULT_GEAR, DEFAULT_REFIT, refitSteps, kitCard, buildSheetMass, stepDone, sealedKit, kitFacts, herFacts,
  DRIVE_LABEL, driveFacts, hoverAt, HER_PROP_IN,
} from "../sim/refit.js";
import { setupSheet as raceSheet, birdFacts, BIRDS } from "../sim/murreRace.js";
import {
  layout, GROUND_CLEARANCE, ESC_Z, armAngle, frameGeometries, motorGeometry, propGeometry, propDiscGeometry, escGeometry,
  sinkGeometry, fanFrameGeometry, fanRotorGeometry, createCanopy, MATERIALS, THERMAL_LOOK,
} from "../render/droneParts.js";
import {
  refitLayout, refitBranches, hullGeometries, saddleGeometry, podStrapGeometry, capFanGeometry, capFanRotorGeometry,
  batteryInHull, tankGeometry, tankPosition, rescuePodGeometry, rescuePodPosition, pottingGeometry, gpsMastGeometry,
  gearboxGeometry, servoGeometry, REFIT_MATERIALS, POTTING_LOOK,
} from "../render/refitParts.js";
import { coaxLowerMotorY } from "../render/droneModel.js";
import { icon } from "./icons.js";
import { cachedTrial, peekTrial } from "../sim/trial.js";
import { trialWords } from "./setup.js";
import { fmtClock } from "./hud.js";
import { tempToCss } from "../render/thermalColor.js";
import { PART_COLORS } from "./partColors.js";

const SNAP = 0.1;            // m: a held part snaps to a spot this close (on the spot's height)
const BIN_SNAP = 95;         // px: a held part over the bin, on screen
const FINISH_YAW = -1.05;    // rad: the sealed drone, three-quarter side-on
const ALL = REFITS[DEFAULT_REFIT];   // layout is the same for every kit

const mat = {
  look: (l) => new THREE.MeshStandardMaterial({ color: l.color, roughness: l.roughness, metalness: l.metalness, vertexColors: true }),
  plastic: (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 }),
};

// race: the murre race's setup ({ prop, gear, rotors, kit, bird }) when this
// is the race's build (same steps; it ends in the race, not a flight);
// prop: the water-prop drone's prop, in (her 15 in otherwise).
export function mountRefit3D(root, { mission, kicker = "", kit: kit0 = DEFAULT_REFIT, gear: gear0 = null, drive: drive0 = null, picked = null, skin = null, returning = false, race = null, prop = HER_PROP_IN, onStart, onExit, onDone } = {}) {
  const P = makeParams();
  // the model's numbers at this level's air (41.9 °C, the reference warm sea's)
  const at = Number.isFinite(mission?.ambient) ? { ambient: mission.ambient } : {};
  const L = layout(P);
  const RL = refitLayout(P, ALL);
  const branchesAt = refitBranches(P, ALL);
  // The kit (potting, hull, fans) and the gearbox's water ratio come from
  // the setup screen before the build (ui/droneSetup.js); the standard kit
  // and 5:1 when none came. There is no kit picker here.
  let kit = ALL_KITS.includes(kit0) ? kit0 : DEFAULT_REFIT;
  const gearOf = () => (drive === "geared" ? gear0 ?? DEFAULT_GEAR : null);
  // the water drive (R5b): picked on the drone select before the build
  // (then there is no choice step), or at its own step here; null until then
  let drive = picked;
  const waterProp = prop !== HER_PROP_IN ? prop : null;
  let steps = refitSteps(kit, P, { ...at, drive, gear: gearOf(), picked: !!picked, prop });
  let si = 0, helped = 0, sealed = false, disposed = false;
  const done = {};               // "strip:motor": true ... / drybox: 1, motors: n ...
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!disposed) fn(); }, ms); timers.add(t); return t; };

  // ---------------------------------------------------------------- DOM
  const wrap = document.createElement("div");
  wrap.className = "hangar3d refit3d";
  wrap.innerHTML = `
    <canvas class="hg-canvas" aria-label="3D workshop: refit the drone for the water"></canvas>
    <div class="hg-labels"></div>
    <button class="icon-btn hg-back" data-a="exit" aria-label="${picked ? "Back to the setup" : "Back to the map"}" data-tip="Back"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="btn rf-skip" data-a="skip">Skip build<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l6 6-6 6M13 6l6 6-6 6"/></svg></button>
    <aside class="hg-panel rf-panel" aria-live="polite"></aside>
    <div class="hg-hint"></div>`;
  root.append(wrap);
  const canvas = wrap.querySelector("canvas"), panel = wrap.querySelector(".hg-panel"), labels = wrap.querySelector(".hg-labels");
  const hint = wrap.querySelector(".hg-hint");

  // ---------------------------------------------------------------- three.js
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1c2a);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.02, 20);
  camera.position.set(0, 1.12, 1.85);
  camera.lookAt(new THREE.Vector3(0, 0.16, 0.28));

  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1d2a36, 0.65));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(0.8, 1.6, 0.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 5 });
  key.shadow.bias = -0.0005;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x5fd3f3, 0.9); rim.position.set(-1.2, 0.8, -1); scene.add(rim);

  // workshop floor (a sea-blue tint: this is the dive shop), stand, bench
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.MeshStandardMaterial({ color: 0x142332, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(6, 60, 0x24405a, 0x1a2d40); grid.position.y = 0.001; scene.add(grid);
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.04, 64), new THREE.MeshStandardMaterial({ color: 0x24384b, roughness: 0.5, metalness: 0.4 }));
  stand.position.y = 0.02; stand.receiveShadow = true; scene.add(stand);
  const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.004, 8, 96), new THREE.MeshBasicMaterial({ color: 0x3fa9f5 }));
  standRing.rotation.x = Math.PI / 2; standRing.position.y = 0.041; scene.add(standRing);
  const bench = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.05, 0.3, 3, 0.012), new THREE.MeshStandardMaterial({ color: 0x3a2f27, roughness: 0.7 }));
  bench.position.set(0, 0.1, 0.66); bench.receiveShadow = true; bench.castShadow = true; scene.add(bench);
  const BENCH_Y = 0.125, BENCH_Z = 0.66;

  // ---------------------------------------------------------------- the drone
  const DRONE_Y = 0.04 + GROUND_CLEARANCE;
  const drone = new THREE.Group();
  drone.position.y = DRONE_Y;
  drone.rotation.y = -0.5;          // a three-quarter view: the arms, the hull's length and its end cap all read
  scene.add(drone);
  const frameGeo = frameGeometries(P, CORNERS, { release: false });
  drone.add(new THREE.Mesh(frameGeo.carbon, MATERIALS.carbon()), new THREE.Mesh(frameGeo.hardware, MATERIALS.hardware()));
  // her payload release: goes when the hull takes its place
  const release = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.046, 0.044).translate(0, -0.037, 0), new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.38, metalness: 0.7 }));
  drone.add(release);
  const gps = new THREE.Mesh(gpsMastGeometry(), new THREE.MeshStandardMaterial({ color: 0x2a2d33, vertexColors: true, roughness: 0.5, metalness: 0.2 }));
  gps.visible = false; drone.add(gps);
  const paint = skin?.color ?? 0xc34b30;

  // shared materials (the kit switches swap or recolour them)
  const motorMat = mat.look(THERMAL_LOOK.motor), escMat = mat.look(THERMAL_LOOK.esc), sinkMat = mat.look(THERMAL_LOOK.sink);
  const pottingMat = REFIT_MATERIALS.potting("filled");
  const hullMats = { acrylic: REFIT_MATERIALS.acrylic(), aluminium: REFIT_MATERIALS.aluminium() };
  const flangeMat = REFIT_MATERIALS.flange(paint);
  const bladeMat = MATERIALS.prop(), discMat = MATERIALS.disc();
  const blades = { [-1]: propGeometry(P, -1), [1]: propGeometry(P, 1) };

  const armPose = (c, y, along) => {
    const a = armAngle(c.sx, c.sz);
    return { pos: new THREE.Vector3(Math.sin(a) * along, y, Math.cos(a) * along), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)) };
  };
  const setPose = (o, p) => { o.position.copy(p.pos); o.quaternion.copy(p.q); return o; };
  const shadows = (o) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // a motor with its propeller (removed and fitted together)
  function motorModel({ potted = false, withProp = true, dir = 1 } = {}) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(motorGeometry(P), motorMat));
    if (potted) g.add(new THREE.Mesh(pottingGeometry(P), pottingMat));
    const prop = new THREE.Group();
    prop.position.y = L.propY - L.motorY;
    const b = new THREE.Mesh(blades[dir], bladeMat);
    const disc = new THREE.Mesh(propDiscGeometry(P), discMat); disc.position.y = 0.002; disc.visible = false;
    prop.add(b, disc);
    prop.visible = withProp;
    g.add(prop);
    g.userData = { prop, blades: b, disc, dir };
    return shadows(g);
  }
  function fanModel() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(fanFrameGeometry(), MATERIALS.fanFrame()));
    const r = new THREE.Mesh(fanRotorGeometry(), MATERIALS.fanRotor()); r.position.z = -0.0035; g.add(r);
    return shadows(g);
  }

  // her drone as built: shell, battery, open motors, ESC stacks, Noctua fans
  const canopy = createCanopy(P, { color: paint, accent: skin?.accent ?? 0xf2efe8 });
  const shell = canopy.group; drone.add(shadows(shell));
  const battery = shadows(new THREE.Mesh(new THREE.BoxGeometry(P.battery.width, P.battery.height, P.battery.length), mat.look(THERMAL_LOOK.battery)));
  battery.position.y = L.batteryY; drone.add(battery);
  const parts = { prop: [], motor: [], fan: [], shell: [shell] };     // removable, by type
  const escs = [], sinks = [];
  CORNERS.forEach((c) => {
    const dir = c.dir === "CW" ? -1 : 1;
    const m = setPose(motorModel({ dir }), armPose(c, L.motorY, L.half)); drone.add(m); parts.motor.push(m); parts.prop.push(m.userData.prop);
    const e = setPose(shadows(new THREE.Mesh(escGeometry(), escMat)), armPose(c, L.escY, ESC_Z)); drone.add(e); escs.push(e);
    const s = setPose(shadows(new THREE.Mesh(sinkGeometry(P), sinkMat)), armPose(c, L.sinkY, ESC_Z)); drone.add(s); sinks.push(s);
    const f = setPose(fanModel(), armPose(c, L.fanY, L.fanZ)); drone.add(f); parts.fan.push(f);
  });
  for (const list of Object.values(parts)) for (const o of list) o.userData.home = { parent: o.parent, pos: o.position.clone(), q: o.quaternion.clone() };

  // ---------------------------------------------------------------- refit parts
  // Built centred (origin at the part's own centre) so they sit on the bench
  // and tween onto their spot; `spot` is the drone-local pose.
  function centred(geo, at, material) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, material); m.position.set(-at.x, -at.y, -at.z); g.add(m);
    return g;
  }
  const hullAt = new THREE.Vector3(0, RL.hullY, 0);
  function hullModel() {
    const hg = hullGeometries(P, ALL);
    const g = new THREE.Group();
    const tube = new THREE.Mesh(hg.tube, hullMats[REFITS[kit].hull]); tube.renderOrder = 3;
    const metal = new THREE.Mesh(hg.metal, flangeMat);
    const saddle = new THREE.Mesh(saddleGeometry(P, ALL), REFIT_MATERIALS.strap());
    const fans = new THREE.Group();
    fans.add(new THREE.Mesh(capFanGeometry(P, ALL), REFIT_MATERIALS.ip68Fan()));
    const rg = capFanRotorGeometry();
    for (const b of branchesAt) { const r = new THREE.Mesh(rg, MATERIALS.fanRotor()); r.position.set(b.fan.x, b.fan.y + 0.0035, b.fan.z); fans.add(r); }
    // the sinks are already through the caps on the bench (her four come off the arms on install)
    for (const m of [tube, metal, saddle, fans]) { m.position.sub(hullAt); g.add(m); }
    shadows(g); tube.castShadow = false;
    g.userData = { tube, fans };
    return g;
  }
  const tankAt = tankPosition(P, ALL), podAt = rescuePodPosition(P, ALL);
  const tankModel = () => shadows(centred(tankGeometry(ALL), new THREE.Vector3(), REFIT_MATERIALS.tank()));
  function podModel() {
    const g = shadows(centred(rescuePodGeometry(ALL), new THREE.Vector3(), REFIT_MATERIALS.pod()));
    const straps = new THREE.Mesh(podStrapGeometry(P, ALL), REFIT_MATERIALS.strap());
    straps.position.set(-podAt.x, -podAt.y, -podAt.z); straps.visible = false;   // they close round it once hung
    g.add(straps); g.userData.straps = straps;
    return g;
  }
  // the geared drive's unit: the flat gearbox under the prop and the swivel servo (motor frame)
  const gearMat = REFIT_MATERIALS.gearbox(), servoMat = REFIT_MATERIALS.servo();
  const gbGeo = gearboxGeometry(P), svGeo = servoGeometry(P);
  function gearboxModel() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(gbGeo, gearMat), new THREE.Mesh(svGeo, servoMat));
    return shadows(g);
  }
  // the Naviator's lower rotor (R9): a potted motor and prop, mirrored (upside down
  // under the arm, the mirror image of her prop: the pusher a lower rotor needs);
  // the mirror is an inner group, so the part's own scale stays positive for the tweens
  function coaxModel() {
    const g = new THREE.Group(), inner = new THREE.Group();
    inner.scale.y = -1;
    const m = motorModel({ potted: true, withProp: true });
    inner.add(m);
    g.add(inner);
    // its prop, for the sealed drone's spin (the same keys as a motor's)
    g.userData = { inner, prop: m.userData.prop, blades: m.userData.blades, disc: m.userData.disc, dir: 1 };
    return shadows(g);
  }
  const BUILDERS = { hull: hullModel, potted: () => motorModel({ potted: true, withProp: false }), tank: tankModel, rescuepod: podModel, gearbox: gearboxModel, coaxrotor: coaxModel };
  const BENCH_SCALE = { hull: 1.0, potted: 2.2, tank: 1.5, rescuepod: 1.0, gearbox: 2.6, coaxrotor: 1.6 };

  // where each install slot is, drone-local
  function slotPose(st, sl) {
    if (sl.accepts === "hull") return { pos: hullAt.clone(), q: new THREE.Quaternion() };
    if (sl.accepts === "tank") return { pos: tankAt.clone(), q: new THREE.Quaternion() };
    if (sl.accepts === "rescuepod") return { pos: podAt.clone(), q: new THREE.Quaternion() };
    const c = CORNERS.find((x) => x.key === sl.corner);
    if (sl.accepts === "coaxrotor") return armPose(c, coaxLowerMotorY(P), L.half);
    return armPose(c, L.motorY, L.half);
  }
  const installed = {};           // slot id -> model
  let hull = null;

  // kit look: hull material, IP68 fans, potting colour
  function applyKit() {
    const r = REFITS[kit];
    const look = POTTING_LOOK[r.potting] ?? POTTING_LOOK.filled;
    pottingMat.color.setHex(look.color); pottingMat.roughness = look.roughness;
    for (const h of [hull, ...piles.filter((p) => p.pile.type === "hull").map((p) => p.model)]) {
      if (!h) continue;
      h.userData.tube.material = hullMats[r.hull];
      h.userData.fans.visible = r.fans;
    }
  }

  // snap markers, made per step
  const markers = new Map();
  function clearMarkers() { for (const m of markers.values()) { drone.remove(m); m.geometry.dispose(); m.material.dispose(); } markers.clear(); }
  function makeMarkers(st) {
    clearMarkers();
    if (st?.kind !== "install") return;
    for (const sl of st.slots) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: 0x5fd3f3, transparent: true, opacity: 0.6, depthTest: false }));
      m.renderOrder = 6; m.position.copy(slotPose(st, sl).pos); m.visible = !installed[sl.id];
      drone.add(m); markers.set(sl.id, m);
    }
  }
  function showMarkers() { for (const [id, m] of markers) m.visible = !sealed && !installed[id]; }

  // ---------------------------------------------------------------- guide
  // Like the main build: the step names one part, the drone shows which.
  // Removing: the parts of the next type glow white, with a label on one
  // of them. Installing: the open spots glow, with a label on the first.
  const removalLesson = {
    prop: "The blades push air down to lift the drone and cool its motors. In dense water the same blades need to turn much more slowly.",
    motor: "Salt water can short an exposed winding. Sealing the coils protects them but makes it harder for their heat to escape.",
    fan: "Without a fan, less air flows over the fins. Once submerged, the fins can transfer heat directly to the water.",
    shell: "An open shell lets air flow over the electronics. A sealed hull keeps water out, so heat must leave through the hull wall and the heat sinks instead.",
  };
  const GUIDE = {
    prop: { name: "Propeller", item: "propellers, onto the tray", ask: waterProp ? `Props first: drag one onto the tray. The others follow. ${waterProp} in water props go on instead.` : "Props first: drag one onto the tray. The others follow. They go back on later.", tag: "drag one to the tray" },
    motor: { name: "Open motor", item: "open motors", ask: "Drag an open motor into the bin. The other three follow.", tag: "drag one to the bin" },
    fan: { name: "Noctua fan", item: "Noctua fans", ask: "Drag a Noctua fan off its heat sink into the bin. The others follow.", tag: "drag one to the bin" },
    shell: { name: "Open shell", item: "open shell", ask: "Lift the open shell off the top and into the bin.", tag: "drag it to the bin" },
  };
  const guideLabel = document.createElement("div"); guideLabel.className = "hg-label rf-guide"; guideLabel.hidden = true;
  const halos = [];
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xeef3f6, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false });
  let guideAt = null;            // { obj } or { slot } the label follows
  const nextRemove = (st) => st?.kind === "remove" ? st.remove.find((r) => !done[`${st.id}:${r.type}`] && parts[r.type].some((o) => !o.userData.gone)) ?? null : null;
  function clearHalos() { for (const h of halos) { h.parent?.remove(h); h.geometry.dispose(); } halos.length = 0; }
  function updateGuide() {
    clearHalos(); guideAt = null; guideLabel.hidden = true;
    const st = steps[si];
    if (!st || sealed) return;
    if (st.kind === "remove") {
      const r = nextRemove(st);
      if (!r) return;
      const box = new THREE.Box3(), c = new THREE.Vector3(), size = new THREE.Vector3(), ws = new THREE.Vector3();
      for (const o of parts[r.type]) {
        if (o.userData.gone) continue;
        drone.updateMatrixWorld(true);
        // the part's own body: a motor's box without its propeller (the prop
        // comes off with it, but a glow the size of the prop disc hides the drone)
        box.makeEmpty();
        o.traverse((m) => { if (!m.isMesh || m.userData.halo || !m.visible) return; for (let x = m; x && x !== o; x = x.parent) if (x === o.userData.prop) return; m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); });
        box.getCenter(c); box.getSize(size); o.getWorldScale(ws);
        const rad = (0.5 * Math.max(size.x, size.y, size.z) * 0.85 + 0.004) / ws.x;
        const h = new THREE.Mesh(r.type === "prop" ? new THREE.CylinderGeometry(rad, rad, 0.006 / ws.x, 40) : new THREE.SphereGeometry(rad, 24, 16), haloMat);
        h.renderOrder = 5; h.userData.halo = true; h.position.copy(o.worldToLocal(c.clone()));
        o.add(h); halos.push(h);
        guideAt ??= { obj: o, local: h.position.clone(), up: r.type === "prop" ? 0.03 / ws.x : rad };
      }
      const g = GUIDE[r.type];
      guideLabel.innerHTML = `<b>${g.name}${r.n > 1 ? ` ×${parts[r.type].filter((o) => !o.userData.gone).length}` : ""}</b><span>${g.tag}</span>`;
      guideLabel.hidden = false;
    } else if (st.kind === "install") {
      const open = st.slots.find((sl) => !installed[sl.id]);
      if (!open) return;
      guideAt = { slot: slotPose(st, open).pos.clone() };
      guideLabel.innerHTML = `<b>${st.piles[0].label}</b><span>goes here</span>`;
      guideLabel.hidden = false;
    }
  }

  // ---------------------------------------------------------------- the bin and the bench
  const bin = new THREE.Group();
  {
    const binMat = new THREE.MeshStandardMaterial({ color: 0x2f4256, roughness: 0.6, metalness: 0.3 });
    const W = 0.24, D = 0.15, H = 0.075, t = 0.006;
    const add = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), binMat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; bin.add(m); };
    add(W, t, D, 0, t / 2, 0); add(W, H, t, 0, H / 2, -D / 2); add(W, H, t, 0, H / 2, D / 2); add(t, H, D, -W / 2, H / 2, 0); add(t, H, D, W / 2, H / 2, 0);
    // a bright rim round the open top (it turns green when a part is over it)
    const lipMat = new THREE.MeshBasicMaterial({ color: 0xc7d0d9 });
    for (const [w, d, x, z] of [[W + 0.01, 0.008, 0, -D / 2], [W + 0.01, 0.008, 0, D / 2], [0.008, D, -W / 2, 0], [0.008, D, W / 2, 0]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.005, d), lipMat); e.position.set(x, H, z); bin.add(e);
    }
    const inside = new THREE.Mesh(new THREE.BoxGeometry(W - t, 0.002, D - t), new THREE.MeshStandardMaterial({ color: 0x15202b, roughness: 0.9 }));
    inside.position.y = t + 0.001; bin.add(inside);
    bin.userData.lip = { material: lipMat };
  }
  bin.position.set(-0.26, BENCH_Y, BENCH_Z); scene.add(bin);
  // the tray: kept parts (the propellers) wait here and go back on
  const tray = new THREE.Group();
  {
    const tMat = new THREE.MeshStandardMaterial({ color: 0x3a4b5e, roughness: 0.55, metalness: 0.35 });
    const W = 0.30, D = 0.16, H = 0.018, t = 0.005;
    const add = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), tMat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; tray.add(m); };
    add(W, t, D, 0, t / 2, 0); add(W, H, t, 0, H / 2, -D / 2); add(W, H, t, 0, H / 2, D / 2); add(t, H, D, -W / 2, H / 2, 0); add(t, H, D, W / 2, H / 2, 0);
    const lipMat = new THREE.MeshBasicMaterial({ color: 0x5fd3f3 });
    for (const [w, d, x, z] of [[W + 0.01, 0.006, 0, -D / 2], [W + 0.01, 0.006, 0, D / 2], [0.006, D, -W / 2, 0], [0.006, D, W / 2, 0]]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), lipMat); e.position.set(x, H, z); tray.add(e);
    }
    tray.userData.lip = { material: lipMat };
  }
  tray.position.set(0.30, BENCH_Y, BENCH_Z); tray.visible = false; scene.add(tray);
  const trayLabel = document.createElement("div"); trayLabel.className = "hg-label rf-bin-label"; trayLabel.hidden = true; labels.append(trayLabel);
  trayLabel.innerHTML = `<b>Tray</b><span>${waterProp ? "the 15 in air props, kept" : "these go back on"}</span>`;
  const trayed = [];             // propellers waiting on the tray
  const KEEP = new Set(["prop"]);
  const dropOf = (type) => (KEEP.has(type) ? tray : bin);
  const binLabel = document.createElement("div"); binLabel.className = "hg-label rf-bin-label"; labels.append(binLabel);
  labels.append(guideLabel);
  const binned = [];             // parts dropped in the bin (shown small inside it)

  let piles = [];                // install piles on the bench
  function setupBench() {
    for (const p of piles) { scene.remove(p.model); p.label.remove(); }
    piles = [];
    const st = steps[si];
    const removing = st?.kind === "remove";
    bin.visible = removing; binLabel.hidden = !removing;
    // the tray shows while props are still to come off, and while any wait on it
    tray.visible = (removing && parts.prop.some((o) => !o.userData.gone)) || trayed.some((o) => o.visible); trayLabel.hidden = !tray.visible;
    if (removing) binLabel.innerHTML = `<b>Bin</b><span>can't go in the sea</span>`;
    for (const o of binned) o.visible = removing;
    if (!st || removing || st.kind === "choose") return;
    const n = st.piles.length;
    st.piles.forEach((pile, i) => {
      const model = BUILDERS[pile.type]();
      const x = n === 1 ? 0 : (i - (n - 1) / 2) * 0.55;
      const lift = { hull: RL.R * 1.02, potted: 0.04, tank: 0.06, rescuepod: RL.podR + 0.005, gearbox: 0.035, coaxrotor: 0.07 }[pile.type];
      const home = new THREE.Vector3(x, BENCH_Y + lift, BENCH_Z);
      const scale = BENCH_SCALE[pile.type];
      model.position.copy(home); model.scale.setScalar(scale);
      if (pile.type === "hull" || pile.type === "rescuepod" || pile.type === "tank") model.rotation.y = Math.PI / 2;
      scene.add(model);
      const label = document.createElement("div");
      label.className = "hg-label";
      labels.append(label);
      const p = { pile, model, left: pile.n - (done[st.id] ?? 0), home, scale, label, q0: model.quaternion.clone() };
      piles.push(p);
      updateLabel(p);
    });
    applyKit();
  }
  function updateLabel(p) {
    p.label.innerHTML = `<b>${p.pile.label}</b>${p.left > 1 ? ` ×${p.left}` : ""}<span>${p.pile.spec}</span>`;
    p.label.hidden = p.left <= 0;
  }

  function renderKits() {}

  // ---------------------------------------------------------------- panel
  const her = herFacts();
  // her table's hover throttle, shared by the motors fitted so far (the Naviator: 4, then
  // 8 as its lower rotors go on; under her table's lowest point, the 0.50 point, F3)
  const fittedMotors = () => P.system.n_motors + Object.entries(installed).filter(([k, m]) => k.startsWith("coax-") && m && m !== "pending").length;
  const throttleAt = (m) => { try { return hoverAt(m, { ...P.system, n_motors: fittedMotors() }); } catch { return null; } };
  function sheetHtml() {
    const m = buildSheetMass(steps, done, P), target = kitFacts(kit, { ...at, drive: drive ?? "direct" }).mass;
    const loaded = done.pod ? m : m + P.system.payload_mass;     // hover with the 2 kg aboard, pod or parcel
    const thr = throttleAt(loaded);
    return `
      <div class="hg-row"><span>Mass</span><b>${m.toFixed(2)}<small> / ${target.toFixed(2)} kg</small></b></div>
      <div class="hg-bar"><i style="width:${(100 * m) / target}%"></i></div>${race ? "" : `
      <div class="hg-row"><span>Hover throttle, 2 kg aboard</span><b>${thr === null ? "–" : Math.round(thr * 100)}<small> % · was ${Math.round(her.throttle * 100)} %</small></b></div>
      <div class="hg-bar rf-thr"><i style="width:${thr === null ? 0 : thr * 100}%"></i><span style="left:${her.throttle * 100}%"></span></div>`}`;
  }
  function updateSheet() { const el = panel.querySelector(".hg-sheet"); if (el) el.innerHTML = sheetHtml(); }
  const left = () => steps.filter((st) => !stepDone(st, done)).length;
  function goHtml() {
    const n = left();
    return `<div class="rf-go">
      ${n ? `<span class="rf-lock">${icon("lock", "ico")}Seal it first · ${n} step${n > 1 ? "s" : ""} left</span>` : ""}
      <button class="btn primary big" data-a="go" ${n ? "disabled" : ""}>${race ? "Race the murre" : "Start flight"}</button></div>`;
  }
  function wireGo() {
    panel.querySelector('[data-a="go"]')?.addEventListener("click", start);
  }
  function askFor(st) {
    if (st.kind !== "remove") return st.ask;
    const r = nextRemove(st);
    return r ? GUIDE[r.type].ask : "Stripped.";
  }
  // the water drive: two cards, the same model numbers on each (sim/refit.js driveFacts)
  function chooseHtml(st) {
    return `<div class="rf-drive" role="radiogroup" aria-label="${st.title}">${st.options.map((o) => `
      <button class="rf-opt${done[st.id] === o.id ? " on" : ""}" role="radio" aria-checked="${done[st.id] === o.id}" data-d="${o.id}">
        <span class="rf-opt-head"><b>${o.title}</b><small>${o.sub}</small></span>
        <span class="hg-tiles">${o.stats.map(([v, l]) => `<span><b>${v}</b><span>${l}</span></span>`).join("")}</span>
        <span class="rf-opt-line">${o.line}</span>
      </button>`).join("")}</div>`;
  }
  function choose(id) {
    const st = steps[si];
    if (!st || st.kind !== "choose" || sealed || done[st.id]) return;
    drive = id;
    done[st.id] = id;
    // the build changes with the choice: the geared drive adds its gearbox step
    steps = refitSteps(kit, P, { ...at, drive, gear: gearOf(), prop });
    renderPanel({ geared: "Gearbox drive. Fit a unit under each prop next.", coaxial: "Eight rotors. Fit a lower rotor under each arm next." }[id] ?? "Same props: nothing to add.", "good");
    check();
  }
  function renderPanel(feedback = "", cls = "") {
    const st = steps[si];
    if (!st) return;
    panel.scrollTop = 0;
    const dots = steps.map((s, i) => `<span class="${i < si ? "done" : i === si ? "now" : ""}" title="${s.title}"></span>`).join("");
    panel.innerHTML = `
      <div class="hg-dots" aria-label="Step ${si + 1} of ${steps.length}">${dots}</div>
      <div class="hg-step">${kicker ? `${kicker} · ` : ""}Refit ${si + 1} of ${steps.length}</div>
      <h2>${st.title}</h2>
      <p class="hg-ask">${askFor(st)}${st.kind === "choose" ? "" : `<span class="hg-instruction">Hold the mouse button on the part. Move it to ${st.kind === "remove" ? "the marked container" : "the glowing spot"} and let go.</span>`}</p>
      ${st.kind === "choose" ? chooseHtml(st) : st.kind === "remove" ? `<ul class="rf-check">${st.remove.map((r) => { const off = !!done[`${st.id}:${r.type}`], now = r === nextRemove(st); return `<li class="${off ? "off" : now ? "now" : ""}"><i>${off ? "✓" : ""}</i>${r.n > 1 ? `${r.n} ` : ""}${GUIDE[r.type].item}</li>`; }).join("")}</ul>` : `<div class="hg-tiles">${st.stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("")}</div>`}
      <section class="hg-idea"><h3>What changes</h3><p>${removalLesson[nextRemove(st)?.type] ?? st.short}</p></section>
      ${st.kind === "remove" ? `<p class="hg-short">${st.short}</p>` : ""}
      ${st.fact ? `<p class="rf-fact">${st.fact.text}</p>` : ""}
      ${st.note ? `<div class="rf-note"><b>${st.note.q}</b><p>${st.note.a}</p></div>` : ""}
      <p class="hg-feedback ${cls}" role="status">${feedback}</p>
      ${st.kind === "choose" ? "" : `<div class="hg-actions"><button class="btn" data-a="help">${st.kind === "remove" ? "Remove one for me" : "Place one for me"}</button>${returning && !auto ? `<button class="btn ghost" data-a="all">Refit it for me</button>` : ""}</div>`}
      <section class="hg-sheet" aria-label="Build sheet">${sheetHtml()}</section>
      ${goHtml()}`;
    panel.querySelector('[data-a="help"]')?.addEventListener("click", helpOne);
    for (const b of panel.querySelectorAll(".rf-opt")) b.addEventListener("click", () => choose(b.dataset.d));
    panel.querySelector('[data-a="all"]')?.addEventListener("click", refitForMe);
    wireGo();
    updateGuide();
    hint.textContent = st.kind === "choose" ? "Pick one · drag to turn the drone" : st.kind === "remove" ? "Drag a part off the drone · drag empty space to turn it" : "Drag a part onto the drone · drag empty space to turn it";
  }
  function finishPanel() {
    if (race) return raceFinish();
    const d = drive ?? "direct", f = kitFacts(kit, { ...at, drive: d }), c = kitCard(kit, at), df = driveFacts(d, { ...at, kit, gear: gearOf() });
    panel.innerHTML = `
      <div class="hg-dots">${steps.map(() => `<span class="done"></span>`).join("")}</div>
      <div class="hg-step">${kicker ? `${kicker} · ` : ""}Refit done</div>
      <h2>Sealed for the sea</h2>
      <p class="hg-ask rf-ok">${DRIVE_LABEL[d]}${gearOf() ? ` ${gearOf()}:1` : ""} · ${c.title.toLowerCase()} kit. ${helped === 0 ? "Every part fitted by hand." : "Ready to dive."}</p>
      <div class="hg-tiles four">
        <div><b>${f.mass.toFixed(2)} kg</b><span>was ${her.mass.toFixed(2)}</span></div>
        <div><b>${Math.round(f.throttle * 100)} %</b><span>hover, was ${Math.round(her.throttle * 100)}</span></div>
        <div><b>${f.motorLimitS === null ? "never" : `${Math.round(f.motorLimitS)} s`}</b><span>Motors to 80 °C in ${f.ambient} °C air</span></div>
        <div><b>${df.topSpeed.toFixed(2)} m/s</b><span>top swim</span></div>
      </div>
      <p class="hg-short">${d === "coaxial"
        ? `Eight motors share the weight: hovering they settle at ${f.motorEndC.toFixed(1)} °C, under the line, and the battery reaches its limit first, at ${Math.round(f.batteryLimitS)} s. Under water it draws the most power.`
        : "Worse in air, far better in water: keep the air legs short."}${REFITS[kit].fans ? " Stop the fans before you dive." : ""}</p>
      ${trialHtml()}
      ${goHtml()}`;
    wireGo();
    wireTrial();
    hint.textContent = "Drag to turn it";
  }

  // The race's build ends here: the numbers the race runs on (sim/murreRace.js).
  function raceFinish() {
    const s = raceSheet({ prop, gear: race.gear ?? 1, rotors: race.rotors ?? 4, kit }), B = BIRDS[race.bird] ?? BIRDS.cruise;
    const name = waterProp ? `${waterProp} in water props${gearOf() ? ` · ${gearOf()}:1` : ""}` : `${DRIVE_LABEL[drive ?? "direct"]}${gearOf() ? ` ${gearOf()}:1` : ""}`;
    const t = 50 / s.top, bt = birdFacts(B).time;
    panel.innerHTML = `
      <div class="hg-dots">${steps.map(() => `<span class="done"></span>`).join("")}</div>
      <div class="hg-step">${kicker ? `${kicker} · ` : ""}Build done</div>
      <h2>Sealed for the race</h2>
      <p class="hg-ask rf-ok">${name} · ${kitCard(kit, at).title.toLowerCase()} kit. ${helped === 0 ? "Every part fitted by hand." : "Ready to swim."}</p>
      <div class="hg-tiles four">
        <div><b>${s.top.toFixed(2)} m/s</b><span>top swim · the bird ${B.speed}</span></div>
        <div><b>${Math.round(s.power)} W</b><span>flat out</span></div>
        <div><b>${Math.round(s.propEff * 100)} %</b><span>prop efficiency</span></div>
        <div><b>${s.mass.toFixed(2)} kg</b><span>in the water</span></div>
      </div>
      <p class="hg-short">${s.top > B.speed
        ? `Flat out it does the ${50} m in about ${t.toFixed(1)} s at full speed; the murre takes ${bt.toFixed(1)} s. It starts from rest, so the real time is a little longer.`
        : `Flat out it tops out at ${s.top.toFixed(2)} m/s, short of the murre's ${B.speed} m/s: it can't win, only finish.`}</p>
      ${goHtml()}`;
    wireGo();
    hint.textContent = "Drag to turn it";
  }

  // ---------------------------------------------------------------- test flight
  // As every air level's setup: the autopilot flies the level once with
  // this kit (src/sim/trial.js, the real flight run headless) and the
  // panel shows the temperatures, pass or fail, and the peaks.
  let trialAnim = 0;
  const trialOpts = () => ({ strategy: mission.defaultStrategy, refit: kit, drive: drive ?? "direct", gear: gearOf() });
  function trialHtml() {
    const r = peekTrial(mission, mission.defaultStrategy, null, kit, drive ?? "direct", gearOf());
    return `<section class="rf-test${r ? " done" : ""}" aria-label="Test flight">
      <div class="rf-test-head"><b>Test flight</b><span>autopilot · this kit</span>
        <button class="btn small su-run" data-a="trial"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg><span>${r ? "Fly again" : "Fly test flight"}</span></button></div>
      <div class="su-chart rf-chart"><canvas aria-label="Temperatures during the test flight"></canvas></div>
      <div class="su-verdict" aria-live="polite"></div>
      <div class="su-stats"></div>
    </section>`;
  }
  function wireTrial() {
    const btn = panel.querySelector('[data-a="trial"]');
    btn?.addEventListener("click", runTrial);
    const r = peekTrial(mission, mission.defaultStrategy, null, kit, drive ?? "direct", gearOf());
    if (r) { drawTrial(r, Infinity); showTrial(r); }
  }
  function runTrial() {
    const btn = panel.querySelector('[data-a="trial"]');
    if (!btn) return;
    cancelAnimationFrame(trialAnim);
    btn.disabled = true; btn.querySelector("span").textContent = "Flying…";
    panel.querySelector(".rf-test").classList.add("done");
    panel.querySelector(".su-verdict").className = "su-verdict"; panel.querySelector(".su-verdict").innerHTML = "";
    panel.querySelector(".su-stats").innerHTML = "";
    // let the button repaint before the (about a second) headless flight
    requestAnimationFrame(() => later(() => {
      const r = cachedTrial(mission, trialOpts());
      const done = () => { if (disposed) return; drawTrial(r, Infinity); showTrial(r); btn.disabled = false; btn.querySelector("span").textContent = "Fly again"; };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done(); return; }
      const t0 = performance.now(), dur = 1100;
      const tick = (now) => {
        if (disposed) return;
        const k = Math.min(1, (now - t0) / dur);
        drawTrial(r, k * r.time);
        if (k < 1) trialAnim = requestAnimationFrame(tick); else done();
      };
      trialAnim = requestAnimationFrame(tick);
    }, 0));
  }
  // motor, ESC and battery against their limits; the time under water shaded
  function drawTrial(r, upTo) {
    const canvas = panel.querySelector(".rf-chart canvas");
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 330, H = canvas.clientHeight || 150;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = "500 11.5px 'Plex Cond', sans-serif";
    const SER = [["motor", PART_COLORS.motor, "Motor"], ["esc", PART_COLORS.esc, "ESC"], ["battery", PART_COLORS.battery, "Battery"]];
    const box = { l: 32, r: 8 + Math.max(...SER.map(([k, , n]) => g.measureText(`${n} ${r.limits[k]}°`).width)), t: 8, b: 18 };
    const T = Math.max(10, r.time), lo = 30, hi = 90;
    const X = (t) => box.l + (t / T) * (W - box.l - box.r);
    const Y = (v) => H - box.b - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - box.t - box.b);
    const pts = r.series.filter((x) => x.t <= upTo);
    // under water: shaded
    g.fillStyle = "rgba(63,169,245,0.16)";
    for (let k = 1; k < pts.length; k++) {
      if (pts[k].medium !== "water") continue;
      let j = k;
      while (j + 1 < pts.length && pts[j + 1].medium === "water") j++;
      g.fillRect(Math.round(X(pts[k - 1].t)), box.t, Math.round(X(pts[j].t)) - Math.round(X(pts[k - 1].t)), H - box.t - box.b);
      k = j;
    }
    g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#8fa3b6";
    for (let v = lo; v <= hi; v += 20) {
      g.fillText(`${v}°`, box.l - 5, Y(v));
      g.strokeStyle = "rgba(160,190,215,0.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(box.l, Y(v)); g.lineTo(W - box.r, Y(v)); g.stroke();
    }
    g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0:00", box.l, H - 3);
    g.textAlign = "right"; g.fillText(fmtClock(T), W - box.r, H - 3);
    for (const [k, c, name] of SER) {
      const lim = r.limits[k];
      if (lim > hi) continue;
      g.strokeStyle = c; g.globalAlpha = 0.5; g.setLineDash([5, 4]); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(box.l, Y(lim)); g.lineTo(W - box.r, Y(lim)); g.stroke(); g.setLineDash([]); g.globalAlpha = 0.85;
      g.fillStyle = c; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText(`${name} ${lim}°`, W - box.r + 5, k === "motor" ? Y(lim) + 7 : k === "esc" ? Y(lim) - 7 : Y(lim));
      g.textBaseline = "alphabetic"; g.globalAlpha = 1;
    }
    for (const [k, c] of SER) {
      g.strokeStyle = c; g.lineWidth = k === "motor" ? 2.4 : 1.8; g.beginPath();
      pts.forEach((x, i) => (i ? g.lineTo(X(x.t), Y(x[k])) : g.moveTo(X(x.t), Y(x[k])))); g.stroke();
    }
    const f = r.failure;
    if (f && upTo >= f.t && f.kind === "thermal") {
      const k = f.component === "ESC" ? "esc" : f.component === "Motor" ? "motor" : "battery";
      g.fillStyle = "#ff4d3d"; g.beginPath(); g.arc(X(f.t), Y(r.limits[k]), 4.5, 0, 2 * Math.PI); g.fill();
    }
  }
  function showTrial(r) {
    const w = trialWords(r);
    const v = panel.querySelector(".su-verdict");
    v.className = `su-verdict ${w.ok ? "pass" : "fail"}`;
    v.innerHTML = `${icon(w.ok ? "check" : "warn", "ico")}<b>${w.ok ? "Pass" : "Fail"}</b><span>${w.head}</span>`;
    const stat = (k, name) => {
      const val = r.peaks[k], lim = r.limits[k];
      return `<div class="bf-mini ${val >= lim - 1e-6 ? "over" : lim - val < 5 ? "near" : ""}" style="--t:${tempToCss(val)}"><b>${val.toFixed(1)}<small>°C</small></b><span>${name} <i>/ ${lim}</i></span></div>`;
    };
    panel.querySelector(".su-stats").innerHTML = `${stat("motor", "Motor")}${stat("esc", "ESC")}${stat("battery", "Battery")}<div class="bf-mini charge"><b>${Math.round(r.dive?.maxDepth ?? 0)}<small>m</small></b><span>Deepest</span></div>`;
  }

  // Skip build: straight to the flight (or the race) with this kit, sealed
  // as the steps would have it (the build changes no number, only shows it)
  function skip() {
    if (disposed) return;
    onStart?.(kit, { helped, drive: drive ?? drive0 ?? "direct", gear: gearOf(), skipped: true });
  }
  function start() {
    if (left()) return;
    const k = sealedKit(kit, steps, done);   // throws if anything is missing: no dive unsealed
    onStart?.(k, { helped, drive: drive ?? "direct", gear: gearOf() });
  }

  // ---------------------------------------------------------------- animation
  const animations = [];
  function tween(obj, toPos, toQuat, toScale, dur, then) {
    for (let i = animations.length - 1; i >= 0; i--) if (animations[i].obj === obj) animations.splice(i, 1);
    animations.push({ obj, from: obj.position.clone(), to: toPos.clone(), fromQ: obj.quaternion.clone(), toQ: toQuat.clone(), fromS: obj.scale.x, toS: toScale, t: 0, dur, then });
  }
  // move an object to a new parent, keeping where it is in the world
  function reparent(obj, parent) { obj.updateMatrixWorld(true); parent.updateMatrixWorld(true); parent.attach(obj); }
  const droneWorld = (p) => { drone.updateMatrixWorld(true); return p.clone().applyMatrix4(drone.matrixWorld); };

  // ---------------------------------------------------------------- removing
  function removeOne(obj, type, then) {
    if (KEEP.has(type)) {
      // onto the tray, flat, side by side
      reparent(obj, scene);
      const k = trayed.length;
      trayed.push(obj);
      tray.visible = true; trayLabel.hidden = false;
      const to = new THREE.Vector3(tray.position.x + (k - 1.5) * 0.07, BENCH_Y + 0.012 + k * 0.002, tray.position.z);
      tween(obj, to, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4 + k * 0.5, 0)), 0.42, 0.32, then);
      return;
    }
    // into the bin: lands among what is already there, small
    reparent(obj, scene);
    const k = binned.length;
    const to = new THREE.Vector3(bin.position.x + (k % 5 - 2) * 0.04, BENCH_Y + 0.03 + Math.floor(k / 5) * 0.012, BENCH_Z + ((k % 2) - 0.5) * 0.045);
    binned.push(obj);
    if (obj.userData.prop?.parent === obj) obj.userData.prop.visible = false;     // (props come off first; a prop still on goes with it)
    tween(obj, to, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k * 0.7, 0)), type === "shell" ? 0.45 : 0.8, 0.32, then);
  }
  function removeType(st, type, first) {
    const list = parts[type].filter((o) => !o.userData.gone);
    const key = `${st.id}:${type}`;
    if (!list.length || done[key]) return;
    const rest = list.filter((o) => o !== first);
    if (first) { first.userData.gone = true; removeOne(first, type); }
    rest.forEach((o, k) => { o.userData.gone = true; later(() => removeOne(o, type), 180 + k * 150); });
    done[key] = true;
    if (type === "fan") updateSheet();
    const nLeft = st.remove.filter((x) => !done[`${st.id}:${x.type}`]).length;
    const what = { prop: "Props off, on the tray", motor: "Motors off", fan: "Fans off", shell: "Shell off" }[type];
    renderPanel(nLeft ? `${what}. ${nLeft} more to go.` : "Stripped.", "good");
    later(check, 180 + rest.length * 150 + 400);
  }

  // ---------------------------------------------------------------- installing
  function placeInstall(p, sl, then) {
    const st = steps[si];
    p.left -= 1; updateLabel(p);
    const model = p.left > 0 ? BUILDERS[p.pile.type]() : p.model;
    if (p.left > 0) {
      model.position.copy(p.model.position); model.quaternion.copy(p.model.quaternion); model.scale.copy(p.model.scale); scene.add(model);
      p.model.position.copy(p.home); p.model.quaternion.copy(p.q0); p.model.scale.setScalar(p.scale);
    }
    installed[sl.id] = "pending";
    reparent(model, drone);
    const pose = slotPose(st, sl);
    if (p.pile.type === "hull") applyKitTo(model);
    tween(model, pose.pos, pose.q, 1, 0.26, () => {
      installed[sl.id] = model;
      done[st.id] = (done[st.id] ?? 0) + 1;
      onInstalled(p.pile.type, model, sl);
      updateSheet();
      then?.();
    });
  }
  function applyKitTo(h) { h.userData.tube.material = hullMats[REFITS[kit].hull]; h.userData.fans.visible = REFITS[kit].fans; }
  function onInstalled(type, model, sl) {
    if (type === "hull") {
      hull = model;
      release.visible = false;
      gps.visible = true;
      // the battery and the four ESC stacks move into the dry box
      tween(battery, batteryInHull(P, ALL), new THREE.Quaternion(), 1, 0.5);
      branchesAt.forEach((b, i) => {
        later(() => {
          tween(escs[i], b.esc, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), 1, 0.45);
          tween(sinks[i], b.sink, new THREE.Quaternion().setFromEuler(new THREE.Euler(b.sz > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0)), 1, 0.45);
        }, 120 + i * 110);
      });
    } else if (type === "potted") {
      const c = CORNERS.find((x) => x.key === sl.corner);
      // the props go back on, matched to the motor's spin
      const dir = c.dir === "CW" ? -1 : 1;
      model.userData.blades.geometry = blades[dir];
      model.userData.dir = dir;
      // the water-prop drone: a small water prop, her props stay on the tray
      if (waterProp) {
        const k = waterProp / HER_PROP_IN;
        model.userData.prop.scale.set(k, 1, k);
        model.userData.prop.visible = true;
        return;
      }
      // one of her props comes off the tray and onto this motor
      const tp = trayed.find((o) => o.visible && !o.userData.back);
      if (tp) {
        tp.userData.back = true;
        model.updateMatrixWorld(true);
        const to = model.userData.prop.getWorldPosition(new THREE.Vector3());
        const q = model.userData.prop.getWorldQuaternion(new THREE.Quaternion());
        tween(tp, to, q, 1, 0.35, () => { tp.visible = false; model.userData.prop.visible = true; if (!trayed.some((o) => o.visible)) { tray.visible = false; trayLabel.hidden = true; } });
      } else model.userData.prop.visible = true;
    } else if (type === "coaxrotor") {
      // the lower rotor: the mirror image of the prop above it (the pusher a
      // lower rotor needs), turning the other way (the mirror keeps rotation.y's
      // sense, so the opposite sign turns it the other way, as render/droneModel.js)
      const c = CORNERS.find((x) => x.key === sl.corner);
      const dir = c.dir === "CW" ? -1 : 1;
      model.userData.blades.geometry = blades[dir];
      model.userData.dir = -dir;
    } else if (type === "rescuepod") {
      model.userData.straps.visible = true;
    }
  }
  function afterInstall(feedback) {
    const st = steps[si];
    if (st.auto) {
      const open = st.slots.filter((sl) => !installed[sl.id]);
      open.forEach((sl, k) => {
        const p = piles.find((x) => x.left > 0);
        if (!p) return;
        installed[sl.id] = "pending";
        later(() => placeInstall(p, sl, check), 240 + k * 170);
      });
      renderPanel(feedback ?? (open.length ? "Sealed. The others fit the same way." : "Sealed."), "good");
    } else renderPanel(feedback ?? ({ drybox: "Battery and ESCs are in the dry box.", ballast: "Tank in. It trims ±2 N.", pod: "Pod on." }[st.id] ?? "Nice."), "good");
    check();
  }
  function check() {
    const st = steps[si];
    if (!st || !stepDone(st, done)) return;
    if (st.kind === "install" && st.slots.some((sl) => installed[sl.id] === "pending")) return;
    si += 1;
    later(() => {
      if (si >= steps.length) return complete();
      setupBench(); makeMarkers(steps[si]); renderPanel();
    }, 600);
  }

  function helpOne() {
    const st = steps[si];
    if (!st || sealed) return;
    if (st.kind === "choose") return choose(drive0 && st.options.some((o) => o.id === drive0) ? drive0 : st.options[0].id);
    helped += 1;
    if (st.kind === "remove") {
      const r = st.remove.find((x) => !done[`${st.id}:${x.type}`]);
      if (r) removeType(st, r.type, null);
      return;
    }
    const sl = st.slots.find((x) => !installed[x.id]);
    const p = piles.find((x) => x.left > 0);
    if (sl && p) placeInstall(p, sl, () => afterInstall("Placed for you."));
  }
  // a returning diver: the whole refit, quickly (counts as help)
  let auto = false;
  function refitForMe() {
    if (auto) return;
    auto = true;
    panel.querySelector('[data-a="all"]')?.remove();
    const step = () => {
      if (disposed || sealed) return;
      const st = steps[si];
      if (!st) return;
      const busy = animations.length > 0;
      if (!busy && !stepDone(st, done)) helpOne();
      later(step, 260);
    };
    step();
  }

  let liftT = -1;
  function complete() {
    sealed = true;
    for (const p of piles) p.label.remove();
    piles = [];
    bin.visible = false; binLabel.hidden = true;
    for (const o of binned) o.visible = false;
    bench.visible = false;      // a clean shot of the sealed drone
    tray.visible = false; trayLabel.hidden = true;   // (the water-prop drone leaves her props on it)
    for (const o of trayed) o.visible = false;
    clearMarkers();
    // turn it side-on, so the hull, its end cap and the pod read
    tween(drone, drone.position.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, FINISH_YAW, 0)), 1, 0.9);
    liftT = 0;
    finishPanel();
    onDone?.(kit, drive ?? "direct", gearOf());
    panel.querySelector('[data-a="go"]')?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- pointer
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);
  let held = null, orbit = null, snapTo = null, overBin = false;
  function toNdc(e) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
  const ownerIn = (obj, list) => list.find((o) => { let x = obj; while (x) { if (x === o) return true; x = x.parent; } return false; });
  function removableAt() {
    const st = steps[si];
    if (st?.kind !== "remove") return null;
    const propsOn = parts.prop.some((o) => !o.userData.gone);
    const cand = st.remove.filter((r) => !done[`${st.id}:${r.type}`] && !(r.type === "motor" && propsOn)).flatMap((r) => parts[r.type].filter((o) => !o.userData.gone).map((o) => ({ o, type: r.type })));
    if (!cand.length) return null;
    const hits = ray.intersectObjects(cand.map((c) => c.o), true);
    if (!hits.length) return null;
    const o = ownerIn(hits[0].object, cand.map((c) => c.o));
    return cand.find((c) => c.o === o) ?? null;
  }
  function pileAt() {
    const hits = ray.intersectObjects(piles.filter((p) => p.left > 0).map((p) => p.model), true);
    if (!hits.length) return null;
    return piles.find((p) => ownerIn(hits[0].object, [p.model]));
  }
  const binScreen = (type = null) => {
    const D = type ? dropOf(type) : bin;
    const w = new THREE.Vector3(D.position.x, D.position.y + (D === tray ? 0.03 : 0.07), D.position.z).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (w.x * 0.5 + 0.5) * r.width, y: r.top + (-w.y * 0.5 + 0.5) * r.height };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (sealed && e.button === 0) { orbit = { x: e.clientX, rot: drone.rotation.y }; canvas.setPointerCapture(e.pointerId); return; }
    if (e.button !== 0) return;
    toNdc(e);
    const r = removableAt();
    if (r) {
      // lift it off the drone: it follows the pointer at its own height
      held = { kind: "remove", obj: r.o, type: r.type };
      reparent(r.o, scene);
      dragPlane.constant = -r.o.position.y;
      canvas.setPointerCapture(e.pointerId); canvas.classList.add("grabbing");
      bin.userData.lip.material.color.set(0xffffff);
      return;
    }
    const p = pileAt();
    if (p) {
      held = { kind: "install", pile: p };
      canvas.setPointerCapture(e.pointerId); canvas.classList.add("grabbing");
      const st = steps[si], open = st.slots.find((sl) => !installed[sl.id]);
      if (open) dragPlane.constant = -droneWorld(slotPose(st, open).pos).y;
      for (const sl of st.slots) { const m = markers.get(sl.id); if (m) m.visible = !installed[sl.id]; }
      return;
    }
    orbit = { x: e.clientX, rot: drone.rotation.y }; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    toNdc(e);
    if (orbit) { drone.rotation.y = orbit.rot + (e.clientX - orbit.x) * 0.008; return; }
    if (!held) { canvas.classList.toggle("can-grab", !!(removableAt() || pileAt())); return; }
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(dragPlane, hit)) return;
    if (held.kind === "remove") {
      const b = binScreen(held.type);
      overBin = Math.hypot(e.clientX - b.x, e.clientY - b.y) < BIN_SNAP;
      const D = dropOf(held.type);
      held.obj.position.copy(overBin ? new THREE.Vector3(D.position.x, D.position.y + (D === tray ? 0.05 : 0.11), D.position.z) : hit.clone().add(new THREE.Vector3(0, 0.02, 0)));
      D.userData.lip.material.color.set(overBin ? 0x6be38f : D === tray ? 0x8fe6ff : 0xffffff);
      return;
    }
    const st = steps[si];
    snapTo = null; let best = SNAP;
    for (const sl of st.slots) {
      if (installed[sl.id]) continue;
      const w = droneWorld(slotPose(st, sl).pos);
      const d = Math.hypot(w.x - hit.x, w.z - hit.z);
      if (d < best) { best = d; snapTo = sl; }
    }
    const m = held.pile.model;
    if (snapTo) {
      const pose = slotPose(st, snapTo);
      m.position.copy(droneWorld(pose.pos)).add(new THREE.Vector3(0, 0.02, 0));
      m.quaternion.copy(drone.quaternion).multiply(pose.q);
    } else m.position.set(hit.x, hit.y + 0.03, hit.z);
    m.scale.setScalar(Math.hypot(hit.x, hit.z) < 0.5 ? 1 : held.pile.scale);
    for (const [id, mk] of markers) mk.material.color.set(snapTo && id === snapTo.id ? 0x6be38f : 0x5fd3f3);
  });
  function release_() {
    canvas.classList.remove("grabbing");
    showMarkers();
    bin.userData.lip.material.color.set(0xc7d0d9); tray.userData.lip.material.color.set(0x5fd3f3);
    if (orbit) { orbit = null; return; }
    if (!held) return;
    const h = held; held = null;
    const st = steps[si];
    if (h.kind === "remove") {
      if (overBin) { overBin = false; removeType(st, h.type, h.obj); return; }
      // not over the bin: it goes back where it was
      const home = h.obj.userData.home;
      reparent(h.obj, home.parent ?? drone);
      if (Math.hypot(h.obj.position.x, h.obj.position.z) > 0.6) renderPanel(KEEP.has(h.type) ? "Put it on the tray on the bench." : "Drop it in the bin on the bench.", "");
      tween(h.obj, home.pos, home.q, 1, 0.3);
      return;
    }
    const p = h.pile, sl = snapTo; snapTo = null;
    if (sl) { placeInstall(p, sl, () => afterInstall()); return; }
    if (Math.hypot(p.model.position.x, p.model.position.z) < 0.5) renderPanel("Close. Drop it right on the glowing spot.", "");
    tween(p.model, p.home, p.q0, p.scale, 0.3);
  }
  canvas.addEventListener("pointerup", release_);
  canvas.addEventListener("pointercancel", release_);
  wrap.querySelector('[data-a="exit"]').addEventListener("click", () => onExit?.());
  wrap.querySelector('[data-a="skip"]').addEventListener("click", skip);
  const onKey = (e) => { if (e.code === "Escape") onExit?.(); };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- loop
  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // centre the drone in the space left of the panel (like the main build)
    const panelW = panel.getBoundingClientRect().width;
    const shiftX = w > 760 ? panelW / 2 : 0;
    camera.setViewOffset(w, h, shiftX, 0, w, h);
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
      if (k >= 1) { animations.splice(i, 1); a.then?.(); }
    }
    for (const m of markers.values()) if (m.visible) m.scale.setScalar(1 + 0.25 * Math.sin(t * 6));
    haloMat.opacity = 0.18 + 0.14 * (0.5 + 0.5 * Math.sin(t * 5));
    if (guideAt && !guideLabel.hidden) {
      if (guideAt.obj) { if (held?.obj === guideAt.obj) guideLabel.style.opacity = 0; else { guideLabel.style.opacity = 1; guideAt.obj.updateMatrixWorld(true); v.copy(guideAt.local).add(new THREE.Vector3(0, guideAt.up + 0.02, 0)).applyMatrix4(guideAt.obj.matrixWorld); } }
      else { guideLabel.style.opacity = held ? 0 : 1; v.copy(droneWorld(guideAt.slot)); v.y += 0.06; }
      v.project(camera);
      guideLabel.style.left = `${(v.x * 0.5 + 0.5) * wrap.clientWidth}px`; guideLabel.style.top = `${(-v.y * 0.5 + 0.5) * wrap.clientHeight}px`;
    }
    for (const p of piles) {
      if ((!held || held.pile !== p) && p.left > 0 && !animations.some((a) => a.obj === p.model)) { p.model.rotation.y += dt * 0.5; p.model.position.y = p.home.y + Math.sin(t * 2 + p.home.x * 5) * 0.005; }
      v.copy(p.home); v.y -= 0.075; v.z += 0.02; v.project(camera);
      p.label.style.left = `${(v.x * 0.5 + 0.5) * wrap.clientWidth}px`; p.label.style.top = `${(-v.y * 0.5 + 0.5) * wrap.clientHeight}px`;
    }
    if (tray.visible) {
      v.set(tray.position.x, tray.position.y + 0.05, tray.position.z - 0.08).project(camera);
      trayLabel.style.left = `${(v.x * 0.5 + 0.5) * wrap.clientWidth}px`; trayLabel.style.top = `${(-v.y * 0.5 + 0.5) * wrap.clientHeight}px`;
    }
    if (bin.visible) {
      v.set(bin.position.x, bin.position.y + 0.09, bin.position.z - 0.075).project(camera);   // above its back rim
      binLabel.style.left = `${(v.x * 0.5 + 0.5) * wrap.clientWidth}px`; binLabel.style.top = `${(-v.y * 0.5 + 0.5) * wrap.clientHeight}px`;
    }
    if (liftT >= 0) {
      // sealed: it lifts off the stand and turns, props spinning
      liftT += dt;
      const up = Math.min(1, Math.max(0, (liftT - 0.4) / 1.6));
      drone.position.y = DRONE_Y + up * 0.05 + (up >= 1 ? Math.sin(t * 2) * 0.007 : 0);
      for (const sl of Object.keys(installed)) {
        const m = installed[sl];
        if (!m?.userData?.prop) continue;
        m.userData.prop.rotation.y += m.userData.dir * dt * 40 * up;
        m.userData.disc.visible = up > 0; m.userData.disc.material.opacity = up * 0.9; m.userData.blades.visible = up < 0.35;
      }
      if (hull?.userData.fans.visible) hull.userData.fans.children.forEach((r, i) => { if (i) r.rotation.y += dt * 30; });
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  renderKits();
  setupBench();
  makeMarkers(steps[si]);
  renderPanel();
  resize();
  raf = requestAnimationFrame(frame);

  const screenOf = (world) => { const w = world.clone().project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (w.x * 0.5 + 0.5) * r.width, y: r.top + (-w.y * 0.5 + 0.5) * r.height }; };
  return {
    // test / tooling hooks
    get step() { return steps[si]?.id ?? null; },
    get kit() { return kit; },
    get drive() { return drive; },
    choose,
    get sealed() { return sealed; },
    get helped() { return helped; },
    get busy() { return animations.length > 0 || timers.size > 0; },   // moving, or a step change pending
    get done() { return { ...done }; },
    helpOne,
    refitForMe,
    start,
    skip,
    // screen positions (CSS px), for tests that drag with a real mouse
    removableScreen(type) {
      const r = canvas.getBoundingClientRect();
      // the first point on a part of this kind (centre, then around it) that a click there would pick
      for (const o of parts[type] ?? []) {
        if (o.userData.gone) continue;
        o.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
        for (const [fx, fy, fz] of [[0, 0, 0], [0, 0.3, 0], [0.3, 0, 0], [-0.3, 0, 0], [0, 0, 0.3], [0, 0, -0.3], [0.3, 0.3, 0.3], [-0.3, 0.3, -0.3]]) {
          const s = screenOf(new THREE.Vector3(c.x + fx * sz.x, c.y + fy * sz.y, c.z + fz * sz.z));
          ndc.set(((s.x - r.left) / r.width) * 2 - 1, -((s.y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
          if (removableAt()?.o === o) return s;
        }
      }
      return null;
    },
    binScreen,
    trayScreen: () => binScreen("prop"),
    pileScreen(i = 0) { const p = piles[i]; if (!p || p.left <= 0) return null; return { ...screenOf(p.model.position), type: p.pile.type, left: p.left }; },
    slotScreen(id) { const st = steps[si]; const sl = st?.slots?.find((x) => x.id === id); if (!sl) return null; return screenOf(droneWorld(slotPose(st, sl).pos)); },
    get openSlots() { const st = steps[si]; return st?.kind === "install" ? st.slots.filter((x) => !installed[x.id]).map((x) => x.id) : []; },
    // what is on the drone now (for the "the drone changed" checks)
    get look() {
      return {
        shell: shell.parent === drone && shell.visible,
        props: parts.prop.filter((o) => !o.userData.gone).length,
        openMotors: parts.motor.filter((o) => o.parent === drone).length,
        fans: parts.fan.filter((o) => o.parent === drone).length,
        hull: hull ? REFITS[kit].hull : null,
        ip68: !!hull?.userData.fans.visible,
        potted: Object.entries(installed).filter(([k, m]) => k.startsWith("motor-") && m && m !== "pending").length,
        potting: REFITS[kit].potting,
        tank: !!installed.tank && installed.tank !== "pending",
        gearboxes: Object.entries(installed).filter(([k, m]) => k.startsWith("gearbox-") && m && m !== "pending").length,
        lowerRotors: Object.entries(installed).filter(([k, m]) => k.startsWith("coax-") && m && m !== "pending").length,
        pod: !!installed.rescuepod && installed.rescuepod !== "pending",
        batteryInHull: battery.position.distanceTo(batteryInHull(P, ALL)) < 1e-3,
        escsInHull: escs.every((e, i) => e.position.distanceTo(branchesAt[i].esc) < 1e-3),
      };
    },
    dispose() {
      cancelAnimationFrame(trialAnim);
      disposed = true;
      for (const tm of timers) clearTimeout(tm);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      const geos = new Set(), mats = new Set();
      scene.traverse((o) => { if (o.geometry) geos.add(o.geometry); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) mats.add(x); });
      for (const m of Object.values(hullMats)) mats.add(m);
      for (const g of [...geos, blades[-1], blades[1]]) g.dispose();
      for (const m of mats) m.dispose();
      scene.environment?.dispose(); pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      wrap.remove();
    },
  };
}

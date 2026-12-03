// ============================================================
// A small live 3D view of one ESC heat-sink stack, for the Test Lab:
// the ESC, the thermal pad, the finned aluminium sink and the 40 mm
// fan at its inner end, built from the same part geometry as the
// flight model and the hangar (src/render/droneParts.js) and to the
// same scale. It turns slowly on its own and can be dragged round
// (three's OrbitControls, zoom and pan off so the page still scrolls).
//
// Air streaks run from the fan down the channels between the fins, at
// a speed that follows the chosen fan setting (none with the fans off).
//
// One WebGL renderer per view. The view outlives a redraw of its
// screen: attach() moves the same canvas into the new card, so the
// sliders never create a second context. dispose() frees everything.
// ============================================================

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { designParams } from "../sim/design.js";
import { escGeometry, sinkGeometry, fanFrameGeometry, fanRotorGeometry, MATERIALS, THERMAL_LOOK } from "../render/droneParts.js";

// fan speed shown for each setting (Auto and Ramp depend on the ESC
// temperature in flight; this is a typical working speed, for the look)
const FAN_SHOWN = { Passive: 0, Optimized: 0.45, Adaptive: 0.7, Continuous: 1 };
const ESC_H = 0.008;               // escGeometry height (droneParts)
const STREAKS_PER_CHANNEL = 3;
const frac = (x) => ((x % 1) + 1) % 1;

// Fine lines along the fin length: a roughness map that reads as a
// machined (milled) aluminium surface under the studio lights.
function brushedTexture() {
  const W = 8, H = 256, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  for (let y = 0; y < H; y++) {
    const v = 150 + Math.round(60 * (Math.sin(y * 1.7) * 0.3 + (Math.random() - 0.5)));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, W, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

// A product-photo studio for the reflections: a dark room with one big
// softbox overhead and two strip lights. Polished metal shows the room it
// reflects, so a plain grey room made the aluminium look like grey paint.
function studioEnvironment() {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x5a6573, side: THREE.BackSide })));
  const panel = (w, h, power, color, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(5, 3, 3.2, 0xffffff, [0.5, 5, 1.5]);       // overhead softbox
  panel(1.2, 7, 2.4, 0xf2f6ff, [5, 1, 2.5]);       // warm-white side strip
  panel(1.0, 7, 1.6, 0x8fd8ff, [-5, 0.5, -2.5]);   // cool rim strip
  panel(9, 1.0, 0.7, 0xffffff, [0, -1.5, 5]);      // low fill from the front
  return env;
}

// soft round shadow under the parts (cheaper than a shadow map, never aliased)
function contactShadowTexture() {
  const S = 128, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.22)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}

export function mountSinkView({ design, fan = "Optimized", label = "" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "sink3d-canvas";
  canvas.setAttribute("role", "img");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = studioEnvironment();
  const envRT = pmrem.fromScene(studio, 0.02);
  studio.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = envRT.texture;

  // camera: three-quarter view from the outlet end, a little above
  const camera = new THREE.PerspectiveCamera(26, 2, 0.01, 2);
  // Target: the middle of the ESC + sink + fan stack. Distance: far enough
  // that the whole stack (about a 46 mm radius) stays in frame from every
  // angle the turntable or a drag can reach.
  const target = new THREE.Vector3(0, 0.02, -0.008);
  camera.position.set(0.1113, 0.1186, 0.1282);
  camera.lookAt(target);

  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x1a2230, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(0.6, 1.2, 0.8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x5fd3f3, 1.1); rim.position.set(-0.9, 0.5, -0.7); scene.add(rim);

  // ---------------------------------------------------------------- parts
  const brushed = brushedTexture();
  const shadowTex = contactShadowTexture();
  const mats = {
    // machined aluminium: fully metallic, a little rough, brushed along the fins
    sink: new THREE.MeshPhysicalMaterial({ color: THERMAL_LOOK.sink.color, metalness: 1, roughness: 0.34, roughnessMap: brushed, anisotropy: 0.6, vertexColors: true }),
    esc: new THREE.MeshStandardMaterial({ color: THERMAL_LOOK.esc.color, roughness: THERMAL_LOOK.esc.roughness, metalness: THERMAL_LOOK.esc.metalness }),
    pad: new THREE.MeshStandardMaterial({ color: 0xe58fb0, roughness: 0.8, metalness: 0 }),
    fanFrame: MATERIALS.fanFrame(),
    fanRotor: MATERIALS.fanRotor(),
    air: new THREE.MeshBasicMaterial({ color: 0x6fdcff, transparent: true, opacity: 0.7, depthWrite: false }),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  };
  const group = new THREE.Group();
  scene.add(group);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.12), mats.shadow);
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, -0.0002, -0.008);
  group.add(shadow);
  const esc = new THREE.Mesh(escGeometry(), mats.esc);
  esc.position.y = ESC_H / 2;
  group.add(esc);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.026, 1, 0.04), mats.pad);   // ESC width x sink length; y scaled to the pad thickness
  group.add(pad);
  const sink = new THREE.Mesh(new THREE.BufferGeometry(), mats.sink);
  group.add(sink);
  const fanGroup = new THREE.Group();
  const fanFrame = new THREE.Mesh(fanFrameGeometry(), mats.fanFrame);
  const rotor = new THREE.Mesh(fanRotorGeometry(), mats.fanRotor);
  rotor.position.z = -0.0035;
  fanGroup.add(fanFrame, rotor);
  group.add(fanGroup);
  const streakGeo = new THREE.BoxGeometry(0.0006, 0.0006, 0.01);
  let streaks = null;            // InstancedMesh, rebuilt when the fin count changes
  let channels = [];             // [{ x, y0, y1 }] the gaps air flows through
  let sinkLen = 0.04;

  let state = { design: null, fan, nFins: 0, padMm: 0, finMm: 0 };
  function setDesign(d) {
    const P = designParams(d);
    const h = P.heatsink;
    const padT = d.pad_thickness_mm / 1000;
    sinkLen = h.length;
    // stack: ESC on the bench, the pad on the ESC, the sink on the pad (to scale)
    pad.scale.y = padT;
    pad.position.y = ESC_H + padT / 2;
    const base = ESC_H + padT;
    const g = sinkGeometry(P);
    sink.geometry.dispose();
    sink.geometry = g;
    sink.position.y = base;
    // the fan sits at the sink's inner end, centred on the fin stack (as on the drone)
    fanGroup.position.set(0, base + (h.base_thickness + h.fin_height) / 2, -(h.length / 2 + 0.011));
    // channels between neighbouring fins
    const gap = (h.width - h.n_fins * h.fin_thickness) / (h.n_fins - 1);
    channels = Array.from({ length: h.n_fins - 1 }, (_, i) => ({
      x: -h.width / 2 + h.fin_thickness + gap / 2 + i * (gap + h.fin_thickness),
      y0: base + h.base_thickness + 0.0015,
      y1: base + h.base_thickness + h.fin_height - 0.0015,
    }));
    if (!streaks || streaks.count !== channels.length * STREAKS_PER_CHANNEL) {
      if (streaks) { group.remove(streaks); streaks.dispose(); }
      streaks = new THREE.InstancedMesh(streakGeo, mats.air, channels.length * STREAKS_PER_CHANNEL);
      streaks.frustumCulled = false;
      group.add(streaks);
    }
    state = { ...state, design: { ...d }, nFins: h.n_fins, padMm: d.pad_thickness_mm, finMm: d.fin_height_mm };
    canvas.setAttribute("aria-label", `${label}${h.n_fins} fins, ${d.fin_height_mm} mm tall, on a ${d.pad_thickness_mm.toFixed(1)} mm thermal pad`);
    placeStreaks(0);
  }
  function setFan(name) { state.fan = name; }

  // ---------------------------------------------------------------- air
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let flowT = 0, rotorSpeed = 0;
  function placeStreaks(dt) {
    if (!streaks) return;
    const speed = FAN_SHOWN[state.fan] ?? 0.5;
    flowT += dt * (0.4 + 1.2 * speed);
    // from the fan face, down the channel and a little way out of the outlet
    const z0 = -sinkLen / 2 - 0.002, z1 = sinkLen / 2 + 0.012;
    let k = 0;
    for (const c of channels) {
      for (let j = 0; j < STREAKS_PER_CHANNEL; j++) {
        // each streak has its own phase and height, so the flow looks continuous
        const ph = frac(flowT + j / STREAKS_PER_CHANNEL + c.x * 23.7);
        const y = c.y0 + (c.y1 - c.y0) * (0.12 + 0.76 * frac(j * 0.37 + c.x * 41));
        const fade = speed === 0 ? 0 : Math.sin(Math.PI * ph);      // grows in, shrinks out
        p.set(c.x, y, z0 + (z1 - z0) * ph);
        s.set(1, 1, Math.max(0.001, fade));
        m4.compose(p, q, s);
        streaks.setMatrixAt(k++, m4);
      }
    }
    streaks.instanceMatrix.needsUpdate = true;
    streaks.visible = speed > 0;
  }

  // ---------------------------------------------------------------- controls
  let controls = null;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function makeControls() {
    controls = new OrbitControls(camera, canvas);
    controls.target.copy(target);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.7;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 1.45;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = -1.6;      // about 37 s per turn
    // a drag stops the turntable for a moment, then it carries on
    let resume = 0;
    controls.addEventListener("start", () => { controls.autoRotate = false; clearTimeout(resume); });
    controls.addEventListener("end", () => { clearTimeout(resume); if (!reduced) resume = setTimeout(() => { if (controls) controls.autoRotate = true; }, 2500); });
    controls.update();
  }

  // ---------------------------------------------------------------- size + loop
  let ro = null, host = null, raf = 0, last = performance.now(), disposed = false;
  function resize() {
    if (!host) return;
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole stack in view in a narrow card
    camera.zoom = Math.min(1, camera.aspect / 1.7);
    camera.updateProjectionMatrix();
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const want = FAN_SHOWN[state.fan] ?? 0.5;
    rotorSpeed += (want - rotorSpeed) * Math.min(1, dt * 3);     // spins up / down
    rotor.rotation.z -= rotorSpeed * dt * 40;
    placeStreaks(dt);
    controls?.update(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  // Put the canvas into `el` (a new card after a redraw); start the loop once.
  function attach(el) {
    host = el;
    el.append(canvas);
    ro?.disconnect();
    ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    if (!controls) makeControls();
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  setDesign(design);

  return {
    attach,
    setDesign,
    setFan,
    canvas,
    get disposed() { return disposed; },
    // test hooks: what is modelled, and how much of the canvas the parts cover
    get state() { const m = renderer.info.memory; return { ...state, channels: channels.length, streaks: streaks?.count ?? 0, sinkTriangles: sink.geometry.attributes.position.count / 3, gpu: { geometries: m.geometries, textures: m.textures } }; },
    snapshot() {
      renderer.render(scene, camera);
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let covered = 0, metal = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] > 24) covered++;
        // bright, nearly grey pixels: lit aluminium
        if (px[i + 3] > 200 && px[i] > 110 && Math.abs(px[i] - px[i + 2]) < 40) metal++;
      }
      return { w, h, covered: covered / (w * h), metal: metal / (w * h) };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf); raf = 0;
      ro?.disconnect();
      controls?.dispose(); controls = null;
      scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); o.geometry?.dispose(); });
      streakGeo.dispose();
      for (const m of Object.values(mats)) m.dispose();
      brushed.dispose(); shadowTex.dispose();
      envRT.dispose(); pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

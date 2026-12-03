// ============================================================
// Shared drone part geometry. Used by the flight model
// (droneModel.js) and the 3D hangar (ui/hangar3d.js) so the drone you
// build is the drone you fly.
//
// Built to the simulated hardware (src/physics/params.js) and to the
// layout of a real 650-class carbon quad (Holybro X650: 160 mm carbon
// plates, 20 mm arm tubes, 16 / 10 mm landing-gear tubes, the same
// MN4014 motors and 15 in carbon propellers):
//   650 mm wheelbase, 15 x 5 in (381 mm) props, MN4014 44.7 x 34.5 mm,
//   Tattu 6S 177 x 66 x 58 mm, AIR 40A ESC under a 40 x 40 mm finned
//   sink, Noctua 40 x 40 x 20 mm fan at the sink's inner end.
//
// Every builder returns geometry in part-local coordinates. Static
// parts are merged so a whole drone is about 30 draw calls.
// ============================================================

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Payload box edge for a mass (bigger box = heavier load). The landing
// gear is sized for the largest box so it never moves when mass changes.
export const boxSide = (kg) => 0.12 + 0.03 * kg;
export const GEAR_SIDE = boxSide(4.0);
// drone origin height above the ground it stands on (unchanged from the
// original model so landing heights are the same)
export const GROUND_CLEARANCE = 0.06 + GEAR_SIDE * 0.75 + 0.02;
export const ESC_Z = 0.135;          // ESC + sink centre, along the arm

const ARM_R = 0.010;                 // 20 mm tube, centred at y = 0
const PLATE = 0.16, PLATE_T = 0.002, PLATE_Y = 0.013;
const MOTOR_BASE = 0.014;            // top of the motor mount
const GEAR_AT = 0.2;                 // landing-gear clamp, along the arm
const SKID_X = 0.16, SKID_Z = 0.13, SKID_HALF = 0.215;

// Heights / positions of the parts, drone-local (y up, arm along +z).
export function layout(P) {
  const h = P.motor.height, sink = P.heatsink;
  const fanY = 0.023 + (sink.base_thickness + sink.fin_height) / 2;
  return {
    half: P.system.wheelbase / 2,
    motorY: MOTOR_BASE + h / 2,
    propY: MOTOR_BASE + h + 0.006,
    escY: 0.016,
    sinkY: 0.023,
    fanY,
    fanZ: ESC_Z - sink.length / 2 - 0.011,
    batteryY: PLATE_Y + PLATE_T / 2 + P.battery.height / 2,
    podY: (kg) => -0.06 - boxSide(kg) * 0.375,
    groundY: -GROUND_CLEARANCE,
  };
}

// ---------------------------------------------------------------- helpers
const WHITE = [1, 1, 1];
// Merge geometries into one, non-indexed, keeping position/normal/uv and
// adding a per-vertex colour (geo.userData.tint, default white).
export function merge(list) {
  const out = list.map((g0) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    const keep = g.attributes.color && !g0.userData.tint && !g0.userData.colors;   // already merged
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", ...(keep ? ["color"] : [])].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.morphAttributes = {};
    if (keep) return g;
    const n = g.attributes.position.count;
    const tint = g0.userData.tint ?? WHITE;
    const col = g0.userData.colors ?? null;      // per-vertex override (lathe bands)
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const t = col ? col[i] : tint; c[3 * i] = t[0]; c[3 * i + 1] = t[1]; c[3 * i + 2] = t[2]; }
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    return g;
  });
  const m = mergeGeometries(out);
  for (const g of out) g.dispose();
  return m;
}
const tinted = (g, tint) => { g.userData.tint = tint; return g; };

// A cylinder from point a to point b.
function tube(a, b, r, seg = 12) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
// transform matrix for arm-local coordinates of an arm at angle `ang`
const armMatrix = (ang) => new THREE.Matrix4().makeRotationY(ang);
export const armAngle = (sx, sz) => Math.atan2(sx, sz);

// ---------------------------------------------------------------- frame
// Carbon: top and bottom plates, four arm tubes, landing-gear legs and
// skids. Hardware (dark anodised aluminium / rubber): arm-fold clamps,
// motor mounts, gear clamps and tee joints, skid end caps, the payload
// release under the bottom plate.
// release: false leaves out the payload release (the refit's hull hangs
// there and carries the rescue pod instead: refitParts.js).
export function frameGeometries(P, corners, { release = true } = {}) {
  const L = layout(P);
  const carbon = [], hardware = [];
  // plates: 160 mm squares with the corners cut where the arms leave
  const c = PLATE / 2, k = 0.03;
  const s = new THREE.Shape();
  s.moveTo(-c + k, -c); s.lineTo(c - k, -c); s.lineTo(c, -c + k); s.lineTo(c, c - k);
  s.lineTo(c - k, c); s.lineTo(-c + k, c); s.lineTo(-c, c - k); s.lineTo(-c, -c + k); s.closePath();
  for (const y of [PLATE_Y, -PLATE_Y]) {
    const g = new THREE.ExtrudeGeometry(s, { depth: PLATE_T, bevelEnabled: false });
    g.translate(0, 0, -PLATE_T / 2); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    carbon.push(g);
  }
  // small standoffs between the plates
  for (const [x, z] of [[0.055, 0], [-0.055, 0], [0, 0.055], [0, -0.055]]) {
    hardware.push(tube(new THREE.Vector3(x, -PLATE_Y, z), new THREE.Vector3(x, PLATE_Y, z), 0.003, 8));
  }
  for (const { sx, sz } of corners) {
    const m = armMatrix(armAngle(sx, sz));
    const at = (along, y = 0, side = 0) => new THREE.Vector3(side, y, along).applyMatrix4(m);
    carbon.push(tube(at(0.03), at(L.half - 0.012), ARM_R, 16));
    // arm-fold clamp just outside the plates
    hardware.push(tube(at(0.088), at(0.118), ARM_R + 0.0035, 16));
    // motor mount: clamp block round the tube end + a round plate on top
    const blk = new THREE.BoxGeometry(0.03, 0.024, 0.034); blk.translate(0, 0, L.half - 0.004); blk.applyMatrix4(m); hardware.push(blk);
    const disk = new THREE.CylinderGeometry(0.024, 0.024, 0.004, 24); disk.translate(0, MOTOR_BASE - 0.002, L.half); disk.applyMatrix4(m); hardware.push(disk);
    // landing gear: clamp on the arm, a 16 mm leg down to a 10 mm skid
    const gc = new THREE.BoxGeometry(0.03, 0.028, 0.026); gc.translate(0, -0.004, GEAR_AT); gc.applyMatrix4(m); hardware.push(gc);
    const top = at(GEAR_AT, -0.016);
    const bot = new THREE.Vector3(sx * SKID_X, L.groundY + 0.005, sz * SKID_Z);
    carbon.push(tube(top, bot, 0.0075, 12));
    const tee = tube(new THREE.Vector3(bot.x, bot.y, bot.z - 0.018), new THREE.Vector3(bot.x, bot.y, bot.z + 0.018), 0.0085, 12); hardware.push(tee);
    const teeUp = tube(bot, bot.clone().lerp(top, 0.09), 0.009, 12); hardware.push(teeUp);
  }
  for (const sx of [-1, 1]) {
    const y = L.groundY + 0.005;
    carbon.push(tube(new THREE.Vector3(sx * SKID_X, y, -SKID_HALF), new THREE.Vector3(sx * SKID_X, y, SKID_HALF), 0.005, 10));
    for (const sz of [-1, 1]) {
      const cap = tube(new THREE.Vector3(sx * SKID_X, y, sz * SKID_HALF), new THREE.Vector3(sx * SKID_X, y, sz * (SKID_HALF + 0.014)), 0.0062, 10);
      hardware.push(tinted(cap, [0.45, 0.45, 0.45]));
    }
  }
  // payload release (servo hook) between the bottom plate and the box
  if (release) { const rel = new THREE.BoxGeometry(0.05, 0.046, 0.044); rel.translate(0, -0.037, 0); hardware.push(rel); }
  return { carbon: merge(carbon), hardware: merge(hardware) };
}

// ---------------------------------------------------------------- motor
// MN4014 outrunner: dark stator base, machined aluminium bell with a
// groove and a chamfered top, shaft and prop nut. Centred on its height.
export function motorGeometry(P) {
  const R = P.motor.diameter / 2, hh = P.motor.height / 2;
  const pts = [
    [0, -hh, 0.2], [0.017, -hh, 0.2], [0.0185, -hh + 0.0015, 0.2], [0.0185, -hh + 0.005, 0.25],
    [0.0205, -hh + 0.0056, 0.6], [R, -hh + 0.0062, 1], [R, -hh + 0.0105, 1], [R - 0.0009, -hh + 0.0112, 0.4],
    [R - 0.0009, -hh + 0.0128, 0.4], [R, -hh + 0.0135, 1], [R, hh - 0.0035, 1], [R - 0.0032, hh, 0.95],
    [0.0095, hh, 0.95], [0.0085, hh + 0.0018, 0.9], [0.006, hh + 0.0024, 0.9], [0.006, hh + 0.0075, 0.85],
    [0.0035, hh + 0.0085, 0.85], [0, hh + 0.0088, 0.85],
  ];
  const seg = 36;
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  // LatheGeometry vertex order: for each segment, every profile point
  const colors = [];
  for (let i = 0; i <= seg; i++) for (const p of pts) colors.push([p[2], p[2], p[2]]);
  const ni = g.toNonIndexed();
  const idx = g.index.array, perV = [];
  for (let i = 0; i < idx.length; i++) perV.push(colors[idx[i]]);
  ni.userData.colors = perV;
  return merge([ni]);
}

// ---------------------------------------------------------------- propeller
// 15 x 5 in carbon propeller: two lofted blades with a real chord
// taper and the twist of a 5 in pitch (blade angle = atan(p / 2 pi r)),
// leading edge raised into the direction of rotation. dir: +1 CCW
// (seen from above, positive rotation about +y), -1 CW.
export function propGeometry(P, dir) {
  const R = P.system.propeller_diameter / 2, pitch = P.system.propeller_pitch ?? 0.127;
  const r0 = 0.012, N = 22, M = 14;
  const pos = [], index = [];
  const chord = (x) => {
    let c = x < 0.32 ? 0.019 + 0.016 * Math.sin((x / 0.32) * Math.PI / 2) : 0.035 - 0.017 * ((x - 0.32) / 0.68);
    if (x > 0.9) c *= Math.sqrt(Math.max(0, 1 - ((x - 0.9) / 0.1) ** 2));
    return Math.max(c, 0.0008);
  };
  for (let i = 0; i <= N; i++) {
    const t = i / N, r = r0 + (R - r0) * (1 - (1 - t) ** 1.4);   // denser stations near the tip
    const x = r / R, c = chord(x), th = 0.0012 + 0.0042 * (1 - x) ** 1.5;
    const beta = Math.min(0.5, Math.atan(pitch / (2 * Math.PI * r)));
    const sweep = -dir * 0.004 * x * x;                          // slight sweep back of the tip
    for (let j = 0; j < M; j++) {
      // section loop: upper surface leading -> trailing, then lower back
      const a = (j / M) * Math.PI * 2;
      const u = 0.5 * Math.cos(a);                               // +0.5 leading, -0.5 trailing
      const camber = 4 * (0.5 + u) * (0.5 - u);
      const ys = Math.sin(a) >= 0 ? th * camber * (1.05 - 0.4 * u) : -th * 0.18 * camber;
      const Y = ys * Math.cos(beta) + u * c * Math.sin(beta);
      const Z = -dir * (u * c * Math.cos(beta) - ys * Math.sin(beta)) + sweep;
      pos.push(r, Y, Z);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + ((j + 1) % M), c2 = (i + 1) * M + j, d = (i + 1) * M + ((j + 1) % M);
    // winding chosen so the normals face out of the blade for both hands
    if (dir > 0) index.push(a, b, c2, b, d, c2); else index.push(a, c2, b, b, c2, d);
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setIndex(index);
  blade.computeVertexNormals();
  const other = blade.clone(); other.rotateY(Math.PI);
  const hub = new THREE.CylinderGeometry(0.013, 0.014, 0.01, 24);
  return merge([blade, other, hub]);
}

// Motion-blur disc for a spinning prop: faint, darkest near the hub,
// a thin tip-path ring, and two soft blade "ghosts" that turn with
// the prop. Alpha only: the material colour sets the tint, and the
// material is lit, so the disc is dark at night instead of glowing.
let BLUR = null;
export function propBlurTexture() {
  if (BLUR) return BLUR;
  const S = 256, cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d"), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x + 0.5) / (S / 2) - 1, dy = (y + 0.5) / (S / 2) - 1;
    const r = Math.hypot(dx, dy);
    let a = 0;
    if (r < 1 && r > 0.06) {
      const radial = 0.5 * (1 - r) ** 0.5 + 0.22;
      const tip = Math.exp(-(((r - 0.955) / 0.022) ** 2)) * 0.4;
      const phi = Math.atan2(dy, dx);
      const ghost = (0.5 + 0.5 * Math.cos(2 * phi)) ** 3;          // two soft blade smears
      a = (radial * (0.55 + 0.45 * ghost) + tip) * Math.min(1, (r - 0.06) / 0.05) * Math.min(1, (1 - r) / 0.015);
    }
    const o = 4 * (y * S + x);
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
    img.data[o + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(img, 0, 0);
  BLUR = new THREE.CanvasTexture(cv);
  BLUR.colorSpace = THREE.SRGBColorSpace;
  BLUR.anisotropy = 4;
  return BLUR;
}
export function propDiscGeometry(P) {
  const g = new THREE.CircleGeometry(P.system.propeller_diameter / 2, 64);
  g.rotateX(-Math.PI / 2);
  return g;
}

// ---------------------------------------------------------------- ESC, sink, fan
export function escGeometry() {
  return new RoundedBoxGeometry(0.026, 0.008, 0.05, 2, 0.002);
}
// Base + the actual fins; origin at the base underside.
export function sinkGeometry(P) {
  const sink = P.heatsink;
  const spacing = (sink.width - sink.n_fins * sink.fin_thickness) / (sink.n_fins - 1);
  const parts = [];
  const base = new THREE.BoxGeometry(sink.width, sink.base_thickness, sink.length); base.translate(0, sink.base_thickness / 2, 0); parts.push(base);
  for (let i = 0; i < sink.n_fins; i++) {
    const fin = new THREE.BoxGeometry(sink.fin_thickness, sink.fin_height, sink.length);
    fin.translate(-sink.width / 2 + sink.fin_thickness / 2 + i * (spacing + sink.fin_thickness), sink.base_thickness + sink.fin_height / 2, 0);
    parts.push(fin);
  }
  return merge(parts);
}
// Noctua NF-A4x20 frame: 40 x 40 x 20 mm, round duct; centred, axis along z.
export function fanFrameGeometry() {
  const h = 0.02, r = 0.003;
  const s = new THREE.Shape();
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.0185, 0, Math.PI * 2, true); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 20 });
  g.translate(0, 0, -0.01);
  // motor strut across the outlet side
  const strut = new THREE.BoxGeometry(0.037, 0.0025, 0.002); strut.translate(0, 0, 0.009);
  const strut2 = strut.clone(); strut2.rotateZ(Math.PI / 2);
  return merge([g, strut, strut2]);
}
// Impeller: hub + 7 angled blades, axis along z.
export function fanRotorGeometry() {
  const parts = [];
  const hub = new THREE.CylinderGeometry(0.0075, 0.0075, 0.008, 18); hub.rotateX(Math.PI / 2); parts.push(hub);
  for (let k = 0; k < 7; k++) {
    const b = new THREE.BoxGeometry(0.0105, 0.0012, 0.0065);
    b.rotateX(0.55); b.translate(0.0125, 0, 0); b.rotateZ((k / 7) * Math.PI * 2);
    parts.push(b);
  }
  return merge(parts);
}

// ---------------------------------------------------------------- canopy
// Painted shell over the battery, with an accent stripe and a GPS mast.
// Returns { group, shellMat, accentMat }. Origin: drone centre.
export function createCanopy(P, { color = 0xc34b30, accent = 0xf2efe8 } = {}) {
  const L = layout(P);
  const group = new THREE.Group();
  // 100 x 70 x 260 mm: encloses the 66 x 58 x 177 mm pack and stays
  // clear of the fans at the inner ends of the heat sinks
  const W = 0.1, H = 0.07, D = 0.26;
  const y = L.batteryY + 0.004;
  // transparent from the start (opacity 1 = solid) so x-ray can fade it
  // without a shader rebuild
  const shellMat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.0, clearcoat: 0.8, clearcoatRoughness: 0.18, transparent: true, opacity: 1 });
  const shell = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 5, 0.02), shellMat);
  shell.position.y = y;
  group.add(shell);
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4, transparent: true, opacity: 1 });
  const stripe = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.003, D - 0.05, 2, 0.001), accentMat);
  stripe.position.y = y + H / 2 + 0.0008;
  group.add(stripe);
  // GPS mast and puck at the back of the shell
  const gps = merge([
    tube(new THREE.Vector3(0, y + H / 2, 0.075), new THREE.Vector3(0, y + H / 2 + 0.05, 0.075), 0.0035, 10),
    tinted(new THREE.CylinderGeometry(0.021, 0.023, 0.011, 28).translate(0, y + H / 2 + 0.056, 0.075), [0.85, 0.86, 0.88]),
  ]);
  const gpsMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, vertexColors: true, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 1 });
  group.add(new THREE.Mesh(gps, gpsMat));
  return { group, shellMat, accentMat, gpsMat };
}

// ---------------------------------------------------------------- payload
// Parcel (cardboard + tape) or insulated food pod; unit box scaled by side.
export function payloadGeometry(pod) {
  const box = new RoundedBoxGeometry(1.1, 0.75, 1, 3, 0.04);
  if (pod === "food") {
    const band = new THREE.BoxGeometry(1.115, 0.12, 1.015); band.translate(0, 0.2, 0);
    return merge([box, tinted(band, [0.25, 0.3, 0.32])]);
  }
  const tape = new THREE.BoxGeometry(0.16, 0.765, 1.012);
  const tape2 = new THREE.BoxGeometry(1.112, 0.765, 0.16);
  return merge([box, tinted(tape, [1.12, 1.08, 0.98]), tinted(tape2, [1.12, 1.08, 0.98])]);
}

export const MATERIALS = {
  carbon: () => new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.42, metalness: 0.25 }),
  hardware: () => new THREE.MeshStandardMaterial({ color: 0x2c3036, vertexColors: true, roughness: 0.38, metalness: 0.7 }),
  prop: () => new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.32, metalness: 0.3 }),
  // no sky reflection: at a grazing angle it turned the disc into a pale glare
  disc: () => new THREE.MeshStandardMaterial({ color: 0x2a2e35, map: propBlurTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 1, metalness: 0, envMapIntensity: 0 }),   // (a flat disc: one pass draws it the same, without three.js's per-frame back/front re-setup)
  fanFrame: () => new THREE.MeshStandardMaterial({ color: 0xcdb896, roughness: 0.75, vertexColors: true }),
  fanRotor: () => new THREE.MeshStandardMaterial({ color: 0x6e3c2c, roughness: 0.6, vertexColors: true }),
};
// Real-look base for the thermal parts (x-ray swaps in the inferno colour).
export const THERMAL_LOOK = {
  motor: { color: 0xc3c8cf, roughness: 0.3, metalness: 0.9 },
  esc: { color: 0x1e2731, roughness: 0.55, metalness: 0.1 },
  sink: { color: 0xc4ccd4, roughness: 0.34, metalness: 0.85 },
  battery: { color: 0x2a2d33, roughness: 0.6, metalness: 0.1 },
};

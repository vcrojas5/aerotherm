// ============================================================
// Drowned Atlantis's set pieces, drawn (browser only; called from
// atlantis-scene.js's drawAtlantis). Solid pieces are built from the same
// numbers as their boxes in atlantis.js (TRIDENT, CLAM, WRECK) and lie
// inside them; the rest (cracks, coins, amphorae, kelp, the glow in the
// cave) is low or soft scenery, as coral and rubble already are.
//
//  - Poseidon's trident: bronze-gold with verdigris and barnacles, its
//    runes glowing orichalcum, light pulsing up the shaft; the seabed
//    cracked round where it struck, glowing; bubbles rising from the cracks
//  - orichalcum (Plato's "red as fire" metal) inlaid in the temple, and
//    Plato's three rings round the city traced on the seabed; the same
//    pulse runs out from the trident through all of it
//  - a sunken trireme (its ram, its eye, its oars, its stern's fan),
//    its treasure spilled; amphorae; a giant clam with a glowing pearl
//  - kelp with real fronds, swaying; vents breathing bubbles
//  - the cave: glowing patches on its walls, crystals, line arrows
// Everything animated moves on the GPU (one time uniform).
// ============================================================

import * as THREE from "three";
import { noise2, noise3 } from "../sim/sea.js";
import { canvasTex, seeded, tint, merge, boxG, std, mesh, instancedChunks } from "./atlantis-scene.js";
import {
  TRIDENT, tridentArc, CLAM, WRECK, wreckSection, wreckToWorld, TEMPLE, TEMPLE_COLUMNS, GATEWAY, CAVE_LINE, trenchSD, TRENCH_FLOOR, tz,
} from "./atlantis.js";

const T = THREE;

// ---------------------------------------------------------------- shader patching
// Add code to a built-in material's shader (chained: render/underwater.js
// adds its caustics after this, the same way).
export function patch(mat, key, p) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, p.uniforms ?? {});
    let v = sh.vertexShader, f = sh.fragmentShader;
    if (p.vHead) v = v.replace("#include <common>", "#include <common>\n" + p.vHead);
    if (p.vNormal) v = v.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n" + p.vNormal);
    if (p.vBegin) v = v.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + p.vBegin);
    if (p.fHead) f = f.replace("#include <common>", "#include <common>\n" + p.fHead);
    if (p.fColor) f = f.replace("#include <color_fragment>", "#include <color_fragment>\n" + p.fColor);
    if (p.fEmissive) f = f.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + p.fEmissive);
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  (mat.userData.patches ??= []).push(key);
  mat.customProgramCacheKey = () => mat.userData.patches.join("|");
  return mat;
}
// a geometry from flat arrays (and optional extra attributes)
function geo(pos, idx, extra = {}) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  for (const [k, [a, n]] of Object.entries(extra)) g.setAttribute(k, new T.Float32BufferAttribute(a, n));
  if (idx) g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The orichalcum glow: emissive copper-gold, brightened by a slow pulse
// running out from the trident (one material for every inlay)
function orichalcum(time, { color = 0xff6a1c, k = 1.0 } = {}) {
  const m = new T.MeshStandardMaterial({ color: 0x5a3008, emissive: color, emissiveIntensity: k, roughness: 0.45, metalness: 0.2 });
  return patch(m, "ori", {
    uniforms: { uTime: time },
    vHead: "varying vec3 vOW;",
    vBegin: "vOW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    fHead: "uniform float uTime; varying vec3 vOW;",
    fEmissive: `{ float d = length(vOW.xz - vec2(${TRIDENT.x.toFixed(1)}, ${TRIDENT.z.toFixed(1)}));
      totalEmissiveRadiance *= 0.45 + 0.75 * pow(0.5 + 0.5 * sin(d * 0.22 - uTime * 1.9), 5.0); }`,
  });
}

// ---------------------------------------------------------------- textures
function runeTex() {
  // glyphs on a band (rows 0.3-0.7 of each tile); black elsewhere (no glow)
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    const r = seeded(91);
    g.strokeStyle = "#ffd9a0"; g.lineCap = "round";
    g.lineWidth = 2; g.beginPath(); g.moveTo(0, h * 0.3); g.lineTo(w, h * 0.3); g.moveTo(0, h * 0.7); g.lineTo(w, h * 0.7); g.stroke();
    g.lineWidth = 3.2;
    for (let x = 10; x < w - 20; x += 30) {
      // a glyph: three to five strokes on a 20 x 30 cell (waves, tridents, circles)
      const cx = x + 10, cy = h / 2, kind = Math.floor(r() * 5);
      g.beginPath();
      if (kind === 0) { g.moveTo(cx - 8, cy + 12); g.lineTo(cx - 8, cy - 4); g.moveTo(cx, cy + 12); g.lineTo(cx, cy - 12); g.moveTo(cx + 8, cy + 12); g.lineTo(cx + 8, cy - 4); g.moveTo(cx - 8, cy + 3); g.lineTo(cx + 8, cy + 3); }
      else if (kind === 1) { g.arc(cx, cy, 9, 0, Math.PI * 2); g.moveTo(cx, cy - 13); g.lineTo(cx, cy + 13); }
      else if (kind === 2) { for (let k = -1; k <= 1; k++) { g.moveTo(cx - 9, cy + k * 8); g.quadraticCurveTo(cx - 4, cy + k * 8 - 6, cx, cy + k * 8); g.quadraticCurveTo(cx + 4, cy + k * 8 + 6, cx + 9, cy + k * 8); } }
      else if (kind === 3) { g.moveTo(cx - 9, cy + 12); g.lineTo(cx, cy - 12); g.lineTo(cx + 9, cy + 12); g.moveTo(cx - 5, cy + 2); g.lineTo(cx + 5, cy + 2); }
      else { g.moveTo(cx - 9, cy - 12); g.lineTo(cx + 9, cy - 12); g.lineTo(cx - 9, cy + 12); g.lineTo(cx + 9, cy + 12); }
      g.stroke();
    }
  });
}
function woodTex() {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#5a4630"; g.fillRect(0, 0, w, h);
    const r = seeded(17);
    for (let y = 0; y < h; y += 16) {
      const v = 70 + r() * 30;
      g.fillStyle = `rgb(${v + 20},${v + 4},${v - 18})`; g.fillRect(0, y + 1, w, 14);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(30,20,10,${r() * 0.25})`; g.fillRect(r() * w, y + 2 + r() * 12, 20 + r() * 60, 1); }
      g.fillStyle = "rgba(20,14,8,0.8)"; g.fillRect(0, y, w, 1.5);
      for (let x = (y * 7) % 128; x < w; x += 128) g.fillRect(x, y, 1.5, 16);
    }
    // weed and pale salt crust in patches
    for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.6 ? `rgba(70,110,60,${0.15 + r() * 0.25})` : `rgba(210,215,200,${0.1 + r() * 0.2})`; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 14, 0, 7); g.fill(); }
  });
}
function eyeTex() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = "rgba(0,0,0,0)"; g.clearRect(0, 0, w, h);
    g.fillStyle = "#efe6d0"; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.46, h * 0.36, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#b8321e"; g.beginPath(); g.arc(w / 2, h / 2, h * 0.3, 0, 7); g.fill();
    g.fillStyle = "#111"; g.beginPath(); g.arc(w / 2, h / 2, h * 0.17, 0, 7); g.fill();
    g.strokeStyle = "#111"; g.lineWidth = 7; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.46, h * 0.36, 0, 0, Math.PI * 2); g.stroke();
  }, { repeat: false });
}
function sailTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#cdbf9c"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#8c3324"; for (let y = 30; y < h; y += 70) g.fillRect(0, y, w, 16);
    const r = seeded(23);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(60,80,50,${r() * 0.3})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 20, 0, 7); g.fill(); }
    // tears
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 9; i++) { g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); g.fill(); }
  }, { repeat: false });
}

// ============================================================
export function drawAtlantisProps({ deep, both, world, updaters, time, renderer }) {
  const ori = orichalcum(time);
  drawTrident(both, deep, world, time, ori, renderer, updaters);
  drawInlays(deep, world, ori);
  drawRings(deep, world, time);
  drawWreck(deep, world);
  drawClam(deep, world, time);
  drawKelp(deep, world, time);
  drawCaveDecor(deep, world, time);
}

// ---------------------------------------------------------------- the trident
function drawTrident(both, deep, world, time, ori, renderer, updaters) {
  const Tr = TRIDENT, X = Tr.x, Z = Tr.z, parts = [];
  // the shaft: spiral fluting, three orichalcum-banded collars, a knop under the head
  {
    const seg = 40, rows = 64, pos = [], uv = [], idx = [];
    for (let j = 0; j <= rows; j++) {
      const y = Tr.base + ((Tr.head - Tr.base) * j) / rows;
      let r0 = Tr.shaftR;
      for (const yb of [-37.2, -33.6, -30.6]) r0 += 0.3 * smooth(0.55, 0.2, Math.abs(y - yb));
      r0 += 0.33 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - (Tr.head - 3.2)) / 3.0)));
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, r = r0 * (1 - 0.05 * Math.abs(Math.sin(a * 6 + y * 0.9)));
        pos.push(X + Math.cos(a) * r, y, Z + Math.sin(a) * r); uv.push((i / seg) * 2, (y - Tr.base) / 2.4);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    parts.push(geo(pos, idx, { uv: [uv, 2] }));
  }
  // the crescent: a tube along its arc, capped with balls at its ends
  {
    const pts = [];
    for (let dz = -Tr.spread; dz <= Tr.spread + 1e-6; dz += 1) pts.push(new T.Vector3(X, tridentArc(dz), Z + dz));
    const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 64, Tr.tube, 14, false);
    const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2.3, u.getY(i));
    parts.push(g);
    for (const s of [-1, 1]) parts.push(new T.SphereGeometry(Tr.tube, 14, 10).translate(X, tridentArc(s * Tr.spread), Z + s * Tr.spread));
  }
  // the prongs: round, a collar near the foot; leaf blades with a ridge and two barbs
  // runes up a prong: u round it, v up it (as the shaft)
  const runeUV = (g, z) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (Math.atan2(p.getZ(i) - z, p.getX(i) - X) / (Math.PI * 2) + 0.5) * 1.2, (p.getY(i) - Tr.base) / 2.4); return g; };
  const noRune = (g) => { const u = g.attributes.uv; if (u) for (let i = 0; i < u.count; i++) u.setXY(i, 0, 0.05); else g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(0.05), 2)); return g; };
  for (const [dz, P] of [[0, Tr.mid], [-Tr.spread, Tr.side], [Tr.spread, Tr.side]]) {
    const z = Z + dz, foot = tridentArc(dz) - 0.5, top = P.top + 0.3;
    parts.push(runeUV(new T.CylinderGeometry(Tr.tineR * 0.88, Tr.tineR, top - foot, 22, 8).translate(X, (top + foot) / 2, z), z));
    parts.push(noRune(new T.TorusGeometry(Tr.tineR * 0.92, 0.12, 8, 20).rotateX(Math.PI / 2).translate(X, foot + 2.2, z)));
    // the blade: rows of a diamond section (edges in the trident's plane, a ridge front and back)
    const y0 = P.top - 0.3, L = P.blade + 0.3, N = 16, pos = [], idx = [];
    for (let k = 0; k <= N; k++) {
      const s = k / N, w = s < 0.22 ? 0.72 + (P.half - 0.72) * smooth(0, 0.22, s) : P.half * Math.pow(Math.max(0, 1 - (s - 0.22) / 0.78), 1.15);
      const t = Tr.blade * Math.pow(Math.min(1, w / P.half), 0.6), y = y0 + L * s;
      pos.push(X, y, z - w, X + t, y, z, X, y, z + w, X - t, y, z);
    }
    for (let k = 0; k < N; k++) for (let q = 0; q < 4; q++) { const a = k * 4 + q, b = k * 4 + ((q + 1) % 4), c = a + 4, d = b + 4; idx.push(a, c, b, b, c, d); }
    idx.push(0, 1, 2, 0, 2, 3);
    parts.push(noRune(geo(pos, idx).toNonIndexed()));
    // barbs: hooked points at the blade's foot, pointing down and out
    for (const s of [-1, 1]) {
      const sh = new T.Shape();
      sh.moveTo(s * 0.55, y0 + 0.95); sh.lineTo(s * (P.half * 0.95), y0 + 0.4); sh.lineTo(s * (P.half + Tr.barb), y0 - 1.15); sh.lineTo(s * 0.72, y0 - 0.05); sh.closePath();
      const g = new T.ExtrudeGeometry(sh, { depth: 0.34, bevelEnabled: false }).translate(0, 0, -0.17).rotateY(Math.PI / 2);
      // (rotateY: the shape's x -> -z, its depth z -> x)
      g.translate(X, 0, z);
      parts.push(noRune(g));
    }
  }
  const g = merge(parts);
  // colour: gold, verdigris under water (patchy, heavier low down), a salt
  // crust at the waterline, bright gold in the air
  {
    const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let col = [0.93, 0.7, 0.3];
      if (y < 0) {
        const n = 0.5 + 0.5 * noise3(x / 1.4, y / 1.4, z / 1.4) + 0.25 * noise3(x / 0.5, y / 0.5, z / 0.5);
        const v = smooth(0.42, 0.78, n) * Math.min(1, 0.35 + -y / 14);
        col = col.map((q, k) => q + ([0.24, 0.62, 0.52][k] - q) * v);
        const crust = smooth(-6, -0.4, y) * smooth(0.5, -0.2, y) * 0.6;
        col = col.map((q) => q + (0.86 - q) * crust);
        if (y < Tr.base + 5) col = col.map((q, k) => q * (0.6 + 0.4 * smooth(Tr.base, Tr.base + 5, y)) + [0.02, 0.04, 0.03][k]);
      }
      c.setXYZ(i, col[0], col[1], col[2]);
    }
  }
  const mat = std({ vertexColors: true, metalness: 0.3, roughness: 0.3, emissive: 0xff8a2a, emissiveMap: runeTex(), emissiveIntensity: 1.6 }, { caustics: true });
  patch(mat, "trident", {
    uniforms: { uTime: time },
    vHead: "varying float vTY;",
    vBegin: "vTY = transformed.y;",
    fHead: "uniform float uTime; varying float vTY;",
    // a pulse of light rising up the shaft and the prongs (every 2.6 s);
    // under water a warm rim and a faint glow of its own keep it gold
    // through the blue-green (lit by the sea's light alone it reads olive)
    fEmissive: `{ float pulse = 0.25 + 1.1 * pow(0.5 + 0.5 * sin(vTY * 0.42 - uTime * 2.4), 6.0);
      float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5), wet = step(vTY, 0.0);
      totalEmissiveRadiance = totalEmissiveRadiance * pulse + diffuseColor.rgb * vec3(1.0, 0.75, 0.42) * wet * (0.2 + 0.85 * rim); }`,
  });
  const tm = mesh(both, g, mat, { name: "trident", solid: true });
  tm.castShadow = true;
  // barnacles on the lower shaft (a few cm proud: scenery)
  {
    const cone = new T.CylinderGeometry(0.035, 0.09, 0.09, 7, 1).translate(0, 0.045, 0);
    tint(cone, 0xcfc6b0);
    const items = [], r = seeded(61);
    for (let i = 0; i < 260; i++) {
      const y = Tr.base + 1.5 + Math.pow(r(), 1.6) * 11, a = r() * Math.PI * 2;
      items.push([X + Math.cos(a) * (Tr.shaftR - 0.04), y, Z + Math.sin(a) * (Tr.shaftR - 0.04), a, 0.6 + r() * 1.1]);
    }
    const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), N = new T.Vector3(), up = new T.Vector3(0, 1, 0);
    instancedChunks(deep, cone, std({ vertexColors: true, roughness: 0.9 }, { caustics: true }), items, (im, i, [x, y, z, a, s]) => {
      N.set(Math.cos(a), 0, Math.sin(a)); Q.setFromUnitVectors(up, N);
      M.compose(P.set(x, y, z), Q, S.set(s, s, s)); im.setMatrixAt(i, M);
    }, { cell: 400 });
  }
  // where it struck: the seabed cracked open round the shaft, glowing; a ring of broken rock
  {
    let r = seeded(73);
    const strips = [];
    const floorY = (x, z) => world.floorAt(x, z) + 0.06;
    const crack = (x, z, a, len, w, depth) => {
      let px = x, pz = z;
      const pts = [];
      for (let s = 0; s <= len; s += 0.6) { pts.push([px, pz, w * (1 - 0.7 * s / len) + 0.02]); a += (r() - 0.5) * 0.5; px += Math.cos(a) * 0.6; pz += Math.sin(a) * 0.6; if (depth < 2 && r() < 0.08) crack(px, pz, a + (r() < 0.5 ? 0.9 : -0.9), len * 0.45, w * 0.7, depth + 1); }
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0, w0] = pts[i], [x1, z1, w1] = pts[i + 1], dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
        strips.push(x0 + nx * w0, floorY(x0 + nx * w0, z0 + nz * w0), z0 + nz * w0, x1 + nx * w1, floorY(x1 + nx * w1, z1 + nz * w1), z1 + nz * w1, x1 - nx * w1, floorY(x1 - nx * w1, z1 - nz * w1), z1 - nz * w1);
        strips.push(x0 + nx * w0, floorY(x0 + nx * w0, z0 + nz * w0), z0 + nz * w0, x1 - nx * w1, floorY(x1 - nx * w1, z1 - nz * w1), z1 - nz * w1, x0 - nx * w0, floorY(x0 - nx * w0, z0 - nz * w0), z0 - nz * w0);
      }
    };
    const starts = [];
    for (let k = 0; k < 11; k++) { const a = (k / 11) * Math.PI * 2 + r() * 0.4; starts.push([X + Math.cos(a) * (Tr.shaftR + 0.4), Z + Math.sin(a) * (Tr.shaftR + 0.4), a, 6 + r() * 8]); }
    const seed = r() * 1e6;
    const draw = (w, name, mat, lift) => {
      strips.length = 0;
      const rs = seeded(Math.floor(seed)); const r0 = r; r = rs;
      for (const [x, z, a, len] of starts) crack(x, z, a, len, w, 0);
      r = r0;
      const g = geo(strips.map((v, i) => (i % 3 === 1 ? v + lift : v)), null);
      const m = mesh(deep, g, mat, { cast: false, name });
      m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2;
      return m;
    };
    draw(0.42, "trident-fissures", std({ color: 0x1c1712, roughness: 1 }), 0.0);
    draw(0.11, "trident-cracks", orichalcum(time, { color: 0xff5a12, k: 1.8 }), 0.02);
    // the heaved-up rock round the shaft (under 1.2 m: scenery)
    const rocks = [];
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = 2.0 + r() * 3.2, x = X + Math.cos(a) * d, z = Z + Math.sin(a) * d, s = 0.35 + r() * 0.55;
      rocks.push(tint(new T.DodecahedronGeometry(s, 0).scale(1.2, 0.7 + r() * 0.5, 1).rotateY(r() * 6).rotateZ((r() - 0.5) * 0.6).translate(x, world.floorAt(x, z) + s * 0.25, z), 0x6d665a, 0.8 + r() * 0.4));
    }
    mesh(deep, merge(rocks), std({ vertexColors: true, roughness: 0.95 }, { caustics: true }), { name: "trident-rubble" });
  }
  // bubbles streaming up from the cracks (and three vents in the ruins)
  bubbleVents(deep, time, renderer, updaters, [
    [X + 3.2, Z + 2.1, 40], [X - 2.6, Z - 3.4, 34], [X + 1.2, Z - 5.5, 28], [X - 4.5, Z + 4.4, 26], [X + 6.5, Z - 1.2, 22],
    [96, -300, 18], [132, -332, 22], [-40, -340, 20], [70, -360, 16],
  ]);
}

// columns of bubbles from the seabed up to the surface (GPU: each bubble's
// height is the time, wrapped)
function bubbleVents(root, time, renderer, updaters, vents) {
  const per = 30, n = vents.length * per, pos = new Float32Array(n * 3), aV = new Float32Array(n * 4), r = seeded(31);
  let i = 0;
  const top = -0.6;
  for (const [x, z, k] of vents) for (let q = 0; q < Math.min(per, k); q++, i++) {
    pos.set([x + (r() - 0.5) * 0.6, TRENCH_FLOOR + 0.2, z + (r() - 0.5) * 0.6], 3 * i);
    aV.set([r(), 1.1 + r() * 0.9, top - TRENCH_FLOOR, 0.2 + r() * 0.5], 4 * i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos.slice(0, i * 3), 3));
  g.setAttribute("aV", new T.BufferAttribute(aV.slice(0, i * 4), 4));
  g.boundingSphere = new T.Sphere(new T.Vector3(40, -20, -320), 200);
  const mat = new T.ShaderMaterial({
    uniforms: { uTime: time, uSize: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute vec4 aV; uniform float uTime, uSize; varying float vA;
      void main() {
        float H = aV.z, h = mod(uTime * aV.y + aV.x * H, H);
        vec3 p = position + vec3(sin(uTime * 2.3 + aV.x * 40.0) * aV.w * (0.2 + h * 0.03), h, cos(uTime * 1.9 + aV.x * 31.0) * aV.w * (0.2 + h * 0.03));
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = uSize * (0.07 + 0.1 * h / H) / max(d, 0.5);
        vA = smoothstep(0.0, 1.5, h) * smoothstep(H, H - 2.0, h) * exp(-d / 55.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q); float a = smoothstep(0.5, 0.4, r) * (0.18 + 0.82 * smoothstep(0.2, 0.44, r)); a += smoothstep(0.12, 0.0, length(q + vec2(0.14, 0.14))) * 0.9;
        gl_FragColor = vec4(vec3(0.88, 0.98, 1.0), a * vA * 0.85); }`,
    transparent: true, depthWrite: false,
  });
  const pts = new T.Points(g, mat);
  pts.name = "vents"; pts.renderOrder = 2;
  root.add(pts);
  updaters.push((dt, t, camera) => {
    const H = renderer?.domElement?.height ?? 900;
    if (camera?.isPerspectiveCamera) mat.uniforms.uSize.value = H / (2 * Math.tan((camera.fov * Math.PI) / 360));
  });
}

// ---------------------------------------------------------------- orichalcum in the temple and the gateway
function drawInlays(root, world, ori) {
  const parts = [], Tm = TEMPLE;
  // bands round the top step and the stylobate's edge
  const band = (w, d, y0, y1) => { for (const [x, z, ww, dd] of [[Tm.x, Tm.z - d / 2, w, 0.06], [Tm.x, Tm.z + d / 2, w, 0.06], [Tm.x - w / 2, Tm.z, 0.06, d], [Tm.x + w / 2, Tm.z, 0.06, d]]) parts.push(boxG(x, z, ww, dd, y0, y1)); };
  band(64.02, 36.02, Tm.stylobate - 0.55, Tm.stylobate - 0.25);
  band(68.02, 40.02, TRENCH_FLOOR + 1.55, TRENCH_FLOOR + 1.8);
  // a collar on every temple column, a third of the way up
  for (const c of TEMPLE_COLUMNS) {
    const y = Tm.stylobate + 3.2, r = (c.r ?? 1.1) * 0.99;
    if (c.top < y + 0.5) continue;
    parts.push(new T.CylinderGeometry(r * 1.005, r * 1.005, 0.45, 24, 1, true).translate(c.x, y, c.z));
  }
  // the east gable: a sun with a trident in it, inlaid in the pediment's face
  {
    const x = 69 + 1.31, y0 = Tm.entTop + 0.01, z = Tm.z;
    const ring = new T.RingGeometry(1.25, 1.55, 40).rotateY(Math.PI / 2).translate(x, y0 + 2.25, z);
    parts.push(ring);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; parts.push(new T.PlaneGeometry(0.16, 0.5).translate(0, 1.85, 0).rotateZ(a).rotateY(Math.PI / 2).translate(x, y0 + 2.25, z)); }
    parts.push(new T.PlaneGeometry(0.12, 2.0).rotateY(Math.PI / 2).translate(x, y0 + 2.15, z));
    for (const dz of [-0.5, 0, 0.5]) parts.push(new T.PlaneGeometry(0.1, 0.55).rotateY(Math.PI / 2).translate(x, y0 + 2.9, z + dz));
    parts.push(new T.PlaneGeometry(0.1, 1.1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, y0 + 2.62, z));
    // and running waves along both long friezes' faces
    for (const [x, zz, w] of [[40, tz(-485), 58], [19.6, tz(-455), 19.4], [58.5, tz(-455), 23.2]]) for (const s of [-1, 1]) parts.push(boxG(x, zz + s * 1.17, w, 0.04, Tm.colTop + 2.15, Tm.colTop + 2.3));
  }
  // the gateway: its piers banded, the lintel's edge
  {
    const G = GATEWAY, half = G.open / 2;
    for (const s of [-1, 1]) for (const y of [-34, -28]) parts.push(boxG(G.x, G.z + s * (half + 4), G.w + 0.02, 8.02, y, y + 0.35));
    parts.push(boxG(G.x, G.z, G.w - 0.36, G.open + 15.64, G.top + 1.45, G.top + 1.62));
  }
  mesh(root, merge(parts), ori, { cast: false, name: "orichalcum" });
}

// Plato's rings: the city stood inside three rings of water; traced here as
// low kerbs on the seabed with orichalcum along their tops, broken wherever
// a ruin, the rock or the slope is (low: scenery)
function drawRings(root, world, time) {
  const stone = [], glow = [];
  const cx = TEMPLE.x, cz = TEMPLE.z;
  for (const R of [58, 82, 106]) {
    const n = Math.round((2 * Math.PI * R) / 1.5);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * R, z0 = cz + Math.sin(a0) * R, x1 = cx + Math.cos(a1) * R, z1 = cz + Math.sin(a1) * R;
      const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, f = world.floorAt(xm, zm);
      if (trenchSD(xm, zm) > -4 || f > TRENCH_FLOOR + 2.5 || world.groundHeight(xm, zm) > f + 0.3 || world.solidAt(xm, f + 1.8, zm, 1.0)) continue;
      if (noise2(xm / 9, zm / 9) > 0.45) continue;     // buried here and there
      const y0 = Math.min(world.floorAt(x0, z0), world.floorAt(x1, z1)) - 0.3, y1 = Math.max(world.floorAt(x0, z0), world.floorAt(x1, z1));
      const rot = -Math.atan2(z1 - z0, x1 - x0), L = Math.hypot(x1 - x0, z1 - z0) + 0.02;
      stone.push(tint(boxG(xm, zm, L, 1.2, y0, y1 + 0.35, rot), 0xb9b09c, 0.85 + 0.15 * noise2(xm, zm)));
      glow.push(boxG(xm, zm, L, 0.22, y1 + 0.35, y1 + 0.39, rot));
    }
  }
  mesh(root, merge(stone), std({ vertexColors: true, roughness: 0.9 }, { caustics: true }), { name: "plato-rings", cast: false });
  mesh(root, merge(glow), orichalcum(time, { color: 0xff9a40, k: 1.3 }), { name: "plato-rings-glow", cast: false });
}

// ---------------------------------------------------------------- the trireme
function drawWreck(root, world) {
  const W = WRECK, L = W.len / 2;
  const hullPos = [], hullUV = [], hullIdx = [];
  // the hull: sections along u, round the bilge from gunwale to gunwale;
  // a hole on the (raised) port side amidships, its ribs showing
  const NU = 70, NT = 14;
  const hole = (u, t) => u > -5 && u < 1.5 && t > 0.62 && t < 0.97 - 0.05 * Math.abs(u + 2);
  for (let i = 0; i <= NU; i++) {
    const u = -L + (2 * L * i) / NU, sec = wreckSection(u);
    for (let j = 0; j <= NT; j++) {
      const th = -Math.PI / 2 + (Math.PI * j) / NT, v = sec.half * Math.sin(th), y = sec.top * (1 - Math.pow(Math.cos(th), 0.55));
      const p = wreckToWorld(u, -v, y);
      hullPos.push(p.x, p.y, p.z); hullUV.push(u / 4, (j / NT) * 3.2);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NT; j++) {
    const u = -L + (2 * L * (i + 0.5)) / NU, t = (j + 0.5) / NT;
    if (hole(u, t)) continue;
    const a = i * (NT + 1) + j, b = a + NT + 1;
    hullIdx.push(a, b, a + 1, a + 1, b, b + 1);
    hullIdx.push(a, a + 1, b, a + 1, b + 1, b);     // the inside (the planks are thin)
  }
  const hull = geo(hullPos, hullIdx, { uv: [hullUV, 2] });
  const wood = std({ map: woodTex(), roughness: 0.92, color: 0xe2cfaa }, { caustics: true });
  mesh(root, hull, wood, { name: "wreck", solid: true });
  const parts = [], bronze = [], dark = [];
  const W2 = (u, v, y) => { const p = wreckToWorld(u, v, y); return new T.Vector3(p.x, p.y, p.z); };
  const beam = (a, b, r, list = parts) => { const d = b.clone().sub(a), l = d.length(); const g = new T.CylinderGeometry(r, r, l, 6); g.translate(0, l / 2, 0).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z); list.push(g); };
  // the gunwale rails, the outrigger box with its oar ports, the thwarts (benches)
  for (const s of [-1, 1]) {
    const rail = [];
    for (let u = -L + 0.5; u <= L - 0.5; u += 1) { const sec = wreckSection(u); rail.push(W2(u, s * (sec.half - 0.08), sec.top + 0.1)); }
    for (let i = 0; i < rail.length - 1; i++) beam(rail[i], rail[i + 1], 0.12);
  }
  for (let u = -L + 3; u < L - 3; u += 1.6) { const sec = wreckSection(u); if (u > -5.2 && u < 1.8) continue; beam(W2(u, -(sec.half - 0.15), sec.top - 0.55), W2(u, sec.half - 0.15, sec.top - 0.55), 0.09); }
  // ribs in the hole
  for (let u = -5; u <= 1.5; u += 0.9) {
    const sec = wreckSection(u), pts = [];
    for (let j = 0; j <= 10; j++) { const th = -Math.PI / 2 + (Math.PI * j) / 10, v = (sec.half - 0.06) * Math.sin(th), y = sec.top * (1 - Math.pow(Math.cos(th), 0.55)); pts.push(W2(u, -v, Math.max(0.05, y))); }
    for (let i = 0; i < pts.length - 1; i++) beam(pts[i], pts[i + 1], 0.1);
  }
  // oar stubs in their ports (three banks), short: the rest lie broken on the seabed
  const r = seeded(29);
  for (const s of [-1, 1]) for (let bank = 0; bank < 3; bank++) for (let u = -L + 5 + bank * 0.5; u < L - 5; u += 1.5) {
    if (r() < 0.45) continue;
    const sec = wreckSection(u), y = sec.top - 0.45 - bank * 0.55, v = s * (sec.half - 0.1 - bank * 0.08);
    beam(W2(u, v * 0.9, y), W2(u - 0.1, v + s * 0.35, y + 0.08), 0.055);
  }
  // the stern's fan: five curling planks; the bow post
  for (let k = -2; k <= 2; k++) {
    const v = k * 0.16, sec0 = wreckSection(-L), pts = [[-L + 0.6, sec0.top - 0.2], [-L - 0.4, sec0.top + 1.2], [-L - 0.7, sec0.top + 2.8 + k * 0.1], [-L - 0.1, sec0.top + 4.0], [-L + 1.0, sec0.top + 4.25 - Math.abs(k) * 0.12], [-L + 1.6, sec0.top + 3.7]];
    const curve = new T.CatmullRomCurve3(pts.map(([u, y]) => W2(u, v, y)));
    parts.push(new T.TubeGeometry(curve, 24, 0.09, 6, false));
  }
  { const sec = wreckSection(L - 0.6); beam(W2(L - 1.5, 0, sec.top - 0.6), W2(L - 0.2, 0, sec.top + 1.5), 0.2); }
  // the ram: a bronze wedge with three fins, at the waterline of the bow
  {
    const N = 6, pos = [], idx = [];
    for (let k = 0; k <= N; k++) { const s = k / N, u = L - 0.2 + 2.7 * s, hw = 0.55 * (1 - 0.55 * s), y0 = 0.12 + 0.1 * s, y1 = 0.85 - 0.35 * s; for (const [v, y] of [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]]) { const p = W2(u, v, y); pos.push(p.x, p.y, p.z); } }
    for (let k = 0; k < N; k++) for (let q = 0; q < 4; q++) { const a = k * 4 + q, b = k * 4 + ((q + 1) % 4); idx.push(a, b, a + 4, b, b + 4, a + 4); }
    idx.push(N * 4, N * 4 + 1, N * 4 + 2, N * 4, N * 4 + 2, N * 4 + 3);
    bronze.push(geo(pos, idx).toNonIndexed());
  }
  // the painted eye on both bows
  {
    const eyes = [];
    for (const s of [-1, 1]) {
      const u = L - 2.6, sec = wreckSection(u), y = sec.top - 0.75, v = s * (sec.half + 0.03);
      const c = W2(u, v, y), a = W2(u + 1, v, y), up = W2(u, v, y + 1);
      const fwd = a.clone().sub(c).normalize(), upv = up.clone().sub(c).normalize(), nrm = new T.Vector3().crossVectors(fwd, upv).multiplyScalar(s);
      const g = new T.PlaneGeometry(1.5, 0.75);
      const m = new T.Matrix4().makeBasis(fwd.multiplyScalar(s), upv, nrm).setPosition(c.clone().addScaledVector(nrm, 0.04));
      eyes.push(g.applyMatrix4(m));
    }
    const em = std({ map: eyeTex(), transparent: true, alphaTest: 0.4, roughness: 0.8, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }, { caustics: true });
    mesh(root, merge(eyes), em, { cast: false, name: "wreck-eye" });
  }
  mesh(root, merge(parts), std({ color: 0x6b5a44, roughness: 0.9 }, { caustics: true }), { name: "wreck-timber", solid: true });
  mesh(root, merge(bronze), std({ color: 0x4f8a72, roughness: 0.5, metalness: 0.5, emissive: 0x0b1a12 }, { caustics: true }), { name: "wreck-ram", solid: true });
  // on the seabed beside it: the fallen mast and its torn sail, broken oars
  const bed = [], sail = [];
  const fy = (x, z) => world.floorAt(x, z);
  {
    const a = W2(-3, 3.5, 0), dir = new T.Vector3(Math.cos(-0.45), 0, Math.sin(-0.45));
    const m0 = new T.Vector3(a.x - 2, 0, W.z + 5.5), m1 = m0.clone().addScaledVector(dir.set(Math.cos(0.12), 0, Math.sin(0.12)), 13);
    m0.y = fy(m0.x, m0.z) + 0.2; m1.y = fy(m1.x, m1.z) + 0.2;
    beam(m0, m1, 0.22, bed);
    // the sail: a sheet draped over the seabed beside the mast
    const nu = 14, nv = 8, pos = [], uv = [], idx = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const t = i / nu, s = j / nv, p = m0.clone().addScaledVector(dir, 1 + t * 11).add(new T.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.4 + s * 6.5));
      p.y = fy(p.x, p.z) + 0.08 + 0.18 * Math.max(0, Math.sin(t * 9 + s * 5)) * (1 - s * 0.5);
      pos.push(p.x, p.y, p.z); uv.push(t, s);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a2 = i * (nv + 1) + j, b = a2 + nv + 1; idx.push(a2, a2 + 1, b, b, a2 + 1, b + 1); }
    sail.push(geo(pos, idx, { uv: [uv, 2] }));
    for (let k = 0; k < 16; k++) {
      const x = W.x + (r() - 0.5) * 36, z = W.z + 4.5 + r() * 5, a2 = r() * Math.PI, l = 2 + r() * 4.5;
      const p0 = new T.Vector3(x, fy(x, z) + 0.08, z), p1 = new T.Vector3(x + Math.cos(a2) * l, 0, z + Math.sin(a2) * l); p1.y = fy(p1.x, p1.z) + 0.08;
      beam(p0, p1, 0.06, bed);
    }
  }
  mesh(root, merge(bed), std({ color: 0x5e4e3a, roughness: 0.95 }, { caustics: true }), { name: "wreck-bed" });
  mesh(root, merge(sail), std({ map: sailTex(), roughness: 0.95, side: T.DoubleSide, transparent: true, alphaTest: 0.3 }, { caustics: true }), { cast: false, name: "wreck-sail" });
  drawTreasure(root, world, r);
}

// the trireme's cargo: a chest spilling gold, amphorae on the seabed
function drawTreasure(root, world, r) {
  const fy = (x, z) => world.floorAt(x, z);
  const C = { x: 71, z: -272, rot: 0.5 };
  const cy = fy(C.x, C.z) - 0.05;
  const chest = [], gold = [], amph = [];
  // the chest: a box, iron straps, its lid thrown back
  {
    const at = (g) => g.rotateY(C.rot).translate(C.x, cy, C.z);
    chest.push(at(tint(boxG(0, 0, 1.5, 0.9, 0, 0.75), 0x5c4127)));
    chest.push(at(tint(new T.CylinderGeometry(0.45, 0.45, 1.5, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-1.9).translate(0, 0.75 + 0.42, -0.52), 0x5c4127)));
    for (const x of [-0.55, 0.55]) chest.push(at(tint(boxG(x, 0, 0.08, 0.92, -0.01, 0.77), 0x2c2a26)));
    // the gold heaped inside and spilled out (coins: flat discs)
    for (let i = 0; i < 26; i++) gold.push(at(new T.SphereGeometry(0.1 + r() * 0.06, 8, 6).scale(1, 0.6, 1).translate((r() - 0.5) * 1.2, 0.72 + r() * 0.12, (r() - 0.5) * 0.65)));
  }
  const coin = new T.CylinderGeometry(0.07, 0.07, 0.015, 10).translate(0, 0.008, 0);
  const coins = [];
  for (let i = 0; i < 240; i++) {
    const d = Math.pow(r(), 1.7) * 4.5, a = C.rot + Math.PI * 0.5 + (r() - 0.5) * 1.6;
    const x = C.x + Math.cos(a) * d + (r() - 0.5) * 0.5, z = C.z + Math.sin(a) * d + (r() - 0.5) * 0.5;
    coins.push([x, fy(x, z) + 0.01, z, r() * 6, (r() - 0.5) * 0.5]);
  }
  // amphorae: a tall jar with two handles, lying or half buried
  const jar = (() => {
    const prof = [[0, 0], [0.06, 0.02], [0.17, 0.25], [0.21, 0.5], [0.19, 0.7], [0.1, 0.86], [0.07, 0.95], [0.08, 1.1], [0.06, 1.12]].map(([a, b]) => new T.Vector2(a, b));
    const body = new T.LatheGeometry(prof, 14);
    const handles = [-1, 1].map((s) => new T.TorusGeometry(0.1, 0.022, 5, 10, Math.PI).rotateZ(-Math.PI / 2).translate(s * 0.08, 0.97, 0).scale(1, 1, 1));
    return merge([body, ...handles]);
  })();
  const jars = [];
  const spots = [[C.x - 6, C.z + 1], [C.x - 2, C.z - 4], [52, -268], [30, -270], [22, -281], [-12, -296], [8, -292], [-40, -292], [-48, -318], [85, -282], [100, -330], [120, -282]];
  for (const [sx, sz] of spots) for (let k = 0; k < 4; k++) {
    const x = sx + (r() - 0.5) * 5, z = sz + (r() - 0.5) * 5;
    if (world.groundHeight(x, z) > fy(x, z) + 0.3) continue;
    jars.push([x, fy(x, z), z, r() * 6, r() < 0.7]);
  }
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), P = new T.Vector3();
  instancedChunks(root, coin, std({ color: 0xffc94a, metalness: 0.9, roughness: 0.25, emissive: 0x4a2c00 }, { caustics: true }), coins, (im, i, [x, y, z, a, tilt]) => { Q.setFromEuler(E.set(tilt, a, tilt * 0.6)); M.compose(P.set(x, y, z), Q, S.set(1, 1, 1)); im.setMatrixAt(i, M); }, { cell: 400 });
  instancedChunks(root, jar, std({ color: 0xb7683e, roughness: 0.85 }, { caustics: true }), jars, (im, i, [x, y, z, a, lying]) => {
    Q.setFromEuler(lying ? E.set(0, a, Math.PI / 2 - 0.15) : E.set(0.12, a, 0.08));
    M.compose(P.set(x, y + (lying ? 0.17 : -0.25), z), Q, S.set(1.2, 1.2, 1.2)); im.setMatrixAt(i, M);
    im.setColorAt(i, new T.Color().setHSL(0.05 + ((i * 0.37) % 0.04), 0.5, 0.36 + ((i * 0.61) % 0.12)));
  }, { cell: 400 });
  mesh(root, merge(chest), std({ vertexColors: true, roughness: 0.85 }, { caustics: true }), { name: "chest" });
  mesh(root, merge(gold), std({ color: 0xffc94a, metalness: 0.9, roughness: 0.2, emissive: 0x7a4a08 }, { caustics: true }), { name: "chest-gold" });
}

// ---------------------------------------------------------------- the giant clam and its pearl
// A scallop-like pair of shells (the storybook pearl clam), 5 m across:
// the lower one a fluted bowl on the seabed, the lid hinged at the back,
// opening and nearly shutting every 9 s; a frilled mantle inside, the pearl on it.
function drawClam(root, world, time) {
  const C = CLAM, y = world.floorAt(C.x, C.z) - 0.2;
  const hw = C.w / 2 - 0.3, hd = C.d - 0.45, back = -(C.d / 2 - 0.2);
  const shell = (lid) => {
    const nu = 48, nv = 14, pos = [], idx = [], col = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = (i / nu) * Math.PI, s = j / nv;                   // round the rim from the hinge; out from it
      const rib = Math.cos(a * 14), rr = s * (1 + 0.05 * rib * s);
      const x = Math.cos(a) * rr * hw, z = back + Math.sin(a) * rr * hd;
      // a bowl: deepest a third of the way out, its rim at 0; ribs stand up from it
      const bowl = 1.05 * Math.sin(Math.PI * Math.min(1, s * 0.95 + 0.05)) * (0.7 + 0.3 * Math.sin(a)) + 0.09 * rib * s;
      pos.push(x, (lid ? 1 : -1) * bowl, z);
      const k = 0.8 + 0.2 * rib, edge = smooth(0.82, 1, s);
      const base = lid ? [0.86, 0.8, 0.7] : [0.8, 0.74, 0.64];
      col.push(...base.map((q, n) => (q * k) * (1 - edge * 0.55) + [0.55, 0.3, 0.45][n] * edge * 0.55));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1, a, a + 1, b, a + 1, b + 1, b); }
    return geo(pos, idx, { color: [col, 3] });
  };
  const lower = shell(false), upper = shell(true);
  const g = merge([lower, upper]);
  const n = g.attributes.position.count, lid = new Float32Array(n);
  lid.fill(1, n / 2);                         // (the lid is the second half)
  g.setAttribute("aLid", new T.BufferAttribute(lid, 1));
  const m = std({ vertexColors: true, roughness: 0.5, side: T.DoubleSide }, { caustics: true });
  // the lid: hinged on its back edge (z = back), open 0.25-0.85 rad
  patch(m, "clam", {
    uniforms: { uTime: time },
    vHead: "uniform float uTime; attribute float aLid;",
    vBegin: `if (aLid > 0.5) { float o = 0.25 + 0.6 * smoothstep(-0.7, 0.7, sin(uTime * 0.7)); float hz = ${back.toFixed(3)};
      float dz = transformed.z - hz, dy = transformed.y; transformed.z = hz + dz * cos(o) - dy * sin(o); transformed.y = dz * sin(o) + dy * cos(o); }`,
  });
  const place = (geom) => geom.rotateY(C.rot).translate(C.x, y + 1.05, C.z);
  const cm = mesh(root, place(g), m, { name: "clam", solid: true });
  // (for the tests: the hinge, and the frame the shells were placed in)
  cm.userData.lid = { hz: back, open: [0.25, 0.85], origin: [C.x, y + 1.05, C.z], rot: C.rot };
  // the mantle: a frilled lining in the bowl (blue-green with bright spots)
  {
    const mg = new T.CircleGeometry(1, 40, 0, Math.PI).rotateX(-Math.PI / 2);
    const p = mg.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z), a = Math.atan2(-z, x);
      p.setXYZ(i, x * hw * 0.86, -0.12 + 0.12 * Math.sin(a * 22) * rr, back + 0.1 - z * hd * 0.86);
      const spot = Math.sin(x * 23) * Math.sin(z * 19) > 0.6 ? 1 : 0;
      c.set(spot ? [0.5, 0.95, 1.0] : [0.08 + 0.2 * rr, 0.45 + 0.2 * rr, 0.62 + 0.1 * rr], 3 * i);
    }
    mg.setAttribute("color", new T.BufferAttribute(c, 3)); mg.computeVertexNormals();
    mesh(root, place(mg), std({ vertexColors: true, emissive: 0x0b5f7a, emissiveIntensity: 0.5, roughness: 0.35, side: T.DoubleSide }, { caustics: true }), { name: "clam-mantle", cast: false });
  }
  // the pearl: big as a beach ball, glowing; a soft halo round it
  const pc = new T.Vector3(0, 0.38, back + hd * 0.42).applyAxisAngle(new T.Vector3(0, 1, 0), C.rot).add(new T.Vector3(C.x, y + 1.05, C.z));
  const pearl = new T.Mesh(new T.SphereGeometry(0.5, 32, 20).translate(pc.x, pc.y, pc.z), std({ color: 0xfff4ea, emissive: 0xffe2c4, emissiveIntensity: 0.9, roughness: 0.12, metalness: 0.15 }));
  pearl.name = "pearl"; root.add(pearl);
  const halo = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(64, 64, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,240,215,0.75)"); gr.addColorStop(0.3, "rgba(255,225,185,0.25)"); gr.addColorStop(1, "rgba(255,220,170,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, w); }, { repeat: false }), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: true }));
  halo.position.copy(pc); halo.scale.setScalar(4.2); halo.name = "pearl-halo";
  root.add(halo);
}

// ---------------------------------------------------------------- kelp: stipes with fronds, swaying
function drawKelp(root, world, time) {
  const r = seeded(4040);
  // one plant, 1 m tall (scaled to 8-20 m): a stipe that wanders a little
  // and 30 long blades up it, each on a gas bladder, rising and drooping
  // at their tips; a blade flutters (aFlut 0..1). x and z are in metres
  // (divided by 12 below: the instance scales them by 12)
  const pos = [], col = [], flut = [], idx = [];
  const add = (p, c, f) => { pos.push(...p); col.push(...c); flut.push(f); return pos.length / 3 - 1; };
  const bend = (y) => [0.35 * Math.sin(y * 4.1) + 0.2 * Math.sin(y * 9.0), 0.3 * Math.cos(y * 3.3)];
  {
    const n = 4, rows = 16;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, y = j / rows, rr = 0.06 - 0.03 * y, [bx, bz] = bend(y); add([bx + Math.cos(a) * rr, y, bz + Math.sin(a) * rr], [0.3, 0.22, 0.08], 0); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
  }
  for (let k = 0; k < 20; k++) {
    const y = 0.08 + (0.9 * k) / 19, a = k * 2.39996, len = 1.1 + 0.6 * Math.abs(Math.sin(k * 1.7)), w = 0.16 + 0.06 * Math.sin(k * 2.1);
    const [bx, bz] = bend(y), dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    // the bladder: a small diamond of four faces
    { const c = [0.55, 0.45, 0.14], b0 = add([bx + dx * 0.02, y - 0.004, bz + dz * 0.02], c, 0), b1 = add([bx + dx * 0.12 + px * 0.05, y, bz + dz * 0.12 + pz * 0.05], c, 0.05), b2 = add([bx + dx * 0.12 - px * 0.05, y, bz + dz * 0.12 - pz * 0.05], c, 0.05), b3 = add([bx + dx * 0.2, y + 0.004, bz + dz * 0.2], c, 0.1); idx.push(b0, b1, b3, b0, b3, b2); }
    const base = [];
    for (let s = 0; s <= 5; s++) {
      const t = s / 5, along = 0.2 + len * t, rise = (0.25 * Math.sin(Math.PI * 0.6 * t) - 0.18 * t * t) / 14;
      const ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)), 0.7) * (1 + 0.18 * Math.sin(s * 2.7 + k));
      const cx = bx + dx * along, cz = bz + dz * along, cy = y + rise, ruffle = 0.06 * Math.sin(s * 3.1 + k) / 14;
      const shade = 0.85 + 0.35 * t;
      base.push(add([cx + px * ww, cy + ruffle, cz + pz * ww], [0.4 * shade, 0.32 * shade, 0.08], t), add([cx - px * ww, cy - ruffle, cz - pz * ww], [0.36 * shade, 0.3 * shade, 0.08], t));
    }
    for (let q = 0; q < 5; q++) { const [a1, b1] = [base[2 * q], base[2 * q + 1]], [a2, b2] = [base[2 * q + 2], base[2 * q + 3]]; idx.push(a1, a2, b1, b1, a2, b2); }
  }
  const kelpGeo = new T.BufferGeometry();
  kelpGeo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  kelpGeo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  kelpGeo.setAttribute("aFlut", new T.Float32BufferAttribute(flut, 1));
  kelpGeo.setIndex(idx);
  const kelp = [];
  const groves = [[120, -405, 18], [-30, -362, 14], [195, -330, 16], [-40, -268, 12], [130, -272, 14], [10, -420, 16], [-62, -275, 10], [168, -288, 10]];
  const near = (x, z) => CAVE_LINE.some((p) => Math.hypot(x - p.x, z - p.z) < 12);
  for (const [cx, cz, R] of groves) for (let i = 0; i < 80; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const g = world.groundHeight(x, z);
    if (g > -6 || near(x, z) || g > world.floorAt(x, z) + 0.5 || world.solidAt(x, g + 3, z, 1.5)) continue;
    kelp.push([x, g, z, Math.min(-g - 3, 9 + r() * 14), r() * 6.28, 0.85 + r() * 0.4]);
  }
  const mat = std({ vertexColors: true, roughness: 0.6, side: T.DoubleSide, emissive: 0x160f02 }, { caustics: true });
  patch(mat, "kelp3d", {
    uniforms: { uTime: time },
    vHead: "uniform float uTime; attribute float aFlut;",
    vBegin: `{ float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23, y = position.y, k = pow(y, 1.4);
      transformed.x += sin(uTime * 0.55 + ph + y * 1.6) * 0.075 * k + sin(uTime * 2.1 + ph * 3.0 + y * 9.0) * 0.012 * aFlut;
      transformed.z += cos(uTime * 0.47 + ph * 1.3 + y * 1.2) * 0.06 * k + cos(uTime * 1.8 + ph * 2.0 + y * 7.0) * 0.012 * aFlut;
      transformed.y += sin(uTime * 2.4 + ph + y * 11.0) * 0.006 * aFlut; }`,
  });
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
  // the instance scales x and z by 12 (the fronds' reach and the sway in
  // metres); the geometry's x and z are divided by 12 to match
  {
    const p = kelpGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) / 12); p.setZ(i, p.getZ(i) / 12); }
    kelpGeo.computeVertexNormals();
  }
  instancedChunks(root, kelpGeo, mat, kelp, (im, i, [x, y, z, h, a, s]) => { Q.setFromAxisAngle(Y, a); M.compose(P.set(x, y - 0.1, z), Q, S.set(12 * s, h, 12 * s)); im.setMatrixAt(i, M); }, { cell: 80 });
}

// ---------------------------------------------------------------- the cave: crystals, line arrows
function drawCaveDecor(root, world, time) {
  const R = world.sea.rock, r = seeded(2718);
  // spots on the walls: from points along the line, out sideways and up
  // until the rock (the first solid within 14 m), not near the drone's 6 m
  const spots = [];
  for (let i = 1; i < CAVE_LINE.length - 3; i++) {
    const a = CAVE_LINE[i], b = CAVE_LINE[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
    for (let t = 0; t < L; t += 2.2) {
      const cx = a.x + ((b.x - a.x) * t) / L, cz = a.z + ((b.z - a.z) * t) / L, cy = a.y + ((b.y - a.y) * t) / L;
      for (let k = 0; k < 3; k++) {
        const th = r() * Math.PI * 2, el = (r() - 0.35) * 1.4, d = new T.Vector3(Math.cos(th) * Math.cos(el), Math.sin(el), Math.sin(th) * Math.cos(el));
        for (let s = 3.5; s < 14; s += 0.25) {
          const x = cx + d.x * s, y = cy + d.y * s, z = cz + d.z * s;
          if (R.solidAt(x, y, z)) { if (s > 4.2) spots.push({ x: x - d.x * 0.35, y: y - d.y * 0.35, z: z - d.z * 0.35, d }); break; }
        }
      }
    }
  }
  // crystals: clusters of six-sided points, glowing teal or violet
  const prism = (() => { const g = new T.CylinderGeometry(0.11, 0.13, 0.6, 6, 1).translate(0, 0.3, 0); const tip = new T.ConeGeometry(0.11, 0.25, 6).translate(0, 0.725, 0); return merge([g, tip]); })();
  const items = [];
  for (const sp of spots) {
    if (r() < 0.8) continue;
    const n = 3 + Math.floor(r() * 4), into = sp.d.clone().negate(), kind = r() < 0.75 ? 0 : 1;
    for (let k = 0; k < n; k++) {
      const dir = into.clone().add(new T.Vector3((r() - 0.5) * 0.9, (r() - 0.5) * 0.9, (r() - 0.5) * 0.9)).normalize();
      items.push([sp.x + (r() - 0.5) * 0.5, sp.y + (r() - 0.5) * 0.5, sp.z + (r() - 0.5) * 0.5, dir, 0.45 + r() * 0.6, kind]);
    }
  }
  const cm = new T.MeshStandardMaterial({ color: 0x2a4a58, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.15, metalness: 0.2 });
  patch(cm, "crystal", {
    uniforms: { uTime: time },
    vHead: "varying float vCy;",
    vBegin: "vCy = position.y;",
    fHead: "uniform float uTime; varying float vCy;",
    fEmissive: "totalEmissiveRadiance = vColor * (0.45 + 1.4 * smoothstep(0.1, 1.0, vCy)) * (0.75 + 0.25 * sin(uTime * 1.3 + vColor.r * 20.0));",
  });
  const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), Y = new T.Vector3(0, 1, 0), c = new T.Color();
  instancedChunks(root, prism, cm, items, (im, i, [x, y, z, d, s, kind]) => {
    Q.setFromUnitVectors(Y, d); M.compose(P.set(x, y, z), Q, S.set(s, s, s)); im.setMatrixAt(i, M);
    im.setColorAt(i, kind ? c.setRGB(0.75, 0.35, 1.0) : c.setRGB(0.2, 0.95, 0.85));
  }, { cell: 400 });
  // line arrows on the guideline, every 5 m, pointing out (to the portal)
  const arrows = [], line = CAVE_LINE.slice(1, CAVE_LINE.length - 3);
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), ux = -(b.z - a.z) / L, uz = (b.x - a.x) / L, fx = (a.x - b.x) / L, fz = (a.z - b.z) / L;
    for (let t = 2; t < L; t += 5) {
      const x = a.x + ((b.x - a.x) * t) / L + ux * 2.6, z = a.z + ((b.z - a.z) * t) / L + uz * 2.6, yc = a.y + ((b.y - a.y) * t) / L;
      const y = Math.min(world.groundHeight(x, z, yc) + 0.35, yc - 2.5);
      const sh = new T.Shape(); sh.moveTo(0.22, 0); sh.lineTo(-0.12, 0.11); sh.lineTo(-0.12, -0.11); sh.closePath();
      const g = new T.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateY(-Math.atan2(fz, fx)).translate(x, y + 0.06, z);
      arrows.push(g);
    }
  }
  mesh(root, merge(arrows), std({ color: 0xff7a2f, emissive: 0xff5a10, emissiveIntensity: 0.9, side: T.DoubleSide }), { cast: false, name: "line-arrows" });
}

// ============================================================
// Drowned Atlantis's sea life (browser only; called from atlantis-scene.js).
// Cheap on purpose:
//  - fish schools: every fish is placed, turned and its tail beaten in
//    the vertex shader from a few numbers of its own and the time (no
//    per-fish work on the CPU). Each fish swims its own tilted loop round
//    its school's wandering centre (a bait ball, a stream round the
//    trident, a few reef fish over the coral); within 10 m of the drone
//    the fish are pushed away from it, so a school parts round the drone
//    and closes behind it. One draw call a school, a near and a far
//    mesh (fewer triangles past 35 m), none past 130 m (the water hides them).
//  - big animals (turtles, mantas, eagle rays, a reef shark): a handful
//    of instances moved on the CPU along gliding loops (they keep away
//    from the drone too); flippers, wings and tails move in the shader.
//  - jellyfish: a glow (additive) with a beating bell and trailing
//    tentacles, drifting, all in the shader.
//  - an octopus on the temple's broken gable, moray eels in the cave's
//    walls, seahorses by the clam, crabs on the seabed: shader-animated.
// None of it is solid (soft things that move, as fish already were).
// ============================================================

import * as THREE from "three";
import { seeded, merge, tint, std, mesh, canvasTex } from "./atlantis-scene.js";
import { patch } from "./atlantis-props.js";
import { TRIDENT, TEMPLE, CLAM, CAVE_LINE, WRECK, BREACH, ROTUNDA, AVENUE, TRENCH_FLOOR } from "./atlantis.js";

const T = THREE;
const _v = new T.Vector3();

// ---------------------------------------------------------------- fish
// A fish 1 m long along +x (nose at +0.5, tail tip at -0.6), y up: an
// indexed body of rings, then fins (each face twice, both windings).
// aFin: 0 body, 1 fin.
function fishBody(seg, rings) {
  const pos = [], idx = [], fin = [];
  const h = (s) => 0.035 + 0.165 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.85)), 0.7);
  pos.push(0.52, 0.01, 0); fin.push(0);                                  // the nose
  for (let i = 1; i <= rings; i++) {
    const s = i / rings, x = 0.5 - 0.86 * s, hh = h(s), ww = hh * 0.42;
    for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; pos.push(x, Math.sin(a) * hh + 0.01 * (1 - s), Math.cos(a) * ww); fin.push(0); }
  }
  for (let k = 0; k < seg; k++) idx.push(0, 1 + k, 1 + ((k + 1) % seg));
  for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) { const a = 1 + i * seg + k, b = 1 + i * seg + ((k + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  const last = 1 + (rings - 1) * seg;
  pos.push(-0.37, 0, 0); fin.push(0);
  const tip = pos.length / 3 - 1;
  for (let k = 0; k < seg; k++) idx.push(last + k, tip, last + ((k + 1) % seg));
  // fins (triangles in the x-y plane or swept out of it), both sides
  const tri = (a, b, c) => { const i0 = pos.length / 3; pos.push(...a, ...b, ...c); fin.push(1, 1, 1); idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 1); };
  tri([-0.33, 0.035, 0], [-0.62, 0.24, 0], [-0.5, 0.0, 0]);            // the forked tail
  tri([-0.33, -0.035, 0], [-0.5, 0.0, 0], [-0.62, -0.22, 0]);
  tri([0.16, 0.17, 0], [-0.16, 0.13, 0], [-0.05, 0.3, 0]);             // dorsal
  tri([-0.05, -0.15, 0], [-0.22, -0.1, 0], [-0.17, -0.22, 0]);         // anal
  for (const s of [-1, 1]) tri([0.24, -0.04, s * 0.07], [0.1, -0.07, s * 0.2], [0.13, -0.1, s * 0.08]);   // pectorals
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("aFin", new T.Float32BufferAttribute(fin, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const FISH_VERT_HEAD = /* glsl */ `
uniform float uTime; uniform vec3 uDrone;
attribute vec4 aA;   // the school's centre (xyz), this fish's loop radius
attribute vec4 aB;   // phase, angular speed (rad/s), bob, size (m)
attribute vec4 aC;   // loop tilt, loop turn, the centre's wander (m), body height (1: slim)
attribute vec3 aCol1; attribute vec3 aCol2; attribute float aPat; attribute float aFin;
varying vec3 vFL; varying vec3 vC1; varying vec3 vC2; varying float vPat; varying float vFin;
vec3 fishAt(float t) {
  float a = aB.x + t * aB.y;
  float r = aA.w * (1.0 + 0.15 * sin(t * 0.37 + aB.x * 3.0));
  vec3 p = vec3(cos(a) * r, sin(a * 2.0 + aB.x * 5.0) * aB.z, sin(a) * r);
  float cx = cos(aC.x), sx = sin(aC.x); p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  float cy = cos(aC.y), sy = sin(aC.y); p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  float sd = aA.x * 0.13 + aA.z * 0.07;
  p += aA.xyz + vec3(sin(t * 0.031 + sd) * aC.z, sin(t * 0.047 + sd * 2.0) * 0.8, cos(t * 0.026 + sd * 1.7) * aC.z);
  // the drone: pushed away within 10 m (up to 5 m)
  vec3 d = p - uDrone; float L = length(d);
  p += d * (5.0 * smoothstep(10.0, 1.0, L) / max(L, 0.3));
  return p;
}`;
const FISH_NORMAL = /* glsl */ `
vec3 fP = fishAt(uTime), fN = fishAt(uTime + 0.12);
vec3 fF = fN - fP; float fSpd = length(fF) / 0.12; fF = fSpd > 1e-4 ? fF / (fSpd * 0.12) : vec3(1.0, 0.0, 0.0);
vec3 fR = cross(fF, vec3(0.0, 1.0, 0.0)); fR = dot(fR, fR) < 1e-6 ? vec3(0.0, 0.0, 1.0) : normalize(fR);
vec3 fU = cross(fR, fF), fZ = cross(fF, fU);
objectNormal = normalize(fF * objectNormal.x + fU * (objectNormal.y / aC.w) + fZ * objectNormal.z);`;
const FISH_BEGIN = /* glsl */ `
{ vec3 fl = position; fl.y *= aC.w;
  float k = smoothstep(0.2, -0.6, fl.x);
  fl.z += sin(uTime * (7.0 + fSpd * 2.5) + aB.x * 7.0 - fl.x * 7.0) * (0.05 + 0.025 * min(fSpd, 4.0)) * k;
  vFL = position; vC1 = aCol1; vC2 = aCol2; vPat = aPat; vFin = aFin;
  transformed = fP + (fF * fl.x + fU * fl.y + fZ * fl.z) * aB.w; }`;
const FISH_COLOR = /* glsl */ `
{ vec3 c1 = vC1, c2 = vC2; float x = vFL.x, y = vFL.y;
  vec3 back = c1 * 0.5, belly = mix(c1, vec3(0.94, 0.96, 0.96), 0.78);
  vec3 col = mix(belly, mix(c1, back, smoothstep(0.03, 0.16, y)), smoothstep(-0.09, 0.03, y));
  if (vPat > 0.5 && vPat < 1.5) { col = mix(col, c2, smoothstep(0.03, 0.012, abs(y - 0.015)) * step(-0.3, x)); if (x < -0.3) col = c2; }
  else if (vPat > 1.5 && vPat < 2.5) { col = mix(c1, c2, smoothstep(0.1, 0.3, sin(x * 24.0 + 1.0))); }
  else if (vPat > 2.5) { if (x < -0.28) col = c2; }
  if (vFin > 0.5) col = mix(col, c2, 0.55) * 1.15;
  float e = length(vec2(x - 0.37, y - 0.045));
  col = mix(col, vec3(0.92), smoothstep(0.042, 0.034, e)); col = mix(col, vec3(0.02), smoothstep(0.028, 0.02, e));
  diffuseColor.rgb = col; }`;

// a school: n fish, its loops round a centre; `kind` sets the loops
function school(root, mats, geos, sc, r) {
  const n = sc.n, A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), c1 = new Float32Array(n * 3), c2 = new Float32Array(n * 3), pat = new Float32Array(n);
  const col = new T.Color();
  for (let i = 0; i < n; i++) {
    const sp = sc.species[i % sc.species.length];
    let rad, om, bob, tilt, turn;
    // (a bait ball: a swirling column, every fish round the same near-upright axis)
    if (sc.kind === "ball") { rad = sc.R * (0.3 + 0.7 * Math.sqrt(r())); om = (sc.dir ?? 1) * (0.7 + 0.3 * r()) * (3.0 / Math.max(2, rad)); bob = 1 + 3 * r(); tilt = (r() - 0.5) * 0.5; turn = r() * 6.28; }
    else if (sc.kind === "stream") { rad = sc.R + (r() - 0.5) * sc.band; om = (sc.dir ?? 1) * sc.v / sc.R * (0.9 + 0.2 * r()); bob = sc.bob ?? 1.5; tilt = (r() - 0.5) * 0.12; turn = 0; }
    else { rad = 0.6 + r() * sc.R; om = (r() < 0.5 ? -1 : 1) * (0.25 + 0.35 * r()); bob = 0.3 + r() * 0.5; tilt = (r() - 0.5) * 0.6; turn = r() * 6.28; }
    A.set([sc.x, sc.y + (sc.kind === "stream" ? (r() - 0.5) * sc.thick : 0), sc.z, rad], 4 * i);
    B.set([r() * 6.28, om, bob, sp.size * (0.85 + 0.3 * r())], 4 * i);
    C.set([tilt, turn, sc.wander ?? 2, sp.tall ?? 1], 4 * i);
    col.set(sp.c1).multiplyScalar(0.9 + 0.2 * r()); c1.set([col.r, col.g, col.b], 3 * i);
    col.set(sp.c2); c2.set([col.r, col.g, col.b], 3 * i);
    pat[i] = sp.pat ?? 0;
  }
  const attrs = { aA: [A, 4], aB: [B, 4], aC: [C, 4], aCol1: [c1, 3], aCol2: [c2, 3], aPat: [pat, 1] };
  const made = geos.map((g0) => {
    const g = new T.InstancedBufferGeometry();
    g.index = g0.index;
    for (const k of ["position", "normal", "aFin"]) g.setAttribute(k, g0.attributes[k]);
    g.instanceCount = n;
    g.boundingSphere = new T.Sphere(new T.Vector3(sc.x, sc.y, sc.z), (sc.R + (sc.band ?? 0)) * 1.25 + (sc.wander ?? 2) + 8);
    return g;
  });
  for (const [k, [a, s]] of Object.entries(attrs)) { const at = new T.InstancedBufferAttribute(a, s); for (const g of made) g.setAttribute(k, at); }
  const m = new T.Mesh(made[0], mats);
  m.name = "fish-" + sc.name; m.castShadow = false; m.receiveShadow = true;
  m.userData.lod = made; m.userData.selfCull = true;
  root.add(m);
  return m;
}

// The species (colours are the body and its pattern; pat: 0 silver, 1 a
// stripe and tail, 2 bands, 3 a coloured tail)
const SP = {
  sardine: { c1: 0x4f86a8, c2: 0xb9d6e6, size: 0.42, pat: 0 },
  sardine2: { c1: 0x6a9cb8, c2: 0xd5e6ee, size: 0.38, pat: 0 },
  jack: { c1: 0x8ea4b0, c2: 0xe8d070, size: 1.15, pat: 3 },
  fusilier: { c1: 0x2f6fd8, c2: 0xffd23c, size: 0.55, pat: 1 },
  butterfly: { c1: 0xffd83a, c2: 0x1a1a1a, size: 0.42, pat: 2, tall: 1.9 },
  tang: { c1: 0x1f4fe0, c2: 0xffd640, size: 0.45, pat: 3, tall: 1.6 },
  clown: { c1: 0xff7418, c2: 0xffffff, size: 0.3, pat: 2, tall: 1.3 },
  parrot: { c1: 0x23b49a, c2: 0xff6fa8, size: 0.75, pat: 3, tall: 1.25 },
  chromis: { c1: 0x37a8f0, c2: 0x9ff0ff, size: 0.28, pat: 0 },
  snapper: { c1: 0xe0503a, c2: 0xffc0a0, size: 0.7, pat: 0, tall: 1.2 },
};

// ---------------------------------------------------------------- the flat-bodied: mantas, eagle rays
// A grid over the outline (u: span -1..1, v: chord, nose to the trailing
// edge), a top and an underside. lead(z) / trail(z): the outline's x at
// span z; thick(x, z); colours top / under. aSide: 1 top, 0 under.
function rayGeo({ span, lead, trail, thick, top, under, nz = 28, nx = 10 }) {
  const pos = [], col = [], side = [], idx = [];
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) {
      const z = -span + (2 * span * i) / nz, x0 = lead(z), x1 = trail(z), x = x0 + (x1 - x0) * (j / nx);
      pos.push(x, s * thick(x, z), z); col.push(...(s > 0 ? top(x, z) : under(x, z))); side.push(s > 0 ? 1 : 0);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const a = o + i * (nx + 1) + j, b = a + nx + 1; if (s > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.setAttribute("aSide", new T.Float32BufferAttribute(side, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ============================================================
export function drawAtlantisLife({ deep, world, updaters, time, renderer }) {
  const r = seeded(9090);
  const drone = { value: new T.Vector3(0, 999, 0) };
  // where the drone is (render/underwater.js leaves it on the camera; the camera otherwise)
  updaters.push((dt, t, camera) => { if (!camera) return; const d = camera.userData?.drone; if (d) drone.value.set(d.x, d.y, d.z); else drone.value.copy(camera.position); });
  const near = [];            // [object, centre, radius]: hidden when the camera is far
  const cull = (o, x, y, z, R) => { near.push([o, new T.Vector3(x, y, z), R]); return o; };

  // ---- fish
  const fishMat = std({ roughness: 0.38, metalness: 0.25, emissive: 0x000000 }, { caustics: true });
  patch(fishMat, "fish", {
    uniforms: { uTime: time, uDrone: drone },
    vHead: FISH_VERT_HEAD, vNormal: FISH_NORMAL, vBegin: FISH_BEGIN,
    fHead: "varying vec3 vFL; varying vec3 vC1; varying vec3 vC2; varying float vPat; varying float vFin;",
    fColor: FISH_COLOR,
    fEmissive: "totalEmissiveRadiance += diffuseColor.rgb * 0.16;",
  });
  const geos = [fishBody(10, 8), fishBody(5, 4)];
  const Tr = TRIDENT;
  const schools = [
    // a bait ball by the temple's north-west corner, beside the second gate's north ring
    { name: "baitball", kind: "ball", x: 16, y: -20, z: -341, R: 6, n: 380, species: [SP.sardine, SP.sardine2], wander: 1.5 },
    // jacks circling the trident's shaft, under its rings
    { name: "jacks", kind: "stream", x: Tr.x, y: -30, z: Tr.z, R: 21, band: 6, thick: 5, v: 2.2, n: 42, species: [SP.jack], dir: -1, wander: 0.5 },
    // fusiliers where the drone dives in (they part round it)
    { name: "fusiliers", kind: "stream", x: 54, y: -9, z: -284, R: 12, band: 5, thick: 4, v: 2.6, n: 150, species: [SP.fusilier], wander: 2 },
    // blue chromis over the temple's west gable
    { name: "chromis", kind: "reef", x: 12, y: -17, z: -318, R: 5, n: 70, species: [SP.chromis] },
    // reef fish over the coral: the temple's steps, the trident, the clam, the wreck
    { name: "reef1", kind: "reef", x: 62, y: -35.5, z: -284, R: 4, n: 26, species: [SP.butterfly, SP.tang, SP.parrot] },
    { name: "reef2", kind: "reef", x: Tr.x + 1.5, y: -27, z: Tr.z + 6, R: 3.5, n: 22, species: [SP.butterfly, SP.tang] },
    { name: "reef3", kind: "reef", x: CLAM.x + 3, y: -37, z: CLAM.z + 2, R: 4, n: 24, species: [SP.clown, SP.butterfly, SP.parrot] },
    { name: "reef4", kind: "reef", x: WRECK.x - 4, y: -35, z: WRECK.z, R: 6, n: 30, species: [SP.snapper, SP.tang, SP.butterfly] },
    { name: "reef5", kind: "reef", x: 24, y: -36, z: -330, R: 5, n: 24, species: [SP.parrot, SP.butterfly, SP.clown] },
    // a second ball before the cave's portal, a few by the sea door
    { name: "baitball2", kind: "ball", x: -46, y: -19, z: -328, R: 6, n: 150, species: [SP.sardine2], wander: 2, dir: -1 },
    { name: "shaft", kind: "ball", x: BREACH.x, y: -9, z: BREACH.z, R: 4.5, n: 60, species: [SP.chromis, SP.sardine], wander: 0.6 },
    // snappers over the avenue, out by the gateway
    { name: "snappers", kind: "stream", x: (AVENUE.x0 + AVENUE.x1) / 2 + 10, y: -27, z: AVENUE.z, R: 16, band: 4, thick: 3, v: 1.6, n: 48, species: [SP.snapper], wander: 3 },
  ];
  const fishMeshes = schools.map((sc) => school(deep, fishMat, geos, sc, r));
  schools.forEach((sc, i) => cull(fishMeshes[i], sc.x, sc.y, sc.z, sc.R + (sc.band ?? 0) + 6));

  // ---- big animals: CPU paths, matrices per frame
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(0, 0, 0, "YXZ"), S = new T.Vector3(), P = new T.Vector3();
  const animals = [];
  // (each starts on its circle, not at the origin: the update moves it on from there)
  const glide = (im, list) => {
    const M0 = new T.Matrix4(), V0 = new T.Vector3();
    list.forEach((o, i) => { if (o.c) im.setMatrixAt(i, M0.makeScale(o.s ?? 1, o.s ?? 1, o.s ?? 1).setPosition(V0.set(o.c[0] + (o.R ?? 0), o.c[1], o.c[2]))); });
    im.instanceMatrix.needsUpdate = true;
    animals.push({ im, list });
  };
  // turtles: a domed shell with a scute pattern, a head, paddling flippers
  {
    const g = turtleGeo();
    const m = std({ vertexColors: true, roughness: 0.6 }, { caustics: true });
    patch(m, "turtle", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime; attribute float aFlip;",
      vBegin: `if (aFlip != 0.0) { float s = sign(aFlip), front = step(abs(aFlip), 1.5);
        vec3 root = front > 0.5 ? vec3(0.42, -0.02, s * 0.42) : vec3(-0.55, -0.02, s * 0.3);
        float ph = uTime * 1.05 + float(gl_InstanceID) * 2.1;
        float ang = front > 0.5 ? sin(ph) * 0.65 : sin(ph * 2.0 + 1.0) * 0.25;
        vec3 q = transformed - root; float c = cos(ang * s), sn = sin(ang * s);
        q = vec3(q.x - (front > 0.5 ? sin(ph - 0.9) * 0.12 * abs(q.z) : 0.0), q.y * c + q.z * sn, -q.y * sn + q.z * c);
        transformed = root + q; }`,
    });
    const list = [
      { c: [56, -16, -286], R: 22, w: 0.045, y: 3, s: 1.5 },
      { c: [Tr.x + 6, -23, Tr.z + 4], R: 30, w: -0.035, y: 2, s: 1.7 },
      { c: [30, -27, -350], R: 26, w: 0.04, y: 4, s: 1.4 },
      { c: [-40, -14, -300], R: 18, w: -0.05, y: 2, s: 1.3 },
    ];
    const im = new T.InstancedMesh(g, m, list.length);
    im.frustumCulled = false; im.name = "turtles";
    deep.add(im); glide(im, list.map((o) => ({ ...o, kind: "turtle", ph: r() * 6.28 })));
  }
  // mantas: a 5.5 m span, black above with pale shoulders, white below
  {
    const span = 2.75;
    const g = rayGeo({
      span,
      lead: (z) => { const a = Math.abs(z) / span; return 0.95 - 1.25 * Math.pow(a, 1.15) + (Math.abs(z) < 0.55 ? 0.42 * (1 - Math.abs(z) / 0.55) * (Math.abs(z) > 0.3 ? 1 : 0.4) : 0); },
      trail: (z) => { const a = Math.abs(z) / span; return -0.85 + 0.55 * Math.pow(a, 0.8) + 0.25 * Math.sin(Math.PI * a); },
      thick: (x, z) => 0.03 + 0.32 * Math.max(0, 1 - (z / 0.8) ** 2) * Math.max(0, 1 - ((x + 0.05) / 1.0) ** 2),
      top: (x, z) => { const sh = Math.abs(z) > 0.55 && Math.abs(z) < 1.5 && x > -0.2 && x < 0.55 ? 0.55 : 0; return [0.08 + sh * 0.6, 0.09 + sh * 0.6, 0.11 + sh * 0.6]; },
      under: (x, z) => { const spot = Math.sin(x * 19 + z * 7) * Math.sin(z * 23) > 0.85 ? 0.3 : 1; const edge = Math.abs(z) > 2.2 ? 0.5 : 1; return [0.9 * spot * edge, 0.92 * spot * edge, 0.92 * spot * edge]; },
    });
    const tail = new T.CylinderGeometry(0.02, 0.05, 1.6, 5).rotateZ(Math.PI / 2).translate(-1.55, 0, 0);
    tail.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(tail.attributes.position.count * 3).fill(0.08), 3));
    tail.setAttribute("aSide", new T.Float32BufferAttribute(new Float32Array(tail.attributes.position.count).fill(1), 1));
    const gg = mergeKeep([g, tail]);
    const m = std({ vertexColors: true, roughness: 0.55, side: T.DoubleSide }, { caustics: true });
    patch(m, "manta", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime;",
      vBegin: "{ float a = abs(position.z) / 2.75; transformed.y += sin(uTime * 1.15 + float(gl_InstanceID) * 2.0 - a * 1.6) * 0.75 * pow(a, 1.6); transformed.x -= 0.15 * pow(a, 2.0) * (0.5 + 0.5 * sin(uTime * 1.15 + float(gl_InstanceID) * 2.0 - a * 1.6 - 1.2)); }",
    });
    const list = [
      { c: [TEMPLE.x + 6, -9, TEMPLE.z + 2], R: 30, w: 0.05, y: 2.5, s: 1.0 },
      { c: [TEMPLE.x - 10, -19, TEMPLE.z - 6], R: 40, w: -0.04, y: 3, s: 1.15 },
    ];
    const im = new T.InstancedMesh(gg, m, list.length);
    im.frustumCulled = false; im.name = "mantas";
    deep.add(im); glide(im, list.map((o) => ({ ...o, kind: "ray", ph: r() * 6.28 })));
  }
  // spotted eagle rays: three in a line over the avenue; pointed wings, a duck-bill snout, a whip tail
  {
    const span = 1.2;
    const g = rayGeo({
      span, nz: 22, nx: 8,
      lead: (z) => { const a = Math.abs(z) / span; return 0.55 - 0.75 * Math.pow(a, 0.9) + (Math.abs(z) < 0.12 ? 0.25 : 0); },
      trail: (z) => { const a = Math.abs(z) / span; return -0.45 + 0.45 * Math.pow(a, 0.7); },
      thick: (x, z) => 0.02 + 0.17 * Math.max(0, 1 - (z / 0.35) ** 2) * Math.max(0, 1 - (x / 0.6) ** 2),
      top: () => [0.1, 0.12, 0.2], under: () => [0.92, 0.92, 0.9],
    });
    const tail = new T.CylinderGeometry(0.008, 0.03, 2.4, 4).rotateZ(Math.PI / 2).translate(-1.6, 0, 0);
    tail.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(tail.attributes.position.count * 3).fill(0.1), 3));
    tail.setAttribute("aSide", new T.Float32BufferAttribute(new Float32Array(tail.attributes.position.count).fill(0), 1));
    const gg = mergeKeep([g, tail]);
    const m = std({ vertexColors: true, roughness: 0.5, side: T.DoubleSide }, { caustics: true });
    patch(m, "eagle", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime; attribute float aSide; varying vec2 vEL; varying float vES;",
      vBegin: "{ float a = abs(position.z) / 1.2; transformed.y += sin(uTime * 1.9 + float(gl_InstanceID) * 0.7 - a * 1.4) * 0.38 * pow(a, 1.5); vEL = position.xz; vES = aSide; }",
      fHead: "varying vec2 vEL; varying float vES;",
      // white spots on the back
      fColor: "{ vec2 q = vEL * 7.0; vec2 id = floor(q); vec2 o = vec2(fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5), fract(sin(dot(id, vec2(39.3, 11.1))) * 24634.6)); float sp = smoothstep(0.2, 0.12, length(fract(q) - 0.25 - 0.5 * o)); if (vES > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), sp); }",
    });
    const list = [0, 1, 2].map((k) => ({ c: [(AVENUE.x0 + AVENUE.x1) / 2 + 5, -22 - k * 1.2, AVENUE.z - 4], R: 34, w: 0.07, y: 1.5, s: 1.3, lag: k * 0.12, dz: (k - 1) * 3 }));
    const im = new T.InstancedMesh(gg, m, list.length);
    im.frustumCulled = false; im.name = "eagle-rays";
    deep.add(im); glide(im, list.map((o) => ({ ...o, kind: "ray", ph: 1.0 - o.lag })));
    cull(im, list[0].c[0], list[0].c[1], list[0].c[2], 45);
  }
  // a reef shark circling far out (grey, white belly, black fin tips)
  {
    const g = sharkGeo();
    const m = std({ vertexColors: true, roughness: 0.5 }, { caustics: true });
    patch(m, "shark", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime;",
      vBegin: "{ float k = smoothstep(0.6, -1.5, position.x); transformed.z += sin(uTime * 2.4 + float(gl_InstanceID) - position.x * 2.2) * 0.22 * k * k; }",
    });
    const list = [{ c: [30, -27, -318], R: 62, w: -0.028, y: 2, s: 1.25 }, { c: [60, -31, -360], R: 48, w: 0.03, y: 2, s: 1.05 }];
    const im = new T.InstancedMesh(g, m, list.length);
    im.frustumCulled = false; im.name = "sharks";
    deep.add(im); glide(im, list.map((o) => ({ ...o, kind: "shark", ph: r() * 6.28 })));
  }
  // the gliders' loops: a wandering ellipse, turned along the way, banked
  // into the turn; they keep 9 m from the drone
  const at = (o, a, out) => {
    const R = o.R * (1 + 0.12 * Math.sin(a * 2 + o.ph)), dz = o.dz ?? 0;
    return out.set(o.c[0] + Math.cos(a) * (R + dz), o.c[1] + Math.sin(a * 1.7 + o.ph) * o.y, o.c[2] + Math.sin(a) * (R + dz) * 0.8);
  };
  const fwd = new T.Vector3();
  updaters.push((dt, t) => {
    for (const { im, list } of animals) {
      if (!im.parent?.visible) continue;
      list.forEach((o, i) => {
        const a = o.ph + t * o.w;
        at(o, a, P); at(o, a + 0.02 * Math.sign(o.w), fwd); fwd.sub(P).normalize();
        const d = _v.copy(P).sub(drone.value), L = d.length();
        if (L < 0.05) d.set(0, 1, 0).multiplyScalar(0.05);
        if (L < 9) P.addScaledVector(d, ((9 - Math.max(L, 0.05)) / Math.max(d.length(), 0.05)) * 0.8);
        // (the model's nose is +x: yaw about y, then pitch, then bank about the nose)
        Q.setFromEuler(E.set(-Math.sign(o.w) * 0.22, Math.atan2(-fwd.z, fwd.x), Math.asin(Math.max(-0.5, Math.min(0.5, fwd.y))), "YZX"));
        M.compose(P, Q, S.set(o.s, o.s, o.s));
        im.setMatrixAt(i, M);
      });
      im.instanceMatrix.needsUpdate = true;
    }
  });

  // ---- jellyfish: glowing bells over the trident and the dive
  {
    // (a bloom drifting high over the ruins, kept clear of the quiz rings
    // and the swim between them: 9 m round each ring, 6 m off the line)
    const N = 30, base = new Float32Array(N * 4), ph = new Float32Array(N * 4), c = new T.Color();
    const spots = [[Tr.x, Tr.z - 26, 14, -5, -16], [72, -270, 14, -4, -10], [40, -345, 18, -6, -16], [-30, -345, 12, -6, -14], [20, -268, 12, -4, -10]];
    const rings = [];
    for (const gx of [40, -4, -32]) for (const gz of [-289, -305, -321]) rings.push([gx, gz]);
    for (let i = 0, tries = 0; i < N && tries < 4000; tries++) {
      const [sx, sz, R, y0, y1] = spots[i % spots.length], a = r() * 6.28, d = Math.sqrt(r()) * R;
      const x = sx + Math.cos(a) * d, z = sz + Math.sin(a) * d;
      if (rings.some(([gx, gz]) => Math.hypot(x - gx, z - gz) < 9) || (x > -40 && x < 64 && Math.abs(z + 305) < 22)) continue;
      base.set([x, y1 + (y0 - y1) * r(), z, 0.3 + r() * 0.4], 4 * i);
      c.setHSL([0.83, 0.55, 0.92, 0.5][i % 4] + (r() - 0.5) * 0.05, 0.85, 0.62);
      ph.set([r() * 6.28, c.r, c.g, c.b], 4 * i);
      i++;
    }
    const bell = jellyGeo();
    const g = new T.InstancedBufferGeometry();
    g.index = bell.index;
    for (const k of ["position", "normal", "aPart"]) g.setAttribute(k, bell.attributes[k]);
    g.setAttribute("aJ", new T.InstancedBufferAttribute(base, 4));
    g.setAttribute("aK", new T.InstancedBufferAttribute(ph, 4));
    g.instanceCount = N;
    g.boundingSphere = new T.Sphere(new T.Vector3(10, -10, -300), 90);
    const mat = new T.ShaderMaterial({
      uniforms: { uTime: time, uDrone: drone },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uDrone;
        attribute vec4 aJ; attribute vec4 aK; attribute float aPart;
        varying vec3 vN; varying vec3 vV; varying float vPart; varying vec3 vCol; varying float vPulse; varying float vD; varying float vY;
        void main() {
          float t = uTime * 1.25 + aK.x, pulse = pow(0.5 + 0.5 * sin(t), 3.0);
          vec3 p = position;
          if (aPart < 0.5) { p.xz *= 1.0 - 0.22 * pulse; p.y *= 1.0 + 0.14 * pulse; }
          else { float k = -p.y; p.x += sin(uTime * 1.3 + aK.x + k * 1.6) * 0.12 * k; p.z += cos(uTime * 1.1 + aK.x * 1.7 + k * 1.3) * 0.12 * k; p.xz *= 1.0 - 0.15 * pulse * smoothstep(1.0, 0.0, k); }
          vec3 c = aJ.xyz + vec3(sin(uTime * 0.05 + aK.x) * 2.0, sin(uTime * 0.21 + aK.x) * 0.6 + 0.4 * sin(t - 0.6), cos(uTime * 0.04 + aK.x * 1.3) * 2.0);
          vec3 d = c - uDrone; float L = length(d); c += d * (3.0 * smoothstep(7.0, 1.0, L) / max(L, 0.3));
          vec3 w = c + p * aJ.w * 2.2;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          vN = normalize(normal); vV = normalize(cameraPosition - w); vPart = aPart; vCol = aK.yzw; vPulse = pulse; vD = -mv.z; vY = position.y;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vPart; varying vec3 vCol; varying float vPulse; varying float vD; varying float vY;
        void main() {
          float fade = exp(-vD / 42.0) * smoothstep(0.5, 2.5, vD);
          float a;
          if (vPart < 0.5) { float rim = 1.0 - abs(dot(normalize(vN), vV)); a = 0.12 + 0.75 * pow(rim, 2.2) + 0.25 * smoothstep(0.3, 0.0, vY) * vPulse; }
          else a = 0.5 * smoothstep(-3.0, -0.2, vY);
          vec3 c = vCol * a * (0.75 + 0.5 * vPulse) * fade;
          gl_FragColor = vec4(c, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    });
    const jm = new T.Mesh(g, mat);
    jm.name = "jellyfish"; jm.renderOrder = 2;
    deep.add(jm);
  }

  // ---- an octopus on the temple's broken west gable, arms curling
  {
    const g = octopusGeo();
    const m = std({ vertexColors: true, roughness: 0.65 }, { caustics: true });
    patch(m, "octopus", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime; attribute vec2 aArm;",
      vBegin: `if (aArm.y > 0.0) { float s = aArm.y, k = s * s; float w = sin(uTime * 1.1 + aArm.x * 1.9 - s * 4.0);
        transformed.y += (0.25 * w + 0.12) * k; transformed.x += cos(uTime * 0.8 + aArm.x * 2.3 - s * 3.0) * 0.22 * k; transformed.z += sin(uTime * 0.9 + aArm.x * 1.3 - s * 3.5) * 0.22 * k; }
        else { transformed *= 1.0 + 0.05 * sin(uTime * 1.6); }`,
    });
    const oct = new T.Mesh(g, m);
    oct.name = "octopus";
    // on top of the west gable's broken step (its top: entTop + 1.68), facing east
    oct.position.set(11, TEMPLE.entTop + 1.68, TEMPLE.z - 6);
    oct.rotation.y = 0.4; oct.scale.setScalar(1.25);
    deep.add(oct);
  }

  // ---- moray eels, their heads out of holes in the cave's walls
  {
    const R = world.sea.rock, spots = [];
    // (in the wide passage only: none in the funnel or the squeeze, where the camera passes close)
    const tries = [[1, 0.35, 1], [1, 0.75, -1], [1, 0.15, -1]];
    for (const [seg, f, side] of tries) {
      const a = CAVE_LINE[seg], b = CAVE_LINE[seg + 1], cx = a.x + (b.x - a.x) * f, cz = a.z + (b.z - a.z) * f, cy = a.y + (b.y - a.y) * f - 0.5;
      const L = Math.hypot(b.x - a.x, b.z - a.z), dx = (-(b.z - a.z) / L) * side, dz = ((b.x - a.x) / L) * side;
      for (let s = 3; s < 14; s += 0.2) if (R.solidAt(cx + dx * s, cy, cz + dz * s)) { spots.push({ x: cx + dx * (s + 0.4), y: cy, z: cz + dz * (s + 0.4), yaw: Math.atan2(dz, -dx) }); break; }
    }
    if (spots.length) {
      const g = eelGeo();
      const m = std({ vertexColors: true, roughness: 0.45 }, { caustics: true });
      patch(m, "moray", {
        uniforms: { uTime: time },
        vHead: "uniform float uTime; attribute vec2 aEel;",
        vBegin: `{ float s = aEel.x, ph = uTime * 0.9 + float(gl_InstanceID) * 2.3;
          transformed.z += sin(ph - s * 2.5) * 0.12 * s; transformed.y += sin(ph * 0.7 + 1.0) * 0.06 * s;
          if (aEel.y > 0.5) { float o = 0.18 + 0.16 * sin(uTime * 2.2 + float(gl_InstanceID)); float jx = transformed.x - 1.42, jy = transformed.y + 0.03; transformed.x = 1.42 + jx * cos(o) - jy * sin(o) * 0.0; transformed.y = -0.03 + jy - jx * sin(o); } }`,
      });
      const im = new T.InstancedMesh(g, m, spots.length);
      spots.forEach((sp, i) => { M.compose(P.set(sp.x, sp.y, sp.z), Q.setFromEuler(E.set(0, sp.yaw, 0)), S.set(1.3, 1.3, 1.3)); im.setMatrixAt(i, M); });
      im.name = "morays";
      deep.add(im);
    }
  }

  // ---- seahorses by the clam, crabs on the seabed
  {
    const g = seahorseGeo();
    const m = std({ vertexColors: true, roughness: 0.55, emissive: 0x2a1200 }, { caustics: true });
    patch(m, "seahorse", { uniforms: { uTime: time }, vHead: "uniform float uTime;", vBegin: "transformed.y += sin(uTime * 0.8 + float(gl_InstanceID) * 1.7) * 0.18; transformed.x += sin(uTime * 0.5 + float(gl_InstanceID)) * 0.05 * position.y;" });
    const list = [];
    for (let i = 0; i < 7; i++) { const a = r() * 6.28, d = 3.2 + r() * 2.5, x = CLAM.x + Math.cos(a) * d, z = CLAM.z + Math.sin(a) * d; list.push([x, world.floorAt(x, z) + 0.9 + r() * 1.6, z, r() * 6.28, 0.9 + r() * 0.4]); }
    const im = new T.InstancedMesh(g, m, list.length);
    const c = new T.Color();
    list.forEach(([x, y, z, a, s], i) => { M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, a, 0)), S.set(s, s, s)); im.setMatrixAt(i, M); im.setColorAt(i, c.setHSL([0.12, 0.05, 0.95][i % 3], 0.8, 0.58)); });
    im.name = "seahorses";
    deep.add(im);
  }
  {
    const g = crabGeo();
    const m = std({ vertexColors: true, roughness: 0.55 }, { caustics: true });
    patch(m, "crab", {
      uniforms: { uTime: time },
      vHead: "uniform float uTime; attribute float aLeg;",
      vBegin: `{ float id = float(gl_InstanceID), run = sin(uTime * 0.35 + id * 1.9); float go = smoothstep(0.2, 0.8, abs(run));
        transformed.z += sin(uTime * 0.35 + id * 1.9) * 1.8;
        if (aLeg != 0.0) transformed.y += max(0.0, sin(uTime * 14.0 + aLeg * 2.0 + id)) * 0.05 * go; }`,
    });
    const list = [];
    const spots = [[Tr.x, Tr.z, 9], [CLAM.x, CLAM.z, 7], [WRECK.x, WRECK.z + 5, 14], [60, -290, 10], [-40, -296, 10], [100, -296, 12]];
    for (let i = 0; i < 44; i++) {
      const [sx, sz, R] = spots[i % spots.length], a = r() * 6.28, d = 2 + r() * R, x = sx + Math.cos(a) * d, z = sz + Math.sin(a) * d;
      const f = world.floorAt(x, z);
      if (world.groundHeight(x, z) > f + 0.2) continue;
      list.push([x, f + 0.02, z, r() * 6.28, 0.9 + r() * 0.7]);
    }
    const im = new T.InstancedMesh(g, m, list.length);
    const c = new T.Color();
    list.forEach(([x, y, z, a, s], i) => { M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, a, 0)), S.set(s, s, s)); im.setMatrixAt(i, M); im.setColorAt(i, c.setHSL(0.02 + (i % 5) * 0.012, 0.8, 0.45)); });
    im.name = "crabs";
    deep.add(im);
  }

  // ---- distance: the fish switch to the coarse body past 35 m, and
  // anything past 130 m (well into the fog) is not drawn at all
  updaters.push((dt, t, camera) => {
    if (!camera) return;
    const cp = camera.position;
    for (const [o, c, R] of near) {
      const d = cp.distanceTo(c) - R;
      o.visible = d < 130;
      if (o.userData.lod) o.geometry = o.userData.lod[d < 25 ? 0 : 1];
    }
  });
}

// merge keeping every attribute the first geometry has (all must have them)
function mergeKeep(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new T.BufferGeometry();
  for (const k of Object.keys(geos[0].attributes)) {
    const n = geos[0].attributes[k].itemSize, total = geos.reduce((a, g) => a + g.attributes[k].count, 0), arr = new Float32Array(total * n);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new T.BufferAttribute(arr, n));
  }
  out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------- shapes
function turtleGeo() {
  const parts = [];
  // the shell: a dome, scutes (a hex-ish pattern of brown plates, pale seams)
  const shell = new T.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.78, 0.3, 0.6);
  {
    const p = shell.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.26, z = p.getZ(i) / 0.25;
      const q = [x + 0.5 * Math.floor(z + 0.5), z], fx = q[0] - Math.round(q[0]), fz = q[1] - Math.round(q[1]);
      const seam = Math.max(Math.abs(fx), Math.abs(fz)) > 0.4 ? 1 : 0, k = 0.8 + 0.4 * Math.abs(Math.sin(Math.round(q[0]) * 3.1 + Math.round(q[1]) * 1.7));
      const base = [0.36 * k, 0.24 * k, 0.12 * k], pale = [0.62, 0.52, 0.32];
      c.set(seam ? pale : base, 3 * i);
    }
    shell.setAttribute("color", new T.BufferAttribute(c, 3));
  }
  parts.push(shell);
  parts.push(tint(new T.CircleGeometry(1, 28).rotateX(Math.PI / 2).scale(0.74, 1, 0.56).translate(0, -0.01, 0), 0xd8c68a));
  // the head and neck
  parts.push(tint(new T.SphereGeometry(0.15, 14, 10).scale(1.35, 0.85, 1).translate(0.86, 0.02, 0), 0x7a7a55));
  parts.push(tint(new T.CylinderGeometry(0.1, 0.12, 0.22, 10).rotateZ(Math.PI / 2).translate(0.72, 0.0, 0), 0x8a8a62));
  parts.push(tint(new T.SphereGeometry(0.025, 6, 4).translate(0.96, 0.06, 0.08), 0x101010), tint(new T.SphereGeometry(0.025, 6, 4).translate(0.96, 0.06, -0.08), 0x101010));
  // flippers (aFlip: +-1 front, +-2 rear)
  const flips = [];
  for (const s of [-1, 1]) {
    flips.push([tint(new T.SphereGeometry(1, 14, 6).scale(0.2, 0.035, 0.62).rotateY(s * 0.55).translate(0.28, -0.03, s * 0.86), 0x83805a), s]);
    flips.push([tint(new T.SphereGeometry(1, 10, 5).scale(0.13, 0.03, 0.22).rotateY(-s * 0.5).translate(-0.62, -0.03, s * 0.38), 0x83805a), s * 2]);
  }
  const all = [...parts, ...flips.map((f) => f[0])];
  const g = merge(all);
  const flip = new Float32Array(g.attributes.position.count);
  let o = 0;
  for (const p of parts) o += (p.index ? p.index.count : p.attributes.position.count);
  for (const [fg, k] of flips) { const n = fg.index ? fg.index.count : fg.attributes.position.count; flip.fill(k, o, o + n); o += n; }
  g.setAttribute("aFlip", new T.BufferAttribute(flip, 1));
  return g;
}
function sharkGeo() {
  // body sections along x (nose +1.45 to the tail's root -1.15): a fusiform, flatter below
  const nx = 26, na = 14, pos = [], col = [], idx = [];
  const prof = (s) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + s * 0.94)), 0.75) * (1 - 0.65 * Math.max(0, s - 0.55) / 0.45);
  for (let i = 0; i <= nx; i++) {
    const s = i / nx, x = 1.45 - 2.6 * s, R = 0.24 * prof(s) + 0.012;
    for (let k = 0; k < na; k++) {
      const a = (k / na) * Math.PI * 2, y = Math.sin(a) * R * (Math.sin(a) > 0 ? 1.05 : 0.8), z = Math.cos(a) * R * 0.82;
      pos.push(x, y - 0.03 * (1 - s), z);
      const top = Math.sin(a) > -0.15 ? 1 : 0;
      col.push(...(top ? [0.42, 0.47, 0.52] : [0.9, 0.9, 0.88]));
    }
  }
  for (let i = 0; i < nx; i++) for (let k = 0; k < na; k++) { const a = i * na + k, b = i * na + ((k + 1) % na); idx.push(a, b, a + na, b, b + na, a + na); }
  const body = new T.BufferGeometry();
  body.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); body.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  body.setIndex(idx); body.computeVertexNormals();
  const fin = (pts, c = [0.36, 0.4, 0.45], tipc = [0.06, 0.06, 0.07]) => {
    const p = [], cc = [];
    for (const tri of [[0, 1, 2], [0, 2, 1]]) for (const k of tri) { p.push(...pts[k]); cc.push(...(k === 2 ? tipc : c)); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(cc, 3)); g.computeVertexNormals(); return g;
  };
  const parts = [body,
    fin([[0.35, 0.2, 0], [-0.1, 0.18, 0], [-0.05, 0.6, 0]]),                               // dorsal
    fin([[-1.12, 0.03, 0], [-1.5, 0.05, 0], [-1.62, 0.62, 0]]),                            // the tail's upper lobe
    fin([[-1.12, -0.02, 0], [-1.42, 0.0, 0], [-1.48, -0.36, 0]]),                          // lower lobe
    fin([[-0.75, 0.08, 0], [-0.88, 0.07, 0], [-0.93, 0.2, 0]]),                            // second dorsal
  ];
  for (const s of [-1, 1]) parts.push(fin([[0.55, -0.1, s * 0.15], [0.3, -0.12, s * 0.14], [0.02, -0.3, s * 0.62]]));   // pectorals
  for (const s of [-1, 1]) parts.push(fin([[0.95, 0.05, s * 0.13], [0.9, 0.05, s * 0.135], [0.92, 0.03, s * 0.14]], [0.02, 0.02, 0.02], [0.02, 0.02, 0.02]));
  return merge(parts);
}
function jellyGeo() {
  // the bell (a lathe with a scalloped rim), the oral arms and tentacles
  // (ribbons, aPart 1): one jelly about 1 m across before scaling
  const prof = [[0.001, 0.62], [0.2, 0.6], [0.38, 0.52], [0.5, 0.38], [0.56, 0.2], [0.55, 0.06], [0.5, 0.0]].map(([a, b]) => new T.Vector2(a, b));
  const bell = new T.LatheGeometry(prof, 24);
  { const p = bell.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0.08) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.06 * Math.cos(a * 12); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, y - 0.03 * Math.abs(Math.sin(a * 6))); } } bell.computeVertexNormals(); }
  const ribbons = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, rr = k % 3 === 0 ? 0.12 : 0.46, len = k % 3 === 0 ? 1.2 : 2.2 + (k % 2) * 0.8, w = k % 3 === 0 ? 0.09 : 0.02;
    const g = new T.PlaneGeometry(w, len, 1, 10).translate(0, -len / 2, 0);
    for (const q of [g, g.clone().rotateY(Math.PI / 2)]) ribbons.push(q.rotateY(a).translate(Math.cos(a) * rr, 0.02, Math.sin(a) * rr));
  }
  const g = merge([bell, ...ribbons]);
  const part = new Float32Array(g.attributes.position.count);
  part.fill(1, bell.index ? bell.index.count : bell.attributes.position.count);
  g.setAttribute("aPart", new T.BufferAttribute(part, 1));
  return g;
}
function octopusGeo() {
  const parts = [], arms = [];
  const mantle = new T.SphereGeometry(0.32, 20, 14).scale(1, 1.25, 1.05).translate(-0.12, 0.42, 0);
  const head = new T.SphereGeometry(0.22, 16, 12).translate(0.05, 0.2, 0);
  for (const g of [mantle, head]) {
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const n = 0.5 + 0.5 * Math.sin(p.getX(i) * 31 + p.getY(i) * 23) * Math.sin(p.getZ(i) * 27); c.set([0.75 - 0.25 * n, 0.24 - 0.1 * n, 0.14], 3 * i); }
    g.setAttribute("color", new T.BufferAttribute(c, 3));
    parts.push(g);
  }
  for (const s of [-1, 1]) parts.push(tint(new T.SphereGeometry(0.06, 10, 8).translate(0.16, 0.3, s * 0.15), 0xe8d27a), tint(new T.SphereGeometry(0.03, 6, 4).translate(0.21, 0.3, s * 0.17), 0x111111));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2, pts = [];
    for (let s = 0; s <= 10; s++) { const t = s / 10, R = 0.12 + t * 1.15, curl = t > 0.7 ? (t - 0.7) * 2.2 : 0; pts.push(new T.Vector3(Math.cos(a + curl) * R, 0.1 - 0.12 * Math.sin(Math.PI * t) + 0.25 * curl * curl, Math.sin(a + curl) * R)); }
    const tube = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 18, 0.06, 6, false);
    const p = tube.attributes.position, c = new Float32Array(p.count * 3), arm = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const s = Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / 1.3); const sh = 0.07 * (1 - s); p.setY(i, p.getY(i)); const ctr = pts[Math.min(10, Math.round(s * 10))]; p.setX(i, ctr.x + (p.getX(i) - ctr.x) * (1 - 0.8 * s)); p.setZ(i, ctr.z + (p.getZ(i) - ctr.z) * (1 - 0.8 * s)); c.set([0.78 - sh, 0.3, 0.2], 3 * i); arm.set([k, s], 2 * i); }
    tube.setAttribute("color", new T.BufferAttribute(c, 3));
    tube.computeVertexNormals();
    arms.push([tube, arm]);
  }
  const g = merge([...parts, ...arms.map((a) => a[0])]);
  const aArm = new Float32Array(g.attributes.position.count * 2);
  let o = 0;
  for (const p of parts) o += (p.index ? p.index.count : p.attributes.position.count);
  for (const [tube] of arms) {
    const tn = tube.toNonIndexed(), ap = tn.attributes.position;
    for (let i = 0; i < ap.count; i++) { const s = Math.min(1, Math.hypot(ap.getX(i), ap.getZ(i)) / 1.3); aArm[2 * (o + i)] = arms.findIndex((x) => x[0] === tube); aArm[2 * (o + i) + 1] = s; }
    o += ap.count;
  }
  g.setAttribute("aArm", new T.BufferAttribute(aArm, 2));
  return g;
}
function eelGeo() {
  // 1.5 m out of its hole along +x (s 0 in the rock .. 1 the head); a jaw that opens
  const nx = 18, na = 10, pos = [], col = [], eel = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    // (a deep, flattened body; the head tapering from 80 % to a blunt snout)
    const s = i / nx, x = -0.3 + 1.75 * s, R = s > 0.8 ? 0.12 * (1 - (s - 0.8) * 3.6) + 0.025 : 0.12 + 0.015 * Math.sin(s * 3);
    for (let k = 0; k < na; k++) { const a = (k / na) * Math.PI * 2; pos.push(x, Math.sin(a) * R * 1.35 + 0.15 * Math.sin(s * 2.2), Math.cos(a) * R * 0.7); const sp = Math.sin(x * 37 + a * 5) * Math.sin(x * 23 - a * 3) > 0.25 ? 0.55 : 1; col.push(0.28 * sp, 0.36 * sp, 0.1 * sp); eel.push(Math.max(0, x / 1.45), 0); }
  }
  for (let i = 0; i < nx; i++) for (let k = 0; k < na; k++) { const a = i * na + k, b = i * na + ((k + 1) % na); idx.push(a, b, a + na, b, b + na, a + na); }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // the jaw, an eye each side
  const jaw = tint(new T.ConeGeometry(0.055, 0.3, 6).rotateZ(-Math.PI / 2).scale(1, 0.7, 0.9).translate(1.38, 0.08, 0), 0x3c4a1a);
  const eyes = [-1, 1].map((s) => tint(new T.SphereGeometry(0.026, 8, 6).translate(1.3, 0.26, s * 0.06), 0xd8c030));
  const all = merge([g, jaw, ...eyes]);
  const a = new Float32Array(all.attributes.position.count * 2), n0 = idx.length, nj = jaw.index ? jaw.index.count : jaw.attributes.position.count;
  const p = all.attributes.position;
  for (let i = 0; i < p.count; i++) { a[2 * i] = Math.max(0, Math.min(1, p.getX(i) / 1.45)); a[2 * i + 1] = i >= n0 && i < n0 + nj ? 1 : 0; }
  all.setAttribute("aEel", new T.BufferAttribute(a, 2));
  return all;
}
function seahorseGeo() {
  // a curled tail, a body, the head bent forward with its snout, a coronet (0.5 m tall)
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; if (t < 0.4) { const a = (t / 0.4) * Math.PI * 1.6; pts.push(new T.Vector3(0.06 * Math.sin(a) * (1 - t), 0.06 + 0.06 * (1 - Math.cos(a)) * (1 - t) + t * 0.2, 0)); } else pts.push(new T.Vector3(0.05 * Math.sin((t - 0.4) * 5), 0.14 + (t - 0.4) * 0.6, 0)); }
  const tube = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 30, 0.035, 8, false);
  { const p = tube.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 0.5 + 1.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - 0.12) / 0.4))); p.setX(i, p.getX(i) * (y > 0.12 ? k : 0.6) + (y > 0.2 ? 0.02 : 0)); p.setZ(i, p.getZ(i) * (y > 0.12 ? k * 0.8 : 0.6)); } tube.computeVertexNormals(); }
  const head = new T.SphereGeometry(0.045, 10, 8).scale(1.2, 1, 0.9).translate(0.03, 0.52, 0);
  const snout = new T.CylinderGeometry(0.013, 0.02, 0.12, 6).rotateZ(Math.PI / 2 - 0.35).translate(0.1, 0.5, 0);
  const crown = new T.ConeGeometry(0.025, 0.05, 5).translate(0.02, 0.58, 0);
  const finD = new T.CircleGeometry(0.05, 8, 0, Math.PI).rotateZ(Math.PI / 2).translate(-0.06, 0.34, 0);
  return merge([tube, head, snout, crown, finD].map((g) => tint(g, 0xffffff)));
}
function crabGeo() {
  const parts = [], legs = [];
  parts.push(tint(new T.SphereGeometry(0.22, 14, 8).scale(1, 0.42, 1.3).translate(0, 0.12, 0), 0xffffff));
  for (const s of [-1, 1]) {
    parts.push(tint(new T.SphereGeometry(0.025, 6, 4).translate(0.18, 0.2, s * 0.06), 0x111111));
    // claws
    parts.push(tint(new T.SphereGeometry(0.08, 8, 6).scale(1.4, 0.7, 0.9).translate(0.32, 0.1, s * 0.2), 0xffe0d0));
    for (let k = 0; k < 4; k++) {
      const z = -0.16 + k * 0.1, g = new T.CylinderGeometry(0.018, 0.012, 0.32, 4).rotateX(s * 1.0).translate(z * 0.3, 0.06, s * 0.36).translate(z, 0, 0);
      legs.push([tint(g, 0xffffff), s * (k + 1)]);
    }
  }
  const g = merge([...parts, ...legs.map((l) => l[0])]);
  const leg = new Float32Array(g.attributes.position.count);
  let o = 0;
  for (const p of parts) o += p.index ? p.index.count : p.attributes.position.count;
  for (const [lg, k] of legs) { const n = lg.index ? lg.index.count : lg.attributes.position.count; leg.fill(k, o, o + n); o += n; }
  g.setAttribute("aLeg", new T.BufferAttribute(leg, 1));
  return g;
}

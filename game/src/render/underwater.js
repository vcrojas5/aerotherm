// ============================================================
// The sea, drawn: for a map with a sea (world.sea, src/sim/sea.js).
//
//  - the ground: the world's own heightfield (land, beaches, seabed),
//    one mesh per block of nodes, triangulated exactly as the physics
//    reads it (sim/sea.js heightfieldIndex), coloured by map.sea.paint
//  - the water surface: waves (sums of travelling waves, normals only:
//    the surface the physics uses is flat at sea.level), sky reflection
//    with Fresnel, sun glint, turquoise shallows over sand (a depth map
//    baked from the heightfield), shore foam, rotor-wash ripples under a
//    low drone, a foam ring where the drone goes in or comes out; seen
//    from below, Snell's window: the sky in a 97 degree cone overhead,
//    total internal reflection of the deep outside it
//  - caustics: the moving light net on everything under water that the
//    sun reaches (materials marked userData.caustics, and the ground)
//  - under water (the camera below the surface): blue-green exponential
//    fog darkening with depth, the sun and sky dimmed and tinted, light
//    shafts slanting down from the surface, drifting particles, bubbles
//    from the drone, a headlight on the drone in the deep and in caves
//
// Render only: nothing here reaches the simulation. scene.js calls
// createUnderwater() after the environment is built (so every material
// the map's decorate() marked is there) and update() every frame.
// ============================================================

import * as THREE from "three";
import { heightfieldIndex } from "../sim/sea.js";

const REFRACT = 1 / 1.333;               // air to water
const SHALLOW = new THREE.Color(0x46d3c6), MID = new THREE.Color(0x1696a8), DEEP = new THREE.Color(0x15668f);
const DEPTH_SCALE = 51;                   // m: the depth map's full scale (0.2 m steps)
const FOG_TOP = new THREE.Color(0x2f93a0), FOG_DEEP = new THREE.Color(0x0b3550), FOG_CAVE = new THREE.Color(0x06303e);

// ---------------------------------------------------------------- caustics (GLSL)
const CAUSTIC_GLSL = /* glsl */ `
uniform float uCTime;
uniform float uCLevel;
uniform vec3 uCRefr;
varying vec3 vCWorld;
vec2 cHash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
// distance to the nearest edge of a moving Voronoi cell (0 on an edge)
float cEdge(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = 0.5 + 0.45 * sin(t + 6.2831 * cHash(i + g));
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}
float causticAt(vec3 w) {
  float depth = uCLevel - w.y;
  if (depth <= 0.0) return 0.0;
  // the pattern is cast along the refracted sun ray from the surface, its
  // lines bent by a slow warp (caustic lines curve; cell edges alone are straight)
  vec2 q = w.xz - uCRefr.xz / max(-uCRefr.y, 0.2) * depth;
  q += 1.1 * vec2(sin(q.y * 0.23 + uCTime * 0.45) + 0.5 * sin(q.y * 0.61 - uCTime * 0.3), cos(q.x * 0.21 - uCTime * 0.4) + 0.5 * cos(q.x * 0.57 + uCTime * 0.35));
  vec2 p = q * 0.4;
  float a = cEdge(p, uCTime * 0.9), b = cEdge(p * 1.63 + 7.3, -uCTime * 0.7);
  float c = pow(1.0 - smoothstep(0.0, 0.13, a), 3.0) + 0.65 * pow(1.0 - smoothstep(0.0, 0.1, b), 3.0);
  // sharp near the surface, blurred and fainter deep down
  return c * smoothstep(0.0, 0.8, depth) * (0.35 + 0.65 * exp(-depth * 0.045));
}
`;
// Patch a MeshStandardMaterial so it shows caustics under the water. The
// net is added to the sun's direct diffuse light (so it is shadowed: no
// caustics in a cave or behind a wall), stronger on faces looking up.
function addCaustics(mat, U) {
  if (mat.userData.causticsOn) return;
  mat.userData.causticsOn = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uCTime = U.time; sh.uniforms.uCLevel = U.level; sh.uniforms.uCRefr = U.refr; sh.uniforms.uCStrength = U.strength;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n{ vec4 cw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n cw = instanceMatrix * cw;\n#endif\n vCWorld = (modelMatrix * cw).xyz; }");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uCStrength;\n" + CAUSTIC_GLSL)
      .replace("#include <opaque_fragment>", "{ vec3 cN = inverseTransformDirection(normal, viewMatrix);\n  outgoingLight += reflectedLight.directDiffuse * (causticAt(vCWorld) * uCStrength * (0.35 + 0.65 * max(cN.y, 0.0))); }\n#include <opaque_fragment>");
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : "") + "|caustics";
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- textures
function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
// sand: fine grain and soft ripples (grey, tinted by the vertex colour)
function sandTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const rip = 0.5 + 0.5 * Math.sin((x * 0.11 + Math.sin(y * 0.045) * 2.2 + y * 0.02) * Math.PI * 2 / 2.2);
      const v = 0.86 + 0.08 * rip + (rnd() - 0.5) * 0.12;
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v * 255)); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
function bubbleTexture() {
  return canvasTexture(64, 64, (g, w) => {
    const c = w / 2;
    const grd = g.createRadialGradient(c, c, c * 0.55, c, c, c * 0.95);
    grd.addColorStop(0, "rgba(255,255,255,0.05)"); grd.addColorStop(0.75, "rgba(220,250,255,0.75)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(c, c, c * 0.95, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.95)"; g.beginPath(); g.arc(c * 0.7, c * 0.66, c * 0.16, 0, 7); g.fill();
  });
}

// ---------------------------------------------------------------- the water surface (GLSL)
const WATER_VERT = /* glsl */ `
uniform float uFogScale;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  #ifdef USE_FOG
  vFogDepth *= uFogScale;      // the haze lies thinner over the water than the scene's fog (above water)
  #endif
}`;
const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSun, uSunColor, uSkyTop, uSkyLow, uShallow, uMid, uDeep, uUnder; uniform float uCave;
uniform sampler2D uDepth;
uniform vec4 uRect;                // x0, z0, 1 / width, 1 / depth of the depth map
uniform vec4 uSplash[2];           // x, z, age (s), strength
uniform vec4 uDrone;               // x, z, height above the water, rotor wash 0..1
varying vec3 vWorld;
#include <fog_pars_fragment>
// one travelling wave's slope (deep-water dispersion: c = sqrt(g / k))
vec2 wv(vec2 p, vec2 d, float L, float A, float t) {
  float k = 6.2831 / L, ph = k * (dot(d, p) - sqrt(9.81 / k) * t);
  return d * (A * k * cos(ph));
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
// the slope of moving value noise (choppy, direction-free ripples)
vec2 ngrad(vec2 p) { float e = 0.08; return vec2(vnoise(p + vec2(e, 0.0)) - vnoise(p - vec2(e, 0.0)), vnoise(p + vec2(0.0, e)) - vnoise(p - vec2(0.0, e))) / (2.0 * e); }
vec3 waveNormal(vec2 p, float t, float dist) {
  // a long swell (three crossing trains), fading far off so it does not
  // alias into stripes at a grazing view, and wind ripples near by
  float far = exp(-dist / 700.0), near = exp(-dist / 110.0);
  vec2 g = far * (wv(p, normalize(vec2(0.8, 0.6)), 31.0, 0.18, t) + wv(p, normalize(vec2(0.25, 0.97)), 17.0, 0.08, t) + wv(p, normalize(vec2(-0.6, 0.8)), 9.7, 0.035, t));
  g += near * (0.06 * ngrad(p * 0.45 + vec2(t * 0.32, t * 0.17)) * 0.45 + 0.05 * ngrad(p * 1.2 - vec2(t * 0.45, -t * 0.28)) * 1.2 + 0.03 * ngrad(p * 2.9 + vec2(-t * 0.7, t * 0.5)) * 2.9);
  // the drone's rotor wash: rings running out under it
  float rd = length(p - uDrone.xy);
  if (uDrone.w > 0.0 && rd < 9.0) { float a = uDrone.w * exp(-rd * 0.35) * 0.09; g += a * sin(rd * 4.2 - t * 9.0) * (p - uDrone.xy) / max(rd, 0.3); }
  // a splash: a ring wave running out from where the drone crossed
  for (int i = 0; i < 2; i++) {
    vec4 s = uSplash[i];
    if (s.w <= 0.0) continue;
    float r = length(p - s.xy), R = 0.6 + s.z * 3.2, e = exp(-pow((r - R) / 0.9, 2.0)) * exp(-s.z * 0.8) * s.w;
    g += e * 0.35 * (p - s.xy) / max(r, 0.3) * sin((r - R) * 5.0);
  }
  return normalize(vec3(-g.x, 1.0, -g.y));
}
void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 N = waveNormal(vWorld.xz, uTime, dist);
  float depth = texture2D(uDepth, (vWorld.xz - uRect.xy) * uRect.zw).r * ${DEPTH_SCALE.toFixed(1)};
  vec4 col;
  if (cameraPosition.y >= vWorld.y) {
    // from above: water colour over the bottom, sky reflection, sun glint
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 R = reflect(-V, N);
    vec3 sky = mix(uSkyLow, uSkyTop, clamp(R.y * 2.2, 0.0, 1.0));
    float sd = max(dot(R, uSun), 0.0);
    vec3 spec = uSunColor * (pow(sd, 900.0) * 9.0 + pow(sd, 90.0) * 0.45);
    vec3 body = mix(mix(uShallow, uMid, smoothstep(0.5, 11.0, depth)), uDeep, smoothstep(10.0, 46.0, depth));
    // light scattered up out of the water (brighter in the shallows)
    body *= 0.75 + 0.35 * max(dot(uSun, vec3(0.0, 1.0, 0.0)), 0.0);
    vec3 c = mix(body, sky, fres) + spec;
    // a cave's pool: dark green-blue, a dim sheen of the dome in it
    // (linear colours: 0.02 shows as about 0.15 on screen)
    c = mix(c, mix(vec3(0.008, 0.028, 0.032), vec3(0.03, 0.04, 0.045), fres) * (0.75 + 2.5 * length(N.xz)), uCave);
    float a = mix(0.4, 1.0, smoothstep(0.0, 14.0, depth));      // deep water hides the bottom
    a = max(a, fres * 0.9);
    // surf on the shore
    float foam = (1.0 - smoothstep(0.0, 0.75, depth)) * smoothstep(0.35, 0.75, vnoise(vWorld.xz * 0.6 + vec2(uTime * 0.3, 0.0)) + 0.35 * sin(depth * 9.0 - uTime * 2.2));
    // the foam ring of a splash and the wash under a low drone
    for (int i = 0; i < 2; i++) {
      vec4 s = uSplash[i];
      if (s.w <= 0.0) continue;
      float r = length(vWorld.xz - s.xy), R = 0.5 + s.z * 2.6;
      float ring = exp(-pow((r - R) / (0.3 + s.z * 0.22), 2.0)) * exp(-s.z * 0.75) * s.w;
      float fill = exp(-r * 0.9) * exp(-s.z * 1.6) * s.w;
      foam = max(foam, (ring + fill) * (0.55 + 0.45 * vnoise(vWorld.xz * 3.0 + s.z)));
    }
    float wr = length(vWorld.xz - uDrone.xy);
    foam = max(foam, uDrone.w * 0.55 * exp(-wr * 0.55) * vnoise(vWorld.xz * 4.0 + uTime * 2.0));
    foam = clamp(foam, 0.0, 1.0);
    c = mix(c, vec3(0.97, 0.99, 1.0), foam);
    a = max(a, foam);
    col = vec4(c, a);
  } else {
    // from below: Snell's window. A sight line up into the water bends out
    // into the air if it meets the surface within 48.6 degrees of straight
    // up (the sky), and is reflected back down beyond that (the deep).
    vec3 I = -V;
    vec3 T = refract(I, -N, 1.333);
    if (dot(T, T) < 1e-4) {
      vec3 Rd = reflect(I, -N);
      // (in a cave: the underside mirrors the dark rock; the ripples catch a little light)
      col = vec4(mix(uUnder * (0.8 + 0.25 * Rd.y), vec3(0.006, 0.012, 0.014) * (0.6 + 4.0 * length(N.xz)), uCave), 1.0);
    } else {
      float edge = smoothstep(0.0, 0.35, T.y);             // the window's rim
      vec3 sky = mix(uSkyLow, uSkyTop, clamp(T.y * 1.6, 0.0, 1.0));
      float sd = max(dot(T, uSun), 0.0);
      vec3 c = sky * 1.15 + uSunColor * (pow(sd, 300.0) * 6.0 + pow(sd, 20.0) * 0.5);
      // in the cave the window shows the air pocket's dim dome, not the sky
      c = mix(c, vec3(0.015, 0.02, 0.022) * (0.7 + 3.0 * length(N.xz)), uCave);
      c = mix(mix(uUnder * 1.6 + vec3(0.25, 0.35, 0.35), vec3(0.01, 0.018, 0.02), uCave), c, edge);
      col = vec4(c, mix(1.0, 0.82, edge));
    }
  }
  gl_FragColor = col;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// ---------------------------------------------------------------- light shafts (GLSL)
const RAY_VERT = /* glsl */ `
attribute float aSeed;
varying vec2 vUv; varying float vSeed; varying vec3 vWorld;
void main() { vUv = uv; vSeed = aSeed; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const RAY_FRAG = /* glsl */ `
uniform float uTime, uStrength;
uniform vec3 uColor;
varying vec2 vUv; varying float vSeed; varying vec3 vWorld;
void main() {
  float across = sin(vUv.x * 3.14159);                      // soft sides
  float along = pow(vUv.y, 1.6) * smoothstep(0.0, 0.08, 1.0 - vUv.y);  // bright under the surface, fading down
  float flick = 0.55 + 0.45 * sin(uTime * (0.7 + vSeed * 0.9) + vSeed * 40.0);
  float d = distance(cameraPosition, vWorld);
  float a = across * across * along * flick * uStrength * smoothstep(3.0, 14.0, d) * exp(-d / 70.0);
  gl_FragColor = vec4(uColor * a, a);
}`;

// ---------------------------------------------------------------- drifting particles (GLSL)
const SNOW_VERT = /* glsl */ `
uniform vec3 uCam; uniform float uTime, uSize, uBox, uMax;
varying float vFade;
void main() {
  vec3 p = position + vec3(sin(uTime * 0.13 + position.y) * 0.6, -uTime * 0.05, cos(uTime * 0.11 + position.x) * 0.6);
  p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  // (faded out within 2 m of the camera and capped in size: a speck right
  // at the lens drew as a blurred disc a tenth of the screen across)
  vFade = smoothstep(uBox * 0.5, uBox * 0.25, length(p - uCam)) * smoothstep(0.8, 2.2, d);
  gl_PointSize = min(uSize / max(d, 0.5), uMax);
}`;
const SNOW_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity;
varying float vFade;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.1, length(q)) * vFade * uOpacity;
  gl_FragColor = vec4(uColor, a);
}`;

// ============================================================
export function createUnderwater({ scene, renderer, camera, world, map, sky, sun, hemi }) {
  const sea = world.sea, level = sea.level, F = sea.floor;
  const root = new THREE.Group();
  root.name = "sea";
  scene.add(root);
  const U = {
    time: { value: 0 }, level: { value: level }, strength: { value: 1.25 },
    refr: { value: new THREE.Vector3(0, -1, 0) },
  };
  // toward the sun, as render/environment.js draws it
  const night = !!map.theme?.night;
  const sunDir = new THREE.Vector3(...(map.theme?.sunDir ?? (night ? [-0.45, 0.42, -0.78] : [0.42, 0.62, -0.66]))).normalize();
  const disposables = [];

  // ---------------------------------------------------------- the ground (heightfield)
  {
    const { xs, zs, h } = F, nx = xs.length, nz = zs.length;
    // normals over the whole field (no seams between blocks)
    const nrm = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1), jd = Math.max(0, j - 1), ju = Math.min(nz - 1, j + 1);
      const dx = (h[j * nx + ir] - h[j * nx + il]) / (xs[ir] - xs[il]), dz = (h[ju * nx + i] - h[jd * nx + i]) / (zs[ju] - zs[jd]);
      const L = Math.hypot(dx, 1, dz), k = (j * nx + i) * 3;
      nrm[k] = -dx / L; nrm[k + 1] = 1 / L; nrm[k + 2] = -dz / L;
    }
    const paint = map.sea?.paint ?? (() => [0.85, 0.8, 0.65]);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTexture(), roughness: 0.96, metalness: 0 });
    addCaustics(mat, U);
    disposables.push(mat, mat.map);
    const B = 80;                                            // nodes per block side
    for (let j0 = 0; j0 < nz - 1; j0 += B) for (let i0 = 0; i0 < nx - 1; i0 += B) {
      const i1 = Math.min(nx - 1, i0 + B), j1 = Math.min(nz - 1, j0 + B);
      const w = i1 - i0 + 1, n = w * (j1 - j0 + 1);
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), nn = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = (j - j0) * w + (i - i0), g = j * nx + i, x = xs[i], z = zs[j], y = h[g];
        pos[3 * k] = x; pos[3 * k + 1] = y; pos[3 * k + 2] = z;
        const c = paint(x, z, y);
        col[3 * k] = c[0]; col[3 * k + 1] = c[1]; col[3 * k + 2] = c[2];
        nn[3 * k] = nrm[3 * g]; nn[3 * k + 1] = nrm[3 * g + 1]; nn[3 * k + 2] = nrm[3 * g + 2];
        uv[2 * k] = x / 7; uv[2 * k + 1] = z / 7;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(nn, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geo.setIndex(heightfieldIndex(nx, i0, i1, j0, j1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.name = "sea-ground";
      root.add(mesh);
    }
  }

  // ---------------------------------------------------------- the water surface
  // depth map: water depth (0..25.5 m) over the detailed part of the map
  const RECT = { x0: Math.max(F.x0, -1600), x1: Math.min(F.x1, 1600), z0: Math.max(F.z0, -1300), z1: Math.min(F.z1, 1300) };
  const DW = 1024, DH = 1024;
  const dData = new Uint8Array(DW * DH);
  for (let j = 0; j < DH; j++) for (let i = 0; i < DW; i++) {
    const x = RECT.x0 + ((i + 0.5) / DW) * (RECT.x1 - RECT.x0), z = RECT.z0 + ((j + 0.5) / DH) * (RECT.z1 - RECT.z0);
    dData[j * DW + i] = Math.max(0, Math.min(255, Math.round(((level - F.at(x, z)) / DEPTH_SCALE) * 255)));
  }
  const depthTex = new THREE.DataTexture(dData, DW, DH, THREE.RedFormat, THREE.UnsignedByteType);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  depthTex.wrapS = depthTex.wrapT = THREE.ClampToEdgeWrapping;
  depthTex.needsUpdate = true;
  const skyU = sky?.material?.uniforms;
  const waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uSun: { value: sunDir.clone() }, uSunColor: { value: new THREE.Color(sun.color).multiplyScalar(1.4) },
    uSkyTop: { value: new THREE.Color(skyU?.top?.value ?? 0x6d9bc7) }, uSkyLow: { value: new THREE.Color(skyU?.low?.value ?? 0xecdcbf) },
    uShallow: { value: SHALLOW.clone() }, uMid: { value: MID.clone() }, uDeep: { value: DEEP.clone() }, uUnder: { value: FOG_TOP.clone() }, uCave: { value: 0 },
    uDepth: { value: depthTex }, uRect: { value: new THREE.Vector4(RECT.x0, RECT.z0, 1 / (RECT.x1 - RECT.x0), 1 / (RECT.z1 - RECT.z0)) },
    uSplash: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] },
    uDrone: { value: new THREE.Vector4(0, 0, 99, 0) },
    uFogScale: { value: 0.65 },
  }]);
  waterU.uDepth.value = depthTex;      // (merge clones textures' references; keep ours)
  const waterMat = new THREE.ShaderMaterial({ uniforms: waterU, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, fog: true, depthWrite: true });
  // (forceSinglePass: a flat plane looks the same in one pass, and three.js's
  // back-then-front pass for transparent double-sided materials re-derives
  // the program parameters twice a frame)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 7400).rotateX(-Math.PI / 2).translate(0, level, -800), waterMat);
  water.name = "sea-surface";
  water.renderOrder = 1;
  root.add(water);
  disposables.push(depthTex, waterMat);

  // ---------------------------------------------------------- caustics on the map's own pieces
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.userData?.caustics && m.isMeshStandardMaterial) addCaustics(m, U);
  });
  // what is hidden under water (the far skyline) and shown only there
  const aboveOnly = [], belowOnly = [];
  scene.traverse((o) => { if (o.userData?.aboveWater) aboveOnly.push(o); if (o.userData?.underwaterOnly) belowOnly.push(o); });

  // ---------------------------------------------------------- light shafts
  const rayCount = 18;
  const rayGeo = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const seeds = new Float32Array(rayCount).map((_, i) => ((i * 0.618034) % 1));
  rayGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
  const rayMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uStrength: { value: 0 }, uColor: { value: new THREE.Color(0.62, 0.92, 1.0) } },
    vertexShader: RAY_VERT, fragmentShader: RAY_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  });
  const rays = new THREE.InstancedMesh(rayGeo, rayMat, rayCount);
  rays.frustumCulled = false; rays.visible = false; rays.renderOrder = 3;
  root.add(rays);
  const rayState = Array.from({ length: rayCount }, (_, i) => ({ x: 0, z: 0, w: 3 + ((i * 7) % 5) * 2, len: 50 + ((i * 11) % 7) * 7, placed: false }));
  disposables.push(rayGeo, rayMat);

  // ---------------------------------------------------------- drifting particles ("marine snow")
  const SNOW_N = 2600, BOX = 46;
  const snowPos = new Float32Array(SNOW_N * 3);
  let ss = 99;
  const srnd = () => ((ss = (ss * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < SNOW_N * 3; i++) snowPos[i] = srnd() * BOX;
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uSize: { value: 2.2 * renderer.getPixelRatio() * 6 }, uMax: { value: 7 * renderer.getPixelRatio() }, uBox: { value: BOX }, uColor: { value: new THREE.Color(0.85, 0.95, 0.92) }, uOpacity: { value: 0.55 } },
    vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: false, fog: false,
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false; snow.visible = false; snow.renderOrder = 2;
  root.add(snow);
  disposables.push(snowGeo, snowMat);

  // ---------------------------------------------------------- bubbles and spray
  const BUB_N = 260;
  const bub = { pos: new Float32Array(BUB_N * 3), vel: new Float32Array(BUB_N * 3), age: new Float32Array(BUB_N).fill(99), life: new Float32Array(BUB_N), next: 0 };
  const bubGeo = new THREE.BufferGeometry();
  bubGeo.setAttribute("position", new THREE.BufferAttribute(bub.pos, 3));
  const bubMat = new THREE.PointsMaterial({ map: bubbleTexture(), size: 0.16, transparent: true, depthWrite: false, opacity: 0.9, color: 0xdffaff });
  const bubbles = new THREE.Points(bubGeo, bubMat);
  bubbles.frustumCulled = false; bubbles.renderOrder = 2;
  root.add(bubbles);
  const SPRAY_N = 160;
  const spr = { pos: new Float32Array(SPRAY_N * 3), vel: new Float32Array(SPRAY_N * 3), age: new Float32Array(SPRAY_N).fill(99), next: 0 };
  const sprGeo = new THREE.BufferGeometry();
  sprGeo.setAttribute("position", new THREE.BufferAttribute(spr.pos, 3));
  const sprMat = new THREE.PointsMaterial({ map: bubbleTexture(), size: 0.22, transparent: true, depthWrite: false, opacity: 0.85, color: 0xffffff });
  const spray = new THREE.Points(sprGeo, sprMat);
  spray.frustumCulled = false; spray.renderOrder = 2;
  root.add(spray);
  disposables.push(bubGeo, bubMat, bubMat.map, sprGeo, sprMat, sprMat.map);
  for (let i = 0; i < BUB_N; i++) bub.pos[3 * i + 1] = -9999;
  for (let i = 0; i < SPRAY_N; i++) spr.pos[3 * i + 1] = -9999;
  let emitted = 0;
  const emitBubble = (x, y, z, vy = 0.5, spread = 0.25) => {
    emitted++;
    const i = bub.next; bub.next = (bub.next + 1) % BUB_N;
    bub.pos[3 * i] = x + (Math.random() - 0.5) * spread; bub.pos[3 * i + 1] = y; bub.pos[3 * i + 2] = z + (Math.random() - 0.5) * spread;
    bub.vel[3 * i] = (Math.random() - 0.5) * 0.3; bub.vel[3 * i + 1] = vy * (0.7 + Math.random() * 0.6); bub.vel[3 * i + 2] = (Math.random() - 0.5) * 0.3;
    bub.age[i] = 0; bub.life[i] = 6 + Math.random() * 6;
  };
  const emitSpray = (x, z, n, power) => {
    for (let k = 0; k < n; k++) {
      const i = spr.next; spr.next = (spr.next + 1) % SPRAY_N;
      const a = Math.random() * Math.PI * 2, r = 0.2 + Math.random() * 0.8, v = power * (0.5 + Math.random());
      spr.pos[3 * i] = x + Math.cos(a) * r; spr.pos[3 * i + 1] = level + 0.05; spr.pos[3 * i + 2] = z + Math.sin(a) * r;
      spr.vel[3 * i] = Math.cos(a) * v * 0.45; spr.vel[3 * i + 1] = v * (1.2 + Math.random()); spr.vel[3 * i + 2] = Math.sin(a) * v * 0.45;
      spr.age[i] = 0;
    }
  };

  // ---------------------------------------------------------- the drone's headlight (deep water, caves)
  const lamp = new THREE.SpotLight(0xd8f4ff, 0, 45, 0.85, 1, 1.0);
  lamp.castShadow = false;
  root.add(lamp, lamp.target);
  // ...and its beam, seen in the water: a soft cone (additive, brightest
  // along its axis and near the lamp, fading out by 16 m)
  const beamGeo = new THREE.CylinderGeometry(0.12, 5.2, 16, 24, 8, true).translate(0, -8, 0).rotateX(-Math.PI / 2);
  // (its tip at the lamp, opening along +z: lookAt turns +z to the target)
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uStrength: { value: 0 }, uColor: { value: new THREE.Color(0.75, 0.93, 1.0) } },
    vertexShader: /* glsl */ `varying float vL; varying vec3 vN; varying vec3 vV;
      void main() { vL = position.z / 16.0; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `uniform float uStrength; uniform vec3 uColor; varying float vL; varying vec3 vN; varying vec3 vV;
      void main() { float edge = pow(abs(dot(normalize(vN), vV)), 1.5); float a = uStrength * edge * pow(1.0 - clamp(vL, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.08, vL);
        gl_FragColor = vec4(uColor * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.name = "lamp-beam"; beam.frustumCulled = false; beam.visible = false; beam.renderOrder = 3;
  root.add(beam);
  disposables.push(beamGeo, beamMat);

  // ---------------------------------------------------------- the look above water (restored on the way up)
  const above = {
    fog: scene.fog, background: scene.background, far: camera.far, exposure: renderer.toneMappingExposure,
    sun: sun.intensity, sunColor: sun.color.clone(), hemi: hemi.intensity, hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(),
    envI: scene.environmentIntensity ?? 1,
  };
  const fogUnder = new THREE.FogExp2(FOG_TOP.clone(), 0.017);
  const bgUnder = FOG_TOP.clone();
  const refr = new THREE.Vector3();
  {
    // the sun's rays bent at the surface (Snell): the caustics' and shafts' direction
    const L = sunDir.clone().negate();
    const c = -L.y, r = REFRACT, k = 1 - r * r * (1 - c * c);
    refr.set(r * L.x, r * L.y + (r * c - Math.sqrt(Math.max(0, k))), r * L.z).normalize();
    U.refr.value.copy(refr);
  }
  const state = { under: false, depth: 0, inCave: false, splashes: [] };
  let droneWasUnder = null, lastBubble = 0, sinceDive = Infinity;
  const TRAIL_TAU = 1.5, TRAIL_END = 5;      // s: the trapped-air trail after a submersion
  const tmpC = new THREE.Color(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
  const Y_AXIS = new THREE.Vector3(0, 1, 0), lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3()), rayScale = new THREE.Vector3();
  const rockAbove = (x, y, z) => {
    // is there rock overhead (a cave roof) within 40 m?
    const r = sea.rock;
    if (!r) return false;
    for (let dy = 2; dy < 40; dy += 2) if (r.solidAt(x, y + dy, z)) return true;
    return false;
  };

  const setUnder = (on) => {
    if (on === state.under) return;
    state.under = on;
    if (on) {
      scene.fog = fogUnder; scene.background = bgUnder;
      camera.far = 220;
      if (sky) sky.visible = false;
    } else {
      scene.fog = above.fog; scene.background = above.background;
      camera.far = above.far;
      renderer.toneMappingExposure = above.exposure;
      sun.intensity = above.sun; sun.color.copy(above.sunColor);
      hemi.intensity = above.hemi; hemi.color.copy(above.hemiSky); hemi.groundColor.copy(above.hemiGround);
      scene.environmentIntensity = above.envI;
      if (sky) sky.visible = true;
    }
    camera.updateProjectionMatrix();
    waterU.uFogScale.value = on ? 1 : 0.65;
    for (const o of aboveOnly) o.visible = !on;
    for (const o of belowOnly) o.visible = on;
    snow.visible = on;
  };
  for (const o of belowOnly) o.visible = false;

  return {
    root, state, uniforms: U,
    // the drone's bubbles, for the tests: live now, emitted so far, and the time since it went under
    bubbleCount: () => { let n = 0; for (let i = 0; i < BUB_N; i++) if (bub.age[i] <= bub.life[i]) n++; return n; },
    bubblesEmitted: () => emitted,
    sinceDive: () => sinceDive,
    // Build every shader at load (scene.js load calls it once the whole
    // scene is built), so none is built on the frame it first shows:
    //  - going under swaps the scene's linear fog for exponential fog, which
    //    changes the program of every fogged material: built on the first
    //    frame under water, a stall of ~260-300 ms (headless Chrome, M4
    //    Pro) right at the splash. compile() builds the programs for every
    //    material in the scene, visible or not, in both looks;
    //  - a program is finished on its first use (three.js reads its link
    //    status and info log then, and the driver completes it): the landing
    //    marker first shown in the cave still cost an 70-280 ms frame after
    //    compile() alone. getUniforms() does that first use now, for all of
    //    them (~150-600 ms more at load, behind the level's countdown).
    precompile() {
      const fog = scene.fog;
      scene.fog = fogUnder;
      renderer.compile(scene, camera);
      scene.fog = fog;
      renderer.compile(scene, camera);
      for (const p of renderer.info.programs) p.getUniforms();
    },
    update(dt, t, cam, drone) {
      U.time.value = t;
      waterU.uTime.value = t;
      rayMat.uniforms.uTime.value = t;
      snowMat.uniforms.uTime.value = t;
      const cp = cam.position;
      // under or above, with 5 cm of hysteresis: the chase camera keeps out
      // of a band round the surface (scene.js waterSide), so this switches
      // once per crossing, never back and forth on a bob or a shake
      const overWater = F.at(cp.x, cp.z) < level;
      setUnder(overWater && cp.y < level + (state.under ? 0.05 : -0.05));
      const depth = state.under ? level - cp.y : 0;
      state.depth = depth;
      state.inCave = state.under && rockAbove(cp.x, cp.y, cp.z);
      // the water's surface in a cave (seen from under it, or from the air
      // pocket above its pool) shows the dark chamber, not the sky
      {
        const caveT = state.under ? (state.inCave ? 1 : 0) : sea.desc?.airPocket?.(cp) ? 1 : 0;
        waterU.uCave.value += (caveT - waterU.uCave.value) * Math.min(1, dt * 2);
        state.caveK = waterU.uCave.value;
      }
      if (state.under) {
        // darker and bluer with depth (light falls off about 3 % a metre
        // here: kinder than real sea water, so the ruins stay readable)
        const k = Math.exp(-depth * 0.032), cave = state.inCave ? 1 : 0;
        tmpC.copy(FOG_TOP).lerp(FOG_DEEP, Math.min(1, depth / 42)).lerp(FOG_CAVE, cave * 0.85);
        fogUnder.color.copy(tmpC); bgUnder.copy(tmpC);
        fogUnder.density = 0.016 + depth * 0.00012 + cave * 0.006;
        waterU.uUnder.value.copy(FOG_TOP).multiplyScalar((0.75 + 0.25 * k) * (1 - 0.6 * cave));
        sun.intensity = above.sun * (0.25 + 0.75 * k) * (1 - 0.6 * cave);
        // (in the cave the walls' own glow and the lamps light it; the sky light dims less than it did)
        sun.color.copy(above.sunColor).lerp(tmpC.setRGB(0.55, 0.9, 1.0), 0.55);
        hemi.intensity = above.hemi * (0.55 + 0.35 * k) * (1 - 0.35 * cave);
        hemi.color.setRGB(0.45, 0.78, 0.85); hemi.groundColor.setRGB(0.12, 0.22, 0.26);
        scene.environmentIntensity = 0.12;
        renderer.toneMappingExposure = above.exposure * (1.08 + 0.12 * (1 - k));
        rays.visible = !state.inCave && depth < 55;
        rayMat.uniforms.uStrength.value = 0.7 * Math.exp(-depth * 0.018);
        snowMat.uniforms.uCam.value.copy(cp);
        snowMat.uniforms.uColor.value.setRGB(0.75 + 0.2 * k, 0.9, 0.9);
        // light shafts: from the surface along the bent sun ray, round the camera
        lean.setFromUnitVectors(tmpS.set(0, -1, 0), refr);
        for (let i = 0; i < rayCount; i++) {
          const r = rayState[i];
          const dx = r.x - cp.x, dz = r.z - cp.z;
          if (!r.placed || dx * dx + dz * dz > 52 * 52) {
            const a = Math.random() * Math.PI * 2, rr = r.placed ? 40 + Math.random() * 10 : 6 + Math.random() * 44;
            // aim the shaft so it crosses the camera's depth near (x, z)
            r.x = cp.x + Math.cos(a) * rr - (refr.x / -refr.y) * depth; r.z = cp.z + Math.sin(a) * rr - (refr.z / -refr.y) * depth; r.placed = true;
          }
          r.x += 0.15 * dt * Math.sin(t * 0.1 + i); r.z += 0.15 * dt * Math.cos(t * 0.13 + i);
          // a quad hanging from the surface along refr, turned to face the camera
          tmpP.set(r.x, level, r.z);
          tmpQ.setFromAxisAngle(Y_AXIS, Math.atan2(cp.x - r.x, cp.z - r.z)).premultiply(lean);
          tmpM.compose(tmpP, tmpQ, rayScale.set(r.w, r.len, 1));
          rays.setMatrixAt(i, tmpM);
        }
        rays.instanceMatrix.needsUpdate = true;
      } else rays.visible = false;

      // the drone: bubbles under water, a splash where it crosses the
      // surface, rotor wash on the water under a low drone, its lamp
      // the drone's position, for the map's animals (fish part round it)
      cam.userData.drone = drone ?? null;
      if (drone) {
        const dUnder = drone.y < level && F.at(drone.x, drone.z) < level;
        if (droneWasUnder !== null && dUnder !== droneWasUnder) {
          state.splashes.unshift({ x: drone.x, z: drone.z, t0: t, s: 1 });
          state.splashes.length = Math.min(2, state.splashes.length);
          emitSpray(drone.x, drone.z, dUnder ? 70 : 50, dUnder ? 3.2 : 2.4);
          for (let k = 0; k < 50; k++) emitBubble(drone.x, level - 0.3 - Math.random() * 1.6, drone.z, 0.9, 1.4);
        }
        if (dUnder && droneWasUnder !== true) sinceDive = 0;     // a new submersion re-arms the trail
        droneWasUnder = dUnder;
        // Trapped air: the drone is sealed (no air to vent), so after the
        // entry burst it only sheds the air caught in its frame and props,
        // a trail that fades over the first seconds (as Naviator / Loon
        // Copter footage shows: a few seconds of bubbles, then clean). Its
        // props do not cavitate: docs/aquatic_model.md §4.4, the tip
        // cavitation number sigma = (p_atm + rho g z - p_v) / (rho V_tip^2 / 2)
        // is 17.9 at 164 rpm and 5.9 at 287 rpm (it reaches 1.5 only at
        // 567 rpm), and the props turn 110-290 rpm under water: no
        // cavitation bubbles either. Rate 20/s x exp(-t / 1.5 s), none after 5 s.
        if (dUnder) {
          sinceDive += dt;
          if (sinceDive < TRAIL_END) {
            lastBubble += dt * Math.exp(-sinceDive / TRAIL_TAU);
            while (lastBubble > 0.05) { lastBubble -= 0.05; emitBubble(drone.x, drone.y + 0.15, drone.z, 0.55, 0.5); }
          } else lastBubble = 0;
        }
        const alt = drone.y - level;
        waterU.uDrone.value.set(drone.x, drone.z, alt, !dUnder && alt < 6 ? Math.max(0, 1 - alt / 6) : 0);
        // the lamp: on in the deep and in caves, pointing where the drone heads
        const dDepth = dUnder ? level - drone.y : 0;
        const want = dUnder ? Math.min(1, Math.max(0, (dDepth - 10) / 12) + (state.inCave ? 1 : 0)) : 0;
        lamp.intensity += (want * 9 - lamp.intensity) * Math.min(1, dt * 3);
        const fx = -Math.sin(drone.yaw ?? 0), fz = -Math.cos(drone.yaw ?? 0);
        lamp.position.set(drone.x + fx * 0.4, drone.y + 0.1, drone.z + fz * 0.4);
        lamp.target.position.set(drone.x + fx * 10, drone.y - 1.5, drone.z + fz * 10);
        beam.visible = lamp.intensity > 0.3;
        if (beam.visible) {
          beam.position.copy(lamp.position);
          beam.lookAt(lamp.target.position);
          beamMat.uniforms.uStrength.value = 0.05 * Math.min(1, lamp.intensity / 9) * (state.inCave ? 1.6 : 1);
        }
      } else beam.visible = false;
      for (let i = 0; i < 2; i++) {
        const s = state.splashes[i], v = waterU.uSplash.value[i];
        if (s) { const age = t - s.t0; if (age > 6) state.splashes.splice(i, 1); else v.set(s.x, s.z, age, s.s); }
        if (!state.splashes[i]) v.set(0, 0, 0, 0);
      }
      // move bubbles (they wobble up and burst at the surface) and spray
      for (let i = 0; i < BUB_N; i++) {
        if (bub.age[i] > bub.life[i]) continue;
        bub.age[i] += dt;
        const k = 3 * i;
        bub.vel[k + 1] = Math.min(1.1, bub.vel[k + 1] + dt * 0.25);
        bub.pos[k] += (bub.vel[k] + Math.sin(t * 7 + i) * 0.25) * dt; bub.pos[k + 1] += bub.vel[k + 1] * dt; bub.pos[k + 2] += (bub.vel[k + 2] + Math.cos(t * 6 + i) * 0.25) * dt;
        if (bub.pos[k + 1] > level - 0.05 || bub.age[i] > bub.life[i] || (sea.rock && sea.rock.solidAt(bub.pos[k], bub.pos[k + 1] + 0.2, bub.pos[k + 2]))) { bub.age[i] = 99; bub.pos[k + 1] = -9999; }
      }
      bubGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < SPRAY_N; i++) {
        if (spr.age[i] > 3) continue;
        spr.age[i] += dt;
        const k = 3 * i;
        spr.vel[k + 1] -= 9.81 * dt;
        spr.pos[k] += spr.vel[k] * dt; spr.pos[k + 1] += spr.vel[k + 1] * dt; spr.pos[k + 2] += spr.vel[k + 2] * dt;
        if (spr.pos[k + 1] < level) { spr.age[i] = 99; spr.pos[k + 1] = -9999; }
      }
      sprGeo.attributes.position.needsUpdate = true;
    },
    // (scene.js's next load sets the fog, sky, lights and exposure afresh;
    // only the camera outlives a world)
    dispose() {
      camera.far = above.far;
      camera.updateProjectionMatrix();
      for (const d of disposables) d.dispose?.();
    },
  };
}

// ============================================================
// The water level's own pieces, drawn (render only):
//  - the dive marker: an orange buoy ring floating on the surface
//  - the lost cave diver (sim/diver.js places them): a diver in a black
//    drysuit with twin tanks, fins and a scooter, a light (its beam seen
//    in the water), bubbles; seated on the air pocket's ledge, upright,
//    the lamp lighting the dome, no bubbles in the air
//  - (shaftBeam: a column of light up a shaft; unused on the current map)
//  - the quiz rings' bubbles: each underwater ring breathes a thin
//    stream of bubbles up to the surface, so it reads from afar
// ============================================================

import * as THREE from "three";

const ORANGE = 0xff7a2f;

function bubbleTex() {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d"), grd = g.createRadialGradient(16, 16, 2, 16, 16, 15);
  grd.addColorStop(0, "rgba(255,255,255,0.0)"); grd.addColorStop(0.65, "rgba(220,250,255,0.35)"); grd.addColorStop(0.85, "rgba(255,255,255,0.95)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// the buoy ring on the water where the drone should dive
export function diveMarker(st) {
  const g = new THREE.Group();
  const R = 6.5;   // wide enough that the chase camera (3.6 m back) stays inside it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.26, 10, 64), new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: 0.35, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  // four small floats on it
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    b.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
    g.add(b);
  }
  g.position.set(st.x, 0.05, st.z);
  g.userData.ring = ring;
  return g;
}

// A cave diver, about 1.8 m long, swimming along -z of its own frame.
export function createDiver() {
  const g = new THREE.Group();
  // a dark drysuit with bright trim (cave divers wear reflective tape so lights find them)
  const suit = new THREE.MeshStandardMaterial({ color: 0x2b3a4a, roughness: 0.6, emissive: 0x0b1620 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.5, emissive: 0x5a3c00 });
  const tankM = new THREE.MeshStandardMaterial({ color: 0xc9d2d8, roughness: 0.35, metalness: 0.6 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.62, 6, 12), suit);
  torso.rotation.x = Math.PI / 2; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), suit);
  head.position.set(0, 0.04, -0.58); g.add(head);
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.04), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x3aa6c8, emissiveIntensity: 0.4, roughness: 0.1 }));
  mask.position.set(0, 0.06, -0.71); g.add(mask);
  for (const s of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 12), tankM);
    tank.rotation.x = Math.PI / 2; tank.position.set(s * 0.1, 0.24, 0.02); g.add(tank);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.1, 0, 0.42);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.5, 4, 8), suit); thigh.rotation.x = Math.PI / 2; thigh.position.z = 0.3; leg.add(thigh);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.36), trim); fin.position.z = 0.72; leg.add(fin);
    g.add(leg); legs.push(leg);
  }
  // the scooter, held out front
  const dpv = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.6, 14), trim);
  dpv.rotation.x = Math.PI / 2; dpv.position.set(0, -0.22, -0.95); g.add(dpv);
  const light = new THREE.PointLight(0xbfe9ff, 10, 12, 2);
  light.position.set(0, 0, -1.4); g.add(light);
  // the light's beam in the water: a soft cone ahead of the scooter
  // (additive: brightest on its axis and near the lamp, gone by 8 m)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 2.0, 8, 20, 6, true).translate(0, -4, 0).rotateX(Math.PI / 2).translate(0, -0.2, -1.05),
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying float vL; varying vec3 vN; varying vec3 vV;
        void main() { vL = clamp((-position.z - 1.05) / 8.0, 0.0, 1.0); vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `varying float vL; varying vec3 vN; varying vec3 vV;
        void main() { float a = 0.09 * pow(abs(dot(normalize(vN), vV)), 1.5) * pow(1.0 - vL, 2.0) * smoothstep(0.0, 0.06, vL); gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
    }));
  beam.name = "diver-beam"; beam.renderOrder = 3;
  g.add(beam);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex(), color: 0xcff4ff, transparent: true, depthWrite: false, opacity: 0.9 }));
  glow.scale.setScalar(0.9); glow.position.set(0, 0.06, -0.78); g.add(glow);
  // reflective tape on the tanks and the arms
  for (const s of [-1, 1]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.05, 12), trim); band.rotation.x = Math.PI / 2; band.position.set(s * 0.1, 0.24, -0.15); g.add(band); }
  // exhaled bubbles
  const n = 40, pos = new Float32Array(n * 3), age = new Float32Array(n).map(() => Math.random());
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const bub = new THREE.Points(geo, new THREE.PointsMaterial({ map: bubbleTex(), size: 0.09, transparent: true, depthWrite: false, color: 0xe8fbff }));
  bub.frustumCulled = false;
  return { group: g, legs, light, dpv, bubbles: { points: bub, pos, age, n }, t: 0 };
}

export function updateDiver(d, diver, dt, still) {
  d.t += dt;
  const g = d.group, p = diver.pos;
  if (diver.seated) {
    // in the air pocket: sitting up on the ledge's edge, legs over the pool,
    // breathing slowly (no bubbles in air); the scooter's lamp lights the dome
    g.position.set(p.x, p.y + 0.55, p.z);
    g.rotation.set(-1.05 + 0.03 * Math.sin(d.t * 0.8), diver.heading(), 0);
    d.legs.forEach((l, i) => { l.rotation.x = 1.0 + 0.06 * Math.sin(d.t * 0.9 + i); });
    d.bubbles.points.visible = false;
    const beam = g.getObjectByName("diver-beam"); if (beam) beam.visible = false;
    if (d.dpv) d.dpv.visible = false;                               // (the scooter is laid down on the ledge)
    if (d.light) { d.light.intensity = 16; d.light.distance = 16; }
    return;
  }
  g.position.set(p.x, p.y + 0.12 * Math.sin(d.t * 1.1), p.z);
  // lost: drifting upright-ish, slow kicks; following: flat, kicking
  const yaw = diver.heading();
  g.rotation.set(still ? -0.6 + 0.08 * Math.sin(d.t * 0.7) : 0, yaw, 0.05 * Math.sin(d.t * 0.9));
  const k = still ? 1.2 : 4.2, amp = still ? 0.12 : 0.32;
  d.legs.forEach((l, i) => { l.rotation.x = amp * Math.sin(d.t * k + i * Math.PI); });
  // bubbles from the regulator, every ~4 s a breath
  const b = d.bubbles;
  g.updateMatrixWorld(true);
  const mouth = new THREE.Vector3(0, 0.08, -0.7).applyMatrix4(g.matrixWorld);
  for (let i = 0; i < b.n; i++) {
    b.age[i] += dt / 3.5;
    if (b.age[i] > 1) b.age[i] -= 1;
    const a = b.age[i];
    b.pos[3 * i] = mouth.x + Math.sin(i * 12.9 + a * 9) * 0.08 * (1 + a * 3);
    b.pos[3 * i + 1] = mouth.y + a * 3.5;
    b.pos[3 * i + 2] = mouth.z + Math.cos(i * 7.3 + a * 8) * 0.08 * (1 + a * 3);
  }
  b.points.geometry.attributes.position.needsUpdate = true;
}

// A faint column of light up the shaft (the way out)
export function shaftBeam(st, top) {
  const h = Math.max(4, top - st.roof);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, h, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending }));   // (additive: one pass is the same)
  m.position.set(st.x, st.roof + h / 2, st.z);
  return m;
}

// Bubble streams rising from the underwater quiz rings (to the surface)
export function ringBubbles(rings, level, radius) {
  const per = 26, n = rings.length * per;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n).map(() => Math.random());
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: bubbleTex(), size: 0.22, transparent: true, depthWrite: false, color: 0xe8fbff, opacity: 0.85 }));
  pts.frustumCulled = false;
  return {
    points: pts,
    update(t, visible) {
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r], top = level - ring.y - radius;
        for (let k = 0; k < per; k++) {
          const i = r * per + k, a = (seed[i] + t * 0.09) % 1;
          const ang = seed[i] * 40;
          pos[3 * i] = ring.x + Math.cos(ang) * 0.5 * (1 + a);
          pos[3 * i + 1] = ring.y + radius + a * Math.max(0, top);
          pos[3 * i + 2] = ring.z + Math.sin(ang) * 0.5 * (1 + a);
        }
      }
      geo.attributes.position.needsUpdate = true;
      pts.visible = visible;
    },
  };
}

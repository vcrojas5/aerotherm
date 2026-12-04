// ============================================================
// The water level's own pieces, drawn (render only):
//  - the dive marker: an orange buoy ring floating on the surface
//  - the lost cave diver (sim/diver.js places them; render/diverRig.js
//    builds and poses the figure and animates the pod's hand-over):
//    kneeling on the air pocket's ledge, the headlamp lighting the dome,
//    no bubbles in the air
//  - (shaftBeam: a column of light up a shaft; unused on the current map)
//  - the quiz rings' bubbles: each underwater ring breathes a thin
//    stream of bubbles up to the surface, so it reads from afar
// ============================================================

import * as THREE from "three";
import { buildDiverRig, animateDiver } from "./diverRig.js";
import { glowTexture } from "./environment.js";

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

// The lost cave diver (render/diverRig.js builds and poses the figure):
// a kneeling cave diver with a headlamp; the lamp lights the dome.
export function createDiver() {
  const rig = buildDiverRig();
  const g = rig.root;
  // the headlamp: a point light a little ahead of the lens (so it lights
  // the ledge and the drone, not his own hood) and a soft glow on the lens
  const light = new THREE.PointLight(0xfff1d8, 16, 16, 2);
  light.position.set(0, -0.1, -1.1);
  rig.lamp.add(light);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff2d6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
  glow.scale.setScalar(0.14); glow.name = "diver-lamp-glow";
  rig.lamp.add(glow);
  // exhaled bubbles (under water only: in the air pocket there are none)
  const n = 40, pos = new Float32Array(n * 3), age = new Float32Array(n).map(() => Math.random());
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const bub = new THREE.Points(geo, new THREE.PointsMaterial({ map: bubbleTex(), size: 0.09, transparent: true, depthWrite: false, color: 0xe8fbff }));
  bub.frustumCulled = false; bub.visible = false;
  const inp = {
    seat: { x: 0, y: 0, z: 0 }, facing: Math.PI, delivered: false, hold: 0, near: false,
    drone: new THREE.Vector3(), droneR: 0.52, axisZ: new THREE.Vector3(0, 0, 1),
    podPos: new THREE.Vector3(), podQuat: new THREE.Quaternion(), free: () => true,
  };
  return { group: g, rig, light, glow, bubbles: { points: bub, pos, age, n }, t: 0, inp, world: null };
}

const _scale = new THREE.Vector3(), _mouth = new THREE.Vector3();

// ctx: { session, drone } (the player's drone model, createDrone): the
// hand-over follows the session's pod job; without it the diver just waits.
export function updateDiver(d, diver, dt, still, ctx = null) {
  d.t += dt;
  const rig = d.rig, inp = d.inp, s = ctx?.session, drone = ctx?.drone;
  if (diver.seated) {
    inp.seat.x = diver.seat.x; inp.seat.y = diver.seat.y; inp.seat.z = diver.seat.z;
    inp.facing = diver.heading();
    if (s && drone) {
      // the pod he will be handed: drawn by the drone until the hand-over, then by him
      const payload = drone.payload;
      if (!rig.pod && payload && d.group.parent) {
        rig.pod = new THREE.Mesh(payload.geometry, payload.material.clone());
        rig.pod.name = "diver-pod"; rig.pod.visible = false;
        d.group.parent.add(rig.pod);
      }
      if (d.world !== s.world) {
        d.world = s.world;
        const W = s.world, P = s.player.P.system;
        inp.droneR = P.wheelbase / 2 + P.propeller_diameter / 2;
        // he kneels only on the ledge's rock, clear of the walls
        inp.free = (x, z) => Math.abs(W.groundHeight(x, z, inp.seat.y + 0.5) - inp.seat.y) < 0.15 && !W.solidAt(x, inp.seat.y + 0.6, z, 0.25);
      }
      const dv = s.dive, task = s.currentTask, p = s.player;
      inp.delivered = !!dv && dv.podAt !== null;
      inp.hold = task?.kind === "pod" ? Math.min(1, s.hold / s.mission.dive.hold) : 0;
      drone.group.updateWorldMatrix(true, false);
      inp.drone.copy(drone.group.position);
      inp.axisZ.setFromMatrixColumn(drone.group.matrixWorld, 2);
      inp.near = p.mode === "air" && !p.finished && inp.drone.distanceTo(inp.seat) < 9;
      if (payload && !inp.delivered) { payload.updateWorldMatrix(true, false); payload.matrixWorld.decompose(inp.podPos, inp.podQuat, _scale); }
    } else { inp.delivered = false; inp.hold = 0; inp.near = false; }
    animateDiver(rig, inp, dt);
    d.bubbles.points.visible = false;
    return;
  }
  // (not on the ledge: drifting in the water, slowly upright, breathing bubbles)
  const g = d.group, p = diver.pos;
  g.position.set(p.x, p.y + 0.12 * Math.sin(d.t * 1.1), p.z);
  g.rotation.set(still ? -0.3 + 0.08 * Math.sin(d.t * 0.7) : -1.3, diver.heading(), 0.05 * Math.sin(d.t * 0.9));
  const b = d.bubbles;
  b.points.visible = true;
  rig.lamp.getWorldPosition(_mouth); _mouth.y -= 0.1;
  for (let i = 0; i < b.n; i++) {
    b.age[i] += dt / 3.5;
    if (b.age[i] > 1) b.age[i] -= 1;
    const a = b.age[i];
    b.pos[3 * i] = _mouth.x + Math.sin(i * 12.9 + a * 9) * 0.08 * (1 + a * 3);
    b.pos[3 * i + 1] = _mouth.y + a * 3.5;
    b.pos[3 * i + 2] = _mouth.z + Math.cos(i * 7.3 + a * 8) * 0.08 * (1 + a * 3);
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

// ============================================================
// Waterproof refit parts (docs/aquatic_model.md §5.1, §5.2, §8), shared
// by the flight model (droneModel.js, createDrone({ refit })) and the
// refit workshop (ui/refit3d.js), so the drone you refit is the drone
// you fly. Dimensions are the refit's own (src/physics/aquatic.js,
// makeRefit) and her parts' (params.js):
//   pressure hull  4 in cast acrylic (or aluminium) tube, OD 114.3 mm,
//                  ID 101.6 mm, 300 mm, two 27 mm O-ring flanges and
//                  end caps [A17]; slung under the frame, so the props
//                  sit above it (needed to float with them clear, §5.2)
//   inside it      her 177 x 66 x 58 mm battery, the four ESCs on the
//                  end caps' inner faces, the 400 ml piston tank
//                  (D 75 mm x 90.5 mm = 400 ml)
//   end caps       her 40 x 40 mm sinks mounted through them, two per
//                  cap, fins outward in the water (R2); with R2b an
//                  IP68 40 mm fan over each sink's channel inlet
//   motors         her MN4014 with the stator potted (R1): the epoxy
//                  collar shows under the bell, charcoal for the filled
//                  compound, amber for unfilled epoxy
//   rescue pod     sealed 2.367 L capsule for the 2.0 kg payload, r 55
//                  mm (§5.2: 845 kg/m³, positively buoyant), strapped
//                  under the hull
// Every builder returns geometry in drone-local coordinates (y up,
// front is -z), matching droneParts.js's layout().
// ============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { merge, sinkGeometry, escGeometry, fanFrameGeometry, fanRotorGeometry } from "./droneParts.js";

// the frame's bottom plate underside (droneParts.js: PLATE_Y 13 mm, PLATE_T 2 mm)
const PLATE_BOTTOM = -0.014;
const SADDLE = 0.004;          // saddle clamp between the plate and the hull
const CAP_T = 0.006;           // end-cap plate
export const TANK_D = 0.075;   // piston tank bore

const tinted = (g, tint) => { g.userData.tint = tint; return g; };
const alongZ = (g) => { g.rotateX(Math.PI / 2); return g; };

// Positions of every refit part, drone-local. `refit` is a makeRefit()
// object (aquatic.js REFITS[name]).
export function refitLayout(P, refit) {
  const R = refit.hull_od / 2, Ri = refit.hull_id / 2;
  const hullY = PLATE_BOTTOM - SADDLE - R;
  const tubeHalf = refit.hull_length / 2;
  const half = tubeHalf + refit.flange_length;            // end-cap outer face
  const sink = P.heatsink;
  const podR = 0.055;
  const podLen = (refit.pod_volume - (4 / 3) * Math.PI * podR ** 3) / (Math.PI * podR ** 2);   // cylinder part
  const podY = hullY - R - 0.006 - podR;
  const tankL = refit.tank_volume / ((Math.PI / 4) * TANK_D ** 2);
  const inner = half - CAP_T;                              // inner face of the end caps
  const tankZ = -inner + 0.011 + tankL / 2;                // just behind the front ESCs
  const sinkX = sink.width / 2 + 0.002;                    // two sinks side by side on a cap
  return {
    R, Ri, hullY, tubeHalf, half, inner, podR, podLen, podY, tankL, tankZ, sinkX,
    batteryZ: tankZ + tankL / 2 + 0.008 + P.battery.length / 2,
    escZ: inner - 0.004,                                   // board on the cap's inner face
    finOut: sink.base_thickness + sink.fin_height,         // how far the fins stand off the cap
    fanY: hullY + sink.length / 2 + 0.01,                  // fan over the sink's top (channel inlet)
    fanZ: half + 0.02,
    ends: [-1, 1],                                         // front cap (-z), rear cap (+z)
  };
}

// Where each of the four ESC branches sits (front-left, front-right,
// rear-right, rear-left: the same order as the arms, droneModel CORNERS).
export function refitBranches(P, refit) {
  const L = refitLayout(P, refit);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({
    sx, sz,
    esc: new THREE.Vector3(sx * L.sinkX, L.hullY, sz * L.escZ),
    sink: new THREE.Vector3(sx * L.sinkX, L.hullY, sz * L.half),
    fan: new THREE.Vector3(sx * L.sinkX, L.fanY, sz * L.fanZ),
  }));
}

// ---------------------------------------------------------------- hull
// tube: the acrylic (or aluminium) tube alone, open-ended, so the parts
// inside show through the clear acrylic. metal: the two O-ring flanges
// with their end caps, saddle clamps, cable glands and a vent plug.
export function hullGeometries(P, refit) {
  const L = refitLayout(P, refit);
  const tube = alongZ(new THREE.CylinderGeometry(L.R, L.R, refit.hull_length, 56, 1, true));
  tube.translate(0, L.hullY, 0);
  const metal = [];
  for (const s of L.ends) {
    // flange: a ring slightly proud of the tube, then the flat cap
    const fl = alongZ(new THREE.CylinderGeometry(L.R + 0.0025, L.R + 0.0025, refit.flange_length - 0.004, 56, 1, false));
    fl.translate(0, L.hullY, s * (L.tubeHalf + (refit.flange_length - 0.004) / 2));
    metal.push(fl);
    const lip = alongZ(new THREE.CylinderGeometry(L.R + 0.0045, L.R + 0.0045, 0.004, 56));
    lip.translate(0, L.hullY, s * (L.half - 0.002));
    metal.push(lip);
    // two cable glands per cap (motor leads out), below the sinks
    for (const x of [-0.025, 0.025]) {
      const gl = alongZ(new THREE.CylinderGeometry(0.005, 0.0055, 0.012, 14));
      gl.translate(x, L.hullY - 0.038, s * (L.half + 0.006));
      metal.push(tinted(gl, [0.35, 0.36, 0.38]));
    }
  }
  // vent / purge plug on the rear cap (§7 safety)
  const vent = alongZ(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 12));
  vent.translate(0, L.hullY - 0.044, L.half + 0.004);
  metal.push(tinted(vent, [0.85, 0.25, 0.2]));
  return { tube, metal: merge(metal) };
}

// Saddle clamps: the hull to the bottom plate.
export function saddleGeometry(P, refit) {
  const L = refitLayout(P, refit);
  const parts = [];
  for (const z of [-0.07, 0.07]) {
    const band = new THREE.TorusGeometry(L.R + 0.0022, 0.0024, 6, 48);
    band.translate(0, L.hullY, z);
    parts.push(band);
    const block = new THREE.BoxGeometry(0.05, SADDLE + 0.006, 0.016);
    block.translate(0, PLATE_BOTTOM - (SADDLE + 0.006) / 2 + 0.002, z);
    parts.push(block);
  }
  return merge(parts);
}
// The pod's two straps and their links up to the hull.
export function podStrapGeometry(P, refit) {
  const L = refitLayout(P, refit);
  const parts = [];
  for (const z of [-0.07, 0.07]) {
    const pb = new THREE.TorusGeometry(L.podR + 0.0018, 0.0022, 6, 40);
    pb.translate(0, L.podY, z);
    parts.push(tinted(pb, [0.55, 0.55, 0.55]));
    const link = new THREE.BoxGeometry(0.012, L.hullY - L.R - (L.podY + L.podR) + 0.004, 0.012);
    link.translate(0, (L.hullY - L.R + L.podY + L.podR) / 2, z);
    parts.push(tinted(link, [0.55, 0.55, 0.55]));
  }
  return merge(parts);
}
export function strapGeometry(P, refit, { pod = true } = {}) {
  return pod ? merge([saddleGeometry(P, refit), podStrapGeometry(P, refit)]) : saddleGeometry(P, refit);
}

// ---------------------------------------------------------------- inside
// The four ESC boards stand on the end caps' inner faces, behind the sinks.
export function hullEscGeometry(P, refit) {
  return merge(refitBranches(P, refit).map((b) => {
    const g = escGeometry(); g.rotateX(Math.PI / 2); g.translate(b.esc.x, b.esc.y, b.esc.z); return g;
  }));
}
// The sinks through the caps, fins pointing out into the water.
export function capSinkGeometry(P, refit) {
  return merge(refitBranches(P, refit).map((b) => {
    const g = sinkGeometry(P); g.rotateX(b.sz > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(b.sink.x, b.sink.y, b.sink.z); return g;
  }));
}
// IP68 fans over the sinks (R2b): axis vertical, blowing down the channels.
export function capFanGeometry(P, refit) {
  return merge(refitBranches(P, refit).map((b) => {
    const g = fanFrameGeometry(); g.rotateX(Math.PI / 2); g.translate(b.fan.x, b.fan.y, b.fan.z); return g;
  }));
}
export function capFanRotorGeometry() {
  const g = fanRotorGeometry(); g.rotateX(Math.PI / 2); return g;
}
export function batteryInHull(P, refit) {
  const L = refitLayout(P, refit);
  return new THREE.Vector3(0, L.hullY - 0.004, L.batteryZ);
}

// 400 ml piston tank: clear body, the seawater in its half (neutral at a
// half-full tank, §5.2), the piston, end plates and the pump; centred.
export function tankGeometry(refit) {
  const r = TANK_D / 2, l = refit.tank_volume / ((Math.PI / 4) * TANK_D ** 2);
  const parts = [];
  const body = alongZ(new THREE.CylinderGeometry(r, r, l, 32, 1, true));
  parts.push(tinted(body, [0.82, 0.88, 0.92]));
  const water = alongZ(new THREE.CylinderGeometry(r - 0.0015, r - 0.0015, l / 2, 32));
  water.translate(0, 0, -l / 4);
  parts.push(tinted(water, [0.16, 0.55, 0.85]));
  const piston = alongZ(new THREE.CylinderGeometry(r - 0.001, r - 0.001, 0.008, 32));
  parts.push(tinted(piston, [0.16, 0.17, 0.19]));
  for (const s of [-1, 1]) {
    const plate = alongZ(new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.004, 32));
    plate.translate(0, 0, s * (l / 2 + 0.002));
    parts.push(tinted(plate, [0.6, 0.63, 0.66]));
  }
  const pump = new RoundedBoxGeometry(0.03, 0.02, 0.036, 2, 0.003);
  pump.translate(0, r - 0.004, l / 2 - 0.022);
  parts.push(tinted(pump, [0.18, 0.19, 0.22]));
  return merge(parts);
}
export function tankPosition(P, refit) {
  const L = refitLayout(P, refit);
  return new THREE.Vector3(0, L.hullY - 0.006, L.tankZ);
}

// Sealed rescue pod (2.367 L): capsule with reflective bands and a lift eye; centred.
export function rescuePodGeometry(refit) {
  const r = 0.055, len = (refit.pod_volume - (4 / 3) * Math.PI * r ** 3) / (Math.PI * r ** 2);
  const parts = [];
  const body = alongZ(new THREE.CapsuleGeometry(r, len, 8, 40));
  parts.push(body);
  for (const z of [-len / 2 + 0.012, len / 2 - 0.012]) {
    const band = alongZ(new THREE.CylinderGeometry(r + 0.0006, r + 0.0006, 0.012, 40, 1, true));
    band.translate(0, 0, z);
    parts.push(tinted(band, [1.5, 1.5, 1.45]));
  }
  const eye = new THREE.TorusGeometry(0.009, 0.0025, 8, 20);
  eye.rotateY(Math.PI / 2);
  eye.translate(0, 0, len / 2 + r + 0.006);
  parts.push(tinted(eye, [0.5, 0.5, 0.5]));
  return merge(parts);
}
export function rescuePodPosition(P, refit) {
  const L = refitLayout(P, refit);
  return new THREE.Vector3(0, L.podY, 0);
}

// ---------------------------------------------------------------- motors
// Potting collar: the epoxy round the stator, showing under the bell
// (stator 40 x 14 mm, 0.5 mm layer: §3.4). Centred like motorGeometry.
export function pottingGeometry(P) {
  // a sealed band from the mount up over the bell's skirt (the bell is
  // r 22.35 mm; the band sits 0.6 mm proud of it), so the potting reads
  // at a glance: charcoal (filled compound) or amber (unfilled epoxy)
  const hh = P.motor.height / 2, R = P.motor.diameter / 2 + 0.0006;
  const g = new THREE.CylinderGeometry(R, R, 0.0105, 40, 1, true);
  g.translate(0, -hh + 0.0062, 0);
  const lip = new THREE.CylinderGeometry(R, 0.0185, 0.0012, 40, 1, true);
  lip.translate(0, -hh + 0.0011, 0);
  return merge([g, lip]);
}
// The geared drive's unit (R5b, W20; TJ-FlyingFish's two-speed gearbox):
// a flat planetary housing in the 6 mm between the bell's top and the
// prop hub (45 g: 46 mm across), and the swivel servo on the arm, inboard
// of the motor (it turns the unit about the arm to steer under water).
// Both in the motor's own frame (origin at its centre, +z out along the arm).
export function gearboxGeometry(P) {
  const hh = P.motor.height / 2, R = 0.023;
  const body = new THREE.CylinderGeometry(R, R, 0.0052, 40);
  body.translate(0, hh + 0.0028, 0);
  const ring = new THREE.TorusGeometry(R - 0.0006, 0.0011, 8, 40);
  ring.rotateX(Math.PI / 2); ring.translate(0, hh + 0.0056, 0);
  return merge([body, ring]);
}
export function servoGeometry(P) {
  const hh = P.motor.height / 2;
  const box = new THREE.BoxGeometry(0.013, 0.02, 0.026);
  box.translate(0, -hh + 0.002, -0.05);
  const horn = new THREE.BoxGeometry(0.003, 0.016, 0.006);
  horn.translate(0, -hh + 0.006, -0.034);
  return merge([box, horn]);
}

export const POTTING_LOOK = {
  filled: { color: 0x262c35, roughness: 0.5, metalness: 0.05 },      // filled (thermally conductive) compound
  unfilled: { color: 0xe0962c, roughness: 0.22, metalness: 0.0 },    // clear amber epoxy
};

// Small GPS mast on the top plate (the shell that carried it is gone).
export function gpsMastGeometry() {
  const mast = new THREE.CylinderGeometry(0.0035, 0.0035, 0.06, 10); mast.translate(0, 0.014 + 0.03, 0.055);
  const puck = tinted(new THREE.CylinderGeometry(0.021, 0.023, 0.011, 28), [0.85, 0.86, 0.88]); puck.translate(0, 0.014 + 0.066, 0.055);
  return merge([mast, puck]);
}

// ---------------------------------------------------------------- materials
export const REFIT_MATERIALS = {
  // cast acrylic: clear, a little blue at grazing angles
  acrylic: () => new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false }),
  aluminium: () => new THREE.MeshStandardMaterial({ color: 0xa7b0ba, roughness: 0.32, metalness: 0.9, transparent: true, opacity: 1 }),
  // anodised flanges and caps: take the drone's paint
  flange: (color = 0xc34b30) => new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.65, vertexColors: true, transparent: true, opacity: 1 }),
  strap: () => new THREE.MeshStandardMaterial({ color: 0x2c3036, vertexColors: true, roughness: 0.6, metalness: 0.3 }),
  tank: () => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.35, metalness: 0.1 }),
  pod: () => new THREE.MeshStandardMaterial({ color: 0xf08a1c, vertexColors: true, roughness: 0.42, metalness: 0.05, transparent: true, opacity: 1 }),
  potting: (kind = "filled") => { const l = POTTING_LOOK[kind] ?? POTTING_LOOK.filled; return new THREE.MeshStandardMaterial({ color: l.color, roughness: l.roughness, metalness: l.metalness, vertexColors: true, side: THREE.DoubleSide }); },
  ip68Fan: () => new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.6, vertexColors: true }),
  gearbox: () => new THREE.MeshStandardMaterial({ color: 0x8a6a2c, roughness: 0.38, metalness: 0.85, vertexColors: true }),
  servo: () => new THREE.MeshStandardMaterial({ color: 0x1d4f8a, roughness: 0.5, metalness: 0.15, vertexColors: true }),
};

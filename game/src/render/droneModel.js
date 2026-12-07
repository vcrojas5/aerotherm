// ============================================================
// Procedural delivery drone. Every dimension is taken from the
// parameter set the physics uses (parameters.py), so what you see
// is the hardware being simulated:
//   650 mm wheelbase, 15 x 5 in (381 mm) carbon propellers,
//   MN4014 motors 44.7 mm x 34.5 mm, Tattu 6S battery 177 x 66 x 58 mm,
//   T-Motor AIR 40A ESC, 40 x 40 mm aluminium heat sink with the
//   actual fin count / height / thickness, Noctua 40 x 40 x 20 mm fan.
// Part geometry is shared with the hangar (droneParts.js).
//
// Normal view: real materials (carbon, machined aluminium, painted
// shell); a part only glows when it gets really hot. X-ray (key X and
// the inset camera): the shell fades and the thermal parts are
// coloured on the inferno scale by their live simulated temperature.
//
// refit (the water level, docs/aquatic_model.md §8): a REFITS preset
// name (or object). The shell, fans and arm-mounted ESC stacks give
// way to the sealed hull under the frame (battery, ESCs and ballast
// tank inside, sinks through the end caps, IP68 fans only for "fans"),
// the motors get their potting collar and the parcel becomes the
// rescue pod. Geometry: refitParts.js, shared with the refit workshop.
// ============================================================

import * as THREE from "three";
import { inferno, tempToT } from "./thermalColor.js";
import { glowTexture } from "./environment.js";
import {
  layout, boxSide, GROUND_CLEARANCE, ESC_Z, armAngle, frameGeometries, motorGeometry, propGeometry, propDiscGeometry,
  escGeometry, sinkGeometry, fanFrameGeometry, fanRotorGeometry, createCanopy, payloadGeometry, merge, MATERIALS, THERMAL_LOOK,
} from "./droneParts.js";
import { REFITS } from "../physics/aquatic.js";
import {
  refitBranches, hullGeometries, strapGeometry, hullEscGeometry, capSinkGeometry, capFanGeometry, capFanRotorGeometry,
  gearboxGeometry, servoGeometry,
  batteryInHull, tankGeometry, tankPosition, rescuePodGeometry, rescuePodPosition, pottingGeometry, gpsMastGeometry, REFIT_MATERIALS,
} from "./refitParts.js";

// Props are drawn as a faint motion-blur disc while spinning (a real
// 6000 rpm prop is invisible to the eye and to a 60 fps frame); the solid
// blades show only when the prop is stopped or barely turning.
const VISUAL_MAX_RPM = 380;   // disc / fan rotation drawn slower (avoids strobing)
const BLADES_BELOW_RPM = 400;
// the geared drive's unit swivel (TJ-FlyingFish rotates its units over
// [30, 150] deg about the arms for yaw, [A38]): 45 deg at the full yaw rate
const SWIVEL_MAX = Math.PI / 4, SWIVEL_FULL_RATE = 1.5;
const ARM_BOTTOM = 0.012;   // just under the 20 mm arm tube
// the Naviator's lower motor (R9): her motor mirrored through the arm's centre
// line, so its centre sits this far below the frame origin (the workshop
// fits it there, src/ui/refit3d.js)
export const coaxLowerMotorY = (P) => { const L = layout(P), mid = (L.motorY - P.motor.height / 2 - ARM_BOTTOM) / 2; return 2 * mid - L.motorY; };

function thermalMaterial(look) {
  const m = new THREE.MeshStandardMaterial({ color: look.color, roughness: look.roughness, metalness: look.metalness, emissive: 0x000000, vertexColors: true });
  m.userData.look = look;
  return m;
}

function setThermal(mat, tempC, xray) {
  const t = tempToT(tempC);
  const [r, g, b] = inferno(t);
  const look = mat.userData.look;
  if (xray) {
    mat.color.setRGB(r * 0.6, g * 0.6, b * 0.6);
    mat.metalness = 0.1; mat.roughness = 0.6;
    mat.emissive.setRGB(r, g, b);
    mat.emissiveIntensity = 0.55 + 0.9 * Math.min(1, Math.max(0, t));
  } else {
    mat.color.setHex(look.color);
    mat.metalness = look.metalness; mat.roughness = look.roughness;
    mat.emissive.setRGB(r, g * 0.6, b * 0.4);
    mat.emissiveIntensity = Math.max(0, t - 0.45) * 0.8; // only glows when really hot
  }
}

// X-ray "ghost glass": bright at grazing angles (a Fresnel rim), almost
// clear face-on, additive and depth-free, so the shell's shape reads as an
// outline you look straight through.
function ghostMaterial(color = 0x8fdcff, { base = 0.035, strength = 0.85, power = 2.4 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, base: { value: base }, strength: { value: strength }, power: { value: power } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform vec3 color; uniform float base, strength, power; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), power); gl_FragColor = vec4(color * (base + f * strength), 1.0); }",
    // forceSinglePass: additive light is the same in any order, and three.js's
    // two-pass draw of a transparent double-sided material re-derives its
    // shader parameters twice a frame (an allocation per object per frame)
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
  });
}

const CORNERS = [[-1, -1, "CW"], [1, -1, "CCW"], [1, 1, "CW"], [-1, 1, "CCW"]]; // diagonal pairs share direction

// rival: { night } for an AI racer: it gets a beacon in its own colour,
// bigger position lights and a faintly lit shell, so it can be picked out
// against a busy (or dark) city. The player's drone never gets these.
export function createDrone({ color = 0xc34b30, accent = 0xf2efe8, params, pod = "parcel", rival = null, refit = null }) {
  const P = params;
  const L = layout(P);
  // the waterproof refit (her unchanged drone, "none", draws as built)
  const R = (() => { const r = typeof refit === "string" ? REFITS[refit] : refit; return r && r.hull !== "none" ? r : null; })();
  const group = new THREE.Group();
  group.rotation.order = "YXZ";
  const half = L.half;                                 // 0.325 m centre-to-motor
  const sink = P.heatsink;

  // ---------------- frame: carbon plates, arms, landing gear + hardware
  const corners = CORNERS.map(([sx, sz, dir]) => ({ sx, sz, dir }));
  const frame = frameGeometries(P, corners, { release: !R });
  const carbonMat = MATERIALS.carbon();
  group.add(new THREE.Mesh(frame.carbon, carbonMat));
  group.add(new THREE.Mesh(frame.hardware, MATERIALS.hardware()));

  // ---------------- painted shell (see-through in x-ray mode)
  const canopy = createCanopy(P, { color, accent });
  group.add(canopy.group);
  // its x-ray twin: same geometry, ghost glass
  const ghostShellMat = ghostMaterial(0x8fdcff);
  const ghostCanopy = canopy.group.clone();
  ghostCanopy.traverse((o) => { if (o.isMesh) { o.material = ghostShellMat; o.castShadow = false; } });
  ghostCanopy.visible = false;
  group.add(ghostCanopy);
  if (R) canopy.group.visible = false;      // the refit has no shell: the hull is the box

  // ---------------- refit: the sealed hull and what hangs on it
  const refitParts = { solid: [], ghost: [] };
  let flangeMat = null;
  if (R) {
    const hg = hullGeometries(P, R);
    const hullMat = R.hull === "aluminium" ? REFIT_MATERIALS.aluminium() : REFIT_MATERIALS.acrylic();
    flangeMat = REFIT_MATERIALS.flange(color);
    const tube = new THREE.Mesh(hg.tube, hullMat);
    tube.renderOrder = 3;                          // clear acrylic draws after what is inside it
    const metal = new THREE.Mesh(hg.metal, flangeMat);
    const straps = new THREE.Mesh(strapGeometry(P, R), REFIT_MATERIALS.strap());
    const tank = new THREE.Mesh(tankGeometry(R), REFIT_MATERIALS.tank());
    tank.position.copy(tankPosition(P, R));
    const gps = new THREE.Mesh(gpsMastGeometry(), new THREE.MeshStandardMaterial({ color: 0x2a2d33, vertexColors: true, roughness: 0.5, metalness: 0.2 }));
    group.add(tube, metal, straps, tank, gps);
    refitParts.solid.push(tube, metal);
    refitParts.tube = tube;
    // x-ray twins: the hull and caps as ghost glass
    const ghostHull = ghostMaterial(0x8fdcff);
    for (const m of [tube, metal]) {
      const gm = new THREE.Mesh(m.geometry, ghostHull);
      gm.visible = false; gm.castShadow = false;
      group.add(gm); refitParts.ghost.push(gm);
    }
  }

  // Battery under the shell: 177 (along z) x 66 (x) x 58 (y) mm
  const batteryMat = thermalMaterial(THERMAL_LOOK.battery);
  const battery = new THREE.Mesh(merge([new THREE.BoxGeometry(P.battery.width, P.battery.height, P.battery.length)]), batteryMat);
  battery.position.y = L.batteryY;
  if (R) battery.position.copy(batteryInHull(P, R));
  group.add(battery);

  // Payload hanging under the body. A cardboard parcel, or for food
  // deliveries an insulated pod. Its size follows the live payload mass.
  const payloadMat = new THREE.MeshStandardMaterial(pod === "food"
    ? { color: 0x1f8a7a, roughness: 0.45, vertexColors: true, transparent: true }
    : { color: 0xc49a5e, roughness: 0.92, vertexColors: true, transparent: true });
  // (refit: the sealed rescue pod, a fixed 2.37 L can, §5.2)
  const payload = R ? new THREE.Mesh(rescuePodGeometry(R), REFIT_MATERIALS.pod()) : new THREE.Mesh(payloadGeometry(pod), payloadMat);
  const podMat = payload.material;
  group.add(payload);
  const ghostPayload = new THREE.Mesh(payload.geometry, ghostMaterial(0xf2c98a, { base: 0.02, strength: 0.6, power: 2.0 }));
  ghostPayload.visible = false;
  payload.add(ghostPayload);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshStandardMaterial({ color: pod === "food" ? 0xf2c14e : 0xf4f1ea, roughness: 0.8, transparent: true }));
  label.rotation.y = Math.PI;
  label.position.set(0.22, 0.04, -0.507);
  payload.add(label);
  if (R) label.visible = false;
  let shownMass = null;
  function sizePayload(kg) {
    if (kg === shownMass) return;
    shownMass = kg;
    if (R) {
      // the pod is there until it is handed over (payload 0); its
      // x-ray twin is a child, so this hides both
      payload.position.copy(rescuePodPosition(P, R));
      payload.visible = kg > 0.01;
      return;
    }
    const side = boxSide(kg);
    payload.scale.set(side, side, side);
    payload.position.y = L.podY(kg);
  }
  sizePayload(P.system.payload_mass);

  // ---------------- thermal parts, merged across the four arms
  // (all four motors / ESCs / sinks share one simulated temperature)
  const motorMat = thermalMaterial(THERMAL_LOOK.motor);
  const escMat = thermalMaterial(THERMAL_LOOK.esc);
  const sinkMat = thermalMaterial(THERMAL_LOOK.sink);
  const motorGeo = motorGeometry(P), escGeo = escGeometry(), sinkGeo = sinkGeometry(P), fanGeo = fanFrameGeometry();
  const motors = [], escs = [], sinks = [], fans = [], potting = [];
  const branches = [];
  const navLights = [];
  const blades = { [-1]: propGeometry(P, -1), [1]: propGeometry(P, 1) };
  const bladeMat = MATERIALS.prop();
  const discMat = MATERIALS.disc();
  const discGeo = propDiscGeometry(P);
  const rotorGeo = fanRotorGeometry(), rotorMat = MATERIALS.fanRotor();
  const lampCol = [];
  // the geared drive (R5b, W20): each motor, its potting and its gearbox are
  // one unit that a servo swivels about the arm to steer under water
  // (TJ-FlyingFish, [A38]); the prop turns with it
  const geared = !!R && R.drive === "geared";
  // the Naviator layout (R9, W22; Rutgers [A41]): a second potted motor under
  // each arm, upside down, its prop below spinning the other way. Built as the
  // upper rotor mirrored through the arm's centre line (scale y −1): a mirror
  // image of her prop is the pusher a lower rotor needs, and spun the other
  // way it blows down too
  const coaxial = !!R && R.drive === "coaxial";
  const armMidY = (L.motorY + coaxLowerMotorY(P)) / 2;
  const pottingGeo = geared ? pottingGeometry(P) : null, gbGeo = geared ? gearboxGeometry(P) : null, svGeo = geared ? servoGeometry(P) : null;
  const pottingMat = geared ? REFIT_MATERIALS.potting(R.potting) : null, gearMat = geared ? REFIT_MATERIALS.gearbox() : null, servoMat = geared ? REFIT_MATERIALS.servo() : null;
  for (const { sx, sz, dir } of corners) {
    const b = { dir: dir === "CW" ? -1 : 1 };
    const ang = armAngle(sx, sz);
    const m = new THREE.Matrix4().makeRotationY(ang);
    const place = (geo, y, z) => geo.clone().applyMatrix4(new THREE.Matrix4().makeTranslation(0, y, z).premultiply(m));
    if (!geared) motors.push(place(motorGeo, L.motorY, half));
    if (!R) {
      escs.push(place(escGeo, L.escY, ESC_Z));
      sinks.push(place(sinkGeo, L.sinkY, ESC_Z));
      fans.push(place(fanGeo, L.fanY, L.fanZ));
    } else if (R.potting !== "none" && !geared) potting.push(place(pottingGeometry(P), L.motorY, half));

    const arm = new THREE.Group();
    arm.rotation.y = ang;          // local +z points out along the arm
    group.add(arm);
    b.arm = arm;

    b.unit = null;
    if (geared) {
      b.unit = new THREE.Group();
      b.unit.position.set(0, L.motorY, half);
      b.unit.add(new THREE.Mesh(motorGeo, motorMat), new THREE.Mesh(gbGeo, gearMat));
      if (R.potting !== "none") b.unit.add(new THREE.Mesh(pottingGeo, pottingMat));
      arm.add(b.unit);
      const servo = new THREE.Mesh(svGeo, servoMat);
      servo.position.set(0, L.motorY, half);
      arm.add(servo);
    }
    b.swivel = 0;

    b.lower = null;
    if (coaxial) {
      const lo = new THREE.Group();
      lo.position.set(0, 2 * armMidY, half);
      lo.scale.y = -1;
      const lm = new THREE.Mesh(motorGeo, motorMat); lm.position.y = L.motorY; lo.add(lm);
      if (R.potting !== "none") { const lp = new THREE.Mesh(pottingGeometry(P), REFIT_MATERIALS.potting(R.potting)); lp.position.y = L.motorY; lo.add(lp); }
      const lprop = new THREE.Group();
      lprop.position.y = L.propY;
      const lb = new THREE.Mesh(blades[b.dir], bladeMat), ld = new THREE.Mesh(discGeo, discMat);
      ld.position.y = 0.002; ld.castShadow = false; ld.renderOrder = 2;
      lprop.add(lb, ld);
      lo.add(lprop);
      arm.add(lo);
      b.lower = { group: lo, prop: lprop, blades: lb, disc: ld };
    }

    // Propeller: blades + motion-blur disc, spinning together
    b.prop = new THREE.Group();
    if (b.unit) { b.prop.position.set(0, L.propY - L.motorY, 0); b.unit.add(b.prop); }
    else { b.prop.position.set(0, L.propY, half); arm.add(b.prop); }
    b.blades = new THREE.Mesh(blades[b.dir], bladeMat);
    b.prop.add(b.blades);
    b.disc = new THREE.Mesh(discGeo, discMat);
    b.disc.position.y = 0.002;
    b.disc.castShadow = false;
    b.disc.renderOrder = 2;
    b.prop.add(b.disc);

    // Fan impeller at the inboard end of the sink, blowing outward
    // (refit: on the end caps, only with the IP68 fans kept)
    b.fanRotor = null;
    if (!R) {
      b.fanRotor = new THREE.Mesh(rotorGeo, rotorMat);
      b.fanRotor.position.set(0, L.fanY, L.fanZ - 0.0035);
      arm.add(b.fanRotor);
    }

    b.propAngle = Math.random() * Math.PI;
    b.fanAngle = 0;
    b.local = { escZ: ESC_Z, fanY: L.fanY, armAngle: ang, half };
    // Navigation light under the arm end: red left (port), green right
    // (starboard), white strobes at the back, like an aircraft. Front is -z.
    const navColor = sz < 0 ? (sx < 0 ? 0xff2a2a : 0x2aff6a) : 0xffffff;
    const lampZ = half - 0.03;
    lampCol.push({ m, z: lampZ, color: new THREE.Color(navColor) });
    navLights.push({ arm, color: navColor, strobe: sz > 0, z: lampZ });
    branches.push(b);
  }
  if (motors.length) group.add(new THREE.Mesh(merge(motors), motorMat));
  if (!R) {
    group.add(new THREE.Mesh(merge(escs), escMat));
    group.add(new THREE.Mesh(merge(sinks), sinkMat));
    group.add(new THREE.Mesh(merge(fans), MATERIALS.fanFrame()));
  } else {
    // ESCs inside on the end caps, their sinks through the caps (R2)
    group.add(new THREE.Mesh(hullEscGeometry(P, R), escMat));
    group.add(new THREE.Mesh(capSinkGeometry(P, R), sinkMat));
    if (potting.length) group.add(new THREE.Mesh(merge(potting), REFIT_MATERIALS.potting(R.potting)));
    if (R.fans) {
      // IP68 fans over the sinks (R2b), axis vertical
      group.add(new THREE.Mesh(capFanGeometry(P, R), REFIT_MATERIALS.ip68Fan()));
      const rg = capFanRotorGeometry();
      refitBranches(P, R).forEach((rb, i) => {
        const rotor = new THREE.Mesh(rg, rotorMat);
        rotor.position.set(rb.fan.x, rb.fan.y + 0.0035, rb.fan.z);
        group.add(rotor);
        branches[i].fanRotor = rotor;
      });
    }
  }
  for (const g of [...motors, ...escs, ...sinks, ...fans, ...potting]) g.dispose();

  // nav LEDs: small lenses (one mesh) plus a small glow each
  const lampGeo = merge(lampCol.map(({ m, z, color }) => {
    const s = new THREE.SphereGeometry(0.0045, 10, 8);
    s.translate(0, -ARM_BOTTOM, z).applyMatrix4(m);
    s.userData.tint = [color.r, color.g, color.b];
    return s;
  }));
  const lamps = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  group.add(lamps);

  group.traverse((o) => { if (o.isMesh && o.material !== discMat && o !== lamps) o.castShadow = true; });
  // clear acrylic casts no solid shadow; ghost twins none at all
  if (refitParts.tube && R.hull !== "aluminium") refitParts.tube.castShadow = false;
  for (const g of refitParts.ghost) g.castShadow = false;
  const navGlows = navLights.map((n) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: n.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.setScalar(n.strobe ? 0.065 : 0.055);
    sp.position.set(0, -ARM_BOTTOM - 0.003, n.z);
    n.arm.add(sp);
    return { sp, strobe: n.strobe };
  });
  let navT = Math.random() * 2;

  // Rival marker. Real drones flying at night carry an anti-collision
  // strobe visible for miles (FAA Part 107.29 asks for one visible at
  // 3 statute miles); here a beacon in the rival's colour on top of the
  // shell, always lit, with the aviation double flash. The scene sizes it
  // so it never shrinks below a few pixels (scene.js, rival markers).
  let beacon = null;
  if (rival) {
    // a halo in the rival's colour around a near-white hot core
    const glow = (c, s) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
      sp.scale.setScalar(s); sp.renderOrder = 6;
      return sp;
    };
    beacon = glow(new THREE.Color(color), 1);
    beacon.add(glow(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.7), 0.38));
    beacon.position.set(0, L.batteryY + 0.1, 0);
    beacon.userData.base = 0.32;
    beacon.userData.local = beacon.position.clone();   // the scene nudges it toward the camera
    group.add(beacon);
    // position lights read at a distance (x2.5), the shell faintly lit in its colour
    for (const g of navGlows) g.sp.scale.multiplyScalar(2.5);
    canopy.shellMat.emissive.setHex(color);
    canopy.shellMat.emissiveIntensity = rival.night ? 0.55 : 0.15;
  }

  // X-ray heat halos: a soft glow on each motor, ESC and the battery,
  // coloured like the part and growing as it nears its own limit.
  const halo = (parent, x, y, z, base) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    sp.position.set(x, y, z); sp.visible = false; sp.renderOrder = 5; sp.userData.base = base;
    parent.add(sp);
    return sp;
  };
  const escAt = R ? refitBranches(P, R).map((rb) => rb.esc) : null;
  const halos = {
    motor: branches.map((b) => halo(b.arm, 0, L.motorY, half, 0.12)),
    esc: R ? escAt.map((p) => halo(group, p.x, p.y, p.z, 0.1)) : branches.map((b) => halo(b.arm, 0, L.escY, ESC_Z, 0.1)),
    battery: [halo(group, battery.position.x, battery.position.y, battery.position.z, 0.22)],
  };
  const PART_INDEX = { battery: 0, esc: 1, motor: 2 };

  let xrayOn = false;
  let lastTemps = null;
  let lastYaw = null;

  let lastAmbient = 25, lastLimits = { battery: P.battery.temp_limit, esc: P.esc.temp_limit, motor: P.motor.temp_limit };
  function applyThermal() {
    if (!lastTemps) return;
    const [Tb, Te, Tm, Th] = lastTemps;
    setThermal(batteryMat, Tb, xrayOn);
    setThermal(motorMat, Tm, xrayOn);
    setThermal(escMat, Te, xrayOn);
    setThermal(sinkMat, Th, xrayOn);
    for (const [part, list] of Object.entries(halos)) {
      const T = lastTemps[PART_INDEX[part]];
      const near = Math.min(1, Math.max(0, (T - lastAmbient) / Math.max(1, lastLimits[part] - lastAmbient)));
      const [r, g, b] = inferno(tempToT(T));
      for (const sp of list) {
        sp.visible = xrayOn;
        sp.material.color.setRGB(r, g, b);
        sp.material.opacity = 0.25 + 0.75 * near;
        sp.scale.setScalar(sp.userData.base * (0.8 + 1.4 * near));
      }
    }
  }

  // Materials that fade are created transparent (opacity 1 when solid),
  // so switching x-ray never needs a shader rebuild (the inset camera
  // toggles it every frame).
  function setXray(on) {
    xrayOn = on;
    // the painted shell and the parcel give way to ghost-glass twins
    canopy.group.visible = !on && !R;
    ghostCanopy.visible = on && !R;
    podMat.visible = !on;
    label.visible = !on && !R;
    ghostPayload.visible = on;
    // the refit's hull and caps turn to ghost glass, so the battery, ESCs and tank show
    for (const m of refitParts.solid) m.visible = !on;
    for (const m of refitParts.ghost) m.visible = on;
    // the carbon frame picks up a faint blueprint glow so the structure reads
    carbonMat.emissive?.setHex(on ? 0x12324a : 0x000000);
    applyThermal();
  }

  function setColors(c, a) { canopy.shellMat.color.set(c); flangeMat?.color.set(c); if (a !== undefined) canopy.accentMat.color.set(a); }

  // The heading, drawn (scene.js passes its interpolated yaw each frame).
  const UP = new THREE.Vector3(0, 1, 0), _ax = new THREE.Vector3(), _qy = new THREE.Quaternion();
  const swim = { on: false, arc: new THREE.Quaternion() };
  function setYaw(yaw) {
    if (swim.on) group.quaternion.copy(swim.arc).multiply(_qy.setFromAxisAngle(UP, yaw));
    else group.rotation.y = yaw;
  }

  // Apply simulated state to the model.
  function update(sim, dt) {
    navT += dt;
    // a battery cut takes the power: the nav lights go out
    for (const g of navGlows) g.sp.material.opacity = sim.powerLost ? 0 : g.strobe ? (navT % 1.2 < 0.08 || (navT % 1.2 > 0.2 && navT % 1.2 < 0.28) ? 1 : 0.05) : 0.8;
    if (beacon) {
      // steady glow, double flash every 1.2 s, half a beat after the white strobes
      const ph = (navT + 0.6) % 1.2, flash = !sim.powerLost && (ph < 0.07 || (ph > 0.16 && ph < 0.23));
      beacon.material.opacity = sim.powerLost ? 0 : flash ? 1 : 0.8;
      beacon.children[0].material.opacity = beacon.material.opacity;
      beacon.userData.flash = flash ? 1.5 : 1;
    }
    const pos = sim.flight.pos;
    group.position.set(pos.x, pos.y + GROUND_CLEARANCE, pos.z);
    sizePayload(sim.P.system.payload_mass);
    // Under water (physics/swim.js SW2, SW5): the body is turned to the
    // simulated rotor axis, about its centre of mass (SW7), and the heading
    // is the yaw about the vertical after it (tilt, then torsion: no Euler
    // angles, which lock at 90 deg of pitch, the attitude of a fast swim).
    const axis = sim.mode === "water" ? sim.flight.axis : null;
    swim.on = !!axis;
    if (axis) {
      swim.arc.setFromUnitVectors(UP, _ax.set(axis.x, axis.y, axis.z));
      const c = (sim.body?.cg ?? GROUND_CLEARANCE) - GROUND_CLEARANCE;     // centre of mass, drone-local height
      group.position.y += c;
      group.position.sub(_ax.set(0, c, 0).applyQuaternion(swim.arc));
      setYaw(sim.flight.yaw);
    } else {
      const T = sim.flight.thrust;
      const sin = Math.sin(sim.flight.yaw), cos = Math.cos(sim.flight.yaw);
      let pitch = 0, roll = 0;
      if (T.y > 0) {
        const fwd = -sin * T.x - cos * T.z;
        const right = cos * T.x - sin * T.z;
        pitch = -Math.atan2(fwd, T.y);
        roll = -Math.atan2(right, T.y);
      }
      // after a cut-out it tumbles as it falls, then lies tilted where it hit
      if (sim.falling) { pitch = sim.fallTime * 2.4; roll = sim.fallTime * 1.3; }
      else if (sim.crash && sim.crash.height > 0.5) { pitch = 0.3; roll = 0.45; }
      group.rotation.set(pitch, sim.flight.yaw, roll);
    }

    lastTemps = sim.temps;
    lastAmbient = sim.ambient ?? lastAmbient;
    applyThermal();
    const r = sim.lastRates;
    const rpm = r ? r.rpm : 0;
    const fan = r ? r.fan_speed : 0;
    // disc fades in as the prop spools up; blades show only when (nearly) stopped
    const spin = Math.min(1, rpm / 1500);
    discMat.opacity = spin * (0.7 + 0.3 * Math.min(1, rpm / 6700));
    const showBlades = rpm < BLADES_BELOW_RPM;
    // the geared drive steers its yaw under water by swivelling its units
    // about the arms (TJ-FlyingFish's yaw mode): the tilt follows the turn
    // rate, up to 45 deg at the full rate; level again in the air
    let swivelTo = 0;
    if (geared) {
      const yaw = sim.flight.yaw, rate = lastYaw === null || !(dt > 0) ? 0 : (yaw - lastYaw) / dt;
      lastYaw = yaw;
      if (sim.mode === "water") swivelTo = Math.max(-1, Math.min(1, rate / SWIVEL_FULL_RATE)) * SWIVEL_MAX;
    }
    for (const b of branches) {
      if (b.unit) { b.swivel += (swivelTo - b.swivel) * Math.min(1, dt * 6); b.unit.rotation.z = b.swivel; }
      const vis = Math.min(rpm, VISUAL_MAX_RPM);
      b.propAngle += b.dir * (vis / 60) * Math.PI * 2 * dt;
      b.prop.rotation.y = b.propAngle;
      b.blades.visible = showBlades;
      b.disc.visible = spin > 0;
      if (b.lower) {   // counter-rotating (the mirror keeps rotation.y's sense: −angle turns it the other way)
        b.lower.prop.rotation.y = -b.propAngle;
        b.lower.blades.visible = showBlades;
        b.lower.disc.visible = spin > 0;
      }
      b.fanAngle += (fan * 5000 > 0 ? Math.min(fan * 5000, VISUAL_MAX_RPM) : 0) / 60 * Math.PI * 2 * dt;
      if (b.fanRotor) { if (R) b.fanRotor.rotation.y = b.fanAngle; else b.fanRotor.rotation.z = b.fanAngle; }
    }
  }

  // World positions used by the airflow particle systems.
  // (refit: the fans and sinks are on the end caps; air goes down the channels)
  const capFlow = R ? refitBranches(P, R) : null;
  function anchors() {
    group.updateMatrixWorld(true);
    if (R) {
      const down = new THREE.Vector3(0, -1, 0).transformDirection(group.matrixWorld);
      return branches.map((b, i) => {
        const prop = new THREE.Vector3(0, L.propY, b.local.half).applyMatrix4(new THREE.Matrix4().makeRotationY(b.local.armAngle)).applyMatrix4(group.matrixWorld);
        const c = capFlow[i];
        const fanOut = new THREE.Vector3(c.sink.x, c.fan.y - 0.01, c.sink.z + c.sz * 0.01).applyMatrix4(group.matrixWorld);
        return { prop, fanOut, along: down.clone() };
      });
    }
    return branches.map((b) => {
      const prop = new THREE.Vector3(0, L.propY, b.local.half);
      const fanOut = new THREE.Vector3(0, b.local.fanY, b.local.escZ - sink.length / 2);
      const m = new THREE.Matrix4().makeRotationY(b.local.armAngle);
      prop.applyMatrix4(m).applyMatrix4(group.matrixWorld);
      fanOut.applyMatrix4(m).applyMatrix4(group.matrixWorld);
      const along = new THREE.Vector3(0, 0, 1).applyMatrix4(m).transformDirection(group.matrixWorld);
      return { prop, fanOut, along };
    });
  }

  // World positions for the x-ray part tags: a front motor, a front ESC
  // (on the other arm, so tags don't overlap) and the battery.
  function partAnchors() {
    group.updateMatrixWorld(true);
    const at = (obj) => obj.getWorldPosition(new THREE.Vector3());
    return { motor: at(halos.motor[1]), esc: at(halos.esc[0]), battery: at(halos.battery[0]) };
  }

  setXray(false);
  // (payload: the pod or parcel mesh; the water level's diver takes the rescue pod from it, render/divePieces.js)
  // a motor's centre, world frame (the drone select's close-up looks at one)
  function motorAt(i = 0, lower = false) {
    group.updateMatrixWorld(true);
    const b = branches[i];
    if (lower && b.lower) return new THREE.Vector3(0, L.motorY, 0).applyMatrix4(b.lower.group.matrixWorld);
    return new THREE.Vector3(0, L.motorY, b.local.half).applyMatrix4(new THREE.Matrix4().makeRotationY(b.local.armAngle)).applyMatrix4(group.matrixWorld);
  }
  // the geared drive's units swivelled by `angle` about their arms (posed, not flown: the drone select)
  function setSwivel(angle) { for (const b of branches) if (b.unit) { b.swivel = angle; b.unit.rotation.z = angle; } }
  return { group, update, setYaw, setXray, setColors, anchors, partAnchors, motorAt, setSwivel, beacon, payload, refit: R ? { ...R } : null, rotors: branches.length * (coaxial ? 2 : 1), get xray() { return xrayOn; }, get swivel() { return branches.map((b) => b.swivel); } };
}


// ============================================================
// Game effects in the 3D view (render only, no physics):
//  - next-gate decoration: a counter-rotating dashed inner ring and
//    air streaming through the ring in the direction of travel
//  - a burst of sparks and an expanding ring when a gate is passed
//    (or an order is picked up / dropped off)
//  - guide chevrons leading toward the current objective
//  - landing assist: a marker on the surface under the drone and a
//    drop line, green when the drone is over its pad
//  - speed streaks at high speed
// ============================================================

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RING_RADIUS, PAD_RADIUS } from "../sim/world.js";
import { glowTexture } from "./environment.js";
import { guidePath, pointAt, bearing, turnCue, turnArc } from "./guide.js";

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
// guide chevrons: first one this far along the path, then every CHEV_GAP m
const CHEV_START = 10, CHEV_GAP = 7;
// a quiz gate's guide ends this far before the gate (the start of its square)
const QUIZ_GUIDE_END = 35;
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4();

function chevronGeometry() {
  // a flat ">" pointing along +z, lying in the xz plane
  const a = new THREE.BoxGeometry(0.28, 0.06, 2.2); a.rotateY(0.62); a.translate(-0.62, 0, -0.35);
  const b = new THREE.BoxGeometry(0.28, 0.06, 2.2); b.rotateY(-0.62); b.translate(0.62, 0, -0.35);
  return mergeGeometries([a, b]);
}

export class GameFx {
  constructor(scene, session, gateMeshes) {
    this.scene = scene;
    this.session = session;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.t = 0;

    // --- next-gate decoration (one set, moved to the current gate's rings)
    this.deco = [];
    const dashGeo = [];
    for (let k = 0; k < 8; k++) { const g = new THREE.TorusGeometry(RING_RADIUS - 0.9, 0.07, 6, 10, Math.PI / 8); g.rotateZ((k * Math.PI) / 4); dashGeo.push(g); }
    const dashes = mergeGeometries(dashGeo);
    for (let i = 0; i < 3; i++) {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(dashes, new THREE.MeshBasicMaterial({ color: 0xffffff, ...ADD, opacity: 0.8 }));
      grp.add(ring);
      const n = 40, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (RING_RADIUS - 1.2); seed[3 * k] = Math.cos(a) * r; seed[3 * k + 1] = Math.sin(a) * r; seed[3 * k + 2] = Math.random(); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const flow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.26, map: glowTexture(), ...ADD, opacity: 0.6 }));
      flow.frustumCulled = false;
      grp.add(flow);
      grp.visible = false;
      this.group.add(grp);
      this.deco.push({ grp, ring, flow, pos, seed });
    }

    // --- fan-failure smoke: dark puffs from the four fans for a few seconds
    {
      const n = 160, pos = new Float32Array(n * 3);
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.smoke = { n, pos, vel: new Float32Array(n * 3), age: new Float32Array(n).fill(9), next: 0, until: -1,
        points: new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x3b3b3b, size: 0.32, map: glowTexture(), transparent: true, opacity: 0.75, depthWrite: false })) };
      this.smoke.points.frustumCulled = false;
      this.smoke.points.visible = false;
      this.group.add(this.smoke.points);
    }

    // --- bursts (pooled)
    this.bursts = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, 0.25, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, ...ADD, opacity: 0 }));
      const n = 70, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, map: glowTexture(), ...ADD, opacity: 0 }));
      sparks.frustumCulled = false;
      ring.visible = sparks.visible = false;
      this.group.add(ring, sparks);
      this.bursts.push({ ring, sparks, pos, vel, age: 9, n });
    }

    // --- guide chevrons
    const chevGeo = chevronGeometry();
    this.chevrons = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(chevGeo, new THREE.MeshBasicMaterial({ color: 0x2fc6ee, transparent: true, depthWrite: false, opacity: 0.6, side: THREE.DoubleSide }));
      m.visible = false;
      this.group.add(m);
      this.chevrons.push(m);
    }

    // --- landing assist
    this.marker = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 40), new THREE.MeshBasicMaterial({ color: 0xf2c14e, ...ADD, opacity: 0.9, side: THREE.DoubleSide }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.renderOrder = 5;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]);
    this.dropLine = new THREE.Line(lineGeo, new THREE.LineDashedMaterial({ color: 0xf2c14e, dashSize: 0.6, gapSize: 0.5, transparent: true, opacity: 0.8, depthWrite: false }));
    this.dropLine.frustumCulled = false;
    this.padRing = new THREE.Mesh(new THREE.RingGeometry(PAD_RADIUS - 0.5, PAD_RADIUS, 64), new THREE.MeshBasicMaterial({ color: 0x7fdc9a, ...ADD, opacity: 0.6, side: THREE.DoubleSide }));
    this.padRing.rotation.x = -Math.PI / 2;
    this.group.add(this.marker, this.dropLine, this.padRing);
    this.marker.visible = this.dropLine.visible = this.padRing.visible = false;

    // --- speed streaks around the camera
    const N = 70;
    this.streak = { n: N, pos: new Float32Array(N * 6), seeds: Array.from({ length: N }, () => [Math.random(), Math.random(), Math.random()]) };
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(this.streak.pos, 3));
    this.streak.mesh = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xffffff, ...ADD, opacity: 0 }));
    this.streak.mesh.frustumCulled = false;
    this.group.add(this.streak.mesh);
  }

  // Objective for guidance: { x, y, z, pad: {x, z, y, r} | null }
  objective() {
    const s = this.session, p = s.player.flight.pos;
    if (s.mission.free) return null;
    // a pickup or drop-off pad (on a gate course, between them come the gates)
    // the water level, in the cave: follow the passage (sim/session.js caveGuide)
    const cg = s.caveGuide?.();
    if (cg) return { x: cg.x, y: cg.y, z: cg.z, pad: null };
    // ...and still under water with every job done: up to the surface first
    if (s.diver && s.player.mode === "water" && s.deliveriesDone && s.playerRacer.nextGate >= s.world.gates.length) return { x: p.x, y: s.world.sea.level, z: p.z, pad: null };
    const task = s.currentTask;
    if (task) {
      const st = task.stop;
      return { x: st.x, y: st.roof + 8, z: st.z, pad: { x: st.x, z: st.z, y: st.roof, r: s.zoneRadius(st) } };
    }
    const g = s.world.gates[s.playerRacer.nextGate];
    if (g) return { x: g.center.x, y: g.center.y, z: g.center.z, pad: null, gate: g };
    const f = s.world.finish;
    return { x: f.x, y: f.roof + 8, z: f.z, pad: { x: f.x, z: f.z, y: f.roof, r: PAD_RADIUS } };
  }

  burst(x, y, z, color, facing = null) {
    const b = this.bursts.find((q) => q.age > 1.2) ?? this.bursts[0];
    b.age = 0;
    b.ring.position.set(x, y, z);
    b.ring.rotation.set(0, facing ?? 0, 0);
    if (facing === null) b.ring.rotation.x = Math.PI / 2;
    b.ring.material.color.set(color); b.sparks.material.color.set(color);
    for (let i = 0; i < b.n; i++) {
      const a = Math.random() * 6.283, e = (Math.random() - 0.5) * (facing === null ? 0.5 : 2.4), sp = 6 + Math.random() * 10;
      b.pos[3 * i] = x; b.pos[3 * i + 1] = y; b.pos[3 * i + 2] = z;
      b.vel[3 * i] = Math.cos(a) * Math.cos(e) * sp; b.vel[3 * i + 1] = Math.sin(e) * sp; b.vel[3 * i + 2] = Math.sin(a) * Math.cos(e) * sp;
    }
    b.ring.visible = b.sparks.visible = true;
  }

  handleEvent(e) {
    const s = this.session;
    if (e.type === "gate" || e.type === "quiz") {
      const g = s.world.gates[e.type === "gate" ? e.index : s.playerRacer.nextGate - 1];
      if (!g) return;
      const p = s.player.flight.pos;
      const ring = g.rings.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) ? b : a));
      const col = e.type === "quiz" ? (e.correct ? 0x7fdc9a : 0xff4d3d) : 0x5fd3f3;
      this.burst(ring.x, ring.y, ring.z, col, Math.atan2(g.normal.x, g.normal.z));
    } else if (e.type === "pickup" || e.type === "dropoff") {
      this.burst(e.stop.x, e.stop.roof + 1.5, e.stop.z, e.type === "pickup" ? 0xf2c14e : 0x7fdc9a);
    } else if (e.type === "fan-failure") {
      this.smoke.until = this.t + 7;
      this.smoke.points.visible = true;
      this.sparkFans = true;   // sparks at the fans on the next update (needs anchors)
    } else if (e.type === "player-failed" && e.failure.kind === "thermal") {
      // smoke from the overheated electronics
      this.smoke.until = this.t + 4;
      this.smoke.points.visible = true;
    } else if (e.type === "player-crashed" || e.type === "rival-crashed") {
      if (e.crash.height > 0.5) this.burst(e.pos.x, e.pos.y + 0.4, e.pos.z, 0xffa040);
      if (e.type === "player-crashed") { this.smoke.until = this.t + 4; this.smoke.points.visible = true; }
    } else if (e.type === "player-delivered") {
      // celebrate on the pad, flat around the landed drone (not in the camera's face)
      const p = s.player.flight.pos;
      this.burst(p.x, p.y + 0.3, p.z, 0x7fdc9a);
    }
  }

  // view: the player drone as drawn (interpolated, scene.interpolate), so
  // the guide and the landing marker move with it on every frame
  update(dt, camera, anchors, view = null) {
    this.t += dt;
    // fan-failure smoke and sparks
    const sm = this.smoke;
    if (sm.points.visible && anchors) {
      const an = anchors();
      if (this.sparkFans) { this.sparkFans = false; for (const a of an) this.burst(a.fanOut.x, a.fanOut.y, a.fanOut.z, 0xffa040); }
      if (this.t < sm.until) {
        for (let k = 0; k < 3; k++) {
          const i = sm.next; sm.next = (sm.next + 1) % sm.n;
          const a = an[i % an.length].fanOut;
          sm.pos[3 * i] = a.x; sm.pos[3 * i + 1] = a.y; sm.pos[3 * i + 2] = a.z;
          sm.vel[3 * i] = (Math.random() - 0.5) * 0.6; sm.vel[3 * i + 1] = 0.6 + Math.random() * 0.6; sm.vel[3 * i + 2] = (Math.random() - 0.5) * 0.6;
          sm.age[i] = 0;
        }
      }
      let alive = 0;
      for (let i = 0; i < sm.n; i++) {
        if (sm.age[i] > 2.2) { sm.pos[3 * i + 1] = -1e4; continue; }
        alive++; sm.age[i] += dt;
        sm.pos[3 * i] += sm.vel[3 * i] * dt; sm.pos[3 * i + 1] += sm.vel[3 * i + 1] * dt; sm.pos[3 * i + 2] += sm.vel[3 * i + 2] * dt;
      }
      sm.points.geometry.attributes.position.needsUpdate = true;
      if (!alive && this.t >= sm.until) sm.points.visible = false;
    }
    const s = this.session, d = s.player, f = d.flight, p = view ?? f.pos;
    const obj = this.objective();

    // next-gate decoration
    const g = obj?.gate;
    this.deco.forEach((dc, i) => {
      const ring = g?.rings[i];
      dc.grp.visible = !!ring;
      if (!ring) return;
      dc.grp.position.set(ring.x, ring.y, ring.z);
      dc.grp.rotation.set(0, Math.atan2(g.normal.x, g.normal.z), 0);
      dc.ring.rotation.z = this.t * (i % 2 ? -0.8 : 0.8);
      const col = ring.label ? [0x5fd3f3, 0xf2c14e, 0xb59cff][ring.option] : 0xffffff;
      dc.ring.material.color.set(col); dc.flow.material.color.set(col);
      for (let k = 0; k < dc.seed.length / 3; k++) {
        const ph = (dc.seed[3 * k + 2] + this.t * 0.5) % 1;
        dc.pos[3 * k] = dc.seed[3 * k]; dc.pos[3 * k + 1] = dc.seed[3 * k + 1]; dc.pos[3 * k + 2] = (ph - 0.5) * 9; // along the travel direction
      }
      dc.flow.geometry.attributes.position.needsUpdate = true;
    });

    // bursts
    for (const b of this.bursts) {
      if (b.age > 1.2) { b.ring.visible = b.sparks.visible = false; continue; }
      b.age += dt;
      const k = b.age / 1.2;
      b.ring.scale.setScalar(1 + k * 1.6);
      b.ring.material.opacity = (1 - k) * 0.9;
      b.sparks.material.opacity = 1 - k;
      for (let i = 0; i < b.n; i++) {
        b.vel[3 * i + 1] -= 9.81 * dt * 0.6;
        b.pos[3 * i] += b.vel[3 * i] * dt; b.pos[3 * i + 1] += b.vel[3 * i + 1] * dt; b.pos[3 * i + 2] += b.vel[3 * i + 2] * dt;
      }
      b.sparks.geometry.attributes.position.needsUpdate = true;
    }

    // Guide chevrons along a curve to the objective (render/guide.js): it
    // leaves along the drone's heading and arrives along the gate's
    // direction of travel, so right after a gate the trail bends round the
    // corner into the next street. Each chevron faces the camera and points
    // along the path as seen on screen ("^" straight on, ">" for a right
    // turn). Hidden close in and when landing. For a quiz gate the path
    // ends at the start of its square, and only shows while you still have
    // to turn into that street: lined up on the square, the A/B/C markers
    // take over (the guide never points into a particular ring).
    const yawNow = view?.yaw ?? f.yaw;
    let path = null, endGap = 8;
    if (obj && !d.finished) {
      const from = { x: p.x, y: p.y - 1.2, z: p.z };
      const gt = obj.gate;
      if (gt) {
        const n = gt.normal, c = gt.center;
        const along = (p.x - c.x) * n.x + (p.z - c.z) * n.z;            // < 0 before the gate
        if (gt.quiz !== undefined) {
          const lat = Math.abs((p.x - c.x) * n.z - (p.z - c.z) * n.x);
          const lined = -Math.sin(yawNow) * n.x - Math.cos(yawNow) * n.z > 0.9 && lat < 15;
          if (along < -QUIZ_GUIDE_END && !lined) path = guidePath(from, yawNow, { x: c.x - n.x * QUIZ_GUIDE_END, y: c.y - 1.2, z: c.z - n.z * QUIZ_GUIDE_END }, n);
          endGap = 0;
        } else if (Math.hypot(c.x - p.x, c.z - p.z) > 14) path = guidePath(from, yawNow, { x: c.x, y: c.y - 1.2, z: c.z }, n);
      } else if (!obj.pad || Math.hypot(obj.x - p.x, obj.z - p.z) >= 30) {
        const dx = obj.x - p.x, dz = obj.z - p.z, L = Math.hypot(dx, dz) || 1;
        path = guidePath(from, yawNow, { x: obj.x, y: obj.y, z: obj.z }, { x: dx / L, z: dz / L });
      }
    }
    // Turn arrow: the objective well off the nose (a corner, right after a
    // gate): the path above lies beside the drone, out of the chase
    // camera's view, so the chevrons sweep round in front of the drone
    // toward it instead (guide.js turnArc). Same thresholds and hysteresis
    // as the HUD's turn cue, so the two always agree.
    if (this.hideGuide) path = null;     // (the cave: see scene.js)
    const aimAt = obj?.gate ? obj.gate.center : obj;
    const b = aimAt ? bearing(yawNow, p, aimAt) : 0;
    this.turnMode = (path || (obj && !obj.pad)) && !d.finished && !this.hideGuide ? turnCue(b, this.turnMode ?? null) : null;
    this.guidePath = path;   // read by the browser tests
    const cam = camera.position;
    const nArc = 4;
    this.chevrons.forEach((c, i) => {
      let pos, tan;
      if (this.turnMode) {
        c.visible = i < nArc;
        if (!c.visible) return;
        const u = (i / nArc + this.t * 0.55) % 1;
        ({ pos, tan } = turnArc({ x: p.x, y: p.y - 0.9, z: p.z }, yawNow, b, u));
        c.scale.setScalar(0.62);
        c.material.opacity = 0.75 * Math.min(1, u / 0.15) * Math.min(1, (1 - u) / 0.25);
      } else {
        const s0 = CHEV_START + ((i * CHEV_GAP + this.t * 8) % (CHEV_GAP * this.chevrons.length));
        c.visible = !!path && s0 < path.total - endGap;
        if (!c.visible) return;
        ({ pos, tan } = pointAt(path, s0));
        c.scale.setScalar(1);
        const span = CHEV_GAP * this.chevrons.length;
        c.material.opacity = 0.5 * Math.min(1, (s0 - CHEV_START) / 5) * Math.min(1, (CHEV_START + span - s0) / 10) * Math.min(1, (path.total - endGap - s0) / 6);
      }
      c.position.set(pos.x, pos.y, pos.z);
      // local y faces the camera, local z (the chevron's point) follows the
      // path's direction as it appears on screen
      _v.set(cam.x - pos.x, cam.y - pos.y, cam.z - pos.z).normalize();
      _t.set(tan.x, tan.y, tan.z).addScaledVector(_v, -(tan.x * _v.x + tan.y * _v.y + tan.z * _v.z));
      if (_t.lengthSq() < 1e-4) _t.set(0, 1, 0).addScaledVector(_v, -_v.y);
      _t.normalize();
      _x.crossVectors(_v, _t);
      c.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _v, _t));
    });

    // landing assist
    const pad = obj?.pad;
    const nearPad = pad && Math.hypot(pad.x - p.x, pad.z - p.z) < 60 && f.airborne;
    this.marker.visible = this.dropLine.visible = this.padRing.visible = !!nearPad;
    if (nearPad) {
      const ground = s.world.groundHeight(p.x, p.z, p.y);
      const over = Math.hypot(pad.x - p.x, pad.z - p.z) <= pad.r;
      const col = over ? 0x7fdc9a : 0xf2c14e;
      this.marker.position.set(p.x, ground + 0.08, p.z);
      this.marker.scale.setScalar(1 + 0.12 * Math.sin(this.t * 6));
      this.marker.material.color.set(col); this.dropLine.material.color.set(col);
      const lp = this.dropLine.geometry.attributes.position;
      lp.setXYZ(0, p.x, p.y - 0.4, p.z); lp.setXYZ(1, p.x, ground + 0.1, p.z); lp.needsUpdate = true;
      this.dropLine.computeLineDistances();
      this.padRing.position.set(pad.x, pad.y + 0.06, pad.z);
      this.padRing.scale.setScalar(pad.r / PAD_RADIUS);
      this.padRing.material.opacity = 0.35 + 0.3 * Math.sin(this.t * 3.5) ** 2;
      this.padRing.material.color.set(over ? 0x7fdc9a : 0xf2c14e);
    }

    // speed streaks
    const sp = Math.hypot(f.vel.x, f.vel.y, f.vel.z);
    const k = Math.max(0, Math.min(1, (sp - 8) / 8));
    const st = this.streak;
    st.mesh.material.opacity = 0.32 * k;
    st.mesh.visible = k > 0;
    if (k > 0) {
      const ux = f.vel.x / sp, uy = f.vel.y / sp, uz = f.vel.z / sp;
      const len = 1.5 + sp * 0.18;
      const cp = camera.position;
      st.seeds.forEach((sd, i) => {
        sd[2] = (sd[2] + dt * sp / 40) % 1;
        // spread in a tube around the flight line, flowing past the camera
        const r = 4 + sd[0] * 10, a = sd[1] * 6.283;
        const ax = Math.cos(a) * r, ay = Math.sin(a) * r * 0.6;
        const ahead = 30 - sd[2] * 40;
        const bx = cp.x + ux * ahead + -uz * ax, by = cp.y + uy * ahead + ay, bz = cp.z + uz * ahead + ux * ax;
        st.pos.set([bx, by, bz, bx - ux * len, by - uy * len, bz - uz * len], 6 * i);
      });
      st.mesh.geometry.attributes.position.needsUpdate = true;
    }
  }
}

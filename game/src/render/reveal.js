// ============================================================
// City reveal: a short in-engine camera move after a level is won,
// before the results. The camera pulls up and back off the drone and
// sweeps round high over the city, while the route you flew draws
// itself across the streets (the "victory lap" camera of racing and
// flying games: a beat to look back at the place before the score
// screen). Los Angeles gives it naturally (the flight back to the hub
// at altitude); this gives it to every city.
//
//   normal     crane up and back off the drone -> high arc round the
//              route (about 60°), the route drawing itself (5.4 s)
//   reduced    (prefers-reduced-motion) a still wide shot, no motion
//
// Any key or click skips it (main.js). After it ends the camera holds
// the wide view (drifting very slowly) behind the results screen until
// the next flight or the menu calls stop().
//
// Like the level intro it only moves the camera and shows an overlay:
// the simulation is finished (session.done) and is not touched. The
// camera path is checked against the world's solids before it starts
// (render/intro.js worldProbe), so it never passes through a landmark.
// ============================================================

import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { worldProbe } from "./intro.js";

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeInOut = (x) => { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
// still at both ends, but quick off the mark (the crane already paused at the top)
const sweepEase = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (1 - k) + (1 - Math.pow(1 - k, 3)) * k; };
// Quadratic Bezier through a control point (b) from a to c.
const bez = (a, b, c, t) => { const u = 1 - t; return new THREE.Vector3(u * u * a.x + 2 * u * t * b.x + t * t * c.x, u * u * a.y + 2 * u * t * b.y + t * t * c.y, u * u * a.z + 2 * u * t * b.z + t * t * c.z); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export const REVEAL = {
  duration: 5.4,       // s  the move (normal)
  crane: 0.24,         // share of it spent craning up off the drone
  still: 2.6,          // s  the still shot (reduced motion)
  sweep: 1.05,         // rad of arc round the route (about 60°)
  elevation: 0.84,     // rad the high shot looks down (about 48°: over the towers, not into them)
  fov: 52,
};

// What the reveal frames: the route (gates, stops, finish, start) and
// the path actually flown, as a centre and a radius on the ground.
export function routeFrame(session, trail = []) {
  const w = session.world;
  const pts = [...trail, ...w.gates.map((g) => g.center), ...(w.stops ?? []), w.finish];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let r = 0;
  for (const p of pts) r = Math.max(r, Math.hypot(p.x - cx, p.z - cz));
  return { x: cx, z: cz, r: Math.max(60, r) };
}

export class Reveal {
  // scene: GameScene; session: the finished Session; reduced: a still
  // shot; parent/before: where the overlay goes; onDone: called once,
  // when the move ends or is skipped (not on stop())
  constructor({ scene, session, reduced = false, parent = document.body, before = null, onDone = () => {} }) {
    this.scene = scene; this.s = session; this.onDone = onDone; this.reduced = reduced;
    this.cam = scene.camera;
    this.baseFov = this.cam.fov;
    this.t = 0; this.done = false; this.stopped = false;
    this.total = reduced ? REVEAL.still : REVEAL.duration;
    const fog = scene.scene.fog;
    this.fog0 = fog ? { near: fog.near, far: fog.far } : null;
    this.buildPath();
    this.buildTrail();
    this.buildOverlay(parent, before);
    this.override = (camera) => this.applyCamera(camera);
    scene.cameraOverride = this.override;
  }

  // ---------------------------------------------------------- path
  // Two moves: (A) a crane straight up off the drone, looking down at it
  // on its pad; (B) out and round in a high arc over the route, the aim
  // moving from the drone to the route's centre. Move B is picked from
  // candidates (start angle, direction, height): its camera keeps 10 m
  // clear of every solid and as many of the route's points as possible in
  // plain view (no landmark standing between the camera and the route).
  buildPath() {
    const s = this.s, sc = this.scene, probe = worldProbe(s.world);
    const f = s.player.flight;
    const drone = new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z);
    this.droneAt = drone.clone().add(new THREE.Vector3(0, 0.3, 0));
    const P0 = sc.camera.position.clone();
    this.look0 = sc.camLook.clone();
    const F = routeFrame(s, sc.trail);
    this.frame = F;
    // how far out the high shot sits: the route's circle fills the width
    let dist = Math.min(700, Math.max(240, F.r * 1.45 + 70));
    this.dist = dist;
    const C = new THREE.Vector3(F.x, 0, F.z);
    this.lookC = new THREE.Vector3(C.x, 12, C.z);   // the route's centre, a little above the street

    // A: up off the drone (as high as is clear), a little back
    const back = new THREE.Vector3(P0.x - drone.x, 0, P0.z - drone.z);
    if (back.lengthSq() < 1e-6) back.set(drone.x - C.x, 0, drone.z - C.z);
    if (back.lengthSq() < 1e-6) back.set(1, 0, 0);
    back.normalize();
    // Checked in 3-D every ~0.5 m of the crane (a drone landed under an
    // arch starts under it: the column test would call every path blocked
    // and the least bad one could clip the arch, depending on where it
    // landed). Straight back first, then turned, so it can leave sideways.
    let A = null;
    const turn = (v, a) => new THREE.Vector3(v.x * Math.cos(a) - v.z * Math.sin(a), 0, v.x * Math.sin(a) + v.z * Math.cos(a));
    search: for (const a of [0, Math.PI / 3, -Math.PI / 3, (2 * Math.PI) / 3, (-2 * Math.PI) / 3, Math.PI]) {
      const dir = turn(back, a);
      for (const [up, bk] of [[17, 19], [22, 16], [13, 15], [28, 12], [36, 10]]) {
        const P1 = drone.clone().addScaledVector(dir, bk).add(new THREE.Vector3(0, up, 0));
        const ctl = P0.clone().add(new THREE.Vector3(0, up * 0.6, 0));
        const pos = (u) => bez(P0, ctl, P1, u);
        const n = Math.max(24, Math.ceil(P0.distanceTo(P1) / 0.5));
        let bad = 0;
        for (let i = 1; i <= n; i++) { const p = pos(i / n); if (!probe.clear3d(p, 1.5)) bad += 10; else if (i % 2 === 0 && !probe.sees(p, this.droneAt)) bad += 1; }
        if (!A || bad < A.bad) A = { pos, P1, bad };
        if (bad === 0) break search;
      }
    }
    this.moveA = A.pos;
    this.plan = { A: A.bad };   // (for the tests: 0 = a crane clear of every solid)
    const P1 = A.P1;

    // B: the arc. Route sample points to keep in view
    const tr = sc.trail ?? [];
    const sights = [];
    const pick = tr.length ? tr : [...s.world.gates.map((g) => g.center), s.world.finish];
    for (let i = 0; i < 10; i++) { const p = pick[Math.floor((i / 10) * pick.length)]; if (p) sights.push(new THREE.Vector3(p.x, Math.max(p.y ?? 0, 2), p.z)); }
    sights.push(this.lookC);
    const a0 = Math.atan2(P1.z - C.z, P1.x - C.x);
    const arc = (dist) => {
      let best = null;
      for (const el of [REVEAL.elevation, 0.72, 0.98]) {
        const h = dist * Math.sin(el), rr = dist * Math.cos(el);
        const orbit = (a) => new THREE.Vector3(C.x + Math.cos(a) * rr, h, C.z + Math.sin(a) * rr);
        for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
          for (const dir of [1, -1]) {
            const pts = [P1];
            for (let i = 0; i <= 3; i++) pts.push(orbit(a0 + off + dir * (REVEAL.sweep * i) / 3));
            const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
            let bad = 0;
            for (let i = 1; i <= 32; i++) {
              const u = i / 32, p = curve.getPointAt(u);
              if (!(u < 0.25 ? probe.clear3d(p, 3) : probe.clear(p, 10))) { bad += 100; continue; }
              if (u > 0.45) for (const q of sights) if (!probe.sees(p, q)) bad += 1;
            }
            // a little preference for starting the arc straight out from the crane
            const score = bad + Math.abs(off) * 2;
            if (!best || score < best.score) best = { curve, score, bad };
          }
          if (best.bad === 0) break;
        }
        if (best.bad === 0) break;
      }
      return best;
    };
    // The whole route must fit the final frame (inside the letterbox): from
    // the first guess, step back until 95 % of the path flown is in view.
    const route = [];
    const all = tr.length ? tr : pick;
    for (let i = 0; i < 48; i++) { const p = all[Math.floor((i / 48) * all.length)]; if (p) route.push(new THREE.Vector3(p.x, p.y ?? 0, p.z)); }
    const probeCam = new THREE.PerspectiveCamera(REVEAL.fov, sc.camera.aspect || 1.6, 1, 5000);
    const inView = (pos) => {
      probeCam.position.copy(pos); probeCam.lookAt(this.lookC); probeCam.updateMatrixWorld();
      const v = new THREE.Vector3();
      return route.filter((p) => { v.copy(p).project(probeCam); return v.z < 1 && Math.abs(v.x) < 0.94 && v.y > -0.74 && v.y < 0.8; }).length / Math.max(1, route.length);
    };
    let best = null;
    for (let i = 0; i < 5; i++) {
      best = arc(dist);
      this.fit = inView(best.curve.getPointAt(1));
      if (this.fit >= 0.95 || dist >= 900) break;
      dist = Math.min(900, dist * 1.2);
    }
    this.dist = dist;
    this.moveB = best.curve; this.plan.B = best.bad;
    this.endPos = best.curve.getPointAt(1);
  }

  // The route you flew, drawn as a line that grows from the start to where
  // you landed while the camera sweeps out. It is drawn over the buildings
  // (no depth test), like a map's route line, since from the high shot most
  // of it runs down street canyons, and at a constant width on screen (fat
  // lines: three's Line2), so it never balloons near the camera.
  buildTrail() {
    const raw = this.scene.trail ?? [];
    this.trail = null;
    if (raw.length < 2) return;
    // thinned to about one point per 4 m, then smoothed (Catmull-Rom)
    const pts = [new THREE.Vector3(raw[0].x, raw[0].y, raw[0].z)];
    for (const p of raw) { const last = pts[pts.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) >= 4) pts.push(new THREE.Vector3(p.x, p.y, p.z)); }
    const end = raw[raw.length - 1];
    pts.push(new THREE.Vector3(end.x, end.y, end.z));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const n = Math.min(2400, Math.max(8, pts.length * 2));
    const flat = [];
    for (const p of curve.getSpacedPoints(n)) flat.push(p.x, p.y, p.z);
    // a bright core over a dark halo, so it reads on pale roofs and dark streets alike
    const group = new THREE.Group();
    for (const [px, color, op] of [[10, 0x06131d, 0.5], [4.5, 0x7fe3ff, 1]]) {
      const geo = new LineGeometry();
      geo.setPositions(flat);
      // linewidth in CSS pixels against a resolution in CSS pixels (set each frame)
      const mat = new LineMaterial({ color, linewidth: px, transparent: true, opacity: op, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
      mat.resolution.set(window.innerWidth, window.innerHeight);
      const line = new Line2(geo, mat);
      line.userData.op = op;
      line.renderOrder = 10 + group.children.length;
      line.frustumCulled = false;
      geo.instanceCount = 0;
      group.add(line);
    }
    this.trailSegs = n;
    this.scene.scene.add(group);
    this.trail = group;
  }

  // Draw the first `frac` of the route line, at `fade` of its opacity.
  setTrail(frac, fade) {
    if (!this.trail) return;
    for (const m of this.trail.children) {
      m.geometry.instanceCount = Math.round(frac * this.trailSegs);
      m.material.resolution.set(window.innerWidth, window.innerHeight);
      m.material.opacity = m.userData.op * fade;
    }
  }

  // ---------------------------------------------------------- per frame
  update(dt) {
    if (this.stopped) return;
    this.t += dt;
    if (!this.done && this.t >= this.total) this.finish();
    this.updateOverlay();
  }

  applyCamera(camera) {
    const t = this.t, TA = this.total * REVEAL.crane;
    let pos, look, u;
    if (this.reduced) {
      u = 1; pos = this.endPos; look = this.lookC;
    } else if (t < TA) {
      // A: crane up, the aim settling on the drone on its pad
      u = 0;
      pos = this.moveA(easeInOut(t / TA));
      look = new THREE.Vector3().lerpVectors(this.look0, this.droneAt, smooth(t / (TA * 0.6)));
    } else if (t <= this.total) {
      // B: out and round over the route, the aim moving to its centre
      const k = (t - TA) / (this.total - TA);
      u = k;
      pos = this.moveB.getPointAt(sweepEase(k));
      look = new THREE.Vector3().lerpVectors(this.droneAt, this.lookC, smooth(k / 0.6));
    } else {
      // held behind the results: a very slow drift on round the arc
      u = 1;
      const C = this.lookC, e = this.endPos;
      const a = Math.atan2(e.z - C.z, e.x - C.x) + (t - this.total) * 0.012 * this.driftDir();
      const rr = Math.hypot(e.x - C.x, e.z - C.z);
      pos = new THREE.Vector3(C.x + Math.cos(a) * rr, e.y, C.z + Math.sin(a) * rr);
      look = C;
    }
    camera.position.copy(pos);
    camera.lookAt(look);
    // the racers' floating name tags would crowd the city view
    for (const [, d] of this.scene.drones) if (d.tag) d.tag.visible = false;
    // ...and the landing pad's light column, seen from above, is a wall of light
    if (this.scene.finishBeacon) this.scene.finishBeacon.visible = false;
    const fov = this.reduced ? REVEAL.fov : lerp(this.baseFov, REVEAL.fov, smooth(t / (this.total * 0.4)));
    if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // haze: pushed back with the camera so the city reads from up high
    const fog = this.scene.scene.fog;
    if (fog && this.fog0) {
      const d = camera.position.distanceTo(this.droneAt);
      const k = this.reduced ? 1 : smooth(u * 1.5);
      fog.near = this.fog0.near + d * 1.3 * k;
      fog.far = this.fog0.far + d * 1.8 * k;
    }
    // the route draws itself over the middle of the move
    if (this.reduced) this.setTrail(1, 1);
    else this.setTrail(smooth((t / this.total - 0.4) / 0.5), smooth((t / this.total - 0.38) / 0.08));
  }

  driftDir() {
    if (this.drift === undefined) {
      const C = this.lookC, a = this.moveB.getPointAt(0.97), b = this.endPos;
      const a0 = Math.atan2(a.z - C.z, a.x - C.x), a1 = Math.atan2(b.z - C.z, b.x - C.x);
      this.drift = this.reduced ? 0 : Math.sign(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) || 1;
    }
    return this.drift;
  }

  // ---------------------------------------------------------- overlay
  buildOverlay(parent, before) {
    const s = this.s, m = s.mission;
    const el = (this.el = document.createElement("div"));
    el.className = "intro reveal";
    el.setAttribute("aria-live", "polite");
    const race = s.racers.length > 1;
    const place = race ? s.standings().indexOf(s.playerRacer) + 1 : 0;
    const stamp = race ? `Finished ${place}${["st", "nd", "rd"][place - 1] ?? "th"}` : "Delivered";
    el.innerHTML = `<div class="intro-bar top"></div><div class="intro-bar bottom"></div>
      <div class="intro-card rv-card"><div class="rv-stamp${race && place !== 1 ? " plain" : ""}">${esc(stamp)}</div><div class="ic-title">${esc(m.title)}</div>
        <div class="ic-meta"><span>${esc(s.map.name)}</span></div></div>
      <div class="intro-skip"><kbd>Space</kbd>Results</div>
      <div class="intro-dip"></div>`;
    this.card = el.querySelector(".intro-card");
    this.dip = el.querySelector(".intro-dip");
    this.dip.style.opacity = "0";
    if (before) parent.insertBefore(el, before); else parent.append(el);
    this.updateOverlay();
  }

  updateOverlay() {
    const el = this.el;
    if (!el || this.done) return;
    this.card.classList.toggle("on", this.t >= (this.reduced ? 0 : 0.5));
    // a soft dip to black over the last 0.4 s, into the results
    this.dip.style.opacity = this.reduced ? "0" : (0.55 * smooth((this.t - (this.total - 0.4)) / 0.4)).toFixed(3);
  }

  // ---------------------------------------------------------- end
  removeOverlay() { this.el?.remove(); this.el = null; }

  // The move ended (or was skipped): the overlay goes, the camera holds
  // the wide view behind the results.
  finish() {
    if (this.done) return;
    this.done = true;
    this.removeOverlay();
    this.onDone();
  }

  skip() {
    if (this.done) return;
    this.t = Math.max(this.t, this.total);
    this.setTrail(1, 1);
    this.finish();
  }

  // Next flight, restart or menu: put the camera, haze and scene back.
  stop() {
    if (this.stopped) return;
    this.stopped = true; this.done = true;
    this.removeOverlay();
    if (this.scene.cameraOverride === this.override) this.scene.cameraOverride = null;
    if (this.cam.fov !== this.baseFov) { this.cam.fov = this.baseFov; this.cam.updateProjectionMatrix(); }
    for (const [, d] of this.scene.drones) if (d.tag) d.tag.visible = true;
    const fog = this.scene.scene.fog;
    if (fog && this.fog0 && this.scene.session === this.s) { fog.near = this.fog0.near; fog.far = this.fog0.far; }
    if (this.trail) { this.trail.removeFromParent(); for (const m of this.trail.children) { m.geometry.dispose(); m.material.dispose(); } this.trail = null; }
  }
}

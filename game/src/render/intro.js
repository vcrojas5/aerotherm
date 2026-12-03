// ============================================================
// Level intro: a short in-engine camera sequence before a flight,
// staged the way kart and arcade racers do it (a course flyover with
// the course's name card, the starting grid with each racer's name,
// then a swoop down behind your own machine for the start lights).
//
//   races      destination -> crane down over the course -> dolly
//              along the grid (name cards) -> swoop behind you
//   others     destination -> crane down over the course onto you
//   reduced    (prefers-reduced-motion) a still shot with the card
//
// It only moves the camera and shows an overlay; the simulation is
// not stepped while it plays (main.js holds the physics clock).
// Camera paths are checked against the world's buildings before the
// intro starts: every shot is picked from candidates whose camera
// stays clear of every solid and keeps a clear line of sight to what
// it frames, so the camera never passes through or behind a wall.
// ============================================================

import * as THREE from "three";

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeInOut = (x) => { const t = Math.min(1, Math.max(0, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
const FAN_TEXT = { Passive: "Fans off", Optimized: "Auto fans", Continuous: "Fans on max", Adaptive: "Fan ramp" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Quadratic Bezier through a control point (b) from a to c.
function bez(a, b, c, t, out = new THREE.Vector3()) {
  const u = 1 - t;
  return out.set(u * u * a.x + 2 * u * t * b.x + t * t * c.x, u * u * a.y + 2 * u * t * b.y + t * t * c.y, u * u * a.z + 2 * u * t * b.z + t * t * c.z);
}

// Clearance queries against the world's solids (buildings, rocks,
// pyramids): world.groundHeight(x, z) with no height given is the top
// of the highest solid at that point (0 on open ground). The camera's
// own position is kept clear of that whole column (so it never flies
// under an arch), but a line of sight is tested in 3-D (world.solidAt):
// a sight line may pass under an arch, through its opening, to a pad
// beneath it (Paris finishes under the giant croissant).
export function worldProbe(world) {
  const top = (x, z) => world.groundHeight(x, z);
  // is the sight-line point (x, y, z) inside a solid (0.3 m grace above it)?
  const inSolid = world.solidAt ? (x, y, z) => world.solidAt(x, y + 0.3, z) : (x, y, z) => top(x, z) > y + 0.3;
  return {
    top,
    // Is a camera at p clear of every solid by `pad` metres sideways
    // and 2 m vertically (and above the ground)?
    clear(p, pad = 3) {
      if (p.y < 0.6) return false;
      for (const [dx, dz] of [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]]) if (p.y < top(p.x + dx, p.z + dz) + 2) return false;
      return true;
    },
    // The same in 3-D (world.solidAt): free under an arch (Paris ends under
    // the giant croissant), not inside it, on it, or within 1.5 m below it.
    // For a building on the ground it is the column test above. The after-
    // landing crane (reveal.js) starts under such arches; the intro camera
    // keeps the stricter column test.
    clear3d(p, pad = 1.5) {
      if (!world.solidAt) return this.clear(p, pad);
      const floor = world.floorAt?.(p.x, p.z) ?? 0;
      if (p.y < floor + 0.6) return false;
      for (const [dx, dz] of [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]]) for (const dy of [-1.5, -0.75, 0, 0.75, 1.5]) if (world.solidAt(p.x + dx, p.y + dy, p.z + dz)) return false;
      return true;
    },
    // Can a camera at a see b (no solid on the straight line between)?
    sees(a, b) {
      const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);   // a sample every 2 m along the line
      const n = Math.max(2, Math.ceil(d / 2));
      for (let i = 1; i < n; i++) {
        const t = i / n;
        if (inSolid(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false;
      }
      return true;
    },
  };
}

// Score a shot: how many samples fail (camera inside or too close to a
// solid counts ten times a blocked view of the shot's subject). subject(u)
// is what the shot is showing at u, or null mid-pan (a pan may sweep
// across rooftops on its way from one subject to the next).
function shotFaults(probe, pos, subject) {
  let bad = 0;
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const p = pos(u), sub = subject(u);
    if (!probe.clear(p)) bad += 10;
    else if (sub && !probe.sees(p, sub)) bad += 1;
  }
  return bad;
}

export class Intro {
  // scene: GameScene; session: Session; reduced: no camera moves (a still shot);
  // parent/before: where the overlay goes; onDone: called when it ends (not on stop())
  constructor({ scene, session, reduced = false, parent = document.body, before = null, onDone = () => {} }) {
    this.scene = scene; this.s = session; this.onDone = onDone;
    this.reduced = reduced;
    this.race = session.racers.length > 1;
    this.t = 0;
    this.done = false;
    this.probe = worldProbe(session.world);
    this.cam = scene.camera;
    // Night maps: the grid shots look at dark drones on dark asphalt, so
    // the sky light is raised for them (a uniform change only: adding a
    // light would recompile every material and stall the hand-over).
    this.hemiBase = scene.hemi.intensity;
    this.fill = session.map.theme?.night ? 1.8 : 1;
    this.baseFov = this.cam.fov;
    this.v = new THREE.Vector3();
    // the follow camera starts settled behind the drone (it may still hold
    // the menu's pose), so the live end pose of the last shot is steady
    const c0 = this.chasePose();
    scene.camPos.copy(c0.pos); scene.camLook.copy(c0.look);
    this.buildShots();
    this.total = this.shots.reduce((a, sh) => a + sh.dur, 0);
    let t0 = 0;
    for (const sh of this.shots) { sh.t0 = t0; t0 += sh.dur; }
    this.buildOverlay(parent, before);
    scene.cameraOverride = (camera, dt) => this.applyCamera(camera, dt);
  }

  // ---------------------------------------------------------- shots
  get player() { return this.s.player.flight; }

  // The follow camera's resting pose behind the player (scene.js chase
  // mode 0: 3.6 m back, 1.25 m up, looking 2.5 m ahead of the drone).
  chasePose() {
    const f = this.player, yaw = f.yaw;
    const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const target = new THREE.Vector3(f.pos.x, f.pos.y + 0.6, f.pos.z);
    const pos = target.clone().addScaledVector(back, 3.6).add(new THREE.Vector3(0, 1.25, 0));
    pos.y = Math.max(pos.y, this.s.world.groundHeight(pos.x, pos.z, pos.y) + 0.4);
    return { pos, look: target.clone().addScaledVector(back, -2.5) };
  }

  // Live end pose: the scene's own follow camera, which keeps settling
  // behind the parked drone while the intro plays, so the hand-over at
  // the end is exact (whatever the follow camera does).
  liveEnd() { return { pos: this.scene.camPos, look: this.scene.camLook }; }

  buildShots() {
    const s = this.s, w = s.world, f = this.player;
    const yaw = f.yaw;
    const F = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));     // forward
    const B = F.clone().negate();
    const R = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));      // right
    const P0 = new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z);
    const chase = this.chasePose();
    this.shots = [];

    if (this.reduced) {
      // a still frame behind the drone: the card, no camera motion
      this.shots.push({ id: "still", dur: 1.8, fov: [this.baseFov, this.baseFov], pos: () => this.liveEnd().pos, look: () => this.liveEnd().look, subject: () => null });
      return;
    }

    // 1. Destination: a slow push-in orbit around where the flight ends
    //    (the hospital roof, the finish pad, or a hub level's first stop).
    const stop0 = w.stops?.[0];
    const dest = w.hub && stop0 && w.course.courier !== false && (s.mission.delivery?.orders.length ?? 0) > 1 ? { x: stop0.x, z: stop0.z, roof: stop0.roof, size: 22 } : { x: w.finish.x, z: w.finish.z, roof: w.finish.roof, size: w.finish.size ?? 46 };
    const D = new THREE.Vector3(dest.x, dest.roof, dest.z);
    const dLook = D.clone().add(new THREE.Vector3(0, 3, 0));
    const toStart = Math.atan2(P0.z - D.z, P0.x - D.x);
    const r0 = dest.size * 0.85 + 40, sweep = 0.45;
    const destPos = (a, h) => (u) => new THREE.Vector3(
      D.x + Math.cos(a + sweep * (u - 0.5)) * r0 * (1 - 0.1 * u), D.y + h + 5 * (1 - u), D.z + Math.sin(a + sweep * (u - 0.5)) * r0 * (1 - 0.1 * u));
    let best = null;
    for (const h of [16, 24, 34, 48, 66, 90]) {
      for (let k = 0; k <= 8 && !(best && best.bad === 0); k++) for (const sgn of k ? [1, -1] : [1]) {
        const a = toStart + sgn * k * (Math.PI / 8);
        const pos = destPos(a, h);
        const bad = shotFaults(this.probe, pos, () => dLook);
        if (!best || bad < best.bad) best = { pos, bad };
        if (bad === 0) break;
      }
      if (best?.bad === 0) break;
    }
    this.shots.push({ id: "dest", dur: this.race ? 1.3 : 1.7, cut: true, fov: [50, 50], pos: best.pos, look: () => dLook, subject: () => dLook, ease: (u) => u });

    // 2. Crane: high behind the start looking down the course, then
    //    down onto the drone (or, in a race, onto the grid from behind).
    const ahead = w.gates?.[0]?.center ?? (stop0 ? { x: stop0.x, y: stop0.roof + 4, z: stop0.z } : { x: w.finish.x, y: w.finish.roof + 4, z: w.finish.z });
    const gridBack = { pos: P0.clone().addScaledVector(B, 14).add(new THREE.Vector3(0, 5.5, 0)), look: P0.clone().addScaledVector(F, 30).add(new THREE.Vector3(0, 2.5, 0)) };
    const endFixed = this.race ? gridBack : chase;
    const droneAt = P0.clone().add(new THREE.Vector3(0, 0.4, 0));
    // what the crane looks at first: the first gate or stop, or, when
    // buildings hide it from every crane position, a point part of the
    // way towards it (still the direction of the course)
    best = null;
    for (const frac of [1, 0.6, 0.35, 0.2]) {
      const aheadV = new THREE.Vector3(lerp(P0.x, ahead.x, frac), lerp(P0.y + 4, ahead.y, frac), lerp(P0.z, ahead.z, frac));
      for (const hb of [20, 28, 38, 52, 70, 95]) {
        for (const db of [30, 42, 22, 56]) {
          const A = P0.clone().addScaledVector(B, db).add(new THREE.Vector3(0, hb, 0));
          const M = P0.clone().addScaledVector(B, db * 0.35 + 6).add(new THREE.Vector3(0, hb * 0.3 + 3, 0));
          const pos = (u) => bez(A, M, endFixed.pos, u);
          // subjects: the course ahead at the top, the drone(s) at the bottom
          const bad = shotFaults(this.probe, pos, (u) => (u <= 0.3 ? aheadV : u >= 0.9 ? droneAt : null));
          if (!best || bad < best.bad) best = { A, M, aheadV, bad };
          if (bad === 0) break;
        }
        if (best.bad === 0) break;
      }
      if (best.bad === 0) break;
    }
    {
      const { A, M, aheadV } = best;
      const end = () => (this.race ? gridBack : this.liveEnd());
      this.shots.push({
        id: "crane", dur: this.race ? 1.5 : 2.4, cut: true, fov: [56, this.race ? 50 : this.baseFov],
        pos: (u) => bez(A, M, end().pos, u),
        look: (u) => new THREE.Vector3().lerpVectors(aheadV, end().look, smooth((u - 0.3) / 0.7)),
        subject: (u) => (u <= 0.3 ? aheadV : u >= 0.9 ? droneAt : null),
        ease: easeInOut,
      });
    }

    if (!this.race) return;

    // 3. Grid: a dolly across the front of the line, each racer's card
    //    up as the camera passes it.
    const across = s.racers.map((r) => { const p = r.drone.flight.pos; return (p.x - P0.x) * R.x + (p.z - P0.z) * R.z; });
    // the camera glides from racer to racer and settles on each one
    // (eased between neighbours), so every drone gets a moment in frame
    const xs = [...new Set(across.map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
    const x1 = xs[xs.length - 1];
    const along = (u) => { if (xs.length < 2) return xs[0]; const k = Math.min(xs.length - 1 - 1e-9, Math.max(0, u) * (xs.length - 1)), i = Math.floor(k); return lerp(xs[i], xs[i + 1], easeInOut(k - i)); };
    const gridDist = 4.4, gridH = 0.95;
    const gridPos = (u) => P0.clone().addScaledVector(F, gridDist).addScaledVector(R, along(u)).add(new THREE.Vector3(0, gridH, 0));
    const gridLook = (u) => P0.clone().addScaledVector(R, along(u)).add(new THREE.Vector3(0, 0.45, 0));
    this.shots.push({ id: "grid", dur: 0.2 + 0.6 * xs.length, cut: true, fov: [40, 40], tagsOff: true, pos: gridPos, look: gridLook, subject: gridLook, cards: true });

    // 4. Swoop: from the end of the line up and round behind the player.
    const gEnd = gridPos(1), lEnd = gridLook(1);
    const ctrl = P0.clone().addScaledVector(R, x1 * 0.5 + 2).addScaledVector(F, 1).add(new THREE.Vector3(0, 4, 0));
    const droneLook = P0.clone().add(new THREE.Vector3(0, 0.5, 0));
    this.shots.push({
      id: "swoop", dur: 1.2, fov: [40, this.baseFov], tagsOff: true,
      pos: (u) => bez(gEnd, ctrl, this.liveEnd().pos, u),
      look: (u) => (u < 0.5 ? new THREE.Vector3().lerpVectors(lEnd, droneLook, smooth(u / 0.5)) : new THREE.Vector3().lerpVectors(droneLook, this.liveEnd().look, smooth((u - 0.5) / 0.5))),
      subject: (u) => (u < 0.5 ? null : droneLook),
      ease: easeInOut, cards: true,
    });
  }

  shotAt(t) {
    for (const sh of this.shots) if (t < sh.t0 + sh.dur) return sh;
    return this.shots[this.shots.length - 1];
  }

  // ---------------------------------------------------------- per frame
  update(dt) {
    if (this.done) return;
    this.t += dt;
    if (this.t >= this.total) { this.finish(); return; }
    this.updateOverlay();
  }

  applyCamera(camera) {
    const t = Math.min(this.t, this.total);
    const sh = this.shotAt(t);
    const u0 = (t - sh.t0) / sh.dur, u = (sh.ease ?? ((x) => x))(Math.min(1, Math.max(0, u0)));
    camera.position.copy(sh.pos(u));
    camera.lookAt(sh.look(u));
    const fov = lerp(sh.fov[0], sh.fov[1], smooth(u0));
    if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    this.cur = sh;
    // fill light: up through the grid shot, back to normal over the swoop
    if (this.fill !== 1) {
      const g = this.shots.find((x) => x.id === "grid");
      const k = g ? (sh.id === "grid" ? 1 : sh.id === "swoop" ? 1 - smooth(u0) : 0) : 0;
      this.scene.hemi.intensity = this.hemiBase * lerp(1, this.fill, k);
    }
    // the racers' floating name tags give way to the grid's name cards
    for (const [, d] of this.scene.drones) if (d.tag) d.tag.visible = !sh.tagsOff;
    this.placeCards(camera, sh);
  }

  // ---------------------------------------------------------- overlay
  buildOverlay(parent, before) {
    const s = this.s, m = s.mission;
    const el = (this.el = document.createElement("div"));
    el.className = "intro";
    el.setAttribute("aria-live", "polite");
    const kind = this.race ? `Race${m.laps ? ` · ${m.laps} ${m.laps === 1 ? "lap" : "laps"}` : ""} · ${s.racers.length} drones`
      : m.delivery?.orders.length > 1 ? "Food delivery" : m.prewarm ? "Relay hand-over" : "Delivery";
    const meta = [s.map.name, `${Math.round(s.ambient)} °C air`];
    if (s.map.theme?.night) meta.push("Night");
    el.innerHTML = `<div class="intro-bar top"></div><div class="intro-bar bottom"></div>
      <div class="intro-card"><div class="ic-kind">${esc(kind)}</div><div class="ic-title">${esc(m.title)}</div>
        <div class="ic-meta">${meta.map((x) => `<span>${esc(x)}</span>`).join("")}</div></div>
      <div class="intro-names"></div>
      <div class="intro-skip"><kbd>Space</kbd>Skip</div>
      <div class="intro-dip"></div>`;
    this.card = el.querySelector(".intro-card");
    this.dip = el.querySelector(".intro-dip");
    this.cards = [];
    if (this.race) {
      const box = el.querySelector(".intro-names");
      const skin = this.scene.skin;
      for (const r of s.racers) {
        const c = document.createElement("div");
        c.className = `intro-name${r.isPlayer ? " you" : ""}`;
        const col = r.isPlayer ? skin?.color ?? r.color : r.color;
        c.style.setProperty("--c", hex(col));
        c.innerHTML = `<b>${esc(r.isPlayer ? "You" : r.drone.name)}</b><span>${esc(FAN_TEXT[r.drone.strategy] ?? r.drone.strategy)}</span>`;
        box.append(c);
        this.cards.push({ racer: r, node: c });
      }
    }
    if (before) parent.insertBefore(el, before); else parent.append(el);
    this.updateOverlay();
  }

  updateOverlay() {
    const t = this.t, el = this.el;
    if (!el) return;
    // fade up from black, and a short dip at each cut
    let dip = this.reduced ? 0 : 1 - smooth(t / 0.35);
    for (const sh of this.shots) if (sh.cut && sh.t0 > 0) dip = Math.max(dip, 1 - Math.abs(t - sh.t0) / 0.14);
    this.dip.style.opacity = Math.max(0, Math.min(1, dip)).toFixed(3);
    const cardEnd = this.shots.find((x) => x.id === "grid")?.t0 ?? this.total - 0.5;
    this.card.classList.toggle("on", t >= (this.reduced ? 0 : 0.25) && t < cardEnd);
    el.classList.toggle("out", t > this.total - 0.45);
  }

  placeCards(camera, sh) {
    if (!this.cards.length) return;
    const W = window.innerWidth, H = window.innerHeight;
    const v = this.v;
    for (const { racer, node } of this.cards) {
      const p = racer.drone.flight.pos;
      v.set(p.x, p.y - 0.15, p.z).project(camera);
      const on = !!sh.cards && v.z < 1 && Math.abs(v.x) < 0.86 && Math.abs(v.y) < 0.9 && (sh.id === "grid" || this.t < sh.t0 + 0.35);
      node.classList.toggle("on", on);
      if (on) node.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H + 34}px) translate(-50%, 0)`;
    }
  }

  // ---------------------------------------------------------- end
  restoreCamera() {
    this.scene.cameraOverride = null;
    this.scene.hemi.intensity = this.hemiBase;
    for (const [, d] of this.scene.drones) if (d.tag) d.tag.visible = true;
    if (this.cam.fov !== this.baseFov) { this.cam.fov = this.baseFov; this.cam.updateProjectionMatrix(); }
  }

  // Natural end: the camera is already in the follow pose.
  finish() {
    if (this.done) return;
    this.done = true;
    this.restoreCamera();
    const el = this.el;
    el.classList.add("out");
    setTimeout(() => el.remove(), 450);
    this.onDone();
  }

  // Skipped: jump straight to the follow camera behind the drone.
  skip() {
    if (this.done) return;
    const c = this.chasePose();
    this.scene.camPos.copy(c.pos);
    this.scene.camLook.copy(c.look);
    this.done = true;
    this.restoreCamera();
    this.el.remove();
    this.onDone();
  }

  // Quit or restart mid-intro: tidy up, no hand-over.
  stop() {
    if (this.done) return;
    this.done = true;
    this.restoreCamera();
    this.el.remove();
  }
}

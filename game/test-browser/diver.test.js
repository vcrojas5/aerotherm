// The rescue pod's hand-over in Atlantis Rescue (render/diverRig.js), in
// real Chrome: the drone is put down on the air pocket's ledge beside the
// lost diver (as test/dive.test.js does in the session), the session runs
// its 3 s hold and emits pod-delivered, and the frames are checked:
//   - while the hold runs the diver turns, goes over to the drone and his
//     right hand reaches the end of the pod (it is still the drone's)
//   - at the hand-over the drone stops drawing the pod; the diver's pod
//     sits in his right hand (its end at his grip) while he carries it
//   - it ends lying on the ledge at his side, and stays there
//   - the diver's surface never touches the drone's (sampled triangles,
//     1 cm), on the ledge and with the drone hovering
//   - no console or page errors
//
//   npm run build && node --test test-browser/diver.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

// Start the water level and put the drone beside the diver (hovering
// `dy` over the ledge; 0.02: landed), with the pod job current.
async function toHandover(page, { dx = -1.8, dz = 1.6, dy = 0.02, yaw = null } = {}) {
  await page.evaluate(() => { const A = window.__aerotherm; A.setSlowCard(false); A.beginFlight(A.missionById("deep-dive"), { refit: "filled" }); });
  await page.waitForFunction(() => window.__aerotherm.game.state === "play");
  await page.evaluate(() => window.__aerotherm.advance(3.2));
  await page.evaluate((o) => {
    const A = window.__aerotherm, s = A.game.session, p = s.player, f = p.flight, dv = s.diver;
    s.playerRacer.taskIndex = 1; s.playerRacer.nextGate = s.world.gates.length;
    p.mode = "air"; f.airborne = true; p.status = "flying";
    f.pos = { x: dv.pos.x + o.dx, y: dv.pos.y + o.dy, z: dv.pos.z + o.dz }; f.vel = { x: 0, y: 0, z: 0 };
    if (o.yaw !== null) f.yaw = o.yaw;
  }, { dx, dz, dy, yaw });
}

// Run the hand-over frame by frame (60 fps, the real per-frame code) and
// record what the checks need. Runs in the page.
function watch(seconds) {
  const A = window.__aerotherm, s = A.game.session, scene = A.scene, d = scene.diverModel, rig = d.rig, drone = scene.player;
  const V = scene.camera.position.constructor;
  // the surface of a set of meshes as points, every `step` m over each triangle (world)
  const a = new V(), b = new V(), c = new V(), p = new V();
  function surface(meshes, step, out) {
    out.length = 0;
    for (const m of meshes) {
      m.updateWorldMatrix(true, false);
      const pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
        const k = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step));
        for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) {
          p.set(0, 0, 0).addScaledVector(a, 1 - (u + v) / k).addScaledVector(b, u / k).addScaledVector(c, v / k);
          out.push(p.x, p.y, p.z, m.name);
        }
      }
    }
    return out;
  }
  const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const isPod = (o) => { for (let q = o; q; q = q.parent) if (q === drone.payload) return true; return false; };
  // the drone's own surface (not its pod: the diver is meant to take hold of that), hashed in 2 cm cells
  const key = (x, y, z) => (Math.floor(x / 0.02) + 4096) * 67108864 + (Math.floor(y / 0.02) + 4096) * 8192 + (Math.floor(z / 0.02) + 4096);
  function droneGrid() {
    const meshes = [];
    drone.group.traverse((o) => { if (o.isMesh && shown(o) && !isPod(o)) meshes.push(o); });
    const pts = surface(meshes, 0.012, []), grid = new Map();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
      const k = key(x, y, z);
      let cell = grid.get(k); if (!cell) grid.set(k, (cell = [])); cell.push(x, y, z);
    }
    grid.box = [x0 - 0.03, y0 - 0.03, z0 - 0.03, x1 + 0.03, y1 + 0.03, z1 + 0.03];
    return grid;
  }
  // the closest the diver's surface comes to the drone's, per diver part
  // (only the parts whose bounds reach the drone's are sampled)
  function closest(grid) {
    const [x0, y0, z0, x1, y1, z1] = grid.box, meshes = [];
    rig.root.traverse((o) => {
      if (!o.isMesh || !shown(o)) return;
      o.geometry.boundingSphere ?? o.geometry.computeBoundingSphere();
      const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), r = o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (c.x + r > x0 && c.x - r < x1 && c.y + r > y0 && c.y - r < y1 && c.z + r > z0 && c.z - r < z1) meshes.push(o);
    });
    const pts = surface(meshes, 0.012, []), best = {};
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
      for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) for (let iz = -1; iz <= 1; iz++) {
        const cell = grid.get(key(x + ix * 0.02, y + iy * 0.02, z + iz * 0.02));
        if (!cell) continue;
        for (let j = 0; j < cell.length; j += 3) {
          const dd = Math.hypot(cell[j] - x, cell[j + 1] - y, cell[j + 2] - z);
          if (!(pts[i + 3] in best) || dd < best[pts[i + 3]]) best[pts[i + 3]] = dd;
        }
      }
    }
    return best;
  }
  const grip = new V(), end = new V(), hand = rig.arms.R;
  const rec = { frames: [], contact: {}, deliveredAt: null };
  let grid = null, lastDrone = null;
  for (let f = 0; f < seconds * 60 && A.game.state === "play"; f++) {
    A.advance(1 / 60);
    const tau = s.dive.podAt === null ? null : s.time - s.dive.podAt;
    hand.hand.updateWorldMatrix(true, false);
    grip.set(0, -0.06, 0).applyMatrix4(hand.hand.matrixWorld);
    const pod = rig.pod, an = rig.anim;
    if (pod) { pod.updateWorldMatrix(true, false); end.set(0, 0, an.endSign * 0.15).applyMatrix4(pod.matrixWorld); }
    const fr = {
      t: s.time, hold: s.hold, tau, droneHasPod: shown(drone.payload), diverPod: !!pod && pod.visible,
      gripToEye: grip.distanceTo(an.eye), gripToPodEnd: pod ? grip.distanceTo(end) : null,
      pod: pod ? [pod.position.x, pod.position.y, pod.position.z] : null,
      podAxisY: pod ? new V(0, 0, 1).applyQuaternion(pod.quaternion).y : null,
      root: [rig.root.position.x, rig.root.position.y, rig.root.position.z], seat: [s.diver.seat.x, s.diver.seat.y, s.diver.seat.z],
    };
    rec.frames.push(fr);
    // the contact check every 5th frame (the drone's surface rebuilt when it moves)
    if (f % 5 === 0) {
      const dp = drone.group.position;
      if (!grid || !lastDrone || Math.hypot(dp.x - lastDrone.x, dp.y - lastDrone.y, dp.z - lastDrone.z) > 0.002 || fr.droneHasPod !== lastDrone.pod) { grid = droneGrid(); lastDrone = { x: dp.x, y: dp.y, z: dp.z, pod: fr.droneHasPod }; }
      const best = closest(grid);
      for (const [k, v] of Object.entries(best)) if (!(k in rec.contact) || v < rec.contact[k].d) rec.contact[k] = { d: v, t: s.time, tau };
    }
  }
  return rec;
}

const CONTACT = 0.01;   // m: closer than this is touching (the samples are 1.2 cm apart)

describe("the rescue pod's hand-over", { skip: SKIP }, () => {
  let h, page;
  before(async () => { h = await launch(); page = await h.page({ width: 1024, height: 640 }); });
  after(async () => { await h?.close(); });

  test("landed beside him: he reaches the pod, takes it out of the drone, carries it to his side; never touching the drone", async () => {
    await toHandover(page);
    const rec = await page.evaluate(watch, 9);
    const F = rec.frames;
    const before = F.filter((f) => f.tau === null), after = F.filter((f) => f.tau !== null);
    assert.ok(before.length > 150 && after.length > 300, `${before.length} frames before the hand-over, ${after.length} after`);
    // before: the pod is the drone's; the diver's copy is hidden; his hand gets to the pod's end
    assert.ok(before.every((f) => f.droneHasPod && !f.diverPod), "until the hand-over the pod hangs under the drone only");
    const last = before.at(-1);
    assert.ok(last.gripToEye < 0.03, `his hand at the pod's end as it is handed over (${last.gripToEye.toFixed(3)} m)`);
    // he went over to it (and is back on his seat at the end)
    const far = Math.max(...F.map((f) => Math.hypot(f.root[0] - f.seat[0], f.root[2] - f.seat[2])));
    assert.ok(far > 0.8, `he moves over to the drone (${far.toFixed(2)} m)`);
    // after: never on the drone again; in his hand while he carries it
    assert.ok(after.every((f) => !f.droneHasPod && f.diverPod), "after the hand-over the drone no longer draws the pod; the diver's does");
    const carried = after.filter((f) => f.tau >= 0.45 && f.tau <= 2.55);
    assert.ok(carried.length > 100);
    const slip = Math.max(...carried.map((f) => f.gripToPodEnd));
    assert.ok(slip < 0.005, `the pod's end stays in his grip while he carries it (max ${slip.toFixed(4)} m)`);
    const first = after.find((f) => f.tau > 0.02);
    assert.ok(first.gripToPodEnd < 0.04, `taken from the drone where it hung (${first.gripToPodEnd.toFixed(3)} m)`);
    // it ends lying on the ledge at his side, and stays
    const rest = after.filter((f) => f.tau >= 3.2);
    assert.ok(rest.length > 60);
    const r0 = rest[0];
    for (const f of rest) {
      assert.ok(Math.hypot(f.pod[0] - r0.pod[0], f.pod[1] - r0.pod[1], f.pod[2] - r0.pod[2]) < 1e-6, "it stays where he put it");
      assert.ok(Math.abs(f.pod[1] - (f.seat[1] + 0.055)) < 0.01, `lying on the ledge (${(f.pod[1] - f.seat[1]).toFixed(3)} m up)`);
      assert.ok(Math.abs(f.podAxisY) < 0.02, "lying flat");
      const side = Math.hypot(f.pod[0] - f.root[0], f.pod[2] - f.root[2]);
      assert.ok(side > 0.25 && side < 0.6, `beside him (${side.toFixed(2)} m)`);
      assert.ok(Math.hypot(f.root[0] - f.seat[0], f.root[2] - f.seat[2]) < 0.01, "and he is back on his seat");
    }
    // never touching the drone (its pod excepted, which he takes hold of)
    const touch = Object.entries(rec.contact).filter(([, v]) => v.d < CONTACT);
    assert.deepEqual(touch, [], `diver parts closer than ${CONTACT} m to the drone: ${JSON.stringify(touch)}`);
    assert.deepEqual(page.errors, []);
  });

  test("hovering a metre over the ledge, and from the other side: the same, still clear of the drone", async () => {
    for (const o of [{ dx: -1.2, dz: 1.9, dy: 1.0, yaw: 0.6 }, { dx: 1.6, dz: 1.2, dy: 0.02, yaw: 2.2 }]) {
      await toHandover(page, o);
      const rec = await page.evaluate(watch, 5);
      const F = rec.frames, after = F.filter((f) => f.tau !== null);
      assert.ok(after.length > 60, `${JSON.stringify(o)}: handed over`);
      assert.ok(after.every((f) => !f.droneHasPod && f.diverPod), `${JSON.stringify(o)}: off the drone`);
      const carried = after.filter((f) => f.tau >= 0.45 && f.tau <= 2.55);
      assert.ok(Math.max(...carried.map((f) => f.gripToPodEnd)) < 0.005, `${JSON.stringify(o)}: in his hand`);
      const touch = Object.entries(rec.contact).filter(([, v]) => v.d < CONTACT);
      assert.deepEqual(touch, [], `${JSON.stringify(o)}: diver parts touching the drone: ${JSON.stringify(touch)}`);
    }
    assert.deepEqual(page.errors, []);
  });
});

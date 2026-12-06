// The swimming attitude in real Chrome (physics/swim.js SW2, SW5-SW7;
// render/droneModel.js): the drawn drone pitches over to the simulated
// rotor axis when it swims fast (nose down, the axis near horizontal, as
// the Loon Copter swims) and sits level holding depth; the chase camera
// keeps it in frame, behind it, out of rock. Screenshots go to
// AEROTHERM_SHOTS (if set): swimming fast seen from the side, holding
// depth, passing a quiz ring, in the cave.
//
//   npm run build && node --test test-browser/swimtilt.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, SKIP } from "./harness.js";

const SHOTS = process.env.AEROTHERM_SHOTS ?? null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

// (the gearbox drive, 1.76 m/s top: "fast" here is over 1.5 m/s, flat out; her props top out at 0.89 m/s, W19,
// and their pitch-over is checked in Node, test/dive.test.js, at 85 % of each drive's top speed)
const start = (page) => page.evaluate(() => { const A = window.__aerotherm; A.beginFlight(A.missionById("deep-dive"), { refit: "filled", drive: "geared" }); });

// What is drawn now: the model's rotor axis (its local up) against the
// simulated one, and the chase camera against the drone.
function pose() {
  const A = window.__aerotherm, s = A.game.session, p = s.player, f = p.flight, g = A.scene.player.group, cam = A.scene.camera;
  g.updateMatrixWorld(true);
  const V = cam.position.constructor;
  const up = new V(0, 1, 0).applyQuaternion(g.quaternion);
  const fwd = { x: -Math.sin(f.yaw), z: -Math.cos(f.yaw) };
  const ax = f.axis ?? { x: 0, y: 1, z: 0 };
  const ndc = g.position.clone().project(cam);
  const rel = cam.position.clone().sub(g.position);
  return {
    t: s.time, mode: p.mode, under: p.underwater, gate: s.playerRacer.nextGate, depth: p.depth,
    speed: Math.hypot(f.vel.x, f.vel.z), vy: f.vel.y,
    tilt: (Math.acos(Math.max(-1, Math.min(1, up.y))) * 180) / Math.PI,
    nose: (up.x * f.vel.x + up.z * f.vel.z) / Math.max(1e-9, Math.hypot(f.vel.x, f.vel.z)),   // + the top faces the way it swims: nose down
    sign: f.thrustSign, yawOff: Math.abs(Math.atan2(Math.sin(Math.atan2(-f.vel.x, -f.vel.z) - f.yaw), Math.cos(Math.atan2(-f.vel.x, -f.vel.z) - f.yaw))),
    axisErr: (Math.acos(Math.max(-1, Math.min(1, up.x * ax.x + up.y * ax.y + up.z * ax.z))) * 180) / Math.PI,
    inFrame: Math.abs(ndc.x) < 0.95 && Math.abs(ndc.y) < 0.95 && ndc.z < 1,
    behind: -(rel.x * fwd.x + rel.z * fwd.z),                // + the camera is behind the drone's heading
    camInRock: s.world.solidAt(cam.position.x, cam.position.y, cam.position.z, 0.05),
    job: s.objective().kind === "stop" ? s.objective().task.kind : s.objective().kind,
    cave: (() => { const L = s.mission.dive.line, a = L[0]; return Math.hypot(f.pos.x - a.x, f.pos.y - a.y, f.pos.z - a.z); })(),
  };
}

// a side view of the drone (for the screenshot): 4 m to its right, level with it
const sideView = () => {
  const A = window.__aerotherm, f = A.game.session.player.flight, g = A.scene.player.group;
  A.scene.cameraOverride = (cam) => {
    const r = { x: Math.cos(f.yaw), z: -Math.sin(f.yaw) }, c = g.position;
    cam.position.set(c.x + r.x * 2.3, c.y + 0.2, c.z + r.z * 2.3);
    cam.lookAt(c.x, c.y - 0.05, c.z);
  };
};

describe("The swimming attitude in Chrome", { skip: SKIP, timeout: 10 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("swimming fast it pitches over (> 45 deg, nose down), passing rings and in the cave the camera keeps it framed", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => { window.__aerotherm.setSlowCard(false); window.__aerotherm.advance(2.5); window.__aerotherm.divePilot(true, { seed: 7919 }); });
    const cruise = [], all = [];
    let shotSide = false, shotRing = false, shotCave = false;
    for (let i = 0; i < 1400; i++) {
      await page.evaluate(() => window.__aerotherm.advance(0.25));
      const q = await page.evaluate(pose);
      if (q.mode === "water" && q.under && q.depth > 3) all.push(q);
      if (q.mode === "water" && q.under && q.speed > 1.5 && Math.abs(q.vy) < 0.2) cruise.push(q);
      if (!shotSide && cruise.length > 20 && q.speed > 1.6) {
        await page.evaluate(sideView);
        await page.evaluate(() => window.__aerotherm.advance(1 / 60));
        await shot(page, "swim-fast-side");
        await page.evaluate(() => { window.__aerotherm.scene.cameraOverride = null; window.__aerotherm.advance(1 / 60); });
        shotSide = true;
      }
      if (!shotRing && q.job === "gate" && q.gate === 1) {
        const near = await page.evaluate(() => { const s = window.__aerotherm.game.session, g = s.nextGate, p = s.player.flight.pos; return Math.min(...g.rings.map((r) => Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z))); });
        if (near < 7) { await shot(page, "swim-quiz-ring"); shotRing = true; }
      }
      if (!shotCave && q.job === "pod" && q.cave > 18 && q.speed > 1) { await shot(page, "swim-cave"); shotCave = true; }
      if (q.job !== "gate" && q.job !== "pod" && q.job !== "dive" || (await page.evaluate(() => window.__aerotherm.game.state)) !== "play") break;
    }
    assert.ok(cruise.length > 40, `cruise samples ${cruise.length}`);
    const mean = cruise.reduce((a, q) => a + q.tilt, 0) / cruise.length;
    if (SHOTS) writeFileSync(join(SHOTS, "swim-cruise-stats.json"), JSON.stringify({ samples: cruise.length, meanTilt: mean, minTilt: Math.min(...cruise.map((q) => q.tilt)), maxTilt: Math.max(...cruise.map((q) => q.tilt)), noseDown: cruise.filter((q) => q.nose > 0.5).length, maxAxisErr: Math.max(...all.map((q) => q.axisErr)), outOfFrame: all.filter((q) => !q.inFrame).length, of: all.length }, null, 1));
    assert.ok(mean > 45 && cruise.every((q) => q.tilt > 45), `rendered tilt at cruise: mean ${mean.toFixed(1)}, min ${Math.min(...cruise.map((q) => q.tilt)).toFixed(1)}`);
    const back = cruise.filter((q) => q.nose <= 0.5);
    assert.ok(back.length <= cruise.length * 0.02, `swimming, the nose is down (the props face the way it goes, their wash goes back): ${back.length} of ${cruise.length} not, e.g. ${JSON.stringify(back.slice(0, 3))}`);
    // what is drawn is the simulated attitude
    assert.ok(all.every((q) => q.axisErr < 0.5), `drawn vs simulated axis: ${Math.max(...all.map((q) => q.axisErr)).toFixed(2)} deg`);
    // the chase camera: behind the drone, the drone in frame, never in rock
    assert.equal(all.filter((q) => q.camInRock).length, 0, "camera in rock");
    // (not up the cave's vertical shaft, over 50 m in: there the cave camera rides the shaft's line under
    // the drone, so "behind its heading" means nothing; it is still held in frame, checked below)
    const horiz = all.filter((q) => !(q.job === "pod" && q.cave > 50));
    assert.ok(horiz.every((q) => q.behind > 0), `the camera stayed behind the drone: ${horiz.filter((q) => !(q.behind > 0)).length} of ${horiz.length} not, e.g. ${JSON.stringify(horiz.filter((q) => !(q.behind > 0)).slice(0, 3).map((q) => ({ job: q.job, behind: q.behind, speed: q.speed, cave: q.cave, depth: q.depth })))}`);
    const out = all.filter((q) => !q.inFrame);
    assert.ok(out.length <= all.length * 0.01, `drone out of frame in ${out.length} of ${all.length} samples`);
    assert.ok(shotSide && shotRing && shotCave, `screenshots: side ${shotSide}, ring ${shotRing}, cave ${shotCave}`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("holding depth with the sticks centred it rights itself to level", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => { window.__aerotherm.advance(2.5); window.__aerotherm.divePilot(true, { seed: 7919 }); });
    // fly until it is swimming the first gate leg flat out, then let go
    let q;
    for (let i = 0; i < 600; i++) {
      await page.evaluate(() => window.__aerotherm.advance(0.25));
      q = await page.evaluate(pose);
      if (q.under && q.depth > 8 && q.speed > 1.6 && q.tilt > 60) break;
    }
    assert.ok(q.tilt > 60, `swimming: ${q.tilt}`);
    await page.evaluate(() => window.__aerotherm.divePilot(false));
    await page.evaluate(() => window.__aerotherm.advance(10));
    q = await page.evaluate(pose);
    assert.ok(q.speed < 0.1 && Math.abs(q.vy) < 0.1, `stopped: ${q.speed} ${q.vy}`);
    assert.ok(q.tilt < 10, `holding depth, drawn tilt ${q.tilt.toFixed(1)} deg`);
    if (SHOTS) writeFileSync(join(SHOTS, "swim-hold-stats.json"), JSON.stringify(q, null, 1));
    await page.evaluate(sideView);
    await page.evaluate(() => window.__aerotherm.advance(1 / 60));
    await shot(page, "swim-hold-depth-side");
    await page.evaluate(() => { window.__aerotherm.scene.cameraOverride = null; window.__aerotherm.advance(0.5); });
    await shot(page, "swim-hold-depth");
    assert.ok(q.inFrame && !q.camInRock);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

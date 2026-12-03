// Follow camera against buildings, and the race position display, in Chrome.
//
//   npm run build && node --test test-browser/camera.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, startMission, hudBoxes, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

describe("follow camera and race HUD", { skip: SKIP, timeout: 300000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("a wall behind the drone: the camera comes in front of it, keeps the drone in view, and holds still", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING });
    await page.evaluate(() => window.__aerotherm.advance(0));
    for (const id of ["street-race", "first-delivery"]) {
      await startMission(page, id);
      await page.evaluate(() => window.__aerotherm.advance(3.5));          // past the lights
      const r = await page.evaluate(() => {
        const A = window.__aerotherm, s = A.game.session, w = s.world, f = s.player.flight;
        // the nearest tall building to the start, and a spot 1.0 m out from its face
        // a wall standing on the ground (not a raised arch you can fly under)
        // with open sky above the spot (under an arch the camera can't rise, so
        // staying close is right there; this test is about a plain wall)
        const place = (b) => {
          const n = Math.abs(f.pos.x - b.x) / b.w > Math.abs(f.pos.z - b.z) / b.d ? { x: Math.sign(f.pos.x - b.x), z: 0 } : { x: 0, z: Math.sign(f.pos.z - b.z) };
          const spot = { x: b.x + n.x * (b.w / 2 + 1.0), z: b.z + n.z * (b.d / 2 + 1.0) };
          if (n.x === 0) spot.x = b.x; else spot.z = b.z;
          return { n, spot };
        };
        const openAbove = ({ n, spot }) => { for (let y = 0.6; y < 12; y += 0.5) for (const k of [0, 1, 2, 3]) if (w.solidAt(spot.x + n.x * k, y, spot.z + n.z * k, 0.3)) return false; return true; };
        const b = w.buildings.filter((x) => x.h > 12 && !x.shape && !(x.y0 > 0)).sort((p, q) => Math.hypot(p.x - f.pos.x, p.z - f.pos.z) - Math.hypot(q.x - f.pos.x, q.z - f.pos.z)).find((x) => openAbove(place(x)));
        const { n, spot } = place(b);
        f.pos.x = spot.x; f.pos.z = spot.z; f.pos.y = 0; f.vel.x = f.vel.y = f.vel.z = 0;
        f.yaw = Math.atan2(-n.x, -n.z);                                    // back (sin yaw, cos yaw) points into the wall
        const naive = { x: spot.x + Math.sin(f.yaw) * 3.6, y: 1.85, z: spot.z + Math.cos(f.yaw) * 3.6 };
        A.advance(1.5);
        const cams = [];
        for (let i = 0; i < 60; i++) { A.advance(1 / 60); cams.push(A.scene.camera.position.clone()); }
        const c = A.scene.camera.position, d = A.scene.player.group.position;
        const sees = (a, q) => { const L = Math.hypot(q.x - a.x, q.z - a.z), m = Math.max(2, Math.ceil(L / 0.2)); for (let i = 1; i < m; i++) { const t = i / m; if (w.solidAt(a.x + (q.x - a.x) * t, a.y + (q.y - a.y) * t, a.z + (q.z - a.z) * t)) return false; } return true; };
        let jump = 0; for (let i = 1; i < cams.length; i++) jump = Math.max(jump, cams[i].distanceTo(cams[i - 1]));
        const v = d.clone().project(A.scene.camera);
        return { onScreen: Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9 && v.z < 1, ndc: [v.x.toFixed(2), v.y.toFixed(2)], naiveInside: w.groundHeight(naive.x, naive.z) > naive.y, inside: w.solidAt(c.x, c.y, c.z, 0.2), sees: sees(c, { x: d.x, y: d.y + 0.2, z: d.z }), dist: c.distanceTo(d), jump, moved: Math.hypot(f.pos.x - spot.x, f.pos.z - spot.z) };
      });
      assert.equal(r.naiveInside, true, `${id}: the test spot puts the plain chase camera inside the building`);
      assert.ok(r.moved < 0.05, `${id}: the parked drone stayed put (${r.moved})`);
      assert.equal(r.inside, false, `${id}: camera inside the building`);
      assert.equal(r.sees, true, `${id}: the wall hides the drone`);
      // 0.5 m is the follow camera's own minimum (scene.js armFree): against a
      // wall taller than the arm can clear, it may come that close
      assert.ok(r.dist >= 0.5 && r.dist < 3.9, `${id}: camera ${r.dist.toFixed(2)} m from the drone`);
      assert.ok(r.onScreen, `${id}: the drone is in frame (${r.ndc})`);
      assert.ok(r.jump < 0.01, `${id}: camera jitter ${r.jump.toFixed(4)} m per frame`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("in the open the follow camera is unchanged: 3.6 m behind, 1.25 m up", async () => {
    const page = await h.page({ storage: RETURNING });
    await page.evaluate(() => window.__aerotherm.advance(0));
    await startMission(page, "first-delivery");
    const r = await page.evaluate(() => { const A = window.__aerotherm; A.advance(2.5); const c = A.scene.camera.position, f = A.game.session.player.flight; return { back: Math.hypot(c.x - f.pos.x, c.z - f.pos.z), up: c.y - f.pos.y }; });
    assert.ok(Math.abs(r.back - 3.6) < 0.02 && Math.abs(r.up - 1.85) < 0.02, JSON.stringify(r));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("race position: big at the bottom right with the gaps, clear of every panel, 5 racers listed", async () => {
    for (const [w, hh] of [[1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
      const page = await h.page({ width: w, height: hh, storage: RETURNING });
      await startMission(page, "street-race");
      await page.evaluate(() => { const A = window.__aerotherm; A.autopilot(true); A.advance(14); });
      const n = await page.evaluate(() => window.__aerotherm.game.session.racers.length);
      for (const key of [null, "KeyT", "KeyI"]) {
        if (key) { await page.keyboard.press(key); await page.evaluate(() => window.__aerotherm.advance(0.4)); }
        const txt = await page.$eval("#hud .race-pos", (e) => e.textContent.replace(/\s+/g, " "));
        assert.match(txt, new RegExp(`^\\d(st|nd|rd|th)/${n}`), txt);
        assert.match(txt, /[▲▼]/, `a gap to a neighbour: ${txt}`);
        assert.equal(await page.$$eval("#hud .standings .row", (r) => r.length), n);
        const b = await hudBoxes(page);
        assert.ok(b.racepos, "visible");
        for (const [k, r] of Object.entries(b)) if (k !== "racepos") assert.ok(overlap(b.racepos, r) < 1, `${w}x${hh} ${key ?? "default"}: race position overlaps ${k}`);
        assert.ok(b.racepos.x >= 0 && b.racepos.y >= 0 && b.racepos.x + b.racepos.w <= w + 1 && b.racepos.y + b.racepos.h <= hh + 1, "on screen");
        // and the clock panel no longer repeats the place
        assert.equal(await page.$eval("#hud .place-badge", (e) => e.hidden), true);
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });
});

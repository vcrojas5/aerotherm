// City reveal after a won flight (render/reveal.js), in Chrome.
//
//   npm run build && node --test test-browser/reveal.test.js
//
// Every level is flown to the end by the keyboard pilot; the reveal is
// then stepped with the play-test hook advance() (virtual time), so the
// checks are deterministic and independent of the frame rate.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, addPilot, startMission, SKIP } from "./harness.js";
import { REVEAL } from "../src/render/reveal.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const LEVELS = ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure"];
const advance = (page, s) => page.evaluate((s) => window.__aerotherm.advance(s), s);
const snap = (page) => page.evaluate(() => {
  const A = window.__aerotherm, g = A.game, s = g.session, f = s.player.flight, c = A.scene.camera.position;
  return {
    state: g.state, overlay: !!document.querySelector(".intro.reveal"), hudHidden: document.getElementById("hud").hidden,
    override: !!A.scene.cameraOverride, cam: [c.x, c.y, c.z], drone: [f.pos.x, f.pos.y, f.pos.z], t: g.reveal ? g.reveal.t : null,
    results: !!document.querySelector("#screen .verdict"), trail: !!g.reveal?.trail, session: s.mission.id + ":" + s.time.toFixed(3),
    fog: A.scene.scene.fog ? [A.scene.scene.fog.near, A.scene.scene.fog.far] : null,
  };
});

// fly to the finish line (and stop there: the reveal is checked step by step)
async function flyToFinish(page, id) {
  await startMission(page, id);
  if (id === "cool-budget") await page.keyboard.press("Digit2");
  let st;
  for (let i = 0; i < 1600; i++) {
    st = await page.evaluate(() => { window.__kb.fly(0.25, { seed: 7919, corners: 8 }); const s = window.__aerotherm.game.session; return { done: s.done, status: s.player.status, failure: s.result?.failure ?? null }; });
    if (st.done) break;
  }
  return st;
}

describe("city reveal", { skip: SKIP, timeout: 30 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  for (const id of LEVELS) {
    test(`${id}: after the finish, the camera pulls up over the city, clear of every solid, then the results`, async () => {
      const page = await h.page({ width: 1440, height: 900, storage: RETURNING, reveal: true });
      await addPilot(page);
      const st = await flyToFinish(page, id);
      assert.equal(st.status, "delivered", JSON.stringify(st));
      // a beat on the landing first: still the flight, with the HUD
      const s0 = await snap(page);
      assert.equal(s0.state, "play");
      await advance(page, 1.1);
      const s1 = await snap(page);
      assert.equal(s1.state, "reveal");
      assert.ok(s1.overlay && s1.hudHidden && s1.override, JSON.stringify(s1));
      assert.ok(s1.trail, "the route flown is drawn");
      assert.match(await page.$eval(".intro.reveal .rv-stamp", (e) => e.textContent), /Delivered|Finished/);
      // the camera: never inside or brushing a solid, and it rises high above the drone.
      // "Brushing": a solid at the camera or 1.5 m round it, or within 1 m
      // below or above it. Tested in 3-D (world.solidAt), so a camera
      // under an arch (Paris lands under the giant croissant) is free,
      // while one inside or on top of the arch is not; for a building
      // standing on the ground it is the same test as "1 m above its roof".
      const path = await page.evaluate((dur) => {
        const A = window.__aerotherm, w = A.game.session.world, out = { bad: [], maxUp: 0, n: 0 };
        const f = A.game.session.player.flight.pos;
        const touches = (x, y, z) => w.solidAt(x, y - 1, z) || w.solidAt(x, y, z) || w.solidAt(x, y + 1, z);
        while (A.game.state === "reveal" && out.n < 60 * (dur + 1)) {
          A.advance(1 / 30); out.n++;
          const c = A.scene.camera.position;
          for (const [dx, dz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (touches(c.x + dx, c.y, c.z + dz)) { out.bad.push([+A.game.reveal.t.toFixed(2), ...[c.x, c.y, c.z].map(Math.round)]); break; }
          out.maxUp = Math.max(out.maxUp, c.y - f.y);
        }
        out.plan = A.game.reveal?.plan ?? null; out.drone = [f.x, f.y, f.z].map((v) => +v.toFixed(1));
        return out;
      }, REVEAL.duration);
      assert.deepEqual(path.bad, [], `${id}: camera inside or touching a solid (plan ${JSON.stringify(path.plan)}, drone ${JSON.stringify(path.drone)})`);
      assert.ok(path.maxUp > 60, `${id}: rose only ${path.maxUp.toFixed(0)} m above the drone`);
      const s2 = await snap(page);
      assert.equal(s2.state, "results", `${id}: results after the reveal`);
      assert.ok(s2.results && !s2.overlay, JSON.stringify(s2));
      // about the reveal's length: the beat, the move, a frame or two
      assert.ok(path.n / 30 <= REVEAL.duration + 0.2, `${id}: reveal took ${(path.n / 30).toFixed(2)} s`);
      // the wide view stays behind the results; the next flight puts the camera back
      assert.equal(s2.override, true);
      await page.evaluate(() => window.__aerotherm.toMenu());
      const s3 = await snap(page);
      assert.equal(s3.override, false);
      assert.equal(await page.$$eval(".intro", (e) => e.length), 0);
      assert.deepEqual(page.errors, [], `${id}: console errors`);
      await page.close();
    });
  }

  test("skipping: a real Space, Enter or click goes straight to the results, and does not press the results' buttons", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, reveal: true });
    await addPilot(page);
    // (Space presses a focused button on keyup, Enter on keydown, a click is its own path: Escape takes Enter's)
    for (const how of ["Space", "Enter", "click"]) {
      const st = await flyToFinish(page, "first-delivery");
      assert.equal(st.status, "delivered");
      await advance(page, 2);
      assert.equal((await snap(page)).state, "reveal", how);
      const before = (await snap(page)).session;
      if (how === "click") await page.mouse.click(720, 450);
      else await page.keyboard.press(how);
      // a little real time for any stray activation to land
      await new Promise((r) => setTimeout(r, 300));
      const s = await snap(page);
      assert.equal(s.state, "results", `${how}: results`);
      assert.equal(s.session, before, `${how}: the results' button was pressed (a new flight started)`);
      assert.ok(s.results && !s.overlay, `${how}: ${JSON.stringify(s)}`);
      // the results' own buttons still work afterwards
      if (how === "Space") {
        await page.keyboard.press("Enter");
        await new Promise((r) => setTimeout(r, 300));
        assert.notEqual((await snap(page)).state, "results", "Enter on the results starts a new flight");
      }
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("pause on blur holds the reveal; Resume carries on; Restart starts clean", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, reveal: true });
    await addPilot(page);
    await flyToFinish(page, "street-race");
    await advance(page, 2.5);
    const a = await snap(page);
    assert.equal(a.state, "reveal");
    // the window loses focus (real time, as in play)
    await page.evaluate(() => { window.__aerotherm.realtime(); window.dispatchEvent(new Event("blur")); });
    await new Promise((r) => setTimeout(r, 600));
    const b = await snap(page);
    assert.equal(b.state, "paused");
    assert.ok(Math.abs(b.t - a.t) < 0.1, `the reveal held still (${a.t} -> ${b.t})`);
    assert.deepEqual(b.cam.map(Math.round), a.cam.map(Math.round));
    await page.click('#screen [data-a="resume"]');
    await advance(page, 0.5);
    const c = await snap(page);
    assert.equal(c.state, "reveal");
    assert.ok(c.t > b.t);
    // pause again and restart from the pause menu
    await page.evaluate(() => { window.__aerotherm.realtime(); window.dispatchEvent(new Event("blur")); });
    await new Promise((r) => setTimeout(r, 300));
    await page.click('#screen [data-a="restart"]');
    await advance(page, 0.2);
    const d = await snap(page);
    assert.equal(d.state, "play");
    assert.equal(d.overlay, false);
    assert.equal(d.override, false, "the follow camera is back");
    assert.equal(await page.evaluate(() => (() => { let found = false; window.__aerotherm.scene.scene.traverse((o) => { if (o.isLine2) found = true; }); return found; })()), false, "the route line is gone");
    // and the restarted flight gets its own reveal at its end
    const st = await flyToFinish(page, "street-race");
    assert.equal(st.status, "delivered");
    await advance(page, 1.2);
    assert.equal((await snap(page)).state, "reveal");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("reduced motion: a still wide shot, then the results", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, reveal: true });
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await addPilot(page);
    await flyToFinish(page, "fan-failure");
    await advance(page, 1.2);
    const a = await snap(page);
    assert.equal(a.state, "reveal");
    await advance(page, 1);
    const b = await snap(page);
    assert.deepEqual(b.cam.map((x) => x.toFixed(2)), a.cam.map((x) => x.toFixed(2)), "the camera holds still");
    assert.ok(b.cam[1] - b.drone[1] > 60, "a wide shot from high up");
    await advance(page, REVEAL.still);
    const c = await snap(page);
    assert.equal(c.state, "results");
    assert.deepEqual(c.cam.map((x) => x.toFixed(2)), a.cam.map((x) => x.toFixed(2)), "and holds still behind the results");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("no reveal after a cut-out (the red screen stays) or in the Test Lab", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: RETURNING, reveal: true });
    await addPilot(page);
    // Cool on a Budget with the fans left off: the ESCs cut out
    await startMission(page, "cool-budget");
    let failed = false;
    for (let i = 0; i < 900 && !failed; i++) failed = await page.evaluate(() => { window.__kb.fly(0.25, { seed: 7919, corners: 8 }); return !!window.__aerotherm.game.session.player.failure; });
    assert.ok(failed, "the ESCs cut out");
    const seen = await page.evaluate(() => { const A = window.__aerotherm, out = new Set(); for (let i = 0; i < 60 * 12 && A.game.state !== "results"; i++) { A.advance(1 / 60); out.add(A.game.state); } return [...out, A.game.state]; });
    assert.ok(!seen.includes("reveal"), `states: ${seen}`);
    assert.equal(seen[seen.length - 1], "results");
    assert.equal(await page.$(".intro.reveal"), null);
    // Test Lab: Enter ends the test straight onto the results
    await page.evaluate(() => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); });
    await page.evaluate(() => { const A = window.__aerotherm; A.beginFlight({ ...A.game.session.mission, free: true }, {}); });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "play");
    await page.evaluate(() => window.__aerotherm.endTest());
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "results");
    assert.equal(await page.$(".intro.reveal"), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

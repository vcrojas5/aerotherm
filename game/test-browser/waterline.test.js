// The water level's surface in real Chrome: going into the water, gently
// and hard, never stalls a frame (the underwater shaders are compiled at
// load, the HUD forecast runs a slice a frame); the underwater look
// switches once on the way down (the chase camera keeps out of a band
// round the surface); a hard entry is the water's card, not a building's;
// the drone sheds trapped air for a few seconds after a dive, then runs
// clean; and nothing from the city floats at the surface.
//
//   npm run build && node --test test-browser/waterline.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

// Start the water level, lift off, and put the drone `height` m over open
// water (deep, clear of rock and ruins), moving down at `vy` m/s, with the
// climb stick held at `climb`. Returns the spot.
async function overWater(page, { vy, climb, height = 2.5 }) {
  await page.evaluate(() => { const A = window.__aerotherm; A.beginFlight(A.missionById("deep-dive"), { refit: "filled" }); });
  await page.waitForFunction(() => window.__aerotherm.game.state === "play");
  await page.evaluate(() => window.__aerotherm.advance(2.6));
  return page.evaluate(({ vy, climb, height }) => {
    const A = window.__aerotherm, s = A.game.session, w = s.world, f = s.player.flight, L = w.sea.level;
    for (let i = 0; i < 90; i++) A.advance(1 / 60);       // (the countdown's last beat)
    let spot = null;
    for (let r = 20; r < 500 && !spot; r += 10) for (let a = 0; a < 6.28 && !spot; a += 0.2) {
      const x = s.world.start.x + Math.cos(a) * r, z = s.world.start.z + Math.sin(a) * r;
      if (w.floorAt(x, z) < L - 12 && !w.solidAt(x, L - 4, z, 3) && !w.solidAt(x, L + 6, z, 6)) spot = { x, z };
    }
    f.pos.x = spot.x; f.pos.z = spot.z; f.pos.y = L + height; f.vel.x = f.vel.z = 0; f.vel.y = vy; f.airborne = true;
    s.player.status = "flying";
    // the stick: held steady (the keyboard only gives full deflection)
    A.input.update = () => ({ forward: 0, right: 0, yaw: 0, climb });
    window.__toasts = [];
    const he = A.hud.handleEvent.bind(A.hud);
    A.hud.handleEvent = (e) => { he(e); for (const t of document.querySelectorAll("#hud .toast .t")) window.__toasts.push(t.textContent); };
    return spot;
  }, { vy, climb, height });
}

// Run `seconds` of frames one at a time; per frame: its wall time (with the
// GPU flushed), the underwater look, the camera and the drone heights.
function frames(seconds) {
  const A = window.__aerotherm, s = A.game.session, sc = A.scene, gl = sc.renderer.getContext(), L = s.world.sea.level;
  const out = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const t0 = performance.now();
    A.advance(1 / 60);
    gl.finish();
    const c = sc.camera.position;
    out.push({ ms: performance.now() - t0, under: sc.underwater.state.under, cam: c.y - L, overWater: s.world.floorAt(c.x, c.z) < L, drone: s.player.flight.pos.y - L, mode: s.player.mode });
  }
  return out;
}

const BAND = 0.5;

describe("The water level's surface in Chrome", { skip: SKIP, timeout: 10 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  for (const kind of ["hard", "gentle"]) {
    test(`a ${kind} entry: no frame over 100 ms, the look switches once, the camera never in the waterline band`, async () => {
      // Each try on a fresh page (nothing compiled yet). A second try only
      // forgives a one-off spike from the machine being busy: the stalls this
      // guards against happen on every try (the shaders built at the splash,
      // ~260-300 ms; the full HUD forecast in water, 150-190 ms every second).
      let page, r, slow, tries = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        page?.close();
        page = await h.page({ width: 1280, height: 800 });
        await overWater(page, kind === "hard" ? { vy: -5, climb: -1 } : { vy: -0.3, climb: -0.25, height: 0.6 });
        r = await page.evaluate(frames, 8);
        // (the first frames after the start: a frame is still the first render of some pieces above water)
        slow = r.slice(10).map((f, i) => [i + 10, Math.round(f.ms)]).filter(([, ms]) => ms > 100);
        tries.push(slow);
        if (!slow.length) break;
      }
      assert.deepEqual(slow, [], `frames over 100 ms (frame, ms), each try: ${JSON.stringify(tries)}`);
      const entry = await page.evaluate(() => window.__aerotherm.game.session.player.entries[0]);
      assert.ok(entry, "it went in");
      assert.equal(entry.hard, kind === "hard", `${entry.speed.toFixed(2)} m/s`);
      const switches = r.filter((f, i) => i > 0 && f.under !== r[i - 1].under).length;
      assert.equal(switches, 1, "the underwater look switched once");
      assert.ok(r.at(-1).under && r.at(-1).drone < -2, JSON.stringify(r.at(-1)));
      const inBand = r.filter((f) => f.overWater && Math.abs(f.cam) < BAND - 1e-6);
      assert.equal(inBand.length, 0, `camera in the band: ${JSON.stringify(inBand.slice(0, 3))}`);
      // the cards: the hard entry's own, never a building's
      const toasts = await page.evaluate(() => window.__toasts);
      assert.ok(!toasts.some((t) => /building/i.test(t)), JSON.stringify(toasts));
      if (kind === "hard") assert.ok(toasts.some((t) => /Hard entry/.test(t)), JSON.stringify(toasts));
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }

  test("bobbing just under the surface (where the old chase camera sat on the waterline): no flicker", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await overWater(page, { vy: -2, climb: -1 });
    const r = await page.evaluate(() => {
      const A = window.__aerotherm, s = A.game.session, f = s.player.flight, sc = A.scene, L = s.world.sea.level;
      for (let i = 0; i < 600 && s.player.entries.length === 0; i++) A.advance(1 / 60);
      A.input.update = () => ({ forward: 0, right: 0, yaw: 0, climb: 0 });
      // 1.85 m down (the old camera: 0.6 + 1.25 m above the drone, on the surface), bobbing ±0.15 m,
      // with the shake of a hard entry
      const out = [];
      for (let i = 0; i < 300; i++) {
        const y = L - 1.85 + 0.15 * Math.sin((i / 60) * Math.PI * 2 / 1.2);
        f.pos.y = y; f.vel.y = 0; sc.shake = Math.max(sc.shake, 0.8);
        A.advance(1 / 60);
        out.push({ under: sc.underwater.state.under, cam: sc.camera.position.y - L });
      }
      return out.slice(60);
    });
    const switches = r.filter((f, i) => i > 0 && f.under !== r[i - 1].under).length;
    assert.equal(switches, 0, "the look held");
    assert.ok(r.every((f) => f.under && f.cam <= -BAND + 1e-6), JSON.stringify(r.find((f) => !f.under || f.cam > -BAND)));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("bubbles: the entry burst and a trapped-air trail that stops within 5 s; a new dive re-arms it", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await overWater(page, { vy: -2, climb: -1 });
    const seen = await page.evaluate(() => {
      const A = window.__aerotherm, s = A.game.session, uw = A.scene.underwater, f = s.player.flight, L = s.world.sea.level;
      const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) A.advance(1 / 60); };
      for (let i = 0; i < 600 && uw.sinceDive() === Infinity; i++) A.advance(1 / 60);
      const at = (sec) => { run(sec - uw.sinceDive()); return uw.bubblesEmitted(); };
      const e0 = uw.bubblesEmitted(), e3 = at(3), e52 = at(5.2), e9 = at(9);
      // up out of the water and back in: a new submersion
      A.input.update = () => ({ forward: 0, right: 0, yaw: 0, climb: 0 });
      for (let i = 0; i < 60; i++) { f.pos.y = L + 1.5; f.vel.y = 0; A.advance(1 / 60); }
      const out = uw.sinceDive();
      for (let i = 0; i < 6; i++) { f.pos.y = L - 2.5; f.vel.y = 0; A.advance(1 / 60); }
      const r0 = uw.bubblesEmitted(); run(2);
      return { e0, e3, e52, e9, out, rearmed: uw.bubblesEmitted() - r0 + (r0 - e9), sinceDive: uw.sinceDive() };
    });
    assert.ok(seen.e3 - seen.e0 >= 15, `a trail in the first 3 s: ${JSON.stringify(seen)}`);
    assert.equal(seen.e9, seen.e52, `no bubbles after 5 s: ${JSON.stringify(seen)}`);
    assert.ok(seen.rearmed >= 60, `the burst and a new trail on the next dive: ${JSON.stringify(seen)}`);
    assert.ok(seen.sinceDive < 3, JSON.stringify(seen));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("steady under water among the ruins and in the cave: no frame over 60 ms", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await page.evaluate(() => { const A = window.__aerotherm; A.beginFlight(A.missionById("deep-dive"), { refit: "filled" }); });
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const r = await page.evaluate(() => {
      const A = window.__aerotherm, s = A.game.session, gl = A.scene.renderer.getContext();
      A.setSlowCard(false);                  // (the slow-water card after gate 1: test-browser/dive.test.js)
      A.advance(2.6); A.divePilot(true, { seed: 7919 });
      const out = {};
      for (const [where, at] of [["ruins", 50], ["cave", 112]]) {
        while (s.time < at && A.game.state === "play") A.advance(0.5);
        const ms = [];
        for (let i = 0; i < 300 && A.game.state === "play"; i++) { const t0 = performance.now(); A.advance(1 / 60); gl.finish(); ms.push(performance.now() - t0); }
        ms.sort((a, b) => a - b);
        out[where] = { under: A.scene.underwater.state.under, frames: ms.length, p50: +ms[ms.length >> 1].toFixed(1), max: +ms.at(-1).toFixed(1) };
      }
      return out;
    });
    for (const [where, x] of Object.entries(r)) {
      assert.ok(x.under && x.frames === 300, `${where}: ${JSON.stringify(x)}`);
      assert.ok(x.max < 60, `${where}: ${JSON.stringify(x)}`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("nothing from the city floats at the surface over the sea (the dark disc seen from below)", async () => {
    const page = await h.page({ width: 800, height: 600 });
    await page.evaluate(() => { const A = window.__aerotherm; A.beginFlight(A.missionById("deep-dive"), { refit: "filled" }); });
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const floating = await page.evaluate(() => {
      const A = window.__aerotherm, w = A.game.session.world, L = w.sea.level, out = [];
      const M = A.scene.camera.matrix.constructor, V = A.scene.camera.position.constructor, m = new M(), p = new V();
      // (shown ones: the water's own effects wait, hidden, at the origin until the camera goes under)
      const shown = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
      A.scene.scene.traverse((o) => {
        if (!o.isInstancedMesh || !shown(o)) return;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
          // over the sea, at the surface, and well above the seabed under it (seagrass in the shallows stands on it)
          const fl = w.floorAt(p.x, p.z);
          if (fl < L - 1 && Math.abs(p.y - L) < 1.5 && p.y - fl > 1) out.push({ name: o.name || o.parent?.name, color: o.material.color?.getHexString(), at: [p.x, p.y, p.z].map(Math.round) });
        }
      });
      return out;
    });
    assert.deepEqual(floating, []);
    await page.close();
  });
});

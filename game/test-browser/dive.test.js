// The water level (Atlantis Rescue) in real Chrome: its pin on the
// delivery map, the HUD's water readouts, the B key, the whole level
// flown by the water level's keyboard pilot (src/sim/divePilot.js) with
// every quiz card checked against its rings on screen, the intro flyover
// and the finish reveal kept out of rock and water, and no console errors.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const start = (page, opts = { refit: "filled" }) => page.evaluate((o) => { const A = window.__aerotherm; A.beginFlight(A.missionById("deep-dive"), o); }, opts);

// Fly `seconds` of game time with the dive pilot, sampling every 0.2 s; returns what was seen
function flySample(seconds) {
  const A = window.__aerotherm, s = A.game.session, cam = A.scene.camera, V = cam.position.constructor;
  const W = innerWidth, H = innerHeight;
  const vis = (e) => { if (!e || e.hidden) return null; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const ringBox = (g) => {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity, any = false;
    const add = (x, y, z, pad) => {
      const v = new V(x, y, z).project(cam);
      if (v.z > 1 || v.z < -1) return;
      const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      if (px < -50 || px > W + 50 || py < -50 || py > H + 50) return;
      any = true; l = Math.min(l, px - pad); r = Math.max(r, px + pad); t = Math.min(t, py - pad); b = Math.max(b, py + pad);
    };
    for (const ring of g.rings) {
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, c = Math.cos(a) * 5.3, u = Math.sin(a) * 5.3; add(ring.x + g.side.x * c, ring.y + u, ring.z + g.side.z * c, 0); }
      add(ring.x, ring.y - 6.6, ring.z, 18);
    }
    return any ? { left: Math.max(0, l), right: Math.min(W, r), top: Math.max(0, t), bottom: Math.min(H, b) } : null;
  };
  const out = window.__dv ?? (window.__dv = { cards: {}, ringHits: [], labels: new Set(), camInRock: 0, frames: 0, ff: 0, ffText: "", ffBeforeLastGate: 0, ffInAir: 0 });
  for (let t = 0; t < seconds && A.game.state === "play"; t += 0.2) {
    A.advance(0.2);
    out.frames++;
    // the fast-forward tag: only after the last gate, only under water
    const tagEl = document.querySelector("#hud .ff-tag:not(.off)");
    if (vis(tagEl)) { out.ff++; out.ffText = tagEl.textContent; if (s.playerRacer.nextGate < s.world.gates.length) out.ffBeforeLastGate++; if (s.player.mode !== "water") out.ffInAir++; }
    const c = cam.position;
    if (s.world.solidAt(c.x, c.y, c.z, 0.05)) out.camInRock++;
    for (const k of document.querySelectorAll("#hud .strip .cell .k, #hud .statusbar .sb-k")) if (k.offsetParent) out.labels.add(k.textContent.trim());
    const g = s.nextGate, card = vis(document.querySelector("#hud .panel.quiz"));
    if (g && g.quiz !== undefined && card) {
      out.cards[g.index] = (out.cards[g.index] ?? 0) + 1;
      const box = ringBox(g);
      if (box && area(box, card) > 1) out.ringHits.push({ gate: g.index, card: [card.left, card.top, card.right, card.bottom].map(Math.round), box: [box.left, box.top, box.right, box.bottom].map(Math.round) });
    }
  }
  return { state: A.game.state, done: s.done, status: s.player.status, t: s.time, out: { ...out, labels: [...out.labels] } };
}

describe("The water level in Chrome", { skip: SKIP, timeout: 20 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("Dubai is the sixth pin on the delivery map", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    const ids = await page.evaluate(() => { const A = window.__aerotherm; A.progress.setUnlockAll(true); A.toMenu(); A.screens.roadmap("deep-dive"); return [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id); });
    assert.deepEqual(ids, ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure", "deep-dive"]);
    const txt = await page.evaluate(() => document.querySelector("#screen").textContent);
    assert.match(txt, /Atlantis Rescue/);
    assert.match(txt, /Dubai/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the HUD: no fans on the sealed drone, a ballast cell, B floods and blows", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => window.__aerotherm.advance(2.5));
    const hud = await page.evaluate(() => ({
      fanCell: !document.querySelector("#hud .strip .cell.fans").hidden,
      ballast: document.querySelector("#hud .strip .cell.ballast")?.textContent ?? "",
      noFans: document.querySelector("#hud .dd-fpct").textContent,
      refit: window.__aerotherm.game.session.refit,
    }));
    assert.equal(hud.fanCell, false, "the sealed refit has no fan cell");
    assert.match(hud.ballast, /Blow/);
    assert.match(hud.noFans, /No fans/);
    assert.equal(hud.refit, "filled");
    await page.keyboard.press("KeyB");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.player.ballast), "flood");
    await page.keyboard.press("KeyB");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.player.ballast), "blow");
    // the kit the hangar passes is the one flown
    await start(page, { refit: "aluminium" });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.player.refitName), "aluminium");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the whole level, flown: every quiz card clear of its rings, the depth and current read out, the camera never in rock", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => { window.__aerotherm.advance(2.5); window.__aerotherm.divePilot(true, { seed: 7919 }); });
    let r;
    for (let i = 0; i < 60; i++) { r = await page.evaluate(flySample, 10); if (r.state !== "play") break; }
    assert.equal(r.status, "delivered", JSON.stringify(r));
    assert.deepEqual(Object.keys(r.out.cards).sort(), ["0", "1", "2"], "a card for each of the three quiz gates");
    assert.deepEqual(r.out.ringHits, [], "a card covered its rings");
    for (const l of ["Depth", "Motor current", "Ballast B", "Throttle", "Altitude"]) assert.ok(r.out.labels.includes(l), `${l} in ${r.out.labels}`);
    assert.equal(r.out.camInRock, 0, "the chase camera went into rock or a ruin");
    // sim time as measured in Node (3:32); fewer seconds of play (each sample is 0.2 s of wall clock)
    assert.ok(r.t > 195 && r.t < 235, `${r.t} s`);
    const wall = r.out.frames * 0.2;
    assert.ok(wall < r.t - 30, `played ${wall} s for ${r.t} s of flight`);
    // fast-forward showed after the last gate, never before it or in the air
    assert.ok(r.out.ff > 20, `fast-forward tag seen ${r.out.ff} times`);
    assert.match(r.out.ffText, /Fast-forward ×4/);
    assert.equal(r.out.ffBeforeLastGate, 0);
    assert.equal(r.out.ffInAir, 0);
    await page.waitForFunction(() => window.__aerotherm.game.state === "results", { timeout: 20000 }).catch(() => {});
    await page.evaluate(() => window.__aerotherm.advance(3));
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "results");
    // the results give the true flight time (sim time), not the wall clock
    const res = await page.evaluate(() => ({ text: document.querySelector("#screen").textContent, t: window.__aerotherm.game.session.result.time }));
    const clock = `${Math.floor(res.t / 60)}:${String(Math.floor(res.t % 60)).padStart(2, "0")}`;
    assert.ok(res.text.includes(clock), `${clock} in the results`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the intro flyover and the finish reveal stay out of rock and water", async () => {
    const page = await h.page({ width: 1440, height: 900, intro: true, reveal: true });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "intro");
    const watch = (state) => page.evaluate((state) => {
      const A = window.__aerotherm, w = A.game.session.world, c = A.scene.camera.position;
      let n = 0, bad = 0, wet = 0;
      for (let i = 0; i < 1200 && A.game.state === state; i++) { if (w.solidAt(c.x, c.y, c.z, 0.2)) bad++; if (c.y < w.sea.level) wet++; n++; A.advance(0.1); }
      return { n, bad, wet };
    }, state);
    const intro = await watch("intro");
    assert.ok(intro.n > 10 && intro.bad === 0 && intro.wet === 0, JSON.stringify(intro));
    await page.waitForFunction(() => ["play", "howto"].includes(window.__aerotherm.game.state));
    await page.evaluate(() => window.__aerotherm.divePilot(true, { seed: 7919 }));
    // fly until the drone has landed (big steps), then into the reveal (small ones)
    for (let i = 0; i < 80 && !(await page.evaluate(() => window.__aerotherm.game.session.done)); i++) await page.evaluate(() => window.__aerotherm.advance(5));
    await page.evaluate(() => { const A = window.__aerotherm; for (let i = 0; i < 100 && A.game.state === "play"; i++) A.advance(0.1); });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "reveal");
    const reveal = await watch("reveal");
    assert.ok(reveal.n > 10 && reveal.bad === 0 && reveal.wet === 0, JSON.stringify(reveal));
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

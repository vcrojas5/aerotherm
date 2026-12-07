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
  // the answer marks alone (each ring's centre and the letter under it): what the strip, the card
  // shrunk when the rings fill the view, must never cover
  const markBoxes = (g) => {
    const out = [];
    for (const ring of g.rings) for (const [y, pad] of [[ring.y, 22], [ring.y - 6.6, 18]]) {
      const v = new V(ring.x, y, ring.z).project(cam);
      if (v.z > 1 || v.z < -1) continue;
      const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      out.push({ left: px - pad, right: px + pad, top: py - pad, bottom: py + pad });
    }
    return out;
  };
  const out = window.__dv ?? (window.__dv = { cards: {}, ringHits: [], labels: new Set(), camInRock: 0, frames: 0, ff: 0, ffFrames: 0, ffText: "", boxInAir: 0, fastInAir: 0, pressedWrong: 0 });
  for (let t = 0; t < seconds && A.game.state === "play"; t += 0.2) {
    if (out.slowOpen) { out.slowOpen = false; }
    // the pilot plays as a player who uses the speed buttons: 5x on the long swims, real speed for the rest
    const want = A.fastForwardState(s).on ? 5 : 1;
    A.setSpeed(want);
    A.advance(0.2);
    out.frames++;
    // the speed buttons: on screen only under water; the warning only over 1x; never faster than real in the air
    const under = A.speedAllowed(s), box = vis(document.querySelector("#hud .speedbox")), warn = vis(document.querySelector("#hud .speedbox .sp-warn"));
    if (box && !under) out.boxInAir++;
    if (A.game.rate > 1 && s.player.mode !== "water") out.fastInAir++;
    if (box && document.querySelector("#hud .speedbox button[aria-pressed=true]")?.dataset.rate !== String(want)) out.pressedWrong++;
    if (warn) { out.ff++; out.ffText = document.querySelector("#hud .speedbox .sp-warn").textContent.replace(/\u00a0/g, " "); }
    if (A.game.rate > 1) out.ffFrames++;
    const c = cam.position;
    if (s.world.solidAt(c.x, c.y, c.z, 0.05)) { out.camInRock++; (out.rockAt ??= []).push([s.time, s.player.mode, c.x, c.y, c.z, s.player.flight.pos.x, s.player.flight.pos.y, s.player.flight.pos.z].map((v) => (typeof v === "number" ? +v.toFixed(1) : v))); }
    for (const k of document.querySelectorAll("#hud .strip .cell .k, #hud .statusbar .sb-k")) if (k.offsetParent) out.labels.add(k.textContent.trim());
    const g = s.nextGate, card = vis(document.querySelector("#hud .panel.quiz"));
    if (g && g.quiz !== undefined && card) {
      out.cards[g.index] = (out.cards[g.index] ?? 0) + 1;
      // the full card stays off the rings; the strip (rings filling the view) off their answer marks
      const mini = document.querySelector("#hud .panel.quiz").classList.contains("mini");
      const boxes = mini ? markBoxes(g) : [ringBox(g)].filter(Boolean);
      for (const box of boxes) if (area(box, card) > 1) out.ringHits.push({ gate: g.index, mini, card: [card.left, card.top, card.right, card.bottom].map(Math.round), box: [box.left, box.top, box.right, box.bottom].map(Math.round) });
    }
  }
  const card = document.querySelector(".dyk .dyk-next");
  if (A.game.state === "howto" && card) { out.slow = { title: document.querySelector(".dyk h2")?.textContent, stat: document.querySelector(".dyk .dyk-stat")?.textContent, button: card.textContent, gate: s.playerRacer.nextGate, t: s.time }; }
  return { state: A.game.state, done: s.done, status: s.player.status, t: s.time, out: { ...out, labels: [...out.labels] } };
}

describe("The water level in Chrome", { skip: SKIP, timeout: 20 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("Atlantis is the sixth pin on the delivery map, in the Atlantic west of Gibraltar", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    const ids = await page.evaluate(() => { const A = window.__aerotherm; A.progress.setUnlockAll(true); A.toMenu(); A.screens.roadmap("deep-dive"); return [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id); });
    assert.deepEqual(ids, ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure", "deep-dive"]);
    const txt = await page.evaluate(() => document.querySelector("#screen").textContent);
    assert.match(txt, /Atlantis Rescue/);
    assert.match(txt, /Atlantis/);
    assert.doesNotMatch(txt, /Dubai|Palm|yacht/i);
    // the pin west of Gibraltar (lon -5.6), east of New York
    const x = await page.evaluate(() => { const pin = (id) => document.querySelector(`#screen .rm-pin[data-id="${id}"]`).getBoundingClientRect(); return { at: pin("deep-dive").x, ny: pin("first-delivery").x, giza: pin("fan-failure").x }; });
    assert.ok(x.at > x.ny && x.at < x.giza, JSON.stringify(x));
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

  test("hovering a few metres from a quiz ring (the rings fill the view), the question stays on screen as a strip", async () => {
    // (reported: a slow drone hovering by gate 2 never saw its question: the card stepped aside for good)
    const page = await h.page({ width: 1440, height: 900 });
    await page.evaluate(() => { const A = window.__aerotherm; A.setCutscenes(false); A.setIntros(false); A.setSlowCard(false); A.beginFlight(A.missionById("deep-dive"), { refit: "filled", drive: "direct" }); });
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => { window.__aerotherm.advance(2.5); window.__aerotherm.divePilot(true, { seed: 7919 }); });
    let d = 99;
    for (let i = 0; i < 2000 && d >= 6; i++) d = await page.evaluate(() => { const A = window.__aerotherm, s = A.game.session; A.advance(0.1); const g = s.nextGate, p = s.player.flight.pos; return g?.index === 1 ? Math.hypot(g.center.x - p.x, g.center.z - p.z) : 99; });
    assert.ok(d < 6, `reached gate 2: ${d} m`);
    await page.evaluate(() => { window.__aerotherm.divePilot(false); window.__aerotherm.advance(3); });
    const q = await page.evaluate(() => { const e = document.querySelector("#hud .panel.quiz"); return { hidden: e.hidden, mini: e.classList.contains("mini"), text: e.textContent }; });
    assert.equal(q.hidden, false, "the question is on screen");
    assert.match(q.text, /motor current/i);
    assert.equal((q.text.match(/[ABC]/g) ?? []).length >= 3, true, "and its three answers");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("playback speed: real speed by default; the buttons under the radar (and Z) pick 2x, 5x, 10x; the clock runs with it; a warning says so; in the air they are gone", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await page.evaluate(() => { const A = window.__aerotherm; A.setCutscenes(false); A.setIntros(false); A.setSlowCard(false); A.beginFlight(A.missionById("deep-dive"), { refit: "filled", drive: "direct" }); });
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    const box = () => page.evaluate(() => {
      const e = document.querySelector("#hud .speedbox"), w = e.querySelector(".sp-warn"), r = e.getBoundingClientRect(), rr = document.querySelector("#hud .radar").getBoundingClientRect();
      return { shown: !e.hidden && r.height > 0, buttons: [...e.querySelectorAll("button")].map((b) => b.textContent), pressed: e.querySelector("button[aria-pressed=true]")?.textContent ?? null, warn: w.hidden ? null : w.textContent.replace(/\u00a0/g, " "), fast: e.classList.contains("fast"),
        underRadar: r.top >= rr.bottom && Math.abs(r.right - rr.right) < 1, onScreen: r.right <= innerWidth && r.bottom <= innerHeight, focus: document.activeElement?.tagName };
    });
    // on the pad, in the air: no speed buttons, and Z does nothing
    await page.evaluate(() => window.__aerotherm.advance(2.5));
    assert.equal((await box()).shown, false, "no buttons in the air");
    await page.keyboard.press("KeyZ");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.speed.rate), 1);
    // the pilot swims it to the middle of the leg to the second gate, at real speed
    await page.evaluate(() => window.__aerotherm.divePilot(true, { seed: 7919 }));
    let on = false;
    for (let i = 0; i < 2000 && !on; i++) on = await page.evaluate(() => { const A = window.__aerotherm, s = A.game.session; A.advance(0.1); return s.playerRacer.nextGate === 1 && A.fastForwardState(s).on; });
    assert.ok(on, "under water, past the first gate");
    await page.evaluate(() => { window.__aerotherm.divePilot(false); window.__aerotherm.advance(0.1); });
    let b = await box();
    assert.equal(b.shown, true); assert.deepEqual(b.buttons, ["1×", "2×", "5×", "10×"]);
    assert.equal(b.pressed, "1×", "real speed by default"); assert.equal(b.warn, null); assert.equal(b.fast, false);
    assert.ok(b.underRadar && b.onScreen, JSON.stringify(b));
    // a second of play at each speed: that many seconds on the clock (sim time), the HUD clock with it
    const clock = () => page.evaluate(() => window.__aerotherm.game.session.time);
    const played = async () => { const t0 = await clock(); await page.evaluate(() => window.__aerotherm.advance(1)); return (await clock()) - t0; };
    assert.ok(Math.abs((await played()) - 1) < 0.05);
    for (const [label, n] of [["2×", 2], ["5×", 5], ["10×", 10]]) {
      // a real pointer press on the button
      const at = await page.evaluate((l) => { const r = [...document.querySelectorAll("#hud .speedbox button")].find((x) => x.textContent === l).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, label);
      await page.mouse.click(at.x, at.y);
      await page.evaluate(() => window.__aerotherm.advance(0.05));
      b = await box();
      assert.equal(b.pressed, label); assert.equal(b.fast, true);
      assert.equal(b.warn, `${n}× faster than realThe clock runs ${n}× too. True top speed 0.89 m/s.`);
      assert.notEqual(b.focus, "BUTTON", "the button never takes the keyboard focus (Space is a flight key)");
      assert.ok(b.onScreen, JSON.stringify(b));
      const dt = await played();
      assert.ok(Math.abs(dt - n) < 0.1, `${label}: ${dt} s on the clock for 1 s of play`);
      if (n === 5 && process.env.DIVE_SHOTS) await page.screenshot({ path: `${process.env.DIVE_SHOTS}/dive-speed-5x.png` });
    }
    // Z: round to real speed, the warning gone; Z again: 2x
    await page.keyboard.press("KeyZ");
    await page.evaluate(() => window.__aerotherm.advance(0.05));
    b = await box();
    assert.equal(b.pressed, "1×"); assert.equal(b.warn, null); assert.equal(b.fast, false);
    await page.keyboard.press("KeyZ");
    await page.evaluate(() => window.__aerotherm.advance(0.05));
    assert.equal((await box()).pressed, "2×");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the whole level, flown: every quiz card clear of its rings, the depth and current read out, the camera never in rock", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await start(page);
    await page.waitForFunction(() => window.__aerotherm.game.state === "play");
    await page.evaluate(() => { window.__aerotherm.advance(2.5); window.__aerotherm.divePilot(true, { seed: 7919 }); });
    let r, slow = null, took = false;
    for (let i = 0; i < 80; i++) {
      r = await page.evaluate(flySample, 10);
      if (r.state === "howto" && r.out.slow && !slow) {
        // the slow-water card after the first gate: the flight holds until OK
        slow = r.out.slow;
        const t0 = await page.evaluate(() => window.__aerotherm.game.session.time);
        await page.evaluate(() => window.__aerotherm.advance(1));
        assert.equal(await page.evaluate(() => window.__aerotherm.game.session.time), t0, "nothing moves under the card");
        await new Promise((ok) => setTimeout(ok, 400));
        await page.click(".dyk .dyk-next");
        continue;
      }
      if (!took && r.out.ffFrames > 3 && (await page.evaluate(() => { const A = window.__aerotherm; return A.game.rate > 1 && A.fastForwardState(A.game.session).on; }))) {
        // steering at 5x: the player flies it, and it stays 5x (no autopilot to hand back from)
        took = true;
        await page.keyboard.down("KeyQ");
        const held = await page.evaluate(() => { const A = window.__aerotherm; A.advance(0.05); return { rate: A.game.rate, warn: document.querySelector("#hud .speedbox .sp-warn")?.textContent }; });
        await page.keyboard.up("KeyQ");
        assert.equal(held.rate, 5, "steering keeps 5x: the player flies it");
        assert.match(held.warn, /5× faster than real/);
      }
      if (r.state !== "play") break;
    }
    assert.ok(took, "the take-over was tried");
    // (her props, the default drive: 40 N of drag at its 0.89 m/s top, W19)
    assert.ok(slow && slow.gate === 1 && /slowly/.test(slow.title) && /40\s*N/.test(slow.stat) && /OK/.test(slow.button), JSON.stringify(slow));
    assert.equal(r.status, "delivered", JSON.stringify(r));
    assert.deepEqual(Object.keys(r.out.cards).sort(), ["0", "1", "2"], "a card for each of the three quiz gates");
    assert.deepEqual(r.out.ringHits, [], "a card covered its rings");
    for (const l of ["Depth", "Motor current", "Ballast B", "Throttle", "Altitude"]) assert.ok(r.out.labels.includes(l), `${l} in ${r.out.labels}`);
    assert.equal(r.out.camInRock, 0, `the chase camera went into rock or a ruin: ${JSON.stringify(r.out.rockAt)}`);
    // sim time as measured in Node; fewer seconds of play (each sample is 0.2 s of wall clock)
    // (her props: 5:14-5:29 of sim time, W19)
    assert.ok(r.t > 300 && r.t < 345, `${r.t} s`);
    const wall = r.out.frames * 0.2;
    assert.ok(wall < r.t - 45, `played ${wall} s for ${r.t} s of flight`);
    // 5x played on the long swims, with its warning; the buttons never on screen in the air, and nothing faster than real there
    assert.ok(r.out.ff > 20 && r.out.ffFrames > 20, `the warning seen ${r.out.ff} times`);
    assert.equal(r.out.ffText, "5× faster than realThe clock runs 5× too. True top speed 0.89 m/s.");
    assert.equal(r.out.boxInAir, 0);
    assert.equal(r.out.fastInAir, 0);
    assert.equal(r.out.pressedWrong, 0);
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
    for (let i = 0; i < 80 && !(await page.evaluate(() => window.__aerotherm.game.session.done)); i++) {
      await page.evaluate(() => window.__aerotherm.advance(5));
      // the slow-water card after the first gate: OK
      if (await page.evaluate(() => window.__aerotherm.game.state === "howto" && !!document.querySelector(".dyk .dyk-next"))) { await new Promise((ok) => setTimeout(ok, 400)); await page.click(".dyk .dyk-next"); }
    }
    await page.evaluate(() => { const A = window.__aerotherm; for (let i = 0; i < 100 && A.game.state === "play"; i++) A.advance(0.1); });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "reveal");
    const reveal = await watch("reveal");
    assert.ok(reveal.n > 10 && reveal.bad === 0 && reveal.wet === 0, JSON.stringify(reveal));
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

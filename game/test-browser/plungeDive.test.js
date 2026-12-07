// The Plunge Dive challenge (src/ui/plungeDive.js), in Chrome:
//   - its pin is on the delivery map beside the Murre Sprint's; locked until
//     the Atlantis delivery has a star; its card opens it
//   - the setup's numbers are the model's (physics/plunge.js, held to the
//     Python by test/plunge.test.js), and the fold height changes them
//   - a dive runs in real time: the drone cruises at 10 m/s, Space folds the
//     wings, the HUD follows the fall and the dive; the results are the run's
//     own result, its stars are recorded on the pin
//   - a fold that never comes is a miss: no stars, nothing recorded
//   - Esc: dive -> setup -> map; the 3D view is gone; no console errors
//   - setup, dive and results fit 1280 x 800, nothing scrolled
//
//   npm run build && node --test test-browser/plungeDive.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";
import { aquamavDive, gannetDive } from "../src/physics/plunge.js";

const toMap = (page) => page.evaluate(() => { const a = window.__aerotherm; a.toMenu(); a.screens.roadmap("plunge-dive"); });
const unlocked = (page) => page.evaluate(() => { const a = window.__aerotherm; a.progress.record("deep-dive", { stars: [{ earned: true }], total: 1 }); a.toMenu(); a.screens.roadmap("plunge-dive"); });
const view = (page, fn) => page.evaluate(`(${fn})(window.__aerotherm.screens.plungeView)`);
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " "));
const fits = (page) => page.evaluate(() => {
  const el = document.querySelector(".pld");
  return { scroll: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth };
});
const open = async (page) => {
  await unlocked(page);
  await page.click('#screen .rm-challenge [data-a="plunge"]');
  await page.waitForSelector(".pld .dsel-card");
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe("Plunge Dive (the challenge)", { skip: SKIP, timeout: 5 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("the pin opens the challenge; the setup is the model's and the fold height changes it", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await toMap(page);
    await page.waitForSelector('#screen .rm-cpin.sel[data-id="plunge-dive"]');
    // both challenges have a pin; neither is a delivery pin
    assert.deepEqual(await page.$$eval("#screen .rm-cpin", (g) => g.map((e) => e.dataset.id).sort()), ["murre-sprint", "plunge-dive"]);
    assert.equal(await page.$('#screen .rm-pin[data-id="plunge-dive"]'), null);
    // locked until the Atlantis delivery has a star: no Begin, the reason shown
    assert.equal(await page.$eval('#screen .rm-cpin[data-id="plunge-dive"]', (g) => g.classList.contains("locked")), true);
    assert.equal(await page.$('#screen .rm-challenge [data-a="plunge"]'), null);
    assert.match(await text(page, "#screen .rm-challenge"), /Atlantis first/);
    await unlocked(page);
    assert.equal(await page.$eval('#screen .rm-cpin[data-id="plunge-dive"]', (g) => g.classList.contains("locked")), false);
    // the other challenge's pin, then this one again: its own card and Begin
    await page.click('#screen .rm-cpin[data-id="murre-sprint"]');
    await page.waitForSelector('#screen .rm-cpin.sel[data-id="murre-sprint"]');
    assert.equal(await page.$('#screen .rm-challenge [data-a="plunge"]'), null, "the sprint's card has no plunge Begin");
    await page.click('#screen .rm-cpin[data-id="plunge-dive"]');
    await page.waitForSelector('#screen .rm-cpin.sel[data-id="plunge-dive"]');
    const card = await text(page, "#screen .roadmap-sheet");
    assert.match(card, /Bass Rock, Scotland/);
    assert.match(card, /14 °C sea/);
    assert.equal(await page.$('#screen .rm-challenge [data-a="sprint"]'), null, "the plunge's card has no sprint Begin");
    await page.click('#screen .rm-challenge [data-a="plunge"]');
    await page.waitForSelector(".pld .dsel-card");
    assert.equal(await page.$(".msr-stage"), null, "the setup first, not the dive");
    // every offered height: the setup shows this model's numbers
    for (const hgt of [5, 10, 15, 20, 30, 45]) {
      await page.click(`.pld [data-h="${hgt}"]`);
      assert.equal(await view(page, (v) => v.height), hgt);
      assert.equal(await page.$eval(`.pld [data-h="${hgt}"]`, (b) => b.getAttribute("aria-checked")), "true");
      const mav = aquamavDive(hgt), gan = gannetDive(hgt);
      const stats = await text(page, ".pld .msr-stats");
      assert.ok(stats.includes(`AquaMAV stops at${mav.depth.toFixed(2)} m`), `${hgt} m: ${stats}`);
      assert.ok(stats.includes(`Gannet stops at${gan.depth.toFixed(1)} m`), `${hgt} m: ${stats}`);
      assert.ok(stats.includes(`${mav.entry_speed.toFixed(1)} m/s · ${mav.entry_angle.toFixed(0)}°`), `${hgt} m: ${stats}`);
      assert.ok(stats.includes(`${mav.air.horizontal.toFixed(1)} m`), `${hgt} m: ${stats}`);
      const verdict = await text(page, ".pld .msr-verdict");
      if (hgt < 15) assert.match(verdict, /Too shallow/);
      else if (hgt === 15) assert.match(verdict, /from the lowest height that is/);
      else assert.match(verdict, /lower fold could still be/);
    }
    // the divers: the paper's mass and drag area, each with its source
    const divers = await text(page, ".pld-divers");
    assert.match(divers, /AquaMAV201 g · drag area 17\.5 cm²/);
    assert.match(divers, /Northern gannet2\.89 kg · drag area 14\.1 cm²/);
    assert.deepEqual(await page.$$eval(".pld-divers a", (as) => as.map((a) => a.href)),
      ["https://doi.org/10.1098/rsfs.2016.0085", "https://doi.org/10.1111/j.1600-048X.2008.04592.x"]);
    const f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, JSON.stringify(f));
    // Esc: back to the map, the 3D view gone
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".pld"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.plungeView), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("a dive with real keys: cruise at 10 m/s, Space folds, the HUD follows, the result is recorded", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await open(page);
    await page.click('.pld [data-h="20"]');
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    assert.equal(await view(page, (v) => v.phase), "dive");
    // real time: after ~1.5 s the drone is ~15 m along, wings open, the gannet waiting
    await wait(1500);
    const s1 = await view(page, (v) => ({ t: v.run.t, x: v.run.x, phase: v.run.phase }));
    assert.ok(s1.t > 0.8 && s1.t < 3 && Math.abs(s1.x - 10 * s1.t) < 1e-9 && s1.phase === "cruise", JSON.stringify(s1));
    let hud = await text(page, ".pld-hud");
    assert.match(hud, /to the buoy/); assert.match(hud, /Wings ?open/); assert.match(hud, /Fold the wings/);
    assert.match(hud, /Speed ?10\.0 m\/s/);
    // the scene is drawn (not the empty background), and so is the gannet's window
    const colours = (x0, y0, w, hh) => page.$eval(".msr-stage canvas", (c, x0, y0, w, hh) => {
      const r = c.getBoundingClientRect(), k = c.width / r.width;
      const t = document.createElement("canvas"); t.width = 48; t.height = 30; const g = t.getContext("2d");
      g.drawImage(c, x0 * k, y0 * k, w * k, hh * k, 0, 0, 48, 30);
      const d = g.getImageData(0, 0, 48, 30).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return seen.size;
    }, x0, y0, w, hh);
    assert.ok(await colours(0, 0, 1280, 800) > 8, "the dive scene is drawn");
    const box = await page.$eval(".pld-inset", (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    assert.ok(await colours(...box) > 4, "the gannet's window is drawn");
    let f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, `dive: ${JSON.stringify(f)}`);
    // fold where the dive lands on the buoy
    await page.waitForFunction(() => { const r = window.__aerotherm.screens.plungeView.run; return r.x >= 70 - r.dives.mav.air.horizontal - 0.05; }, { polling: 5 });
    await page.keyboard.press("Space");
    const folded = await view(page, (v) => ({ phase: v.run.phase, foldX: v.run.foldX }));
    assert.equal(folded.phase, "dive");
    await page.keyboard.press("Space");   // a second press changes nothing
    assert.equal(await view(page, (v) => v.run.foldX), folded.foldX);
    await wait(700);
    hud = await text(page, ".pld-hud");
    assert.match(hud, /to the water/); assert.match(hud, /Wings ?folded/);
    assert.equal(await page.$eval(".pld-fold", (e) => e.classList.contains("done")), true);
    // under water: the gauges and the clock show the depth
    await page.waitForFunction(() => window.__aerotherm.screens.plungeView.run?.state().mav.stopped, { polling: 20, timeout: 20000 });
    await wait(200);
    const mav = aquamavDive(20);
    hud = await text(page, ".pld-hud");
    assert.ok(hud.includes(`${mav.depth.toFixed(2)} m`), hud);
    assert.match(hud, /the AquaMAV stopped/);
    // the results come by themselves, the run's own
    await page.waitForSelector(".pld .msr-res-head", { timeout: 30000 });
    const r = await view(page, (v) => v.result);
    assert.equal(r.missed, false);
    assert.ok(Math.abs(r.miss - (folded.foldX + mav.air.horizontal - 70)) < 1e-9 && Math.abs(r.miss) < 3, `miss ${r.miss}`);
    assert.equal(r.mav.depth, mav.depth);
    assert.equal(r.gan.depth, gannetDive(20).depth);
    assert.equal(r.starCount, 2, "on target, deep enough, but not from the lowest height");
    assert.match(await text(page, ".msr-res-head"), new RegExp(`Sample taken at ${mav.depth.toFixed(2)} m`));
    assert.equal(await page.$$eval(".msr-stars li.got", (l) => l.length), 2);
    // the ledger: each diver's four parts add up to its start (the First Law)
    for (const [k, d] of [[0, r.mav], [1, r.gan]]) {
      const parts = await page.$$eval(".pld-ledger", (ls, k) => [...ls[k].querySelectorAll("li b")].map((b) => parseFloat(b.textContent)), k);
      assert.equal(parts.length, 4);
      assert.ok(Math.abs(parts.reduce((a, b) => a + b, 0) - d.ledger.start) < 0.01 * d.ledger.start + 0.2, `ledger ${parts} vs ${d.ledger.start}`);
      assert.ok(Math.abs(d.residual) < 1e-6 * d.ledger.start, `residual ${d.residual}`);
    }
    // the table of heights: this model's depths, this run's column marked
    const table = await text(page, ".pld-heights");
    for (const hgt of [5, 10, 15, 20, 30, 45]) assert.ok(table.includes(aquamavDive(hgt).depth.toFixed(2)), `${hgt} m in ${table}`);
    assert.equal(await text(page, ".pld-heights th.on"), "20 m");
    assert.doesNotMatch(await text(page, ".pld"), /NaN|undefined|Infinity/);
    f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, `results: ${JSON.stringify(f)}`);
    // recorded: the stars, the miss as the tie-break, the height kept
    const saved = await page.evaluate(() => ({ best: window.__aerotherm.progress.best("plunge-dive"), plunge: window.__aerotherm.progress.load().plunge }));
    assert.equal(saved.best.stars, 2);
    assert.equal(saved.best.total, -Math.round(Math.abs(r.miss) * 100));
    assert.deepEqual(saved.plunge, { height: 20 });
    // the map: the pin has the two stars; reopened, the last height
    await page.click('.pld [data-a="map"]');
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".pld"), null, "the overlay and its 3D view are gone");
    assert.equal(await page.$$eval('#screen .rm-cpin[data-id="plunge-dive"] .rm-stars tspan.on', (t) => t.length), 2);
    await page.click('#screen .rm-challenge [data-a="plunge"]');
    await page.waitForSelector(".pld .dsel-card");
    assert.equal(await view(page, (v) => v.height), 20);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("three stars from 15 m; too low is one star; a fold that never comes is a miss, not recorded", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await open(page);
    // never folding: the drone flies past the buoy
    await view(page, (v) => { v.setHeight(15); v.start(); });
    await page.waitForSelector(".msr-stage canvas");
    let r = await view(page, (v) => v.finishNow(null));
    assert.equal(r.missed, true);
    assert.match(await text(page, ".msr-res-head"), /Missed: fold before the buoy/);
    assert.equal(await page.$$eval(".msr-stars li.got", (l) => l.length), 0);
    assert.equal(await page.$(".pld-res"), null, "no tables for a dive that never happened");
    assert.equal(await page.evaluate(() => window.__aerotherm.progress.best("plunge-dive")), null, "a miss is not recorded");
    // a fold 8 m early: off target, but deep enough: one star
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    r = await view(page, (v) => v.finishNow(8));
    assert.ok(!r.onTarget && r.sampled && Math.abs(r.miss + 8) < 0.05 && r.starCount === 1, JSON.stringify({ miss: r.miss, stars: r.starCount }));
    assert.match(await text(page, ".msr-res-head"), /8\.0 m short of the buoy/);
    // the perfect fold from 15 m, the lowest height that reaches the sample: all three
    await page.click('.pld [data-a="again"]');
    await page.waitForSelector(".msr-stage canvas");
    r = await view(page, (v) => v.finishNow(0));
    assert.ok(r.onTarget && r.sampled && r.starCount === 3, JSON.stringify({ miss: r.miss, stars: r.starCount }));
    assert.equal(await page.$eval(".msr-res-head h1", (e) => e.classList.contains("won")), true);
    assert.equal((await page.evaluate(() => window.__aerotherm.progress.best("plunge-dive"))).stars, 3);
    // from 5 m: on target but too shallow: one star, and the best stays three
    await page.click('.pld [data-a="height"]');
    await page.waitForSelector(".pld .dsel-card");
    await page.click('.pld [data-h="5"]');
    await page.click('.pld [data-a="dive"]');
    await page.waitForSelector(".msr-stage canvas");
    r = await view(page, (v) => v.finishNow(0));
    assert.ok(r.onTarget && !r.sampled && r.starCount === 1);
    assert.match(await text(page, ".msr-res-head"), new RegExp(`On target, but only ${aquamavDive(5).depth.toFixed(2)} m down`));
    assert.equal((await page.evaluate(() => window.__aerotherm.progress.best("plunge-dive"))).stars, 3);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("keys: R restarts the approach, Esc goes dive -> setup -> map, on a 240 Hz display too", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await page.evaluate(() => {
      const raf = window.requestAnimationFrame.bind(window); let t = performance.now();
      window.requestAnimationFrame = (cb) => raf(() => cb((t += 1000 / 240)));
    });
    await open(page);
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    await wait(900);
    const t1 = await view(page, (v) => v.run.t);
    assert.ok(t1 > 0.05, `the approach runs: ${t1}`);
    await page.keyboard.press("r");
    await wait(60);
    const t2 = await view(page, (v) => v.run.t);
    assert.ok(t2 < t1, `R restarted: ${t2} after ${t1}`);
    await wait(400);
    assert.ok(await view(page, (v) => v.run.t) > t2, "and it runs again");
    // Space folds; R during the fall restarts with the wings open
    await page.keyboard.press("Space");
    assert.equal(await view(page, (v) => v.run.phase), "dive");
    await page.keyboard.press("r");
    assert.equal(await view(page, (v) => v.run.phase), "cruise");
    // Esc: the setup, not the map; then the map
    await page.keyboard.press("Escape");
    await page.waitForSelector(".pld .dsel-card");
    assert.equal(await view(page, (v) => v.phase), "setup");
    assert.equal(await view(page, (v) => v.run), null);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".pld"), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

// The water level's drone select (src/ui/droneSelect.js), in Chrome:
//   - it opens before the build, three drones (each a real one, its paper linked), the picked one marked
//   - every number on the cards is the model's (sim/refit.js selectFacts)
//   - arrows pick, Enter builds that drone (no choice step in the build), Esc goes back to the map
//   - it fits 1280 x 800 with nothing overlapping or clipped; no console errors
//
//   npm run build && node --test test-browser/droneSelect.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const open = (page) => page.evaluate(() => { const a = window.__aerotherm; a.setCutscenes(false); a.screens.briefing(a.missionById("deep-dive")); });

describe("Choose your drone (the water level)", { skip: SKIP, timeout: 4 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("the cards show the model's numbers; arrows pick, Enter builds that drone, Esc goes back", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await open(page);
    await page.waitForSelector(".dsel");
    assert.equal(await page.$(".refit3d"), null, "the drone is chosen before the build");
    const cards = await page.$$eval(".dsel-card", (cs) => cs.map((c) => ({ d: c.dataset.d, on: c.classList.contains("on"), text: c.textContent.replace(/\s+/g, " ") })));
    // the same four drones as the Murre Sprint's; the water-prop drone locked here (it can't fly)
    assert.deepEqual(cards.map((c) => c.d), ["direct", "geared", "coaxial", "water"]);
    assert.equal(await page.$eval('.dsel-card[data-d="water"]', (c) => c.classList.contains("locked") && c.getAttribute("aria-disabled")), "true");
    assert.match(await page.$eval('.dsel-card[data-d="water"] .dsel-lock', (e) => e.textContent), /Can't fly here/);
    assert.match(cards[3].text, /can't lift off/);
    assert.match(cards[3].text, /1\/39/, "why: thrust goes as D^4, (15/6)^4 = 39");
    await page.click('.dsel-card[data-d="water"]');
    assert.notEqual(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "water", "the locked card can't be picked");
    // each drone's paper, linked
    assert.deepEqual(await page.$$eval(".dsel-card .dsel-paper", (ls) => ls.map((l) => l.href)), ["https://doi.org/10.1002/rob.21777", "https://arxiv.org/abs/2301.12344", "https://arxiv.org/abs/1507.01932"]);
    // a real drone that can't do this level: AquaMAV, locked (not a card, not pickable), its paper linked
    assert.equal(await page.$eval(".dsel-locked", (e) => e.getAttribute("aria-disabled")), "true");
    assert.equal(await page.$eval(".dsel-locked .dsel-paper", (l) => l.href), "https://doi.org/10.1098/rsfs.2016.0085");
    assert.match(await page.$eval(".dsel-locked", (e) => e.textContent), /can't swim: drag stops its 201 g within about 1 m/);
    await page.click(".dsel-locked");
    assert.ok(["direct", "geared", "coaxial"].includes(await page.evaluate(() => window.__aerotherm.screens.selectView.picked)), "clicking it picks nothing");
    assert.equal(cards.filter((c) => c.on).length, 1, "one drone picked");
    // the numbers on the cards are the model's
    const f = await page.evaluate(() => window.__aerotherm.screens.selectView.facts);
    for (const c of cards.filter((x) => x.d !== "water")) {
      const x = f.drives[c.d];
      // (the Naviator's motors never reach 80 °C hovering: they settle under it, at the temperature shown)
      const air = x.airLimitS === null ? `never · ${x.airEndC.toFixed(1)} °C` : `${Math.round(x.airLimitS)} s`;
      for (const s of [`${x.topSpeed.toFixed(2)} m/s`, `${Math.round(x.powerW)} W`, `${Math.round(x.motorHeatW)} W`, air, `${x.mass.toFixed(2)} kg`, `${x.currentA.toFixed(1)} A`]) {
        assert.ok(c.text.includes(s), `${c.d}: ${s} on the card`);
      }
    }
    const why = await page.$eval(".dsel-why", (e) => e.textContent.replace(/\s+/g, " "));
    assert.match(why, new RegExp(`${f.cool.ratio.toFixed(1)}×`));
    assert.match(why, new RegExp(`${f.hoverA.toFixed(1)} A`));
    // each stat's better value is marked on one card only
    const best = await page.$$eval(".dsel-stats", (ls) => ls.map((l) => [...l.children].map((li) => li.classList.contains("best"))));
    for (let i = 0; i < best[0].length; i++) assert.equal(best.reduce((n, b) => n + b[i], 0), 1, `stat ${i}: one better`);
    // keys: right picks the gearbox, Enter sets it up, and its setup builds it
    await page.evaluate(() => window.__aerotherm.screens.selectView.pick("direct"));
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "geared");
    assert.equal(await page.$eval('.dsel [data-a="build"]', (b) => b.textContent), "Set up the gearbox drone");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".dset");
    assert.equal(await page.$(".dsel-cards"), null);
    assert.equal(await page.$(".refit3d"), null, "the setup comes before the build");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".refit3d");
    assert.equal(await page.$(".dsel"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.drive), "geared");
    assert.equal(await page.$(".refit3d .rf-opt"), null, "no choice step in the build");
    // back from the build: its setup; "Back to drone type selection": the select, still on the gearbox; Esc there: the map
    await page.click('.refit3d [data-a="exit"]');
    await page.waitForSelector(".dset");
    assert.equal(await page.$eval('.dset [data-a="back"]', (b) => b.textContent.trim()), "Back to drone type selection");
    await page.click('.dset [data-a="back"]');
    await page.waitForSelector(".dsel-cards");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "geared");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".dsel canvas"), null, "its 3D views are gone");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the eight-rotor drone: picked, its lower rotors in the build, eight motors in the flight", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await open(page);
    await page.waitForSelector(".dsel");
    await page.evaluate(() => window.__aerotherm.screens.selectView.pick("geared"));
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "coaxial");
    assert.equal(await page.$eval('.dsel [data-a="build"]', (b) => b.textContent), "Set up the eight-rotor drone");
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "direct", "the arrows wrap");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".dset");
    await page.click('.dset [data-a="build"]');
    await page.waitForSelector(".refit3d");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.drive), "coaxial");
    const rv = (fn) => page.evaluate((f) => new Function("r", `return (${f})(r)`)(window.__aerotherm.screens.refitView), fn.toString());
    const idle = async () => { await page.waitForFunction(() => { const r = window.__aerotherm.screens.refitView; return r && !r.busy; }, { timeout: 10000 }); await new Promise((r) => setTimeout(r, 750)); };
    // (the parts before it placed by the helper; the lower rotors by hand, one dragged, the rest fit themselves)
    for (let i = 0; i < 20 && (await rv((r) => r.step)) !== "coax"; i++) { await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click()); await idle(); }
    assert.equal(await rv((r) => r.step), "coax");
    const a = await rv((r) => r.pileScreen(0)), b = await rv((r) => r.slotScreen("coax-a"));
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= 14; i++) { await page.mouse.move(a.x + ((b.x - a.x) * i) / 14, a.y + ((b.y - a.y) * i) / 14); await new Promise((r) => setTimeout(r, 16)); }
    await page.mouse.up(); await idle(); await new Promise((r) => setTimeout(r, 900));
    assert.equal((await rv((r) => r.look)).lowerRotors, 4);
    for (let i = 0; i < 20 && !(await rv((r) => r.sealed)); i++) { await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click()); await idle(); }
    // the sealed panel: the model's mass with eight branches, and its motors never at 80 °C hovering
    const tiles = await page.$eval(".refit3d .rf-panel .hg-tiles", (e) => e.textContent.replace(/\s+/g, " "));
    assert.match(tiles, /8\.10 kg/); assert.match(tiles, /never/);
    await page.click('.refit3d [data-a="go"]');
    await page.waitForFunction(() => ["intro", "howto", "play"].includes(window.__aerotherm.game.state), { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.setup.opts.drive), "coaxial");
    assert.deepEqual(await page.evaluate(() => [window.__aerotherm.scene.player.refit?.drive, window.__aerotherm.scene.player.rotors, window.__aerotherm.game.session.player.P.system.n_motors]), ["coaxial", 8, 8]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("it fits 1280 x 800: nothing clipped, overlapping or scrolled, the drones drawn", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await open(page);
    await page.waitForSelector(".dsel");
    await new Promise((r) => setTimeout(r, 800));
    const box = await page.evaluate(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const el = document.querySelector(".dsel");
      return { scroll: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth, head: r(".dsel-head h1"), a: r('.dsel-card[data-d="direct"]'), b: r('.dsel-card[data-d="geared"]'), c: r('.dsel-card[data-d="coaxial"]'), why: r(".dsel-why"), foot: r(".dsel-foot"), back: r(".dsel-back") };
    });
    assert.ok(box.scroll <= 0 && box.wide <= 0, JSON.stringify(box));
    const apart = (p, q) => p.r <= q.l || q.r <= p.l || p.b <= q.t || q.b <= p.t;
    for (const [p, q] of [["a", "b"], ["b", "c"], ["head", "a"], ["a", "why"], ["c", "why"], ["why", "foot"], ["back", "head"]]) assert.ok(apart(box[p], box[q]), `${p} overlaps ${q}`);
    assert.ok(box.foot.b <= 800);
    // the portraits are drawn: pixels that are not the empty background
    const drawn = await page.$$eval(".dsel-portrait canvas", (cs) => cs.map((c) => {
      const t = document.createElement("canvas"); t.width = 64; t.height = 32; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 64, 32);
      const d = g.getImageData(0, 0, 64, 32).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n;
    }));
    assert.ok(drawn.every((n) => n > 40), `drone pixels ${drawn}`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

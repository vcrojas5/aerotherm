// The water level's drone select (src/ui/droneSelect.js), in Chrome:
//   - it opens before the build, two drones, the picked one marked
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
    assert.deepEqual(cards.map((c) => c.d), ["direct", "geared"]);
    assert.equal(cards.filter((c) => c.on).length, 1, "one drone picked");
    // the numbers on the cards are the model's
    const f = await page.evaluate(() => window.__aerotherm.screens.selectView.facts);
    for (const c of cards) {
      const x = f.drives[c.d];
      for (const s of [`${x.topSpeed.toFixed(2)} m/s`, `${Math.round(x.powerW)} W`, `${Math.round(x.motorHeatW)} W`, `${Math.round(x.airLimitS)} s`, `${x.mass.toFixed(2)} kg`, `${x.currentA.toFixed(1)} A`]) {
        assert.ok(c.text.includes(s), `${c.d}: ${s} on the card`);
      }
    }
    const why = await page.$eval(".dsel-why", (e) => e.textContent.replace(/\s+/g, " "));
    assert.match(why, new RegExp(`${f.cool.ratio.toFixed(1)}×`));
    assert.match(why, new RegExp(`${f.hoverA.toFixed(1)} A`));
    // each stat's better value is marked on one card only
    const best = await page.$$eval(".dsel-stats", (ls) => ls.map((l) => [...l.children].map((li) => li.classList.contains("best"))));
    for (let i = 0; i < best[0].length; i++) assert.equal(best[0][i] + best[1][i], 1, `stat ${i}: one better`);
    // keys: right picks the gearbox, Enter builds it
    await page.evaluate(() => window.__aerotherm.screens.selectView.pick("direct"));
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "geared");
    assert.equal(await page.$eval('.dsel [data-a="build"]', (b) => b.textContent), "Build the gearbox drone");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".refit3d");
    assert.equal(await page.$(".dsel"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.drive), "geared");
    assert.equal(await page.$(".refit3d .rf-opt"), null, "no choice step in the build");
    // back from the build: the select, still on the gearbox; Esc there: the map
    await page.click('.refit3d [data-a="exit"]');
    await page.waitForSelector(".dsel");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "geared");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".dsel canvas"), null, "its 3D views are gone");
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
      return { scroll: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth, head: r(".dsel-head h1"), a: r('.dsel-card[data-d="direct"]'), b: r('.dsel-card[data-d="geared"]'), why: r(".dsel-why"), foot: r(".dsel-foot"), back: r(".dsel-back") };
    });
    assert.ok(box.scroll <= 0 && box.wide <= 0, JSON.stringify(box));
    const apart = (p, q) => p.r <= q.l || q.r <= p.l || p.b <= q.t || q.b <= p.t;
    for (const [p, q] of [["a", "b"], ["head", "a"], ["a", "why"], ["why", "foot"], ["back", "head"]]) assert.ok(apart(box[p], box[q]), `${p} overlaps ${q}`);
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

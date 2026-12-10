// The Murre Sprint challenge, in Chrome. It shares the water level's flow:
//   - its pin is on the delivery map, beside the missions; its card opens
//     the same drone select (src/ui/droneSelect.js, the race's deck: all
//     four drones, none locked, the murre shown), the same setup screen
//     (src/ui/droneSetup.js, plus the bird and the pace) and the same build
//     (src/ui/refit3d.js, or Skip build), then the race (src/ui/murreRace.js)
//   - the numbers are the model's (sim/murreRace.js setupSheet); the setup's
//     verdict is the race's own outcome, from a standing start
//   - a race runs in real time, the HUD follows it; finished, the results
//     are the race's own result, its stars are recorded on the pin
//   - Esc: race -> setup -> select -> map; the 3D views are gone; no console errors
//   - select, setup, race and results fit 1280 x 800, nothing scrolled
//
//   npm run build && node --test test-browser/murreSprint.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const toMap = (page) => page.evaluate(() => { const a = window.__aerotherm; a.toMenu(); a.screens.roadmap("murre-sprint"); });
// the challenge opens after the Atlantis delivery (a star there)
const unlocked = (page) => page.evaluate(() => { const a = window.__aerotherm; a.progress.record("deep-dive", { stars: [{ earned: true }], total: 1 }); a.toMenu(); a.screens.roadmap("murre-sprint"); });
const view = (page, fn) => page.evaluate(`(${fn})(window.__aerotherm.screens.sprintView)`);
const setupOf = (page) => page.evaluate(() => window.__aerotherm.screens.setupView.setup);
const set = (page, id, v) => page.evaluate(([i, x]) => window.__aerotherm.screens.setupView.set(i, x), [id, v]);
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " "));
// the results sheet: inside the window, its buttons on screen, nothing wider than it (it scrolls inside, as the flight levels' debrief)
const sheetFits = (page) => page.$eval(".msr-sheet", (e) => {
  const r = e.getBoundingClientRect(), a = e.querySelector(".actions").getBoundingClientRect(), d = e.querySelector(".results");
  return { out: Math.max(0, r.bottom - innerHeight, r.right - innerWidth, -r.top, -r.left), actions: a.bottom <= innerHeight && a.top >= r.top, wide: d.scrollWidth - d.clientWidth };
});
const fits = (page, sel) => page.evaluate((q) => {
  const el = document.querySelector(q);
  return { scroll: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth };
}, sel);
// the map's Begin -> the select, on this drone -> its setup
async function toSetup(page, type) {
  await page.click('#screen .rm-challenge [data-a="sprint"]');
  await page.waitForSelector(".dsel-cards");
  await page.evaluate((t) => window.__aerotherm.screens.selectView.pick(t), type);
  await page.click('.dsel [data-a="build"]');
  await page.waitForSelector(".dset");
}
// the setup -> the build -> Skip build -> the race
async function race(page) {
  await page.click('.dset [data-a="build"]');
  await page.waitForSelector(".refit3d");
  await page.click('.refit3d [data-a="skip"]');
  await page.waitForSelector(".msr-stage canvas");
}
const results = async (page) => {
  await view(page, (v) => v.finishNow());
  await page.waitForFunction(() => window.__aerotherm.screens.sprintView?.phase === "results", { timeout: 30000 });
};

describe("Murre Sprint (the challenge)", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("the pin opens the shared drone select; the race's four drones and their numbers; the setup's knobs change them", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await toMap(page);
    // a challenge pin of its own class (.rm-pin stays "a delivery level"), selected
    await page.waitForSelector('#screen .rm-cpin.sel[data-id="murre-sprint"]');
    assert.equal(await page.$('#screen .rm-pin[data-id="murre-sprint"]'), null);
    // locked until the Atlantis delivery has a star: no Begin, the reason shown
    assert.equal(await page.$eval("#screen .rm-cpin", (g) => g.classList.contains("locked")), true);
    assert.equal(await page.$('#screen .rm-challenge [data-a="sprint"]'), null);
    assert.match(await text(page, "#screen .rm-challenge"), /Atlantis first/);
    // the "Challenge" section tab is not this card's Begin
    await page.click('#screen .sec-tab[data-a="challenge"]');
    assert.equal(await page.$(".dsel"), null, "the section tab does not open the sprint");
    // a star on the deep dive opens it
    await page.evaluate(() => { const a = window.__aerotherm; a.progress.record("deep-dive", { stars: [{ earned: true }], total: 1 }); a.screens.roadmap("murre-sprint"); });
    assert.equal(await page.$eval("#screen .rm-cpin", (g) => g.classList.contains("locked")), false);
    await page.click('#screen .rm-pin[data-id="deep-dive"]');
    await page.click('#screen .rm-cpin[data-id="murre-sprint"]');
    await page.waitForSelector('#screen .rm-cpin.sel');
    const card = await text(page, "#screen .roadmap-sheet");
    assert.match(card, /Murre Sprint/);
    assert.match(card, /31\.25 s/);
    assert.match(card, /25\.0 kJ/);
    // Begin: the same select as Atlantis, the race's deck: four drones, none locked
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".dsel-cards");
    const cards = await page.$$eval(".dsel-card", (cs) => cs.map((c) => ({ d: c.dataset.d, locked: c.classList.contains("locked"), text: c.textContent.replace(/\s+/g, " ") })));
    assert.deepEqual(cards.map((c) => c.d), ["direct", "geared", "coaxial", "water"]);
    assert.ok(cards.every((c) => !c.locked));
    // each card's flat-out 50 m is the model's (test/murreRace.test.js holds the same)
    for (const [d, s] of [["direct", "59.94 s"], ["geared", "30.63 s"], ["coaxial", "53.80 s"], ["water", "25.20 s"]]) assert.ok(cards.find((c) => c.d === d).text.includes(s), `${d}: ${s}`);
    // the murre is shown (a picture of it, not a penguin) with the drag and power facts
    const why = await text(page, ".dsel-why");
    assert.match(why, /not a penguin/); assert.match(why, /131 N/); assert.match(why, /3\.9 N/); assert.match(why, /23×/);
    assert.ok(await page.$eval(".msr-birdtile img", (i) => i.naturalWidth > 0), "the murre drawn");
    let f = await fits(page, ".dsel");
    assert.ok(f.scroll <= 0 && f.wide <= 0, `select: ${JSON.stringify(f)}`);
    // the water-prop drone's setup: the same screen as Atlantis's, with the bird and the pace
    await page.evaluate(() => window.__aerotherm.screens.selectView.pick("water"));
    await page.click('.dsel [data-a="build"]');
    await page.waitForSelector(".dset");
    assert.match(await text(page, ".dset h1"), /Set up the water-prop drone/);
    assert.deepEqual(await page.$$eval(".dset-knob", (k) => k.map((x) => x.dataset.knob)), ["prop", "gear", "potting", "hull", "fans", "bird", "pace"]);
    let s = await setupOf(page);
    assert.deepEqual({ prop: s.prop, gear: s.gear }, { prop: 6, gear: null });
    let sheet = await text(page, ".dset-sheet");
    assert.match(sheet, /2\.17 m\/s/, "6 in direct: top 2.17 m/s");
    assert.match(sheet, /53 %/, "6 in props: 53 % prop efficiency");
    assert.match(sheet, /633 W · 23× the bird's/);
    assert.match(await text(page, ".dset-raceverdict"), /beats the bird over the 50 m: 25\.20 s against 31\.25 s/);
    // the gear knob: 6 in through 3:1
    await set(page, "gear", 3);
    assert.equal((await setupOf(page)).gear, 3);
    assert.doesNotMatch(await text(page, ".dset-sheet"), /2\.17 m\/s/, "the numbers follow the gear");
    await set(page, "gear", null);
    // the pace slider: the lowest pace, then flat out again
    const range = await page.$('.dset [data-a="pace"]');
    await range.evaluate((r) => { r.value = "0"; r.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal((await setupOf(page)).pace, 0.5);
    assert.match(await text(page, ".dset-raceverdict"), /0\.50 m\/s.*cannot catch/);
    await page.$eval('.dset [data-a="pace"]', (r) => { r.value = r.max; r.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal((await setupOf(page)).pace, null, "the last step is flat out");
    f = await fits(page, ".dset");
    assert.ok(f.scroll <= 0 && f.wide <= 0, `setup: ${JSON.stringify(f)}`);
    // Esc: the select, still on the water-prop drone; Esc again: the map, the 3D views gone
    await page.keyboard.press("Escape");
    await page.waitForSelector(".dsel-cards");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "water");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".dsel canvas"), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("a race: built (or skipped), the HUD follows it, the results are the race's, the stars are recorded", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await toSetup(page, "water");
    // the build: the race's own, ending in "Race the murre", her props on the tray
    await page.click('.dset [data-a="build"]');
    await page.waitForSelector(".refit3d");
    assert.match(await text(page, ".refit3d .hg-ask"), /6 in water props go on instead/);
    assert.equal(await text(page, '.refit3d [data-a="go"]'), "Race the murre");
    assert.doesNotMatch(await text(page, ".refit3d .hg-sheet"), /Hover/, "no hover numbers: this drone can't fly");
    await page.evaluate(() => window.__aerotherm.screens.refitView.refitForMe());
    await page.waitForFunction(() => window.__aerotherm.screens.refitView?.sealed, { timeout: 60000 });
    const sealed = await text(page, ".refit3d .rf-panel");
    assert.match(sealed, /Sealed for the race/); assert.match(sealed, /2\.17 m\/s/); assert.match(sealed, /53 %/); assert.match(sealed, /7\.08 kg/);
    await page.click('.refit3d [data-a="go"]');
    await page.waitForSelector(".msr-stage canvas");
    assert.equal(await view(page, (v) => v.phase), "race");
    assert.deepEqual(await view(page, (v) => ({ prop: v.setup.prop, gear: v.setup.gear, rotors: v.setup.rotors })), { prop: 6, gear: 1, rotors: 4 });
    // real time: the race clock runs, the HUD shows it
    await new Promise((r) => setTimeout(r, 1500));
    const t1 = await view(page, (v) => v.race.t);
    assert.ok(t1 > 0.5 && t1 < 3, `race time after 1.5 s: ${t1}`);
    const hud = await text(page, ".msr-hud");
    assert.match(hud, /Drone/); assert.match(hud, /Murre/); assert.match(hud, /kJ/);
    // the bird is named and shown close up
    assert.match(await text(page, ".msr-tag.bird"), /Thick-billed murre/);
    assert.match(await text(page, ".msr-birdcam"), /2\.46 wingbeats a second/);
    // the scene is drawn (not the empty background)
    const drawn = await page.$eval(".msr-stage canvas", (c) => {
      const t = document.createElement("canvas"); t.width = 64; t.height = 40; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 64, 40);
      const d = g.getImageData(0, 0, 64, 40).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return seen.size;
    });
    assert.ok(drawn > 8, `the race scene has ${drawn} colours`);
    // the live chart, as the flight HUD's: three tabs, G cycles them, each draws the race so far
    const chartInk = () => page.$eval(".msr-chart canvas", (c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n;
    });
    const pressed = () => page.$$eval(".msr-chart [data-c]", (bs) => bs.map((b) => b.getAttribute("aria-pressed")));
    assert.deepEqual(await page.$$eval(".msr-chart [data-c]", (bs) => bs.map((b) => b.textContent)), ["Temperatures", "Power & heat", "Speed"]);
    assert.deepEqual(await pressed(), ["true", "false", "false"]);
    assert.match(await text(page, ".msr-chart .k"), /Motor \d+\.\d °C/);
    assert.ok(await chartInk() > 500, "the temperature chart is drawn");
    await page.keyboard.press("g");
    assert.deepEqual(await pressed(), ["false", "true", "false"]);
    assert.match(await text(page, ".msr-chart .k"), /Battery \d+ W · heat made \d+ W/);
    await page.click('.msr-chart [data-c="2"]');
    assert.deepEqual(await pressed(), ["false", "false", "true"]);
    assert.match(await text(page, ".msr-chart .k"), /murre 1\.60 m\/s/);
    assert.ok(await chartInk() > 500, "the speed chart is drawn");
    await page.click('.msr-chart [data-c="0"]');
    // Z: six times faster, as the Atlantis dive; the tag says so
    await page.keyboard.press("z");
    await new Promise((r) => setTimeout(r, 1000));
    const t2 = await view(page, (v) => v.race.t);
    assert.ok(t2 - t1 > 4, `x6: ${t2 - t1} s of race in ~1 s`);
    assert.match(await text(page, ".msr-ff"), /×6 faster than real/);
    // finish it: the results are the race's own result
    await results(page);
    const r = await view(page, (v) => v.result);
    assert.ok(r.finished && Math.abs(r.time - 25.20) < 0.01, `6 in direct: ${r.time} s`);
    const head = await text(page, ".msr-res-head");
    assert.match(head, new RegExp(`beat the cruising murre by ${(31.25 - r.time).toFixed(2)} s`));
    assert.match(head, /only beats the bird by burning 23× its power: 633 W .* 27 W/);
    assert.match(await text(page, ".msr-whylist"), /Loon Copter 0\.5 m\/s/);
    const table = await text(page, ".msr-table");
    for (const t of ["31.25 s", "59.94 s", "30.63 s", "25.20 s", "53.80 s"]) assert.ok(table.includes(t), `${t} in the table`);
    // the flight levels' parts: the drone card (its setup, the diagram), the temperature chart, the tiles
    const card = await text(page, ".msr-sheet .res-drone");
    for (const t of ["Water props, direct", "4 × 6 in", "Sealed, filled potting", "Flat out, 2.17 m/s", "7.08 kg", "33 °C, 2 m down", "Closest call"]) assert.ok(card.includes(t), `${t} in the drone card: ${card}`);
    assert.ok(await page.$(".msr-sheet .res-drone .dd-svg"), "the drone diagram");
    const ink = (sel) => page.$eval(sel, (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
    assert.ok(await ink(".msr-temp-chart") > 2000, "the temperature chart is drawn");
    assert.match(await text(page, ".msr-sheet .dive-sum"), /2\.15\s*m\/s\s*Top speed.*72\s*A\s*Peak from the pack.*53\s*%\s*Prop efficiency/);
    // every drone compared on a chart: three views, each drawn
    for (const i of [0, 1, 2]) {
      await page.click(`.msr-sheet [data-cmp="${i}"]`);
      assert.equal(await page.$eval(`.msr-sheet [data-cmp="${i}"]`, (b) => b.getAttribute("aria-pressed")), "true");
      assert.ok(await ink(".msr-cmp-chart") > 2000, `compare chart ${i} drawn`);
    }
    await page.click('.msr-sheet [data-cmp="0"]');
    // the race's data, as the flight levels' CSV
    const csv = await page.evaluate(async () => {
      let url = null; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { url = b; return orig.call(URL, b); };
      document.querySelector('.msr-sheet [data-a="csv"]').click(); URL.createObjectURL = orig; return url ? await url.text() : null;
    });
    const rows = csv.trim().split("\n");
    assert.match(rows[1], /^time_s,distance_m,murre_m,speed_m_s/);
    const last = rows[rows.length - 1].split(",").map(Number);
    assert.ok(last[1] > 49.9 && last[1] <= 50 && Math.abs(last[13] - r.energy) < 1, `last row ${rows[rows.length - 1]}`);
    // the energy ledger adds up to the battery energy
    const parts = await page.$$eval(".msr-teach .tb-row b", (bs) => bs.map((b) => parseFloat(b.textContent)));
    assert.ok(Math.abs(parts.reduce((a, b) => a + b, 0) - r.energy / 1000) < 0.06 * parts.length, `ledger ${parts} vs ${r.energy}`);
    // two stars (beat the murre, not on 25 kJ), recorded, the setup kept
    assert.equal(await page.$$eval(".msr-sheet .star-list li.earned", (l) => l.length), 2);
    const saved = await page.evaluate(() => ({ best: window.__aerotherm.progress.best("murre-sprint"), sprint: window.__aerotherm.progress.load().sprint }));
    assert.equal(saved.best.stars, 2);
    assert.equal(saved.best.total, -Math.round(r.energy));
    assert.deepEqual({ prop: saved.sprint.prop, gear: saved.sprint.gear }, { prop: 6, gear: 1 });
    const f = await sheetFits(page);
    assert.ok(f.out <= 0 && f.actions && f.wide <= 0, `results: ${JSON.stringify(f)}`);
    // Retune: the same setup screen, on the same drone
    await page.click('.msr [data-a="retune"]');
    await page.waitForSelector(".dset");
    assert.deepEqual(await setupOf(page).then((x) => [x.type, x.prop]), ["water", 6]);
    // Esc during a race: back to the setup, not the map
    await race(page);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".dset");
    assert.equal(await page.$(".msr"), null, "the race is gone");
    // the map: reopened, the last drone and setup
    await page.keyboard.press("Escape");
    await page.waitForSelector(".dsel-cards");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".dsel-cards");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), "water");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("her own props lose: the murre wins, one star; the eight rotors race too", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await toSetup(page, "direct");
    assert.match(await text(page, ".dset-raceverdict"), /Flat out, 0\.89 m\/s: it cannot catch the murre/);
    assert.equal(await page.$eval(".dset-raceverdict", (e) => e.classList.contains("warn")), true);
    await race(page);
    await results(page);
    const r = await view(page, (v) => v.result);
    assert.ok(r.finished && !r.beatMurre && Math.abs(r.time - 59.94) < 0.01, `her props: ${r.time} s`);
    assert.match(await text(page, ".msr-res-head"), new RegExp(`murre wins by ${(r.time - 31.25).toFixed(2)} s`));
    assert.equal(await page.$eval(".msr-res-head h2", (e) => e.classList.contains("won")), false);
    assert.equal(await page.$$eval(".msr-sheet .star-list li.earned", (l) => l.length), 1);
    assert.doesNotMatch(await text(page, ".msr-whylist"), /NaN|undefined|Infinity/);
    assert.equal((await page.evaluate(() => window.__aerotherm.progress.best("murre-sprint"))).stars, 1);
    // the eight-rotor drone: 8 rotors in the race, 53.80 s
    await page.keyboard.press("Escape"); await page.waitForSelector(".dset");
    await page.keyboard.press("Escape"); await page.waitForSelector(".dsel-cards");
    await page.evaluate(() => window.__aerotherm.screens.selectView.pick("coaxial"));
    await page.click('.dsel [data-a="build"]'); await page.waitForSelector(".dset");
    await race(page);
    assert.equal(await view(page, (v) => v.setup.rotors), 8);
    await results(page);
    const r8 = await view(page, (v) => v.result);
    assert.ok(r8.finished && Math.abs(r8.time - 53.80) < 0.01, `eight rotors: ${r8.time} s`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  // ---------------------------------------------------------------- the bugs players hit (all with real keys and clicks)
  // A display faster than the race's 120 Hz step (here 240 Hz, the rAF clock
  // advanced 4.17 ms a frame): the first frame of a race comes before its
  // first step. That frame used to throw (the state had no rotor axis yet)
  // and the throw stopped the frame loop: "Race again" froze, R did nothing.
  test("on a 240 Hz display: start, Race again and R all run; Z is x6; F is left to full screen", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await page.evaluate(() => {
      const raf = window.requestAnimationFrame.bind(window); let t = performance.now();
      window.requestAnimationFrame = (cb) => raf(() => cb((t += 1000 / 240)));
    });
    await unlocked(page);
    await toSetup(page, "geared");
    const clock = () => view(page, (v) => v.race?.t ?? null);
    const runs = async (what) => {
      const a = await clock(); await new Promise((r) => setTimeout(r, 600)); const b = await clock();
      assert.ok(b > a + 0.05, `${what}: the race clock ${a} -> ${b}`);
    };
    await race(page);
    await runs("first race");
    // R restarts: back near 0, and running
    await new Promise((r) => setTimeout(r, 400));
    const before = await clock();
    await page.keyboard.press("r");
    assert.ok((await clock()) < before, "R put the clock back");
    await runs("after R");
    // F is not fast-forward here (it is the game's full screen key)
    const tF = await clock();
    await page.keyboard.press("f");
    await new Promise((r) => setTimeout(r, 500));
    const dF = (await clock()) - tF;
    assert.ok(dF < 1.0, `F did not speed the race up (${dF} s in 0.5 s)`);
    if (await page.evaluate(() => !!document.fullscreenElement)) await page.evaluate(() => document.exitFullscreen());
    await runs("after F");
    // Z twice: x6, then real speed
    await page.keyboard.press("z");
    assert.match(await text(page, ".msr-ff"), /×6/);
    await page.keyboard.press("z");
    await new Promise((r) => setTimeout(r, 100));
    assert.match(await text(page, ".msr-ff"), /Real speed/);
    // to the results, then Race again: it runs and draws
    await results(page);
    await page.click('.msr [data-a="again"]');
    await page.waitForSelector(".msr-stage canvas");
    await runs("race again");
    const frames = await page.$eval(".msr-stage canvas", async (c) => {
      const shot = () => { const t = document.createElement("canvas"); t.width = 48; t.height = 30; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 48, 30); return [...g.getImageData(0, 0, 48, 30).data].join(","); };
      const a = shot(); await new Promise((r) => setTimeout(r, 500)); return [a, shot()];
    });
    assert.notEqual(frames[0], frames[1], "the race again picture moves");
    // and Enter on the results is Race again too
    await results(page);
    await page.keyboard.press("Enter");
    await runs("Enter on the results");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  // The setup's verdict is the race's outcome. A player picked 15 in props
  // through 8:1 against the sprinting murre: top speed 2.20 m/s against the
  // bird's 2.18, so the setup said, in green, "It is faster than the bird";
  // from a standing start the bird then won by 1.90 s.
  test("a top speed just over the bird's does not win: the setup says what the race then shows", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    for (const [type, prop, gear, said] of [["geared", 15, 8, /2\.20 m\/s is faster than the bird's 2\.18 m\/s, but the drone starts from rest and the bird at speed: it finishes 1\.90 s behind the bird's 22\.94 s/],
      ["water", 12, 5, /finishes 1\.3\d s behind the bird's 22\.94 s/], ["water", 8, 3, /beats the bird over the 50 m: 21\.73 s against 22\.94 s/]]) {
      await page.evaluate(() => { const a = window.__aerotherm; a.toMenu(); a.screens.roadmap("murre-sprint"); });
      await toSetup(page, type);
      await set(page, "bird", "sprint");
      if (type === "water") await set(page, "prop", prop);
      await set(page, "gear", gear);
      const verdict = await text(page, ".dset-raceverdict");
      assert.match(verdict, said, `${prop} in, ${gear}:1: ${verdict}`);
      const loses = /behind/.test(verdict);
      assert.equal(await page.$eval(".dset-raceverdict", (e) => e.classList.contains("warn")), loses, "a losing setup is not green");
      // race it: the results' headline is the same outcome, to the same hundredth
      await race(page);
      await results(page);
      const r = await view(page, (v) => v.result);
      const head = await text(page, ".msr-res-head");
      const secs = Math.abs(r.time - 50 / 2.18).toFixed(2);
      assert.match(head, loses ? new RegExp(`murre wins by ${secs.replace(".", "\\.")} s`) : new RegExp(`beat the sprinting murre by ${secs.replace(".", "\\.")} s`));
      assert.ok(verdict.includes(loses ? `finishes ${secs} s behind` : `${r.time.toFixed(2)} s against 22.94 s`), `${verdict} vs ${r.time}`);
      await page.click('.msr [data-a="retune"]');
      await page.waitForSelector(".dset");
    }
    // against the cruising bird too: the gearbox paced at 1.65 m/s is faster than 1.6 m/s and still loses
    await page.evaluate(() => { const a = window.__aerotherm; a.toMenu(); a.screens.roadmap("murre-sprint"); });
    await toSetup(page, "geared");
    await set(page, "bird", "cruise");
    await set(page, "gear", 5);
    await set(page, "pace", 1.65);
    assert.match(await text(page, ".dset-raceverdict"), /1\.65 m\/s is faster than the bird's 1\.6 m\/s, but .* behind/);
    const f = await fits(page, ".dset");
    assert.ok(f.scroll <= 0 && f.wide <= 0, JSON.stringify(f));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the sprinting murre: 2.18 m/s; the bird wins against the 6 in props, the power headline says the drone cannot reach it", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await toSetup(page, "water");
    await set(page, "bird", "sprint");
    assert.equal(await page.$eval('.dset [data-knob="bird"] button[data-v="sprint"]', (b) => b.getAttribute("aria-checked")), "true");
    assert.match(await text(page, '.dset [data-knob="bird"]'), /2\.18 m\/s/);
    assert.match(await text(page, ".dset-raceverdict"), /cannot catch the murre \(2\.18 m\/s\)/);
    await race(page);
    assert.match(await text(page, ".msr-lanes"), /Murre · sprint/);
    await results(page);
    const head = await text(page, ".msr-res-head");
    assert.match(head, /murre wins by 2\.26 s/);
    assert.match(head, /cannot even reach the bird's 2\.18 m\/s/);
    assert.match(head, /estimated/);
    assert.match(await text(page, ".msr-table"), /22\.94 s/);
    // the stars are still the cruising murre's (the drone's time beats 31.25 s)
    assert.equal(await page.$$eval(".msr-sheet .star-list li.earned", (l) => l.length), 2);
    const f = await sheetFits(page);
    assert.ok(f.out <= 0 && f.actions && f.wide <= 0, JSON.stringify(f));
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

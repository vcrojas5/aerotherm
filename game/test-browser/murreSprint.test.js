// The Murre Sprint challenge (src/ui/murreRace.js), in Chrome:
//   - its pin is on the delivery map, beside the missions; its card opens it
//   - the setup's numbers are the model's (sim/murreRace.js setupSheet), and
//     the knobs (entrants, props, gear, pace) change them
//   - a race runs in real time, the HUD follows it; finished, the results
//     are the race's own result, its stars are recorded on the pin
//   - Esc: race -> setup -> map; the 3D view is gone; no console errors
//   - setup, race and results fit 1280 x 800, nothing scrolled
//
//   npm run build && node --test test-browser/murreSprint.test.js

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const toMap = (page) => page.evaluate(() => { const a = window.__aerotherm; a.toMenu(); a.screens.roadmap("murre-sprint"); });
// the challenge opens after the Atlantis delivery (a star there)
const unlocked = (page) => page.evaluate(() => { const a = window.__aerotherm; a.progress.record("deep-dive", { stars: [{ earned: true }], total: 1 }); a.toMenu(); a.screens.roadmap("murre-sprint"); });
const view = (page, fn) => page.evaluate(`(${fn})(window.__aerotherm.screens.sprintView)`);
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " "));
const fits = (page) => page.evaluate(() => {
  const el = document.querySelector(".msr");
  return { scroll: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth };
});

describe("Murre Sprint (the challenge)", { skip: SKIP, timeout: 5 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("the pin opens the challenge; the setup is the model's and its knobs change it", async () => {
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
    assert.equal(await page.$(".msr"), null, "the section tab does not open the sprint");
    // a star on the deep dive opens it
    await page.evaluate(() => { const a = window.__aerotherm; a.progress.record("deep-dive", { stars: [{ earned: true }], total: 1 }); a.screens.roadmap("murre-sprint"); });
    assert.equal(await page.$eval("#screen .rm-cpin", (g) => g.classList.contains("locked")), false);
    // clicking a delivery pin then the challenge pin selects it again
    await page.click('#screen .rm-pin[data-id="deep-dive"]');
    await page.click('#screen .rm-cpin[data-id="murre-sprint"]');
    await page.waitForSelector('#screen .rm-cpin.sel');
    const card = await text(page, "#screen .roadmap-sheet");
    assert.match(card, /Murre Sprint/);
    assert.match(card, /31\.25 s/);
    assert.match(card, /25\.0 kJ/);
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    // the default setup is the Atlantis dive's gearbox drone (none raced yet)
    const s0 = await view(page, (v) => v.setup);
    assert.deepEqual({ prop: s0.prop, gear: s0.gear, pace: s0.pace }, { prop: 15, gear: 5, pace: null });
    assert.equal(await page.$eval('.msr [data-entrant="gearbox"]', (b) => b.classList.contains("on")), true);
    // pick the water props: the chips, the props and the gear follow
    await page.click('.msr [data-entrant="water-props"]');
    let s = await view(page, (v) => v.setup);
    assert.deepEqual({ prop: s.prop, gear: s.gear }, { prop: 6, gear: 1 });
    assert.equal(await page.$eval('.msr [data-prop="6"]', (b) => b.getAttribute("aria-checked")), "true");
    let stats = await text(page, ".msr-stats");
    assert.match(stats, /2\.17 m\/s/, "6 in direct: top 2.17 m/s");
    assert.match(stats, /53 %/, "6 in props: 53 % prop efficiency");
    assert.match(await text(page, ".msr-verdict"), /beats the bird over the 50 m: 25\.20 s against 31\.25 s/);
    // her props, direct: cannot catch it
    await page.click('.msr [data-prop="15"]');
    s = await view(page, (v) => v.setup);
    assert.deepEqual({ prop: s.prop, gear: s.gear }, { prop: 15, gear: 1 });
    assert.match(await text(page, ".msr-stats"), /0\.89 m\/s/);
    assert.doesNotMatch(await text(page, ".msr-verdict"), /can catch/);
    // the gear knob: 15 in through 5:1 is the Atlantis gearbox entrant
    await page.click('.msr [data-gear="5"]');
    assert.equal(await page.$eval('.msr [data-entrant="gearbox"]', (b) => b.classList.contains("on")), true);
    assert.match(await text(page, ".msr-stats"), /1\.76 m\/s/);
    // the pace slider: the lowest pace, then flat out again
    const range = await page.$('.msr [data-a="pace"]');
    await range.evaluate((r) => { r.value = "0"; r.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal((await view(page, (v) => v.setup)).pace, 0.5);
    assert.match(await text(page, ".msr-verdict"), /0\.50 m\/s.*cannot catch/);
    await page.$eval('.msr [data-a="pace"]', (r) => { r.value = r.max; r.dispatchEvent(new Event("input", { bubbles: true })); });
    assert.equal((await view(page, (v) => v.setup)).pace, null, "the last step is flat out");
    // the why: the drone's drag at 1.6 m/s against the murre's bound
    assert.match(await text(page, ".msr-why"), /131 N/);
    assert.match(await text(page, ".msr-why"), /3\.9 N/);
    // it fits
    const f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, JSON.stringify(f));
    // Esc: back to the map, the 3D view gone
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".msr"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.sprintView), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("a race: the HUD follows it, the results are the race's, the stars are recorded", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    await view(page, (v) => v.configure({ prop: 6, gear: 1, pace: null }));
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    assert.equal(await view(page, (v) => v.phase), "race");
    // real time: the race clock runs, the HUD shows it
    await new Promise((r) => setTimeout(r, 1500));
    const t1 = await view(page, (v) => v.race.t);
    assert.ok(t1 > 0.5 && t1 < 3, `race time after 1.5 s: ${t1}`);
    const hud = await text(page, ".msr-hud");
    assert.match(hud, /Drone/); assert.match(hud, /Murre/); assert.match(hud, /kJ/);
    // the scene is drawn (not the empty background)
    const drawn = await page.$eval(".msr-stage canvas", (c) => {
      const t = document.createElement("canvas"); t.width = 64; t.height = 40; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 64, 40);
      const d = g.getImageData(0, 0, 64, 40).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return seen.size;
    });
    assert.ok(drawn > 8, `the race scene has ${drawn} colours`);
    // Z: six times faster, as the Atlantis dive; the tag says so
    await page.keyboard.press("z");
    await new Promise((r) => setTimeout(r, 1000));
    const t2 = await view(page, (v) => v.race.t);
    assert.ok(t2 - t1 > 4, `x6: ${t2 - t1} s of race in ~1 s`);
    assert.match(await text(page, ".msr-ff"), /×6 faster than real/);
    // finish it: the results are the race's own result
    await view(page, (v) => v.finishNow());
    await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
    const r = await view(page, (v) => v.result);
    assert.ok(r.finished && Math.abs(r.time - 25.20) < 0.01, `6 in direct: ${r.time} s`);
    const head = await text(page, ".msr-res-head");
    assert.match(head, new RegExp(`beat the cruising murre by ${(31.25 - r.time).toFixed(2)} s`));
    // the headline is the power: it only beats the bird by burning 23x the bird's 27 W
    assert.match(head, /only beats the bird by burning 23× its power: 633 W .* 27 W/);
    assert.match(await text(page, ".msr-why3"), /Loon Copter 0\.5 m\/s/);
    assert.match(head, new RegExp(`${(r.energy / 1000).toFixed(1)} kJ`));
    const table = await text(page, ".msr-table");
    for (const s of ["31.25 s", "59.94 s", "30.63 s", "25.20 s"]) assert.ok(table.includes(s), `${s} in the table`);
    // the energy ledger adds up to the battery energy
    const parts = await page.$$eval(".msr-ledger li b", (bs) => bs.map((b) => parseFloat(b.textContent)));
    assert.ok(Math.abs(parts.reduce((a, b) => a + b, 0) - r.energy / 1000) < 0.06 * parts.length, `ledger ${parts} vs ${r.energy}`);
    // two stars (beat the murre, not on 25 kJ), recorded, the setup kept
    assert.equal(await page.$$eval(".msr-stars li.got", (l) => l.length), 2);
    const saved = await page.evaluate(() => ({ best: window.__aerotherm.progress.best("murre-sprint"), sprint: window.__aerotherm.progress.load().sprint }));
    assert.equal(saved.best.stars, 2);
    assert.equal(saved.best.total, -Math.round(r.energy));
    assert.deepEqual({ prop: saved.sprint.prop, gear: saved.sprint.gear }, { prop: 6, gear: 1 });
    let f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, `results: ${JSON.stringify(f)}`);
    // Retune: the setup again, on the same drone
    await page.click('.msr [data-a="retune"]');
    await page.waitForSelector(".msr .dsel-card");
    assert.equal((await view(page, (v) => v.setup)).prop, 6);
    // Esc during a race: back to the setup, not the map
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".msr .dsel-card");
    assert.equal(await view(page, (v) => v.phase), "setup");
    // the map: the pin shows the two stars; reopened, the last setup
    await page.click('.msr [data-a="exit"]');
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".msr canvas"), null, "the 3D view is gone");
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    assert.deepEqual(await view(page, (v) => ({ prop: v.setup.prop, gear: v.setup.gear })), { prop: 6, gear: 1 });
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("her own props lose: the murre wins, one star, the gearbox and water props shown beating it", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    await page.click('.msr [data-entrant="her"]');
    await view(page, (v) => v.start());
    await page.waitForSelector(".msr-stage canvas");
    await view(page, (v) => v.finishNow());
    await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
    const r = await view(page, (v) => v.result);
    assert.ok(r.finished && !r.beatMurre && Math.abs(r.time - 59.94) < 0.01, `her props: ${r.time} s`);
    assert.match(await text(page, ".msr-res-head"), new RegExp(`murre wins by ${(r.time - 31.25).toFixed(2)} s`));
    assert.equal(await page.$eval(".msr-res-head h1", (e) => e.classList.contains("won")), false);
    assert.equal(await page.$$eval(".msr-stars li.got", (l) => l.length), 1);
    // the winners' times are green, hers is not
    const ok = await page.$$eval(".msr-table tbody tr", (rs) => rs.map((tr) => tr.querySelector("td").classList.contains("ok")));
    assert.deepEqual(ok, [false, false, false, true, true], "murre, you, same props, gearbox, water props");
    // her props cannot swim 1.6 m/s: the why cards use her top speed, no NaN
    const why = await text(page, ".msr-why3");
    assert.doesNotMatch(why, /NaN|undefined|Infinity/);
    assert.equal((await page.evaluate(() => window.__aerotherm.progress.best("murre-sprint"))).stars, 1);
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
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    const clock = () => view(page, (v) => v.race?.t ?? null);
    const runs = async (what) => {
      const a = await clock(); await new Promise((r) => setTimeout(r, 600)); const b = await clock();
      assert.ok(b > a + 0.05, `${what}: the race clock ${a} -> ${b}`);
    };
    await page.click('.msr [data-a="race"]');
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
    await view(page, (v) => v.finishNow());
    await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
    await page.click('.msr [data-a="again"]');
    await page.waitForSelector(".msr-stage canvas");
    await runs("race again");
    const frames = await page.$eval(".msr-stage canvas", async (c) => {
      const shot = () => { const t = document.createElement("canvas"); t.width = 48; t.height = 30; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 48, 30); return [...g.getImageData(0, 0, 48, 30).data].join(","); };
      const a = shot(); await new Promise((r) => setTimeout(r, 500)); return [a, shot()];
    });
    assert.notEqual(frames[0], frames[1], "the race again picture moves");
    // and Enter on the results is Race again too
    await view(page, (v) => v.finishNow());
    await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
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
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    await page.click('.msr [data-bird="sprint"]');
    for (const [prop, gear, said] of [[15, 8, /2\.20 m\/s is faster than the bird's 2\.18 m\/s, but the drone starts from rest and the bird at speed: it finishes 1\.90 s behind the bird's 22\.94 s/],
      [12, 5, /finishes 1\.3\d s behind the bird's 22\.94 s/], [8, 3, /beats the bird over the 50 m: 21\.73 s against 22\.94 s/]]) {
      await page.click(`.msr [data-prop="${prop}"]`);
      await page.click(`.msr [data-gear="${gear}"]`);
      const verdict = await text(page, ".msr-verdict");
      assert.match(verdict, said, `${prop} in, ${gear}:1: ${verdict}`);
      assert.doesNotMatch(verdict, /It is faster than the bird/);
      const loses = /behind/.test(verdict);
      assert.equal(await page.$eval(".msr-verdict", (e) => e.classList.contains("warn")), loses, "a losing setup is not green");
      // race it: the results' headline is the same outcome, to the same hundredth
      await page.keyboard.press("Enter");
      await page.waitForSelector(".msr-stage canvas");
      await view(page, (v) => v.finishNow());
      await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
      const r = await view(page, (v) => v.result);
      const head = await text(page, ".msr-res-head");
      const secs = Math.abs(r.time - 50 / 2.18).toFixed(2);
      assert.match(head, loses ? new RegExp(`murre wins by ${secs.replace(".", "\\.")} s`) : new RegExp(`beat the sprinting murre by ${secs.replace(".", "\\.")} s`));
      assert.ok(verdict.includes(loses ? `finishes ${secs} s behind` : `${r.time.toFixed(2)} s against 22.94 s`), `${verdict} vs ${r.time}`);
      await page.click('.msr [data-a="retune"]');
      await page.waitForSelector(".msr .dsel-card");
    }
    // against the cruising bird too: the gearbox paced at 1.65 m/s is faster than 1.6 m/s and still loses
    await page.click('.msr [data-bird="cruise"]');
    await view(page, (v) => v.configure({ prop: 15, gear: 5, pace: 1.65 }));
    const paced = await text(page, ".msr-verdict");
    assert.match(paced, /1\.65 m\/s is faster than the bird's 1\.6 m\/s, but .* behind/);
    const f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, JSON.stringify(f));
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the sprinting murre: 2.18 m/s; the bird wins against the 6 in props, the power headline says the drone cannot reach it", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: {} });
    await unlocked(page);
    await page.click('#screen .rm-challenge [data-a="sprint"]');
    await page.waitForSelector(".msr .dsel-card");
    await page.click('.msr [data-entrant="water-props"]');
    await page.click('.msr [data-bird="sprint"]');
    assert.equal(await page.$eval('.msr [data-bird="sprint"]', (b) => b.getAttribute("aria-checked")), "true");
    assert.match(await text(page, ".dsel-head"), /2\.18 m\/s \(sprint: common guillemot, captive\)/);
    assert.match(await text(page, ".msr-verdict"), /cannot catch the murre \(2\.18 m\/s\)/);
    // the knob is kept when an entrant is picked
    await page.click('.msr [data-entrant="gearbox"]');
    assert.equal((await view(page, (v) => v.setup)).bird, "sprint");
    await page.click('.msr [data-entrant="water-props"]');
    await page.keyboard.press("Enter");
    await page.waitForSelector(".msr-stage canvas");
    assert.match(await text(page, ".msr-lanes"), /Murre · sprint/);
    await view(page, (v) => v.finishNow());
    await page.waitForFunction(() => window.__aerotherm.screens.sprintView.phase === "results", { timeout: 30000 });
    const head = await text(page, ".msr-res-head");
    assert.match(head, /murre wins by 2\.26 s/);
    assert.match(head, /cannot even reach the bird's 2\.18 m\/s/);
    assert.match(head, /estimated/);
    assert.match(await text(page, ".msr-table"), /22\.94 s/);
    // the stars are still the cruising murre's (the drone's time beats 31.25 s)
    assert.equal(await page.$$eval(".msr-stars li.got", (l) => l.length), 2);
    const f = await fits(page);
    assert.ok(f.scroll <= 0 && f.wide <= 0, JSON.stringify(f));
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

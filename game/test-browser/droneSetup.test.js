// Set up your drone (src/ui/droneSetup.js) in real Chrome: the water
// level's screen between the drone select and the build. Its choices
// (water gear, potting, hull, fans), the model's bars and lines for the
// chosen setup, the test flight, "Back to drone type selection", and
// that the flight really flies the setup that was chosen.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const open = (page) => page.evaluate(() => { const a = window.__aerotherm; a.setCutscenes(false); a.screens.briefing(a.missionById("deep-dive")); });
const toSetup = async (page, drive) => {
  await open(page);
  await page.waitForSelector(".dsel-cards");
  await page.evaluate((d) => window.__aerotherm.screens.selectView.pick(d), drive);
  await page.click('.dsel [data-a="build"]');
  await page.waitForSelector(".dset");
};
// the screen as a player reads it (non-breaking spaces as spaces)
const read = (page) => page.evaluate(() => {
  const t = (e) => e.textContent.replace(/ /g, " ").replace(/\s+/g, " ").trim();
  const root = document.querySelector(".dset");
  return {
    title: t(root.querySelector("h1")),
    knobs: [...root.querySelectorAll(".dset-knob")].map((k) => ({ id: k.dataset.knob, label: t(k.querySelector("span")), options: [...k.querySelectorAll("button")].map((b) => t(b)), on: t(k.querySelector('button[aria-checked="true"]')), line: t(k.querySelector("p")) })),
    rows: Object.fromEntries([...root.querySelectorAll(".dsel-stats li")].map((li) => [li.dataset.k, { label: t(li.querySelector(".dsel-l")), v: t(li.querySelector("b")), bad: li.classList.contains("bad"), w: parseFloat(li.querySelector("em").style.width) }])),
    verdict: { text: t(root.querySelector(".msr-verdict")), warn: root.querySelector(".msr-verdict").classList.contains("warn") },
    result: t(root.querySelector(".dset-result")),
    back: t(root.querySelector('[data-a="back"]')), build: t(root.querySelector('[data-a="build"]')),
    scroll: root.scrollHeight - root.clientHeight,
  };
});
const view = (page) => page.evaluate(() => { const v = window.__aerotherm.screens.setupView.view; return { water: v.water, air: v.air, lines: v.lines, verdict: v.verdict, top: v.sheet.top }; });

describe("Set up your drone (the water level)", { skip: SKIP, timeout: 10 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("each drone type gets its own choices; the bars, lines and verdict are the model's for the chosen setup", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    for (const [drive, title, knobs] of [["direct", "Set up the same-prop drone", ["potting", "hull", "fans"]], ["geared", "Set up the gearbox drone", ["gear", "potting", "hull", "fans"]], ["coaxial", "Set up the eight-rotor drone", ["potting", "hull", "fans"]]]) {
      await toSetup(page, drive);
      assert.equal(await page.$(".refit3d"), null, "the setup comes before the build");
      const s = await read(page), v = await view(page);
      assert.equal(s.title, title);
      assert.deepEqual(s.knobs.map((k) => k.id), knobs, `${drive}: its choices`);
      assert.equal(s.back, "Back to drone type selection"); assert.equal(s.build, "Build this drone");
      // the standard setup to start with
      assert.deepEqual(s.knobs.map((k) => k.on), [...(drive === "geared" ? ["5:1"] : []), "Filled epoxy", "Acrylic", "Taken out"]);
      // every bar and line on screen is the view's (sim/refit.js diveSetupView, held to Python in test/setupParity.test.js)
      for (const r of [...v.water, ...v.air]) { assert.equal(s.rows[r.k].label, r.label); assert.equal(s.rows[r.k].v, r.v, `${drive} ${r.k}`); assert.equal(s.rows[r.k].bad, !!r.bad); }
      for (const k of s.knobs) assert.equal(k.line, v.lines[k.id], `${drive}: the ${k.id} line`);
      assert.equal(s.verdict.text, v.verdict.text); assert.equal(s.verdict.warn, v.verdict.warn);
      assert.equal(s.scroll, 0, "it fits 1440 x 900 without scrolling");
      await page.click('.dset [data-a="back"]');
      await page.waitForSelector(".dsel-cards");
      assert.equal(await page.evaluate(() => window.__aerotherm.screens.selectView.picked), drive, "back on the select, the same drone picked");
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the gearbox drone: each choice clicked changes the numbers the way the model says; the setup is kept going back and forth", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await toSetup(page, "geared");
    const pick = async (knob, label) => { await page.evaluate((k, l) => [...document.querySelectorAll(`.dset-knob[data-knob="${k}"] button`)].find((b) => b.textContent === l).click(), knob, label); return read(page); };
    const base = await read(page);
    assert.equal(base.rows.top.v, "1.76 m/s");
    // 8:1: faster, the pack's heat flagged, the verdict warns
    const g8 = await pick("gear", "8:1");
    assert.equal(g8.rows.top.v, "2.20 m/s"); assert.equal(g8.rows.pack.v, "214 W · 8.5 °C/min"); assert.equal(g8.rows.pack.bad, true);
    assert.match(g8.rows.amps.label, /supply voltage is the limit/);
    assert.match(g8.knobs[0].line, /^2\.20 m\/s, the fastest: here the motors run out of voltage, not current\. 214 W of heat in the pack/);
    assert.equal(g8.verdict.warn, true); assert.match(g8.verdict.text, /battery warms 8\.5 °C a minute: about 71 s from 45 °C to its 55 °C cut-out/);
    // the prop's efficiency is the same at every ratio; nothing in the air changes with the gear
    assert.equal(g8.rows.eff.v, base.rows.eff.v); assert.equal(g8.rows.airMotor.v, base.rows.airMotor.v); assert.equal(g8.rows.mass.v, base.rows.mass.v);
    // 3:1: the slowest and the easiest on the pack
    const g3 = await pick("gear", "3:1");
    assert.equal(g3.rows.top.v, "1.36 m/s"); assert.equal(g3.rows.pack.v, "32 W · 1.2 °C/min"); assert.equal(g3.verdict.warn, false);
    assert.match(g3.knobs[0].line, /the slowest\. Easiest on the battery: 32 W of heat in the pack, against 214 W at 8:1/);
    // plain epoxy: the motors would settle over their limit
    const pe = await pick("potting", "Plain epoxy");
    assert.equal(pe.rows.motor.bad, true); assert.match(pe.rows.motor.v, /^1\d\d °C of 80$/);
    assert.equal(pe.verdict.warn, true); assert.match(pe.verdict.text, /would settle at 1\d\d °C, over their 80 °C limit/);
    assert.equal(pe.rows.top.v, g3.rows.top.v, "the potting does not change the speed");
    assert.ok(parseInt(pe.rows.airMotor.v) < parseInt(g3.rows.airMotor.v), "and the motors heat sooner in the air");
    await pick("potting", "Filled epoxy");
    // aluminium: heavier; IP68 fans: the ESCs last longer in the air
    const al = await pick("hull", "Aluminium");
    assert.equal(al.rows.mass.v, "7.68 kg · 74 %"); assert.match(al.knobs[2].line, /^\+260 g, rated 400 m\. The battery sheds 0\.26 W\/K against 0\.24/);
    const fa = await pick("fans", "IP68 fans kept");
    assert.ok(parseInt(fa.rows.airEsc.v) > parseInt(al.rows.airEsc.v) + 60, `${fa.rows.airEsc.v} vs ${al.rows.airEsc.v}`);
    assert.match(fa.knobs[3].line, /^\+80 g\. In the air the ESCs last \d+ s against \d+ s\. Under water the fans stop\.$/);
    assert.deepEqual(await page.evaluate(() => window.__aerotherm.screens.setupView.setup), { type: "geared", gear: 3, prop: 15, kit: "fans+aluminium", drive: "geared", potting: "filled", fans: true, hull: "aluminium" });
    // back to the select and in again: the setup is as it was left
    await page.click('.dset [data-a="back"]');
    await page.waitForSelector(".dsel-cards");
    await page.click('.dsel [data-a="build"]');
    await page.waitForSelector(".dset");
    assert.deepEqual((await read(page)).knobs.map((k) => k.on), ["3:1", "Filled epoxy", "Aluminium", "IP68 fans kept"]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the test flight flies the setup on screen and reports what the flight did; the build and the flight then get that same setup", async () => {
    const page = await h.page({ width: 1440, height: 900 });
    await toSetup(page, "geared");
    await page.evaluate(() => { const v = window.__aerotherm.screens.setupView; v.set("gear", 8); });
    assert.equal((await read(page)).result, "", "no result before a flight");
    await page.click('.dset [data-a="test"]');
    await page.waitForFunction(() => document.querySelector(".dset-result b"), { timeout: 30000 });
    const t = await page.evaluate(() => { const r = window.__aerotherm.screens.setupView.trial; return { passed: r.passed, time: r.time, par: r.par, gear: r.gear, drive: r.drive, refit: r.refit, motor: r.peaks.motor, battery: r.peaks.battery, soc: r.soc }; });
    assert.deepEqual([t.drive, t.gear, t.refit], ["geared", 8, "filled"], "the flight flown is this setup's");
    assert.equal(t.passed, true); assert.equal(t.par, 220);
    const clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    const s = await read(page);
    assert.equal(s.result, `Delivered in ${clock(t.time)}Par 3:40. Peaks: motors ${Math.round(t.motor)} of 80 °C, battery ${Math.round(t.battery)} of 55 °C. Charge left ${Math.round(t.soc * 100)} %.`);
    assert.ok(t.battery > 52 && t.battery < 55, `the 8:1 gear's pack runs close to its limit: ${t.battery}`);
    // a changed setup has no result until it is flown
    await page.evaluate(() => window.__aerotherm.screens.setupView.set("potting", "unfilled"));
    assert.equal((await read(page)).result, "");
    await page.evaluate(() => window.__aerotherm.screens.setupView.set("potting", "filled"));
    assert.match((await read(page)).result, /^Delivered in/);
    // build it: the build has the 8:1 gearbox, and the flight the 8:1 drone
    await page.click('.dset [data-a="build"]');
    await page.waitForSelector(".refit3d");
    assert.equal(await page.$(".dset"), null);
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.kit), "filled");
    await page.click('.refit3d [data-a="all"]').catch(() => {});
    const idle = async () => { await page.waitForFunction(() => { const r = window.__aerotherm.screens.refitView; return r && !r.busy; }, { timeout: 10000 }); await new Promise((r) => setTimeout(r, 750)); };
    for (let i = 0; i < 30 && !(await page.evaluate(() => window.__aerotherm.screens.refitView.sealed)); i++) { await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click()); await idle(); }
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.sealed), true);
    assert.match(await page.$eval(".refit3d", (e) => e.textContent), /8:1/);
    await page.click('.refit3d [data-a="go"]');
    await page.waitForFunction(() => ["intro", "howto", "play"].includes(window.__aerotherm.game.state), { timeout: 20000 });
    const f = await page.evaluate(() => { const g = window.__aerotherm.game, p = g.session.player; return { opts: g.setup.opts, ratio: p.refit.gear_ratio, top: p.swim.maxSpeed, par: g.session.par, saved: window.__aerotherm.progress.load().refit }; });
    assert.equal(f.opts.gear, 8); assert.equal(f.opts.drive, "geared"); assert.equal(f.opts.refit, "filled");
    assert.equal(f.ratio, 8); assert.ok(Math.abs(f.top - 2.2) < 0.01, `the flight's top swim speed: ${f.top}`); assert.equal(f.par, 220);
    assert.deepEqual(f.saved, { done: true, kit: "filled", drive: "geared", gear: 8, type: "geared" });
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("a kit with every part changed: built, flown, and the drone in the flight is that kit; it fits 1280 x 800", async () => {
    const page = await h.page({ width: 1280, height: 800 });
    await toSetup(page, "direct");
    await page.evaluate(() => { const v = window.__aerotherm.screens.setupView; v.set("potting", "unfilled"); v.set("hull", "aluminium"); v.set("fans", true); });
    const s = await read(page);
    assert.equal(s.scroll, 0, "nothing scrolls at 1280 x 800");
    const boxes = await page.evaluate(() => [...document.querySelectorAll(".dset .dsel-card, .dset .dset-foot .btn")].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    for (const b of boxes) assert.ok(b.l >= 0 && b.r <= 1280 && b.t >= 0 && b.b <= 800, JSON.stringify(b));
    await page.click('.dset [data-a="build"]');
    await page.waitForSelector(".refit3d");
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.kit), "unfilled+fans+aluminium");
    const idle = async () => { await page.waitForFunction(() => { const r = window.__aerotherm.screens.refitView; return r && !r.busy; }, { timeout: 10000 }); await new Promise((r) => setTimeout(r, 750)); };
    for (let i = 0; i < 30 && !(await page.evaluate(() => window.__aerotherm.screens.refitView.sealed)); i++) { await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click()); await idle(); }
    assert.equal(await page.evaluate(() => window.__aerotherm.screens.refitView.sealed), true);
    await page.click('.refit3d [data-a="go"]');
    await page.waitForFunction(() => ["intro", "howto", "play"].includes(window.__aerotherm.game.state), { timeout: 20000 });
    const f = await page.evaluate(() => { const g = window.__aerotherm.game, r = g.session.player.refit; return { kit: g.setup.opts.refit, potting: r.potting, hull: r.hull, fans: r.fans, look: window.__aerotherm.scene.player.refit && { hull: window.__aerotherm.scene.player.refit.hull, fans: window.__aerotherm.scene.player.refit.fans } }; });
    assert.deepEqual([f.kit, f.potting, f.hull, f.fans], ["unfilled+fans+aluminium", "unfilled", "aluminium", true]);
    assert.deepEqual(f.look, { hull: "aluminium", fans: true }, "and the drone drawn in the flight wears it");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

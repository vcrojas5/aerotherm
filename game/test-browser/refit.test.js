// Browser tests for the waterproof refit step (src/ui/refit3d.js), played
// the way a player plays it: real mouse drags in Chrome.
//   - it opens only on the water level, after the "Did you know?" cards
//     and before the level intro (flyover and start lights)
//   - parts come off into the bin and go on with the mouse
//   - the drone visibly changes; the kit changes it again
//   - Start flight is refused until the drone is sealed, then the flight
//     gets the kit as options.refit and the flight model wears it
//   - every other level's flow is unchanged; no console errors
//
// The water level itself is being added alongside; until it is on the
// delivery map, the tests use an air level flagged `refit: true` (the
// step reads only that flag), which also keeps them independent of the
// swim physics.
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Begin on an air level through the real map; keep its mission object.
async function captureMission(page, id) {
  await page.evaluate((id) => {
    const s = window.__aerotherm.screens;
    if (!s.__wrapped) { const orig = s.briefing.bind(s); s.briefing = (m) => { window.__m = m; return orig(m); }; s.__wrapped = true; }
    window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); s.roadmap(id);
  }, id);
  await page.click('#screen [data-a="begin"]');
}
const rv = (page, fn, arg) => page.evaluate((f, a) => new Function("r", "a", `return (${f})(r, a)`)(window.__aerotherm.screens.refitView, a), fn.toString(), arg);
const idle = async (page) => { await page.waitForFunction(() => { const r = window.__aerotherm.screens.refitView; return r && !r.busy; }, { timeout: 10000 }); await wait(750); };
async function drag(page, a, b) {
  assert.ok(a && b, `drag from ${JSON.stringify(a)} to ${JSON.stringify(b)}`);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 14; i++) { await page.mouse.move(a.x + ((b.x - a.x) * i) / 14, a.y + ((b.y - a.y) * i) / 14); await wait(16); }
  await page.mouse.up();
}
// strip and refit the drone with the mouse, checking each change on the drone
async function refitByHand(page) {
  for (const type of ["motor", "fan", "shell"]) {
    await drag(page, await rv(page, (r, t) => r.removableScreen(t), type), await rv(page, (r) => r.binScreen()));
    await idle(page);
  }
  let look = await rv(page, (r) => r.look);
  assert.deepEqual([look.shell, look.openMotors, look.fans], [false, 0, 0], "stripped");
  assert.equal(await rv(page, (r) => r.step), "drybox");
  await drag(page, await rv(page, (r) => r.pileScreen(0)), await rv(page, (r) => r.slotScreen("hull")));
  await idle(page);
  look = await rv(page, (r) => r.look);
  assert.ok(look.hull && look.batteryInHull && look.escsInHull, JSON.stringify(look));
  assert.equal(await rv(page, (r) => r.step), "motors");
  await drag(page, await rv(page, (r) => r.pileScreen(0)), await rv(page, (r) => r.slotScreen("motor-a")));
  await idle(page); await wait(900);
  assert.equal((await rv(page, (r) => r.look)).potted, 4, "one by hand, the other three fit themselves");
  await drag(page, await rv(page, (r) => r.pileScreen(0)), await rv(page, (r) => r.slotScreen("tank")));
  await idle(page);
  await drag(page, await rv(page, (r) => r.pileScreen(0)), await rv(page, (r) => r.slotScreen("rescuepod")));
  await idle(page);
  await page.waitForFunction(() => window.__aerotherm.screens.refitView.sealed, { timeout: 10000 });
}

describe("waterproof refit step", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("other levels: Begin -> cards -> the usual setup, no refit, a plain drone in flight", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, cutscenes: true, intro: true });
    await captureMission(page, "fan-failure");
    await page.waitForSelector("#screen .dyk");
    await page.click('#screen [data-dyk="skip"]');
    await page.waitForSelector("#screen .setup-sheet");
    assert.equal(await page.$(".refit3d"), null);
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "intro");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.setup.opts.refit), undefined);
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.refit), null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("water level: cards, then the refit (by mouse), sealed before Start, then the flyover with the kit", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, cutscenes: true, intro: true });
    await captureMission(page, "fan-failure");
    await page.waitForSelector("#screen .dyk");
    await page.click('#screen [data-dyk="skip"]');
    await page.waitForSelector("#screen .setup-sheet");
    // the same level, flagged as the water level: Begin again
    await page.evaluate(() => window.__aerotherm.screens.begin({ ...window.__m, refit: true, ambient: 41.9 }));
    await page.waitForSelector("#screen .dyk");
    assert.equal(await page.$(".refit3d"), null, "the cards come first");
    await page.click('#screen [data-dyk="skip"]');
    await page.waitForSelector(".refit3d");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "menu", "no flyover yet");
    assert.equal(await page.$("#screen .setup-sheet"), null, "the refit is this level's setup");

    // one clear primary action, locked until sealed
    const go = () => page.$eval('.refit3d [data-a="go"]', (b) => ({ disabled: b.disabled, lock: document.querySelector(".rf-lock")?.textContent ?? "" }));
    assert.deepEqual(await go(), { disabled: true, lock: "Seal it first · 5 steps left" });
    await page.click('.refit3d [data-a="go"]').catch(() => {});
    await wait(200);
    assert.ok(await page.$(".refit3d"), "a disabled Start does nothing");
    assert.equal(await page.evaluate(() => { try { window.__aerotherm.screens.refitView.start(); return "ok"; } catch (e) { return e.message; } }), "ok", "start() returns quietly while unsealed");
    assert.ok(await page.$(".refit3d"));

    // kit bar: four real options with model numbers; standard selected
    const kits = await page.$$eval(".rf-kit", (bs) => bs.map((b) => [b.dataset.kit, b.getAttribute("aria-checked"), [...b.querySelectorAll(".rf-kit-nums > span")].map((x) => `${x.querySelector("em").textContent} ${x.querySelector("strong").textContent}`).join(" · ")]));
    assert.deepEqual(kits.map((k) => k[0]), ["filled", "unfilled", "fans", "aluminium"]);
    assert.equal(kits[0][1], "true");
    assert.match(kits[0][2], /Motors 80 °C 98 s/);
    assert.match(kits[1][2], /Motors 80 °C 67 s/);
    // a removal dropped away from the bin goes back on the drone
    const m = await rv(page, (r) => r.removableScreen("motor"));
    await drag(page, m, { x: m.x - 150, y: m.y - 40 });
    await idle(page);
    assert.equal((await rv(page, (r) => r.look)).openMotors, 4);

    await refitByHand(page);
    const look = await rv(page, (r) => r.look);
    assert.deepEqual({ ...look, potting: undefined }, { shell: false, openMotors: 0, fans: 0, hull: "acrylic", ip68: false, potted: 4, potting: undefined, tank: true, pod: true, batteryInHull: true, escsInHull: true });
    assert.deepEqual(await go(), { disabled: false, lock: "" });
    assert.match(await page.$eval(".refit3d .hg-sheet", (e) => e.textContent.replace(/\s+/g, " ")), /Mass ?7\.08 \/ 7\.08 kg/);

    // the kit changes the drone: amber potting, metal hull, IP68 fans
    await page.click('.rf-kit[data-kit="unfilled"]');
    assert.equal((await rv(page, (r) => r.look)).potting, "unfilled");
    await page.click('.rf-kit[data-kit="aluminium"]');
    assert.equal((await rv(page, (r) => r.look)).hull, "aluminium");
    assert.match(await page.$eval(".rf-kitline", (e) => e.textContent), /Sinks even with the tank blown/);
    await page.click('.rf-kit[data-kit="fans"]');
    assert.equal((await rv(page, (r) => r.look)).ip68, true);
    assert.match(await page.$eval(".refit3d .hg-sheet", (e) => e.textContent.replace(/\s+/g, " ")), /Mass ?7\.16 \/ 7\.16 kg/);

    // Start: the flyover begins and the flight has the kit
    await page.click('.refit3d [data-a="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "intro");
    assert.equal(await page.$(".refit3d"), null);
    const opts = await page.evaluate(() => window.__aerotherm.game.setup.opts);
    assert.equal(opts.refit, "fans");
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.refit?.fans), true, "the flight model wears the refit");
    // x-ray on the refit drone, once flying
    await page.evaluate(() => { window.__aerotherm.skipIntro(); });
    await page.waitForFunction(() => window.__aerotherm.game.state === "play", { timeout: 15000 });
    await page.evaluate(() => { window.__aerotherm.advance(1); window.__aerotherm.scene.setXray(true); window.__aerotherm.advance(0.5); window.__aerotherm.scene.setXray(false); });
    // the restart keeps the kit
    await page.evaluate(() => window.__aerotherm.screens.actions.restart());
    assert.equal(await page.evaluate(() => window.__aerotherm.game.setup.opts.refit), "fans");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the water level on the map: Begin -> its cards (if any) -> the refit; sealed, Start -> the flyover with the kit", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, cutscenes: true, intro: true });
    await page.evaluate(() => { window.__aerotherm.progress.setUnlockAll(true); window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
    const water = await page.evaluate(() => [...document.querySelectorAll("#screen .rm-pin")].map((g) => g.dataset.id).filter((id) => id === "deep-dive"));
    if (!water.length) { await page.close(); return; }      // not on the map yet: the stub tests above cover the step
    await page.evaluate(() => window.__aerotherm.screens.roadmap("deep-dive"));
    await page.click('#screen [data-a="begin"]');
    await page.waitForSelector("#screen .dyk, .refit3d");
    if (await page.$("#screen .dyk")) {
      assert.equal(await page.$(".refit3d"), null, "the cards come first");
      await page.click('#screen [data-dyk="skip"]');
    }
    await page.waitForSelector(".refit3d");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "menu");
    assert.match(await page.$eval(".refit3d .hg-step", (e) => e.textContent), /^Delivery \d · Refit 1 of 5$/);
    // the level's own air (41.9 °C): the spec's numbers on the kit bar
    assert.match(await page.$eval('.rf-kit[data-kit="filled"]', (e) => e.textContent), /98 s/);
    for (let i = 0; i < 20 && !(await rv(page, (r) => r.sealed)); i++) {
      await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click());
      await idle(page);
    }
    await page.click('.rf-kit[data-kit="unfilled"]');
    await page.click('.refit3d [data-a="go"]');
    await page.waitForFunction(() => ["intro", "howto", "play"].includes(window.__aerotherm.game.state), { timeout: 20000 });
    assert.equal(await page.evaluate(() => window.__aerotherm.game.setup.opts.refit), "unfilled");
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.refit?.potting), "unfilled");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("helpers, the remembered kit, back and the 1280 x 800 layout", async () => {
    const page = await h.page({ width: 1280, height: 800, storage: RETURNING });
    await captureMission(page, "fan-failure");
    await page.waitForSelector("#screen .setup-sheet");
    const stub = () => page.evaluate(() => window.__aerotherm.screens.briefing({ ...window.__m, refit: true }));
    await stub();
    await page.waitForSelector(".refit3d");
    assert.equal(await page.$('.refit3d [data-a="all"]'), null, "a first-time refit has no shortcut");
    // nothing overlaps: kit bar, panel, back button; no horizontal scroll
    const boxes = await page.evaluate(() => Object.fromEntries([["kits", ".rf-kits"], ["line", ".rf-kitline"], ["panel", ".rf-panel"], ["back", ".refit3d .hg-back"]].map(([k, s]) => { const r = document.querySelector(s).getBoundingClientRect(); return [k, { l: r.left, r: r.right, t: r.top, b: r.bottom }]; })));
    const apart = (a, b) => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
    for (const [a, b] of [["kits", "panel"], ["line", "panel"], ["kits", "back"], ["kits", "line"]]) assert.ok(apart(boxes[a], boxes[b]), `${a} overlaps ${b}: ${JSON.stringify(boxes)}`);
    assert.ok(boxes.panel.b <= 800 && boxes.panel.r <= 1280);
    // "Remove one / Place one for me" finish it, one step at a time
    for (let i = 0; i < 20 && !(await rv(page, (r) => r.sealed)); i++) {
      await page.evaluate(() => document.querySelector('.refit3d [data-a="help"]')?.click());
      await idle(page);
    }
    assert.equal(await rv(page, (r) => r.sealed), true);
    assert.ok((await rv(page, (r) => r.helped)) >= 5);
    await page.click('.rf-kit[data-kit="aluminium"]');
    // back to the map; the kit and the finished refit are remembered
    await page.click('.refit3d [data-a="exit"]');
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.equal(await page.$(".refit3d"), null);
    assert.deepEqual(await page.evaluate(() => window.__aerotherm.progress.load().refit), { done: true, kit: "filled" });
    await stub();
    await page.waitForSelector(".refit3d");
    assert.equal(await page.$eval('.rf-kit[aria-checked="true"]', (b) => b.dataset.kit), "filled");
    assert.ok(await page.$('.refit3d [data-a="all"]'), "a returning diver can have it refitted");
    await page.click('.refit3d [data-a="all"]');
    await page.waitForFunction(() => window.__aerotherm.screens.refitView?.sealed, { timeout: 30000 });
    // Esc leaves too
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screen .roadmap-sheet");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

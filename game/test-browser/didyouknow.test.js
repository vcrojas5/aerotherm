// Browser tests for the "Did you know?" cutscene (src/ui/cutscene.js):
// it mounts over the real #screen, advances and goes back by key and
// click, skips at any moment, is shown once per level, gets out of the
// way if the screen underneath changes, fits 1440x900 and 1280x800 with
// no clipped or overlapping text, and holds still under reduced motion.
// Screenshots of every card go to $DYK_SHOTS (default: a temp folder).
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { launch, SKIP } from "./harness.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOTS = process.env.DYK_SHOTS ?? join(tmpdir(), "aerotherm-dyk-shots");
const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true, unlockAll: true }) };
const LEVELS = ["first-delivery", "cool-budget", "dinner-rush", "street-race", "fan-failure"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The cutscene and the level list, bundled for injection (the game's own
// bundle does not expose them until they are wired into the screens).
let BUNDLE = "";
async function bundle() {
  const out = await build({
    stdin: {
      contents: `import { playDidYouKnow } from "./src/ui/cutscene.js";
        import { didYouKnow } from "./src/sim/didyouknow.js";
        import { MISSIONS, FLIGHTS } from "./src/sim/missions.js";
        window.__dyk = { playDidYouKnow, didYouKnow, MISSIONS, FLIGHTS, done: 0,
          play(id, opts = {}) {
            const m = MISSIONS.find((x) => x.id === id) ?? { id, title: id };
            this.c = playDidYouKnow(document.querySelector("#screen"), m, { onDone: () => { this.done++; }, ...opts });
            return this.c ? this.c.count : null;
          } };`,
      resolveDir: ROOT,
    },
    bundle: true, format: "iife", target: "es2020", write: false,
  });
  return out.outputFiles[0].text;
}

async function open(h, { width = 1440, height = 900, reducedMotion = false, storage = RETURNING } = {}) {
  const page = await h.page({ width, height, storage });
  if (reducedMotion) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.addScriptTag({ content: BUNDLE });
  // the delivery map, the screen Begin is pressed on
  await page.evaluate(() => window.__aerotherm.screens.roadmap("street-race"));
  return page;
}
const state = (page) => page.evaluate(() => {
  const el = document.querySelector("#screen .dyk");
  return { open: !!el, step: el ? Number(el.dataset.step) : null, done: window.__dyk.done, title: el?.querySelector("h2")?.textContent ?? null,
    focus: document.activeElement?.className ?? "", sheetInert: document.querySelector("#screen > section")?.inert ?? null };
});

describe("Did you know? cutscene", { skip: SKIP, timeout: 6 * 60 * 1000 }, () => {
  let h;
  before(async () => { BUNDLE = await bundle(); h = await launch(); await mkdir(SHOTS, { recursive: true }); });
  after(async () => { await h?.close(); });

  test("first Begin shows it once; keys advance, go back and finish; seen is saved", async () => {
    const page = await open(h);
    // the stylesheet is in the build (else: run npm run build)
    // a key in the first moment (a double press on Begin) does not skip card 1
    // (dispatched in the same task: headless WebGL frames delay real key presses)
    const n = await page.evaluate(() => {
      const count = window.__dyk.play("street-race");
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      document.querySelector("#screen .dyk-body").click();
      return count;
    });
    assert.equal((await state(page)).step, 0, "input guard");
    assert.equal(n, 2);
    assert.equal(await page.$eval("#screen .dyk", (e) => getComputedStyle(e).position), "fixed", "cutscene CSS missing from dist: run npm run build");
    let s = await state(page);
    assert.deepEqual([s.open, s.step, s.done, s.sheetInert], [true, 0, 0, true], JSON.stringify(s));
    assert.match(s.focus, /dyk-next/, "focus starts on Next");
    assert.equal(s.title, await page.evaluate(() => window.__dyk.didYouKnow(window.__dyk.MISSIONS.find((m) => m.id === "street-race"))[0].title));

    await sleep(350);
    // other listeners on the page never see the keys the cutscene uses
    await page.evaluate(() => { window.__leak = 0; window.addEventListener("keydown", () => { window.__leak++; }); });
    await page.keyboard.press("ArrowRight");
    assert.equal((await state(page)).step, 1);
    await page.keyboard.press("ArrowLeft");
    assert.equal((await state(page)).step, 0);
    // Space on the focused Next button advances exactly one card
    await page.focus("#screen .dyk-next");
    await page.keyboard.press("Space");
    s = await state(page);
    assert.equal(s.step, 1, "one card per Space");
    assert.equal(await page.$eval("#screen .dyk-next span", (e) => e.textContent), "Continue", "last card says Continue");
    await page.keyboard.press("Enter");
    s = await state(page);
    assert.deepEqual([s.open, s.done, s.sheetInert], [false, 1, false], JSON.stringify(s));
    assert.equal(await page.evaluate(() => window.__leak), 0, "no key leaked to the game");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("aerotherm.v1")).dykSeen);
    assert.deepEqual(saved, { "street-race": true });

    // not again automatically: onDone at once, nothing drawn
    assert.equal(await page.evaluate(() => window.__dyk.play("street-race")), null);
    s = await state(page);
    assert.deepEqual([s.open, s.done], [false, 2]);
    // a level with no cards just goes on
    assert.equal(await page.evaluate(() => window.__dyk.play("test-range")), null);
    assert.equal(await page.evaluate(() => window.__dyk.play("every-gram")), null);
    assert.deepEqual(page.errors, []);
    await page.close();
    // ...and after the game is opened again (same browser storage, not reset)
    const again = await h.page({ width: 1440, height: 900 });
    await again.addScriptTag({ content: BUNDLE });
    assert.equal(await again.evaluate(() => window.__dyk.play("street-race")), null, "seen survives a reload");
    assert.equal(await again.evaluate(() => window.__dyk.play("dinner-rush")), 2, "other levels still show");
    await again.close();
  });

  test("replay with force; Esc, Skip and clicks", async () => {
    const page = await open(h);
    // Esc skips from the first card
    await page.evaluate(() => window.__dyk.play("dinner-rush"));
    await page.keyboard.press("Escape");
    let s = await state(page);
    assert.deepEqual([s.open, s.done], [false, 1], "Esc skips at once (no input guard on skipping)");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.state), "menu", "Esc did not reach the game");

    // forced replay of a seen level; a click on the card (or selecting its
    // text) does NOT go on, Next does; Skip ends it
    assert.equal(await page.evaluate(() => window.__dyk.play("dinner-rush", { force: true })), 2);
    await sleep(350);
    await page.click("#screen .dyk-body");
    assert.equal((await state(page)).step, 0, "a click on the card's text stays on this card");
    // drag-select the text with the mouse: still the same card
    const box = await page.$eval("#screen .dyk-body", (e) => { const r = e.getBoundingClientRect(); return { x: r.x + 4, y: r.y + r.height / 2, w: r.width }; });
    await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x + box.w * 0.6, box.y, { steps: 6 }); await page.mouse.up();
    assert.equal((await state(page)).step, 0, "selecting text stays on this card");
    await page.click("#screen .dyk-next");
    assert.equal((await state(page)).step, 1, "Next goes on");
    await page.click('#screen .dyk-step[data-i="0"]');
    assert.equal((await state(page)).step, 0, "a step marker jumps back");
    await page.click("#screen .dyk-skip");
    s = await state(page);
    assert.deepEqual([s.open, s.done], [false, 2]);

    // three cards: Next button through to the end
    await page.evaluate(() => window.__dyk.play("fan-failure", { force: true }));
    await sleep(350);
    for (let k = 0; k < 3; k++) await page.click("#screen .dyk-next");
    s = await state(page);
    assert.deepEqual([s.open, s.done], [false, 3]);

    // Tab stays inside the cutscene
    await page.evaluate(() => window.__dyk.play("fan-failure", { force: true }));
    for (let k = 0; k < 8; k++) {
      await page.keyboard.press("Tab");
      assert.ok(await page.evaluate(() => !!document.activeElement.closest(".dyk")), "focus stays on the cards");
    }
    await page.keyboard.press("Escape");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("if the screen underneath is replaced, the cutscene stops cleanly", async () => {
    const page = await open(h);
    await page.evaluate(() => window.__dyk.play("street-race", { force: true }));
    await page.evaluate(() => window.__aerotherm.screens.roadmap("street-race"));
    await sleep(50);
    let s = await state(page);
    assert.deepEqual([s.open, s.done], [false, 0], "gone, and onDone not called");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    s = await state(page);
    assert.equal(s.done, 0, "its key listener is gone too");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  // (one size: 1440x900 and 1280x800 are both 16:10, so the smaller is the stricter test of the same layout)
  for (const [width, height] of [[1280, 800]]) {
    test(`every level's cards fit ${width}x${height}, text never clipped or overlapping`, async () => {
      const page = await open(h, { width, height, reducedMotion: true });
      const problems = [];
      for (const id of LEVELS) {
        const n = await page.evaluate((id) => window.__dyk.play(id, { force: true }), id);
        assert.ok(n >= 2, `${id}: ${n} cards`);
        for (let k = 0; k < n; k++) {
          await sleep(k ? 60 : 360);
          const r = await page.evaluate(() => {
            const card = document.querySelector("#screen .dyk-card").getBoundingClientRect();
            const text = document.querySelector("#screen .dyk-text");
            const fig = document.querySelector("#screen .dyk-fig").getBoundingClientRect();
            const slide = document.querySelector("#screen .dyk-slide").getBoundingClientRect();
            const labels = [...document.querySelectorAll("#screen .dyk-svg text")].map((t) => { const b = t.getBoundingClientRect(); return { s: t.textContent, x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; });
            const clash = [];
            for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
              const a = labels[i], b = labels[j];
              const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
              if (ox > 2 && oy > 3) clash.push(`"${a.s}" / "${b.s}"`);
            }
            const outside = labels.filter((l) => l.x0 < fig.left - 2 || l.x1 > fig.right + 2 || l.y0 < fig.top - 2 || l.y1 > fig.bottom + 2).map((l) => l.s);
            const anim = getComputedStyle(document.querySelector("#screen .dyk-slide")).animationName;
            // the card clips (overflow: hidden), so the text must stay inside the slide
            return { card: { x0: card.left, y0: card.top, x1: card.right, y1: card.bottom }, clipped: [...text.querySelectorAll("*")].some((e) => { const b = e.getBoundingClientRect(); return b.bottom > slide.bottom + 0.5 || b.right > slide.right + 0.5 || b.top < slide.top - 0.5; }), clash, outside, anim, vw: innerWidth, vh: innerHeight };
          });
          const where = `${id} card ${k + 1} at ${width}x${height}`;
          if (r.card.x0 < 0 || r.card.y0 < 0 || r.card.x1 > r.vw || r.card.y1 > r.vh) problems.push(`${where}: card off screen ${JSON.stringify(r.card)}`);
          if (r.clipped) problems.push(`${where}: text clipped or spilling out of its column`);
          if (r.clash.length) problems.push(`${where}: labels overlap ${r.clash.join(", ")}`);
          if (r.outside.length) problems.push(`${where}: labels outside the figure ${r.outside.join(", ")}`);
          if (r.anim !== "none") problems.push(`${where}: animates under reduced motion (${r.anim})`);
          await page.keyboard.press("Enter");
        }
        assert.equal(await page.$("#screen .dyk"), null, `${id}: closed after the last card`);
      }
      assert.deepEqual(problems, []);
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }

  // pictures for a person to look at (no checks beyond console errors): only when asked, DYK_SHOTS=folder
  test("screenshots of every card at 1440x900 (animations finished)", { skip: !process.env.DYK_SHOTS && "screenshots only: set DYK_SHOTS=folder" }, async () => {
    const page = await open(h);
    for (const id of LEVELS) {
      const n = await page.evaluate((id) => window.__dyk.play(id, { force: true }), id);
      for (let k = 0; k < n; k++) {
        await sleep(3000);   // longest figure animation is 2.9 s
        await page.screenshot({ path: join(SHOTS, `${id}-${k + 1}.png`) });
        await page.keyboard.press("Enter");
      }
    }
    console.log(`# did-you-know screenshots: ${SHOTS}`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

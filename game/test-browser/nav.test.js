// Navigation and readability in real Chrome at 1440 x 900:
//  - after a gate, the way to the next one (turn cue, edge arrow, the
//    guide chevrons sweeping toward it)
//  - rivals findable at night (beacon, name tag with distance)
//  - x-ray labels: crisp (whole device pixels), steady at 120 Hz, never
//    under a HUD panel
//  - fan settings named Off / Auto / Max / Ramp everywhere in flight
//
//   npm run build && npm run test:browser

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, addPilot, startMission, SKIP } from "./harness.js";

const STORE = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const VIEW = { width: 1440, height: 900, storage: STORE };

// fly with the keyboard pilot until cond(s) holds (string, evaluated in the page)
const flyUntil = (page, cond, max = 90) => page.evaluate((cond, max) => {
  const s = window.__aerotherm.game.session, f = new Function("s", `return ${cond}`);
  let t = 0;
  while (t < max && !f(s) && !s.done) t += window.__kb.fly(0.1, { corners: 7 });
  window.__kb.releaseAll();
  return f(s);
}, cond, max);

const navState = (page) => page.evaluate(() => {
  const A = window.__aerotherm, hud = A.hud, fx = A.scene.fx, cam = A.scene.camera;
  const edge = document.querySelector("#hud .nav-edge"), cue = document.querySelector("#hud .hud-objective .turn-cue");
  const rot = /rotate\((-?\d+)deg\)/.exec(edge.querySelector(".ne-arrow").style.transform);
  const er = edge.hidden ? null : edge.querySelector(".ne-arrow").getBoundingClientRect();
  const chev = fx.chevrons.filter((c) => c.visible).map((c) => { const v = c.position.clone().project(cam); return { x: v.x, y: v.y, z: v.z }; });
  return {
    cue: cue && getComputedStyle(cue).display !== "none" ? cue.textContent.trim() : null,
    small: document.querySelector("#hud .hud-objective .small")?.textContent ?? "",
    edge: er ? { x: er.left + er.width / 2, y: er.top + er.height / 2, rot: rot ? Number(rot[1]) : null, dist: edge.querySelector(".ne-dist").textContent } : null,
    marker: !document.querySelector("#hud .marker:not(.quizmark)").hidden,
    turnMode: fx.turnMode, chev, hudTurn: hud.turn,
  };
});

describe("Navigation, rivals, x-ray labels and fan names", { skip: SKIP, timeout: 10 * 60 * 1000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("First Delivery: right after gate 1 the next gate is unmistakable (turn cue, edge arrow, chevrons sweeping toward it)", async () => {
    const page = await h.page(VIEW);
    await addPilot(page);
    await startMission(page, "first-delivery");
    await page.evaluate(() => window.__aerotherm.advance(0.5));
    // lined up on gate 1 from the pad: no cue, no turn arrow
    const start = await navState(page);
    assert.equal(start.cue, null, "no turn cue when the gate is ahead");
    assert.equal(start.turnMode, null);
    assert.ok(await flyUntil(page, "s.playerRacer.nextGate >= 1"), "passed gate 1");
    await page.evaluate(() => window.__aerotherm.advance(0.2));
    const s = await navState(page);
    // gate 2 is one block to the side of gate 1 (New York: west along 34th
    // St, a left turn); which side follows from the gates themselves
    const side = await page.evaluate(() => { const [g0, g1] = window.__aerotherm.game.session.world.gates; return (g1.center.x - g0.center.x) * -g0.normal.z + (g1.center.z - g0.center.z) * g0.normal.x > 0 ? "right" : "left"; });
    const sg = side === "right" ? 1 : -1;
    assert.equal(s.cue, `Turn ${side}`, `objective turn cue: ${s.cue}`);
    assert.doesNotMatch(s.small, /ahead/, "the objective no longer says 'ahead' for a gate to the side");
    assert.ok(s.edge, "the off-screen arrow is showing");
    // (on the left it sits just inside the drone panel, which fills the first ~320 px)
    assert.ok(sg > 0 ? s.edge.x > 1440 * 0.75 : s.edge.x < 1440 * 0.3, `arrow on the ${side} side (x ${s.edge.x})`);
    assert.ok(Math.abs(s.edge.rot - sg * 90) <= 25, `arrow points ${side} (${s.edge.rot}°)`);
    assert.match(s.edge.dist, /^\d+ m$/);
    assert.ok(s.edge.y > 120 && s.edge.y < 900 - 120, `arrow clear of the top and bottom HUD (y ${s.edge.y})`);
    assert.equal(s.turnMode, side, `the 3D guide is in turn mode, to the ${side}`);
    assert.ok(s.chev.length >= 3, `chevrons showing: ${s.chev.length}`);
    for (const c of s.chev) {
      assert.ok(c.z < 1 && Math.abs(c.x) < 1 && Math.abs(c.y) < 1, `chevron in view (${c.x.toFixed(2)}, ${c.y.toFixed(2)})`);
      assert.ok(sg * c.x > -0.1, `on the ${side} half: the sweep goes ${side}`);
    }
    // the HUD cue and the 3D guide agree, and the arrow pulses for the new gate
    assert.equal(s.hudTurn, side);
    assert.ok(await page.$eval("#hud .nav-edge", (e) => e.classList.contains("fresh")));
    // turn toward it: the cue clears, the arrow gives way to the in-view marker
    assert.ok(await flyUntil(page, "Math.abs(Math.atan2(Math.cos(s.player.flight.yaw) * (s.world.gates[1].center.x - s.player.flight.pos.x) - Math.sin(s.player.flight.yaw) * (s.world.gates[1].center.z - s.player.flight.pos.z), -Math.sin(s.player.flight.yaw) * (s.world.gates[1].center.x - s.player.flight.pos.x) - Math.cos(s.player.flight.yaw) * (s.world.gates[1].center.z - s.player.flight.pos.z))) < 0.2", 20), "the pilot turns to face gate 2");
    await page.evaluate(() => window.__aerotherm.advance(0.2));
    const t = await navState(page);
    assert.equal(t.cue, null, "cue gone once lined up");
    assert.equal(t.edge, null, "edge arrow gone once the gate is in view");
    assert.equal(t.turnMode, null);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Street Race at night: every rival has a beacon at least ~30 px wide and a name tag with its distance; the player's drone gets neither", async () => {
    const page = await h.page(VIEW);
    await addPilot(page);
    await startMission(page, "street-race");
    await page.evaluate(() => window.__aerotherm.advance(4));
    await flyUntil(page, "s.time > 3");
    await page.evaluate(() => window.__aerotherm.advance(0.1));
    const r = await page.evaluate(() => {
      const A = window.__aerotherm, sc = A.scene, s = A.game.session, cam = sc.camera, H = innerHeight;
      const out = { night: !!s.map.theme.night, rivals: [] };
      for (const [racer, d] of sc.drones) {
        if (racer.isPlayer) { out.player = { beacon: d.model.beacon ?? null, tag: !!d.tag }; continue; }
        const b = d.model.beacon, wp = b.getWorldPosition(b.position.clone());
        const dist = wp.distanceTo(cam.position);
        const px = (b.scale.x / (2 * dist * Math.tan((cam.fov * Math.PI) / 360))) * H;
        // the tag's canvas: read back its text through the label's pixels is overkill; check it was drawn with a distance
        out.rivals.push({ name: racer.drone.name, px, opacity: b.material.opacity, tagW: d.tag.material.map.image.width, shown: d.tag.material.map.version > 0, depthTest: d.tag.material.depthTest });
      }
      return out;
    });
    assert.ok(r.night, "Street Race is the night race");
    assert.ok(r.rivals.length >= 2);
    for (const x of r.rivals) {
      assert.ok(x.px >= 29, `${x.name}: beacon ${x.px.toFixed(1)} px on screen`);
      assert.ok(x.opacity >= 0.75, `${x.name}: beacon lit`);
      assert.ok(x.shown && x.tagW > 0, `${x.name}: name tag drawn`);
      assert.equal(x.depthTest, false, "tags show over buildings");
    }
    assert.equal(r.player.beacon, null, "no beacon on the player's drone");
    assert.equal(r.player.tag, false);
    // the tag text follows the distance (redrawn when it changes)
    const v0 = await page.evaluate(() => [...window.__aerotherm.scene.drones.values()].filter((d) => d.tag).map((d) => d.tag.material.map.version));
    await flyUntil(page, "s.time > 6");
    const v1 = await page.evaluate(() => [...window.__aerotherm.scene.drones.values()].filter((d) => d.tag).map((d) => d.tag.material.map.version));
    assert.ok(v1.some((v, i) => v > v0[i]), "at least one rival's distance label updated");
    // the player's shell keeps its own paint, unlit
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.group.children.length > 0), true);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("X-ray at 120 Hz while flying forward: labels on whole device pixels, steady frame to frame, never under a HUD panel", async () => {
    const page = await h.page({ ...VIEW, dpr: 2 });
    await startMission(page, "first-delivery");
    await page.evaluate(() => { const A = window.__aerotherm; A.autopilot(true); A.advance(13); });
    await page.keyboard.press("KeyX");
    // drive the display loop ourselves at 120 Hz (a ProMotion screen):
    // the physics then steps on every other frame
    await page.evaluate(() => { window.__cb = null; window.requestAnimationFrame = (f) => { window.__cb = f; return 1; }; window.__aerotherm.realtime(); });
    await page.waitForFunction(() => !!window.__cb, { polling: 50 });
    const rec = await page.evaluate(() => {
      const A = window.__aerotherm, s = A.game.session, out = [];
      let t = performance.now();
      for (let i = 0; i < 300; i++) {
        t += 1000 / 120; const cb = window.__cb; window.__cb = null; const t0 = s.time; cb(t);
        if (i < 60) continue;   // let the x-ray camera settle in
        const panels = [...document.querySelectorAll("#hud .panel, #hud .hud-act, #hud .marker")].filter((e) => !e.hidden && getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        out.push({
          steps: Math.round((s.time - t0) * 60), speed: Math.hypot(s.player.flight.vel.x, s.player.flight.vel.z),
          tags: [...document.querySelectorAll(".xray-tag.on")].map((e) => {
            const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(e.style.transform), r = e.getBoundingClientRect();
            return { x: +m[1], y: +m[2], text: e.textContent.replace(/\s+/g, " ").trim(), under: panels.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top) };
          }),
        });
      }
      window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
      if (window.__cb) window.requestAnimationFrame(window.__cb);
      return out;
    });
    assert.ok(rec.some((r) => r.steps === 0) && rec.some((r) => r.steps === 1), "physics steps on some frames and not others (120 Hz)");
    assert.ok(rec.at(-1).speed > 8, `flying forward (${rec.at(-1).speed.toFixed(1)} m/s)`);
    for (const r of rec) {
      assert.equal(r.tags.length, 3);
      for (const t of r.tags) {
        assert.match(t.text, /^(Motor|ESC|Battery) ?\d+\.\d °C \/ \d+$/);
        assert.equal((t.x * 2) % 1, 0, `x on a device pixel: ${t.x}`);
        assert.equal((t.y * 2) % 1, 0, `y on a device pixel: ${t.y}`);
        assert.equal(t.under, false, `${t.text} is not under a HUD panel`);
      }
    }
    // steady: frame-to-frame jitter (second difference) stays around a pixel
    // (it was 8 px back and forth every frame before the interpolation)
    for (let k = 0; k < 3; k++) {
      let sum = 0;
      for (let i = 2; i < rec.length; i++) { const a = rec[i - 2].tags[k], b = rec[i - 1].tags[k], c = rec[i].tags[k]; sum += Math.hypot(c.x - 2 * b.x + a.x, c.y - 2 * b.y + a.y); }
      const judder = sum / (rec.length - 2);
      assert.ok(judder < 1.5, `${rec[0].tags[k].text.split(" ")[0]} label judder ${judder.toFixed(2)} px/frame`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("at 60 Hz (one physics step a frame) the drones are drawn exactly at the simulated state", async () => {
    const page = await h.page(VIEW);
    await startMission(page, "street-race");
    await page.evaluate(() => { const A = window.__aerotherm; A.autopilot(true); A.advance(8); });
    const d = await page.evaluate(() => {
      const A = window.__aerotherm, s = A.game.session;
      return [...A.scene.drones].map(([r, m]) => { const p = r.drone.flight.pos, g = m.model.group; return Math.max(Math.abs(g.position.x - p.x), Math.abs(g.position.z - p.z), Math.abs(g.rotation.y - r.drone.flight.yaw)); });
    });
    for (const e of d) assert.ok(e < 1e-9, `drawn state = simulated state (error ${e})`);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("fan settings read Off / Auto / Max / Ramp in the Engineer view, its readout, the toasts and the Test Lab", async () => {
    const page = await h.page(VIEW);
    await startMission(page, "first-delivery");
    await page.evaluate(() => { window.__aerotherm.hud.setEngineer(true); window.__aerotherm.advance(0.3); });
    const keys = await page.$$eval("#hud .fan-keys button", (bs) => bs.map((b) => ({ s: b.dataset.s, t: b.querySelector(".fk-n").textContent.trim(), w: b.querySelector(".fk-w").textContent, tip: b.title })));
    assert.deepEqual(keys.map((k) => k.t), ["1 Off", "2 Auto", "3 Max", "4 Ramp"]);
    assert.deepEqual(keys.map((k) => k.s), ["Passive", "Optimized", "Continuous", "Adaptive"], "internal keys unchanged");
    assert.match(keys[1].tip, /Victoria/, "the tooltip still credits Victoria's controller");
    // each key says what it costs (the model's fan law: 4 fans x 0.42 W x speed^3 / 0.9)
    assert.deepEqual(keys.map((k) => k.w), ["0 W", "≤ 0.23 W", "1.9 W", "≤ 1.9 W"]);
    const readout = () => page.$eval("#hud .strip .cell:nth-child(3) .v", (e) => e.textContent);
    assert.match(await readout(), /% Auto$/);
    await page.keyboard.press("Digit3");
    await page.evaluate(() => window.__aerotherm.advance(0.3));
    assert.match(await readout(), /% Max$/);
    assert.ok((await page.$$eval("#hud .toast .t", (ts) => ts.map((t) => t.textContent))).includes("Fans: Max"));
    // the status bar (simple view) uses the same names
    assert.deepEqual(await page.$$eval("#hud .sb-fans [data-s] .sf-n", (bs) => bs.map((b) => b.textContent)), ["Off", "Auto", "Max"]);
    // nothing in the flight HUD shows the model's internal names
    const text = await page.$eval("#hud", (e) => e.innerText);
    assert.doesNotMatch(text, /\b(Passive|Continuous|Adaptive)\b/);
    // Test Lab: buttons and the change explanation
    // the Test Lab's test flight (lab screen -> Start test flight)
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
    await page.click('#screen .sec-tabs [data-a="lab"]');
    await page.click('#screen [data-act="go"]');
    await page.waitForFunction(() => window.__aerotherm.game.state === "play" && window.__aerotherm.game.session.mission.free);
    await page.evaluate(() => window.__aerotherm.advance(0.3));
    assert.deepEqual(await page.$$eval("#hud .lab-fans [data-s]", (bs) => bs.map((b) => b.textContent)), ["Off", "Auto", "Max", "Ramp"]);
    await page.evaluate(() => { window.__aerotherm.hud.toggleSide("lab"); document.querySelector('#hud .lab-fans [data-s="Continuous"]').click(); window.__aerotherm.advance(0.3); });
    assert.match(await page.$eval("#hud .lab .effect .what", (e) => e.textContent), /^Cooling (Off|Auto|Ramp) → Max/);
    assert.match(await page.$eval("#hud .hud-objective", (e) => e.textContent), /fans Max/);
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

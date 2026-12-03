// Level intro (render/intro.js) and start lights, in Chrome.
//
//   npm run build && node --test test-browser/intro.test.js
//
// The intro is stepped with the play-test hook advance() (virtual time),
// so every check is deterministic and independent of the frame rate.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch, startMission, SKIP } from "./harness.js";

const RETURNING = { "aerotherm.v1": JSON.stringify({ hangar: { done: true }, tutorialDone: true }) };
const FLIGHT_IDS = ["first-delivery", "cool-budget", "dinner-rush", "street-race", "canyon-run", "pyramid-run", "fan-failure"];

// state of the flight, the intro and the player's drone
const snap = (page) => page.evaluate(() => {
  const A = window.__aerotherm, g = A.game, s = g.session, f = s.player.flight;
  return {
    state: g.state, simT: s.time, introT: g.intro ? +g.intro.t.toFixed(3) : null, overlay: !!document.querySelector(".intro"),
    hudHidden: document.getElementById("hud").hidden, countdown: g.countdown,
    pos: [f.pos.x, f.pos.y, f.pos.z], rivals: s.racers.filter((r) => !r.isPlayer).map((r) => [r.drone.flight.pos.x, r.drone.flight.pos.y, r.drone.flight.pos.z]),
    temps: s.player.temps, override: !!A.scene.cameraOverride, cam: A.scene.camera.position.toArray(),
  };
});
const advance = (page, s) => page.evaluate((s) => window.__aerotherm.advance(s), s);

describe("level intro and start lights", { skip: SKIP, timeout: 300000 }, () => {
  let h;
  before(async () => { h = await launch(); });
  after(async () => { await h?.close(); });

  test("race: the intro plays with the clock stopped, then red, amber, amber, all green; nobody moves before GO", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, intro: true });
    await startMission(page, "street-race");
    await advance(page, 0.05);
    const s0 = await snap(page);
    assert.equal(s0.state, "intro");
    assert.equal(s0.overlay, true);
    assert.equal(s0.hudHidden, true, "the HUD waits for the intro");
    assert.equal(s0.override, true);
    const card = await page.$eval(".intro .intro-card", (e) => e.textContent.replace(/\s+/g, " ").trim());
    assert.match(card, /Street Race/); assert.match(card, /°C air/);
    const shots = await page.evaluate(() => window.__aerotherm.game.intro.shots.map((x) => x.id));
    assert.deepEqual(shots, ["dest", "crane", "grid", "swoop"]);
    // the grid shot shows a name card for every racer
    const n = await page.evaluate(() => window.__aerotherm.game.session.racers.length);
    assert.equal(await page.$$eval(".intro .intro-name", (c) => c.length), n);
    const seen = new Set();
    // let it play out (no key: any key would skip it)
    let st = s0;
    for (let i = 0; i < 400 && st.state === "intro"; i++) {
      await advance(page, 0.05);
      st = await snap(page);
      for (const nm of await page.$$eval(".intro .intro-name.on b", (b) => b.map((x) => x.textContent))) seen.add(nm);
      if (st.state === "intro") {
        assert.equal(st.simT, 0, "the physics clock does not run during the intro");
        assert.deepEqual(st.pos, s0.pos); assert.deepEqual(st.rivals, s0.rivals);
      }
    }
    assert.equal(seen.size, n, `every racer's card was shown: ${[...seen]}`);
    assert.equal(st.state, "play");
    assert.equal(st.override, false, "the camera is handed back");
    assert.equal(st.hudHidden, false);
    // the hand-over is seamless: the camera is already at the follow pose
    const gap = await page.evaluate(() => { const S = window.__aerotherm.scene; return S.camera.position.distanceTo(S.camPos); });
    assert.ok(gap < 0.05, `camera jumps ${gap.toFixed(3)} m at the hand-over`);
    // lights: record every frame's lamps until GO and after
    await page.keyboard.down("Space");
    const stages = [];
    for (let i = 0; i < 300; i++) {
      await advance(page, 1 / 60);
      const r = await page.evaluate(() => {
        const g = window.__aerotherm.game, c = document.querySelector("#hud .countdown");
        return { cd: g.countdown, stage: c && !c.hidden ? c.dataset.stage : null, lamps: c ? [...c.querySelectorAll(".cd-lamp")].map((l) => l.className.replace("cd-lamp", "").trim()) : [],
          num: c?.querySelector(".cd-num")?.textContent, simT: g.session.time, y: g.session.player.flight.pos.y, rivals: g.session.racers.filter((r) => !r.isPlayer).map((r) => r.drone.flight.pos.y) };
      });
      if (r.stage !== null && stages[stages.length - 1]?.stage !== r.stage) stages.push(r);
      if (r.cd !== null && r.cd > 0) {
        assert.equal(r.simT, 0, "clock held until GO");
        assert.equal(r.y, s0.pos[1], "can't take off before GO (Space held)");
      }
      if (r.cd === null) break;
    }
    await page.keyboard.up("Space");
    assert.deepEqual(stages.map((x) => x.stage), ["3", "2", "1", "0"]);
    assert.deepEqual(stages.map((x) => x.lamps), [["red", "", ""], ["red", "amber", ""], ["red", "amber", "amber"], ["green", "green", "green"]]);
    assert.deepEqual(stages.map((x) => x.num), ["3", "2", "1", "GO!"]);
    // a race's lights are a second apart
    const after = await snap(page);
    assert.ok(after.simT > 0.5, `the clock runs after GO (${after.simT})`);
    assert.ok(after.pos[1] > s0.pos[1] + 0.3, `Space held through GO takes off at GO (y ${after.pos[1]})`);
    assert.ok(after.rivals.some((p, i) => Math.hypot(p[0] - s0.rivals[i][0], p[1] - s0.rivals[i][1], p[2] - s0.rivals[i][2]) > 0.3), "rivals start on GO");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("lights timing: a race holds 3 s, other flights 1.8 s; the clock starts exactly at GO", async () => {
    const page = await h.page({ storage: RETURNING });
    await advance(page, 0);                                   // frames only by advance() from here on
    for (const [id, hold] of [["street-race", 3], ["first-delivery", 1.8]]) {
      await startMission(page, id);
      const t0 = await page.evaluate(() => window.__aerotherm.game.countdown);
      assert.ok(Math.abs(t0 - hold) < 1e-9, `${id}: lights hold ${t0} s`);
      await advance(page, hold + 0.5);
      const simT = await page.evaluate(() => window.__aerotherm.game.session.time);
      assert.ok(Math.abs(simT - 0.5) < 1 / 60 + 1e-9, `${id}: ${simT} s simulated 0.5 s after GO`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("skip: a key or a click ends it at once, behind the drone; the key does nothing else", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, intro: true });
    await startMission(page, "first-delivery");
    await advance(page, 0.8);
    assert.equal((await snap(page)).state, "intro");
    await page.keyboard.press("KeyX");                      // X would turn on x-ray in flight
    let st = await snap(page);
    assert.equal(st.state, "play"); assert.equal(st.overlay, false); assert.equal(st.override, false);
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.player.xray), false, "the skip key is used up");
    assert.ok(st.countdown > 0, "the lights still run after a skip");
    await advance(page, 0.1);
    const d = await page.evaluate(() => { const S = window.__aerotherm.scene; return S.camera.position.distanceTo(S.player.group.position); });
    assert.ok(d < 6, `camera behind the drone after a skip (${d.toFixed(1)} m)`);
    // a click, and Esc
    for (const how of ["click", "Escape", "Space"]) {
      await startMission(page, "canyon-run");
      await advance(page, 1.5);
      if (how === "click") await page.mouse.click(700, 450); else await page.keyboard.press(how);
      st = await snap(page);
      assert.equal(st.state, "play", `${how} skips`);
      assert.equal(st.simT, 0);
    }
    // M (sound) keeps its job and does not skip
    await startMission(page, "canyon-run");
    await advance(page, 0.5);
    const muted = await page.evaluate(() => window.__aerotherm.audio.muted);
    await page.keyboard.press("KeyM");
    assert.equal((await snap(page)).state, "intro", "M does not skip");
    assert.equal(await page.evaluate(() => window.__aerotherm.audio.muted), !muted);
    await page.keyboard.press("KeyM");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("pause, resume, restart and quit during the intro", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, intro: true });
    await startMission(page, "street-race");
    await advance(page, 1.0);
    // (the play-test clock ignores focus changes; real time again for this)
    await page.evaluate(() => { window.__aerotherm.realtime(); window.dispatchEvent(new Event("blur")); });
    const p = await snap(page);
    assert.equal(p.state, "paused", "losing focus pauses the intro");
    await advance(page, 2);
    const p2 = await snap(page);
    assert.equal(p2.introT, p.introT, "the intro holds while paused");
    assert.deepEqual(p2.cam, p.cam);
    await page.keyboard.press("Escape");                     // Esc resumes (it doesn't skip from the pause screen)
    assert.equal((await snap(page)).state, "intro");
    await advance(page, 0.5);
    assert.ok((await snap(page)).introT > p.introT);
    // restart from the pause screen: the lights, without the flyover
    await page.evaluate(() => { window.__aerotherm.realtime(); window.dispatchEvent(new Event("blur")); });
    await page.click('#screen [data-a="restart"]');
    let st = await snap(page);
    assert.equal(st.state, "play"); assert.equal(st.overlay, false); assert.equal(st.override, false); assert.ok(st.countdown > 0);
    // quit to the menu mid-intro: everything tidied up
    await startMission(page, "street-race");
    await advance(page, 2);
    await page.evaluate(() => { window.__aerotherm.realtime(); window.dispatchEvent(new Event("blur")); });
    await page.click('#screen [data-a="menu"]');
    st = await snap(page);
    assert.equal(st.state, "menu"); assert.equal(st.overlay, false); assert.equal(st.override, false);
    assert.equal(await page.evaluate(() => window.__aerotherm.scene.camera.fov), 62, "the camera's field of view is restored");
    // and the next flight starts clean
    await startMission(page, "first-delivery");
    assert.equal(await page.$$eval(".intro", (e) => e.length), 1, "one intro overlay");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("tutorial and relay: the intro waits, the tutorial card shows after it, the relay's warm drone is untouched", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: { "aerotherm.v1": JSON.stringify({ hangar: { done: true } }) }, intro: true });
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap("first-delivery"); });
    await page.click('#screen [data-a="begin"]');
    assert.equal(await page.$eval('#screen input[data-k="tutorial"]', (e) => e.checked), true);
    await page.click('#screen [data-act="go"]');
    await advance(page, 1);
    const vis = () => page.evaluate(() => { const c = document.querySelector("#hud .coach"); return !!c && c.getBoundingClientRect().height > 0; });
    assert.equal(await vis(), false, "the tutorial card is hidden during the intro");
    await advance(page, 6);
    assert.equal((await snap(page)).state, "play");
    assert.equal(await vis(), true, "and shows after it");
    assert.equal(await page.evaluate(() => window.__aerotherm.game.tutorial.stepId), "controls");
    // relay: the pre-warmed drone keeps its hand-over temperatures through the intro and lights
    await startMission(page, "fan-failure");
    const r0 = await snap(page);
    assert.ok(r0.temps[1] > 60, `ESC starts hot (${r0.temps[1]})`);
    await advance(page, 5);                                   // intro (4.1 s) and half the lights
    const r1 = await snap(page);
    assert.equal(r1.state, "play");
    assert.ok(r1.countdown > 0);
    assert.deepEqual(r1.temps, r0.temps);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("the camera never enters a building, and every intro ends on your drone", async () => {
    const page = await h.page({ width: 1440, height: 900, storage: RETURNING, intro: true });
    for (const id of FLIGHT_IDS) {
      await startMission(page, id);
      const r = await page.evaluate(() => {
        const A = window.__aerotherm, w = A.game.session.world, out = { inside: [], blocked: 0, samples: 0 };
        while (A.game.state === "intro") {
          A.advance(1 / 30);
          const c = A.scene.camera.position;
          if (A.game.state !== "intro") break;
          out.samples++;
          const v = A.scene.player.group.position.clone().project(A.scene.camera);
          out.drone = [v.x, v.y, v.z];
          if (c.y < w.groundHeight(c.x, c.z) + 0.5) out.inside.push([A.game.intro.cur.id, c.x.toFixed(1), c.y.toFixed(1), c.z.toFixed(1)]);
          // line of sight to the shot's subject
          const i = A.game.intro, sh = i.cur, u = Math.min(1, (i.t - sh.t0) / sh.dur);
          const L = sh.subject((sh.ease ?? ((x) => x))(u));
          if (L && !i.probe.sees(c, L)) out.blocked++;
        }
        return out;
      });
      assert.deepEqual(r.inside, [], `${id}: camera inside a solid`);
      assert.ok(r.blocked <= r.samples * 0.05, `${id}: view blocked in ${r.blocked} of ${r.samples} frames`);
      assert.ok(Math.abs(r.drone[0]) < 0.5 && Math.abs(r.drone[1]) < 0.9 && r.drone[2] < 1, `${id}: drone in frame at the end: ${r.drone}`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("reduced motion: a still shot with the card, no camera move", async () => {
    const page = await h.page({ storage: RETURNING, intro: true });
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await startMission(page, "street-race");
    await advance(page, 0.5);
    const a = await snap(page);
    const shots = await page.evaluate(() => window.__aerotherm.game.intro.shots.map((x) => x.id));
    assert.deepEqual(shots, ["still"]);
    await advance(page, 0.8);
    const b = await snap(page);
    assert.equal(b.state, "intro");
    assert.ok(Math.hypot(a.cam[0] - b.cam[0], a.cam[1] - b.cam[1], a.cam[2] - b.cam[2]) < 0.01, "camera still");
    await advance(page, 1);
    assert.equal((await snap(page)).state, "play");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  test("Test Lab: no intro and no lights", async () => {
    const page = await h.page({ storage: RETURNING, intro: true });
    await page.evaluate(() => { window.__aerotherm.toMenu(); window.__aerotherm.screens.roadmap(); });
    await page.click('#screen [data-a="lab"]');
    await page.click('#screen [data-act="go"]');
    const st = await snap(page);
    assert.equal(await page.evaluate(() => window.__aerotherm.game.session.mission.free), true);
    assert.equal(st.state, "play"); assert.equal(st.overlay, false); assert.equal(st.countdown, null);
    await page.keyboard.down("Space"); await advance(page, 1); await page.keyboard.up("Space");
    assert.ok((await snap(page)).pos[1] > 0.3, "takes off at once");
    assert.deepEqual(page.errors, []);
    await page.close();
  });
});

// ============================================================
// AeroTherm: game entry point and main loop.
// Physics runs at a fixed 60 Hz step (independent of frame rate);
// rendering runs once per animation frame.
// ============================================================

import { Music } from "./ui/music.js";
import * as THREE from "three";
import { GameScene } from "./render/scene.js";
import { Hud } from "./ui/hud.js";
import { Screens, progress } from "./ui/screens.js";
import { skinById } from "./sim/badges.js";
import { Input } from "./ui/input.js";
import { Session, DT } from "./sim/session.js";
import { TEST_RANGE, FLIGHTS } from "./sim/missions.js";
import { AIPilot } from "./sim/ai.js";
import { DivePilot } from "./sim/divePilot.js";
import { GameAudio } from "./ui/audio.js";
import { Tutorial } from "./ui/tutorial.js";
import { Intro } from "./render/intro.js";
import { Reveal } from "./render/reveal.js";
import { showHowto } from "./ui/howtoCard.js";
import { hasHowto } from "./sim/howto.js";
import { refitFor } from "./sim/refit.js";
import { FastForward, playFrame, fastForwardState, fastStick, ffLabel, FF_RATE } from "./sim/warp.js";
import { playDidYouKnow } from "./ui/cutscene.js";
import { slowWaterCard } from "./sim/didyouknow.js";

const canvas = document.getElementById("view");
const hudRoot = document.getElementById("hud");
const screenRoot = document.getElementById("screen");

function webglAvailable() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

if (!webglAvailable()) {
  document.getElementById("webgl-error").hidden = false;
} else {
  start();
}

function start() {
  const scene = new GameScene(canvas);
  const hud = new Hud(hudRoot, { onLabFocusDone: () => canvas.focus(), onEndTest: () => endTest(), onPause: () => pause(), onXray: () => toggleXray() });
  // Every flight starts in the Engineer view (all instruments). I hides
  // them for the current flight only; it is not remembered.
  hud.engineer = true;
  scene.skin = skinById(progress.skin());
  const audio = new GameAudio(progress);
  // Browsers allow sound only after a real gesture
  // Music needs the AudioContext, which exists only after a user gesture.
  // It plays through the bed bus, so cues duck it and mute silences it.
  let music = null;
  for (const ev of ["keydown", "pointerdown"]) window.addEventListener(ev, (e) => {
    if (!e.isTrusted) return;
    audio.unlock();
    if (audio.ctx && !music) { music = new Music(audio.ctx, audio.bed); music.setEnabled(!audio.muted); }
  }, { capture: true });
  const input = new Input(window);

  let manual = false; // set by the play-test hook: frames are driven by advance()
  let autopilot = null; // play-test hook: a computer pilot flies the player's drone
  const game = {
    state: "menu",       // menu | intro | howto | play | paused | reveal | results
    session: null,
    setup: null,         // { mission, opts } for restart
    accumulator: 0,
    finishedAt: null,
    ff: new FastForward(),   // fast-forward, flown by the player (sim/warp.js): armed by the slow-water card, Z toggles
    ffOn: false,             // playing fast this frame
  };
  // the fast-forward tag (top centre, under the objective): x6 faster than real, or real speed and why
  const ffEl = document.createElement("div");
  ffEl.className = "ff-tag";
  ffEl.hidden = true;

  const screens = new Screens(screenRoot, {
    startMission: (mission, opts) => beginFlight(mission, opts),
    menu: () => toMenu(),
    resume: () => resume(),
    // a restart skips the flyover (already seen) but keeps the start lights
    restart: () => beginFlight(game.setup.mission, game.setup.opts, { replay: true }),
    endTest: () => endTest(),
    setSkin: (skin) => scene.setSkin(skin),
    fullscreen: () => toggleFullscreen(),
    // a full-screen view (the 3D hangar) covers the game: stop drawing it
    setOverlay: (on) => { game.overlay = !!on; },
    toggleSound: () => { const m = audio.toggleMute(); music?.setEnabled(!m); return m; },
    isMuted: () => audio.muted,
    // the pause menu's How to play: the card over the pause screen
    howto: () => { if (game.state !== "paused" || game.howto) return; const s = game.session; game.howto = showHowto(s.mission, { action: "Back", onDone: () => { game.howto = null; if (game.state === "paused" && game.session === s) screens.pause(s); } }); },
    hasHowto: (m) => hasHowto(m),
  });

  // Full screen (also works inside the Streamlit page: its iframes allow it)
  function toggleFullscreen() {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen?.();
    else d.documentElement.requestFullscreen?.().catch(() => hud.toast?.("Full screen isn't available here", "", "warn", 3));
  }

  // Test Lab: the pilot ends the flight and goes straight to the results.
  function endTest() {
    const s = game.session;
    if (!s || !s.mission.free || s.done || !["play", "paused"].includes(game.state)) return;
    s.endTest();
    for (const e of s.events.splice(0)) hud.handleEvent(e);
    game.state = "results";
    hudRoot.hidden = true;
    screens.results(s);
  }

  // Menu background: the city with a parked drone, slowly orbited.
  // Menu backdrop ("attract mode"): each visit shows a different map, with
  // the drone hovering for real (props spin from the simulated rpm).
  // The five cities, each at its level's own start pad, air temperature
  // and time of day.
  // A postcard of each: the drone hovers above its start pad with the
  // city's hero landmark (a solid of that kind) behind it.
  const MENU_FOCUS = {
    "new-york": { kind: "liberty", hover: 30 },
    "san-francisco": { kind: "sf-gg-leg", hover: 26 },
    "los-angeles": { kind: "la-wheel", hover: 24 },
    paris: { kind: "eiffel", hover: 28 },
    giza: { kind: "giza-khafre", hover: 20 },
    atlantis: { kind: "trident", hover: 22 },
  };
  const MENU_SCENES = FLIGHTS.map((m) => ({ map: m.map, route: m.route, ambient: m.ambient, theme: m.theme, focus: MENU_FOCUS[m.map] ?? null }));
  let menuScene = -1;
  function toMenu() {
    endIntro();
    game.countdown = null;
    game.state = "menu";
    menuScene = (menuScene + 1) % MENU_SCENES.length;
    const ms = MENU_SCENES[menuScene];
    game.session = new Session({ ...TEST_RANGE, map: ms.map, route: ms.route, ambient: ms.ambient, theme: ms.theme }, { ambient: ms.ambient });
    // lift off to a hover (higher for a postcard, to see over the street)
    const hover = ms.focus?.hover ?? 8;
    for (let i = 0; i < 60 * 15 && game.session.player.flight.pos.y < hover; i++) game.session.step({ climb: 1 });
    for (let i = 0; i < 60 * 1.5; i++) game.session.step({});
    // the landmark's tallest solid (a statue is pedestal + figure, a tower many pieces)
    const lm = ms.focus && game.session.world.buildings.filter((b) => b.kind === ms.focus.kind).sort((a, b) => b.h - a.h)[0];
    game.menuFocus = lm ? { x: lm.x, z: lm.z, h: lm.h } : null;
    game.accumulator = 0;
    scene.load(game.session);
    hudRoot.hidden = true;
    screens.menu();
  }

  // Level intro (render/intro.js) and start lights. While the intro plays
  // the game is in the "intro" state: nothing is simulated, and any key
  // or click skips it. Test Lab flights have neither.
  let introsOn = true;
  const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function endIntro() { game.intro?.stop(); game.intro = null; endReveal(); }
  function skipIntro() { if (game.state === "intro") game.intro?.skip(); }

  // City reveal (render/reveal.js): after a won flight, the camera pulls
  // up off the drone and sweeps over the city before the results. Not
  // after a cut-out or crash (their red screen stays as it was), not in
  // the Test Lab. Any key or click skips to the results. While it plays
  // the game is in the "reveal" state; the finished session is not touched.
  let revealsOn = true;
  const REVEAL_DELAY = 1000;   // ms after the finish: the touch-down and its toast first
  function endReveal() { game.reveal?.stop(); game.reveal = null; }
  function showResults() {
    game.state = "results";
    hudRoot.hidden = true;
    screens.results(game.session);
  }
  function startReveal() {
    const s = game.session;
    game.revealed = true;
    game.state = "reveal";
    hudRoot.hidden = true;
    try {
      game.reveal = new Reveal({ scene, session: s, reduced: reducedMotion(), parent: document.body, before: screenRoot, onDone: () => { if (game.session === s && game.state === "reveal") showResults(); } });
    } catch (err) {
      // never strand a finished flight behind a broken reveal
      console.warn("City reveal failed; showing the results.", err);
      endReveal();
      scene.cameraOverride = null;
      document.querySelectorAll(".intro.reveal").forEach((e) => e.remove());
      showResults();
    }
  }
  function skipReveal() { if (game.state === "reveal") game.reveal?.skip(); }
  // The key or click that skips the reveal must not go on to press the
  // results screen's focused button (Space and Enter activate a button on
  // keyup / repeat; a click lands on whatever is under the pointer).
  let swallowKey = null, swallowClickUntil = 0;
  // Start lights: three lights a beat apart, then GO. Races take a full
  // second a light; other flights a quicker 0.6 s. Every drone is held
  // (the physics clock does not run) until GO.
  // "How to play" (sim/howto.js): the first time you fly a level, one card
  // on the start line before the lights (also in the pause menu). Nothing
  // is simulated while it is up. First Delivery's tutorial does this job
  // when it is on.
  let howtosOn = true;
  function startLights() {
    const m = game.session.mission;
    if (howtosOn && hasHowto(m) && !progress.howtoSeen(m.id) && !game.tutorial) {
      game.intro = null;
      game.state = "howto";
      hudRoot.hidden = false;
      progress.markHowtoSeen(m.id);
      const s = game.session;
      game.howto = showHowto(m, { onDone: () => { game.howto = null; if (game.session === s && game.state === "howto") goLights(); } });
      return;
    }
    goLights();
  }
  function goLights() {
    game.intro = null;
    game.state = "play";
    hudRoot.hidden = false;
    input.reset();
    game.beat = game.session.mission.rivals.length ? 1 : 0.6;
    game.countdown = 3 * game.beat;
    game.lightStage = 4;            // the first frame lights lamp 1 (and beeps)
    hud.setCountdown(game.countdown, game.beat);
    canvas.focus();
  }

  function beginFlight(mission, opts, { replay = false } = {}) {
    endIntro();
    game.howto?.remove(); game.howto = null;
    game.setup = { mission, opts };
    game.session = new Session(mission, opts);
    // the water level's drone wears its waterproof refit (opts.refit)
    scene.load(game.session, { refit: refitFor(mission, opts), drive: opts?.drive ?? game.session.drive });
    scene.setXray(false);
    hud.engineer = true;
    hud.build(game.session);
    game.tutorial = mission.id === "first-delivery" && opts?.tutorial
      ? new Tutorial(hudRoot, { hud, session: game.session, scene, onDone: () => progress.setTutorialDone() })
      : null;
    hudRoot.hidden = false;
    screens.clear();
    input.reset();
    game.accumulator = 0;
    game.finishedAt = null;
    game.ff = new FastForward();
    game.ffOn = false;
    game.slowCard = false;
    ffEl.hidden = true;
    game.revealed = false;
    game.countdown = null;
    hud.setCountdown(null);
    game.resumeTo = null;
    if (mission.free) { game.state = "play"; canvas.focus(); return; }
    if (introsOn && !replay) {
      game.state = "intro";
      hudRoot.hidden = true;
      try {
        game.intro = new Intro({ scene, session: game.session, reduced: reducedMotion(), parent: document.body, before: screenRoot, onDone: startLights });
      } catch (err) {
        // never strand a flight behind a broken intro: go straight to the lights
        console.warn("Level intro failed; starting without it.", err);
        scene.cameraOverride = null;
        document.querySelectorAll(".intro").forEach((e) => e.remove());
        startLights();
        return;
      }
      canvas.focus();
    } else startLights();
  }

  // The water level's slow-water card (sim/didyouknow.js): the flight
  // holds (nothing is simulated) until OK; then the autopilot is armed.
  let slowCardOn = true;
  function showSlowCard(s) {
    game.slowCard = true;
    game.state = "howto";
    playDidYouKnow(screenRoot, s.mission, {
      cards: [slowWaterCard({ rate: FF_RATE, drive: game.session.drive ?? "direct" })], finalLabel: "OK", skippable: false,
      onDone: () => { game.ff.armed = true; if (game.session === s && game.state === "howto") { game.state = "play"; input.reset(); canvas.focus(); } },
    });
  }
  function pause() {
    if (game.state !== "play" && game.state !== "intro" && game.state !== "reveal") return;
    game.resumeTo = game.state;   // a paused intro or reveal carries on where it was
    game.state = "paused";
    screens.pause(game.session);
  }
  function resume() {
    if (game.state !== "paused") return;
    screens.clear();
    input.reset();
    if (game.resumeTo === "reveal" && game.reveal) {
      game.resumeTo = null;
      if (game.reveal.done) showResults(); else game.state = "reveal";
      canvas.focus();
      return;
    }
    game.state = game.resumeTo === "intro" && game.intro ? "intro" : "play";
    game.resumeTo = null;
    canvas.focus();
  }

  // Key bindings
  const strategies = { Digit1: "Passive", Digit2: "Optimized", Digit3: "Continuous", Digit4: "Adaptive" };
  for (const [code, name] of Object.entries(strategies)) {
    input.on(code, () => {
      if (game.state !== "play") return;
      hud.setFans(name);
    });
  }
  input.on("KeyH", () => { if (game.state === "play") hud.toggleSide("balance"); });
  input.on("KeyT", () => { if (game.state === "play") hud.toggleSide("telemetry"); });
  input.on("KeyL", () => { if (game.state === "play") hud.toggleSide("lab"); });
  input.on("KeyG", () => { if (game.state === "play") hud.cycleChart(); });
  // X-ray: the drone goes see-through, parts coloured by temperature
  function toggleXray() { if (game.state !== "play") return; scene.setXray(!scene.player.xray); hud.setXrayState(scene.player.xray); }
  input.on("KeyX", () => toggleXray());
  input.on("KeyI", () => { if (game.state === "play" || game.state === "paused") hud.setEngineer(!hud.engineer); });
  input.on("KeyF", () => toggleFullscreen());
  input.on("KeyM", () => { const m = audio.toggleMute(); music?.setEnabled(!m); if (game.state === "play") hud.toast(m ? "Sound off" : "Sound on", "Press M to toggle.", "", 2); });
  input.on("KeyR", () => { if (game.state === "play") hud.radar.classList.toggle("off"); });
  // the water level: B floods or blows the ballast tank (races use B for boost)
  input.on("KeyB", () => {
    const p = game.session?.player;
    if (game.state !== "play" || !p?.toggleBallast || p.finished) return;
    const mode = p.toggleBallast();
    hud.toast(mode === "flood" ? "Ballast: flood" : "Ballast: blow", "", "", 1.6);
  });
  // preventDefault: otherwise the same key press goes on to "click" the
  // results screen's focused Fly again button and starts a new flight
  input.on("Enter", (e) => { if (game.state === "play" && game.session?.mission.free) { e.preventDefault?.(); endTest(); } });
  input.on("KeyC", () => { if (game.state === "play") scene.cameraMode = (scene.cameraMode + 1) % 3; });
  // the water level's fast-forward (once armed): Z turns it off and on
  input.on("KeyZ", () => { if (game.state === "play" && game.session?.mission.fastForward && game.ff.armed) game.ff.toggle(); });
  input.on("KeyP", () => (game.state === "play" ? pause() : game.state === "paused" ? resume() : null));
  input.on("Escape", () => (game.state === "play" ? pause() : game.state === "paused" ? resume() : null));
  // Skip the intro: any key (except M sound and F full screen, which keep
  // their jobs) or a click. The key is used up, so it doesn't also act in
  // flight (X would turn on x-ray, Esc would pause).
  const KEEP = new Set(["KeyM", "KeyF", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "Tab"]);
  window.addEventListener("keydown", (e) => {
    // the key that skipped the city reveal: its repeats are used up too
    if (swallowKey !== null && e.code === swallowKey) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if ((game.state !== "intro" && game.state !== "reveal") || KEEP.has(e.code) || e.target instanceof HTMLInputElement) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (game.state === "reveal") { swallowKey = e.code; skipReveal(); } else skipIntro();
  }, { capture: true });
  window.addEventListener("keyup", (e) => { if (swallowKey !== null && e.code === swallowKey) { e.preventDefault(); e.stopImmediatePropagation(); swallowKey = null; } }, { capture: true });
  window.addEventListener("pointerdown", (e) => {
    if ((game.state !== "intro" && game.state !== "reveal") || e.button !== 0) return;
    e.preventDefault();
    if (game.state === "reveal") { swallowClickUntil = performance.now() + 1000; skipReveal(); } else skipIntro();
  }, { capture: true });
  window.addEventListener("click", (e) => { if (performance.now() < swallowClickUntil) { e.preventDefault(); e.stopImmediatePropagation(); swallowClickUntil = 0; } }, { capture: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden && !manual) pause(); });
  // Esc in full screen only leaves full screen (the browser keeps that key),
  // so leaving full screen pauses; so does the game losing focus (a click
  // outside it on the website, another window).
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && !manual) pause(); });
  window.addEventListener("blur", () => { if (!manual) pause(); });

  // Screen-space projection for the gate marker
  const v3 = new THREE.Vector3();
  function project(p) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    v3.set(p.x, p.y, p.z).project(scene.camera);
    const behind = v3.z > 1;
    let x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
    if (behind) { x = w - x; y = h - y; }
    const margin = 40;
    const onScreen = !behind && x > margin && x < w - margin && y > margin && y < h - margin;
    if (onScreen) return { onScreen, x, y, behind };
    const cx = w / 2, cy = h / 2;
    let dx = x - cx, dy = y - cy;
    if (behind && Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
    const sx = (w / 2 - margin) / Math.abs(dx || 1e-6), sy = (h / 2 - margin) / Math.abs(dy || 1e-6);
    const k = Math.min(sx, sy);
    // rx, ry: the raw projection (in front of the camera), unclamped
    return { onScreen: false, behind, rx: x, ry: y, x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) + Math.PI / 2 };
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    scene.resize(w, h);
  }
  window.addEventListener("resize", resize);
  resize();

  let last = performance.now();
  let menuOrbit = 0;
  function frame(now) {
    const dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!manual) tick(dtReal, now);
    requestAnimationFrame(frame);
  }

  // One frame of the game: input -> fixed-step physics -> HUD -> render.
  function tick(dtReal, now) {
    const s = game.session;

    if (game.state === "intro" && s) game.intro?.update(dtReal);
    // the reveal runs its move, then drifts slowly behind the results
    if ((game.state === "reveal" || game.state === "results") && s) game.reveal?.update(dtReal);

    if (game.state === "play" && s) {
      let stick = input.update(dtReal);
      if (autopilot instanceof DivePilot) { /* flies every step (playFrame below) */ }
      else if (autopilot) { const g = s.guidance(); stick = autopilot.input(s.player, g.target, g.landing); }
      let simDt = dtReal;
      if (game.countdown !== null) {
        const before = game.countdown;
        game.countdown -= dtReal;
        const stage = game.countdown > 0 ? Math.min(3, Math.ceil(game.countdown / game.beat - 1e-9)) : 0;
        if (stage !== game.lightStage && game.lightStage > 0) audio.countdown(stage === 0);
        game.lightStage = stage;
        hud.setCountdown(game.countdown, game.beat);
        // the clock starts exactly at GO (only the part of this frame after it)
        simDt = game.countdown > 0 ? 0 : before > 0 ? -game.countdown : dtReal;
        if (game.countdown < -0.8) { game.countdown = null; hud.setCountdown(null); }
      }
      // fast-forward (sim/warp.js): the same fixed steps of sim time,
      // FF_RATE times as many per frame, the player flying (the yaw stick
      // scaled so a turn looks as at real time)
      const ff = game.ff.update(s).on, rate = ff ? FF_RATE : 1;
      const dive = autopilot instanceof DivePilot;
      if (dive) autopilot.rate = rate;
      game.accumulator = playFrame(s, game.accumulator, simDt, rate, (ss) => (dive ? autopilot.input(ss) : fastStick(stick, rate)), (ss) => fastForwardState(ss).on);
      // the tag, as things stand after the frame (it may have reached a quiz ring's zone in it)
      const after = fastForwardState(s), playing = ff && after.on;
      const label = ffLabel(playing, after.reason, game.ff.user, s.player.swim?.maxSpeed);
      if (ffEl.dataset.label !== label) { ffEl.dataset.label = label; ffEl.innerHTML = label; ffEl.classList.toggle("off", !playing); }
      ffEl.hidden = !(game.ff.armed && after.segment !== null);
      if (!ffEl.isConnected) hudRoot.append(ffEl);
      // a quiz card at the top (its question can run to two lines): the tag sits under it, not on its answers
      if (!ffEl.hidden) {
        const q = hudRoot.querySelector(".panel.quiz"), qr = q && !q.hidden && !q.classList.contains("low") ? q.getBoundingClientRect() : null;
        const top = qr && qr.height > 0 ? `${Math.round(qr.bottom - hudRoot.getBoundingClientRect().top + 8)}px` : "";
        if (ffEl.style.top !== top) ffEl.style.top = top;
      }
      game.ffOn = ff;
      // the first quiz gate passed: the slow-water card, then the autopilot (once a flight)
      if (s.mission.fastForward && !game.ff.armed && s.playerRacer.nextGate >= 1 && !s.done && !game.slowCard) {
        if (slowCardOn) showSlowCard(s);
        else { game.slowCard = true; game.ff.armed = true; }      // (tests: armed without the card)
      }
      for (const e of s.events.splice(0)) { hud.handleEvent(e); scene.handleEvent(e); audio.handleEvent(e); }
      game.tutorial?.update(now);
      {
        const r = s.player.lastRates, v = s.player.flight.vel;
        // a drone falling after a cut-out still has wind noise; the beep stops (the alarm has sounded)
        const p = s.player;
        audio.update({ rpm: r?.rpm ?? 0, throttle: r?.throttle ?? 0, fan: p.powerLost ? 0 : r?.fan_speed ?? 0, speed: Math.hypot(v.x, v.y, v.z), running: !p.finished || p.falling, margin: p.status === "parked" || p.finished ? Infinity : hud.heatMargin ?? Infinity });
        music?.setIntensity(Math.min(1, Math.max(0, (8 - (hud.heatMargin ?? Infinity)) / 8)));
      }
      if (s.done && game.finishedAt === null) game.finishedAt = now;
      // a won flight gets the city reveal a beat after the touch-down; a
      // cut-out holds its red screen a little longer before the results
      // (won: landed and delivered; not a cut-out, a crash or the clock running out)
      const won = s.player.status === "delivered" && !s.result?.failure;
      if (game.finishedAt !== null && won && revealsOn && !s.mission.free && !game.revealed && now - game.finishedAt > REVEAL_DELAY) startReveal();
      else if (game.finishedAt !== null && now - game.finishedAt > (s.result?.failure ? 3000 : 2200)) showResults();
    }

    if (game.state !== "play") audio.silence();
    music?.play(game.state === "play" || game.state === "paused" || game.state === "intro" || game.state === "howto" || game.state === "reveal" ? "flight" : "menu");
    if (s) {
      scene.update(dtReal);
      if (game.state === "menu") {
        // keep the menu drone hovering in place (real physics, fixed step)
        game.accumulator = Math.min(game.accumulator + dtReal, 0.25);
        while (game.accumulator >= DT) { s.step({}); game.accumulator -= DT; }
        menuOrbit += dtReal * 0.1;
        const d = scene.player.group.position;
        const F = game.menuFocus;
        if (F) {
          // Postcard: the camera just behind the drone, facing the landmark
          // (a slow sway), tilted up only as far as the landmark's top needs;
          // the drone sits right of centre and a little low, clear of the title.
          const yaw = Math.atan2(F.x - d.x, F.z - d.z) + Math.sin(menuOrbit * 2.2) * 0.16;
          const fx = Math.sin(yaw), fz = Math.cos(yaw), r = 2.4;
          const dist = Math.hypot(F.x - d.x, F.z - d.z) + r;
          const half = (scene.camera.fov / 2) * (Math.PI / 180);
          const e = Math.min(0.5, Math.max(0.03, Math.atan2(F.h - d.y, dist) - half * 0.72));
          const camY = d.y - r * Math.tan(e - 0.2);
          // the camera steps a little to the left of the drone-landmark line,
          // so the drone stands to the right of the landmark, not in front of it
          const off = 0.75;
          scene.camera.position.set(d.x - fx * r + fz * off, camY, d.z - fz * r - fx * off);
          const L = 10, side = L * Math.tan(0.1);           // aim a touch left: landmark centre-right, drone right
          const c = scene.camera.position;
          scene.camera.lookAt(c.x + fx * Math.cos(e) * L + fz * side, c.y + Math.sin(e) * L, c.z + fz * Math.cos(e) * L - fx * side);
        } else {
        const r = 1.6 + Math.sin(menuOrbit * 0.7) * 0.2;
        const cx = Math.sin(menuOrbit), cz = Math.cos(menuOrbit);
        scene.camera.position.set(d.x + cx * r, d.y + 0.38 + Math.sin(menuOrbit * 0.5) * 0.18, d.z + cz * r);
        // aim left of the drone along the camera's own right vector, so the
        // drone stays on the right of the screen (clear of the title) at
        // every point of the orbit
        const k = 0.34 * r;
        scene.camera.lookAt(d.x - cz * k, d.y + 0.02, d.z + cx * k);
        }
      }
      let inset = null;
      if (game.state === "play" || game.state === "paused" || game.state === "howto") {
        hud.update(project, now);
        const r = hud.insetRect();
        if (r) inset = { x: canvas.clientWidth - r.right - r.w, y: r.bottom, w: r.w, h: r.h };
      }
      if (!game.overlay) scene.render(inset);
    }
  }

  toMenu();
  requestAnimationFrame(frame);

  // Play-test hook: run the real per-frame code for `seconds` of game
  // time at 60 frames per second, independent of the display.
  let virtualNow = 0;
  function advance(seconds) {
    manual = true;
    if (!virtualNow) virtualNow = performance.now();
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { virtualNow += 1000 / 60; tick(1 / 60, virtualNow); }
  }
  window.__aerotherm = { setIntros: (on) => { introsOn = !!on; }, setSlowCard: (on) => { slowCardOn = !!on; }, setHowtos: (on) => { howtosOn = !!on; }, setCutscenes: (on) => { screens.cutscenesOn = !!on; }, skipIntro, setReveals: (on) => { revealsOn = !!on; }, skipReveal, music: () => music, audio, game, scene, hud, input, screens, progress, beginFlight, toMenu, endTest, advance, realtime: () => { manual = false; },
    autopilot: (on, opts = { aggression: 0.85, climbStyle: "paced", heatCaution: 8 }) => { autopilot = on ? new AIPilot(opts) : null; },
    // the water level's keyboard pilot (src/sim/divePilot.js), for the play-tests
    divePilot: (on, opts = {}) => { autopilot = on ? new DivePilot(opts) : null; },
    missionById: (id) => FLIGHTS.find((m) => m.id === id) ?? null, fastForwardState };
}

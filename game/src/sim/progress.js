// ============================================================
// Saved progress: best results, leaderboards, badges, lessons,
// hangar, skin, quiz record and Test Lab runs. Storage is injected
// so the same code runs in the browser (localStorage) and in tests.
// Corrupt or blocked storage never breaks the game.
// ============================================================

import { MISSIONS } from "./missions.js";
import { BADGES } from "./badges.js";

export const STORAGE_KEY = "aerotherm.v1";
// Saved data can name missions or badges a later version removed: they
// are kept in storage but never counted.
const MISSION_IDS = new Set(MISSIONS.map((m) => m.id));
const BADGE_IDS = new Set(BADGES.map((b) => b.id));
const MAX_TEST_RUNS = 6;
const MAX_BOARD = 8;

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

export function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

export class Progress {
  constructor(storage = memoryStorage()) {
    this.storage = storage;
  }

  load() {
    try {
      const d = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? "null");
      return d && typeof d === "object" && !Array.isArray(d) ? d : {};
    } catch { return {}; }
  }

  save(d) {
    try { this.storage.setItem(STORAGE_KEY, JSON.stringify(d)); return true; } catch { return false; }
  }

  update(fn) { const d = this.load(); const r = fn(d); return this.save(d) ? (r ?? true) : null; }

  // ---------------------------------------------------- missions
  best(id) { return this.load().best?.[id] ?? null; }
  board(id) { return this.load().boards?.[id] ?? []; }
  totalStars() { return Object.entries(this.load().best ?? {}).reduce((a, [id, b]) => a + (MISSION_IDS.has(id) ? b.stars ?? 0 : 0), 0); }

  record(id, result) {
    const stars = result.stars.filter((s) => s.earned).length;
    this.update((d) => {
      d.best ??= {};
      const prev = d.best[id];
      if (!prev || stars > prev.stars || (stars === prev.stars && result.total > prev.total)) d.best[id] = { stars, total: result.total };
      d.flights = (d.flights ?? 0) + 1;
    });
  }

  addToBoard(id, entry) {
    return this.update((d) => {
      d.boards ??= {};
      const list = (d.boards[id] ?? []).concat([entry]).sort((a, b) => b.total - a.total).slice(0, MAX_BOARD);
      d.boards[id] = list;
      return list;
    });
  }

  // ---------------------------------------------------- learning
  quizCorrectIds() { return this.load().quizCorrect ?? []; }
  recordQuiz(ids) {
    this.update((d) => { d.quizCorrect = [...new Set([...(d.quizCorrect ?? []), ...ids])]; });
  }

  lessonsDone() { return this.load().lessons ?? {}; }
  completeLesson(id) { this.update((d) => { d.lessons ??= {}; d.lessons[id] = true; }); }

  hangar() { return this.load().hangar ?? { done: false, perfect: false }; }
  completeHangar(mistakes) {
    this.update((d) => { const h = d.hangar ?? {}; d.hangar = { done: true, perfect: !!h.perfect || mistakes === 0 }; });
  }

  // ---------------------------------------------------- badges
  badges() { return Object.fromEntries(Object.entries(this.load().badges ?? {}).filter(([id]) => BADGE_IDS.has(id))); }
  hasBadge(id) { return !!this.badges()[id]; }
  // Returns the ids that were new.
  award(ids) {
    const fresh = [];
    const saved = this.update((d) => {
      d.badges ??= {};
      for (const id of ids) if (!d.badges[id]) { d.badges[id] = new Date().toISOString().slice(0, 10); fresh.push(id); }
    });
    return saved === null ? [] : fresh; // nothing claimed if it could not be saved
  }

  // ---------------------------------------------------- "did you know?" cutscenes
  // Seen once per level (src/ui/cutscene.js); replaying never un-sees it.
  // A corrupt entry (not a plain object) reads as "nothing seen".
  dykSeenMap() { const s = this.load().dykSeen; return s && typeof s === "object" && !Array.isArray(s) ? s : {}; }
  dykSeen(id) { return this.dykSeenMap()[id] === true; }
  // "How to play" cards seen (src/sim/howto.js), same shape as dykSeen
  howtoSeen(id) { const s = this.load().howtoSeen; return !!s && typeof s === "object" && !Array.isArray(s) && s[id] === true; }
  markHowtoSeen(id) {
    return this.update((d) => {
      if (!d.howtoSeen || typeof d.howtoSeen !== "object" || Array.isArray(d.howtoSeen)) d.howtoSeen = {};
      d.howtoSeen[id] = true;
    }) !== null;
  }
  markDykSeen(id) {
    return this.update((d) => {
      if (!d.dykSeen || typeof d.dykSeen !== "object" || Array.isArray(d.dykSeen)) d.dykSeen = {};
      d.dykSeen[id] = true;
    }) !== null;
  }

  // ---------------------------------------------------- tutorial
  tutorialDone() { return !!this.load().tutorialDone; }
  setTutorialDone() { this.update((d) => { d.tutorialDone = true; }); }

  // ---------------------------------------------------- sound
  engineerView() { return !!this.load().engineerView; }
  setEngineerView(on) { this.update((d) => { d.engineerView = !!on; }); }
  unlockAll() { return !!this.load().unlockAll; }
  setUnlockAll(on) { this.update((d) => { d.unlockAll = !!on; }); }
  muted() { return !!this.load().muted; }
  setMuted(on) { this.update((d) => { d.muted = !!on; }); }

  // ---------------------------------------------------- skins
  skin() { return this.load().skin ?? "courier"; }
  setSkin(id) { this.update((d) => { d.skin = id; }); }

  // ---------------------------------------------------- test lab
  testRuns() { return this.load().testRuns ?? []; }
  addTestRun(run) {
    return this.update((d) => {
      d.testRuns = [...(d.testRuns ?? []), run].slice(-MAX_TEST_RUNS);
      d.testRunCount = (d.testRunCount ?? 0) + 1;
      return d.testRuns;
    });
  }
  testRunCount() { return this.load().testRunCount ?? 0; }

  reset() { try { this.storage.removeItem(STORAGE_KEY); } catch { /* ignore */ } }
}

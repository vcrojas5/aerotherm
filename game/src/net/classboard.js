// ============================================================
// Class leaderboard. When the game runs inside the AeroTherm
// website as a Streamlit custom component, saved scores also go to
// the website, which keeps one shared board per mission for the
// whole class. Anywhere else (the standalone file, st.iframe, the
// tests) this module does nothing and the game keeps its local
// boards.
//
// Streamlit's component protocol (v1), as implemented by Streamlit
// 1.68's frontend (ComponentInstance and ComponentRegistry):
//   game -> page {isStreamlitMessage: true, type: "streamlit:componentReady", apiVersion: 1}
//                {isStreamlitMessage: true, type: "streamlit:setComponentValue", value, dataType: "json"}
//   page -> game {type: "streamlit:render", args, dfs, disabled, theme}
// The page only listens to its component's own iframe window, and
// keeps the iframe hidden until componentReady arrives. Streamlit
// adds ?streamlitUrl=<page origin + path> to the component's URL,
// which is how the game knows it is the component.
//
// Scores travel as {submissions: [{nonce, missionId, entry}], n}.
// The website answers in the next render's args:
//   boards:  {missionId: [entry, ...]} best first
//   results: {nonce: "ok" | "rejected" | "error"}
// A submission stays pending (and is sent again) until the website
// answers for its nonce, so one lost rerun doesn't lose a score.
// ============================================================

const MAX_BOARD = 8; // same length as the local board (sim/progress.js)
const RESEND_MS = [3000, 6000, 12000, 24000];

// The website's page (its window and origin), or null when the game
// isn't its component.
function findSite() {
  try {
    if (typeof window === "undefined" || window.parent === window) return null;
    const url = new URLSearchParams(window.location.search).get("streamlitUrl");
    return url ? { page: window.parent, origin: new URL(url).origin } : null;
  } catch { return null; }
}

const site = findSite();

// true when the game is the website's component
export const embedded = site !== null;

let boards = null; // last boards from the website, null until the first render
const pending = new Map(); // nonce -> {nonce, missionId, entry}
const results = new Map(); // nonce -> "ok" | "rejected" | "error"
const listeners = new Set();
let sent = 0;
let tries = 0;
let resendTimer = null;

function post(type, data = {}) {
  try { site.page.postMessage({ isStreamlitMessage: true, type, ...data }, site.origin); } catch { /* page gone */ }
}

function sendPending() {
  clearTimeout(resendTimer);
  if (!pending.size) { tries = 0; return; }
  post("streamlit:setComponentValue", { value: { submissions: [...pending.values()], n: ++sent }, dataType: "json" });
  const wait = RESEND_MS[Math.min(tries++, RESEND_MS.length - 1)];
  resendTimer = setTimeout(sendPending, wait);
}

const isEntry = (e) => e && typeof e === "object" && typeof e.name === "string" && Number.isFinite(e.total) && Number.isFinite(e.time);

function readBoards(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  const out = {};
  for (const [id, list] of Object.entries(b)) if (Array.isArray(list)) out[id] = list.filter(isEntry);
  return out;
}

function fire() {
  for (const cb of [...listeners]) {
    try { cb(boards); } catch (e) { console.error(e); }
  }
}

function onMessage(ev) {
  if (ev.source !== site.page || ev.origin !== site.origin) return;
  const d = ev.data;
  if (!d || d.type !== "streamlit:render" || !d.args || typeof d.args !== "object") return;
  const { args } = d;
  let answered = false;
  if (args.results && typeof args.results === "object") {
    for (const [nonce, status] of Object.entries(args.results)) {
      if (pending.delete(nonce)) { results.set(nonce, String(status)); answered = true; }
    }
  }
  if (answered && !pending.size) { clearTimeout(resendTimer); tries = 0; }
  const next = readBoards(args.boards);
  if (next) boards = next;
  if (next || answered) fire();
}

// Send one saved score to the class board. `entry` has the local
// board's shape: {name, total, time, stars, strategy, grade, date}.
// Returns the submission's nonce (for statusOf), or null (and does
// nothing) when not embedded.
export function submit(missionId, entry) {
  if (!embedded || typeof missionId !== "string" || !isEntry(entry)) return null;
  const nonce = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const { name, total, time, stars, strategy, grade, date } = entry;
  pending.set(nonce, { nonce, missionId, entry: { name, total, time, stars, strategy, grade, date } });
  tries = 0;
  sendPending();
  fire(); // the pending score shows on the board right away
  return nonce;
}

// The class board for a mission, best first, with this player's
// not-yet-confirmed scores merged in. null when not embedded or
// before the website has sent the boards (show the local board).
export function boardFor(missionId) {
  if (!embedded || !boards) return null;
  const list = [...(boards[missionId] ?? [])];
  for (const p of pending.values()) if (p.missionId === missionId) list.push(p.entry);
  return list.sort((a, b) => b.total - a.total).slice(0, MAX_BOARD);
}

// cb(boards) runs whenever new boards arrive (or a score is sent or
// answered). Returns a function that removes cb.
export function onChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// "ok", "rejected", "error", "pending" or null (unknown nonce)
export function statusOf(nonce) {
  return pending.has(nonce) ? "pending" : results.get(nonce) ?? null;
}

if (embedded) {
  window.addEventListener("message", onMessage);
  post("streamlit:componentReady", { apiVersion: 1 });
  // for tests and debugging
  window.__aerothermClassboard = { submit, boardFor, onChange, statusOf, boards: () => boards, pending: () => [...pending.values()] };
}

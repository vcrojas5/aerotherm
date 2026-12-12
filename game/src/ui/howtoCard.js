// ============================================================
// The "How to play" card (content: src/sim/howto.js). It sits over the
// 3D view on the start line, before the start lights: the situation, the
// keys that matter in this level, how the level ends badly, and the one
// trade-off. Space, Enter, Esc or the button close it.
// ============================================================

import { howTo } from "../sim/howto.js";
import { icon } from "./icons.js";

const GUARD_MS = 300;   // the key that skipped the intro must not also close this
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// "Space / Shift" -> two keys with a slash between; "1 – 4" -> a range
const keyHtml = (k) => k.split(" ").map((x) => (["/", "–"].includes(x) ? `<i>${x}</i>` : `<kbd>${esc(x)}</kbd>`)).join("");

export function showHowto(mission, { onDone = () => {}, parent = document.body, action = "Ready" } = {}) {
  const h = howTo(mission);
  if (!h) { onDone(); return null; }
  const el = document.createElement("div");
  el.className = "howto";
  el.innerHTML = `
    <div class="ht-card" role="dialog" aria-modal="true" aria-labelledby="ht-title">
      <div class="ht-kick">How to play</div>
      <h2 id="ht-title">${esc(h.title)}</h2>
      <p class="ht-sit">${esc(h.situation)}</p>
      <div class="ht-keys">${h.keys.map(([k, t]) => `<div class="ht-key"><div class="ht-k">${keyHtml(k)}</div><span>${esc(t)}</span></div>`).join("")}</div>
      <div class="ht-lose">${icon("warn", "ico")}<span>${esc(h.lose)}</span></div>
      <div class="ht-tip"><b>Tip</b><span>${esc(h.tip)}</span></div>
      <button class="btn primary ht-go" data-a="howto-go">${action === "Ready" ? "Start countdown" : esc(action)} <kbd>Space</kbd></button>
    </div>`;
  parent.append(el);
  const opened = performance.now();
  let closed = false;
  const remove = () => {
    if (closed) return false;
    closed = true;
    window.removeEventListener("keydown", onKey, true);
    el.remove();
    return true;
  };
  const close = () => { if (remove()) onDone(); };
  // While the card is up it owns the keyboard: nothing reaches the game
  // (or a pause menu underneath). M and F keep their jobs.
  function onKey(e) {
    if (e.code === "KeyM" || e.code === "KeyF") return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || performance.now() - opened < GUARD_MS) return;
    if (["Space", "Enter", "NumpadEnter", "Escape"].includes(e.code)) close();
  }
  window.addEventListener("keydown", onKey, true);
  el.querySelector(".ht-go").addEventListener("click", close);
  el.querySelector(".ht-go").focus({ preventScroll: true });
  return { el, close, remove };
}

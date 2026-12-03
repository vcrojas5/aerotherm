// The class leaderboard link (src/net/classboard.js): the Streamlit
// component messages it sends and accepts, with a stand-in for the
// website's page. test-browser/streamlit.test.js runs it for real.

import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FLIGHTS } from "../src/sim/missions.js";

const SITE = "http://localhost:8501";
let n = 0;

// A fresh copy of the module in a fake frame. embedded: the frame is
// the website's component (has a parent and ?streamlitUrl=...).
async function load({ embedded = true, search = `?streamlitUrl=${encodeURIComponent(`${SITE}/`)}` } = {}) {
  const sent = [];
  let listener = null;
  const parent = { postMessage: (data, origin) => sent.push({ data, origin }) };
  const win = { location: { search }, addEventListener: (type, fn) => { if (type === "message") listener = fn; } };
  win.parent = embedded ? parent : win;
  globalThis.window = win;
  try {
    const cb = await import(`../src/net/classboard.js?copy=${++n}`);
    const render = (args, { source = parent, origin = SITE } = {}) => listener?.({ source, origin, data: { type: "streamlit:render", args, dfs: [], disabled: false, theme: {} } });
    return { cb, sent, render, win };
  } finally { delete globalThis.window; }
}

const entry = (name, total, extra = {}) => ({ name, total, time: 120.5, stars: 2, strategy: "Optimized", grade: 80, date: "2026-12-02", ...extra });

test("standalone (no window, or not the component): does nothing, boards stay local", async () => {
  const plain = await import("../src/net/classboard.js?copy=node");
  assert.equal(plain.embedded, false);
  assert.equal(plain.submit("first-delivery", entry("A", 1)), null);
  assert.equal(plain.boardFor("first-delivery"), null);
  for (const opts of [{ embedded: false }, { search: "" }, { search: "?streamlitUrl=not%20a%20url" }]) {
    const { cb, sent } = await load(opts);
    assert.equal(cb.embedded, false, JSON.stringify(opts));
    assert.equal(cb.submit("first-delivery", entry("A", 1)), null);
    assert.deepEqual(sent, []);
  }
});

test("embedded: says componentReady (API v1) to the page's origin", async () => {
  const { cb, sent, win } = await load();
  assert.equal(cb.embedded, true);
  assert.deepEqual(sent, [{ data: { isStreamlitMessage: true, type: "streamlit:componentReady", apiVersion: 1 }, origin: SITE }]);
  assert.equal(typeof win.__aerothermClassboard.submit, "function");
});

test("submit sends setComponentValue (json) with every pending score; the site's answer clears it", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { cb, sent, render } = await load();
    sent.length = 0;
    const a = cb.submit("first-delivery", { ...entry("Ana", 900), extra: "dropped" });
    assert.match(a, /^[A-Za-z0-9-]{8,64}$/);
    assert.equal(sent.length, 1);
    const msg = sent[0].data;
    assert.equal(msg.isStreamlitMessage, true);
    assert.equal(msg.type, "streamlit:setComponentValue");
    assert.equal(msg.dataType, "json");
    assert.deepEqual(msg.value.submissions, [{ nonce: a, missionId: "first-delivery", entry: entry("Ana", 900) }]);
    assert.equal(cb.statusOf(a), "pending");

    // a second score goes with the first, which is still unanswered
    const b = cb.submit("street-race", entry("Ben", 500));
    assert.deepEqual(sent[1].data.value.submissions.map((s) => s.nonce), [a, b]);
    assert.notEqual(sent[1].data.value.n, sent[0].data.value.n, "each send is a new value (a rerun)");

    // no answer: sent again after 3 s
    mock.timers.tick(3000);
    assert.equal(sent.length, 3);
    render({ boards: {}, results: { [a]: "ok", [b]: "rejected" } });
    assert.equal(cb.statusOf(a), "ok");
    assert.equal(cb.statusOf(b), "rejected");
    assert.equal(cb.statusOf("unknown-nonce"), null);
    mock.timers.tick(60000);
    assert.equal(sent.length, 3, "nothing left to resend");
  } finally { mock.timers.reset(); }
});

test("boardFor: the site's board, best first, with unconfirmed scores merged in; onChange fires", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { cb, render } = await load();
    assert.equal(cb.boardFor("first-delivery"), null, "nothing until the first render");
    const seen = [];
    const off = cb.onChange((boards) => seen.push(boards));
    const site = Array.from({ length: 8 }, (_, i) => entry(`P${i}`, 1000 - i * 100));
    render({ boards: { "first-delivery": [...site, { bad: true }] }, results: {} });
    assert.equal(seen.length, 1);
    assert.deepEqual(cb.boardFor("first-delivery").map((e) => e.name), site.map((e) => e.name), "malformed rows dropped");
    assert.deepEqual(cb.boardFor("street-race"), []);

    const mine = entry("Me", 650);
    cb.submit("first-delivery", mine);
    const list = cb.boardFor("first-delivery");
    assert.equal(list.length, 8, "kept to the board length");
    assert.equal(list.indexOf(list.find((e) => e.name === "Me")), 4);
    assert.equal(seen.length, 2, "a pending score is shown at once");

    off();
    render({ boards: { "first-delivery": site }, results: {} });
    assert.equal(seen.length, 2, "unsubscribed");
  } finally { mock.timers.reset(); }
});

test("ignores messages that aren't the page's render", async () => {
  const { cb, render } = await load();
  render({ boards: { "first-delivery": [entry("X", 1)] } }, { source: {} });
  render({ boards: { "first-delivery": [entry("X", 1)] } }, { origin: "https://evil.example" });
  render(null);
  render({ boards: [] });
  assert.equal(cb.boardFor("first-delivery"), null);
});

test("the website's mission list matches the game's", { skip: !existsSync(new URL("../../aerotherm.py", import.meta.url)) && "aerotherm.py not next to the game" }, () => {
  const py = readFileSync(new URL("../../aerotherm.py", import.meta.url), "utf8");
  const block = py.match(/GAME_MISSIONS = \{([\s\S]*?)\}/)[1];
  const site = [...block.matchAll(/"([^"]+)":\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]);
  // the workshop (FT-05) has no flight to put on a leaderboard
  const game = FLIGHTS.map((m) => [m.id, m.title]);
  assert.deepEqual(site, game, "update GAME_MISSIONS in aerotherm.py");
});

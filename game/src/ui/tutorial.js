// ============================================================
// Step-by-step tutorial for First Delivery. It opens with every flight
// key on one big card while the drone is on the pad; each step finishes when
// the player actually does it (reads the live session, the HUD and
// the scene); the related HUD element is highlighted meanwhile.
// It never changes the physics or the mission.
// ============================================================

const STEPS = [
  // First, every flight key at once, big, while the drone sits on the pad.
  // It goes away as soon as the player is up and moving, so it never
  // sits over the gates (a separate "turn" step used to linger into the
  // first quiz leg and cover the answer rings).
  { id: "controls", big: true, title: "How to fly",
    body: `<div class="keys-big">
      <div><kbd>Space</kbd></div><div>Hold to take off and climb</div>
      <div><kbd>Shift</kbd></div><div>Descend</div>
      <div><kbd>W</kbd> <kbd>S</kbd></div><div>Fly forward, brake and back up</div>
      <div><kbd>Q</kbd> <kbd>E</kbd></div><div>Turn (or the arrow keys)</div>
      <div><kbd>A</kbd> <kbd>D</kbd></div><div>Slide sideways</div>
    </div><div class="big-foot">Take off, then fly up Fifth Avenue to the Statue of Liberty.</div>`,
    focus: null,
    done: (c) => c.s.player.flight.airborne && c.s.player.flight.pos.y > 4 && Math.hypot(c.s.player.flight.vel.x, c.s.player.flight.vel.z) > 5 },
  // every level starts with a pickup: the same winch everywhere
  { id: "pickup", title: "Pick up the medicine", body: "The gold pad at her feet: hover low over it, or land on it, and hold still for 3 seconds while the winch works. The cyan arrows point the way.", focus: ".hud-objective",
    done: (c) => c.s.taskIndex >= 1 },
  { id: "gate", title: "Quiz gates", body: "Now back down Fifth Avenue to the rings. Every gate asks a question: fly through the ring with the right answer, A, B or C.", focus: ".quiz",
    done: (c) => c.s.playerRacer.nextGate >= 1 },
  { id: "gauge", title: "Watch the heat", body: "This drone shows every part's heat, live from the thermal model. If any part reaches its limit, it cuts out and you fall.", focus: ".drone-dia",
    done: (c) => c.elapsed > 7 },
  { id: "telemetry", title: "Live telemetry", body: "Press <kbd>T</kbd> for every reading the model computes: thrust, pressure, heat in and out. <kbd>T</kbd> again closes it.", focus: null,
    done: (c) => c.hud.side === "telemetry" },
  { id: "free", title: "You've got it", body: "Keep going through the gates. Keys <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> set the fans to off, auto or max. <kbd>I</kbd> shows every instrument.", focus: ".statusbar .sb-fans",
    done: (c) => c.s.playerRacer.nextGate >= c.s.world.gates.length },
  { id: "land", title: "Drop it at the hospital", body: "Fly over the hospital roof and let down into the green zone (hold <kbd>Shift</kbd>): hover low or land on the H pad for 3 seconds.", focus: ".hud-objective",
    done: (c) => c.s.player.status === "delivered" },
];

export class Tutorial {
  constructor(root, { hud, session, scene, onDone }) {
    this.hud = hud; this.s = session; this.scene = scene; this.onDone = onDone;
    this.i = 0;
    this.stepStart = null;
    this.turned = 0;
    this.lastYaw = session.player.flight.yaw;
    this.root = root;
    this.card = document.createElement("div");
    this.card.className = "panel coach";
    this.card.setAttribute("role", "status");
    this.card.setAttribute("aria-live", "polite");
    root.append(this.card);
    this.render();
  }

  get finished() { return this.i >= STEPS.length; }

  render() {
    const st = STEPS[this.i];
    document.querySelectorAll(".coach-focus").forEach((e) => e.classList.remove("coach-focus"));
    if (!st) { this.root.classList.remove("tut-big"); this.card.remove(); return; }
    this.card.innerHTML = `<div class="coach-step">Tutorial · step ${this.i + 1} of ${STEPS.length}</div><div class="coach-title">${st.title}</div><div class="coach-body">${st.body}</div>`;
    this.card.classList.toggle("big", !!st.big);
    // the big card already says how to take off: hide the HUD's own prompt
    this.root.classList.toggle("tut-big", !!st.big);
    this.card.classList.remove("in"); void this.card.offsetWidth; this.card.classList.add("in");
  }

  update(now) {
    if (this.finished) return;
    const st = STEPS[this.i];
    if (this.stepStart === null) this.stepStart = now;
    const f = this.s.player.flight;
    let dy = f.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.turned += Math.abs(dy); this.lastYaw = f.yaw;
    if (st.focus) document.querySelector(`#hud ${st.focus}`)?.classList.add("coach-focus");
    // One prompt at a time: while a quiz card shows (only as its gate draws
    // near), the coach card steps out of the way (#hud.quiz-up, set by the
    // HUD in the same frame) and comes back after the gate. Stacked under
    // the quiz card it covered the street, the landmarks and the rings.
    const ctx = { s: this.s, hud: this.hud, turned: this.turned, elapsed: (now - this.stepStart) / 1000 };
    if (st.done(ctx)) {
      this.i += 1; this.stepStart = now; this.turned = 0;
      this.render();
      if (this.finished) this.onDone?.();
    }
  }

  get stepId() { return STEPS[this.i]?.id ?? null; }

  remove() { this.root.classList.remove("tut-big"); this.card.remove(); document.querySelectorAll(".coach-focus").forEach((e) => e.classList.remove("coach-focus")); }
}

export const TUTORIAL_STEPS = STEPS.map((s) => s.id);

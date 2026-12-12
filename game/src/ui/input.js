// Keyboard + gamepad input -> smoothed stick values in [-1, 1].

const AXES = {
  forward: { pos: ["KeyW", "ArrowUp"], neg: ["KeyS", "ArrowDown"] },
  right: { pos: ["KeyD"], neg: ["KeyA"] },
  yaw: { pos: ["ArrowLeft", "KeyQ"], neg: ["ArrowRight", "KeyE"] }, // +yaw turns left (counter-clockwise from above)
  climb: { pos: ["Space"], neg: ["ShiftLeft", "ShiftRight"] },
};
export const RAMP = 1 / 0.18; // full deflection in 0.18 s

// Gamepad, W3C "standard" mapping: axes 0/1 = left stick x/y, 2/3 =
// right stick x/y, with y positive downwards. Left stick flies (forward,
// slide), right stick turns and climbs, like W/A/S/D plus the arrows.
// Each stick gets a scaled radial dead zone: inside DEADZONE it reads 0,
// outside it the magnitude is rescaled to 0..1 so the response starts
// smoothly and diagonals are not snapped to the axes.
export const DEADZONE = 0.15;
export function radialDeadzone(x, y, dz = DEADZONE) {
  const m = Math.hypot(x, y);
  if (m < dz) return [0, 0];
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return [x * k, y * k];
}
export function padSticks(a) {
  const [lx, ly] = radialDeadzone(a[0] ?? 0, a[1] ?? 0);
  const [rx, ry] = radialDeadzone(a[2] ?? 0, a[3] ?? 0);
  return { forward: -ly, right: lx, yaw: -rx, climb: -ry };
}

export class Input {
  constructor(target = window) {
    this.down = new Set();
    this.value = { forward: 0, right: 0, yaw: 0, climb: 0 };
    this.handlers = new Map();
    target.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        if (e.target instanceof Element && e.target.closest("[data-native-keys]")) return;
        e.preventDefault();
      }
      if (!e.repeat) this.handlers.get(e.code)?.(e);
      this.down.add(e.code);
    });
    target.addEventListener("keyup", (e) => this.down.delete(e.code));
    this.mouseEnabled = true;
    this.turnSeconds = 0;
    target.addEventListener("blur", () => this.reset());
  }

  // Collect horizontal motion only over the flight view. A small capped
  // queue bridges frames without a physics step and limits overshoot.
  bindMouse(canvas, active) {
    canvas.addEventListener("mousemove", (e) => {
      if (e.buttons || !this.mouseEnabled || !active()) { this.turnSeconds = 0; return; }
      const dx = e.movementX || 0;
      if (dx * this.turnSeconds > 0) this.turnSeconds = 0;
      this.turnSeconds = Math.max(-0.12, Math.min(0.12, this.turnSeconds - dx / 400));
    });
    const stop = () => { this.turnSeconds = 0; };
    canvas.addEventListener("mousedown", stop);
    canvas.addEventListener("mouseleave", stop);
  }

  withMouse(stick, dt) {
    if (!this.turnSeconds) return stick;
    if (stick.yaw || !this.mouseEnabled) { this.turnSeconds = 0; return stick; }
    const use = Math.max(-dt, Math.min(dt, this.turnSeconds));
    this.turnSeconds -= use;
    return { ...stick, yaw: use / dt };
  }

  on(code, fn) { this.handlers.set(code, fn); }

  update(dt) {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected);
    const padVals = pad ? padSticks(pad.axes) : null;
    for (const [axis, keys] of Object.entries(AXES)) {
      let want = (keys.pos.some((k) => this.down.has(k)) ? 1 : 0) - (keys.neg.some((k) => this.down.has(k)) ? 1 : 0);
      if (padVals && padVals[axis]) want = padVals[axis];
      const v = this.value[axis];
      const step = RAMP * dt;
      this.value[axis] = Math.abs(want - v) <= step ? want : v + Math.sign(want - v) * step;
    }
    // boost (races): hold B, or the gamepad's A button
    return { ...this.value, boost: this.down.has("KeyB") || !!pad?.buttons?.[0]?.pressed };
  }

  reset() { this.turnSeconds = 0; this.down.clear(); for (const k of Object.keys(this.value)) this.value[k] = 0; }
}

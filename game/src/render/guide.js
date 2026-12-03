// ============================================================
// Course guidance geometry (pure: no DOM, no three.js), shared by
// the 3D guide chevrons (render/fx.js) and the HUD's turn cue and
// off-screen arrow (ui/hud.js). Unit-tested in test/guide.test.js.
//
// Conventions as in physics/flight.js: yaw 0 faces -z, and the
// drone's right is +x at yaw 0.
// ============================================================

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Signed bearing of a target from a drone heading `yaw`, in radians:
// 0 dead ahead, positive to the right, negative to the left, ±π behind.
export function bearing(yaw, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const fw = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const rt = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return Math.atan2(rt, fw);
}

// The turn cue for a bearing: null (roughly ahead), "right", "left" or
// "around". `prev` is the cue shown last frame: entering a cue needs a
// bigger angle than keeping it (hysteresis), so it doesn't flicker on
// and off while the drone swings across the threshold.
export const TURN_ON = 32, TURN_OFF = 22, AROUND_ON = 130, AROUND_OFF = 110;   // degrees
export function turnCue(b, prev = null) {
  const a = (Math.abs(b) * 180) / Math.PI;
  if (a > (prev === "around" ? AROUND_OFF : AROUND_ON)) return "around";
  if (a <= (prev === null ? TURN_ON : TURN_OFF)) return null;   // a cue showing stays down to TURN_OFF
  return b > 0 ? "right" : "left";
}

// The guide path: a cubic Bezier from the drone to `end` that leaves
// along the drone's heading and arrives along `endDir` (a gate's
// direction of travel), so right after a gate it bends round the corner
// into the next street, like a racing line. The heading handle is short
// (a multirotor turns on the spot), the arrival handle longer, so the
// path lines up with the street well before the gate.
// Returns { pts, tan, len, total }: samples, unit tangents and the
// cumulative arc length at each sample.
export function guidePath(from, yaw, end, endDir, samples = 48) {
  const D = Math.hypot(end.x - from.x, end.z - from.z);
  const c0 = clamp(D * 0.2, 5, 14), c1 = clamp(D * 0.35, 4, 30);
  const P0 = from, P3 = end;
  const P1 = { x: from.x - Math.sin(yaw) * c0, y: from.y, z: from.z - Math.cos(yaw) * c0 };
  const P2 = { x: end.x - endDir.x * c1, y: end.y, z: end.z - endDir.z * c1 };
  const pts = [], tan = [], len = [];
  let total = 0;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples, u = 1 - t;
    const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
    const p = {
      x: b0 * P0.x + b1 * P1.x + b2 * P2.x + b3 * P3.x,
      y: b0 * P0.y + b1 * P1.y + b2 * P2.y + b3 * P3.y,
      z: b0 * P0.z + b1 * P1.z + b2 * P2.z + b3 * P3.z,
    };
    // derivative of the cubic
    const d0 = 3 * u * u, d1 = 6 * u * t, d2 = 3 * t * t;
    let tx = d0 * (P1.x - P0.x) + d1 * (P2.x - P1.x) + d2 * (P3.x - P2.x);
    let ty = d0 * (P1.y - P0.y) + d1 * (P2.y - P1.y) + d2 * (P3.y - P2.y);
    let tz = d0 * (P1.z - P0.z) + d1 * (P2.z - P1.z) + d2 * (P3.z - P2.z);
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    if (i > 0) { const q = pts[i - 1]; total += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); }
    pts.push(p); tan.push({ x: tx, y: ty, z: tz }); len.push(total);
  }
  return { pts, tan, len, total };
}

// The turn arrow: when the objective is well off the nose, the guide path
// lies beside the drone, out of the chase camera's view. The chevrons then
// run round an arc in front of the drone, from just right (or left) of
// the nose toward the objective's bearing `b` (at most aMax), a curved
// arrow in the world that says which way to turn. u in [0, 1] runs along
// the arc; returns its position (radius R, at from.y) and unit tangent.
export function turnArc(from, yaw, b, u, { R = 7, a0 = 0.12, aMax = Math.PI / 3 } = {}) {
  const sg = b >= 0 ? 1 : -1, a1 = Math.max(a0, Math.min(Math.abs(b), aMax)), th = a0 + (a1 - a0) * u;
  const hx = -Math.sin(yaw), hz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const c = Math.cos(th), s = Math.sin(th);
  return {
    pos: { x: from.x + (hx * c + rx * sg * s) * R, y: from.y, z: from.z + (hz * c + rz * sg * s) * R },
    tan: { x: -hx * s + rx * sg * c, y: 0, z: -hz * s + rz * sg * c },
  };
}

// Position and unit tangent at arc length s along a guidePath.
export function pointAt(path, s) {
  const { pts, tan, len } = path;
  s = clamp(s, 0, path.total);
  let i = 1;
  while (i < len.length - 1 && len[i] < s) i++;
  const span = len[i] - len[i - 1] || 1, k = clamp((s - len[i - 1]) / span, 0, 1);
  const a = pts[i - 1], b = pts[i], ta = tan[i - 1], tb = tan[i];
  const tx = ta.x + (tb.x - ta.x) * k, ty = ta.y + (tb.y - ta.y) * k, tz = ta.z + (tb.z - ta.z) * k;
  const tl = Math.hypot(tx, ty, tz) || 1;
  return { pos: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }, tan: { x: tx / tl, y: ty / tl, z: tz / tl } };
}

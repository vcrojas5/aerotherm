// Inferno colormap (matplotlib), the scale thermal cameras and
// engineering plots use. One fixed absolute scale for every part
// so colours are comparable: SCALE_MIN..SCALE_MAX deg C.

export const SCALE_MIN = 0;
export const SCALE_MAX = 100;

// Control points sampled from matplotlib's inferno at t = 0, 0.1, ..., 1
const STOPS = [
  [0.001, 0.000, 0.014], [0.088, 0.044, 0.225], [0.258, 0.039, 0.406], [0.416, 0.090, 0.433],
  [0.578, 0.148, 0.404], [0.735, 0.216, 0.330], [0.865, 0.317, 0.226], [0.954, 0.469, 0.098],
  [0.988, 0.645, 0.040], [0.964, 0.843, 0.273], [0.988, 0.998, 0.645],
];

export function inferno(t) {
  const x = Math.min(1, Math.max(0, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x));
  const f = x - i;
  const a = STOPS[i], b = STOPS[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function tempToT(tempC) {
  return (tempC - SCALE_MIN) / (SCALE_MAX - SCALE_MIN);
}

export function tempToCss(tempC) {
  const [r, g, b] = inferno(tempToT(tempC));
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

export function infernoGradientCss(direction = "to top") {
  const stops = STOPS.map((c, i) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")}) ${(i * 10)}%`);
  return `linear-gradient(${direction}, ${stops.join(", ")})`;
}

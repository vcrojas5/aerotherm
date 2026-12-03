// Line icons (24 x 24, stroke) for badges and menu sections.

const P = {
  wing: "M12 19V6M7 10l5-5 5 5M4 21h16",
  box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  line: "M3 17c4 0 5-10 9-10s5 10 9 10",
  check: "M4 12.5l5 5L20 6.5",
  book: "M3 5.5c3-1.5 6-1.5 9 0v14c-3-1.5-6-1.5-9 0zM21 5.5c-3-1.5-6-1.5-9 0v14c3-1.5 6-1.5 9 0z",
  flame: "M12 21c-4 0-6.5-2.8-6.5-6.2 0-4.3 4.2-6.3 4.2-10.8 3.6 2 7.8 5.6 7.8 10.6 0 3.6-2.5 6.4-5.5 6.4zM12 21c-1.8 0-3-1.3-3-3 0-2 2-3.2 2-5.2 1.8 1 4 2.6 4 5.1 0 1.8-1.3 3.1-3 3.1z",
  weight: "M8 7a4 4 0 118 0M5.5 9h13l2 11h-17zM10 15h4",
  bag: "M5 8h14l-1.2 12H6.2zM9 8V6a3 3 0 016 0v2",
  snow: "M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5",
  gauge: "M3.5 16a8.5 8.5 0 1117 0M12 16l4.5-5.5M6.5 16h1M16.5 16h1",
  fan: "M12 12c0-4 1-7 3.5-7S18 8 12 12zM12 12c4 0 7 1 7 3.5S16 18 12 12zM12 12c0 4-1 7-3.5 7S6 16 12 12zM12 12c-4 0-7-1-7-3.5S8 6 12 12z",
  fanoff: "M12 12c0-4 1-7 3.5-7S18 8 12 12zM12 12c4 0 7 1 7 3.5S16 18 12 12zM12 12c0 4-1 7-3.5 7S6 16 12 12zM12 12c-4 0-7-1-7-3.5S8 6 12 12zM3.5 3.5l17 17",
  arrow: "M3 8h9M3 12h13M3 16h9M14 7l6 5-6 5",
  warn: "M12 3.5L21.5 20h-19zM12 10v4.5M12 17.2v.3",
  flask: "M9.5 3h5M10.5 3v6L5 19.5a1 1 0 00.9 1.5h12.2a1 1 0 00.9-1.5L13.5 9V3M7.5 15h9",
  chart: "M3.5 20.5h17M5 16l4.5-5 3.5 3 6-7.5",
  wrench: "M14.5 6.5a4 4 0 005 5L13 18a2.1 2.1 0 01-3-3zM19.5 4.5l-3 3M3 21l7-7",
  puzzle: "M4 8h4a2 2 0 114 0h4v4a2 2 0 110 4v4H4v-4a2 2 0 100-4z",
  wave: "M2 12c2.5-5 5-5 7.5 0s5 5 7.5 0 3.5-3 5-2",
  cap: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z",
  crown: "M3.5 8l4.5 4 4-7 4 7 4.5-4-2 11h-13zM5.5 19h13",
  learn: "M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5",
  build: "M14.5 6.5a4 4 0 005 5L13 18a2.1 2.1 0 01-3-3zM19.5 4.5l-3 3M3 21l7-7",
  test: "M9.5 3h5M10.5 3v6L5 19.5a1 1 0 00.9 1.5h12.2a1 1 0 00.9-1.5L13.5 9V3M7.5 15h9",
  challenge: "M5 21V4M5 4h11l-2 4 2 4H5",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  maximize: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  minimize: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  palette: "M12 3a9 9 0 100 18c1.2 0 1.6-.9 1.2-1.8-.5-1 .2-2.2 1.3-2.2H17a4 4 0 004-4c0-5.5-4-10-9-10zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01",
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6L6 18",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3",
  sound: "M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11",
  mute: "M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6",
};

// raw path data, for icons drawn inside another SVG (the delivery map)
export const ICON_PATHS = P;

export function icon(name, cls = "ico") {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[name] ?? P.star}"/></svg>`;
}

// Hexagonal medallion (a bolt head) around an icon.
export function medallion(name, earned) {
  return `<svg class="medal ${earned ? "earned" : ""}" viewBox="0 0 64 64" aria-hidden="true">
    <path class="hex" d="M32 3l25 14.5v29L32 61 7 46.5v-29z"/>
    <g transform="translate(18 18) scale(1.17)"><path class="glyph" d="${P[name] ?? P.star}"/></g></svg>`;
}

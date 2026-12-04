// ============================================================
// San Francisco's city blocks, drawn by the map (env.ownBlocks) instead of
// the generic city renderer: every "block" solid the city generator and
// the Financial District lay out, built up as the city's own kinds of
// building.
//
//   flats      Edwardian and Italianate flats (most of the city): painted
//              wood and stucco in the city's pastels, a three-sided bay
//              window up every 6-8 m of street front, a bracketed cornice,
//              garages, stoops and corner shops on the ground floor; low
//              ones are rows of narrow houses, each its own colour
//   brick      brick apartment houses with iron fire escapes zig-zagging
//              down the street front, shops under striped awnings
//   stucco     Mission Revival and Art Deco stucco: cream walls, coloured
//              tile coping, fluted pilasters
//   towers     the Financial District: Art Deco terracotta with continuous
//              piers and dark spandrels, red-brown granite, a few glass
//              curtain walls; setbacks (the solids step in, so the
//              silhouettes are true) and a lighter crown band
//
// What you see is what you hit: on a street front the wall is set 0.7 m
// back from the solid's face and the bays, the cornice and the fire
// escapes stand in that strip, reaching out to the solid's face and no
// further, so from the street and from above the building is its solid.
// Only the parapet's coping (0.3 m) and a few small roof objects (stair
// heads, chimneys, a tank) stand on the roof, as on every other map.
//
// One look per facade kind, drawn with colour masks (the standard way
// games recolour shared textures): each texture paints weights, red for
// the wall colour, green for the trim, blue for glass, and every vertex
// carries its building's wall and trim colours. So 600-odd buildings in a
// dozen colourways share a handful of textures and draw calls.
// ============================================================

// ---------------------------------------------------------------- palettes (sRGB)
const FLATS = [0xe8d6b9, 0xd9e4e8, 0xcfe0d0, 0xf2e2a8, 0xefc9b8, 0xd8cde3, 0xf4efe4, 0xc9d6c0, 0xbcd2df, 0xe9c7a0, 0xd6c6a8, 0xa8c3c9, 0xf0d9d2, 0xbfc9d9, 0xe4d48f, 0xe6b8a6, 0x9fb8a0];
const FLAT_TRIM = [0xf7f4ec, 0xf7f4ec, 0xf7f4ec, 0xf3ecdc, 0x2f4f3e, 0x2d3c55, 0x6e2b2b, 0x3a3d42, 0x7a5c3e];
const BRICK = [0x9c4b36, 0x8a4a3a, 0xa5583f, 0x7e3f33, 0xb0664a, 0x93533f];
const BRICK_TRIM = [0xe9e1cc, 0xd9cfb8, 0xf2ede0, 0xcfc3a6];
const STUCCO = [0xf1e6d0, 0xefe0c4, 0xe8d2b0, 0xf4efe6, 0xe6d8c8, 0xf3dcc8];
const STUCCO_TRIM = [0xb5543c, 0x6b7f5a, 0x4a6a7a, 0x8a6a4a, 0xa5432f];
const DECO = [0xe3d6bd, 0xd9c9a8, 0xece3cf, 0xcbb89a, 0xd6cdbb];
const DECO_TRIM = [0x7d6c56, 0x8d7b62, 0x6f6658, 0x5e5a52];
const GRANITE = [0x5f433a, 0x4e3e38, 0x6a5048];
const GLASSY = [0xb8c2cc, 0xa3afba, 0xc9d0d6];
const GLASSY_TRIM = [0x3d566b, 0x4d6a80, 0x34495a];
const AWNINGS = [0xc8402e, 0x2f6f9e, 0x2e7d5b, 0xd9a03a, 0x7b3f8f, 0x9a3b2a, 0x3a5a40, 0x1f3a5a, 0xb84a6a];

const INS = 0.7;          // m  a street wall stands this far behind the solid's face
const SHOP_REC = 0.6;     // m  and a shopfront this much further back
const GROUND = 4.2;       // m  the ground floor
const STOREY = 3.3;       // m  an upper storey (towers 3.8)

// small deterministic hash (the same building always gets the same look)
function hashOf(x, z, k = 0) {
  let h = Math.imul(Math.round(x * 10) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(Math.round(z * 10) + k * 7919, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const pick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];

function canvasTex(THREE, w, h, draw, { repeat = true, srgb = false } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- mask textures
// rgb(r, g, b): r = wall weight, g = trim weight, b = glass weight (their
// sum below 1 is shade: joints, reveals, shadow under a hood)
const M = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
const WALL = M(1, 0, 0), TRIM = M(0, 1, 0), GLASS = M(0, 0, 1);
function speckle(g, w, h, n, seed, fn) {
  let s = seed; const rn = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) fn(g, rn() * w, rn() * h, rn);
}
// a double-hung sash window: trim frame, glass, the meeting rail and muntins
function sash(g, x, y, w, h, { frame = 6, panes = 1 } = {}) {
  g.fillStyle = TRIM; g.fillRect(x - frame, y - frame, w + 2 * frame, h + 2 * frame);
  g.fillStyle = M(0, 0, 0.82); g.fillRect(x, y, w, h);
  g.fillStyle = M(0, 0, 1); g.fillRect(x + 2, y + 2, w - 4, h * 0.3);           // sky in the upper sash
  g.fillStyle = TRIM; g.fillRect(x, y + h * 0.48, w, Math.max(3, h * 0.035));      // meeting rail
  if (panes > 1) for (let k = 1; k < panes; k++) g.fillRect(x + (w * k) / panes - 1.5, y, 3, h);
  g.fillStyle = M(0, 0.55, 0); g.fillRect(x - frame, y + h + frame, w + 2 * frame, 3);   // shadow under the sill
}
// one bay of an Edwardian street front (a tile 2.6 m x 3.3 m): a tall sash
// window in a moulded surround with a hood and a sill
function flatsTex(THREE) {
  return canvasTex(THREE, 128, 160, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = M(0.9, 0, 0); for (let y = 6; y < h; y += 7) g.fillRect(0, y, w, 1);   // clapboard / rustication lines
    const ww = 46, wh = 92, x = (w - ww) / 2, y = 34;
    g.fillStyle = M(0, 0.85, 0); g.fillRect(x - 12, y - 22, ww + 24, 12);          // the hood
    g.fillStyle = M(0.55, 0, 0); g.fillRect(x - 10, y - 10, ww + 20, 4);            // its shadow
    sash(g, x, y, ww, wh, { frame: 7 });
    g.fillStyle = TRIM; g.fillRect(x - 11, y + wh + 7, ww + 22, 7);                  // the sill
    g.fillStyle = M(0, 0.9, 0); for (const xx of [x - 4, x + ww - 2]) g.fillRect(xx, y + wh + 14, 6, 8);   // sill brackets
  });
}
function brickTex(THREE) {
  return canvasTex(THREE, 128, 160, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 5) {                                                 // running bond
      g.fillStyle = M(0.72, 0.06, 0); g.fillRect(0, y, w, 1);
      for (let x = (y / 5) % 2 ? 0 : 6; x < w; x += 12) g.fillRect(x, y, 1, 5);
    }
    speckle(g, w, h, 90, 11, (g2, x, y, rn) => { g2.fillStyle = M(0.82 + rn() * 0.2, 0, 0); g2.fillRect(x, y, 11, 4); });
    const ww = 44, wh = 88, x = (w - ww) / 2, y = 40;
    g.fillStyle = TRIM; g.beginPath(); g.moveTo(x - 8, y - 2); g.quadraticCurveTo(x + ww / 2, y - 22, x + ww + 8, y - 2); g.lineTo(x + ww + 8, y + 4); g.lineTo(x - 8, y + 4); g.fill();   // segmental arch lintel
    g.fillStyle = M(0.5, 0, 0); g.fillRect(x - 3, y + 2, ww + 6, wh + 4);           // reveal
    sash(g, x, y + 4, ww, wh - 2, { frame: 3 });
    g.fillStyle = TRIM; g.fillRect(x - 9, y + wh + 4, ww + 18, 8);                   // stone sill
  });
}
function stuccoTex(THREE) {
  return canvasTex(THREE, 128, 160, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 140, 23, (g2, x, y, rn) => { g2.fillStyle = M(0.9 + rn() * 0.1, 0, 0); g2.beginPath(); g2.arc(x, y, 3 + rn() * 6, 0, 7); g2.fill(); });
    g.fillStyle = M(0.93, 0.1, 0); for (const x of [0, w - 6]) g.fillRect(x, 0, 6, h);   // fluted pilaster edges
    const ww = 50, wh = 84, x = (w - ww) / 2, y = 42;
    g.fillStyle = M(0.62, 0, 0); g.fillRect(x - 4, y - 4, ww + 8, wh + 8);           // deep reveal
    g.fillStyle = M(0, 0, 0.85); g.fillRect(x, y, ww, wh);
    g.fillStyle = TRIM; for (const k of [1, 2]) g.fillRect(x + (ww * k) / 3 - 1.5, y, 3, wh); for (const k of [1, 2, 3]) g.fillRect(x, y + (wh * k) / 4 - 1.5, ww, 3);   // steel casement
    g.fillStyle = M(0, 0, 1); g.fillRect(x + 3, y + 3, ww / 3 - 5, wh / 4 - 5);
    g.fillStyle = TRIM; g.fillRect(x - 6, y + wh + 4, ww + 12, 6);
    // a deco chevron panel over the window
    g.fillStyle = M(0.15, 0.85, 0); g.beginPath(); g.moveTo(x + ww / 2 - 14, y - 10); g.lineTo(x + ww / 2, y - 22); g.lineTo(x + ww / 2 + 14, y - 10); g.lineTo(x + ww / 2, y - 16); g.fill();
  });
}
// the side wall above a lower neighbour: plain painted wall, now and then a
// small light-well window (a tile 6 m x 6.6 m)
function sideTex(THREE) {
  return canvasTex(THREE, 128, 140, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60, 5, (g2, x, y, rn) => { g2.fillStyle = M(0.86 + rn() * 0.12, 0, 0); g2.fillRect(x, y, 14 + rn() * 20, 2 + rn() * 3); });
    g.fillStyle = M(0.9, 0, 0); g.fillRect(0, h - 3, w, 3);
    sash(g, 86, 40, 18, 30, { frame: 3 });
  });
}
// a bay window's facet, a storey tall: frame, glass, a panel under it
function bayTex(THREE) {
  return canvasTex(THREE, 64, 128, (g, w, h) => {
    g.fillStyle = TRIM; g.fillRect(0, 0, w, h);
    g.fillStyle = M(0.95, 0.05, 0); g.fillRect(6, h - 30, w - 12, 22);              // the panel under the window (wall colour)
    g.fillStyle = M(0, 0.7, 0); g.fillRect(6, h - 30, w - 12, 2);
    sash(g, 9, 14, w - 18, h - 52, { frame: 0 });
    g.fillStyle = M(0, 0.75, 0); g.fillRect(0, 0, w, 3);
  });
}
// the frieze under the cornice: paired brackets on a band, dentils
function friezeTex(THREE) {
  return canvasTex(THREE, 64, 64, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = TRIM; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 6, w, 6);
    g.fillStyle = M(0, 0.8, 0); for (let x = 2; x < w; x += 8) g.fillRect(x, 8, 5, 6);   // dentils
    g.fillStyle = TRIM; for (const x of [10, 42]) { g.fillRect(x, 8, 12, h - 20); g.fillStyle = M(0, 0.6, 0); g.fillRect(x + 12, 10, 3, h - 22); g.fillStyle = TRIM; }   // brackets and their shadows
  }, { repeat: true });
}
// ground floors: an atlas of 16 cells (4 x 4), each one shop or house front
// 6.5 m wide and 4.2 m tall. Cells 0-9 shops (a dark sign band with the
// trade in trim-coloured letters over the display windows), 10-15 house
// fronts (garages, doors up a stoop, windows)
const SHOP_WORDS = ["CAFE", "DELI", "BOOKS", "BAKERY", "LAUNDROMAT", "TAQUERIA", "PIZZA", "FLOWERS", "HARDWARE", "NOODLES"];
export const GROUND_CELLS = { shops: 10, homes: 6 };
// the corner pharmacy's ground floor (the same atlas layout)
const PHARMACY_WORDS = ["HAYES ST. PHARMACY", "Rx", "PRESCRIPTIONS", "PHARMACY", "CLINIC", "HEALTH & BEAUTY"];
function groundTex(THREE, WORDS = SHOP_WORDS) {
  const C = 256;
  return canvasTex(THREE, C * 4, C * 4, (g) => {
    for (let i = 0; i < 16; i++) {
      const x0 = (i % 4) * C, y0 = Math.floor(i / 4) * C;
      g.save(); g.beginPath(); g.rect(x0, y0, C, C); g.clip();
      g.fillStyle = WALL; g.fillRect(x0, y0, C, C);
      const px = C / 6.5, py = C / 4.2;          // pixels per metre
      if (i < WORDS.length) {
        // sign band, fascia and the shopfront
        g.fillStyle = TRIM; g.fillRect(x0, y0 + 0.15 * py, C, 1.05 * py);
        g.fillStyle = M(0, 0, 0.55); g.fillRect(x0 + 6, y0 + 0.25 * py, C - 12, 0.85 * py);
        g.fillStyle = TRIM; g.textAlign = "center"; g.textBaseline = "middle";
        let fs = 40; g.font = `800 ${fs}px "IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif`;
        while (g.measureText(WORDS[i]).width > C - 30 && fs > 16) { fs -= 2; g.font = `800 ${fs}px "IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif`; }
        g.fillText(WORDS[i], x0 + C / 2, y0 + 0.68 * py);
        const top = y0 + 1.35 * py, bot = y0 + C - 0.45 * py;
        g.fillStyle = TRIM; g.fillRect(x0 + 4, top, C - 8, bot - top + 0.45 * py - 4);
        const door = i % 2 ? x0 + 14 : x0 + C - 14 - 1.1 * px;
        // display windows (the glass shows a little of the shop: shelves, a light)
        const wx0 = i % 2 ? door + 1.1 * px + 10 : x0 + 14, wx1 = i % 2 ? x0 + C - 14 : door - 10;
        g.fillStyle = M(0, 0, 0.9); g.fillRect(wx0, top + 10, wx1 - wx0, bot - top - 22);
        g.fillStyle = M(0.12, 0.25, 0.5); for (let s = top + 50; s < bot - 20; s += 34) g.fillRect(wx0 + 6, s, wx1 - wx0 - 12, 4);
        g.fillStyle = M(0, 0, 1); g.fillRect(wx0, top + 10, wx1 - wx0, 12);
        g.fillStyle = TRIM; g.fillRect((wx0 + wx1) / 2 - 2, top + 10, 4, bot - top - 22);
        g.fillStyle = M(0.75, 0.2, 0); g.fillRect(wx0, bot - 14, wx1 - wx0, 14);      // stall riser
        g.fillStyle = M(0, 0, 0.8); g.fillRect(door, top + 10, 1.1 * px, C - (top - y0) - 10);
        g.fillStyle = TRIM; g.fillRect(door + 0.5 * px, top + 10, 3, C - (top - y0) - 10);
      } else {
        const k = (i - WORDS.length) % 6;
        // a garage (panelled door) and a front door up a stoop, or windows
        const garage = k < 4, gx = k % 2 ? x0 + C - 12 - 2.9 * px : x0 + 12;
        if (garage) {
          g.fillStyle = M(0.4, 0, 0); g.fillRect(gx - 5, y0 + C - 2.6 * py - 5, 2.9 * px + 10, 2.6 * py + 5);
          g.fillStyle = TRIM; g.fillRect(gx, y0 + C - 2.6 * py, 2.9 * px, 2.6 * py);
          g.fillStyle = M(0, 0.72, 0); for (let r = 1; r < 4; r++) g.fillRect(gx, y0 + C - 2.6 * py + (r * 2.6 * py) / 4, 2.9 * px, 3);
          for (let c = 1; c < 4; c++) g.fillRect(gx + (c * 2.9 * px) / 4, y0 + C - 2.6 * py, 3, 2.6 * py);
        }
        const dx = garage ? (k % 2 ? x0 + 18 : x0 + C - 18 - 1.2 * px) : x0 + C / 2 - 0.6 * px;
        g.fillStyle = TRIM; g.fillRect(dx - 8, y0 + 0.5 * py, 1.2 * px + 16, C - 0.5 * py);
        g.fillStyle = M(0.25, 0.3, 0.2); g.fillRect(dx, y0 + 1.0 * py, 1.2 * px, C - 1.0 * py - 0.9 * py);   // the door
        g.fillStyle = M(0, 0, 0.95); g.fillRect(dx + 6, y0 + 0.62 * py, 1.2 * px - 12, 0.3 * py);           // transom
        g.fillStyle = M(0.7, 0.15, 0); for (let s = 0; s < 4; s++) g.fillRect(dx - 10 - s * 3, y0 + C - (s + 1) * 0.22 * py, 1.2 * px + 20 + s * 6, 0.22 * py - 2);   // stoop
        if (!garage || k === 4 || k === 5) for (const wx of garage ? [] : [x0 + 20, x0 + C - 20 - 1.3 * px]) sash(g, wx, y0 + 0.9 * py, 1.3 * px, 1.9 * py, { frame: 6 });
        if (!garage) { g.fillStyle = M(0.6, 0.3, 0); g.fillRect(x0, y0 + C - 0.5 * py, C, 0.5 * py); }
      }
      g.restore();
    }
  }, { repeat: false });
}
// towers: continuous piers, dark spandrels, recessed windows (a tile 3 m x
// 3.8 m); granite: narrow windows in a serrated wall; glass: a curtain wall
function decoTex(THREE) {
  return canvasTex(THREE, 96, 128, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = M(0.88, 0, 0); g.fillRect(w / 2 - 3, 0, 6, h);                    // minor mullion pier
    g.fillStyle = M(0.0, 0.92, 0); g.fillRect(16, 82, 64, 40);                      // spandrel
    g.fillStyle = M(0, 0.7, 0); for (let x = 22; x < 76; x += 10) g.fillRect(x, 90, 4, 26);   // its fluting
    g.fillStyle = M(0, 0, 0.9); g.fillRect(16, 8, 28, 70); g.fillRect(52, 8, 28, 70);
    g.fillStyle = M(0, 0, 1); g.fillRect(16, 8, 28, 16); g.fillRect(52, 8, 28, 16);
    g.fillStyle = M(0.55, 0, 0); g.fillRect(12, 0, 4, h); g.fillRect(w - 16, 0, 4, h);   // the piers' shadowed reveals
  });
}
function graniteTex(THREE) {
  return canvasTex(THREE, 96, 128, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 300, 41, (g2, x, y, rn) => { g2.fillStyle = M(0.85 + rn() * 0.25, rn() * 0.1, 0); g2.fillRect(x, y, 2, 2); });
    for (const x of [8, 40, 72]) { g.fillStyle = M(0, 0, 0.92); g.fillRect(x, 10, 16, 100); g.fillStyle = M(0, 0, 1); g.fillRect(x, 10, 16, 18); g.fillStyle = M(0.6, 0.2, 0); g.fillRect(x + 16, 10, 4, 100); }
  });
}
function curtainTex(THREE) {
  return canvasTex(THREE, 96, 128, (g, w, h) => {
    g.fillStyle = M(0, 0, 0.92); g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, M(0, 0, 1)); grd.addColorStop(0.6, M(0, 0, 0.8)); grd.addColorStop(1, M(0, 0, 0.9));
    g.fillStyle = grd; g.fillRect(0, 0, w, 92);
    g.fillStyle = M(0, 0.95, 0); g.fillRect(0, 96, w, 30);                           // spandrel band
    g.fillStyle = WALL; for (const x of [0, 47]) g.fillRect(x, 0, 4, h); g.fillRect(0, 92, w, 4); g.fillRect(0, h - 3, w, 3);   // mullions
  });
}
// a tower's crown band: tall slots between fins, a chevron frieze
function crownTex(THREE) {
  return canvasTex(THREE, 96, 128, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = TRIM; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 14, w, 14);
    g.fillStyle = M(0, 0, 0.8); for (const x of [10, 34, 58, 82]) g.fillRect(x - 4, 22, 8, 84);
    g.fillStyle = M(0, 0, 1); for (const x of [10, 34, 58, 82]) { g.beginPath(); g.moveTo(x - 4, 22); g.lineTo(x, 14); g.lineTo(x + 4, 22); g.fill(); }
    g.fillStyle = TRIM; for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, h - 14); g.lineTo(x + 8, h - 24); g.lineTo(x + 16, h - 14); g.fill(); }
  });
}
// tower lobby: tall glass between stone piers
function lobbyTex(THREE) {
  return canvasTex(THREE, 128, 96, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = TRIM; g.fillRect(0, 0, w, 12);
    for (const x of [8, 70]) { g.fillStyle = M(0, 0, 0.88); g.fillRect(x, 18, 50, h - 18); g.fillStyle = M(0, 0, 1); g.fillRect(x, 18, 50, 14); g.fillStyle = TRIM; g.fillRect(x + 24, 18, 3, h - 18); }
  });
}
// roofs: tar and gravel, patches of silver coating, the odd vent
function roofTex(THREE) {
  return canvasTex(THREE, 128, 128, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1400, 77, (g2, x, y, rn) => { const k = 170 + Math.floor(rn() * 85); g2.fillStyle = `rgb(${k},${k},${k})`; g2.fillRect(x, y, 2, 2); });
    g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 1; for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }   // seams of the roofing rolls
  }, { srgb: true });
}

// ---------------------------------------------------------------- the material
// MeshStandardMaterial whose map is a colour mask: wall x red + trim x
// green + glass x blue (vertex attributes "color" and "trim"); glass is
// also smoother. One shader program for every mask material.
function maskMaterial(THREE, map, { roughness = 0.82, glass = 0x26313b } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness, metalness: 0.02 });
  const glassColor = new THREE.Color(glass);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.sfGlass = { value: glassColor };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 trim;\nvarying vec3 vTrim;")
      .replace("#include <color_vertex>", "#include <color_vertex>\nvTrim = trim;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTrim;\nuniform vec3 sfGlass;")
      .replace("#include <map_fragment>", "vec4 sfMask = texture2D( map, vMapUv );")
      .replace("#include <color_fragment>", "diffuseColor.rgb *= vColor * sfMask.r + vTrim * sfMask.g + sfGlass * sfMask.b;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.22, clamp( sfMask.b * 1.2, 0.0, 1.0 ) );");
  };
  m.customProgramCacheKey = () => "sf-mask";
  return m;
}

// ---------------------------------------------------------------- geometry
// a bucket of quads with position, normal, uv, colour and trim colour
function bucket() { return { p: [], n: [], uv: [], c: [], t: [] }; }
function quad(B, a, b, c, d, uv, col, trim) {
  // a b c d counter-clockwise seen from the front; uv: [[u,v] x4]
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const P = [a, b, c, d][k];
    B.p.push(P[0], P[1], P[2]); B.n.push(nx, ny, nz); B.uv.push(uv[k][0], uv[k][1]);
    B.c.push(col.r, col.g, col.b); B.t.push(trim.r, trim.g, trim.b);
  }
}
function geometry(THREE, B) {
  if (!B.p.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(B.p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(B.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(B.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(B.c, 3));
  g.setAttribute("trim", new THREE.Float32BufferAttribute(B.t, 3));
  g.computeBoundingSphere();
  return g;
}
// a face of a building: centre of its plane (cx, cz), outward normal (nx,
// nz), the along direction t (left to right seen from outside), length L
const along = (nx, nz) => [nz, -nx];
function facePt(F, s, y, o) { return [F.cx + F.tx * s + F.nx * o, y, F.cz + F.tz * s + F.nz * o]; }
// a rectangle on a face, from s0 to s1 along it, y0 to y1, standing o out
function faceRect(B, F, s0, s1, y0, y1, o, [u0, u1], [v0, v1], col, trim) {
  quad(B, facePt(F, s0, y0, o), facePt(F, s1, y0, o), facePt(F, s1, y1, o), facePt(F, s0, y1, o), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col, trim);
}
// a box (any colour bucket): x0..x1, y0..y1, z0..z1, faces listed to skip
function boxQuads(B, x0, x1, y0, y1, z0, z1, col, trim = col, skip = "") {
  const P = (x, y, z) => [x, y, z], U = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
  if (!skip.includes("t")) quad(B, P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), U, col, trim);
  if (!skip.includes("b")) quad(B, P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), U, col, trim);
  if (!skip.includes("s")) quad(B, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), U, col, trim);
  if (!skip.includes("n")) quad(B, P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), U, col, trim);
  if (!skip.includes("e")) quad(B, P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), U, col, trim);
  if (!skip.includes("w")) quad(B, P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), U, col, trim);
}

// ---------------------------------------------------------------- the city
// Which kind each block is, and its colours (exported for the tests).
export function blockStyle(b) {
  const r = hashOf(b.x, b.z), r2 = hashOf(b.x, b.z, 1), r3 = hashOf(b.x, b.z, 2);
  if (b.h >= 45) {
    const kind = r < 0.5 ? "deco" : r < 0.75 ? "granite" : "glass";
    const body = kind === "deco" ? pick(DECO, r2) : kind === "granite" ? pick(GRANITE, r2) : pick(GLASSY, r2);
    const trim = kind === "deco" ? pick(DECO_TRIM, r3) : kind === "granite" ? 0x7a5d52 : pick(GLASSY_TRIM, r3);
    return { kind, body, trim };
  }
  if (b.h >= 15 && r < 0.24) return { kind: "brick", body: pick(BRICK, r2), trim: pick(BRICK_TRIM, r3) };
  if (r < 0.4) return { kind: "stucco", body: pick(STUCCO, r2), trim: pick(STUCCO_TRIM, r3) };
  return { kind: "flats", body: pick(FLATS, r2), trim: pick(FLAT_TRIM, r3) };
}

export function drawSFCity({ THREE, root, world, low, pharmacy = null, hillHouses = [], victorians = [] }) {
  const blocks = world.buildings.filter((b) => b.kind === "block");
  const col = (hex) => new THREE.Color(hex);
  // buckets, one per material
  const K = { flats: bucket(), brick: bucket(), stucco: bucket(), side: bucket(), bay: bucket(), frieze: bucket(), ground: bucket(),
    deco: bucket(), granite: bucket(), glass: bucket(), crown: bucket(), lobby: bucket(), plain: bucket(), roof: bucket(), iron: bucket(), rail: bucket(), front: bucket() };
  const awnings = [], heads = [], chimneys = [], tanks = [], fins = [], pharmacyParts = [];
  const WHITE = col(0xffffff);
  // the top of whatever stands just outside a face (5 samples, 1 m out)
  const outside = (F, h) => {
    let open = 0, top = 0;
    for (const f of [-0.42, -0.2, 0, 0.2, 0.42]) {
      const p = facePt(F, f * F.L, 0, 1.0), g = world.groundHeight(p[0], p[2]);
      if (g < 2) open++; else top = Math.max(top, Math.min(g, h));
    }
    return { street: open >= 3, top };
  };

  for (const b of blocks) building(b);
  if (pharmacy) drawPharmacy(pharmacy);
  // the houses on Russian and Telegraph Hills: flats like the rest, their
  // walls reaching down the slope, the ground floor at the street in front
  for (const hs of hillHouses) {
    const b = { x: hs.x, z: hs.z, w: hs.w, d: hs.d, h: hs.roof };
    const style = { kind: hs.bays ? "flats" : "stucco", body: hs.color, trim: pick(FLAT_TRIM, hashOf(hs.x, hs.z, 2)), shops: false };
    // windows on its back, and on a side with no house next to it (the end of a row, on a corner)
    const back = [hs.face === "s" ? 2 : 0];
    for (const [i, sx] of [[1, 1], [3, -1]]) if (!hillHouses.some((o) => o !== hs && o.face === hs.face && Math.abs(o.z - hs.z) < 2 && Math.abs(Math.abs(o.x - hs.x) - (o.w + hs.w) / 2) < 1.5 && Math.sign(o.x - hs.x) === sx)) back.push(i);
    building(b, { style, y0: hs.base - 0.5, gl: hs.front, streets: hs.face === "s" ? [true, false, false, false] : [false, false, true, false], back });
  }
  // the Victorians' backs and the ends of their rows: windows on the
  // clapboard (their fronts, gables and bays are drawn with the Ladies)
  for (const v of victorians) {
    const fz = v.face === "s" ? 1 : -1, body = col(v.color), trim = col(v.lady ? v.trim : 0xf7f4ec);
    const sides = [[0, -fz, v.x, v.z - (fz * v.d) / 2, v.w]];
    for (const sx of [-1, 1]) {
      const next = victorians.some((o) => o !== v && o.face === v.face && Math.abs(o.z - v.z) < 1 && Math.abs(Math.abs(o.x - v.x) - (o.w + v.w) / 2) < 1 && Math.sign(o.x - v.x) === sx);
      if (!next) sides.push([sx, 0, v.x + (sx * v.w) / 2, v.z, v.d]);
    }
    for (const [nx, nz, cx, cz, L] of sides) {
      const [tx, tz] = along(nx, nz), F = { nx, nz, cx, cz, L, tx, tz };
      const top = v.eave - 0.4, n = Math.max(1, Math.floor((top - 1.0) / STOREY)), yb = top - n * STOREY, m = Math.max(1, Math.round(L / (nz ? 2.8 : 4.2)));
      faceRect(K.side, F, -L / 2, L / 2, 0, yb, 0.05, [0, L / 6], [0, yb / 6.6], body, trim);
      faceRect(K.flats, F, -L / 2, L / 2, yb, top, 0.05, [0, m], [0, n], body, trim);
      faceRect(K.side, F, -L / 2, L / 2, top, v.eave, 0.05, [0, 0.01], [0.5, 0.51], body, trim);
    }
  }
  // one building on its solid b. Options: a forced style; y0, the foot of
  // its walls (a house on a hill reaches down the slope); gl, the street
  // level at its front (the ground floor starts there); streets, which of
  // its faces (south, east, north, west) front a street, when the probes
  // can't tell (a hill's steps); front, a ground floor of its own (cells
  // of the "front" atlas: the pharmacy)
  function building(b, { style = null, y0 = 0, gl = 0, streets: forced = null, front = null, coping = 0.3, back = [] } = {}) {
    const st = style ?? blockStyle(b), tower = b.h >= 45 && !style;
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, h = b.h;
    const body = col(st.body), trim = col(st.trim);
    // faces: south, east, north, west (outward normals)
    const raw = [[0, 1, b.x, z1, b.w], [1, 0, x1, b.z, b.d], [0, -1, b.x, z0, b.w], [-1, 0, x0, b.z, b.d]].map(([nx, nz, cx, cz, L]) => {
      const [tx, tz] = along(nx, nz); return { nx, nz, cx, cz, L, tx, tz };
    });
    raw.forEach((F, i) => Object.assign(F, forced ? { street: forced[i], top: 0 } : outside(F, h)));
    const ins = tower ? 0 : INS;
    const inset = raw.map((F) => (F.street ? ins : 0));
    // the walls' footprint
    const bx0 = x0 + inset[3], bx1 = x1 - inset[1], bz0 = z0 + inset[2], bz1 = z1 - inset[0];
    const faces = [[0, 1, b.x, bz1, bx1 - bx0], [1, 0, bx1, b.z, bz1 - bz0], [0, -1, b.x, bz0, bx1 - bx0], [-1, 0, bx0, b.z, bz1 - bz0]].map(([nx, nz, cx, cz, L], i) => {
      const [tx, tz] = along(nx, nz);
      // centre the face on the wall's footprint (a face's centre moves with the insets either side)
      const ccx = nz ? (bx0 + bx1) / 2 : cx, ccz = nx ? (bz0 + bz1) / 2 : cz;
      return { nx, nz, cx: ccx, cz: ccz, L, tx, tz, street: raw[i].street, top: raw[i].top, ins: inset[i], i };
    });

    // roof: tar and gravel or silver coating, over the walls' footprint
    const roofCol = col(hashOf(b.x, b.z, 5) < 0.45 ? 0xb9bcbf : 0x77736d);
    quad(K.roof, [bx0, h, bz1], [bx1, h, bz1], [bx1, h, bz0], [bx0, h, bz0], [[bx0 / 8, bz1 / 8], [bx1 / 8, bz1 / 8], [bx1 / 8, bz0 / 8], [bx0 / 8, bz0 / 8]], roofCol, roofCol);

    if (tower) { drawTower(b, st, faces, body, trim); return; }

    // shops on the ground floor (4.2 m), or a house's garage and front door (3 m)
    const shop = !!front || (style?.shops !== undefined ? style.shops : st.kind !== "flats" || h - gl >= 20 || hashOf(b.x, b.z, 9) < 0.2);
    const G = shop ? GROUND : 3.0;
    const storeys = Math.max(1, Math.floor((h - gl - G - 1.0) / STOREY));
    const gh = gl + Math.max(2.6, Math.min(G, h - gl - 1.0 - storeys * STOREY));   // the top of the ground floor
    const winTop = gh + storeys * STOREY;
    const wallTex = st.kind === "brick" ? K.brick : st.kind === "stucco" ? K.stucco : K.flats;
    // the longest street front carries the fire escape / is cut into houses
    const streets = faces.filter((F) => F.street);
    const main = streets.slice().sort((a, c) => c.L - a.L)[0];
    const rowHouses = st.kind === "flats" && h - gl < 20 && main && main.L >= 13 && !style;
    const fireEscape = st.kind === "brick" && main && main.L >= 8 && storeys >= 3 && hashOf(b.x, b.z, 7) < 0.8;
    for (const F of faces) {
      if (!F.street) {
        // a party wall or a back wall (drawn whole: the 0.5 m gaps between
        // lots show it), mostly plain, with its coping
        if (back.includes(F.i)) {
          // a back wall over a garden, or the end of a row (a hill house): its windows too
          faceRect(K.side, F, -F.L / 2, F.L / 2, y0, gh, 0, [0, F.L / 6], [y0 / 6.6, gh / 6.6], body, trim);
          faceRect(wallTex, F, -F.L / 2, F.L / 2, gh, winTop, 0, [0, Math.max(1, Math.round(F.L / 2.6))], [0, storeys], body, trim);
          faceRect(K.side, F, -F.L / 2, F.L / 2, winTop, h, 0, [0, 0.01], [0.5, 0.51], body, trim);
        } else faceRect(K.side, F, -F.L / 2, F.L / 2, y0, h, 0, [0, F.L / 6], [y0 / 6.6, h / 6.6], body, trim);
        // the parapet's coping along the edge
        if (coping) boxRange(K.plain, rectAlong(F, -F.L / 2, F.L / 2, 0, -0.35), h, h + coping, trim);
        continue;
      }
      // the street front, cut into units (row houses: each its own colour and bay)
      const units = [];
      if (rowHouses && F === main) {
        const n = Math.max(2, Math.round(F.L / 8));
        for (let k = 0; k < n; k++) units.push([-F.L / 2 + (k * F.L) / n, -F.L / 2 + ((k + 1) * F.L) / n, k]);
      } else units.push([-F.L / 2, F.L / 2, 0]);
      for (const [s0, s1, k] of units) {
        const ub = units.length > 1 ? col(pick(FLATS, hashOf(b.x + k * 3.7, b.z, 11))) : body;
        const ut = units.length > 1 ? col(pick(FLAT_TRIM, hashOf(b.x + k * 3.7, b.z, 12))) : trim;
        const L = s1 - s0, m = Math.max(1, Math.round(L / 2.6));
        // upper storeys (windows), the frieze, the cornice
        faceRect(wallTex, F, s0, s1, gh, winTop, 0, [0, m], [0, storeys], ub, ut);
        const fTop = h - 0.75;
        if (fTop - winTop > 0.25) faceRect(K.frieze, F, s0, s1, winTop, fTop, 0, [0, L / 1.6], [0, 1], ub, ut);
        // the cornice: from the wall out to the solid's face, the coping on top
        // (at a street corner the face ending there fills the corner square: each square once)
        const e0 = 0, e1 = s1 === F.L / 2 && faces[(F.i + 1) % 4].street ? faces[(F.i + 1) % 4].ins : 0;
        boxRange(K.plain, rectAlong(F, s0 + e0, s1 + e1, F.ins, 0), h - 0.75, h + coping, ut);
        if (st.kind === "stucco" && coping) boxRange(K.plain, rectAlong(F, s0 + e0, s1 + e1, F.ins, 0.25), h + coping, h + coping + 0.12, ut);   // tile coping
        // the ground floor: shops or house fronts, recessed
        const nCells = Math.max(1, Math.round(L / 6.5));
        // below the street level (a house on a hill, down the slope): the foundation
        if (y0 < gl - 0.05) faceRect(K.side, F, s0, s1, y0, gl, 0, [0, L / 6], [y0 / 6.6, gl / 6.6], ub, ut);
        for (let c = 0; c < nCells; c++) {
          const a = s0 + (c * L) / nCells, e = s0 + ((c + 1) * L) / nCells;
          const r = hashOf(b.x + c, b.z + k, 13);
          const cell = front ? front(F, c, nCells) : shop ? Math.floor(r * GROUND_CELLS.shops) : GROUND_CELLS.shops + Math.floor(r * GROUND_CELLS.homes);
          const cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 4;
          const rec = shop ? SHOP_REC : 0.15;
          faceRect(front ? K.front : K.ground, F, a, e, gl, gh, -rec, [cu + 0.002, cu + 0.248], [cv + 0.002, cv + 0.248 * ((gh - gl) / GROUND)], ub, ut);
          // the reveal either side and the soffit over a recessed front
          if (rec > 0.2) {
            for (const s of [a, e]) { const U = [[0.01, 0.01], [0.01, 0.01], [0.01, 0.01], [0.01, 0.01]]; if (s === a) quad(K.plain, facePt(F, s, gl, 0), facePt(F, s, gl, -rec), facePt(F, s, gh, -rec), facePt(F, s, gh, 0), U, ub, ub); else quad(K.plain, facePt(F, s, gl, -rec), facePt(F, s, gl, 0), facePt(F, s, gh, 0), facePt(F, s, gh, -rec), U, ub, ub); }
            quad(K.plain, facePt(F, a, gh, -rec), facePt(F, e, gh, -rec), facePt(F, e, gh, 0), facePt(F, a, gh, 0), [[0.01, 0.01], [0.01, 0.01], [0.01, 0.01], [0.01, 0.01]], ut, ut);
            if (r < 0.75 || front) awnings.push({ F, a: a + 0.4, e: e - 0.4, y: gh - 1.25, depth: rec + F.ins - 0.05, color: front ? st.awning : pick(AWNINGS, hashOf(b.x, b.z + c, 17)) });
          }
        }
        // the bays: one every 6-8 m, from the first floor to the frieze
        if (st.kind === "flats" && L >= 5.5 && storeys >= 1) {
          const nb = Math.max(1, Math.round(L / 7));
          for (let q = 0; q < nb; q++) {
            const sc = s0 + ((q + 0.5) * L) / nb + (nb === 1 && units.length === 1 ? -L * 0.15 : 0);
            bay(F, sc, gh + 0.15, winTop, ub, ut);
          }
        }
      }
      // a fire escape down the main street front
      if (fireEscape && F === main) fireEscapeOn(F, gh, storeys);
    }
    // chimneys on the low houses, a stair head on the taller roofs, now and then a water tank
    const rr = hashOf(b.x, b.z, 21);
    if (front) return;
    if (h - gl < 16 && b.w > 6) chimneys.push([bx0 + 0.6 + rr * 0.4, h, (bz0 + bz1) / 2 + (rr - 0.5) * (bz1 - bz0) * 0.5], [bx1 - 0.6 - rr * 0.4, h, (bz0 + bz1) / 2 - (rr - 0.5) * (bz1 - bz0) * 0.4]);
    else if (h - gl >= 16 && Math.min(bx1 - bx0, bz1 - bz0) > 8 && rr < 0.55) heads.push([(bx0 + bx1) / 2 + (rr - 0.3) * (bx1 - bx0) * 0.4, h, (bz0 + bz1) / 2 + (0.5 - rr) * (bz1 - bz0) * 0.4, rr * 3]);
    if (st.kind === "brick" && rr > 0.86 && Math.min(bx1 - bx0, bz1 - bz0) > 9) tanks.push([(bx0 + bx1) / 2 + 2, h, (bz0 + bz1) / 2 - 2]);
  }

  // a rectangle in a face's frame: along s0..s1, out from o1 to o0 (o
  // positive = in front of the wall plane) as an axis-aligned x/z box range
  function rectAlong(F, s0, s1, o0, o1) {
    const a = facePt(F, s0, 0, o0), c = facePt(F, s1, 0, o1);
    return [Math.min(a[0], c[0]), Math.max(a[0], c[0]), null, null, Math.min(a[2], c[2]), Math.max(a[2], c[2])];
  }
  // boxQuads with rectAlong's x/z ranges (y0, y1 given)
  function boxRange(Bk, rect, y0, y1, c, t = c, skip = "") { boxQuads(Bk, rect[0], rect[1], y0, y1, rect[4], rect[5], c, t, skip); }

  // a three-sided bay window: front facet 2 m wide, the sides at 45 degrees,
  // standing INS out (to the solid's face)
  function bay(F, sc, y0, y1, ub, ut) {
    const p = Math.min(INS, F.ins) - 0.02, fw = 1.9, half = fw / 2 + p;
    if (p < 0.3) return;
    const n = Math.max(1, Math.round((y1 - y0) / STOREY));
    const pts = [[sc - half, 0], [sc - fw / 2, p], [sc + fw / 2, p], [sc + half, 0]];
    for (let k = 0; k < 3; k++) {
      const [sa, oa] = pts[k], [sb, ob] = pts[k + 1];
      quad(K.bay, facePt(F, sa, y0, oa), facePt(F, sb, y0, ob), facePt(F, sb, y1, ob), facePt(F, sa, y1, oa), [[0, 0], [1, 0], [1, n], [0, n]], ub, ut);
    }
    // its cap and soffit (plain trim)
    const P = (s, o, y) => facePt(F, s, y, o), U = [[0.01, 0.01], [0.01, 0.01], [0.01, 0.01], [0.01, 0.01]];
    quad(K.plain, P(sc - half, 0, y1), P(sc + half, 0, y1), P(sc + fw / 2, p, y1), P(sc - fw / 2, p, y1), U, ut, ut);
    quad(K.plain, P(sc - fw / 2, p, y0), P(sc + fw / 2, p, y0), P(sc + half, 0, y0), P(sc - half, 0, y0), U, ut, ut);
  }
  // an iron fire escape: a landing on every storey, railings, ladders between
  function fireEscapeOn(F, gh, storeys) {
    const w = Math.min(5.2, F.L - 2), s0 = -w / 2 + (F.L > 12 ? F.L * 0.18 : 0), s1 = s0 + w, d = F.ins - 0.03;
    const iron = col(0x1d1f22);
    for (let k = 1; k <= storeys; k++) {
      const y = gh + (k - 1) * STOREY + 0.05;
      boxRange(K.iron, rectAlong(F, s0, s1, d, 0), y, y + 0.08, iron);
      // railings: front and ends (alpha-tested bars)
      faceRect(K.rail, F, s0, s1, y + 0.08, y + 1.0, d, [0, w / 0.9], [0, 1], WHITE, WHITE);
      for (const s of [s0, s1]) quad(K.rail, facePt(F, s, y + 0.08, 0), facePt(F, s, y + 0.08, d), facePt(F, s, y + 1.0, d), facePt(F, s, y + 1.0, 0), [[0, 0], [d / 0.9, 0], [d / 0.9, 1], [0, 1]], WHITE, WHITE);
      // the ladder up to the next landing (a slanted strip of rungs)
      if (k < storeys) {
        const la = s0 + (k % 2 ? 0.4 : w - 1.4), lb = la + 1.0, o = d * 0.55;
        quad(K.rail, facePt(F, la, y + 0.1, o), facePt(F, lb, y + 0.1, o), facePt(F, lb + (k % 2 ? 1.6 : -1.6), y + STOREY, o), facePt(F, la + (k % 2 ? 1.6 : -1.6), y + STOREY, o), [[0, 0], [1, 0], [1, 3.6], [0, 3.6]], WHITE, WHITE);
      }
    }
  }
  // a tower: lobby, window bands, crown band; every exposed face
  function drawTower(b, st, faces, body, trim) {
    const h = b.h, tex = st.kind === "deco" ? K.deco : st.kind === "granite" ? K.granite : K.glass;
    const SH = 3.8, lobby = 6.2, crown = Math.min(8, Math.max(4, h * 0.06));
    // the topmost box of a setback stack gets the crown; a base under a shaft a plain cornice
    const capped = world.buildings.some((o) => o !== b && o.kind === "block" && o.h > h + 1 && Math.abs(o.x - b.x) < 0.5 && Math.abs(o.z - b.z) < 0.5);
    for (const F of faces) {
      const y0 = F.street ? 0 : Math.max(0, F.top - 0.3);
      if (h - y0 < 0.6) continue;
      const m = Math.max(1, Math.round(F.L / 3));
      if (y0 < lobby) faceRect(K.lobby, F, -F.L / 2, F.L / 2, y0, lobby, 0, [0, Math.max(1, Math.round(F.L / 6.5))], [y0 / lobby, 1], body, trim);
      const wy0 = Math.max(lobby, y0), wy1 = capped ? h - 1.2 : h - crown;
      if (wy1 > wy0) faceRect(tex, F, -F.L / 2, F.L / 2, wy0, wy1, 0, [0, m], [(wy0 - lobby) / SH, (wy1 - lobby) / SH], body, trim);
      if (capped) faceRect(K.side, F, -F.L / 2, F.L / 2, Math.max(wy1, y0), h, 0, [0, 0.01], [0, 0.01], body, trim);
      else faceRect(K.crown, F, -F.L / 2, F.L / 2, Math.max(wy1, y0), h, 0, [0, m], [0, 1], body, trim);
      // the coping
      boxRange(K.plain, rectAlong(F, -F.L / 2, F.L / 2, 0, -0.45), h, h + 0.3, trim);
    }
    // a lit mast on the tallest (above the ceiling: no one flies over them)
    if (!capped && h > 120) fins.push([b.x, h, b.z, Math.min(b.w, b.d)]);
  }

  // The corner pharmacy at Steiner & Hayes, the pickup: cream stucco and
  // green trim, its shop windows under green awnings on both streets, the
  // corner door under an Rx, a blade sign over Steiner; on the flat roof,
  // inside a parapet, the drone pad (a raised deck with a hazard-striped
  // edge and edge lights) and the dock kiosk where the pharmacist hands
  // the parcel out. Every piece is drawn on its own solid.
  function drawPharmacy(P) {
    const b = { x: (P.x0 + P.x1) / 2, z: (P.z0 + P.z1) / 2, w: P.x1 - P.x0, d: P.z1 - P.z0, h: P.h };
    const style = { kind: "stucco", body: 0xf1ead8, trim: 0x2f6b4f, awning: 0x2f6b4f };
    // shop cells: the corner door (Rx) at the corner, the name in the middle of the Hayes front, "PHARMACY" on Steiner
    const front = (F, c, n) => {
      if (F.i === 0) return c === 0 ? 1 : c === Math.floor(n / 2) ? 0 : c % 2 ? 2 : 5;
      if (F.i === 3) return c === n - 1 ? 1 : c === Math.floor((n - 1) / 2) ? 3 : 2;
      return c % 2 ? 5 : 4;
    };
    building(b, { style, front, coping: 0 });
    const body = col(style.body), green = col(style.trim), cream = col(0xfaf6ec);
    // the parapet: on its solids, body colour with a green coping
    for (const p of world.buildings.filter((o) => o.kind === "sf-pharmacy-parapet")) {
      boxQuads(K.plain, p.x - p.w / 2, p.x + p.w / 2, p.y0, p.h - 0.1, p.z - p.d / 2, p.z + p.d / 2, body);
      boxQuads(K.plain, p.x - p.w / 2, p.x + p.w / 2, p.h - 0.1, p.h, p.z - p.d / 2, p.z + p.d / 2, green);
    }
    // the dock kiosk (green, a white band at the top; its hatch faces the pad)
    const k = world.buildings.find((o) => o.kind === "sf-pharmacy-dock");
    if (k) {
      boxQuads(K.plain, k.x - k.w / 2, k.x + k.w / 2, k.y0, k.h - 0.45, k.z - k.d / 2, k.z + k.d / 2, green, green, "w");
      boxQuads(K.plain, k.x - k.w / 2, k.x + k.w / 2, k.h - 0.45, k.h, k.z - k.d / 2, k.z + k.d / 2, cream);
      pharmacyParts.push({ kind: "hatch", x: k.x - k.w / 2, z0: k.z - k.d / 2, z1: k.z + k.d / 2, y0: k.y0, y1: k.h - 0.45 });
    }
    const pad = world.buildings.find((o) => o.kind === "sf-drone-pad");
    if (pad) pharmacyParts.push({ ...pad, kind: "pad" });
    const sg = world.buildings.find((o) => o.kind === "sf-pharmacy-sign");
    if (sg) {
      pharmacyParts.push({ ...sg, kind: "sign" });
      // two brackets back to the wall (the wall stands INS behind the solid's face)
      for (const y of [sg.y0 + 0.6, sg.h - 0.6]) boxQuads(K.iron, sg.x + sg.w / 2, P.x0 + INS, y - 0.06, y + 0.06, sg.z - 0.05, sg.z + 0.05, col(0x1d1f22));
    }
  }

  // ---- materials and meshes
  const mats = {
    flats: maskMaterial(THREE, flatsTex(THREE)), brick: maskMaterial(THREE, brickTex(THREE), { roughness: 0.9 }), stucco: maskMaterial(THREE, stuccoTex(THREE)),
    side: maskMaterial(THREE, sideTex(THREE)), bay: maskMaterial(THREE, bayTex(THREE)), frieze: maskMaterial(THREE, friezeTex(THREE)),
    ground: maskMaterial(THREE, groundTex(THREE), { roughness: 0.7 }), front: maskMaterial(THREE, groundTex(THREE, PHARMACY_WORDS), { roughness: 0.7 }),
    deco: maskMaterial(THREE, decoTex(THREE), { roughness: 0.75 }), granite: maskMaterial(THREE, graniteTex(THREE), { roughness: 0.5 }),
    glass: maskMaterial(THREE, curtainTex(THREE), { roughness: 0.3, glass: 0x3a5468 }), crown: maskMaterial(THREE, crownTex(THREE)), lobby: maskMaterial(THREE, lobbyTex(THREE)),
  };
  const meshes = [];
  const addMesh = (geo, mat, cast = true) => { if (!geo) return null; const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; root.add(m); meshes.push(m); return m; };
  for (const [k, mat] of Object.entries(mats)) addMesh(geometry(THREE, K[k]), mat, k !== "ground");
  addMesh(geometry(THREE, K.plain), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  addMesh(geometry(THREE, K.roof), new THREE.MeshStandardMaterial({ vertexColors: true, map: roofTex(THREE), roughness: 0.95 }), false);
  addMesh(geometry(THREE, K.iron), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }));
  const railTex = canvasTex(THREE, 64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, 5); g.fillRect(0, h * 0.5, w, 3); for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2.5, h);
  }, { srgb: true });
  addMesh(geometry(THREE, K.rail), new THREE.MeshStandardMaterial({ color: 0x1d1f22, map: railTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }));

  // the pharmacy's drone pad, its kiosk hatch and its blade sign
  for (const part of pharmacyParts) {
    if (part.kind === "pad") {
      const p = part, x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2;
      const deck = canvasTex(THREE, 512, 512, (g, w) => {
        g.fillStyle = "#3b3f45"; g.fillRect(0, 0, w, w);
        speckle(g, w, w, 2500, 9, (g2, x, y, rn) => { g2.fillStyle = rn() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)"; g2.fillRect(x, y, 2, 2); });
        // the hazard-striped edge, 0.6 m (24 px) wide
        const e = 24; g.save(); g.beginPath(); g.rect(0, 0, w, w); g.rect(e, e, w - 2 * e, w - 2 * e); g.clip("evenodd");
        g.fillStyle = "#f2c230"; g.fillRect(0, 0, w, w); g.fillStyle = "#1b1c1f";
        for (let x = -w; x < 2 * w; x += 36) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 18, 0); g.lineTo(x + 18 - w, w); g.lineTo(x - w, w); g.fill(); }
        g.restore();
        // white corner marks and the words along the side that faces the kiosk
        g.fillStyle = "#f4f2ea"; for (const [cx, cy, sx, sy] of [[e + 10, e + 10, 1, 1], [w - e - 10, e + 10, -1, 1], [e + 10, w - e - 10, 1, -1], [w - e - 10, w - e - 10, -1, -1]]) { g.fillRect(cx, cy, sx * 44, sy * 8); g.fillRect(cx, cy, sx * 8, sy * 44); }
        g.save(); g.translate(w - e - 26, w / 2); g.rotate(Math.PI / 2); g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 30px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("DRONE PICKUP", 0, 0); g.restore();
        g.save(); g.translate(e + 26, w / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 30px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("HAYES ST. PHARMACY", 0, 0); g.restore();
      }, { repeat: false, srgb: true });
      const top = new THREE.PlaneGeometry(p.w, p.d).rotateX(-Math.PI / 2).translate(p.x, p.h, p.z);
      addMesh(top, new THREE.MeshStandardMaterial({ map: deck, roughness: 0.8 }), false);
      // the deck's sides with a strip of edge lights
      // the deck's edge (edge lights) over its steel frame (posts and X-bracing)
      const sideTex = canvasTex(THREE, 256, 64, (g, w, h) => {
        g.fillStyle = "#3d4147"; g.fillRect(0, 0, w, h);
        g.strokeStyle = "#24262a"; g.lineWidth = 3; for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 64, h); g.moveTo(x + 64, 16); g.lineTo(x, h); g.stroke(); }
        g.fillStyle = "#24262a"; for (let x = 0; x < w; x += 64) g.fillRect(x, 16, 6, h - 16);
        g.fillStyle = "#2c2f34"; g.fillRect(0, 0, w, 16); for (let x = 8; x < w; x += 32) { g.fillStyle = "#7dffb0"; g.fillRect(x, 5, 10, 6); }
      }, { srgb: true });
      sideTex.repeat.set(p.w / 3, 1);
      const sides = bucket(), c0 = col(0xffffff);
      boxQuads(sides, x0, x1, p.y0, p.h, z0, z1, c0, c0, "tb");
      const sg = geometry(THREE, sides); const uv = sg.attributes.uv, pos = sg.attributes.position;
      for (let i = 0; i < uv.count; i++) { const along2 = Math.abs(sg.attributes.normal.getX(i)) > 0.5 ? pos.getZ(i) : pos.getX(i); uv.setXY(i, along2 / 13 * 4, (pos.getY(i) - p.y0) / (p.h - p.y0)); }
      sg.deleteAttribute("trim"); sg.deleteAttribute("color");
      addMesh(sg, new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6, metalness: 0.3, emissive: 0xffffff, emissiveMap: sideTex, emissiveIntensity: 0.25 }), false);
    } else if (part.kind === "hatch") {
      const t = canvasTex(THREE, 256, 128, (g, w, h) => {
        g.fillStyle = "#2f6b4f"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#f4f2ea"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 20px "IBM Plex Sans Condensed", Arial, sans-serif`; g.fillText("DRONE PICKUP", w / 2, 16);
        // the lockers and the hatch (a lit opening with the cooler waiting)
        g.fillStyle = "#c9cfd3"; g.fillRect(14, 30, w - 28, h - 36);
        g.strokeStyle = "#7d868c"; g.lineWidth = 2; for (let x = 14; x <= w - 14; x += 38) { g.beginPath(); g.moveTo(x, 30); g.lineTo(x, h - 6); g.stroke(); } for (let y = 30; y <= h - 6; y += 23) { g.beginPath(); g.moveTo(14, y); g.lineTo(w - 14, y); g.stroke(); }
        g.fillStyle = "#fff3d0"; g.fillRect(w / 2 - 34, 54, 68, 40); g.fillStyle = "#3d8fd6"; g.fillRect(w / 2 - 16, 70, 32, 22); g.fillStyle = "#ffffff"; g.fillRect(w / 2 - 16, 70, 32, 5);
      }, { repeat: false, srgb: true });
      const g = new THREE.PlaneGeometry(part.z1 - part.z0, part.y1 - part.y0).rotateY(-Math.PI / 2).translate(part.x, (part.y0 + part.y1) / 2, (part.z0 + part.z1) / 2);
      addMesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 }), false);
    } else if (part.kind === "sign") {
      const p = part;
      const t = canvasTex(THREE, 128, 384, (g, w, h) => {
        g.fillStyle = "#24553f"; g.fillRect(0, 0, w, h);
        g.strokeStyle = "#f2c230"; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
        g.fillStyle = "#f4f2ea"; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = `italic 800 44px Georgia, serif`; g.fillText("Rx", w / 2, 40);
        g.font = `800 34px "IBM Plex Sans Condensed", Arial, sans-serif`;
        "PHARMACY".split("").forEach((ch, i) => g.fillText(ch, w / 2, 86 + i * 36));
      }, { repeat: false, srgb: true });
      const geo = bucket(), c0 = col(0xffffff);
      boxQuads(geo, p.x - p.w / 2, p.x + p.w / 2, p.y0, p.h, p.z - p.d / 2, p.z + p.d / 2, c0, c0, "ns");
      addMesh(geometry(THREE, geo), new THREE.MeshStandardMaterial({ color: 0x24553f, roughness: 0.6 }));
      const mt = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 });
      addMesh(new THREE.PlaneGeometry(p.w, p.h - p.y0).translate(p.x, (p.y0 + p.h) / 2, p.z + p.d / 2 + 0.005), mt, false);
      addMesh(new THREE.PlaneGeometry(p.w, p.h - p.y0).rotateY(Math.PI).translate(p.x, (p.y0 + p.h) / 2, p.z - p.d / 2 - 0.005), mt, false);
    }
  }

  // the hospital's roof (the finish): the H pad's landing area marked out
  // as heliports are, a white-edged square with red crosses at its corners,
  // the word on the side you come from, green edge lights (paint only:
  // the pad's own disc is left clear)
  const hosp = world.buildings.find((o) => o.kind === "hospital");
  if (hosp) {
    const S = Math.min(hosp.w, hosp.d) - 6, R = 7.4 / S;   // the square, and the H disc's radius as a share of it
    const t = canvasTex(THREE, 512, 512, (g, w) => {
      g.fillStyle = "#4a4e55"; g.fillRect(0, 0, w, w);
      g.strokeStyle = "#f4f2ea"; g.lineWidth = 10; g.setLineDash([36, 18]); g.strokeRect(14, 14, w - 28, w - 28); g.setLineDash([]);
      g.fillStyle = "#d8342c"; for (const [cx, cy] of [[70, 70], [w - 70, 70], [70, w - 70], [w - 70, w - 70]]) { g.fillRect(cx - 30, cy - 10, 60, 20); g.fillRect(cx - 10, cy - 30, 20, 60); }
      g.fillStyle = "#f4f2ea"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 34px "IBM Plex Sans Condensed", Arial, sans-serif`; g.save(); g.translate(w / 2, 52); g.rotate(Math.PI); g.fillText("HOSPITAL", 0, 0); g.restore();   // read from the north, where you come from
      g.fillStyle = "#7dffb0"; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.beginPath(); g.arc(w / 2 + Math.cos(a) * (w * R + 10), w / 2 + Math.sin(a) * (w * R + 10), 5, 0, 7); g.fill(); }
      g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(w / 2, w / 2, w * R, 0, 7); g.fill();
    }, { repeat: false, srgb: true });
    const plane = new THREE.PlaneGeometry(S, S).rotateX(-Math.PI / 2).translate(hosp.x, hosp.h + 0.01, hosp.z);
    addMesh(plane, new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.08, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false);
  }

  // awnings: a sloped canvas over each shopfront, striped, in the shop's colour
  if (awnings.length) {
    const stripes = canvasTex(THREE, 64, 16, (g, w, h) => { for (let x = 0; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? "#f1ece2" : "#ffffff"; g.fillRect(x, 0, 8, h); } g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, h - 3, w, 3); }, { srgb: true });
    const B = bucket();
    for (const A of awnings) {
      const c = col(A.color), F = A.F, drop = 0.6, len = A.e - A.a;   // under the sign band
      // the slope from the shopfront out to the solid's face, and its valance
      quad(B, facePt(F, A.a, A.y - drop, A.depth - SHOP_REC), facePt(F, A.e, A.y - drop, A.depth - SHOP_REC), facePt(F, A.e, A.y, -SHOP_REC), facePt(F, A.a, A.y, -SHOP_REC), [[0, 0], [len / 1.2, 0], [len / 1.2, 1], [0, 1]], c, c);
      quad(B, facePt(F, A.a, A.y - drop - 0.35, A.depth - SHOP_REC), facePt(F, A.e, A.y - drop - 0.35, A.depth - SHOP_REC), facePt(F, A.e, A.y - drop, A.depth - SHOP_REC), facePt(F, A.a, A.y - drop, A.depth - SHOP_REC), [[0, 0], [len / 1.2, 0], [len / 1.2, 0.3], [0, 0.3]], c, c);
    }
    const g = geometry(THREE, B); g.deleteAttribute("trim");
    addMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: stripes, roughness: 0.8, side: THREE.DoubleSide }), false);
  }
  // roof objects: stair heads (stucco boxes with a door), brick chimneys, cedar tanks
  const place = (mesh, list, f) => { const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0); list.forEach((it, i) => { f(it, V, Q, S, Y); mesh.setMatrixAt(i, Mx.compose(V, Q, S)); }); mesh.castShadow = true; root.add(mesh); meshes.push(mesh); };
  if (heads.length) place(new THREE.InstancedMesh(new THREE.BoxGeometry(3.0, 2.3, 2.6).translate(0, 1.15, 0), new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.9 }), heads.length), heads, ([x, y, z, r], V, Q, S, Y) => { V.set(x, y, z); Q.setFromAxisAngle(Y, Math.round(r) * Math.PI / 2); });
  if (chimneys.length) place(new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1.3, 0.9).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ color: 0x8e4a38, roughness: 0.95 }), chimneys.length), chimneys, ([x, y, z], V) => V.set(x, y, z));
  if (tanks.length) {
    const wood = new THREE.CylinderGeometry(1.7, 1.8, 3.2, 12).translate(0, 4.0, 0).toNonIndexed(), cap = new THREE.ConeGeometry(1.95, 1.1, 12).translate(0, 6.15, 0).toNonIndexed();
    const legs = [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].map(([x, z]) => new THREE.BoxGeometry(0.2, 2.4, 0.2).translate(x, 1.2, z).toNonIndexed());
    const tint = (g, c) => { const cc = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = cc.r; a[i + 1] = cc.g; a[i + 2] = cc.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
    const parts = [tint(wood, 0x8a6446), tint(cap, 0x6e4f38), ...legs.map((l) => tint(l, 0x33363b))];
    const geo = new THREE.BufferGeometry();
    for (const n of ["position", "normal", "color"]) { const arr = new Float32Array(parts.reduce((s, g) => s + g.attributes[n].array.length, 0)); let o = 0; for (const g of parts) { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; } geo.setAttribute(n, new THREE.BufferAttribute(arr, 3)); }
    place(new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), tanks.length), tanks, ([x, y, z], V) => V.set(x, y, z));
  }
  if (fins.length) place(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.35, 14, 6).translate(0, 7, 0), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.7, roughness: 0.35 }), fins.length), fins, ([x, y, z], V) => V.set(x, y, z));
  void low;
  return { meshes, count: blocks.length };
}

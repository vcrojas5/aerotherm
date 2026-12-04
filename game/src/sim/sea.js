// ============================================================
// The sea: a water surface, the ground under it (a heightfield) and
// rock with caves in it (a voxel volume). Pure geometry, no rendering,
// so the simulation and the tests share it with the drawing code.
//
// A map with a sea (map.sea, read by buildWorld in world.js) gives:
//   level   the water surface height [m] (0: altitudes are above sea level)
//   floor   { xs, zs, height(x, z) }: the ground, land and seabed alike
//           (above `level` on land, below it under water), sampled on
//           the grid xs x zs (sorted coordinates, any spacing)
//   rock    { x0, y0, z0, nx, ny, nz, cell, field(x, y, z) } (optional):
//           rock that a heightfield cannot hold (overhangs, caves):
//           field < 0 inside the rock, > 0 in the water
//
// What you see is what you hit, exactly:
//  - The ground is a triangulated heightfield. The drawing uses the same
//    nodes and the same diagonal in every cell (heightfieldIndex), so
//    floorAt(x, z) is the height of the drawn triangle under (x, z).
//  - The rock is drawn as a surface-nets mesh of its field, and a cell
//    of the volume is solid when any of its 8 corners is inside the rock.
//    Every mesh vertex lies in a cell with a sign change and every face
//    joins the cells round one grid edge, so the drawn rock lies inside
//    the solid cells; the solid reaches at most one cell (1 m) beyond it.
// ============================================================

// ---------------------------------------------------------------- grids
// Coordinates from spans [[from, to, step], ...] (each span starts where
// the last one ended; the last coordinate is `to` of the last span).
export function axis(spans) {
  const out = [];
  for (const [a, b, step] of spans) {
    const n = Math.max(1, Math.round((b - a) / step));
    for (let i = 0; i < n; i++) {
      const v = a + ((b - a) * i) / n;
      if (!out.length || v > out[out.length - 1] + 1e-9) out.push(v);
    }
  }
  const last = spans[spans.length - 1][1];
  if (last > out[out.length - 1] + 1e-9) out.push(last);
  return Float64Array.from(out);
}

// index of the cell [a[i], a[i+1]] holding v (clamped to the grid)
function cellOf(a, v) {
  let lo = 0, hi = a.length - 2;
  if (v <= a[0]) return 0;
  if (v >= a[hi + 1]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}

// ---------------------------------------------------------------- heightfield
// Heights at the grid nodes (row j = zs[j], column i = xs[i]). Each cell
// is split on its diagonal from (i, j) to (i + 1, j + 1): the triangle
// (00, 10, 11) where u >= v, (00, 11, 01) where u < v. Outside the grid
// the edge cell's plane is held flat (clamped).
export function bakeHeightfield(xs, zs, height) {
  const nx = xs.length, nz = zs.length;
  const h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = height(xs[i], zs[j]);
  return heightfieldFrom(xs, zs, h);
}
export function heightfieldFrom(xs, zs, h) {
  const nx = xs.length;
  return {
    xs, zs, h,
    x0: xs[0], x1: xs[xs.length - 1], z0: zs[0], z1: zs[zs.length - 1],
    at(x, z) {
      const i = cellOf(xs, x), j = cellOf(zs, z);
      const u = Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i])));
      const v = Math.min(1, Math.max(0, (z - zs[j]) / (zs[j + 1] - zs[j])));
      const k = j * nx + i;
      const h00 = h[k], h10 = h[k + 1], h01 = h[k + nx], h11 = h[k + nx + 1];
      return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
    },
  };
}
// Triangle indices for the heightfield's nodes, the same split as at().
// Rows j0..j1, columns i0..i1 (node indices, inclusive) for a chunk.
export function heightfieldIndex(nx, i0, i1, j0, j1, local = true) {
  const w = i1 - i0 + 1;
  const idx = [];
  const id = (i, j) => (local ? (j - j0) * w + (i - i0) : j * nx + i);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    // y up, x east, z south: (a, c, b) and (a, d, c) face up
    idx.push(a, c, b, a, d, c);
  }
  return idx;
}

// ---------------------------------------------------------------- noise
// Smooth value noise in [-1, 1] (deterministic, integer-lattice hash).
function hash3(i, j, k) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}
const fade = (t) => t * t * (3 - 2 * t);
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = fade(x - i), v = fade(y - j), w = fade(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v),
    w,
  );
}
export const noise2 = (x, z) => noise3(x, 0.5, z);

// ---------------------------------------------------------------- signed distances (2-D, metres)
export function sdCapsule2(px, pz, ax, az, bx, bz, r) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz) - r;
}
// distance from p to the polyline pts [{x, y, z}] in 3-D, and the
// parameter (arc length) of the nearest point
export function polylineDist3(px, py, pz, pts) {
  let best = Infinity, s = 0, sBest = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz, L = Math.sqrt(L2);
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy + (pz - a.z) * dz) / L2)) : 0;
    const ex = px - a.x - t * dx, ey = py - a.y - t * dy, ez = pz - a.z - t * dz, d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (d < best) { best = d; sBest = s + t * L; }
    s += L;
  }
  return { d: best, s: sBest };
}

// ---------------------------------------------------------------- rock volume
// Field values at the (nx + 1) (ny + 1) (nz + 1) corners, and the solid
// cells (any corner inside the rock). Cached per descriptor: a session
// that loads the map again does not voxelize it again.
const ROCK_CACHE = new WeakMap();
export function rockVolume(desc) {
  const hit = ROCK_CACHE.get(desc);
  if (hit) return hit;
  const { x0, y0, z0, nx, ny, nz, cell, field } = desc;
  const NX = nx + 1, NY = ny + 1, NZ = nz + 1;
  const f = new Float32Array(NX * NY * NZ);
  const cid = (i, j, k) => (k * NY + j) * NX + i;
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) f[cid(i, j, k)] = field(x0 + i * cell, y0 + j * cell, z0 + k * cell);
  const occ = new Uint8Array(nx * ny * nz);
  const oid = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let any = false;
    for (let c = 0; c < 8 && !any; c++) if (f[cid(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))] < 0) any = true;
    if (any) occ[oid(i, j, k)] = 1;
  }
  const solidCell = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && occ[oid(i, j, k)] === 1;
  // The rock is where the trilinear field (the corners' values blended
  // across each cell) is negative: the surface the drawing's surface nets
  // follow (below). A cell is "occupied" if any of its corners is in rock;
  // the field can be negative only in an occupied cell (it is a blend of
  // its corners), so the occupied cells are a quick, safe pre-check, and
  // the exact answer comes from the field. (Solid whole cells instead made
  // the hitbox up to a cell bigger than the rock as drawn: walls stopped
  // the drone short of the rock you could see, the squeeze 2.6 m clear
  // where 5.6 m was drawn.)
  const fAt = (i, j, k, u, v, w) => {
    const c000 = f[cid(i, j, k)], c100 = f[cid(i + 1, j, k)], c010 = f[cid(i, j + 1, k)], c110 = f[cid(i + 1, j + 1, k)];
    const c001 = f[cid(i, j, k + 1)], c101 = f[cid(i + 1, j, k + 1)], c011 = f[cid(i, j + 1, k + 1)], c111 = f[cid(i + 1, j + 1, k + 1)];
    const a0 = c000 + (c100 - c000) * u, a1 = c010 + (c110 - c010) * u, b0 = c001 + (c101 - c001) * u, b1 = c011 + (c111 - c011) * u;
    const lo = a0 + (a1 - a0) * v, hi = b0 + (b1 - b0) * v;
    return lo + (hi - lo) * w;
  };
  // any rock in the box [xa, xb] x [ya, yb] x [za, zb]: in each occupied
  // cell the box overlaps, the field over that piece of the box is
  // multilinear, so its least value is at one of the piece's 8 corners
  const boxHits = (xa, xb, ya, yb, za, zb) => {
    const gx0 = (xa - x0) / cell, gx1 = (xb - x0) / cell, gy0 = (ya - y0) / cell, gy1 = (yb - y0) / cell, gz0 = (za - z0) / cell, gz1 = (zb - z0) / cell;
    const i0 = Math.max(0, Math.floor(gx0)), i1 = Math.min(nx - 1, Math.floor(gx1));
    const j0 = Math.max(0, Math.floor(gy0)), j1 = Math.min(ny - 1, Math.floor(gy1));
    const k0 = Math.max(0, Math.floor(gz0)), k1 = Math.min(nz - 1, Math.floor(gz1));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!occ[oid(i, j, k)]) continue;
      const ua = Math.max(0, gx0 - i), ub = Math.min(1, gx1 - i), va = Math.max(0, gy0 - j), vb = Math.min(1, gy1 - j), wa = Math.max(0, gz0 - k), wb = Math.min(1, gz1 - k);
      for (let c = 0; c < 8; c++) if (fAt(i, j, k, c & 1 ? ub : ua, c & 2 ? vb : va, c & 4 ? wb : wa) < 0) return true;
    }
    return false;
  };
  // the field down the column through (x, z) at grid level j (bilinear across the column's cell)
  const colF = (i, k, u, w, j) => { const a = f[cid(i, j, k)] + (f[cid(i + 1, j, k)] - f[cid(i, j, k)]) * u, b = f[cid(i, j, k + 1)] + (f[cid(i + 1, j, k + 1)] - f[cid(i, j, k + 1)]) * u; return a + (b - a) * w; };
  const vol = {
    x0, y0, z0, nx, ny, nz, cell, f, occ,
    x1: x0 + nx * cell, y1: y0 + ny * cell, z1: z0 + nz * cell,
    corner: (i, j, k) => f[cid(i, j, k)],
    solidCell,
    // is (x, y, z) inside a solid cell (or within `pad` of one)?
    solidAt(x, y, z, pad = 0) { return boxHits(x - pad, x + pad, y - pad, y + pad, z - pad, z + pad); },
    // does the box round the drone (half widths r, from yLo to yHi) touch rock?
    boxHits,
    // the highest rock surface (the field's crossing from rock to water,
    // going up) at or below yMax in the column through (x, z); -Infinity if none
    topBelow(x, z, yMax = Infinity) {
      const gx = (x - x0) / cell, gz = (z - z0) / cell, i = Math.floor(gx), k = Math.floor(gz);
      if (i < 0 || k < 0 || i >= nx || k >= nz) return -Infinity;
      const u = gx - i, w = gz - k;
      // the highest crossing, going up, from rock (field < 0) to water, at or below yMax
      // (the field along a vertical line is linear between grid levels)
      let j = Math.min(ny - 1, Math.floor((yMax - y0) / cell + 1e-9));
      if (j < 0) return -Infinity;
      // (rock up to the volume's top: its surface is the top, as the whole cells had it)
      let fUp = j + 1 >= ny ? Math.max(0, colF(i, k, u, w, ny)) : colF(i, k, u, w, j + 1);
      for (; j >= 0; j--) {
        const fLo = colF(i, k, u, w, j);
        if (fLo < 0 && fUp >= 0) { const y = y0 + (j + fLo / (fLo - fUp)) * cell; if (y <= yMax) return y; }
        fUp = fLo;
      }
      return -Infinity;
    },
  };
  ROCK_CACHE.set(desc, vol);
  return vol;
}

// Naive surface nets (S. Gibson, "Constrained elastic surface nets",
// 1998; the "naive" form as used for voxel terrain): one vertex per cell
// that the surface crosses, at the mean of the crossing points on the
// cell's edges, and one quad per grid edge with a sign change, joining
// the four cells round that edge. Normals: the field's gradient
// (pointing out of the rock). Returns flat arrays for a BufferGeometry
// (the drawing splits the triangles into chunks for culling).
export function surfaceNets(vol) {
  const i0 = 0, i1 = vol.nx, j0 = 0, j1 = vol.ny, k0 = 0, k1 = vol.nz;
  const { nx, ny, nz, cell, x0, y0, z0 } = vol;
  const F = vol.corner;
  const vIndex = new Map();
  const pos = [], nrm = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cornerOff = (c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
  const grad = (x, y, z) => {
    // central differences of the trilinear field, clamped to the grid
    const s = (gx, gy, gz) => {
      const fx = Math.min(nx - 1e-6, Math.max(0, (gx - x0) / cell)), fy = Math.min(ny - 1e-6, Math.max(0, (gy - y0) / cell)), fz = Math.min(nz - 1e-6, Math.max(0, (gz - z0) / cell));
      const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
      const l = (a, b, t) => a + (b - a) * t;
      return l(l(l(F(i, j, k), F(i + 1, j, k), u), l(F(i, j + 1, k), F(i + 1, j + 1, k), u), v), l(l(F(i, j, k + 1), F(i + 1, j, k + 1), u), l(F(i, j + 1, k + 1), F(i + 1, j + 1, k + 1), u), v), w);
    };
    const e = cell * 0.5;
    let gx = s(x + e, y, z) - s(x - e, y, z), gy = s(x, y + e, z) - s(x, y - e, z), gz = s(x, y, z + e) - s(x, y, z - e);
    const L = Math.hypot(gx, gy, gz) || 1;
    return [gx / L, gy / L, gz / L];
  };
  const vertexOf = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1;
    const key = (k * ny + j) * nx + i;
    const got = vIndex.get(key);
    if (got !== undefined) return got;
    const v = new Array(8);
    let mask = 0;
    for (let c = 0; c < 8; c++) { const [a, b, d] = cornerOff(c); v[c] = F(i + a, j + b, k + d); if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) { vIndex.set(key, -1); return -1; }
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const pa = cornerOff(a), pb = cornerOff(b);
      sx += pa[0] + (pb[0] - pa[0]) * t; sy += pa[1] + (pb[1] - pa[1]) * t; sz += pa[2] + (pb[2] - pa[2]) * t; n++;
    }
    const px = x0 + (i + sx / n) * cell, py = y0 + (j + sy / n) * cell, pz = z0 + (k + sz / n) * cell;
    const id = pos.length / 3;
    pos.push(px, py, pz);
    nrm.push(...grad(px, py, pz));
    vIndex.set(key, id);
    return id;
  };
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  // edge from corner (i, j, k) along each axis; the four cells round it
  for (let k = Math.max(1, k0); k < Math.min(nz, k1 + 1); k++) for (let j = Math.max(1, j0); j < Math.min(ny, j1 + 1); j++) for (let i = i0; i < i1; i++) {
    // x edge: corners (i, j, k) - (i + 1, j, k); cells (i, j-1..j, k-1..k)
    const a = F(i, j, k), b = F(i + 1, j, k);
    if ((a < 0) !== (b < 0)) quad(vertexOf(i, j - 1, k - 1), vertexOf(i, j, k - 1), vertexOf(i, j, k), vertexOf(i, j - 1, k), a >= 0);
  }
  for (let k = Math.max(1, k0); k < Math.min(nz, k1 + 1); k++) for (let j = j0; j < j1; j++) for (let i = Math.max(1, i0); i < Math.min(nx, i1 + 1); i++) {
    // y edge: corners (i, j, k) - (i, j + 1, k); cells (i-1..i, j, k-1..k)
    const a = F(i, j, k), b = F(i, j + 1, k);
    if ((a < 0) !== (b < 0)) quad(vertexOf(i - 1, j, k - 1), vertexOf(i - 1, j, k), vertexOf(i, j, k), vertexOf(i, j, k - 1), a >= 0);
  }
  for (let k = k0; k < k1; k++) for (let j = Math.max(1, j0); j < Math.min(ny, j1 + 1); j++) for (let i = Math.max(1, i0); i < Math.min(nx, i1 + 1); i++) {
    // z edge: corners (i, j, k) - (i, j, k + 1); cells (i-1..i, j-1..j, k)
    const a = F(i, j, k), b = F(i, j, k + 1);
    if ((a < 0) !== (b < 0)) quad(vertexOf(i - 1, j - 1, k), vertexOf(i, j - 1, k), vertexOf(i, j, k), vertexOf(i - 1, j, k), a >= 0);
  }
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nrm), indices: Uint32Array.from(idx) };
}

// ---------------------------------------------------------------- the sea of a map
// Bake once per map descriptor (cached): the heightfield and the rock.
const SEA_CACHE = new WeakMap();
export function prepareSea(desc) {
  const hit = SEA_CACHE.get(desc);
  if (hit) return hit;
  const level = desc.level ?? 0;
  const floor = bakeHeightfield(desc.floor.xs, desc.floor.zs, desc.floor.height);
  const rock = desc.rock ? rockVolume(desc.rock) : null;
  const sea = { level, floor, rock, desc };
  SEA_CACHE.set(desc, sea);
  return sea;
}

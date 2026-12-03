// ============================================================
// Wind fields (flight.js F8). A map or mission may define
//
//   wind: {
//     from: 270,        // deg, where it blows FROM (0 north, 90 east: 270 = a westerly)
//     speed: 6,         // m/s mean at 10 m above the water, in the open
//     alpha: 0.2,       // power-law profile U(y) = U10 (y / 10)^alpha (Hellmann)
//     gust: 0.35,       // gust amplitude, a fraction of the mean
//     veer: 10,         // deg, the slow swing of the direction
//     seed: 1937,       // gust phases (deterministic: tests and replays repeat)
//     zones: [{ x0, x1, z0, z1, k, edge }],  // local speed factors (a strait's gap wind)
//     shelter: 0.5,     // how much buildings upwind cut the wind below their roofs
//   }
//
// and the game flies every drone (player, rivals, test flight) in it.
// The field is a pure function of position and time:
//
//  W1  Mean wind: horizontal, from `from` at `speed` x the power-law
//      height profile (exponent `alpha`; 0.1-0.15 is typical over open
//      water, 0.2-0.3 over towns), measured from sea level, so it is
//      stronger on hilltops and at height. Capped at 120 m.
//  W2  Gusts: "frozen turbulence" (Taylor's hypothesis): a gust
//      pattern that is a sum of three sine waves (periods 5.3, 11.7 and
//      23.1 s, seeded phases) drifts downwind with the mean wind, so a
//      gust reaches the next street a moment later. The speed swings by
//      +-`gust` and the direction by +-`veer` degrees.
//  W3  Shelter: below the roofs of the buildings just upwind (8, 20 and
//      40 m), each blocked sample takes away a third of `shelter`: a
//      street canyon across the wind is calm, one along it is not.
//  W4  Zones scale the speed inside a rectangle (smooth edges), e.g. the
//      wind funnelled through the Golden Gate.
//
// It is a game model of wind, not a weather model; the values per map
// are documented where the map defines them.
// ============================================================

export const WIND_DEFAULTS = { from: 270, speed: 6, alpha: 0.2, gust: 0.3, veer: 10, seed: 1, zones: [], shelter: 0.5 };
const PERIODS = [5.3, 11.7, 23.1], AMPS = [0.5, 0.3, 0.2];
const ss = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

function phases(seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: 7 }, () => rnd() * Math.PI * 2);
}

// The wind spec of a mission (its own, else its map's), or null.
export function windSpec(mission, map) {
  const w = mission?.wind ?? map?.wind ?? null;
  return w ? { ...WIND_DEFAULTS, ...w } : null;
}

// A wind field: (x, y, z, t) -> { x, y, z } air velocity, m/s.
// `world` (optional) supplies the buildings for shelter (W3).
export function makeWind(spec, world = null) {
  if (!spec) return null;
  const W = { ...WIND_DEFAULTS, ...spec };
  const th = (W.from * Math.PI) / 180;
  // unit vector the air moves along (downwind): from north (0) blows south (+z)
  const ex = -Math.sin(th), ez = Math.cos(th);
  const ph = phases(W.seed);
  const veer = (W.veer * Math.PI) / 180;
  const zoneK = (x, z) => {
    let k = 1;
    for (const Z of W.zones) {
      const e = Z.edge ?? 40;
      const d = Math.min(x - Z.x0, Z.x1 - x, z - Z.z0, Z.z1 - z);
      if (d > -e) k *= 1 + (Z.k - 1) * ss((d + e) / (2 * e));
    }
    return k;
  };
  const field = (x, y, z, t) => {
    const h = Math.min(120, Math.max(2, y));
    const mean = W.speed * Math.pow(h / 10, W.alpha) * zoneK(x, z);
    // W2: the gust pattern rides downwind at the mean speed
    const along = x * ex + z * ez, across = -x * ez + z * ex;
    const s = t - along / Math.max(1, W.speed) + across / 90;
    let g = 0;
    for (let i = 0; i < 3; i++) g += AMPS[i] * Math.sin((2 * Math.PI * s) / PERIODS[i] + ph[i]);
    const dir = th + veer * Math.sin((2 * Math.PI * s) / 41 + ph[3]);
    let U = mean * (1 + W.gust * g);
    // W3: shelter behind buildings upwind (below their roofs)
    if (world && W.shelter > 0) {
      let blocked = 0;
      for (const d of [8, 20, 40]) if (world.groundHeight(x - ex * d, z - ez * d) > y + 1) blocked++;
      U *= 1 - (W.shelter * blocked) / 3;
    }
    return { x: -Math.sin(dir) * U, y: 0, z: Math.cos(dir) * U };
  };
  field.spec = W;
  field.downwind = { x: ex, z: ez };
  // W2's gust factor alone at (x, z, t): the speed is the mean (W1, W3,
  // W4) times this, so > 1 is a gust (the HUD's wind indicator). Same
  // arithmetic as the field above.
  field.gustFactor = (x, z, t) => {
    const s = t - (x * ex + z * ez) / Math.max(1, W.speed) + (-x * ez + z * ex) / 90;
    let g = 0;
    for (let i = 0; i < 3; i++) g += AMPS[i] * Math.sin((2 * Math.PI * s) / PERIODS[i] + ph[i]);
    return 1 + W.gust * g;
  };
  return field;
}

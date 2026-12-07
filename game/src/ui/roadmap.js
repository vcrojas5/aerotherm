// ============================================================
// The delivery roadmap: the five levels are five cities on one world
// map, in the order you fly them, joined by a flight path around the
// globe. A delivery unlocks when the one before it has been delivered
// (at least one star). Settings can unlock them all (for presenting or
// grading).
//
// The map is drawn from real coordinates: simplified coastlines (lon,
// lat in degrees) on a Mercator projection, cropped to the band the
// route crosses (the Pacific coast of North America to Arabia) and
// stretched 1.25x vertically so the cities spread out. Pins sit on
// the real city positions (x, y in the SVG's 1000 x 600 viewBox); the
// two Californian cities, 560 km apart, get their pin heads pulled out
// over the Pacific on a short stem so they don't overlap.
// ============================================================

import { MISSIONS, CHALLENGES } from "../sim/missions.js";

// ---------------------------------------------------------------- projection
const LON0 = -148, LON1 = 64;                  // the crop, west to east (the Pacific coast to Arabia)
const KX = 1000 / (LON1 - LON0);               // px per degree of longitude
const KY = (KX * 180 / Math.PI) * 1.25;        // px per Mercator radian (1.25x stretch)
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const TOP = merc(62);                          // the map's top edge is 62 N
export const project = (lon, lat) => [(lon - LON0) * KX, (TOP - merc(lat)) * KY];

// ---------------------------------------------------------------- the levels
// city: the place on the map; place / goal: the card (its numbers read from
// the mission, so they follow any retuning). head: where the pin head sits
// relative to the city (viewBox units); label: city name side.
const M = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));
const n = (k) => ["no", "one", "two", "three", "four", "five", "six"][k] ?? String(k);
export const ROADMAP = [
  { id: "first-delivery", city: "New York", lon: -74.0, lat: 40.7, icon: "liberty", head: [0, 0], label: "below",
    place: "New York", goal: `Your first job: pick up medicine at the foot of the Statue of Liberty, fly ${n(M["first-delivery"].quiz.length)} quiz gates through Midtown Manhattan and drop it on the hospital roof by Central Park. Fly through the right answer.` },
  { id: "cool-budget", city: "San Francisco", lon: -122.4, lat: 37.8, icon: "bridge", head: [-52, -40], label: "above",
    place: "San Francisco", goal: `Take over a drone with hot ESCs on a ${M["cool-budget"].ambient} °C day, pick up an insulin cooler and fly it over Lombard Street to the Financial District. Its fans run on a ${Math.round(M["cool-budget"].coolingCharge * 1000)} mWh cooling charge: spend it well or the ESCs cut out.` },
  { id: "dinner-rush", city: "Los Angeles", lon: -118.2, lat: 34.1, icon: "palm", head: [-44, 40], label: "below",
    place: "Los Angeles", goal: "A warm night and half a battery: tacos, burgers for Prof. Penkova at USC, donuts and hot dogs to pick up and drop on the customers' roofs before the 20 % reserve cuts the power." },
  { id: "street-race", city: "Paris", lon: 2.35, lat: 48.9, icon: "eiffel", head: [0, 0], label: "below",
    place: "Paris", goal: `A sprint across Paris on a ${M["street-race"].ambient} °C night against ${n(M["street-race"].rivals.length)} drones: through the Arc and the Eiffel Tower, croissants from the Pont d'Iéna, a question at every gate. Boost on the straights: the fans can't cool your motors, only easing off does.` },
  { id: "fan-failure", city: "Giza", lon: 31.1, lat: 30.0, icon: "pyramids", head: [0, 0], label: "below",
    place: "Giza", goal: `Take over a hot drone at ${M["fan-failure"].ambient} °C, pick up antivenom on the Sphinx's head and fly it through three quiz gates to the hospital. On the way, its cooling fans will fail.` },
  // Atlantis: where Plato put it, in the Atlantic "beyond the Pillars of Heracles" (Gibraltar)
  { id: "deep-dive", city: "Atlantis", lon: -25, lat: 33, icon: "trident", head: [0, 0], label: "below",
    place: "Atlantis", goal: `A cave diver is lost under drowned Atlantis. Your drone is sealed for the sea: take off from the island in ${Math.round(M["deep-dive"].ambient)} °C air, drop into the sea, answer ${n(M["deep-dive"].quiz.length)} quiz gates and hand the diver the rescue pod.` },
].map((r) => { const [x, y] = project(r.lon, r.lat); return { ...r, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }; });

// Side challenges: their own pins, off the delivery route. The Murre
// Sprint is a sea trial in the water level's reference sea (Dubai's, §2),
// so its pin is on Dubai; its head is pulled in from the map's east edge.
const C = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
export const CHALLENGE_PINS = [
  { id: "murre-sprint", city: "Dubai", lon: 55.3, lat: 25.2, icon: "murre", head: [-58, 46], label: "below",
    place: "Dubai sea trial", goal: `${C["murre-sprint"].distance} m under water against a thick-billed murre at its measured 1.6 m/s. Tune her sealed drone's props, gear and pace: which drone gets closest to the bird, and at what cost in energy and heat?` },
  // Bass Rock, the world's largest northern gannet colony (the gannets' masses, [B7])
  { id: "plunge-dive", city: "Bass Rock", lon: -2.64, lat: 56.08, icon: "gannet", head: [46, -32], label: "below",
    place: "Bass Rock, Scotland", goal: `Fly Imperial College's AquaMAV at a sample buoy, fold its wings in time and dive, while a gannet dives beside you. Take a water sample ${C["plunge-dive"].sampleDepth.toFixed(1)} m down. Why does the bird go so much deeper?` },
].map((r) => { const [x, y] = project(r.lon, r.lat); return { ...r, challenge: true, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }; });

// A challenge opens once the delivery it follows has been delivered.
export function challengeOpen(id, starsOf, unlockAll = false) {
  const c = C[id];
  return !!c && (unlockAll || starsOf(c.after) > 0 || starsOf(id) > 0);
}

// Which deliveries can be flown. `starsOf(id)` gives the best stars so
// far. The first is always open; each next one opens once the one before
// is delivered. A delivery already flown stays open.
export function unlockedIds(starsOf, unlockAll = false) {
  const open = new Set();
  ROADMAP.forEach((r, i) => {
    if (unlockAll || i === 0 || starsOf(r.id) > 0 || starsOf(ROADMAP[i - 1].id) > 0) open.add(r.id);
  });
  return open;
}

// Where a pin's head is drawn (the city itself is r.x, r.y)
export const pinHead = (r) => [r.x + r.head[0], r.y + r.head[1]];

// The flight path: one arc per leg, bowed toward the pole the way a
// great-circle route looks on a flat map (longer legs bow more).
export function legPath(a, b) {
  const [x0, y0] = pinHead(a), [x1, y1] = pinHead(b);
  const d = Math.hypot(x1 - x0, y1 - y0);
  const bow = Math.min(210, d * 0.32);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - bow;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

// ---------------------------------------------------------------- landmarks
// 24 x 24 line icons, drawn white on the pin head
export const LANDMARKS = {
  // Statue of Liberty: torch raised, crown, robe
  liberty: "M8.5 22h7M10 22l.8-10.5h2.4L14 22M12 8.6a1.7 1.7 0 1 0 0 .01M9.9 6.4 8.7 5M12 5.4V3.7M14.1 6.4l1.2-1.4M13.2 11.5l2.6-6.8M15 4.2l1.8.7M16 3.6V2",
  // Golden Gate: two towers, the deck and the main cable
  bridge: "M1.5 15.5h21M6.5 21V4.5M17.5 21V4.5M6.5 6Q12 15 17.5 6M6.5 6Q4 11 1.5 12.5M17.5 6Q20 11 22.5 12.5M9.2 15.5v-3.6M12 15.5v-2.4M14.8 15.5v-3.6",
  // a palm tree
  palm: "M8.5 22h7M12 22c.6-4.5 1-8.5 0-12.5M12 9.5C9.5 6.2 6.5 6.4 4.2 8.6M12 9.5c-1.6-3.3-1.4-5.2-.3-6.9M12 9.5c2.4-3.4 5.4-3.8 7.8-1.8M12 9.5c3 .1 5.4 1.6 6.4 4.3M12 9.5c-2.9.4-4.9 1.9-5.9 4.4",
  // the Eiffel Tower
  eiffel: "M12 2v3M10.6 5h2.8M10.6 5 8.4 13.5M13.4 5l2.2 8.5M7.4 13.5h9.2M8.2 13.5 5 22M15.8 13.5 19 22M9.7 9.4h4.6M9.2 22c.6-3.2 1.6-4.6 2.8-4.6s2.2 1.4 2.8 4.6",
  // Poseidon's trident rising out of the waves
  trident: "M12 21V8M6.5 8.5h11M6.5 8.5V3.5M12 8.5V2M17.5 8.5V3.5M5 5l1.5-1.5L8 5M10.5 3.5 12 2l1.5 1.5M16 5l1.5-1.5L19 5M2.5 20c1.6-1.1 3.2-1.1 4.8 0s3.2 1.1 4.8 0 3.2-1.1 4.8 0 3.2 1.1 4.8 0",
  // a murre diving: streamlined body, half-open wing, over the waves
  // a gannet diving, wings folded back, over the water
  gannet: "M16.5 2.5 11.5 13.5M11.5 13.5l-1.6-3.3M11.5 13.5l3.4-1.6M14.6 6.9l-3.4-1.6M15.2 7.3l2.7-2.4M9 17.2l-1.4-1.6M14 17.2l1.4-1.6M2.5 20c1.6-1.1 3.2-1.1 4.8 0s3.2 1.1 4.8 0 3.2-1.1 4.8 0 3.2 1.1 4.8 0",
  murre: "M3.5 10.5c3.2-2.6 8.6-3.4 13.6-2.1l3.9-1.9-1.6 3.6c-2.3 3.6-7.6 5-12.7 3.9-1.4-.3-2.4-1.2-3.2-3.5zM9.8 10.2l2.9-4.6 2.4 4M16.3 8.9a.5.5 0 1 0 0 .01M2.5 19c1.6-1.1 3.2-1.1 4.8 0s3.2 1.1 4.8 0 3.2-1.1 4.8 0 3.2 1.1 4.8 0",
  // two pyramids on the sand
  pyramids: "M1.5 21h21M2.5 21 9 10.5 15.5 21M9 10.5l1.6 10.5M12.5 21l4.2-7 4.8 7M16.7 14l.8 7",
};

// ---------------------------------------------------------------- coastlines
// Simplified outlines, [lon, lat] pairs. Land outside the crop is kept
// only as far as needed to close each shape off the edge of the map.
const LAND = [
  // North and Central America, down to the top of South America
  [[-170, 80], [-60, 80], [-62, 66], [-64, 60.3], [-61.2, 56.5], [-57.5, 53.5], [-55.8, 52], [-60, 50.2], [-66.5, 50.1], [-64.3, 48.9],
    [-64.8, 47], [-61, 45.8], [-63.5, 44.5], [-65.8, 43.6], [-67, 44.6], [-70.2, 43.6], [-70.6, 42.6], [-70, 41.8], [-71.4, 41.4],
    [-73.9, 40.6], [-74.1, 39.6], [-75, 38.8], [-75.6, 37.5], [-75.9, 36.6], [-75.5, 35.3], [-77, 34.6], [-78.9, 33.6], [-80.9, 32],
    [-81.4, 30.4], [-80.6, 28.4], [-80, 26.6], [-80.4, 25.2], [-81.2, 25.2], [-81.8, 26.5], [-82.7, 28], [-82.8, 29.2], [-84.3, 30],
    [-85.4, 29.7], [-86.5, 30.4], [-88.9, 30.4], [-89.4, 29.1], [-91.2, 29.3], [-94, 29.6], [-95, 29], [-97.4, 27.6], [-97.2, 25.9],
    [-97.8, 22.6], [-97.3, 20.8], [-96, 19], [-94.5, 18.2], [-92, 18.6], [-90.4, 21], [-87, 21.5], [-87.6, 19.5], [-88.3, 17.5],
    [-88.2, 15.8], [-84, 15.9], [-83.2, 15], [-83.7, 11.5], [-81.5, 9], [-79.5, 9.5], [-77.4, 8.6], [-75.5, 10.5], [-73.2, 11.3],
    [-71.6, 12.4], [-68.4, 10.6], [-64.2, 10.5], [-60, 8.5], [-57.2, 6], [-52, 4.8], [-50, 1], [-48.5, -1], [-40, -6], [-34.8, -7.5],
    [-36, -20], [-75, -20], [-81, -5], [-80, 0.8], [-78.9, 1.6], [-77.4, 4], [-77.4, 7], [-78, 8], [-79.6, 8.9], [-80.5, 7.3],
    [-82.9, 8.2], [-84.8, 9.9], [-85.8, 11], [-87.6, 13], [-90.8, 13.9], [-92.3, 14.5], [-94.5, 16.1], [-96.5, 15.7], [-99.8, 16.8],
    [-102, 18], [-105.5, 20.5], [-105.3, 21.6], [-106.4, 23.2], [-108.9, 25.6], [-111, 27.9], [-112.8, 30.5], [-114.8, 31.8],
    [-114.4, 30], [-113.2, 29], [-111.5, 26.5], [-110.3, 24.2], [-109.4, 23.1], [-110.3, 23.6], [-112.2, 25], [-114.2, 27.6],
    [-115, 29.8], [-116.6, 31.8], [-117.1, 32.5], [-118.4, 33.8], [-118.8, 34], [-120.6, 34.5], [-120.9, 35.4], [-121.9, 36.6],
    [-122.5, 37.7], [-123, 38], [-123.8, 39.4], [-124.4, 40.4], [-124.2, 42], [-124, 46.2], [-124.7, 48.4], [-125, 50], [-127.5, 51],
    [-130, 54], [-133, 57], [-136, 58.4], [-139.6, 59.9], [-144, 60.1], [-147.7, 60.9], [-151.5, 59.2], [-156.5, 56], [-164.6, 54.5],
    [-157.5, 58.6], [-162, 58.6], [-165.4, 62.5], [-168, 65.6], [-170, 80]],
  // Newfoundland
  [[-59.4, 47.6], [-56, 51.6], [-55.4, 51.4], [-53.6, 49.5], [-52.6, 47.5], [-53.5, 46.6], [-55.9, 47]],
  // Greenland and Iceland
  [[-43.5, 59.8], [-48, 61], [-50.5, 64], [-53, 66.5], [-55, 72], [-60, 76], [-30, 84], [-20, 80], [-22, 70], [-32, 68.2], [-40, 65]],
  [[-22.7, 63.8], [-18.5, 63.4], [-14.5, 64.4], [-13.5, 65.2], [-15, 66.2], [-18, 66.2], [-22.5, 66.4], [-24.5, 65.5], [-22, 65]],
  // Cuba, Hispaniola, Jamaica, Puerto Rico
  [[-84.9, 21.9], [-82, 23.1], [-80, 23], [-77, 21.6], [-74.2, 20.2], [-75.6, 19.9], [-77.7, 19.9], [-79.5, 21.5], [-81.6, 22.2], [-84, 21.9]],
  [[-74.4, 18.4], [-72.8, 19.9], [-70, 19.8], [-68.4, 18.6], [-71.3, 17.6]],
  [[-78.3, 18.4], [-76.3, 18.1], [-76.9, 17.8], [-78.2, 18.1]],
  [[-67.2, 18.5], [-65.6, 18.4], [-65.7, 18], [-67.2, 18]],
  // Europe and Asia (east of the crop it is closed off the map)
  [[80, 82], [15, 82], [15, 69], [12, 66], [10.5, 64], [5, 62], [5, 60], [5.6, 58.6], [7, 58], [8.5, 58.3], [10.5, 59.2], [11.2, 58.9],
    [11.9, 57.6], [12.7, 56.1], [14.2, 55.4], [16, 56.2], [16.7, 57.8], [18.8, 59.4], [17.3, 60.8], [17.5, 62.4], [21.2, 64], [22.2, 65.6],
    [24.2, 65.8], [25.4, 65], [21.5, 61.3], [21.3, 60.4], [22.9, 59.8], [25, 60.2], [28, 60.5], [29.8, 59.9], [28, 59.5], [23.5, 59.2],
    [24, 58.3], [21.6, 57.4], [21, 56], [21.2, 55.2], [19.6, 54.4], [18.6, 54.4], [16, 54.3], [14.2, 53.9], [12, 54.2], [10.1, 54.4],
    [9.7, 54.9], [10.4, 56.3], [10.5, 57.7], [8.6, 57.1], [8.1, 55.6], [8.6, 53.9], [7, 53.4], [5, 53.3], [4.6, 52.4], [3.6, 51.4],
    [2.5, 51.1], [1.6, 50.9], [1.6, 50.2], [0.2, 49.5], [-1.3, 49.6], [-1.9, 49.7], [-1.6, 48.6], [-3, 48.8], [-4.7, 48.4], [-4.3, 47.8],
    [-2.5, 47.3], [-1.2, 46.2], [-1.2, 44.6], [-1.8, 43.4], [-3.8, 43.5], [-8, 43.7], [-9.3, 43], [-8.7, 40.6], [-9.5, 38.7], [-8.8, 37.9],
    [-9, 37], [-7.4, 37.2], [-6.3, 36.6], [-5.6, 36], [-4.4, 36.7], [-2.1, 36.7], [-0.7, 37.6], [0.2, 38.8], [-0.3, 39.5], [0.9, 40.7],
    [2.2, 41.4], [3.2, 42], [3.1, 43.1], [4.6, 43.4], [5.4, 43.2], [6.6, 43.1], [7.5, 43.8], [8.9, 44.4], [10.2, 43.9], [10.5, 42.9],
    [12.3, 41.7], [13.5, 41.2], [14.3, 40.8], [15.6, 40], [15.7, 38], [16.1, 38], [17.1, 38.9], [16.6, 40.1], [17.2, 40.4], [18.5, 40.1],
    [18, 40.6], [16.9, 41.1], [15.9, 41.6], [14.7, 42.1], [13.6, 43.5], [12.4, 44.4], [12.3, 45.3], [13.7, 45.6], [13.6, 45.1],
    [15.2, 44.2], [16.4, 43.5], [18.1, 42.6], [19.4, 41.9], [19.4, 40.3], [20, 39.6], [21.1, 38.4], [21.7, 36.8], [22.5, 36.4],
    [22.9, 37.5], [24, 37.7], [23, 38.2], [22.8, 39.3], [22.6, 40.4], [23.8, 40], [24.4, 40.9], [26, 40.8], [26.4, 40.1], [26.2, 39.4],
    [26.8, 38.4], [27.3, 37], [28.2, 36.7], [29.6, 36.2], [30.6, 36.8], [32.6, 36.1], [34.1, 36.3], [35.9, 36.9], [35.8, 35.5],
    [35.6, 34], [35.1, 33], [34.5, 31.6], [34.2, 31.3], [34.9, 29.5], [35, 28.1], [36.5, 26], [38, 24.1], [39.1, 21.5], [40.5, 19],
    [42.5, 16.5], [43.3, 12.7], [45, 12.8], [48.7, 14], [52.2, 15.6], [55.4, 17.7], [57.8, 19], [59.8, 22.5], [58.6, 23.6], [56.4, 26.2],
    [56.1, 25.2], [54.4, 24.3], [51.6, 24.3], [51.3, 26.1], [50.1, 26.2], [48.4, 28.5], [48.8, 30], [50.3, 30.2], [51.4, 27.9],
    [54.7, 26.6], [56.9, 27.1], [57.3, 25.8], [61.6, 25.2], [80, 20]],
  // Great Britain and Ireland
  [[-5.7, 50.05], [-4.2, 50.4], [-1.3, 50.8], [1.4, 51.15], [1.75, 52.5], [0.3, 52.9], [0.2, 53.6], [-1.2, 54.6], [-1.6, 55.6],
    [-2.1, 57.1], [-3.4, 58.6], [-5, 58.6], [-5.7, 57.5], [-5.6, 56.3], [-5.7, 55.3], [-3.4, 54.9], [-3.2, 53.4], [-4.6, 53.3],
    [-4.2, 52.4], [-5.3, 51.8], [-3.2, 51.4], [-4.2, 51.2], [-5, 50.6]],
  [[-6.4, 52.2], [-6.2, 53.3], [-5.9, 54.6], [-6.2, 55.2], [-7.3, 55.4], [-8.5, 54.6], [-10, 54.2], [-9.8, 53.5], [-10.3, 52.1],
    [-9.6, 51.5], [-8, 51.8]],
  // Mediterranean islands: Corsica, Sardinia, Sicily, Crete, Cyprus
  [[8.6, 42.9], [9.4, 43], [9.5, 41.4], [8.8, 41.6]],
  [[8.2, 41], [9.8, 41], [9.6, 39.2], [8.6, 38.9], [8.4, 40]],
  [[12.4, 37.8], [15.1, 38.2], [15.6, 38.3], [15.1, 36.7]],
  [[23.5, 35.5], [26.3, 35.2], [26, 35], [23.6, 35.2]],
  [[32.3, 34.7], [34.6, 35.6], [34, 35], [33, 34.6]],
  // Africa (closed off below the map)
  [[-5.9, 35.8], [-2.9, 35.3], [-0.6, 35.7], [3, 36.8], [6.6, 37], [9.8, 37.3], [10.9, 36.9], [10.6, 35.8], [11.1, 35.2], [10, 34],
    [11.5, 33.2], [13.2, 32.9], [15.2, 32.3], [15.6, 31.2], [19, 30.3], [20.1, 31.3], [20.1, 32.1], [21.6, 32.9], [23.1, 32.6], [25, 31.6],
    [29, 30.9], [29.9, 31.2], [31, 31.6], [32.3, 31.3], [32.5, 30], [33.6, 27.9], [33.9, 27.2], [35.5, 23.9], [37.2, 21], [37.2, 19.6],
    [38.6, 18], [39.5, 15.6], [41.7, 13.4], [43.2, 11.6], [44.9, 10.4], [51.2, 11.8], [51, 10.4], [49.5, 6.5], [48, 4.5], [42, -0.5],
    [45, -12], [8, -12], [9.5, 0.5], [9.6, 4], [8.5, 4.5], [6, 4.3], [4, 6.4], [1.2, 6.1], [-2, 4.8], [-7.5, 4.4], [-11, 6.8], [-13.2, 8.5],
    [-15, 10.8], [-16.8, 12.5], [-17.5, 14.7], [-16.5, 16], [-16, 18.1], [-17, 21], [-15.9, 23.7], [-14.5, 26.1], [-13.2, 27.7],
    [-11.5, 28.2], [-9.6, 30.4], [-9.8, 31.5], [-8.6, 33.3], [-7.6, 33.6], [-6.8, 34], [-6, 35.5]],
];
// Inland water cut out of the land: Hudson Bay, the Black Sea, the Caspian
const WATER = [
  [[-94.8, 59], [-92.5, 57], [-88.9, 56.8], [-85, 55.3], [-82.3, 52.9], [-79, 51.5], [-78.8, 54.5], [-76.8, 56.5], [-77.5, 58.5], [-78, 60.5],
    [-77.5, 62.4], [-72, 62.5], [-70, 61], [-66, 61.5], [-74, 64], [-86, 64.5], [-91, 63], [-94, 61]],
  [[28, 41.6], [29.1, 41.2], [31.2, 41.1], [33.3, 42], [35.2, 42], [37.5, 41], [39.7, 41], [41.6, 41.6], [41.6, 42.6], [39, 44.6],
    [37.5, 44.7], [36.6, 45.4], [35.5, 45.1], [33.5, 44.5], [32.5, 45.4], [33.6, 46.1], [31, 46.6], [30.2, 45.8], [29.7, 45.2], [28.6, 43.5],
    [27.9, 43.2]],
  [[46.8, 44.6], [47.5, 45.6], [49.2, 46.6], [51.5, 47.1], [53.2, 46.4], [51, 44.4], [52.8, 42], [54, 40.9], [53.9, 38], [54, 37.3],
    [51, 36.7], [49, 37.6], [49.9, 40.4], [48.6, 41.8], [47.5, 43]],
];

// A closed, smooth outline through the points (Catmull-Rom as cubic
// Béziers): soft, hand-drawn coasts instead of a polygon's corners.
function smoothPath(pts) {
  const p = pts.map(([lon, lat]) => project(lon, lat));
  const n = p.length, f = (v) => v.toFixed(1);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

// Latitude / longitude lines every 15 degrees
function graticule() {
  const lines = [];
  for (let lon = -120; lon <= 30; lon += 15) { const x = project(lon, 0)[0]; lines.push(`M${x.toFixed(1)} 0V600`); }
  for (let lat = 0; lat <= 60; lat += 15) { const y = project(0, lat)[1]; lines.push(`M0 ${y.toFixed(1)}H1000`); }
  return lines.join("");
}

// The drawn map; the route and the pins are added by the screen.
export const MAP_SVG = `
  <defs>
    <radialGradient id="rm-sea" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#17324a"/><stop offset="1" stop-color="#0b1622"/></radialGradient>
    <filter id="rm-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>
  </defs>
  <rect width="1000" height="600" fill="url(#rm-sea)"/>
  <path d="${graticule()}" class="rm-grid"/>
  <path d="${project(0, 0)[1] < 600 ? `M0 ${project(0, 0)[1].toFixed(1)}H1000` : ""}" class="rm-equator"/>
  <g class="rm-land">${LAND.map((s) => `<path d="${smoothPath(s)}"/>`).join("")}</g>
  <g class="rm-lakes">${WATER.map((s) => `<path d="${smoothPath(s)}"/>`).join("")}</g>
  <g class="rm-oceans" aria-hidden="true">
    <text x="${project(-44, 27)[0].toFixed(0)}" y="${project(-44, 27)[1].toFixed(0)}">ATLANTIC OCEAN</text>
    <text x="${project(-128, 14)[0].toFixed(0)}" y="${project(-128, 14)[1].toFixed(0)}">PACIFIC</text>
  </g>`;

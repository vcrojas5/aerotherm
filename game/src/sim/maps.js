// ============================================================
// Maps: where a mission is flown. A map sets the look (sky, light,
// ground, building palette) and how its city is generated. Only the
// mission's air temperature reaches the physics; scenery never does.
// ============================================================

import { DEFAULT_CITY } from "./world.js";
import { PARIS } from "../locations/paris.js";
import { LOS_ANGELES } from "../locations/los-angeles.js";
import { newYork } from "../locations/new-york.js";
import { SAN_FRANCISCO } from "../locations/san-francisco.js";
import { GIZA } from "../locations/giza.js";
import { ATLANTIS } from "../locations/atlantis.js";

// Every map is a compact district on a street grid (see buildWorld):
// grid spacing and widths set the street plan, `near` / `far` the height
// range of the lots next to the route and away from it, `tower` the
// occasional tower. Buildings by the route are taller than the gates, so
// you fly between them, not over them.
export const MAPS = {
  paris: PARIS,
  giza: GIZA,
  "los-angeles": LOS_ANGELES,
  "new-york": newYork,
  "san-francisco": SAN_FRANCISCO,
  atlantis: ATLANTIS,
  downtown: {
    id: "downtown",
    name: "Downtown",
    blurb: "Mid-rise streets, glass towers, squares and a hospital helipad on a clear day.",
    city: DEFAULT_CITY,
    theme: {
      skyTop: 0x6fa3d8, skyLow: 0xd9e6ef, sun: 0xfff1d6, sunIntensity: 2.4,
      hemiSky: 0xdfe9f5, hemiGround: 0x6b6250, hemiIntensity: 1.1, exposure: 1.05,
      ground: "#8d8f86", road: "#5d5f5b", roadLine: "#d8d2b0",
      buildings: [0xd9d4c7, 0xa8644c, 0xc8ced3, 0xcbb894, 0x8d959e, 0xe4ddd0, 0x9a7b62, 0xb9c4c9, 0xb5533c, 0xd8c3a0],
      windowColor: "#5f7488", litWindows: false, night: false, fogFar: 1700,
      asphalt: "#3b3e43", centerLine: "#e9d27a",
    },
    env: { parkColor: 0x6a8c4f, plazaColor: 0xb9b5ab, clouds: 28, glassMinH: 62, waterTanks: 0.35, punched: 0.55 },
  },
  mesa: {
    id: "mesa",
    name: "Mesa Heights",
    blurb: "A sandstone desert town of narrow streets and domed roofs, ringed by mesas.",
    city: {
      seed: 77, rocks: true, margin: 280,
      grid: { avenue: { spacing: 90, width: 22 }, street: { spacing: 60, width: 18 } },
      lots: { frontage: [14, 26], split: 36 },
      near: [28, 44], far: [14, 32], nearDist: 90,
      tower: { chance: 0.08, h: [46, 68] },
      parkChance: 0.04,
    },
    theme: {
      skyTop: 0x8fb2cf, skyLow: 0xf0dcbc, sun: 0xffd9a0, sunIntensity: 2.7,
      hemiSky: 0xf3e2c6, hemiGround: 0x8a6a48, hemiIntensity: 1.0, exposure: 1.08,
      ground: "#b89b74", road: "#8a7458", roadLine: "#efe1c2",
      buildings: [0xd8b98f, 0xf0e8d8, 0xcfa77a, 0xe2c9a4, 0xa95f44, 0xc4946a, 0xe8d6b8, 0xb98a63, 0xeadfca],
      windowColor: "#6d7f8c", litWindows: false, night: false, fogFar: 1350,
      asphalt: "#5a4f47", centerLine: "#f2e6c8",
    },
    env: { desert: true, palms: true, punched: 0.9, domes: 0.22, parkColor: 0x7d8f4c, plazaColor: 0xcbb38e, clouds: 7, roofProps: 0xc9b79c },
  },
  harbor: {
    id: "harbor",
    name: "Harbor at Night",
    blurb: "Brick warehouses, row houses and lit windows along the waterfront after dark.",
    city: {
      seed: 1911, margin: 260, water: { xMin: 300 },
      grid: { avenue: { spacing: 80, width: 16 }, street: { spacing: 56, width: 14 } },
      lots: { frontage: [10, 20], split: 34 },
      near: [12, 24], far: [10, 22], nearDist: 80, legCap: 24,
      tower: { chance: 0.06, h: [30, 46] },
      parkChance: 0.03,
    },
    theme: {
      skyTop: 0x0d1630, skyLow: 0x2b3456, sun: 0xb8c8ff, sunIntensity: 0.9,
      hemiSky: 0x5a6a9a, hemiGround: 0x1c1a22, hemiIntensity: 0.9, exposure: 1.25,
      ground: "#3b3f48", road: "#26282e", roadLine: "#b8a76a",
      buildings: [0x6b6f7d, 0x7c7266, 0x5f6b72, 0x857a6c, 0x6a6470, 0x76808a],
      windowColor: "#ffcf7a", litWindows: true, night: true, fogFar: 1300,
      asphalt: "#1f2126", centerLine: "#c9b46a",
    },
    env: { parkColor: 0x23362a, plazaColor: 0x4a4c53, clouds: 8, maxCars: 180, waterTanks: 0.3, punched: 1 },
  },
  midtown: {
    id: "midtown",
    name: "Midtown",
    blurb: "A canyon of skyscrapers at sunset. The streets are barely wider than the gates.",
    // Manhattan-like grid: 30 m avenues, 20 m streets (real cross streets
    // are 18 m), blocks cut into wall-to-wall lots. Lanes are cleared
    // exactly (rectangles, not bounding circles) so towers line the street.
    city: {
      seed: 1811, margin: 300,
      grid: { avenue: { spacing: 150, width: 30 }, street: { spacing: 80, width: 20 } },
      lots: { frontage: [34, 56], split: 70 },
      near: [55, 115], far: [28, 98], nearDist: 120,
      tower: { chance: 0 }, supertall: 0.08,
      parkChance: 0,
    },
    theme: {
      skyTop: 0x2e3d6b, skyLow: 0xf0a56e, sun: 0xffb784, sunIntensity: 2.2, sunDir: [-0.78, 0.24, -0.42],
      hemiSky: 0xd9c0c4, hemiGround: 0x3b3640, hemiIntensity: 1.05, exposure: 1.1,
      ground: "#7c7b7a", road: "#3a3b3f", roadLine: "#d8c58a",
      buildings: [0xd9d0c1, 0xa8644c, 0x8d959e, 0xcbb894, 0x6c727b, 0xe7e1d5, 0x9a7b62, 0xb7aea2],
      windowColor: "#46566c", litWindows: true, litIntensity: 0.24, night: false, fogFar: 1500,
      asphalt: "#2d2f33", centerLine: "#e2c46a",
    },
    env: { parkColor: 0x55704a, plazaColor: 0x8f8b85, clouds: 14, glassMinH: 95, maxCars: 320, waterTanks: 0.45, punched: 0.25 },
  },
  pyramids: {
    id: "pyramids",
    name: "Pyramid Valley",
    blurb: "A river town at the edge of the desert, with three great pyramids beyond it.",
    // Pyramid sizes follow the Giza three: bases 230, 215 and 105 m,
    // heights 139, 136 and 62 m (as they stand today). The two big ones
    // rise above the 120 m flight ceiling, so you fly around them.
    city: {
      seed: 2560, townRadius: 330, margin: 300, startClear: 26,
      grid: { avenue: { spacing: 62, width: 14 }, street: { spacing: 48, width: 14 } },
      lots: { frontage: [10, 18], split: 30 },
      near: [24, 34], far: [10, 22], nearDist: 70,
      tower: { chance: 0.05, h: [30, 40] },
      parkChance: 0.04,
      river: { x0: 330, x1: 470 },
      landmarks: [
        { kind: "pyramid", shape: "pyramid", x: -200, z: -620, w: 230, h: 139 },
        { kind: "pyramid", shape: "pyramid", x: 160, z: -900, w: 215, h: 136 },
        { kind: "pyramid", shape: "pyramid", x: -150, z: -1150, w: 105, h: 62 },
        { kind: "obelisk", x: 96, z: -470, w: 3.2, h: 30 },
        { kind: "obelisk", x: 152, z: -470, w: 3.2, h: 30 },
      ],
    },
    theme: {
      skyTop: 0x7ea9d1, skyLow: 0xf4e2bf, sun: 0xffe4b5, sunIntensity: 2.9,
      hemiSky: 0xf5e6c8, hemiGround: 0x9a7a52, hemiIntensity: 1.0, exposure: 1.06,
      ground: "#d4b687", road: "#9c8462", roadLine: "#efe1c2",
      buildings: [0xdcc196, 0xcfae80, 0xe5d1aa, 0xc79d6e, 0xeadbbf, 0xbb9064],
      windowColor: "#5d4b3a", litWindows: false, night: false, fogFar: 1900,
      asphalt: "#6b5b4b", centerLine: "#f2e6c8",
    },
    env: { desert: true, palms: true, punched: 1, domes: 0.3, parkColor: 0x7d8f4c, plazaColor: 0xd9c29a, clouds: 3, roofProps: 0xcdb48e },
  },
};

export function mapById(id) {
  const m = MAPS[id];
  if (!m) throw new Error(`Unknown map ${id}`);
  return m;
}

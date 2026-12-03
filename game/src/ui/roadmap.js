// ============================================================
// The delivery roadmap: every mission is a place on one drawn map, in
// order. You travel the map: a delivery unlocks when the one before it
// has been delivered (at least one star). Settings can unlock them all
// (for presenting or grading). Positions are in the SVG's 1000 x 600 viewBox.
// ============================================================

export const ROADMAP = [
  { id: "first-delivery", x: 230, y: 400, place: "City Hospital", goal: "A short hop through five quiz gates, one block apart, to the hospital roof. Fly through the right answer." },
  { id: "cool-budget", x: 650, y: 215, place: "Mesa Heights, on a budget", goal: "Take over a drone with hot ESCs on a 35 °C day. Its fans run on a small cooling charge: spend it well or the ESCs cut out." },
  { id: "dinner-rush", x: 560, y: 500, place: "Harbor restaurants", goal: "Take over mid-shift with half a battery. Pick up three dinners and drop each on the customer's roof before the 20 % reserve cuts the power." },
  { id: "street-race", x: 380, y: 345, place: "Downtown street circuit", goal: "One lap, three gates, four rival drones. Boost on the straights, but don't cook your motors." },
  { id: "canyon-run", x: 170, y: 120, place: "Midtown canyon", goal: "Race down streets lined with skyscrapers to a helipad 60 m up. Brake for the corners." },
  { id: "pyramid-run", x: 895, y: 300, place: "Pyramid Valley", goal: "42 °C, a 3.5 kg crate and three pyramids. Thread the gate over the smallest one's tip, 82 m up." },
  { id: "fan-failure", x: 720, y: 335, place: "Relay to the desert hospital", goal: "Take over a hot drone and race it through Mesa Heights to the hospital. On the way, its cooling fans will fail." },
];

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

// The drawn map (districts, water, roads); pins are added by the screen.
export const MAP_SVG = `
  <defs>
    <pattern id="rm-blocks" width="34" height="34" patternUnits="userSpaceOnUse"><rect x="4" y="4" width="26" height="26" rx="3" fill="#2a3a4f"/></pattern>
    <pattern id="rm-dunes" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 22 Q15 12 30 22 T60 22" fill="none" stroke="#b38f5c" stroke-width="2" opacity="0.5"/></pattern>
    <pattern id="rm-towers" width="22" height="22" patternUnits="userSpaceOnUse"><rect x="3" y="3" width="16" height="16" rx="1.5" fill="#2d3756"/><rect x="7" y="7" width="3" height="3" fill="#f0b35e" opacity="0.7"/><rect x="12" y="12" width="3" height="3" fill="#f0b35e" opacity="0.45"/></pattern>
    <pattern id="rm-waves" width="40" height="16" patternUnits="userSpaceOnUse"><path d="M0 10 Q10 4 20 10 T40 10" fill="none" stroke="#4d8fb8" stroke-width="1.6" opacity="0.55"/></pattern>
  </defs>
  <rect width="1000" height="600" fill="#16212e"/>
  <!-- Mesa Heights: desert, top right -->
  <path d="M470 0 H1000 V420 Q880 380 760 400 Q640 380 560 300 Q500 200 470 0 Z" fill="#c9a46a"/>
  <path d="M470 0 H1000 V420 Q880 380 760 400 Q640 380 560 300 Q500 200 470 0 Z" fill="url(#rm-dunes)"/>
  <path d="M600 160 l40 -40 h50 l35 40 z M860 120 l30 -30 h40 l25 30 z M760 230 l25 -25 h35 l20 25 z" fill="#a9783f"/>
  <!-- Harbor: water, bottom -->
  <path d="M0 600 V520 Q160 470 300 540 Q420 600 560 560 Q700 520 820 560 Q920 590 1000 560 V600 Z" fill="#1f5577"/>
  <path d="M0 600 V520 Q160 470 300 540 Q420 600 560 560 Q700 520 820 560 Q920 590 1000 560 V600 Z" fill="url(#rm-waves)"/>
  <path d="M360 520 v40 M420 540 v40 M660 540 v34 M720 535 v34" stroke="#8a7357" stroke-width="8" stroke-linecap="round"/>
  <!-- Downtown: city blocks, left -->
  <path d="M0 0 H470 Q500 200 560 300 Q470 420 330 470 Q160 470 0 520 Z" fill="#203043"/>
  <path d="M0 0 H470 Q500 200 560 300 Q470 420 330 470 Q160 470 0 520 Z" fill="url(#rm-blocks)" opacity="0.9"/>
  <path d="M0 230 H455 M300 0 V470 M140 0 V500" stroke="#3b4d63" stroke-width="10" stroke-linecap="round"/>
  <!-- Midtown: skyscraper canyon, top left -->
  <path d="M0 0 H320 V215 Q160 235 0 215 Z" fill="#1b2236"/>
  <path d="M0 0 H320 V215 Q160 235 0 215 Z" fill="url(#rm-towers)"/>
  <path d="M0 105 H320 M105 0 V222 M215 0 V222" stroke="#2c3550" stroke-width="7"/>
  <!-- Pyramid Valley: desert and river, right -->
  <path d="M805 0 H1000 V430 Q930 405 850 412 Q790 300 805 0 Z" fill="#d7b57e"/>
  <path d="M805 0 H1000 V430 Q930 405 850 412 Q790 300 805 0 Z" fill="url(#rm-dunes)"/>
  <path d="M962 0 Q944 150 964 300 Q978 380 960 430" fill="none" stroke="#3f8db0" stroke-width="14"/>
  <path d="M842 210 l34 -52 l34 52 z M900 178 l30 -46 l30 46 z M868 250 l17 -26 l17 26 z" fill="#b88a52"/>
  <path d="M876 158 l34 52 h-34 z M930 132 l30 46 h-30 z M885 224 l17 26 h-17 z" fill="#9a6f3d"/>
  <!-- district names -->
  <g font-family="inherit" font-weight="700" letter-spacing="0.04em" opacity="0.75">
    <text x="40" y="560" fill="#9fc3dd" font-size="22">HARBOR AT NIGHT</text>
    <text x="40" y="460" fill="#a9bdd3" font-size="22">DOWNTOWN</text>
    <text x="482" y="32" fill="#6b4a23" font-size="22">MESA HEIGHTS</text>
    <text x="24" y="200" fill="#b7a6d9" font-size="22">MIDTOWN</text>
    <text x="812" y="392" fill="#6b4a23" font-size="18">PYRAMID VALLEY</text>
  </g>`;

// ============================================================
// Mission definitions. Each mission only changes inputs that the
// thermal model already has (air temperature, payload and its
// changes at pickups, cooling strategy); the physics is never
// altered for gameplay.
// ============================================================

import { LA_STOPS, BURGER as LA_BURGER, USC as LA_USC } from "../locations/los-angeles.js";
import { BRIDGES as PARIS_BRIDGES, SEINE } from "../locations/paris.js";

// ---------------------------------------------------------------- routes
// Every route runs along the streets of its district (see the map's grid
// in maps.js): gates sit on street centre lines, every turn is at an
// intersection, and the buildings beside the route are taller than its
// gates, so you fly between them. Quiz gates stand in open squares (the
// three A/B/C rings need the room).

// Downtown (avenues every 100 m on x, streets every 70 m on z): up the
// avenue, through four squares, to the hospital roof (about 1.5 km).
export const ROUTE_CITY = {
  start: { x: 0, z: 0 },
  gates: [
    { x: 0, y: 18, z: -140 },
    { x: 200, y: 20, z: -140, quiz: 0 },
    { x: 200, y: 24, z: -350 },
    { x: 400, y: 22, z: -350, quiz: 1 },
    { x: 400, y: 26, z: -560 },
    { x: 200, y: 22, z: -560, quiz: 2 },
    { x: 200, y: 24, z: -770, quiz: 3 },
  ],
  finish: { x: 250, z: -805, roof: 30, size: 44 },
};

// Downtown: First Delivery's short hop (about 680 m), every gate a quiz
// gate, one city block (100-140 m) apart: up an avenue, right along a
// street, up the next avenue and so on, to the hospital roof. Each turn is
// at a quiz square, so the A/B/C rings have room either side.
export const ROUTE_FIRST = {
  start: { x: 0, z: 0 },
  // a small square at each gate (full width for the last 25 m, so you can
  // slide over to A or C) and a short take-off yard (no rivals), so the
  // blocks between gates stay built up
  quizPlaza: { before: 25, after: 4, half: 25 },
  yard: 20,
  gates: [
    { x: 0, y: 18, z: -140, quiz: 0 },
    { x: 100, y: 20, z: -140, quiz: 1 },
    { x: 100, y: 22, z: -280, quiz: 2 },
    { x: 200, y: 20, z: -280, quiz: 3 },
    { x: 200, y: 22, z: -420, quiz: 4 },
  ],
  finish: { x: 250, z: -455, roof: 30, size: 44 },
};

// New York (src/locations/new-york.js; avenues every 100 m on x, streets
// every 70 m on z): First Delivery through a compact Midtown, about 1 km.
// Take off on 5th Avenue at 23rd St by the Flatiron and fly straight up
// 5th, high over 34th St, toward the Statue of Liberty, who stands in the
// middle of the avenue on Liberty Plaza (42nd to 45th) facing you; pick
// up the medicine on the deck at her feet; then back down 5th, under her
// gaze, to the first quiz gate at 34th by the Empire State; west along
// 34th St through the giant burger float in front of Macy's; north up 7th
// Avenue under the Broadway marquee, through the Big Apple and Times
// Square; east along 50th St through the Brooklyn Bridge tower between
// Radio City and 30 Rock; north up 5th past St Patrick's to Grand Army
// Plaza; and drop it on the hospital roof facing Central Park. Every gate
// is a quiz gate at an intersection, one city block or two apart (the
// gates count once the medicine is aboard: on the way up to the statue you
// pass over the first). The pickup pad is read off the map at build time
// (the "liberty-deck" solid, sim/world.js landmarkPad), so it follows the
// statue if she moves.
export const ROUTE_NEW_YORK = {
  start: { x: 0, z: 0 },
  stops: [
    { id: "liberty", kind: "pickup", name: "Statue of Liberty", landmark: "liberty-deck" },
    { id: "hospital", kind: "hospital", name: "Midtown Hospital", at: "finish" },
  ],
  quizPlaza: { before: 25, after: 4, half: 25 },
  yard: 20,
  // Times Square: the open bowtie on 7th Avenue between 42nd and 47th
  plazas: [{ x: -200, z: -281, w: 72, d: 122 }],
  gates: [
    { x: 0, y: 18, z: -140, quiz: 0 },        // 5th Ave & 34th, flying south: the Empire State on your right
    { x: -200, y: 18, z: -140, quiz: 1 },     // 7th Ave & 34th, past the burger (18 m: through its middle)
    { x: -200, y: 20, z: -350, quiz: 2 },     // Times Square, north end (TKTS steps)
    { x: 0, y: 20, z: -350, quiz: 3 },        // 5th Ave & 50th: St Patrick's ahead
    { x: 0, y: 22, z: -490, quiz: 4 },        // Grand Army Plaza, 59th St
  ],
  finish: { x: 45, z: -530, roof: 30, size: 40 },
};

// Downtown: Street Race, one lap of three gates (about 1.1 km): up the
// avenue, a long boost straight across, down the next avenue, then the
// home straight back past the start to the hospital roof.
export const ROUTE_STREET_CIRCUIT = {
  start: { x: 0, z: 0 },
  gates: [
    { x: 0, y: 20, z: -210 }, { x: 300, y: 22, z: -210 }, { x: 300, y: 20, z: 0 },
  ],
  finish: { x: -50, z: -35, roof: 26, size: 40 },
};

// Paris (src/locations/paris.js): Street Race, one lap of four gates
// (about 1.4 km) from the Esplanade des Invalides: north over the Pont
// Alexandre III to the Champs-Élysées (G1), west along the Champs under
// the giant baguette and through the Arc de Triomphe's great vault (G2,
// just past its west face), south past the Trocadéro and over the Pont
// d'Iéna into the Eiffel Tower (G3, under its first floor, between the
// four pillars), a turn inside the tower, the home straight east to the
// finish arch (G4) and down onto the start pad. The home straight is a
// 30 m boulevard: you leave the tower's turn a few metres off its line.
export const ROUTE_PARIS_LAP = {
  start: { x: 0, z: 40 },
  // every drone stops on the Pont Alexandre III for the parcel (a wide pad:
  // five drones share it, each on its own spot, PIT below), and the race
  // ends with the drop-off on the start pad
  stops: [
    { id: "bridge", kind: "pickup", name: "Pont Alexandre III", landmark: "bridge", tol: 0.3, near: { x: PARIS_BRIDGES[1].x, z: (SEINE.z0 + SEINE.z1) / 2 }, radius: 14 },
    { id: "finish", kind: "finish", name: "Finish line", at: "finish", radius: 14 },
  ],
  gates: [
    { x: 0, y: 18, z: -300 }, { x: -300, y: 15, z: -300 }, { x: -300, y: 18, z: 0 }, { x: -40, y: 14, z: 0 },
  ],
  finish: { x: 0, z: 40, roof: 0, kind: "hub" },
};

// Mesa Heights (avenues every 90 m, streets every 60 m): a tour of the
// desert town for Cool on a Budget (about 2.6 km), with its three quiz
// gates in squares.
export const ROUTE_MESA_TOUR = {
  start: { x: 0, z: 0 },
  gates: [
    { x: 0, y: 20, z: -180 }, { x: 270, y: 22, z: -180, quiz: 0 }, { x: 270, y: 20, z: -360 },
    { x: 0, y: 24, z: -360 }, { x: 0, y: 22, z: -540 }, { x: 270, y: 22, z: -540, quiz: 1 },
    { x: 450, y: 24, z: -540 }, { x: 450, y: 22, z: -120, quiz: 2 }, { x: 180, y: 20, z: -120 },
    { x: 180, y: 22, z: 60 }, { x: 0, y: 22, z: 60 },
  ],
  finish: { x: -45, z: 90, roof: 26, size: 40 },
};

// San Francisco (src/locations/san-francisco.js; N-S streets every 110 m,
// E-W every 75 m): the relay for Cool on a Budget, about 2.5 km, in the
// afternoon sea breeze from the west-north-west. Past the Painted Ladies,
// up Steiner under an AI billboard and through another's hoop, west along
// the Marina INTO the wind (under a third billboard), under the Golden
// Gate's deck over Fort Point and between the south tower's legs in the
// gap wind, across the bay with the wind behind you, over the giant bread
// bowl on Hyde Street Pier (quiz), up Hyde with the cable cars to the top
// of Lombard, down the crooked block, along Columbus through Washington
// Square (quiz) straight at the Transamerica Pyramid, down Montgomery
// under two more billboards and through a third's slot to the hospital
// roof. Gates in the city stay at 12-16 m (the street walls are 20 m and
// up); the hill gates sit 10-13 m above the street, and every gate after
// a hilltop is above the hilltop street, so a pilot who drops toward the
// next gate never lands on the hill by mistake.
export const ROUTE_SAN_FRANCISCO = {
  start: { x: -55, z: 0 },                    // Alamo Square, facing the Painted Ladies
  // the parcel waits on a pad in the corner plaza at Steiner & Hayes,
  // across the street from the Painted Ladies; it goes to the hospital roof
  stops: [
    { id: "alamo", kind: "pickup", name: "Steiner & Hayes", x: -5, z: -60, ground: true },
    { id: "hospital", kind: "hospital", name: "Financial District Hospital", at: "finish" },
  ],
  gates: [
    { x: 0, y: 13, z: -190 },                 // under the first AI billboard
    { x: 0, y: 14, z: -340 },                 // through the hoop billboard
    { x: 0, y: 14, z: -450, quiz: 0 },        // Marina Green
    { x: -200, y: 14, z: -450 },              // into the wind, under the Marina billboard
    { x: -330, y: 22, z: -450 },              // under the bridge approach
    { x: -330, y: 26, z: -580 },              // over Fort Point, between the south tower's legs
    { x: -330, y: 24, z: -660 },
    { x: -80, y: 22, z: -660 },               // across the bay, wind behind you, Alcatraz ahead
    { x: 220, y: 22, z: -660 },
    { x: 220, y: 29, z: -545, quiz: 1 },      // over the chowder, under the lid
    { x: 220, y: 35, z: -430 },               // up Hyde with the cable cars
    { x: 220, y: 39, z: -375 },               // Hyde & Lombard, the top of Russian Hill
    { x: 275, y: 30, z: -375 },               // low over the switchbacks
    { x: 330, y: 16, z: -375 },               // Leavenworth, the bottom of the crooked block
    { x: 440, y: 14, z: -300, quiz: 2 },      // Columbus Ave, Washington Square
    { x: 550, y: 14, z: -225 },               // Columbus ends at the Pyramid
    { x: 550, y: 16, z: -60 },                // the billboard slot on Montgomery, the hospital on your left
  ],
  finish: { x: 600, z: -40, roof: 20, size: 40 },
};

// Giza (src/locations/giza.js): the relay leg for Fan Failure: pick up
// the antivenom on the head of the (twice life-size) Sphinx, then six
// gates, each at a monument: through the loop of a giant gold ankh standing between Khufu
// and Khafre, round Khafre and across into the gap between it and
// Menkaure, where two Horus falcons guard the way, through
// the gateway of Pylon I (the same straight line runs down the
// hypostyle hall's nave, out through Pylon III, between obelisks,
// between the colossi of Bastet and Anubis and past Tutankhamun's mask),
// through the sun disk of Ra that the scarab Khepri rolls, and down the
// village lane to the hospital on the Nile.
export const ROUTE_GIZA = {
  start: { x: 0, z: 0 },
  yard: 20,
  // the antivenom waits on top of the Sphinx's head (the highest flat top
  // of the "giza-sphinx" solids, read from the map); the hospital helipad
  // on the Nile is the drop-off
  stops: [
    { id: "sphinx", kind: "pickup", name: "The Sphinx", landmark: "giza-sphinx" },
    { id: "hospital", kind: "hospital", name: "Nile Hospital", at: "finish" },
  ],
  gates: [
    { x: 85, y: 32, z: -480 },     // through the gold ankh between Khufu and Khafre
    { x: 85, y: 24, z: -700 },     // round Khafre, past the camel caravan
    { x: -175, y: 24, z: -630 },   // into the gap between Khafre and Menkaure, by the Horus falcons
    { x: -175, y: 20, z: -485 },   // Pylon I's gateway, then straight down the temple and the avenue of the gods
    { x: -175, y: 20, z: -75 },    // through Ra's sun disk
    { x: -175, y: 16, z: 150 },    // down the village lane
  ],
  finish: { x: -120, z: 210, roof: 40, size: 26 },   // the hospital tower on the Nile, beside the lane; its helipad is 40 m up
};

// Harbor at Night: food delivery between the rooftops of the waterfront
// (avenues every 80 m, streets every 56 m). Restaurants and homes are
// rooftop pads; the drone returns to the ground hub at the start.
export const ROUTE_HARBOR_DELIVERY = {
  start: { x: 0, z: 0 },
  gates: [],
  stops: [
    { id: "r1", kind: "restaurant", name: "Harbor Noodle Bar", x: -120, z: -262, roof: 18 },
    { id: "h1", kind: "home", name: "14 Pier Street", x: 200, z: -430, roof: 12 },
    { id: "r2", kind: "restaurant", name: "Brick Oven Pizza", x: -40, z: -598, roof: 22 },
    { id: "h2", kind: "home", name: "Lighthouse Flats", x: -280, z: -430, roof: 15 },
    { id: "r3", kind: "restaurant", name: "Dockside Bakery", x: -200, z: -150, roof: 14 },
    { id: "h3", kind: "home", name: "22 Anchor Lane", x: 120, z: -206, roof: 11 },
  ],
  finish: { x: 0, z: 0, roof: 0, kind: "hub" },
};

// Los Angeles at night (src/locations/los-angeles.js): Dinner Rush's
// food relay, about 2.1 km. From the depot to the taco shack on Santa
// Monica Pier, through the Ferris wheel to the lifeguard HQ on the sand,
// across to Out-N-Back Burger for Prof. Penkova's order and over the
// avenue to her AME 310 class on USC's engineering roof, to the donut
// drive-in, out through the giant donut and over the freeway stack to the
// lofts, up to the hot dog stand on Hollywood Boulevard, past the
// HOLLYWOOD letters to the villa on the hill, and back down to the depot.
// The stops come from the map file (the burger stand's and USC's pads by
// their solids' kinds), so the pads and the scenery round them cannot
// drift apart.
// A quiz gate on every leg (to each pad and back to the depot), halfway
// along it (two thirds of the way on the first, to climb out of the depot):
// the A/B/C rings at 30 m, over the 26 m rooftops by the legs.
// Prof. Penkova's order comes first (the burger stand, then her class at USC),
// then the pier, the donut drive-in and Hollywood as before.
// The depot: on the open avenue beside the Big Donut Drive-In (a clear
// 28 m square, nothing solid up to 40 m), close to the burger stand and USC.
const LA_DEPOT = { x: -70, z: 128 };
const LA_LEGS = [LA_DEPOT, LA_BURGER.pad, LA_USC.pad, LA_STOPS.r1, LA_STOPS.h1, LA_STOPS.r2, LA_STOPS.h2, LA_STOPS.r3, LA_STOPS.h3, LA_DEPOT];
export const ROUTE_LA_DELIVERY = {
  start: { x: LA_DEPOT.x, z: LA_DEPOT.z },
  courier: true,
  quizPlaza: { before: 30, after: 6, half: 25 },
  gates: LA_LEGS.slice(1).map((b, i) => { const a = LA_LEGS[i], t = i ? 0.5 : 0.67; return { x: a.x + t * (b.x - a.x), y: 30, z: a.z + t * (b.z - a.z), quiz: i, leg: i }; }),
  stops: [
    // Out-N-Back Burger's roof and USC's engineering building: both pads are
    // read off the map by their solids' kinds
    { id: "burger", kind: "restaurant", name: "Out-N-Back Burger", landmark: "burger-pad" },
    { id: "usc", kind: "home", name: "USC · Prof. Penkova", landmark: "usc-pad" },
    ...["r1", "h1", "r2", "h2", "r3", "h3"].map((id) => ({ ...LA_STOPS[id] })),
  ],
  finish: { x: LA_DEPOT.x, z: LA_DEPOT.z, roof: 0, kind: "hub" },
};

// ---------------------------------------------------------------- delivery

// The drone always carries its insulated delivery pod with winch,
// 1.6 kg. The model cannot fly lighter than 1.4 kg (the motor's lowest
// test point, 50 % throttle, already lifts more than the drone weighs),
// and at exactly 1.4 kg that lowest point still lifts 98 % of the
// weight, so the drone could barely descend. At 1.6 kg it lifts 94 %,
// enough to let down onto a roof. Orders add to the pod; nothing ever
// extrapolates the motor data.
export const DELIVERY_POD_KG = 1.6;

// The winch, the same on every level: hold still in a pad's zone (inside
// `radius` of its centre, at most `maxHeight` above the pad, slower than
// `maxSpeed`), landed or hovering, for `hold` seconds.
export const WINCH = {
  hold: 3.0,                                  // s inside the zone to winch an order up or down
  zone: { radius: 5, maxHeight: 14, maxSpeed: 1.5 }, // m, m above the roof, m/s
};

// One parcel for a gate course: picked up at the route's first stop,
// carried through the gates, dropped at the finish (session.js).
const parcel = (item, mass, from, to, extra = {}) => ({ pod: DELIVERY_POD_KG, ...WINCH, ...extra, orders: [{ id: "p1", from, to, item, mass, promise: null }] });

export const DINNER_RUSH = {
  pod: DELIVERY_POD_KG,
  ...WINCH,
  orders: [
    { id: "o2", from: "burger", to: "usc", item: "Two double-doubles and fries for AME 310", mass: 0.8, promise: 45 },
    { id: "o1", from: "r1", to: "h1", item: "Fish tacos for the night shift", mass: 1.6, promise: 45 },
    { id: "o3", from: "r2", to: "h2", item: "A dozen donuts and two coffees", mass: 1.1, promise: 45 },
    { id: "o4", from: "r3", to: "h3", item: "Two chili dogs", mass: 0.6, promise: 45 },
  ],
};

// ---------------------------------------------------------------- missions

// Street Race: each drone's spot on the shared pickup and finish pads
// (x, z offsets from the pad's centre, in racer order: you, then the
// rivals, who take off beside you at -8, 8, -16 and 16 m)
const PIT = [{ x: 0, z: 0 }, { x: -6, z: 0 }, { x: 6, z: 0 }, { x: -12, z: 0 }, { x: 12, z: 0 }];

const PAR_FIRST = 129;  // s: a quick keyboard pilot takes 127-130 s over New York's 1.1 km, the pickup on the statue included (test/location-new-york.test.js)

export const MISSIONS = [
  {
    id: "first-delivery",
    // the project website's Flight Test page this level is built on
    victoria: { code: "FT-01", name: "Nominal conditions" },
    map: "new-york",
    title: "First Delivery",
    tagline: "Learn the controls and the heat paths on a mild day in Midtown Manhattan.",
    ambient: 25,
    // take off with the empty pod; the 0.4 kg medicine box makes 2.0 kg
    payload: DELIVERY_POD_KG,
    route: ROUTE_NEW_YORK,
    delivery: parcel("Medicine box", 0.4, "liberty", "hospital"),
    rivals: [],
    quiz: ["heat-source", "fan-law", "first-law", "bernoulli", "payload"],
    defaultStrategy: "Optimized",
    timeLimit: 300,
    par: PAR_FIRST,
    brief: [
      "Pick up the medicine on the deck at the Statue of Liberty's feet, fly five quiz gates through Midtown from the Empire State to Central Park, and drop it on the hospital roof.",
      "Every gate asks a question: fly through the ring with the right answer, A, B or C.",
      "Watch the heat bar. Going over any limit ends the mission.",
    ],
    stars: [
      { label: "Deliver the medicine", test: (r) => r.delivered },
      { label: "Answer at least 4 of the 5 quiz gates correctly", test: (r) => r.delivered && r.quizCorrect >= 4 },
      { label: "Keep every part 15 °C below its limit", test: (r) => r.delivered && r.minMargin >= 15 },
    ],
  },
  {
    id: "cool-budget",
    victoria: { code: "FT-02", name: "Into the heat" },
    map: "san-francisco",
    title: "Cool on a Budget",
    tagline: "A San Francisco heatwave, a stiff sea breeze and a 25 mWh cooling charge: keep the ESCs safe all the way across town.",
    // 35 °C downtown: a hot September afternoon (Victoria's FT-02 air
    // temperature; San Francisco's record is 41 °C / 106 °F, 1 Sept 2017).
    ambient: 35,
    // the empty pod; the 0.5 kg insulin cooler makes 2.1 kg
    payload: DELIVERY_POD_KG,
    route: ROUTE_SAN_FRANCISCO,
    delivery: parcel("Insulin cooler", 0.5, "alamo", "hospital"),
    rivals: [],
    quiz: ["fans-cool", "sssf", "ambient"],
    // Relay: the drone has just flown 10 minutes of cruise at 35 °C with
    // its fans off, carrying a 2.1 kg parcel it dropped before the
    // hand-over (simulated in the model, in calm air), so its ESCs start at
    // 71.8 °C. You pick up a 0.5 kg insulin cooler on Steiner at Hayes (the
    // empty pod is 1.6 kg: 2.1 kg again), then fly the gates. The fans run
    // on a 25 mWh cooling charge. The map's sea breeze (from 285 deg, 5 m/s
    // at 10 m, gusts +-30 %, 1.35x through the Golden Gate; flight.js F8)
    // pushes every drone: into it a held stick covers less ground, so the
    // leg takes longer and the same power makes more heat per block.
    // Measured with the keyboard pilot (test/playability.test.js, seeds
    // 7919/15838/23757, corners 8): fans off cut out at 3:07-3:11 and the
    // drone falls 13-14 m; Max empties the charge in 48 s and cuts out at
    // 3:39-3:42; Auto (at most 50 % fan speed, so at most 1/8 of the power)
    // lands at 3:58-4:10 with 18 mWh left and the ESCs 8.2-8.5 °C under
    // their limit; off for the first 30 s, then Auto: 7.4-7.6 °C under;
    // saving the charge until the heat beep (77 °C) then Auto: 5.8-6.1 °C;
    // a sloppy pilot on Auto lands 0:30-0:50 later, 6.7-7.3 °C under (every
    // star); a sloppy pilot who leaves the fans off for a minute lands
    // 5.0-5.6 °C under (the ESC star on 1 seed of 3). Human-like variants
    // (scratchpad sfh.mjs): three 8 s hovers at the quiz gates on Auto land
    // with every star. The motors stay 11 °C under their limit. (A pilot
    // that never brakes overshoots the Marina corner and pins itself on the
    // Marina billboard's leg; held there with the stick forward, it runs
    // the battery or the ESCs out: that, not the motors, is the trap.)
    // Retuned for the pickup (the playtest found the old 11:40 hand-over at
    // 75.4 °C too unforgiving for a fast human): the hand-over is 100 s
    // shorter, 1.4 °C cooler.
    prewarm: { seconds: 600, strategy: "Passive", speed: 0.8, payload: 2.1 },
    coolingCharge: 0.025,
    defaultStrategy: "Passive",
    timeLimit: 480,
    par: 245,
    brief: [
      "Take over a hot drone in a San Francisco heatwave, pick up an insulin cooler at Steiner & Hayes and fly it across town to the hospital. Its fans run on a 25 mWh cooling charge.",
      "The last pilot flew 10 minutes with the fans off, so the ESCs start hot. When they near 85 °C, turn the fans on.",
      "Max drains the charge at least 8 times faster than Auto, for little extra cooling. An empty charge stops the fans.",
      "The sea breeze pushes you: into it you cover less ground for the same power, so more heat per block.",
    ],
    stars: [
      { label: "Deliver without a cut-out", test: (r) => r.delivered },
      { label: "Keep the ESCs 5.5 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "ESC").margin >= 5.5 },
      { label: "Land with half the cooling charge left", test: (r) => r.delivered && r.charge.leftWh >= r.charge.wh / 2 },
    ],
  },
  {
    id: "dinner-rush",
    victoria: { code: "FT-04", name: "Endurance limit" },
    map: "los-angeles",
    title: "Dinner Rush",
    tagline: "A warm LA night: tacos on Santa Monica Pier, donuts in Venice, hot dogs in Hollywood, and half a battery.",
    ambient: 30,
    payload: DELIVERY_POD_KG,
    route: ROUTE_LA_DELIVERY,
    delivery: DINNER_RUSH,
    rivals: [],
    // one question hoop on every leg (nine): the battery and power ones first
    quiz: ["payload", "climb-power", "translational-lift", "first-law", "heat-source", "bernoulli", "fan-law", "ambient", "sssf"],
    defaultStrategy: "Optimized",
    // Relay (Victoria's FT-04, "Endurance limit": 30 °C, where the battery
    // reserve, not the heat, ends a long flight). This drone has been on
    // the evening shift for 12 minutes (720 s, simulated in the model), so
    // it starts with 53 % of its charge, and the power is cut at the 20 %
    // reserve. Measured with the keyboard pilot on the LA route (2.1 km,
    // eight pads, four orders; test/playability.test.js): a quick pilot
    // takes 4:22 and lands with 31.5 % (uses about 22 %), flying through the
    // Ferris wheel on the way; a sloppy one lands with 28-29 % in 4:40-4:53;
    // a sloppy pilot who hovers over the pads instead of landing and waits
    // 45 s over the depot lands with 24 % (no battery star) or, on 2 seeds
    // of 3, hits the reserve at 5:31-5:44; hovering 2 minutes there, the
    // power is cut. (The fourth order, Prof. Penkova's, made the shift 0:53
    // longer: the hand-over is 45 s earlier, so the battery numbers hold.
    // Flying her order FIRST adds about 0.5 km (USC is across town from the
    // depot), so the hand-over is 50 s earlier again.)
    prewarm: { seconds: 670, strategy: "Optimized", speed: 0.8 },
    endurance: true,
    timeLimit: 600,
    par: 330,
    brief: [
      "Pick up each order at its restaurant and drop it on the customer's roof (one goes to Prof. Penkova's AME 310 class at USC), then fly back to the hub.",
      "You take over mid-shift: 11 minutes flown, about half the battery left. At the 20 % reserve the battery cuts the power.",
      "To pick up or drop off, land on the pad (or hover low over it) for three seconds while the winch works. Landed, the motors stop and use nothing.",
      "Hovering and climbing drain the battery fastest, and every order adds real mass. A straight line from pad to pad at 26-32 m is clear all the way, and it threads the giant Ferris wheel. Lower down, dive under the clapperboard, leave the donut stand through the donut's hole, follow the giant yellow arrow to Out-N-Back Burger, and look up at the villa: the HOLLYWOOD letters are big enough to fly through.",
    ],
    stars: [
      { label: "Deliver all four orders and return", test: (r) => r.delivered },
      { label: "Every order delivered within 45 s of pickup", test: (r) => r.delivered && r.orders.every((o) => o.onTime) },
      // the website's FT-04 run lands with 25.6 %
      { label: "Back at the hub with 25 % battery or more", test: (r) => r.delivered && r.soc >= 0.25 },
    ],
  },
  {
    id: "street-race",
    map: "paris",
    title: "Street Race",
    tagline: "One lap of Paris on a 38 °C heatwave night: through the Eiffel Tower, under a giant baguette, against four drones. Boost wins races and cooks motors.",
    ambient: 38,
    // the empty pod; the 1.35 kg crate of croissants makes 2.95 kg
    payload: DELIVERY_POD_KG,
    route: ROUTE_PARIS_LAP,
    delivery: parcel("Croissants", 1.35, "bridge", "finish", { slots: PIT }),
    // Every drone has flown a 4-minute warm-up lap with a 3 kg load
    // (simulated in the model, each with its own fans), so the motors start
    // warm (67 °C) and one lap is enough for boost to matter. All five set
    // down on the Pont Alexandre III (each on its own spot of a 14 m pad),
    // winch up 1.35 kg of croissants and race the four gates to the drop-off
    // on the start pad; the pickup's stop also lets the motors breathe, so
    // the parcel is 1.35 kg, not the old lap's 1.4 kg: at 1.3 kg boosting
    // everywhere survives, at 1.4 kg boosting on the straights runs at
    // 79.2-79.7 °C and a sloppy pilot cuts out once in three.
    // Measured with the keyboard pilot (test/playability.test.js; corners
    // 8 m/s, seeds 7919/15838/23757; 12 more seeds in brackets): boosting
    // the whole way cuts the motors out at 78-79 s (75-93 s, 12 of 12);
    // boosting on the straights wins in 110-114 s (108-114 s, 12 of 12)
    // with the motors at 78.9-79.1 °C of 80 (at most 79.4); no boost
    // finishes second in 118-121 s behind Blaze (115 s; it never wins, 0 of
    // 12); a sloppy pilot boosting on the straights finishes on the podium
    // in 115-127 s (12 of 12 finish); Drift is last (188 s).
    prewarm: { seconds: 240, strategy: "Optimized", speed: 0.8, payload: 3.0 },
    // a night race (look only): the Paris map is lit for it (src/locations/paris.js)
    boost: true,
    rivals: ["blaze", "frost", "volt", "drift"],
    quiz: [],
    defaultStrategy: "Optimized",
    timeLimit: 600,
    par: 112,
    brief: [
      "Every drone sets down on the Pont Alexandre III for a crate of croissants, then races: through the Mona Lisa's frame, under the baguette, through the Arc and the Eiffel Tower, and home under the croissant to the finish pad. Hold B to boost from 16 to 24 m/s: without it, Blaze is just faster.",
      "Every drone flew a warm-up lap, so the motors start warm. Air drag takes power that grows with the cube of speed: at 24 m/s the motors make about 70 % more heat.",
      "Boost on the long straights, ease off for the corners. Boost the whole way and the motors cut out before the finish.",
    ],
    stars: [
      { label: "Finish the race", test: (r) => r.delivered },
      { label: "Finish on the podium (top 3)", test: (r) => r.delivered && r.place <= 3 },
      { label: "Win", test: (r) => r.delivered && r.place === 1 },
    ],
  },
  {
    id: "fan-failure",
    victoria: { code: "FT-03", name: "Loss of cooling" },
    map: "giza",
    title: "Fan Failure",
    tagline: "A hot drone, seven gates through the monuments of Giza, a hospital on the Nile, and fans that won't last.",
    ambient: 43,
    // the empty pod, then a 0.4 kg box of antivenom: 2.0 kg, which with
    // Giza's smooth, straight legs makes the ESCs (not the motors) the limit
    payload: DELIVERY_POD_KG,
    route: ROUTE_GIZA,
    delivery: parcel("Antivenom", 0.4, "sphinx", "hospital"),
    // (the late-afternoon light, the hottest hour, is the Giza map's own theme)
    rivals: [],
    quiz: [],
    defaultStrategy: "Optimized",
    // Relay: this drone has just flown 12 minutes of cruise at 43 °C with
    // a 2 kg parcel. The game simulates that leg for its starting state
    // (ESCs at 70.9 °C). Then, 10 s after you lift off, both cooling fans
    // fail for good (Victoria's FT-03, "Loss of cooling", made permanent):
    // they die on the climb to the antivenom on the Sphinx's head (51 m).
    // Measured with the keyboard pilot (test/playability.test.js, corners 8;
    // 20 seeds, the test's three among them): a quick pilot picks up at
    // 35-37 s and delivers in 2:49-2:58 with every star (20 of 20), the ESCs
    // peaking at 81.4-82.7 °C and the motors at most 76.1 °C; a sloppy
    // pilot takes 3:00-3:19, peaks at 82.9-85 °C and loses a star in 19 of
    // 20 runs (overheats in 2); hovering after the fans die (empty pod)
    // cooks the ESCs in 4:42; a minute's wait on the pad (fans still
    // working) cools them by 3-4 °C but costs the time star. (The climb to
    // the pickup and its 3 s hold made the flight 30 s longer: the hand-over
    // is 3 minutes earlier, and the time star 3:00 instead of 2:30.)
    prewarm: { seconds: 720, strategy: "Optimized", speed: 0.8, payload: 2.0 },
    fanFailAfter: 10,
    timeLimit: 600,
    par: 180,
    brief: [
      "You take over at a relay pad by the Sphinx. This drone has just flown 12 minutes across the desert at 43 °C, so its electronics start hot.",
      "Pick up the antivenom on the Sphinx's head, then fly through the gold ankh between the pyramids, through the temple, through Ra's sun disk and down the village lane to the hospital on the Nile.",
      "Something is wrong with the cooling fans. When they fail, the ESCs can only shed heat by natural convection. Fast, level flight needs the least power; hovering and climbing heat the ESCs fastest.",
    ],
    stars: [
      { label: "Deliver without overheating", test: (r) => r.delivered },
      { label: "Deliver within 3:00 (time on the pad counts)", test: (r) => r.delivered && r.time <= 180 },
      { label: "Keep the ESCs 2 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "ESC").margin >= 2 },
    ],
  },
];

// The levels you fly. (Every level is a flight now; FT-05's heat-sink
// work is part of each level's setup, so this is the same list.)
export const FLIGHTS = MISSIONS;

// Test Lab: free flight with live parameter changes.
export const TEST_RANGE = {
  id: "test-range",
  map: "downtown",
  title: "Test Lab",
  tagline: "Free flight. Change the air temperature, payload and cooling while you fly.",
  ambient: 25,
  payload: 2.0,
  route: ROUTE_CITY,
  rivals: [],
  quiz: [],
  defaultStrategy: "Optimized",
  timeLimit: Infinity,
  par: Infinity,
  free: true,
  brief: ["No objectives. Change any condition in flight with the lab panel (L) and watch what happens."],
  stars: [],
};

// The most a level's drone carries: the pod and its heaviest order (a
// delivery level takes off with the empty pod), or its fixed payload.
export function loadedPayload(m) {
  return m.delivery ? m.delivery.pod + Math.max(...m.delivery.orders.map((o) => o.mass)) : m.payload;
}

// The mass the drone flies most of a level with, for the cards that
// describe the level's flight: a gate course carries its parcel through
// every gate; Dinner Rush's legs alternate, so its cards use the pod.
export function flightPayload(m) {
  return m.delivery && m.delivery.orders.length === 1 ? loadedPayload(m) : m.payload;
}

export function missionById(id) {
  return id === TEST_RANGE.id ? TEST_RANGE : MISSIONS.find((m) => m.id === id);
}

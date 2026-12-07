// ============================================================
// Mission definitions. Each mission only changes inputs that the
// thermal model already has (air temperature, payload and its
// changes at pickups, cooling strategy); the physics is never
// altered for gameplay.
// ============================================================

import { LA_STOPS, BURGER as LA_BURGER, USC as LA_USC } from "../locations/los-angeles.js";
import { BRIDGES as PARIS_BRIDGES, SEINE } from "../locations/paris.js";
import { PAD as ISLAND_PAD, DIVE as ISLAND_DIVE, CAVE, LANDING as BOAT_DECK } from "../locations/atlantis.js";
import { DUBAI_AIR_TEMP, DUBAI } from "../physics/aquatic.js";
import { SPRINT_STARS, RACE as SPRINT_RACE, MURRE_TIME, ENERGY_BUDGET_J } from "./murreRace.js";
import { PLUNGE_STARS, HEIGHTS as PLUNGE_HEIGHTS, SEA as PLUNGE_SEA, SAMPLE_DEPTH, lowestSampleHeight } from "./plungeDive.js";

// m:ss, for a par in seconds
const fmtPar = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;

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

// Paris (src/locations/paris.js): Street Race, a sprint of about 900 m
// (the old 1.3 km lap without its first leg, from the Esplanade over the
// Pont Alexandre III), three quiz gates and a pickup on the way. The grid
// lines up across the Champs-Élysées where the avenue crosses it, facing
// the Arc; west under the giant baguette and through the Arc de Triomphe's
// great vault to the first quiz gate on the Étoile (just past the Arc's
// west face: room to slide over to ring A or C); south between the wings
// of the Palais de Chaillot (quiz); down onto the Pont d'Iéna for the
// croissants; into the Eiffel Tower (quiz, under its first floor, between
// the four pillars); a turn inside the tower and the home straight east,
// the boost sprint, to the finish line under the giant croissant. Every
// leg into a quiz gate is 70 m or more, so its question shows in time
// (src/ui/quizCue.js).
export const ROUTE_PARIS_LAP = {
  start: { x: 0, z: -300, yaw: Math.PI / 2 },
  // the yard stops short of the baguette bags' roofs on the Champs
  yard: 30,
  // the quiz gates stand in open squares (the Étoile, the Trocadéro, the
  // tower's base): nothing is built where the A/B/C rings need room
  quizPlaza: { before: 45, after: 4, half: 25 },
  // every drone stops on the Pont d'Iéna for the parcel (a wide pad:
  // five drones share it, each on its own spot, PIT below), and the race
  // ends with the drop-off on the finish line (its pad is wider: the five
  // spots run along the street you arrive on)
  stops: [
    { id: "bridge", kind: "pickup", name: "Pont d'Iéna", landmark: "bridge", tol: 0.3, near: { x: PARIS_BRIDGES[0].x, z: (SEINE.z0 + SEINE.z1) / 2 }, radius: 14 },
    { id: "finish", kind: "finish", name: "Finish line", at: "finish", radius: 18 },
  ],
  gates: [
    { x: -335, y: 15, z: -300, quiz: 0, leg: 0 },   // the Étoile, past the Arc's great vault
    { x: -300, y: 16, z: -196, quiz: 1, leg: 0 },   // the Trocadéro, between the Palais de Chaillot's wings
    { x: -300, y: 16, z: 0, quiz: 2 },              // inside the Eiffel Tower, croissants aboard
  ],
  finish: { x: -40, z: 0, roof: 0, kind: "hub" },  // under the giant croissant (CROISSANT_ARCH)
  // the city is still laid out round the first lap (from the Esplanade,
  // over the Pont Alexandre III, up to the Champs and round), so every
  // block, and every roof the map's props stand on, is as it was
  cityPath: [{ x: 0, z: 40 }, { x: 0, z: -122.75 }, { x: 0, z: -300 }, { x: -300, z: -300 }, { x: -300, z: 0 }, { x: -40, z: 0 }, { x: 0, z: 40 }],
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
// E-W every 75 m): the relay for Cool on a Budget, all in the city (the
// Golden Gate is the backdrop), in the afternoon sea breeze from the
// west-north-west. From Alamo Square across Hayes to the pharmacy on the
// corner (the parcel is on its rooftop pad), off the roof into Steiner,
// up Steiner under an AI billboard and through another's hoop to Marina
// Green (quiz), east along
// the Marina to the cable car turnaround at Hyde (quiz), up Hyde to the
// top of Lombard, down the crooked block, along Columbus past Washington
// Square (quiz) and the fortune cookie straight at the Transamerica
// Pyramid, down Montgomery under two more billboards and through a third's
// slot to the hospital roof. Nine gates: the three quiz gates, and only
// the fly-throughs and corners that set the line (the corner off the
// pharmacy roof, which keeps the leg in Steiner's roadway, the hoop, the top and
// the foot of the crooked block, the Pyramid corner, the slot). Gates in
// the city stay at 14-16 m (the street walls are 20 m and up); the hill
// gates sit 9 m or more above the street, and every gate after a hilltop
// is above the hilltop street, so a pilot who drops toward the next gate
// never lands on the hill by mistake.
export const ROUTE_SAN_FRANCISCO = {
  start: { x: -55, z: 0 },                    // Alamo Square, facing the Painted Ladies
  // the parcel waits on the drone pad on the roof of the corner pharmacy
  // at Steiner & Hayes (12 m up; src/locations/san-francisco.js PHARMACY),
  // across the street from the Painted Ladies; it goes to the hospital roof
  stops: [
    { id: "pharmacy", kind: "pickup", name: "Hayes St. Pharmacy", landmark: "sf-drone-pad" },
    { id: "hospital", kind: "hospital", name: "Financial District Hospital", at: "finish" },
  ],
  gates: [
    { x: 0, y: 14, z: -150 },                 // off the pharmacy roof and out over Steiner at the next corner (it turns you up the street)
    { x: 0, y: 14, z: -340 },                 // up Steiner under the first AI billboard, then through the hoop billboard
    { x: 0, y: 14, z: -450, quiz: 0 },        // Marina Green
    { x: 220, y: 18, z: -453, quiz: 1 },      // the cable car turnaround at Hyde, the wind behind you (3 m north of the centre line: ring C clears Russian Hill's foot)
    { x: 220, y: 39, z: -375 },               // up Hyde to the top of Lombard (Russian Hill)
    { x: 330, y: 16, z: -375 },               // down the crooked block to Leavenworth
    { x: 440, y: 14, z: -300, quiz: 2 },      // Columbus Ave, Washington Square
    { x: 550, y: 14, z: -225 },               // past the fortune cookie, Columbus ends at the Pyramid
    { x: 550, y: 16, z: -60 },                // the billboard slot on Montgomery, the hospital on your left
  ],
  finish: { x: 600, z: -40, roof: 20, size: 40 },
};

// Giza (src/locations/giza.js): the relay leg for Fan Failure, a short
// hop (about 680 m) with a quiz gate on every leg: from the start pad,
// the pyramids ahead, up to the antivenom on the head of the (twice
// life-size) Sphinx; down off its paws to a quiz square on the plateau;
// over the scarab Khepri, with Ra's sun disk just off your right, to a
// quiz square where the village lane (x = -175, the avenue of the gods
// carried on south) meets the edge of the plateau; down the lane to a
// third quiz square between the houses; and across to
// the hospital on the Nile. The legs to the quiz gates are 105-145 m,
// so each question shows in time (src/ui/quizCue.js). Each gate stands
// in a small square (quizPlaza): the A/B/C rings need the room either
// side, and the lane between keeps its houses.
export const ROUTE_GIZA = {
  start: { x: 0, z: 0 },
  yard: 20,
  quizPlaza: { before: 25, after: 4, half: 25 },
  // the antivenom waits on top of the Sphinx's head (the highest flat top
  // of the "giza-sphinx" solids, read from the map); the hospital helipad
  // on the Nile is the drop-off
  stops: [
    { id: "sphinx", kind: "pickup", name: "The Sphinx", landmark: "giza-sphinx" },
    { id: "hospital", kind: "hospital", name: "Nile Hospital", at: "finish" },
  ],
  gates: [
    { x: -100, y: 20, z: -110, quiz: 0 },   // on the plateau below the Sphinx, the Valley Temple behind you
    { x: -175, y: 20, z: -16, quiz: 1 },    // over Khepri, past Ra's sun disk, into the village lane
    { x: -175, y: 20, z: 128, quiz: 2 },    // down the lane, between the houses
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
// The depot: on the open ground beside the Big Donut Drive-In (a clear
// 28 m square, nothing solid up to 40 m), close to the burger stand and USC.
const LA_DEPOT = { x: -64, z: 98 };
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

// Atlantis (src/locations/atlantis.js): the water level, compact like the
// other cities. Take off from the marble pad on the island's acropolis
// and hop 36 m out to the dive point off its north cliff. Drop into the
// sea. Three quiz gates as you swim down through the ruins: over the
// roofless temple's porch, between the prongs of Poseidon's trident, and
// in front of the cave's portal (about 100 m of swimming from the splash
// to the portal; the first ring 18 m from the splash: the first
// question's reading time at the swim's top speed). Into the Cave of Poseidon, through the squeeze and up into the
// air pocket inside the sea stack (53 m from the portal), where the diver
// waits on a ledge: surface, land beside them, hand over the rescue pod;
// drop back into the pool, out by the sea door (19 m, 4 m down), breach
// in open water and a hop of 23 m to the research boat's landing deck.
// Every ring and leg was checked for clearance against the map's solids
// (test/dive.test.js).
export const ROUTE_ATLANTIS = {
  start: { x: ISLAND_PAD.x, z: ISLAND_PAD.z },      // facing north, out to sea
  yard: 20,
  stops: [
    { id: "dive", kind: "dive", name: "Dive point", point: true, x: ISLAND_DIVE.x, z: ISLAND_DIVE.z, roof: 0 },
    { id: "diver", kind: "diver", name: "Lost diver", point: true, x: CAVE.pocket.seat.x, z: CAVE.pocket.seat.z, roof: CAVE.pocket.seat.y },
  ],
  // every gate is a quiz gate, all on the leg from the dive to the diver
  gates: [
    { x: 49, y: -8, z: -295, quiz: 0, leg: 1 },     // over the temple's south porch, 18 m from the splash
    { x: -4, y: -13, z: -305, quiz: 1, leg: 1, facing: { x: -1, z: 0 } },   // between the trident's prongs (facing down the ruins' axis), the cave's mount ahead
    { x: -32, y: -28, z: -305, quiz: 2, leg: 1 },   // in front of the cave's portal
  ],
  // the research boat's landing deck (a hub finish: no hospital is built; its mark is drawn on the deck)
  finish: { ...BOAT_DECK },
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
    tagline: "A San Francisco heatwave, a stiff sea breeze and a 25 mWh cooling charge: keep the ESCs safe all the way across the city.",
    // 35 °C downtown: a hot September afternoon (Victoria's FT-02 air
    // temperature; San Francisco's record is 41 °C / 106 °F, 1 Sept 2017).
    ambient: 35,
    // the empty pod; the 0.5 kg insulin cooler makes 2.1 kg
    payload: DELIVERY_POD_KG,
    route: ROUTE_SAN_FRANCISCO,
    delivery: parcel("Insulin cooler", 0.5, "pharmacy", "hospital"),
    rivals: [],
    quiz: ["fans-cool", "sssf", "ambient"],
    // Relay: the drone has just flown 13 minutes of cruise at 35 °C with
    // its fans off, carrying a 2.1 kg parcel it dropped before the
    // hand-over (simulated in the model, in calm air), so its ESCs start at
    // 78.3 °C, already past the 77 °C heat beep. You pick up a 0.5 kg
    // insulin cooler from the pharmacy roof at Steiner & Hayes (the empty pod is 1.6 kg: 2.1 kg
    // again), then fly the gates. The fans run on a 25 mWh cooling charge.
    // The map's sea breeze (from 285 deg, 5 m/s at 10 m, gusts +-30 %,
    // 1.35x through the Golden Gate; flight.js F8) pushes every drone: into
    // it a held stick covers less ground, so the leg takes longer and the
    // same power makes more heat per block (this route runs mostly across
    // or with it).
    // Measured with the keyboard pilot (test/playability.test.js, seeds
    // 7919/15838/23757, corners 8; quick = react 0.15 s, yaw tolerance 5
    // deg; sloppy = 0.35 s, 10 deg; sea breeze on), with the pickup on the
    // pharmacy's rooftop pad (13.2 m; picked up at 23-24 s, sloppy 25-31 s):
    // fans off cut out at 1:38-1:42 (sloppy 1:31-1:46) and the drone falls
    // 13-14 m; Max empties the charge in 48 s and cuts out at 2:18-2:22
    // (sloppy 2:15-2:21), before the finish; Auto (at most 50 % fan speed,
    // so at most 1/8 of the power) lands at 2:33-2:39 with 16 mWh left and
    // the ESCs 5.1-5.3 °C under their limit (every star); a sloppy pilot on
    // Auto lands at 3:00-3:24, 4.5-4.9 °C under (every star); off for the
    // first 30 s, then Auto: 3.6-3.9 °C under (sloppy 3.3-3.6: no ESC
    // star); off for a minute, then Auto: 1.9-2.1 °C under (sloppy
    // 1.6-2.0); Max for 15 s, then Auto: lands with the ESC star but uses
    // 15.4-15.7 mWh (no charge star). The motors stay 7 °C or more under
    // their limit. A big heat sink (12 x 25 mm fins) lands with the fans
    // off at 65-66 °C; a light one (8 x 10 mm) is over the limit at the
    // hand-over. The route is about 1.4 km, half the old Golden Gate relay,
    // so the hand-over is longer to keep the same choice: 13:10 (at 10:00,
    // 71.8 °C, a fans-off pilot landed).
    prewarm: { seconds: 790, strategy: "Passive", speed: 0.8, payload: 2.1 },
    coolingCharge: 0.025,
    defaultStrategy: "Passive",
    timeLimit: 300,
    par: 155,
    brief: [
      "Take over a hot drone in a San Francisco heatwave, pick up an insulin cooler from the drone pad on the Hayes St. Pharmacy roof and fly it across the city to the hospital. Its fans run on a 25 mWh cooling charge.",
      "The last pilot flew 13 minutes with the fans off, so the ESCs start hot, only 7 °C from their 85 °C limit. Turn the fans on.",
      "Max drains the charge at least 8 times faster than Auto, for little extra cooling. An empty charge stops the fans.",
      "The sea breeze pushes you: into it you cover less ground for the same power, so more heat per block.",
    ],
    stars: [
      { label: "Deliver without a cut-out", test: (r) => r.delivered },
      { label: "Keep the ESCs 4 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "ESC").margin >= 4 },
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
    tagline: "A sprint across Paris on a 42 °C heatwave night: under a giant baguette, through the Arc and the Eiffel Tower, a question at every gate, four drones to beat. Boost wins races and cooks motors.",
    // 42 °C: Paris's record is 42.6 °C (25 July 2019)
    ambient: 42,
    // the empty pod; the 0.4 kg box of croissants makes 2.0 kg
    payload: DELIVERY_POD_KG,
    route: ROUTE_PARIS_LAP,
    delivery: parcel("Croissants", 0.4, "bridge", "finish", { slots: PIT }),
    // Every drone has flown a 4-minute warm-up lap with a 3.9 kg load
    // (simulated in the model, each with its own fans), so the motors start
    // warm (75.5 °C). All five set down on the Pont d'Iéna (each on its own
    // spot of a 14 m pad), winch up the croissants and race on to the
    // drop-off on the finish line. The race is short (about 900 m), so
    // boosting everywhere has little time to outheat boosting on the
    // straights, and the motors' heat in a steady boost at 38 °C levels off
    // at 79 °C, under their 80 °C limit: only a hotter night (42 °C) makes
    // boosting the whole way cut them out (every temperature in this model
    // rises with the air's, degree for degree). The parcel is light
    // because hovering, not boost, is what heats a sloppy pilot's motors:
    // at the pads, hovering with 0.4 kg makes much less heat than with the
    // old lap's 1.35 kg, while a boost makes about the same extra heat
    // either way (+72 % at 2.0 kg, +62 % at 2.95 kg).
    // Measured with the keyboard pilot answering every gate right
    // (test/playability.test.js; corners 8 m/s, seeds 7919/15838/23757;
    // 21 more seeds, 7919 x 4-24, in brackets): boosting the whole way
    // cuts the motors out at 43-58 s (43-64 s, 24 of 24), before the
    // finish; boosting on the straights wins in 80-81 s (78-83 s, 24 of 24)
    // with the motors at 78.8-78.9 °C of 80 (at most 79.1); no boost
    // finishes second in 86-89 s behind Blaze (85 s; it wins 1 of 24); a
    // sloppy pilot boosting on the straights finishes second in 88-89 s
    // (82-100 s, 24 of 24 finish, on the podium, at most 79.7 °C); Drift is
    // last (140 s). Answering wrong costs the boost until the next gate:
    // flying the middle ring at every gate (the last one wrong: no boost on
    // the home straight) still wins in 80-83 s; every ring wrong finishes
    // in 84-87 s and loses to Blaze half the time (6 seeds). At 3.8 kg the
    // whole-way booster survives 2 of 24; at 3.6 kg, 8 of 12.
    prewarm: { seconds: 240, strategy: "Optimized", speed: 0.8, payload: 3.9 },
    // a night race (look only): the Paris map is lit for it (src/locations/paris.js)
    boost: true,
    rivals: ["blaze", "frost", "volt", "drift"],
    // a question at every gate: drag after the Champs, mass before the
    // croissants, and what boost costs the motors before the home straight.
    // Each right answer is the middle ring or the one on the inside of the
    // next turn. The rivals fly the middle ring and are never asked; a
    // wrong ring locks your boost until the next gate (session.js)
    quiz: ["drag-cube", "payload", "boost-heat"],
    wrongRingLocksBoost: true,
    defaultStrategy: "Optimized",
    timeLimit: 600,
    par: 80,
    brief: [
      "From the Champs-Élysées: under the baguette, through the Arc, down onto the Pont d'Iéna for the croissants, through the Eiffel Tower and home to the finish under the croissant. Hold B to boost from 16 to 24 m/s: without it, Blaze is just faster.",
      "Every gate asks a question: fly through the right ring, A, B or C. The rivals don't answer. A wrong ring: no boost until the next gate.",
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
    tagline: "A hot drone, three quiz gates from the Sphinx to a hospital on the Nile, and fans that won't last.",
    ambient: 43,
    // the empty pod, then a 0.2 kg pack of antivenom vials: 1.8 kg. (A
    // lighter parcel works the motors less on the short, turning legs, so
    // the ESCs, not the motors, end closest to their limit. The motors
    // still reach 76-77 °C of 80 mid-flight, enough for the HUD's "Motors
    // hot: keep it fast and level" tip, which is the right advice for both.)
    payload: DELIVERY_POD_KG,
    route: ROUTE_GIZA,
    delivery: parcel("Antivenom", 0.2, "sphinx", "hospital"),
    // (the late-afternoon light, the hottest hour, is the Giza map's own theme)
    rivals: [],
    // one question on every leg after the pickup, about what happens now:
    // what the fans did cool, why fast flight keeps the ESCs cooler, and
    // why they keep warming
    quiz: ["fans-cool", "translational-lift", "first-law"],
    defaultStrategy: "Optimized",
    // Relay: this drone has just hovered 12 minutes on station at 43 °C
    // with a 1.9 kg load (fans on Auto). The game simulates that leg for
    // its starting state: hovering works the electronics harder than
    // cruising, and the battery is down to 42 %, so the ESCs start at
    // 76.5 °C (the motors 74 °C). Then, 10 s after you lift off, both
    // cooling fans fail for good (Victoria's FT-03, "Loss of cooling",
    // made permanent): they die on the climb to the antivenom on the
    // Sphinx's head (51 m).
    // Measured with the keyboard pilot (test/playability.test.js, corners 8;
    // 20 seeds, the test's three among them): a quick pilot delivers in
    // 1:33-1:40 with every star (20 of 20), the ESCs peaking at
    // 82.2-82.8 °C and the motors at most 77.1 °C; a sloppy pilot takes
    // 1:40-1:58, peaks at 82.8-85 °C and loses a star in 18 of 20 runs
    // (overheats in 2); hovering after the fans die (empty pod) cooks the
    // ESCs in 3:10; a minute's wait on the pad (fans still working) cools
    // them but costs the time star. (The route is a third of the old
    // six-gate tour's 1.9 km, so the hand-over is hotter: the old one,
    // 12 minutes of cruise, reached only 78 °C on this route.)
    prewarm: { seconds: 720, strategy: "Optimized", speed: 0, payload: 1.9 },
    fanFailAfter: 10,
    timeLimit: 300,
    par: 105,
    brief: [
      "You take over at a relay pad by the Sphinx. This drone has just hovered 12 minutes on station at 43 °C, so its electronics start hot.",
      "Pick up the antivenom on the Sphinx's head, then fly three quiz gates, past Ra's sun disk and down the village lane, to the hospital on the Nile. Fly through the right answer.",
      "Something is wrong with the cooling fans. When they fail, the ESCs can only shed heat by natural convection. Fast, level flight needs the least power; hovering and climbing heat the ESCs fastest.",
    ],
    stars: [
      { label: "Deliver without overheating", test: (r) => r.delivered },
      { label: "Deliver within 1:45 (time on the pad counts)", test: (r) => r.delivered && r.time <= 105 },
      { label: "Keep the ESCs 2 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "ESC").margin >= 2 },
    ],
  },
  {
    id: "deep-dive",
    // the professor's brief (12/2): a drone that flies, dives and flies out;
    // cave divers get stranded, and a drone that swims can reach them
    map: "atlantis",
    title: "Atlantis Rescue",
    tagline: "A cave diver is stranded in an air pocket under drowned Atlantis. Take off from the island in 42 °C heat, drop into the sea and get them the rescue pod.",
    // the level's reference warm sea (docs/aquatic_model.md §2: the summer
    // values of the Persian Gulf, the warmest, saltiest open sea): 41.9 °C
    // air (dew point 27.2 °C), 33 °C water at 40 g/kg; the drone starts
    // heat-soaked at the air temperature
    ambient: DUBAI_AIR_TEMP,
    // her 2.0 kg payload, as the sealed 2.37 L rescue pod (§5.2)
    payload: 2.0,
    aquatic: true,
    refit: true,
    // after the first quiz gate (and the slow-water card) the long swims
    // play back 6x, the player flying (sim/warp.js): the clock, the stars and
    // the par stay in sim time
    fastForward: true,
    route: ROUTE_ATLANTIS,
    dive: {
      pod: { id: "pod", item: "Rescue pod", mass: 2.0 },
      hold: 3,                                     // s beside the diver to hand the pod over (landed or hovering)
      zone: { radius: 4, maxSpeed: 1.0 },          // m (3-D, from the diver), m/s
      seat: CAVE.pocket.seat,                      // the diver, on the pocket's ledge
      line: CAVE.line,                             // the way in: the portal, the squeeze, the pool
      door: CAVE.door,                             // the way out: the sea door
      squeeze: CAVE.squeeze,
    },
    rivals: [],
    // every gate a quiz gate: what a propeller does in water (rpm, then
    // current) on the way down, and Archimedes before the pod changes hands
    quiz: ["water-rpm", "water-current", "pod-buoyancy"],
    // the sealed refit has no fans (the "fans" kit keeps them: then they follow keys 1-4)
    defaultStrategy: "Optimized",
    // Measured with the keyboard pilot (src/sim/divePilot.js; test/dive.test.js;
    // seeds 7919/15838/23757; the standard refit; 2026-12-04, Atlantis with
    // the air pocket, the drone swimming as a quadrotor can: thrust only
    // along its rotor axis, physics/swim.js SW2-SW7), the fast-forward left
    // on (x6 after the first gate, the pilot flying it as a player would:
    // reacting and turning at wall-clock pace, sim/warp.js): a quick pilot
    // (react 0.15 s, yaw tolerance 5 deg) lands at 3:13-3:22 of sim time,
    // 2:13-2:23 of wall clock; a sloppy one (0.35 s, 10 deg) at 3:40-4:28,
    // 2:34-3:24 of wall clock (the slow-water card's reading aside), its
    // knocks all at real time in the air pocket. About 72 s of sim time
    // plays at x6 (12 s of wall clock): the swims between the quiz rings'
    // reading zones and from the last gate to the squeeze's funnel. Without
    // the fast-forward the wall clock is the sim time. Par 3:30: the quick
    // pilot's slowest plus 8 s.
    // Heat: the sealed motors reach 52-53 °C on the short air leg (14 s in
    // 41.9 °C air) and settle at 56 °C swimming flat out (29 A mean, the
    // most loaded motor at 30 A, RC-4); the ESCs peak at 51 °C, the battery
    // at 43 °C; in the pocket (33 °C cave air) hovering warms them about a
    // degree before the landing. Hovering in the air before the dive costs
    // the motor star after about 45 s (40 s: 68 °C; 50 s: 71 °C, over the
    // 70 °C line); 95 s or more cuts the motors out over the sea, before the
    // dive. The unfilled-potting kit (0.83 K/W) cannot swim flat out: at full
    // stick its motors pass 80 °C under water at 1:18; easing off as the
    // "Motors hot" line says, it finishes in 4:55. The fans and aluminium
    // kits finish like the standard one.
    // Per drive (R5b, W20; measured 2026-12-04 with the propeller's advance
    // ratio, W19, the same pilots and seeds, the fast-forward on): her props
    // on the motors swim at most 0.89 m/s: quick 5:14-5:29 of sim time
    // (3:05-3:17 of wall clock), sloppy 5:39-6:19; through the 5:1 water
    // gear, 1.76 m/s: quick 3:10-3:41 (2:10-2:40), sloppy 3:37-4:55. Par:
    // the quick pilot's slowest plus 9-11 s; the limit leaves the sloppy
    // pilot over a minute. The Naviator's eight rotors (W22, measured
    // 2026-12-06 the same way), 0.97 m/s: quick 4:58-5:10 (2:56-3:07),
    // sloppy 5:38-5:46; par 5:20, limit 7:00.
    timeLimit: 360,
    par: 230,
    timeLimitBy: { direct: 450, geared: 360, coaxial: 420 },
    parBy: { direct: 340, geared: 230, coaxial: 320 },
    brief: [
      "A cave diver is lost in the Cave of Poseidon, under drowned Atlantis. Hop off the island to the marker, drop into the sea, swim three quiz gates over the temple to the cave.",
      "Through the squeeze, up into the air pocket: land by the diver on the ledge to hand over the rescue pod. Drop back into the pool, out by the sea door, breach and land on the research boat.",
      "The sealed drone overheats in the hot air: don't hover before the dive. The sea cools it. B floods or blows the ballast tank. After the first gate the rest of the dive plays 6× faster than real (Z: real speed).",
    ],
    stars: [
      { label: "Get the pod to the diver and land on the boat", test: (r) => r.delivered },
      { label: "Keep the motors 10 °C under their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "Motor").margin >= 10 },
      { label: "Finish within the par (3:50 gearbox, 5:20 eight rotors, 5:40 same props)", resultLabel: (r) => `Finish within ${fmtPar(r.par)}`, test: (r) => r.delivered && r.time <= r.par },
    ],
  },
];

// ---------------------------------------------------------------- challenges
// Side challenges: on the map, but not deliveries (not in MISSIONS: no
// route, no Session; their stars are kept apart from the deliveries'
// total). Each opens once the delivery it follows has been delivered.
//
// Murre Sprint (src/sim/murreRace.js, src/ui/murreRace.js): the
// professor's 12/3 ask, "set two or three drones to compete, the bird as
// the baseline: which artificial drone gets closer to the bird?" A 50 m
// lane 2 m down in the water level's reference sea, against a
// thick-billed murre at its measured 1.6 m/s. The player tunes the water
// props (W21), the water gear (W20) and the pace. Measured (2026-12-06,
// test/murreRace.test.js): her props flat out 59.94 s, the Atlantis
// gearbox 30.63 s, 6 in water props 25.20 s; the least battery energy to
// beat the bird is the 6 in props at 1.75 m/s, 23.83 kJ (the star: 5 %
// over it, 25.0 kJ).
export const MURRE_SPRINT = {
  id: "murre-sprint",
  kind: "challenge",
  title: "Murre Sprint",
  place: "Dubai sea trial",
  after: "deep-dive",
  sea: DUBAI,
  distance: SPRINT_RACE.distance,
  depth: SPRINT_RACE.depth,
  birdTime: MURRE_TIME,
  energyBudget: ENERGY_BUDGET_J,
  tagline: `Tune her sealed drone and race a thick-billed murre over ${SPRINT_RACE.distance} m under water.`,
  brief: [
    `A seabird that flies and dives on the same wings holds ${SPRINT_RACE.distance / MURRE_TIME} m/s under water. Can her drone keep up?`,
    "Pick the water props, the water gear and the pace. Every number is the model's, and faster always costs energy and heat.",
  ],
  stars: SPRINT_STARS,
};

// Plunge Dive (src/sim/plungeDive.js, src/ui/plungeDive.js,
// docs/aquatic_model.md §5.9): Imperial College's AquaMAV, the only drone
// built to plunge-dive like a gannet, against a northern gannet off Bass
// Rock. Fold the drone's wings over the sample buoy; the gannet dives
// beside it. Same drag area, 14x the mass: the gannet coasts 14x deeper.
// Measured (2026-12-06, test/plungeDive.test.js): the drone stops at
// 0.48-0.76 m from 5-45 m, the gannet at 5.9-11.0 m; 15 m is the lowest
// fold that reaches the 0.6 m sample.
export const PLUNGE_DIVE = {
  id: "plunge-dive",
  kind: "challenge",
  title: "Plunge Dive",
  place: "Bass Rock, Scotland",
  after: "deep-dive",
  sea: PLUNGE_SEA,
  heights: PLUNGE_HEIGHTS,
  sampleDepth: SAMPLE_DEPTH,
  bestHeight: lowestSampleHeight(),
  tagline: "Fold the AquaMAV's wings over a sample buoy and dive beside a gannet.",
  stars: PLUNGE_STARS,
};
export const CHALLENGES = [MURRE_SPRINT, PLUNGE_DIVE];
export const challengeById = (id) => CHALLENGES.find((c) => c.id === id);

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

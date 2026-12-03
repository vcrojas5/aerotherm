// ============================================================
// Mission definitions. Each mission only changes inputs that the
// thermal model already has (air temperature, payload and its
// changes at pickups, cooling strategy); the physics is never
// altered for gameplay.
// ============================================================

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

// Mesa Heights: the relay leg for Fan Failure (about 1.9 km) through the
// new town to the desert hospital. Level on purpose (20-26 m): the
// challenge is the time the ESCs spend without fans, not climbing.
export const ROUTE_RELAY = {
  start: { x: 0, z: 0 },
  gates: [
    { x: 0, y: 22, z: -180 },
    { x: 180, y: 22, z: -180 },
    { x: 180, y: 24, z: -420 },
    { x: 450, y: 22, z: -420 },
    { x: 450, y: 24, z: -660 },
    { x: 270, y: 22, z: -660 },
    { x: 270, y: 24, z: -840 },
  ],
  finish: { x: 315, z: -870, roof: 28, size: 42 },
};

// Midtown: down the avenues and streets of a skyscraper canyon, one
// diagonal cut, and up to a hospital helipad 60 m above the street.
// Every 90 degree turn is at an intersection where an overshoot runs on
// into open street, never into a corner (the diagonal joins the avenue
// it is already heading up).
// Every gate sits on a street centre line (avenues every 150 m on x,
// streets every 80 m on z); the lane is cleared only 6 m either side,
// so the towers stand right at the kerb.
export const ROUTE_CANYON = {
  start: { x: 0, z: 0 },
  corridor: 6,
  gates: [
    { x: 0, y: 24, z: -200 }, { x: 0, y: 30, z: -400 }, { x: 150, y: 26, z: -400 },
    { x: 300, y: 32, z: -400 }, { x: 300, y: 28, z: -640 }, { x: 225, y: 40, z: -760 },
    { x: 150, y: 34, z: -880 }, { x: 150, y: 30, z: -1120 }, { x: 0, y: 26, z: -1120 },
  ],
  finish: { x: -75, z: -1240, roof: 60 },
};

// Pyramid Valley: through the river town's lanes (avenues every 62 m,
// streets every 48 m), out between two obelisks, through the gap between
// the two great pyramids, straight on over the small pyramid's tip (the
// next gate is dead ahead, so nobody turns while over its faces) and
// down to the desert clinic.
export const ROUTE_PYRAMIDS = {
  start: { x: 0, z: 0 },
  corridor: 6,    // the lanes are 14 m wide: keep the buildings at the kerb
  gates: [
    { x: 0, y: 18, z: -144 }, { x: 124, y: 20, z: -144 }, { x: 124, y: 22, z: -336 },
    { x: 124, y: 26, z: -470, quiz: 0 }, { x: -30, y: 34, z: -760, quiz: 1 },
    { x: -150, y: 82, z: -1150 }, { x: -226, y: 28, z: -1398, quiz: 2 },
  ],
  finish: { x: -170, z: -1580, roof: 16 },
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

// ---------------------------------------------------------------- delivery

// The drone always carries its insulated delivery pod with winch,
// 1.6 kg. The model cannot fly lighter than 1.4 kg (the motor's lowest
// test point, 50 % throttle, already lifts more than the drone weighs),
// and at exactly 1.4 kg that lowest point still lifts 98 % of the
// weight, so the drone could barely descend. At 1.6 kg it lifts 94 %,
// enough to let down onto a roof. Orders add to the pod; nothing ever
// extrapolates the motor data.
export const DELIVERY_POD_KG = 1.6;

export const DINNER_RUSH = {
  pod: DELIVERY_POD_KG,
  hold: 3.0,                                  // s inside the zone to winch an order up or down
  zone: { radius: 5, maxHeight: 14, maxSpeed: 1.5 }, // m, m above the roof, m/s
  orders: [
    { id: "o1", from: "r1", to: "h1", item: "Three bowls of ramen", mass: 1.6, promise: 45 },
    { id: "o2", from: "r2", to: "h2", item: "Two large pizzas", mass: 1.1, promise: 45 },
    { id: "o3", from: "r3", to: "h3", item: "A box of pastries", mass: 0.6, promise: 45 },
  ],
};

// ---------------------------------------------------------------- missions

const PAR_FIRST = 80;   // s: a quick keyboard pilot takes 78-82 s (test/playability.test.js)

export const MISSIONS = [
  {
    id: "first-delivery",
    // the project website's Flight Test page this level is built on
    victoria: { code: "FT-01", name: "Nominal conditions" },
    map: "downtown",
    title: "First Delivery",
    tagline: "Learn the controls and the heat paths on a mild day.",
    ambient: 25,
    payload: 2.0,
    route: ROUTE_FIRST,
    rivals: [],
    quiz: ["heat-source", "fan-law", "first-law", "bernoulli", "payload"],
    defaultStrategy: "Optimized",
    timeLimit: 300,
    par: PAR_FIRST,
    brief: [
      "Five quiz gates, one block apart, then land on the hospital roof.",
      "Every gate asks a question: fly through the ring with the right answer, A, B or C.",
      "Watch the heat bar. Going over any limit ends the mission.",
    ],
    stars: [
      { label: "Deliver the package", test: (r) => r.delivered },
      { label: "Answer at least 4 of the 5 quiz gates correctly", test: (r) => r.delivered && r.quizCorrect >= 4 },
      { label: "Keep every part 15 °C below its limit", test: (r) => r.delivered && r.minMargin >= 15 },
    ],
  },
  {
    id: "cool-budget",
    victoria: { code: "FT-02", name: "Into the heat" },
    map: "mesa",
    title: "Cool on a Budget",
    tagline: "The project's research question as a mission: keep the ESCs safe on a small cooling charge.",
    ambient: 35,
    payload: 2.5,
    route: ROUTE_MESA_TOUR,
    rivals: [],
    quiz: ["fans-cool", "sssf", "ambient"],
    // Relay: the drone has just flown 11 minutes of cruise at 35 °C with
    // its fans off (simulated in the model), so its ESCs start hot. The
    // fans now run on a 25 mWh cooling charge. Measured with the keyboard
    // pilot (test/playability.test.js): fans off cut out at about 2:15;
    // Max empties the charge in 48 s and cuts out at about 3:05; Auto (at
    // most 50 % fan speed, so at most 1/8 of the power) lands at about
    // 3:50 with 15 mWh left. The motors stay 8 °C under their limit.
    prewarm: { seconds: 660, strategy: "Passive", speed: 0.8 },
    coolingCharge: 0.025,
    defaultStrategy: "Passive",
    timeLimit: 480,
    par: 220,
    brief: [
      "Take over a hot drone and fly one lap of the desert town. Its fans run on a 25 mWh cooling charge.",
      "The last pilot flew 11 minutes with the fans off, so the ESCs start hot. When they near 85 °C, turn the fans on.",
      "Max drains the charge at least 8 times faster than Auto, for little extra cooling. An empty charge stops the fans.",
    ],
    stars: [
      { label: "Deliver without a cut-out", test: (r) => r.delivered },
      { label: "Keep the ESCs 6 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "ESC").margin >= 6 },
      { label: "Land with half the cooling charge left", test: (r) => r.delivered && r.charge.leftWh >= r.charge.wh / 2 },
    ],
  },
  {
    id: "dinner-rush",
    victoria: { code: "FT-04", name: "Endurance limit" },
    map: "harbor",
    title: "Dinner Rush",
    tagline: "A warm night, three restaurant orders, three hungry customers, and half a battery.",
    ambient: 30,
    payload: DELIVERY_POD_KG,
    route: ROUTE_HARBOR_DELIVERY,
    delivery: DINNER_RUSH,
    rivals: [],
    quiz: [],
    defaultStrategy: "Optimized",
    // Relay (Victoria's FT-04, "Endurance limit": 30 °C, where the battery
    // reserve, not the heat, ends a long flight). This drone has been on
    // the evening shift for 12 minutes (simulated in the model), so it
    // starts with 53 % charge, and the power is cut at the 20 % reserve.
    // Measured with the keyboard pilot (test/playability.test.js): a quick
    // pilot uses about 18 % and lands with 35 %; a sloppy one who hovers
    // over every pad uses about 28 %; one who also loiters runs out.
    prewarm: { seconds: 720, strategy: "Optimized", speed: 0.8 },
    endurance: true,
    timeLimit: 600,
    par: 330,
    brief: [
      "Pick up each order at its restaurant and drop it on the customer's roof, then fly back to the hub.",
      "You take over mid-shift: 12 minutes flown, about half the battery left. At the 20 % reserve the battery cuts the power.",
      "To pick up or drop off, land on the pad (or hover low over it) for three seconds while the winch works. Landed, the motors stop and use nothing.",
      "Hovering and climbing drain the battery fastest, and every order adds real mass. Cruise above 25 m: rooftops along the way reach 24 m.",
    ],
    stars: [
      { label: "Deliver all three orders and return", test: (r) => r.delivered },
      { label: "Every order delivered within 45 s of pickup", test: (r) => r.delivered && r.orders.every((o) => o.onTime) },
      // the website's FT-04 run lands with 25.6 %
      { label: "Back at the hub with 25 % battery or more", test: (r) => r.delivered && r.soc >= 0.25 },
    ],
  },
  {
    id: "street-race",
    map: "downtown",
    title: "Street Race",
    tagline: "One lap of downtown on a 38 °C heatwave night, against four drones. Boost wins races and cooks motors.",
    ambient: 38,
    payload: 3.0,
    route: ROUTE_STREET_CIRCUIT,
    // Every drone has flown a 4-minute warm-up lap (simulated in the
    // model, each with its own fans), so the motors start warm and one lap
    // is enough for boost to matter. Measured (test/playability.test.js):
    // boosting the whole way cuts the motors out at about 66 s; boosting on
    // the straights wins at about 78 °C of 80; no boost loses to Blaze.
    prewarm: { seconds: 240, strategy: "Optimized", speed: 0.8 },
    // a night race: lit windows, street lamps, headlights (look only)
    theme: {
      skyTop: 0x0b1430, skyLow: 0x313656, sun: 0xb8c8ff, sunIntensity: 0.85, hemiSky: 0x5a6a9a, hemiGround: 0x1c1a22, hemiIntensity: 0.9,
      exposure: 1.25, ground: "#3b3f48", asphalt: "#1f2126", windowColor: "#2c3442", litWindows: true, litIntensity: 1.1, night: true, fogFar: 1300,
    },
    boost: true,
    rivals: ["blaze", "frost", "volt", "drift"],
    quiz: [],
    defaultStrategy: "Optimized",
    timeLimit: 600,
    par: 85,
    brief: [
      "Hold B to boost from 16 to 24 m/s. Without it, Blaze is just faster.",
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
    id: "canyon-run",
    map: "midtown",
    title: "Canyon Run",
    tagline: "Race Blaze and Frost down Midtown's street canyons to a helipad 60 m up.",
    ambient: 30,
    payload: 2.0,
    route: ROUTE_CANYON,
    rivals: ["blaze", "frost"],
    quiz: [],
    defaultStrategy: "Optimized",
    timeLimit: 480,
    par: 160,
    brief: [
      "Stay in the street canyon: the towers are taller than the gates, and some rise above the 120 m flight limit.",
      "Every bump into a wall stops you dead. Slow down before each corner.",
      "The finish is a rooftop 60 m up. Climbing costs power: lift times climb speed.",
    ],
    stars: [
      { label: "Finish the race", test: (r) => r.delivered },
      { label: "No bumps", test: (r) => r.delivered && r.bumps === 0 },
      { label: "Win", test: (r) => r.delivered && r.place === 1 },
    ],
  },
  {
    id: "pyramid-run",
    map: "pyramids",
    title: "Pyramid Run",
    tagline: "42 °C, a 3.5 kg crate, and a gate over the tip of the smallest pyramid.",
    ambient: 42,
    payload: 3.5,
    route: ROUTE_PYRAMIDS,
    rivals: ["blaze", "frost"],
    quiz: ["payload", "climb-power", "translational-lift"],
    defaultStrategy: "Optimized",
    timeLimit: 480,
    par: 170,
    brief: [
      "Weave out of the river town, then fly between the two big pyramids: they are taller than the 120 m flight limit.",
      "A gate floats above the small pyramid's tip, 82 m up. With 3.5 kg aboard, that climb leaves the motors little to spare.",
      "In 42 °C air the motors can only shed heat to air that is already hot. Fly a tight line: every extra second aloft heats them more.",
    ],
    stars: [
      { label: "Deliver without overheating", test: (r) => r.delivered },
      { label: "Beat both rivals", test: (r) => r.delivered && r.place === 1 },
      { label: "Keep the motors 3 °C below their limit", test: (r) => r.delivered && r.peakMargins.find((m) => m.label === "Motor").margin >= 3 },
    ],
  },
  {
    id: "fan-failure",
    victoria: { code: "FT-03", name: "Loss of cooling" },
    map: "mesa",
    title: "Fan Failure",
    tagline: "A hot drone, a run through town to the hospital, and fans that won't last.",
    ambient: 43,
    payload: 1.8,
    route: ROUTE_RELAY,
    // late afternoon, the hottest hour: a low sun and long shadows (look only)
    theme: { skyTop: 0x5b78a8, skyLow: 0xf2b27a, sun: 0xffb06a, sunIntensity: 2.3, sunDir: [0.78, 0.22, -0.48], hemiSky: 0xf1c8a0, hemiGround: 0x6a4a34, exposure: 1.05 },
    rivals: [],
    quiz: [],
    defaultStrategy: "Optimized",
    // Relay: this drone has just flown 15 minutes of cruise at 43 °C. The
    // game simulates that leg for its starting state. Then, 10 s after
    // you lift off, both cooling fans fail for good (Victoria's FT-03,
    // "Loss of cooling", made permanent).
    prewarm: { seconds: 900, strategy: "Optimized", speed: 0.8 },
    fanFailAfter: 10,
    timeLimit: 600,
    par: 180,
    brief: [
      "You take over at a relay pad. This drone has just flown 15 minutes across the desert at 43 °C, so its electronics start hot.",
      "Something is wrong with the cooling fans. When they fail, the ESCs can only shed heat by natural convection.",
      "Fast, level flight needs the least power. Hovering and climbing heat the ESCs fastest.",
    ],
    stars: [
      { label: "Deliver without overheating", test: (r) => r.delivered },
      { label: "Land within 2:30 (time on the pad counts)", test: (r) => r.delivered && r.time <= 150 },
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

export function missionById(id) {
  return id === TEST_RANGE.id ? TEST_RANGE : MISSIONS.find((m) => m.id === id);
}

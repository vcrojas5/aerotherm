// ============================================================
// Mission definitions. Each mission only changes inputs that the
// thermal model already has (air temperature, payload and its
// changes at pickups, cooling strategy); the physics is never
// altered for gameplay.
// ============================================================

import { LA_STOPS } from "../locations/los-angeles.js";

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
// Up 5th Avenue from the Flatiron past the Statue of Liberty (Madison
// Square) to the Empire State; west along 34th St through the giant
// burger float in front of Macy's; north up 7th Avenue through Times
// Square; east along 50th St between Radio City and 30 Rock; north up
// 5th past St Patrick's to Grand Army Plaza; land on the hospital roof
// facing Central Park. Every gate is a quiz gate at an intersection, and
// each turn is one city block or two after the last.
export const ROUTE_NEW_YORK = {
  start: { x: 0, z: 0 },
  quizPlaza: { before: 25, after: 4, half: 25 },
  yard: 20,
  // Times Square: the open bowtie on 7th Avenue between 42nd and 47th
  plazas: [{ x: -200, z: -281, w: 72, d: 122 }],
  gates: [
    { x: 0, y: 18, z: -140, quiz: 0 },        // 5th Ave & 34th: the Empire State on your left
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
  gates: [
    { x: 0, y: 12, z: -75 },                  // Steiner & Hayes, past the Ladies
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
    { x: 550, y: 16, z: -60 },                // the billboard slot on Montgomery
    { x: 550, y: 16, z: 0 },                  // past the hospital, under the tallest tower
  ],
  finish: { x: 600, z: -40, roof: 20, size: 40 },
};

// Giza (src/locations/giza.js): the relay leg for Fan Failure, seven
// gates, each at a monument: past the face of the (twice life-size)
// Sphinx, through the loop of a giant gold ankh standing between Khufu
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
  gates: [
    { x: -10, y: 32, z: -200 },    // past the Sphinx's face, at eye level, just off its shoulder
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
// food relay, about 1.7 km. From the depot to the taco shack on Santa
// Monica Pier, through the Ferris wheel to the lifeguard HQ on the sand,
// up Windward Ave under the VENICE sign to the donut drive-in, out through
// the giant donut and over the freeway stack to the lofts, up to the hot
// dog stand on Hollywood Boulevard, past the HOLLYWOOD letters to the
// villa on the hill, and back down to the depot. The stops come from the
// map file, so the pads and the scenery round them cannot drift apart.
export const ROUTE_LA_DELIVERY = {
  start: { x: LA_STOPS.hub.x, z: LA_STOPS.hub.z },
  gates: [],
  stops: ["r1", "h1", "r2", "h2", "r3", "h3"].map((id) => ({ ...LA_STOPS[id] })),
  finish: { x: LA_STOPS.hub.x, z: LA_STOPS.hub.z, roof: 0, kind: "hub" },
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
    { id: "o1", from: "r1", to: "h1", item: "Fish tacos for the night shift", mass: 1.6, promise: 45 },
    { id: "o2", from: "r2", to: "h2", item: "A dozen donuts and two coffees", mass: 1.1, promise: 45 },
    { id: "o3", from: "r3", to: "h3", item: "Two chili dogs", mass: 0.6, promise: 45 },
  ],
};

// ---------------------------------------------------------------- missions

const PAR_FIRST = 90;   // s: a quick keyboard pilot takes 88-91 s over New York's 1 km (test/location-new-york.test.js)

export const MISSIONS = [
  {
    id: "first-delivery",
    // the project website's Flight Test page this level is built on
    victoria: { code: "FT-01", name: "Nominal conditions" },
    map: "new-york",
    title: "First Delivery",
    tagline: "Learn the controls and the heat paths on a mild day in Midtown Manhattan.",
    ambient: 25,
    payload: 2.0,
    route: ROUTE_NEW_YORK,
    rivals: [],
    quiz: ["heat-source", "fan-law", "first-law", "bernoulli", "payload"],
    defaultStrategy: "Optimized",
    timeLimit: 300,
    par: PAR_FIRST,
    brief: [
      "Five quiz gates through Midtown, from the Empire State to Central Park, then land on the hospital roof.",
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
    map: "san-francisco",
    title: "Cool on a Budget",
    tagline: "A San Francisco heatwave, a stiff sea breeze and a 25 mWh cooling charge: keep the ESCs safe all the way across town.",
    // 35 °C downtown: a hot September afternoon (Victoria's FT-02 air
    // temperature; San Francisco's record is 41 °C / 106 °F, 1 Sept 2017).
    ambient: 35,
    payload: 2.1,
    route: ROUTE_SAN_FRANCISCO,
    rivals: [],
    quiz: ["fans-cool", "sssf", "ambient"],
    // Relay: the drone has just flown 11 min 40 s of cruise at 35 °C with
    // its fans off (simulated in the model, in calm air), so its ESCs start
    // at 75.4 °C. The fans now run on a 25 mWh cooling charge. The map's
    // sea breeze (from 285 deg, 5 m/s at 10 m, gusts +-30 %, 1.35x through
    // the Golden Gate; flight.js F8) acts on every drone: on the upwind
    // Marina leg the keyboard pilot draws 18 % more electrical power than
    // in calm air (844 W vs 717 W); the downwind bay leg is within 3 % of
    // calm (at full speed a tailwind lowers the airspeed toward the
    // drone's minimum-power speed, which saves almost nothing). Payload
    // 2.1 kg (the desert tour carried 2.5 kg: in this wind and on these
    // hills the same parcel leaves no fan strategy that earns the stars).
    // Measured with the keyboard pilot (test/playability.test.js, seeds
    // 7919/15838/23757, corners 8): fans off cut out at 2:15-2:24 and the
    // drone falls 12-27 m; Max empties the charge in 48 s and cuts out at
    // 2:54-3:03; Auto (at most 50 % fan speed, so at most 1/8 of the power)
    // lands at 3:30-3:41 with 15-16 mWh left and the ESCs 6.9-7.5 °C under
    // their limit; saving the charge until the heat beep (77 °C, 13 s in)
    // then Auto keeps 6.5-6.8 °C; a sloppy pilot on Auto lands 24-45 s
    // later and 4.8-5.8 °C under (no ESC star). The motors stay 8 °C under
    // their limit.
    prewarm: { seconds: 700, strategy: "Passive", speed: 0.8 },
    coolingCharge: 0.025,
    defaultStrategy: "Passive",
    timeLimit: 480,
    par: 215,
    brief: [
      "Take over a hot drone in a San Francisco heatwave and fly it across town to the hospital. Its fans run on a 25 mWh cooling charge.",
      "The last pilot flew almost 12 minutes with the fans off, so the ESCs start hot. When they near 85 °C, turn the fans on.",
      "Max drains the charge at least 8 times faster than Auto, for little extra cooling. An empty charge stops the fans.",
      "The sea breeze blows in through the Golden Gate: holding your speed into it takes more power, so more heat.",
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
    map: "los-angeles",
    title: "Dinner Rush",
    tagline: "A warm LA night: tacos on Santa Monica Pier, donuts in Venice, hot dogs in Hollywood, and half a battery.",
    ambient: 30,
    payload: DELIVERY_POD_KG,
    route: ROUTE_LA_DELIVERY,
    delivery: DINNER_RUSH,
    rivals: [],
    quiz: [],
    defaultStrategy: "Optimized",
    // Relay (Victoria's FT-04, "Endurance limit": 30 °C, where the battery
    // reserve, not the heat, ends a long flight). This drone has been on
    // the evening shift for nearly 13 minutes (765 s, simulated in the
    // model), so it starts with about half its charge, and the power is cut
    // at the 20 % reserve. Measured with the keyboard pilot on the LA route
    // (1.7 km, six pads; test/playability.test.js): a quick pilot takes
    // 3:29 and lands with 33 % (uses about 18 %), flying through the Ferris
    // wheel on the way; a sloppy one lands with 31-32 %; a sloppy pilot who
    // hovers over the pads and then 45 s over the depot lands with 21-24 %
    // (no battery star); hovering 2 minutes there, the power is cut.
    prewarm: { seconds: 765, strategy: "Optimized", speed: 0.8 },
    endurance: true,
    timeLimit: 600,
    par: 330,
    brief: [
      "Pick up each order at its restaurant and drop it on the customer's roof, then fly back to the hub.",
      "You take over mid-shift: nearly 13 minutes flown, about half the battery left. At the 20 % reserve the battery cuts the power.",
      "To pick up or drop off, land on the pad (or hover low over it) for three seconds while the winch works. Landed, the motors stop and use nothing.",
      "Hovering and climbing drain the battery fastest, and every order adds real mass. A straight line from pad to pad at 26-32 m is clear all the way, and it threads the giant Ferris wheel. Lower down, dive under the VENICE sign and the clapperboard, leave the donut stand through the donut's hole, and look up at the villa: the HOLLYWOOD letters are big enough to fly through.",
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
    map: "paris",
    title: "Street Race",
    tagline: "One lap of Paris on a 38 °C heatwave night: through the Eiffel Tower, under a giant baguette, against four drones. Boost wins races and cooks motors.",
    ambient: 38,
    payload: 3.0,
    route: ROUTE_PARIS_LAP,
    // Every drone has flown a 4-minute warm-up lap (simulated in the
    // model, each with its own fans), so the motors start warm (67 °C) and
    // one lap is enough for boost to matter. Measured with the keyboard
    // pilot (test/playability.test.js; corners 8 m/s, seeds 7919/15838/23757):
    // boosting the whole way cuts the motors out at 65-76 s; boosting on
    // the straights wins in 88-91 s with the motors at 78.9-79.3 °C of 80;
    // no boost finishes in 101-104 s and beats Blaze (102 s) once in three;
    // Drift is last (172 s). A sloppy pilot finishes too (podium, no bumps).
    prewarm: { seconds: 240, strategy: "Optimized", speed: 0.8 },
    // a night race (look only): the Paris map is lit for it (src/locations/paris.js)
    boost: true,
    rivals: ["blaze", "frost", "volt", "drift"],
    quiz: [],
    defaultStrategy: "Optimized",
    timeLimit: 600,
    par: 92,
    brief: [
      "Through the Mona Lisa's frame, under the baguette, through the Arc and the Eiffel Tower, and home under the croissant. Hold B to boost from 16 to 24 m/s: without it, Blaze is just faster.",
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
    // a 2.0 kg medical parcel: with Giza's smooth, straight legs this is
    // what makes the ESCs (not the motors) the limit, as on the old route
    payload: 2.0,
    route: ROUTE_GIZA,
    // (the late-afternoon light, the hottest hour, is the Giza map's own theme)
    rivals: [],
    quiz: [],
    defaultStrategy: "Optimized",
    // Relay: this drone has just flown 15 minutes of cruise at 43 °C. The
    // game simulates that leg for its starting state. Then, 10 s after
    // you lift off, both cooling fans fail for good (Victoria's FT-03,
    // "Loss of cooling", made permanent).
    // Measured with the keyboard pilot (test/playability.test.js, corners 8;
    // 20 seeds, the test's three among them): a quick pilot lands in
    // 2:19-2:26 with every star, the ESCs peaking at 80.9-81.8 °C (81.2-81.7
    // on the test's seeds) and the motors at most 75.5 °C; a sloppy pilot
    // takes 2:28-2:52, peaks at 82.5-85 °C and loses a star in 18 of 20
    // runs (overheats in 2; the old Mesa route: 1 in 10 kept every star);
    // hovering after the fans die cooks the ESCs in about 3:27; a minute's
    // wait on the pad (fans still working) cools them by 2-4 °C but
    // costs the time star. (A longer prewarm does not heat the ESCs much
    // more; it runs the battery down to the 20 % reserve.)
    prewarm: { seconds: 900, strategy: "Optimized", speed: 0.8 },
    fanFailAfter: 10,
    timeLimit: 600,
    par: 180,
    brief: [
      "You take over at a relay pad by the Sphinx. This drone has just flown 15 minutes across the desert at 43 °C, so its electronics start hot.",
      "Fly past the Sphinx's face, through the gold ankh between the pyramids, through the temple, through Ra's sun disk and down the village lane to the hospital on the Nile.",
      "Something is wrong with the cooling fans. When they fail, the ESCs can only shed heat by natural convection. Fast, level flight needs the least power; hovering and climbing heat the ESCs fastest.",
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

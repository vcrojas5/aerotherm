# AeroTherm flight game

A 3D engineering game built on Victoria's thermodynamic drone model. It is
page **05 / FLIGHT GAME** in the Streamlit app (`aerotherm.py`); the rest of
the website is unchanged. The game is one self-contained file,
`dist/aerotherm-game.html`, which also opens directly in a browser and works
offline.

## What's in it

**Flow:** Start → build the drone in a 3D hangar → paint it → the delivery map → fly.

- **Start screen:** the project title and one button, Start, which always opens the hangar (a returning player can skip to the deliveries from there). Corner icons for badges, settings (sound, controls) and full screen.
- **3D hangar:** drag real parts (modelled to `parameters.py`) onto the frame, motors first. Spots glow while you hold a part. Wrong spots explain why, for example a prop on a motor that spins the other way. The side panel gives each part's job and heat at hover, from the model. You finish by painting the drone.
- **Delivery map:** 6 deliveries on one drawn map. You travel it in order: each delivery unlocks once the one before it is delivered, and the route lights up as you go. Settings has an "Unlock every delivery" switch for presenting or grading. Pick a pin for a one-card brief (goal, heat, load, the three star goals) and fly. Free flight lab and Flight school are tiles under the map.

**Flight screen:** the job and timer, the objective and radar, and one status bar:
- the part closest to its limit, with an overheat countdown when near;
- fans Off / Auto / Max (keys 1–3, or click them), and the cooling charge left on a level that has one;
- battery, speed and height.

Every flight starts in the Engineer view: every instrument, the thermal gauge, the live chart and the readouts. **I** switches to the simple view for the current flight. Near a limit the HUD says what to do (see "Fans, cooling charge and cut-outs" below).

**Missions**, six, one compact city each (Victoria's flight tests are FT-xx on the website's Flight Test page):

| # | Mission | Map | What makes it hard |
|---|---|---|---|
| 1 | First Delivery (FT-01) | New York | Learn to fly (optional tutorial): medicine from the Statue of Liberty to a hospital roof, five quiz gates through Midtown; 25 °C |
| 2 | Cool on a Budget (FT-02) | San Francisco | A relay drone with hot ESCs (13 minutes already flown with the fans off) at 35 °C, and a 25 mWh cooling charge for its fans; three quiz gates about the fans |
| 3 | Dinner Rush (FT-04) | Los Angeles | Four orders, restaurant to roof (one to the AME 310 class at USC): each pickup and drop changes the mass; a relay start, so the battery reserve is the limit |
| 4 | Street Race | Paris | Against Blaze, Frost, Volt and Drift at 42 °C; boost (B) from 16 to 24 m/s, drag power grows ~v³ and cooks the motors |
| 5 | Fan Failure (FT-03) | Giza Plateau | A relay drone that hovered 12 minutes at 43 °C; its fans die 10 s after lift-off |
| 6 | Atlantis Rescue | Atlantis | The water level: refit the drone (sealed, no fans), hop off the island in 41.9 °C air, drop into the sea, swim three quiz gates, through the cave's squeeze up into a dry air pocket, land by the stranded diver to hand over the rescue pod, back into the pool, out by the sea door, breach and land on the boat (see "The water level" below) |

Earlier missions were cut so every level that stays is dense and worth flying; their quiz questions moved to the missions above, so all ten are still in the game. The features only they used (cruise autopilot, the timed delivery shift with combo tips, the heat-sink picker) were removed with them.

**Maps:** each level is one compact city with its landmarks (`src/locations/<city>.js`, settings in `src/sim/maps.js`, the street grid by `buildWorld` in `src/sim/world.js`). Buildings beside a route are taller than its gates, so you fly down streets and between buildings; `test/maps.test.js` and the `test/location-*.test.js` files check every route against the solids. Atlantis is the one map with a sea: an island, drowned ruins on the seabed and a cave (`src/locations/atlantis*.js`).

Also included:
- **Badges:** 22.
- **Paint:** 6 skins that badges unlock.
- **Leaderboards.**
- **Engineering score:** the website's formula.
- **Telemetry (T) and energy balance (H).**
- **CSV export** of every flight.

## The water level (Atlantis Rescue)

The level flies the refitted drone (`src/sim/hybridDrone.js`) through the hybrid model in whatever medium it is in: air, the surface (floating, props clear) or water. Every screen reads that model:

- **The map** (`src/locations/atlantis.js`): Plato's island, its acropolis 9 m up (the take-off pad, columns), the drowned rings of land and water round it, the drowned city 40 m down under its north cliff, Poseidon's trident (the second quiz gate between its prongs), and a cave through a squeeze into an air pocket: a dry chamber at sea level in a sea stack, where the diver waits. In the pocket the drone flies in air again: the thermal model takes the cave's air (the sea's 33 °C, saturated: `caveAir`, no evaporative cooling) instead of the open air's 41.9 °C. The air and sea values are the level's reference warm sea (Persian Gulf summer values, docs/aquatic_model.md §2).
- **Playback speed, chosen by the player** (`src/sim/warp.js`): the swim is honest (thrust along the rotor axis, the motors' 30 A, and a prop moving through water gives less than one standing still, W19), so the dive plays at real speed and a box under the radar offers 1×, 2×, 5× and 10× (Z steps through them): time compression, as submarine sims do, the player still flying. Over 1× the box turns amber and warns "5× faster than real. The clock runs 5× too. True top speed 0.89 m/s." (1.76 m/s through the gearbox). After the first quiz gate a card explains why water is slow (`slowWaterCard`: on her props the drag at the 0.89 m/s top is all 40 N the props give there, against 166 N at rest) and points at the buttons. The yaw stick is a turn rate, so at N× it is divided by N (`fastStick`) and a turn looks as at real time. The chosen speed applies only under water (`speedAllowed`): the air, the plunge, the air pocket, the breach and the landing are always real time. Only the playback changes: the physics steps, the clock and the results are sim time.

- **Refit (before the flight):** strip what can't get wet, fit the dry box, potted motors, ballast tank and rescue pod (`src/ui/refit3d.js`, numbers from `src/sim/refit.js`). Before the build, **choose your drone** (`src/ui/droneSelect.js`, a character select: arrows and Enter): each card turns the drone in 3D and shows the model's numbers as bars (top swim speed; the battery and a motor's heat at the same 0.8 m/s swim; motors to 80 °C hovering in the hot air; mass), one gain and one cost, and why water changes the job (the sea takes about 4× the heat off a motor through its potting, yet a swim costs nearly twice a hover's current). The build then fits that drone. The drives (the professor's ask, 12/3): her props straight on the motors (the Loon Copter's way: 0.89 m/s top, 24.7 A and 475 W at a 0.8 m/s swim) or a **two-speed gearbox** (TJ-FlyingFish's: a 5:1 water gear, +340 g; 1.76 m/s top, 7.3 A and 179 W at 0.8 m/s), which then fits a gearbox unit under each prop; its units swivel about the arms to steer under water; or **eight rotors** (the Rutgers Naviator's X8: a second potted motor and prop under each arm, upside down and spinning the other way, +1.02 kg; 0.97 m/s top, 20.9 A a motor but 661 W at 0.8 m/s; hovering in the hot air its motors settle at 79.7 °C, under the line), which then fits a lower rotor under each arm. Each card links its paper. A locked fourth tile is a real drone that can't do this level: Imperial's AquaMAV plunge-dives with folded wings but can't swim (drag stops its 201 g within about 1 m, [A5]). Each drive has its own par (5:40 / 3:50 / 5:20; the gearbox's par moves with its ratio: 4:10 at 3:1, 3:50 at 5:1, 3:40 at 8:1, each measured from the autopilot's flights) and limit. The results compare all three drives with a thick-billed murre (swim speed, dive depth, mass; `birdCompare`), and a card shows the drones that copy diving birds (AquaMAV, MIT's robo-puffin, the gannet's dive). **Set up the drone** (`src/ui/droneSetup.js`, after the pick, with a clear *Back to drone type selection* button): the gearbox's water ratio (3:1, 5:1 or 8:1), the motor potting (filled or unfilled epoxy), the hull (acrylic or aluminium) and IP68 fans, each choice with its trade-off in one line. Every bar and number is the model's for that exact setup (`diveSetupSheet` in `src/sim/refit.js`): flat out under water the top speed, the prop's advance ratio and efficiency, motor rpm, phase current against the 30 A limit, PWM duty (8:1 is voltage-bound), the pack current and how fast the 45 °C battery warms, the motors' and ESCs' steady temperatures in the sea; hovering in the 42 °C air, the time for a motor to reach 80 °C. `test/setupParity.test.js` checks all 40 setups against the Python model (`test/make_setup_reference.py`). A test flight there flies the whole level with that setup and says what happened (delivered, a part cut out at its 80 °C limit, or the battery ran out). Filled potting and the acrylic hull are the standard kit. The Sealed motors step gives the potting's water-side trade-off in one line: flat out (30 A) in the 33 °C sea a motor settles at 57.9 °C with filled potting, 172.5 °C with unfilled epoxy (`steadyWater`). Once sealed, a test flight flies the whole level with the autopilot and this kit (`src/sim/trial.js`): temperatures with the time under water shaded, pass or fail, the peaks and the depth.
- **One flow for both water levels** (`src/ui/screens.js`: `droneSelect`, `droneSetup`, `refit`): Atlantis Rescue and the Murre Sprint share the same drone select, the same setup screen and the same build. Both show the same four drones: her props straight on, the two-speed gearbox, eight rotors, and **water props** (her motors on 6, 8, 10 or 12 in props, direct or through the 3/5/8:1 gear; W21). At Atlantis the water-prop card is locked ("Can't fly here"): at the same rpm thrust goes as D⁴, so a 6 in prop lifts about 1/39 of her 15 in one, and the rescue starts and ends in the air. The race's cards show each drone's 50 m flat out against the murre's 31.25 s (59.94 / 30.63 / 53.80 / 25.20 s), its battery energy, prop efficiency and mass, and the murre itself (drawn, not a penguin; Lovvorn et al. 2004 for its 1.6 m/s). The setup screen adds the bird (cruise 1.6 m/s or sprint 2.18 m/s) and the pace in the race, and its verdict is the race's own outcome from a standing start. The build has a **Skip build** button at the top: the same drone, sealed as the steps would have it, straight to the flight or the race. In the race build the water props go on the potted motors and her 15 in props stay on the tray; it ends in "Race the murre". The eight rotors race too (8.10 kg, 6 N heavy even with the tank blown: they hold depth on thrust, 0.97 m/s, 53.80 s).
- **Telemetry (T):** in the water, phase current (of 30 A), PWM duty, prop rpm, thrust and torque per motor, the cavitation number; heat paths to the sea, through the potting, the battery's via the hull; the sea-side convection: the correlation that won for the motor (rotating can, Becker; crossflow, Churchill–Bernstein; or natural, Churchill–Chu) and the sinks (laminar flat plate or Bar-Cohen–Rohsenow natural), each with its Re (or Ra) and Pr. Floating: motors stopped in the air, sinks in the sea. In the air: throttle and momentum theory as on every level, natural-convection sinks (the sealed drone has no fans), and while a film is drying its mass, latent heat, evaporation rate and the wet-bulb. The panel follows the medium of the rates it shows, so the words always match the numbers (`src/sim/diveTelemetry.js`).
- **Energy balance (H):** the same table, with notes for each medium; a fanless drone in the air says "natural convection only", and a wet one gives the latent heat.
- **Engineering score:** the website's formula gives cooling points for fan energy saved; a drone with no fans saved nothing, so its cooling is "not scored" and the score is the share of the 80 points that apply (thermal 50 + reserve 30), out of 100. The IP68-fans kit keeps the fans' rule. No Fan-Free badge without fans.
- **Results:** a dive summary (deepest, time under water, entries and exits, the pod hand-over's net force before → after, peak thrust per motor and peak phase current), and the temperature chart shaded by medium, with dive, pod and breach markers, the sea's temperature dashed and the heat-sink trace.
- **Cut-outs explained:** a motor cut-out under water gives the phase current, the heat made and taken by the sea (h), through which potting, and "ease off"; an ESC cut-out in the air on the sealed drone says there are no fans and how much faster the sea cools the fins: dive to cool.
- **CSV export:** the website's columns, then `medium, depth_m, sea_temp_C, thrust_N, phase_current_A, rpm, film_g, tank_ml, net_buoyancy_N, latent_W`. In the water and floating, throttle is blank (her throttle table only describes air) and `ambient_C` is the sea's temperature; `fan_speed` is blank on a drone with no fans.
- **Leaderboard:** a saved score keeps the kit (`kit`), shown in place of the fan setting; a fanless drone is saved with the cooling strategy "Passive". The website's class board (`aerotherm.py`) does not keep the kit yet.

## Fans, cooling charge and cut-outs

Each fan draws about 0.47 W at full speed against about 500 W to fly, so the fans can't honestly drain the flight battery. The fan "resource" is a mission setting instead:

- **Cooling charge** (`coolingCharge`, Wh): the fan energy budget for the flight, the project's research question ("least cooling energy, electronics safe") as a resource. The fans draw it down by exactly the cooling energy the model already integrates (`y[6]`). At zero they stop for the rest of the flight through the same fan-health input a fan failure uses (`env.fanHealth = 0`), so the physics is unchanged: an empty charge is exactly "fans off". The HUD shows a bar and "mWh left" next to the fan control in both views; when it runs out a "Cooling charge empty" banner flashes for 3 s, then shrinks into the meter, and the fan buttons grey out.
- **Warnings that ask for action.** When the closest part is within 8 °C of its limit (where the heat beep starts) one short prompt above the status bar says what to do: "ESCs hot: turn the fans up (2 Auto, 3 Max)" when the fans are off, "Fly fast and level" when they can't help any more, "Motors hot: stop climbing / stop boosting / don't hover" (fans don't cool motors). With the fans on it only shows when the forecast says the part reaches its limit within 4 minutes at this power, or under 4 °C of margin, so steady flight is not nagged. On Max with under 35 % of a charge left it says "Charge low: switch to Auto".
- **Cut-outs instead of a quiet fail.** Crossing a limit trips the real protection: an ESC or motor thermal cut-out stops the motors; a battery over-temperature, or the 20 % reserve, makes the battery management cut the power (fans and nav lights too). The drone then falls under gravity and the same drag as in flight (assumptions F1 and F4), tumbling, until it hits whatever is below; the thermal state is left as it was at the cut-out. On screen: a red flash, an alarm, camera shake and the reason ("ESC thermal cut-out, 85 °C: the motors stopped"), smoke, and the impact; a battery cut instead dims the screen and the HUD panels flicker out. The results follow about 3 s after the impact. Rivals cut out and fall the same way.

**Cool on a Budget** is tuned around this (`test/playability.test.js`, quick and sloppy keyboard pilots, three seeds each): fans off the whole way cut out at about 2:15; Max empties the 25 mWh in 48 s and cuts out at about 3:05; Auto (at most half fan speed, so at most 1/8 of Max's power) lands at about 3:50 with about 15 mWh left, ESC peak about 78 °C; a pilot who flies with the fans off and switches to Auto at the heat beep also earns every star, while switching to Max at the beep runs the charge out and cuts out. Sloppy flying on Auto lands but runs the ESCs hotter and loses the 6 °C star. The motors stay at least 8 °C under their limit for a quick pilot, so the fans are the whole story. Street Race and Pyramid Run were measured and left alone: their ESCs peak 16–26 °C under the limit even with the fans off (the motors, which fans don't cool, are what limits them), so a charge there would be decoration.

## Fan Failure (relay scenario)

Without fans the ESC heats with a time constant of about 12 minutes, so a fan failure on a cold drone only matters on very long flights. The mission is therefore a relay. You take over a drone that has already flown 15 minutes of cruise at 43 °C, with working fans. 10 s after you lift off, both fans fail for good. You get an alarm banner (it shrinks into a red "Fans failed" tag on the fan control after 3 s), smoke and sparks from the fans, and the fan control greys out.

- **Nothing is invented.** The hand-over state is computed by flying that earlier leg in the model, and it is shown in the briefing. The energy balance still closes to 10⁻⁶ of the energy used.
- **Waiting is a real option.** A drone that has flown keeps cooling on the pad and the mission clock runs. Each minute on the pad buys about 1.5 °C of ESC margin and costs the time star.
- **Tuned by play-testing** (`test/playability.test.js`): good keyboard flying earns all three stars (about 2 min 20 s, ESC peak about 82.5 °C); sloppy flying runs the ESCs to within 1.5 °C of the limit and loses a star; hovering without fans overheats them; a minute's wait on the pad cools them. The motor is never the binding part.
- **Scoring.** The website's engineering score grades the whole flight, earlier leg included. There are no "cooling saved" game points once the fans have failed.

## Design Lab

Test Lab flights can use any heat-sink design the website's Flight Test page offers: fin count 4–12 (step 2), fin height 5–25 mm (step 5) and thermal pad 0.3–1.2 mm. Missions always fly the validated baseline (8 fins × 15 mm, 0.6 mm pad), so this is a comparison tool, not an upgrade.

- **The laminar check.** The heat-sink model uses a laminar channel correlation, and `model.py` refuses a channel Reynolds number of 2300 or more. Re depends only on fan speed and geometry, so a design is checked at full fan speed. 9 of the 25 slider designs fail (every 5 mm design, 4 fins below 25 mm, and 6 fins × 10 mm); the briefing explains why and won't start them.
- **Heat-sink mass counts.** A bigger sink adds take-off mass (about +80 g for 12 × 25 mm). That warms the motors slightly, a real trade-off the run comparison shows. Python's `aircraft_mass()` does the same when given the heat sink.
- **Parity.** `test/parity.test.js` checks all 25 designs against Python (validity, Re, the full heat-sink result, geometry, mass, hover throttle) and re-flies 5 website flight tests with design overrides: same temperatures to 0.01 °C and the same scores.

## Look, sound and game feel

**The drone** (`src/render/droneParts.js`, shared by flight and the hangar) is built to the real 650-class layout (Holybro X650 uses the same MN4014 motors and 15-inch props). It has carbon plates and 20 mm arm tubes, splayed landing gear on skids, turned aluminium motor bells, and props with the twist of a 5-inch pitch, handed for each spin direction. Spinning props show a subtle blur disc in place of the blades. Nav lights are small LEDs. The see-through view (X) is opt-in; the start screen shows the solid drone.

The scenery is render-only and never touches the physics or collisions. Props stay out of building footprints, landing pads and flight corridors. Every repeated prop is one instanced mesh, so a whole map draws in 75 to 150 calls.

**Cities**
- A road network laid between the buildings, with traffic (headlights at night).
- Street lights, parks with trees, paved plazas.
- Rooftop AC units, water tanks, and antennas with blinking aviation lights.
- Glass towers downtown, reflecting the sky through an environment map.

**Skies and maps**
- Sky: sun or moon, drifting clouds, and stars at night.
- Harbor: animated water, piers with container stacks, gantry cranes, and a lighthouse sweeping its beam.
- Mesa: cacti, boulders, and wind turbines on the mesas.
- Delivery drones crossing high above every map.

**Game elements**
- **Gates:** the next gate spins a dashed inner ring and streams air through itself in the travel direction, and passing it sets off a burst.
- **Guide chevrons:** they lead to the objective, and on quiz gates they vanish in the last 150 m so they can't give the answer away.
- **Landing assist:** a ground marker and drop line, green when you are over the pad, plus chasing lights around every pad.
- **Heat vignette:** it grows as the hottest part nears its limit and pulses under 3 °C of margin.
- **Radar and popups:** a heading-up radar (R), speed streaks, and score popups.
- **Races:** a 3-2-1-GO countdown (everyone is held until GO), a live position badge, and split times against the rivals at every gate.
- **Drones:** aircraft-style nav lights (red left, green right, white strobes).
- **Menu:** an attract mode that cycles the maps with the drone hovering for real.

**Graphics:** one setup for every computer: real shadows, up to 1.5× the screen's pixel ratio, and no bloom. There used to be a High / Low setting; a side-by-side render of the same frame showed High's bloom washing the daytime sky to white, so it was removed.

**X-ray (X, or the eye button by the timer):** the camera moves in close and the world dims around the drone. The shell becomes outlined glass (a Fresnel rim) and the parcel an outline. The battery, ESCs and motors glow on the same colour scale as the thermal gauge, each with a halo that grows as it nears its own limit. Rotor downwash (momentum theory, contracting to r/√2) and the fan air through the fins are drawn as glowing streams. Callouts give each part's live temperature against its limit and turn red within 8 °C.

**Sound** (procedural WebAudio, M to mute)
- The motor hum's pitch is the simulated blade-pass frequency (rpm / 60 × 2), with brightness and level following the throttle.
- There is propeller wash, wind that rises with speed, and the fans whine at their simulated speed.
- Cues mark gates, quiz answers, pickups, warnings, the countdown, a fan failure, an empty cooling charge, a cut-out (an alarm; a battery cut powers down instead) and the impact.
- **The mix is measured** (`test-browser/audio.test.js` renders the real audio graph offline). The continuous sounds dip 6 dB while a cue plays (ducking). Every cue peaks at least 8 dB above a full-throttle motor, and the worst case (every cue at once at full throttle) peaks below −1 dBFS. Before this check, warnings sat about 11 dB under the motor. The same test confirms the hum's pitch is the blade-pass frequency (within 3 % at three rotor speeds) and that every cue's envelope ramps in and out with no one-sample steps. That check found, and the fix removed, a click on the quiz chime: a new gain node starts at 1, so a note could sound for one frame before its envelope began.

Performance, measured in the browser:
- 0.7–1.2 ms per frame for simulation, scene update and draw submission on every level (headless Chrome, 1440×900; the budget at 60 fps is 16.7 ms). Collisions use a spatial grid, so the 600–1,800 buildings of a map cost almost nothing per step.
- Real frame rate (`npm run perf`, a visible Chrome window, Retina-class screen, the computer pilot flying): 120 fps on all seven levels, which is the display's refresh cap (75–150 draw calls, 230k–630k triangles). 95th-percentile frame time 9 ms, and no frame slower than 1/30 s. Measured on an Apple M4 Pro; slower machines were not tested.
- GPU memory flat across repeated level loads (a browser test checks it).

## What the class asked for, and where it is

**From the professor** (meeting of 1 December):

| Ask | In the game |
|---|---|
| Missions and challenges with objectives; the user changes the numbers and watches the result | 6 deliveries, each with 3 star goals; the fan setting in every flight; Test Lab |
| Explain what happens when you change something | Test Lab forecast (5 min of hover, from the model); lab-panel explanations in flight; one-line action prompts as parts heat up |
| See the flight: take off, fly, land | Every level: take-off pad, flight, rooftop or pad landing |
| Graphs drawn over time | Live temperature, power and battery charts (Engineer view); results charts |
| Make the drone transparent to see the components | X-ray (X): glass shell, parts coloured by temperature, live callouts |
| Scoring, achievements, a prize, a leaderboard | Stars, the website's engineering score, 22 badges, paint unlocks, a class leaderboard shared through the website |
| Two or three drones competing | Four rival drones in Street Race (Blaze, Frost, Volt, Drift); four drones against a seabird in Murre Sprint |
| Bernoulli, with examples | Flight school lesson "Bernoulli and the rotor" (garden hose, pressure jump at the disc, the "longer path" myth); quiz gates |
| Sections: Learn, Build (puzzle), Test (run and compare), Challenge | The Learn / Build / Test / Challenge tabs; the 3D drag-and-drop hangar; Test Lab with run comparison; the delivery map |
| Keep everything already built | The website's pages 01–04 are unchanged; the game is page 05 |

**From the professor** (conversation of 2 December; the spec's answers are in `docs/aquatic_model.md` §0):

| Ask | In the game |
|---|---|
| A drone that flies, goes under water and flies out | Atlantis Rescue: take-off from the island, dive, swim, breach, land on the boat; the hybrid air / water / air model (`src/physics/aquatic.js`, `src/sim/hybridDrone.js`) |
| Under water it relies on buoyancy, not lift | The ballast tank (B floods or blows it): net buoyancy in the HUD, the telemetry and the CSV; the pod hand-over makes the drone 0.43 kg heavy in water |
| Diving birds, origami or folding wings | Partly: the water entry (come down under 2 m/s; a faster one is a slam, its g shown, and counts as a knock). A diving bird is in the game as the Murre Sprint's baseline (a thick-billed murre, spec §5.8). Folding arms are only in the spec (§8 R7) |
| Motors insulated from the water | The refit's Sealed motors step (potting resistance; flat out in the sea a filled-potting motor settles at 57.9 °C, unfilled epoxy 172.5 °C); the telemetry's "through the potting" row |
| Propellers that work in both media | The same props in air and water ("Why not water propellers?" on the Sealed motors step); the quiz gates on rpm and current in water |
| It comes out wet | The wet-exit film and its evaporation (W16): latent heat, film mass and wet-bulb in the telemetry and the energy balance after a breach; `latent_W` and `film_g` in the CSV |
| Navy missions, lost cave divers | The level's job: find a lost diver in a sea cave, hand over the rescue pod, lead the diver out |
| "The game can project the best way to create the drone and simulate it" | The refit workshop (what comes off, what goes on, with the model's numbers) and its test flight: the autopilot flies the level with the kit before you do, pass or fail |

**From the professor** (the Atlantis demo of 3 December; the spec's answers are in `docs/aquatic_model.md` §0):

| Ask | In the game |
|---|---|
| Keep the air props (29× slower) or fit a water drive: "do both and have the user choose" | Choose your drone, before the Atlantis build: her props straight on the motors (the Loon Copter's way), a two-speed gearbox (TJ-FlyingFish's) or eight rotors (the Rutgers Naviator's). Each has its own build step, 3D model, top speed, par time and limit, all from the model. Then set it up: the gearbox ratio, the potting, the hull and the fans, with each trade-off in the model's numbers and a test flight |
| Different types of underwater drones, the ones already built | Each card is a published vehicle and links its paper. A fourth, locked card is Imperial's AquaMAV: it folds its wings to dive but cannot swim, so it cannot fly this level |
| Going under, it should fold, like a bird | Partly: her quadcopter does not morph, because no published multirotor does. Its gearbox units swivel to steer under water, and a card shows the drones that copy diving birds |
| Two or three drones compete, a diving bird as the baseline: which gets closest? | Murre Sprint: her props, the gearbox, eight rotors and water props against a thick-billed murre over 50 m, with the power each one burns, picked and set up on the same screens as Atlantis. The Atlantis results compare its three drives with the murre |
| Go faster, with time going faster too | Atlantis and Murre Sprint play back 6× faster on a key, with the real speed still shown |
| Heat transfer in air against water, the waterproofing's thermal resistance | The Sealed motors step (the potting in series), the drone cards (heat at the same swim), the telemetry's "through the potting" row |
| Saving energy, endurance, the battery | Dinner Rush (the battery reserve), the Murre Sprint's 25 kJ star and power ledger. Recharging under water is not in the game |
| Removing and refitting parts on the real drone (push-out, collect, reinstall) | Not in the game: the refit is a workshop step before the flight. She left open whether it is needed |

**From the project website** (Victoria's Flight Test and Design trials pages):

| Website | In the game |
|---|---|
| FT-01 Nominal conditions | First Delivery (tagged FT-01) |
| FT-02 Into the heat (fans off, step in) | Cool on a Budget (tagged FT-02): a hot hand-over with the fans off, a limited cooling charge |
| FT-03 Loss of cooling | Fan Failure (tagged FT-03): the fans die in flight |
| FT-04 Endurance limit | Dinner Rush (tagged FT-04): the drone starts 12 minutes into its shift with 53 % charge, the 20 % reserve cuts the power, and the third star is landing with 25 % or more |
| FT-05 Every gram counts | Partly: Test Lab designs any heat sink the site allows (with its mass); the 95 g target is not a goal in the game yet |
| Design trials | Test Lab (tagged Design trials): the same inputs and ranges, a 3D heat sink and the forecast |
| Engineering score | The same formula on every results screen (parity-tested against the website) |
| Research questions, cooling strategies | The four fan settings (the website's Passive, Optimized, Continuous, Adaptive) and the cooling charge |

## Physics: what comes from where

| Part | Source | How it's checked |
|---|---|---|
| Thermal model (battery, ESC, motor, heat sink; fans; steady-flow air; battery energy) | Direct port of `model.py` / `parameters.py` | `test/parity.test.js` runs both on 160 states and 12 full flights. Worst temperature difference: 0.00005 °C. |
| Engineering score | Port of `live_engine.FlightTest.evaluate()` | `test/grade.test.js` re-flies 6 website flight tests in JS and gets the same scores, including Python's round-half-to-even. |
| Flight dynamics (stick inputs to thrust, drag, tilt limit) | New; assumptions F1–F6 and F3b in `src/physics/flight.js` | `test/flight.test.js` |
| Climb and forward-flight power (rotor momentum theory, Glauert) | New; assumption F7, citing S16 | `test/flight.test.js`, `test/game.test.js` |
| Quiz, lesson and explanation numbers | Computed at run time from the same functions | `test/game.test.js`, `test/features.test.js` check every claim. |
| Air / water / air thermal model (seawater, thrust-driven water propulsion, potted motors, sealed hull, wet-exit evaporation, buoyancy) | Port of `aerotherm_model/aquatic.py`, spec `docs/aquatic_model.md`; assumptions W1–W20 below. The air legs call `thermal.js` unchanged | `test/aquatic.test.js`: properties, coefficients and `ratesHybrid` key by key within 1e-9 of the Python, and 13 full runs (air, dive, float, wet exit, cave pocket, pump, motors stopped) within 0.02 °C every second (worst 0.003 °C). `test/diveParity.test.js`: the level's own recorded dives, all four kits and the geared drive, against `simulate_hybrid`: worst 3×10⁻⁶ °C. |

**Water assumptions** (full text, justification and expected error in `docs/aquatic_model.md` §9; F1–F8 below still hold in the air):

| # | Assumption | In the code |
|---|---|---|
| W1 | Her air model unchanged in every air leg; the refit only adds a potting resistance, the hull path, no fans, and the wet film | `ratesAir` → `thermal.rates` |
| W2 | Seawater properties: Sharqawy et al. (2010), S = 40 g/kg | `seawater()` |
| W3 | Sea at 33 °C, uniform with depth; a cave's air pocket at the sea's temperature, saturated | `makeSea()`, `caveAir()` |
| W4 | Prop C_T, C_Q as in air (Reynolds similarity), uncertainty k_CT 0.73–1 | `propellerOperatingPoint`, `circuit.ct_factor` |
| W5 | Water losses from the motor circuit, calibrated to her heats at hover (k_cal 1.643, R_esc 39.7 mΩ) | `continuityCalibration` |
| W6 | Motor h in water = max(rotation, crossflow, natural at the can) | `motorConvectionWater` |
| W7 | Sensored/FOC ESC: torque control down to ~50 rpm | (operating range) |
| W8 | Within one prop radius of the surface, water thrust is not modelled (scripted transition) | `inVentilationZone` |
| W9 | Underwater point-mass dynamics: buoyancy, weight, thrust, quadratic drag, added mass | `netBuoyancy`, `dragForce`, `addedMass` |
| W10 | C_dA 0.05 m² forward (her F4), 0.10 m² vertical | `dragForce`, `terminalSpeed` |
| W11 | Added mass 0.5 ρV ≈ 3.5 kg | `addedMass` |
| W12 | Potting: one 0.5 mm layer over the stator | `sealResistance` |
| W13 | ESC loss in water ∝ I² | `propellerOperatingPoint` |
| W14 | Air properties at her 25 °C values, even in the water level's 41.9 °C air | (her parameters) |
| W15 | No sun, no avionics load | (her scope) |
| W16 | Wet exit: 0.1 mm film on motors and sinks, evaporating until dry | `applyTransition`, `evaporationFlux` |
| W17 | Ballast pump: 6 W from the battery while it runs, rejected straight to the sea | `ratesHybrid` (`pump`), `hybridDrone.js` `pumpOn` |
| W18 | Potting heat capacity: 10 g of epoxy at 1100 J/(kg K) = 11 J/K in each motor node | `pottingCapacitance`, `cfg.caps` |
| W19 | Propeller advance ratio in water: C_T = C_T0 (1 − J/J0), C_Q = C_Q0 (1 − 0.55 J/J0), J0 = 0.40 (UIUC data for P/D 0.36 props, scaled to the 15×5); the inflow is the swim speed along the thrust | `propellerOperatingPoint`, `maxWaterThrust`, `swim.js` `tmaxAt` |
| W20 | The geared drive (R5b, TJ-FlyingFish): 5:1 water gear at 78.7 %, the direct air path at 94.9 %, 45 g gearbox + 40 g servo per motor; the gear loss leaves at the gearbox | `withDrive`, `gearedAirThrottle`, `refitMass` |
| W22 | The Naviator layout (R9, Rutgers): eight of her branches, a coaxial pair on each arm; each rotor needs (κ_int − 1) = 28.18 % more of its ideal induced power (air: as electrical power; water: as torque); hover per motor under her table: the 0.50 point (F3) | `naviatorParams`, `branchParams`, `coaxAirExtra`, `propellerOperatingPoint` (`kappa_int`), `flight.js` `maxThrustPerMotor` (`coax_kappa`) |

**Flight assumptions** (full text in `src/physics/flight.js`; they hold in every air leg, the water level's included):

| # | Assumption |
|---|---|
| F1 | Point-mass rigid body: m a = T + D + m g |
| F2 | Thrust per motor from the published static thrust curve (S1) |
| F3 | The thermal model only sees throttle inside the data (0.50–1.00); below it, the 0.50 point (slightly conservative) |
| F3b | Flight dynamics only: thrust extended linearly down to a 0.30 idle, so the drone can brake and descend |
| F4 | Drag ½ ρ C_dA \|v\| v, C_dA = 0.05 m² (estimate) |
| F5 | Tilt limited to 35° |
| F6 | Velocity autopilot, first order, 0.6 s |
| F7 | Climb and forward-flight power from Glauert's momentum theory (S16); no credit descending |
| F8 | Wind: the air acts on the air-relative velocity; the stick flies like ArduPilot's PosHold |

**Swim assumptions** (game assumptions of the water level, not in the spec; full text in `src/physics/swim.js`):

| # | Assumption |
|---|---|
| SW1 | The same velocity autopilot as F6 under water (first order, 0.6 s) |
| SW2 | Thrust only along the rotor axis, either way (reversible props, 3D-mode ESCs); quadratic drag in body axes, C_dA 0.10 m² along the axis, 0.05 m² across it: 0.89 m/s flat out on her props, 1.76 m/s geared (W19) |
| SW3 | Geometry from the gear bottom: wetted parts span 0.24 m, prop discs 0.31 m up |
| SW4 | The ballast pump moves 20 ml/s, only with its inlet under water (estimate) |
| SW5 | The attitude follows the force at up to 45°/s (first order 0.15 s); it swims nose first, reverses thrust only to brake or sink (judged against the commanded horizontal motion, so a slow swim cannot chatter) |
| SW6 | Near the surface it stays level and dives to get under before it pitches over; the breach is straight up |
| SW7 | Hydrostatic moment: the drone is top-heavy (centre of mass 1.6–2.2 cm above the centre of buoyancy); the trim comes off the 30 A limit |

One flight-only assumption is worth knowing (F3b). Below the lowest motor test point (50 % throttle), the flight dynamics may reduce thrust along a straight-line extension of the published curve down to 30 % throttle, so the drone can brake and descend like a real multirotor. Without it, releasing climb at 2 kg left the drone rising about 7 m. The thermal model never sees this: those moments are computed at the 50 % data point, which slightly over-predicts heat.

Rules the game never breaks:

- Throttle stays inside the published motor data (0.50–1.00) with no extrapolation, the same rule `model.py` uses.
- Game rewards never change the physics. Missions only set inputs the model already has: air temperature, payload, cooling strategy, fan health (a fan failure, or an empty cooling charge).
- No component upgrades.

Notes on the newer features:

- **Payload changes (food delivery, Test Lab).** Mass enters the model only through the thrust needed, so a pickup is a step change in throttle, power and heat.
- **Lightest payload.** The model can't fly a payload under 1.4 kg: at 50 % throttle (the lowest test point) the motors already lift more than the drone weighs. The delivery pod is 1.6 kg so the drone can still descend.
- **Air temperature changes (Test Lab).** Every heat-loss term uses the current air temperature. The energy balance keeps the start temperature as its reference, so it still closes. The tests check this to better than 10⁻⁹ of the energy used.

Things the model taught us (all tested):

- **Fan speed barely matters past "on".** In laminar, fully developed flow (Shah–London) the heat-transfer coefficient h is the same at any fan speed. Fans help only because more air warms less. A heat sink at 60 °C sheds 2.1 W with the fans off, 3.7 W at 10 % speed, 4.8 W at 50 % and 5.0 W at 100 %.
- **Hovering is the hottest way to fly.** Level cruise near 12 m/s needs about 68 % of hover power.
- **The heaviest load overheats in a hover on a hot day.** At 40 °C, a 4.0 kg load hovering in place reaches the motor's 80 °C limit in 2 min 12 s.

## Commands

```bash
npm install            # once
npm test               # 458 tests: parity with model.py, live_engine.py and aquatic.py, flight, maps, missions, delivery, lessons, hangar, badges, Design Lab, cooling charge and cut-outs, gamepad, keyboard playability, the water level
npm run build          # writes dist/aerotherm-game.html
npm run test:browser   # 52 tests in real Chrome (needs the build; 2 run only against the website); see below
npm run perf           # real frame rate in a visible Chrome window
```

**Browser tests** (`test-browser/`) drive the installed Google Chrome with `puppeteer-core`, so nothing is downloaded. Set `CHROME_PATH` if Chrome is somewhere unusual; without Chrome the tests are skipped. They cover:
- the page loads with WebGL2 and no console errors, and every menu screen and lesson opens;
- the five air missions played to the results screen by the keyboard pilot (`test-browser/support/kbpilot.browser.js`, real key events), and the water level by its dive pilot (`test-browser/dive.test.js`);
- the tutorial, with no overlap between the coach and quiz cards;
- HUD panels never overlap at 1024×768, 1280×720, 1440×900 and 1920×1080, with each side panel open; on the water level at 1024×768, 1280×720 and 1440×900, in the air, floating and under water, with every status-bar cell inside the bar;
- GPU memory, the CSV download, the Hangar, the sound mix, and a Design Lab run recorded and compared against a baseline run (ended with the real Enter key);
- the HUD's fan buttons and view switch take real mouse clicks;
- the cooling charge meter drains on Max, the "charge low" and "empty" moments, the banner collapsing into the meter and the fans greying out;
- the "turn the fans up" prompt (and that it covers no panel), then an ESC cut-out, the fall and the results; the Fan Failure banner collapsing into its "Fans failed" tag; a battery cut-off with the HUD lights going out.

**Running the tests:** `npm test` (unit, about 45 s, every physics and model check) after every change; `npm run test:browser:quick` (the drone select, the refit, the water level in Chrome, about 3 min) while working on them; `npm run test:browser` (all of Chrome, about 12 min) before a push. Screenshots of every card: `DYK_SHOTS=folder npm run test:browser`.

**Water level tests:** `test/aquatic.test.js` (the hybrid model against `aquatic.py`), `test/swim.test.js` (SW1–SW7), `test/water-entry.test.js` (entries, the forecast), `test/atlantis.test.js` and `test/location-atlantis.test.js` (the map, the cave), `test/dive.test.js` (the level's jobs, pilots, kits, fast-forward), `test/refit.test.js` (the workshop's numbers, the potting's 57.9 / 172.5 °C flat out in the sea), `test/diveTelemetry.test.js` (every telemetry number against `ratesHybrid` and the correlation functions, in the air, floating, under water and drying), `test/dive-results.test.js` (the fanless score and badges, the dive summary, the CSV's water columns, the cut-out explanations), `test/grade.test.js` (the fanless grade), `test/trial.test.js` (the refit's test flight per kit); in Chrome `test-browser/dive.test.js`, `waterline.test.js`, `swimtilt.test.js`, `refit.test.js` and the water-level HUD overlap checks in `game.test.js`.

`test-browser/streamlit.test.js` also checks the game inside the website: start the site, then run with `STREAMLIT_URL=http://localhost:8501`.

If you change `model.py`, `parameters.py` or `live_engine.py` (in
`aerotherm_model/`), regenerate the reference from the `aerotherm/` folder,
then run the tests:

```bash
python game/test/make_reference.py
```

## Controls

| Key | Action |
|---|---|
| Space | Hold the spacebar to take off and climb. Release to level off. |
| Shift | Hold to descend and land. |
| ↑ / ↓ | Fly forward / brake, then reverse if held |
| ← / → | Turn left / right |
| Mouse | Move sideways over the flight view to turn without clicking. |
| B | Hold to boost in Paris. In Atlantis, press once to fill or empty the ballast tank. |
| Z | Cycle playback speed underwater |
| 1–4 | Fans: off, auto, max, ramp |
| T | Telemetry |
| H | Energy balance |
| G | Chart mode |
| X | X-ray: see inside the drone |
| C | Camera |
| R | Radar on / off |
| M | Sound on / off |
| L | Test Lab panel |
| Enter | End the test |
| P / Esc | Pause and toggle the flight guide or mouse turning |
| F | Full screen |

The earlier W/S, Q/E and A/D bindings remain available for forward/reverse, turning and sliding. A gamepad also works, using the standard mapping: the left stick flies (forward and slide), the right stick turns and climbs. Each stick has a scaled radial dead zone (0.15), so rest noise reads zero and diagonals aren't snapped to the axes. `test/input.test.js` checks it with a mocked `navigator.getGamepads`.

## Playability testing

`test/playability.test.js` flies every mission with a keyboard-only pilot (`test/support/kbpilot.js`). The pilot holds or releases the same keys a player would, through the game's own 0.18 s key ramp, and re-decides every 0.15–0.35 s like a person. Every map is a street grid, so the pilot brakes before corners (to 8 m/s; 6 m/s in Midtown) and lines up with the street, and in a quiz square it flies the middle of the street until the square, then picks its ring. Quick and sloppy styles must finish every mission; the quick one must never touch a building (a sloppy one may graze a wall in the narrow streets). The stars must separate them: quick flying earns them, sloppy flying loses at least one. `test/maps.test.js` also checks that every course is clear along its straight gate line and that the buildings beside it are taller than its gates.

This testing led to several tuning changes:
- the Mesa race climbs were flattened (ordinary flying overheated about half the time);
- Blaze now carries speed through the gates (it was too easy to beat);
- Dinner Rush stars were tightened (everyone got three);
- quiz questions now show for the whole leg;
- a "missed gate" message and a "hit a building" message were added;
- Canyon Run was re-routed: a diagonal ended at a sharp turn that aimed every overshoot at a building corner;
- Pyramid Run went to 3.5 kg, because at 2.5 kg every pilot style kept the motors cool, so its heat star meant nothing;
- the dense rebuild (seven levels): the gate after the pyramid's tip is now dead ahead, because a turn over the tip made pilots settle onto its face; the take-off yard runs 60 m up the first leg so rivals starting side by side don't clip the narrow lanes; Mesa streets were widened from 15 to 18 m; Street Race went to two laps and Fan Failure to a 15-minute relay leg with the fans failing at 10 s, so each lasts 2 to 4 minutes and its stars still separate quick from sloppy flying.
- Cool on a Budget was rebuilt around the cooling charge. Two laps at 30 °C (7.5 minutes) let every fan setting finish, so the choice only moved a star. A first retune at 40 °C put the motors within 4 °C of their limit, so the "motors hot" prompt (which fans can't fix) kept showing; at 35 °C with an 11-minute fans-off relay leg the motors stay 8 °C clear and only the fans decide the flight.

## Play-testing hooks

The browser console exposes `window.__aerotherm`:

- `advance(seconds)` runs the real per-frame code at 60 Hz.
- `autopilot(true)` lets the computer pilot fly the player's drone.
- `screens` gives access to every page.

These hooks were used to play every mission end to end in the browser and inside Streamlit.

## Not verified / not built

- **Gamepad:** the mapping and dead zone are tested with a mocked controller, not a real one.
- **Sound:** levels, ducking, clipping, pitch and clicks are measured; whether it *sounds* good has not been judged by ear.
- **Frame rate:** measured on one fast machine (Apple M4 Pro). Older laptops and integrated graphics are untested.
- **Keyboard pilot:** the browser pilot plays with synthetic key events. Trusted, OS-level key presses are used in the tutorial and Streamlit tests.

# AeroTherm Aquatic Extension: Physics Specification

**Status:** implemented in `aerotherm_model/aquatic.py` (Python, reference) and `game/src/physics/aquatic.js` (game port), tested by `tests/test_aquatic.py`, `tests/test_aquatic_investigations.py`, `game/test/aquatic.test.js` and `game/test/diveParity.test.js` (the game's own recorded dives against the Python, §10.5); no change to the validated model. Every number marked *computed* below is reproduced by `python -m analysis.aquatic_reference_cases` (§10.4) using Victoria's `parameters.py` and `model.py` unchanged. Corrections made while implementing are listed in §13.
**Scope owner:** Victoria Rojas, AME 310 (Prof. Anita Penkova), Fall 2026.
**Units:** SI and °C, as in `parameters.py`.

How to read the tags:

| Tag | Meaning |
|---|---|
| **[S#]** | Victoria's existing source list (S1–S19, workbook sheet "References") |
| **[A#]** | New source for this extension (§12) |
| **cited** | Number taken from a source |
| **computed** | Derived here from cited numbers, with the arithmetic shown |
| **estimate** | Engineering estimate with no direct source. It gets a sensitivity range and is listed in §9 |

---

## 0. What the professor asked for, and how this spec answers it

From the 12/2 conversation (Prof. Penkova):

| Request | Where it is answered |
|---|---|
| A drone that flies, goes under water and flies out | §4–§6, hybrid air/water/air model |
| Under water it relies on buoyancy, not lift | §5 hydrostatics, ballast sizing |
| Diving birds, origami/folding wings | §5.6 water entry, §8 refit R7 (folding arms), §11 facts |
| Motors insulated from the water | §3.4 sealed motor, §8 R1 |
| Propellers that work in both media | §4 (one prop set vs dedicated props) |
| It comes out wet | §6 evaporative cooling and extra mass |
| Navy missions, lost cave divers | Level design, §11 |
| "The game can project the best way to create the drone and simulate it" | §8 refit choices with computed trade-offs, §11 |

From the 12/3 conversation (the Atlantis demo):

| Request | Where it is answered |
|---|---|
| Keep the air props (29× slower) or fit a water drive: "do both and have the user choose" | §4.6 (same props, the two-speed gearbox R5b, water props R5), §4.7 (eight rotors); the game's drone select |
| "Different types of underwater drones", the ones "they already created" | Each choice is a published vehicle with its paper: Loon Copter, TJ-FlyingFish, the Rutgers Naviator, Imperial's AquaMAV (§4.6, §4.7, §5.9) |
| Going under, it "should fold ... like a bird" | §5.9: the AquaMAV folds its wings and plunge-dives beside a gannet. Her quadcopter does not morph: no published multirotor does, and the one vehicle that folds cannot swim (§5.9). The gearbox units swivel to steer (§4.6) |
| "Two, three different drones to compete", a diving bird as the baseline: "which one can get closer to the bird" | §5.8 (three drone setups against a thick-billed murre), §5.9 (the AquaMAV against a northern gannet); the Atlantis results compare all three drives with the murre |
| Heat transfer in air against water, and the waterproofing's thermal resistance | §3 (every node, air vs water), §3.4 (the potting in series) |
| Saving energy: endurance, the battery | The energy balances of §4 and §7; power and energy against the bird's in §5.8; the First Law ledger and the entropy generated in §5.9. Recharging under water is not modelled |
| Removing and refitting the parts on a real drone (push-out, collect, reinstall) | Not modelled: the refit is a workshop step before the flight (§8). She left open whether it is needed |

---

## 1. Scope and how it extends the validated model

### 1.1 What stays identical (engine of record)

`aerotherm_model/model.py`, `parameters.py` and `live_engine.py` are **not modified**. In the air legs the hybrid model calls them as they are:

- **Thermal network:** the same four nodes (battery, ESC, motor, heat sink, per branch ×4) and the same energy accumulators y[4..7]: battery energy, shaft work, cooling energy, rejected heat.
- **Propulsion in air:** `propulsion(throttle)` interpolates the S1 table (no extrapolation). The flight assumptions F1–F8 (`game/src/physics/flight.js`) are unchanged.
- **Heat generation in air:** Q_b = I²R_pack, Q_e = p(1−η_e), Q_m = p·η_e(1−η_m) with η_m = 0.75 and η_e = 0.97.
- **Convection in air:** Saemi–Whitson–Benedict rotating-motor correlation [S19] and the heat-sink SSSF / ε-NTU model [S17]. With the fans removed, `heatsink_cooling` takes its existing passive branch (g = h_nat·A).
- **Air properties:** her 25 °C set (ρ = 1.184 kg/m³ and so on), even at the level's 41.9 °C. The cost of keeping them is quantified in assumption W14.
- **First Law check:** the residual of the integrated balance (depleted = shaft + cooling + rejected + stored) must still close.

### 1.2 What is new

1. **Medium flag** (`air` | `water` | `surface`) and a seawater property set (§2). `surface` means floating with the props clear (§5.2, §5.5): motors stopped and in the air, hull and its end-cap sinks in the water, no power.
2. **Water propulsion:** a thrust-driven operating point (thrust → rpm, torque, phase current), because the S1 throttle table only describes air (§4).
3. **Motor and ESC losses in water:** an equivalent-circuit loss model (I²R plus no-load loss), calibrated for continuity with her air model (§4.5). Her constant-efficiency rule cannot be used in water: shaft power goes to almost zero while the torque, and so the current, does not.
4. **Water-side convection** for each node (§3), plus a series sealing resistance (potting) on the motor and the hull path for the battery.
5. **Evaporation states:** two extra state variables, the film mass on the motors and on the heat sinks, active after a wet exit (§6).
6. **Hydrostatics:** buoyancy, ballast, depth and drag in water, for the swim dynamics (§5). This is not thermal, but it sets the thrust demand.
7. **Per-step inputs beyond her throttle** (added 2026-12-03, §14): the motors **stopped in the air** (`MOTORS_STOPPED`, throttle exactly 0, the game's parked or bobbing drone; `model.propulsion` refuses 0, so `her_rates` builds the same equations from her component functions, checked key by key against `model.rates`), the **air around the drone for one step** (temperature and relative humidity, `AirInput` / `SurfaceInput`; a cave's air pocket is `cave_air()`: the sea's temperature, RH 100 %, W3), the **ballast pump's running fraction** (W17), and the **potting's heat capacity** in the motor node (W18).

### 1.3 Code layout (implemented)

```
aerotherm_model/aquatic.py            imports parameters.py and model.py read-only
    SeaParameters, MotorCircuitParameters, RefitParameters, WaterInput, AirInput, SurfaceInput   dataclasses
        MOTORS_STOPPED, cave_air(), her_rates (model.rates incl. stopped), potting_capacitance, capacitances(refit)
        DUBAI, DUBAI_FEBRUARY; CIRCUIT; REFIT, REFIT_UNFILLED, REFIT_FANS, REFIT_ALUMINIUM, NONE
        GEARED, with_drive(refit, "direct"|"geared"), REFIT_GEARED; geared_air_throttle, geared_max_throttle   W20
        water_prop_system(system, refit)   her system at the water props' diameter   W21
    dubai_system()                          her SystemParameters at 41.9 C, heat-soaked
    seawater(t, S), psat_water, hfg_water   Sharqawy et al. 2010 [A8], ASHRAE [A9]
    propeller_operating_point(T, rho, T_m, speed=V, gear_ratio=G, gear_eta=eta)  §4.4-4.5, W19, W20 (water_propulsion: rho = seawater)
    max_water_thrust(speed=V, refit), max_swim_speed(CdA, refit)   the 30 A and voltage limits moving (W19)
    motor_convection_water(rpm, T, T_s)     §3.2      sink_convection_water(T_h, v)   §3.3
    seal_resistance(refit), hull_conductance(medium, refit)                        §3.4, §7
    evaporation_flux(T_s, h), wet_bulb()    §6
    rates_hybrid(y, medium, op, control, refit, sea, ...)   every model.rates key plus new ones
    derivative_hybrid, apply_transition, simulate_hybrid(segments, ..., initial=None)
    steady_water(input), refit_mass, displaced_volume, net_buoyancy, drag_force, ...  §5
game/src/physics/aquatic.js           line-for-line port, like thermal.js; the game calls
    makeAquaticModel({P, refit, sea, circuit, control}), stepHybrid(state, input, dt, medium, cfg)
tests/test_aquatic.py                 §10.3
analysis/aquatic_reference_cases.py   every computed number in this document (§10.4)
game/test/make_aquatic_reference.py   writes aquatic_reference.json from aquatic.py
game/test/aquatic.test.js             JS vs Python parity, like flightTest.test.js
game/test/record_dives.mjs            records the game's own dives (4 kits) -> dive_inputs.json
game/test/make_dive_reference.py      replays them through simulate_hybrid -> dive_reference.json
game/test/diveParity.test.js          the game's stepping vs the Python, every second (§10.5)
game/src/sim/murreRace.js             Murre Sprint (§5.8): setups, the race, the bird, the stars (MR1-MR6)
game/test/record_race.mjs             records five races -> race_inputs.json
game/test/make_race_reference.py      replays them through simulate_hybrid, and the 20-setup grid -> race_reference.json
game/test/raceParity.test.js          the race's stepping and setup sheet vs the Python (§5.8)
aerotherm_model/plunge.py             the plunge dive (§5.9): air_phase, water_phase, plunge, AQUAMAV, gannet(), BASS_ROCK
tests/test_plunge.py                  §5.9 by hand, closed forms, the First Law, and against [A5], [A26], [B8], [B9], [B12]
game/src/physics/plunge.js            line-for-line port of plunge.py
game/test/make_plunge_reference.py    writes plunge_reference.json from plunge.py
game/test/plunge.test.js              JS vs Python parity (12 heights, both divers, a 24-case water grid)
game/src/sim/plungeDive.js            the Plunge Dive challenge (§5.9): heights, the fold, both dives in time, the stars (PL1-PL3)
game/test/plungeDive.test.js          the challenge's rules and its playback against the physics
game/test-browser/plungeDive.test.js  the challenge in Chrome: map pin, setup, a dive with real keys, results, stars
analysis/aquatic_investigations.py    AV3-AV13, AI4, AI8, AI9 -> results/aquatic_investigations/ (§10.6)
tests/test_aquatic_investigations.py  the numbers those figures rely on
```

The underwater point-mass dynamics (W9–W12) are `game/src/physics/swim.js`; `aquatic.js` provides their inputs (net buoyancy, drag, added mass, terminal speed, the current-limited thrust), and `game/src/sim/hybridDrone.js` switches the drone between `flight.js` in the air and `swim.js` under water and steps `stepHybrid` in the medium the drone is in (every 0.1 s, the step the port is validated at, with the inputs in between averaged). Seven game assumptions are added there, not in the thermal model (§5.7 gives the research and numbers behind SW2 and SW5–SW7): **SW1** the sticks command a velocity through the same first-order autopilot as F6 (τ = 0.6 s); **SW2** thrust acts only along the body's rotor axis, either way (fixed-pitch props, reversible with the 3D-mode ESCs W7 already assumes), so to swim the drone pitches its rotor axis over toward horizontal, as the Loon Copter swims [A1]; drag is quadratic in body axes (W10: C_dA,v = 0.10 m² along the rotor axis, 0.05 m² across it), so flat out, with the props and arms flat on to the flow, it swims at 0.89 m/s on her props and 1.76 m/s through the G 5 gear (the props' advance ratio, W19, W20), not the 0.97 / 1.92 m/s of §5.4's level body; the thrust is limited by the 30 A rating (and, through a gear, the supply voltage), less the SW7 trim; **SW3** geometry from the gear bottom: buoyancy, added mass and water drag grow linearly over the 0.24 m wetted span and the props sit 0.31 m up (top-mounted), so the motors are cut 0.05 m above the water on a descent and restart once the props are R = 0.19 m deep (W8); **SW4** the piston-tank pump moves 20 ml/s (estimate) and only with its inlet wet; **SW5** the attitude follows the force the autopilot asks for at most 45 °/s, the props reversing to brake and to sink but not to swim, and eases to level under about 1 N of demand; **SW6** next to the surface it stays level and dives before it pitches over, so no prop is tilted into the ventilation zone; **SW7** the hydrostatic moment from the parts' centres of mass and buoyancy (the drone is top-heavy by about 2 cm), held by a differential thrust that is taken off the 30 A limit. Tests: `game/test/swim.test.js` (terminal speed, neutral hold, current limit, energy, entry, breach, mass, and the attitude: thrust along the axis, level holding depth, tan(pitch) = horizontal/vertical force, the rate limit, the centres and trim, the surface), `game/test/dive.test.js` (the level) and `game/test-browser/swimtilt.test.js` (the drawn attitude in Chrome).

The level's fast-forward (`game/src/sim/warp.js`) changes only the playback: after the first quiz gate (and a card on why water is slow) the rest of the dive is shown 6× faster, the player still flying (time compression, as submarine simulators use for slow underwater travel), with an on-screen tag saying so. Every step is still the fixed 1/60 s of sim time, the clock, stars and par count sim time, and the same inputs give bit-identical states at 1× and 6× (`game/test/dive.test.js`). The yaw stick commands a turn rate, so at 6× it is divided by 6 and a turn looks as at real time; the other sticks set targets and pass unchanged. It drops back to real time near each quiz ring (the question's reading time at top speed), from the squeeze's funnel through the squeeze, for surfacing, the hand-over, the breach, the landing, and whenever a motor is within 4 °C of its limit.

The state vector keeps y[0..7] exactly as in `model.simulate`, with y[8] = film mass on one motor [kg] and y[9] = film mass on one sink [kg] appended. **Regression requirement:** `rates_hybrid(y, "air", throttle, control, refit=NONE)` must equal `model.rates(...)` to 1e-12 for every key (the implementation returns them bit for bit).

---

## 2. Environment: the level's reference warm sea (Persian Gulf summer values)

The water level is set at a fictional drowned Atlantis (the game's map, `game/src/locations/atlantis.js`). Its air and water are not a real place's: they are the level's reference conditions, the summer values of the Persian (Arabian) Gulf, the warmest, saltiest open sea, chosen to stress the refit (hot air for the sealed motors, warm water for the heat sinks). The sources below are the Dubai station records and Gulf surveys those values come from. In the game's cave air pocket (a dry chamber at sea level) the air is taken at the sea's temperature and saturated (`caveAir`, W3).

### 2.1 Air (reference: Dubai, August afternoon)

| Quantity | Value | Basis |
|---|---|---|
| Mean daily max, August | **41.9 °C** | cited: Dubai Intl Airport WMO 1991–2020 normals via NOAA [A22] |
| Mean dew point, August | **27.2 °C** | cited: Dubai Met Office table [A22] |
| Relative humidity at 41.9 °C | **44.2 %** | computed: p_v(27.2)/p_sat(41.9) = 3609/8165 Pa (ASHRAE eq. [A8, A9]) |
| Record high | 49.0 °C | cited [A22] |
| Wet-bulb (seawater film) | **30.2 °C** | computed, §6.2 |
| Moist air density at 41.9 °C | 1.105 kg/m³ | computed; the model keeps 1.184 (W14) |

Level choice: **T_air = 41.9 °C, T_dew = 27.2 °C, and the drone starts heat-soaked at 41.9 °C**, the same convention as `live_engine.FlightTest`, where initial temperature equals ambient. Solar load on a parked drone is excluded (W15), so starting at ambient is optimistic.

### 2.2 Seawater

| Quantity | Value | Basis |
|---|---|---|
| Sea surface temperature, August | 32.8 °C (Dubai); 33.7 °C (Jumeirah) | cited [A22], [A23] |
| Sea surface temperature, February | 20.6 °C | cited [A22] |
| Vertical structure, August | 35–36 °C, well mixed from the coast to 80 km offshore and down to 28 m (Abu Dhabi coast, Aug 2024) | cited [A24] (conference abstract) |
| Salinity | 39.3–39.7 g/kg (Dubai/Jumeirah); 39–45 PSU regionally | cited [A23], [A24] |
| Seabed depth at Palm Jumeirah | about 10.5 m | cited [A25] |

**Chosen level values:** **T_sea = 33.0 °C, uniform with depth (W3), S = 40 g/kg.** These are the August climatology rounded. The design check range is 30–36 °C, and February at 21 °C is used as an off-season check.

Properties from the correlations recommended by Sharqawy, Lienhard & Zubair (2010) [A8], applying their published corrections: density Eq. (8) (±0.1 %), c_p Eq. (9) (±0.28 %), k Eq. (13) (±3 %), μ Eq. (22)–(23) (±1.5 %), h_fg Eq. (54) with Eq. (37). β is the numerical derivative of Eq. (8). Vapour pressure uses the full ASHRAE coefficients: Sharqawy Eq. (53) prints a₃ = −4.846×10⁻², a transposition of −4.8640239×10⁻² that makes p_sat(25 °C) 5 % high. We caught this by checking against 3169 Pa.

| Property (computed) | Seawater 33 °C, 40 g/kg | Seawater 21 °C, 40 g/kg | Her air (25 °C) | Water/air |
|---|---|---|---|---|
| ρ [kg/m³] | **1024.7** | 1028.5 | 1.184 | 865 |
| c_p [J/(kg K)] | **3979** | 3974 | 1005 | 4.0 |
| k [W/(m K)] | **0.619** | 0.603 | 0.0263 | 23.5 |
| μ [Pa s] | **8.19×10⁻⁴** | 1.063×10⁻³ | 1.85×10⁻⁵ | 44 |
| ν [m²/s] | **7.99×10⁻⁷** | 1.03×10⁻⁶ | 1.56×10⁻⁵ | 1/19.6 |
| Pr | **5.26** | 7.01 | 0.71 | 7.4 |
| β [1/K] | **3.50×10⁻⁴** | 2.56×10⁻⁴ | 3.4×10⁻³ (1/T) | 0.10 |
| ρc_p [J/(m³K)] | **4.08×10⁶** | | 1190 | **3427** |

**Checks of the correlations against pure water at 25 °C (S = 0):** ρ 996.89 vs 997.05 (−0.016 %); μ 8.902×10⁻⁴ vs 8.90×10⁻⁴; p_sat 3169.2 vs 3169.9 Pa; h_fg 2441.8 vs 2441.7 kJ/kg (IAPWS values as tabulated in [A10]). These become unit tests (§10.3).

**Hydrostatic pressure** p = p_atm + ρgz (computed): 10.5 m gives 105.6 kPa gauge, 2.07 bar absolute. 20 m gives 201 kPa gauge, 3.02 bar absolute.

Salinity effect: at 33 °C, S = 40 gives ρ = 1024.7 against 1021.0 for S = 35. Gulf water floats a body **0.37 % more** than open-ocean water (computed).

---

## 3. Heat transfer in water, node by node

### 3.1 Why water cools so much better

Compared with her air, water has 23.5× the conductivity, 3427× the volumetric heat capacity and 1/19.6 the kinematic viscosity (computed, §2.2). At equal speed and size, Re is 19.6× higher and Pr is 7.4× higher, so Nu rises and k multiplies it again. In practice h goes up by 1 to 2.5 orders of magnitude (table 3.5). After this, the sealing layers become the limiting resistance, not the fluid.

All correlations below are applied with the same conventions she used: properties at the film temperature where buoyancy matters, the lateral can area πDL for the motor (her S19 convention), and the larger of competing mechanisms rather than their sum (her rule "natural and forced convection conductances are not directly added").

### 3.2 Motor (can, D = 44.7 mm, L = 34.5 mm [S1])

Three mechanisms are evaluated, and the motor gets **h = max(h_rot, h_cross, h_nat)**.

1. **Rotation in quiescent water, Becker (1963) [A13]**, measured in water:
   Nu = 0.11 Re_ω^0.68 Pr^0.4, valid for 1000 < Re_ω < 46 000 and 2.2 < Pr < 6.4.
   Re_ω = ω D²/(2ν), i.e. based on peripheral speed ωD/2 and diameter. The original report's Re definition could not be checked (OSTI has only the abstract). Using ωD²/ν instead raises h_rot by 2^0.68 = 1.6×, an uncertainty that the potting resistance damps (W6).
2. **Crossflow from prop wash, Churchill–Bernstein [S15]**, her correlation. The source covers "gases and liquids" (valid for Re·Pr > 0.2). The velocity is the ideal induced velocity v_i = √(T/(2ρ_w A_disk)).
3. **Natural convection, Churchill–Chu, horizontal cylinder [A11]**:
   Nu = {0.60 + 0.387 Ra^{1/6} / [1 + (0.559/Pr)^{9/16}]^{8/27}}², with Ra = gβΔT D³/(να).

Her Saemi correlation [S19] is **not** used in water. It was fitted in air only (no Pr dependence), and in water Re_axial and Re_rot fall far outside 20 000–40 000 and 10 000–20 000.

Computed values (T_sea = 33 °C):

| Condition | h [W/(m²K)] | Controlling mechanism |
|---|---|---|
| Props stopped, can at 43 °C | 670 | natural |
| Props stopped, can at 53 °C | 872 | natural |
| Swim 0.5 m/s (56 rpm) | 1265 | rotation (Re_ω 7400) |
| Swim 1.0 m/s (113 rpm) | 2026 | rotation (Re_ω 14 800) |
| Same thrust as air hover (164 rpm) | 2612 | rotation (Re_ω 21 500); 4185 if Re = ωD²/ν |
| 30 A current limit (287 rpm) | 3823 | rotation (Re_ω 37 600) |
| **Her model in air, hover (0.570)** | **254** | Saemi [S19] |
| Her h_natural in air | 8 | assumption; Churchill–Chu gives 5.3–6.3 at ΔT 20–40 K |

### 3.3 ESC heat sink (her 40×40 mm, 8 fins × 15 mm, s = 4.57 mm)

- **Natural convection in water:** the fins are close enough for their boundary layers to interact (δ ≈ 5L/Ra_L^{1/4} ≈ 3 mm against s = 4.6 mm). We therefore use **Bar-Cohen & Rohsenow (1984) [A12]** for vertical isothermal parallel plates:
  Nu_s = [576/(Ra_s s/L)² + 2.873/(Ra_s s/L)^{1/2}]^{−1/2}, with Ra_s = gβΔT s³/(να) and L = 40 mm.
  An isolated Churchill–Chu vertical plate gives values within 5 %, so channel interference is weak in water.
- **Forced flow from swimming speed:** laminar flat plate, Nu_L = 0.664 Re_L^{1/2} Pr^{1/3} [A10]. Re_L at 1 m/s is 5×10⁴, so it stays laminar.
- **Fin efficiency:** her own formula η = tanh(mH)/(mH), m = √(2h/(k t)). At water h the fins stop being nearly isothermal (η drops from 0.99 to 0.4–0.7), and the model must keep this term.
- **Conductance:** G_s = h[(A − A_fin) + η A_fin], with her A = 0.01192 m² and A_fin = 2·8·L·H.

| Condition | h [W/(m²K)] | η_fin | G_sink [W/K] |
|---|---|---|---|
| **Her air, passive (fans removed)** | 5 | 0.996 | **0.0596** |
| **Her air, fans 100 %** (ε-NTU channel) | 15.4 | 0.989 | **0.142** |
| Water, natural, sink at 36 °C | 447 | 0.765 | 4.3 |
| Water, natural, sink at 43 °C | 629 | 0.703 | 5.7 |
| Water, natural, sink at 53 °C | 787 | 0.658 | 6.8 |
| Water, swim 0.5 m/s | 2828 | 0.396 | 17.3 |

A check of her assumed air h_natural = 5 W/(m²K) against the same Bar-Cohen correlation gives 4.1 W/(m²K) at ΔT = 20 K and 8.0 W/(m²K) at ΔT = 60 K (computed). Her value is reasonable.

### 3.4 Sealed motor: what happens to the conduction path

An outrunner cannot be sealed in a dry box, because the can and the prop must turn in the water. The industry practice for underwater brushless thrusters is a **flooded motor with a potted stator**. Blue Robotics changed the T200 stator "from being epoxy coated to fully potted" (2019), and in the T200 water lubricates and cools the bearings; it must not run more than 10 s dry [A16]. The spec therefore models:

- **R_seal** = t_pot/(k_pot A_stator): a potting layer t_pot = 0.5 mm (estimate) over the stator surface A_stator = π(0.040)(0.014) + π(0.040)²/4 = 30.2 cm² (stator 40 × 14 mm [A15]).

| Potting | k [W/(m K)] | R_seal [K/W] | Basis |
|---|---|---|---|
| Unfilled epoxy | 0.14–0.2 | **0.83** (at 0.2) | cited: Master Bond [A19] |
| Filled potting compound (baseline) | **1.0** | **0.166** | cited: Parker CoolTherm EP-6035, 1.0 W/(m K) [A18] |

- Motor conductance: **G_m = 1/(R_seal + 1/(h A_lat))**, A_lat = πDL = 48.45 cm² = 4.845×10⁻³ m² (her S19 area).
- The motor node is the stator; the can is the surface behind R_seal. Anything that depends on the surface temperature (natural convection in water, evaporation after a wet exit) is evaluated at the can temperature T_s, solved from (T_m − T_s)/R_seal = q_out(T_s). With a temperature-independent h and no film this is exactly the series formula above. In water the drop across the potting is large (about 20 K at T_m = 80 °C, props stopped), so evaluating natural convection at T_m instead would overstate h by about 20 % (RC-5).
- In air, R_seal is added in series with her Saemi conductance. **Potting therefore costs cooling in air** (§8, R1).
- In water, h·A_lat is 3–19 W/K, so R_seal dominates: G_m = 2.1–4.5 W/K with filled potting. Unfilled potting would make G_m about 1.1 W/K. The choice of potting compound matters more than the water correlation.
- Lumped capacitance stays valid. The motor Biot number at h = 1000 W/(m²K) is about 0.10, using L_c = V/A_lat ≈ 5.2 mm and k ≈ 50 W/(m K) (estimate): borderline, the same order as her own F1 Biot screening.
- The flooded air gap (water, k = 0.62, in place of air, k = 0.026) lowers the stator-to-can resistance, a resistance her lumped model never contained. It is neglected here, which is conservative.

### 3.5 Summary: h and conductance per node, air vs water

| Node | Her air value | Water value (this spec) | Ratio |
|---|---|---|---|
| Motor h | 254 (hover) / 8 (natural) | 670–3823 | 3–15× (hover) / 80–480× (natural) |
| Motor G [W/K] | 1.23 (hover) | 2.1–4.5 (filled potting) | 2–4× |
| Heat sink G [W/K] | 0.0596 (passive) / 0.142 (fans) | 4.3–17.3 | 30–290× |
| Battery G [W/K] | 0.258 (h = 5 on pack) | 0.238 (in hull, §7) | about 1× |

---

## 4. Propulsion in water

### 4.1 Similarity laws

From her S1 table, using T = C_T ρ n² D⁴ and P = C_P ρ n³ D⁵ (the same form as Alzu'bi et al. Eq. 1–2 [A1]), with n in rev/s and D = 0.381 m:

| Throttle | T [N] | rpm | C_T | C_P (her η_m = 0.75) | C_P (circuit, §4.5) | η_m (circuit) |
|---|---|---|---|---|---|---|
| 0.50 | 12.26 | 4500 | 0.0873 | 0.0230 | 0.0252 | 0.823 |
| 0.65 | 15.98 | 5200 | 0.0853 | 0.0238 | 0.0268 | 0.846 |
| 0.75 | 19.12 | 5800 | 0.0820 | 0.0226 | 0.0258 | 0.856 |
| 0.85 | 23.24 | 6400 | 0.0819 | 0.0221 | 0.0254 | 0.863 |
| 1.00 | 25.69 | 6700 | 0.0826 | 0.0228 | 0.0263 | 0.865 |
| **mean** | | | **0.0838** | **0.0228** | 0.0259 | |

The spec uses **C_T = 0.0838 and C_Q = C_P/(2π) = 0.00363**, consistent with her assumed η_m. The model needs nothing more than the ratio:

  **Q/T = (C_Q/C_T)·D = 16.5 mm** of torque per newton of thrust (18.7 mm with circuit C_P),
  **(I − I₀)/T = Q/(T K_t) = 0.692 A/N** (0.785 A/N), with K_t = 60/(2π K_v) = 0.02387 N m/A [S1].

**Reynolds similarity:** for the same thrust, the blade Re at 0.75R (chord taken as 0.1D, estimate) is 1.76×10⁵ in air and 1.17×10⁵ in water (computed). That is the same regime, so C_T and C_Q carry over to first order (W4). The measured exception comes from the Loon Copter's 8-inch test [A1]: C_T in water was 0.0702 against 0.0957 in air, a ratio of **0.73**. We carry that as the uncertainty factor k_CT ∈ [0.73, 1.0].

### 4.2 Same thrust: rpm, power and torque in water vs air

For equal thrust, these follow from the similarity laws:

  n_w/n_a = √(ρ_a/ρ_w) = √(1.184/1024.7) = **1/29.4**
  P_w/P_a = √(ρ_a/ρ_w) = **1/29.4**   (P = C_P/C_T^{3/2} · T^{3/2}/(√ρ D))
  Q_w/Q_a = **1**   (Q = (C_Q/C_T) D T, independent of ρ)

Applied to her baseline hover (5.705 kg, T = 13.99 N/motor, throttle 0.5697, 4825 rpm):

| Per motor | Air (her model) | Water, same thrust (computed) |
|---|---|---|
| rpm | 4825 | **164** (similarity from her 4825 rpm); the operating-point model, which uses the mean C_T, gives 167 |
| Shaft power | 117.6 W | **4.0 W** |
| Torque | 0.233 N m | 0.231 N m (same) |
| Phase current | 11.05 A | 10.98 A (same) |
| Motor heat | 39.2 W | 14.2 W |
| ESC heat | 4.85 W | 4.79 W |
| Branch electrical power | 161.6 W | 23.0 W |

These are **at rest** (bollard thrust, J = 0). Moving, the prop must also keep ahead of the water coming into it, which costs rpm and current (§4.3, W19).

**The key physics for the game:** in water the same push costs the same current, so the same copper heating, but about 1/29 of the mechanical power. Underwater the motor stops behaving like a fan driver and becomes a torque source whose losses are almost all I²R. That is why her constant-efficiency rule (Q_m = 0.25 of motor input) cannot be applied in water: it would predict 1.0 W of motor heat where the copper alone makes 8 W.

### 4.3 What thrust does the drone actually need under water?

When neutrally buoyant it needs only drag plus manoeuvring: F_D = ½ρ_w (C_dA) v², using her C_dA = 0.05 m² (F4, see W10).

The props meet the water at the swim speed, so each one must turn fast enough to keep ahead of it: its thrust falls with the advance ratio J = V/(nD) (W19, §4.4). A drag-balanced swim (T ∝ V²) runs at a fixed **J = 0.372**, so the rpm and current per newton are the same at every speed and much higher than at rest. Level body, copper at 40 °C, per motor (computed):

| Speed | Drag | Per motor | Prop rpm | Her props direct: I_m | all 4 | Geared drive G 5 (R5b): motor rpm | I_m | all 4 |
|---|---|---|---|---|---|---|---|---|
| 0.3 m/s | 2.3 N | 0.58 N | 127 | 4.05 A | 16 W | 636 | 2.00 A | 21 W |
| 0.5 m/s | 6.4 N | 1.60 N | 212 | 8.94 A | 71 W | 1059 | 3.24 A | 50 W |
| 0.8 m/s | 16.4 N | 4.10 N | 339 | 20.86 A | 346 W | 1695 | 6.27 A | 145 W |
| 1.0 m/s | 25.6 N | 6.40 N | 424 | **31.9 A: over the 30 A limit** | — | 2119 | 9.07 A | 261 W |
| 1.5 m/s | 57.6 N | 14.4 N | 636 | **70 A: impossible** | — | 3178 | 18.77 A | 844 W |

On her props a level swim tops out at **0.97 m/s** (§5.4). The static model used before W19 (n from T alone) gave 56 rpm and 2.41 A at 0.5 m/s and 113 rpm and 5.73 A at 1.0 m/s: its 15×5 props would have advanced only 0.12–0.24 m per second (pitch 0.127 m × n) while the drone moved 0.5–1 m, which a propeller cannot do (§13 row 21).

For comparison, her F4 drag in air at 10 m/s is 2.96 N. Swimming at 1 m/s takes about 9× the drag of flying at 10 m/s.

### 4.4 Operating point and limits

For a thrust demand T per motor and the water's axial speed V into the props (from `swim.js`; V = 0 at rest):

  J = V/(nD),  T = k_CT C_T ρ_w n² D⁴ (1 − J/J₀)  ⇒  n = (b + √(b² + 4aT))/(2a),  a = k_CT C_T ρ_w D⁴,  b = aV/(J₀D)   (W19)
  Q = C_Q (1 − c_q J/J₀) ρ_w n² D⁵,  J₀ = 0.40, c_q = 0.55   (W19)
  through a gear of ratio G and efficiency η (R5b, W20; G = η = 1 direct): ω_m = Gω,  Q_m = Q/(Gη)
  I_m = Q_m/K_t + I₀,  V_emf = ω_m K_t,  duty ≈ (V_emf + I_m R)/V_batt,  P_shaft = Q_m ω_m (the gear's loss (1 − η) Q_m ω_m leaves at the flooded gearbox)

At V = 0 this is the static form, n = √(T/(k_CT C_T ρ_w D⁴)) and Q = (C_Q/(k_CT C_T)) D T, unchanged. (k_CT multiplies C_T only, so a weaker prop in water needs 1/k_CT more torque and current per newton, the W4 range. Zero thrust gives zero rpm, current and heat. A demand above the current limit is refused rather than extrapolated, the rule `propulsion` applies to throttle.)

Limits and checks, all computed:

- **Current, not power, sets the limit.** The MN4014 is rated 30 A continuous [A15] and the ESC 40 A [S6]. At rest, at 30 A, T_max = (30 − 1.3)·K_t/(Q/T) = **41.5 N per motor (4.23 kgf) at 287 rpm**. That is 1.6× the motor's maximum *air* thrust (2.62 kgf), because on her props in water the rpm never reaches the voltage limit. Duty is only 12 % (13.5 % with the copper at its 58 °C steady temperature). Moving, less is available: at 30 A the torque is fixed, so n is too (it rises a little as C_Q falls with J), and T = k_CT C_T ρ n² D⁴(1 − J/J₀) falls with V (`max_water_thrust(speed=V)`). **The voltage** (duty ≤ 1) is the second limit: it binds only through a gear (G ≥ 8, §4.6).
- **Cavitation:** σ_tip = (p_atm + ρgz − p_v)/(½ρV_tip²). At 164 rpm and 0.2 m depth, σ = 17.9; at 287 rpm, σ ≈ 5.9. σ falls to 1.5 only at **567 rpm** near the surface, so on her props the current limit is reached first and cavitation is not the binding limit. Through the gear the props turn faster (791 rpm at the G 5 drive's top speed, σ_tip 0.77 at 0.2 m), so the marine standard is used instead, **Burrill's chart** [A39]: thrust loading τ_c = T/(½ρ A_p V_0.7R²) against σ_0.7R = (p − p_v)/(½ρ V_0.7R²), V_0.7R² = V² + (0.7πnD)², with the "upper limit for merchant ships" τ_c = 0.304 σ_0.7R^0.49. With the 15×5's projected blade area A_p ≈ 0.0096 m² (estimate), at the G 5 top speed 0.2 m deep **τ_c = 0.064 against 0.375 allowed** (σ_0.7R = 1.54); even the fastest G 8 drive gives 0.064 against 0.301 (σ_0.7R = 0.98). A thin air prop is lightly loaded per blade area: **cavitation is not binding** for either drive.
  The Loon paper reports "cavitation" at about 200 rpm for an 8-inch prop 0.2 m deep [A1], where σ = 44, and vapour cavitation is physically implausible. We interpret it as surface ventilation or air entrainment in their 0.5 m tank. Their 12-inch claim of 12 N at 800 rpm implies C_T = 0.0078, a tenth of normal. At 800 rpm their σ_tip is 1.23, so cavitation or ventilation breakdown at high rpm is consistent with the cogging and ESC shutdowns they report.
- **Ventilation near the surface:** when the prop is within about one radius of the free surface, air is drawn down and thrust becomes erratic. Berkeley measured aeration inside 20 mm for their small blade, with steady behaviour below that depth [A3]. Ventilation inception depends on loading and submergence h/R [A27]. There is no validated quantitative model, so the spec uses a **ventilation zone of depth < R = 0.19 m in which water thrust is unreliable** (W8). The game should treat it as a scripted transition, as Berkeley did with a timed switch of the command-to-thrust map.
- **Low-rpm commutation:** the motor is 18N24P (12 pole pairs) [A15]. Holding depth on thrust at 94 rpm and swimming at 127–339 rpm (§4.3) mean 1100–4100 electrical rpm and 0.24–0.85 V of back-EMF, too low for typical sensorless ESCs (through the G 5 gear the motor turns 5× faster: 640–3200 rpm, 7600–38 000 eRPM). Berkeley found a minimum command for reliable spinning under water, and Loon saw cogging and shutdowns [A1, A3]. The spec assumes a **sensored or FOC ESC** (W7). §4.6 gives the alternative.
- **Water entry with props spinning:** at the refit hover rpm (5466), water demands 865× the air torque, 248 N m, which would need about 10 400 A. **The motors must be stopped before the props touch the water** (§5.6).

### 4.5 Losses that feed her nodes: the continuity-calibrated circuit model

The motor and ESC heat in water are:

  Q_m,w = k_cal·[I_m² R(T_m) + I₀·V_emf],  R(T_m) = 0.067 Ω·[1 + 0.00393(T_m − 25)]
  Q_e,w = R_esc·I_m²
  P_branch = P_shaft + Q_m,w + Q_e,w,  I_batt = 4·P_branch/V_batt,  Q_b = I_batt² R_pack (her formula)

with R = 67 mΩ and I₀ = 1.3 A @ 10 V [A15], and the copper temperature coefficient 0.00393 K⁻¹ [A31].

**Calibration for continuity:** evaluated in air at her hover point (0.5697 throttle: I_m = Q/K_t + I₀ = 11.05 A, 4825 rpm), the raw circuit gives 23.86 W of motor heat against her 39.20 W. So **k_cal = 1.643**. Likewise **R_esc = 4.849 W/(11.05 A)² = 39.7 mΩ** reproduces her 3 % ESC loss.
At her hover operating point the circuit therefore reproduces her heats exactly (copper at its 25 °C reference; the test holds this to 1e-9 W), and it inherits her conservative 75 %. The temperatures themselves never jump at a medium change: each medium starts from the state the last one ended in, and only the heat inputs step, as they do at her throttle changes. Sensitivity: k_cal ∈ [1.0, 1.643], where 1.0 is the datasheet-only circuit.

Honest notes:
- The datasheet circuit predicts η_m ≈ 0.82–0.87 in air, so her 0.75 is conservative. It is **not** changed in the air model.
- ESC loss at very low duty may be switching-dominated (∝ I) rather than conduction-dominated (∝ I²). It is small in every water case (< 1.4 W except near the current limit) (W13).

### 4.6 Same props vs dedicated water props or a water gear (refit choices R5, R5b)

Raw circuit numbers (k_cal = 1, copper at 25 °C), per motor, at rest (V = 0; the advance ratio, W19, is left out of this prop-size comparison), computed:

| Prop | Thrust | rpm | I_m | Shaft | Copper | Total in | σ_tip | eRPM |
|---|---|---|---|---|---|---|---|---|
| 15″ (keep) | 6.4 N | 113 | 5.73 A | 1.25 W | 2.20 W | 3.8 W | 38 | 1350 |
| 8″ water prop | 6.4 N | 397 | 3.66 A | 2.35 W | 0.90 W | 4.5 W | 10.8 | 4760 |
| 6″ water prop (0.1524 m) | 6.4 N | 705 | 3.07 A | 3.13 W | 0.63 W | 6.1 W | 6.1 | 8470 |

The smaller-prop rows assume the same C_T and C_P, which is an estimate. A smaller water prop raises rpm 3.5–6× into the range a sensorless ESC can commutate, and halves the current. At rest total electrical power stays similar, so the benefit there is controllability, not energy. The cost is a second prop and motor set (Naviator-style two layers [A2]), a gearbox [A1, citing Tan, Siddall & Kovač], or a prop change between legs. Loon found low-pitch props better under water and high-pitch better in air [A1].

**The geared drive (R5b, W20), modelled.** TJ-FlyingFish [A38] keeps one motor and one prop per unit and puts a two-speed differential planetary gearbox between them: run forward, the motor drives the prop directly (the air path, 5.1 % loss); run in reverse, through a reduction (12.33 for its motor and prop, chosen with QPROP; 21.3 % loss). Its gearbox weighs 45 g, and the units swivel on their arms (0.6 N·m servos) for yaw and thrust vectoring. On her MN4014 and 15×5 prop the reduction lets the motor turn G× faster at 1/(Gη) of the torque, so the same thrust costs about 1/(Gη) of the current. Moving, that is what lets the prop keep ahead of the water (W19): the direct drive runs out of current at 0.89 m/s.

Top swim speed with the props flat on to the flow (C_dA,v 0.10, the game's SW2), computed for each water ratio:

| G | 1 (direct) | 4 | **5 (chosen)** | 6 | 8 (matched) | 12.33 |
|---|---|---|---|---|---|---|
| Top swim | 0.89 m/s | 1.57 m/s | **1.76 m/s** | 1.92 m/s | 2.20 m/s | 1.54 m/s |
| What binds | 30 A | 30 A | **30 A (duty 0.55)** | 30 A | 30 A and the voltage together | the voltage |
| All 4, flat out | 0.69–0.75 kW | 1.5 kW | **1.84 kW** | 2.2 kW | 3.0 kW | |

(copper at 40–80 °C for the direct drive's range; 80 °C, the worst case, for the rest.) **G 8 is the matched ratio** (TJ's torque-matching criterion, applied to our motor): there the 30 A current and the 22.2 V supply run out together, the fastest drive. It is **not** chosen: drag power grows as v³, so its extra 0.44 m/s costs another 1.2 kW (about 135 A from the 22.2 V pack; in play it cooked the battery to its limit), while at every cruise speed the ratios 4–8 cost about the same: at 0.85 m/s (props flat on) **0.25 kJ/m geared (any G 4–8) against 0.70 kJ/m direct**; at 1.2 m/s 0.51 / 0.46 / 0.44 / 0.43 kJ/m for G 4 / 5 / 6 / 8. **G 5 is the lowest ratio that reaches the level's design top speed (1.76 m/s).**

| G 5 drive vs her props | Direct | Geared G 5 |
|---|---|---|
| Mass (with pod) | 7.085 kg | **7.425 kg** (+4 × (45 g gearbox + 40 g swivel servo)) |
| Air: hover | 0.6943 throttle, 922 W | her table at 0.7209 (the heavier drone), driven through the 5.1 % loss as 0.7415: **1044 W** |
| Air: max T/W | 1.479 | 1.367 |
| Neutral buoyancy | 0 N at half tank | **−1.99 N at half tank** (+0.134 L displaced for +0.34 kg): neutral only with the tank nearly blown |
| Swim 0.8 m/s (level): all 4, I_m, steady motor | 349 W, 20.9 A, 44.4 °C | **145 W, 6.27 A, 35.5 °C** (gear loss 18 W) |
| Swim 1.5 m/s (level) | impossible | 846 W, 18.8 A, 43.3 °C |

At light loads the gear costs more: its no-load loss I₀V_emf rises ×G while the copper saved is small. At rest the geared motor runs warmer below about 5 N per motor, and a 0.3 m/s swim draws 21 W against 16 W direct. The gear pays from a moderate swim up.

---

### 4.7 The Naviator layout: eight rotors in coaxial pairs (refit choice R9, W22)

Rutgers' Naviator [A41] flies and swims on eight rotors in an X8: a counter-rotating pair, one over the other, on each of four arms, the same props in both media, nose down about 70° to swim, negatively buoyant (−4.9 N) so it holds depth on thrust. Its V5 design used the **same motor and prop as her drone** (MN4014, 330 KV, 15×5 [A41: Soni 2016, App. 6.1]). R9 gives her drone that layout: **eight of her branches** (motor, prop, ESC, sink: her model stays symmetric), one battery.

**The pair's interference.** The lower rotor works in the upper one's slipstream, so the pair needs more induced power than two isolated rotors at the same thrust. Momentum theory gives κ_int = 1.414 with both rotors in one plane and **κ_int = 1.2818 with the lower rotor in the upper's fully developed slipstream** (Leishman & Syal, as quoted by [A40]); measured on a closely spaced (0.14 R) Mach-scale pair: +17.8 % upper, +49.0 % lower, 33.4 % mean [A40]; 20–30 % at practical separations [A42]. The Naviator's planes are about two radii apart, so W22 takes 1.2818, applied to the **ideal induced power only** (P_i = T v_i, v_i = −V/2 + √((V/2)² + T/(2ρA)), climb form), never to profile power:
- in water, as extra torque at the rotor's own speed: Q += (κ_int − 1) P_i / ω (`propeller_operating_point(kappa_int)`, `max_water_thrust`);
- in air, as extra electrical power on her table: P(thr_eff) = P(thr) + (κ_int − 1) P_i / (η_ESC η_m) (`coax_air_extra`, `geared_air_throttle`).

**Validation of the water circuit against the Rutgers bench.** Soni [A41] measured an MN4014 330 KV on a 15×5 in water: about **6.2 kgf at about 36 A** (read from his chart). This model, on her MN4014 400 KV with only the torque constant scaled to 330 KV, gives **6.20 kgf** at 36 A (`tests/test_aquatic.py::test_w22_...`). The NV5's measured drag, C_d ≈ 1.02 on 0.063–0.071 m² [A41: Maia 2018, Table 6.1], is C_dA ≈ 0.07 m², between this spec's 0.05 (across the rotor axis) and 0.10 m² (along it) (W10).

| Per drone (standard kit, 33 °C sea) | Her props (4) | **Naviator layout (8)** |
|---|---|---|
| Mass | 7.085 kg | **8.100 kg** (+4 motors, props, ESCs, sinks, potting) |
| Net in water, tank half full | 0 N | **−8.0 N** (holds depth on thrust, as NV5) |
| Most thrust per motor at rest (30 A) | 41.46 N | **33.47 N** (the pair's interference) |
| Top swim, props flat on (C_dA 0.10) | 0.885 m/s | **0.968 m/s** |
| 0.8 m/s: current per motor, battery | 24.7 A, 475 W | **20.9 A, 661 W** |
| Hover in air, per motor | 17.4 N (table) | 9.9 N: **below her table (1.25 kgf)**, so the 0.50 point (F3), ≈ 7 % conservative |

Measured real Naviators swam 0.12–0.27 m/s in steady runs at 23–39 % throttle (NV5) and up to 1.67 m/s (NV4), cruising 0.3–1 m/s [A41].

## 5. Buoyancy, hydrostatics, drag, entry and exit

### 5.1 Refit mass budget

| Item | Δm [g] | Basis |
|---|---|---|
| Remove 4 fans | −80 | cited [S4] |
| Pot 4 motors (≈5 cm³ filled epoxy at 2.0 g/cm³ each) | +40 | estimate |
| Pressure hull: 4″ cast-acrylic tube, 300 mm | +746 | cited [A17] |
| 2 O-ring flanges | +214 | cited, 107 g each [A17] |
| 2 aluminium end caps with through-wall ESC sink mounts | +150 | estimate |
| Ballast system: 400 ml piston tank, pump, valve | +250 | estimate (Loon used 150 ml [A1]) |
| Penetrators, O-rings, vent | +60 | estimate |
| **Total** | **+1380** | **5.705 → 7.085 kg** |

Consequences in air (her S1 table, computed): hover thrust 17.38 N/motor (1.772 kgf), **hover throttle 0.5697 → 0.6943**, hover power **647 → 922 W (+43 %)**, maximum T/W 1.836 → **1.479**. Hover endurance to the 20 % reserve (177.6 Wh) drops from 16.2 to **11.3 min** with her state-of-charge accounting, which also draws the pack's I²R loss (657 and 943 W); on terminal power alone it would be 16.5 → 11.6 min. Avionics excluded, as in her model.

### 5.2 Volume budget and neutral buoyancy

Neutral buoyancy requires V_disp = m/ρ_w = 7.085/1024.7 = **6.914 L**.

| Displacement outside the hull | L | Basis |
|---|---|---|
| Frame, 689 g carbon, ρ ≈ 1550, tubes flooded | 0.445 | estimate density |
| 4 motors (solid volume, ρ ≈ 6000) | 0.100 | estimate |
| 4 props, 4 sinks, wiring, mounts, ballast solids | 0.369 | estimate |
| **Outside solids** | **0.914** | |
| Hull envelope: OD 114.3 mm × (300 + 2×27) mm | **3.632** | computed from [A17] dimensions |
| **Payload pod required** | **2.367** | computed: 6.914 − 0.914 − 3.632 |

The 2.0 kg payload must therefore be a **sealed 2.37 L "rescue pod"** (density 845 kg/m³, positively buoyant), for example a spare dive light, line reel and lift bag. This is a design decision, not a sourced value. The hull internal volume of 2.43 L holds the battery (0.678 L; its 66 × 58 mm section fits inside the 101.6 mm bore), the ESCs, the avionics and the 400 ml tank, so it is feasible.

**Ballast sizing**, with the neutral point at a half-full tank (±200 ml = ±2.0 N), must cover:
- Seasonal density change: 33 → 21 °C changes the neutral volume by **25 ml** (computed).
- Floating with the props clear for a float-and-fly exit: the motors and props must sit above the waterline. Their volume is 0.156 L, and the blown tank gives about +200 ml of reserve, which works only if the props are mounted **above the hull** (top-mounted).
- **Dropping the pod:** the drone loses 2.367 L × 1024.7 = 2.426 kg of buoyancy and only 2.0 kg of mass. It becomes **0.426 kg (4.18 N) heavy** in water, more than the ±2.0 N the tank can trim. The remaining 2.2 N comes from thrust: 0.54 N per motor at 33 rpm, about **2.5 W** in total, most of it the motors' no-load current I₀ rather than the thrust (§4.4). This is a good puzzle beat for the level.

### 5.3 Depth and seals

- Pressure at the Palm seabed (10.5 m) is 106 kPa gauge. Thin-wall hoop stress in the 6.35 mm acrylic wall is about pr/t ≈ 0.95 MPa at 10.5 m and 1.8 MPa at 20 m (computed). The design depth rating is set by **buckling**, not stress. The vendor rates this tube family at **140 m (200 mm) to 70 m (400 mm)**, for submersions under two weeks; the aluminium tube is rated 400 m [A17].
- **Atlantis level depth: 10–20 m**, a safety factor of at least 3.5 even against the 400 mm tube's 70 m rating, a lower bound for the 300 mm tube.
- **Do not use flexible buoyancy** such as a bladder or foam that compresses. A 300 ml air bladder shrinks to 147 ml at 10.5 m and 101 ml at 20 m (Boyle, computed), and that makes depth control unstable. Use a rigid piston tank, as Loon did [A1].

### 5.4 Drag, Reynolds number and terminal speeds

- Re on the 0.65 m frame is 4×10⁵ at 0.5 m/s in water and 4.2×10⁵ at 10 m/s in air (computed). That is the same regime, so keeping C_dA = 0.05 m² for forward motion is defensible (W10). For vertical motion the props and arms present more area: C_dA,v = 0.10 m² (estimate).
- Terminal vertical speed v = √(2ΔF/(ρ C_dA)): with the tank fully blown or full (±2.0 N for the ±200 ml trim of §5.2), **0.20 m/s** at C_dA,v = 0.10 m² (0.28 m/s at 0.05 m²). Ballast alone moves the drone slowly. A breach needs thrust.
- Maximum swim speed with all four motors at 30 A and the thrust horizontal, for a body that stays level (C_dA 0.05): **0.97 m/s** on her props, 1.92 m/s through the G 5 gear (computed with the advance ratio, W19: `max_swim_speed`). Published HAUV values are 0.5 m/s for Loon and 0.3–1 m/s for Naviator [A1, A2]. (The static model before W19 gave 2.5 m/s, §13 row 21.)
- A quadrotor cannot point its thrust while staying level: its thrust is along the rotor axis, so to swim it pitches that axis horizontal (§5.7), and the flow then meets the props and arms flat on, C_dA,v = 0.10 m². Flat out that is **0.89 m/s on her props and 1.76 m/s through the G 5 gear** (§4.6; before W19, 1.80 m/s); the game takes the SW7 moment trim off the thrust limit as well, a little less.
- **Added mass** (W11): m_a = C_a ρ V with C_a = 0.5 (sphere value, estimate), about 3.5 kg. Berkeley attributed their underwater tracking error to under-estimated drag and to the added mass they had neglected [A3].

### 5.5 Water exit (breach)

Two strategies, both supported:

1. **Float-and-fly** (Loon [A1]): blow the ballast, rise at about 0.2 m/s, float with the props clear, then take off as in her model. This needs T/W > 1 + m_water/m. Computed: **T/W = 1.479 dry, 1.466 with 60 g of water and 1.454 with 120 g**, ample.
2. **Dynamic breach** (Berkeley [A3], which breached at about 0.5 m/s): swim up with water thrust, and switch to the air thrust map once the props clear. Momentum alone carries the drone only 1.3 cm at 0.5 m/s or 5 cm at 1 m/s, and lifting the 0.11 m hull clear ballistically would need 1.72 m/s. Thrust must take over through the ventilation zone (W8).

### 5.6 Water entry (gannet vs quadcopter)

Gannets enter at up to **24 m/s** with a streamlined body [A26]. AquaMAV entered at about 9 m/s with its wings swept back [A5]. A flat quadcopter is a slamming plate. An order-of-magnitude impact force, using the half-space added mass of a disk m_a = (4/3)ρa³ and F ≈ m_a v₀²/a (estimate):

| Effective radius a | v₀ = 1 m/s | 2 m/s | 5 m/s |
|---|---|---|---|
| 0.10 m (hull first) | 0.2 g | 0.8 g | 4.9 g |
| 0.20 m (frame flat) | 0.8 g | 3.1 g | 19.7 g |

**Rule for the game:** enter at no more than 2 m/s with the motors stopped (§4.4). Loon's controlled entry took about 25 s and its exit about 13 s [A1]. Folding the arms (R7) reduces the effective area, as the morphing-wing divers do [A4, A5].

### 5.7 Swimming attitude (game assumptions SW2, SW5–SW7, `game/src/physics/swim.js`)

**What the multirotor HAUVs do.** The Loon Copter swims with its **rotors perpendicular to the water surface** (rotor axis horizontal, [A1] §5.2.4, Fig. 12): rotors give roll, pitch, yaw, surge and sway, and heave comes from the ballast (§5.2.4; "Heave can be achieved using the ballast system while the rotors are stationary, or it can be coupled with pitch", §5.2). It gets to that attitude with the ballast, which moves its centre of gravity: the cylinder fills, the vehicle tilts about 90° and submerges (§3.1–3.2); measured, the air–water transition tilts from −13° at 15.9 s to −106° at 26.5 s (about 9 °/s, ballast alone; Fig. 17 left), and the water–air recovery, with the rotors pulsed, from −83° at 12.0 s to near level about 1.5 s later (about 50 °/s; Fig. 17 right). It "tilts quickly" only once fully submerged (§5.2.3). Underwater it holds its commanded angles within ±3° (Fig. 18), with an overdamped yaw step (8°, rise time about 2 s, Fig. 20) "due to water resistance"; its average underwater speed is 0.5 m/s (§2). Wang and Shang [A34] model a multirotor HAUV with the thrust along body z, keep it near vertical through the transition (attitude within ±5°) and use buoyancy plus cascade PID underwater; they give no attitude-rate limit. No source we read gives a rate limit for a quadrotor pitching under water.

**The model.** The velocity autopilot (SW1) asks for a force **F** = (m + m_a)·a_cmd − **D** − (B − W) ŷ, as before. The thrust is **T** = T_b **b** along the rotor axis **b** only (SW2), T_b of either sign (W7), |T_b| ≤ 4 (T_max − ΔT_trim). In open water T_b = **F**·**b**, the projection used by Mellinger and Kumar's quadrotor controller [A32]; next to the surface a vertical error weighs up to 10× a horizontal one (weighted least squares, as in ROV thrust allocation [A33]; SW6). The axis turns toward ±**F̂** at most **45 °/s** (first order, 0.15 s, inside that limit): about midway between Loon's ballast-only 9 °/s and its rotor-pulsed 50 °/s, and under what the rotors could do (the prop discs' damping broadside allows 1.8–5 rad/s for a 9 N·m control moment, estimate), so it is a controller limit. Its sign: the least turn, plus 5× any part of the force that a 135° tilt cap leaves undelivered, plus up to 240° of turn for reversed thrust that pushes along the motion: the props reverse to brake and to sink, not to swim, so the drone swims nose first. Under about 1 N of demand (0.25 N a motor, ~23 rpm, under W7's ~50 rpm floor) it eases to level. Drag is quadratic in body axes (W10 as Fossen's diagonal damping [A33]): **D** = −½ρ|v|[C_dA **v** + (C_dA,v − C_dA)(**v**·**b**)**b**].

Consequences (computed by the model, `game/test/swim.test.js`): holding depth, neutral or not, it sits level (tilt < 0.5°); at a steady swim the tilt is exactly atan(F_h/F_v) of the thrust it needs (light, neutral or heavy; 0.3–1.0 stick); neutral, any steady swim has the rotor axis horizontal (90°), because across the axis nothing balances drag's lift; from rest, full stick pitches it 45° in the first second and about 80° in two (then the first-order tail), and the thrust along the half-turned axis lifts it 1.2–1.4 m on the way (the honest cost of the rate limit; deep water, where the projection is unweighted). Let go at 1.8 m/s, it brakes on drag and reversed props and is level again within 8 s.

**SW6 next to the surface.** Tilting lifts the highest prop: about the centre of mass, a prop c = 0.14 m up the axis and e = 0.23 m (fore-aft lean) to 0.325 m (diagonal) along it ends c cos θ + e sin θ up, at most 0.22–0.24 m more than level. So while the props (level) are less than 0.39 m under the W8 zone (that rise plus a 0.15 m margin; it leaves 0.3 m deeper) the controller keeps the drone level and turns a horizontal demand into a dive of up to 20 N, as Loon submerged before it tilted; asked to climb there, it only climbs (the breach). If a tilted prop reaches the zone anyway, the motors stop (W8 applied to the highest prop).

**SW7 hydrostatic moment.** Every mass and every displaced litre of §5.1–5.2 placed at its part's height in the drawn drone (`render/droneParts.js`, `refitParts.js`; the frame centre 0.26 m above the gear bottom, the hull axis 75 mm and the pod 193 mm below it):

| | Centre of mass | Centre of buoyancy | GB (mass above buoyancy) |
|---|---|---|---|
| Pod aboard, tank half | 0.173 m | 0.153 m | **+2.1 cm** |
| Pod handed over | 0.215 m | 0.198 m | **+1.8 cm** |
| Every kit, tank blown to full | | | +1.6 to +2.2 cm |

The buoyant pod (845 kg/m³) and the hull (mean density about 0.94) hang lowest while the dense motors and frame sit on top, so the refit is **top-heavy**, not bottom-heavy: tilted by θ, buoyancy turns it further with B·GB·sin θ ≤ 1.5 N·m. (Loon placed its ballast cylinder low to put its own centre of gravity under the centre of buoyancy, [A1] §3.2.) The rotors hold it with a differential of up to 1.6 N per motor on a fore-aft lean (2.3 N on a diagonal), taken off the 30 A limit (the most loaded motor stays at 41.5 N). The thermal model is still fed one thrust per motor, the mean (so the battery current is right): flat out that motor runs 39.9 N, 28.9 A, and settles at 56.1 °C, 1.8 K under the most loaded one (41.5 N, 30 A, 57.9 °C); the total I²R heat is 0.13 % above the model's. With the motors stopped (at the surface, where the waterplane keeps it upright) it eases back to level; the slow capsize of a deep cut-out is not modelled.

**Before and after** (the keyboard pilot, three seeds, `game/test/dive.test.js`; steady values from `steadyWater`):

| | Free attitude (old SW2) | Thrust along the rotor axis |
|---|---|---|
| Drawn attitude, flat-out swim | level (0°) | rotor axis horizontal (90°; nose first, up to 135° in a steep dive) |
| Holding depth | level | level |
| Top speed | 2.54 m/s | 1.77 m/s |
| Thrust per motor flat out | 41.5 N (30 A) | 39.9 N mean, 28.9 A (most loaded 41.5 N, 30 A) |
| Steady motor / ESC flat out | 57.9 / 52.0 °C | 56.1 / 50.8 °C |
| Swimming at 1.0 m/s | 6.4 N, 5.7 A, motor 34.2 °C | 12.8 N, 10.2 A, motor 36.1 °C |
| Level, quick / sloppy pilot | 2:51–2:52 / 2:55–3:02 | 3:31–3:32 / 3:35–3:40 |
| Level peaks: motor / ESC / battery | 57.3–58.0 / 51.6–51.8 / 43.0–43.1 °C | 57.3–58.0 / 50.7–51.0 / 43.1–43.2 °C |

The motor peak is set by the air hop before the dive, so it does not change; under water the motors run a little cooler flat out (the trim takes 1.6 N per motor off the mean).

---

### 5.8 Murre Sprint: her drone against a thick-billed murre (W21, game assumptions MR1–MR6, `game/src/sim/murreRace.js`)

**The ask (12/3).** "Set two or three drones to compete, the bird as the baseline: which artificial drone gets closer to the bird?" The challenge is a straight 50 m swim, 2 m down, in the level's sea (§2), against a thick-billed murre (*Uria lomvia*) holding its measured **1.6 ± 0.2 m/s** [B2], i.e. **31.25 s**. The player tunes three things, the only ones whose physics the model can defend:

| Knob | Values | Physics | Why only these |
|---|---|---|---|
| Water props | 6, 8, 10, 12, 15 in, all at her 15×5's P/D | W21 (new), W19 | Larger than 15 in would overlap on her frame (adjacent motors 0.46 m apart). Other pitches need C_T(J), C_Q(J) we do not have |
| Water gear | direct, 3:1, 5:1, 8:1 | W20 (TJ-FlyingFish's η 0.787 at every ratio) | The two-speed gearbox already in the model |
| Pace | 0.5 m/s up to the setup's top speed in 0.05 m/s steps, or flat out | SW1 (the autopilot holds the asked speed) | — |

Rejected: a fairing or any change of C_dA (no sourced drag build-up for her frame, and the props must stay open), and prop pitch (needs measured coefficients at other P/D).

**The drag balance sets the props' advance ratio.** Swimming steadily, props flat on (SW2), the four props' thrust equals the drag: 4 C_T ρ n² D⁴ (1 − J/J₀) = ½ ρ C_dA,v V², and with V = J n D,

  **J² C_dA,v / (8 D²) = C_T (1 − J/J₀)**

so the steady J, and with it the props' efficiency η_p = T V/(Q ω) = k_CT C_T J (1 − J/J₀) / (2π C_Q (1 − c_q J/J₀)), depends **only on the prop diameter**, not on the gear or the speed. Her 15 in props swim at J 0.350, η_p 0.311; the 6 in props at J 0.245, η_p 0.525, next to the fit's peak (J 0.239, η_p 0.526, `propEfficiencyPeak`). A gear only moves the motor's operating point (rpm up, current down); matching the prop to the body is what halves the power:

| Setup (props / gear) | Top swim speed | At 1.6 m/s: battery power | phase current | prop rpm | J | η_p | motor steady |
|---|---|---|---|---|---|---|---|
| 6 in / direct | 2.17 m/s | **633 W** | 16.9 A | 2567 | 0.245 | 0.525 | 41.4 °C |
| 6 in / 3:1 | 1.78 | 711 | 7.9 | 2567 | 0.245 | 0.525 | 41.3 |
| 8 in / 3:1 | **2.55** | 735 | 12.1 | 1665 | 0.284 | 0.496 | 40.6 |
| 10 in / 5:1 | 2.17 | 808 | 11.2 | 1216 | 0.311 | 0.444 | 41.1 |
| 12 in / 5:1 | 2.26 | 945 | 15.7 | 954 | 0.330 | 0.388 | 42.5 |
| 15 in / 5:1 (Atlantis gearbox) | 1.76 | 1341 | 25.1 | 720 | 0.350 | 0.311 | 49.8 |
| 15 in / 8:1 | 2.20 | 1147 | 16.2 | 720 | 0.350 | 0.311 | 43.7 |
| 15 in / direct (her drone) | 0.89 | cannot swim 1.6 m/s | | | | | |

(Every one of the 20 setups is in `game/test/race_reference.json`, from `max_swim_speed` and `steady_water`; the game's sheet matches it to 1e-9.) Burrill [A39] at each setup's top speed, 2 m down, with the blade area scaled by (D/0.381)²: **cavitation never binds**; the closest is the 6 in direct drive at about 85 % of the limit.

**The race.** `MurreRace` steps `swim.js` every 1/120 s (the Atlantis dive's point mass, drag, added mass, autopilot and attitude, unchanged) and `stepHybrid` in "water" every 0.1 s with the averaged inputs, as `hybridDrone.js` does. The three entrants and two tuned setups (`game/test/murreRace.test.js`):

| Setup | 50 m | Battery energy | Cost of transport | Motor / ESC / battery peak |
|---|---|---|---|---|
| Murre (1.0 kg, 1.6 m/s, flying start) | 31.25 s | ~0.84 kJ of food | 1.7 J/(N·m) (food) | — |
| Same props (15 in, direct, flat out) | 59.94 s | 36.8 kJ | 10.6 | 53.1 / 50.4 / 33.4 °C |
| Gearbox (15 in, 5:1, flat out) | 30.63 s | 51.5 kJ | 14.1 | 51.7 / 50.2 / 34.4 °C |
| Water props (6 in, direct, flat out) | **25.20 s** | 37.7 kJ | 10.9 | 49.6 / 49.0 / 33.9 °C |
| 6 in, direct, paced 1.75 m/s | 30.54 s | **23.8 kJ** (the least that wins) | 6.9 | 42.2 / 40.8 / 33.3 °C |
| 8 in, 3:1, flat out (fastest) | 21.73 s | 57.9 kJ | 15.9 | 50.2 / 46.9 / 35.4 °C |

Faster always costs more for a given drive (drag ∝ v², power ∝ v³, the pack's I²R ∝ I²; checked on three drives); the results screen splits the battery energy into the work on the water (drag and the props' wake), motor, ESC, gearbox and battery I²R from `rates_hybrid`. No limit is reached in a 50 m sprint (motor < 55 °C, 30 A never exceeded).

**Why the bird is faster.** Not its propulsor: a gentoo penguin's wing is about 27 % efficient over a wingbeat (quasi-steady, [B4]), the matched 6 in props 53 %. It is **drag**. Its drag at 1.6 m/s cannot exceed what its muscles deliver over the speed (MR5): 0.23 × 27 W / 1.6 m/s = **3.9 N** (5.6 N at +1 SE), a drag area of at most **30 cm²** (0.0030 m²). The drone, props and arms flat on (C_dA,v 0.10 m², W10), drags **131 N**: at least 34× (23× at +1 SE). Mass is the third factor: 7.1–7.4 kg against 1.0 kg. The cost-of-transport column compares food energy (bird, whole-animal metabolism [B1]) with battery energy (drone): not like for like, which the results screen says; even so the best drone costs 6× the bird per newton and metre.

**Validation.** `game/test/raceParity.test.js`: five races (the three entrants, the energy-star race and the fastest) recorded by `record_race.mjs` and replayed through `simulate_hybrid` (`make_race_reference.py`): **worst node temperature 6.7×10⁻⁸ °C, worst relative energy 2×10⁻⁸** (tolerances 0.02 °C, 0.05 %); the Python First Law residual is below 2×10⁻¹⁰ J; the live peaks match the replay to 0.02 °C; the 20-setup grid (top speed, power, current, rpm, J, η_p, motor at 1.6 m/s) to 1e-9 relative. `tests/test_aquatic.py` checks W21 by hand (similarity at her diameter unchanged, J independent of the gear) and the grid's top speeds, power and Burrill. `game/test-browser/murreSprint.test.js` plays it in Chrome.

**Race assumptions (game, not thermal model):**

| # | Assumption | Justification | Effect |
|---|---|---|---|
| **MR1** | Straight 50 m lane, prop discs 2 m down, the level's sea; the drone starts from rest, level, the murre at its steady 1.6 m/s (flying start); a drone not home in 120 s has not finished. | 2 m is below the W8 ventilation zone and SW6's near-surface mode (the minimum prop depth in a race is 1.21 m, tested). No published murre acceleration from rest. | Favours the bird by the drone's run-up: 2.0–2.2 s against swimming 50 m at its pace throughout (e.g. 30.54 s at 1.75 m/s, not 28.57 s); shown, not hidden. |
| **MR2** | The standard kit (filled potting, acrylic hull, tank, rescue pod aboard) with the chosen drive, trimmed neutral by the tank (`neutralFill`). Water props have her props' mass and volume. | The Atlantis kit; the pod makes it neutral at half tank (§5.2). | The geared kit is heavy at half tank: the tank is almost blown (fill 0.004). Prop mass differences (a few grams) neglected. |
| **MR3** | The pilot steers straight down the lane and holds depth with the climb stick at 1.0 (m/s)/m of error. | SW1 holds a velocity, not a depth: pitched over, the drone drifted up 0.6–1.4 m in a race. Gains 2 and 3 were slower. | Depth within 0.8 m (0.4–0.8 m during the pitch-over), never in SW6's mode. |
| **MR4** | The drone starts heat-soaked at the sea's 33 °C. | It waited in the water on the line. | Peaks are sea + race heating only. |
| **MR5** | The murre's drag at 1.6 m/s ≤ η_muscle P_met / v with η_muscle ≤ 0.23 [B3] and P_met = 27 ± 12 W while diving [B1]; every other loss (wing efficiency [B4], basal metabolism, keeping warm, buoyancy work) only lowers it. | No measured murre drag was obtainable (frozen birds had 2–6× the drag of cast models [B6]). An upper bound is what the comparison needs. | A bound, not a value: the true drag is likely well under 3.9 N. [B1]'s 27 W is the constant-dive-cost model (ΔAIC 3.09, not the best-ranked). Starling muscle [B3] stands in for murre muscle. |
| **MR6** | Stars: swim the 50 m; beat 31.25 s; beat it on ≤ 25.0 kJ, 5 % over the least energy any offered setup needs to win (23.83 kJ, 6 in direct at 1.75 m/s). | A game tolerance. A sweep of every setup and pace (`murreRace.test.js`) finds one winner under budget and no race within 1 % of it. | Changes to the model move the least win; the test fails rather than the star silently changing. |

### 5.9 Plunge dive: the AquaMAV against a northern gannet (assumptions PD1–PD9, `aerotherm_model/plunge.py`)

**The question.** Why can a gannet dive 10 m on its momentum when the only drone built to plunge-dive like one, Imperial College's AquaMAV [A5], stops within about a metre? Both fold their wings and hit the water at 20–30 m/s. The answer is not the shape. Both have **the same drag area**. It is the mass. The model follows both dives from the fold to the stop, closes the First Law at every stage and counts the entropy that the dive generates.

**The divers.**

| | AquaMAV [A5] | Northern gannet |
|---|---|---|
| Mass | 0.2013 kg (Table 1) | 2.89 kg (Bass Rock adults, n = 40 [B7]) |
| Displaced volume at the surface | 0.265 L (Table 4: 265 g of fresh water), rigid | 2.82 L of tissue (PD7) + 0.58 L of air (PD8), the air squeezed by depth (PD5) |
| Net buoyancy at the surface | +0.69 N (it floats, [A5] §6.2) | +5.8 N; +2.8 N at 11 m |
| Water drag, wings folded | C_D 0.0312 on 0.056 m², **C_DS = 0.00175 m²** (flume, Table 3) | **C_DS = 0.00141 m²**, fitted to the measured 11 m momentum ceiling [B8] (PD9) |
| Air drag, wings folded | C_D 0.0410 on 0.056 m² (wind tunnel, Table 3) | the same C_DS as in water (PD9) |
| Added mass, axial (Lamb [A43]) | k₁ 0.021 (fineness 10, PD4) | k₁ 0.045 (fineness 6, PD4) |
| How the dive starts | level flight at 10 m/s (its cruise, Table 2), wings folded at height h ([A5] §6.1) | from rest, straight down, at height h (the convention behind the 24 m/s of [A26]) |

**The equations.** Four stages, each with its energy balance:

1. **Air**, a 2-D point mass with drag and no lift (PD2): m dv/dt = m g − ½ ρ_a C_D,a S_a |v| v, with ρ_a from the ideal gas at the air temperature (PD6). Energy: m g h + ½ m v₀² = ½ m v_e² + W_air.
2. **Entry**, von Kármán's momentum theory [A44] (PD4): the body sets the added mass m_a = k₁ ρ_w V moving, so (m + m_a) v₁ = m v_e and E_slam = ½ m v_e² · m_a / (m + m_a) is lost in the splash.
3. **Water**, along the straight entry path at angle γ (PD3): (m + m_a) dv/dt = (m − ρ_w V(z)) g sin γ − ½ ρ_w C_D S v², until v = 0 (it then floats back up). With constant buoyancy this integrates in closed form: with b = (ρ_w V − m) g sin γ / (m + m_a) and k = ρ_w C_D S / (2(m + m_a)), d(v²)/ds = −2b − 2k v², so **z_max = sin γ · ln(1 + k v₁² / b) / (2k)**.
4. **Boyle's law** for the bird's air (PD5), isothermal at the sea's temperature: V(z) = V_body + V_air p_atm / (p_atm + ρ_w g z); the buoyancy work to depth z is ρ_w g V_body z + p_atm V_air ln(1 + ρ_w g z / p_atm) (the gas's isothermal compression work).

The ledger, start to stop: **m g h + ½ m v₀² = W_air + E_slam + W_water + W_buoy(z_max) − m g z_max**. All of W_air, E_slam and W_water end as internal energy of the air and the sea: the process is irreversible, and with both as constant-temperature reservoirs the entropy generated is **S_gen = W_air / T_air + (E_slam + W_water) / T_sea**. The buoyancy work is stored. Most of it is returned as the diver floats back up, and the rest goes to the compressed air, which also gives it back on the way up.

The depth scale is the e-folding length L = 2 m / (ρ_w C_D S): **0.22 m for the AquaMAV and 4.0 m for the gannet**. With the same drag area, a body 14× heavier coasts about 14× further, the scale argument [A5] §7.2 makes in words.

**Results** (Bass Rock in August: sea 14 °C, 34.5 g/kg, ρ_w 1025.9 kg/m³; air 18 °C, ρ_a 1.212 kg/m³ [B10, B11]; `tests/test_plunge.py`):

| Fold height | AquaMAV: entry speed, angle | AquaMAV depth (time) | Gannet: entry speed | Gannet depth (time) | Ratio |
|---|---|---|---|---|---|
| 5 m | 13.3 m/s, 46° | 0.48 m (0.47 s) | 9.9 m/s | 5.89 m (2.42 s) | 12.4 |
| 10 m | 16.0 m/s, 57° | 0.57 m (0.44 s) | 14.0 m/s | 7.48 m (2.69 s) | 13.1 |
| 20 m | 20.0 m/s, 66° | 0.66 m (0.42 s) | 19.8 m/s | 9.10 m (2.93 s) | 13.7 |
| 30 m | 23.0 m/s, 71° | 0.71 m (0.41 s) | 24.2 m/s | 10.05 m (3.05 s) | 14.1 |
| 45 m | 26.3 m/s, 75° | 0.76 m (0.41 s) | 29.5 m/s | 11.00 m (3.16 s) | 14.6 |

Raising the fold height nine-fold buys the AquaMAV 0.28 m. The depth grows only with the logarithm of the entry energy.

The energy ledger for a fold at 20 m:

| | AquaMAV | Gannet |
|---|---|---|
| Start: m g h + ½ m v₀² | 49.6 J | 567.0 J |
| Air drag W_air | 9.14 J | 3.33 J |
| Slam E_slam | 1.10 J | 29.11 J |
| Water drag W_water | 38.86 J | 496.86 J |
| Buoyancy work − gravity work in the water | 0.46 J | 37.72 J |
| First Law residual | 1×10⁻⁸ J | 5×10⁻¹² J |
| Entropy generated | 0.171 J/K | 1.843 J/K |

**Validation.**

| Check | Model | Source |
|---|---|---|
| AquaMAV terminal dive speed | 37.5 m/s (15 °C air) | 36.6 m/s with residual lift, 39.9 m/s without [A5] §6.1 |
| AquaMAV entry speed from 100 m, level start at 8–18 m/s | 32.6–32.8 m/s | about 33.7 m/s, read off [A5] Fig. 13a (within 4 %) |
| AquaMAV stop | 0.40–0.86 m for 5–36.6 m/s impacts (vertical) | "within approximately 1 m"; speed brings "no significant increase in dive depth" [A5] §6.2 |
| AquaMAV depth against [A5]'s own simulation, 90°, fresh water, no added mass | 0.57 / 0.73 / 0.83 m at 10 / 20 / 30 m/s | 0.81 / 0.98 / 1.08 m read off Fig. 14b. [A5] simulated with its wind-tunnel coefficients and notes that the flume measured more drag (§7.1). One C_D, 0.0215, reproduces its curve within 6.5 % over 10–35 m/s, so the difference is the coefficient, not the equations. |
| Gannet entry from 30 m | 24.2 m/s | "up to 24 m/s" [A26] |
| Gannet momentum ceiling | 11.0 m from 45 m (the fit) | "never reached depths > 11 m" on momentum [B8] |
| Gannet, higher starts | +2.2 m (21 %) from 40 to 105 m | starting above 40 m "gains little extra depth" [B8] |
| Gannet descent speed | mean 2.4–3.5 m/s (5–45 m folds) | 2.87 ± 1.53 m/s (Cape gannets, momentum phase) [B9] |
| Gannet drag coefficient | C_D 0.17 on the frontal area of its equivalent spheroid | a feathered 20° projectile C_D ≈ 0.3, feathers about doubling a smooth body's [B12] |
| Gannet buoyancy | +2.8 N at 11 m | birds glide back up on their buoyancy [B9] |

Numerics: RK4 at 1 ms in the air and 0.1 ms in the water, with the last step cut to land exactly on the surface or the stop (bisection). The water phase matches the closed form to 1×10⁻⁷ (relative). The air phase reproduces free fall exactly with no drag and the terminal speed to 1×10⁻⁶. The First Law closes to 1×10⁻⁸ of the kinetic energy.

**Assumptions:**

| # | Assumption | Justification | Effect |
|---|---|---|---|
| **PD1** | Wings fold instantly at the fold height. An impact less than 0.5 s after the fold command meets open wings. | [A5] §5.1 treats the retraction as a step and measured it at under 0.5 s. | An open-wing impact broke a wing hinge in [A5]'s flight tests (§8). |
| **PD2** | In the air the folded diver is a point mass with drag and no lift. | Folding cuts the AquaMAV's lift by 92 % ([A5] §6.1); its residual lift changes the terminal speed by 8 % (36.6 vs 39.9 m/s). | The speed at entry agrees within 4 % (Fig. 13a). The path is 10–20° steeper and the range about 30 % shorter than [A5]'s 3-DOF dives (Fig. 13b–c, −59° to −67° at 100 m). |
| **PD3** | In the water the diver keeps its entry direction. | [A5] §6.2: the lifting surfaces "keep dive paths fairly straight while the vehicle has some speed". | At slant entries [A5]'s vehicle pitches nose down at the end and goes deeper than a straight path. For a 30° entry our depth is about 40 % shallower than its Fig. 14b. Gannets enter steeply. |
| **PD4** | The added mass is Lamb's axial value for a prolate spheroid of the body's volume and an estimated fineness (AquaMAV 10, gannet 6), and it is set moving at entry (von Kármán [A44]). | Standard slender-body hydrodynamics. [A5] neglected it (§7.1). | Fineness 6–20, or no added mass at all, moves the AquaMAV's depth 2–4 %. The air cavity a real entry drags down [A26] is not modelled. |
| **PD5** | The bird's air is compressed isothermally (Boyle) at the sea's pressure; the AquaMAV's hull is rigid and its tail tank stays empty. | The air is in close contact with water and tissue; the tank fills far slower than a dive lasts ([A5] §6.2). | Buoyancy falls from +5.8 N to +2.8 N at 11 m. |
| **PD6** | Air is a dry ideal gas at the air temperature. | Standard. | Humid air is under 1 % lighter. Air drag is small anyway: 0.7 % of the gannet's speed from 45 m. |
| **PD7** | The gannet's tissue is neutrally buoyant, so all its buoyancy is air. | [A5] §7.2: both divers are "near to the density of water". No measured gannet density was found. | Sets V_body = m/ρ_w. Any mismatch is absorbed by the PD8 air volume, and so by the PD9 fit. |
| **PD8** | Air in the plumage and air sacs: 0.2 L per kg at the surface. | No gannet value was found ([B13], the standard source for diving birds, could not be read); mass-specific plumage air falls with body mass in ducks [B14]. An estimate. | Refit for 0.05–0.4 L/kg, the depth from 20 m moves at most 0.5 m (6 %), and the gannet always dives more than 10× deeper than the AquaMAV (tested). |
| **PD9** | The gannet's folded drag area, the same in air and water, is fitted so that a vertical fall from rest from 45 m reaches the measured 11 m momentum ceiling [B8]. | No whole-gannet drag has been measured. Fitting to field depths is the MR5 approach (an observable bounds the unknown). The 45 m start is the top of the 5–45 m range [A26]; [B8] found higher starts add little. | C_DS 0.00141 m² (C_D 0.17 on the frontal area). The fit is checked against two observations it was not fitted to: the descent speed [B9] and the feathered-projectile C_D [B12]. |

**The game's challenge** (`game/src/sim/plungeDive.js`, drawn by `game/src/ui/plungeDive.js`). The player picks a fold height (5, 10, 15, 20, 30 or 45 m), flies the AquaMAV level at its 10 m/s toward a sample buoy off Bass Rock and folds its wings with one key. A gannet folds at the same moment from the same height, straight down from rest. Both dives are this section's model, computed once per height (`game/src/physics/plunge.js`, a line-for-line port held to the Python within 10⁻⁹ by `game/test/plunge.test.js`) and played back in real time. The fold decides only where the dive starts, never how it goes. The results show both divers, the depth at every height, and each dive's energy ledger and entropy.

| # | Game rule | Why |
|---|---|---|
| **PL1** | The buoy is 70 m ahead at the start. A drone 10 m past it with its wings still open has missed. | 7 s of approach at 10 m/s. The dive lands 9.9–27.7 m ahead of the fold (5–45 m), so every height can reach the buoy. |
| **PL2** | "On target": the AquaMAV hits the water within 3 m of the buoy. | At 10 m/s that is a 0.6 s window for the fold. |
| **PL3** | "A sample": the dive reaches 0.60 m. The third star asks for both from the lowest height that can (15 m). | 0.60 m lies between the model's depths from 10 m (0.57 m) and 15 m (0.63 m), so the height matters. The lowest height is the least energy spent: a dive from 45 m spends 2.5 times the energy of one from 15 m for 0.13 m more depth. |

The rules change no physics. A miss records nothing.

---

## 6. Wet exit: evaporative cooling and extra mass

### 6.1 Model

Evaporation uses the heat/mass-transfer analogy (Chilton–Colburn [A14]; Lewis relation [A10]):

  h_m = h/(ρ c_p Le^{2/3}),  Le = α/D_AB = 2.21×10⁻⁵/2.6×10⁻⁵ = **0.85**   (D_AB for water vapour in air at 298 K [A10])
  m″ = h_m [ρ_v,s(T_s) − ρ_v,∞],  ρ_v,s = 0.98·p_sat(T_s)/(R_v T_s)   (0.98 = seawater vapour-pressure lowering at 40 g/kg [A8])
  q″_evap = h_fg,w(T_s)·m″   [A8 Eq. 54]

m″ is a flux of water **vapour**, so the latent heat is the pure-water value per kg evaporated. Sharqawy's Eq. 37, h_fg,sw = h_fg,w(1 − S/1000), is per kg of *seawater* and would understate the cooling by 4 % here. The salt stays behind (W16).

Here h is the node's air-side h from her model: Saemi for the motor, the passive h for the sink (with fans kept, R2b, the sink's effective h = G_sink/A). The analogy is applied to the same conductance as the sensible heat (h on her lateral area A_lat for the motor, h on her sink area), and at the surface temperature: for the motor that is the can, behind R_seal (§3.4). The film mass is a state, dm_f/dt = −m″A, and evaporation stops when it reaches zero (a solver event in Python, a split RK4 step in JS). The latent heat is counted in "rejected heat", so the First Law still closes. No condensation is modelled (m″ ≥ 0).

### 6.2 Numbers (computed)

- **Wet-bulb temperature of the level's air (41.9 °C, dew point 27.2 °C, Dubai's August): 30.2 °C.** A wet part can cool **below** the air temperature until it dries.
- **Motor** (h = 288 W/(m²K) at refit hover): at T_s = 45 °C, h_m = 0.270 m/s, m″ = 10.6 g/(m²s), q″_evap = 25.3 kW/m² (123 W on A_lat) against 0.89 kW/m² sensible. Locally, a 0.1 mm film **lasts 9.5 s at 45 °C and 3.6 s at 60 °C**. The whole motor holds 0.80 g (0.1 mm over its 80 cm² surface; 1.91 kJ, a 22 K drop at most of the 86 J/K potted node), which evaporates through the 48 cm² A_lat conductance at the can temperature, so in the lumped model it lasts longer: **about 44 s** after the RC-8 exit.
- **Heat sink** (passive h = 5 W/(m²K), fans removed): at 50 °C, q″_evap = 628 W/m² against 41 W/m² sensible, **15×**. Because h is low, the sink's film evaporates slowly. A 0.1 mm film (1.19 g) lasts minutes and carries the ESC heat while it lasts.
- **Retained water** (estimate): 0.05–0.2 mm on about 0.6 m² of wetted area gives **30–120 g (0.4–1.7 % of the mass)** and a hover-throttle change of +0.002 to +0.009. The weight effect is negligible. Capillary bridging between fins (s = 4.6 mm, a little under 2× the 2.7 mm capillary length of water) could hold more on the sinks (W16).

### 6.3 Effect on a mission (`simulate_hybrid`, §10.1 RC-8)

After a 120 s swim, the motor limit (80 °C) in the second air leg arrives **152 s after exit with the film and 124 s without it, about 23 % more air time** (the second leg run to 300 s; within RC-8's 150 s leg the wet motor peaks at 79.8 °C and never reaches the limit). At 420 s the ESC is 47.4 °C with the film against 57.2 °C without (the sinks are still wet: 0.99 of their 1.19 g remain). Salt residue is left on the parts (not modelled).

---

## 7. Battery in a sealed hull

**Thermal path.** Her model is battery → air with h = 5 W/(m²K) on A_b = 0.0516 m², G = 0.258 W/K. In the refit, the battery sits in the internal air of the hull, so the path becomes battery → internal air (her h = 5) → wall → outside:

| Configuration | R_wall [K/W] | Outside | G_air [W/K] | G_water [W/K] |
|---|---|---|---|---|
| Her open drone | — | h = 5 | 0.258 | — |
| **Acrylic hull, 6.35 mm, k = 0.19** [A20] | 0.300 | air h = 5 / water natural h = 362 | **0.174** | **0.238** |
| Aluminium hull, k = 167 [A21], plus 1 mm 3 W/(m K) pad on the 177 × 66 face | 3.4×10⁻⁴ (+ pad 0.029) | same | see note | see note |

Note on the aluminium-and-pad option: a pad on the large face pulls heat **through the cell stack** (through-plane). Li-ion cells are strongly anisotropic, with through-plane conductivity about two orders of magnitude below in-plane [A29]. Through-plane conduction gives R ≈ H/(3 k_⊥ A) ≈ 2–10 K/W for k_⊥ = 0.2–1 W/(m K) (estimate), so the pad gains little: G_water ≈ 0.1–0.5 W/K. A pad on the **side faces** (in-plane path) could reach about 1–5 W/K (estimate). The lumped battery node is invalid for strong coupling: the Biot number with pad coupling is about 6. **Baseline: acrylic hull, battery free in the internal air.**

**Consequences (computed):**
- In air at refit hover: I = 41.5 A, Q_b = 20.7 W, +0.83 K/min with the hull nearly adiabatic. From the 41.9 °C start, the 55 °C limit is about 16 min of hover away. The level's air legs (≤ 2.5 min each) add roughly 2 K per leg.
- In water: I_batt < 1.3 A at swim speeds, so Q_b < 0.02 W and **the battery simply stops heating**. It does **not** cool in practice: τ = C_b/G = 1496/0.238 = **6285 s (105 min)**. "Dive to cool" works for the motors and ESCs, not for the battery.

**Safety notes (cited).** If seawater floods a lithium battery compartment, electrolysis at the terminals releases **hydrogen and chlorine**, an explosive and toxic mix in a closed volume. Insulating the terminal surfaces is an effective mitigation [A28]. The spec therefore requires a leak sensor and a vent or purge port (the vent is already in the mass budget), insulated terminals and a dry-hull check before every dive. Game rule: a hull breach is an immediate abort (surface and power down).

---

## 8. The waterproof refit: components and honest trade-offs

| # | Swap | Δmass | Thermal effect in air (41.9 °C, 0.694 throttle) | Thermal effect in water | Other trade-offs | Basis |
|---|---|---|---|---|---|---|
| R1a | **Pot motors, filled epoxy** (k 1.0, 0.5 mm) | +40 g | R_seal 0.166 K/W: G_m 1.394 → 1.132 W/K; steady motor **82.0 → 91.3 °C**; time to 80 °C **161 → 112 s** (with the potting's 11 J/K, W18) | G_m 2.1–4.5 W/K; 80→45 °C in **51 s** | Required for seawater; potted stators are industry practice [A16] | computed; k cited [A18] |
| R1b | Pot motors, unfilled epoxy (k 0.2) | +40 g | R_seal 0.83 K/W: steady motor **128 °C**; 80 °C in **77 s** | G_m ≈ 1.1 W/K | Cheaper but runs much hotter in air | computed; k cited [A19] |
| R2 | **Sealed ESC dry box** in the hull; fans removed; sinks through the end cap, fins wet | −80 g fans (box is the hull) | Her passive branch: G_sink **0.142 → 0.0596 W/K**; ESC reaches 85 °C at **328 s** (with fans: **550 s**) | G_sink 4.3–17 W/K; ESC 85→45 °C in **25 s** | Saves up to 1.9 W of fan power; no fan to corrode | her engine, computed |
| R2b | Keep IP68-rated fans (not Noctua) | ≈0 (estimate) | Keeps her forced-air path | Fans must be stopped (an air fan in water stalls or overloads) | Corrosion, seals; no sourced IP68 fan data in her files | estimate |
| R3a | **Acrylic hull 4″ × 300 mm** | +1110 g incl. flanges and caps | Battery G 0.258 → 0.174 W/K | Battery G 0.238 W/K (τ 105 min) | Light, see-through; rated 70–140 m | [A17], [A20] |
| R3b | Aluminium hull 4″ × 298 mm | +260 g more than R3a | Same internal-air limit | Same, unless the battery is side-padded (§7) | Rated 400 m; heavier: hover throttle +≈0.020 (computed from the S1 thrust slope) | [A17], [A21] |
| R4 | **Ballast piston tank 400 ml + pump** | +250 g | +≈0.020 hover throttle (already in the 0.6943) | 6 W while pumping (Loon [A1]; in the energy balance, W17: 120 J per full flood or blow); allows hover at zero rpm | Silent zero-rpm hover (no silt-out in caves); positive buoyancy as a failsafe; float-and-fly exit. **Power saving is small for this large-prop drone:** holding depth on thrust alone, without hull or tank, costs only **16.6 W** (§10.1 RC-3) | computed |
| R5 | Keep 15×5 props (one set), direct | 0 | none | 94–400 rpm; needs a sensored/FOC ESC; **top swim 0.89 m/s** (the props' advance ratio and 30 A, W19); 349 W at 0.8 m/s | Simplest (Loon, Naviator approach [A1, A2]) | §4.3, §4.6 |
| R9 | **Naviator layout: 8 rotors in coaxial pairs** (Rutgers [A41]; W22), 8 of her branches on one battery | +1.015 kg (4 motors, props, ESCs, sinks, potting) | Hover below her table per motor (0.50 point, F3); more power in all (8 motors, interference) | **Top swim 0.968 m/s**; 33.5 N a motor at 30 A; at 0.8 m/s 20.9 A, 661 W; holds depth on thrust (−8 N) | Weight; a second set of motors to seal; the pair's interference (κ_int 1.2818) | §4.7 |
| R5b | **Two-speed gearbox, water gear G 5** (TJ-FlyingFish [A38]; W20), units swivel to steer | +340 g (4 × 45 g gearbox [A38] + 4 × 40 g servo, estimate) | Hover 922 → 1044 W (+0.34 kg and the 5.1 % air-path loss); T/W 1.367 | **Top swim 1.76 m/s**; at 0.8 m/s 145 W (vs 349 W), 6.3 A, motor steady 35.5 °C (vs 44.4 °C); gear loss 21.3 % to the sea; warmer than direct below ~5 N per motor | Complexity; 1.99 N heavy at half tank; motors 5× faster, easy for a sensorless ESC | §4.6 |
| R6 | Prop guards (cave) | +≈200 g (estimate) | Hover throttle +≈0.016 | Protects props and line; more drag | Safety near the diver and the guideline | estimate |
| R7 | Folding ("origami") arms | servo ≈6.5 g each (AquaMAV used a 6.5 g servo [A5]) + hinges and seals (estimate) | Small | Smaller frontal area and span in caves; softer entry (§5.6) | Mechanism and seal risk; not modelled thermally | [A4, A5] |
| — | Drop the 2 kg payload underwater (deliver the pod) | −2.0 kg for the exit flight | Hover throttle **0.5085**, 523 W; motor steady **74.6 °C** (never reaches 80) | Drone becomes 0.426 kg heavy in water (§5.2) | The mission itself relieves the thermal problem | computed |

Overall **the refit makes the drone worse in air and much better in water**: in air it is heavier, has no fans and has an insulating seal on the motors; in water every node except the battery gains 2–300× in conductance and propulsion heat drops sharply.

---

## 9. Assumptions W1–W22

Each assumption gives a justification and its expected error or effect. F1–F8 from `flight.js` still apply in air.

| # | Assumption | Justification | Expected error / effect |
|---|---|---|---|
| **W1** | Her air model (model.py, S1 table, η_m = 0.75, η_e = 0.97, air properties at 25 °C) is used unchanged in every air leg; the refit only changes masses, the fan count (passive) and adds R_seal and the hull path. | Engine of record; parity with the website. | Inherits her documented uncertainties; the refit terms are additive and testable. |
| **W2** | Seawater properties from Sharqawy et al. Eq. 8, 9, 13, 22–23, 37, 54 at S = 40 g/kg; practical and absolute salinity treated as equal. | Recommended correlations [A8]. | ±0.1–3 % per property; S_A = 1.0047 S_P changes ρ by < 0.02 %. |
| **W3** | Sea temperature is uniform with depth (33 °C), and the cave is in thermal equilibrium with the open water. A cave's air pocket is at the sea's temperature and saturated (RH 100 %, `cave_air()`), so a wet part there does not evaporate below the air temperature (wet-bulb = dry-bulb, 33.00 °C), and, with every part at or above 33 °C, nothing condenses. | August Gulf water is well mixed to 28 m [A24]; the cave is fictional. | Design range 30–36 °C. Every water-side ΔT scales with (T_part − T_sea), so a ±3 K sea change moves the steady part temperatures by ±3 K. |
| **W4** | Prop C_T and C_Q are the same in water as in air (Reynolds similarity), with an uncertainty factor k_CT ∈ [0.73, 1]. | Blade Re 1.2×10⁵ vs 1.8×10⁵ (§4.1); Loon measured a 0.73 ratio [A1]. | Current per newton is uncertain by up to ~27–37 %; copper heat up to ×1.9 at worst. |
| **W5** | Motor and ESC losses in water use the circuit model with k_cal = 1.643 and R_esc = 39.7 mΩ, calibrated for continuity at her hover point; I₀ is taken as constant with speed. | Constant efficiency is physically wrong when shaft power → 0 at finite torque. | k_cal ∈ [1, 1.643]: water motor heat −39 % to 0 %. The I₀ speed dependence is negligible below 300 rpm (iron loss < 0.5 W). |
| **W6** | Motor water h = max(Becker rotation, Churchill–Bernstein crossflow at the induced velocity, Churchill–Chu natural at the can temperature) on her lateral area; Becker's Re taken as ωD²/(2ν). The swim speed's crossflow over the can is not added. | Becker was measured in water [A13]; her non-additive convention. | The Re definition changes h_rot by 1.6×, but G_m by only 10–23 % (10 % at the 30 A limit, 23 % at 0.5 m/s), because R_seal dominates. Becker's range is Pr 2.2–6.4 and Re 1000–46 000: the February check (21 °C, Pr 7.0) and her props' swims above ~0.78 m/s (Re up to 5.3×10⁴ at 0.9 m/s, W19) are mild extrapolations, which the model flags (`motor_correlation_in_range`); the geared drive's 5× faster can is a larger one (W20). Ignoring the swim speed over the can is conservative (at 0.5 m/s it would raise G_m by about 40 %). |
| **W7** | The ESC can commutate and control torque down to about 50 rpm (sensored or FOC ESC). | Needed for her props' 94–400 rpm operating range (§4.4); the geared drive's motors turn 5× faster. | If false, a minimum rpm floor or dedicated props (R5b) is needed; the energy effect is small and the control effect is large. |
| **W8** | Ventilation zone: with the props within R = 0.19 m of the surface, water thrust is not modelled; the game scripts the transition (timed switch, as Berkeley did [A3]). | No validated ventilation model exists for this case [A3, A27]. | Affects only the 1–3 s transition. |
| **W9** | Underwater dynamics: point mass with buoyancy ρ_w g V, weight, thrust vector, quadratic drag and added mass; no free-surface wave forces. | Same level as F1/F4 in air; Berkeley used the same form [A3]. | Tracking-level fidelity, as in her flight game. |
| **W10** | Forward C_dA = 0.05 m² (her F4) in water; vertical C_dA,v = 0.10 m² (estimate). In the game these are body axes: across and along the rotor axis (SW2, §5.7). | Same body and Reynolds regime (§5.4). | Drag ±50 %: swim power and current scale with it, and temperatures change < 1 K at swim speeds. |
| **W11** | Added mass m_a = 0.5 ρ_w V ≈ 3.5 kg. | Sphere value; Berkeley's discrepancy note [A3]. | Affects acceleration only, not steady states. |
| **W12** | Potting is a single 0.5 mm layer over the stator; the flooded gap's own resistance is neglected. | Industry practice [A16]; layer thickness is an estimate. | R_seal ∝ t; 0.25–1.0 mm gives 0.08–0.33 K/W with filled epoxy. |
| **W13** | ESC heat in water is ∝ I_m² (conduction-dominated). | Calibrated to her 3 % at hover. | If switching (∝ I) dominates, water ESC heat is up to about 2× higher at 2–6 A, still < 3 W. |
| **W14** | Air properties stay at her 25 °C values in the level's 41.9 °C air. | Parity with the validated engine. | Real ρ at 41.9 °C is 1.105 (−6.7 %), so the true hover power is about +3.5 % (P ∝ ρ^{−1/2}) and the real air legs run slightly hotter than modelled. |
| **W15** | No solar radiation and no avionics or hotel load (same as her model). | Model scope. | Under water the hotel load (lights, sonar, computer) **can dominate** endurance on slow legs: propulsion takes 16–71 W at 0.3–0.5 m/s on her props (but 349 W at 0.8 m/s, W19). A parked drone in the Dubai sun starts hotter than 41.9 °C. |
| **W16** | Wet exit: a 0.1 mm film (nominal 1000 kg/m³) on the whole motor and sink surfaces (range 0.05–0.2 mm), set when a part leaves the water and cleared when it goes under; it evaporates through her convective conductance at the surface temperature (§6.1); no salt crust and no rise in film salinity; prop wash does not shed the motor film. | Order-of-magnitude film thickness; no published HAUV data. | The film delays the motor limit by +28 s (RC-8, 122 → 150 s after exit; AV12: +30 / −15 s at 0.2 / 0.05 mm); it scales roughly linearly with film thickness. Upper bound for the motor (spin-off), possibly a lower bound for the sink (capillary bridging). |
| **W17** | Ballast pump: **6 W while it runs** (Loon's pump [A1]), the fraction of each step it runs given by the game (SW4: 20 ml/s, inlet wet). It draws from the battery (raising the current and the pack's I²R); the pump sits in the flooded tank outside the hull, so its whole draw, motor heat and hydraulic work (≤ p·V̇ = 2.1 W at 10.5 m), leaves to the sea at once and is counted in the rejected heat: no node is heated. | Loon's measured pump power; the tank is outside the hull (§5.2 budgets its mass as an outside solid). | Thermally negligible: a full 400 ml flood or blow is 20 s and 120 J; the battery's I²R rises from 122 to 143 mW at a 0.5 m/s swim. Energetically small: while it runs it adds 8 % to a 0.5 m/s swim's draw (71 → 77 W). |
| **W18** | Potting heat capacity: the **10 g of epoxy per motor** (§5.1) at **c_p = 1100 J/(kg K)** adds **11 J/K (+14.7 %)** to the motor node (her 75 J/K). It is lumped with the stator: the layer's own time constant R_seal·C_pot = 0.166 × 11 = 1.8 s is far below the potted motor's 76 s in air. | Cited epoxy potting compounds span 907–1400 J/(kg K) [A35, A36]; 1100 is mid-range (estimate). | Refit motor to 80 °C in 41.9 °C air: 98 → 112 s (110–116 s over the cited c_p range, AV12); water cool-down 80 → 45 °C: 44.6 → 51.1 s. |
| **W19** | **The props' advance ratio:** the water comes into the props at the swim speed along their axis (`WaterInput.advance`, default the swim speed; the game passes its speed along the thrust), J = V/(nD). Thrust falls linearly to zero at J₀ = 0.40, C_T(J) = C_T,0 (1 − J/J₀), and torque by 55 % there, C_Q(J) = C_Q,0 (1 − 0.55 J/J₀). At J = 0 the static model is unchanged. | Measured low-pitch props, UIUC database [A37]: four 11×4 props (P/D 0.36) reach zero thrust at J 0.37–0.49 (mean 0.435) with C_P down 48–60 %; scaled by P/D to the 15×5 (0.333): J₀ = 0.435 × 0.333/0.364 = 0.40. Linear C_T(J) is the standard first-order fit to such data. | A drag-balanced swim runs at J = 0.372, 3.8× the static rpm and current (0.5 m/s: 212 rpm, 8.9 A, not 56 rpm, 2.4 A); her props top out at 0.97 m/s level, 0.89 m/s props flat on (was 2.5 / 1.8). J₀ ±0.05 (about the UIUC spread): top speed −9 / +8 % (direct 0.81–0.96, geared 1.60–1.90 m/s). Water's higher blade Re than the UIUC air tests probably makes J₀ slightly larger (conservative). Becker's Re for the can is extrapolated above ~0.78 m/s on her props (W6, AV13). |
| **W20** | **Geared drive (R5b):** a two-speed differential planetary gearbox per motor, as TJ-FlyingFish [A38]: in water G = 5 at η 0.787, in air the direct path at η 0.949 (TJ's measured 21.3 % and 5.1 % losses); 45 g gearbox [A38] and a 40 g swivel servo (estimate, a 0.6 N·m standard servo) per unit; volume at 4000 and 1800 kg/m³ (estimates). In water Q_m = Q/(Gη), ω_m = Gω; the can's rotation convection uses the motor's speed. In air her table is read at the throttle whose power is P(thr)/0.949 (`geared_air_throttle`), with the thrust and rpm of the prop. Gear losses leave at the gearbox (to the sea, or the air) with the shaft work: no node is heated. | TJ's measured losses and mass; G chosen as the lowest ratio that reaches the level's design top speed (§4.6; G 8 is current/voltage-matched but costs v³). | TJ's 45 g was for a smaller motor: our gearbox is likely heavier (a lower bound). Its efficiency is TJ's at their ratio, not ours. In air her motor convection is taken at the effective point (1–2 % more rpm): slightly optimistic. The geared can spins 5× faster: Becker's Re (up to 2.2×10⁵) is far outside its range, but R_seal dominates: capping Re at 46 000 raises the steady motor by 0.4 K at 0.8 m/s and 2.2 K at 1.5 m/s. The props' and arms' strength is not checked: at rest the G 5 drive could ask 163 N of each 15×5 air prop (her props direct: 41.5 N), so a real build would cap the bollard thrust. |
| **W21** | **Water props of another size at her P/D (Murre Sprint, §5.8):** a prop of diameter D at her 15×5's pitch ratio takes her C_T and C_Q (read from her table at her own diameter, `coefficients`) and her W19 fit (J₀ 0.40, C_Q down 55 % at J₀) unchanged; only D changes (`RefitParameters.prop_diameter`, `water_prop_system`; 0 keeps her props). Thrust, torque, the advance ratio, the can's rotation convection (at the motor's rpm) and the cavitation number use the new D. Blade area for Burrill scales as D². Prop mass and volume unchanged (MR2). | Propeller similarity: geometrically similar props share C_T(J), C_Q(J) at like Reynolds numbers (§4.1); P/D sets J₀ (W19's scaling). The coefficients must not be recomputed at the new D: that would read her table as if her motor drove a different prop (the trap `water_prop_system` avoids). | Real props of other sizes are not exactly similar (UIUC's 11×4 family spreads J₀ 0.37–0.49 [A37]). A 6 in prop at 1.6 m/s runs at about 57 % of the 15 in's blade Re (n D²), deeper in the low-Re range where C_T falls, so its thrust is probably slightly optimistic. Not separately quantified. |
| **W22** | **Coaxial pairs (the Naviator layout, R9, §4.7):** eight of her branches, a pair on each arm; each rotor of a pair needs (κ_int − 1) more of its ideal induced power, κ_int = 1.2818 (lower rotor in the upper's fully developed slipstream), on the momentum-theory induced power in axial flow; profile power unchanged; the same factor for both rotors (the pair's mean). Masses and volumes: her branch parts ×8. The air hover per motor falls below her table: the 0.50 point (F3). | Leishman & Syal's momentum result (quoted by [A40]); measured 33.4 % mean on a close pair [A40], 20–30 % at practical spacing [A42]; Rutgers bench validates the circuit (6.20 vs ≈ 6.2 kgf at 36 A [A41]). | The real split is uneven (lower +49 %, upper +18 % [A40]); with κ_int 1.334 (measured, closer spacing) the 0.8 m/s current rises about 2 %. The air legs are ≈ 7 % conservative below her table. The Naviator's seamless air–water transition (one plane in each medium) is not modelled: both planes stop in the ventilation zone (W8). |

---

## 10. Validation plan

### 10.1 Hand-calculation reference cases (all computed)

Script: `analysis/aquatic_reference_cases.py`; output in `results/aquatic_reference_cases/reference_cases.txt` (§10.4). Each case shows its arithmetic and is a test in `tests/test_aquatic.py` with the stated tolerance.

**RC-1 Seawater properties at 33 °C, 40 g/kg.**
ρ_w = 994.62 (pure-water polynomial) + 0.040 × (802.0 − 2.001·33 + 0.01677·33² − 3.06×10⁻⁵·33³) = 994.62 + 0.040 × 753.13 = **1024.74 kg/m³**. c_p = 3979, k = 0.6191, μ = 8.189×10⁻⁴, Pr = 5.26.
Tolerance 1e-9 relative, Python vs JS.

**RC-2 Same-thrust scaling.** n_w = 4825 × √(1.184/1024.74) = 4825 × 0.03399 = **164.0 rpm**. Ideal power ratio **1/29.4**. Torque per thrust 16.52 mm, so the phase current per newton is **0.692 A/N** in both media.

**RC-3 Power to hold depth.**
(a) Neutral (ballast trimmed): **0 W of propulsion**.
(b) No buoyancy hull: a potted drone of about 5.66 kg displacing about 3.8 L is **1.81 kg heavy**. T = 1.81 × 9.81/4 = 4.43 N/motor; n = √(4.43/(0.0838 × 1024.7 × 0.381⁴)) = 1.56 rev/s = **94 rpm**; I_m = 0.01652 × 4.43/0.02387 + 1.3 = **4.36 A**; Q_m = 2.67 W, Q_e = 0.76 W, P_branch = 4.1 W. **All 4: 16.6 W.**
Compare: air hover 647 W (baseline) or 922 W (refit), and the ballast pump at 6 W only while pumping [A1].

**RC-4 Steady motor and ESC temperatures in 33 °C water, filled potting.**

| Case | T/motor | rpm | I_m | Q_m | G_m | **T_m** | Q_e | **T_e** | Power, all 4 |
|---|---|---|---|---|---|---|---|---|---|
| Swim 0.5 m/s | 1.60 N | 212 | 8.94 A | 10.29 W | 4.31 W/K | **35.4 °C** | 3.18 W | **34.8 °C** | 70.0 W |
| Swim 0.8 m/s | 4.10 N | 339 | 20.86 A | 53.35 W | 4.67 W/K | **44.4 °C** | 17.29 W | **42.5 °C** | 349 W |
| 30 A current limit (at rest) | 41.5 N | 287 | 30.0 A | 113.4 W | 4.55 W/K | **57.9 °C** | 35.8 W | **57.7 °C** | 679 W |
| Geared G 5, swim 0.8 m/s (W20) | 4.10 N | 339 (motor 1695) | 6.27 A | 13.56 W | | **35.5 °C** | | | 145 W |

Worked example (swim at 0.8 m/s, W19): drag ½·1024.7·0.05·0.8² = 16.4 N, so T = 4.10 N per motor at V = 0.8 m/s. a = C_T ρ D⁴ = 0.0838 × 1024.7 × 0.381⁴ = 1.810 N s², b = aV/(J₀D) = 1.810 × 0.8/(0.40 × 0.381) = 9.50 N s, so n = (9.50 + √(9.50² + 4 × 1.810 × 4.10))/(2 × 1.810) = 5.650 rev/s = **339 rpm** and J = 0.8/(5.650 × 0.381) = 0.372. Q = C_Q (1 − 0.55 × 0.372/0.40) ρ n² D⁵ = 0.00363 × 0.489 × 1024.7 × 31.93 × 0.00803 = 0.4670 N m, so I_m = 0.4670/0.02387 + 1.3 = **20.86 A**. Copper at the 44.4 °C steady temperature: 20.86² × 0.067 × (1 + 0.00393 × 19.4) = 31.39 W; no-load: 1.3 × 339.0/400 = 1.10 W; times k_cal = 1.643 gives **53.4 W** (53.35 W with the unrounded constants). h = 4280 W/(m²K) (Becker), so G = **4.67 W/K** and the motor settles 11.4 K above the sea. (Before W19, §13 row 21: 0.5 m/s 56 rpm, 2.41 A, 33.3 °C, 5.4 W; 1.0 m/s 113 rpm, 5.73 A, 34.2 °C, 27.6 W.)
**Even at the current limit, a part sustained at full current stays below its limit in water.**

**RC-5 Cool-down after a dive** (props stopped, natural convection only, filled potting; `simulate_hybrid` from motor 80 °C, ESC 85 °C, sink 81 °C).
- Motor 80 °C → 60 / 45 / 40 / 35 °C in **19.1 / 51.1 / 75.6 / 144.5 s** (the potted motor node holds 86 J/K, her 75 J/K plus 11 J/K of epoxy, W18; without the epoxy's heat capacity it was 16.6 / 44.6 / 65.9 / 126 s, §13 row 18). AV3 (§10.6) reproduces these by quadrature of the same rejection to 2×10⁻⁵ s. At the start the can is at 59.3 °C, 21 K below the stator, so natural convection runs at h = 979 W/(m²K), not the 1190 it would have at 80 °C (§3.4). The prototype's 14.6 / 39.7 / 59.2 / 115 s evaluated h at the stator temperature.
- Air comparison: her h_natural = 8 gives τ = 75/(8 × 0.00798) = 1174 s, so 80 → 45 °C at 41.9 °C ambient takes **2946 s (49 min)**.
- ESC (from 85 °C, sink at 81 °C) → 60 / 45 / 35 °C in **11.8 / 24.7 / 56.6 s**. Her passive air ESC-plus-sink time constant is 740 s.

**RC-6 hot-air leg (41.9 °C) with her unchanged engine** (`model.simulate`, ambient and initial 41.9 °C).
- Her mission profile (baseline drone): **passive fails** (ESC peak 98.7 °C); continuous fans pass (ESC 80.0 °C, motor 78.8 °C, only 1.2 K of motor margin); optimized passes (ESC 81.5 °C).
- Refit at 0.6943 throttle, passive: **ESC reaches 85 °C at 328 s**; with fans at 550 s. The motor in her model (no potting) reaches 80 °C at **161 s** (closed form; 162 s in the once-a-second log) and settles at 82.0 °C. `simulate_hybrid` with the refit, potting removed, gives the same 328 / 550 / 162 s.

**RC-7 Motor time-to-limit in air vs ambient** (her motor node + R_seal, plus the potting's 11 J/K when potted, W18; closed form t = τ ln((T_ss − T₀)/(T_ss − 80)), τ = C/G). Before W18 the potted column read 161 / 126 / 98 / 82 s (§13 row 18); the filled refit at 41.9 °C is 112.2 s (simulate_hybrid: first logged second 113), unfilled 77 s.

| Ambient | Pod + filled potting | Pod, no potting | No pod + filled | ESC passive → 85 °C |
|---|---|---|---|---|
| 30 °C | never | never | never | 454 s |
| 35 °C | 184 s | never | never | 399 s |
| 38 °C | 144 s | never | never | 367 s |
| **41.9 °C** | **112 s** | 161 s | never (74.6 °C steady) | **328 s** |
| 45 °C | 94 s | 111 s | never | 298 s |

**RC-8 Air → water → air cycle** (`simulate_hybrid`; 150 s air at 0.6943 → 120 s swim at 0.5 m/s → 150 s air; filled potting, acrylic hull, sealed ESCs without fans).

| t [s] | Phase | Battery | ESC | Motor | Sink |
|---|---|---|---|---|---|
| 0 | air | 41.9 | 41.9 | 41.9 | 41.9 |
| 150 | air (end) | 44.0 | 64.5 | **84.4** | 62.4 |
| 160 | water | 43.9 | 48.9 | 65.2 | 34.8 |
| 210 | water | 43.9 | 35.0 | 37.9 | 33.2 |
| 270 | water (end) | 43.8 | 34.8 | 35.5 | 33.2 |
| 330 | air, wet | 44.6 | 41.9 | 54.7 | 39.4 |
| 420 | air | 45.8 | 47.6 | 80.1 | 44.6 |

- The motor limit in the second leg is reached **150 s after exit with the film and 122 s without** (second leg run to 300 s; in the 150 s leg the wet motor reaches 80 °C as it ends, 80.1 °C at 420 s). The motor film is gone 42 s after exit; the sink film (h = 5) is still 0.98 g of 1.19 g at 420 s.
- If the pod is delivered under water (lighter exit at 0.5085 throttle), the motor reaches only 62.4 °C at 420 s.
- Before W19 (the props' advance ratio, §13 row 21) the 0.5 m/s swim drew 5.4 W instead of 70 W: the table's water and wet rows read ESC 47.9 / 33.3 / 33.1 / 41.4 / 47.4, motor 69.2 / 39.5 / 34.1 / 53.8 / 79.8, sink 34.7 / 33.0 / 33.0 / 38.9 / 44.4 °C; the second-leg limit 152 s (wet) / 124 s (dry); the pod exit 62.1 °C. The 150 s row and the battery are unchanged.
- The battery barely moves: +3.9 K over 7 min.
- The First Law residual stays below 1e-9 J (latent heat included in the rejected heat).
- Before W18 (the potting's heat capacity, §13 row 18) this table's motor column read 86.1 / 68.6 / 38.0 / 33.7 / 55.8 / 82.1 °C and the second-leg limit 137 s (wet) / 108 s (dry); the battery, ESC and sink columns are unchanged.
- Differences from the prototype integrator, whose figures were 86.2 / 68.5 / 53.9 / 81.7 °C and 140 s: it used R_seal rounded to 0.166 K/W (now 0.16579, the formula's value) and evaporated the motor film at the stator temperature rather than at the can behind the potting (§3.4, §6.1). The swim-phase values agree.

**RC-9 Evaporation and wet-bulb.** Wet-bulb 30.15 °C (bisection on h(T∞ − T_w) = h_fg h_m (ρ_v,s − ρ_v,∞)). Motor at 45 °C: q″ = 2.394×10⁶ × 0.2697 × (0.06404 − 0.02482) = **25.3 kW/m²**.

**RC-10 Entry impact and cavitation.** See §5.6 (0.8–3.1 g at 2 m/s) and §4.4 (σ_tip = 17.9 at 164 rpm; 567 rpm reaches σ = 1.5).

### 10.2 Sanity checks against published HAUV data

| Published | Value | This model | Verdict |
|---|---|---|---|
| Naviator: underwater rpm < 250, 0.3–1 m/s, 0.5–10 N per prop, no cavitation [A2] | | 127–212 rpm at 0.3–0.5 m/s, 339 rpm at 0.8 m/s (W19); 0.6–4.1 N; her props top out at 0.97 m/s | **consistent** at 0.3–0.6 m/s; Naviator's props differ from her 15×5 |
| Loon: underwater ≈0.5 m/s average, 22 min; 10.5 min flight [A1] | | 0.5 m/s takes 71 W of propulsion on her props (W19), 50 W geared | consistent in direction; Loon's hotel load is not published |
| Loon 8″ test: water C_T = 0.73 × air [A1] | | Assumed 1.0 (sensitivity down to 0.73) | **known bias**; carried as k_CT |
| Loon 8″ test: 8.14 W electrical for 1.33 N at 200 rpm, against an ideal ρn³ scaling of 0.104 × 10.57 W | | Model: electrical in water ≫ shaft, because losses dominate | **consistent**: water power is loss-dominated |
| Loon: 7 A at 800 rpm; ballast 6 W vs rotors 450 W [A1] | | 71 W at 0.5 m/s and 349 W at 0.8 m/s on her props (W19); before W19 the model gave 5–28 W | **closer, not reproduced.** Loon ran sensorless ESCs at high rpm with cavitation or ventilation; our values need W7 |
| Berkeley: the same command gives 0.42 N in water vs 0.03 N in air, a 14× difference [A3] | | A fixed command sets duty, not thrust; our model works in thrust and current space | consistent with the need for separate maps |
| Berkeley: aeration within 20 mm of the surface; breach at 0.5 m/s [A3] | | W8 zone and dynamic breach (§5.5) | consistent |
| Loon: underwater the rotors are perpendicular to the surface; it tilts only once fully submerged; tilt rates about 9 °/s (ballast) and 50 °/s (rotors pulsed) [A1 Fig. 17] | | Swimming, the rotor axis horizontal; level next to the surface (SW6); 45 °/s limit (SW5) | **consistent** |
| T200 thruster: water cools the bearings; potted stator [A16] | | R1 design | consistent |

### 10.3 Tests the implementation must pass (all implemented and passing)

**Python (`tests/test_aquatic.py`):**
1. **Regression:** `rates_hybrid(..., "air", refit=NONE)` equals `model.rates` for every key, to 1e-12; `simulate_hybrid` over FLIGHT_PROFILE equals `simulate` to 1e-6 °C.
2. **Properties:** pure water at 25 °C within the §2.2 checks (ρ ±0.05 %, μ ±0.1 %, p_sat ±0.1 %, h_fg ±0.05 %); seawater at 33 °C and 40 g/kg equals RC-1 to 1e-9.
3. **Continuity calibration:** the circuit model at her hover point × k_cal equals her Q_m and Q_e to 1e-9.
4. **Similarity:** RC-2 to 1e-6; zero thrust gives zero rpm, current and heat.
5. **Limits:** water thrust above the 30 A equivalent raises or saturates (as `propulsion` does outside its data); σ_tip is reported.
6. **Each RC-3 to RC-9 number** within ±0.1 °C, ±0.5 s or ±0.1 % as appropriate.
7. **First Law:** the residual (depleted − shaft − cooling − rejected (including latent) − stored) stays below 1e-4 J over RC-8.
8. **Physical monotonicity:** h_water > h_air for every node; T_m decreases with potting k; the film mass never goes negative; evaporation stops at zero film.
9. **Parameter checks** in the style of `verify_parameters()`: neutral-buoyancy closure (|ΣV ρ_w − m| < tank capacity), hull internal volume ≥ contents, ballast range ≥ the seasonal Δ.
10. **Motors stopped in the air:** `rates_hybrid(..., MOTORS_STOPPED, refit=NONE)` equals `model.rates` with a zero propulsion substituted, key for key and bit for bit (her own `propulsion(0)` still raises).
11. **Cave air:** saturated air gives wet-bulb = dry-bulb and no evaporation of a film at (or 0.3 K above) the air temperature; `rh=None` keeps the dew-point path bit for bit; the First Law closes through a dive into the pocket.
12. **Pump (W17):** +6 W of terminal power and of rejected heat, the battery current and I²R recomputed, no node's heat changed; 20 s of pumping draws 120 J plus the pack's I²R; refused without a ballast tank or outside 0–1.
13. **Potting heat capacity (W18):** 11 J/K in the motor node, none for her drone; the stored energy uses it, so the First Law still closes.
14. **The props' advance ratio (W19):** thrust is zero at J₀; at V = 0 the static formulas exactly; the swim operating points and the level top speed (0.969 m/s) against a hand solution of the quadratic, independent of `propeller_operating_point`.
15. **Geared drive (W20):** same prop speed, motor G× faster, current −1/(Gη) at the same thrust, the gear loss (1 − η) of the motor's work; top swims 1.57 / 1.76 / 1.92 / 2.20 m/s for G 4 / 5 / 6 / 8 and 0.885 m/s direct; G 5 current-bound (duty < 0.6), G 8 current- and voltage-bound; 0.25 vs 0.70 kJ/m at 0.85 m/s; Burrill not binding; the air path's P ratio 1/0.949; +0.34 kg; the First Law over a geared air–swim–air run.

**Python (`tests/test_aquatic_investigations.py`):** the numbers of §10.6: the analytical cool-downs, the fourth-order convergence of the game's RK4, the exact equilibria, the sensitivity baseline, the correlation ranges, the envelope's trends, the Second Law (every mechanism ≥ 0, and S_gen = ΣQ_loss/T_sea at a steady swim), and the RC-8 limit times.

**JavaScript (`game/test/aquatic.test.js`):**
1. Property and algebraic functions against Python JSON to 1e-9 relative.
2. `rates_hybrid` key by key to 1e-9 relative.
3. RC-6 and RC-8 trajectories: RK4 at Δt = 0.1 s against `solve_ivp`, **within 0.02 °C** at every logged second, the same tolerance as flightTest.test.js. Limit-crossing times within ±1 s.
4. The game's existing `parity.test.js` and `flightTest.test.js` stay green, proving the air model was untouched.
5. The new inputs key by key (motors stopped, cave air, another air and humidity, the pump in every medium), the humidity functions, the potting capacitance, and two more trajectories (a cave dive with the pocket, pumping and the motors stopped; unfilled potting pumping at the surface then stopped in the air).

**The game's own dives:** `game/test/diveParity.test.js` replays the game's recorded dives against the Python, within 0.02 °C every second (§10.5).

### 10.4 Where the arithmetic lives

- `aerotherm_model/aquatic.py`: the property functions, correlations and hybrid integrator (the prototype's `props.py` is its §2).
- `analysis/aquatic_reference_cases.py`: every computed number in this document, adapted from the prototype `refcases.py`. Run from the repo root: `python -m analysis.aquatic_reference_cases`.
- `results/aquatic_reference_cases/reference_cases.txt`: its output.
- `game/test/make_aquatic_reference.py` → `game/test/aquatic_reference.json`: the Python values the JavaScript port is tested against.
- `game/test/record_dives.mjs` → `dive_inputs.json`, `game/test/make_dive_reference.py` → `dive_reference.json`: the game's own dives and their Python replay (§10.5).
- `analysis/aquatic_investigations.py` → `results/aquatic_investigations/`: §10.6.

### 10.5 The game's own dives against the Python (the air model's flightTest parity, for water)

`aquatic.test.js` checks the port on hand-built profiles. This checks **the game itself**, as `flightTest.test.js` checks the website's Flight Test against `live_engine.py`:

1. `record_dives.mjs` flies the water level ("Atlantis Rescue", `missions.js` deep-dive) with its keyboard test pilot (`divePilot.js`, seed 7919) once per refit kit (filled, unfilled, aluminium, fans), and records every `stepHybrid` call the drone makes (`hybridDrone.js` steps the thermal model every 0.1 s with the inputs in between averaged): the medium, the step and the exact input, i.e. the throttle or `MOTORS_STOPPED`, the thrust, swim speed and depth, the pump's running fraction, the cave pocket's air. It also records the drone's state once a second. All four kits deliver; the recording holds 8470 steps (1853–2867 per kit) with every medium, the motors stopped in the air (bobbing up in the pocket), the cave's saturated air (16–20 s per dive) and the pump (filled and unfilled kits: 103 J and 142 J).
2. `make_dive_reference.py` replays each kit's steps through `simulate_hybrid` (solve_ivp, one segment per game step, rtol 1e-7), taking about 10–17 s per kit.
3. `diveParity.test.js` replays the same steps through `stepHybrid` and checks:
   - **The replay is the game:** it reproduces the game's recorded states to 5×10⁻¹¹ °C (the inputs are stored to 12 digits).
   - **Game vs Python every second, all four nodes: worst 3.1×10⁻⁶ °C** against the 0.02 °C tolerance. Films agree to 5×10⁻¹¹ g, and battery energy and rejected heat (latent heat and pump included) to under 1 mJ. Shaft and fan energy, the peaks and the limit crossings also agree.
   - **The First Law closes** in both models (below 1e-4 J; the Python's worst is 6×10⁻¹⁰ J).

   At a medium change both are compared after that step's transition (the film set or cleared), as `simulate_hybrid` logs it.
4. Regenerate after a level or model change: `node test/record_dives.mjs && python3 test/make_dive_reference.py`.

### 10.6 Investigations and validation of the water model (`analysis/aquatic_investigations.py`)

Numbered after her own validation (V#) and investigations (I#), with an A for aquatic. The PNG and CSV files are in `results/aquatic_investigations/` and the numbers are tested in `tests/test_aquatic_investigations.py`. A summary is in `aquatic_validation_summary.csv`.

| ID | What | Result |
|---|---|---|
| **AV3** | Analytical vs numerical cool-down in water. (a) Props stopped (RC-5): the motor node is decoupled, so t(T) = ∫ C/q(T′) dT′ exactly, with q the model's own nonlinear potting + natural-convection rejection. (b) Swim at 0.8 m/s (1 m/s before W19): Becker and flat-plate h are at bulk properties, so every node is linear (copper R linear in T); closed-form exponentials and a 2×2 matrix exponential for ESC + sink | (a) max error 1.1×10⁻¹⁰ °C; 80→45 °C in 51.040 s both ways. (b) ESC, motor and sink within 2.4×10⁻⁹ °C (motor steady 44.42 °C); battery 0.032 °C (its I²R follows the motors' copper resistance, which the closed form holds constant; at this swim's 16 A pack current that is a few hundredths of a degree, 2.4×10⁻⁴ °C at the old 1.2 A) |
| **AV4** | Time-step convergence on RC-8: solve_ivp max_step 4 → 0.25 s against rtol 1e-10; the game's fixed-step RK4 in Python, dt 1 → 0.05 s (dry exit, no film event) | solve_ivp 2×10⁻⁶ °C at every max_step (the tolerance controls). RK4 observed order 4.5 / 4.3 / 4.1 / 4.05; **at the game's 0.1 s: 4.1×10⁻⁶ °C** |
| **AV5** | Equal-temperature, no-load cases | Air at 41.9 °C motors stopped; sea at 33 °C zero thrust; floating with cave air; wet parts in the saturated cave pocket: every rate **exactly 0**. Counter-example: wet parts at 41.9 °C in the 44 % RH open air cool at 0.17 °C/s (evaporation), as they should |
| **AV12** | Sensitivity tornado of the estimated parameters on three outputs | Steady motor at a 0.8 m/s swim (44.4 °C; it was a 1.5 m/s swim, 36.8 °C, which her props cannot reach with W19; 0.8 m/s is held over the whole tornado, 25 A at worst): potting t and k +9.5/−4.5 K, k_cal 1 −4.6 K, sea ±3.05 K, C_dA +2.2/−2.0 K, k_CT 0.73 +1.6 K. Refit motor to 80 °C in air (113 s): potting t/k ±18–19 s, c_p +4/−3 s. RC-8 after the exit (150 s): film 0.2/0.05 mm +30/−15 s, potting +22/−25 s, sea 30/36 °C +4/−4 s |
| **AV13** | Correlation validity, sea 21–36 °C, swim 0–0.9 m/s (her props' level maximum is 0.97 m/s, W19), 30 A, props stopped | Becker Re 10 700–52 900 (range 1000–46 000): **outside only at 0.9 m/s** (3 of 20 rotation cases, +2–15 %; above ~0.78 m/s, W19), flagged; Churchill–Chu Ra ≤ 1.9×10⁷ ✓; flat plate Re_L ≤ 4.8×10⁴, laminar ✓; **Becker Pr outside only at 21 °C (Pr 7.0 > 6.4)**, flagged by the model (W6). Churchill–Bernstein never governs (rotation dominates) |
| **AI4** | Operating envelope: air time before the dive (30–150 s) × swim speed (0.25–0.9 m/s) × sea (30/33/36 °C), then a 120 s swim and a 150 s wet exit; minimum thermal margin | The motor limits everywhere. A first air leg over ~105 s fails whatever the sea. The 150 s wet exit is right at the limit: best margin +0.8 K from a 30 °C sea, +0.3 K at 33 °C, −0.3 K at 36 °C (12, 6 and 0 of 36 cases feasible). **Swim speed now matters (W19):** 11 / 71 / 279 / 544 W at 0.25 / 0.5 / 0.75 / 0.9 m/s leave the motor at 34 / 35 / 42 / 51 °C, and from a 33 °C sea after 30 s of air the margin goes +0.3 → −2.6 K from the slowest to the fastest swim |
| **AI8** | Second Law, her I8 accounting by medium. Electrical work carries no entropy; dissipation Q/T; heat transfer Q(1/T_env − 1/T), with the motor's through the potting then from the can. Evaporation into unsaturated air: m[c_pv(ln(T∞/T_s) − (T∞−T_s)/T∞) + R_v ln(p_v,s/p_v,∞)] ≥ 0. The pump: P/T_sea | Mean S_gen: air legs 0.84–0.88 W/K (dissipation-dominated); **swim at 0.5 m/s 0.225 W/K (3.7× less**; 0.061 W/K before W19, when the swim dissipated 5 W, not 70 W); swim while pumping 0.38 W/K; cave pocket 0.88 W/K. Every mechanism ≥ 0 at every instant. **Steady swim at 0.8 m/s (started at its steady state, 285.5 W of losses): S_gen = ΣQ_loss/T_sea to machine precision** (her accounting's steady-state identity) |
| **AI9** | RC-8 air → water → air, with phase shading, films and latent heat | Motor to 80 °C after the exit: 150 s wet, 122 s dry (152 / 124 s before W19); motor film gone in 42 s; residual 1.2×10⁻⁹ J |

---

## 11. Game-relevant findings

### 11.1 Effects large enough to matter in play, ranked

1. **Dive to cool, for motors and ESCs only.** Motor 80 → 45 °C in about 51 s in the sea against about 49 min in still air; ESC 85 → 45 °C in 25 s. (Battery: no; τ = 105 min.)
2. **The refit overheats in the level's 41.9 °C air.** At 41.9 °C with the pod, the motors reach 80 °C in **112 s** and the passive ESCs reach 85 °C in **328 s**. Air legs must be short, which sets the pacing of the level.
3. **Underwater propulsion is cheap slowly, not fast:** on her props 16 W at 0.3 m/s and 71 W at 0.5 m/s, but 349 W at 0.8 m/s and 30 A by 0.89 m/s, because each prop must keep ahead of the water coming into it (W19); hover is 922 W. Holding depth with no buoyancy aid costs about 17 W. A water gear (R5b, G 5) cuts a 0.8 m/s swim to 145 W and doubles the top speed to 1.76 m/s. Under water the danger is navigation, buoyancy and the cave, more than heat, unless the player sprints.
4. **Same push, same current.** Water thrust needs the same motor current, so the same copper heat, at 1/29 of the rpm and power. A spec-sheet-level insight players can learn.
5. **The wet exit gives free cooling:** wet-bulb 30 °C; about +23 % air time before the motor limit (122 → 150 s).
6. **Potting choice:** filled vs unfilled epoxy changes the steady motor temperature in air from 91 °C to 128 °C.
7. **Delivering the pod makes the drone 0.43 kg heavy in water but 2 kg lighter in air.** The flight home then never overheats (motor steady 74.6 °C).
8. **Entry speed:** ≤ 2 m/s with the motors cut; at 5 m/s a flat entry is 5–20 g.
9. Small effects, for flavour only: extra water mass (+0.5–1.7 %), salinity (+0.37 % buoyancy), sea-temperature season.

### 11.2 Suggested level tension (all numbers from the model)

1. **Hangar refit:** choose potting (filled or unfilled), hull (acrylic or aluminium), tank size and props. The HUD shows the computed air time to limit for the chosen build, e.g. 112 s vs 77 s.
2. **Burj → Palm air leg (≤ 90 s):** heat-soaked start at 41.9 °C; the motor gauges climb about 30 K per minute.
3. **Entry gate:** slow to ≤ 2 m/s and cut the motors, or take an impact penalty or ESC desync.
4. **Sea:** the gauges fall within 30–60 s (the "relief" beat). Trim ballast to neutral and use the quiet zero-rpm hover in the silty cave.
5. **Atlantis cave (10–20 m):** find the diver, deliver the pod, then handle the 0.43 kg loss of trim with ballast plus about 2.5 W of thrust. Quiz gates.
6. **Breach:** blow ballast, float-and-fly, or do a timed dynamic breach (ventilation zone).
7. **Exit leg:** wet-film bonus, lighter drone, landing.

### 11.3 Quiz questions (answers computed from this model)

1. *A propeller makes the same thrust in seawater as in air. How much slower does it spin?* **About 29× slower**: √(1024.7/1.184) = 29.4. Hover at 4825 rpm becomes 164 rpm.
2. *For that same thrust, how does the ideal power compare?* **About 1/29 (3.4 %)**: shaft 117.6 W in air vs 4.0 W in water.
3. *And the motor current for that thrust?* **The same, about 11 A.** Torque per newton is (C_Q/C_T)·D in both media, so copper heating does not drop.
4. *What volume must the 7.085 kg refit drone displace to be neutrally buoyant in 33 °C Gulf water?* **6.91 L** (7.085/1024.7).
5. *Pressure at the Palm Jumeirah seabed (10.5 m)?* **About 106 kPa gauge, 2.07 bar absolute.**
6. *Why do the refit's ESCs overheat in 42 °C air?* **The fans are gone:** sink conductance falls from 0.142 to 0.060 W/K and the ESC reaches 85 °C after 328 s at 41.9 °C (550 s with fans).
7. *How much larger is the heat-transfer coefficient on the heat-sink fins in still seawater than in still air?* **About 125×** (≈630 vs 5 W/(m²K)).
8. *A wet drone climbs out into 41.9 °C air with a 27.2 °C dew point. How cold can a wet surface get?* **About 30 °C, the wet-bulb temperature**, below the air temperature, until it dries.
9. *The drone releases a 2.0 kg, 2.37 L sealed pod under water. Does it get heavier or lighter in the water?* **Heavier by 0.43 kg**: it loses 2.43 kg of buoyancy and only 2.0 kg of mass.
10. *Swimming at 1 m/s vs flying at 10 m/s with the same C_dA: which has more drag?* **Swimming: 25.6 N vs 2.96 N, about 9×.**

### 11.4 "Did you know?" (each one sourced)

- The **Loon Copter**, a quadcopter that dives using a ballast tank, won the **2016 UAE Drones for Good** competition **in Dubai** [A1].
- Loon's ballast system drew **6 W**, against **450 W** for its rotors, and with ballast it could stay submerged for **about 11 h** [A1].
- Under water, Loon could be radio-controlled only to **3 m depth and 10 m horizontally**, because seawater blocks radio [A1].
- **Northern gannets** hit the water at up to **24 m/s** without injury [A26]. Imperial College's **AquaMAV** copies them with wings that fold back in under 0.5 s before a plunge [A4, A5].
- Rutgers' **Naviator** swims with ordinary air propellers turning **under 250 rpm** [A2].
- In **Blue Robotics T200** underwater thrusters, the **water lubricates and cools the bearings**, and they must not run dry for more than 10 s [A16].
- Gulf water near Dubai is saltier (about 40 g/kg) than the open ocean (35 g/kg) and reaches about 33 °C in August [A22, A23].
- The **Palm Jumeirah** was built from sand poured onto a seabed about **10.5 m deep** [A25].
- If seawater reaches lithium battery terminals, **electrolysis makes hydrogen and chlorine gas** [A28].
- Seawater stores about **3400× more heat per cubic metre** than air (computed from [A8]).

---

### 11.5 The level as built (compact map, measured 2026-12-03)

The water level ("Atlantis Rescue", `game/src/sim/missions.js`) puts everything within 0.4 km of the take-off pad, which now stands on the Palm's crescent: a 67 m air hop to the dive point, about 110 m of swimming down through three quiz gates over the temple to the cave's portal, 41 m into the cave to the diver, 41 m leading the diver (at the scooter's 1.5 m/s) to the foot of the shaft, 27 m up the shaft, and a 65 m wet hop to the dive yacht's helideck. The keyboard test pilot (`game/src/sim/divePilot.js`, three seeds) finishes in 3:31–3:32 of sim time (quick) and 3:35–3:40 (sloppy); with the fast-forward that is about 2:32–2:41 of play (with the old free-attitude swim, §5.7, it was 2:51–3:02 and 2:02–2:12). The short hop is 21 s in the air, so the sealed motors reach only 57–58 °C before the dive; the heat danger of item 2 (§11.1) now shows when the player hovers: 40 s of hovering before the dive takes them to 73.5 °C, and 70 s or more cuts them out over the sea (75 s: at 1:31). The §11.2 "Burj → Palm air leg (≤ 90 s)" is no longer flown; its numbers stay as the reference for that pacing. (These timings were measured before W18, before W19/W20 (the props' advance ratio cuts her props' top swim from 1.8 to 0.89 m/s; the geared drive swims at up to 1.76 m/s) and before the level's later rebuild with the cave's air pocket; the potted motors now heat about 13 % more slowly. The level as now built is recorded by `game/test/record_dives.mjs`: with the pilot's seed 7919 the four kits deliver in 185–286 s of sim time, the motors peaking at 55.8 °C (filled potting) and 74.2 °C (unfilled), §10.5.)

## 12. References

Victoria's existing sources S1–S19 are in the project workbook (sheet "References"); the ones reused here are S1 (T-Motor MN4014), S4 (Noctua fan), S6 (T-Motor AIR 40A), S15 (Churchill–Bernstein), S16 (NASA rotor momentum theory), S17 (Shah–London) and S19 (Saemi et al.).

- **[A1]** Alzu'bi, H., Mansour, I., Rawashdeh, O. (2018). Loon Copter: Implementation of a hybrid unmanned aquatic–aerial quadcopter with active buoyancy control. *J. Field Robotics* 35(5), 764–778. doi:10.1002/rob.21777. PDF: https://nubot-uaav.github.io/static/pdf/multirotor_based_aavs/Journal%20of%20Field%20Robotics%20-%202018%20-%20Alzu'bi%20-%20Loon%20Copter%20%20Implementation%20of%20a%20hybrid%20unmanned%20aquatic%20aerial%20quadcopter%20(1).pdf
- **[A2]** Maia, M.M., Soni, P., Diez-Garias, F.J. (2015). Demonstration of an aerial and submersible vehicle capable of flight and underwater navigation with seamless air-water transition (Rutgers "Naviator"). arXiv:1507.01932. https://arxiv.org/abs/1507.01932
- **[A3]** Zha, J., Thacher, E., Kroeger, J., Mäkiharju, S.A., Mueller, M.W. Towards breaching a still water surface with a miniature unmanned aerial underwater vehicle. UC Berkeley HiPeR Lab and FLOW Lab (conference paper, 2019; venue not verified here). https://hiperlab.berkeley.edu/wp-content/uploads/2019/05/Towards-breaching-a-still-water-surface-with-a-miniature-unmanned-aerial-underwater-vehicle.pdf
- **[A4]** Siddall, R., Kovač, M. (2014). Launching the AquaMAV: bioinspired design for aerial–aquatic robotic platforms. *Bioinspiration & Biomimetics* 9(3), 031001. doi:10.1088/1748-3182/9/3/031001
- **[A5]** Siddall, R., Ortega Ancel, A., Kovač, M. (2017). Wind and water tunnel testing of a morphing aquatic micro air vehicle. *Interface Focus* 7(1), 20160085. doi:10.1098/rsfs.2016.0085. https://pmc.ncbi.nlm.nih.gov/articles/PMC5206604
- **[A6]** Yao, G., et al. (2023). Review of hybrid aquatic-aerial vehicle (HAAV): Classifications, current status, applications, challenges and technology perspectives. *Progress in Aerospace Sciences* 139, 100902. doi:10.1016/j.paerosci.2023.100902
- **[A7]** Configuration design and trans-media control status of the hybrid aerial underwater vehicles (2022). *Applied Sciences* 12(2), 765. https://www.mdpi.com/2076-3417/12/2/765
- **[A8]** Sharqawy, M.H., Lienhard V, J.H., Zubair, S.M. (2010). Thermophysical properties of seawater: a review of existing correlations and data. *Desalination and Water Treatment* 16, 354–380 (with the authors' correction notes). http://web.mit.edu/lienhard/www/papers/journal/Thermophysical_properties_of_seawater-DWT-16-354-2010.pdf
- **[A9]** ASHRAE Handbook: Fundamentals (2005), ch. 6, saturation pressure of water (coefficients as reproduced in [A8], Eq. 53).
- **[A10]** Bergman, T.L., Lavine, A.S., Incropera, F.P., DeWitt, D.P. (2011). *Fundamentals of Heat and Mass Transfer*, 7th ed., Wiley: chs. 6–7 (flat plate, Churchill–Bernstein, heat/mass analogy), ch. 9 (Churchill–Chu, parallel plates), Table A.6 (water), Table A.8 (D_AB).
- **[A11]** Churchill, S.W., Chu, H.H.S. (1975). Correlating equations for laminar and turbulent free convection from a vertical plate, *Int. J. Heat Mass Transfer* 18, 1323–1329; and ... from a horizontal cylinder, *Int. J. Heat Mass Transfer* 18, 1049–1053.
- **[A12]** Bar-Cohen, A., Rohsenow, W.M. (1984). Thermally optimum spacing of vertical, natural convection cooled, parallel plates. *J. Heat Transfer* 106, 116–123.
- **[A13]** Becker, K.M. (1963). Measurements of convective heat transfer from a horizontal cylinder rotating in a pool of water. AB Atomenergi report AE-107. OSTI 4704349. https://www.osti.gov/biblio/4704349
- **[A14]** Chilton, T.H., Colburn, A.P. (1934). Mass transfer (absorption) coefficients: prediction from data on heat transfer and fluid friction. *Ind. Eng. Chem.* 26, 1183–1187.
- **[A15]** T-Motor MN4014 KV400 product page (= S1): internal resistance 67 mΩ, idle current 1.3 A @ 10 V, 18N24P, stator 40 × 14 mm, 30 A continuous. https://store.tmotor.com/product/mn4014-kv400-motor-navigator-type.html
- **[A16]** Blue Robotics T200 Thruster: specifications and revision history (potted stator; water-lubricated bearings). https://bluerobotics.com/store/thrusters/t200-thruster/
- **[A17]** Blue Robotics 4″ watertight enclosure parts (RobotShop listings): acrylic tube 300 mm, ID 101.6 / OD 114.3 mm, 746 g; 200 mm rated 140 m; 400 mm rated 70 m; O-ring flange 107 g; aluminium tube 298 mm, 1006 g, 400 m. https://www.robotshop.com/products/bluerobotics-300-watertight-acrylic-enclosure-tube-4 and https://www.robotshop.com/products/bluerobotics-4-inch-o-ring-flange-100-mm-4
- **[A18]** Parker LORD CoolTherm EP-6035 datasheet, 1.0 W/(m K). https://www.parker.com/content/dam/Parker-com/Literature/Assembly---Protection-Solutions-Division/Technical-Datasheets-(TDS)/Datasheet---CoolThermEP-6035_DS4000.pdf
- **[A19]** Master Bond, Thermally conductive epoxy adhesives (unfilled epoxy ≈ 0.14 W/(m K)). https://www.masterbond.com/properties/thermally-conductive-epoxy-adhesives
- **[A20]** Cast acrylic technical datasheet, thermal conductivity 0.19 W/(m K) (DIN 52612). https://www.oadbyplastics.co.uk/wp-content/uploads/2025/11/Acrylic-Cast-Technical-Datasheet.pdf
- **[A21]** Aluminium 6061-T6, thermal conductivity 167 W/(m K) (ASM data, as reproduced by Aerospace Metals). https://www.aerospacemetals.com/wp-content/uploads/2023/06/Aluminum-6061-T6-6061-T651.pdf
- **[A22]** Climate of Dubai (tables citing NOAA/WMO 1991–2020 normals for Dubai Intl Airport, the Dubai Meteorological Office, seatemperature.org). https://en.wikipedia.org/wiki/Climate_of_Dubai
- **[A23]** Jumeirah water temperature and salinity (compiled averages). https://seatemperature.info/jumeirah-water-temperature.html
- **[A24]** EGU25-17749 (2025), SE Arabian Gulf CTD survey, August 2024 (conference abstract). https://meetingorganizer.copernicus.org/EGU25/EGU25-17749.html
- **[A25]** The View at The Palm, Crescent breakwater "constructed at depths of up to 10.5 m". https://experience.theviewpalm.ae/en/breakwater-rocks-&-stones
- **[A26]** Chang, B., et al. (2016). How seabirds plunge-dive without injuries. *PNAS* 113(43), 12006–12011. doi:10.1073/pnas.1608628113
- **[A27]** Kozlowska, A.M., Steen, S., Koushan, K. (2009). Classification of different type of propeller ventilation and ventilation inception mechanism. First Int. Symp. on Marine Propulsors (smp'09), Trondheim, 342–349. https://www.sintef.no/en/publications/publication/903396
- **[A28]** Bertei, A., Landucci, G., Nicolella, C. (2018). Safety assessment of scenarios triggered by accidental seawater immersion of lithium batteries in innovative naval applications. *Chemical Engineering Transactions* 67, 151–156. doi:10.3303/CET1867026. https://www.aidic.it/cet/18/67/026.pdf
- **[A29]** Drake, S.J., et al. (2014). Measurement of anisotropic thermophysical properties of cylindrical Li-ion cells. *J. Power Sources* 252, 298–304 (radial conductivity about two orders of magnitude below axial).
- **[A30]** Leishman, J.G. *Principles of Helicopter Aerodynamics*, ch. 2 (momentum theory; also her S16 and F7).
- **[A31]** NBS Handbook 100, *Copper Wire Tables* (1966): resistance temperature coefficient of annealed copper, 0.00393 K⁻¹ at 20 °C.
- **[A32]** Mellinger, D., Kumar, V. (2011). Minimum snap trajectory generation and control for quadrotors. *IEEE ICRA 2011*, 2520–2525 (the collective thrust is the desired force projected on the body z axis).
- **[A33]** Fossen, T.I. (2011). *Handbook of Marine Craft Hydrodynamics and Motion Control*, Wiley (diagonal quadratic damping in body axes; control allocation by weighted least squares).
- **[A34]** Wang, Y., Shang, J. (2025). Modeling and control of a low-cost multirotor hybrid aerial underwater vehicle. arXiv:2507.03869 (thrust along body z; near-vertical attitude through the transition, within ±5°; buoyancy and cascade PID underwater). https://arxiv.org/abs/2507.03869
- **[A35]** MG Chemicals 832TC thermally conductive epoxy potting compound, technical data sheet: specific heat capacity 1.4 J/(g K) at 25 °C, k 0.7 W/(m K) (an earlier revision gives 1.9 MJ/(m³ K) at 1.73 g/mL, ≈ 1.1 J/(g K)). https://www.mouser.com/datasheet/3/293/1/tds_832tc_2parts.pdf
- **[A36]** MG Chemicals 8329TCM thermally conductive epoxy adhesive, data sheet: specific heat 0.907 J/(g K) at 25 °C. https://res.cloudinary.com/iwh/image/upload/q_auto,g_center/assets/1/26/MG_Chemicals_8329TCM_Medium_Cure_Thermally_Conductive_Adhesive_Data_Sheet.pdf
- **[A37]** Brandt, J.B., Selig, M.S. (2011). Propeller performance data at low Reynolds numbers. *49th AIAA Aerospace Sciences Meeting*, AIAA 2011-1255; data: UIUC Propeller Data Site, Vol. 1. Four 11×4 props (P/D 0.36: Graupner CAM, Rev_Up, Master Airscrew, G/F) reach zero thrust at J 0.37–0.49 (mean 0.435), with C_P down 48–60 % from static. https://m-selig.ae.illinois.edu/props/volume-1/propDB-volume-1.html (e.g. data/grcp_11x4_rd0551_3008.txt, rusp_11x4_2953os_3006.txt, ma_11x4_rd0594_2992.txt, magf_11x4_3022tg_4008.txt)
- **[A38]** Liu, X., Dou, M., Huang, D., Wang, B., Cui, J., Ren, Q., Dou, L., Gao, Z., Chen, J., Chen, B.M. (2023). TJ-FlyingFish: design and implementation of an aerial-aquatic quadrotor with tiltable propulsion units. *IEEE ICRA 2023*; arXiv:2301.12344. Two-speed differential planetary gearbox, aquatic ratio 12.33 (QPROP), 45 g gearbox, 122 g unit, losses 5.1 % in air and 21.3 % in water; units rotate about their arms on 0.6 N·m servos ([π/6, 5π/6]) for yaw and thrust vectoring; 1.63 kg, hover 6 min, about 40 min underwater. https://arxiv.org/abs/2301.12344
- **[A39]** Burrill, L.C. (1943). Developments in propeller design and manufacture for merchant ships. *Trans. Institute of Marine Engineers* 55; the cavitation chart's "upper limit for merchant ships" fitted as τ_c = 0.304 σ_0.7R^0.49 (secondary source: *Kapal* journal, Universitas Diponegoro, https://ejournal.undip.ac.id/index.php/kapal/article/download/52960/25114; MIT 2.611 notes, https://ocw.mit.edu/courses/2-611-marine-power-and-propulsion-fall-2006/). The fit was not checked against the original chart.
- **[A40]** Cameron, C.G., Karpatne, A., Sirohi, J. (2016). Performance of a Mach-scale coaxial counter-rotating rotor in hover. *Journal of Aircraft* 53(3), 746–755, DOI 10.2514/1.C033442. Upper and lower rotor induced-power factors 1.178 ± 0.035 and 1.490 ± 0.030 vs an isolated rotor (33.4 % mean) at 0.14 R spacing; quotes Leishman & Syal's momentum-theory κ_int = 1.414 (coplanar) and 1.2818 (lower rotor in the fully developed slipstream).
- **[A41]** The Rutgers Naviator (F.J. Diez's lab): Maia, M.M., Soni, P., Diez, F.J. (2015), arXiv:1507.01932; Maia, M.M. (2018), PhD thesis, Rutgers, DOI 10.7282/T3QZ2F5N (NV5: 4.2 kg, −4.90 N, C_d 0.60–1.63 on 0.063–0.071 m², 0.116–0.273 m/s at 23–39 % throttle; NV4 1.67 m/s); Soni, P.V. (2016), MS thesis, Rutgers, DOI 10.7282/T3DZ0BN4 (MN4014 330 KV + 15×5: ≈ 6.2 kgf at ≈ 36 A in water, App. 6.1); US Patent 10,858,100 B2. X8 coaxial, the same props in air and water.
- **[A42]** Lee, S., Dassonville, M. (2019). Iterative blade element momentum theory for a coaxial rotor. *VFS 75th Annual Forum*, DOI 10.4050/f-0075-2019-14510 (coaxial interference loss 20–30 %, rising as the rotors close).
- **[A43]** Lamb, H. (1932). *Hydrodynamics*, 6th ed., Cambridge University Press, §373 (the prolate spheroid's added mass: α₀ = 2(1 − e²)/e³ (atanh e − e), k₁ = α₀/(2 − α₀); k₁ = 0.210, 0.082, 0.045, 0.021 at fineness 2, 4, 6, 10).
- **[A44]** von Kármán, T. (1929). The impact on seaplane floats during landing. NACA Technical Note 321 (the momentum of the added mass at water entry).
- **[B1]** Elliott, K.H., Ricklefs, R.E., Gaston, A.J., Hatch, S.A., Speakman, J.R., Davoren, G.K. (2013). High flight costs, but low dive costs, in auks support the biomechanical hypothesis for flightlessness in penguins. *PNAS* 110(23):9380–9384. Table 1: diving 27 ± 12 W (± SE) in the constant-dive-cost model (ΔAIC 3.09); text: the 1-kg murre's flight cost 141 ± 18 W, 0.83 J/(N·m). https://doi.org/10.1073/pnas.1304838110, https://pmc.ncbi.nlm.nih.gov/articles/PMC3677478/
- **[B2]** Lovvorn, J.R., Watanuki, Y., Kato, A., Naito, Y., Liggins, G.A. (2004). Stroke patterns and regulation of swim speed and energy cost in free-ranging Brünnich's guillemots. *J. Exp. Biol.* 207:4679–4695. Abstract: 1.6 ± 0.2 m/s on descent and most of the ascent; dives to 102–135 m. https://doi.org/10.1242/jeb.01331 (abstract only read)
- **[B3]** Ward, S., Möller, U., Rayner, J.M.V., Jackson, D.M., Bilo, D., Nachtigall, W., Speakman, J.R. (2001). Metabolic power, mechanical power and efficiency during wind tunnel flight by the European starling *Sturnus vulgaris*. *J. Exp. Biol.* 204(19):3311–3322. Abstract: flight muscle efficiency 0.13–0.23 measured, 0.23 the conventional value (starlings, about 0.1 kg). https://doi.org/10.1242/jeb.204.19.3311
- **[B4]** Harada, N., Oura, T., Maeda, M., Shen, Y., Kikuchi, D.M., Tanaka, H. (2021). Kinematics and hydrodynamics analyses of swimming penguins: wing bending improves propulsion performance. *J. Exp. Biol.* 224(21):jeb242140. Gentoo penguins, quasi-steady: whole-wingbeat hydrodynamic efficiency 0.27 ± 0.06 (flat wing 0.15). The 0.27 was read second-hand (the verbatim abstract gives only "1.8 times" the flat wing's); used for scale, never as a murre value. https://doi.org/10.1242/jeb.242140
- **[B5]** Sato, K., Watanuki, Y., Takahashi, A., Miller, P.J.O., Tanaka, H., Kawabe, R., Ponganis, P.J., Handrich, Y., Akamatsu, T., Watanabe, Y., Mitani, Y., Costa, D.P., Bost, C.-A., Aoki, K., Amano, M., Trathan, P., Shapiro, A., Naito, Y. (2007). Stroke frequency, but not swimming speed, is related to body size in free-ranging seabirds, pinnipeds and cetaceans. *Proc. R. Soc. B* 274:471–477. Table 1: thick-billed murres 0.95 kg, 2.46 strokes/s swimming, 1.4 m/s. https://doi.org/10.1098/rspb.2006.0005, https://pmc.ncbi.nlm.nih.gov/articles/PMC1766382/
- **[B6]** Lovvorn, J.R., Liggins, G.A., Borstad, M.H., Calisal, S.M., Mikkelsen, J. (2001). Hydrodynamic drag of diving birds: effects of body size, body shape and feathers at steady speeds. *J. Exp. Biol.* 204:1547–1557. Abstract: frozen birds had 2–6× the drag of cast models; the murre's drag values were not obtainable (paywalled). https://doi.org/10.1242/jeb.204.9.1547 (Not Lovvorn, Croll & Liggins, which is 1999, *J. Exp. Biol.* 202:1741.) The drawn murre's 0.36 m length is from Lapsansky, A.B., Tobalske, B.W. (2019), Upstroke-based acceleration and head stabilization are the norm for the wing-propelled swimming of alcid seabirds, *J. Exp. Biol.* 222:jeb201285, https://par.nsf.gov/servlets/purl/10122693 (drawing only).

- **[B7]** Hamer, K.C., Phillips, R.A., Wanless, S., Harris, M.P., Wood, A.G. (2000). Foraging ranges, diets and feeding locations of gannets *Morus bassanus* in the North Sea: evidence from satellite telemetry. *Mar. Ecol. Prog. Ser.* 200:257–264. Bass Rock adults 2.89 ± 0.23 kg (n = 40). https://doi.org/10.3354/meps200257
- **[B8]** Ropert-Coudert, Y., Daunt, F., Kato, A., Ryan, P.G., Lewis, S., Kobayashi, K., Mori, Y., Grémillet, D., Wanless, S. (2009). Underwater wingbeats extend depth and duration of plunge dives in northern gannets *Morus bassanus*. *J. Avian Biol.* 40(4):380–387. Abstract: momentum alone never took them below about 11 m; wingbeats reached up to 24 m; starts above 40 m add little depth. https://doi.org/10.1111/j.1600-048X.2008.04592.x, https://nora.nerc.ac.uk/id/eprint/7664/ (abstract only read)
- **[B9]** Ropert-Coudert, Y., Grémillet, D., Ryan, P., Kato, A., Naito, Y., Le Maho, Y. (2004). Between air and water: the plunge dive of the Cape gannet *Morus capensis*. *Ibis* 146:281–290. Abstract: descent on momentum at 2.87 ± 1.53 m/s, "no or a very low deceleration" at entry, a passive glide back up on their buoyancy. https://doi.org/10.1111/j.1474-919x.2003.00250.x (abstract only read)
- **[B10]** North Berwick (2 km from Bass Rock) climate averages: August mean daily maximum 18 °C, sea 13–14 °C (weather2travel.com, https://www.weather2travel.com/scotland/north-berwick/climate); August sea 14 °C, range 11–16 °C (seatemperature.net, https://seatemperature.net/monthly/north-berwick-scotland-united-kingdom-sea-temperature-in-august-6443).
- **[B11]** Scottish Government, Scotland's Marine Atlas, North East region profile: surface salinity 34.44–34.82. https://www.gov.scot/publications/scotlands-marine-atlas-information-national-marine-plan/
- **[B12]** Debenedetti, F., Jung, S. (2024). Effect of feathers on drag in plunge-diving birds. *Ann. N.Y. Acad. Sci.* 1537:74–81. https://doi.org/10.1111/nyas.15181. A 20° cone projectile of 38.5 cm² frontal area, C_D ≈ 0.3; feathers roughly double C_D against a smooth surface; added mass taken as half the displaced mass.
- **[B13]** Wilson, R.P., Hustler, K., Ryan, P.G., Burger, A.E., Nöldeke, E.C. (1992). Diving birds in cold water: do Archimedes and Boyle determine energetic costs? *Am. Nat.* 140:179–200. https://doi.org/10.1086/285409 (not read: paywalled)
- **[B14]** Lovvorn, J.R., Jones, D.R. (1991). Effects of body size, body fat, and change in pressure with depth on buoyancy and costs of diving in ducks (*Aythya* spp.). *Can. J. Zool.* 69:2879–2887. Abstract: mass-specific plumage air volume falls with body mass. https://doi.org/10.1139/z91-406 (abstract only read)
---

## 13. Corrections made while implementing (2026-12-03)

The implementation reproduces every reference case. Where it does not match the first draft of this document, the draft was wrong, and the text above has been corrected:

| # | Where | Was | Now | Why |
|---|---|---|---|---|
| 1 | §3.4, RC-4 | A_lat = 4.845 cm²; worked example 4.845×10⁻⁴ m² | 48.45 cm² = 4.845×10⁻³ m² | Unit typo; the computed G values already used 4.845×10⁻³ |
| 2 | §6.1 | q″ = h_fg,sw·m″, h_fg,sw = h_fg,w(1 − S/1000) | q″ = h_fg,w·m″ | m″ is a vapour flux; Sharqawy Eq. 37 is per kg of seawater (−4 %). The draft's numbers already used h_fg,w |
| 3 | §3.4, §6.1, RC-5, RC-8, §6.3, §8, §11, W16 | Natural convection (water) and evaporation (air) evaluated at the motor node temperature | Evaluated at the can surface behind R_seal, solved from the series network | The potting drop is ~20 K in water. RC-5 motor 80→45 °C: 39.7 → 44.6 s; RC-8 second-leg limit 140 → 137 s after exit; film gain +32 → +29 s |
| 4 | RC-7, RC-8 | R_seal rounded to 0.166 K/W | 0.16579 K/W | RC-8 motor at 150 s 86.2 → 86.1 °C; RC-7 at 35 °C 160 → 161 s |
| 5 | §4.2 | Same-thrust rpm 164 | 164 by similarity from her 4825 rpm; 167 from the operating-point model (mean C_T) | Both are now stated |
| 6 | §4.4 | Q = (C_Q/C_T) D T | Q = (C_Q/(k_CT C_T)) D T | Makes W4's "current per newton up to 37 %" true in the formula |
| 7 | §4.4 | Refit hover 5240 rpm | 5466 rpm | Interpolation of her table at 0.6943; the 248 N·m already used 5466 |
| 8 | §4.6 | 6″ row 709 rpm, 3.06 A | 705 rpm, 3.07 A (D = 0.1524 m) | Rounding of the prop diameter |
| 9 | §5.1 | Endurance 16.5 → 11.6 min | 16.2 → 11.3 min | Her state of charge also draws the pack's I²R |
| 10 | §5.2, §11.2 | Pod dropped: 4.17 N, thrust make-up "about 1 W" | 4.18 N; about 2.5 W | At 0.54 N per motor the no-load current I₀ dominates the power |
| 11 | §5.4 | Terminal speed for ±1.5 N (150 ml): 0.17–0.24 m/s | ±2.0 N (±200 ml): 0.20 m/s (0.28 at C_dA 0.05) | The tank is 400 ml (§5.2); 150 ml was Loon's |
| 12 | §3.2 | Re_ω 7500 / 14 900 / 39 300 | 7400 / 14 800 / 37 600 | 39 300 was evaluated at 300 rpm, not 287 |
| 13 | §3.3, §3.5, §8, §11.3 | Fans-on sink G 0.143 W/K | 0.142 W/K | 0.1425 rounds down |
| 14 | W6 | G_m sensitivity to Becker's Re "about 12 %" | 10–23 % | 12 % holds only near the current limit. Added: Pr 7.0 at 21 °C is beyond Becker's 6.4 (flagged); swim-speed crossflow on the can not added (conservative) |
| 15 | §1.2 | `surface` medium undefined | Floating, props clear: motors stopped in air, hull and sinks in water | Needed for float-and-fly (§5.5) |
| 16 | prototype script | Mass budget labelled the tank "300 ml"; a second no-hull deficit of 1.68 kg | 400 ml; one deficit, 1.81 kg | Labels only; numbers unchanged |
| 17 | §1.3, §5.4, game SW2 | Under water the attitude is free: the whole thrust vector points anywhere while the body stays level; 2.5 m/s top swim | Thrust only along the rotor axis; the body pitches to swim (rotor axis horizontal flat out, as Loon); 1.8 m/s top swim; SW5–SW7 added (§5.7) | A fixed-pitch quadrotor can only push along its rotor axis |

| 18 | W18 (new), RC-5, RC-7, RC-8, §6, §8, §11, game cards | The motor node's heat capacity was her 75 J/K although each potted motor carries 10 g of epoxy (§5.1 mass only) | 75 + 10 g × 1100 J/(kg K) = 86 J/K for a potted motor | Mass without heat capacity is inconsistent. **Old → new:** refit motor to 80 °C at 41.9 °C 98 → 112 s (unfilled 67 → 77 s; RC-7 35/38/45 °C: 161/126/82 → 184/144/94 s); RC-5 80→45 °C 44.6 → 51.1 s; RC-8 motor at 150 s 86.1 → 84.4 °C, at 420 s 82.1 → 79.8 °C, second-leg limit 137/108 → 152/124 s (wet/dry); pod exit 63.9 → 62.1 °C. Battery, ESC and sink unchanged |
| 19 | §6.1, `aquatic.js` | JS: a film reaching zero inside a step was located by linear interpolation of the RK4 end point, whose late stages ran with evaporation already off | The zero located on the RK4 sub-step itself (Illinois regula falsi, 1e-12 kg) | The linear guess left a few mg of film unevaporated, up to 5.8 J of latent heat (1e-4 of the rejected heat) and 0.017 °C. Now the worst trajectory parity is 3×10⁻³ °C |
| 20 | W17 (new), R4 | The 6 W ballast pump was mentioned but not in the energy balance | Drawn from the battery while it runs, rejected straight to the sea | Thermally negligible, energetically comparable to a slow swim (§9 W17) |
| 21 | W19 (new), §4.3–4.4, §5.4, RC-4, RC-8, §10.2, §10.6, §11.1, game SW2 | Static thrust at any speed: n = √(T/(C_T ρ D⁴)) whatever the swim speed, so her props swam 0.5 m/s at 56 rpm, 1 m/s at 113 rpm, and up to 2.5 m/s level (1.8 m/s props flat on) | The props' advance ratio: C_T and C_Q fall with J = V/(nD) to zero thrust at J₀ = 0.40 [A37]; her props top out at 0.97 m/s level, 0.89 m/s props flat on | A 15×5 prop advances only 0.127 m per turn: at 113–290 rpm that is 0.24–0.6 m/s, so it cannot push the drone at 1–2.5 m/s. **Old → new:** swim 0.5 m/s 56 → 212 rpm, 2.41 → 8.94 A, 5.4 → 70.0 W, motor 33.3 → 35.4 °C; the 1.0 m/s case (now impossible, 31.9 A) replaced by 0.8 m/s (339 rpm, 20.9 A, 349 W, 44.4 °C); RC-8 second-leg limit 152 / 124 → 150 / 122 s, pod exit 62.1 → 62.4 °C; AV12's 1.5 m/s steady (36.8 °C) → 0.8 m/s (44.4 °C); AI8 swim 0.061 → 0.225 W/K. Static (bollard) cases unchanged: 41.5 N at 287 rpm, 57.9 °C; RC-3's 94 rpm, 16.6 W |
| 22 | `steady_water` | Its reported operating point (rpm, ESC heat, total power) was taken at rest even for a swim | The swim's own operating point (advance and gear) | Found with W19; before W19 the two were the same, so no earlier number changed |

Not changed (negligible): the copper coefficient 0.00393 K⁻¹ is quoted at 20 °C [A31] and applied from a 25 °C reference resistance, which is about 0.3 % on R at 58 °C.

## 14. Change log

| Date | Change |
|---|---|
| 2026-12-03 | Implementation of this specification (`aquatic.py`, `aquatic.js`, tests, reference cases). |
| 2026-12-03 | Motors stopped in the air (`MOTORS_STOPPED`, `her_rates`), per-step air temperature and humidity (`AirInput`, `SurfaceInput`, `cave_air`: the cave's saturated air pocket, W3), the ballast pump in the energy balance (W17), the potting's heat capacity in the motor node (W18), JS film-event location (§13 rows 18–20); Python and JS identical, the reference JSON regenerated. The game's own dives against the Python (§10.5). The investigation suite (§10.6). The level renamed Atlantis: its air and sea are the reference warm sea, Persian Gulf summer values (code names `DUBAI` kept). |
| 2026-12-04 | The props' advance ratio in water (W19, §13 rows 21–22) and the geared drive R5b (W20, §4.6): `propeller_operating_point(speed, gear_ratio, gear_eta)`, `max_water_thrust(speed, refit)`, `with_drive`, `REFIT_GEARED`, `geared_air_throttle`; the swim cases moved to feasible speeds (0.8 m/s for her props); tests, reference cases, investigations and the JS reference JSON regenerated. |
| 2026-12-06 | The Naviator layout (R9, W22, §4.7): coaxial interference on the induced power (`induced_power_ideal`, `kappa_int` in `propeller_operating_point` and `max_water_thrust`, `coax_air_extra`), `naviator_system`, `REFIT_NAVIATOR`; validated against the Rutgers bench (6.20 vs ≈ 6.2 kgf at 36 A). |
| 2026-12-06 | Murre Sprint challenge (§5.8): water props of another size at her P/D (W21: `RefitParameters.prop_diameter`, `water_prop_system`, `waterPropParams`), `game/src/sim/murreRace.js` (MR1–MR6, bird sources [B1]–[B6]), race and setup-grid parity against `simulate_hybrid`. Her props (prop_diameter 0) give every earlier number unchanged. |
| 2026-12-06 | The plunge dive (§5.9, PD1–PD9): `aerotherm_model/plunge.py`, the AquaMAV [A5] against a northern gannet fitted to its measured 11 m momentum ceiling [B8], with the dive's energy ledger and entropy generation; `tests/test_plunge.py`. Nothing in the thermal model changes. |
| 2026-12-06 | The Plunge Dive challenge in the game (§5.9, PL1–PL3): `game/src/physics/plunge.js` (parity with `plunge.py`), `game/src/sim/plungeDive.js`, `game/src/ui/plungeDive.js`; §0 lists the 12/3 asks. |

# AeroTherm

**Can a delivery drone keep its cool?** A thermodynamic model of a quadcopter's battery, speed controllers, motors and heat sink, validated in Python, explored on a website, and turned into a 3D game where you fly the drone before its parts overheat.

![AeroTherm: the flight game's start screen](docs/images/game-hero.jpg)

### [Play it at victoria-aerotherm.streamlit.app](https://victoria-aerotherm.streamlit.app)

The game is page **05 / FLIGHT GAME**.

## A look around

| | |
|---|---|
| ![A delivery level with quiz gates](docs/images/game-level.jpg) | ![X-ray view: every part's temperature, live](docs/images/game-xray.jpg) |
| **Fly a delivery** through quiz gates | **X-ray view** (key X) shows each part heating up |
| ![The delivery map](docs/images/game-map.jpg) | ![The Test Lab](docs/images/game-testlab.jpg) |
| **Pick a delivery** on the map | **Test Lab** runs the website's flight tests |

On the website, the **Flight Test** page runs the same model live, with gauges and a temperature plot for the whole flight:

![The website's Flight Test page](docs/images/website-flight-test.jpg)

## Run it locally

```bash
git clone https://github.com/vcrojas5/aerotherm && cd aerotherm
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
streamlit run aerotherm.py
```

The built game is committed (`game/dist/`), so the website needs no Node. To work on the game: `cd game && npm install && npm run build`.

## How it's built

The drone is modelled as four lumped thermal nodes (battery, ESC, motor, heat sink) whose energy balances are integrated with SciPy, using the motor manufacturer's data, a finned heat sink with fans, and a choice of cooling strategies. The analysis scripts validate the model (the First Law closes to about 1e-8 J) and run the investigations and optimizations behind the project's findings. The website reruns the model live, and the game uses a JavaScript copy of it that the tests hold to the Python within 0.0001 °C.

An aquatic extension (`aerotherm_model/aquatic.py`, specified in `docs/aquatic_model.md`) lets the drone dive and fly out wet, in the game's water level, Atlantis Rescue, whose air and sea are the level's reference warm sea: Persian Gulf summer values (41.9 °C air, 33 °C sea at 40 g/kg). The air legs call the validated model unchanged; under water the motors are driven by thrust, cooled by seawater through their potting, and the battery sits in a sealed hull. Its water assumptions W1–W20 sit next to the flight assumptions F1–F8 in `game/README.md`. The website's **06 / DIVE TEST** page runs it live, and `analysis/aquatic_investigations.py` validates it the way her `validation.py` validates the air model.

```
aerotherm.py         the website (Streamlit)
aerotherm_model/     the model: parameters.py, model.py, live_engine.py; aquatic.py (air/water/air)
analysis/            validation, investigations, optimization, ... -> results/
results/             generated CSV and PNG files, one folder per script
archive/             the first version's code and results
game/                the 3D flight game (Three.js), see game/README.md
tests/               pytest checks for the model and the website
docs/aquatic_model.md  the air/water/air extension: physics spec, W1-W22, reference cases, parity, investigations
docs/images/         these screenshots (node scripts/screenshots.mjs)
```

Regenerate a results folder from the repo root, for example `python -m analysis.validation`.

## What Prof. Penkova asked for (12/2), and where it is

| Ask | What answers it | Where | Checked by |
|---|---|---|---|
| A drone that flies, goes under water and flies out | Air / water / surface thermal model on top of the validated air model; the game's water level; the website page | `aquatic.py`, `game/src/physics/aquatic.js`, `game/src/sim/hybridDrone.js`; site page 06 / DIVE TEST | `tests/test_aquatic.py`, `game/test/aquatic.test.js`, `game/test/diveParity.test.js` |
| Under water it relies on buoyancy, not lift | Hull, pod and ballast tank budget, net buoyancy and drag; the ballast pump's 6 W in the energy balance (W17) | spec §5, W9–W11, W17 | `test_budget_neutral_buoyancy_hull_and_ballast`, `test_ballast_pump_power_w17` |
| Diving birds, origami / folding wings | Water-entry slam (gannets), folding arms as refit R7 | spec §5.6, §8, §11.4 | RC-10 (`test_rc10_entry_and_rules`) |
| Motors insulated from the water | Potted stators: series resistance (W12) and the epoxy's heat capacity (W18); sealed ESC box and hull | spec §3.4, §7, §8 | RC-4, RC-7; AV12 sensitivity |
| Propellers that work in both media | Thrust similarity (same thrust: same current, 1/29 the rpm), continuity-calibrated circuit losses | spec §4 | RC-2, RC-3, RC-4 |
| It comes out wet | Evaporating film after a wet exit (W16); wet-bulb; the cave's saturated air pocket (no evaporation below the air temperature, W3) | spec §6, W3, W16 | RC-8, RC-9, AV5, AI9, `test_cave_air_pocket_saturated_no_wet_bulb_depression` |
| Navy missions, lost cave divers | Atlantis Rescue: dive, quiz gates, the cave and its air pocket, the diver, the breach | `game/src/sim/missions.js` (deep-dive) | `game/test/dive.test.js`, `diveParity.test.js` (the level as flown) |
| "The game can project the best way to create the drone and simulate it" | Four refit kits with computed trade-offs; operating envelope; sensitivity; the website's interventions (dive now, breach, drop the pod) | spec §8, §10.6 (AI4, AV12); site page 06 | `tests/test_aquatic_investigations.py`, `tests/test_website.py` |
| Rigor: how everything corresponds | One chain of parity tests: `model.py` ↔ `thermal.js`, `live_engine.py` ↔ the Flight Test, `aquatic.py` ↔ `aquatic.js`, and the game's own dives ↔ `aquatic.py` (worst 3×10⁻⁶ °C); analytical, convergence, equilibrium and Second Law checks of the water model (AV3, AV4, AV5, AI8) | spec §10 | `game/test/parity.test.js`, `flightTest.test.js`, `aquatic.test.js`, `diveParity.test.js`, `tests/test_aquatic_investigations.py` |

## What she asked for on 12/3 (the Atlantis demo), and where it is

| Ask | What answers it | Where | Checked by |
|---|---|---|---|
| Keep the air props or fit a water drive: "do both and have the user choose" | Three drives from published vehicles: same props (Loon Copter), a two-speed gearbox (TJ-FlyingFish), eight rotors (Naviator); the game's drone select | spec §4.6, §4.7; `game/src/ui/droneSelect.js` | `tests/test_aquatic.py`, `game/test/diveParity.test.js`, `game/test-browser/droneSelect.test.js` |
| Going under, it should fold, like a bird | Imperial's AquaMAV folds its wings and plunge-dives beside a northern gannet: air drag, the entry's momentum loss, water drag and buoyancy, with the First Law ledger and the entropy generated | spec §5.9; `aerotherm_model/plunge.py`; the game's Plunge Dive | `tests/test_plunge.py`, `game/test/plunge.test.js`, `game/test-browser/plungeDive.test.js` |
| Two or three drones compete, a diving bird as the baseline: which gets closest? | Three drone setups against a thick-billed murre over 50 m (speed, power, energy); the AquaMAV against the gannet (depth) | spec §5.8, §5.9; the game's Murre Sprint and Plunge Dive | `game/test/raceParity.test.js`, `game/test/plungeDive.test.js` |
| Heat transfer in air against water, the waterproofing's thermal resistance | Every node's convection in air and in seawater; the potting as a series resistance | spec §3, §3.4 | RC-4, RC-7, AV12 |
| Saving energy: endurance, the battery | Energy balances for every flight and dive; power against the bird's. Recharging under water is not modelled | spec §4, §5.8, §5.9, §7 | `tests/test_aquatic.py`, `tests/test_plunge.py` |
| Removing and refitting parts on the real drone | Not modelled. She left open whether it is needed | spec §8 | |

## Tests

- `pip install -r requirements-dev.txt && pytest`: energy balance, limits, flight-test scores, and every website page (headless).
- `cd game && npm test`: the game's physics against the Python model, plus missions, maps and controls.
- `cd game && npm run test:browser`: the game in a real Chrome.
- GitHub Actions runs `pytest` and `npm test` on every push.

---

Victoria Rojas Raygoza · AME 310, USC Viterbi, Fall 2026

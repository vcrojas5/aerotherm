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

An aquatic extension (`aerotherm_model/aquatic.py`, specified in `docs/aquatic_model.md`) lets the drone dive in the Arabian Gulf and fly out wet. The air legs call the validated model unchanged; under water the motors are driven by thrust, cooled by seawater through their potting, and the battery sits in a sealed hull. Its water assumptions W1–W16 sit next to the flight assumptions F1–F8 in `game/README.md`.

```
aerotherm.py         the website (Streamlit)
aerotherm_model/     the model: parameters.py, model.py, live_engine.py; aquatic.py (air/water/air)
analysis/            validation, investigations, optimization, ... -> results/
results/             generated CSV and PNG files, one folder per script
archive/             the first version's code and results
game/                the 3D flight game (Three.js), see game/README.md
tests/               pytest checks for the model and the website
docs/aquatic_model.md  the air/water/air extension: physics spec, W1-W16, reference cases
docs/images/         these screenshots (node scripts/screenshots.mjs)
```

Regenerate a results folder from the repo root, for example `python -m analysis.validation`.

## Tests

- `pip install -r requirements-dev.txt && pytest`: energy balance, limits, flight-test scores, and every website page (headless).
- `cd game && npm test`: the game's physics against the Python model, plus missions, maps and controls.
- `cd game && npm run test:browser`: the game in a real Chrome.
- GitHub Actions runs `pytest` and `npm test` on every push.

---

Victoria Rojas Raygoza · AME 310, USC Viterbi, Fall 2026

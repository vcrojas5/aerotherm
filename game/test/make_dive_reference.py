"""Replays the game's recorded dives (test/dive_inputs.json, written by
record_dives.mjs: the game's own water level flown by its test pilot with
each refit kit) through the Python reference model,
aerotherm_model/aquatic.py simulate_hybrid, one segment per thermal step
the game took, with exactly the inputs the game passed (throttle or
MOTORS_STOPPED, thrust, swim speed, depth, the ballast pump's running
fraction, the cave pocket's air). diveParity.test.js then holds the
game's stepping to these values, as flightTest.test.js holds the Flight
Test to live_engine.py.

Run from the repo root:  python game/test/make_dive_reference.py
Writes game/test/dive_reference.json. Nothing in the model is changed.
"""
import json
import math
import sys
import time
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from aerotherm_model import aquatic as aq  # noqa: E402
from aerotherm_model.model import CoolingControl  # noqa: E402
from aerotherm_model.parameters import SYSTEM  # noqa: E402

HERE = Path(__file__).resolve().parent
KITS = {"filled": aq.REFIT, "unfilled": aq.REFIT_UNFILLED, "aluminium": aq.REFIT_ALUMINIUM, "fans": aq.REFIT_FANS,
        "geared": aq.REFIT_GEARED, "coaxial": aq.REFIT_NAVIATOR}


def to_input(medium, inp):
    """The game's step input as simulate_hybrid takes it."""
    if medium == "air":
        if isinstance(inp, dict):
            return aq.AirInput(**inp)
        return aq.MOTORS_STOPPED if inp == 0 else float(inp)
    if medium == "water":
        return aq.WaterInput(**inp)
    return aq.SurfaceInput(**inp) if isinstance(inp, dict) else None


def r(v):
    v = float(v)
    return None if math.isnan(v) else float(f"{v:.13g}")


def replay(rec):
    refit = KITS[rec["refit"]]
    s = rec["system"]
    system = replace(SYSTEM, ambient_temp=s["ambient_temp"], initial_temp=s["initial_temp"],
                     payload_mass=s["payload_mass"])
    if refit.coaxial:   # the Naviator layout: eight of her branches (W22)
        system = aq.naviator_system(system)
    sea = aq.SeaParameters(**rec["sea"])
    c = rec["control"]
    control = CoolingControl(c["mode"], c["speed"], c.get("start_temp", 45.0), c.get("full_temp", 70.0))
    segs = [(f"{i}", m, dt, to_input(m, inp)) for i, (m, dt, inp) in enumerate(rec["segs"])]
    t0 = time.time()
    # one solve_ivp per game step (each is ~0.1 s, so max_step does not bind); a row at each step's end
    df = aq.simulate_hybrid(segs, refit=refit, sea=sea, control=control, system=system, initial=rec["T0"],
                            output_step=1e9, max_step=1.0)
    assert len(df) == len(segs) + 1, (len(df), len(segs))
    cols = ["battery_C", "esc_C", "motor_C", "sink_C", "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J",
            "rejected_heat_J"]
    rows = []
    for g in rec["game"]:
        k = g[0]                      # after k steps
        row = df.iloc[k]
        rows.append([k, r(row.time_s)] + [r(row[c]) for c in cols] + [r(row.motor_film_g / 1000), r(row.sink_film_g / 1000),
                                                                      r(row.energy_residual_J)])
    last = df.iloc[-1]
    return dict(
        refit=rec["refit"], n=len(segs), seconds=len(rows), solve_s=round(time.time() - t0, 1),
        columns=["step", "t", "battery", "esc", "motor", "sink", "energy_J", "shaft_J", "cooling_J", "rejected_J",
                 "motor_film_kg", "sink_film_kg", "residual_J"],
        rows=rows,
        peak={c: r(df[c].max()) for c in ("battery_C", "esc_C", "motor_C", "sink_C")},
        final=dict(t=r(last.time_s), soc=r(last.soc), max_residual_J=r(df.energy_residual_J.abs().max()),
                   pump_J=r(sum(dt * refit.pump_power * getattr(inp, "pump", 0.0) for _, _, dt, inp in segs))),
        first={part: aq.first_crossing(df, f"{part}_C", lim) for part, lim in
               (("motor", 80.0), ("esc", 85.0), ("battery", 55.0))},
    )


def main():
    rec = json.loads((HERE / "dive_inputs.json").read_text())
    out = {"source": rec["recorded"], "kits": {}}
    for kit, data in rec["kits"].items():
        out["kits"][kit] = res = replay(data)
        print(f"{kit}: {res['n']} game steps replayed in {res['solve_s']} s; peaks {res['peak']}; "
              f"max |residual| {res['final']['max_residual_J']:.1e} J; pump {res['final']['pump_J']:.1f} J")
    (HERE / "dive_reference.json").write_text(json.dumps(out))
    print("wrote dive_reference.json")


if __name__ == "__main__":
    main()

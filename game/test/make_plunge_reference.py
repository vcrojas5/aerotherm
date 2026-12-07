"""The plunge dive's reference numbers for the game: aerotherm_model/plunge.py
run over the dives the challenge offers (both divers, every fold height)
and a grid of bare water entries. test/plunge.test.js holds
src/physics/plunge.js to them.

Run from the repo root:  python3 game/test/make_plunge_reference.py
Writes game/test/plunge_reference.json. Nothing in the model is changed.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from aerotherm_model import plunge as p  # noqa: E402

HERE = Path(__file__).resolve().parent
HEIGHTS = [1.0, 2.0, 5.0, 10.0, 15.0, 20.0, 25.0, 30.0, 37.0, 45.0, 60.0, 105.0]
KEYS_AIR = ["speed", "angle", "time", "horizontal", "drag_work"]
KEYS_WATER = ["depth", "path", "time", "v1", "added_mass", "slam_loss", "drag_work", "buoyancy_work", "gravity_work"]


def r(v):
    return float(f"{float(v):.15g}")


def dive(d, h, v0, ang):
    out = p.plunge(d, h, v0, ang, p.BASS_ROCK, p.BASS_ROCK_AIR)
    return {
        "height": h,
        "air": {k: r(out["air"][k]) for k in KEYS_AIR},
        "water": {k: r(out["water"][k]) for k in KEYS_WATER},
        "energy_start": r(out["energy_start"]),
        "entropy_generated": r(out["entropy_generated"]),
    }


def diver(d):
    return {k: (r(v) if isinstance(v, float) else v) for k, v in d.__dict__.items()}


def main():
    g = p.gannet()
    ref = {
        "lamb": {str(f): r(p.prolate_axial_added_mass(f)) for f in (1.0, 2.0, 4.0, 6.0, 10.0, 20.0)},
        "air_density": {str(t): r(p.air_density(t)) for t in (15.0, 18.0, 33.0)},
        "aquamav": diver(p.AQUAMAV),
        "gannet": diver(g),
        "aquamav_dives": [dive(p.AQUAMAV, h, 10.0, 0.0) for h in HEIGHTS],
        "gannet_dives": [dive(g, h, 0.0, 90.0) for h in HEIGHTS],
        "water_grid": [],
    }
    for name, d in (("aquamav", p.AQUAMAV), ("gannet", g)):
        for v in (2.0, 9.1, 20.0, 36.6):
            for ang in (45.0, 70.0, 90.0):
                w = p.water_phase(d, v, ang, p.BASS_ROCK)
                ref["water_grid"].append({"diver": name, "speed": v, "angle": ang,
                                          **{k: r(w[k]) for k in KEYS_WATER}})
    (HERE / "plunge_reference.json").write_text(json.dumps(ref, indent=1) + "\n")
    print("wrote", HERE / "plunge_reference.json", len(ref["water_grid"]), "water cases")


if __name__ == "__main__":
    main()

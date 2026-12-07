"""Replays the game's recorded Murre Sprint races (test/race_inputs.json,
written by record_race.mjs) through the Python reference model,
aerotherm_model/aquatic.py simulate_hybrid, one segment per thermal step
the game took, with exactly the inputs it passed (thrust, swim speed,
depth, inflow). Also computes every setup the game offers (prop size x
water gear, W20/W21): its top swim speed with the props flat on to the
flow (C_dA,v 0.10, max_swim_speed) and, where it can, the steady swim at
the murre's 1.6 m/s (steady_water). raceParity.test.js holds the game's
murreRace.js to these numbers.

Run from the repo root:  python3 game/test/make_race_reference.py
Writes game/test/race_reference.json. Nothing in the model is changed.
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

HERE = Path(__file__).resolve().parent
INCH = 0.0254
SPEED = 1.6           # m/s, the murre's swim (Lovvorn et al. 2004)
DEPTH = 2.0           # m, the race lane's prop depth


def race_refit(prop, gear):
    """game/src/sim/murreRace.js raceRefit: the standard kit, the drive, the water props."""
    r = aq.REFIT if gear == 1 else replace(aq.REFIT_GEARED, gear_ratio=float(gear))
    return replace(r, prop_diameter=0.0 if prop == 15 else prop * INCH)


def r(v):
    v = float(v)
    return None if math.isnan(v) else float(f"{v:.13g}")


def replay(rec):
    refit = race_refit(rec["prop"], rec["gear"])
    segs = [(f"{i}", m, dt, aq.WaterInput(**inp)) for i, (m, dt, inp) in enumerate(rec["segs"])]
    t0 = time.time()
    df = aq.simulate_hybrid(segs, refit=refit, sea=aq.DUBAI, system=aq.dubai_system(), initial=rec["T0"],
                            output_step=1e9, max_step=1.0)
    assert len(df) == len(segs) + 1, (len(df), len(segs))
    cols = ["battery_C", "esc_C", "motor_C", "sink_C", "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J",
            "rejected_heat_J"]
    last = df.iloc[-1]
    return dict(
        n=len(segs), solve_s=round(time.time() - t0, 1),
        rows=[[r(df.iloc[k][c]) for c in cols] for k in range(0, len(df), 10)] + [[r(last[c]) for c in cols]],
        steps=list(range(0, len(df), 10)) + [len(df) - 1],
        peak={c: r(df[c].max()) for c in ("battery_C", "esc_C", "motor_C", "sink_C")},
        max_residual_J=r(df.energy_residual_J.abs().max()),
        peak_battery_A=r(df.battery_current_A.max()), peak_phase_A=r(df.phase_current_A.max()),
    )


def sheet(prop, gear):
    refit = race_refit(prop, gear)
    top = aq.max_swim_speed(CdA=0.10, refit=refit)
    out = dict(prop=prop, gear=gear, top=r(top))
    if top > SPEED:
        rho = aq.seawater(aq.DUBAI.sea_temp, aq.DUBAI.salinity)["rho"]
        st = aq.steady_water(aq.WaterInput(thrust=0.5 * rho * 0.10 * SPEED**2 / 4, speed=SPEED, depth=DEPTH), refit=refit)
        op = st["op"]
        out["at"] = dict(power_W=r(st["total_power_W"]), motor_C=r(st["motor_C"]), esc_C=r(st["esc_C"]),
                         phase_A=r(op["phase_current_A"]), rpm=r(op["rpm"]), J=r(op["advance_ratio"]),
                         prop_eff=r(op["thrust_N"] * SPEED / op["prop_W"]))
    return out


def main():
    rec = json.loads((HERE / "race_inputs.json").read_text())
    out = {"source": rec["recorded"], "races": {}, "grid": [sheet(g["prop"], g["gear"]) for g in rec["grid"]]}
    for rid, data in rec["races"].items():
        out["races"][rid] = res = replay(data)
        print(f"{rid}: {res['n']} steps in {res['solve_s']} s; peaks {res['peak']}; |residual| {res['max_residual_J']:.1e} J")
    (HERE / "race_reference.json").write_text(json.dumps(out))
    print("wrote race_reference.json")


if __name__ == "__main__":
    main()

"""The water level's setup screen (game/src/ui/droneSetup.js) lets the
player choose the drone type's water gear and the kit's potting, fans and
hull, each on its own. This writes what the Python reference model,
aerotherm_model/aquatic.py, gives for every setup on offer (8 kits x the
same props, the gearbox at 3:1, 5:1 and 8:1, and the Naviator's eight
rotors): the top swim speed (props flat on, C_dA,v 0.10), the steady
swim there (steady_water), the battery's rates at 45 degC, the mass and
hover throttle, and the seconds a 700 s hover in the level's 41.9 degC
air takes to bring the motors, ESCs and battery to their limits.
setupParity.test.js holds the game's sim/refit.js diveSetupSheet to these.

Run from the repo root:  python3 game/test/make_setup_reference.py
Writes game/test/setup_reference.json. Nothing in the model is changed.
"""
import json
import math
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from aerotherm_model import aquatic as aq  # noqa: E402
from aerotherm_model.model import CoolingControl  # noqa: E402
from aerotherm_model.parameters import BATTERY, ESC, MOTOR  # noqa: E402

HERE = Path(__file__).resolve().parent
AIR = 41.9            # degC, the level's air
CDA = 0.10            # m^2, props flat on (SW2)
DEPTH = 2.0           # m
BATTERY_C = 45.0      # degC, where the battery's warming rate is quoted (sim/refit.js SETUP_BATTERY_C)
HOVER_S = 700.0
CONTINUOUS = CoolingControl("constant", 1.0)
INCH = 0.0254
# (drive, gear, prop in): her 15 in props on every drone that flies; the Murre
# Sprint's swim-only drone on water props of the same shape (W21), direct or geared
SETUPS = [("direct", None, 15), ("geared", 3, 15), ("geared", 5, 15), ("geared", 8, 15), ("coaxial", None, 15)] + [
    (d, g, p) for p in (6, 8, 10, 12) for d, g in (("direct", None), ("geared", 3), ("geared", 5), ("geared", 8))]


def kit_name(potting, fans, hull):
    parts = [p for p in ("unfilled" if potting == "unfilled" else None, "fans" if fans else None,
                         "aluminium" if hull == "aluminium" else None) if p]
    return "+".join(parts) or "filled"


def r(v):
    if v is None:
        return None
    v = float(v)
    return None if math.isnan(v) else float(f"{v:.13g}")


def crossing(df, column, limit):
    """First time the column crosses the limit, linear between the logged rows (sim/refit.js crossing)."""
    t, y = df.time_s.to_numpy(), df[column].to_numpy()
    for k in range(1, len(t)):
        if y[k - 1] < limit <= y[k]:
            return t[k - 1] + (limit - y[k - 1]) / (y[k] - y[k - 1]) * (t[k] - t[k - 1])
    return 0.0 if len(t) and y[0] >= limit else None


out = {"air": AIR, "cda": CDA, "depth": DEPTH, "battery_C": BATTERY_C, "hover_s": HOVER_S, "setups": []}
hover_cache = {}
for potting in ("filled", "unfilled"):
    for fans in (False, True):
        for hull in ("acrylic", "aluminium"):
            kit = kit_name(potting, fans, hull)
            base = replace(aq.REFIT, name=kit, potting=potting, fans=fans, hull=hull)
            for drive, gear, prop in SETUPS:
                refit = aq.with_drive(base, drive)
                if gear is not None:
                    refit = replace(refit, gear_ratio=float(gear))
                if prop != 15:
                    refit = replace(refit, prop_diameter=prop * INCH)
                system = aq.dubai_system(AIR)
                if drive == "coaxial":
                    system = aq.naviator_system(system)
                n = system.n_motors
                rho = aq.seawater(aq.DUBAI.sea_temp, aq.DUBAI.salinity)["rho"]
                top = aq.max_swim_speed(aq.DUBAI, system, CDA, aq.CIRCUIT, refit)
                drag = 0.5 * rho * CDA * top ** 2
                wi = aq.WaterInput(thrust=drag / n, speed=top, depth=DEPTH)
                st = aq.steady_water(wi, refit, aq.DUBAI, system)
                y = np.array([BATTERY_C, st["esc_C"], st["motor_C"], st["sink_C"], 0, 0, 0, 0, 0, 0], dtype=float)
                rt = aq.rates_hybrid(y, "water", wi, CONTINUOUS, refit, aq.DUBAI, system)
                caps = aq.capacitances(refit=refit)
                mass = aq.refit_mass(refit, system)
                # sim/refit.js hoverAt: under her table's lightest point (the Naviator's eight rotors
                # share the weight) the hover is read at the table's first row, 50 % throttle
                kgf = mass * system.gravity / system.n_motors / system.newtons_per_kgf
                throttle = float(aq.THROTTLE_DATA[0]) if kgf < aq.THRUST_DATA[0] else aq.hover_throttle(mass, system)
                # the hover does not depend on the water gear (the air path is direct at any ratio)
                hk = (kit, drive)
                if prop != 15:
                    hv = None      # water props can't lift it: no air side
                elif hk not in hover_cache:
                    df = aq.simulate_hybrid([("air", HOVER_S, throttle)], refit=refit, sea=aq.DUBAI, control=CONTINUOUS,
                                            system=system, output_step=1.0, max_step=0.5)
                    hover_cache[hk] = dict(
                        motor_s=crossing(df, "motor_C", MOTOR.temp_limit), esc_s=crossing(df, "esc_C", ESC.temp_limit),
                        battery_s=crossing(df, "battery_C", BATTERY.temp_limit),
                        motor_end_C=df.motor_C.iloc[-1], esc_end_C=df.esc_C.iloc[-1],
                        hover_power_W=df.propulsion_power_W.iloc[0])
                if prop == 15:
                    hv = hover_cache[hk]
                op = st["op"]
                out["setups"].append(dict(
                    kit=kit, drive=drive, gear=gear, prop=prop, motors=n,
                    top=r(top), drag=r(drag), phase_A=r(op["phase_current_A"]), duty=r(op["duty"]),
                    advance=r(op["advance_ratio"]), prop_W=r(op["prop_W"]), thrust_N=r(op["thrust_N"]),
                    motor_rpm=r(op["motor_rpm"]), rpm=r(op["rpm"]), gear_loss_W=r(op["gear_loss_W"]),
                    total_power_W=r(st["total_power_W"]), motor_C=r(st["motor_C"]), esc_C=r(st["esc_C"]),
                    motor_heat_W=r(op["motor_heat_W"]),
                    battery_current_A=r(rt["battery_current_A"]), battery_heat_W=r(rt["battery_heat_W"]),
                    battery_rejection_W=r(rt["battery_rejection_W"]), battery_cap=r(caps[0]),
                    seal_K_W=r(aq.seal_resistance(refit)),
                    mass=r(mass), throttle=r(throttle), thrust_to_weight=r(aq.thrust_to_weight(mass, system, None if drive == "direct" else refit)),
                    hover=None if hv is None else {k: r(v) for k, v in hv.items()},
                ))
                print(kit, drive, gear, prop, f"top {top:.3f}", f"motor {st['motor_C']:.1f}", f"batt {rt['battery_heat_W']:.0f} W",
                      f"hover motor {hv['motor_s'] if hv else '-'}", flush=True)

(HERE / "setup_reference.json").write_text(json.dumps(out, indent=1) + "\n")
print(f"wrote {HERE / 'setup_reference.json'}: {len(out['setups'])} setups")

"""Reference values from aerotherm_model/aquatic.py for the JavaScript
parity tests (test/aquatic.test.js): seawater and moist-air properties,
the propeller and circuit coefficients, water operating points,
convection correlations, rates_hybrid key by key in every medium and
refit, steady states, buoyancy, and full air -> water -> air runs
(spec docs/aquatic_model.md, §10.3); also the motors stopped in the air,
a cave's saturated air pocket, the ballast pump (W17), the potting's
heat capacity (W18), the props' advance ratio (W19) and the geared
drive (W20, refit "geared" = aq.REFIT_GEARED).

Swim inputs are at speeds her props direct can reach with W19 (the level
body tops out at 0.97 m/s); the 1.0 m/s swims became 0.8 m/s.

Run from the repo root:  python game/test/make_aquatic_reference.py
Writes game/test/aquatic_reference.json. Nothing in the model is changed.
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
from aerotherm_model.aquatic import (  # noqa: E402
    DUBAI, DUBAI_FEBRUARY, REFIT, REFIT_UNFILLED, REFIT_FANS, REFIT_ALUMINIUM, REFIT_GEARED, NONE, CIRCUIT, SeaParameters,
    WaterInput,
    AirInput, SurfaceInput, MOTORS_STOPPED, cave_air,
)
from aerotherm_model.model import CoolingControl  # noqa: E402
from aerotherm_model.parameters import SYSTEM, BATTERY, MOTOR, ESC, FAN, HEATSINK  # noqa: E402

CONTROLS = {
    "Passive": CoolingControl("passive", 0.0),
    "Continuous": CoolingControl("constant", 1.0),
    "Optimized": CoolingControl("adaptive", 0.5, 55.0, 80.0),
}
REFITS = {"filled": REFIT, "unfilled": REFIT_UNFILLED, "fans": REFIT_FANS, "aluminium": REFIT_ALUMINIUM, "geared": REFIT_GEARED,
          "none": NONE}
SEAS = {"dubai": DUBAI, "february": DUBAI_FEBRUARY, "hot": SeaParameters(sea_temp=36.0, salinity=42.0, dew_point=30.0)}


def clean(v):
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        v = float(v)
        # 13 significant figures: far below the tests' 1e-9 relative tolerance
        return None if (math.isnan(v) or math.isinf(v)) else float(f"{v:.13g}")
    return v


def wi_json(wi):
    d = dict(thrust=wi.thrust, speed=wi.speed, depth=wi.depth, pump=wi.pump)
    if wi.advance is not None:
        d["advance"] = wi.advance          # W19: the props' inflow when it is not the swim speed
    return d


def input_json(inp):
    """A segment or rates input as JSON (the JS takes the same shapes)."""
    if isinstance(inp, WaterInput):
        return wi_json(inp)
    if isinstance(inp, AirInput):
        return dict(throttle=inp.throttle, air_temp=inp.air_temp, rh=inp.rh, pump=inp.pump)
    if isinstance(inp, SurfaceInput):
        return dict(pump=inp.pump, air_temp=inp.air_temp, rh=inp.rh)
    return inp


def input_py(medium, inp):
    if isinstance(inp, dict):
        return {"water": WaterInput, "air": AirInput, "surface": SurfaceInput}[medium](**inp)
    return inp


def sea_json(s):
    return dict(sea_temp=s.sea_temp, salinity=s.salinity, dew_point=s.dew_point, p_atm=s.p_atm,
                vapour_pressure_ratio=s.vapour_pressure_ratio)


def system_for(air):
    return replace(SYSTEM, ambient_temp=air, initial_temp=air)


ref = {}

# --- 1. properties
ref["properties"] = []
for t in (5.0, 21.0, 25.0, 27.2, 33.0, 36.0, 45.0, 60.0, 80.0):
    for S in (0.0, 35.0, 40.0, 42.0):
        ref["properties"].append(dict(t=t, S=S, **{k: v for k, v in aq.seawater(t, S).items() if k not in ("t", "S")},
                                      psat=aq.psat_water(t), hfg=aq.hfg_water(t)))

# --- 2. coefficients, operating points, limits
ref["prop"] = aq.PROP
ref["cal"] = aq.CAL
ref["max_water_thrust"] = aq.max_water_thrust()
ref["max_water_thrust_kct073"] = aq.max_water_thrust(replace(CIRCUIT, ct_factor=0.73))
ref["operating_points"] = []
for thrust in (0.0, 0.5, 1.6011613678689345, 6.4, 13.99, 25.0, 41.0, aq.max_water_thrust()):
    for Tm in (25.0, 33.0, 57.9, 90.0):
        for rho_name, rho in (("sea", aq.seawater(33.0, 40.0)["rho"]), ("air", SYSTEM.air_density)):
            ref["operating_points"].append(dict(thrust=thrust, T_m=Tm, rho=rho, rho_name=rho_name,
                                                out=aq.propeller_operating_point(thrust, rho, Tm)))
raw = replace(CIRCUIT, calibrated=False)
kct = replace(CIRCUIT, ct_factor=0.73)
ref["operating_points_variants"] = [
    dict(circuit="raw", thrust=6.4, T_m=25.0, out=aq.propeller_operating_point(6.4, 1024.743275436118, 25.0, circuit=raw)),
    dict(circuit="kct073", thrust=6.4, T_m=40.0, out=aq.propeller_operating_point(6.4, 1024.743275436118, 40.0, circuit=kct)),
]
# W19 / W20: moving (the props' advance ratio) and through the gear; error=True where the
# thrust needs more than 30 A (the JS must refuse it too)
GEARS = {"direct": (1.0, 1.0), "G5": (REFIT_GEARED.gear_ratio, REFIT_GEARED.gear_eta_water), "G8": (8.0, 0.787)}
ref["operating_points_w19"] = []
for thrust in (0.58, 1.6011613678689345, 4.098973101744473, 6.4, 14.41):
    for speed in (0.0, 0.3, 0.5, 0.8, 1.5):
        for gname, (G, eta) in GEARS.items():
            for Tm in (40.0, 80.0):
                row = dict(thrust=thrust, speed=speed, gear=gname, gear_ratio=G, gear_eta=eta, T_m=Tm,
                           rho=aq.seawater(33.0, 40.0)["rho"])
                try:
                    row["out"] = aq.propeller_operating_point(thrust, row["rho"], Tm, speed=speed, gear_ratio=G, gear_eta=eta)
                except ValueError:
                    row["error"] = True
                ref["operating_points_w19"].append(row)
ref["max_water_thrust_w19"] = [
    dict(speed=v, refit=rn, kct=k, value=aq.max_water_thrust(replace(CIRCUIT, ct_factor=k), speed=v, refit=REFITS[rn]))
    for v in (0.0, 0.3, 0.8, 1.5, 2.2) for rn in ("filled", "geared") for k in (1.0, 0.73)]
ref["cavitation"] = [dict(rpm=rpm, depth=d, sigma=aq.cavitation_number(rpm, d))
                     for rpm in (0.0, 56.0, 164.0, 287.0, 567.0, 800.0) for d in (0.0, 0.2, 10.5)]

# --- 3. convection and conductances
ref["motor_water"] = []
for rpm, thrust in ((0.0, 0.0), (56.43, 1.601), (112.9, 6.40), (164.0, 13.99), (287.2, 41.46)):
    for Ts in (33.0, 33.3, 43.0, 53.0, 80.0, 20.0):
        for sname in ("dubai", "february"):
            c = aq.motor_convection_water(rpm, thrust, Ts, SEAS[sname])
            ref["motor_water"].append(dict(rpm=rpm, thrust=thrust, T_s=Ts, sea=sname, out=c))
ref["sink_water"] = []
for Th in (33.0, 33.01, 36.0, 43.0, 53.0, 81.0, 30.0):
    for v in (0.0, 0.25, 0.5, 1.0, 2.5):
        ref["sink_water"].append(dict(T_h=Th, speed=v, out=aq.sink_convection_water(Th, v)))
ref["hull"] = {f"{h}:{m}:{s}": aq.hull_conductance(m, REFITS[h], SEAS[s])
               for h in ("filled", "aluminium") for m in ("air", "water") for s in ("dubai", "february")}
ref["hull"]["none:air:dubai"] = aq.hull_conductance("air", NONE)
ref["seal"] = {k: aq.seal_resistance(r) for k, r in REFITS.items()}
ref["evaporation"] = [dict(T_s=Ts, h=h, air=air, flux=aq.evaporation_flux(Ts, h, DUBAI, system_for(air))[0],
                           h_m=aq.evaporation_flux(Ts, h, DUBAI, system_for(air))[1])
                      for Ts in (20.0, 27.2, 30.15, 45.0, 60.0, 90.0) for h in (5.0, 288.0) for air in (41.9, 25.0)]
ref["wet_bulb"] = [dict(air=air, sea=s, value=aq.wet_bulb(SEAS[s], system_for(air)))
                   for air in (41.9, 35.0, 25.0) for s in ("dubai", "hot")]
# the air given by its relative humidity (a cave's saturated pocket: rh = 1)
ref["humid"] = [dict(T_s=Ts, h=h, air=air, rh=rh, flux=aq.evaporation_flux(Ts, h, DUBAI, system_for(air), rh)[0],
                     wet_bulb=aq.wet_bulb(DUBAI, system_for(air), rh), rh_air=aq.relative_humidity(DUBAI, system_for(air), rh))
                for Ts in (30.0, 33.0, 33.5, 45.0) for h in (5.0, 288.0) for air in (33.0, 41.9) for rh in (None, 0.0, 0.442, 1.0)]
ref["potting_capacitance"] = {k: aq.potting_capacitance(r) for k, r in REFITS.items()}
ref["films"] = {"motor": aq.wet_film_mass("motor"), "sink": aq.wet_film_mass("sink")}

# --- 4. rates_hybrid, key by key
STATES = [
    [41.9, 41.9, 41.9, 41.9],
    [44.0, 64.5, 86.2, 62.4],
    [43.8, 33.1, 33.7, 33.0],
    [50.0, 85.0, 80.0, 81.0],
    [30.0, 30.0, 30.0, 30.0],
]
# (air temperature, control, throttle) for the air path
AIR_CASES = [(41.9, "Passive", 0.6943), (41.9, "Continuous", 1.0), (41.9, "Optimized", 0.85), (25.0, "Continuous", 0.5697),
             (25.0, "Optimized", 0.5)]
FILMS = [(0.0, 0.0), (aq.wet_film_mass("motor"), aq.wet_film_mass("sink")), (2e-5, 0.0)]
cases = []
for i, T in enumerate(STATES):
    for rname, refit in REFITS.items():
        for fi, (fm, fs) in enumerate(FILMS):
            if rname == "none" and fi:
                continue
            y = T + [1000.0 * i, 400.0, 2.0, 300.0, fm, fs]
            for air, cname, thr in AIR_CASES:
                if thr > aq.geared_max_throttle(refit):
                    continue                     # the geared drive's air path cannot give full thrust (W20)
                cases.append(dict(y=y, medium="air", input=thr, refit=rname, sea="dubai", air=air, control=cname))
            # motors stopped in the air; the cave's saturated pocket; another air, humidity and the pump
            for cname in ("Passive", "Continuous"):
                cases.append(dict(y=y, medium="air", input=MOTORS_STOPPED, refit=rname, sea="dubai", air=41.9, control=cname))
            extra = [AirInput(0.6943, **cave_air(DUBAI)), AirInput(MOTORS_STOPPED, **cave_air(DUBAI)), AirInput(0.85, 30.0, 0.6)]
            if rname != "none":
                extra += [AirInput(0.6943, pump=1.0), AirInput(MOTORS_STOPPED, 36.0, 0.9, 0.5)]
            for inp in extra:
                cases.append(dict(y=y, medium="air", input=input_json(inp), refit=rname, sea="dubai", air=41.9, control="Continuous"))
            if rname == "none":
                continue
            extra_w = (aq.swim(1.5), WaterInput(20.0, 1.0, 2.0)) if rname == "geared" else ()
            for sname, inputs in (("dubai", (WaterInput(0.0), aq.swim(0.5), aq.swim(0.8), WaterInput(13.99, 0.2, 5.0),
                                              WaterInput(aq.max_water_thrust(), 0.0, 0.2),
                                              WaterInput(4.0, 0.5, 0.2, 0.0, 0.0)) + extra_w),
                                  ("february", (WaterInput(0.0), aq.swim(0.8)))):
                for wi in inputs:
                    cases.append(dict(y=y, medium="water", input=wi_json(wi), refit=rname, sea=sname, air=41.9,
                                      control="Continuous"))
                cases.append(dict(y=y, medium="surface", input=None, refit=rname, sea=sname, air=41.9, control="Continuous"))
            for medium, inp in (("water", WaterInput(4.0, 0.8, 3.0, 1.0)), ("water", WaterInput(0.0, 0.0, 0.2, 0.25)),
                                ("surface", SurfaceInput(1.0)), ("surface", SurfaceInput(0.5, **cave_air(DUBAI)))):
                cases.append(dict(y=y, medium=medium, input=input_json(inp), refit=rname, sea="dubai", air=41.9,
                                  control="Continuous"))
for c in cases:
    inp = input_py(c["medium"], c["input"])
    r = aq.rates_hybrid(np.array(c["y"]), c["medium"], inp, CONTROLS[c["control"]], REFITS[c["refit"]], SEAS[c["sea"]],
                        system_for(c["air"]))
    c["out"] = {k: v for k, v in r.items() if not isinstance(v, str)}
    c["mechanism"] = r["motor_convection_model"]
# one key list, a value array per case (keeps the file small)
RATE_KEYS = sorted({k for c in cases for k in c["out"]})
for c in cases:
    c["out"] = [c["out"].get(k) for k in RATE_KEYS]
ref["rate_keys"] = RATE_KEYS
ref["rates"] = cases

# --- 5. steady states (RC-3, RC-4)
ref["steady"] = []
for wi in (aq.swim(0.5), aq.swim(0.8), aq.swim(1.5), WaterInput(4.43), WaterInput(aq.max_water_thrust())):
    for rname in ("filled", "unfilled", "geared"):
        if wi.speed > 1.0 and rname != "geared":
            continue                             # her props direct cannot swim 1.5 m/s (W19)
        s = aq.steady_water(wi, REFITS[rname])
        ref["steady"].append(dict(input=wi_json(wi), refit=rname, motor_C=s["motor_C"], esc_C=s["esc_C"], sink_C=s["sink_C"],
                                  motor_G=s["motor_G"], total_power_W=s["total_power_W"]))

# --- 6. mass, buoyancy, hydrostatics
b = {}
for rname, refit in REFITS.items():
    b[f"mass:{rname}"] = aq.refit_mass(refit)
    b[f"mass_nopod:{rname}"] = aq.refit_mass(replace(refit, pod=False))
    if refit.hull != "none":
        for fill in (0.0, 0.5, 1.0):
            b[f"volume:{rname}:{fill}"] = aq.displaced_volume(refit, fill)
            b[f"net:{rname}:{fill}"] = aq.net_buoyancy(refit, fill)
        b[f"net_nopod:{rname}"] = aq.net_buoyancy(replace(refit, pod=False))
b["net_february"] = aq.net_buoyancy(REFIT, 0.5, DUBAI_FEBRUARY)
b["hover_throttle_refit"] = aq.hover_throttle(aq.refit_mass(REFIT))
b["hover_throttle_nopod"] = aq.hover_throttle(aq.refit_mass(replace(REFIT, pod=False)))
b["thrust_to_weight_refit"] = aq.thrust_to_weight(aq.refit_mass(REFIT))
b["added_mass"] = aq.added_mass()
b["max_swim_speed"] = aq.max_swim_speed()
b["max_swim_speed_flat"] = aq.max_swim_speed(CdA=0.10)
b["max_swim_speed_geared"] = aq.max_swim_speed(refit=REFIT_GEARED)
b["max_swim_speed_geared_flat"] = aq.max_swim_speed(CdA=0.10, refit=REFIT_GEARED)
b["hover_throttle_geared"] = aq.hover_throttle(aq.refit_mass(REFIT_GEARED))
b["geared_air_throttle_hover"] = aq.geared_air_throttle(b["hover_throttle_geared"], REFIT_GEARED)
b["geared_max_throttle"] = aq.geared_max_throttle(REFIT_GEARED)
b["thrust_to_weight_geared"] = aq.thrust_to_weight(aq.refit_mass(REFIT_GEARED), refit=REFIT_GEARED)
b["drag_1"] = aq.drag_force(1.0)
b["terminal_2N"] = aq.terminal_speed(2.0)
b["entry_2_02"] = aq.entry_impact(2.0, 0.2, aq.refit_mass(REFIT))[1]
b["pressure_10_5"] = aq.hydrostatic_pressure(10.5)
b["boyle_300_20"] = aq.boyle_volume(300.0, 20.0)
b["spin_up_current"] = aq.spin_up_torque(5466.0)[1]
b["outside_solids"] = aq.outside_solids_volume()
b["hull_volume"] = aq.hull_volume()
ref["buoyancy"] = b

# --- 7. trajectories (RC-5, RC-6, RC-8 and variants), logged every second
thr = aq.hover_throttle(aq.refit_mass(REFIT))
thr_np = aq.hover_throttle(aq.refit_mass(replace(REFIT, pod=False)))
thr_g = aq.hover_throttle(aq.refit_mass(REFIT_GEARED))
sw = aq.swim(0.5)
cycle = [("Air 1", "air", 150.0, thr), ("Swim", "water", 120.0, sw), ("Air 2", "air", 150.0, thr)]
RUNS = [
    dict(name="RC-8 A: air-swim-air, filled potting, wet exit", refit="filled", segments=cycle),
    dict(name="RC-8 A without the film", refit="filled", film=0.0, segments=cycle),
    dict(name="RC-8 C: pod delivered under water", refit="filled", pod=False,
         segments=cycle[:2] + [("Air 2", "air", 150.0, thr_np)]),
    dict(name="RC-6: refit, Dubai air only, 420 s", refit="filled", segments=[("Air", "air", 420.0, thr)]),
    dict(name="unfilled potting cycle", refit="unfilled", segments=cycle),
    dict(name="IP68 fans kept (R2b), optimized fans", refit="fans", control="Optimized", segments=cycle),
    dict(name="February sea, aluminium hull", refit="aluminium", sea="february",
         segments=[("Air 1", "air", 120.0, thr), ("Swim", "water", 60.0, aq.swim(0.8)), ("Air 2", "air", 90.0, 0.85)]),
    dict(name="float-and-fly: air, dive, surface, air", refit="filled",
         segments=[("Air 1", "air", 90.0, thr), ("Dive", "water", 60.0, WaterInput(13.99, 0.3, 3.0)),
                   ("Float", "surface", 40.0, None), ("Air 2", "air", 120.0, thr)]),
    dict(name="30 A swim then exit", refit="filled",
         segments=[("Sprint", "water", 90.0, WaterInput(aq.max_water_thrust(speed=0.85), 0.85, 2.0)), ("Air", "air", 60.0, 1.0)]),
    dict(name="RC-5: cool-down, props stopped", refit="filled", initial=[33.0, 85.0, 80.0, 81.0],
         segments=[("Cool", "water", 150.0, WaterInput(0.0))]),
    dict(name="k_CT 0.73 swim", refit="filled", kct=0.73,
         segments=[("Air", "air", 60.0, thr), ("Swim", "water", 90.0, aq.swim(0.8)), ("Air", "air", 60.0, thr)]),
    dict(name="cave: air pocket at sea temperature, saturated; pump; motors stopped in the air", refit="filled",
         segments=[("Air", "air", 60.0, thr), ("Dive", "water", 40.0, WaterInput(4.0, 0.8, 3.0, 1.0)),
                   ("Pocket hover", "air", 40.0, AirInput(thr, **cave_air(DUBAI))),
                   ("Pocket float", "surface", 30.0, SurfaceInput(1.0, **cave_air(DUBAI))),
                   ("Pocket bob", "air", 20.0, AirInput(MOTORS_STOPPED, **cave_air(DUBAI))),
                   ("Out", "water", 30.0, WaterInput(4.0, 0.8, 3.0, 0.5)), ("Open air", "air", 60.0, thr),
                   ("Parked", "air", 40.0, MOTORS_STOPPED)]),
    dict(name="unfilled potting, pump running at the surface, then stopped in the air", refit="unfilled",
         segments=[("Air", "air", 50.0, thr), ("Float", "surface", 60.0, SurfaceInput(1.0)),
                   ("Stopped", "air", 60.0, MOTORS_STOPPED)]),
    # W20: the geared drive (its air path through the 5.1 % loss, the water gear) on the RC-8 cycle and a fast swim
    dict(name="geared drive: RC-8 cycle", refit="geared",
         segments=[("Air 1", "air", 150.0, thr_g), ("Swim", "water", 120.0, sw), ("Air 2", "air", 150.0, thr_g)]),
    dict(name="geared drive: air, swim 1.5 m/s, float, air", refit="geared",
         segments=[("Air 1", "air", 60.0, thr_g), ("Swim", "water", 90.0, aq.swim(1.5)), ("Float", "surface", 20.0, None),
                   ("Air 2", "air", 60.0, thr_g)]),
]
ref["trajectories"] = []
for run in RUNS:
    refit = REFITS[run["refit"]]
    if "film" in run:
        refit = replace(refit, film_thickness=run["film"])
    if "pod" in run:
        refit = replace(refit, pod=run["pod"])
    circuit = replace(CIRCUIT, ct_factor=run.get("kct", 1.0))
    df = aq.simulate_hybrid(run["segments"], refit=refit, sea=SEAS[run.get("sea", "dubai")],
                            control=CONTROLS[run.get("control", "Continuous")], system=aq.dubai_system(), circuit=circuit,
                            initial=run.get("initial"))
    keep = df[np.isclose(df.time_s % 1.0, 0.0) | np.isclose(df.time_s % 1.0, 1.0)]
    segs = []
    for name, medium, dur, inp in run["segments"]:
        segs.append([name, medium, dur, input_json(inp)])
    out = dict(
        name=run["name"], refit=run["refit"], refit_overrides={k: run[k] for k in ("film", "pod") if k in run},
        sea=run.get("sea", "dubai"), control=run.get("control", "Continuous"), kct=run.get("kct", 1.0),
        initial=run.get("initial"), segments=segs,
        t=keep.time_s.round(6).tolist(), medium=keep.medium.tolist(),
        battery=keep.battery_C.tolist(), esc=keep.esc_C.tolist(), motor=keep.motor_C.tolist(), sink=keep.sink_C.tolist(),
        motor_film_g=keep.motor_film_g.tolist(), sink_film_g=keep.sink_film_g.tolist(),
        energy_J=keep.battery_energy_used_J.tolist()[::10], rejected_J=keep.rejected_heat_J.tolist()[::10],
        max_residual_J=float(df.energy_residual_J.abs().max()),
        first={col: aq.first_crossing(df, f"{col}_C", lim) for col, lim in
               (("motor", MOTOR.temp_limit), ("esc", ESC.temp_limit), ("battery", BATTERY.temp_limit))},
    )
    ref["trajectories"].append(out)

# --- 8. W22: the Naviator layout (8 of her branches, a coaxial pair on each arm), "naviator":
# rates in air (her table's throttles; below it the 0.50 point, F3) and in water (the drag shared by 8),
# steady states, the limits, the mass and buoyancy, and a run (air, dive, swim, float, air)
RN = aq.REFIT_NAVIATOR
def nav_sys(air=41.9):
    return aq.naviator_system(system_for(air))
nv = {"rates": [], "steady": [], "limits": {}, "trajectories": []}
for i, T in enumerate(STATES[:4]):
    y = T + [1000.0 * i, 400.0, 2.0, 300.0, 0.0, 0.0]
    for thr in (0.5, 0.6, 0.75, aq.geared_max_throttle(RN, nav_sys())):
        nv["rates"].append(dict(y=y, medium="air", input=thr))
    nv["rates"].append(dict(y=y, medium="air", input=MOTORS_STOPPED))
    for v in (0.0, 0.5, 0.8):
        nv["rates"].append(dict(y=y, medium="water", input=wi_json(WaterInput(aq.drag_force(v, CdA=0.10) / 8 + 1.0, v, 2.0))))
    nv["rates"].append(dict(y=y, medium="surface", input=None))
for c in nv["rates"]:
    r = aq.rates_hybrid(np.array(c["y"]), c["medium"], input_py(c["medium"], c["input"]), CONTROLS["Continuous"], RN, DUBAI,
                        nav_sys())
    c["out"] = [r.get(k) for k in RATE_KEYS]
for wi in (WaterInput(1.0), WaterInput(aq.drag_force(0.5, CdA=0.10) / 8, 0.5, 2.0), WaterInput(aq.drag_force(0.8, CdA=0.10) / 8, 0.8, 2.0)):
    st = aq.steady_water(wi, refit=RN, system=nav_sys())
    nv["steady"].append(dict(input=wi_json(wi), motor_C=st["motor_C"], esc_C=st["esc_C"], sink_C=st["sink_C"],
                             motor_G=st["motor_G"], total_power_W=st["total_power_W"]))
S8 = aq.naviator_system()
nv["limits"] = dict(
    mass=aq.refit_mass(RN, system=S8), net_half=aq.net_buoyancy(RN, 0.5, system=S8), net_blown=aq.net_buoyancy(RN, 0.0, system=S8),
    volume_half=aq.displaced_volume(RN, 0.5, system=S8),
    max_thrust={str(v): aq.max_water_thrust(system=S8, speed=v, refit=RN) for v in (0.0, 0.3, 0.5, 0.8, 1.0)},
    top_flat=aq.max_swim_speed(system=S8, CdA=0.10, refit=RN), top_level=aq.max_swim_speed(system=S8, refit=RN),
    max_throttle=aq.geared_max_throttle(RN, S8), thrust_to_weight=aq.thrust_to_weight(aq.refit_mass(RN, system=S8), S8, RN),
    air_extra_hover=aq.coax_air_extra(aq.refit_mass(RN, system=S8) * S8.gravity / 8, RN, S8),
    op_08=aq.water_propulsion(aq.drag_force(0.8, CdA=0.10) / 8, 40.0, speed=0.8, kappa_int=RN.kappa_int, system=S8),
)
nav_run = [("Air 1", "air", 60.0, 0.5), ("Swim", "water", 120.0, WaterInput(aq.drag_force(0.6, CdA=0.10) / 8 + 1.0, 0.6, 3.0)),
           ("Float", "surface", 20.0, None), ("Air 2", "air", 60.0, 0.5)]
df = aq.simulate_hybrid(nav_run, refit=RN, sea=DUBAI, control=CONTROLS["Continuous"], system=aq.naviator_system(aq.dubai_system()))
keep = df[np.isclose(df.time_s % 1.0, 0.0) | np.isclose(df.time_s % 1.0, 1.0)]
nv["trajectories"].append(dict(
    name="Naviator: air, swim 0.6 m/s, float, air", segments=[[n, m, d, input_json(i)] for n, m, d, i in nav_run],
    t=keep.time_s.round(6).tolist(), medium=keep.medium.tolist(), battery=keep.battery_C.tolist(), esc=keep.esc_C.tolist(),
    motor=keep.motor_C.tolist(), sink=keep.sink_C.tolist(), energy_J=keep.battery_energy_used_J.tolist()[::10],
    max_residual_J=float(df.energy_residual_J.abs().max())))
ref["naviator"] = nv

path = Path(__file__).with_name("aquatic_reference.json")
path.write_text(json.dumps(clean(ref)))
print(f"wrote {path.name}: {len(ref['rates'])} rate states, {len(ref['trajectories'])} runs, "
      f"{sum(len(r['t']) for r in ref['trajectories'])} logged seconds")

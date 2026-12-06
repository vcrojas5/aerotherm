"""
AME 310 - Fall 2026
Victoria Rojas

Thermodynamic Modeling and Optimization of UAV
Thermal Management Systems Under Variable Flight Conditions

File: aquatic_investigations.py
Version: 1.0

Purpose:
    Validation and investigations of the hybrid air / water / air model
    (aerotherm_model/aquatic.py, spec docs/aquatic_model.md), numbered
    after the air model's own (validation.py V#, investigations.py and
    optimization.py I#), with an "A" for aquatic:

        AV3   analytical vs numerical cool-down in water (as V3)
        AV4   time-step convergence: solve_ivp, and the game's RK4 (as V4)
        AV5   equal-temperature, no-load limiting cases (as V5)
        AV12  sensitivity tornado of the estimated parameters (as V12)
        AV13  correlation validity ranges (as correlation_applicability)
        AI4   operating envelope: air time x swim speed x sea temperature (as I4)
        AI8   Second Law: entropy generation in water vs air (as I8)
        AI9   the RC-8 air -> water -> air cycle, phase by phase

    model.py and parameters.py are only called, never modified.

Run from the repo root:
    python -m analysis.aquatic_investigations

Writes results/aquatic_investigations/*.png and *.csv.
"""

import math
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from scipy.integrate import quad, trapezoid  # noqa: E402
from scipy.interpolate import CubicSpline  # noqa: E402
from scipy.linalg import expm  # noqa: E402

from aerotherm_model.parameters import BATTERY, MOTOR, ESC, HEATSINK, SYSTEM  # noqa: E402
from aerotherm_model.model import CoolingControl  # noqa: E402
from aerotherm_model import aquatic as aq  # noqa: E402
from aerotherm_model.aquatic import (  # noqa: E402
    DUBAI, REFIT, CIRCUIT, SeaParameters, WaterInput, AirInput, SurfaceInput, MOTORS_STOPPED, cave_air,
    simulate_hybrid, rates_hybrid, derivative_hybrid, apply_transition, capacitances, steady_water, swim,
    dubai_system, refit_mass, hover_throttle, first_crossing, seal_resistance,
)


# ============================================================
# 1. OUTPUT SETTINGS (her plotting style, investigations.py)
# ============================================================

OUT = Path(__file__).resolve().parents[1] / "results" / "aquatic_investigations"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
    "axes.titlesize": 13,
    "axes.labelsize": 11,
    "figure.dpi": 120,
    "axes.spines.top": False,
    "axes.spines.right": False
})

COLORS = {
    "Battery": "#2563EB",
    "ESC": "#DC2626",
    "Motor": "#D97706",
    "Heat sink": "#059669"
}

COMPONENTS = {
    "Battery": "battery_C",
    "ESC": "esc_C",
    "Motor": "motor_C",
    "Heat sink": "sink_C"
}

LIMITS = {
    "Battery": BATTERY.temp_limit,
    "ESC": ESC.temp_limit,
    "Motor": MOTOR.temp_limit
}

MEDIUM_SHADE = {"water": "#BFDBFE", "surface": "#FDE68A", "cave": "#FCD34D"}

SYS_D = dubai_system()
THR = hover_throttle(refit_mass(REFIT))
CONTINUOUS = CoolingControl("constant", 1.0)
T_AIR = SYS_D.ambient_temp
T_SEA = DUBAI.sea_temp


def save_figure(fig, filename):
    OUT.mkdir(parents=True, exist_ok=True)
    fig.tight_layout()
    fig.savefig(OUT / filename, dpi=300, bbox_inches="tight")
    plt.close(fig)


def save_csv(df, filename):
    OUT.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT / filename, index=False)


def shade_media(ax, df, scale=1.0):
    """Shade each water / surface (and cave air) span of a hybrid run."""
    medium = df.medium.to_numpy()
    cave = df.motor_environment_C.to_numpy() != T_AIR
    tag = np.where((medium == "air") & cave, "cave", medium)
    t = df.time_s.to_numpy() / scale
    start = 0
    for i in range(1, len(tag) + 1):
        if i == len(tag) or tag[i] != tag[start]:
            if tag[start] in MEDIUM_SHADE:
                ax.axvspan(t[start], t[min(i, len(t) - 1)], color=MEDIUM_SHADE[tag[start]], alpha=0.45, lw=0)
            start = i


def rc8_segments(second_leg=150.0, swim_speed=0.5, swim_time=120.0, air_time=150.0, thr=THR):
    return [("Air 1", "air", air_time, thr), ("Swim", "water", swim_time, swim(swim_speed)),
            ("Air 2", "air", second_leg, thr)]


# ============================================================
# 2. AV3 - ANALYTICAL VS NUMERICAL COOL-DOWN IN WATER
# ============================================================

def av3_cooldown():
    """
    (a) Props stopped (RC-5): the motor node is decoupled (no heat, its
        rejection depends on T_m only), so C dT/dt = -q(T) integrates
        exactly by quadrature, t(T) = int_T^T0 C / q(T') dT', with q the
        model's own series potting + natural-convection rejection.
    (b) Swimming at 0.8 m/s: h is Becker's rotation (motor) and the flat
        plate (sink), both at the bulk sea properties, so every node is
        linear: the motor C dT/dt = a + b T - G (T - T_w) (copper
        resistance linear in T), ESC + sink a 2x2 linear system solved
        by the matrix exponential, the battery a single exponential.
    """
    caps = capacitances(refit=REFIT)
    T0 = [44.0, 85.0, 80.0, 81.0]
    # (a) the quadrature
    df = simulate_hybrid([("Cool", "water", 160.0, WaterInput(0.0))], initial=[T_SEA, 85.0, 80.0, 81.0],
                         output_step=0.1, rtol=1e-10, atol=1e-10)

    def q(T):
        return rates_hybrid(np.r_[[T_SEA, 85.0, T, 81.0], np.zeros(6)], "water", WaterInput(0.0))["motor_rejection_W"]

    def t_of(T):
        return quad(lambda x: caps[2] / q(x), T, 80.0, limit=200, epsabs=1e-10, epsrel=1e-10)[0]

    rows_a = []
    for target in (60.0, 45.0, 40.0, 35.0):
        t_an = t_of(target)
        t_num = float(np.interp(-target, -df.motor_C.to_numpy(), df.time_s.to_numpy()))
        rows_a.append(dict(case="props stopped (RC-5)", node="Motor", target_C=target, analytical_s=t_an,
                           numerical_s=t_num, difference_s=t_num - t_an))
    # t(T) on a fine grid by cumulative quadrature, inverted with a cubic spline
    grid = np.linspace(80.0, 33.5, 3001)
    steps = [quad(lambda x: caps[2] / q(x), grid[i + 1], grid[i], epsabs=1e-12, epsrel=1e-12)[0]
             for i in range(len(grid) - 1)]
    t_grid = np.r_[0.0, np.cumsum(steps)]
    ta = df.time_s.to_numpy()
    mask = ta <= t_grid[-1]
    T_an_a = CubicSpline(t_grid, grid)(ta[mask])
    err_a = float(np.max(np.abs(df.motor_C.to_numpy()[mask] - T_an_a)))

    # (b) linear swim (0.8 m/s: her props direct reach 0.97 m/s at most, W19)
    wi = swim(0.8)
    run = simulate_hybrid([("Swim", "water", 120.0, wi)], initial=T0, output_step=0.5, rtol=1e-10, atol=1e-10)
    yb = np.r_[T0, np.zeros(6)]
    r = rates_hybrid(yb, "water", wi)
    assert r["motor_convection_model"] == "water:rotation"
    G = r["motor_total_conductance_W_K"]
    qm = [rates_hybrid(np.r_[[44.0, 85.0, T, 81.0], np.zeros(6)], "water", wi)["motor_heat_W"] for T in (40.0, 60.0)]
    b = (qm[1] - qm[0]) / 20.0
    a = qm[0] - b * 40.0
    Tss_m = (a + G * T_SEA) / (G - b)
    t = run.time_s.to_numpy()
    T_m = Tss_m + (T0[2] - Tss_m) * np.exp(-(G - b) * t / caps[2])
    Gs = r["sink_conductance_W_K"]
    qe = r["esc_heat_W"]
    Rc = ESC.contact_resistance
    Aesc = np.array([[-1 / (Rc * caps[1]), 1 / (Rc * caps[1])],
                     [1 / (Rc * caps[3]), -(1 / Rc + Gs) / caps[3]]])
    bvec = np.array([qe / caps[1], Gs * T_SEA / caps[3]])
    xss = -np.linalg.solve(Aesc, bvec)
    T_es = np.array([xss + expm(Aesc * tt) @ (np.array([T0[1], T0[3]]) - xss) for tt in t])
    Gb = r["battery_conductance_W_K"]
    qb = r["battery_heat_W"]
    Tss_b = T_SEA + qb / Gb
    T_b = Tss_b + (T0[0] - Tss_b) * np.exp(-Gb * t / caps[0])
    sink_ok = all(rates_hybrid(np.r_[row[["battery_C", "esc_C", "motor_C", "sink_C"]].to_numpy(float), np.zeros(6)],
                               "water", wi)["sink_h_W_m2K"] == r["sink_h_W_m2K"] for _, row in run.iterrows())
    analytic = {"Battery": T_b, "ESC": T_es[:, 0], "Motor": T_m, "Heat sink": T_es[:, 1]}
    err_b = {k: float(np.max(np.abs(run[COMPONENTS[k]].to_numpy() - v))) for k, v in analytic.items()}
    series = pd.DataFrame({"time_s": t, **{f"{k}_numerical_C": run[COMPONENTS[k]] for k in analytic},
                           **{f"{k}_analytical_C": v for k, v in analytic.items()}})
    return dict(table=pd.DataFrame(rows_a), cooldown=df, cooldown_analytic=(ta[mask], T_an_a), err_cooldown=err_a,
                swim=series, err_swim=err_b, constants=dict(G_motor=G, dQm_dT=b, Tss_motor=Tss_m, G_sink=Gs, qe=qe,
                                                             G_batt=Gb, constant_sink_h=sink_ok))


def plot_av3(res):
    fig, axes = plt.subplots(1, 2, figsize=(13, 4.8))
    ax = axes[0]
    df = res["cooldown"]
    ax.plot(df.time_s, df.motor_C, color=COLORS["Motor"], lw=2, label="Numerical (solve_ivp)")
    ta, Ta = res["cooldown_analytic"]
    ax.plot(ta[::40], Ta[::40], "o", color="black", ms=4, label="Analytical (quadrature)")
    for _, row in res["table"].iterrows():
        ax.axhline(row.target_C, color="gray", ls=":", alpha=0.5)
    ax.axhline(T_SEA, color="#2563EB", ls="--", lw=1, label=f"Sea {T_SEA:.0f} °C")
    ax.set(xlabel="Time (s)", ylabel="Motor temperature (°C)",
           title=f"Props stopped: max |error| {res['err_cooldown']:.1e} °C")
    ax.legend(frameon=False)
    ax.grid(alpha=0.25)
    ax = axes[1]
    s = res["swim"]
    for k in COMPONENTS:
        ax.plot(s.time_s, s[f"{k}_numerical_C"], color=COLORS[k], lw=2, label=k)
        ax.plot(s.time_s[::12], s[f"{k}_analytical_C"][::12], "o", color=COLORS[k], ms=4, mfc="white")
    ax.set(xlabel="Time (s)", ylabel="Temperature (°C)",
           title=f"Swim 0.8 m/s: max |error| {max(res['err_swim'].values()):.1e} °C (circles: analytical)")
    ax.legend(frameon=False, ncol=2)
    ax.grid(alpha=0.25)
    save_figure(fig, "AV3_water_cooldown_analytical.png")


# ============================================================
# 3. AV4 - TIME-STEP CONVERGENCE
# ============================================================

def rk4_hybrid(segments, dt, refit=REFIT, system=SYS_D, control=CONTINUOUS, output_step=1.0):
    """The game's fixed-step RK4 (aquatic.js stepHybrid), in Python, for the convergence study (no film events:
    use it on a dry cycle)."""
    caps = capacitances(refit=refit)
    y = np.r_[np.full(4, system.initial_temp), np.zeros(6)]
    prev, t, rows = None, 0.0, []
    rows.append((0.0, *y[:4]))
    kw = dict(control=control, refit=refit, system=system)
    for _, medium, duration, op in segments:
        y = apply_transition(y, prev, medium, refit)
        prev = medium

        def f(yy):
            return derivative_hybrid(yy, rates_hybrid(yy, medium, op, **kw), caps)
        for k in range(1, int(round(duration / dt)) + 1):
            k1 = f(y)
            k2 = f(y + 0.5 * dt * k1)
            k3 = f(y + 0.5 * dt * k2)
            k4 = f(y + dt * k3)
            y = y + dt / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
            t += dt
            if abs(t / output_step - round(t / output_step)) < 1e-6:
                rows.append((round(t, 6), *y[:4]))
    return pd.DataFrame(rows, columns=["time_s", "battery_C", "esc_C", "motor_C", "sink_C"])


def av4_convergence(ivp_steps=(4.0, 2.0, 1.0, 0.5, 0.25), rk4_steps=(1.0, 0.5, 0.25, 0.1, 0.05)):
    cols = list(COMPONENTS.values())
    seg = rc8_segments()
    ref = simulate_hybrid(seg, system=SYS_D, max_step=0.05, rtol=1e-10, atol=1e-10)
    rows = []
    for step in ivp_steps:
        df = simulate_hybrid(seg, system=SYS_D, max_step=step)
        rows.append(dict(method="solve_ivp RK45 (rtol 1e-7)", case="RC-8, wet exit", step_s=step,
                         max_temperature_difference_C=float(np.max(np.abs(df[cols].to_numpy() - ref[cols].to_numpy())))))
    dry = replace(REFIT, film_thickness=0.0)
    ref_dry = simulate_hybrid(seg, refit=dry, system=SYS_D, max_step=0.05, rtol=1e-10, atol=1e-10)
    for step in rk4_steps:
        df = rk4_hybrid(seg, step, refit=dry)
        rows.append(dict(method="fixed-step RK4 (the game)", case="RC-8, dry exit", step_s=step,
                         max_temperature_difference_C=float(np.max(np.abs(df[cols].to_numpy() - ref_dry[cols].to_numpy())))))
    table = pd.DataFrame(rows)
    rk = table[table.method.str.startswith("fixed")].reset_index(drop=True)
    e, h = rk.max_temperature_difference_C, rk.step_s
    order = [np.nan] + [math.log(e[i - 1] / e[i]) / math.log(h[i - 1] / h[i]) for i in range(1, len(rk))]
    table["observed_order"] = np.nan
    table.loc[table.method.str.startswith("fixed"), "observed_order"] = order
    return table


def plot_av4(table):
    fig, ax = plt.subplots(figsize=(8, 4.8))
    for (method, g), color in zip(table.groupby("method", sort=False), ("navy", COLORS["Motor"])):
        ax.loglog(g.step_s, np.maximum(g.max_temperature_difference_C, 1e-12), marker="o", color=color, label=method)
    rk = table[table.method.str.startswith("fixed")]
    s0, e0 = rk.step_s.iloc[0], rk.max_temperature_difference_C.iloc[0]
    xs = np.array([rk.step_s.min(), s0])
    ax.loglog(xs, e0 * (xs / s0) ** 4, color="gray", ls="--", lw=1, label="slope 4")
    ax.axvline(0.1, color="black", ls=":", lw=1)
    ax.text(0.105, ax.get_ylim()[1] * 0.3, "game step 0.1 s", fontsize=9)
    ax.axhline(0.02, color="darkred", ls=":", lw=1)
    ax.text(rk.step_s.max() * 1.1, 0.022, "parity tolerance 0.02 °C", fontsize=9, color="darkred")
    ax.set(xlabel="Integration step (s)", ylabel="Maximum temperature difference (°C)",
           title="Hybrid model numerical convergence (RC-8)")
    ax.legend(frameon=False)
    ax.grid(alpha=0.25, which="both")
    save_figure(fig, "AV4_timestep_convergence.png")


# ============================================================
# 4. AV5 - EQUAL-TEMPERATURE, NO-LOAD LIMITING CASES
# ============================================================

def av5_equal_temperature():
    wet = (aq.wet_film_mass("motor"), aq.wet_film_mass("sink"))
    cave = cave_air(DUBAI)
    cases = [
        ("Air at 41.9 °C, motors stopped", "air", MOTORS_STOPPED, T_AIR, (0.0, 0.0), True),
        ("Sea at 33 °C, zero thrust", "water", WaterInput(0.0), T_SEA, (0.0, 0.0), True),
        ("Floating in 33 °C sea, cave air", "surface", SurfaceInput(0.0, **cave), T_SEA, (wet[0], 0.0), True),
        ("Cave pocket 33 °C RH 100 %, wet, stopped", "air", AirInput(MOTORS_STOPPED, **cave), T_SEA, wet, True),
        ("Open air 41.9 °C RH 44 %, wet, stopped", "air", MOTORS_STOPPED, T_AIR, wet, False),
    ]
    rows = []
    caps = capacitances(refit=REFIT)
    for name, medium, op, T, films, equilibrium in cases:
        y = np.r_[[T] * 4, np.zeros(4), films]
        r = rates_hybrid(y, medium, op, system=SYS_D)
        d = derivative_hybrid(y, r, caps)
        flows = [r["battery_rejection_W"], r["esc_to_sink_W"], r["motor_rejection_W"], r["sink_rejection_W"]]
        rows.append(dict(case=name, medium=medium, node_temperature_C=T, equilibrium_expected=equilibrium,
                         max_heat_flow_W=float(np.max(np.abs(flows))),
                         max_dTdt_C_s=float(np.max(np.abs(d[:4]))),
                         film_evaporation_kg_s=float(np.max(np.abs(d[8:]))),
                         power_W=float(r["terminal_power_W"])))
    return pd.DataFrame(rows)


def plot_av5(table):
    fig, ax = plt.subplots(figsize=(9, 4.5))
    vals = np.maximum(table.max_dTdt_C_s.to_numpy(), 1e-18)
    colors = ["#059669" if e else "#DC2626" for e in table.equilibrium_expected]
    ax.barh(table.case, vals, color=colors)
    ax.set_xscale("log")
    ax.axvline(1e-12, color="black", ls=":", lw=1)
    ax.set(xlabel="Largest |dT/dt| of the four nodes (°C/s; 1e-18 = exactly zero)",
           title="Equal-temperature, no-load cases (green: equilibrium expected)")
    ax.grid(alpha=0.25, axis="x")
    save_figure(fig, "AV5_equal_temperature.png")


# ============================================================
# 5. AV12 - SENSITIVITY TORNADO
# ============================================================

SENSITIVITY = [
    # name, low, high, nominal, how to apply
    ("k_CT (W4)", 0.73, 1.0, 1.0, "circuit:ct_factor"),
    ("k_cal (W5)", 1.0, aq.CAL["k_cal"], aq.CAL["k_cal"], "circuit:calibrated"),
    ("Potting thickness, mm (W12)", 0.25, 1.0, 0.5, "refit:potting_thickness"),
    ("Potting k, W/(m K)", 0.5, 2.0, 1.0, "refit:potting_k_filled"),
    ("Potting c_p, J/(kg K) (W18)", 907.0, 1400.0, 1100.0, "refit:potting_cp"),
    ("Sea temperature, °C (W3)", 30.0, 36.0, 33.0, "sea:sea_temp"),
    ("Film thickness, mm (W16)", 0.05, 0.2, 0.1, "refit:film_thickness"),
    ("Swim drag area C_dA, m² (W10)", 0.025, 0.075, 0.05, "cda"),
]

OUTPUTS = {
    "steady_motor_swim_C": "Motor steady in water, swim 0.8 m/s (°C)",
    "motor_to_80_air_s": "Refit motor to 80 °C, 41.9 °C air (s)",
    "motor_to_80_after_exit_s": "RC-8: motor to 80 °C after the wet exit (s)",
}


def _apply(key, value):
    refit, circuit, sea, cda = REFIT, CIRCUIT, DUBAI, 0.05
    kind, _, field = key.partition(":")
    if kind == "circuit" and field == "calibrated":
        circuit = replace(CIRCUIT, calibrated=value > 1.0 + 1e-12)
    elif kind == "circuit":
        circuit = replace(CIRCUIT, **{field: value})
    elif kind == "refit":
        refit = replace(REFIT, **{field: value / 1000.0 if field.endswith("thickness") else value})
    elif kind == "sea":
        sea = replace(DUBAI, **{field: value})
    else:
        cda = value
    return refit, circuit, sea, cda


def sensitivity_outputs(refit=REFIT, circuit=CIRCUIT, sea=DUBAI, cda=0.05):
    # the hard steady swim: 0.8 m/s (it was 1.5 m/s before the props' advance ratio, W19, which her
    # props direct cannot reach); the fastest round speed they hold over the whole tornado (25 A at
    # k_CT 0.73 and C_dA 0.075)
    wi = swim(0.8, sea=sea, CdA=cda)
    steady = steady_water(wi, refit, sea, circuit=circuit)["motor_C"]
    air = simulate_hybrid([("Air", "air", 300.0, THR)], refit=refit, sea=sea, system=SYS_D, circuit=circuit)
    seg = [("Air 1", "air", 150.0, THR), ("Swim", "water", 120.0, swim(0.5, sea=sea, CdA=cda)),
           ("Air 2", "air", 300.0, THR)]
    cyc = simulate_hybrid(seg, refit=refit, sea=sea, system=SYS_D, circuit=circuit)
    hit = first_crossing(cyc, "motor_C", 80.0, after=270.0)
    return dict(steady_motor_swim_C=steady, motor_to_80_air_s=first_crossing(air, "motor_C", 80.0),
                motor_to_80_after_exit_s=None if hit is None else hit - 270.0)


def av12_sensitivity(params=SENSITIVITY):
    base = sensitivity_outputs()
    rows = []
    for name, lo, hi, nominal, key in params:
        for side, value in (("low", lo), ("high", hi)):
            refit, circuit, sea, cda = _apply(key, value)
            out = sensitivity_outputs(refit, circuit, sea, cda)
            for o, v in out.items():
                rows.append(dict(parameter=name, side=side, value=value, nominal=nominal, output=o,
                                 output_label=OUTPUTS[o], result=v, baseline=base[o],
                                 change=None if v is None else v - base[o]))
    return pd.DataFrame(rows), base


def plot_av12(table, base):
    fig, axes = plt.subplots(1, 3, figsize=(17, 5.2))
    for ax, (o, label) in zip(axes, OUTPUTS.items()):
        d = table[table.output == o]
        span = d.groupby("parameter").change.apply(lambda c: np.nanmax(np.abs(c.astype(float))))
        order = span.sort_values().index
        for i, p in enumerate(order):
            for side, color in (("low", "#2563EB"), ("high", "#DC2626")):
                row = d[(d.parameter == p) & (d.side == side)].iloc[0]
                ch = 0.0 if row.change is None or pd.isna(row.change) else row.change
                ax.barh(i, ch, color=color, alpha=0.8, label=side if i == 0 else None)
                if abs(ch) > 1e-9:
                    ax.text(ch, i, f" {row.value:g}" if ch >= 0 else f"{row.value:g} ", va="center",
                            ha="left" if ch >= 0 else "right", fontsize=8)
            if span[p] <= 1e-9:
                ax.text(0, i, "  no effect", va="center", ha="left", fontsize=8, color="gray")
        ax.set_yticks(range(len(order)), order, fontsize=9)
        ax.axvline(0, color="black", lw=1)
        ax.set(xlabel=f"Change from {base[o]:.1f}", title=label)
        ax.grid(alpha=0.25, axis="x")
    axes[0].legend(frameon=False, title="parameter at its")
    save_figure(fig, "AV12_sensitivity_tornado.png")


# ============================================================
# 6. AV13 - CORRELATION VALIDITY RANGES
# ============================================================

def av13_correlations(speeds=(0.0, 0.25, 0.5, 0.75, 0.9), seas=(21.0, 30.0, 33.0, 36.0)):
    # swim speeds up to 0.9 m/s: her props direct reach 0.97 m/s at most (W19)
    rows = []
    for Ts in seas:
        sea = replace(DUBAI, sea_temp=Ts)
        cases = [(f"swim {v:.2f} m/s", swim(v, sea=sea)) for v in speeds]
        cases += [("30 A, still", WaterInput(aq.max_water_thrust(), 0.0)), ("props stopped", WaterInput(0.0))]
        for name, wi in cases:
            s = steady_water(wi, REFIT, sea)
            y = np.r_[[T_SEA + 10, s["esc_C"], s["motor_C"], s["sink_C"]], np.zeros(6)]
            r = rates_hybrid(y, "water", wi, sea=sea)
            c = aq.motor_convection_water(r["rpm"], wi.thrust, r["motor_surface_C"], sea)
            k = aq.sink_convection_water(s["sink_C"], wi.speed, sea)
            W = aq.seawater(Ts, sea.salinity)
            rows.append(dict(sea_C=Ts, case=name, motor_C=s["motor_C"], sink_C=s["sink_C"], Pr=W["Pr"],
                             mechanism=c["mechanism"], motor_in_range=c["in_range"], Re_rotation=c["Re_rotational"],
                             Re_crossflow_Pr=c["Re_crossflow"] * W["Pr"], Ra_motor=c["Ra"], h_motor=c["h"],
                             h_rotation=c["h_rotation"], h_crossflow=c["h_crossflow"], h_natural=c["h_natural"],
                             sink_Re_L=k["Re_L"], sink_laminar=k["laminar"], sink_Ra_s=k["Ra_s"],
                             h_sink=k["h"], sink_mechanism="forced" if k["h_forced"] >= k["h_natural"] else "natural"))
    table = pd.DataFrame(rows)
    ranges = [
        ("Becker rotation [A13]", "Re_rotation", 1000.0, 46000.0, table.mechanism == "rotation"),
        ("Becker Prandtl [A13]", "Pr", 2.2, 6.4, table.mechanism == "rotation"),
        ("Churchill–Bernstein Re·Pr [S15]", "Re_crossflow_Pr", 0.2, np.inf, table.mechanism == "crossflow"),
        ("Churchill–Chu Ra [A11]", "Ra_motor", 0.0, 1e12, table.Ra_motor > 0),
        ("Flat plate Re_L, laminar [A10]", "sink_Re_L", 0.0, 5e5, table.sink_Re_L > 0),
    ]
    summary = []
    for name, col, lo, hi, used in ranges:
        v = table.loc[used, col]
        if len(v) == 0:
            continue
        summary.append(dict(correlation=name, quantity=col, valid_min=lo, valid_max=hi, used_min=float(v.min()),
                            used_max=float(v.max()), cases_used=int(len(v)),
                            cases_outside=int(((v < lo) | (v > hi)).sum())))
    return table, pd.DataFrame(summary)


def plot_av13(summary):
    fig, ax = plt.subplots(figsize=(10, 4.2))
    for i, row in summary.reset_index(drop=True).iterrows():
        lo = max(row.valid_min, 1e-1)
        hi = row.valid_max if np.isfinite(row.valid_max) else 1e13
        ax.plot([lo, hi], [i, i], color="#A7F3D0", lw=12, solid_capstyle="butt")
        ax.plot([max(row.used_min, 1e-1), max(row.used_max, 1e-1)], [i, i], color="#1F2937", lw=4,
                marker="|", ms=14)
        ax.text(max(row.used_max, 1e-1) * 1.5, i + 0.18,
                f"{row.cases_outside}/{row.cases_used} outside", fontsize=8,
                color="#DC2626" if row.cases_outside else "#059669")
    ax.set_xscale("log")
    ax.set_ylim(-0.6, len(summary) - 0.2)
    ax.set_yticks(range(len(summary)), summary.correlation)
    ax.set(xlabel="Dimensionless group (green: published range; black: used by the model)",
           title="Water-side correlations: validity vs use (21–36 °C sea, 0–0.9 m/s, 30 A)")
    ax.grid(alpha=0.25, axis="x", which="both")
    save_figure(fig, "AV13_correlation_validity.png")


# ============================================================
# 7. AI4 - OPERATING ENVELOPE
# ============================================================

def ai4_envelope(air_times=(30.0, 45.0, 60.0, 75.0, 90.0, 105.0, 120.0, 135.0, 150.0),
                 speeds=(0.25, 0.5, 0.75, 0.9), seas=(30.0, 33.0, 36.0), swim_time=120.0,
                 exit_time=150.0):
    rows = []
    for Ts in seas:
        sea = replace(DUBAI, sea_temp=Ts)
        for ta in air_times:
            for v in speeds:
                seg = [("Air 1", "air", ta, THR), ("Swim", "water", swim_time, swim(v, sea=sea)),
                       ("Air 2", "air", exit_time, THR)]
                df = simulate_hybrid(seg, sea=sea, system=SYS_D)
                margins = {k: LIMITS[k] - df[COMPONENTS[k]].max() for k in LIMITS}
                worst = min(margins, key=margins.get)
                swim_part = df[df.medium == "water"]
                rows.append(dict(sea_C=Ts, air_time_s=ta, swim_speed_m_s=v, minimum_margin_C=margins[worst],
                                 limiting_part=worst, **{f"{k.lower()}_margin_C": m for k, m in margins.items()},
                                 motor_end_of_swim_C=float(swim_part.motor_C.iloc[-1]),
                                 swim_power_W=float(swim_part.terminal_power_W.mean()),
                                 feasible=bool(margins[worst] >= 0)))
    return pd.DataFrame(rows)


def plot_ai4(table):
    seas = sorted(table.sea_C.unique())
    fig, axes = plt.subplots(1, len(seas), figsize=(5.2 * len(seas), 4.8), sharey=True)
    vmax = float(np.nanmax(np.abs(table.minimum_margin_C)))
    for ax, Ts in zip(np.atleast_1d(axes), seas):
        d = table[table.sea_C == Ts].pivot(index="swim_speed_m_s", columns="air_time_s", values="minimum_margin_C")
        m = ax.pcolormesh(d.columns, d.index, d.values, cmap="RdYlGn", vmin=-vmax, vmax=vmax, shading="nearest")
        cs = ax.contour(d.columns, d.index, d.values, levels=[0.0], colors="black", linewidths=1.5)
        ax.clabel(cs, fmt="0 °C margin", fontsize=8)
        ax.set(xlabel="Air time before the dive (s)", title=f"Sea {Ts:.0f} °C")
    np.atleast_1d(axes)[0].set_ylabel("Swim speed (m/s)")
    fig.colorbar(m, ax=axes, label="Minimum thermal margin over the mission (°C)")
    fig.suptitle("Operating envelope: air leg → 120 s swim → 150 s wet exit (41.9 °C air, refit)", y=1.02)
    OUT.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUT / "AI4_operating_envelope.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


# ============================================================
# 8. AI8 - SECOND LAW: ENTROPY GENERATION, WATER VS AIR
# ============================================================

CP_VAPOUR = 1870.0   # J/(kg K), water vapour near 300 K [A10, Table A.6]


def entropy_rates(df, system=SYS_D, sea=DUBAI):
    """
    Her I8 accounting (optimization.entropy_analysis) on a hybrid run,
    with the environment each node rejects to (air or sea, by medium):

      dissipation      Q_loss / T at each node (electrical work carries none)
      heat transfer    Q (1/T_env - 1/T_node) for the sensible paths; the motor's in
                       two steps, all its heat across the potting, Q (1/T_s - 1/T_m),
                       then the sensible part from the can, Q_sens (1/T_env - 1/T_s)
      evaporation      the vapour leaves the film at (T_s, p_v,s) and mixes
                       into the air at (T_inf, p_v,inf):
                       m [c_pv (ln(T_inf/T_s) - (T_inf - T_s)/T_inf) + R_v ln(p_v,s / p_v,inf)] >= 0
      pump             its whole draw dissipated in the sea, P / T_sea (W17)
    """
    K = 273.15
    n = system.n_motors
    Tb, Te, Tm, Th = (df[c].to_numpy() + K for c in ("battery_C", "esc_C", "motor_C", "sink_C"))
    Tme = df.motor_environment_C.to_numpy() + K
    Tse = df.sink_environment_C.to_numpy() + K
    Tbe = np.where(df.medium.to_numpy() == "air", Tme, sea.sea_temp + K)
    Ts = df.motor_surface_C.to_numpy() + K
    rh = df.air_relative_humidity.to_numpy()
    pv_inf = np.where(np.isnan(rh), np.nan, rh * np.array([aq.psat_water(T - K) for T in Tme]))

    def mixing(mdot, Tsurf, Tenv):
        with np.errstate(divide="ignore", invalid="ignore"):
            pvs = sea.vapour_pressure_ratio * np.array([aq.psat_water(T - K) for T in Tsurf])
            s = mdot * (CP_VAPOUR * (np.log(Tenv / Tsurf) - (Tenv - Tsurf) / Tenv)
                        + aq.R_VAPOUR * np.log(pvs / pv_inf))
        return np.where(mdot > 0, s, 0.0)

    lat_m, lat_s = df.motor_latent_W.to_numpy(), df.sink_latent_W.to_numpy()
    sens_m = df.motor_rejection_W.to_numpy() - lat_m
    sens_s = df.sink_rejection_W.to_numpy() - lat_s
    mech = {
        "Battery dissipation": df.battery_heat_W.to_numpy() / Tb,
        "ESC dissipation": system.n_escs * df.esc_heat_W.to_numpy() / Te,
        "Motor dissipation": n * df.motor_heat_W.to_numpy() / Tm,
        "Battery heat rejection": df.battery_rejection_W.to_numpy() * (1 / Tbe - 1 / Tb),
        "Motor heat rejection": n * (df.motor_rejection_W.to_numpy() * (1 / Ts - 1 / Tm) + sens_m * (1 / Tme - 1 / Ts)),
        "ESC thermal interface": system.n_escs * df.esc_to_sink_W.to_numpy() * (1 / Th - 1 / Te),
        "Heat sink to environment": system.n_heatsinks * sens_s * (1 / Tse - 1 / Th),
        "Evaporation (films)": n * mixing(df.motor_evaporation_kg_s.to_numpy(), Ts, Tme)
        + system.n_heatsinks * mixing(df.sink_evaporation_kg_s.to_numpy(), Th, Tme),
        "Ballast pump": df.pump_power_W.to_numpy() / (sea.sea_temp + K),
    }
    out = pd.DataFrame({"time_s": df.time_s.to_numpy(), "medium": df.medium.to_numpy(), "phase": df.phase.to_numpy()})
    total = np.zeros(len(df))
    for k, v in mech.items():
        out[k + "_W_K"] = v
        total = total + v
    out["total_entropy_generation_W_K"] = total
    out["heat_dissipated_W"] = (df.battery_heat_W + system.n_escs * df.esc_heat_W + n * df.motor_heat_W).to_numpy()
    return out


def ai8_entropy():
    """
    The Second Law over one mission that visits every medium: air, a swim,
    a wet air leg, a swim with the ballast pump running, the cave's air
    pocket. Integrated per phase (each output interval to the phase it
    starts in), and checked at a steady swim, where the total must equal
    the losses leaving at the environment's temperature, sum(Q_loss) / T_env
    (electrical work enters with no entropy; the parts then store none).
    """
    seg = [("Air leg 1", "air", 150.0, THR), ("Swim", "water", 120.0, swim(0.5)),
           ("Air leg 2 (wet)", "air", 150.0, THR),
           ("Swim, pumping", "water", 20.0, WaterInput(swim(0.5).thrust, 0.5, 0.2, 1.0)),
           ("Cave pocket", "air", 60.0, AirInput(THR, **cave_air(DUBAI)))]
    df = simulate_hybrid(seg, system=SYS_D, output_step=0.5)
    s = entropy_rates(df)
    T0 = T_AIR + 273.15
    t = s.time_s.to_numpy()
    dt = np.diff(t)
    mean = lambda col: 0.5 * (s[col].to_numpy()[1:] + s[col].to_numpy()[:-1]) * dt   # noqa: E731
    phase = s.phase.to_numpy()[:-1]
    rej = (df.ambient_rejection_W).to_numpy()
    s["heat_rejected_W"] = rej
    mechs = [c for c in s.columns if c.endswith("_W_K") and c != "total_entropy_generation_W_K"]
    rows = []
    for ph in dict.fromkeys(phase):
        m = phase == ph
        S = float(mean("total_entropy_generation_W_K")[m].sum())
        Q = float(mean("heat_dissipated_W")[m].sum())
        R = float(mean("heat_rejected_W")[m].sum())
        dur = float(dt[m].sum())
        row = dict(phase=ph, medium=s.medium.to_numpy()[:-1][m][0], duration_s=dur, entropy_generated_J_K=S,
                   mean_rate_W_K=S / dur, exergy_destroyed_J=T0 * S, heat_dissipated_J=Q, heat_rejected_J=R,
                   entropy_per_kJ_dissipated_J_K=S / Q * 1000 if Q > 0 else np.nan,
                   minimum_total_rate_W_K=float(s.total_entropy_generation_W_K.to_numpy()[:-1][m].min()))
        for col in mechs:
            row[col[:-4] + "_J_K"] = float(mean(col)[m].sum())
        rows.append(row)
    # steady swim: the accounting reduces to sum(Q_loss) / T_sea
    # (started at the steady state, so the slow battery, warmed by the 0.8 m/s swim's 16 A pack current
    # (W19), stores nothing: steady_water for the motor, ESC and sink, q_b / G_b for the battery)
    wi = swim(0.8)
    ss = steady_water(wi, system=SYS_D)
    r0 = rates_hybrid(np.r_[[T_SEA, ss["esc_C"], ss["motor_C"], ss["sink_C"]], np.zeros(6)], "water", wi, system=SYS_D)
    Tb = T_SEA + r0["battery_heat_W"] / r0["battery_conductance_W_K"]
    st = simulate_hybrid([("Swim", "water", 900.0, wi)], system=SYS_D,
                         initial=[Tb, ss["esc_C"], ss["motor_C"], ss["sink_C"]])
    last = entropy_rates(st.iloc[[-1]].reset_index(drop=True))
    loss = float(last.heat_dissipated_W.iloc[0])
    steady = dict(rate_W_K=float(last.total_entropy_generation_W_K.iloc[0]), loss_over_Tsea_W_K=loss / (T_SEA + 273.15),
                  loss_W=loss)
    return s, pd.DataFrame(rows), df, steady


GROUPS = {
    "Dissipation (I²R, switching, copper)": ("Battery dissipation", "ESC dissipation", "Motor dissipation"),
    "Heat transfer across ΔT": ("Battery heat rejection", "Motor heat rejection", "ESC thermal interface",
                                "Heat sink to environment"),
    "Evaporation (films)": ("Evaporation (films)",),
    "Ballast pump": ("Ballast pump",),
}


def plot_ai8(series, summary, df):
    fig, axes = plt.subplots(1, 2, figsize=(15, 5), gridspec_kw={"width_ratios": [1.6, 1]})
    ax = axes[0]
    shade_media(ax, df)
    mechs = [c for c in series.columns if c.endswith("_W_K") and c != "total_entropy_generation_W_K"]
    palette = ["#2563EB", "#DC2626", "#D97706", "#93C5FD", "#FBBF24", "#F87171", "#059669", "#7C3AED", "#6B7280"]
    ax.stackplot(series.time_s, *[np.clip(series[m], 0, None) for m in mechs], labels=[m[:-4] for m in mechs],
                 colors=palette[:len(mechs)], alpha=0.85)
    ax.set(xlabel="Time (s)", ylabel="Entropy generation rate (W/K)",
           title="Second Law: air → swim → wet air → pump → cave pocket")
    ax.legend(frameon=False, fontsize=8, loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=5)
    ax.grid(alpha=0.25)
    ax = axes[1]
    x = np.arange(len(summary))
    bottom = np.zeros(len(summary))
    for (label, cols), color in zip(GROUPS.items(), ("#D97706", "#2563EB", "#7C3AED", "#6B7280")):
        v = sum(summary[c + "_J_K"].to_numpy() for c in cols) / summary.duration_s.to_numpy()
        ax.bar(x, v, bottom=bottom, color=color, label=label)
        bottom += v
    for i, b in enumerate(bottom):
        ax.text(i, b, f"{b:.3f}", ha="center", va="bottom", fontsize=9)
    ax.set_yscale("log")
    ax.set_ylim(bottom.min() / 3, bottom.max() * 3)
    ax.set_xticks(x, summary.phase, rotation=25)
    ax.set(ylabel="Mean entropy generation rate (W/K, log)", title="By phase and mechanism")
    ax.legend(frameon=False, fontsize=8, loc="upper right")
    ax.grid(alpha=0.25, axis="y")
    save_figure(fig, "AI8_entropy_water_vs_air.png")


# ============================================================
# 9. AI9 - THE RC-8 CYCLE, PHASE BY PHASE
# ============================================================

def ai9_cycle():
    seg = rc8_segments(second_leg=300.0)
    wet = simulate_hybrid(seg, system=SYS_D)
    dry = simulate_hybrid(seg, refit=replace(REFIT, film_thickness=0.0), system=SYS_D)
    hit = {"wet": first_crossing(wet, "motor_C", 80.0, after=270.0),
           "dry": first_crossing(dry, "motor_C", 80.0, after=270.0)}
    return wet, dry, {k: (None if v is None else v - 270.0) for k, v in hit.items()}


def plot_ai9(wet, dry, hit):
    fig, axes = plt.subplots(2, 1, figsize=(11, 7.5), sharex=True, gridspec_kw={"height_ratios": [2.2, 1]})
    ax = axes[0]
    shade_media(ax, wet)
    for k, col in COMPONENTS.items():
        ax.plot(wet.time_s, wet[col], color=COLORS[k], lw=2, label=k)
    ax.plot(dry.time_s, dry.motor_C, color=COLORS["Motor"], lw=1.4, ls="--", label="Motor, no film")
    for k, lim in LIMITS.items():
        ax.axhline(lim, color=COLORS[k], ls=":", lw=1)
    ax.axhline(T_SEA, color="#2563EB", lw=0.8, alpha=0.5)
    ax.text(5, T_SEA + 0.6, f"sea {T_SEA:.0f} °C", fontsize=8, color="#2563EB")
    for k, t in hit.items():
        if t is not None:
            ax.annotate(f"80 °C {t:.0f} s after exit ({k})", (270 + t, 80), xytext=(270 + t - 120, 92 if k == "wet" else 86),
                        fontsize=8, arrowprops=dict(arrowstyle="->", lw=0.8))
    ax.set(ylabel="Temperature (°C)", title="RC-8: air (41.9 °C) → swim 0.5 m/s (33 °C sea) → wet exit")
    ax.legend(frameon=False, ncol=3, fontsize=9, loc="lower right")
    ax.grid(alpha=0.25)
    ax = axes[1]
    shade_media(ax, wet)
    ax.plot(wet.time_s, wet.motor_film_g, color=COLORS["Motor"], lw=2, label="Film on a motor (g)")
    ax.plot(wet.time_s, wet.sink_film_g, color=COLORS["Heat sink"], lw=2, label="Film on a sink (g)")
    ax2 = ax.twinx()
    ax2.plot(wet.time_s, SYSTEM.n_motors * wet.motor_latent_W + SYSTEM.n_heatsinks * wet.sink_latent_W,
             color="#7C3AED", lw=1.2, label="Latent heat, whole drone (W)")
    ax2.set_ylabel("Latent heat (W)")
    ax.set(xlabel="Time (s)", ylabel="Film (g)")
    h1, l1 = ax.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax.legend(h1 + h2, l1 + l2, frameon=False, fontsize=8, loc="upper left")
    ax.grid(alpha=0.25)
    save_figure(fig, "AI9_rc8_air_water_air.png")


# ============================================================
# 10. RUN EVERYTHING
# ============================================================

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    summary = []

    print("\nAV3 - ANALYTICAL VS NUMERICAL COOL-DOWN IN WATER")
    av3 = av3_cooldown()
    save_csv(av3["table"], "AV3_water_cooldown_analytical.csv")
    save_csv(av3["swim"], "AV3_swim_analytical_series.csv")
    plot_av3(av3)
    print(av3["table"].to_string(index=False))
    print(f"props stopped: max |T_num - T_an| {av3['err_cooldown']:.2e} C; swim 0.8 m/s: "
          + ", ".join(f"{k} {v:.2e}" for k, v in av3["err_swim"].items()) + f" C; {av3['constants']}")
    summary.append(dict(test="AV3 analytical cool-down", metric="max |error|, linear nodes (C)",
                        value=max(av3["err_cooldown"], *(v for k, v in av3["err_swim"].items() if k != "Battery")),
                        tolerance=1e-3))
    # the battery's I^2R follows the motors' copper resistance, which the closed form holds constant: at
    # the 0.8 m/s swim's 16 A pack current (W19) that is a few hundredths of a degree
    summary.append(dict(test="AV3 analytical swim, battery", metric="max |error| (C)",
                        value=av3["err_swim"]["Battery"], tolerance=0.05))

    print("\nAV4 - TIME-STEP CONVERGENCE")
    av4 = av4_convergence()
    save_csv(av4, "AV4_timestep_convergence.csv")
    plot_av4(av4)
    print(av4.to_string(index=False))
    rk01 = float(av4[(av4.method.str.startswith("fixed")) & np.isclose(av4.step_s, 0.1)].max_temperature_difference_C.iloc[0])
    summary.append(dict(test="AV4 game RK4 at 0.1 s", metric="max |error| (C)", value=rk01, tolerance=0.02))

    print("\nAV5 - EQUAL-TEMPERATURE, NO-LOAD CASES")
    av5 = av5_equal_temperature()
    save_csv(av5, "AV5_equal_temperature.csv")
    plot_av5(av5)
    print(av5.to_string(index=False))
    summary.append(dict(test="AV5 equal temperature", metric="max |dT/dt| where equilibrium (C/s)",
                        value=float(av5[av5.equilibrium_expected].max_dTdt_C_s.max()), tolerance=1e-12))

    print("\nAV12 - SENSITIVITY")
    av12, base = av12_sensitivity()
    save_csv(av12, "AV12_sensitivity_tornado.csv")
    plot_av12(av12, base)
    print(f"baseline {base}")
    print(av12.pivot_table(index="parameter", columns=["output", "side"], values="change", aggfunc="first").round(2)
          .to_string())

    print("\nAV13 - CORRELATION VALIDITY")
    av13, av13s = av13_correlations()
    save_csv(av13, "AV13_correlation_validity_cases.csv")
    save_csv(av13s, "AV13_correlation_validity.csv")
    plot_av13(av13s)
    print(av13s.to_string(index=False))

    print("\nAI4 - OPERATING ENVELOPE")
    ai4 = ai4_envelope()
    save_csv(ai4, "AI4_operating_envelope.csv")
    plot_ai4(ai4)
    for Ts, g in ai4.groupby("sea_C"):
        ok = g[g.feasible]
        print(f"sea {Ts:.0f} C: {len(ok)}/{len(g)} feasible; longest feasible air time {ok.air_time_s.max()} s; "
              f"limiting parts {sorted(g.limiting_part.unique())}")

    print("\nAI8 - SECOND LAW, WATER VS AIR")
    s8, sum8, df8, steady8 = ai8_entropy()
    save_csv(s8, "AI8_entropy_timeseries.csv")
    save_csv(sum8, "AI8_entropy_water_vs_air.csv")
    plot_ai8(s8, sum8, df8)
    print(sum8[["phase", "medium", "duration_s", "entropy_generated_J_K", "mean_rate_W_K", "exergy_destroyed_J",
                "heat_dissipated_J", "minimum_total_rate_W_K"]].to_string(index=False))
    print(f"steady swim 0.8 m/s: S_gen {steady8['rate_W_K']:.6e} W/K vs sum(Q_loss)/T_sea "
          f"{steady8['loss_over_Tsea_W_K']:.6e} W/K (losses {steady8['loss_W']:.2f} W)")
    summary.append(dict(test="AI8 steady state", metric="|S_gen - Q_loss/T_sea| / S_gen",
                        value=abs(steady8["rate_W_K"] / steady8["loss_over_Tsea_W_K"] - 1), tolerance=1e-3))
    summary.append(dict(test="AI8 Second Law", metric="minimum total entropy generation rate (W/K)",
                        value=float(s8.total_entropy_generation_W_K.min()), tolerance=0.0))

    print("\nAI9 - RC-8 CYCLE")
    wet, dry, hit = ai9_cycle()
    cols = ["time_s", "phase", "medium", "battery_C", "esc_C", "motor_C", "sink_C", "motor_surface_C", "motor_film_g",
            "sink_film_g", "motor_latent_W", "sink_latent_W", "terminal_power_W", "phase_current_A", "rpm",
            "energy_residual_J"]
    save_csv(wet[cols], "AI9_rc8_air_water_air.csv")
    plot_ai9(wet, dry, hit)
    print(f"motor to 80 C after the exit: wet {hit['wet']} s, dry {hit['dry']} s; max |residual| "
          f"{wet.energy_residual_J.abs().max():.1e} J")
    summary.append(dict(test="AI9 RC-8 First Law", metric="max |residual| (J)",
                        value=float(wet.energy_residual_J.abs().max()), tolerance=1e-4))

    table = pd.DataFrame(summary)
    table["passed"] = [v <= tol if t != "AI8 Second Law" else v >= -1e-12
                       for t, v, tol in zip(table.test, table.value, table.tolerance)]
    save_csv(table, "aquatic_validation_summary.csv")
    print("\n" + table.to_string(index=False))


if __name__ == "__main__":
    main()

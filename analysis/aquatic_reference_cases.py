"""
AME 310 - Fall 2026
Victoria Rojas

File: aquatic_reference_cases.py

Purpose:
    Every computed number in docs/aquatic_model.md, reproducible from
    the repository. Section numbers in the printout follow the spec's
    reference cases (RC-1 to RC-10) and tables.

    The hand calculations (budgets, similarity laws, closed-form time
    constants) are written out here; the property functions,
    correlations and the hybrid integrator are aerotherm_model.aquatic,
    so the spec, the tests and the game all use one implementation.
    model.py and parameters.py are only called, never modified.

Run from the repo root:
    python -m analysis.aquatic_reference_cases

Writes results/aquatic_reference_cases/reference_cases.txt.
"""

import io
import math
import sys
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path

import numpy as np

from aerotherm_model.parameters import (
    SYSTEM, BATTERY, MOTOR, ESC, FAN, HEATSINK, THROTTLE_DATA, POWER_DATA, THRUST_DATA, RPM_DATA,
    FLIGHT_PROFILE, aircraft_mass,
)
from aerotherm_model.model import propulsion, rotating_motor_convection, simulate, CoolingControl, summarize
from aerotherm_model import aquatic as aq
from aerotherm_model.aquatic import (
    DUBAI, DUBAI_FEBRUARY, REFIT, REFIT_UNFILLED, REFIT_ALUMINIUM, CIRCUIT, PROP, CAL, WaterInput, seawater,
    psat_water, hfg_water, swim, water_propulsion, propeller_operating_point, cavitation_number, steady_water,
    simulate_hybrid, first_crossing, dubai_system, refit_mass, hover_throttle, seal_resistance, motor_lateral_area,
    AirInput, SurfaceInput, MOTORS_STOPPED, cave_air, potting_capacitance,
)

OUT = Path(__file__).resolve().parents[1] / "results" / "aquatic_reference_cases"

g = SYSTEM.gravity
rho_a = SYSTEM.air_density
D = SYSTEM.propeller_diameter
A_disk = SYSTEM.propeller_disk_area
T_AIR, T_DEW = aq.DUBAI_AIR_TEMP, DUBAI.dew_point
SW = seawater(DUBAI.sea_temp, DUBAI.salinity)
rho_w = SW["rho"]
Kt = aq.torque_constant()
A_lat = motor_lateral_area()
C_POT = potting_capacitance(REFIT)            # W18: the potting is part of the motor node
C_M_REFIT = MOTOR.thermal_capacitance + C_POT


def hdr(s):
    print("\n" + "=" * 70 + "\n" + s + "\n" + "=" * 70)


def section_environment():
    hdr("1. ENVIRONMENT (spec 2, RC-1)")
    for name, sea in [("summer 33C S40", DUBAI), ("winter 21C S40", DUBAI_FEBRUARY)]:
        w = seawater(sea.sea_temp, sea.salinity)
        print(name, {k: f"{v:.5g}" for k, v in w.items()})
    print(f"rho_w(33,40) = {rho_w:.4f} kg/m3 (pure-water part {seawater(33.0, 0.0)['rho']:.2f})")
    print(f"density ratio rho_w/rho_a = {rho_w/rho_a:.1f}; sqrt = {math.sqrt(rho_w/rho_a):.2f}")
    print(f"water/air: k x{SW['k']/SYSTEM.air_k:.1f}, rho cp x{SW['rho']*SW['cp']/(rho_a*SYSTEM.air_cp):.0f}, "
          f"nu 1/{(SYSTEM.air_mu/rho_a)/SW['nu']:.1f}, Pr x{SW['Pr']/SYSTEM.air_prandtl:.1f}")
    e, es = psat_water(T_DEW), psat_water(T_AIR)
    print(f"Dubai Aug air: {T_AIR} C, dew {T_DEW} C -> e={e:.0f} Pa, es={es:.0f} Pa, RH={e/es*100:.1f} %")
    rho_moist = (101325 - e) / (287.05 * (T_AIR + 273.15)) + e / (461.5 * (T_AIR + 273.15))
    print(f"moist air density at {T_AIR} C: {rho_moist:.4f} vs model {rho_a} ({(rho_moist/rho_a-1)*100:+.1f} %)")
    for depth in [0, 3, 10.5, 15, 20, 30]:
        p = aq.hydrostatic_pressure(depth)
        print(f"depth {depth:5.1f} m: gauge {(p-101325)/1e3:6.1f} kPa, abs {p/1e5:.3f} bar")
    print(f"salinity: rho(33, 35) = {seawater(33.0, 35.0)['rho']:.1f} -> Gulf floats "
          f"{(rho_w/seawater(33.0, 35.0)['rho']-1)*100:.2f} % more")
    p25 = seawater(25.0, 0.0)
    print(f"pure water 25 C: rho {p25['rho']:.2f} (IAPWS 997.05), mu {p25['mu']:.4e} (8.90e-4), "
          f"p_sat {psat_water(25):.1f} Pa (3169.9), h_fg {hfg_water(25)/1e3:.1f} kJ/kg (2441.7)")


def section_propellers():
    hdr("2. HER AIR PROPULSION -> PROP COEFFICIENTS AND MOTOR CIRCUIT (spec 4.1, 4.5)")
    print(f"Kt = {Kt:.5f} N m/A")
    for thr, pwr, kgf, rpm in zip(THROTTLE_DATA, POWER_DATA, THRUST_DATA, RPM_DATA):
        T = kgf * SYSTEM.newtons_per_kgf
        n = rpm / 60
        CT = T / (rho_a * n**2 * D**4)
        CP_her = pwr * ESC.efficiency * MOTOR.efficiency / (rho_a * n**3 * D**5)
        Pin = pwr * ESC.efficiency
        Vemf = rpm / MOTOR.kv
        I = (-Vemf + math.sqrt(Vemf**2 + 4 * CIRCUIT.resistance * Pin)) / (2 * CIRCUIT.resistance)
        shaft_c = Vemf * (I - CIRCUIT.no_load_current)
        print(f"thr {thr:.2f}: T={T:6.2f} N rpm={rpm} CT={CT:.4f} CP(her eta)={CP_her:.4f} "
              f"CP(circuit)={shaft_c/(rho_a*n**3*D**5):.4f} eta_m(circuit)={shaft_c/Pin:.3f}")
    print(f"mean CT={PROP['CT']:.4f}, CP(her)={PROP['CP']:.4f}, CQ={PROP['CQ']:.5f}")
    print(f"torque per thrust Q/T = {PROP['torque_per_thrust']*1000:.2f} mm; (I-I0)/T = {PROP['current_per_thrust']:.3f} A/N")
    print(f"baseline mass {aircraft_mass():.4f} kg, hover T/motor {CAL['hover_thrust']:.3f} N, throttle "
          f"{CAL['hover_throttle']:.4f}, branch {CAL['hover_branch_power']:.2f} W, rpm {CAL['hover_rpm']:.0f}, "
          f"total {4*CAL['hover_branch_power']:.0f} W")
    print(f"hover: Q={CAL['hover_torque']:.4f} N m, I_m={CAL['hover_current']:.2f} A, her motor heat="
          f"{CAL['motor_heat_her']:.2f} W, circuit={CAL['motor_heat_circuit']:.2f} W -> k_cal={CAL['k_cal']:.3f}")
    print(f"her ESC heat={CAL['esc_heat_her']:.3f} W -> R_esc={CAL['R_esc']*1000:.1f} mOhm")


def section_water_propulsion():
    hdr("3. WATER PROPULSION (spec 4.2-4.4, 4.6, RC-2, RC-10)")
    na = CAL["hover_rpm"] / 60
    nw = na * math.sqrt(rho_a / rho_w)
    print(f"same-thrust rpm by similarity from her 4825 rpm: {nw*60:.1f} rpm")

    def blade_re(n, rho, mu):
        return rho * (2 * math.pi * n * 0.75 * D / 2) * 0.1 * D / mu
    print(f"blade Re(0.75R, c=0.1D): air {blade_re(na, rho_a, SYSTEM.air_mu):.3g}; water {blade_re(nw, rho_w, SW['mu']):.3g}")
    print(f"ideal power ratio same thrust = sqrt(rho_a/rho_w) = {math.sqrt(rho_a/rho_w):.4f} (1/{math.sqrt(rho_w/rho_a):.1f})")
    air = propeller_operating_point(CAL["hover_thrust"], rho_a)
    wp = water_propulsion(CAL["hover_thrust"], 25.0)
    print(f"model operating point at {CAL['hover_thrust']:.2f} N (mean C_T): air {air['rpm']:.0f} rpm, water {wp['rpm']:.1f} rpm; "
          f"torque {wp['torque_Nm']:.4f} N m both; current {wp['phase_current_A']:.2f} A both")
    print(f"  water: shaft {wp['shaft_W']:.2f} W, motor heat {wp['motor_heat_W']:.2f} W, ESC heat {wp['esc_heat_W']:.2f} W, "
          f"branch {wp['branch_power_W']:.1f} W; air her shaft {CAL['hover_branch_power']*0.97*0.75:.1f} W")
    for Ilim in [18.7, 30.0]:
        T = (Ilim - CIRCUIT.no_load_current) * Kt / PROP["torque_per_thrust"]
        pt = water_propulsion(T, 25.0)
        print(f"I_m={Ilim} A -> T={T:.1f} N/motor ({T/9.80665:.2f} kgf), rpm={pt['rpm']:.0f}, shaft {pt['shaft_W']:.1f} W, "
              f"motor heat (25 C copper) {pt['motor_heat_W']:.1f} W, ESC heat {pt['esc_heat_W']:.1f} W, duty {pt['duty']:.3f}")
    for rpm in [100, 164, 287, 300, 500, 800]:
        print(f"sigma_tip at {rpm} rpm: depth 0.2 m {cavitation_number(rpm, 0.2):.2f}; depth 10 m {cavitation_number(rpm, 10):.2f}")
    pv = psat_water(DUBAI.sea_temp) * DUBAI.vapour_pressure_ratio
    Vc = math.sqrt(2 * (aq.hydrostatic_pressure(0.2) - pv) / (rho_w * 1.5))
    print(f"rpm at sigma_tip=1.5 (0.2 m depth): {Vc/(math.pi*D)*60:.0f} rpm")
    d8, d12 = 8 * 0.0254, 12 * 0.0254
    CT_air8 = 0.87 / (1.2 * (4000 / 60)**2 * d8**4)
    CT_w8 = 1.33 / (1000 * (200 / 60)**2 * d8**4)
    print(f"Loon 8in: CT air {CT_air8:.4f}, CT water {CT_w8:.4f}, ratio {CT_w8/CT_air8:.2f}")
    print(f"Loon 12in 12 N @800 rpm -> CT={12/(1000*(800/60)**2*d12**4):.4f}; sigma_tip 800 rpm 0.2 m: "
          f"{(101325+1000*g*0.2-psat_water(25))/(0.5*1000*(math.pi*d12*800/60)**2):.2f}")
    print(f"Loon 8in 'cavitation' at 200 rpm, 0.2 m deep: sigma="
          f"{(101325+1000*g*0.2-psat_water(25))/(0.5*1000*(math.pi*d8*200/60)**2):.1f}")
    # at rest (V = 0): the props' advance ratio (W19) is left out of this prop-size comparison; 6.40 N was
    # the old static model's 1 m/s swim, which her props direct cannot reach with W19 (0.97 m/s at most)
    print("spec 4.6, raw circuit (k_cal = 1, copper at 25 C), 6.40 N per motor, at rest:")
    T = swim(1.0).thrust
    raw = replace(CIRCUIT, calibrated=False)
    for inch in (15, 8, 6):
        sysd = replace(SYSTEM, propeller_diameter=0.381 if inch == 15 else inch * 0.0254)
        p = propeller_operating_point(T, rho_w, 25.0, circuit=raw, system=sysd, prop=PROP, cal=aq.continuity_calibration(raw))
        copper = p["phase_current_A"]**2 * CIRCUIT.resistance
        print(f"  {inch:2d} in: rpm {p['rpm']:.0f}, I_m {p['phase_current_A']:.2f} A, shaft {p['shaft_W']:.2f} W, copper "
              f"{copper:.2f} W, motor in {p['shaft_W']+p['motor_heat_W']:.1f} W, sigma {cavitation_number(p['rpm'], 0.2, system=sysd):.1f}, "
              f"eRPM {p['electrical_rpm']:.0f}")
    hover_rpm_refit = propulsion(hover_throttle(refit_mass()))[2]
    Q, I = aq.spin_up_torque(hover_rpm_refit)
    print(f"props entering water at refit hover {hover_rpm_refit:.0f} rpm: torque x{rho_w/rho_a:.0f}, {Q:.1f} N m -> {I:.0f} A")


def section_budget():
    hdr("4. MASS / VOLUME BUDGET (spec 5.1, 5.2)")
    m0, m = aircraft_mass(), refit_mass(REFIT)
    print(f"base {m0:.4f} kg -> refit {m:.4f} kg (+{(m-m0)*1000:.0f} g)")
    thr = hover_throttle(m)
    p_r = propulsion(thr)[0]
    print(f"refit hover T/motor {m*g/4:.2f} N = {m*g/4/9.80665:.3f} kgf, throttle {thr:.4f}, branch {p_r:.1f} W "
          f"({4*p_r:.0f} W, +{(p_r/CAL['hover_branch_power']-1)*100:.0f} %), T/W max {aq.thrust_to_weight(m):.3f} (base {aq.thrust_to_weight(m0):.3f})")
    usable = (1 - BATTERY.minimum_soc) * BATTERY.energy_wh
    for lab, mass in [("baseline", m0), ("refit", m)]:
        p = 4 * propulsion(hover_throttle(mass))[0]
        chem = p + (p / BATTERY.voltage)**2 * BATTERY.resistance
        print(f"{lab} hover endurance to the 20 % reserve ({usable:.1f} Wh): terminal {p:.0f} W -> {usable/p*60:.1f} min; "
              f"her accounting incl. pack I2R ({chem:.0f} W) -> {usable/chem*60:.1f} min")
    for lab, refit in [("R3b aluminium hull (+260 g)", REFIT_ALUMINIUM), ("R6 prop guards (+200 g)", None)]:
        mm = refit_mass(refit) if refit else m + 0.200
        print(f"{lab}: hover throttle {hover_throttle(mm):.4f} ({hover_throttle(mm)-thr:+.4f})")
    print(f"R4 ballast system (250 g): hover throttle {thr - hover_throttle(m-0.25):+.4f}")
    V_out, V_hull = aq.outside_solids_volume() * 1000, aq.hull_volume() * 1000
    print(f"outside solids {V_out:.3f} L; hull envelope {V_hull:.3f} L; hull internal {aq.hull_internal_volume()*1000:.2f} L")
    V_need = m / rho_w * 1000
    V_pay = V_need - V_out - V_hull
    print(f"neutral needs {V_need:.3f} L at rho {rho_w:.1f}; payload pod must displace {V_pay:.3f} L -> density "
          f"{2.0/V_pay*1000:.0f} kg/m3; design value {REFIT.pod_volume*1000:.3f} L, net buoyancy at half tank "
          f"{aq.net_buoyancy(REFIT):+.4f} N")
    rho21 = seawater(21.0, 40.0)["rho"]
    print(f"winter (rho {rho21:.1f}) neutral volume {m/rho21*1000:.3f} L -> difference {(m/rho_w - m/rho21)*1e6:.0f} ml")
    V_batt = BATTERY.length * BATTERY.width * BATTERY.height * 1000
    print(f"battery {V_batt:.3f} L, section diagonal {math.hypot(BATTERY.width, BATTERY.height)*1000:.1f} mm vs bore {REFIT.hull_id*1000:.1f} mm")
    print(f"tank trim range +-{REFIT.tank_volume/2*rho_w*g:.2f} N")
    pod = REFIT.pod_volume * rho_w
    print(f"pod drop: {REFIT.pod_volume*1000:.3f} L x {rho_w:.1f} = {pod:.3f} kg vs 2.0 kg -> {pod-2.0:.3f} kg heavy "
          f"({aq.net_buoyancy(replace(REFIT, pod=False)):.2f} N net)")
    # RC-3(b): potted drone with no buoyancy hull, battery + avionics (0.3 L) + payload (2.0 L) displacing
    m_nohull = m0 - 4 * FAN.mass + 4 * REFIT.potting_mass_per_motor
    V_nohull = (V_out - REFIT.ballast_mass / 2.0) + V_batt + 0.3 + 2.0
    print(f"RC-3b: un-hulled potted drone {m_nohull:.3f} kg displacing {V_nohull:.2f} L -> "
          f"{m_nohull - V_nohull*rho_w/1000:.2f} kg heavy")
    return m_nohull - V_nohull * rho_w / 1000


def section_htc():
    hdr("5. HEAT-TRANSFER COEFFICIENTS (spec 3.2, 3.3, 3.5)")
    swims = []
    for v in (0.5, 0.8):                     # the swims' rpm with the props' advance ratio (W19)
        s_ = steady_water(swim(v))
        swims.append((round(s_["op"]["rpm"], 1), swim(v).thrust, round(s_["motor_C"], 1)))
    for rpm, T, Ts in [(0, 0, 43), (0, 0, 53), *swims, (164.0, 13.99, 53), (287.2, aq.max_water_thrust(), 57.9)]:
        c = aq.motor_convection_water(rpm, T, Ts)
        full = aq.becker_rotation(2 * c["Re_rotational"], SW["Pr"]) * SW["k"] / MOTOR.diameter if rpm else 0
        print(f"motor water {rpm:6.1f} rpm, T {T:5.2f} N, can {Ts} C: h={c['h']:.0f} ({c['mechanism']}; rot {c['h_rotation']:.0f} "
              f"Re {c['Re_rotational']:.0f}, CB {c['h_crossflow']:.0f}, nat {c['h_natural']:.0f}); if Re=wD^2/nu: rot {full:.0f}")
    for thr in (CAL["hover_throttle"], hover_throttle(refit_mass())):
        p, T, rpm = propulsion(thr)
        c = rotating_motor_convection(T, rpm)
        print(f"her Saemi motor h in air at throttle {thr:.4f}: {c['h']:.0f} W/m2K, G {c['conductance']:.3f} W/K")
    air_nu = SYSTEM.air_mu / rho_a
    air_al = SYSTEM.air_k / (rho_a * SYSTEM.air_cp)
    for dT in [20, 40]:
        Ra = g * (1 / 298.15) * dT * MOTOR.diameter**3 / (air_nu * air_al)
        print(f"motor natural in air dT={dT}: Churchill-Chu {aq.churchill_chu_cylinder(Ra, SYSTEM.air_prandtl)*SYSTEM.air_k/MOTOR.diameter:.1f} (her 8)")
    for Ts in [36, 43, 53]:
        s = aq.sink_convection_water(Ts, 0.0)
        print(f"sink water natural, sink at {Ts} C: h={s['h']:.0f}, eta {s['fin_efficiency']:.3f}, G {s['conductance']:.1f} W/K")
    s = aq.sink_convection_water(33.0, 0.5)
    print(f"sink water swim 0.5 m/s: h={s['h']:.0f} (Re_L {s['Re_L']:.3g}), eta {s['fin_efficiency']:.3f}, G {s['conductance']:.1f} W/K")
    for dT in [20, 60]:
        Ra_s = g * (1 / 300) * dT * HEATSINK.fin_spacing**3 / (air_nu * air_al)
        print(f"sink natural AIR dT={dT}: Bar-Cohen h={aq.bar_cohen_channel(Ra_s, HEATSINK.fin_spacing, HEATSINK.length)*SYSTEM.air_k/HEATSINK.fin_spacing:.2f} (her 5.0)")
    G5, e5 = aq.sink_conductance(5.0)
    print(f"her air passive G = {HEATSINK.h_natural*HEATSINK.surface_area:.4f} W/K (fin-weighted {G5:.4f}, eta {e5:.3f}); "
          f"fans 100 %: {aq.heatsink_cooling(26.0, 25.0, 1.0)[0]:.3f} W/K")
    print(f"R_seal (0.5 mm): filled {seal_resistance(REFIT):.3f} K/W, unfilled {seal_resistance(REFIT_UNFILLED):.3f} K/W; "
          f"A_stator {aq.stator_area()*1e4:.1f} cm2; A_lat {A_lat*1e4:.2f} cm2")


def section_steady(deficit_kg):
    hdr("6. STEADY STATES IN 33 C WATER, FILLED POTTING (RC-3, RC-4)")
    cases = [("swim 0.5 m/s", swim(0.5)), ("swim 0.8 m/s", swim(0.8)),
             (f"no buoyancy hull, hold depth ({deficit_kg:.2f} kg heavy)", WaterInput(deficit_kg * g / 4)),
             ("30 A current limit", WaterInput(aq.max_water_thrust()))]
    for label, wi in cases:
        s = steady_water(wi)
        op = s["op"]
        print(f"{label}: T/motor {wi.thrust:.2f} N rpm {op['rpm']:.0f} I_m {op['phase_current_A']:.2f} A | Q_m "
              f"{op['motor_heat_W']:.2f} W h {s['motor_h']:.0f} G {s['motor_G']:.2f} W/K -> Tm {s['motor_C']:.1f} C | Q_e "
              f"{op['esc_heat_W']:.2f} W -> Te {s['esc_C']:.1f} C | all 4: {s['total_power_W']:.1f} W, duty {op['duty']:.3f}")
    # W20: the geared drive at the same 0.8 m/s and at 1.5 m/s (her props direct cannot reach it)
    for v in (0.8, 1.5):
        s = steady_water(swim(v), aq.REFIT_GEARED)
        op = s["op"]
        print(f"geared (G {aq.REFIT_GEARED.gear_ratio:.0f}), swim {v} m/s: prop rpm {op['rpm']:.0f} motor rpm {op['motor_rpm']:.0f} "
              f"I_m {op['phase_current_A']:.2f} A | Q_m {op['motor_heat_W']:.2f} W -> Tm {s['motor_C']:.1f} C | gear loss "
              f"{4 * op['gear_loss_W']:.1f} W | all 4: {s['total_power_W']:.1f} W")


def section_cooldown():
    hdr("7. COOL-DOWN AFTER A DIVE, PROPS STOPPED (RC-5)")
    df = simulate_hybrid([("water", 300.0, WaterInput(0.0))], initial=[DUBAI.sea_temp, 85.0, 80.0, 81.0], output_step=0.1)

    def reach(col, target):
        return float(df.time_s[df[col] <= target].iloc[0])
    print("motor 80 C ->", ", ".join(f"{x} C in {reach('motor_C', x):.1f} s" for x in (60, 45, 40, 35)))
    print("ESC 85 C (sink 81 C) ->", ", ".join(f"{x} C in {reach('esc_C', x):.1f} s" for x in (60, 45, 40, 35)))
    r0 = df.iloc[0]
    print(f"at the start: motor h {r0.motor_h_W_m2K:.0f} at can {r0.motor_surface_C:.1f} C (node 80 C), G_m "
          f"{r0.motor_total_conductance_W_K:.2f} W/K")
    tau = MOTOR.thermal_capacitance / (MOTOR.h_natural * MOTOR.surface_area)
    print(f"air, her h_natural 8: tau {tau:.0f} s; 80->45 C at {T_AIR} C: {tau*math.log((80-T_AIR)/(45-T_AIR)):.0f} s")
    print(f"ESC+sink passive air time constant: "
          f"{(ESC.thermal_capacitance+HEATSINK.thermal_capacitance)/(HEATSINK.h_natural*HEATSINK.surface_area):.0f} s")
    print(f"motor Biot (h 1000, Lc {(MOTOR.mass/6000)/A_lat*1000:.2f} mm, k 50): {1000*(MOTOR.mass/6000)/A_lat/50:.3f}")


def section_battery():
    hdr("8. BATTERY IN THE HULL (spec 7)")
    print(f"her G = {BATTERY.h_natural*BATTERY.surface_area:.4f} W/K; acrylic hull: G air "
          f"{aq.hull_conductance('air'):.4f}, G water {aq.hull_conductance('water'):.4f} W/K; aluminium: "
          f"{aq.hull_conductance('air', REFIT_ALUMINIUM):.4f} / {aq.hull_conductance('water', REFIT_ALUMINIUM):.4f}")
    p = propulsion(hover_throttle(refit_mass()))[0]
    I = 4 * p / BATTERY.voltage
    qb = I**2 * BATTERY.resistance
    print(f"refit hover: I {I:.1f} A, Q_b {qb:.1f} W, {qb/BATTERY.thermal_capacitance*60:.2f} K/min adiabatic")
    tau = BATTERY.thermal_capacitance / aq.hull_conductance("water")
    print(f"battery in water: tau {tau:.0f} s ({tau/60:.0f} min)")


def section_evaporation():
    hdr("9. WET EXIT: EVAPORATION (spec 6, RC-9)")
    sysD = dubai_system()
    print(f"Le = {aq.lewis_number():.3f}; wet-bulb at {T_AIR} C / dew {T_DEW} C: {aq.wet_bulb(DUBAI, sysD):.2f} C")
    p, T, rpm = propulsion(hover_throttle(refit_mass()))
    h = rotating_motor_convection(T, rpm)["h"]
    rv_inf = psat_water(T_DEW) / (aq.R_VAPOUR * (T_AIR + 273.15))
    for Ts in [45, 60]:
        m2, hm = aq.evaporation_flux(Ts, h, DUBAI, sysD)
        rv_s = 0.98 * psat_water(Ts) / (aq.R_VAPOUR * (Ts + 273.15))
        print(f"motor Ts {Ts}: h {h:.0f}, h_m {hm:.4f} m/s, rho_v {rv_s:.5f} vs {rv_inf:.5f}, flux {m2*1000:.2f} g/m2s, "
              f"q_evap {hfg_water(Ts)*m2/1000:.1f} kW/m2 ({hfg_water(Ts)*m2*A_lat:.0f} W on A_lat), sensible "
              f"{h*(Ts-T_AIR)/1000:.2f} kW/m2; a 0.1 mm film lasts {0.1/m2:.1f} s locally")
    film = aq.wet_film_mass("motor")
    print(f"0.1 mm film on the whole motor: {film*1000:.2f} g -> {film*hfg_water(45)/1000:.2f} kJ -> at most "
          f"{film*hfg_water(45)/C_M_REFIT:.1f} K (potted motor, {C_M_REFIT:.0f} J/K); sink film {aq.wet_film_mass('sink')*1000:.2f} g")
    for Ts in [50]:
        m2, _ = aq.evaporation_flux(Ts, HEATSINK.h_natural, DUBAI, sysD)
        print(f"sink {Ts} C passive (h 5): q_evap {hfg_water(Ts)*m2:.0f} W/m2 vs sensible {5*(Ts-T_AIR):.0f} W/m2")
    m = refit_mass()
    for film_mm in [0.05, 0.1, 0.2]:
        mw = film_mm / 1000 * 1000 * 0.6
        print(f"film {film_mm} mm on 0.6 m2: {mw*1000:.0f} g ({mw/m*100:.1f} %); hover throttle "
              f"{hover_throttle(m+mw)-hover_throttle(m):+.4f}; T/W {aq.thrust_to_weight(m+mw):.3f}")


def section_hydrostatics():
    hdr("10. HYDROSTATICS, DRAG, ENTRY, EXIT (spec 5.3-5.6)")
    for F in [1.47, 2.0]:
        print(f"terminal vertical speed, net {F} N: CdA 0.05 {aq.terminal_speed(F, CdA=0.05):.3f}, "
              f"CdA 0.10 {aq.terminal_speed(F):.3f} m/s")
    for v in [0.3, 0.5, 1.0, 1.5]:
        F = aq.drag_force(v)
        print(f"swim {v} m/s: drag {F:.1f} N ({F/4:.2f} N/motor), Re(0.65 m) {v*0.65/SW['nu']:.3g}")
    print(f"air 10 m/s: drag {0.5*rho_a*0.05*100:.2f} N, Re {10*0.65/(SYSTEM.air_mu/rho_a):.3g}")
    print(f"max swim speed at 4 x {aq.max_water_thrust():.1f} N: {aq.max_swim_speed():.2f} m/s; added mass "
          f"{aq.added_mass():.2f} kg")
    m = refit_mass()
    for a in [0.10, 0.20]:
        print(f"entry, a={a} m: " + ", ".join(f"{v0} m/s {aq.entry_impact(v0, a, m)[1]:.1f} g" for v0 in (1.0, 2.0, 5.0)))
    print(f"ballistic coast at 0.5 m/s {0.5**2/(2*g)*100:.1f} cm, 1 m/s {1/(2*g)*100:.1f} cm; to lift 0.15 m: "
          f"{math.sqrt(2*g*0.15):.2f} m/s")
    t_w = (REFIT.hull_od - REFIT.hull_id) / 2
    for depth in [10.5, 20]:
        dp = aq.hydrostatic_pressure(depth) - DUBAI.p_atm
        print(f"depth {depth} m: hoop stress {dp*REFIT.hull_od/2/t_w/1e6:.2f} MPa; 300 ml bladder -> "
              f"{aq.boyle_volume(300, depth):.0f} ml")


def section_dubai_air():
    hdr("11. DUBAI AIR LEG WITH HER ENGINE, UNCHANGED (RC-6)")
    sysD = dubai_system()
    thr = round(hover_throttle(refit_mass()), 4)
    passive, cont = CoolingControl("passive", 0.0), CoolingControl("constant", 1.0)
    for lab, ctl in [("refit sealed ESC (passive)", passive), ("fans continuous", cont)]:
        df = simulate(profile=[("Hover", 900.0, thr)], control=ctl, system=sysD)
        print(f"{lab} @ {thr}: ESC 85 C at {first_crossing(df, 'esc_C', 85.0)} s; motor 80 C at "
              f"{first_crossing(df, 'motor_C', 80.0)} s, motor at 900 s {df.motor_C.iloc[-1]:.1f} C")
    for lab, ctl in [("passive", passive), ("continuous", cont),
                     ("optimized", CoolingControl("adaptive", 0.5, 55.0, 80.0))]:
        sm = summarize(simulate(control=ctl, system=sysD))
        print(f"her mission, {lab}, {T_AIR} C: peaks ESC {sm['esc_C']:.1f}, motor {sm['motor_C']:.1f}; limits met "
              f"{sm['thermal_limits_met']}")


def motor_air_time(thr, Rs, Ta, limit=80.0):
    """Closed form; a potted motor (Rs > 0) carries the potting's heat capacity (W18)."""
    p, T, rpm = propulsion(thr)
    G = 1 / (1 / rotating_motor_convection(T, rpm)["conductance"] + Rs)
    Tss = Ta + p * ESC.efficiency * (1 - MOTOR.efficiency) / G
    tau = (C_M_REFIT if Rs > 0 else MOTOR.thermal_capacitance) / G
    return G, Tss, (tau * math.log((Tss - Ta) / (Tss - limit)) if Tss > limit else None)


def section_potting():
    hdr("12. MOTOR TIME-TO-LIMIT IN AIR (RC-7, closed form)")
    m = refit_mass()
    thr_r, thr_np = hover_throttle(m), hover_throttle(m - 2.0)
    for Rs, lab in [(0.0, "no potting"), (seal_resistance(REFIT), "filled"), (seal_resistance(REFIT_UNFILLED), "unfilled")]:
        G, Tss, t = motor_air_time(thr_r, Rs, T_AIR)
        print(f"{lab:10s} @ {thr_r:.4f}, {T_AIR} C: G {G:.3f} W/K, steady {Tss:.1f} C, time to 80 C "
              f"{('%.0f s' % t) if t else 'never'}")
    G, Tss, t = motor_air_time(thr_r, seal_resistance(REFIT), T_AIR)
    t0 = MOTOR.thermal_capacitance / G * math.log((Tss - T_AIR) / (Tss - 80))
    print(f"W18: potting {REFIT.potting_mass_per_motor*1000:.0f} g x {REFIT.potting_cp:.0f} J/(kg K) = {C_POT:.1f} J/K "
          f"(+{C_POT/MOTOR.thermal_capacitance*100:.1f} % of her {MOTOR.thermal_capacitance:.0f} J/K); filled, {T_AIR} C: "
          f"80 C at {t:.1f} s with it, {t0:.1f} s without; layer time constant R_seal C_pot "
          f"{seal_resistance(REFIT)*C_POT:.2f} s vs the motor's {C_M_REFIT/G:.0f} s")
    for cp in (907.0, 1400.0):
        Cp = MOTOR.thermal_capacitance + REFIT.potting_mass_per_motor * cp
        print(f"   c_p {cp:.0f}: 80 C at {Cp / G * math.log((Tss - T_AIR) / (Tss - 80)):.1f} s")
    print(f"pod delivered: mass {m-2.0:.3f} kg, throttle {thr_np:.4f}, {4*propulsion(thr_np)[0]:.0f} W, steady motor "
          f"(filled) {motor_air_time(thr_np, seal_resistance(REFIT), T_AIR)[1]:.1f} C")
    for Ta in [30.0, 35.0, 38.0, 41.9, 45.0]:
        cells = [motor_air_time(t, Rs, Ta)[2] for t, Rs in
                 [(thr_r, seal_resistance(REFIT)), (thr_r, 0.0), (thr_np, seal_resistance(REFIT))]]
        df = simulate(profile=[("cruise", 1200.0, round(thr_r, 4))], control=CoolingControl("passive", 0.0),
                      system=replace(SYSTEM, ambient_temp=Ta, initial_temp=Ta))
        print(f"ambient {Ta}: motor->80 C [pod+filled, pod no potting, no pod+filled] = "
              f"{['never' if c is None else round(c) for c in cells]} s; ESC passive->85 C at "
              f"{first_crossing(df, 'esc_C', 85.0)} s")


def section_cycle():
    hdr("13. AIR -> WATER -> AIR CYCLE (RC-8, aquatic.simulate_hybrid)")
    sysD = dubai_system()
    m = refit_mass()
    thr, thr_np = hover_throttle(m), hover_throttle(m - 2.0)
    seg = [("Air leg 1", "air", 150.0, thr), ("Swim", "water", 120.0, swim(0.5)), ("Air leg 2", "air", 150.0, thr)]
    runs = {
        "A: filled potting, wet exit": simulate_hybrid(seg, system=sysD),
        "A without evaporative film": simulate_hybrid(seg, refit=replace(REFIT, film_thickness=0.0), system=sysD),
        "B: 420 s air only": simulate_hybrid([("air", 420.0, thr)], system=sysD),
        "C: pod delivered under water": simulate_hybrid(seg[:2] + [("Air leg 2", "air", 150.0, thr_np)],
                                                        refit=replace(REFIT, pod=False), system=sysD),
        "A, second air leg 300 s": simulate_hybrid(seg[:2] + [("Air leg 2", "air", 300.0, thr)], system=sysD),
        "A without film, second air leg 300 s": simulate_hybrid(seg[:2] + [("Air leg 2", "air", 300.0, thr)],
                                                                refit=replace(REFIT, film_thickness=0.0), system=sysD),
    }
    for lab, df in runs.items():
        print(lab)
        for tq in [0, 60, 150, 160, 180, 210, 270, 300, 330, 360, 420]:
            r = df[df.time_s == tq]
            if len(r):
                r = r.iloc[0]
                print(f"   t={tq:4d} s [{r.medium:5s}] batt {r.battery_C:5.1f}  ESC {r.esc_C:5.1f}  motor {r.motor_C:5.1f}  "
                      f"sink {r.sink_C:5.1f}  films {r.motor_film_g:.2f}/{r.sink_film_g:.2f} g")
        after = 270.0 if lab[0] in "AC" else None
        tm = first_crossing(df, "motor_C", 80.0, after=after)
        gone = df[(df.time_s > 270) & (df.motor_film_g <= 0)] if df[df.time_s == 270].motor_film_g.iloc[0] > 0 else df[:0]
        print(f"   motor >= 80 C: first {first_crossing(df, 'motor_C', 80.0)} s; after the exit "
              f"{None if tm is None or after is None else tm - after} s; ESC >= 85: {first_crossing(df, 'esc_C', 85.0)}; "
              f"motor film gone {gone.time_s.iloc[0] - 270 if len(gone) and after else None} s after exit; "
              f"max |First Law residual| {df.energy_residual_J.abs().max():.1e} J")


def section_new_inputs():
    hdr("14. MOTORS STOPPED IN AIR, CAVE AIR POCKET, BALLAST PUMP (W3, W17)")
    sysD = dubai_system()
    m = refit_mass()
    thr = hover_throttle(m)
    y = np.r_[[45.0, 60.0, 70.0, 55.0], np.zeros(4), aq.wet_film_mass("motor"), aq.wet_film_mass("sink")]
    r = aq.rates_hybrid(y, "air", MOTORS_STOPPED, system=sysD)
    print(f"motors stopped in {T_AIR} C air, motor 70 C wet: h {r['motor_h_W_m2K']:.1f} (her h_natural), motor out "
          f"{r['motor_rejection_W']:.2f} W of which latent {r['motor_latent_W']:.2f} W; power {r['terminal_power_W']:.1f} W")
    cave = cave_air(DUBAI)
    print(f"cave air pocket: {cave['air_temp']} C, RH {cave['rh']*100:.0f} %: wet-bulb "
          f"{aq.wet_bulb(DUBAI, replace(sysD, ambient_temp=cave['air_temp']), cave['rh']):.2f} C (= dry-bulb); "
          f"open air RH {aq.relative_humidity(DUBAI, sysD)*100:.1f} %, wet-bulb {aq.wet_bulb(DUBAI, sysD):.2f} C")
    for lab, inp in (("open air", thr), ("cave pocket", AirInput(thr, **cave))):
        r = aq.rates_hybrid(y, "air", inp, system=sysD)
        print(f"   hover, motor 70 C wet, {lab}: latent motor {r['motor_latent_W']:.1f} W, sink {r['sink_latent_W']:.2f} W; "
              f"motor out {r['motor_rejection_W']:.1f} W")
    for Ts in (33.0, 33.3, 34.0):
        print(f"   saturated 33 C air, film at {Ts} C (h 288): flux "
              f"{aq.evaporation_flux(Ts, 288.0, DUBAI, replace(sysD, ambient_temp=33.0), 1.0)[0]*1000:.3f} g/(m2 s)")
    seg = [("Air", "air", 60.0, thr), ("Swim", "water", 60.0, swim(0.5)),
           ("Pocket", "air", 120.0, AirInput(thr, **cave))]
    a = simulate_hybrid(seg, system=sysD)
    b = simulate_hybrid(seg[:2] + [("Open", "air", 120.0, thr)], system=sysD)
    for lab, df in (("cave pocket", a), ("open Dubai air", b)):
        print(f"   hover 120 s after a 60 s swim, {lab}: motor at 240 s {df.motor_C.iloc[-1]:.1f} C, motor film "
              f"{df.motor_film_g.iloc[-1]:.2f} g, sink film {df.sink_film_g.iloc[-1]:.2f} g")
    # W17: the pump
    tank_s = REFIT.tank_volume / 20e-6
    sw = aq.rates_hybrid(np.r_[[44.0, 33.5, 33.5, 33.1], np.zeros(6)], "water", swim(0.5), system=sysD)
    pw = aq.rates_hybrid(np.r_[[44.0, 33.5, 33.5, 33.1], np.zeros(6)], "water",
                         WaterInput(sw["thrust_N"], 0.5, 0.2, 1.0), system=sysD)
    print(f"W17 pump {REFIT.pump_power:.0f} W: a full flood or blow of {REFIT.tank_volume*1e6:.0f} ml at 20 ml/s (SW4) takes "
          f"{tank_s:.0f} s and {REFIT.pump_power*tank_s:.0f} J; swim at 0.5 m/s draws {sw['terminal_power_W']:.2f} W, "
          f"{pw['terminal_power_W']:.2f} W pumping; battery I {sw['battery_current_A']:.3f} -> {pw['battery_current_A']:.3f} A, "
          f"I2R {sw['battery_heat_W']*1000:.2f} -> {pw['battery_heat_W']*1000:.2f} mW; hydraulic work at 10.5 m "
          f"{(aq.hydrostatic_pressure(10.5) - DUBAI.p_atm) * 20e-6:.2f} W")
    df = simulate_hybrid([("Pump", "water", tank_s, WaterInput(0.0, 0.0, 0.2, 1.0))], system=sysD,
                         initial=[44.0, 33.0, 33.0, 33.0])
    print(f"   pumping {tank_s:.0f} s at rest: battery {df.battery_C.iloc[0]:.4f} -> {df.battery_C.iloc[-1]:.4f} C, energy "
          f"{df.battery_energy_used_J.iloc[-1]:.1f} J, max |residual| {df.energy_residual_J.abs().max():.1e} J")


def main():
    buf = io.StringIO()
    with redirect_stdout(buf):
        section_environment()
        section_propellers()
        section_water_propulsion()
        deficit = section_budget()
        section_htc()
        section_steady(deficit)
        section_cooldown()
        section_battery()
        section_evaporation()
        section_hydrostatics()
        section_dubai_air()
        section_potting()
        section_cycle()
        section_new_inputs()
    text = buf.getvalue()
    sys.stdout.write(text)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "reference_cases.txt").write_text(text)
    print(f"\nWritten to {OUT / 'reference_cases.txt'}")


if __name__ == "__main__":
    main()

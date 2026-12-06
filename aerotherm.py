
"""
AME 310 - Fall 2026
Victoria Rojas

AEROTHERM
Experimental UAV Thermodynamics Laboratory
"""

import time

import json
import math
import os
import re
import tempfile
import threading
import unicodedata

from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

import streamlit as st

import plotly.graph_objects as go

from aerotherm_model.live_engine import FlightTest

from dataclasses import replace

# The water extension (page 06 / DIVE TEST)
from aerotherm_model import aquatic as aq
from aerotherm_model.model import CoolingControl
from aerotherm_model.parameters import SYSTEM, BATTERY, MOTOR, ESC


# ============================================================
# 1. APPLICATION CONFIGURATION
# ============================================================

# A direct link to the game: http://localhost:8501/?page=game
GAME_PAGE = "05 / FLIGHT GAME"
DIVE_PAGE = "06 / DIVE TEST"
OPEN_GAME = st.query_params.get("page") == "game"

st.set_page_config(

    page_title="UAV Thermal Management Laboratory",

    layout="wide",

    initial_sidebar_state="collapsed" if OPEN_GAME else "expanded"
)

ROOT = Path(__file__).resolve().parent

PAPER = "#EAE5D8"
SAND = "#CBC5B6"
INK = "#242622"
ORANGE = "#C34B30"
OLIVE = "#687568"
BLUE = "#496B80"
AMBER = "#AD8248"


# ============================================================
# 2. RETRO AEROSPACE DESIGN SYSTEM
# ============================================================

st.markdown(
    """
    <style>

    @import url(
        'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&family=Source+Serif+4:ital,wght@0,400;0,600;1,400&display=swap'
    );

    .stApp {
        background: #EAE5D8;
        color: #242622;
    }

    .block-container {
        max-width: 1550px;
        padding-top: 2.2rem;
        padding-bottom: 3rem;
    }

    h1, h2, h3 {
        font-family: 'Barlow Condensed',
                     'Arial Narrow', sans-serif;
        font-weight: 700;
        letter-spacing: 0.025em;
    }

    p, label {
        color: #242622;
    }

    [data-testid="stSidebar"] {
        background: #D8D2C3;
        border-right: 1px solid #AAA598;
    }

    [data-testid="stMetricValue"] {
        font-family: 'IBM Plex Mono', monospace;
        font-size: 2rem;
    }

    [data-testid="stMetricLabel"] {
        font-family: 'IBM Plex Mono', monospace;
        font-size: 0.78rem;
        text-transform: uppercase;
    }

    .stButton button {
        border-radius: 2px;
        font-family: 'IBM Plex Mono', monospace;
        font-size: 0.78rem;
        font-weight: 600;
        letter-spacing: 0.04em;
    }

    .stTabs [data-baseweb="tab"] {
        font-family: 'IBM Plex Mono', monospace;
        font-size: 0.78rem;
        letter-spacing: 0.05em;
    }

    .masthead {
        border-top: 2px solid #242622;
        border-bottom: 2px solid #242622;
        padding: 16px 0 20px 0;
        margin-bottom: 22px;
    }

    .masthead-top {
        display: flex;
        justify-content: space-between;
        font-family: 'IBM Plex Mono', monospace;
        font-size: 11px;
        letter-spacing: 0.12em;
    }

    .wordmark {
        font-family: 'Barlow Condensed',
                     'Arial Narrow', sans-serif;
        font-size: clamp(56px, 8vw, 112px);
        font-weight: 800;
        line-height: 0.95;
        letter-spacing: -0.025em;
        margin: 15px 0;
    }

    .wordmark span {
        color: #C34B30;
    }

    .subtitle {
        font-family: 'Source Serif 4', Georgia, serif;
        font-size: 21px;
        font-style: italic;
    }

    .instrument-panel {
        background: #242622;
        color: #EAE5D8;
        padding: 24px;
        border-left: 6px solid #C34B30;
        margin: 10px 0 18px 0;
    }

    .instrument-label {
        color: #CBC5B6;
        font-family: 'IBM Plex Mono', monospace;
        font-size: 11px;
        letter-spacing: 0.15em;
        text-transform: uppercase;
    }

    .mission-clock {
        font-family: 'IBM Plex Mono', monospace;
        font-size: clamp(36px, 5vw, 68px);
        font-weight: 500;
        letter-spacing: -0.08em;
        line-height: 1.2;
        color: #EAE5D8;
    }

    /* "Play the flight game" panel: same look as the instrument panel */
    .st-key-game_callout {
        background: #242622;
        border-left: 6px solid #C34B30;
        padding: 18px 22px;
        margin: 6px 0 14px 0;
    }

    .game-callout-label {
        color: #CBC5B6;
        font-family: 'IBM Plex Mono', monospace;
        font-size: 11px;
        letter-spacing: 0.15em;
    }

    .game-callout-title {
        color: #EAE5D8;
        font-family: 'Barlow Condensed', 'Arial Narrow', sans-serif;
        font-size: 34px;
        font-weight: 700;
        line-height: 1.1;
        margin-top: 4px;
    }

    .game-callout-sub {
        color: #CBC5B6;
        font-family: 'Source Serif 4', Georgia, serif;
        font-size: 16px;
        margin-top: 4px;
    }

    .st-key-game_callout button[kind="primary"] {
        min-height: 52px;
        font-family: 'IBM Plex Mono', monospace;
        letter-spacing: 0.08em;
        font-weight: 600;
    }

    .st-key-game_callout button[kind="primary"]:hover {
        background-color: #A53A25;
        color: #EAE5D8;
    }

    /* the game's tab stands out from the other four */
    .st-key-nav [role="radiogroup"] > :last-child [data-testid="stMarkdownContainer"] p {
        color: #C34B30;
        font-weight: 700;
    }

    .section-label {
        border-top: 1px solid #242622;
        padding-top: 10px;
        margin-top: 22px;
        font-family: 'IBM Plex Mono', monospace;
        font-size: 11px;
        letter-spacing: 0.13em;
        text-transform: uppercase;
    }

    .technical-note {
        border-left: 3px solid #687568;
        padding: 14px 18px;
        background: #D8D2C3;
        font-family: 'Source Serif 4', Georgia, serif;
        font-size: 16px;
        line-height: 1.5;
        margin: 15px 0;
    }

    .stamp {
        display: inline-block;
        border: 2px solid #C34B30;
        color: #C34B30;
        padding: 6px 12px;
        font-family: 'IBM Plex Mono', monospace;
        font-weight: 600;
        letter-spacing: 0.1em;
    }

    hr {
        border-color: #AAA598;
    }

    </style>
    """,

    unsafe_allow_html=True
)


st.html("""
<style>

    .stApp {

        background-color: #EAE5D8;

        background-image:
            repeating-linear-gradient(
                0deg,
                transparent,
                transparent 39px,
                rgba(104,117,104,0.035) 39px,
                rgba(104,117,104,0.035) 40px
            );
    }

    div[data-testid="stMetric"] {

        border-top: 1px solid #687568;

        border-radius: 0px;

        padding-top: 12px;

        padding-bottom: 12px;
    }

    [data-testid="stMetricValue"] {

        font-variant-numeric: tabular-nums;

        letter-spacing: -0.055em;
    }

    .stButton button {

        min-height: 43px;

        border: 1px solid #687568;

        box-shadow: 2px 2px 0px
            rgba(36,38,34,0.12);
    }

    .stButton button:hover {

        border-color: #C34B30;

        color: #C34B30;
    }

    button[kind="primary"] {

        background-color: #C34B30;

        color: #EAE5D8;

        border: 1px solid #A53A25;
    }

    [data-testid="stSidebar"] h2 {

        border-bottom: 2px solid #242622;

        padding-bottom: 10px;
    }

    .section-label {

        border-top: 2px solid #242622;

        padding-top: 12px;

        padding-bottom: 5px;

        color: #687568;

        letter-spacing: 0.17em;
    }

    .instrument-panel {

        box-shadow: 5px 5px 0px #CBC5B6;

        border-left-width: 8px;

        background-image:
            repeating-linear-gradient(
                0deg,
                transparent,
                transparent 3px,
                rgba(255,255,255,0.015) 3px,
                rgba(255,255,255,0.015) 4px
            );
    }

    [data-testid="stDataFrame"] {

        border: 1px solid #AAA598;

        border-radius: 0px;
    }

    .technical-note {

        border-top: 1px solid #AAA598;

        border-bottom: 1px solid #AAA598;

        border-radius: 0px;
    }

    .wordmark {

        text-shadow: 2px 2px 0px #CBC5B6;
    }

    [data-testid="stRadio"] label {

        font-family:
            'IBM Plex Mono',
            monospace;

        font-size: 12px;
    }

</style>
""")


# ============================================================
# 3. CHALLENGE SCENARIOS
# ============================================================

CHALLENGES = {

    "Free simulation": {

        "code": "LAB",

        "ambient": 25,

        "duration": 15,

        "offset": 0.0,

        "strategy": "Optimized",

        "description":
            "Configure an independent engineering experiment."
    },

    "FT-01 / Nominal conditions": {

        "code": "FT-01",

        "ambient": 25,

        "duration": 10,

        "offset": 0.0,

        "strategy": "Continuous",

        "description":
            "Complete the baseline delivery mission."
    },

    "FT-02 / Into the heat": {

        "code": "FT-02",

        "ambient": 40,

        "duration": 10,

        "offset": 0.0,

        "strategy": "Passive",

        "description":
            "Intervene before the ESC exceeds its thermal limit."
    },

    "FT-03 / Loss of cooling": {

        "code": "FT-03",

        "ambient": 35,

        "duration": 10,

        "offset": 0.0,

        "strategy": "Continuous",

        "description":
            "Recover from a cooling interruption at T+180 s."
    },

    "FT-04 / Endurance limit": {

        "code": "FT-04",

        "ambient": 30,

        "duration": 15,

        "offset": -0.08,

        "strategy": "Optimized",

        "description":
            "Investigate extended operation under reduced loading."
    },

    "FT-05 / Every gram counts": {

        "code": "FT-05",

        "ambient": 35,

        "duration": 10,

        "offset": 0.0,

        "strategy": "Optimized",

        "description":
            "Reduce heat sink mass while satisfying mission limits."
    }
}


# ============================================================
# 4. SESSION STATE
# ============================================================

defaults = {

    "flight": None,

    "cursor": 0,

    "playing": False,

    "last_tick": time.monotonic(),

    "journal": [],

    "previous_flight": None,

    "mission_name": "Free simulation",

    "failure_triggered": False,

    "error_message": "",

    "final_recorded": False
}

for key, value in defaults.items():

    if key not in st.session_state:

        st.session_state[key] = value

ss = st.session_state


# ============================================================
# 5. GENERAL UTILITIES
# ============================================================

def clock(seconds):

    seconds = int(seconds)

    return (
        f"{seconds // 60:02d}:"
        f"{seconds % 60:02d}"
    )


def section(text):

    st.markdown(
        f'<div class="section-label">{text}</div>',
        unsafe_allow_html=True
    )


def add_log(t, message):

    ss.journal.append({

        "Time": clock(t),

        "Event": message
    })


def pause():

    ss.playing = False


def play():

    if ss.flight is not None:

        if ss.cursor < ss.flight.duration:

            ss.playing = True

            ss.last_tick = time.monotonic()


def seek():

    ss.cursor = int(ss.timeline)

    ss.playing = False

    ss.last_tick = time.monotonic()


def apply_command():

    ss.playing = False

    try:

        ss.flight.intervene(

            ss.cursor,

            ss.manual_fan / 100
        )

        add_log(

            ss.cursor,

            f"Manual cooling command: "
            f"{ss.manual_fan}%"
        )

        ss.error_message = ""

        ss.final_recorded = False

    except Exception as error:

        ss.error_message = str(error)



# ============================================================
# 6. MASTHEAD
# ============================================================

st.html("""
<div class="masthead">
    <div class="masthead-top">
        <span>USC / VITERBI SCHOOL OF ENGINEERING</span>
        <span>AME 310 — FALL 2026</span>
    </div>

    <div class="wordmark">
        UAV THERMAL MANAGEMENT<span>.</span>
    </div>

    <div class="subtitle">
        An investigation into the thermal limits of flight.
    </div>

    <div style="
        font-family: 'IBM Plex Mono', monospace;
        font-size: 10px;
        letter-spacing: 0.16em;
        color: #687568;
        margin-top: 14px;
    ">
        EXPERIMENTAL SYSTEMS DIVISION /
        THERMODYNAMICS RESEARCH /
        REVISION 01
    </div>
</div>
""")


# ============================================================
# 7. OPERATOR CONFIGURATION
# ============================================================

with st.sidebar:

    st.markdown("## Flight preparation")

    mission = st.selectbox(

        "Select flight test",

        list(CHALLENGES)
    )

    preset = CHALLENGES[mission]

    st.caption(preset["description"])

    free = mission == "Free simulation"

    with st.form("mission_setup"):

        ambient = st.slider(

            "Ambient temperature (°C)",

            0, 50,

            preset["ambient"],

            disabled=not free,

            key=f"ambient_{mission}"
        )

        duration = st.slider(

            "Mission duration (min)",

            5, 20,

            preset["duration"],

            disabled=not free,

            key=f"duration_{mission}"
        )

        throttle_offset = st.slider(

            "Propulsion load adjustment",

            -0.10, 0.10,

            preset["offset"],

            step=0.01,

            disabled=not free,

            key=f"load_{mission}"
        )

        strategies = [
            "Passive",
            "Continuous",
            "Adaptive",
            "Optimized"
        ]

        strategy = st.selectbox(

            "Initial cooling strategy",

            strategies,

            index=strategies.index(
                preset["strategy"]
            ),

            disabled=not free,

            key=f"strategy_{mission}"
        )

        st.divider()

        st.markdown("### Thermal hardware")

        n_fins = st.slider(

            "Heat sink fin count",

            4, 12, 8,

            step=2
        )

        fin_height = st.slider(

            "Fin height (mm)",

            5, 25, 15,

            step=5
        )

        with st.expander("Advanced properties"):

            motor_efficiency = st.slider(

                "Motor efficiency (%)",

                60, 90, 75
            ) / 100

            esc_efficiency = st.slider(

                "ESC efficiency (%)",

                90, 99, 97
            ) / 100

            resistance = st.slider(

                "Battery resistance (mΩ)",

                6, 24, 12
            ) / 1000

            motor_airflow = st.slider(

                "Motor airflow factor",

                0.25, 2.0, 1.0,

                step=0.25
            )

            fan_airflow = st.slider(

                "Installed airflow factor",

                0.4, 1.0, 0.7,

                step=0.1
            )

            pad_thickness = st.slider(

                "Thermal pad thickness (mm)",

                0.3, 1.2, 0.6,

                step=0.1
            )

        launch = st.form_submit_button(

            "INITIALIZE FLIGHT TEST",

            type="primary",

            use_container_width=True
        )

    st.caption(
        "Academic thermal simulation. "
        "Not a certified aircraft operating tool."
    )


# ============================================================
# 8. INITIALIZE OR REPLACE MISSION
# ============================================================

if launch or ss.flight is None:

    try:

        with st.spinner(
            "Preparing experimental flight..."
        ):

            new_flight = FlightTest(

                ambient=ambient,

                duration_min=duration,

                throttle_offset=throttle_offset,

                strategy=strategy,

                n_fins=n_fins,

                fin_height_mm=fin_height,

                motor_efficiency=motor_efficiency,

                esc_efficiency=esc_efficiency,

                battery_resistance=resistance,

                motor_airflow=motor_airflow,

                fan_airflow=fan_airflow,

                pad_thickness_mm=pad_thickness
            )

        if ss.flight is not None:

            ss.previous_flight = (
                ss.flight.data[
                    ss.flight.data.time_s <= ss.cursor
                ].copy()
            )

        ss.flight = new_flight

        ss.cursor = 0

        ss.timeline = 0

        ss.playing = False

        ss.last_tick = time.monotonic()

        ss.journal = []

        ss.mission_name = mission

        ss.failure_triggered = False

        ss.final_recorded = False

        ss.error_message = ""

        add_log(
            0,
            "Flight test initialized."
        )

    except Exception as error:

        st.error(
            f"Configuration cannot be simulated: {error}"
        )

        if ss.flight is None:

            st.stop()


# ============================================================
# 9. SCIENTIFIC GRAPH STYLE
# ============================================================

def scientific_layout(
    fig,
    title,
    ylabel,
    duration
):

    fig.update_layout(

        title=dict(

            text=title,

            font=dict(
                family="Arial",
                size=17,
                color=INK
            )
        ),

        font=dict(

            family="IBM Plex Mono, monospace",

            size=11,

            color=INK
        ),

        paper_bgcolor=PAPER,

        plot_bgcolor=PAPER,

        height=360,

        margin=dict(
            l=45,
            r=20,
            t=60,
            b=45
        ),

        xaxis=dict(

            title="ELAPSED TIME / MIN",

            range=[0, duration / 60],

            gridcolor="#C8C3B6",

            zerolinecolor="#AAA598"
        ),

        yaxis=dict(

            title=ylabel,

            gridcolor="#C8C3B6",

            zerolinecolor="#AAA598"
        ),

        legend=dict(

            orientation="h",

            x=0,

            y=1.14,

            font=dict(size=10)
        ),

        hovermode="x unified"
    )

    return fig


# ============================================================
# 10. ANALOG INSTRUMENTS
# ============================================================

def gauge(
    name,
    value,
    limit
):

    color = (

        ORANGE

        if value >= limit - 5

        else OLIVE
    )

    fig = go.Figure(

        go.Indicator(

            mode="gauge+number",

            value=float(value),

            number=dict(

                suffix="°",

                font=dict(

                    family="IBM Plex Mono",

                    size=30,

                    color=INK
                )
            ),

            title=dict(

                text=name.upper(),

                font=dict(
                    size=13,
                    color=INK
                )
            ),

            gauge=dict(

                shape="angular",

                axis=dict(

                    range=[0, max(
                        100,
                        float(value) + 5
                    )],

                    tickwidth=1,

                    tickcolor=INK
                ),

                bar=dict(
                    color=color,
                    thickness=0.22
                ),

                bgcolor=PAPER,

                bordercolor=INK,

                borderwidth=1,

                steps=[

                    dict(
                        range=[0, limit - 5],
                        color="#D4D8C7"
                    ),

                    dict(
                        range=[
                            limit - 5,
                            limit
                        ],
                        color="#DDBE8A"
                    )
                ],

                threshold=dict(

                    line=dict(
                        color=ORANGE,
                        width=3
                    ),

                    thickness=0.8,

                    value=limit
                )
            )
        )
    )

    fig.update_layout(

        paper_bgcolor=PAPER,

        height=185,

        margin=dict(
            l=25,
            r=25,
            t=35,
            b=5
        )
    )

    return fig


def reserve_gauge(value, limit=20):

    display_value = float(value)

    needle_value = np.clip(
        display_value,
        0,
        100
    )

    color = (
        ORANGE if display_value < limit
        else AMBER if display_value < 30
        else OLIVE
    )

    fig = go.Figure(

        go.Indicator(

            mode="gauge",

            value=needle_value,

            title=dict(
                text="ENERGY RESERVE",
                font=dict(
                    size=13,
                    color=INK
                )
            ),

            gauge=dict(

                shape="angular",

                axis=dict(
                    range=[0, 100],
                    tickvals=[0, 20, 40, 60, 80, 100],
                    ticksuffix="%",
                    tickcolor=INK
                ),

                bar=dict(
                    color=color,
                    thickness=0.22
                ),

                bgcolor=PAPER,

                bordercolor=INK,

                borderwidth=1,

                steps=[
                    dict(
                        range=[0, limit],
                        color="#D9AB98"
                    ),
                    dict(
                        range=[limit, 30],
                        color="#DDBE8A"
                    ),
                    dict(
                        range=[30, 100],
                        color="#D4D8C7"
                    )
                ],

                threshold=dict(
                    line=dict(
                        color=ORANGE,
                        width=3
                    ),
                    thickness=0.8,
                    value=limit
                )
            )
        )
    )

    fig.add_annotation(
        x=0.5,
        y=0.15,
        xref="paper",
        yref="paper",
        text=f"{display_value:.1f}%",
        showarrow=False,
        font=dict(
            family="IBM Plex Mono",
            size=26,
            color=color
        )
    )

    fig.update_layout(
        paper_bgcolor=PAPER,
        height=185,
        margin=dict(
            l=25,
            r=25,
            t=35,
            b=5
        )
    )

    return fig



# ============================================================
# LIVE FIRST LAW ENERGY VISUALIZATION
# ============================================================

def energy_flow(sample, flight):

    chemical = float(sample.chemical_power_W)

    shaft = float(sample.shaft_power_W)

    cooling = float(sample.cooling_power_W)

    battery_heat = float(sample.battery_heat_W)

    esc_heat = float(
        flight.system.n_escs * sample.esc_heat_W
    )

    motor_heat = float(
        flight.system.n_motors * sample.motor_heat_W
    )

    propulsion_power = float(
        sample.propulsion_power_W
    )

    motor_input = propulsion_power - esc_heat

    terminal = propulsion_power + cooling

    total_heat = (
        battery_heat + esc_heat + motor_heat
    )

    rejected = float(
        sample.ambient_rejection_W
    )

    stored_rate = total_heat - rejected

    fig = go.Figure(

        go.Sankey(

            arrangement="fixed",

            node=dict(

                pad=25,

                thickness=17,

                line=dict(
                    color=INK,
                    width=0.8
                ),

                label=[

                    "Battery chemical power",

                    "Terminal electrical power",

                    "Battery heat",

                    "ESC input",

                    "Cooling system",

                    "ESC heat",

                    "Motor input",

                    "Motor heat",

                    "Shaft work"
                ],

                color=[

                    INK,
                    AMBER,
                    ORANGE,
                    AMBER,
                    BLUE,
                    ORANGE,
                    AMBER,
                    ORANGE,
                    OLIVE
                ],

                x=[
                    0.01,
                    0.25,
                    0.25,
                    0.50,
                    0.50,
                    0.75,
                    0.75,
                    0.99,
                    0.99
                ],

                y=[
                    0.35,
                    0.25,
                    0.90,
                    0.25,
                    0.80,
                    0.85,
                    0.25,
                    0.65,
                    0.15
                ]
            ),

            link=dict(

                source=[
                    0, 0,
                    1, 1,
                    3, 3,
                    6, 6
                ],

                target=[
                    1, 2,
                    3, 4,
                    5, 6,
                    7, 8
                ],

                value=[

                    terminal,

                    battery_heat,

                    propulsion_power,

                    cooling,

                    esc_heat,

                    motor_input,

                    motor_heat,

                    shaft
                ],

                color=[

                    "rgba(173,130,72,0.55)",

                    "rgba(195,75,48,0.60)",

                    "rgba(173,130,72,0.55)",

                    "rgba(73,107,128,0.65)",

                    "rgba(195,75,48,0.60)",

                    "rgba(173,130,72,0.55)",

                    "rgba(195,75,48,0.60)",

                    "rgba(104,117,104,0.65)"
                ],

                hovertemplate=(
                    "%{source.label} → "
                    "%{target.label}"
                    "<br>%{value:.3f} W"
                    "<extra></extra>"
                )
            ),

            valueformat=".2f",

            valuesuffix=" W"
        )
    )

    fig.update_layout(

        title=dict(
            text="ENERGY CONVERSION / INSTANTANEOUS",
            font=dict(size=15, color=INK)
        ),

        font=dict(
            family="IBM Plex Mono, monospace",
            size=11,
            color=INK
        ),

        paper_bgcolor=PAPER,

        plot_bgcolor=PAPER,

        height=350,

        margin=dict(
            l=20,
            r=30,
            t=55,
            b=25
        )
    )

    return fig, {

        "chemical": chemical,

        "shaft": shaft,

        "cooling": cooling,

        "generated": total_heat,

        "rejected": rejected,

        "stored": stored_rate,

        "residual": (
            chemical
            - shaft
            - cooling
            - rejected
            - stored_rate
        )
    }


# ============================================================
# PARAMETRIC THREE-DIMENSIONAL HEAT SINK
# ============================================================

def add_solid(
    fig,
    x,
    y,
    z,
    length,
    width,
    height,
    color,
    name
):

    X = [
        x,
        x + length,
        x + length,
        x,
        x,
        x + length,
        x + length,
        x
    ]

    Y = [
        y,
        y,
        y + width,
        y + width,
        y,
        y,
        y + width,
        y + width
    ]

    Z = [
        z,
        z,
        z,
        z,
        z + height,
        z + height,
        z + height,
        z + height
    ]

    faces = [

        (0, 2, 1),
        (0, 3, 2),

        (4, 5, 6),
        (4, 6, 7),

        (0, 1, 5),
        (0, 5, 4),

        (1, 2, 6),
        (1, 6, 5),

        (2, 3, 7),
        (2, 7, 6),

        (3, 0, 4),
        (3, 4, 7)
    ]

    fig.add_trace(

        go.Mesh3d(

            x=X,
            y=Y,
            z=Z,

            i=[f[0] for f in faces],

            j=[f[1] for f in faces],

            k=[f[2] for f in faces],

            color=color,

            opacity=1.0,

            flatshading=True,

            name=name,

            hovertemplate=(
                name + "<extra></extra>"
            ),

            showlegend=False,

            lighting=dict(

                ambient=0.55,

                diffuse=0.85,

                specular=0.45,

                roughness=0.4,

                fresnel=0.15
            ),

            lightposition=dict(
                x=80,
                y=-100,
                z=120
            )
        )
    )

    edges = [

        (0, 1), (1, 2),

        (2, 3), (3, 0),

        (4, 5), (5, 6),

        (6, 7), (7, 4),

        (0, 4), (1, 5),

        (2, 6), (3, 7)
    ]

    ex, ey, ez = [], [], []

    for a, b in edges:

        ex.extend([X[a], X[b], None])

        ey.extend([Y[a], Y[b], None])

        ez.extend([Z[a], Z[b], None])

    fig.add_trace(

        go.Scatter3d(

            x=ex,
            y=ey,
            z=ez,

            mode="lines",

            line=dict(
                color="#555A55",
                width=2
            ),

            hoverinfo="skip",

            showlegend=False
        )
    )


def heatsink_geometry(sink):

    length = sink.length * 1000

    width = sink.width * 1000

    base = sink.base_thickness * 1000

    height = sink.fin_height * 1000

    thickness = sink.fin_thickness * 1000

    count = sink.n_fins

    spacing = sink.fin_spacing * 1000

    fig = go.Figure()

    add_solid(

        fig,

        0, 0, 0,

        length,

        width,

        base,

        "#959C97",

        "Aluminum base"
    )

    for index in range(count):

        y = index * (
            thickness + spacing
        )

        add_solid(

            fig,

            0,

            y,

            base,

            length,

            thickness,

            height,

            "#BCC1B9",

            f"Fin {index + 1}"
        )

    fig.update_layout(

        paper_bgcolor=PAPER,

        height=480,

        margin=dict(
            l=0,
            r=0,
            t=30,
            b=0
        ),

        title=dict(
            text="FIG. 05 / PARAMETRIC ALUMINUM GEOMETRY",
            font=dict(
                family="IBM Plex Mono",
                size=13,
                color=INK
            )
        ),

        scene=dict(

            bgcolor=PAPER,

            aspectmode="data",

            xaxis=dict(

                title="L / mm",

                backgroundcolor=PAPER,

                gridcolor="#CBC5B6"
            ),

            yaxis=dict(

                title="W / mm",

                backgroundcolor=PAPER,

                gridcolor="#CBC5B6"
            ),

            zaxis=dict(

                title="H / mm",

                backgroundcolor=PAPER,

                gridcolor="#CBC5B6"
            ),

            camera=dict(

                eye=dict(
                    x=1.65,
                    y=-1.75,
                    z=1.30
                )
            )
        ),

        font=dict(
            family="IBM Plex Mono",
            color=INK
        )
    )

    return fig


# ============================================================
# RETRO FLIGHT PHASE TIMELINE
# ============================================================

def phase_timeline(flight, cursor):

    phase_colors = [

        "#AD8248",

        "#687568",

        "#496B80",

        "#687568",

        "#AD8248"
    ]

    segments = ""

    labels = ""

    for index, phase in enumerate(
        flight.phases
    ):

        width = (

            100

            * (phase["end"] - phase["start"])

            / flight.duration
        )

        active = (

            phase["start"] <= cursor

            < phase["end"]
        )

        if cursor == flight.duration:

            active = (
                index == len(flight.phases) - 1
            )

        color = (

            ORANGE

            if active

            else phase_colors[
                index % len(phase_colors)
            ]
        )

        segments += f"""

        <div style="
            width:{width}%;
            height:14px;
            background:{color};
            border-right:2px solid {PAPER};
            box-sizing:border-box;
        "
        title="{phase['name']}">
        </div>

        """

        labels += f"""

        <div style="
            flex:1;
            font-size:10px;
            text-align:center;
            color:{INK};
            padding-top:8px;
        ">
            <b>{index + 1:02d}</b><br>
            {phase['name'].upper()}<br>
            {clock(phase['start'])}
        </div>

        """

    position = (

        100 * cursor / flight.duration
    )

    return f"""

    <div style="
        font-family:IBM Plex Mono,monospace;
        padding:16px 0;
    ">

        <div style="
            font-size:10px;
            letter-spacing:2px;
            margin-bottom:8px;
        ">
            FLIGHT PHASE SEQUENCE
        </div>

        <div style="
            position:relative;
            padding-top:12px;
        ">

            <div style="
                position:absolute;
                left:{position}%;
                top:0;
                width:2px;
                height:28px;
                background:{INK};
                z-index:2;
            "></div>

            <div style="display:flex;">
                {segments}
            </div>

        </div>

        <div style="
            display:flex;
            justify-content:space-between;
            font-size:10px;
            margin-top:5px;
        ">
            <span>T+000</span>
            <span>T+{flight.duration:03d}</span>
        </div>

        <div style="display:flex;">
            {labels}
        </div>

    </div>

    """


# ============================================================
# 11. LIVE FLIGHT CONTROL
# ============================================================

@st.fragment(run_every=0.5)
def flight_console():

    flight = ss.flight

    duration = flight.duration

    now = time.monotonic()

    playback_speed = ss.get(
        "playback_speed",
        10
    )

    if ss.playing:

        elapsed = (
            now - ss.last_tick
        ) * playback_speed

        advance = int(elapsed)

        if advance >= 1:

            old_cursor = ss.cursor

            ss.cursor = min(

                duration,

                ss.cursor + advance
            )

            ss.last_tick = now

            # Scripted recoverable cooling interruption.

            if (

                ss.mission_name.startswith("FT-03")

                and not ss.failure_triggered

                and old_cursor < 180 <= ss.cursor
            ):

                try:

                    flight.intervene(
                        180,
                        0.0
                    )

                    ss.failure_triggered = True

                    ss.cursor = 180

                    ss.playing = False

                    add_log(

                        180,

                        "Cooling interrupted. "
                        "Inspect system and intervene."
                    )

                except Exception as error:

                    ss.error_message = str(error)

                    ss.playing = False

        if ss.cursor >= duration:

            ss.playing = False

    ss.timeline = int(ss.cursor)

    sample = flight.sample(ss.cursor)

    current = flight.data[
        flight.data.time_s <= ss.cursor
    ]

    state = flight.evaluate(
        ss.cursor
    )

    if ss.error_message:

        st.error(ss.error_message)

    status = "STANDBY"

    if ss.playing:

        status = "TEST IN PROGRESS"

    if not state["feasible"]:

        status = "CONSTRAINT EXCEEDED"

    elif ss.cursor >= duration:

        status = "TEST COMPLETE"

    
    st.html(f"""
    <div class="instrument-panel">
        <div class="instrument-label">
            {CHALLENGES[ss.mission_name]["code"]}
            / {status}
        </div>

        <div class="mission-clock">
            {clock(ss.cursor)}
            <span style="
                color:#858A7E;
                font-size:0.45em;
            ">
                / {clock(duration)}
            </span>
        </div>

        <div class="instrument-label">
            CURRENT PHASE: {sample.phase}
            &nbsp; | &nbsp;
            AMBIENT: {flight.ambient:.0f} °C
        </div>
    </div>
    """)

    c1, c2, c3, c4 = st.columns(
        [1, 1, 1, 2]
    )

    c1.button(

        "PLAY",

        on_click=play,

        use_container_width=True
    )

    c2.button(

        "PAUSE",

        on_click=pause,

        use_container_width=True
    )

    def rewind():

        ss.cursor = 0

        ss.playing = False

    c3.button(

        "REWIND",

        on_click=rewind,

        use_container_width=True
    )

    c4.selectbox(

        "Playback speed",

        [1, 5, 10, 30, 60],

        index=2,

        key="playback_speed",

        format_func=lambda x: f"{x}×"
    )

    st.slider(

        "MISSION TIMELINE / SECONDS",

        0,

        duration,

        key="timeline",

        on_change=seek
    )

    st.html(
        phase_timeline(
            flight,
            ss.cursor
        )
    )

    # Detailed engineering constraint assessment
    violations = []

    checks = [
        (
            "Battery temperature",
            "battery_C",
            flight.battery.temp_limit
        ),
        (
            "ESC temperature",
            "esc_C",
            flight.esc.temp_limit
        ),
        (
            "Motor temperature",
            "motor_C",
            flight.motor.temp_limit
        )
    ]

    for name, column, limit in checks:

        exceeded = current[
            current[column] > limit
        ]

        if not exceeded.empty:

            violations.append({
                "name": name,
                "time": float(
                    exceeded.time_s.iloc[0]
                ),
                "measured": (
                    f"{current[column].max():.2f} °C"
                ),
                "required": f"≤ {limit:.1f} °C"
            })

    reserve_failure = current[
        current.soc < flight.battery.minimum_soc
    ]

    if not reserve_failure.empty:

        violations.append({
            "name": "Insufficient battery reserve",
            "time": float(
                reserve_failure.time_s.iloc[0]
            ),
            "measured": (
                f"{100 * current.soc.min():.2f}%"
            ),
            "required": (
                f"≥ {100 * flight.battery.minimum_soc:.0f}%"
            )
        })

    violations.sort(
        key=lambda item: item["time"]
    )

    if violations:

        first = violations[0]

        st.html(f"""
        <div style="
            border: 2px solid #C34B30;
            border-left: 8px solid #C34B30;
            padding: 20px;
            margin: 15px 0;
            background: #E5D5C8;
        ">
            <div style="
                font-family: monospace;
                font-size: 12px;
                letter-spacing: 2px;
                color: #C34B30;
            ">
                FLIGHT RECORDER / CONSTRAINT VIOLATION
            </div>

            <h2 style="
                color: #C34B30;
                margin: 8px 0;
            ">
                {first["name"]}
            </h2>

            <div style="
                font-family: monospace;
                font-size: 15px;
                color: #242622;
            ">
                FIRST OCCURRENCE:
                T+{clock(first["time"])}
                <br>
                WORST ELAPSED VALUE:
                {first["measured"]}
                <br>
                REQUIREMENT:
                {first["required"]}
            </div>
        </div>
        """)

        for violation in violations:

            st.write(
                f"**{violation['name']}** — "
                f"{violation['measured']} "
                f"(required {violation['required']})"
            )

        recommendations = {
            "Insufficient battery reserve":
                "Reduce mission duration or "
                "investigate lower propulsion demand. "
                "Additional fan cooling cannot resolve "
                "a major battery energy deficit.",

            "ESC temperature":
                "Investigate cooling command, ESC "
                "efficiency, heat sink geometry and "
                "thermal interface resistance.",

            "Motor temperature":
                "Investigate motor efficiency, "
                "local convection and propulsion load. "
                "The ESC cooling fans do not directly "
                "cool the motors in this model.",

            "Battery temperature":
                "Investigate battery resistance, "
                "current demand, ambient temperature "
                "and battery heat rejection."
        }

        st.info(
            "ENGINEERING RECOMMENDATION: "
            + recommendations[first["name"]]
        )

    elif state["minimum_margin_C"] < 5:

        st.warning(
            "THERMAL CAUTION — Less than 5°C "
            "historical thermal margin."
        )

    else:

        st.caption(
            "SYSTEM CHECK / All elapsed thermal "
            "and energy constraints satisfied."
        )


    if sample.soc <= 0:

        st.warning(
            "Battery energy depleted. "
            "Subsequent continued-load predictions "
            "are hypothetical."
        )

    section("01 / live thermal instrumentation")

    cols = st.columns(4)

    for col, name, value, limit in [

        (
            cols[0],
            "Battery",
            sample.battery_C,
            flight.battery.temp_limit
        ),

        (
            cols[1],
            "ESC",
            sample.esc_C,
            flight.esc.temp_limit
        ),

        (
            cols[2],
            "Motor",
            sample.motor_C,
            flight.motor.temp_limit
        )
    ]:

        col.plotly_chart(

            gauge(name, value, limit),

            use_container_width=True,

            key=f"gauge_{name}",

            config={
                "displayModeBar": False
            }
        )
    cols[3].plotly_chart(

        reserve_gauge(
            sample.soc_percent,
            100 * flight.battery.minimum_soc
        ),

        use_container_width=True,

        key="gauge_reserve",

        config={
            "displayModeBar": False
        }
    )
    c1, c2, c3, c4 = st.columns(4)

    c1.metric(

        "Battery reserve",

        f"{sample.soc_percent:.1f}%"
    )

    c2.metric(

        "Heat sink",

        f"{sample.sink_C:.1f} °C"
    )

    c3.metric(

        "Fan command",

        f"{100 * sample.fan_speed:.1f}%"
    )

    c4.metric(

        "Cooling energy",

        f"{sample.cooling_energy_Wh:.5f} Wh"
    )

    section("02 / transient thermal response")

    fig = go.Figure()

    components = [

        ("Battery", "battery_C", BLUE),

        ("ESC", "esc_C", ORANGE),

        ("Motor", "motor_C", OLIVE),

        ("Heat sink", "sink_C", AMBER)
    ]

    for name, column, color in components:

        fig.add_trace(

            go.Scatter(

                x=current.time_s / 60,

                y=current[column],

                name=name,

                mode="lines",

                line=dict(
                    color=color,
                    width=2.5
                )
            )
        )

        if (

            ss.previous_flight is not None

            and name == "ESC"
        ):

            reference = ss.previous_flight

            fig.add_trace(

                go.Scatter(

                    x=reference.time_s / 60,

                    y=reference[column],

                    name="Previous test / ESC",

                    mode="lines",

                    line=dict(

                        color=ORANGE,

                        width=1,

                        dash="dot"
                    ),

                    opacity=0.5
                )
            )

    for event in flight.events:

        if event["time_s"] <= ss.cursor:

            fig.add_vline(

                x=event["time_s"] / 60,

                line_color=INK,

                line_dash="dot",

                opacity=0.6
            )

        for limit_name, limit_value, limit_color in [
        (
            "Battery limit",
            flight.battery.temp_limit,
            BLUE
        ),
        (
            "ESC limit",
            flight.esc.temp_limit,
            ORANGE
        ),
        (
            "Motor limit",
            flight.motor.temp_limit,
            OLIVE
        )
    ]:
            fig.add_hline(
                y=limit_value,
                line_color=limit_color,
                line_dash="dash",
                line_width=1,
                opacity=0.65,
                annotation_text=limit_name,
                annotation_position="top left",
                annotation_font_size=10,
                annotation_font_color=limit_color
        )

    scientific_layout(

        fig,

        "FIG. 01 — COMPONENT TEMPERATURES",

        "TEMPERATURE / °C",

        duration
    )

    st.plotly_chart(

        fig,

        use_container_width=True,

        key="thermal_history"
    )

    left, right = st.columns(2)

    with left:

        fig = go.Figure()

        fig.add_trace(

            go.Scatter(

                x=current.time_s / 60,

                y=current.soc_percent,

                line=dict(

                    color=BLUE,

                    width=2.5
                ),

                name="Battery reserve"
            )
        )

        fig.add_hline(

            y=100 * flight.battery.minimum_soc,

            line_color=ORANGE,

            line_dash="dash"
        )

        scientific_layout(

            fig,

            "FIG. 02 — ENERGY RESERVE",

            "REMAINING ENERGY / %",

            duration
        )

        st.plotly_chart(

            fig,

            use_container_width=True,

            key="reserve_history"
        )

    with right:

        fig = go.Figure()

        fig.add_trace(

            go.Scatter(

                x=current.time_s / 60,

                y=current.fan_speed * 100,

                name="Cooling command",

                line=dict(

                    color=OLIVE,

                    width=2.5
                )
            )
        )

        scientific_layout(

            fig,

            "FIG. 03 — COOLING RESPONSE",

            "FAN COMMAND / %",

            duration
        )

        fig.update_yaxes(
            range=[-5, 105],
            tickvals=[0, 25, 50, 75, 100]
        )

        st.plotly_chart(

            fig,

            use_container_width=True,

            key="cooling_history"
        )

    section("03 / operator intervention")

    st.html("""
    <div class="technical-note">
        <b>OPERATOR INSTRUCTIONS</b><br>
        Select a cooling command and apply it at
        the current mission time. All preceding
        thermal and energy states will be preserved.
    </div>
    """)

    st.slider(

        "Manual fan command (%)",

        0, 100, 50,

        step=5,

        key="manual_fan"
    )

    st.button(

        "APPLY COOLING INTERVENTION",

        on_click=apply_command,

        disabled=ss.cursor >= duration,

        type="primary"
    )

    section("04 / instantaneous system telemetry")

    telemetry = pd.DataFrame({

        "Measurement": [

            "Propulsion command",

            "Battery current",

            "Propulsion electrical power",

            "Shaft power",

            "Battery heat generation",

            "Total ESC heat generation",

            "Total motor heat generation",

            "Cooling electrical power",

            "Heat rejection to environment",

            "Cooling air mass flow / branch"
        ],

        "Value": [

            100 * sample.throttle,

            sample.battery_current_A,

            sample.propulsion_power_W,

            sample.shaft_power_W,

            sample.battery_heat_W,

            flight.system.n_escs
            * sample.esc_heat_W,

            flight.system.n_motors
            * sample.motor_heat_W,

            sample.cooling_power_W,

            sample.ambient_rejection_W,

            sample.air_mass_flow_in_kg_s
        ],

        "Unit": [

            "%", "A", "W", "W", "W",

            "W", "W", "W", "W", "kg/s"
        ]
    })

    st.dataframe(

        telemetry.round(5),

        hide_index=True,

        use_container_width=True
    )


    section("04B / live energy conversion")

    st.html("""
    <div class="technical-note">
        <b>ENERGY ACCOUNTING / FIRST LAW</b><br>
        Trace the conversion of battery chemical
        energy into mechanical work, cooling power
        and irreversible thermal losses.
        The width of each pathway represents
        instantaneous power in watts.
    </div>
    """)

    flow_fig, energy = energy_flow(
        sample,
        flight
    )

    st.plotly_chart(
        flow_fig,
        use_container_width=True,
        key="live_energy_flow",
        config={
            "displayModeBar": False
        }
    )

    c1, c2, c3, c4 = st.columns(4)

    c1.metric(
        "Chemical power",
        f"{energy['chemical']:.1f} W"
    )

    c2.metric(
        "Shaft power",
        f"{energy['shaft']:.1f} W"
    )

    c3.metric(
        "Heat generated",
        f"{energy['generated']:.1f} W"
    )

    c4.metric(
        "Cooling power",
        f"{energy['cooling']:.3f} W"
    )

    st.markdown(
        "#### Transient thermal energy balance"
    )

    thermal_fig = go.Figure()

    thermal_fig.add_trace(

        go.Bar(

            x=[
                energy["generated"],
                energy["rejected"],
                energy["stored"]
            ],

            y=[
                "Heat generated",
                "Heat rejected",
                "Thermal storage rate"
            ],

            orientation="h",

            marker_color=[
                ORANGE,
                BLUE,
                OLIVE
            ],

            text=[
                f"{energy['generated']:.2f} W",
                f"{energy['rejected']:.2f} W",
                f"{energy['stored']:.2f} W"
            ],

            textposition="auto"
        )
    )

    thermal_fig.update_layout(

        paper_bgcolor=PAPER,

        plot_bgcolor=PAPER,

        font=dict(
            family="IBM Plex Mono",
            color=INK,
            size=11
        ),

        height=230,

        margin=dict(
            l=10,
            r=30,
            t=15,
            b=35
        ),

        xaxis=dict(
            title="THERMAL POWER / W",
            gridcolor="#CBC5B6"
        )
    )

    thermal_fig.add_vline(
        x=0,
        line_color=INK
    )

    st.plotly_chart(

        thermal_fig,

        use_container_width=True,

        key="thermal_energy_balance"
    )

    st.latex(
        r"\dot E_{\mathrm{chemical}}"
        r"=\dot W_{\mathrm{shaft}}"
        r"+P_{\mathrm{cooling}}"
        r"+\dot Q_{\mathrm{rejected}}"
        r"+\frac{dU_{\mathrm{thermal}}}{dt}"
    )

    if energy["stored"] > 0.01:

        st.caption(
            "THERMAL STATE / HEATING — "
            "The system is accumulating "
            "internal thermal energy."
        )

    elif energy["stored"] < -0.01:

        st.caption(
            "THERMAL STATE / COOLING — "
            "The system is releasing previously "
            "stored thermal energy."
        )

    else:

        st.caption(
            "THERMAL STATE / APPROXIMATE "
            "INSTANTANEOUS BALANCE."
        )

    st.caption(
        f"Instantaneous First Law accounting "
        f"residual: {energy['residual']:.3e} W"
    )

    st.caption(
        "Cooling electrical consumption is tracked "
        "separately. Subsequent fan energy dissipation "
        "is outside the modeled thermal network."
    )

    st.caption(
        "Flow widths represent calculated power, "
        "not physical wire dimensions or CFD results."
    )


    section("05 / flight test recorder")

    if (

        ss.cursor >= duration

        and not ss.final_recorded
    ):

        add_log(

            duration,

            "Flight complete. "
            + (
                "Nominal constraints satisfied."

                if state["feasible"]

                else "Constraint violation recorded."
            )
        )

        ss.final_recorded = True

    st.dataframe(

        pd.DataFrame(ss.journal),

        hide_index=True,

        use_container_width=True
    )

    if not current.motor_correlation_in_range.eq(
        True
    ).all():

        st.caption(

            "Model applicability warning: "
            "some elapsed operating points exceed "
            "the nominal motor correlation domain."
        )

    if state["completed"]:

        section("06 / post-flight engineering assessment")

        outcome = (

            "TEST COMPLETE"

            if state["feasible"]

            else "TEST FAILED"
        )

        st.markdown(

            f'<div class="stamp">{outcome}</div>',

            unsafe_allow_html=True
        )

        cols = st.columns(3)

        cols[0].metric(

            "Engineering score",

            f"{state['score']}/100"
        )

        cols[1].metric(

            "Minimum thermal margin",

            f"{state['minimum_margin_C']:.2f} °C"
        )

        cols[2].metric(

            "Final reserve",

            f"{state['final_soc_percent']:.2f}%"
        )

        st.caption(

            "Educational scoring: 50 points thermal "
            "margin, 30 points reserve, 20 points "
            "cooling energy. Any constraint violation "
            "results in a score of zero."
        )

        if ss.mission_name.startswith("FT-05"):

            mass = state["total_sink_mass_g"]

            mass_target = 95.04

            if mass <= mass_target and state["feasible"]:

                st.success(
                    "Additional lightweight-design "
                    "objective achieved."
                )

            else:

                st.warning(
                    "Lightweight objective not achieved: "
                    "target ≤ 95.04 g with nominal "
                    "constraints satisfied."
                )

    st.download_button(

        "EXPORT ELAPSED FLIGHT DATA",

        current.to_csv(index=False),

        file_name="aerotherm_flight_test.csv",

        mime="text/csv",

        key="export_flight"
    )



# ============================================================
# 12. APPLICATION NAVIGATION
# ============================================================

if "nav" not in ss:

    ss.nav = GAME_PAGE if OPEN_GAME else "01 / FLIGHT TEST"


def open_game():

    ss.nav = GAME_PAGE


# The game is easy to miss as the last of five small tabs, so every
# other page shows a panel with one button that opens it.
if ss.nav != GAME_PAGE:

    with st.container(key="game_callout"):

        text_col, button_col = st.columns([3, 1], vertical_alignment="center")

        with text_col:

            st.html("""
            <div class="game-callout-text">
                <div class="game-callout-label">05 / FLIGHT GAME</div>
                <div class="game-callout-title">Fly the drone yourself.</div>
                <div class="game-callout-sub">Missions, races and quiz gates
                on this same thermal model, with a see-through drone.</div>
            </div>
            """)

        with button_col:

            st.button(
                "PLAY THE FLIGHT GAME",
                on_click=open_game,
                type="primary",
                use_container_width=True,
                key="play_game"
            )

page = st.radio(

    "Laboratory navigation",

    [

        "01 / FLIGHT TEST",

        "02 / DESIGN TRIALS",

        "03 / RESEARCH ARCHIVE",

        "04 / FIELD MANUAL",

        GAME_PAGE,

        DIVE_PAGE
    ],

    horizontal=True,

    label_visibility="collapsed",

    key="nav"
)

# Keep the address bar in step, so the game page can be bookmarked
if page == GAME_PAGE:

    st.query_params["page"] = "game"

elif "page" in st.query_params:

    del st.query_params["page"]


# ============================================================
# 13. FLIGHT TEST PAGE
# ============================================================

if page == "01 / FLIGHT TEST":

    flight_console()

else:

    ss.playing = False


# ============================================================
# 14. DESIGN TRIALS PAGE
# ============================================================

if page == "02 / DESIGN TRIALS":

    st.header("Design trials")

    st.markdown(
        "Hardware geometry and engineering trade-offs."
    )

    flight = ss.flight

    sink = flight.sink

    st.plotly_chart(

        heatsink_geometry(sink),

        use_container_width=True,

        key="parametric_heatsink",

        config={
            "displaylogo": False
        }
    )

    st.caption(
        "Drag to rotate the geometry. "
        "Scroll to zoom. "
        "Dimensions are generated from the "
        "selected thermal hardware parameters."
    )

    st.caption(
        "The metallic appearance represents "
        "geometry only, not a spatial temperature field."
    )

    geometry_col1, geometry_col2 = st.columns(2)

    geometry_col1.metric(

        "Fin channel spacing",

        f"{sink.fin_spacing * 1000:.2f} mm"
    )

    geometry_col2.metric(

        "Heat transfer surface area",

        f"{sink.surface_area * 10000:.2f} cm²"
    )


    c1, c2, c3 = st.columns(3)

    c1.metric(
        "Fin count",
        sink.n_fins
    )

    c2.metric(
        "Fin height",
        f"{sink.fin_height * 1000:.1f} mm"
    )

    c3.metric(
        "Four-unit mass",
        f"{4 * sink.mass * 1000:.2f} g"
    )

    st.latex(

        r"m=\rho\left("

        r"LWH_b+N_fLt_fH_f"

        r"\right)"
    )

    st.caption(
        "Change the geometry in flight preparation "
        "and initialize a new test to compare designs."
    )

    path = (

        ROOT

        / "results"

        / "optimization"

        / "I5_geometry_all_designs.csv"
    )

    if path.exists():

        designs = pd.read_csv(path)

        valid = designs[
            designs.status == "Simulated"
        ]

        fig = go.Figure()

        fig.add_trace(

            go.Scatter(

                x=valid.total_sink_mass_g,

                y=valid.esc_C,

                mode="markers",

                name="Screened designs",

                marker=dict(

                    color=valid.cooling_Wh,

                    colorscale=[

                        [0, OLIVE],

                        [1, ORANGE]
                    ],

                    size=9,

                    colorbar=dict(
                        title="Cooling Wh"
                    )
                ),

                text=[

                    f"{n} fins / {h} mm"

                    for n, h in zip(

                        valid.n_fins,

                        valid.fin_height_mm
                    )
                ]
            )
        )

        pareto = valid[

            valid.pareto_optimal.astype(str)
            .str.lower() == "true"
        ]

        fig.add_trace(

            go.Scatter(

                x=pareto.total_sink_mass_g,

                y=pareto.esc_C,

                mode="markers",

                name="Pareto candidates",

                marker=dict(

                    symbol="circle-open",

                    size=15,

                    color=INK
                )
            )
        )

        fig.update_layout(

            title="FIG. 04 — MASS / THERMAL TRADE-OFF",

            xaxis_title="TOTAL HEAT SINK MASS / g",

            yaxis_title="PEAK ESC TEMPERATURE / °C",

            paper_bgcolor=PAPER,

            plot_bgcolor=PAPER,

            font=dict(
                color=INK
            ),

            height=500
        )

        st.plotly_chart(
            fig,
            use_container_width=True
        )

    st.markdown(

        """
        <div class="technical-note">

            Geometry screening assumes prescribed airflow.
            The pressure-flow operating point and aircraft
            propulsion-mass feedback are not coupled.
            Results are preliminary design candidates,
            not experimentally validated hardware designs.

        </div>
        """,

        unsafe_allow_html=True
    )


# ============================================================
# 15. RESEARCH ARCHIVE
# ============================================================

if page == "03 / RESEARCH ARCHIVE":

    st.header("Research archive")

    library = {

        "I1 / Cooling strategies": (
            "investigations",
            "I1_cooling_strategy_temperatures.png"
        ),

        "I2 / Ambient temperature": (
            "investigations",
            "I2_thermal_safety_margins.png"
        ),

        "I3 / Propulsion loading": (
            "investigations",
            "I3_load_duration_temperature.png"
        ),

        "I4 / Operating envelope": (
            "investigations",
            "I4_operating_envelope.png"
        ),

        "I5 / Geometry optimization": (
            "optimization",
            "I5_geometry_pareto_front.png"
        ),

        "I6 / Controller optimization": (
            "optimization",
            "I6_optimized_controller_comparison.png"
        ),

        "I7 / Cooling degradation": (
            "investigations",
            "I7_cooling_degradation.png"
        ),

        "I8 / Second Law": (
            "optimization",
            "I8_entropy_generation_breakdown.png"
        ),

        "V9 / Analytical verification": (
            "validation",
            "V9_esc_sink_analytical.png"
        ),

        "V12 / System uncertainty": (
            "validation",
            "V12_system_sensitivity_heatmap.png"
        )
    }

    # The water extension's figures (analysis/aquatic_investigations.py),
    # listed once they have been generated.

    for record, filename in [
        ("AV3 / Water cool-down, analytical", "AV3_water_cooldown_analytical.png"),
        ("AV4 / Water time-step convergence", "AV4_timestep_convergence.png"),
        ("AV5 / Water equal-temperature check", "AV5_equal_temperature.png"),
        ("AV12 / Water model sensitivity", "AV12_sensitivity_tornado.png"),
        ("AV13 / Water correlation validity", "AV13_correlation_validity.png"),
        ("AI4 / Dive operating envelope", "AI4_operating_envelope.png"),
        ("AI8 / Second Law, water vs air", "AI8_entropy_water_vs_air.png"),
        ("AI9 / Air, water, air (RC-8)", "AI9_rc8_air_water_air.png"),
    ]:

        if (ROOT / "results" / "aquatic_investigations" / filename).exists():

            library[record] = ("aquatic_investigations", filename)

    selected = st.selectbox(

        "Select experimental record",

        list(library)
    )

    folder, filename = library[selected]

    image_path = ROOT / "results" / folder / filename

    if image_path.exists():

        st.image(

            str(image_path),

            use_container_width=True
        )

    else:

        st.info(
            "Experimental figure not found."
        )

    st.caption(

        "Figures are generated from the completed "
        "Python investigations."
    )


# ============================================================
# 16. FIELD MANUAL
# ============================================================

if page == "04 / FIELD MANUAL":

    st.header("Field manual")

    st.markdown(
        "### 01 / Transient First Law"
    )

    st.latex(
        r"C_i\frac{dT_i}{dt}"
        r"=\dot Q_{\mathrm{gen},i}"
        r"-\dot Q_{\mathrm{out},i}"
    )

    st.markdown(
        "### 02 / Battery irreversible heating"
    )

    st.latex(
        r"\dot Q_b=I^2R_b"
    )

    st.markdown(
        "### 03 / ESC conversion losses"
    )

    st.latex(
        r"\dot Q_e=P_{\mathrm{branch}}(1-\eta_e)"
    )

    st.markdown(
        "### 04 / Motor conversion losses"
    )

    st.latex(

        r"\dot Q_m=P_{\mathrm{branch}}"

        r"\eta_e(1-\eta_m)"
    )

    st.markdown(
        "### 05 / Steady-flow energy balance"
    )

    st.latex(

        r"\dot Q_{\mathrm{air}}="

        r"\dot m c_p(T_{\mathrm{out}}"

        r"-T_{\mathrm{in}})"
    )

    st.markdown(
        "### 06 / Entropy generation"
    )

    st.latex(

        r"\dot S_{\mathrm{gen}}="

        r"\dot Q\left("

        r"\frac{1}{T_c}-\frac{1}{T_h}"

        r"\right)"
    )

    st.markdown(
        "### 07 / Exergy destruction"
    )

    st.latex(
        r"X_d=T_0S_{\mathrm{gen}}"
    )

    st.markdown(
        "### Model qualifications"
    )

    st.write(
        """
        The application solves a lumped-parameter
        transient thermal model under prescribed
        propulsion conditions.

        Nine original numerical verification tests
        were completed successfully. The motor
        manufacturer comparison retains a
        37.49°C endpoint discrepancy.

        Temperature predictions are not CFD
        fields or experimentally validated
        measurements.

        Battery voltage, material properties,
        installed airflow, and electrical
        efficiencies are simplified.

        Continued operation after battery
        depletion is hypothetical. Propulsion
        loading is not coupled to aircraft
        dynamics.
        """
    )


# ============================================================
# 16A. FIELD MANUAL: THE WATER EXTENSION
# ============================================================

# The assumptions W1-W20 are read from the specification itself
# (docs/aquatic_model.md §9), so the manual and the document cannot
# drift apart; W17 and W18 are given here if the document predates them.

WATER_ASSUMPTIONS_EXTRA = {
    "W17": (
        "Ballast pump: 6 W while it runs [A1, Loon], drawn from the battery "
        "(it raises the current and the pack's I²R).",
        "The pump sits in the flooded tank outside the hull, so its whole "
        "draw is rejected to the sea directly; no node is heated.",
        "Hydraulic work ≤ p·V̇ ≈ 2 W at 10.5 m; 6 W for ~10 s per trim, "
        "60 J against a 130 kJ dive."
    ),
    "W18": (
        "Potting heat capacity: 10 g of epoxy per motor at c_p = 1100 J/(kg K) "
        "(cited 907–1400 [A35 MG Chemicals 832TC, A36 MG Chemicals 8329TCM]) "
        "is part of the motor node.",
        "The layer's own time constant R_seal·C_pot ≈ 1.8 s, far below the "
        "motor's, so it is lumped with the stator.",
        "+11 J/K (+15 %) on the motor node: the refit motor reaches 80 °C at "
        "113 s instead of 98 s at 41.9 °C."
    ),
}

SWIM_ASSUMPTIONS = [
    ("SW1", "The sticks command a velocity through the same first-order autopilot as F6 (τ = 0.6 s)."),
    ("SW2", "Thrust acts only along the rotor axis, either way (fixed-pitch props, reversible 3D-mode ESCs); "
            "to swim the drone pitches the axis toward horizontal, as the Loon Copter does [A1]. Drag is "
            "quadratic in body axes; flat out on its own props it swims at 0.89 m/s (the props' advance ratio "
            "and the 30 A limit, W19), 2.2 m/s through the geared drive (W20)."),
    ("SW3", "Geometry from the gear bottom: buoyancy, added mass and drag grow over the 0.24 m wetted span; "
            "the motors are cut 0.05 m above the water and restart once the props are 0.19 m deep (W8)."),
    ("SW4", "The piston-tank pump moves 20 ml/s (estimate), only with its inlet wet."),
    ("SW5", "The attitude follows the demanded force at most 45 °/s; the props reverse to brake and sink, "
            "not to swim; it eases to level under about 1 N of demand."),
    ("SW6", "Next to the surface it stays level and dives before it pitches over, so no prop tilts into "
            "the ventilation zone."),
    ("SW7", "The hydrostatic moment (top-heavy by about 2 cm) is held by differential thrust taken off "
            "the 30 A limit."),
]


def water_assumptions():

    """W1-W20 as (id, assumption, justification, effect) rows."""

    rows = {}
    path = ROOT / "docs" / "aquatic_model.md"

    if path.exists():

        for line in path.read_text(encoding="utf-8").splitlines():

            match = re.match(r"\|\s*\*\*(W\d+)\*\*\s*\|(.*)\|\s*$", line)

            if match:

                cells = [re.sub(r"\*\*|`", "", c).strip() for c in match.group(2).split("|")]

                if len(cells) >= 3:

                    rows[match.group(1)] = cells[:3]

    for key, cells in WATER_ASSUMPTIONS_EXTRA.items():

        rows.setdefault(key, list(cells))

    ordered = sorted(rows, key=lambda k: int(k[1:]))

    return pd.DataFrame(
        [[k] + rows[k] for k in ordered],
        columns=["#", "Assumption", "Justification", "Expected error / effect"]
    )


@st.cache_data(show_spinner=False)
def water_reference_cases():

    """RC-1 ... RC-10 (docs/aquatic_model.md §10.1), computed live."""

    w = aq.seawater(33.0, 40.0)
    system = aq.dubai_system()
    thr = aq.hover_throttle(aq.refit_mass(aq.REFIT))
    n_air = 4825.0
    rpm_w = n_air * math.sqrt(SYSTEM.air_density / w["rho"])
    hold = aq.steady_water(aq.WaterInput(4.43))
    steady = {v: aq.steady_water(aq.swim(v)) for v in (0.5, 0.8)}
    sprint = aq.steady_water(aq.WaterInput(aq.max_water_thrust()))

    cool = aq.simulate_hybrid([("water", 140.0, aq.WaterInput(0.0))], initial=[33.0, 85.0, 80.0, 81.0],
                              output_step=0.1)
    to45 = float(cool.time_s[cool.motor_C <= 45].iloc[0])
    esc45 = float(cool.time_s[cool.esc_C <= 45].iloc[0])

    air = aq.simulate_hybrid([("air", 420.0, round(thr, 4))], system=system)
    esc85 = aq.first_crossing(air, "esc_C", 85.0)
    motor80 = aq.first_crossing(air, "motor_C", 80.0)

    cycle = [("Air 1", "air", 150.0, thr), ("Swim", "water", 120.0, aq.swim(0.5)), ("Air 2", "air", 150.0, thr)]
    wet = aq.simulate_hybrid(cycle, system=system)
    dry = aq.simulate_hybrid(cycle, refit=replace(aq.REFIT, film_thickness=0.0), system=system)
    after_dry = aq.first_crossing(dry, "motor_C", 80.0, after=270.0)
    after_dry = None if after_dry is None else after_dry - 270.0
    motor_420 = float(wet.motor_C.iloc[-1])

    wb = aq.wet_bulb(aq.DUBAI, system)
    wb_cave = aq.wet_bulb(aq.DUBAI, aq.dubai_system(33.0), rh=1.0)
    g = aq.entry_impact(2.0, 0.2, aq.refit_mass(aq.REFIT))[1]
    sigma = aq.cavitation_number(164.0, 0.2)

    def t(x):

        return "never" if x is None else f"{x:.0f} s"

    rows = [
        ("RC-1", "Seawater at 33 °C, 40 g/kg [A8]",
         f"ρ {w['rho']:.2f} kg/m³, c_p {w['cp']:.0f} J/(kg K), k {w['k']:.4f} W/(m K), "
         f"μ {w['mu'] * 1e4:.3f}×10⁻⁴ Pa s, Pr {w['Pr']:.2f}"),
        ("RC-2", "Same thrust in water as in air",
         f"{n_air:.0f} rpm in air → {rpm_w:.1f} rpm in water; power ×1/{math.sqrt(w['rho'] / SYSTEM.air_density):.1f}; "
         f"current {aq.PROP['current_per_thrust']:.3f} A/N in both"),
        ("RC-3", "Hold depth on thrust alone, no hull (4.43 N/motor)",
         f"{hold['op']['rpm']:.0f} rpm, {hold['op']['phase_current_A']:.2f} A, all four {hold['total_power_W']:.1f} W "
         f"(motor steady at {hold['motor_C']:.1f} °C)"),
        ("RC-4", "Steady motor / ESC in 33 °C water, filled potting",
         f"0.5 m/s {steady[0.5]['motor_C']:.1f} / {steady[0.5]['esc_C']:.1f} °C; "
         f"0.8 m/s {steady[0.8]['motor_C']:.1f} / {steady[0.8]['esc_C']:.1f} °C; "
         f"30 A {sprint['motor_C']:.1f} / {sprint['esc_C']:.1f} °C"),
        ("RC-5", "Cool-down in the sea, props stopped",
         f"motor 80 → 45 °C in {to45:.1f} s; ESC 85 → 45 °C in {esc45:.1f} s"),
        ("RC-6", "Refit in 41.9 °C air at hover, fans removed",
         f"ESC reaches 85 °C at {t(esc85)}"),
        ("RC-7", "Refit motor time to 80 °C in 41.9 °C air (potting R and C)",
         f"{t(motor80)}"),
        ("RC-8", "150 s air → 120 s swim at 0.5 m/s → 150 s air",
         f"second leg: motor at 80 °C {t(after_dry)} after the exit without the film; "
         f"with the film {motor_420:.1f} °C at 420 s"),
        ("RC-9", "Wet-bulb of the evaporating film",
         f"{wb:.2f} °C in 41.9 °C air (dew point 27.2 °C); {wb_cave:.2f} °C in the cave's saturated "
         f"33 °C pocket (= dry-bulb: no evaporation)"),
        ("RC-10", "Entry at 2 m/s; tip cavitation at 164 rpm",
         f"{g:.1f} g flat-entry slam (order of magnitude); σ_tip = {sigma:.1f}"),
    ]

    return pd.DataFrame(rows, columns=["Case", "What", "Computed now (aquatic.py)"])


if page == "04 / FIELD MANUAL":

    st.markdown("---")

    st.header("Field manual / water")

    st.write(
        "The air → water → air extension of the model "
        "(aerotherm_model/aquatic.py; specification "
        "docs/aquatic_model.md). Reference conditions: the level's "
        "reference warm sea, Persian Gulf summer values (33 °C, "
        "40 g/kg; air 41.9 °C, dew point 27.2 °C)."
    )

    st.markdown(
        "### 08 / Seawater properties"
    )

    st.latex(
        r"\rho_{sw}(t,S),\;c_p(t,S),\;k(t,S),\;\mu(t,S)"
        r"\quad\text{Sharqawy, Lienhard and Zubair (2010)}"
    )

    st.caption(
        "Eq. 8, 9, 13, 22–23 at S = 40 g/kg; β is the numerical derivative "
        "of ρ; p_sat from the full ASHRAE coefficients (Sharqawy's printed "
        "a₃ is a transposition, +5 % at 25 °C)."
    )

    st.markdown(
        "### 09 / Thrust similarity"
    )

    st.latex(
        r"T=C_T\,\rho\,n^2D^4,\quad "
        r"P=C_P\,\rho\,n^3D^5"
        r"\;\Rightarrow\;"
        r"\frac{n_w}{n_a}=\sqrt{\frac{\rho_a}{\rho_w}}=\frac{1}{29.4},\quad "
        r"Q=\frac{C_Q}{k_{CT}C_T}D\,T"
    )

    st.caption(
        "The same thrust needs the same torque, so the same current and "
        "copper heat, at 1/29 of the rpm and of the shaft power."
    )

    st.markdown(
        "### 10 / Circuit losses and continuity calibration"
    )

    st.latex(
        r"I_m=\frac{Q}{K_t}+I_0,\quad "
        r"\dot Q_m=k_{cal}\left[I_m^2R(T_m)+I_0\,\omega K_t\right],\quad "
        r"\dot Q_e=R_{esc}I_m^2"
    )

    st.caption(
        f"k_cal = {aq.CAL['k_cal']:.3f} and R_esc = {1000 * aq.CAL['R_esc']:.1f} mΩ make "
        "these equal her η_m and η_e losses at her hover point (W5); "
        "R(T) = R_25 [1 + 0.00393 (T − 25)]."
    )

    st.markdown(
        "### 11 / Convection in water"
    )

    st.latex(
        r"h_m=\max\left(h_{\mathrm{Becker}},\,h_{\mathrm{Churchill\text{-}Bernstein}},"
        r"\,h_{\mathrm{Churchill\text{-}Chu}}\right),\quad "
        r"Nu_{\mathrm{Becker}}=0.11\,Re_\omega^{0.68}Pr^{0.4}"
    )

    st.latex(
        r"Nu_{CB}=0.3+\frac{0.62Re^{1/2}Pr^{1/3}}{[1+(0.4/Pr)^{2/3}]^{1/4}}"
        r"\left[1+\left(\frac{Re}{282000}\right)^{5/8}\right]^{4/5},\quad "
        r"Nu_s=\left[\frac{576}{(Ra_s s/L)^2}+\frac{2.873}{(Ra_s s/L)^{1/2}}\right]^{-1/2}"
    )

    st.caption(
        "Motor can: rotation in water (Becker), crossflow at the induced "
        "velocity (Churchill–Bernstein) or natural convection "
        "(Churchill–Chu), whichever is largest (W6). Heat-sink fins: "
        "Bar-Cohen–Rohsenow channels, or a laminar flat plate at the swim speed."
    )

    st.markdown(
        "### 12 / Series potting resistance"
    )

    st.latex(
        r"R_{seal}=\frac{t}{k_{pot}A_{stator}},\quad "
        r"G_m=\left(R_{seal}+\frac{1}{hA}\right)^{-1},\quad "
        r"C_m=m_mc_m+m_{pot}c_{pot}"
    )

    st.caption(
        f"Filled epoxy: R_seal = {aq.seal_resistance(aq.REFIT):.3f} K/W; unfilled: "
        f"{aq.seal_resistance(aq.REFIT_UNFILLED):.3f} K/W (W12). The potting's heat "
        f"capacity, {aq.potting_capacitance(aq.REFIT):.0f} J/K a motor, is part of the motor node (W18)."
    )

    st.markdown(
        "### 13 / Evaporation and wet-bulb"
    )

    st.latex(
        r"h_m=\frac{h}{\rho c_p Le^{2/3}},\quad "
        r"\dot m''=h_m\left[\frac{0.98\,p_{sat}(T_s)}{R_vT_s}-\frac{p_{v,\infty}}{R_vT_\infty}\right],\quad "
        r"h(T_\infty-T_{wb})=h_{fg}\,\dot m''(T_{wb})"
    )

    st.caption(
        f"Chilton–Colburn analogy, Le = {aq.lewis_number():.2f}. Wet-bulb "
        f"{aq.wet_bulb(aq.DUBAI, aq.dubai_system()):.1f} °C in the level's air. "
        "In a cave's air pocket at the sea temperature and RH 100 % there "
        "is no evaporation: the wet-bulb equals the dry-bulb (W3)."
    )

    st.markdown(
        "### 14 / Archimedes and ballast"
    )

    st.latex(
        r"F_{net}=(\rho_wV_{disp}-m)g,\quad "
        r"V_{disp}=V_{solids}+V_{hull}+V_{pod}-(f-\tfrac12)V_{tank}"
    )

    st.caption(
        f"Neutral at half tank with the pod "
        f"({aq.net_buoyancy(aq.REFIT):+.3f} N); the 400 ml tank trims "
        f"±{abs(aq.net_buoyancy(aq.REFIT, 0.0) - aq.net_buoyancy(aq.REFIT)):.2f} N; "
        f"without the pod the drone is {-aq.net_buoyancy(replace(aq.REFIT, pod=False)) / 9.81:.2f} kg heavy."
    )

    st.markdown(
        "### Water assumptions W1–W20"
    )

    st.table(
        water_assumptions().set_index("#").rename_axis(None)
    )

    st.markdown(
        "### Game swim assumptions SW1–SW7"
    )

    st.table(
        pd.DataFrame(SWIM_ASSUMPTIONS, columns=["#", "Assumption"]).set_index("#").rename_axis(None)
    )

    st.markdown(
        "### Reference cases RC-1–RC-10"
    )

    st.table(
        water_reference_cases().set_index("Case").rename_axis(None)
    )

    st.caption(
        "Each case is a test in tests/test_aquatic.py; the hand "
        "arithmetic is in results/aquatic_reference_cases/reference_cases.txt."
    )


# ============================================================
# 16B. FLIGHT GAME PAGE
# ============================================================

# The game is a self-contained HTML file built from game/src
# (npm run build). It runs the same thermal model as model.py,
# ported to JavaScript and checked against it by game/test.

GAME_FILE = Path(__file__).parent / "game" / "dist" / "aerotherm-game.html"
GAME_DIR = GAME_FILE.parent


# ------------------------------------------------------------
# CLASS LEADERBOARD
# ------------------------------------------------------------
# The game runs as a Streamlit custom component: Streamlit serves
# game/dist (its index.html opens aerotherm-game.html in the same
# frame), and the game and this page talk through postMessage. When
# a player saves a score, the game sends it here; it is checked and
# kept in game_scores.json next to this file, and every open copy of
# the game gets the shared boards back. The game falls back to its
# own per-browser boards when it isn't embedded this way.
#
# On Streamlit Community Cloud files written by the app are not kept:
# the class board starts empty again whenever the app restarts or is
# redeployed. A Google Sheet or a small hosted database would keep it.

SCORES_FILE = Path(
    os.environ.get("AEROTHERM_SCORES_FILE") or ROOT / "game_scores.json"
)

# Missions with a leaderboard, in the game's order
# (game/src/sim/missions.js; a browser test checks they match).
GAME_MISSIONS = {
    "first-delivery": "First Delivery",
    "cool-budget": "Cool on a Budget",
    "dinner-rush": "Dinner Rush",
    "street-race": "Street Race",
    "fan-failure": "Fan Failure",
    "deep-dive": "Atlantis Rescue",
}

GAME_STRATEGIES = {"Passive", "Optimized", "Continuous", "Adaptive", "Manual"}

# The water level's refit kits (game/src/physics/aquatic.js REFITS; the
# game saves the kit with an Atlantis Rescue score, screens.js)
GAME_KITS = {
    "filled": "Filled potting",
    "unfilled": "Unfilled potting",
    "fans": "IP68 fans",
    "aluminium": "Aluminium hull",
}

GAME_KEY = "flight_game"
SCORES_KEPT = 25      # per mission, in the file
SCORES_SENT = 8       # per mission, to the game (its board length)
SCORES_SHOWN = 5      # per mission, in the table on this page
SUBMIT_LIMIT = 10     # scores per minute from one browser tab
BOARD_REFRESH_S = 15  # how often an open game page picks up new scores


@st.cache_resource
def scores_lock():

    # One lock shared by every session (sessions are threads of one
    # server process), held for each read and read-modify-write.
    return threading.Lock()


def clean_text(value, limit):

    # Printable text only: control, format (e.g. right-to-left
    # override), private-use and unassigned characters are dropped.
    if not isinstance(value, str):

        return ""

    kept = "".join(
        " " if unicodedata.category(ch).startswith("C") else ch
        for ch in value
    )

    return " ".join(kept.split())[:limit].strip()


def finite(value, low, high):

    if isinstance(value, bool) or not isinstance(value, (int, float)):

        return None

    if not math.isfinite(value) or not low <= value <= high:

        return None

    return value


def clean_entry(raw, new=False):

    """One leaderboard row, or None if it isn't a plausible score."""

    if not isinstance(raw, dict):

        return None

    total = finite(raw.get("total"), 0, 100_000)
    seconds = finite(raw.get("time"), 0, 7_200)
    stars = finite(raw.get("stars", 0), 0, 5)
    grade = raw.get("grade")

    if grade is not None:

        grade = finite(grade, 0, 100)

        if grade is None:

            return None

    if total is None or not seconds or stars is None:

        return None

    strategy = raw.get("strategy")

    if strategy not in GAME_STRATEGIES:

        strategy = "Other"

    # The game marks your own row by name, score and date; a new
    # score keeps the game's (UTC) date if it is within a day.
    today = datetime.now(timezone.utc).date()

    try:

        day = datetime.strptime(str(raw.get("date")), "%Y-%m-%d").date()

    except ValueError:

        day = None

    if day is None or (new and abs((day - today).days) > 1):

        day = today

    row = {
        "name": clean_text(raw.get("name"), 14) or "Pilot",
        "total": int(round(total)),
        "time": round(float(seconds), 2),
        "stars": int(stars),
        "strategy": strategy,
        "grade": None if grade is None else int(round(grade)),
        "date": day.isoformat(),
    }

    # Optional: the refit kit of a water-level score (anything else is dropped)
    if raw.get("kit") in GAME_KITS:

        row["kit"] = raw["kit"]

    return row


def rank(entry):

    return (-entry["total"], entry["time"])


def load_boards():

    """{mission id: [row, ...]} best first. Hold scores_lock()."""

    try:

        raw = SCORES_FILE.read_text(encoding="utf-8")

    except FileNotFoundError:

        return {}

    try:

        boards = json.loads(raw)["boards"]

        if not isinstance(boards, dict):

            raise TypeError("boards is not an object")

    except (ValueError, KeyError, TypeError):

        # Keep a damaged file for inspection rather than overwrite it.
        stamp = time.strftime("%Y%m%d-%H%M%S")
        SCORES_FILE.replace(
            SCORES_FILE.with_name(f"{SCORES_FILE.stem}.damaged-{stamp}.json")
        )

        return {}

    clean = {}

    for mission_id, rows in boards.items():

        if mission_id in GAME_MISSIONS and isinstance(rows, list):

            rows = [r for r in map(clean_entry, rows) if r]
            clean[mission_id] = sorted(rows, key=rank)[:SCORES_KEPT]

    return clean


def save_boards(boards):

    """Atomic write: a temporary file in the same folder, then rename,
    so a reader never sees half a file. Hold scores_lock()."""

    SCORES_FILE.parent.mkdir(parents=True, exist_ok=True)

    handle, tmp = tempfile.mkstemp(
        prefix=f".{SCORES_FILE.name}.", suffix=".tmp", dir=SCORES_FILE.parent
    )

    try:

        with os.fdopen(handle, "w", encoding="utf-8", newline="\n") as f:

            json.dump(
                {"version": 1, "boards": boards}, f,
                ensure_ascii=False, indent=1
            )
            f.flush()
            os.fsync(f.fileno())

        os.replace(tmp, SCORES_FILE)

    except BaseException:

        try:

            os.unlink(tmp)

        except OSError:

            pass

        raise


def class_boards():

    try:

        with scores_lock():

            return load_boards()

    except OSError:

        return {}


def take_scores(value):

    """Store the scores the game sent ({submissions: [{nonce,
    missionId, entry}]}). The game sends a score again until it sees
    its nonce in `results`, so each nonce is handled once per tab."""

    done = st.session_state.setdefault("class_board_done", {})
    times = st.session_state.setdefault("class_board_times", [])

    if not isinstance(value, dict) or not isinstance(value.get("submissions"), list):

        return

    fresh = []

    for sub in value["submissions"][:20]:

        if not isinstance(sub, dict):

            continue

        nonce = sub.get("nonce")

        if not isinstance(nonce, str) or not re.fullmatch(r"[A-Za-z0-9-]{8,64}", nonce):

            continue

        if nonce in done or any(nonce == n for n, _, _ in fresh):

            continue

        mission_id = sub.get("missionId")
        entry = clean_entry(sub.get("entry"), new=True) if mission_id in GAME_MISSIONS else None

        now = time.time()
        times[:] = [t for t in times if now - t < 60]

        if entry is None or len(times) >= SUBMIT_LIMIT:

            done[nonce] = "rejected"

            continue

        times.append(now)
        fresh.append((nonce, mission_id, entry))

    if fresh:

        try:

            with scores_lock():

                boards = load_boards()

                for _, mission_id, entry in fresh:

                    rows = boards.get(mission_id, []) + [entry]
                    boards[mission_id] = sorted(rows, key=rank)[:SCORES_KEPT]

                save_boards(boards)

            status = "ok"

        except OSError:

            status = "error"

        for nonce, _, _ in fresh:

            done[nonce] = status

    while len(done) > 50:

        done.pop(next(iter(done)))


def class_board_table(boards):

    rows = []

    for mission_id, title in GAME_MISSIONS.items():

        for place, e in enumerate(boards.get(mission_id, [])[:SCORES_SHOWN], 1):

            seconds = int(e["time"])

            rows.append({
                "Mission": title,
                "#": place,
                "Pilot": e["name"],
                "Score": e["total"],
                "Time": f"{seconds // 60}:{seconds % 60:02d}",
                "Eng. score": e["grade"],
                "Cooling": e["strategy"],
                "Kit": GAME_KITS.get(e.get("kit"), "") if mission_id == "deep-dive" else "",
                "Date": e["date"],
            })

    return pd.DataFrame(rows)


# Reruns of this part alone (a saved score, or the timer) leave the
# rest of the page, and the game's frame, as they are.
fragment = getattr(st, "fragment", None) or (lambda **_: lambda f: f)


@fragment(run_every=BOARD_REFRESH_S)
def flight_game_with_class_board():

    import streamlit.components.v1 as components

    game = components.declare_component("flight_game", path=str(GAME_DIR))

    # The game's last message is in session state before the call,
    # so the boards sent with this run already include it.
    take_scores(st.session_state.get(GAME_KEY))

    boards = class_boards()

    game(
        boards={m: rows[:SCORES_SENT] for m, rows in boards.items()},
        results=dict(st.session_state.get("class_board_done", {})),
        height=820,
        key=GAME_KEY,
        default=None,
    )

    st.subheader("Class leaderboard")

    table = class_board_table(boards)

    if table.empty:

        st.caption(
            "No class scores yet. Finish a mission in the game and "
            "save your score to start the board."
        )

    else:

        st.caption(
            f"Top {SCORES_SHOWN} saved scores for each mission, from "
            "everyone playing on this site."
        )

        st.dataframe(table, hide_index=True)


if page == GAME_PAGE:

    # The Flight Test controls in the sidebar don't affect the game and
    # cover it on narrow screens.
    st.html("""
    <style>
    section[data-testid="stSidebar"],
    div[data-testid="stSidebarCollapsedControl"],
    button[data-testid="stExpandSidebarButton"] { display: none; }
    </style>
    """)

    st.header("Flight game")

    st.markdown(
        "Four sections: **Learn** (Flight School lessons with live "
        "figures), **Build** (assemble the drone in the Hangar), "
        "**Test** (fly and change the air, payload and fans live, try "
        "a different heat sink and thermal pad in the Design Lab, then "
        "compare runs) and **Challenge** (races, a heavy lift, food "
        "deliveries, quiz gates and a fan failure on three maps, with "
        "badges and a leaderboard). Click inside the game before using "
        "the keyboard. Press **F** for full screen. After each flight "
        "you can download its data as a CSV file. On an older computer, "
        "set Graphics to Low in the game menu."
    )

    if not GAME_FILE.exists():

        st.error(
            "The game file is missing. Build it with "
            "`npm install` and `npm run build` in the game folder."
        )

    elif (GAME_DIR / "index.html").exists():

        # Custom component: a same-origin iframe like st.iframe
        # (keys, saved progress, downloads and full screen work) that
        # can also send scores to the class leaderboard.
        flight_game_with_class_board()

    elif hasattr(st, "iframe"):

        # Same-origin iframe: keyboard input and saved scores work.
        st.iframe(
            GAME_FILE,
            height=820,
            alt="AeroTherm flight game"
        )

    else:

        # Older Streamlit: sandboxed iframe, scores are not saved.
        import streamlit.components.v1 as components

        components.html(
            GAME_FILE.read_text(encoding="utf-8"),
            height=820
        )

    st.caption(
        "Physics: Victoria's lumped thermal model (battery, ESC, "
        "motor, heat sink) with manufacturer data, plus a flight "
        "model using rotor momentum theory. Temperatures match "
        "model.py to within 0.0001 °C, and the engineering score "
        "matches this site's Flight Test page, in the automated tests."
    )


# ============================================================
# 16C. DIVE TEST PAGE
# ============================================================

# The water extension (aerotherm_model/aquatic.py, specified in
# docs/aquatic_model.md): the refitted drone flies out in the level's
# warm air, dives, swims and flies home wet. The air legs run her
# model.rates unchanged (W1); the water legs add seawater convection,
# the potted motors and the hull. The game's water level runs the same
# model, ported to JavaScript (game/src/physics/aquatic.js) and held to
# it by game/test/aquatic.test.js and diveParity.test.js.

DIVE_KITS = {
    "R1a / Filled potting": aq.REFIT,
    "R1b / Unfilled potting": aq.REFIT_UNFILLED,
    "R3b / Aluminium hull": aq.REFIT_ALUMINIUM,
    "R2b / IP68 fans kept": aq.REFIT_FANS,
}

# SW4: the piston-tank pump moves 20 ml/s (game/src/physics/swim.js)
DIVE_PUMP_RATE = 2.0e-5
DIVE_STEP = 0.1
DIVE_DEPTH = 3.0


def dive_trim_fill(refit, pod, sea):

    """Tank fill (0 blown .. 1 full) that makes the drone neutral, as
    near as the 400 ml tank allows (§5.2)."""

    rho = aq.seawater(sea.sea_temp, sea.salinity)["rho"]
    net = aq.net_buoyancy(replace(refit, pod=pod), 0.5, sea)
    fill = 0.5 + net / (refit.tank_volume * rho * 9.81)

    return float(np.clip(fill, 0.0, 1.0))


def dive_schedule(kit, sea_temp, air1, swim_v, swim_t, air2, pocket, events):

    """
    The dive plan as segments of primitives (hashable, for the cache).

    Air 1 at the hover throttle of the kit's mass, then the dive: the
    pump floods the tank to trim neutral (SW4, W17), the drone swims at
    the chosen speed (thrust = drag, plus whatever the tank cannot trim,
    along the rotor axis, SW2), optionally surfaces for 30 s in the
    cave's air pocket (sea temperature, RH 100 %, W3), and breaches
    into Air 2. Interventions move the dive and the breach, or drop the
    2 kg pod (the pump then blows the tank and the thrust makes up the
    rest, §11.2). The mission length stays air1 + swim_t + air2.
    """

    refit = DIVE_KITS[kit]
    sea = replace(aq.DUBAI, sea_temp=float(sea_temp))
    total = air1 + swim_t + air2
    dive_at = events.get("dive", air1)
    breach_at = events.get("breach", dive_at + swim_t)
    drop_at = events.get("drop", math.inf)
    breach_at = min(max(breach_at, dive_at + DIVE_STEP), total - DIVE_STEP)

    mid = 0.5 * (dive_at + breach_at)
    pocket_on = pocket and breach_at - dive_at > 60

    def medium(t):

        if t < dive_at or t >= breach_at:

            return "air"

        if pocket_on and mid - 15 <= t < mid + 15:

            return "surface"

        return "water"

    n = int(round(total / DIVE_STEP))
    trim = dive_trim_fill(refit, True, sea)
    move = DIVE_PUMP_RATE * DIVE_STEP / refit.tank_volume
    fill = 0.0
    steps = []

    for k in range(n):

        t = k * DIVE_STEP
        m = medium(t + 0.5 * DIVE_STEP)
        pod = t + 1e-9 < drop_at
        pump = 0.0

        if m != "air":

            target = trim if pod else 0.0

            if abs(target - fill) > 1e-9:

                f0 = fill
                fill = target if abs(target - fill) <= move else fill + math.copysign(move, target - fill)
                pump = abs(fill - f0) / move

        steps.append((m, pod, round(pump, 6), fill))

    segments = []
    start = 0

    for k in range(1, n + 1):

        if k < n and steps[k][:3] == steps[start][:3]:

            continue

        m, pod, pump, _ = steps[start]
        fills = [s[3] for s in steps[start:k]]
        mean_fill = float(np.mean(fills))
        duration = round((k - start) * DIVE_STEP, 6)
        t0 = start * DIVE_STEP

        if m == "air":

            phase = "Air 1" if t0 < dive_at else "Air 2"
            throttle = aq.hover_throttle(aq.refit_mass(replace(refit, pod=pod)))
            spec = ("air", float(throttle))

        elif m == "water":

            phase = "Swim"
            drag = aq.drag_force(swim_v, sea) / 4
            heavy = abs(aq.net_buoyancy(replace(refit, pod=pod), mean_fill, sea)) / 4
            spec = ("water", float(math.hypot(drag, heavy)), float(swim_v), DIVE_DEPTH, pump)

        else:

            phase = "Cave pocket"
            spec = ("surface", pump)

        segments.append((phase, m, duration, spec))
        start = k

    return dict(segments=tuple(segments), total=total, dive_at=dive_at, breach_at=breach_at,
                drop_at=drop_at, pocket=pocket_on)


def dive_input(spec, sea):

    if spec[0] == "air":

        return spec[1]

    if spec[0] == "water":

        return aq.WaterInput(thrust=spec[1], speed=spec[2], depth=spec[3], pump=spec[4])

    return aq.SurfaceInput(pump=spec[1], **aq.cave_air(sea))


@st.cache_data(show_spinner=False, max_entries=64)
def run_dive(kit, sea_temp, segments):

    """aquatic.simulate_hybrid over the plan, logged every second."""

    refit = DIVE_KITS[kit]
    sea = replace(aq.DUBAI, sea_temp=float(sea_temp))
    control = CoolingControl() if refit.fans else aq.PASSIVE

    return aq.simulate_hybrid(
        [(phase, medium, duration, dive_input(spec, sea)) for phase, medium, duration, spec in segments],
        refit=refit,
        sea=sea,
        control=control,
        system=aq.dubai_system(),
        output_step=1.0
    )


DIVE_DEFAULTS = dict(kit="R1a / Filled potting", sea_temp=33.0, air1=60, swim_v=0.5, swim_t=120, air2=150,
                     pocket=False)


def dive_log(t, message):

    ss.dive_journal.append({

        "Time": clock(t),

        "Event": message
    })


def dive_intervene(kind):

    t = float(ss.dive_cursor)
    plan = ss.dive_plan

    if kind == "dive" and 0 < t < plan["dive_at"]:

        ss.dive_events["dive"] = t
        ss.dive_events.pop("breach", None)
        dive_log(t, "Dive now: motors cut over the water, the pump floods the tank.")

    elif kind == "breach" and plan["dive_at"] < t < plan["breach_at"]:

        ss.dive_events["breach"] = t
        dive_log(t, "Breach: climb held, the props reach the ventilation zone (W8).")

    elif kind == "drop" and "drop" not in ss.dive_events and t < plan["total"]:

        ss.dive_events["drop"] = t
        dive_log(t, "Rescue pod dropped: 2.0 kg and 2.37 L off the drone (§5.2).")


def dive_reset():

    # the timeline opens three quarters of the way through the swim
    cfg = ss.get("dive_cfg", DIVE_DEFAULTS)
    ss.dive_events = {}
    ss.dive_journal = []
    ss.dive_cursor = int(cfg["air1"] + 0.75 * cfg["swim_t"])
    dive_log(0, "Dive plan loaded.")


if page == DIVE_PAGE:

    if "dive_cfg" not in ss:

        ss.dive_cfg = dict(DIVE_DEFAULTS)
        dive_reset()

    if "dive_cursor" not in ss:

        ss.dive_cursor = 0

    st.header("Dive test")

    st.html("""
    <div class="technical-note">
        <b>AIR / WATER / AIR</b><br>
        The refitted drone (potted motors, sealed hull, ballast tank)
        hovers in the level's warm air, dives, swims and flies out wet.
        Conditions are the level's reference warm sea: Persian Gulf
        summer values (33 °C, 40 g/kg; air 41.9 °C, dew point 27.2 °C).
        The air legs run the validated model unchanged; under water the
        motors are driven by thrust and cooled through their potting.
    </div>
    """)

    with st.form("dive_setup"):

        c1, c2, c3 = st.columns(3)

        kit = c1.selectbox(
            "Refit kit",
            list(DIVE_KITS),
            index=list(DIVE_KITS).index(ss.dive_cfg["kit"]),
            key="dive_kit"
        )

        sea_temp = c1.slider(
            "Sea temperature (°C)",
            21.0, 36.0,
            float(ss.dive_cfg["sea_temp"]),
            step=0.5,
            key="dive_sea"
        )

        air1 = c2.slider(
            "Air time before the dive (s)",
            10, 150,
            int(ss.dive_cfg["air1"]),
            step=5,
            key="dive_air1"
        )

        air2 = c2.slider(
            "Air time after the breach (s)",
            30, 300,
            int(ss.dive_cfg["air2"]),
            step=10,
            key="dive_air2"
        )

        swim_v = c3.slider(
            "Swim speed (m/s)",
            0.0, 0.9,          # her props direct reach 0.97 m/s at most (W19)
            float(ss.dive_cfg["swim_v"]),
            step=0.05,
            key="dive_swim_v"
        )

        swim_t = c3.slider(
            "Swim time (s)",
            30, 300,
            int(ss.dive_cfg["swim_t"]),
            step=10,
            key="dive_swim_t"
        )

        pocket = st.checkbox(
            "Surface for 30 s in the cave's air pocket "
            "(sea temperature, RH 100 %)",
            value=bool(ss.dive_cfg["pocket"]),
            key="dive_pocket"
        )

        if st.form_submit_button("LOAD DIVE PLAN", type="primary"):

            ss.dive_cfg = dict(kit=kit, sea_temp=sea_temp, air1=air1, swim_v=swim_v, swim_t=swim_t,
                               air2=air2, pocket=pocket)
            dive_reset()

    cfg = ss.dive_cfg
    refit = DIVE_KITS[cfg["kit"]]
    sea = replace(aq.DUBAI, sea_temp=float(cfg["sea_temp"]))
    system = aq.dubai_system()

    try:

        plan = dive_schedule(cfg["kit"], cfg["sea_temp"], cfg["air1"], cfg["swim_v"], cfg["swim_t"],
                             cfg["air2"], cfg["pocket"], dict(ss.dive_events))
        dive = run_dive(cfg["kit"], cfg["sea_temp"], plan["segments"])

    except (ValueError, RuntimeError) as error:

        st.error(f"Configuration cannot be simulated: {error}")
        st.stop()

    ss.dive_plan = plan
    total = int(round(plan["total"]))

    if ss.dive_cursor > total:

        ss.dive_cursor = total

    cursor = int(ss.dive_cursor)
    sample = dive[dive.time_s <= cursor + 1e-9].iloc[-1]
    current = dive[dive.time_s <= cursor + 1e-9]
    medium_now = str(sample.medium).upper()

    status = "STANDBY" if cursor == 0 else "TEST COMPLETE" if cursor >= total else "DIVE IN PROGRESS"

    st.html(f"""
    <div class="instrument-panel">
        <div class="instrument-label">
            DT-01 / {refit.name.upper()} / {status}
        </div>
        <div class="mission-clock">
            {clock(cursor)}
            <span style="
                color:#858A7E;
                font-size:0.45em;
            ">
                / {clock(total)}
            </span>
        </div>
        <div class="instrument-label">
            MEDIUM: {medium_now}
            &nbsp; | &nbsp;
            PHASE: {sample.phase}
            &nbsp; | &nbsp;
            AIR: {system.ambient_temp:.1f} °C
            &nbsp; | &nbsp;
            SEA: {sea.sea_temp:.1f} °C
        </div>
    </div>
    """)

    st.slider(
        "MISSION TIMELINE / SECONDS",
        0,
        total,
        key="dive_cursor"
    )

    limits = [
        ("Battery", "battery_C", BATTERY.temp_limit),
        ("ESC", "esc_C", ESC.temp_limit),
        ("Motor", "motor_C", MOTOR.temp_limit),
    ]

    # --------------------------------------------------------
    section("01 / live hybrid instrumentation")

    cols = st.columns(4)

    for col, (name, column, limit) in zip(cols, limits):

        col.plotly_chart(
            gauge(name, sample[column], limit),
            use_container_width=True,
            key=f"dive_gauge_{name}",
            config={
                "displayModeBar": False
            }
        )

    cols[3].plotly_chart(
        reserve_gauge(
            100 * sample.soc,
            100 * BATTERY.minimum_soc
        ),
        use_container_width=True,
        key="dive_gauge_reserve",
        config={
            "displayModeBar": False
        }
    )

    c1, c2, c3, c4 = st.columns(4)

    c1.metric(
        "Heat sink",
        f"{sample.sink_C:.1f} °C"
    )

    c2.metric(
        "Sea",
        f"{sea.sea_temp:.1f} °C"
    )

    c3.metric(
        "Medium",
        medium_now
    )

    c4.metric(
        "Water film / motor",
        f"{sample.motor_film_g:.2f} g"
    )

    # --------------------------------------------------------
    section("02 / transient thermal response")

    bands = []

    for medium, block in dive.groupby((dive.medium != dive.medium.shift()).cumsum()):

        bands.append((block.medium.iloc[0], float(block.time_s.iloc[0]), float(block.time_s.iloc[-1])))

    def shade(fig, labels=False):

        colors = {"water": "rgba(70,130,180,0.20)", "surface": "rgba(173,130,72,0.24)"}

        for i, (medium, start, end) in enumerate(bands):

            stop = bands[i + 1][1] if i + 1 < len(bands) else end

            if medium in colors:

                note = dict(
                    annotation_text="UNDER WATER" if medium == "water" else "CAVE AIR POCKET",
                    annotation_position="top left",
                    annotation_font_size=10,
                    annotation_font_color=INK
                ) if labels else {}

                fig.add_vrect(
                    x0=start / 60,
                    x1=stop / 60,
                    fillcolor=colors[medium],
                    line_width=0,
                    layer="below",
                    **note
                )

        fig.add_vline(
            x=cursor / 60,
            line_color=INK,
            line_dash="dot",
            opacity=0.7
        )

        return fig

    fig = go.Figure()

    for name, column, color in [
        ("Battery", "battery_C", BLUE),
        ("ESC", "esc_C", ORANGE),
        ("Motor", "motor_C", OLIVE),
        ("Heat sink", "sink_C", AMBER)
    ]:

        fig.add_trace(
            go.Scatter(
                x=dive.time_s / 60,
                y=dive[column],
                name=name,
                mode="lines",
                line=dict(
                    color=color,
                    width=2.5
                )
            )
        )

    fig.add_trace(
        go.Scatter(
            x=dive.time_s / 60,
            y=dive.motor_surface_C,
            name="Motor can (behind the potting)",
            mode="lines",
            line=dict(
                color=OLIVE,
                width=1,
                dash="dot"
            )
        )
    )

    fig.add_hline(
        y=sea.sea_temp,
        line_color=BLUE,
        line_dash="dot",
        line_width=1,
        annotation_text="Sea",
        annotation_position="bottom right",
        annotation_font_size=10,
        annotation_font_color=BLUE
    )

    for (name, _, limit), color in zip(limits, (BLUE, ORANGE, OLIVE)):

        fig.add_hline(
            y=limit,
            line_color=color,
            line_dash="dash",
            line_width=1,
            opacity=0.65,
            annotation_text=f"{name} limit",
            annotation_position="top left",
            annotation_font_size=10,
            annotation_font_color=color
        )

    scientific_layout(
        shade(fig, labels=True),
        "FIG. 01 — COMPONENT TEMPERATURES, AIR / WATER / AIR",
        "TEMPERATURE / °C",
        plan["total"]
    )

    st.plotly_chart(
        fig,
        use_container_width=True,
        key="dive_history"
    )

    st.caption(
        "Shaded: under water (blue) and floating in the cave's air "
        "pocket (amber). Dotted line: the mission time selected above."
    )

    left, right = st.columns(2)

    with left:

        fig = go.Figure()

        fig.add_trace(
            go.Scatter(
                x=dive.time_s / 60,
                y=dive.motor_film_g,
                name="Film / motor",
                line=dict(color=OLIVE, width=2.5)
            )
        )

        fig.add_trace(
            go.Scatter(
                x=dive.time_s / 60,
                y=dive.sink_film_g,
                name="Film / heat sink",
                line=dict(color=AMBER, width=2.5)
            )
        )

        scientific_layout(
            shade(fig),
            "FIG. 02 — SEAWATER FILM AFTER A WET EXIT",
            "FILM MASS / g",
            plan["total"]
        )

        st.plotly_chart(
            fig,
            use_container_width=True,
            key="dive_film"
        )

    with right:

        fig = go.Figure()

        fig.add_trace(
            go.Scatter(
                x=dive.time_s / 60,
                y=dive.terminal_power_W,
                name="Battery power",
                line=dict(color=BLUE, width=2.5)
            )
        )

        fig.add_trace(
            go.Scatter(
                x=dive.time_s / 60,
                y=4 * dive.motor_heat_W,
                name="Motor heat (4)",
                line=dict(color=OLIVE, width=2)
            )
        )

        scientific_layout(
            shade(fig),
            "FIG. 03 — POWER: AIR HOVER VS SWIM",
            "POWER / W (LOG)",
            plan["total"]
        )

        fig.update_yaxes(type="log")

        st.plotly_chart(
            fig,
            use_container_width=True,
            key="dive_power"
        )

    # --------------------------------------------------------
    section("03 / operator intervention")

    st.html("""
    <div class="technical-note">
        <b>OPERATOR INSTRUCTIONS</b><br>
        Move the mission timeline to a moment and command the drone.
        Everything before that moment is preserved; the rest of the
        dive is flown again with the change.
    </div>
    """)

    c1, c2, c3, c4 = st.columns(4)

    c1.button(
        "DIVE NOW",
        on_click=dive_intervene,
        args=("dive",),
        disabled=not 0 < cursor < plan["dive_at"],
        use_container_width=True,
        key="dive_now"
    )

    c2.button(
        "BREACH",
        on_click=dive_intervene,
        args=("breach",),
        disabled=not plan["dive_at"] < cursor < plan["breach_at"],
        use_container_width=True,
        key="dive_breach"
    )

    c3.button(
        "DROP POD",
        on_click=dive_intervene,
        args=("drop",),
        disabled="drop" in ss.dive_events or cursor >= total,
        use_container_width=True,
        key="dive_drop"
    )

    c4.button(
        "RESET DIVE PLAN",
        on_click=dive_reset,
        use_container_width=True,
        key="dive_reset"
    )

    st.caption(
        "Dive now: only before the dive. Breach: only under water. "
        "Drop pod: once; under water the pump blows the tank and the "
        "thrust holds the 0.43 kg the drone is then heavy."
    )

    # --------------------------------------------------------
    section("04 / instantaneous system telemetry")

    n = 4
    water = sample.medium == "water"

    def value(x, digits=3):

        return "—" if x is None or (isinstance(x, float) and not math.isfinite(x)) else round(float(x), digits)

    telemetry = pd.DataFrame({
        "Measurement": [
            "Medium",
            "Propulsion command",
            "Thrust per motor",
            "Motor speed",
            "Phase current per motor",
            "Back-EMF",
            "Battery current",
            "Propulsion electrical power",
            "Ballast pump power (W17)",
            "Motor h (can surface)",
            "Motor conductance, potting included",
            "Potting (seal) resistance",
            "Motor can temperature",
            "Heat sink h",
            "Latent heat, 4 motors",
            "Latent heat, 4 heat sinks",
            "Water film per motor",
            "Water film per heat sink",
            "Air relative humidity",
            "Tip cavitation number",
        ],
        "Value": [
            sample.medium,
            "thrust" if water else ("motors stopped" if sample.throttle == 0 else
                                    f"{100 * sample.throttle:.1f} % throttle") if sample.medium == "air" else "props clear",
            value(sample.thrust_N),
            value(sample.rpm, 1),
            value(sample.phase_current_A),
            value(sample.back_emf_V),
            value(sample.battery_current_A),
            value(sample.propulsion_power_W, 2),
            value(sample.pump_power_W, 2),
            value(sample.motor_h_W_m2K, 1),
            value(sample.motor_total_conductance_W_K),
            value(sample.seal_resistance_K_W, 4),
            value(sample.motor_surface_C, 2),
            value(sample.sink_h_W_m2K, 1),
            value(n * sample.motor_latent_W, 2),
            value(n * sample.sink_latent_W, 2),
            value(sample.motor_film_g, 3),
            value(sample.sink_film_g, 3),
            "—" if water else f"{100 * sample.air_relative_humidity:.1f} %",
            value(sample.cavitation_number, 1),
        ],
        "Unit": [
            "", "", "N", "rpm", "A", "V", "A", "W", "W", "W/(m²K)", "W/K", "K/W", "°C", "W/(m²K)",
            "W", "W", "g", "g", "", "",
        ]
    })

    telemetry["Value"] = telemetry["Value"].astype(str)

    st.dataframe(
        telemetry,
        hide_index=True,
        use_container_width=True,
        height=36 * (len(telemetry) + 1) + 3
    )

    # --------------------------------------------------------
    section("04B / live energy conversion")

    st.html("""
    <div class="technical-note">
        <b>ENERGY ACCOUNTING / FIRST LAW, LATENT HEAT INCLUDED</b><br>
        Battery chemical energy becomes shaft work, fan power, the
        ballast pump's draw (rejected straight to the sea, W17) and heat.
        After a wet exit, part of the heat leaves as the latent heat of
        the evaporating film rather than as sensible heat.
    </div>
    """)

    generated = float(sample.battery_heat_W + n * sample.esc_heat_W + n * sample.motor_heat_W)
    latent = float(n * sample.motor_latent_W + n * sample.sink_latent_W)
    pump = float(sample.pump_power_W)
    rejected = float(sample.ambient_rejection_W)
    sensible = rejected - latent - pump
    stored = generated - (rejected - pump)
    residual = float(sample.chemical_power_W - sample.shaft_power_W - sample.cooling_power_W - pump - generated)

    c1, c2, c3, c4 = st.columns(4)

    c1.metric(
        "Chemical power",
        f"{sample.chemical_power_W:.1f} W"
    )

    c2.metric(
        "Shaft power",
        f"{sample.shaft_power_W:.1f} W"
    )

    c3.metric(
        "Heat generated",
        f"{generated:.2f} W"
    )

    c4.metric(
        "Latent heat",
        f"{latent:.2f} W"
    )

    bar = go.Figure()

    bar.add_trace(
        go.Bar(
            x=[generated, sensible, latent, pump, stored],
            y=["Heat generated", "Sensible heat rejected", "Latent heat (film)", "Pump draw → sea",
               "Thermal storage rate"],
            orientation="h",
            marker_color=[ORANGE, BLUE, "#6E8FA3", AMBER, OLIVE],
            text=[f"{v:.2f} W" for v in (generated, sensible, latent, pump, stored)],
            textposition="auto"
        )
    )

    bar.update_layout(
        paper_bgcolor=PAPER,
        plot_bgcolor=PAPER,
        font=dict(
            family="IBM Plex Mono",
            color=INK,
            size=11
        ),
        height=260,
        margin=dict(
            l=10,
            r=30,
            t=15,
            b=35
        ),
        xaxis=dict(
            title="POWER / W",
            gridcolor="#CBC5B6"
        )
    )

    bar.add_vline(
        x=0,
        line_color=INK
    )

    st.plotly_chart(
        bar,
        use_container_width=True,
        key="dive_energy_balance"
    )

    st.latex(
        r"\dot E_{\mathrm{chemical}}"
        r"=\dot W_{\mathrm{shaft}}"
        r"+P_{\mathrm{cooling}}"
        r"+P_{\mathrm{pump}}"
        r"+\dot Q_{\mathrm{sensible}}"
        r"+\dot m_{\mathrm{evap}}h_{fg}"
        r"+\frac{dU_{\mathrm{thermal}}}{dt}"
    )

    trapezoid = getattr(np, "trapezoid", None) or np.trapz
    t_now = current.time_s.to_numpy()
    latent_J = float(trapezoid(n * (current.motor_latent_W + current.sink_latent_W), t_now)) if len(current) > 1 else 0.0
    pump_J = float(trapezoid(current.pump_power_W, t_now)) if len(current) > 1 else 0.0

    ledger = pd.DataFrame({
        "Energy since take-off": [
            "Battery energy used",
            "Shaft work",
            "Cooling (fan) energy",
            "Ballast pump energy",
            "Latent heat (evaporation)",
            "All heat rejected (sensible + latent + pump)",
            "Stored in the parts",
            "First Law residual",
        ],
        "Value / J": [
            sample.battery_energy_used_J,
            sample.shaft_energy_J,
            sample.cooling_energy_J,
            pump_J,
            latent_J,
            sample.rejected_heat_J,
            sample.stored_thermal_J,
            sample.energy_residual_J,
        ]
    })

    ledger["Value / J"] = [f"{v:.3e}" if i == 7 else f"{v:,.1f}" for i, v in enumerate(ledger["Value / J"])]

    st.dataframe(
        ledger,
        hide_index=True,
        use_container_width=True
    )

    st.caption(
        f"Instantaneous conversion residual: {residual:.3e} W. "
        f"Largest integrated First Law residual over the dive: "
        f"{dive.energy_residual_J.abs().max():.2e} J."
    )

    # --------------------------------------------------------
    section("05 / dive test recorder")

    st.dataframe(
        pd.DataFrame(ss.dive_journal),
        hide_index=True,
        use_container_width=True
    )

    # --------------------------------------------------------
    section("06 / post-dive engineering assessment")

    margins = {name: limit - dive[column].max() for name, column, limit in limits}
    worst = min(margins, key=margins.get)
    met = margins[worst] >= 0 and dive.soc.min() >= BATTERY.minimum_soc

    st.markdown(
        f'<div class="stamp">{"LIMITS MET" if met else "LIMIT EXCEEDED"}</div>',
        unsafe_allow_html=True
    )

    cols = st.columns(3)

    cols[0].metric(
        "Minimum thermal margin",
        f"{margins[worst]:.2f} °C",
        help=f"{worst}, at its peak"
    )

    first = aq.first_crossing(dive, "motor_C", MOTOR.temp_limit)

    cols[1].metric(
        "Motor at 80 °C",
        "never" if first is None else f"T+{clock(first)}"
    )

    cols[2].metric(
        "Final reserve",
        f"{100 * dive.soc.iloc[-1]:.2f}%"
    )

    export = dive[[
        "time_s", "phase", "medium", "battery_C", "esc_C", "motor_C", "sink_C", "motor_surface_C",
        "soc", "throttle", "thrust_N", "rpm", "phase_current_A", "battery_current_A", "terminal_power_W",
        "pump_power_W", "motor_heat_W", "esc_heat_W", "battery_heat_W", "motor_h_W_m2K", "sink_h_W_m2K",
        "seal_resistance_K_W", "motor_latent_W", "sink_latent_W", "motor_film_g", "sink_film_g",
        "air_relative_humidity", "battery_energy_used_J", "shaft_energy_J", "cooling_energy_J",
        "rejected_heat_J", "stored_thermal_J", "energy_residual_J",
    ]]

    st.download_button(
        "EXPORT DIVE DATA",
        export.to_csv(index=False),
        file_name="aerotherm_dive_test.csv",
        mime="text/csv",
        key="export_dive"
    )

    st.caption(
        "Model: aerotherm_model/aquatic.py (assumptions W1–W20 in the "
        "Field Manual). Logged once a second by SciPy's solve_ivp; the "
        "game's water level runs the same model in JavaScript."
    )


# ============================================================
# 17. FOOTER
# ============================================================

st.divider()

st.caption(

    "AEROTHERM / EXPERIMENTAL SYSTEMS / "

    "AME 310 THERMODYNAMICS / "

    "VICTORIA ROJAS / FALL 2026"
)

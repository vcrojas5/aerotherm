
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

from live_engine import FlightTest


# ============================================================
# 1. APPLICATION CONFIGURATION
# ============================================================

# A direct link to the game: http://localhost:8501/?page=game
GAME_PAGE = "05 / FLIGHT GAME"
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

        GAME_PAGE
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

        / "optimization_results"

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
            "investigation_results",
            "I1_cooling_strategy_temperatures.png"
        ),

        "I2 / Ambient temperature": (
            "investigation_results",
            "I2_thermal_safety_margins.png"
        ),

        "I3 / Propulsion loading": (
            "investigation_results",
            "I3_load_duration_temperature.png"
        ),

        "I4 / Operating envelope": (
            "investigation_results",
            "I4_operating_envelope.png"
        ),

        "I5 / Geometry optimization": (
            "optimization_results",
            "I5_geometry_pareto_front.png"
        ),

        "I6 / Controller optimization": (
            "optimization_results",
            "I6_optimized_controller_comparison.png"
        ),

        "I7 / Cooling degradation": (
            "investigation_results",
            "I7_cooling_degradation.png"
        ),

        "I8 / Second Law": (
            "optimization_results",
            "I8_entropy_generation_breakdown.png"
        ),

        "V9 / Analytical verification": (
            "validation_results_v2",
            "V9_esc_sink_analytical.png"
        ),

        "V12 / System uncertainty": (
            "validation_results_v2",
            "V12_system_sensitivity_heatmap.png"
        )
    }

    selected = st.selectbox(

        "Select experimental record",

        list(library)
    )

    folder, filename = library[selected]

    image_path = ROOT / folder / filename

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
    "canyon-run": "Canyon Run",
    "pyramid-run": "Pyramid Run",
    "fan-failure": "Fan Failure",
}

GAME_STRATEGIES = {"Passive", "Optimized", "Continuous", "Adaptive", "Manual"}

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

    return {
        "name": clean_text(raw.get("name"), 14) or "Pilot",
        "total": int(round(total)),
        "time": round(float(seconds), 2),
        "stars": int(stars),
        "strategy": strategy,
        "grade": None if grade is None else int(round(grade)),
        "date": day.isoformat(),
    }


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
# 17. FOOTER
# ============================================================

st.divider()

st.caption(

    "AEROTHERM / EXPERIMENTAL SYSTEMS / "

    "AME 310 THERMODYNAMICS / "

    "VICTORIA ROJAS / FALL 2026"
)

"""The website (aerotherm.py) runs every page without errors and finds
its figures and data in results/. Uses Streamlit's headless AppTest."""

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

APP = Path(__file__).resolve().parents[1] / "aerotherm.py"


@pytest.fixture(scope="module")
def app(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    # keep the class leaderboard out of the repo
    mp.setenv("AEROTHERM_SCORES_FILE", str(tmp_path_factory.mktemp("scores") / "s.json"))
    at = AppTest.from_file(str(APP), default_timeout=120)
    at.run()
    yield at
    mp.undo()


def open_page(at, page):
    at.radio(key="nav").set_value(page).run()
    assert not at.exception, [e.value for e in at.exception]
    assert not at.error, [e.value for e in at.error]
    return at


def test_every_page_runs(app):
    pages = app.radio(key="nav").options
    assert len(pages) == 6
    assert pages[4] == "05 / FLIGHT GAME" and pages[5] == "06 / DIVE TEST"
    for page in pages:
        open_page(app, page)


def test_design_trials_reads_the_optimization_results(app):
    open_page(app, "02 / DESIGN TRIALS")
    # the geometry sweep chart only appears when
    # results/optimization/I5_geometry_all_designs.csv is found
    assert len(app.get("plotly_chart")) == 2


def test_research_archive_finds_every_figure(app):
    open_page(app, "03 / RESEARCH ARCHIVE")
    for record in app.selectbox[0].options:
        app.selectbox[0].set_value(record).run()
        # Streamlit 1.40 names the element "imgs", newer versions "image"
        images = app.get("image") + app.get("imgs")
        assert len(images) == 1, record
        assert not app.info, f"{record}: figure not found"


def test_dive_test_page_runs_the_hybrid_model(app):
    open_page(app, "06 / DIVE TEST")
    # four gauges, three figures, the energy balance
    assert len(app.get("plotly_chart")) == 8
    for key in ("dive_now", "dive_breach", "dive_drop", "dive_reset"):
        assert app.button(key=key) is not None
    assert app.get("download_button")
    plan = app.session_state["dive_plan"]
    assert plan["dive_at"] == 60 and plan["breach_at"] == 180 and plan["total"] == 330
    media = [s[1] for s in plan["segments"]]
    assert media[0] == "air" and "water" in media and media[-1] == "air"
    # the pump floods the tank to trim at the start of the dive (W17)
    assert any(s[1] == "water" and s[3][4] > 0 for s in plan["segments"])


def test_dive_test_interventions(app):
    open_page(app, "06 / DIVE TEST")
    app.button(key="dive_reset").click().run()
    # dive early
    app.slider(key="dive_cursor").set_value(30).run()
    app.button(key="dive_now").click().run()
    assert not app.exception, [e.value for e in app.exception]
    plan = app.session_state["dive_plan"]
    assert plan["dive_at"] == 30 and plan["breach_at"] == 150
    # drop the pod under water, then breach
    app.slider(key="dive_cursor").set_value(100).run()
    app.button(key="dive_drop").click().run()
    app.slider(key="dive_cursor").set_value(120).run()
    app.button(key="dive_breach").click().run()
    assert not app.exception, [e.value for e in app.exception]
    plan = app.session_state["dive_plan"]
    assert plan["breach_at"] == 120 and plan["drop_at"] == 100
    events = [row["Event"] for row in app.session_state["dive_journal"]]
    assert len(events) == 4 and events[1].startswith("Dive now")
    # a breach is refused once the drone is back in the air
    app.slider(key="dive_cursor").set_value(200).run()
    assert app.button(key="dive_breach").disabled


def test_dive_test_setup_cave_pocket_and_kits(app):
    open_page(app, "06 / DIVE TEST")
    app.selectbox(key="dive_kit").set_value("R3b / Aluminium hull")
    app.checkbox(key="dive_pocket").check()
    next(b for b in app.button if b.label == "LOAD DIVE PLAN").click().run()
    assert not app.exception, [e.value for e in app.exception]
    plan = app.session_state["dive_plan"]
    assert plan["pocket"] and any(s[1] == "surface" for s in plan["segments"])
    assert app.session_state["dive_cfg"]["kit"] == "R3b / Aluminium hull"


def test_field_manual_lists_the_water_assumptions(app):
    open_page(app, "04 / FIELD MANUAL")
    ids = [list(t.value.index) for t in app.table]
    assert [f"W{i}" for i in range(1, 19)] in ids
    assert [f"SW{i}" for i in range(1, 8)] in ids
    assert [f"RC-{i}" for i in range(1, 11)] in ids


def test_leaderboard_keeps_the_water_levels_refit_kit(tmp_path, monkeypatch):
    """A deep-dive score carries its refit kit (game screens.js); the site stores it, shows it in the
    table, and drops an unknown kit."""
    import json
    scores = tmp_path / "scores.json"
    monkeypatch.setenv("AEROTHERM_SCORES_FILE", str(scores))
    at = AppTest.from_file(str(APP), default_timeout=120)
    at.run()
    entry = dict(name="Diver", total=900, time=200.5, stars=3, strategy="Passive", grade=88, date="2026-12-03")
    at.session_state["flight_game"] = {"submissions": [
        {"nonce": "kit-test-0001", "missionId": "deep-dive", "entry": {**entry, "kit": "aluminium"}},
        {"nonce": "kit-test-0002", "missionId": "deep-dive", "entry": {**entry, "name": "Odd", "kit": "titanium"}},
        {"nonce": "kit-test-0003", "missionId": "first-delivery", "entry": {**entry, "name": "Flyer"}},
    ]}
    open_page(at, next(o for o in at.radio(key="nav").options if "FLIGHT GAME" in o))
    rows = {r["name"]: r for r in json.loads(scores.read_text())["boards"]["deep-dive"]}
    assert rows["Diver"]["kit"] == "aluminium" and "kit" not in rows["Odd"]
    flyer = json.loads(scores.read_text())["boards"]["first-delivery"][0]
    assert "kit" not in flyer
    table = next(df.value for df in at.dataframe if "Kit" in df.value.columns)
    dive = table[table.Mission == "Atlantis Rescue"].set_index("Pilot")
    assert dive.loc["Diver", "Kit"] == "Aluminium hull" and dive.loc["Odd", "Kit"] == ""
    assert (table[table.Mission == "First Delivery"].Kit == "").all()

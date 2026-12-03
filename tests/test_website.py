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
    assert len(pages) == 5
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

// ============================================================
// Engineering score: a line-for-line port of the website's
// FlightTest.evaluate() in live_engine.py, so a flight in the game
// is graded exactly the way the "01 / FLIGHT TEST" page grades one.
//
//   thermal  = clip(min margin / 15 °C, 0, 1)           x 50
//   reserve  = clip((final SOC % - 20) / 30, 0, 1)      x 30
//   cooling  = clip(1 - fan energy / all-fans-on energy, 0, 1) x 20
//   score    = round(thermal + reserve + cooling); 0 if the flight
//              broke a constraint or did not finish.
//
// A drone with no fans at all (the water level's sealed refit) has no
// cooling choice: fan energy 0 would be a free 20/20. Its cooling is
// "not applicable" (cooling = null) and the score is the share of the
// 80 points that do apply, out of 100:
//   score    = round(100 x (thermal + reserve) / 80)
// (outOf says which: 100, or 80 for a fanless drone). A drone whose fans
// are fitted (every air level, the IP68-fans kit) is graded as above.
//
// test/grade.test.js feeds the Python intermediates through this
// function and also re-simulates the website's flights in JS.
// ============================================================

const clip01 = (x) => Math.min(1, Math.max(0, x));

// Python's round() on a float rounds halves to the nearest even integer.
export function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function engineeringGrade({ minMarginC, finalSocPercent, coolingWh, timeS, feasible, completed, P, fansFitted = true }) {
  const thermal = clip01(minMarginC / 15) * 50;
  const reserve = clip01((finalSocPercent - 20) / 30) * 30;
  if (!fansFitted) {
    let score = roundHalfEven((100 * (thermal + reserve)) / 80);
    if (!feasible || !completed) score = 0;
    return { score, thermal, reserve, cooling: null, baselineWh: null, outOf: 80, fansFitted: false };
  }
  const baselineWh = (P.system.n_fans * P.fan.rated_power / P.fan.converter_efficiency) * timeS / 3600;
  const cooling = baselineWh > 0 ? clip01(1 - coolingWh / baselineWh) * 20 : 0;
  let score = roundHalfEven(thermal + reserve + cooling);
  if (!feasible || !completed) score = 0;
  return { score, thermal, reserve, cooling, baselineWh, outOf: 100, fansFitted: true };
}

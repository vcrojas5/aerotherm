// ============================================================
// Design Lab: the website's heat-sink design inputs (aerotherm.py,
// "Thermal hardware": fin count, fin height, thermal pad thickness),
// with the same slider ranges. Comparison only: a design applies to
// one Test Lab flight and never carries into the missions, so the
// mission drone stays the validated baseline.
//
// The heat-sink model uses a laminar channel correlation (Shah-London)
// and the Python model refuses a design whose fin channels reach
// Re >= 2300. Re only depends on fan speed and geometry, so a design
// is checked at full fan speed (the most any strategy can ask for).
// ============================================================

import { makeParams, sinkFinSpacing, sinkSurfaceArea, sinkMass, escContactResistance, aircraftMass } from "../physics/params.js";
import { channelReynolds } from "../physics/thermal.js";

export const DESIGN_RANGE = {
  n_fins: { min: 4, max: 12, step: 2, label: "Fin count", unit: "" },
  fin_height_mm: { min: 5, max: 25, step: 5, label: "Fin height", unit: "mm" },
  pad_thickness_mm: { min: 0.3, max: 1.2, step: 0.1, label: "Thermal pad", unit: "mm" },
};
export const BASELINE_DESIGN = Object.freeze({ n_fins: 8, fin_height_mm: 15, pad_thickness_mm: 0.6 });
export const LAMINAR_RE = 2300;

export const isBaseline = (d) => !d || Object.keys(BASELINE_DESIGN).every((k) => Math.abs(d[k] - BASELINE_DESIGN[k]) < 1e-9);

// makeParams overrides, exactly as live_engine.FlightTest applies them
export function designOverrides(d) {
  return {
    heatsink: { n_fins: Math.round(d.n_fins), fin_height: d.fin_height_mm / 1000 },
    esc: { interface_thickness: d.pad_thickness_mm / 1000 },
  };
}

export function designParams(d, system = {}) {
  const o = designOverrides(d);
  return makeParams({ system, heatsink: o.heatsink, esc: o.esc });
}

// Derived numbers for the Design Lab panel, and whether the model accepts it.
export function checkDesign(d) {
  for (const [k, r] of Object.entries(DESIGN_RANGE)) {
    const v = d[k];
    const steps = (v - r.min) / r.step;
    if (!Number.isFinite(v) || v < r.min - 1e-9 || v > r.max + 1e-9 || Math.abs(steps - Math.round(steps)) > 1e-6) {
      return { valid: false, reason: `${r.label} must be ${r.min}-${r.max}${r.unit ? " " + r.unit : ""} in steps of ${r.step}.` };
    }
  }
  const P = designParams(d);
  const h = P.heatsink;
  const re = channelReynolds(1.0, P.system, P.fan, h);
  const out = {
    re,
    spacingMm: sinkFinSpacing(h) * 1000,
    areaCm2: sinkSurfaceArea(h) * 1e4,
    sinkMassG: sinkMass(h) * 1000,
    padResistance: escContactResistance(P.esc),
    emptyMassKg: aircraftMass(P, false),
  };
  if (re >= LAMINAR_RE) {
    return { ...out, valid: false, reason: `At full fan speed the air between the fins reaches Re ${Math.round(re)}, past the laminar limit (${LAMINAR_RE}) of the heat-sink correlation. The model can't predict this design, so it can't be flown.` };
  }
  return { ...out, valid: true, reason: null };
}

export const designLabel = (d) => `${d.n_fins} fins × ${d.fin_height_mm} mm, ${d.pad_thickness_mm.toFixed(1)} mm pad`;

// SPDX-License-Identifier: GPL-3.0
import {
  baseCoefficients as base,
  distanceCoefficients as regional,
  equations,
  improvedClimbSpeeds,
  normalSpeeds,
  SpeedFit,
  weatherCoefficients as weather,
} from './a339x_takeoff_model_data';
import { takeoffMinima } from './a339x_takeoff_minima';
import { planningCurve } from './a339x_takeoff_runway_calibration';

export const feetToMetres = 0.3048;
const groundRollFraction = 0.86;
const lineupMetres = { 0: 0, 90: 20.5, 180: 41 };

type Speeds = [v1: number, vr: number, v2: number];
type Flap = 1 | 2 | 3;
type Features = Record<string, number>;
type Status = 'ok' | 'invalid' | 'altitude' | 'wind' | 'weight' | 'distance' | 'coverage';

interface RunwayDistances {
  tora: number;
  toda: number;
  asda: number;
}

export interface A339TakeoffInput extends RunwayDistances {
  weight: number;
  cg: number;
  flap: number;
  lineup: 0 | 90 | 180;
  elevation: number;
  slope: number;
  headwind: number;
  crosswind: number;
  temperature: number;
  qnh: number;
  surface: string;
  packs: 'Auto' | 'On' | 'Off';
  antiIce: 0 | 1 | 2;
  flexAllowed: boolean;
  improvedClimb: boolean;
}

interface Surface {
  wet: number;
  goFactor: number;
  stopFactor: number;
  massFactor: number;
  v1Reduction: number;
  flexAllowed: boolean;
  crosswind: number;
}

const surfaces: Record<string, Surface> = {
  Dry: { wet: 0, goFactor: 1, stopFactor: 1, massFactor: 1, v1Reduction: 0, flexAllowed: true, crosswind: 38 },
  Wet: { wet: 1, goFactor: 1, stopFactor: 1, massFactor: 1, v1Reduction: 0, flexAllowed: true, crosswind: 32 },
  Contaminated6mmWater: {
    wet: 1,
    goFactor: 1.1,
    stopFactor: 1.25,
    massFactor: 0.94,
    v1Reduction: 3,
    flexAllowed: false,
    crosswind: 22,
  },
  Contaminated13mmWater: {
    wet: 1,
    goFactor: 1.21,
    stopFactor: 1.44,
    massFactor: 0.88,
    v1Reduction: 5,
    flexAllowed: false,
    crosswind: 18,
  },
  Contaminated6mmSlush: {
    wet: 1,
    goFactor: 1.13,
    stopFactor: 1.3,
    massFactor: 0.92,
    v1Reduction: 4,
    flexAllowed: false,
    crosswind: 20,
  },
  Contaminated13mmSlush: {
    wet: 1,
    goFactor: 1.27,
    stopFactor: 1.52,
    massFactor: 0.85,
    v1Reduction: 6,
    flexAllowed: false,
    crosswind: 16,
  },
  ContaminatedCompactedSnow: {
    wet: 1,
    goFactor: 1.04,
    stopFactor: 1.31,
    massFactor: 0.94,
    v1Reduction: 3,
    flexAllowed: false,
    crosswind: 22,
  },
  Contaminated5mmWetSnow: {
    wet: 1,
    goFactor: 1.08,
    stopFactor: 1.24,
    massFactor: 0.95,
    v1Reduction: 3,
    flexAllowed: false,
    crosswind: 21,
  },
  Contaminated15mmWetSnow: {
    wet: 1,
    goFactor: 1.17,
    stopFactor: 1.39,
    massFactor: 0.89,
    v1Reduction: 5,
    flexAllowed: false,
    crosswind: 19,
  },
  Contaminated30mmWetSnow: {
    wet: 1,
    goFactor: 1.26,
    stopFactor: 1.53,
    massFactor: 0.84,
    v1Reduction: 7,
    flexAllowed: false,
    crosswind: 17,
  },
  Contaminated10mmDrySnow: {
    wet: 1,
    goFactor: 1.07,
    stopFactor: 1.22,
    massFactor: 0.95,
    v1Reduction: 3,
    flexAllowed: false,
    crosswind: 22,
  },
  Contaminated100mmDrySnow: {
    wet: 1,
    goFactor: 1.3,
    stopFactor: 1.55,
    massFactor: 0.83,
    v1Reduction: 7,
    flexAllowed: false,
    crosswind: 16,
  },
};

interface Candidate {
  status: 'ok' | 'weight' | 'distance';
  flap: Flap;
  packsOn: boolean;
  speeds: Speeds;
  flex: number;
  takeoff: number;
  stop: number;
  limit: number;
  climbOption: number;
}

export interface A339TakeoffEstimate {
  status: Status;
  available: RunwayDistances;
  pressureAltitude: number;
  isa: number;
  thrustReference: number;
  crosswindLimit: number;
  provisionalSurface: boolean;
  candidate?: Candidate;
}

interface Conditions {
  chart: ReturnType<typeof planningCurve>;
  input: A339TakeoffInput;
  surface: Surface;
  available: RunwayDistances;
  shortest: number;
  pa: number;
  isa: number;
  flatRated: number;
  flatAllowance: number;
  sqrtDensity: number;
  windCredit: number;
  pressureCorrection: number;
}

const sum = (coefficients: Features, terms: Features): number =>
  Object.entries(coefficients).reduce((total, [key, coefficient]) => total + coefficient * terms[key], 0);
const ramp = (value: number): number => Math.max(0, Math.min(1, value));

export const a339CrosswindLimit = (surface: string): number => surfaces[surface]?.crosswind ?? 0;

export function a339AdjustedDistance(distance: number, lineup: A339TakeoffInput['lineup']): number {
  return Math.max(0, distance - lineupMetres[lineup]);
}

// Limit the residual fit to its sampled range. The underlying speed, wind,
// density and distance calculations still use the actual inputs.
function speedDomain(fit: SpeedFit) {
  return fit.points[0].x.map((_, i) => {
    const values = fit.points.map((point) => point.x[i]);
    return { min: Math.min(...values), max: Math.max(...values) };
  });
}
const normalDomain = speedDomain(normalSpeeds);
const improvedDomain = speedDomain(improvedClimbSpeeds);

function speedResiduals(fit: SpeedFit, inputs: number[]): Speeds {
  const domain = fit === normalSpeeds ? normalDomain : improvedDomain;
  // Keep the categorical flags, including full thrust, even in sparse subsets.
  const x = inputs.map((value, i) => (i >= 5 ? value : Math.max(domain[i].min, Math.min(domain[i].max, value))));
  const [mass, altitude, temperature, distance, wind, flap2, flap3, wet] = x;
  const reserve = Math.max(
    0,
    0.28 + 0.9 * distance - 0.6 * mass + 0.24 * wind - 0.16 * wet - 0.2 * altitude - 0.12 * temperature,
  );
  const trend = [
    1,
    ...x,
    reserve,
    flap3 * reserve,
    flap2 * reserve,
    wet * reserve,
    altitude * reserve,
    flap3 * wet,
    flap2 * wet,
    altitude * flap2,
    altitude * flap3,
    wet * wind,
    wet * Math.max(0, -wind),
    altitude * temperature,
  ];
  const predicted: Speeds = [0, 0, 0];
  for (const [i, term] of trend.entries()) {
    for (let k = 0; k < 3; k++) predicted[k] += fit.trend[i][k] * term;
  }
  for (const point of fit.points) {
    const separation = x.reduce((total, value, i) => total + ((point.x[i] - value) * fit.scale[i]) ** 2, 0);
    const influence = Math.exp(-separation / (2 * fit.sigma ** 2));
    for (let k = 0; k < 3; k++) predicted[k] += influence * point.alpha[k];
  }
  return predicted;
}

function flexFromDistance(available: number, distance: number, slope: number, flatAllowance: number): number {
  const active = (20 * Math.log(Math.max(0.03, available / Math.max(1, distance)))) / Math.max(0.045, slope);
  const subFlat = base.subFlatFlexFraction;
  return active <= flatAllowance * subFlat ? active / subFlat : active + (1 - subFlat) * flatAllowance;
}

// Anchor the full-thrust field requirement to the Trent 7000 curves. Only use
// workbook atmospheric changes beyond the plotted range, avoiding a second
// density correction inside the chart. Below 155 t retain the workbook mass
// exponent plus the approximately linear change in squared rotation speed.
function fieldReference(c: Conditions, terms: Features, rotation: number) {
  const { chart, pa, isa, input, sqrtDensity, windCredit, pressureCorrection } = c;
  const refPa = chart.altitude / 1000;
  const refTemp = 15 - 1.9812 * refPa + chart.deviation;
  const refDensity = ((1 - 0.00687535 * refPa) ** 5.25588 * 288.15) / (refTemp + 273.15);
  const go = equations.go;
  // CONF 2 is the simulator reference configuration. Airbus gives no flap split.
  const delta =
    go.pa * (pa - refPa) +
    (go.disa * (input.temperature - isa - chart.deviation)) / 20 +
    go.flap2 * (terms.flap2 - 1) +
    go.flap3 * terms.flap3 +
    go.head * terms.head +
    go.slope * terms.slope +
    go.off * terms.off +
    go.ai * terms.ai +
    weather.pressureGoLog * pressureCorrection;
  const factor = (Math.exp(delta) * refDensity * (1 / sqrtDensity - windCredit / rotation) ** 2) / feetToMetres;
  const feet = (kg: number) => chart.metres(kg) * factor * Math.min(1, kg / chart.minWeight) ** (1 + go.logMass);
  const available = Math.min(c.available.toda, c.available.tora / groundRollFraction);
  // Invert the same distance curve used for the candidate, including its endpoint cap.
  let low = 0;
  let high = Math.floor(chart.maxWeight);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (feet(mid) <= available + 1e-6) low = mid;
    else high = mid - 1;
  }
  return { length: feet(input.weight), limit: low * c.surface.massFactor };
}

function makeCandidate(c: Conditions, flap: Flap, climbOption: number): Candidate {
  const {
    input,
    surface,
    available,
    shortest,
    pa,
    isa,
    flatRated,
    flatAllowance,
    sqrtDensity,
    windCredit,
    pressureCorrection,
  } = c;
  const { weight, cg, temperature, headwind } = input;
  const flap2 = Number(flap === 2);
  const flap3 = Number(flap === 3);
  const wet = surface.wet;
  const disa = (temperature - isa) / 20;
  const mass10 = (Math.sqrt(weight / base.refWeight) - 1) * 145;
  const head = headwind / 10;
  const tail = Math.max(0, -head);
  const terms: Features = {
    base: 1,
    flap2,
    flap3,
    mass10,
    flexMass: mass10 / 10,
    logMass: Math.log(weight / base.refWeight),
    pa,
    disa,
    warm: Math.max(0, (20 * disa - 24) / 10),
    hotAir: Math.max(0, (temperature - 30) / 10),
    wet,
    short: Math.max(0, (12000 * (weight / 226395) ** 1.2 - Math.min(available.tora, available.asda)) / 2000),
    wetTail: wet * tail,
    head,
    slope: input.slope,
    off: Number(input.packs === 'Off'),
    ai: input.antiIce,
    ic: 0,
    flex: 0,
    logField: Math.log(
      Math.max(1, Math.min(available.toda, available.tora / groundRollFraction, available.asda / (1 + 0.045 * wet))) /
        11000,
    ),
  };
  const minima = takeoffMinima(weight, flap, input.elevation, input.qnh);
  const minV1 = minima.v1;
  const cgAdjustment = (25 - cg) * base.cgSpeedPerMac;
  const vrFloor = Math.max(minV1 + 2, 130 + 2 * flap3 - 0.55 * Math.max(0, pa));
  const nominalVr = sum(equations.vr, terms);
  const baseVr = Math.max(vrFloor, nominalVr + cgAdjustment);
  const baseV2 = Math.max(baseVr + 3, 139 - 0.6 * Math.max(0, pa), sum(equations.v2, terms) + 0.5 * cgAdjustment);
  const baseGap = Math.max(0, sum(equations.gap, terms) + surface.v1Reduction);
  const prior: Speeds = [baseVr - baseGap, baseVr, baseV2];
  const speedInputs = [
    mass10 / 10,
    pa / 2.5,
    (temperature - 20) / 15,
    (shortest - 11000) / 2000,
    head,
    flap2,
    flap3,
    wet,
    Number(input.flexAllowed),
  ];
  const normal = surface.flexAllowed ? speedResiduals(normalSpeeds, speedInputs) : [0, 0, 0];
  // Rounded speed differences from the December revised A339X dry comparisons.
  // Keep the workbook's configuration, weather and CG response. No fixed V2.
  const rotationCorrection = 4;
  const referenceInputs = [...speedInputs.slice(0, 7), 0, 0];
  const referenceVr = Math.max(
    minima.vr,
    Math.round(Math.max(vrFloor, nominalVr) + speedResiduals(normalSpeeds, referenceInputs)[1] + rotationCorrection),
  );
  const field = fieldReference(c, terms, referenceVr);
  const highWet =
    Number(input.surface === 'Wet') *
    flap3 *
    ramp((pa - regional.dAltitude) / Math.max(0.1, regional.qAltitude - regional.dAltitude - regional.dAltitudeSpan));
  const uphillDry =
    Number(input.surface === 'Dry') *
    flap2 *
    Math.max(
      0,
      Math.min(
        1,
        (input.slope - regional.lControlSlope) / (regional.lRunwaySlope - regional.lControlSlope),
        pa / (0.8 * regional.lAltitude),
        (regional.dAltitude - pa) / (regional.dAltitude - 1.25 * regional.lAltitude),
      ),
    );
  const climbFraction = surface.flexAllowed ? climbOption * (input.flexAllowed ? 1 : 1 - highWet) : 0;
  const improved = climbFraction > 0 ? speedResiduals(improvedClimbSpeeds, speedInputs) : normal;
  // The light paired run gained 11/14/13 kt with Improved Climb. Blend toward
  // that difference with surplus field length instead of adding it on top of
  // the existing runway trend. Limit this adjustment to dry FLEX comparisons.
  const dryFlexEnabled = input.surface === 'Dry' && input.flexAllowed;
  const reserveBlend = ramp((shortest / field.length - 1.5) / 0.25);
  const climbGain: Speeds = [11, 14, 13];
  const correction: Speeds = [5, rotationCorrection, 6];
  const speed = prior.map((value, i) => {
    const gain = improved[i] - normal[i];
    const adjusted = Math.min(climbGain[i], gain + (i === 1 ? 2 : 0));
    const delta = dryFlexEnabled ? adjusted + reserveBlend * (climbGain[i] - adjusted) : gain;
    // Improved Climb may trade decision speed for distance, but should never
    // reduce the normal rotation or climb speed for the same thrust mode.
    return value + correction[i] + normal[i] + climbFraction * (i === 0 ? delta : Math.max(0, delta));
  });
  const climbBoost = Math.max(0, speed[1] - (baseVr + normal[1] + rotationCorrection));
  const climbUsed = Math.max(climbBoost, speed[0] - (prior[0] + normal[0] + correction[0])) >= 1.5;
  terms.ic = Number(climbUsed);

  const highWetSpeed = highWet * (climbUsed ? regional.qImprovedVr : regional.qNormalVr);
  const wetFloor = highWet * regional.qNormalVr;
  const normalVr = prior[1] + normal[1] + correction[1] + wetFloor;
  const normalV2 = prior[2] + normal[2] + correction[2] + wetFloor;
  const vr = Math.round(Math.max(minima.vr, normalVr, speed[1] + highWetSpeed));
  const v2Gap = 3 - highWet * (3 - regional.qMinimumV2Gap);
  const v2 = Math.round(Math.max(minima.v2, vr + v2Gap, normalV2, speed[2] + highWetSpeed));
  const uphillMass = (weight - regional.lRefMass) / 20000;
  const uphillDecision = climbUsed
    ? regional.lImprovedV1 + regional.lImprovedV1Mass * uphillMass + regional.lImprovedV1Wind * (head - 1)
    : Math.min(regional.lNormalV1, regional.lNormalV1Base + regional.lNormalV1Mass * uphillMass);
  const wetToga = input.surface === 'Wet' && !input.flexAllowed && climbOption === 0;
  const wetStop = wetToga
    ? Math.max(0, 1 - Math.max(0, input.elevation) / weather.referenceElevation) *
      (weather.wetStopLog + weather.wetTailLogPerTen * tail)
    : 0;
  const dryStop =
    uphillDry * Math.max(0, regional.lStopOffset + regional.lStopMass * uphillMass + regional.lStopImproved * terms.ic);
  const goSlope = equations.go.flex + highWet * (1 - terms.ic) * regional.qGoFlexSlope;
  const stopSlope = equations.stop.flex + highWet * (1 - terms.ic) * regional.qStopFlexSlope;
  const goLog =
    equations.go.ic * terms.ic +
    uphillDry * regional.lGoOffset +
    highWet * (climbUsed ? regional.qGoImproved : regional.qGoNormal);
  const stopLog =
    sum(equations.stop, terms) +
    weather.pressureStopLog * pressureCorrection +
    wetStop +
    dryStop +
    highWet * (climbUsed ? regional.qStopImproved : regional.qStopNormal);

  const stopScale = (flex: number): number => Math.exp(stopLog + stopSlope * flex) * surface.stopFactor;
  const windAdjustedGroundspeed = (speedKt: number): number => Math.max(35, speedKt / sqrtDensity - windCredit);
  const stopCapacity = (flex: number, reserve = 0): number =>
    Math.max(
      minV1,
      Math.floor(
        (145 * Math.sqrt(Math.max(0, (available.asda - reserve) / stopScale(flex))) + windCredit) * sqrtDensity,
      ),
    );
  const target =
    (1 - uphillDry) * speed[0] +
    highWet * (1 - terms.ic) * regional.qNormalVr +
    uphillDry * (uphillDecision + correction[0]);
  const normalTarget = wetToga ? Math.max(target, stopCapacity(0, weather.wetDecisionReserveFt)) : target;
  const v1Target = Math.round(Math.max(minV1, Math.min(vr, normalTarget)));
  const atThrust = (flex: number) => {
    const v1 = Math.min(v1Target, stopCapacity(flex));
    const rotationFactor = (windAdjustedGroundspeed(vr) / windAdjustedGroundspeed(referenceVr)) ** 2;
    const takeoff =
      field.length *
      Math.exp(goLog + goSlope * flex) *
      rotationFactor *
      surface.goFactor *
      (1 + 0.004 * Math.max(0, v1Target - v1));
    const stop = stopScale(flex) * (windAdjustedGroundspeed(v1) / 145) ** 2;
    return { v1, takeoff, stop };
  };
  const toga = atThrust(0);

  const climb = Math.max(0, 1000 * sum(equations.climb, terms) + climbBoost * base.icClimbKgPerKt);
  const rejectGroundspeed = Math.max(35, toga.v1 / sqrtDensity - headwind);
  const energy = Math.max(1, (0.5 * weight * (rejectGroundspeed * 0.514444) ** 2) / 1000000);
  const brake = weight * Math.sqrt(base.energyMJ / energy);
  const tire = weight * (base.tireKt / Math.max(35, vr / sqrtDensity - headwind)) ** 2;
  const mainLimit = Math.min(base.maxWeight, field.limit, climb, brake, tire);

  const wetAltitudeWeight = Math.max(
    0,
    1 -
      Math.max(0, Math.abs(pa - regional.dAltitude) - regional.dAltitudeSpan) /
        (regional.qAltitude - regional.dAltitude),
  );
  const wetRunwayWeight = ramp((regional.dLongRunway - shortest) / (regional.dLongRunway - regional.dUpperFitLength));
  const shortWet = Number(input.surface === 'Wet') * flap2 * wetAltitudeWeight * wetRunwayWeight;
  const shortWetTemp = temperature - regional.dOat + 1.9812 * (pa - regional.dAltitude);
  const wetField =
    (climbOption > 0 ? regional.dFieldImproved : regional.dFieldNormal) +
    (regional.dFieldLength * (shortest - regional.dRefLength)) / 1000 +
    (regional.dFieldWind * (headwind - regional.dHead)) / 10 +
    regional.dFieldTemp * shortWetTemp;
  const wetClimb = climbOption > 0 ? base.maxWeight : regional.dClimbAnchor + regional.dClimbSlope * shortWetTemp;
  const limit = Math.floor(Math.max(0, mainLimit - shortWet * Math.max(0, mainLimit - Math.min(wetField, wetClimb))));

  // Observed dry FLEX residual falls about 1.5 degrees per 10 t. Bound it to the sampled range.
  const flexCorrection = input.surface === 'Dry' ? Math.max(-4, Math.min(1, (214000 - weight) * 0.00015)) : 0;
  const generalFlex =
    sum(equations.flex, terms) +
    flexCorrection -
    wet +
    highWet * (climbUsed ? regional.qImprovedTemp : regional.qNormalTemp);
  const dryFlex =
    regional.lFlexBase +
    regional.lFlexMass * uphillMass +
    terms.ic * (regional.lFlexClimb + regional.lFlexHead * Math.max(0, head));
  const flexCeiling = Math.min(
    base.observedFlexCap,
    isa + base.maxFlex,
    generalFlex - uphillDry * Math.max(0, generalFlex - dryFlex),
  );
  const climbTempRate = Math.max(
    750,
    (-1000 * equations.climb.disa) / 20 - (terms.warm > 0 ? (1000 * equations.climb.warm) / 10 : 0),
  );
  const flexDelta = Math.max(
    0,
    Math.min(
      flexCeiling - temperature,
      flexFromDistance(available.toda, toga.takeoff, goSlope, flatAllowance),
      flexFromDistance(available.tora, toga.takeoff * groundRollFraction, goSlope, flatAllowance),
      // ASDA is enforced by the V1 capacity and by the final runway checks at each candidate thrust.
      (climb - weight) / climbTempRate,
    ),
  );
  const fitsRunway = (takeoff: number, stop: number): boolean =>
    takeoff <= available.toda + 1e-6 && takeoff * groundRollFraction <= available.tora + 1e-6 && stop <= available.asda;
  let flex = 0;
  let selected = toga;
  if (input.flexAllowed && surface.flexAllowed && weight <= limit) {
    const proposed = Math.floor(temperature + flexDelta + 1e-9);
    const minimum = Math.round(base.minFlex + highWet * (regional.qMinFlex - base.minFlex));
    for (let t = proposed; t >= minimum && t - temperature >= 2; t--) {
      const active =
        (base.subFlatFlexFraction * Math.max(0, t - temperature) +
          (1 - base.subFlatFlexFraction) * Math.max(0, t - Math.max(temperature, flatRated))) /
        20;
      const option = atThrust(active);
      if (fitsRunway(option.takeoff, option.stop)) {
        selected = option;
        flex = t;
        break;
      }
    }
  }

  const status = weight > limit ? 'weight' : fitsRunway(selected.takeoff, selected.stop) ? 'ok' : 'distance';
  return {
    status,
    flap,
    packsOn: !terms.off,
    speeds: [selected.v1, vr, v2],
    flex,
    takeoff: selected.takeoff,
    stop: selected.stop,
    limit,
    climbOption,
  };
}

function preferCandidate(next: Candidate, current: Candidate): boolean {
  if (next.status !== 'ok') return current.status !== 'ok' && next.limit > current.limit;
  if (current.status !== 'ok') return true;
  if (next.flex !== current.flex) return next.flex > current.flex;
  // Keep normal speeds when climb optimisation offers no extra usable thrust reduction.
  // For equal FLEX improvements prefer the calibrated full fit to the partial fallback.
  if (next.climbOption !== current.climbOption) return next.climbOption === 0 || current.climbOption === 0.5;
  return next.limit > current.limit;
}

export function calculateA339Takeoff(input: A339TakeoffInput): A339TakeoffEstimate {
  const surface = Object.prototype.hasOwnProperty.call(surfaces, input.surface) ? surfaces[input.surface] : undefined;
  const availableMetres = {
    tora: a339AdjustedDistance(input.tora, input.lineup),
    toda: a339AdjustedDistance(input.toda, input.lineup),
    asda: a339AdjustedDistance(input.asda, input.lineup),
  };
  const available = {
    tora: availableMetres.tora / feetToMetres,
    toda: availableMetres.toda / feetToMetres,
    asda: availableMetres.asda / feetToMetres,
  };
  const shortest = Math.min(available.tora, available.toda, available.asda);
  const pa = (input.elevation + 145442.15 * (1 - (Math.max(500, input.qnh) / 1013.25) ** 0.190263)) / 1000;
  const isa = 15 - 1.9812 * pa;
  const flatRated = Math.max(10, base.flatRatedSea - base.flatRatedLapse * Math.max(0, pa));
  const result: A339TakeoffEstimate = {
    status: 'invalid',
    available: availableMetres,
    pressureAltitude: pa * 1000,
    isa,
    thrustReference: flatRated,
    crosswindLimit: surface?.crosswind ?? 0,
    provisionalSurface: surface?.flexAllowed === false,
  };
  const { weight, cg, temperature, elevation, slope, qnh, headwind, crosswind, flap } = input;
  if (
    !surface ||
    ![
      weight,
      cg,
      temperature,
      elevation,
      slope,
      qnh,
      headwind,
      crosswind,
      input.tora,
      input.toda,
      input.asda,
      shortest,
    ].every(Number.isFinite) ||
    weight < 125000 ||
    cg < 15 ||
    cg > 40 ||
    temperature < -60 ||
    temperature > 60 ||
    qnh < 850 ||
    qnh > 1100 ||
    Math.abs(slope) > 3 ||
    crosswind < 0 ||
    ![0, 1, 2, 3].includes(flap) ||
    shortest <= 0
  )
    return result;
  if (Math.max(pa * 1000, elevation) > base.maxPressureAlt || pa < -2) return { ...result, status: 'altitude' };
  if (headwind < -base.maxTailwind || headwind > base.maxHeadwind || crosswind > surface.crosswind)
    return { ...result, status: 'wind' };

  const chart = planningCurve(pa * 1000, temperature - isa);
  if (weight > base.maxWeight) return { ...result, status: 'weight' };
  // The end of a chart is a coverage boundary, even if the runway is very long.
  if (weight > chart.maxWeight) return { ...result, status: 'coverage' };
  const c: Conditions = {
    chart,
    input,
    surface,
    available,
    shortest,
    pa,
    isa,
    flatRated,
    flatAllowance: Math.max(0, flatRated - temperature),
    sqrtDensity: Math.sqrt(
      Math.max(0.15, ((1 - 0.00687535 * Math.min(18, pa)) ** 5.25588 * 288.15) / (Math.max(-80, temperature) + 273.15)),
    ),
    windCredit: Math.max(0, headwind) * 0.55 + Math.min(0, headwind) * 1.1,
    pressureCorrection: ((pa - elevation / 1000) * Math.max(0, elevation)) / weather.referenceElevation,
  };
  const configurations: Flap[] = flap === 0 ? [1, 2, 3] : [flap as Flap];
  let candidate: Candidate | undefined;
  // An ASDA-limited V1 can make a preliminary field solution fail the final
  // distance check. Try all allowed configurations before switching packs off.
  const packChoices: A339TakeoffInput['packs'][] = input.packs === 'Auto' ? ['On', 'Off'] : [input.packs];
  for (const packs of packChoices) {
    const trial = { ...c, input: { ...input, packs } };
    for (const conf of configurations) {
      for (const option of input.improvedClimb && surface.flexAllowed ? [0, 0.5, 1] : [0]) {
        let proposed = makeCandidate(trial, conf, option);
        // Use the full-thrust fit whenever FLEX is unavailable.
        if (input.flexAllowed && !proposed.flex) {
          proposed = makeCandidate({ ...trial, input: { ...trial.input, flexAllowed: false } }, conf, option);
        }
        if (candidate === undefined || preferCandidate(proposed, candidate)) candidate = proposed;
      }
    }
    if (candidate?.status === 'ok') break;
  }
  return { ...result, status: candidate?.status ?? 'invalid', candidate };
}

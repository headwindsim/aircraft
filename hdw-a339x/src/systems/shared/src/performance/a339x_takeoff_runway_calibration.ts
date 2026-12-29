// SPDX-License-Identifier: GPL-3.0

type FieldLengthPoint = readonly [weightKg: number, fieldLengthMetres: number];

export const chartStructuralLimitKg = 251_000;
const altitudeStepFeet = 2_000;
const maxChartAltitudeFeet = 8_000;
const hotChartIsaDeviationC = 15;

/**
 * Airbus A330-900 / Trent 7000 airport-planning figures 3-3-1-991-017-A01 and
 * 3-3-2-991-017-A01, December 2025, PDF pages 287 and 298.
 * Sampled from the plotted paths at 5 t increments, plus usable upper endpoints.
 * Field lengths are rounded to 5 m. No flap-specific chart is published here.
 */
const curves: readonly (readonly (readonly FieldLengthPoint[])[])[] = [
  [
    // ISA
    [
      // 0 ft
      [155000, 1600],
      [160000, 1625],
      [165000, 1655],
      [170000, 1685],
      [175000, 1715],
      [180000, 1755],
      [185000, 1790],
      [190000, 1825],
      [195000, 1860],
      [200000, 1900],
      [205000, 1935],
      [210000, 1975],
      [215000, 2010],
      [220000, 2075],
      [225000, 2175],
      [230000, 2280],
      [235000, 2435],
      [240000, 2685],
      [245000, 2850],
      [250000, 3045],
      [251000, 3100],
    ],
    [
      // 2000 ft
      [155000, 1640],
      [160000, 1675],
      [165000, 1705],
      [170000, 1740],
      [175000, 1770],
      [180000, 1810],
      [185000, 1845],
      [190000, 1885],
      [195000, 1925],
      [200000, 1960],
      [205000, 2000],
      [210000, 2070],
      [215000, 2175],
      [220000, 2280],
      [225000, 2435],
      [230000, 2680],
      [235000, 2855],
      [240000, 3075],
      [245000, 3375],
      [250000, 4090],
      [251000, 4315],
    ],
    [
      // 4000 ft
      [155000, 1745],
      [160000, 1780],
      [165000, 1815],
      [170000, 1855],
      [175000, 1895],
      [180000, 1935],
      [185000, 1975],
      [190000, 2015],
      [195000, 2055],
      [200000, 2100],
      [205000, 2190],
      [210000, 2300],
      [215000, 2420],
      [220000, 2630],
      [225000, 2885],
      [230000, 3055],
      [235000, 3345],
      [240000, 3780],
      [243200, 4525],
    ],
    [
      // 6000 ft
      [155000, 1790],
      [160000, 1830],
      [165000, 1870],
      [170000, 1910],
      [175000, 1950],
      [180000, 1990],
      [185000, 2035],
      [190000, 2090],
      [195000, 2195],
      [200000, 2315],
      [205000, 2445],
      [210000, 2695],
      [215000, 2925],
      [220000, 3145],
      [225000, 3460],
      [230000, 4130],
      [231800, 4540],
    ],
    [
      // 8000 ft
      [155000, 1850],
      [160000, 1885],
      [165000, 1920],
      [170000, 1965],
      [175000, 2005],
      [180000, 2110],
      [185000, 2230],
      [190000, 2360],
      [195000, 2585],
      [200000, 2845],
      [205000, 3050],
      [210000, 3395],
      [215000, 3850],
      [217700, 4575],
    ],
  ],
  [
    // ISA +15°C
    [
      // 0 ft
      [155000, 1665],
      [160000, 1695],
      [165000, 1730],
      [170000, 1765],
      [175000, 1800],
      [180000, 1835],
      [185000, 1875],
      [190000, 1915],
      [195000, 1950],
      [200000, 1990],
      [205000, 2030],
      [210000, 2075],
      [215000, 2115],
      [220000, 2175],
      [225000, 2270],
      [230000, 2380],
      [235000, 2540],
      [240000, 2800],
      [245000, 2960],
      [250000, 3180],
      [251000, 3235],
    ],
    [
      // 2000 ft
      [155000, 1715],
      [160000, 1755],
      [165000, 1795],
      [170000, 1830],
      [175000, 1870],
      [180000, 1910],
      [185000, 1950],
      [190000, 1990],
      [195000, 2030],
      [200000, 2065],
      [205000, 2105],
      [210000, 2165],
      [215000, 2275],
      [220000, 2390],
      [225000, 2555],
      [230000, 2805],
      [235000, 2985],
      [240000, 3225],
      [245000, 3620],
      [250000, 4565],
    ],
    [
      // 4000 ft
      [155000, 1830],
      [160000, 1865],
      [165000, 1905],
      [170000, 1945],
      [175000, 1985],
      [180000, 2025],
      [185000, 2070],
      [190000, 2115],
      [195000, 2160],
      [200000, 2210],
      [205000, 2285],
      [210000, 2405],
      [215000, 2530],
      [220000, 2750],
      [225000, 3025],
      [230000, 3185],
      [235000, 3490],
      [240000, 4145],
      [241800, 4550],
    ],
    [
      // 6000 ft
      [155000, 1880],
      [160000, 1920],
      [165000, 1960],
      [170000, 2005],
      [175000, 2045],
      [180000, 2085],
      [185000, 2135],
      [190000, 2185],
      [195000, 2295],
      [200000, 2415],
      [205000, 2565],
      [210000, 2810],
      [215000, 3065],
      [220000, 3275],
      [225000, 3615],
      [230000, 4500],
      [230100, 4540],
    ],
    [
      // 8000 ft
      [155000, 1930],
      [160000, 1975],
      [165000, 2020],
      [170000, 2065],
      [175000, 2110],
      [180000, 2200],
      [185000, 2330],
      [190000, 2465],
      [195000, 2695],
      [200000, 2970],
      [205000, 3195],
      [210000, 3540],
      [215000, 4135],
      [216400, 4545],
    ],
  ],
];

export type DryRunwayChartResult =
  | { weightKg: number; isaDeviationC: number; pressureAltitudeFeet: number }
  | {
      reason: 'pressure altitude' | 'temperature' | 'field length';
      isaDeviationC: number;
      pressureAltitudeFeet: number;
    };

function interpolate(from: number, to: number, fraction: number): number {
  return from + (to - from) * fraction;
}

function weightAtLength(points: readonly FieldLengthPoint[], lengthMetres: number): number | undefined {
  const upperIndex = points.findIndex((point) => point[1] >= lengthMetres);
  if (upperIndex === 0) {
    return points[0][1] === lengthMetres ? points[0][0] : undefined;
  }
  if (upperIndex === -1) {
    const upperWeight = points[points.length - 1][0];
    return upperWeight === chartStructuralLimitKg ? upperWeight : undefined;
  }

  const [lowWeight, lowLength] = points[upperIndex - 1];
  const [highWeight, highLength] = points[upperIndex];
  return interpolate(lowWeight, highWeight, (lengthMetres - lowLength) / (highLength - lowLength));
}

function weightAtAltitude(
  temperatureCurves: readonly (readonly FieldLengthPoint[])[],
  lengthMetres: number,
  altitudeFeet: number,
): number | undefined {
  const row = altitudeFeet / altitudeStepFeet;
  const lowerIndex = Math.floor(row);
  const lower = weightAtLength(temperatureCurves[lowerIndex], lengthMetres);
  if (lower === undefined || row === lowerIndex) {
    return lower;
  }

  const upper = weightAtLength(temperatureCurves[lowerIndex + 1], lengthMetres);
  return upper === undefined ? undefined : interpolate(lower, upper, row - lowerIndex);
}

/**
 * Planning weight limit before simulator-specific corrections. Inputs use pressure altitude
 * and field length. The 0.5°C tolerance permits whole-degree temperatures at chart boundaries.
 */
export function estimateDryRunwayChartLimit(
  lengthMetres: number,
  pressureAltitudeFeet: number,
  temperatureC: number,
): DryRunwayChartResult {
  const isaDeviationC = temperatureC - (15 - pressureAltitudeFeet * 0.0019812);
  const conditions = { isaDeviationC, pressureAltitudeFeet };
  if (
    !Number.isFinite(pressureAltitudeFeet) ||
    pressureAltitudeFeet < 0 ||
    pressureAltitudeFeet > maxChartAltitudeFeet
  ) {
    return { ...conditions, reason: 'pressure altitude' };
  }
  if (!Number.isFinite(isaDeviationC) || isaDeviationC < -0.5 || isaDeviationC > hotChartIsaDeviationC + 0.5) {
    return { ...conditions, reason: 'temperature' };
  }
  if (!Number.isFinite(lengthMetres) || lengthMetres <= 0) {
    return { ...conditions, reason: 'field length' };
  }

  if (isaDeviationC <= 0 || isaDeviationC >= hotChartIsaDeviationC) {
    const curve = curves[isaDeviationC <= 0 ? 0 : 1];
    const weightKg = weightAtAltitude(curve, lengthMetres, pressureAltitudeFeet);
    return weightKg === undefined ? { ...conditions, reason: 'field length' } : { ...conditions, weightKg };
  }

  const isaWeight = weightAtAltitude(curves[0], lengthMetres, pressureAltitudeFeet);
  const hotWeight = weightAtAltitude(curves[1], lengthMetres, pressureAltitudeFeet);
  if (isaWeight === undefined || hotWeight === undefined) {
    return { ...conditions, reason: 'field length' };
  }
  return { ...conditions, weightKg: interpolate(isaWeight, hotWeight, isaDeviationC / hotChartIsaDeviationC) };
}

function fieldLengthAtWeight(points: readonly FieldLengthPoint[], weightKg: number): number | undefined {
  const upperIndex = points.findIndex(([weight]) => weight >= weightKg);
  if (upperIndex === -1 || weightKg < points[0][0]) {
    return undefined;
  }
  const [upperWeight, upperLength] = points[upperIndex];
  if (weightKg === upperWeight) {
    return upperLength;
  }
  const [lowerWeight, lowerLength] = points[upperIndex - 1];
  return interpolate(lowerLength, upperLength, (weightKg - lowerWeight) / (upperWeight - lowerWeight));
}

function fieldLengthAtAltitude(
  temperatureCurves: readonly (readonly FieldLengthPoint[])[],
  weightKg: number,
  altitudeFeet: number,
): number | undefined {
  const row = altitudeFeet / altitudeStepFeet;
  const lowerIndex = Math.floor(row);
  const lower = fieldLengthAtWeight(temperatureCurves[lowerIndex], weightKg);
  if (lower === undefined || row === lowerIndex) {
    return lower;
  }
  const upper = fieldLengthAtWeight(temperatureCurves[lowerIndex + 1], weightKg);
  return upper === undefined ? undefined : interpolate(lower, upper, row - lowerIndex);
}

/**
 * Required field length at a fixed weight on the Airbus planning curves.
 * Interpolate distances at the same weight before fitting simulator corrections.
 */
export function estimateDryRunwayChartFieldLength(
  weightKg: number,
  pressureAltitudeFeet: number,
  temperatureC: number,
): number | undefined {
  const isaDeviationC = temperatureC - (15 - pressureAltitudeFeet * 0.0019812);
  if (
    ![weightKg, pressureAltitudeFeet, isaDeviationC].every(Number.isFinite) ||
    pressureAltitudeFeet < 0 ||
    pressureAltitudeFeet > maxChartAltitudeFeet ||
    isaDeviationC < -0.5 ||
    isaDeviationC > hotChartIsaDeviationC + 0.5
  ) {
    return undefined;
  }
  if (isaDeviationC <= 0 || isaDeviationC >= hotChartIsaDeviationC) {
    return fieldLengthAtAltitude(curves[isaDeviationC <= 0 ? 0 : 1], weightKg, pressureAltitudeFeet);
  }
  const isaLength = fieldLengthAtAltitude(curves[0], weightKg, pressureAltitudeFeet);
  const hotLength = fieldLengthAtAltitude(curves[1], weightKg, pressureAltitudeFeet);
  return isaLength === undefined || hotLength === undefined
    ? undefined
    : interpolate(isaLength, hotLength, isaDeviationC / hotChartIsaDeviationC);
}

/**
 * Simulator baseline. Blend the same four rows as the strict chart lookup above.
 * The curves end at different weights. Hold each row at its sampled endpoint while
 * blending, and cap the solution at the interpolated end weight. Never extend the
 * very steep final segment. The caller handles conditions outside the chart.
 */
export function planningCurve(pressureAltitudeFeet: number, isaDeviationC: number) {
  const altitude = Math.max(0, Math.min(maxChartAltitudeFeet, pressureAltitudeFeet));
  const deviation = Math.max(0, Math.min(hotChartIsaDeviationC, isaDeviationC));
  const row = altitude / altitudeStepFeet;
  const blend = (value: (points: readonly FieldLengthPoint[]) => number): number => {
    const atAltitude = (table: (typeof curves)[number]) =>
      interpolate(value(table[Math.floor(row)]), value(table[Math.ceil(row)]), row - Math.floor(row));
    return interpolate(atAltitude(curves[0]), atAltitude(curves[1]), deviation / hotChartIsaDeviationC);
  };
  const minWeight = curves[0][0][0][0];
  const maxWeight = blend((points) => points[points.length - 1][0]);
  function metres(weightKg: number): number {
    const mass = Math.max(minWeight, weightKg);
    return blend((points) => fieldLengthAtWeight(points, mass) ?? points[points.length - 1][1]);
  }
  return { altitude, deviation, minWeight, maxWeight, metres };
}

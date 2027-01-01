// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

/** Gallons in each tank. The outer and inner values are for one side, both sides get the same. */
export interface A330FuelDistribution {
  inner: number;
  outer: number;
  center: number;
  trim: number;
}

/** Fuel in each inner tank before the outer tanks are filled, in kg */
const INNER_FIRST_STEP_KG = 4_500;

/** Total fuel from which the trim tank is filled, in kg */
const TRIM_START_TOTAL_KG = 23_900;

/** Fuel in the trim tank as long as the center tank is empty, in kg */
const TRIM_FIRST_STEP_KG = 3_600;

/** Fuel in each inner tank before the outer tanks are filled for aircraft without a trim tank, in gallons */
const INNER_FIRST_STEP_GALLONS = 1_480;

/**
 * Distributes the fuel to the tanks in the order of the automatic refuelling of the A330:
 *
 * 1. Inner tanks up to 4 500 kg each
 * 2. Outer tanks until they are full
 * 3. Inner tanks up to a total of 23 900 kg
 * 4. Trim tank up to 3 600 kg
 * 5. Inner tanks until they are full
 * 6. Center tank and the rest of the trim tank at the same time, both are full together
 *
 * Aircraft without a trim tank skip step 3 and 4. The steps depend on the weight, so the result depends on the density.
 * @param total fuel in all tanks, in gallons
 * @param capacity of the tanks, in gallons. The capacity of the trim tank is 0 if the aircraft does not have one.
 * @param kgPerGallon density of the fuel
 */
export function getA330RefuelDistribution(
  total: number,
  capacity: A330FuelDistribution,
  kgPerGallon: number,
): A330FuelDistribution {
  const hasTrimTank = capacity.trim > 0;
  const result: A330FuelDistribution = { inner: 0, outer: 0, center: 0, trim: 0 };
  let remaining = Math.max(total, 0);

  /** Fills both tanks of a pair up to the limit per tank */
  const fillPair = (tank: 'inner' | 'outer', limit: number) => {
    const added = Math.min(Math.max(Math.min(limit, capacity[tank]) - result[tank], 0), remaining / 2);
    result[tank] += added;
    remaining -= added * 2;
  };

  fillPair('inner', hasTrimTank ? INNER_FIRST_STEP_KG / kgPerGallon : INNER_FIRST_STEP_GALLONS);
  fillPair('outer', capacity.outer);

  if (hasTrimTank) {
    fillPair('inner', TRIM_START_TOTAL_KG / kgPerGallon / 2 - result.outer);

    result.trim = Math.min(TRIM_FIRST_STEP_KG / kgPerGallon, capacity.trim, remaining);
    remaining -= result.trim;
  }

  fillPair('inner', capacity.inner);

  const trimLeft = capacity.trim - result.trim;
  const spaceLeft = capacity.center + trimLeft;
  const lastStep = Math.min(remaining, spaceLeft);
  if (lastStep > 0) {
    result.center = (lastStep * capacity.center) / spaceLeft;
    result.trim += (lastStep * trimLeft) / spaceLeft;
  }

  return result;
}

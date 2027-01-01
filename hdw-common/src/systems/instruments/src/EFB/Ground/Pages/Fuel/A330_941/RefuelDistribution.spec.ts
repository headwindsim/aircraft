// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { describe, expect, it } from 'vitest';
import { A330FuelDistribution, getA330RefuelDistribution } from './RefuelDistribution';

/** 0.8 kg/l */
const DENSITY = 3.0283;
const A339X: A330FuelDistribution = { inner: 11_095, outer: 964, center: 10_979, trim: 1_646 };
const A333X: A330FuelDistribution = { inner: 11_095, outer: 964, center: 12_625, trim: 0 };

const inKg = (totalKg: number, density = DENSITY): A330FuelDistribution => {
  const gallons = getA330RefuelDistribution(totalKg / density, A339X, density);
  return {
    inner: gallons.inner * density,
    outer: gallons.outer * density,
    center: gallons.center * density,
    trim: gallons.trim * density,
  };
};

const sum = (d: A330FuelDistribution) => d.inner * 2 + d.outer * 2 + d.center + d.trim;

describe('getA330RefuelDistribution', () => {
  it('fills the tanks in the order of the real aircraft', () => {
    expect(inKg(9_000)).toEqual({ inner: 4_500, outer: 0, center: 0, trim: 0 });

    const outersFilling = inKg(12_000);
    expect(outersFilling.inner).toBeCloseTo(4_500);
    expect(outersFilling.outer).toBeCloseTo(1_500);

    const beforeTrim = inKg(23_900);
    expect(beforeTrim.outer).toBeCloseTo(964 * DENSITY);
    expect(beforeTrim.trim).toBeCloseTo(0);

    const trimFilling = inKg(25_900);
    expect(trimFilling.trim).toBeCloseTo(2_000);
    expect(trimFilling.inner).toBeCloseTo(beforeTrim.inner);

    const wingFilling = inKg(60_000);
    expect(wingFilling.trim).toBeCloseTo(3_600);
    expect(wingFilling.center).toBe(0);
  });

  it('fills the center and the trim tank together', () => {
    const almostFull = inKg(100_000);
    expect(almostFull.inner).toBeCloseTo(11_095 * DENSITY);
    expect(almostFull.center).toBeGreaterThan(20_000);
    expect(almostFull.trim).toBeGreaterThan(3_600);
    expect(almostFull.trim).toBeLessThan(1_646 * DENSITY);

    const full = getA330RefuelDistribution(36_743, A339X, DENSITY);
    expect(full.center).toBeCloseTo(10_979);
    expect(full.trim).toBeCloseTo(1_646);
  });

  it('never loses fuel, never overfills a tank and never takes fuel out of a tank', () => {
    for (const capacity of [A339X, A333X]) {
      for (const density of [2.9, DENSITY, 3.2]) {
        let last: A330FuelDistribution = { inner: 0, outer: 0, center: 0, trim: 0 };
        for (let total = 0; total <= 36_743; total += 50) {
          const now = getA330RefuelDistribution(total, capacity, density);
          expect(sum(now)).toBeCloseTo(total);
          for (const tank of ['inner', 'outer', 'center', 'trim'] as const) {
            expect(now[tank]).toBeLessThanOrEqual(capacity[tank] + 1e-6);
            expect(now[tank]).toBeGreaterThanOrEqual(last[tank] - 1e-6);
          }
          last = now;
        }
      }
    }
  });

  it('ignores fuel that does not fit', () => {
    expect(sum(getA330RefuelDistribution(40_000, A339X, DENSITY))).toBeCloseTo(36_743);
    expect(sum(getA330RefuelDistribution(-5, A339X, DENSITY))).toBe(0);
  });

  it('keeps the steps of aircraft without a trim tank', () => {
    expect(getA330RefuelDistribution(2_960, A333X, DENSITY)).toEqual({ inner: 1_480, outer: 0, center: 0, trim: 0 });
    expect(getA330RefuelDistribution(4_888, A333X, DENSITY)).toEqual({ inner: 1_480, outer: 964, center: 0, trim: 0 });
    expect(getA330RefuelDistribution(24_618, A333X, DENSITY).center).toBeCloseTo(500);
  });
});

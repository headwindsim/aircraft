// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { beforeEach, describe, expect, it } from 'vitest';
import { FuelTemperature, FuelTemperatureInput, WingAndTrimTanks } from './FuelTemperature';

const FULL: WingAndTrimTanks = {
  leftOuter: 2_900,
  leftInner: 30_000,
  rightInner: 30_000,
  rightOuter: 2_900,
  trim: 4_000,
};

const HOUR = 3600;

describe('FuelTemperature', () => {
  let fuel: FuelTemperature;
  let quantities: WingAndTrimTanks;

  const update = (change: Partial<FuelTemperatureInput> = {}) => ({
    ...fuel.update({ onGround: false, deltaTime: 0, totalAirTemperature: -25, quantities, ...change }),
  });

  /** Parks with fuel of 15 °C */
  const park = () => update({ onGround: true, totalAirTemperature: 15 });

  const cruise = (hours: number, totalAirTemperature = -25) => {
    for (let second = 0; second < hours * HOUR; second += 10) {
      update({ deltaTime: 10, totalAirTemperature });
    }
    return update({ totalAirTemperature });
  };

  beforeEach(() => {
    fuel = new FuelTemperature();
    quantities = { ...FULL };
  });

  it('starts with the air temperature on the ground', () => {
    expect(Object.values(park())).toEqual([15, 15, 15, 15, 15]);
  });

  it('starts between the departure and the air temperature in flight', () => {
    expect(Object.values(update())).toEqual([-5, -5, -5, -5, -5]);
  });

  it('cools the inner tanks with about 3 °C per hour in a normal cruise', () => {
    park();
    const { leftInner, rightInner } = cruise(5);
    expect(15 - leftInner).toBeGreaterThan(5 * 2.5);
    expect(15 - leftInner).toBeLessThan(5 * 4);
    expect(rightInner).toBe(leftInner);
  });

  it('never cools faster than 12 °C per hour in very cold air', () => {
    park();
    const { leftOuter, leftInner, trim } = cruise(1, -45);
    expect(15 - leftOuter).toBeLessThan(12);
    expect(15 - trim).toBeLessThan(12);
    expect(leftInner).toBeGreaterThan(leftOuter);
  });

  it('never gets colder than the air', () => {
    park();
    const { leftOuter, leftInner } = cruise(100);
    expect(leftOuter).toBeCloseTo(-25, 1);
    expect(leftInner).toBeCloseTo(-25, 1);
  });

  it('does not depend on the length of the steps', () => {
    park();
    const small = cruise(2);
    fuel = new FuelTemperature();
    park();
    const big = update({ deltaTime: 2 * HOUR });
    expect(big.leftInner).toBeCloseTo(small.leftInner, 6);
  });

  it('ignores a clock that goes back', () => {
    park();
    expect(update({ deltaTime: -1000 }).leftInner).toBe(15);
  });

  it('mixes new fuel on the ground', () => {
    park();
    quantities = { ...FULL, leftInner: 10_000, rightInner: 0 };
    update({ onGround: true, totalAirTemperature: 15 });
    quantities = { ...FULL, leftInner: 20_000, rightInner: 20_000 };
    const { leftInner, rightInner, trim } = update({ onGround: true, totalAirTemperature: 35 });
    expect(leftInner).toBeCloseTo(25);
    expect(rightInner).toBeCloseTo(35);
    expect(trim).toBe(15);
  });

  it('gives an empty trim tank the temperature of the inner tanks', () => {
    quantities.trim = 0;
    park();
    const { leftInner } = cruise(3);
    quantities = { ...quantities, trim: 2_000, leftInner: 29_000, rightInner: 29_000 };
    expect(update().trim).toBeCloseTo(leftInner);
  });

  it('cools an inner tank with the fuel of its outer tank', () => {
    park();
    const before = cruise(3);
    quantities = { ...quantities, leftOuter: 0, leftInner: 32_900 };
    const after = update();
    expect(after.leftInner).toBeCloseTo((30_000 * before.leftInner + 2_900 * before.leftOuter) / 32_900);
    expect(after.rightInner).toBe(before.rightInner);
  });

  it('cools the inner tanks with the fuel of the trim tank', () => {
    park();
    const before = cruise(3);
    quantities = { ...quantities, trim: 0, leftInner: 32_000, rightInner: 32_000 };
    const after = update();
    expect(after.leftInner).toBeCloseTo((30_000 * before.leftInner + 2_000 * before.trim) / 32_000);
    expect(after.rightInner).toBeCloseTo(after.leftInner);
    expect(after.trim).toBe(before.trim);
  });

  it('keeps the temperature when fuel is burned', () => {
    park();
    quantities = { ...quantities, leftInner: 20_000, rightInner: 20_000 };
    expect(update().leftInner).toBe(15);
  });
});

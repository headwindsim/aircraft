// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { describe, expect, it } from 'vitest';
import { getMainFuelPumpPower, MainFuelPumpPowerInput } from './MainFuelPumpPower';

/** Left 1, left 2, right 1, right 2 */
const getPower = (change: Partial<MainFuelPumpPowerInput> = {}): boolean[] => {
  const power = getMainFuelPumpPower({
    isAc2Powered: true,
    isDc1Powered: true,
    isDc2Powered: true,
    isDcEssPowered: true,
    isOnBatteries: false,
    isLeftPump2Running: true,
    ...change,
  });
  return [power.leftPump1, power.leftPump2, power.rightPump1, power.rightPump2];
};

const EMERGENCY_GENERATOR = { isAc2Powered: false, isDc1Powered: false, isDc2Powered: false };

describe('getMainFuelPumpPower', () => {
  it('supplies all pumps in normal operation', () => {
    expect(getPower()).toEqual([true, true, true, true]);
    expect(getPower({ isLeftPump2Running: false })).toEqual([true, true, true, true]);
  });

  it('loses the pumps of a failed bus', () => {
    expect(getPower({ isAc2Powered: false })).toEqual([false, true, false, true]);
    expect(getPower({ isDc2Powered: false })).toEqual([false, true, false, true]);
    expect(getPower({ isDc1Powered: false })).toEqual([true, true, true, false]);
    expect(getPower({ isDcEssPowered: false })).toEqual([true, false, true, false]);
  });

  it('keeps one pump with the emergency generator', () => {
    expect(getPower(EMERGENCY_GENERATOR)).toEqual([false, true, false, false]);
  });

  it('replaces left pump 2 with right pump 2', () => {
    expect(getPower({ ...EMERGENCY_GENERATOR, isLeftPump2Running: false })[3]).toBe(true);
  });

  it('supplies no pump from the batteries', () => {
    expect(getPower({ ...EMERGENCY_GENERATOR, isOnBatteries: true })).toEqual([false, false, false, false]);
    expect(getPower({ ...EMERGENCY_GENERATOR, isOnBatteries: true, isLeftPump2Running: false })[3]).toBe(false);
  });
});

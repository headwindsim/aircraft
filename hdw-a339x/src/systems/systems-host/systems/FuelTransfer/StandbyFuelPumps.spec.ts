// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { describe, expect, it } from 'vitest';
import { isStandbyFuelPumpOn, StandbyFuelPumpInput } from './StandbyFuelPumps';

const isOn = (change: Partial<StandbyFuelPumpInput> = {}) =>
  isStandbyFuelPumpOn({
    mainPumpsOn: [true, true],
    mainPumpsRunning: [true, true],
    isPowered: true,
    onGround: false,
    engineMasterOn: true,
    isFedByOtherSide: false,
    ...change,
  });

describe('isStandbyFuelPumpOn', () => {
  it('is off while both main pumps run', () => {
    expect(isOn()).toBe(false);
    expect(isOn({ onGround: true })).toBe(false);
  });

  it('replaces each main pump that is off', () => {
    expect(isOn({ mainPumpsOn: [false, true], mainPumpsRunning: [false, true] })).toBe(true);
    expect(isOn({ mainPumpsOn: [true, false], mainPumpsRunning: [true, false] })).toBe(true);
    expect(isOn({ mainPumpsOn: [false, false], mainPumpsRunning: [false, false] })).toBe(true);
  });

  it('replaces a main pump that is on but does not run', () => {
    expect(isOn({ mainPumpsRunning: [true, false] })).toBe(true);
  });

  it('needs power', () => {
    expect(isOn({ mainPumpsOn: [false, false], mainPumpsRunning: [false, false], isPowered: false })).toBe(false);
  });

  it('is off at the gate together with the main pumps', () => {
    const parked = { onGround: true, engineMasterOn: false, mainPumpsRunning: [false, false] } as const;

    expect(isOn({ ...parked, mainPumpsOn: [false, false] })).toBe(false);
    expect(isOn({ ...parked, mainPumpsOn: [true, false] })).toBe(true);
  });

  it('is off while the other side feeds both engines to correct an imbalance', () => {
    const fed = { isFedByOtherSide: true, mainPumpsRunning: [false, false] } as const;

    expect(isOn({ ...fed, mainPumpsOn: [false, false] })).toBe(false);
    expect(isOn({ ...fed, mainPumpsOn: [true, false] })).toBe(true);
    expect(isOn({ ...fed, mainPumpsOn: [false, false], isFedByOtherSide: false })).toBe(true);
  });

  it('keeps an engine running on the ground', () => {
    expect(isOn({ onGround: true, mainPumpsOn: [false, false], mainPumpsRunning: [false, false] })).toBe(true);
  });

  it('runs after an engine failure in flight', () => {
    expect(isOn({ engineMasterOn: false, mainPumpsOn: [false, false], mainPumpsRunning: [false, false] })).toBe(true);
  });
});

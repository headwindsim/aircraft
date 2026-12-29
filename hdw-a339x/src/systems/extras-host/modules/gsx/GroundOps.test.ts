// SPDX-License-Identifier: GPL-3.0
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NXDataStore } from '@flybywiresim/fbw-sdk';
import { GroundOps, atTarget } from './GroundOps';
import { zeroUpliftChoice } from './ZeroUplift';

describe('GSX A339X ground services', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('only accepts unique enabled zero-load and fuel completion options', () => {
    const zero = 'Refueling: 0 kg loaded';
    const menu = ['Complete now', 'Abort service', 'Back'];
    expect(zeroUpliftChoice(menu, [], true, 'Service in progress')).toBe(0);
    expect(zeroUpliftChoice(menu, [], false, 'Service in progress')).toBe(-1);
    expect(zeroUpliftChoice(menu, [], true, 'Boarding')).toBe(-1);
    expect(zeroUpliftChoice(menu, [true], true, 'Service in progress')).toBe(-1);
    expect(zeroUpliftChoice(['GPU', zero], [], false, '')).toBe(1);
    expect(zeroUpliftChoice([zero, zero], [], false, '')).toBe(-1);
    expect(zeroUpliftChoice([zero], [true], false, '')).toBe(-1);
    expect(zeroUpliftChoice(['Refueling: 10 kg loaded'], [], false, '')).toBe(-1);
    expect(zeroUpliftChoice(['Complete now'], [], true, 'Boarding')).toBe(-1);
    expect(zeroUpliftChoice(['Cancel', 'Complete now'], [], true, 'Refueling')).toBe(1);
  });

  it('checks individual tanks even when the total matches', () => {
    vi.spyOn(SimVar, 'GetSimVarValue').mockImplementation((name) => (name.includes('CENTER QUANTITY') ? 1 : 0));
    expect(atTarget()).toBe(false);
  });

  it('groups both loaders, ignores a held request and protects moving doors and an unparked aircraft', () => {
    vi.useFakeTimers();
    vi.spyOn(NXDataStore, 'getLegacy').mockReturnValue('1');
    const vars = {
      'L:FSDT_GSX_COUATL_STARTED': 1,
      'SIM ON GROUND': 1,
      'L:A32NX_PARK_BRAKE_LEVER_POS': 1,
      'L:FSDT_GSX_BOARDING_STATE': 5,
      'L:FSDT_GSX_AIRCRAFT_CARGO_1_TOGGLE': 1,
      'L:FSDT_GSX_AIRCRAFT_CARGO_2_TOGGLE': 1,
      'L:FSDT_GSX_AIRCRAFT_EXIT_4_TOGGLE': 1,
      'INTERACTIVE POINT OPEN:2': 0.4,
    };
    vi.spyOn(SimVar, 'GetSimVarValue').mockImplementation((name) => vars[name] ?? 0);
    const write = vi.spyOn(SimVar, 'SetSimVarValue').mockResolvedValue(undefined);
    const ops = new GroundOps();
    ops.update();
    vi.advanceTimersByTime(500);
    ops.update();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('K:TOGGLE_AIRCRAFT_EXIT', 'enum', 5);
    vars['SIM ON GROUND'] = 0;
    vars['L:FSDT_GSX_AIRCRAFT_EXIT_1_TOGGLE'] = 1;
    vi.advanceTimersByTime(500);
    ops.update();
    expect(write).toHaveBeenCalledTimes(1);
  });
});

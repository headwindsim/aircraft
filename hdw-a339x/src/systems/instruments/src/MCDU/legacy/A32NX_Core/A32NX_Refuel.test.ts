// SPDX-License-Identifier: GPL-3.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { A32NX_Refuel } from './A32NX_Refuel';

const started = 'L:A32NX_REFUEL_STARTED_BY_USR';
const center = 'FUEL TANK CENTER QUANTITY';
const left = 'FUEL TANK LEFT MAIN QUANTITY';
const right = 'FUEL TANK RIGHT MAIN QUANTITY';

function setup(rate: number) {
  const values: Record<string, number> = {
    [started]: 1,
    'L:A32NX_EFB_REFUEL_RATE_SETTING': rate,
    'SIM ON GROUND': 1,
    'L:A32NX_ELEC_DC_2_BUS_IS_POWERED': 1,
  };
  vi.spyOn(SimVar, 'GetSimVarValue').mockImplementation((name) => values[name] ?? 0);
  // Queue writes without echoing them into the simulator's readback.
  const write = vi.spyOn(SimVar, 'SetSimVarValue').mockResolvedValue(undefined);
  const controller = new A32NX_Refuel();
  return { values, write, controller };
}

describe('A339X refuel completion', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([0, 1, 2])('waits for both inner tanks to confirm the final write at rate %i', (rate) => {
    const { values, write, controller } = setup(rate);
    const target = 10843.86648;
    values['L:A32NX_FUEL_LEFT_MAIN_DESIRED'] = target;
    values['L:A32NX_FUEL_RIGHT_MAIN_DESIRED'] = target;
    values[left] = target - 0.4;
    values[right] = target - 0.4;
    controller.update(150);
    expect(write).toHaveBeenCalledWith(left, 'Gallons', target);
    expect(write).not.toHaveBeenCalledWith(started, 'Bool', false);
    values[left] = Math.fround(target);
    controller.update(150);
    expect(write).not.toHaveBeenCalledWith(started, 'Bool', false);
    values[right] = Math.fround(target);
    write.mockClear();
    controller.update(150);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(started, 'Bool', false);
  });

  it('drains the last fraction of a gallon before completing', () => {
    const { values, write, controller } = setup(0);
    values[center] = 3.5;
    controller.update(150);
    expect(write).not.toHaveBeenCalledWith(started, 'Bool', false);
    values[center] = 0.7;
    controller.update(150);
    expect(write).toHaveBeenCalledWith(center, 'Gallons', 0);
    expect(write).not.toHaveBeenCalledWith(started, 'Bool', false);
    values[center] = 0;
    controller.update(150);
    expect(write).toHaveBeenCalledWith(started, 'Bool', false);
  });
});

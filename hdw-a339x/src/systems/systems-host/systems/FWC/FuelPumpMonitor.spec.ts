// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { beforeEach, describe, expect, it } from 'vitest';
import { FuelPumpMonitor, FuelPumpMonitorInput } from './FuelPumpMonitor';

describe('FuelPumpMonitor', () => {
  let monitor: FuelPumpMonitor;

  /** @returns low pressure of all wing pumps, pump 1, pump 2 */
  const getAlerts = (change: Partial<FuelPumpMonitorInput> = {}, seconds = 3): boolean[] => {
    for (let i = 0; i < seconds * 10; i++) {
      monitor.update(
        {
          mainPumpsOn: [true, true],
          mainPumpsRunning: [true, true],
          standbyPumpRunning: false,
          elecEmergency: false,
          ...change,
        },
        100,
      );
    }
    return [monitor.wingPumpsLowPressure.get(), monitor.pump1LowPressure.get(), monitor.pump2LowPressure.get()];
  };

  beforeEach(() => {
    monitor = new FuelPumpMonitor();
  });

  it('is quiet while the main pumps run', () => {
    expect(getAlerts()).toEqual([false, false, false]);
  });

  it('reports a main pump that is on but does not run', () => {
    expect(getAlerts({ mainPumpsRunning: [false, true], standbyPumpRunning: true })).toEqual([false, true, false]);
    expect(getAlerts({ mainPumpsRunning: [true, false], standbyPumpRunning: true })).toEqual([false, false, true]);
  });

  it('does not report a main pump that is off', () => {
    const off = { mainPumpsOn: [false, true], mainPumpsRunning: [false, true], standbyPumpRunning: true } as const;

    expect(getAlerts(off)).toEqual([false, false, false]);
  });

  it('only reports all pumps together when no pump runs', () => {
    expect(getAlerts({ mainPumpsRunning: [false, false] })).toEqual([true, false, false]);
    expect(getAlerts({ mainPumpsOn: [false, false], mainPumpsRunning: [false, false] })).toEqual([true, false, false]);
  });

  it('waits for the standby pump', () => {
    expect(getAlerts({ mainPumpsRunning: [false, false] }, 1)).toEqual([false, false, false]);
    expect(getAlerts({ mainPumpsRunning: [false, false], standbyPumpRunning: true })[0]).toBe(false);
  });

  it('leaves the electrical emergency configuration to its own alert', () => {
    expect(getAlerts({ mainPumpsRunning: [false, false], elecEmergency: true })).toEqual([false, false, false]);
    expect(getAlerts({ mainPumpsRunning: [false, true], elecEmergency: true })).toEqual([false, false, false]);
  });
});

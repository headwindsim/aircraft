// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { beforeEach, describe, expect, it } from 'vitest';
import { TrimTankControl, TrimTankControlInput } from './TrimTankControl';

const CRUISE: TrimTankControlInput = {
  onGround: false,
  gearRetracted: true,
  slatsRetracted: true,
  altitude: 37_000,
  centerOfGravity: 30,
  grossWeight: 200_000,
  timeToDestination: 5 * 3600,
  manualCenterTransfer: false,
  centerTank: 0,
  leftInnerTank: 20_000,
  rightInnerTank: 20_000,
  trimTank: 3_600,
  centerTankCapacity: 33_200,
  innerTankCapacity: 33_600,
  trimTankCapacity: 4_985,
};

/** Names of the open valves */
const open = (valves: object) =>
  Object.entries(valves)
    .filter(([, isOpen]) => isOpen)
    .map(([name]) => name);

describe('TrimTankControl', () => {
  let control: TrimTankControl;
  const update = (change: Partial<TrimTankControlInput> = {}) => open(control.update({ ...CRUISE, ...change }));

  beforeEach(() => {
    control = new TrimTankControl();
  });

  describe('target', () => {
    it('follows the curve of the manual', () => {
      expect(TrimTankControl.getTarget(230_000)).toBeCloseTo(36.9);
      expect(TrimTankControl.getTarget(199_000)).toBeCloseTo(37.95);
      expect(TrimTankControl.getTarget(168_000)).toBeCloseTo(39);
      expect(TrimTankControl.getTarget(130_000)).toBeCloseTo(38.9);
      expect(TrimTankControl.getTarget(260_000)).toBeCloseTo(31.2);
    });
  });

  describe('no transfer', () => {
    it('on the ground', () => {
      expect(update({ onGround: true })).toEqual([]);
    });

    it('after takeoff until gear and slats are retracted', () => {
      expect(update({ gearRetracted: false, slatsRetracted: false, leftInnerTank: 3_000 })).toEqual([]);
      expect(update({ gearRetracted: true, slatsRetracted: false, leftInnerTank: 3_000 })).toEqual([]);
      expect(update({ leftInnerTank: 3_000, rightInnerTank: 3_000 })).toEqual(['trimToLeftInner', 'trimToRightInner']);
    });

    it('with the gear down for the landing', () => {
      update();
      update({ altitude: 24_000 });
      expect(update({ altitude: 5_000, slatsRetracted: false })).toEqual(['trimToLeftInner', 'trimToRightInner']);
      expect(update({ altitude: 2_000, slatsRetracted: false, gearRetracted: false })).toEqual([]);
    });

    it('in the climb through FL 245', () => {
      for (let altitude = 1_500; altitude <= 25_500; altitude += 500) {
        expect(update({ altitude })).toEqual([]);
      }
    });
  });

  describe('aft transfer', () => {
    it('starts above FL 255', () => {
      expect(update({ altitude: 25_400 })).toEqual([]);
      expect(update({ altitude: 25_600 })).toEqual(['leftInnerToTrim', 'rightInnerToTrim']);
    });

    it('takes the fuel from the center tank as long as it has some', () => {
      expect(update({ centerTank: 5_000 })).toEqual(['centerToTrim']);
      expect(update({ centerTank: 50 })).toEqual(['leftInnerToTrim', 'rightInnerToTrim']);
    });

    it.each([
      [
        'the center of gravity is 0.5 % ahead of the target',
        { centerOfGravity: TrimTankControl.getTarget(200_000) - 0.5 },
      ],
      ['the trim tank is full', { trimTank: 4_980 }],
      ['an inner tank gets low', { leftInnerTank: 6_250, rightInnerTank: 6_300 }],
      ['the crew transfers fuel from the center tank by hand', { manualCenterTransfer: true }],
    ])('stops when %s and is done only once', (_, change) => {
      expect(update()).toHaveLength(2);
      expect(update(change)).toEqual([]);
      expect(update({ trimTank: 3_600 })).toEqual([]);
    });

    it('is done again if the center of gravity is far ahead of the target and the trim tank has little fuel', () => {
      update();
      update({ trimTank: 4_980 });
      expect(update({ trimTank: 2_900, centerOfGravity: 36.5 })).toEqual([]);
      expect(update({ trimTank: 2_900, centerOfGravity: 35 })).toHaveLength(2);
    });

    it('stops on the side with less fuel until both are equal', () => {
      expect(update({ leftInnerTank: 19_400 })).toEqual(['rightInnerToTrim']);
      expect(update({ leftInnerTank: 19_900 })).toEqual(['rightInnerToTrim']);
      expect(update({ leftInnerTank: 20_000 })).toEqual(['leftInnerToTrim', 'rightInnerToTrim']);
    });

    it('does not start shortly before the destination', () => {
      expect(update({ timeToDestination: 30 * 60, trimTank: 0 })).toEqual([]);
    });
  });

  describe('forward transfer', () => {
    it('moves the center of gravity 0.5 % ahead of the target when it gets there', () => {
      const target = TrimTankControl.getTarget(200_000);
      update({ trimTank: 4_980 });
      expect(update({ trimTank: 4_980, centerOfGravity: target + 0.01 })).toHaveLength(2);
      expect(update({ trimTank: 4_500, centerOfGravity: target - 0.4 })).toEqual([
        'trimToLeftInner',
        'trimToRightInner',
      ]);
      expect(update({ trimTank: 4_400, centerOfGravity: target - 0.51 })).toEqual([]);
    });

    it('does not go back and forth when the trim tank was full at takeoff', () => {
      const target = TrimTankControl.getTarget(200_000);
      update({ trimTank: 4_985, centerOfGravity: target + 0.1 });
      for (const ahead of [0.49, 0.51, 0.7, 1.5]) {
        expect(update({ trimTank: 4_400, centerOfGravity: target - ahead })).toHaveLength(ahead < 0.5 ? 2 : 0);
      }
    });

    it('fills a low inner tank up to 5 000 kg', () => {
      const trimTank = 4_980;
      expect(update({ trimTank, leftInnerTank: 4_100, rightInnerTank: 4_100 })).toEqual([]);
      expect(update({ trimTank, leftInnerTank: 4_000, rightInnerTank: 4_100 })).toHaveLength(2);
      expect(update({ trimTank, leftInnerTank: 4_900, rightInnerTank: 4_900 })).toHaveLength(2);
      expect(update({ trimTank, leftInnerTank: 5_000, rightInnerTank: 5_000 })).toEqual([]);
    });

    it('starts in the descent through FL 245 and continues until the trim tank is empty', () => {
      update({ trimTank: 4_980 });
      expect(update({ altitude: 24_600, trimTank: 4_980 })).toEqual([]);
      expect(update({ altitude: 24_400, trimTank: 4_980 })).toHaveLength(2);
      expect(control.hasTransferredTrimTank).toBe(false);
      expect(update({ altitude: 24_700, trimTank: 100 })).toHaveLength(2);
      expect(update({ altitude: 20_000, trimTank: 0 })).toEqual([]);
      expect(control.hasTransferredTrimTank).toBe(true);
    });

    it('starts 35 min before the destination', () => {
      update({ trimTank: 4_980 });
      expect(update({ trimTank: 4_980, timeToDestination: 36 * 60 })).toEqual([]);
      expect(update({ trimTank: 4_980, timeToDestination: 34 * 60 })).toHaveLength(2);
      expect(update({ trimTank: 4_500, timeToDestination: 36 * 60 })).toHaveLength(2);
      expect(update({ trimTank: 4_500, timeToDestination: null })).toHaveLength(2);
      expect(update({ trimTank: 4_500, timeToDestination: 60 * 60 })).toEqual([]);
    });

    it('goes to the center tank if that is not empty', () => {
      expect(update({ timeToDestination: 60, centerTank: 5_000 })).toEqual(['trimToCenter']);
      expect(update({ timeToDestination: 60, centerTank: 33_195, centerOfGravity: 33 })).toEqual([]);
    });

    it('has two steps with fuel in the center tank and a center of gravity ahead of 32 %', () => {
      const change = { timeToDestination: 60, centerOfGravity: 30 };
      expect(update({ ...change, centerTank: 18_000 })).toEqual([]);
      expect(update({ ...change, centerTank: 16_900 })).toEqual(['trimToCenter']);
      expect(update({ ...change, centerTank: 16_900, trimTank: 2_400 })).toEqual([]);
      expect(update({ ...change, centerTank: 0, trimTank: 2_400 })).toHaveLength(2);
    });

    it('goes to the inner tank with less fuel', () => {
      expect(update({ timeToDestination: 60, leftInnerTank: 10_000, rightInnerTank: 10_600 })).toEqual([
        'trimToLeftInner',
      ]);
    });

    it('closes the valve of a full inner tank until 2 000 kg fit in', () => {
      const change = { timeToDestination: 60, rightInnerTank: 33_400 };
      expect(update({ ...change, leftInnerTank: 33_595 })).toEqual(['trimToRightInner']);
      expect(update({ ...change, leftInnerTank: 33_000 })).toEqual(['trimToRightInner']);
      expect(update({ ...change, leftInnerTank: 31_500, rightInnerTank: 31_500 })).toHaveLength(2);
    });
  });

  it('reports the empty trim tank until the next takeoff, but not without a transfer', () => {
    update({ trimTank: 4_980 });
    update({ altitude: 20_000, trimTank: 500 });
    update({ altitude: 10_000, trimTank: 0 });
    update({ onGround: true, trimTank: 0 });
    expect(control.hasTransferredTrimTank).toBe(true);

    update({ altitude: 1_000, trimTank: 0, timeToDestination: 600 });
    expect(control.hasTransferredTrimTank).toBe(false);
    expect(update({ altitude: 1_000, trimTank: 0, timeToDestination: 600 })).toEqual([]);
    expect(control.hasTransferredTrimTank).toBe(false);
  });

  it('keeps the center of gravity below its target in a whole flight', () => {
    // % MAC of each tank and of the aircraft without fuel, about the A330-900
    const arm = { center: 3, inner: 3.4, outer: 101, trim: 418 };
    const zeroFuelWeight = 170_000;
    const zeroFuelCenterOfGravity = 28;
    const outer = 5_840;
    const fuel = { center: 8_000, left: 33_000, right: 33_000, trim: 4_000 };
    /** kg per second: 10 t/h for the trim tank, the center tank follows the fuel burn of 5.5 t/h */
    const transfer = 2.8;
    const burn = 1.53;
    let emptyTrimTankAt: number | null = null;
    let maxTrim = 0;
    const totalAtStart = fuel.center + fuel.left + fuel.right + fuel.trim;

    const duration = 9 * 3600;
    for (let time = 0; time < duration; time++) {
      const toGo = duration - time;
      const grossWeight = zeroFuelWeight + outer + fuel.center + fuel.left + fuel.right + fuel.trim;
      const centerOfGravity =
        (zeroFuelWeight * zeroFuelCenterOfGravity +
          outer * arm.outer +
          fuel.center * arm.center +
          (fuel.left + fuel.right) * arm.inner +
          fuel.trim * arm.trim) /
        grossWeight;
      const valves = control.update({
        ...CRUISE,
        altitude: Math.min(37_000, time * 25, toGo * 20),
        gearRetracted: time > 30 && toGo > 300,
        slatsRetracted: time > 120 && toGo > 600,
        onGround: time === 0,
        centerOfGravity,
        grossWeight,
        timeToDestination: toGo,
        centerTank: fuel.center,
        leftInnerTank: fuel.left,
        rightInnerTank: fuel.right,
        trimTank: fuel.trim,
      });
      if (time > 1_500) {
        expect(centerOfGravity).toBeLessThan(TrimTankControl.getTarget(grossWeight) + 0.05);
      }

      const move = (from: keyof typeof fuel, to: keyof typeof fuel, rate: number) => {
        const amount = Math.min(rate, fuel[from]);
        fuel[from] -= amount;
        fuel[to] += amount;
      };
      if (valves.centerToTrim) move('center', 'trim', transfer);
      if (valves.leftInnerToTrim) move('left', 'trim', transfer / 2);
      if (valves.rightInnerToTrim) move('right', 'trim', transfer / 2);
      if (valves.trimToCenter) move('trim', 'center', transfer);
      if (valves.trimToLeftInner) move('trim', 'left', transfer / 2);
      if (valves.trimToRightInner) move('trim', 'right', transfer / 2);
      fuel.left -= burn / 2;
      fuel.right -= burn / 2;
      for (const side of ['left', 'right'] as const) {
        if (fuel[side] < 33_000) move('center', side, burn / 2);
      }

      maxTrim = Math.max(maxTrim, fuel.trim);
      if (fuel.trim < 5 && emptyTrimTankAt === null) {
        emptyTrimTankAt = toGo;
      }
    }

    expect(maxTrim).toBeGreaterThan(4_200);
    expect(maxTrim).toBeLessThanOrEqual(CRUISE.trimTankCapacity);
    expect(emptyTrimTankAt).toBeGreaterThan(300);
    expect(emptyTrimTankAt).toBeLessThan(35 * 60);
    expect(control.hasTransferredTrimTank).toBe(true);
    expect(fuel.center + fuel.left + fuel.right + fuel.trim).toBeCloseTo(totalAtStart - burn * duration, 3);
  });
});

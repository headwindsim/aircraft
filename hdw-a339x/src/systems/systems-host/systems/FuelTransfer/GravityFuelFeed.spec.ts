// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { beforeEach, describe, expect, it } from 'vitest';
import { GravityFuelFeed, GravityFuelFeedInput } from './GravityFuelFeed';

const MINUTE = 60;

describe('GravityFuelFeed', () => {
  let feed: GravityFuelFeed;

  const isConnected = (change: Partial<GravityFuelFeedInput> = {}, seconds = 1) =>
    feed.update(
      {
        onGround: false,
        pressureAltitude: 8_000,
        innerTank: 15_000,
        engineMasterOn: true,
        isPumpRunning: false,
        isFedByOtherSide: false,
        ...change,
      },
      seconds,
    );

  const flyWithPumps = (pressureAltitude: number, minutes: number) => {
    for (let i = 0; i < minutes * MINUTE; i++) {
      isConnected({ pressureAltitude, isPumpRunning: true });
    }
  };

  beforeEach(() => {
    feed = new GravityFuelFeed();
  });

  it('feeds the engine without a pump', () => {
    expect(isConnected()).toBe(true);
    expect(isConnected({ engineMasterOn: false })).toBe(false);
  });

  it('is ready at any altitude and fuel quantity while a pump runs', () => {
    const limits = { pressureAltitude: 41_000, innerTank: 500, isPumpRunning: true };

    expect(isConnected(limits, 10 * MINUTE)).toBe(true);
    expect(isConnected({ ...limits, engineMasterOn: false })).toBe(false);
  });

  it('takes no fuel from a tank without pumps while the other side feeds both engines', () => {
    expect(isConnected({ isFedByOtherSide: true })).toBe(false);
    expect(isConnected({ isFedByOtherSide: true, isPumpRunning: true })).toBe(true);
  });

  it('cannot use the last 2 t of the tank', () => {
    expect(isConnected({ innerTank: 2_001 })).toBe(true);
    expect(isConnected({ innerTank: 2_000 })).toBe(false);
  });

  it('has a ceiling of 10000 ft in a short flight', () => {
    flyWithPumps(29_000, 120);
    flyWithPumps(37_000, 30);

    expect(feed.ceiling).toBe(10_000);
    expect(isConnected({ pressureAltitude: 11_000 }, 10 * MINUTE)).toBe(true);
    expect(isConnected({ pressureAltitude: 11_001 }, 2 * MINUTE)).toBe(false);
  });

  it('has a ceiling of 20000 ft after more than 30 min above FL300', () => {
    flyWithPumps(37_000, 20);
    flyWithPumps(25_000, 10);
    flyWithPumps(37_000, 11);

    expect(feed.ceiling).toBe(20_000);
    expect(isConnected({ pressureAltitude: 21_000 }, 10 * MINUTE)).toBe(true);
    expect(isConnected({ pressureAltitude: 21_001 }, 2 * MINUTE)).toBe(false);
  });

  it('feeds the engine above the ceiling for 1 min', () => {
    expect(isConnected({ pressureAltitude: 37_000 }, 60)).toBe(true);
    expect(isConnected({ pressureAltitude: 37_000 }, 1)).toBe(false);
  });

  it('can do this again after a pump or the other side has supplied fuel', () => {
    isConnected({ pressureAltitude: 37_000 }, 2 * MINUTE);
    isConnected({ pressureAltitude: 37_000, isPumpRunning: true });
    expect(isConnected({ pressureAltitude: 37_000 })).toBe(true);

    isConnected({ pressureAltitude: 37_000 }, 2 * MINUTE);
    isConnected({ pressureAltitude: 37_000, isFedByOtherSide: true });
    expect(isConnected({ pressureAltitude: 37_000 })).toBe(true);
  });

  it('feeds the engine again below the ceiling', () => {
    expect(isConnected({ pressureAltitude: 15_000 }, 2 * MINUTE)).toBe(false);
    expect(isConnected({ pressureAltitude: 10_000 })).toBe(true);
  });

  it('starts again with the next flight', () => {
    flyWithPumps(37_000, 31);
    isConnected({ onGround: true, pressureAltitude: 500 });

    expect(feed.ceiling).toBe(10_000);
  });

  it('ignores a clock that goes back', () => {
    flyWithPumps(37_000, 31);
    isConnected({ pressureAltitude: 37_000, isPumpRunning: true }, -10_000);

    expect(feed.ceiling).toBe(20_000);
  });
});

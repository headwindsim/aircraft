// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { beforeEach, describe, expect, it } from 'vitest';
import { EmergencyCrossfeed, EmergencyCrossfeedInput } from './EmergencyCrossfeed';

describe('EmergencyCrossfeed', () => {
  let crossfeed: EmergencyCrossfeed;

  const update = (change: Partial<EmergencyCrossfeedInput> = {}) =>
    crossfeed.update({ areMainBusesLost: false, onGround: false, isSwitchedOn: false, ...change });

  beforeEach(() => {
    crossfeed = new EmergencyCrossfeed();
  });

  it('leaves the valve to the crew in normal operation', () => {
    expect(update()).toBeUndefined();
    expect(update({ isSwitchedOn: true })).toBeUndefined();
  });

  it('keeps the valve open while both main buses are lost in flight', () => {
    expect(update({ areMainBusesLost: true })).toBe(true);
    expect(update({ areMainBusesLost: true, isSwitchedOn: true })).toBe(true);
    expect(update({ areMainBusesLost: true, isSwitchedOn: false })).toBe(true);
  });

  it('closes the valve once when the power is back', () => {
    update({ areMainBusesLost: true });

    expect(update({ isSwitchedOn: true })).toBe(false);
    expect(update({ isSwitchedOn: true })).toBeUndefined();
  });

  it('leaves the valve open if it was open before', () => {
    update({ areMainBusesLost: true, isSwitchedOn: true });

    expect(update({ isSwitchedOn: true })).toBe(true);
  });

  it('does nothing in a parked aircraft without power', () => {
    expect(update({ areMainBusesLost: true, onGround: true })).toBeUndefined();
  });

  it('keeps the valve open after the landing', () => {
    update({ areMainBusesLost: true });

    expect(update({ areMainBusesLost: true, onGround: true, isSwitchedOn: true })).toBe(true);
  });
});

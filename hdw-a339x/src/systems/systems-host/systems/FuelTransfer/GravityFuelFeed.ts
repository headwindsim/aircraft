// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

export interface GravityFuelFeedInput {
  onGround: boolean;
  /** in feet */
  pressureAltitude: number;
  /** Fuel in the inner tank of this side in kg */
  innerTank: number;
  /** Engine master of the same side */
  engineMasterOn: boolean;
  /** A main pump or the standby pump of this side supplies fuel */
  isPumpRunning: boolean;
  /** The crossfeed valve is open and the other side has a running pump */
  isFedByOtherSide: boolean;
}

/**
 * Tells if the gravity feed of one engine is connected.
 *
 * While a pump runs, its higher pressure feeds the engine, but the gravity feed is connected already. At high thrust an engine
 * does not survive an interruption of 0.2 seconds, so it would be too late to connect it when the last pump stops. It also
 * bridges the time that the standby pump needs to start.
 *
 * Without a pump the engine is fed by gravity, within the limits of the gravity fuel feeding procedure. Fuel contains air, which
 * comes out of it in the low pressure at high altitude and interrupts the flow. After some time up there most of the air is gone,
 * so the ceiling is higher. Above the ceiling the engine still runs for a short time. This is long enough for the emergency
 * generator, which starts some seconds after the loss of all pumps.
 */
export class GravityFuelFeed {
  /** in feet */
  private static readonly CEILING_AIR_IN_FUEL = 10_000;

  /** in feet */
  private static readonly CEILING_NO_AIR_IN_FUEL = 20_000;

  /** For small deviations or a low QNH, in feet. The manual has no such value. */
  private static readonly CEILING_MARGIN = 1_000;

  /** An engine above the ceiling stops after this time, in seconds. The manual has no such value. */
  private static readonly TIME_ABOVE_CEILING = 60;

  /** The fuel loses its air above this altitude, in feet */
  private static readonly AIR_RELEASE_ALTITUDE = 30_000;

  /** in seconds */
  private static readonly AIR_RELEASE_TIME = 30 * 60;

  /** Gravity cannot supply the last fuel of an inner tank, in kg */
  private static readonly UNUSABLE_FUEL = 2_000;

  /** Flight time above the air release altitude in seconds */
  private airReleaseTime = 0;

  /** Time since the engine is fed by gravity above the ceiling, in seconds */
  private timeAboveCeiling = 0;

  /** The highest altitude where the engines can be fed by gravity, in feet */
  public get ceiling(): number {
    return this.airReleaseTime > GravityFuelFeed.AIR_RELEASE_TIME
      ? GravityFuelFeed.CEILING_NO_AIR_IN_FUEL
      : GravityFuelFeed.CEILING_AIR_IN_FUEL;
  }

  /**
   * Has to be called regularly to follow the flight.
   * @param deltaTime simulated time since the last update in seconds
   * @returns if the gravity feed is connected
   */
  public update(input: GravityFuelFeedInput, deltaTime: number): boolean {
    const elapsedTime = Math.max(deltaTime, 0);

    if (input.onGround) {
      this.airReleaseTime = 0;
    } else if (input.pressureAltitude > GravityFuelFeed.AIR_RELEASE_ALTITUDE) {
      this.airReleaseTime += elapsedTime;
    }

    const isNeeded = !input.isPumpRunning && !input.isFedByOtherSide;
    const isAboveCeiling = input.pressureAltitude > this.ceiling + GravityFuelFeed.CEILING_MARGIN;
    this.timeAboveCeiling = isNeeded && isAboveCeiling ? this.timeAboveCeiling + elapsedTime : 0;

    const canFeed =
      isNeeded &&
      input.innerTank > GravityFuelFeed.UNUSABLE_FUEL &&
      this.timeAboveCeiling <= GravityFuelFeed.TIME_ABOVE_CEILING;

    return input.engineMasterOn && (input.isPumpRunning || canFeed);
  }
}

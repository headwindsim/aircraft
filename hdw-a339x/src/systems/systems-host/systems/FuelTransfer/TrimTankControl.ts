// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

export interface TrimTankControlInput {
  onGround: boolean;
  /** All landing gears are up */
  gearRetracted: boolean;
  slatsRetracted: boolean;
  /** Pressure altitude in feet */
  altitude: number;
  /** Center of gravity in % MAC */
  centerOfGravity: number;
  /** Gross weight in kg */
  grossWeight: number;
  /** Time to the destination in seconds, null if it is not known */
  timeToDestination: number | null;
  /** The crew transfers fuel from the center tank by hand (MODE SEL pushbutton) */
  manualCenterTransfer: boolean;
  /** Fuel quantities in kg */
  centerTank: number;
  leftInnerTank: number;
  rightInnerTank: number;
  trimTank: number;
  /** Capacities in kg */
  centerTankCapacity: number;
  innerTankCapacity: number;
  trimTankCapacity: number;
}

/** Commanded position of each transfer valve, true is open */
export interface TrimTankValves {
  centerToTrim: boolean;
  leftInnerToTrim: boolean;
  rightInnerToTrim: boolean;
  trimToCenter: boolean;
  trimToLeftInner: boolean;
  trimToRightInner: boolean;
}

enum AftTransfer {
  /** Not done yet in this flight */
  Waiting,
  Active,
  Done,
}

const ALL_CLOSED: Readonly<TrimTankValves> = {
  centerToTrim: false,
  leftInnerToTrim: false,
  rightInnerToTrim: false,
  trimToCenter: false,
  trimToLeftInner: false,
  trimToRightInner: false,
};

/**
 * The automatic center of gravity control of the A330 in flight. It moves fuel between the trim tank in the horizontal
 * stabilizer and the center or inner tanks:
 *
 * - aft above FL 255 until the center of gravity is just ahead of its target. This gives less drag in cruise.
 * - forward when fuel burn has moved the center of gravity to the target, when an inner tank gets low, and for the landing.
 *
 * Differences to the real aircraft:
 * - An aft transfer continues while the center tank fills the inner tanks. The real one waits, but there this takes a few
 *   minutes, in the simulator the center tank does it during most of the cruise.
 * - The T TANK MODE and T TANK FEED switches are not in the cockpit, so there is no manual transfer.
 * - The target does not change with failures or when no zero fuel weight is entered.
 */
export class TrimTankControl {
  /**
   * Target of the center of gravity, [gross weight in kg, % MAC]. The curve is known from 150 t to 230 t. Above this it keeps
   * the same distance to the aft limit of the A330-900 (airframe.json5).
   */
  private static readonly TARGET: readonly (readonly [number, number])[] = [
    [150_000, 38.9],
    [168_000, 39.0],
    [230_000, 36.9],
    [233_000, 36.8],
    [251_000, 31.2],
  ];

  /** A transfer ends when the center of gravity is this far ahead of the target, in % MAC */
  private static readonly TARGET_MARGIN = 0.5;
  /** One more aft transfer starts when the center of gravity is this far ahead of the target, in % MAC */
  private static readonly ADDITIONAL_AFT_MARGIN = 2;
  /** One more aft transfer starts only if the trim tank has less fuel than this, in kg */
  private static readonly ADDITIONAL_AFT_MAX_TRIM_FUEL = 3_000;

  private static readonly AFT_MIN_ALTITUDE = 25_500;
  private static readonly FORWARD_MAX_ALTITUDE = 24_500;
  /** A cruise above this altitude is followed by a descent through the one before, not only by the climb after takeoff */
  private static readonly FORWARD_ARM_ALTITUDE = 24_800;
  /** In seconds */
  private static readonly FORWARD_TIME_TO_DESTINATION = 35 * 60;
  /** The forward transfer for the landing ends if the destination gets further away than this again, in seconds */
  private static readonly FORWARD_TIME_TO_DESTINATION_RESET = 45 * 60;

  /** An aft transfer needs more than this in each inner tank, in kg */
  private static readonly AFT_MIN_INNER_FUEL = 6_250;
  /** A forward transfer starts if an inner tank has less than this, in kg */
  private static readonly LOW_INNER_FUEL = 4_000;
  private static readonly LOW_INNER_FUEL_RESET = 5_000;
  /** Difference between the inner tanks from which only one side takes part, in kg */
  private static readonly MAX_IMBALANCE = 500;

  /** The inlet valve of a full inner tank opens again when this much fuel fits in, in kg */
  private static readonly INNER_HIGH_LEVEL_RESET = 2_000;
  /** A tank counts as full when less than this is missing, in kg */
  private static readonly TANK_TOLERANCE = 10;
  /** The tanks count as empty below this, in kg */
  private static readonly TRIM_EMPTY = 4;
  private static readonly CENTER_EMPTY = 100;

  /** Before the landing with fuel in the center tank and a center of gravity ahead of this, the trim tank is emptied in two steps */
  private static readonly TWO_STEP_MAX_CG = 32;
  private static readonly TWO_STEP_CENTER_FUEL = 17_000;
  private static readonly TWO_STEP_TRIM_FUEL = 2_400;

  /** Gear and slats have been retracted since the last takeoff or the last time the gear was down */
  private isClean = false;
  private aftTransfer = AftTransfer.Waiting;
  private isOnTarget = false;
  private isInnerFuelLow = false;
  private isForLanding = false;
  private wasAboveForwardAltitude = false;
  /** The inner tank with less fuel, while the difference is too big */
  private lightSide: 'left' | 'right' | null = null;
  private readonly isInnerFull = { left: false, right: false };
  private wasOnGround = true;
  private hasStartedForwardTransfer = false;
  private trimTankTransferred = false;

  /** The trim tank has been emptied for the landing. Stays true after the landing until the next takeoff. */
  public get hasTransferredTrimTank(): boolean {
    return this.trimTankTransferred;
  }

  /**
   * Target of the center of gravity for the automatic transfers
   * @param grossWeight in kg
   * @returns % MAC
   */
  public static getTarget(grossWeight: number): number {
    const points = TrimTankControl.TARGET;
    if (grossWeight <= points[0][0]) {
      return points[0][1];
    }
    for (let i = 1; i < points.length; i++) {
      const [weight, target] = points[i];
      if (grossWeight <= weight) {
        const [lastWeight, lastTarget] = points[i - 1];
        return lastTarget + ((target - lastTarget) * (grossWeight - lastWeight)) / (weight - lastWeight);
      }
    }
    return points[points.length - 1][1];
  }

  /** Has to be called regularly, also when nothing is transferred */
  public update(input: TrimTankControlInput): TrimTankValves {
    if (input.onGround) {
      this.resetForNextFlight();
      return ALL_CLOSED;
    }

    if (this.wasOnGround) {
      this.wasOnGround = false;
      this.hasStartedForwardTransfer = false;
      this.trimTankTransferred = false;
    }

    if (!input.gearRetracted) {
      this.isClean = false;
    } else if (input.slatsRetracted) {
      this.isClean = true;
    }

    this.updateForwardConditions(input);
    this.updateInnerTanks(input);

    if (!this.isClean) {
      this.stopAftTransfer();
      return ALL_CLOSED;
    }

    if (this.isForwardTransferNeeded(input)) {
      // The fuel must not go back right after this, only an additional aft transfer is possible now
      this.aftTransfer = AftTransfer.Done;
      this.hasStartedForwardTransfer = true;
      return this.getForwardValves(input);
    }

    this.updateAftTransfer(input);
    return this.aftTransfer === AftTransfer.Active ? this.getAftValves(input) : ALL_CLOSED;
  }

  private resetForNextFlight(): void {
    this.isClean = false;
    this.aftTransfer = AftTransfer.Waiting;
    this.isOnTarget = false;
    this.isInnerFuelLow = false;
    this.isForLanding = false;
    this.wasAboveForwardAltitude = false;
    this.lightSide = null;
    this.isInnerFull.left = false;
    this.isInnerFull.right = false;
    this.wasOnGround = true;
  }

  private updateForwardConditions(input: TrimTankControlInput): void {
    const aheadOfTarget = TrimTankControl.getTarget(input.grossWeight) - input.centerOfGravity;
    if (aheadOfTarget <= 0) {
      this.isOnTarget = true;
    } else if (aheadOfTarget >= TrimTankControl.TARGET_MARGIN) {
      this.isOnTarget = false;
    }

    const lowestInner = Math.min(input.leftInnerTank, input.rightInnerTank);
    if (lowestInner <= TrimTankControl.LOW_INNER_FUEL) {
      this.isInnerFuelLow = true;
    } else if (lowestInner >= TrimTankControl.LOW_INNER_FUEL_RESET) {
      this.isInnerFuelLow = false;
    }

    // Only a descent through this altitude counts, not the climb after takeoff
    const isDescended = this.wasAboveForwardAltitude && input.altitude < TrimTankControl.FORWARD_MAX_ALTITUDE;
    const time = input.timeToDestination;
    if (isDescended || (time !== null && time < TrimTankControl.FORWARD_TIME_TO_DESTINATION)) {
      this.isForLanding = true;
    } else if (
      // An unknown time changes nothing, the predictions are missing for a moment after each change of the flight plan
      input.altitude > TrimTankControl.AFT_MIN_ALTITUDE &&
      time !== null &&
      time > TrimTankControl.FORWARD_TIME_TO_DESTINATION_RESET
    ) {
      this.isForLanding = false;
    }
    if (input.altitude > TrimTankControl.FORWARD_ARM_ALTITUDE) {
      this.wasAboveForwardAltitude = true;
    }

    this.trimTankTransferred =
      this.isForLanding && this.hasStartedForwardTransfer && input.trimTank <= TrimTankControl.TRIM_EMPTY;
  }

  private updateInnerTanks(input: TrimTankControlInput): void {
    const difference = input.leftInnerTank - input.rightInnerTank;
    if (Math.abs(difference) > TrimTankControl.MAX_IMBALANCE) {
      this.lightSide = difference < 0 ? 'left' : 'right';
    } else if ((this.lightSide === 'left' && difference >= 0) || (this.lightSide === 'right' && difference <= 0)) {
      this.lightSide = null;
    }

    for (const [side, quantity] of [
      ['left', input.leftInnerTank],
      ['right', input.rightInnerTank],
    ] as const) {
      if (quantity >= input.innerTankCapacity - TrimTankControl.TANK_TOLERANCE) {
        this.isInnerFull[side] = true;
      } else if (quantity <= input.innerTankCapacity - TrimTankControl.INNER_HIGH_LEVEL_RESET) {
        this.isInnerFull[side] = false;
      }
    }
  }

  private isForwardTransferNeeded(input: TrimTankControlInput): boolean {
    if (input.trimTank <= TrimTankControl.TRIM_EMPTY) {
      return false;
    }
    if (this.isOnTarget || this.isInnerFuelLow) {
      return true;
    }
    if (!this.isForLanding) {
      return false;
    }

    const isCenterTankEmpty = input.centerTank <= TrimTankControl.CENTER_EMPTY;
    if (isCenterTankEmpty || input.centerOfGravity >= TrimTankControl.TWO_STEP_MAX_CG) {
      return true;
    }
    return (
      input.centerTank <= TrimTankControl.TWO_STEP_CENTER_FUEL && input.trimTank > TrimTankControl.TWO_STEP_TRIM_FUEL
    );
  }

  private getForwardValves(input: TrimTankControlInput): TrimTankValves {
    if (input.centerTank > TrimTankControl.CENTER_EMPTY) {
      const hasSpace = input.centerTank < input.centerTankCapacity - TrimTankControl.TANK_TOLERANCE;
      return { ...ALL_CLOSED, trimToCenter: hasSpace };
    }

    return {
      ...ALL_CLOSED,
      trimToLeftInner: this.lightSide !== 'right' && !this.isInnerFull.left,
      trimToRightInner: this.lightSide !== 'left' && !this.isInnerFull.right,
    };
  }

  private updateAftTransfer(input: TrimTankControlInput): void {
    const aheadOfTarget = TrimTankControl.getTarget(input.grossWeight) - input.centerOfGravity;
    const isPossible =
      input.slatsRetracted &&
      input.altitude > TrimTankControl.FORWARD_MAX_ALTITUDE &&
      !this.isForLanding &&
      !input.manualCenterTransfer &&
      aheadOfTarget > TrimTankControl.TARGET_MARGIN &&
      input.trimTank < input.trimTankCapacity - TrimTankControl.TANK_TOLERANCE &&
      Math.min(input.leftInnerTank, input.rightInnerTank) > TrimTankControl.AFT_MIN_INNER_FUEL;

    if (!isPossible) {
      this.stopAftTransfer();
      return;
    }

    const isAdditionalNeeded =
      aheadOfTarget > TrimTankControl.ADDITIONAL_AFT_MARGIN &&
      input.trimTank < TrimTankControl.ADDITIONAL_AFT_MAX_TRIM_FUEL;
    if (
      input.altitude > TrimTankControl.AFT_MIN_ALTITUDE &&
      (this.aftTransfer === AftTransfer.Waiting || isAdditionalNeeded)
    ) {
      this.aftTransfer = AftTransfer.Active;
    }
  }

  private stopAftTransfer(): void {
    if (this.aftTransfer === AftTransfer.Active) {
      this.aftTransfer = AftTransfer.Done;
    }
  }

  private getAftValves(input: TrimTankControlInput): TrimTankValves {
    if (input.centerTank > TrimTankControl.CENTER_EMPTY) {
      return { ...ALL_CLOSED, centerToTrim: true };
    }

    return {
      ...ALL_CLOSED,
      leftInnerToTrim: this.lightSide !== 'left',
      rightInnerToTrim: this.lightSide !== 'right',
    };
  }
}

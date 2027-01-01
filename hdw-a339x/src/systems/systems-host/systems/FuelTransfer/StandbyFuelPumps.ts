// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

export interface StandbyFuelPumpInput {
  /** The main pumps have their buttons on */
  mainPumpsOn: readonly [boolean, boolean];
  /** The main pumps are on and have power and fuel */
  mainPumpsRunning: readonly [boolean, boolean];
  /** AC 1 and DC 1 */
  isPowered: boolean;
  onGround: boolean;
  /** Engine master of the same side */
  engineMasterOn: boolean;
  /** The crossfeed valve is open and a main pump of the other side runs */
  isFedByOtherSide: boolean;
}

/**
 * Tells if the standby pump of one side has to run. It replaces a main pump that failed or is off.
 *
 * The cockpit has no buttons for the standby pumps, so the standby pump is off too when the crew would switch off all pumps of
 * its side:
 * - at the gate, when the main pumps and the engine are off
 * - to correct a fuel imbalance, when the main pumps are off and the other side feeds both engines through the crossfeed valve
 */
export function isStandbyFuelPumpOn(input: StandbyFuelPumpInput): boolean {
  const isSwitchedOff =
    !input.mainPumpsOn.some((isOn) => isOn) && ((input.onGround && !input.engineMasterOn) || input.isFedByOtherSide);

  return input.isPowered && !isSwitchedOff && !input.mainPumpsRunning.every((isRunning) => isRunning);
}

// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

export interface MainFuelPumpPowerInput {
  isAc2Powered: boolean;
  isDc1Powered: boolean;
  isDc2Powered: boolean;
  isDcEssPowered: boolean;
  /** The static inverter has power, which is only the case while the batteries supply DC ESS */
  isOnBatteries: boolean;
  /** Left pump 2 supplies fuel */
  isLeftPump2Running: boolean;
}

export interface MainFuelPumpPower {
  leftPump1: boolean;
  leftPump2: boolean;
  rightPump1: boolean;
  rightPump2: boolean;
}

/**
 * Tells which main pumps have electrical power.
 *
 * Each pump belongs to the buses that make it inoperative when they fail. In the electrical emergency configuration only left pump 2
 * is left. Right pump 2 replaces it if it fails or is off. The batteries cannot supply any pump.
 */
export function getMainFuelPumpPower(input: MainFuelPumpPowerInput): MainFuelPumpPower {
  const isPump1Powered = input.isAc2Powered && input.isDc2Powered;
  const isPump2Powered = input.isDcEssPowered && !input.isOnBatteries;

  return {
    leftPump1: isPump1Powered,
    leftPump2: isPump2Powered,
    rightPump1: isPump1Powered,
    rightPump2: isPump2Powered && (input.isDc1Powered || !input.isLeftPump2Running),
  };
}

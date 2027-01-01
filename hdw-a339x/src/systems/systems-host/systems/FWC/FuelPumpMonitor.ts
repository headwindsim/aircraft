// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { NXLogicConfirmNode } from '@flybywiresim/fbw-sdk';
import { Subject } from '@microsoft/msfs-sdk';

export interface FuelPumpMonitorInput {
  /** The main pumps have their buttons on */
  mainPumpsOn: readonly [boolean, boolean];
  /** The main pumps are on and have power and fuel */
  mainPumpsRunning: readonly [boolean, boolean];
  standbyPumpRunning: boolean;
  /** Most pumps are lost then, and ELEC EMER CONFIG stands for them */
  elecEmergency: boolean;
}

/** Detects the low pressure of the fuel pumps of one inner tank */
export class FuelPumpMonitor {
  /** In seconds, long enough for the start of the standby pump */
  private static readonly CONFIRMATION_TIME = 2;

  private readonly wingPumpsConfirm = new NXLogicConfirmNode(FuelPumpMonitor.CONFIRMATION_TIME, true);

  private readonly pump1Confirm = new NXLogicConfirmNode(FuelPumpMonitor.CONFIRMATION_TIME, true);

  private readonly pump2Confirm = new NXLogicConfirmNode(FuelPumpMonitor.CONFIRMATION_TIME, true);

  /** No pump supplies fuel. This includes pumps that are switched off, for example to correct a fuel imbalance. */
  public readonly wingPumpsLowPressure = Subject.create(false);

  /** Main pump 1 is on, but supplies no fuel */
  public readonly pump1LowPressure = Subject.create(false);

  /** Main pump 2 is on, but supplies no fuel */
  public readonly pump2LowPressure = Subject.create(false);

  /** @param deltaTime in milliseconds */
  public update(input: FuelPumpMonitorInput, deltaTime: number): void {
    const [isPump1Running, isPump2Running] = input.mainPumpsRunning;

    const isNoPumpRunning = this.wingPumpsConfirm.write(
      !isPump1Running && !isPump2Running && !input.standbyPumpRunning,
      deltaTime,
    );
    const isPump1Lost = this.pump1Confirm.write(input.mainPumpsOn[0] && !isPump1Running, deltaTime);
    const isPump2Lost = this.pump2Confirm.write(input.mainPumpsOn[1] && !isPump2Running, deltaTime);

    this.wingPumpsLowPressure.set(isNoPumpRunning && !input.elecEmergency);
    this.pump1LowPressure.set(isPump1Lost && !isNoPumpRunning && !input.elecEmergency);
    this.pump2LowPressure.set(isPump2Lost && !isNoPumpRunning && !input.elecEmergency);
  }
}

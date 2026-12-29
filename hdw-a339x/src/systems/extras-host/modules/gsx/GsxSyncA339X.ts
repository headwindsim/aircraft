// SPDX-License-Identifier: GPL-3.0

import { GsxStates, GsxSyncA32NX, NXDataStore } from '@flybywiresim/fbw-sdk';

import { GroundOps, atTarget, parked } from './GroundOps';
import { completeZeroUplift } from './ZeroUplift';

/**
 * GSX signals when to start. The A339X refuel controller already handles both
 * directions using the five tank targets in US gallons. The A32NX workaround
 * compares total mass with a single tank volume and rewrites both inner targets.
 */
export class GsxSyncA339X extends GsxSyncA32NX {
  private static readonly HOSE_DELAY_MS = 500;

  private readonly groundOps = new GroundOps();
  private cancelZero?: () => void;

  public override onUpdate(): void {
    super.onUpdate();
    this.groundOps.update();
  }

  protected override evaluateGsxPowerSource(): void {
    // A request alone can precede APU handover. Keep a connected source
    // until the vehicle leaves or GSX actually starts departure.
    if (NXDataStore.getLegacy('GSX_POWER_SYNC', '0') !== '1') return;
    const departure = this.stateDeparture.get();
    const connected = this.stateJetway.get() >= 4 || this.stateGpu.get() === 5;
    if (this.isExtPowerAvail()) {
      if (!connected || departure === 5 || departure === 7) this.setExtPower(false);
    } else if (connected && departure < 4) {
      this.setExtPower(true);
    }
  }

  private canStartRefuel(): boolean {
    return (
      this.fuelHose.get() === GsxStates.CONNECTED &&
      !this.refuelStartedByUser.get() &&
      NXDataStore.getLegacy('GSX_FUEL_SYNC', '0') === '1'
    );
  }

  protected override onFuelHoseConnected(): void {
    this.cancelZero?.();
    this.cancelZero = undefined;
    this.fuelTimer.clear();
    if (this.canStartRefuel()) {
      this.fuelTimer.schedule(() => {
        if (this.canStartRefuel()) {
          if (typeof WebSocket !== 'undefined' && this.couatlStarted.get() && atTarget()) {
            // Give the pilot time to change the target. Recheck before every menu action.
            const valid = () =>
              this.canStartRefuel() &&
              !!this.couatlStarted.get() &&
              parked() &&
              atTarget() &&
              SimVar.GetSimVarValue('L:FSDT_GSX_REFUELING_STATE', 'number') === 5;
            this.fuelTimer.schedule(() => {
              if (!this.canStartRefuel()) return;
              if (!atTarget()) {
                this.setRefuelStartedState(true);
              } else if (valid()) {
                const port = Number(NXDataStore.getLegacy('GSX_REMOTE_PORT', '8744'));
                if (Number.isInteger(port) && port >= 1024 && port <= 65535) {
                  this.cancelZero = completeZeroUplift(valid, port);
                }
              }
            }, 10000);
          } else {
            this.setRefuelStartedState(true);
          }
        }
      }, GsxSyncA339X.HOSE_DELAY_MS);
    }
  }

  protected override onRefuelStartedByUser(started: boolean): void {
    // A manual instant refuel can start and finish during the hose delay.
    if (started) {
      this.cancelZero?.();
      this.fuelTimer.clear();
    }
  }
}

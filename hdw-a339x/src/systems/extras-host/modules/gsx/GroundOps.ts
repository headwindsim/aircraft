// SPDX-License-Identifier: GPL-3.0

import { NXDataStore } from '@flybywiresim/fbw-sdk';

const readGroundVar = (name: string, unit = 'number'): number => SimVar.GetSimVarValue(name, unit);
const gsx = (name: string) => readGroundVar('L:FSDT_GSX_' + name);

export function parked(): boolean {
  return (
    !!readGroundVar('SIM ON GROUND', 'bool') &&
    readGroundVar('GPS GROUND SPEED', 'knots') < 0.1 &&
    !readGroundVar('ENG COMBUSTION:1', 'bool') &&
    !readGroundVar('ENG COMBUSTION:2', 'bool') &&
    !!(readGroundVar('L:A32NX_PARK_BRAKE_LEVER_POS') || readGroundVar('L:A32NX_GND_EQP_IS_VISIBLE'))
  );
}

export function atTarget(): boolean {
  return ['LEFT MAIN', 'RIGHT MAIN', 'LEFT AUX', 'RIGHT AUX', 'CENTER'].every(
    (tank) =>
      Math.abs(
        readGroundVar('FUEL TANK ' + tank + ' QUANTITY', 'gallons') -
          readGroundVar('L:A32NX_FUEL_' + tank.replace(' ', '_') + '_DESIRED'),
      ) < 0.001,
  );
}

// gsx.cfg uses one simulator exit for BOTH cargo loaders. These are one-based exit codes.
const exits = [['EXIT_1'], ['SERVICE_1'], ['EXIT_4'], ['SERVICE_2'], ['CARGO_1', 'CARGO_2']];

export class GroundOps {
  private nextCheck = 0;
  private readonly handled = new Set<number>();
  private unloading = false;
  private restoreTug = false;

  public update(): void {
    const now = Date.now();
    if (now < this.nextCheck) return;
    this.nextCheck = now + 250;
    const running = gsx('COUATL_STARTED') === 1;
    // The Rust driver clears the seat plan on request but reads cargo targets
    // from the flyPad every tick. Clear them even when Payload is unmounted.
    const deboarding =
      running && !!readGroundVar('L:A32NX_GSX_PAYLOAD_SYNC_ENABLED') && [4, 5].includes(gsx('DEBOARDING_STATE'));
    if (deboarding && !this.unloading && parked()) {
      for (const hold of ['FWD_BAGGAGE_CONTAINER', 'AFT_CONTAINER', 'AFT_BAGGAGE', 'AFT_BULK_LOOSE']) {
        SimVar.SetSimVarValue('L:A32NX_CARGO_' + hold + '_DESIRED', 'number', 0);
      }
      this.unloading = true;
    }
    if (!deboarding) this.unloading = false;
    const departure = running ? gsx('DEPARTURE_STATE') : 0;
    const gsxTug = running && ([4, 5, 7].includes(departure) || gsx('BYPASS_PIN') === 1);
    // Never release a connected aircraft tug, or enable one that the pilot disabled.
    if (gsxTug && readGroundVar('L:A32NX_PUSHBACK_SYSTEM_ENABLED') && !readGroundVar('PUSHBACK ATTACHED', 'bool')) {
      this.restoreTug = true;
      SimVar.SetSimVarValue('L:A32NX_PUSHBACK_SYSTEM_ENABLED', 'bool', false);
    } else if (this.restoreTug && running && !gsxTug && !readGroundVar('PUSHBACK ATTACHED', 'bool')) {
      this.restoreTug = false;
      if (readGroundVar('SIM ON GROUND', 'bool'))
        SimVar.SetSimVarValue('L:A32NX_PUSHBACK_SYSTEM_ENABLED', 'bool', true);
    }
    if (!running || NXDataStore.getLegacy('GSX_DOOR_SYNC', '0') !== '1' || !parked()) return;
    const boarding = [gsx('BOARDING_STATE'), gsx('DEBOARDING_STATE')].some((s) => s === 4 || s === 5);
    const catering = [4, 5].includes(gsx('CATERING_STATE'));
    exits.forEach((signals, point) => {
      if (!signals.some((signal) => gsx('AIRCRAFT_' + signal + '_TOGGLE') === 1)) {
        this.handled.delete(point);
        return;
      }
      if (this.handled.has(point)) return;
      // A wait flag conveys no direction. Never reverse a moving door or cycle a held request.
      this.handled.add(point);
      const position = readGroundVar('INTERACTIVE POINT OPEN:' + point, 'percent over 100');
      const opening = position === 0;
      if (opening && (gsxTug || !(point === 1 || point === 3 ? catering : boarding))) return;
      if (!opening && position < 0.999) return;
      if (position >= 0 && position <= 1) SimVar.SetSimVarValue('K:TOGGLE_AIRCRAFT_EXIT', 'enum', point + 1);
    });
  }
}

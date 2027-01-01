// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

export interface EmergencyCrossfeedInput {
  /** Neither AC 1 nor AC 2 has power */
  areMainBusesLost: boolean;
  onGround: boolean;
  /** Position of the crossfeed button */
  isSwitchedOn: boolean;
}

/**
 * Opens the crossfeed valve in the electrical emergency configuration, because only one fuel pump is left for both engines. The valve
 * stays open until a main bus has power again, also after the landing, and then gets its old position back.
 */
export class EmergencyCrossfeed {
  /** Position of the button before the emergency, only known during an emergency */
  private previousPosition?: boolean;

  /** @returns the required position, or undefined if it is up to the crew */
  public update(input: EmergencyCrossfeedInput): boolean | undefined {
    const wasEmergency = this.previousPosition !== undefined;

    // On the ground the aircraft may just be parked without power
    if (input.areMainBusesLost && (wasEmergency || !input.onGround)) {
      this.previousPosition ??= input.isSwitchedOn;
      return true;
    }

    const position = this.previousPosition;
    this.previousPosition = undefined;
    return position;
  }
}

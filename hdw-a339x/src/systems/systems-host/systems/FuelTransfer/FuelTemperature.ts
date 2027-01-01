// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

/** One value for each tank */
export interface WingAndTrimTanks {
  leftOuter: number;
  leftInner: number;
  rightInner: number;
  rightOuter: number;
  trim: number;
}

type Tank = keyof WingAndTrimTanks;

export interface FuelTemperatureInput {
  onGround: boolean;
  /** Simulated time since the last update in seconds */
  deltaTime: number;
  /** in °C */
  totalAirTemperature: number;
  /** Fuel quantities in kg */
  quantities: Readonly<WingAndTrimTanks>;
}

const HOUR = 3600;

/**
 * Estimates the fuel temperature, the simulator has none.
 *
 * The flight crew techniques manual says that the fuel slowly approaches the total air temperature, normally with about 3 °C per
 * hour and with up to 12 °C per hour in extreme conditions. The time constants are chosen to get these rates, they are not from a
 * manual. The center tank is not needed, it has no temperature indication.
 */
export class FuelTemperature {
  private static readonly TANKS: readonly Tank[] = ['leftOuter', 'leftInner', 'rightInner', 'rightOuter', 'trim'];

  /** Time until about two thirds of the difference to the air temperature are gone, in seconds */
  private static readonly TIME_CONSTANT: Readonly<WingAndTrimTanks> = {
    leftOuter: 5 * HOUR,
    leftInner: 10 * HOUR,
    rightInner: 10 * HOUR,
    rightOuter: 5 * HOUR,
    trim: 5 * HOUR,
  };

  /** Fuel temperature at the departure of a flight that starts in the air, in °C */
  private static readonly DEPARTURE_TEMPERATURE = 15;

  private temperatures: WingAndTrimTanks | null = null;
  private lastQuantities: Readonly<WingAndTrimTanks> | null = null;

  /**
   * Has to be called regularly
   * @returns fuel temperatures in °C
   */
  public update(input: FuelTemperatureInput): Readonly<WingAndTrimTanks> {
    const { onGround, deltaTime, totalAirTemperature, quantities } = input;

    if (this.temperatures === null) {
      const start = onGround ? totalAirTemperature : (FuelTemperature.DEPARTURE_TEMPERATURE + totalAirTemperature) / 2;
      this.temperatures = { leftOuter: start, leftInner: start, rightInner: start, rightOuter: start, trim: start };
    }

    const last = this.lastQuantities ?? quantities;
    if (onGround) {
      this.addRefueledFuel(this.temperatures, last, quantities, totalAirTemperature);
    } else {
      this.addTransferredFuel(this.temperatures, last, quantities);
    }
    this.lastQuantities = { ...quantities };

    for (const tank of FuelTemperature.TANKS) {
      const change = 1 - Math.exp(-Math.max(deltaTime, 0) / FuelTemperature.TIME_CONSTANT[tank]);
      this.temperatures[tank] += (totalAirTemperature - this.temperatures[tank]) * change;
    }

    return this.temperatures;
  }

  /** New fuel has the temperature of the air */
  private addRefueledFuel(
    temperatures: WingAndTrimTanks,
    last: Readonly<WingAndTrimTanks>,
    quantities: Readonly<WingAndTrimTanks>,
    airTemperature: number,
  ): void {
    for (const tank of FuelTemperature.TANKS) {
      const added = quantities[tank] - last[tank];
      temperatures[tank] = FuelTemperature.mix(last[tank], temperatures[tank], added, airTemperature);
    }
  }

  /** In flight the trim tank gets fuel from the front, and the outer tanks and the trim tank give fuel to the inner tanks */
  private addTransferredFuel(
    temperatures: WingAndTrimTanks,
    last: Readonly<WingAndTrimTanks>,
    quantities: Readonly<WingAndTrimTanks>,
  ): void {
    const { leftOuter, leftInner, rightInner, rightOuter, trim } = temperatures;
    const fromTrim = last.trim - quantities.trim;

    temperatures.trim = FuelTemperature.mix(last.trim, trim, -fromTrim, (leftInner + rightInner) / 2);
    temperatures.leftInner = FuelTemperature.mix(
      last.leftInner,
      FuelTemperature.mix(last.leftInner, leftInner, last.leftOuter - quantities.leftOuter, leftOuter),
      fromTrim / 2,
      trim,
    );
    temperatures.rightInner = FuelTemperature.mix(
      last.rightInner,
      FuelTemperature.mix(last.rightInner, rightInner, last.rightOuter - quantities.rightOuter, rightOuter),
      fromTrim / 2,
      trim,
    );
  }

  /** Temperature of a tank after fuel was added, unchanged if nothing was added */
  private static mix(quantity: number, temperature: number, added: number, addedTemperature: number): number {
    return added > 0 ? (quantity * temperature + added * addedTemperature) / (quantity + added) : temperature;
  }
}

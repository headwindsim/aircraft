// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { ClockEvents, EventBus, Instrument, KeyEventManager } from '@microsoft/msfs-sdk';
import { EmergencyCrossfeed } from './EmergencyCrossfeed';
import { FuelTemperature } from './FuelTemperature';
import { GravityFuelFeed } from './GravityFuelFeed';
import { getMainFuelPumpPower } from './MainFuelPumpPower';
import { isStandbyFuelPumpOn } from './StandbyFuelPumps';
import { TrimTankControl, TrimTankValves } from './TrimTankControl';

/**
 * Moves fuel with the valves of the trim tank in the MSFS fuel system, see [FUEL_SYSTEM] in flight_model.cfg, and
 * supplies the engines there: with the power for the main pumps, the standby pumps, the gravity feed and the crossfeed valve.
 * The simulator does the rest of the fuel system: the center and the outer tanks have triggers in that file.
 * Publishes the estimated fuel temperatures too.
 */
export class FuelTransfer implements Instrument {
  /** Valve numbers in flight_model.cfg */
  private static readonly VALVES: Record<keyof TrimTankValves, number> = {
    centerToTrim: 13,
    leftInnerToTrim: 14,
    rightInnerToTrim: 15,
    trimToCenter: 16,
    trimToLeftInner: 17,
    trimToRightInner: 18,
  };

  /** Numbers in flight_model.cfg, where the gravity feed is a pump too, and the circuits of the main pumps in systems.cfg */
  private static readonly ENGINE_FEED = [
    {
      engine: 1,
      innerTank: 2,
      standbyPump: 8,
      gravityFeed: 10,
      mainPumps: [
        { pump: 2, circuit: 64 },
        { pump: 5, circuit: 66 },
      ],
    },
    {
      engine: 2,
      innerTank: 3,
      standbyPump: 9,
      gravityFeed: 11,
      mainPumps: [
        { pump: 3, circuit: 65 },
        { pump: 6, circuit: 67 },
      ],
    },
  ];

  /** The electrical simulation has no power yet while a flight loads and in the first second after that, in seconds */
  private static readonly ELECTRICAL_START_TIME = 5;

  private readonly trimTankControl = new TrimTankControl();

  private readonly gravityFuelFeeds = [new GravityFuelFeed(), new GravityFuelFeed()];

  private readonly emergencyCrossfeed = new EmergencyCrossfeed();

  private readonly fuelTemperature = new FuelTemperature();

  /** in seconds */
  private lastSimulationTime?: number;

  /** in seconds */
  private lastEngineFeedTime?: number;

  /** Time since the aircraft is ready after loading a flight, in seconds */
  private timeSinceReady = 0;

  private keyEventManager?: KeyEventManager;

  constructor(private readonly bus: EventBus) {
    KeyEventManager.getManager(this.bus).then((manager) => {
      this.keyEventManager = manager;
    });
  }

  /** @inheritdoc */
  public init(): void {
    const sub = this.bus.getSubscriber<ClockEvents>();

    sub
      .on('simTimeHiFreq')
      .atFrequency(1)
      .handle(() => this.update());

    // An engine without fuel pressure stops at once
    sub
      .on('simTimeHiFreq')
      .atFrequency(5)
      .handle(() => this.updateEngineFeed());
  }

  /** @inheritdoc */
  public onUpdate(): void {
    // noop
  }

  private update(): void {
    const kgPerGallon = SimVar.GetSimVarValue('FUEL WEIGHT PER GALLON', 'kilograms');
    const getQuantity = (tank: number): number =>
      SimVar.GetSimVarValue(`FUELSYSTEM TANK QUANTITY:${tank}`, 'gallons') * kgPerGallon;
    const getCapacity = (tank: number): number =>
      SimVar.GetSimVarValue(`FUELSYSTEM TANK CAPACITY:${tank}`, 'gallons') * kgPerGallon;
    const onGround = !!SimVar.GetSimVarValue('SIM ON GROUND', 'bool');
    const leftInnerTank = getQuantity(2);
    const rightInnerTank = getQuantity(3);
    const trimTank = getQuantity(6);

    const isGearRetracted = ['CENTER', 'LEFT', 'RIGHT'].every(
      (gear) => SimVar.GetSimVarValue(`L:A32NX_GEAR_${gear}_POSITION`, 'number') < 1,
    );
    const timeToDestination = SimVar.GetSimVarValue('L:A32NX_FM_TIME_TO_DESTINATION', 'number');

    const valves = this.trimTankControl.update({
      onGround,
      gearRetracted: isGearRetracted,
      slatsRetracted: SimVar.GetSimVarValue('L:A32NX_LEFT_SLATS_ANGLE', 'degrees') < 1,
      altitude: SimVar.GetSimVarValue('PRESSURE ALTITUDE', 'feet'),
      centerOfGravity: SimVar.GetSimVarValue('CG PERCENT', 'percent'),
      grossWeight: SimVar.GetSimVarValue('TOTAL WEIGHT', 'kilograms'),
      timeToDestination: timeToDestination > 0 ? timeToDestination : null,
      manualCenterTransfer: !!SimVar.GetSimVarValue('L:A32NX_OVHD_FUEL_MODESEL_MANUAL', 'bool'),
      centerTank: getQuantity(1),
      leftInnerTank,
      rightInnerTank,
      trimTank,
      centerTankCapacity: getCapacity(1),
      innerTankCapacity: getCapacity(2),
      trimTankCapacity: getCapacity(6),
    });

    for (const [name, index] of Object.entries(FuelTransfer.VALVES)) {
      this.setValve(index, valves[name as keyof TrimTankValves]);
    }

    SimVar.SetSimVarValue('L:A32NX_FUEL_TRIM_TANK_TRANSFERRED', 'bool', this.trimTankControl.hasTransferredTrimTank);

    const simulationTime = SimVar.GetSimVarValue('E:SIMULATION TIME', 'seconds');
    const temperatures = this.fuelTemperature.update({
      onGround,
      deltaTime: simulationTime - (this.lastSimulationTime ?? simulationTime),
      totalAirTemperature: SimVar.GetSimVarValue('TOTAL AIR TEMPERATURE', 'celsius'),
      quantities: {
        leftOuter: getQuantity(4),
        leftInner: leftInnerTank,
        rightInner: rightInnerTank,
        rightOuter: getQuantity(5),
        trim: trimTank,
      },
    });
    this.lastSimulationTime = simulationTime;

    SimVar.SetSimVarValue('L:A32NX_FUEL_TEMPERATURE_LEFT_OUTER', 'celsius', temperatures.leftOuter);
    SimVar.SetSimVarValue('L:A32NX_FUEL_TEMPERATURE_LEFT_INNER', 'celsius', temperatures.leftInner);
    SimVar.SetSimVarValue('L:A32NX_FUEL_TEMPERATURE_RIGHT_INNER', 'celsius', temperatures.rightInner);
    SimVar.SetSimVarValue('L:A32NX_FUEL_TEMPERATURE_TRIM', 'celsius', temperatures.trim);
  }

  /** Supplies the main pumps with power, and switches the standby pumps and the gravity feed, which replace them */
  private updateEngineFeed(): void {
    const isSwitchedOn = (pump: number): boolean => !!SimVar.GetSimVarValue(`FUELSYSTEM PUMP SWITCH:${pump}`, 'bool');
    const isActive = (pump: number): boolean => !!SimVar.GetSimVarValue(`FUELSYSTEM PUMP ACTIVE:${pump}`, 'bool');

    const simulationTime = SimVar.GetSimVarValue('E:SIMULATION TIME', 'seconds');
    const deltaTime = simulationTime - (this.lastEngineFeedTime ?? simulationTime);
    this.lastEngineFeedTime = simulationTime;

    if (SimVar.GetSimVarValue('L:A32NX_IS_READY', 'number') === 1) {
      this.timeSinceReady += Math.max(deltaTime, 0);
    }
    // Without this the engines would stop: the simulator also switches the gravity feed off once while a flight loads
    const isElectricalSystemStarted = this.timeSinceReady > FuelTransfer.ELECTRICAL_START_TIME;
    const isPowered = (bus: string): boolean =>
      !isElectricalSystemStarted || !!SimVar.GetSimVarValue(`L:A32NX_ELEC_${bus}_BUS_IS_POWERED`, 'bool');

    const isAc1Powered = isPowered('AC_1');
    const isAc2Powered = isPowered('AC_2');
    const isDc1Powered = isPowered('DC_1');
    const onGround = !!SimVar.GetSimVarValue('SIM ON GROUND', 'bool');
    const pressureAltitude = SimVar.GetSimVarValue('PRESSURE ALTITUDE', 'feet');
    const kgPerGallon = SimVar.GetSimVarValue('FUEL WEIGHT PER GALLON', 'kilograms');
    const isCrossfeedOpen = SimVar.GetSimVarValue('FUELSYSTEM VALVE OPEN:3', 'number') >= 1;

    const mainPumpPower = getMainFuelPumpPower({
      isAc2Powered,
      isDc1Powered,
      isDc2Powered: isPowered('DC_2'),
      isDcEssPowered: isPowered('DC_ESS'),
      isOnBatteries: isElectricalSystemStarted && isPowered('AC_STAT_INV'),
      isLeftPump2Running: isActive(FuelTransfer.ENGINE_FEED[0].mainPumps[1].pump),
    });
    this.setPumpPower(FuelTransfer.ENGINE_FEED[0].mainPumps[0].circuit, mainPumpPower.leftPump1);
    this.setPumpPower(FuelTransfer.ENGINE_FEED[0].mainPumps[1].circuit, mainPumpPower.leftPump2);
    this.setPumpPower(FuelTransfer.ENGINE_FEED[1].mainPumps[0].circuit, mainPumpPower.rightPump1);
    this.setPumpPower(FuelTransfer.ENGINE_FEED[1].mainPumps[1].circuit, mainPumpPower.rightPump2);

    const crossfeedPosition = this.emergencyCrossfeed.update({
      areMainBusesLost: !isAc1Powered && !isAc2Powered,
      onGround,
      isSwitchedOn: !!SimVar.GetSimVarValue('FUELSYSTEM VALVE SWITCH:3', 'bool'),
    });
    if (crossfeedPosition !== undefined) {
      this.setValve(3, crossfeedPosition);
    }

    const sides = FuelTransfer.ENGINE_FEED.map((side) => ({
      ...side,
      engineMasterOn: !!SimVar.GetSimVarValue(`FUELSYSTEM VALVE SWITCH:${side.engine}`, 'bool'),
      isMainPumpActive: side.mainPumps.some(({ pump }) => isActive(pump)),
      isStandbyPumpOn: false,
    }));

    sides.forEach((side, index) => {
      const { mainPumps } = side;
      side.isStandbyPumpOn = isStandbyFuelPumpOn({
        mainPumpsOn: [isSwitchedOn(mainPumps[0].pump), isSwitchedOn(mainPumps[1].pump)],
        mainPumpsRunning: [isActive(mainPumps[0].pump), isActive(mainPumps[1].pump)],
        isPowered: isAc1Powered && isDc1Powered,
        onGround,
        engineMasterOn: side.engineMasterOn,
        isFedByOtherSide: isCrossfeedOpen && sides[1 - index].isMainPumpActive,
      });
    });

    sides.forEach((side, index) => {
      const otherSide = sides[1 - index];
      const isGravityFeedConnected = this.gravityFuelFeeds[index].update(
        {
          onGround,
          pressureAltitude,
          innerTank: SimVar.GetSimVarValue(`FUELSYSTEM TANK QUANTITY:${side.innerTank}`, 'gallons') * kgPerGallon,
          engineMasterOn: side.engineMasterOn,
          isPumpRunning: side.isMainPumpActive || side.isStandbyPumpOn,
          isFedByOtherSide: isCrossfeedOpen && (otherSide.isMainPumpActive || otherSide.isStandbyPumpOn),
        },
        deltaTime,
      );

      for (const [pump, isOn] of [
        [side.standbyPump, side.isStandbyPumpOn],
        [side.gravityFeed, isGravityFeedConnected],
      ] as const) {
        if (isSwitchedOn(pump) !== isOn) {
          this.keyEventManager?.triggerKey('FUELSYSTEM_PUMP_SET', true, pump, isOn ? 1 : 0);
        }
      }
    });
  }

  /**
   * Connects the circuit of a pump to the bus that always has power, or disconnects it. This stops the pump without moving its
   * button. Switching the circuit or its breaker with key events has no effect.
   */
  private setPumpPower(circuit: number, isPowered: boolean): void {
    const isConnected = !!SimVar.GetSimVarValue(`CIRCUIT CONNECTION ON:${circuit}`, 'bool');
    if (isConnected !== isPowered) {
      this.keyEventManager?.triggerKey('ELECTRICAL_BUS_TO_CIRCUIT_CONNECTION_TOGGLE', true, 1, circuit);
    }
  }

  private setValve(index: number, open: boolean): void {
    const isOpen = !!SimVar.GetSimVarValue(`FUELSYSTEM VALVE SWITCH:${index}`, 'bool');
    if (isOpen !== open) {
      this.keyEventManager?.triggerKey('FUELSYSTEM_VALVE_SET', true, index, open ? 1 : 0);
    }
  }
}

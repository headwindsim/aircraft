import React, { FC } from 'react';
import { useSimVar, useArinc429Var, usePersistentSetting } from '@flybywiresim/fbw-sdk-react';
import { fuelForDisplay, fuelInTanksForDisplay } from '../../Common/FuelFunctions';
import { Triangle } from '../../Common/Shapes';
import { PageTitle } from '../../Common/PageTitle';
import { EcamPage } from '../../Common/EcamPage';
import { getCollectorCellQuantity } from './CollectorCell';

import './Fuel.scss';
import './FuelA330.scss';

/** A tank counts as empty below this, in gallons */
const EMPTY_TANK = 1;

/** The quantity of an inner tank is amber below this, in kg. Same value as for the low level warning of the FWC. */
const INNER_LOW_LEVEL = 2_520;

/** The quantities of the wing tanks pulse if the difference between the wings is bigger than this, in kg */
const MAX_WING_IMBALANCE = 3_000;

/** There is no temperature indication with less fuel than this, in kg */
const OUTER_MIN_QUANTITY_FOR_TEMPERATURE = 1_100;
const TRIM_MIN_QUANTITY_FOR_TEMPERATURE = 1_000;

export const FuelPage = () => {
  const [crossFeedPosition] = useSimVar('FUELSYSTEM VALVE OPEN:3', 'number', 500);

  const [tankLeftOuter] = useSimVar('FUELSYSTEM TANK QUANTITY:4', 'gallons', 500);
  const [tankLeftInner] = useSimVar('FUELSYSTEM TANK QUANTITY:2', 'gallons', 500);
  const [tankCenter] = useSimVar('FUELSYSTEM TANK QUANTITY:1', 'gallons', 500);
  const [tankRightInner] = useSimVar('FUELSYSTEM TANK QUANTITY:3', 'gallons', 500);
  const [tankRightOuter] = useSimVar('FUELSYSTEM TANK QUANTITY:5', 'gallons', 500);
  const [tankTrim] = useSimVar('FUELSYSTEM TANK QUANTITY:6', 'gallons', 500);
  const [leftOuterInnerValve] = useSimVar('FUELSYSTEM VALVE OPEN:4', 'bool', 500);
  const [rightOuterInnerValve] = useSimVar('FUELSYSTEM VALVE OPEN:5', 'bool', 500);

  const [useMetric] = usePersistentSetting('CONFIG_USING_METRIC_UNIT');

  const [leftConsumption] = useSimVar('L:A32NX_FUEL_USED:1', 'number', 1000); // Note these values are in KG
  const [rightConsumption] = useSimVar('L:A32NX_FUEL_USED:2', 'number', 1000);

  const leftFuelUsed = fuelForDisplay(leftConsumption, useMetric);
  const rightFuelUsed = fuelForDisplay(rightConsumption, useMetric);

  const [fuelWeightPerGallon] = useSimVar('FUEL WEIGHT PER GALLON', 'kilogram', 60_000);

  const toKilograms = (gallons: number) => gallons * fuelWeightPerGallon;
  const toDisplay = (gallons: number) => fuelInTanksForDisplay(gallons, useMetric, fuelWeightPerGallon);

  const [leftInnerTemperature] = useSimVar('L:A32NX_FUEL_TEMPERATURE_LEFT_INNER', 'celsius', 1000);
  const [rightInnerTemperature] = useSimVar('L:A32NX_FUEL_TEMPERATURE_RIGHT_INNER', 'celsius', 1000);
  const leftCollectorCell = getCollectorCellQuantity('L', toKilograms(tankLeftInner), leftInnerTemperature);
  const rightCollectorCell = getCollectorCellQuantity('R', toKilograms(tankRightInner), rightInnerTemperature);

  const isImbalanced =
    Math.abs(toKilograms(tankLeftOuter + tankLeftInner - tankRightInner - tankRightOuter)) > MAX_WING_IMBALANCE;
  const wingTankClass = `TankQuantity${isImbalanced ? ' Pulse' : ''}`;
  const innerTankClass = (gallons: number) =>
    `${wingTankClass}${toKilograms(gallons) < INNER_LOW_LEVEL ? ' Abnormal' : ''}`;

  return (
    // This is already in an svg so we should remove the containing one - TODO remove style once we are not in the Asobo ECAM
    <EcamPage name="sd-fuel-page">
      <PageTitle x={14} y={16} text="FUEL" />

      {/* Engines */}
      <>
        <text className="FuelUsed" x={300} y={28}>
          F.USED
        </text>
        <text className="FuelUsed" x={300} y={50}>
          1+2
        </text>
        <text className="UsedQuantity" x={301} y={76}>
          {leftFuelUsed + rightFuelUsed}
        </text>
        <text className="Unit" textAnchor="middle" x={301} y={98}>
          {useMetric ? 'KG' : 'LBS'}
        </text>

        {/* Left engine */}
        <line className="EngineLine" x1="222" y1="31" x2="254" y2="21" />
        <EngineStatus x={202} y={41} engineNumber={1} fuelUsed={leftFuelUsed} />

        {/* Right engine */}
        <line className="EngineLine" x1="378" y1="31" x2="346" y2="21" />
        <EngineStatus x={398} y={41} engineNumber={2} fuelUsed={rightFuelUsed} />
      </>

      <Wings />

      {/* Left */}
      <>
        <line className="FlowShape" x1={202} y1={84} x2={202} y2={76} />
        <EngineLpValve x={202} y={100} engineNumber={1} />
        <FeedPumps side="L" hasFuelForStandbyPump={toKilograms(tankLeftInner) > leftCollectorCell} />

        {/* Quantities */}
        <text className={wingTankClass} x={76} y={279}>
          {toDisplay(tankLeftOuter)}
        </text>
        <text className={innerTankClass(tankLeftInner)} x={194} y={313}>
          {toDisplay(tankLeftInner)}
        </text>
        <text className="CollectorCellQuantity" x={212} y={268}>
          {fuelForDisplay(leftCollectorCell, useMetric)}
        </text>

        {leftOuterInnerValve && tankLeftOuter > EMPTY_TANK ? (
          <Triangle x={80} y={310} colour="Green" fill={0} orientation={90} />
        ) : null}

        {/* Temperatures, one unit for both tanks */}
        {toKilograms(tankLeftOuter) >= OUTER_MIN_QUANTITY_FOR_TEMPERATURE && (
          <FuelTemperature x={62} y={350} tank="LEFT_OUTER" />
        )}
        <text className="TemperatureUnit" x={76} y={350}>
          °C
        </text>
        <FuelTemperature x={130} y={350} tank="LEFT_INNER" />
      </>

      {/* Center */}
      <>
        {/* CrossFeed valve */}
        <CrossFeedValve x={300} y={150} />
        <line className="FlowShape" x1={crossFeedPosition === 1 ? 202 : 269} y1={150} x2={285} y2={150} />
        <line className="FlowShape" x1={315} y1={150} x2={crossFeedPosition === 1 ? 398 : 331} y2={150} />

        <CenterTankPumps hasFuel={tankCenter > EMPTY_TANK} />

        <text className="TankQuantity" x={332} y={313}>
          {toDisplay(tankCenter)}
        </text>
      </>

      {/* Right */}
      <>
        <line className="FlowShape" x1={398} y1={84} x2={398} y2={76} />
        <EngineLpValve x={398} y={100} engineNumber={2} />
        <FeedPumps side="R" hasFuelForStandbyPump={toKilograms(tankRightInner) > rightCollectorCell} />

        {/* Quantities */}
        <text className={innerTankClass(tankRightInner)} x={470} y={313}>
          {toDisplay(tankRightInner)}
        </text>
        <text className={wingTankClass} x={577} y={279}>
          {toDisplay(tankRightOuter)}
        </text>
        <text className="CollectorCellQuantity" x={388} y={268}>
          {fuelForDisplay(rightCollectorCell, useMetric)}
        </text>

        {rightOuterInnerValve && tankRightOuter > EMPTY_TANK ? (
          <Triangle x={520} y={310} colour="Green" fill={0} orientation={-90} />
        ) : null}

        {/* The right outer tank has no temperature indication */}
        <FuelTemperature x={506} y={350} tank="RIGHT_INNER" />
        <text className="TemperatureUnit" x={509} y={350}>
          °C
        </text>
      </>

      {/* Trim tank */}
      <TrimTank
        quantity={toDisplay(tankTrim)}
        hasTemperature={toKilograms(tankTrim) >= TRIM_MIN_QUANTITY_FOR_TEMPERATURE}
      />

      <Apu />

      {/* F. FLOW */}
      <FuelFlow useMetric={useMetric} />

      {/* FOB */}
      <FOB useMetric={useMetric} />
    </EcamPage>
  );
};

/** The LP valve of the APU, next to the trim tank because this has the same pipe to the rear */
const Apu = () => {
  // Use as a surrogate for fire valve being open or closed.
  const apuN = useArinc429Var('L:A32NX_APU_N', 500);
  const [apuFirePB] = useSimVar('L:A32NX_FIRE_BUTTON_APU', 'boolean', 1000);
  // APU fire P/B out = Amber APU only
  // White APU and triangle only if APU off
  // Green triangle if the APU gets fuel
  const apuNAtOrBelow20 = apuN.valueOr(0) <= 20;
  let color = 'Green';
  if (apuFirePB) {
    color = 'Amber';
  } else if (apuNAtOrBelow20) {
    color = 'White';
  }

  return (
    <g id="APU">
      <text className={apuFirePB ? 'Amber' : 'White'} x={246} y={411} textAnchor="end" alignmentBaseline="central">
        APU
      </text>
      {apuFirePB && apuNAtOrBelow20 ? null : (
        <Triangle x={259} y={420} colour={color} fill={apuFirePB ? 1 : 0} orientation={180} />
      )}
    </g>
  );
};

type FuelFlowProps = {
  useMetric: boolean;
};

const FuelFlow = ({ useMetric }: FuelFlowProps) => {
  const [leftFuelFlow] = useSimVar('L:A32NX_ENGINE_FF:1', 'number', 1000); // KG/HR
  const [rightFuelFlow] = useSimVar('L:A32NX_ENGINE_FF:2', 'number', 1000);

  return (
    <text x={15} y={459}>
      <tspan className="TotalLabel">F.FLOW 1+2:</tspan>
      <tspan className="TotalValue" dx={4}>
        {fuelForDisplay(leftFuelFlow + rightFuelFlow, useMetric, 60)}
      </tspan>
      <tspan className="TotalUnit" dx={4}>
        {useMetric ? 'KG' : 'LBS'}/MIN
      </tspan>
    </text>
  );
};

type FOBProps = {
  useMetric: boolean;
};

const FOB = ({ useMetric }: FOBProps) => {
  const [fob] = useSimVar('L:A32NX_TOTAL_FUEL_QUANTITY', 'number', 1000);

  return (
    <text x={15} y={492}>
      <tspan className="TotalLabel">FOB:</tspan>
      <tspan className="TotalValue" dx={4}>
        {fuelForDisplay(fob, useMetric, 1, 2)}
      </tspan>
      <tspan className="TotalUnit" dx={4}>
        {useMetric ? 'KG' : 'LBS'}
      </tspan>
    </text>
  );
};

const Wings = () => (
  <>
    <Wing />
    <g transform="translate(600 0) scale(-1 1)">
      <Wing />
    </g>
  </>
);

/** The left half of the tanks */
const Wing = () => (
  <g className="ThickShape">
    {/* Bottom line */}
    <path d="M 15,255 L 15,330 L 300,330" strokeLinecap="round" />

    {/* Top line, interrupted by the pumps */}
    <path d="M 15,255 L 115,239.1" />
    <path d="M 139,235.3 L 190,227.2" />
    <path d="M 214,223.4 L 224,221.8" />
    <path d="M 248,218 L 267,215 L 300,215" />

    {/* Tank lines. The short one is the collector cell, only the standby pump is outside of it. */}
    <path d="M 85,244 L 85,330" />
    <path d="M 164,231.5 L 164,278" />
    <path d="M 267,215 L 259,330" />
  </g>
);

type FuelTemperatureProps = {
  x: number;
  y: number;
  tank: 'LEFT_OUTER' | 'LEFT_INNER' | 'RIGHT_INNER' | 'TRIM';
};

/** The temperature without its unit */
const FuelTemperature: FC<FuelTemperatureProps> = ({ x, y, tank }) => {
  const [temperature] = useSimVar(`L:A32NX_FUEL_TEMPERATURE_${tank}`, 'celsius', 1000);
  const [onGround] = useSimVar('SIM ON GROUND', 'bool', 1000);

  const isInner = tank === 'LEFT_INNER' || tank === 'RIGHT_INNER';
  const isTooHot = isInner && temperature > (onGround ? 45 : 49);
  const isTooCold = temperature < (isInner ? -37 : -40);

  return (
    <text className={`Temperature${isTooHot || isTooCold ? ' Abnormal' : ''}`} x={x} y={y}>
      {Math.round(temperature)}
    </text>
  );
};

type TrimTankProps = {
  /** in the unit of the display */
  quantity: number;
  hasTemperature: boolean;
};

/** The trim tank with its isolation valve, and an arrow for each tank that gives fuel to it or gets fuel from it */
const TrimTank: FC<TrimTankProps> = ({ quantity, hasTemperature }) => {
  // See Valve.13 to Valve.18 in flight_model.cfg
  const [centerToTrim] = useSimVar('FUELSYSTEM VALVE OPEN:13', 'bool', 500);
  const [leftInnerToTrim] = useSimVar('FUELSYSTEM VALVE OPEN:14', 'bool', 500);
  const [rightInnerToTrim] = useSimVar('FUELSYSTEM VALVE OPEN:15', 'bool', 500);
  const [trimToCenter] = useSimVar('FUELSYSTEM VALVE OPEN:16', 'bool', 500);
  const [trimToLeftInner] = useSimVar('FUELSYSTEM VALVE OPEN:17', 'bool', 500);
  const [trimToRightInner] = useSimVar('FUELSYSTEM VALVE OPEN:18', 'bool', 500);

  const isOpen =
    centerToTrim || leftInnerToTrim || rightInnerToTrim || trimToCenter || trimToLeftInner || trimToRightInner;

  return (
    <g id="TrimTank">
      {/* An aft transfer from the center tank shows the arrows of the inner tanks too */}
      <TrimTankTransfer x={164} aft={!!leftInnerToTrim || !!centerToTrim} forward={!!trimToLeftInner} />
      <TrimTankTransfer x={300} aft={!!centerToTrim} forward={!!trimToCenter} />
      <TrimTankTransfer x={436} aft={!!rightInnerToTrim || !!centerToTrim} forward={!!trimToRightInner} />

      <line className="FlowShape" x1={148} y1={390} x2={452} y2={390} />
      <line className="FlowShape" x1={300} y1={390} x2={300} y2={402} />
      <g className="ThickShape ValveGreen">
        <circle cx={300} cy={417} r={15} />
        <EngineLpValveLine x={300} y={417} position={isOpen ? 100 : 0} />
      </g>
      <line className="FlowShape" x1={300} y1={432} x2={300} y2={470} />

      <rect className="ThickShape" x={256} y={470} width={88} height={28} />
      <text className="TankQuantity" x={336} y={485}>
        {quantity}
      </text>
      {hasTemperature && (
        <>
          <FuelTemperature x={386} y={485} tank="TRIM" />
          <text className="TemperatureUnit" x={389} y={485}>
            °C
          </text>
        </>
      )}
    </g>
  );
};

type TrimTankTransferProps = {
  x: number;
  aft: boolean;
  forward: boolean;
};

const TrimTankTransfer: FC<TrimTankTransferProps> = ({ x, aft, forward }) => {
  if (aft) {
    return (
      <>
        <line className="GreenLine" x1={x} y1={332} x2={x} y2={371} />
        <Triangle x={x} y={389} colour="Green" fill={0} orientation={180} />
      </>
    );
  }

  if (forward) {
    return (
      <>
        <line className="GreenLine" x1={x} y1={353} x2={x} y2={390} />
        <Triangle x={x} y={335} colour="Green" fill={0} orientation={0} />
      </>
    );
  }

  return null;
};

type EngineStatusProps = {
  x: number;
  y: number;
  engineNumber: number;
  fuelUsed: number;
};

const EngineStatus = ({ x, y, engineNumber, fuelUsed }: EngineStatusProps) => {
  const [EngN2] = useSimVar(`TURB ENG N2:${engineNumber}`, 'Percent', 1000);

  return (
    <>
      <text className={EngN2 > 15 ? 'EngineNumber EngineNumberOn' : 'EngineNumber EngineNumberOff'} x={x} y={y}>
        {engineNumber}
      </text>
      <text className="UsedQuantity" x={x} y={y + 27}>
        {fuelUsed}
      </text>
    </>
  );
};

type EngineValveProps = {
  x: number;
  y: number;
  position: number;
};

const EngineLpValveLine = ({ x, y, position = 0 }: EngineValveProps) => {
  if (position === 0) {
    return <line x1={x - 15} y1={y} x2={x + 15} y2={y} />;
  }

  if (position > 0 && position < 100) {
    return <line x1={x - 11} y1={y - 11} x2={x + 11} y2={y + 11} />;
  }

  return <line x1={x} y1={y - 15} x2={x} y2={y + 15} />;
};

type EngineLpValveProps = {
  x: number;
  y: number;
  engineNumber?: number;
};

const EngineLpValve = ({ x, y, engineNumber }: EngineLpValveProps) => {
  const [position] = useSimVar(`FUELSYSTEM VALVE OPEN:${engineNumber}`, 'percent', 500);

  return (
    <g className={`ThickShape ${position < 100 ? 'ValveAmber' : 'ValveGreen'}`}>
      <circle cx={x} cy={y} r={15} />

      <EngineLpValveLine x={x} y={y} position={position} />
    </g>
  );
};

const CrossFeedValveLine = ({ x, y, position }: EngineValveProps) => {
  if (position === 0) {
    return <line x1={x} y1={y - 15} x2={x} y2={y + 15} />;
  }

  if (position > 0 && position < 100) {
    return <line x1={x - 11} y1={y - 11} x2={x + 11} y2={y + 11} />;
  }

  return <line x1={x - 15} y1={y} x2={x + 15} y2={y} />;
};

const CrossFeedValve = ({ x, y }: EngineLpValveProps) => {
  const [position] = useSimVar('FUELSYSTEM VALVE OPEN:3', 'percent', 500);

  return (
    <g className={`ThickShape ${position > 0 && position < 100 ? 'ValveAmber' : 'ValveGreen'}`}>
      <circle cx={x} cy={y} r={15} />

      <CrossFeedValveLine x={x} y={y} position={position} />
    </g>
  );
};

enum PumpState {
  /** In line, green */
  Running,
  /** Cross line, green. Normal for the pumps that run only when they are needed. */
  Standby,
  /** Cross line, amber */
  Stopped,
  /** LO, amber. The pump is on. */
  LowPressure,
}

type PumpProps = {
  /** Center of the symbol */
  x: number;
  /** Top of the symbol */
  y: number;
  state: PumpState;
};

const Pump: FC<PumpProps> = ({ x, y, state }) => {
  const isNormal = state === PumpState.Running || state === PumpState.Standby;

  return (
    <g className={`ThickShape ${isNormal ? 'PumpActive' : 'PumpInactive'}`}>
      <rect x={x - 12} y={y} width={24} height={30} />
      {state === PumpState.Running && <line x1={x} y1={y} x2={x} y2={y + 30} />}
      {(state === PumpState.Standby || state === PumpState.Stopped) && (
        <line x1={x - 8} y1={y + 15} x2={x + 8} y2={y + 15} />
      )}
      {state === PumpState.LowPressure && (
        <text className="LoIndication" x={x} y={y + 21}>
          LO
        </text>
      )}
    </g>
  );
};

type Side = 'L' | 'R';

const useBusIsPowered = (bus: string): boolean => {
  const [isPowered] = useSimVar(`L:A32NX_ELEC_${bus}_BUS_IS_POWERED`, 'bool', 1000);
  return !!isPowered;
};

const useMainPump = (pumpNumber: number): PumpState => {
  const [isOn] = useSimVar(`FUELSYSTEM PUMP SWITCH:${pumpNumber}`, 'bool', 500);
  // Not active without fuel or electrical power
  const [isActive] = useSimVar(`FUELSYSTEM PUMP ACTIVE:${pumpNumber}`, 'bool', 500);

  if (isActive) {
    return PumpState.Running;
  }
  return isOn ? PumpState.LowPressure : PumpState.Stopped;
};

type FeedPumpsProps = {
  side: Side;
  /** The standby pump is outside of the collector cell, so it cannot use the last fuel */
  hasFuelForStandbyPump: boolean;
};

/** The two main pumps and the standby pump of an engine */
const FeedPumps: FC<FeedPumpsProps> = ({ side, hasFuelForStandbyPump }) => {
  const pump1 = useMainPump(side === 'L' ? 2 : 3);
  const pump2 = useMainPump(side === 'L' ? 5 : 6);

  // FuelTransfer.ts switches the standby pump on if a main pump failed or is off
  const [isStandbyPumpOn] = useSimVar(`FUELSYSTEM PUMP SWITCH:${side === 'L' ? 8 : 9}`, 'bool', 500);
  const [isStandbyPumpActive] = useSimVar(`FUELSYSTEM PUMP ACTIVE:${side === 'L' ? 8 : 9}`, 'bool', 500);

  let standbyPump = PumpState.Standby;
  if (isStandbyPumpOn) {
    standbyPump = isStandbyPumpActive && hasFuelForStandbyPump ? PumpState.Running : PumpState.LowPressure;
  } else if (pump1 !== PumpState.Running || pump2 !== PumpState.Running) {
    standbyPump = PumpState.Stopped;
  }

  const [standbyX, outboardX, inboardX] = side === 'L' ? [127, 202, 236] : [473, 398, 364];

  return (
    <>
      <path className="FlowShape" d={`M ${outboardX},116 L ${outboardX},215`} />
      <path className="FlowShape" d={`M ${outboardX},190 L ${inboardX},190 L ${inboardX},215`} />
      {standbyPump === PumpState.Running && (
        <path className="FlowShape" d={`M ${outboardX},190 L ${standbyX},190 L ${standbyX},220`} />
      )}

      <Pump x={standbyX} y={220} state={standbyPump} />
      <Pump x={outboardX} y={215} state={side === 'L' ? pump1 : pump2} />
      <Pump x={inboardX} y={215} state={side === 'L' ? pump2 : pump1} />
    </>
  );
};

enum CenterTransfer {
  None,
  Automatic,
  Manual,
}

const useCenterTankPump = (side: Side, hasFuel: boolean): [PumpState, CenterTransfer] => {
  const isPowered = useBusIsPowered(side === 'L' ? 'AC_1' : 'AC_2');
  // the transfer valve is actually implemented as a pair of valves in series due to the way the MSFS fuel system triggers work
  const [transferValveAuto] = useSimVar(`FUELSYSTEM VALVE OPEN:${side === 'L' ? 11 : 12}`, 'percent over 100', 1000);
  const [transferValveInhibit] = useSimVar(`FUELSYSTEM VALVE OPEN:${side === 'L' ? 9 : 10}`, 'percent over 100', 1000);
  const [isOn] = useSimVar(`FUELSYSTEM VALVE SWITCH:${side === 'L' ? 9 : 10}`, 'bool', 1000);
  const [transferJunction] = useSimVar(`FUELSYSTEM JUNCTION SETTING:${side === 'L' ? 4 : 5}`, 'number', 1000);
  const isManual = transferJunction > 1.5;

  if (!hasFuel) {
    // The pumps stop automatically, but not in a manual transfer
    return [isManual && isOn && isPowered ? PumpState.LowPressure : PumpState.Standby, CenterTransfer.None];
  }
  if (!isOn || !isPowered) {
    return [PumpState.Stopped, CenterTransfer.None];
  }
  if (transferValveInhibit < 0.01 || (!isManual && transferValveAuto < 0.01)) {
    return [PumpState.Running, CenterTransfer.None];
  }
  return [PumpState.Running, isManual ? CenterTransfer.Manual : CenterTransfer.Automatic];
};

type CenterTankPumpsProps = {
  hasFuel: boolean;
};

/** The pumps run as long as there is fuel in the center tank. Arrows show if an inner tank gets some of it. */
const CenterTankPumps: FC<CenterTankPumpsProps> = ({ hasFuel }) => {
  const [leftPump, leftTransfer] = useCenterTankPump('L', hasFuel);
  const [rightPump, rightTransfer] = useCenterTankPump('R', hasFuel);
  const isLeftTransferring = leftTransfer !== CenterTransfer.None;
  const isRightTransferring = rightTransfer !== CenterTransfer.None;

  return (
    <>
      <Pump x={285} y={226} state={leftPump} />
      <Pump x={315} y={226} state={rightPump} />

      {leftPump === PumpState.Running && <line className="FlowShape" x1={285} y1={256} x2={285} y2={286} />}
      {rightPump === PumpState.Running && <line className="FlowShape" x1={315} y1={256} x2={315} y2={286} />}

      {(isLeftTransferring || isRightTransferring) && (
        <line
          className="FlowShape"
          x1={isLeftTransferring ? 282 : 315}
          y1={286}
          x2={isRightTransferring ? 318 : 285}
          y2={286}
        />
      )}
      {isLeftTransferring && (
        <Triangle
          x={265}
          y={286}
          colour="Green"
          fill={leftTransfer === CenterTransfer.Manual ? 1 : 0}
          orientation={-90}
        />
      )}
      {isRightTransferring && (
        <Triangle
          x={335}
          y={286}
          colour="Green"
          fill={rightTransfer === CenterTransfer.Manual ? 1 : 0}
          orientation={90}
        />
      )}
    </>
  );
};

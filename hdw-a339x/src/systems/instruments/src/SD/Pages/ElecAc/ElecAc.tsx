// Copyright (c) 2021-2023 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0
// Adapted from Headwind PR #135 by Jonny23787. A339X distribution and limits per DSC-24-20.

import React, { useRef, useState } from 'react';
import { useSimVar, useUpdate } from '@flybywiresim/fbw-sdk-react';
import { PageTitle } from '../../Common/PageTitle';
import { EcamPage } from '../../Common/EcamPage';
import { SvgGroup } from '../../Common/SvgGroup';
import {
  Arrow,
  Box,
  Bus,
  ElectricalProperty,
  Wire,
  inRange,
  status,
  useBus,
  useClosed,
  useFlag,
  useRectifier,
  useValue,
  trNames,
  TrNumber,
} from '../Electrical/Elements';

function useLoad(source: string) {
  const value = useValue(source, 'LOAD', 'Percent');
  const elapsed = useRef(0);
  const [overload, setOverload] = useState(false);
  useUpdate((ms: number) => {
    elapsed.current = value > 108 ? elapsed.current + ms : 0;
    const warning = elapsed.current > 10000;
    if (warning !== overload) setOverload(warning);
  });
  return { value, overload };
}

export function useGeneratorLoads() {
  const one = useLoad('ENG_GEN_1');
  const two = useLoad('ENG_GEN_2');
  const apu = useLoad('APU_GEN_1');
  return { one, two, apu };
}

type Load = ReturnType<typeof useLoad>;
type Supply = { x: number; y: number; source: string; load?: Load };

const AcMeter = ({ x, y, source, load }: Supply) => {
  const volts = useValue(source, 'POTENTIAL', 'Volts');
  const hz = useValue(source, 'FREQUENCY', 'Hertz');
  return (
    <SvgGroup x={x} y={y}>
      {load && <ElectricalProperty x={10} y={-23} value={load.value} unit="%" normal={!load.overload} />}
      <ElectricalProperty x={10} y={0} value={volts} unit="V" normal={inRange(volts, 110, 120)} />
      <ElectricalProperty x={10} y={23} value={hz} unit="HZ" normal={inRange(hz, 390, 410)} />
    </SvgGroup>
  );
};

const EngineGenerator = ({ x, number, load }: { x: number; number: 1 | 2; load: Load }) => {
  const [on] = useSimVar('GENERAL ENG MASTER ALTERNATOR:' + number, 'Bool', 150);
  const [running] = useSimVar('GENERAL ENG COMBUSTION:' + number, 'Bool', 250);
  const source = 'ENG_GEN_' + number;
  const fault = useFlag('OVHD_ELEC_' + source + '_PB_HAS_FAULT');
  const connected = useFlag('ELEC_' + source + '_IDG_IS_CONNECTED');
  const temp = useValue(source, 'IDG_OIL_OUTLET_TEMPERATURE', 'Celsius');
  const hot = temp > 185;
  const numberColor = running ? '' : 'Amber';
  return (
    <g transform={`translate(${x} 285)`} data-source={source}>
      <Box width={102} height={on ? 100 : 61} />
      <text className="Middle" y={22}>
        <tspan className={!running || !on || fault ? 'Amber' : ''}>GEN </tspan>
        <tspan className={numberColor}>{number}</tspan>
      </text>
      {on ? (
        <AcMeter x={0} y={68} source={source} load={load} />
      ) : (
        <text className="Middle" y={49}>
          OFF
        </text>
      )}
      <text className="Middle" y={126}>
        <tspan className={hot || !connected ? 'Amber' : ''}>IDG </tspan>
        <tspan className={numberColor}>{number}</tspan>
      </text>
      <text x={9} y={151} className={`Right ${status(!hot)} ${!hot && temp > 151 ? 'IdgAdvisory' : ''}`}>
        {Number.isFinite(temp) ? Math.round(temp) : 'XX'}
      </text>
      <text x={15} y={151} className="Cyan Small">
        °C
      </text>
      {!connected && (
        <text className="Middle Amber" y={176}>
          DISC
        </text>
      )}
    </g>
  );
};

const ApuGenerator = ({ feeding, load }: { feeding: boolean; load: Load }) => {
  const master = useFlag('OVHD_APU_MASTER_SW_PB_IS_ON');
  const [on] = useSimVar('APU GENERATOR SWITCH', 'Bool', 150);
  const fault = useFlag('OVHD_ELEC_APU_GEN_PB_HAS_FAULT');
  // The APU may still be on line during run-down after MASTER has been released.
  const active = master || feeding;
  return (
    <g transform="translate(300 285)" data-source="APU_GEN_1">
      <Arrow direction="up" x={0} y={-9} color={feeding ? 'Green' : ''} />
      {active && <Box width={115} height={on ? 100 : 61} />}
      <text y={22} className={`Middle ${active && (!on || fault) ? 'Amber' : ''}`}>
        APU GEN
      </text>
      {active &&
        (on ? (
          <AcMeter x={0} y={68} source="APU_GEN_1" load={load} />
        ) : (
          <text className="Middle" y={49}>
            OFF
          </text>
        ))}
    </g>
  );
};

const ExternalPower = ({ x, side, feeding }: { x: number; side: 'A' | 'B'; feeding: boolean }) => {
  const available = useFlag(side === 'A' ? 'EXT_PWR_AVAIL:1' : 'EXT_PWR_AVAIL:2');
  const source = side === 'A' ? 'EXT_PWR' : 'EXT_PWR_B';
  return (
    <g data-source={source} transform={`translate(${x} 411)`}>
      <Arrow x={0} y={-9} direction="up" color={feeding ? 'Green' : ''} />
      {available && <Box width={102} height={73} />}
      <text className="Middle" y={21}>
        EXT {side}
      </text>
      {available && <AcMeter x={0} y={44} source={source} />}
    </g>
  );
};

const TrLabel = ({ x, y, number, supplied }: { x: number; y: number; number: TrNumber; supplied: boolean }) => {
  const { currentOk, failed } = useRectifier(number, false);
  return (
    <SvgGroup x={x} y={y}>
      <text y={0} className={`Small Middle ${failed || !currentOk ? 'Amber' : ''}`}>
        {number === 4 ? (
          <>
            <tspan x={0} y={-19}>
              APU
            </tspan>
            <tspan x={0} y={0}>
              TR
            </tspan>
          </>
        ) : (
          trNames[number]
        )}
      </text>
      <Arrow x={0} y={13} direction="up" color={supplied ? 'Green' : ''} />
    </SvgGroup>
  );
};

const Backup = ({ emergency, active, fault }: { emergency: boolean; active: boolean; fault: boolean }) => {
  const source = emergency ? 'EMER_GEN' : 'STAT_INV';
  return (
    <g data-source={source} transform={`translate(${emergency ? 181 : 419} 29)`}>
      {active && <Box width={117} height={74} />}
      <text y={21} className={`Middle ${fault ? 'Amber' : ''}`}>
        {emergency ? 'EMER GEN' : 'STAT INV'}
      </text>
      <Arrow x={emergency ? 72 : -72} y={14} direction={emergency ? 'right' : 'left'} color={active ? 'Green' : ''} />
      {active && <AcMeter x={0} y={44} source={source} />}
    </g>
  );
};

export const ElecAcPage = ({ loads }: { loads: ReturnType<typeof useGeneratorLoads> }) => {
  const [ground] = useSimVar('SIM ON GROUND', 'Bool', 200);
  const ac1 = useBus('AC_1');
  const ac2 = useBus('AC_2');
  const ess = useBus('AC_ESS');
  const shed = !useBus('AC_ESS_SHED');
  const from1 = useClosed('3XC1');
  const from2 = useClosed('3XC2');
  const essTr = useClosed('15XE1');
  const emergency = useClosed('2XE');
  const emergencyFault = useFlag('OVHD_EMER_ELEC_RAT_AND_EMER_GEN_HAS_FAULT');
  const inverter = useClosed('15XE2');
  const invFault = useFlag('ELEC_STAT_INV_HAS_FAILED');
  const eng1 = useClosed('9XU1');
  const eng2 = useClosed('9XU2');
  const apu = useClosed('3XS');
  const a = useClosed('3XG');
  const b = useClosed('3XG_B');
  const left = useClosed('11XU1');
  const right = useClosed('11XU2');
  const middle = useClosed('11XU3');
  const commercial = useFlag('OVHD_ELEC_COMMERCIAL_PB_IS_ON');
  const galley = useFlag('ELEC_GALLEY_IS_SHED');
  const partial = useFlag('ELEC_GALLEY_PARTIALLY_SHED');
  const legend = !commercial ? 'COMMERCIAL OFF' : !galley ? '' : partial ? 'GALLEY PARTIALLY SHED' : 'GALLEY SHED';

  return (
    <EcamPage name="main-elec-ac">
      <PageTitle x={12} y={18} text="ELEC AC" />
      {from1 && <Wire description="3XC1" d="M64 196 V132 H244" />}
      {from2 && <Wire description="3XC2" d="M536 196 V132 H356" />}
      {essTr && <Wire description="15XE1" d="M300 117 V40" />}
      {emergency && <Wire description="2XE" d="M261 43 H300" />}
      {inverter && ess && <Wire description="15XE2" d="M339 43 H300 V117" />}
      <Backup emergency active={emergency} fault={emergencyFault} />
      <Backup emergency={false} active={inverter && ess} fault={invFault} />
      <TrLabel x={300} y={20} number={3} supplied={essTr} />
      <Bus x={300} y={117} width={112} name="AC ESS" powered={ess} shed={shed} />
      <TrLabel x={99} y={174} number={1} supplied={ac1} />
      <TrLabel x={495} y={174} number={2} supplied={ac2} />
      <TrLabel x={566} y={174} number={4} supplied={ac2} />

      {/* The middle tie separates the two transfer rails. Never infer a feed from a PB. */}
      {left && <Wire description="11XU1" d="M64 238 V253 H203" />}
      {right && <Wire description="11XU2" d="M536 238 V253 H397" />}
      {middle && <Wire description="11XU3" d="M203 253 H397" />}
      {eng1 && <Wire description="9XU1" d="M64 285 V238" />}
      {eng2 && <Wire description="9XU2" d="M536 285 V238" />}
      {apu && <Wire description="3XS" d={middle ? 'M300 270 V253' : 'M300 270 V253 H203'} />}
      {!!ground && b && <Wire description="3XG_B" d="M203 396 V253" />}
      {!!ground && a && <Wire description="3XG" d="M397 396 V253" />}
      {(left || eng1) && <Arrow x={64} y={233} color="Green" direction="up" />}
      {(right || eng2) && <Arrow x={536} y={233} color="Green" direction="up" />}
      <Bus x={64} y={196} width={102} name="AC 1" powered={ac1} />
      <Bus x={536} y={196} width={122} name="AC 2" powered={ac2} />
      <EngineGenerator x={64} number={1} load={loads.one} />
      <EngineGenerator x={536} number={2} load={loads.two} />
      <ApuGenerator feeding={apu} load={loads.apu} />
      {!!ground && <ExternalPower x={203} side="B" feeding={b} />}
      {!!ground && <ExternalPower x={397} side="A" feeding={a} />}
      {legend && (
        <text x={300} y={ground ? 507 : 425} className="Middle Small">
          {legend}
        </text>
      )}
    </EcamPage>
  );
};

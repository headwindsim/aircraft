// Copyright (c) 2021-2023 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0
// Adapted from Headwind PR #135 by Jonny23787. A339X DC network per DSC-24-20.

import React from 'react';
import { PageTitle } from '../../Common/PageTitle';
import { EcamPage } from '../../Common/EcamPage';
import {
  Arrow,
  Box,
  Bus,
  ElectricalProperty,
  Wire,
  inRange,
  useBus,
  useClosed,
  useFlag,
  useRectifier,
  useValue,
  trNames,
  TrNumber,
} from '../Electrical/Elements';

type BatteryProps = { x: number; number: 1 | 2 | 3; starting?: boolean };

const Battery = ({ x, number, starting = false }: BatteryProps) => {
  const name = 'BAT_' + number;
  const auto = useFlag('OVHD_ELEC_' + name + '_PB_IS_AUTO');
  const fault = useFlag('OVHD_ELEC_' + name + '_PB_HAS_FAULT');
  const volts = useValue(name, 'POTENTIAL', 'Volts');
  const amps = useValue(name, 'CURRENT', 'Ampere');
  const closed = useClosed('6PB' + number);
  const discharging = amps < 0;
  return (
    <g data-source={name} transform={`translate(${x} 117)`}>
      {closed && (
        <>
          <Wire
            description={'6PB' + number}
            d={amps === 0 ? 'M0 -35 V0' : 'M0 -35 V-22 M0 -12 V0'}
            amber={discharging}
          />
          {amps !== 0 && (
            <Arrow direction={discharging ? 'up' : 'down'} x={0} y={-17} color={discharging ? 'Amber' : 'Green'} />
          )}
        </>
      )}
      <Box width={106} height={auto ? 84 : 62} />
      <text className={`Middle ${fault ? 'Amber' : ''}`} y={23}>
        {number === 3 ? 'APU BAT' : 'BAT ' + number}
      </text>
      {auto ? (
        <>
          <ElectricalProperty x={11} y={49} value={volts} unit="V" normal={starting || inRange(volts, 25, 31)} />
          <ElectricalProperty x={11} y={75} value={Math.abs(amps)} unit="A" normal={starting || amps >= -5} />
        </>
      ) : (
        <text className="Middle" y={49}>
          OFF
        </text>
      )}
    </g>
  );
};

type RectifierProps = {
  number: TrNumber;
  x: number;
  supply: string;
  supplied: boolean;
  starting?: boolean;
};

const TransformerRectifier = ({ x, number, supply, supplied, starting = false }: RectifierProps) => {
  const { voltage, current, voltageOk, currentOk } = useRectifier(number, starting);
  const color = supplied ? '' : 'Amber';
  return (
    <g data-source={'TR_' + number} transform={`translate(${x} 357)`}>
      <Box width={106} height={85} />
      <text y={23} className={`Middle ${voltageOk && currentOk ? '' : 'Amber'}`}>
        {trNames[number]}
      </text>
      <ElectricalProperty x={11} y={49} value={voltage} unit="V" normal={voltageOk} />
      <ElectricalProperty x={11} y={75} value={current} unit="A" normal={currentOk} />
      <Arrow direction="up" x={0} y={96} color={color} />
      <text className={`Middle Small ${color}`} y={124}>
        {supply}
      </text>
    </g>
  );
};

export const ElecDcPage = () => {
  const dc1 = useBus('DC_1');
  const dc2 = useBus('DC_2');
  const dcEss = useBus('DC_ESS');
  const shed = !useBus('DC_ESS_SHED');
  const bat = useBus('DC_BAT');
  const apu = useBus('DC_APU');
  const ac1 = useBus('AC_1');
  const ac2 = useBus('AC_2');
  const feed1 = useClosed('3XC1');
  const feed2 = useClosed('3XC2');
  const essTrInput = useClosed('15XE1');
  const emergency = useClosed('2XE');
  const emerFault = useFlag('OVHD_EMER_ELEC_RAT_AND_EMER_GEN_HAS_FAULT');
  const service = useClosed('12XN');
  const tr1 = useClosed('5PU1');
  const tr2 = useClosed('5PU2');
  const trEss = useClosed('3PE');
  const trApu = useClosed('7PU');
  const dcTie1 = useClosed('1PC1');
  const dcTie2 = useClosed('1PC2');
  const batToEss = useClosed('4PC');
  const hotToEss = useClosed('2XB2');
  const invInput = useClosed('2XB1');
  const invVolts = useValue('STAT_INV', 'POTENTIAL', 'Volts');
  const invFault = useFlag('ELEC_STAT_INV_HAS_FAILED');
  const invLabel = `Small Middle ${invFault ? 'Amber' : ''}`;
  const starting = useClosed('10KA_AND_5KA');
  const essSource = emergency ? 'EMER GEN' : !essTrInput ? 'XX' : feed1 ? 'AC 1' : feed2 ? 'AC 2' : 'XX';
  const essLive = emergency ? !emerFault : essTrInput && ((feed1 && ac1) || (feed2 && ac2));

  return (
    <EcamPage name="main-elec-dc">
      <PageTitle x={12} y={18} text="ELEC DC" />
      {dcTie1 && <Wire description="1PC1" d="M64 249 V67 H129" />}
      {dcTie2 && <Wire description="1PC2" d="M376 249 V67 H307" />}
      {batToEss && <Wire description="4PC" d="M218 82 V249" />}
      {hotToEss && (
        <>
          <Wire description="2XB2" amber d="M290 201 V223 H250 V236" />
          <Arrow x={250} y={242} direction="down" color="Amber" />
        </>
      )}
      {tr1 && <Wire description="5PU1" d="M64 357 V279" />}
      {trEss && <Wire description="3PE" d="M218 357 V279" />}
      {tr2 && <Wire description="5PU2" d="M376 357 V279" />}
      {trApu && <Wire description="7PU" d="M535 357 V82" />}

      <Bus x={218} y={52} width={178} name="DC BAT" powered={bat} />
      <Bus x={508} y={52} width={132} name="DC APU" powered={apu} />
      <Battery x={146} number={1} />
      <Battery x={290} number={2} />
      <Battery x={469} number={3} starting={starting} />
      <Bus x={64} y={249} width={102} name="DC 1" powered={dc1} />
      <Bus x={218} y={249} width={148} name="DC ESS" powered={dcEss} shed={shed} />
      <Bus x={376} y={249} width={102} name="DC 2" powered={dc2} />
      <Arrow x={279} y={287} direction="down" color={invInput && invVolts > 0 ? 'Green' : ''} />
      <text x={279} y={315} className={invLabel}>
        STAT
      </text>
      <text x={279} y={336} className={invLabel}>
        INV
      </text>
      <TransformerRectifier number={1} x={64} supply="AC 1" supplied={ac1} />
      <TransformerRectifier number={3} x={218} supply={essSource} supplied={essLive} />
      <TransformerRectifier number={2} x={376} supply={service ? 'EXT A' : 'AC 2'} supplied={service || ac2} />
      <TransformerRectifier number={4} x={535} supply="AC 2" supplied={ac2} starting={starting} />
    </EcamPage>
  );
};

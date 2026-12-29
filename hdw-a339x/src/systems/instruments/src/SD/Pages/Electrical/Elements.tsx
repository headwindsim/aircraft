// Copyright (c) 2021-2023 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0
// Shared presentation adapted from Jonny23787's Headwind PR #135 (95ab2a71).

import React from 'react';
import { useSimVar } from '@flybywiresim/fbw-sdk-react';
import { SvgGroup } from '../../Common/SvgGroup';
import './Electrical.scss';

export const useFlag = (name: string) => !!useSimVar('L:A32NX_' + name, 'Bool', 150)[0];
export const useClosed = (name: string) => useFlag('ELEC_CONTACTOR_' + name + '_IS_CLOSED');
export const useBus = (name: string) => useFlag('ELEC_' + name + '_BUS_IS_POWERED');

export function useValue(source: string, suffix: string, unit: string): number {
  const [value] = useSimVar(`L:A32NX_ELEC_${source}_${suffix}`, unit, 250);
  return value;
}

export const inRange = (v: number, min: number, max: number) => v >= min && v <= max;
export const status = (normal: boolean) => (normal ? 'Green' : 'Amber');

type Point = { x: number; y: number };
type Reading = Point & { value: number; unit: string; normal: boolean };

export const ElectricalProperty = ({ x, y, value, unit, normal }: Reading) => (
  <SvgGroup x={x} y={y}>
    <text className={`Right ${status(normal && Number.isFinite(value))}`}>
      {Number.isFinite(value) ? Math.round(value) : 'XX'}
    </text>
    <text x={5} className="Cyan Small">
      {unit}
    </text>
  </SvgGroup>
);

export const Box = ({ width, height }: { width: number; height: number }) => (
  <rect x={-width / 2} className="Box" width={width} height={height} />
);

type BusProps = Point & { width: number; name: string; powered: boolean; shed?: boolean };
export const Bus = ({ x, y, width, name, powered, shed }: BusProps) => (
  <SvgGroup x={x} y={y}>
    <rect x={-width / 2} width={width} height={30} className="Bus" />
    <text y={23} className={`Large Middle ${status(powered)}`}>
      {name}
    </text>
    {shed && (
      <text y={49} className="Middle Small Amber">
        SHED
      </text>
    )}
  </SvgGroup>
);

type ArrowProps = Point & { direction: 'up' | 'down' | 'right' | 'left'; color?: string };
export const Arrow = ({ x, y, direction, color = '' }: ArrowProps) => (
  <path
    className={color}
    transform={`translate(${x} ${y}) rotate(${{ up: 0, right: 90, down: 180, left: 270 }[direction]})`}
    d="M-7 5 L0 -5 L7 5 Z"
  />
);

type WireProps = { d: string; description: string; amber?: boolean };
export const Wire = ({ d, description, amber }: WireProps) => (
  <path data-feed={description} className={status(!amber)} d={d} />
);

// TR numbers follow the Rust network, independent of their order on the display.
export const trNames = { 1: 'TR 1', 2: 'TR 2', 3: 'ESS TR', 4: 'APU TR' };
export type TrNumber = keyof typeof trNames;

export function useRectifier(number: TrNumber, starting: boolean) {
  const source = 'TR_' + number;
  const voltage = useValue(source, 'POTENTIAL', 'Volts');
  const current = useValue(source, 'CURRENT', 'Ampere');
  const failed = useFlag('ELEC_' + source + '_HAS_FAILED');
  const voltageOk = (number === 4 && starting) || inRange(voltage, 25, 31);
  const currentOk = !failed && current >= 2;
  return { voltage, current, voltageOk, currentOk, failed };
}

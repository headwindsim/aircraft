// Copyright (c) 2023-2024 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0
import React, { FC } from 'react';
import { useSimVar, Units, AirframeType } from '@flybywiresim/fbw-sdk-react';
import { maxZfwForTow, WV920 } from '../../Performance/Wv920';
import { IconPlane } from '@tabler/icons';
import { Box, LightningFill, PeopleFill, Rulers, Speedometer2 } from 'react-bootstrap-icons';
import { t, A320NoseOutline, A330NoseOutline, SU95NoseOutline, useAppSelector, getMaxPax } from '@flybywiresim/flypad';

interface InformationEntryProps {
  title: string;
  info: string;
}

const InformationEntry: FC<InformationEntryProps> = ({ children, title, info }) => (
  <div>
    <div className="flex flex-row items-center space-x-4 text-theme-highlight">
      {children}
      <p className="whitespace-nowrap">{title}</p>
    </div>
    <p className="whitespace-nowrap font-bold">{info}</p>
  </div>
);

export const OverviewPage = () => {
  let [airline] = useSimVar('ATC AIRLINE', 'String', 1_000);

  airline ||= 'Headwind Simulations';
  const [actualGrossWeight] = useSimVar('TOTAL WEIGHT', 'kilograms', 5_000);

  const getConvertedInfo = (metricValue: number, unitType: 'weight' | 'volume' | 'distance') => {
    const numberWithCommas = (x: number) => x.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

    switch (unitType) {
      case 'weight':
        return `${numberWithCommas(Units.kilogramToUser(metricValue))} [${Units.userWeightSuffixEis2}]`;
      case 'volume':
        return `${numberWithCommas(Units.litreToUser(metricValue))} [${Units.userVolumeSuffixEis2}]`;
      case 'distance':
        return `${numberWithCommas(metricValue)} [nm]`;
      default:
        throw new Error('Invalid unit type');
    }
  };

  const airframeInfo = useAppSelector((state) => state.config.airframeInfo);

  const wv920 = airframeInfo.weightVariant === 'WV920';
  const mass = (kg: number) => getConvertedInfo(kg, 'weight');
  const range = (low: number, high: number) => mass(low).split(' ')[0] + '–' + mass(high);

  return (
    <div className="mr-3 h-content-section-reduced w-min overflow-hidden rounded-lg border-2 border-theme-accent p-6">
      <h1 className="font-bold">
        {airframeInfo.name}
        {wv920 && ' · WV920'}
      </h1>
      <p>{airline}</p>
      {wv920 && <p className="text-sm">MZFW falls 1 kg per kg of TOW above {mass(WV920.sum - WV920.zfw)}.</p>}

      <div className="mt-6 flex items-center justify-center">
        {/* TODO: Make this SVG configurable */}

        {(() => {
          switch (airframeInfo.variant) {
            case AirframeType.A330_941:
              return <A330NoseOutline className="flip-horizontal -ml-96 mr-32 h-64 text-theme-text" />;
            case AirframeType.SU100_95:
              return <SU95NoseOutline className="flip-horizontal -ml-96 mr-32 h-64 text-theme-text" />;
            default:
              return <A320NoseOutline className="flip-horizontal -ml-96 mr-32 h-64 text-theme-text" />;
          }
        })()}
      </div>

      <div className="mt-8 flex flex-row space-x-10">
        <div className="flex flex-col space-y-8">
          <InformationEntry
            title={t('Dispatch.Overview.Model')}
            info={`${airframeInfo.variant} [${airframeInfo.icao}]`}
          >
            <IconPlane className="fill-current" size={23} stroke={1.5} strokeLinejoin="miter" />
          </InformationEntry>

          <InformationEntry
            title={t('Dispatch.Overview.MZFW')}
            info={wv920 ? range(maxZfwForTow(WV920.tow), WV920.zfw) : mass(airframeInfo.designLimits.weights.maxZfw)}
          >
            <Box size={23} />
          </InformationEntry>

          <InformationEntry title={t('Dispatch.Overview.MaximumPassengers')} info={`${getMaxPax()} passengers`}>
            <PeopleFill size={23} />
          </InformationEntry>
        </div>
        <div className="flex flex-col space-y-8">
          <InformationEntry title={t('Dispatch.Overview.Engines')} info={airframeInfo.engines}>
            <LightningFill size={23} />
          </InformationEntry>

          <InformationEntry
            title={t('Dispatch.Overview.MTOW')}
            info={getConvertedInfo(airframeInfo.designLimits.weights.maxGw, 'weight')}
          >
            <Box size={23} />
          </InformationEntry>
          {wv920 && (
            <InformationEntry title="MLW" info={mass(WV920.landing)}>
              <Box size={23} />
            </InformationEntry>
          )}
        </div>
        <div className="flex flex-col space-y-8">
          <InformationEntry
            title={t('Dispatch.Overview.Range')}
            info={getConvertedInfo(airframeInfo.designLimits.endurance.range, 'distance')}
          >
            <Rulers size={23} />
          </InformationEntry>

          <InformationEntry
            title={wv920 ? 'Hold incl. bags' : t('Dispatch.Overview.MaximumCargo')}
            info={getConvertedInfo(airframeInfo.designLimits.weights.maxCargo, 'weight')}
          >
            <Box size={23} />
          </InformationEntry>
          {wv920 && (
            <InformationEntry title="Max ramp" info={mass(WV920.ramp)}>
              <Box size={23} />
            </InformationEntry>
          )}
        </div>
        <div className="flex flex-col space-y-8">
          <InformationEntry title={t('Dispatch.Overview.MMO')} info={airframeInfo.designLimits.endurance.mmo}>
            <Speedometer2 size={23} />
          </InformationEntry>

          <InformationEntry
            title={t('Dispatch.Overview.MaximumFuelCapacity')}
            info={getConvertedInfo(airframeInfo.designLimits.weights.maxFuel, wv920 ? 'weight' : 'volume')}
          >
            <Box size={23} />
          </InformationEntry>

          <InformationEntry
            title={t('Dispatch.Overview.ActualGW')}
            info={getConvertedInfo(actualGrossWeight, 'weight')}
          >
            <Box size={23} />
          </InformationEntry>
        </div>
      </div>
    </div>
  );
};

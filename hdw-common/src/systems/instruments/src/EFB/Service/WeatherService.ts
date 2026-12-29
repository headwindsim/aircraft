// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { Metar as FbwApiMetar } from '@flybywiresim/api-client';
import { ConfigWeatherMap, NXDataStore } from '@flybywiresim/fbw-sdk-react';
import { BeyondATC, SayIntentions } from '@headwindsimulations/api-client';
import { Metar as MsfsMetar } from '@microsoft/msfs-sdk';

/**
 * Fetches the METAR of an airport from the source that is selected in the EFB settings.
 * @param icao the ICAO code of the airport
 * @returns the raw METAR
 * @throws if the source has no METAR for the airport or is not available
 */
export const fetchRawMetarBySource = async (icao: string): Promise<string> => {
  const source = NXDataStore.getLegacy('CONFIG_METAR_SRC', 'MSFS');

  if (source === 'BATC') {
    const metar = await BeyondATC.getMetar(icao.toUpperCase()).catch(() => undefined);
    if (!metar) {
      throw new Error('BEYONDATC METAR NOT AVAILABLE');
    }
    if (metar === 'no_airport_found') {
      throw new Error('No METAR available');
    }

    return metar;
  }

  if (source === 'SAI') {
    const key = NXDataStore.getLegacy('CONFIG_SAI_LOGON_KEY', '');
    const metar = key
      ? await SayIntentions.getMetar({ key, icao: icao.toUpperCase() }).catch(() => undefined)
      : undefined;
    if (!metar) {
      throw new Error('SAI METAR NOT AVAILABLE');
    }

    return metar;
  }

  // Comes from the sim rather than the FBW API
  if (source === 'MSFS') {
    const metar: MsfsMetar = await Coherent.call('GET_METAR_BY_IDENT', icao);
    if (metar.icao !== icao.toUpperCase()) {
      throw new Error('No METAR available');
    }

    return metar.metarString;
  }

  const response = await FbwApiMetar.get(icao, ConfigWeatherMap[source as keyof typeof ConfigWeatherMap]);
  if (!response.metar) {
    throw new Error('No METAR available');
  }

  return response.metar;
};

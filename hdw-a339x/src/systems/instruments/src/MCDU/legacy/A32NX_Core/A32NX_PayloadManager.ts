import { NXUnits } from '@flybywiresim/fbw-sdk';

// FIXME move to extras host

/** Indices of the passenger payload stations in flight_model.cfg */
const PAX_STATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Indices of the cargo payload stations in flight_model.cfg */
const CARGO_STATIONS = [11, 12, 13, 14];

/**
 * Get the current ZFWCG in %MAC.
 * It is calculated by the systems (payload/mod.rs and airframe/mod.rs) with the station positions of each aircraft,
 * the flyPad shows the same value.
 */
export function getZfwcg(): number {
  return SimVar.GetSimVarValue('L:A32NX_AIRFRAME_ZFW_CG_PERCENT_MAC', 'number');
}

function getStationsWeight(stations: number[]): number {
  return stations.reduce(
    (acc, station) => acc + SimVar.GetSimVarValue(`PAYLOAD STATION WEIGHT:${station}`, getUserUnit()),
    0,
  );
}

export function getTotalCargo(): number {
  return getStationsWeight(CARGO_STATIONS);
}

export function getTotalPayload(): number {
  return getStationsWeight(PAX_STATIONS) + getTotalCargo();
}

export function getZfw(): number {
  const emptyWeight = SimVar.GetSimVarValue('EMPTY WEIGHT', getUserUnit());
  return emptyWeight + getTotalPayload();
}

export function getUserUnit() {
  const defaultUnit = NXUnits.userWeightUnit() == 'KG' ? 'Kilograms' : 'Pounds';
  return defaultUnit;
}

// SPDX-License-Identifier: GPL-3.0
// A330-941 WV920, UK.TC.A.00044 issue 1, section 6 III.12. All masses in kg.
// Linear interpolation between WV921 and WV922, independent of runway performance.
export const WV920 = { ramp: 251900, tow: 251000, landing: 191000, zfw: 181000, sum: 428000 } as const;

export const maxTowForZfw = (zfw: number) => Math.min(WV920.tow, WV920.sum - zfw);
export const maxZfwForTow = (tow: number) => Math.min(WV920.zfw, WV920.sum - tow);

export function maxZfwForFuel(takeoffFuel: number): number | undefined {
  if (!Number.isFinite(takeoffFuel) || takeoffFuel < 0) return undefined;
  return Math.min(WV920.zfw, WV920.tow - takeoffFuel, (WV920.sum - takeoffFuel) / 2);
}

export function checkWv920(tow?: number, zfw?: number, minimum = 127000) {
  if (tow !== undefined && (!Number.isFinite(tow) || tow < minimum || tow > WV920.tow)) return 'TOW';
  if (zfw !== undefined && (!Number.isFinite(zfw) || zfw < minimum || zfw > WV920.zfw)) return 'ZFW';
  if (tow === undefined || zfw === undefined) return 'unknown';
  if (zfw > tow) return 'ZFW > TOW';
  if (tow > maxTowForZfw(zfw)) return 'TOW + ZFW';
  return 'within';
}

// Prefer dispatch takeoff fuel. A ramp quantity needs the planned taxi burn exactly once.
// A blank value differs from an explicit zero. Never substitute live fuel for an OFP quantity.
export function plannedFuelKg(takeoff: unknown, ramp: unknown, taxi: unknown, units: string) {
  if (units !== 'kgs' && units !== 'lbs') return undefined;
  const parse = (value: unknown) =>
    typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  const direct = parse(takeoff);
  const block = parse(ramp);
  const burn = parse(taxi);
  const fuel = Number.isNaN(direct) && burn >= 0 ? block - burn : direct;
  return Number.isFinite(fuel) && fuel > 0 ? (units === 'lbs' ? fuel * 0.45359237 : fuel) : undefined;
}

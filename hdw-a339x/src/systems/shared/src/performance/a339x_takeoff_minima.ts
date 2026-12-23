// SPDX-License-Identifier: GPL-3.0
// Mirror the simulator's NXSpeeds takeoff rows (130–250 t, 10 t spacing).
// The EFB bundle cannot import the MCDU instrument or its simulator globals.
const stallSpeeds = {
  1: [111, 111, 115, 119, 123, 126, 130, 133, 136, 139, 142, 146, 148],
  2: [108, 108, 113, 116, 120, 124, 127, 130, 133, 136, 139, 142, 144],
  3: [107, 107, 109, 111, 114, 118, 121, 124, 127, 130, 132, 135, 138],
};
const airborne = [129, 127, 125, 122, 117];
const ground = [129, 127, 125, 122, 118];

function lookup(row: number[], index: number): number {
  const position = Math.max(0, Math.min(row.length - 1, index));
  const lower = Math.floor(position);
  return row[lower] + (row[Math.ceil(position)] - row[lower]) * (position - lower);
}

/** Match getToSpeedsTooLow at the planned TOW. Hold the last control-speed row above 8,000 ft. */
export function takeoffMinima(weightKg: number, flap: 1 | 2 | 3, elevationFeet: number, qnhHpa: number) {
  const pressureAltitude = elevationFeet + 145442.15 * (1 - (qnhHpa / 1013.2) ** 0.190263);
  const vmca = lookup(airborne, pressureAltitude / 2000);
  const vmcg = lookup(ground, pressureAltitude / 2000);
  const vs1g = lookup(stallSpeeds[flap], (weightKg / 1000 - 130) / 10);
  return {
    v1: Math.trunc(vmcg),
    vr: Math.trunc(1.05 * vmca),
    v2: Math.max(Math.trunc(1.1 * vmca), Math.trunc(1.13 * vs1g)),
  };
}

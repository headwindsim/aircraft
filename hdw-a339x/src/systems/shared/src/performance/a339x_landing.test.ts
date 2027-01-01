// SPDX-License-Identifier: GPL-3.0
import { describe, expect, it, vi } from 'vitest';
import { A330941LandingCalculator } from './a339x_landing';

// Load only the SDK landing enums, without the MSFS runtime.
vi.mock(
  '@flybywiresim/fbw-sdk',
  () => import('../../../../../../build-common/src/systems/shared/src/performance/landing'),
);

const calc = new A330941LandingCalculator();
const landing = (weight: number, speed: number, flap = 1, condition = 0, reverse = false, auto = false) =>
  calc.calculateLandingDistances(weight, flap, condition, speed, 0, 0, 0, reverse, 0, 15, 0, false, 1013.25, auto);

describe('A330-941 WV920 landing estimates', () => {
  it('uses 4.5 correction intervals at 145 t and factors once', () => {
    const result = landing(145000, 133);
    expect(result.maxAutobrakeDist).toBe(1410);
    expect(result.mediumAutobrakeDist).toBe(1852);
  });

  it('uses 190 t as the pivot and accepts normal landings through 191 t', () => {
    for (const weight of [127000, 140000, 180000, 189999, 190000, 190001, 191000]) {
      const vls = calc.getLandingApproach(weight, 1, 0)!.vls;
      const correction = ((weight - 190000) * (weight < 190000 ? 40 : 140)) / 10000;
      expect(landing(weight, vls).mediumAutobrakeDist).toBe(Math.ceil((1670 + correction) * 1.15));
    }
    for (const weight of [126999, 191001, NaN, Infinity]) {
      expect(landing(weight, 160).maxAutobrakeDist).toBeNaN();
    }
  });

  it('bounds the normal headwind additive and checks manual speed', () => {
    expect(calc.getLandingApproach(145000, 1, -10)).toEqual({ vls: 127, vapp: 132 });
    expect(calc.getLandingApproach(145000, 1, 30)?.vapp).toBe(137);
    expect(calc.getLandingApproach(145000, 1, 60)?.vapp).toBe(142);
    expect(landing(145000, 126).maxAutobrakeDist).toBeNaN();
    expect(landing(145000, 131, 1, 0, false, true).maxAutobrakeDist).toBeNaN();
  });

  it('keeps all 36 rows positive with reverse and automatic landing on or off', () => {
    for (const weight of [127000, 140000, 145000, 150000, 170000, 180000, 189999, 190000, 190001, 191000]) {
      for (const flap of [0, 1]) {
        const speed = calc.getLandingApproach(weight, flap, 0)!.vapp;
        for (let surface = 0; surface < 6; surface++) {
          for (const reverse of [false, true]) {
            for (const auto of [false, true]) {
              const values = Object.values(landing(weight, speed, flap, surface, reverse, auto));
              expect(values.every((m) => Number.isInteger(m) && m > 0)).toBe(true);
            }
          }
        }
      }
    }
  });
});

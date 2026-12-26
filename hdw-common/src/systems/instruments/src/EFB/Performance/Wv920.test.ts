// SPDX-License-Identifier: GPL-3.0
import { describe, expect, it } from 'vitest';
import { checkWv920, maxTowForZfw, maxZfwForFuel, maxZfwForTow, plannedFuelKg } from './Wv920';

describe('A330-941 WV920', () => {
  it('enforces the linear limit in both directions', () => {
    for (let d = 0; d <= 4000; d += 1) {
      const tow = 247000 + d;
      const zfw = 181000 - d;
      expect(maxZfwForTow(tow)).toBe(zfw);
      expect(maxTowForZfw(zfw)).toBe(tow);
      expect(checkWv920(tow, zfw)).toBe('within');
      expect(checkWv920(tow + 1, zfw)).not.toBe('within');
      expect(checkWv920(tow, zfw + 1)).not.toBe('within');
    }
  });

  it('distinguishes missing data, impossible pairs and absolute limits', () => {
    expect(checkWv920(249000)).toBe('unknown');
    expect(checkWv920(149000, 150000)).toBe('ZFW > TOW');
    expect(checkWv920(249000, 180000)).toBe('TOW + ZFW');
    expect(checkWv920(251001, 150000)).toBe('TOW');
    expect(checkWv920(240000, 181001)).toBe('ZFW');
  });

  it('uses the correct constraint at fixed fuel without rounding the limit up', () => {
    expect(maxZfwForFuel(66000)).toBe(181000);
    expect(maxZfwForFuel(66001)).toBe(180999.5);
    expect(maxZfwForFuel(74000)).toBe(177000);
    expect(maxZfwForFuel(75000)).toBe(176000);
    expect(maxZfwForFuel(-1)).toBeUndefined();
  });

  it('subtracts taxi fuel exactly once and preserves missing inputs', () => {
    expect(plannedFuelKg('70000', 71000, 1000, 'kgs')).toBe(70000);
    expect(plannedFuelKg('', 71000, 1000, 'kgs')).toBe(70000);
    expect(plannedFuelKg('', 71000, '', 'kgs')).toBeUndefined();
    expect(plannedFuelKg(70000, 71000, 1000, 'lbs')).toBeCloseTo(31751.4659, 4);
  });
});

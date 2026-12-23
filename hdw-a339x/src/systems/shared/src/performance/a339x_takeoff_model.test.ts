// SPDX-License-Identifier: GPL-3.0
import { describe, expect, it } from 'vitest';
import { calculateA339Takeoff, feetToMetres, type A339TakeoffInput } from './a339x_takeoff_model';
import { takeoffMinima } from './a339x_takeoff_minima';

const reference: A339TakeoffInput = {
  weight: 240000,
  cg: 25,
  flap: 2,
  lineup: 0,
  tora: 3500,
  toda: 3500,
  asda: 3500,
  elevation: 0,
  slope: 0,
  headwind: 0,
  crosswind: 0,
  temperature: 30,
  qnh: 1013.25,
  surface: 'Dry',
  packs: 'On',
  antiIce: 0,
  flexAllowed: false,
  improvedClimb: false,
};

const calculate = (changes: Partial<A339TakeoffInput> = {}) => calculateA339Takeoff({ ...reference, ...changes });

describe('A339X takeoff performance', () => {
  it('reproduces the neutral ISA +15 field length and enforces the declared distances separately', () => {
    const result = calculate({ tora: 2800, toda: 2800 });
    expect(result.status).toBe('ok');
    expect(result.candidate!.takeoff * feetToMetres).toBeCloseTo(2800, 5);
    expect(calculate({ toda: 2799 }).status).not.toBe('ok');
    expect(calculate({ asda: 800 }).status).not.toBe('ok');
    expect(calculate({ tora: 2800, toda: 2800, lineup: 90 }).status).not.toBe('ok');
    expect(calculate({ toda: Infinity }).status).toBe('invalid');
  });

  it('retries with packs off after the final distance check and keeps packs on when feasible', () => {
    const length = 9478 * feetToMetres;
    const wet = {
      tora: length,
      toda: length,
      asda: length,
      elevation: 17,
      qnh: 29.92 * 33.86388667,
      headwind: -1,
      slope: -0.01,
      surface: 'Wet',
      improvedClimb: true,
    };
    expect(calculate({ ...wet, packs: 'On' }).status).toBe('distance');
    expect(calculate({ ...wet, packs: 'Off' }).status).toBe('ok');
    for (const weight of [238950, 239000, 239303, 239304, 240000, 241700, 242149]) {
      const auto = calculate({ ...wet, weight, packs: 'Auto' });
      const on = calculate({ ...wet, weight, packs: 'On' });
      expect(auto.status).toBe('ok');
      expect(auto).toEqual(on.status === 'ok' ? on : calculate({ ...wet, weight, packs: 'Off' }));
      expect(auto.candidate!.stop * feetToMetres).toBeLessThanOrEqual(length);
    }
    expect(calculate({ ...wet, weight: 242150, packs: 'Auto' }).status).not.toBe('ok');
  });

  it('keeps the normal wet TOGA solution when improved climb is unnecessary', () => {
    const wet = {
      weight: 244500,
      cg: 25.44,
      elevation: 291,
      qnh: 994,
      temperature: 14,
      surface: 'Wet',
      headwind: -1,
      crosswind: 9,
      slope: 0.02,
      tora: 11975 * feetToMetres,
      toda: 12172 * feetToMetres,
      asda: 11975 * feetToMetres,
    };
    const normal = calculate(wet);
    expect(normal.status).toBe('ok');
    expect(normal.candidate!.speeds).toEqual([154, 154, 161]);
    expect(calculate({ ...wet, improvedClimb: true })).toEqual(normal);
  });

  it('allows improved climb to raise usable FLEX while respecting the V2 floor', () => {
    const length = 11716 * feetToMetres;
    const dry = {
      weight: 245000,
      tora: length,
      toda: length,
      asda: length,
      elevation: 17,
      qnh: 29.92 * 33.86388667,
      slope: -0.01,
      headwind: -1,
      flexAllowed: true,
    };
    const improved = calculate({ ...dry, improvedClimb: true });
    expect(improved.status).toBe('ok');
    expect(improved.candidate!.flex).toBeGreaterThan(calculate(dry).candidate!.flex);
    const minimum = takeoffMinima(dry.weight, 2, dry.elevation, dry.qnh);
    expect(minimum.v2).toBe(161);
    expect(improved.candidate!.speeds[2]).toBeGreaterThanOrEqual(minimum.v2);
    expect(takeoffMinima(250000, 2, dry.elevation, dry.qnh).v2).toBe(162);
  });

  it('distinguishes the end of chart coverage from structural overweight', () => {
    const conditions = { elevation: 17, qnh: 29.92 * 33.86388667 };
    expect(calculate({ ...conditions, weight: 250990 }).status).toBe('ok');
    const beyond = calculate({ ...conditions, weight: 250991 });
    expect(beyond.status).toBe('coverage');
    expect(beyond.candidate).toBeUndefined();
    expect(calculate({ ...conditions, weight: 251001 }).status).toBe('weight');
  });
});

// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

import { describe, expect, it } from 'vitest';
import { getCollectorCellQuantity } from './CollectorCell';

describe('getCollectorCellQuantity', () => {
  it('shows the quantities of the FCOM at 10 °C', () => {
    expect(getCollectorCellQuantity('L', 31_715, 10)).toBe(1_150);
    expect(getCollectorCellQuantity('R', 31_715, 10)).toBe(1_054);
  });

  it('contains more cold fuel and less warm fuel', () => {
    expect(getCollectorCellQuantity('L', 20_000, -30)).toBeCloseTo(1_196);
    expect(getCollectorCellQuantity('L', 20_000, 30)).toBeCloseTo(1_127);
  });

  it('stays full until the rest of the inner tank is empty', () => {
    expect(getCollectorCellQuantity('L', 1_200, 10)).toBe(1_150);
    expect(getCollectorCellQuantity('L', 600, 10)).toBe(600);
    expect(getCollectorCellQuantity('R', 0, -30)).toBe(0);
  });
});

// Copyright (c) 2026 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

/** Fuel in a full collector cell at the reference temperature in kg, from the picture of the fuel page in the FCOM */
const FULL_QUANTITY = { L: 1_150, R: 1_054 };

/** Temperature of the inner tanks in the same picture, in °C */
const REFERENCE_TEMPERATURE = 10;

/** Fuel expands by 2 % when it gets 20 °C warmer */
const EXPANSION_PER_DEGREE = 0.001;

/**
 * Estimates the fuel in the collector cell around the main pumps of an inner tank, because the MSFS fuel system has no such cell.
 * It is kept full until the rest of the inner tank is empty. A full cell contains more fuel when the fuel is cold.
 * @param innerTank fuel in the whole inner tank in kg
 * @param temperature fuel temperature in the inner tank in °C
 * @returns the quantity in kg
 */
export const getCollectorCellQuantity = (side: 'L' | 'R', innerTank: number, temperature: number): number =>
  Math.min(innerTank, FULL_QUANTITY[side] * (1 - EXPANSION_PER_DEGREE * (temperature - REFERENCE_TEMPERATURE)));

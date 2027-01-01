// Copyright (c) 2027 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

/** Limits for weight and CG entries in the MCDU of the A330-800, the same as in airframe.json5. */
export const AirframeLimits = {
  /** Lowest and highest zero fuel weight in tonnes */
  minZfw: 126.0,
  maxZfw: 176.0,
  /** Most forward and most aft CG of the zero fuel weight in %MAC */
  minZfwCg: 17.0,
  maxZfwCg: 39.7,
} as const;

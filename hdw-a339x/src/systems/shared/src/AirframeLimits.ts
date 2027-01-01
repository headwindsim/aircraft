// Copyright (c) 2027 Headwind Simulations
// SPDX-License-Identifier: GPL-3.0

/** Limits for weight and CG entries in the MCDU of the A330-900. The A338X has its own copy of this file. */
export const AirframeLimits = {
  /** Lowest and highest zero fuel weight in tonnes */
  minZfw: 127.0,
  maxZfw: 181.0,
  /** Most forward and most aft CG of the zero fuel weight in %MAC */
  minZfwCg: 14.0,
  maxZfwCg: 41.0,
} as const;

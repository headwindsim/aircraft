// SPDX-License-Identifier: GPL-3.0
#pragma once

#include <cmath>

namespace FastForwardLevel {
// Shared by the SimConnect interface and both FMGCs in this WASM gauge.
struct Move {
  unsigned sequence = 0;
  double issuedAt = 0;
  double from = 0;
  double target = 0;
};
inline Move last;

inline void issued(double now, double from, double target) {
  last = {last.sequence + 1, now, from, target};
}

// Each FMGC consumes the move independently. Never follow ordinary FCU changes.
struct Receiver {
  unsigned consumed = 0;
  double priorCorrection = 0;

  bool accept(double now, bool holding, double indicated, double standard, double& reference) {
    if (last.sequence == consumed) {
      // Sample the two ADR channels before the next move. They settle at
      // different rates after a position write, even on standard pressure.
      priorCorrection = holding && std::abs(standard - indicated) < 100 ? standard - indicated : 0;
      return false;
    }
    const double age = now - last.issuedAt;
    if (!holding || !(age >= 0 && age < 5)) {
      consumed = last.sequence;
      return false;
    }
    if (!(last.target > last.from + 150 && std::abs(indicated - last.target) < 100 &&
          std::abs(standard - indicated) < 100)) return false;
    reference = last.target + priorCorrection;
    consumed = last.sequence;
    return true;
  }
};
}  // namespace FastForwardLevel

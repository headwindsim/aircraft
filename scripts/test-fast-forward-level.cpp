// SPDX-License-Identifier: GPL-3.0
#include "../hdw-a339x/src/wasm/fbw_a330/src/FastForwardLevel.h"
#include <cassert>

int main() {
  FastForwardLevel::Receiver left, right;
  double h = 32000;
  assert(!left.accept(1, true, 31999, 31996, h));
  assert(!right.accept(1, true, 31999, 31999, h));
  FastForwardLevel::issued(2, 31999, 34000);
  assert(!left.accept(2, true, 31999, 31999, h));
  assert(!left.accept(3, true, 33279, 33279, h));
  assert(h == 32000);
  assert(left.accept(5, true, 33915, 34004, h) && h == 33997);
  assert(right.accept(5, true, 33915, 34004, h) && h == 34000);
  assert(!left.accept(6, true, 34000, 34000, h));
  FastForwardLevel::issued(10, 34000, 38000);
  assert(!left.accept(11, false, 38000, 38000, h));
  assert(!left.accept(12, true, 38000, 38000, h));
  assert(!right.accept(16, true, 38000, 38000, h));
  FastForwardLevel::issued(20, 34000, 38000);
  assert(left.accept(21, true, 38000, 38000, h) && h == 38000);
}

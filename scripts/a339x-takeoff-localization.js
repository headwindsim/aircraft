// SPDX-License-Identifier: GPL-3.0
const fs = require('fs');

const path = 'build-common/src/systems/instruments/src/EFB/Localization/data/en.json';
const english = JSON.parse(fs.readFileSync(path, 'utf8'));
english.Performance.Takeoff.Messages.IncompleteCalculations = 'Incomplete calculations';
english.Performance.Takeoff.Messages.OutsideChartRange =
  'This weight exceeds the planning chart range for the current altitude and temperature.';
english.Performance.Takeoff.Messages.InsufficientRunway =
  'The estimated takeoff or stopping distance exceeds the usable runway.';
english.Performance.Takeoff.Messages.OutsideWindSettings =
  'The entered headwind or crosswind exceeds the calculator limit.';
fs.writeFileSync(path, JSON.stringify(english, null, 2) + '\n');

// Copyright (c) 2021-2024 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import fs from 'fs';
import { join } from 'path';
import { ExecTask } from '@flybywiresim/igniter';
import { Directories } from '../directories.mjs';

export function getInstrumentsIgniterTasks() {
  const baseInstruments = fs
    .readdirSync(join(Directories.instruments, 'src'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(join(Directories.instruments, 'src', d.name, 'config.json')));

  return baseInstruments.map(({ name }) => {
    return new ExecTask(name, `cd build-a339x && mach build -f ${name}`, [
      // Every bundle contains shared code, so any change in the sources has to rebuild all instruments (see scripts/build.sh).
      'build-a339x/src/systems.sha1',
      join('build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/A339X', name),
    ]);
  });
}

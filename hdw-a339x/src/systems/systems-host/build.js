// Copyright (c) 2021-2023 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

'use strict';

const esbuild = require('esbuild');
const path = require('path');
const { createModuleBuild } = require('#build-utils');

const outFile = 'build-a339x/out/headwindsim-aircraft-a330-900/html_ui/Pages/VCockpit/Instruments/A339X/SystemsHost/index.js';

// process.env.FBW_TYPECHECK = "1";

const options = createModuleBuild('build-a339x', undefined, path.join(__dirname, './index.ts'), outFile, __dirname);
// Syntax minification emits `!await` in FacilityCache in both host bundles. In MSFS 2024,
// disabling that pass in both hosts let Ready for Taxi advance past Await FWC Init (37%).
// Keep production identifier and whitespace minification enabled.
esbuild.build({ ...options, minify: false, minifyIdentifiers: options.minify, minifyWhitespace: options.minify });

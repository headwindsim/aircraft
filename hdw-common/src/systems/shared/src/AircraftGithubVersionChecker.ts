// Copyright (c) 2023-2024 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

// Headwind checks for updates on its CDN and not on GitHub. This file replaces FBW's file of the same name, as the FBW
// files that are not overridden (e.g. VersionCheck.ts and TroubleshootingPage.tsx) still import the class by its FBW name.
export * from './AircraftCdnVersionChecker';
export { AircraftCdnVersionChecker as AircraftGithubVersionChecker } from './AircraftCdnVersionChecker';

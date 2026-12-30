// Copyright (c) 2026 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import { FsBaseInstrument } from '@microsoft/msfs-sdk';
import { PopupFsInstrument } from '@flybywiresim/popup';

import '../../../../../../build-common/src/systems/instruments/src/popup/style.scss';
class A32NX_POPUP extends FsBaseInstrument<PopupFsInstrument> {
  constructInstrument(): PopupFsInstrument {
    return new PopupFsInstrument(this);
  }

  get isInteractive(): boolean {
    return false;
  }

  get templateID(): string {
    return 'A339X_popup';
  }
}

registerInstrument('a339x-popup', A32NX_POPUP);

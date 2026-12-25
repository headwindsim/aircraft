// SPDX-License-Identifier: GPL-3.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus, Publisher, SimVarValueType } from '@microsoft/msfs-sdk';
import { GsxSimVarEvents, GsxStates, NXDataStore } from '@flybywiresim/fbw-sdk';
import { GsxSyncA339X } from './GsxSyncA339X';

class TestSync extends GsxSyncA339X {
  public override init(): void {
    this.initSubscriptions();
  }
}

describe('A339X GSX fuel sync', () => {
  let enabled: boolean;
  let publish: Publisher<GsxSimVarEvents>;
  const hose = (state: GsxStates) => publish.pub('gsx_fuelhose_connected', state);
  const started = (active: boolean) => publish.pub('a32nx_refuel_started_by_user', active);
  const expectSingleStart = () => {
    expect(SimVar.SetSimVarValue).toHaveBeenCalledTimes(1);
    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('L:A32NX_REFUEL_STARTED_BY_USR', SimVarValueType.Bool, true);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    enabled = true;
    vi.spyOn(NXDataStore, 'getLegacy').mockImplementation((key) => (key === 'GSX_FUEL_SYNC' && enabled ? '1' : '0'));
    const bus = new EventBus();
    publish = bus.getPublisher<GsxSimVarEvents>();
    new TestSync(bus).init();
    vi.spyOn(SimVar, 'SetSimVarValue').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts once without changing any tank target or the rate, including on completion', () => {
    hose(GsxStates.CONNECTED);
    vi.advanceTimersByTime(499);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expectSingleStart();
    started(true);
    started(false);
    vi.advanceTimersByTime(4000);
    expectSingleStart();
  });

  it('cancels a pending start on disconnect and waits for a new connection', () => {
    hose(GsxStates.CONNECTED);
    vi.advanceTimersByTime(200);
    hose(GsxStates.DISCONNECTED);
    vi.advanceTimersByTime(500);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalled();
    hose(GsxStates.CONNECTED);
    vi.advanceTimersByTime(500);
    expectSingleStart();
  });

  it('respects disabled sync both at connection and during the delay', () => {
    enabled = false;
    hose(GsxStates.CONNECTED);
    enabled = true;
    vi.advanceTimersByTime(500);
    hose(GsxStates.DISCONNECTED);
    hose(GsxStates.CONNECTED);
    enabled = false;
    vi.advanceTimersByTime(500);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalled();
  });

  it('does not restart a manual refuel that finishes during the delay', () => {
    hose(GsxStates.CONNECTED);
    started(true);
    started(false);
    vi.advanceTimersByTime(500);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalled();
  });

  it('leaves a running transfer alone across a hose reconnect', () => {
    started(true);
    hose(GsxStates.CONNECTED);
    hose(GsxStates.DISCONNECTED);
    hose(GsxStates.CONNECTED);
    vi.advanceTimersByTime(500);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalled();
  });
});

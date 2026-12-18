import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus, GameStateProvider, SimVarValueType, Subject } from '@microsoft/msfs-sdk';
import type { GroundSupportEvents, MsfsElectricsEvents, MsfsFlightModelEvents } from '@flybywiresim/fbw-sdk';
import { GPUControlEvents, GPUManagement } from './GPUManagement';
import { NXDataStore } from './persistence';

describe('GPUManagement external power availability override', () => {
  let bus: EventBus;
  let gpu: GPUManagement;

  beforeEach(async () => {
    vi.stubGlobal('GameState', { ingame: 3 });
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    vi.spyOn(GameStateProvider, 'get').mockReturnValue(Subject.create(GameState.ingame));
    vi.spyOn(SimVar, 'GetSimVarValue').mockReturnValue(2);
    vi.spyOn(SimVar, 'SetSimVarValue').mockResolvedValue();
    NXDataStore.getSetting('CONFIG_EXT_PWR_ALWAYS_AVAILABLE').set(false);

    bus = new EventBus();
    gpu = new GPUManagement(bus, 5, 1);
    gpu.init();
    gpu.onUpdate();
    await Promise.resolve();
    vi.mocked(SimVar.SetSimVarValue).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const toggleGpu = () => bus.getPublisher<GPUControlEvents>().pub('gpu_toggle', undefined, true);

  it('requests a GPU cart at an unpowered stand when the setting is off', () => {
    toggleGpu();

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('K:REQUEST_POWER_SUPPLY', 'Bool', true);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalledWith('L:A32NX_EXT_PWR_AVAIL:1', SimVarValueType.Bool, true);
  });

  it('connects at an unpowered stand when the setting is enabled after initialization', () => {
    NXDataStore.getSetting('CONFIG_EXT_PWR_ALWAYS_AVAILABLE').set(true);

    toggleGpu();

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('L:A32NX_EXT_PWR_AVAIL:1', SimVarValueType.Bool, true);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalledWith('K:REQUEST_POWER_SUPPLY', 'Bool', true);
  });

  it('resumes requesting a GPU cart when the setting is turned off', () => {
    const setting = NXDataStore.getSetting('CONFIG_EXT_PWR_ALWAYS_AVAILABLE');
    setting.set(true);
    setting.set(false);

    toggleGpu();

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('K:REQUEST_POWER_SUPPLY', 'Bool', true);
  });

  it('still connects at a powered stand with the setting off', () => {
    bus.getPublisher<MsfsElectricsEvents>().pub('msfs_external_power_available_1', true, true);

    toggleGpu();

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('L:A32NX_EXT_PWR_AVAIL:1', SimVarValueType.Bool, true);
    expect(SimVar.SetSimVarValue).not.toHaveBeenCalledWith('K:REQUEST_POWER_SUPPLY', 'Bool', true);
  });

  it('still disconnects external power with the setting enabled', () => {
    NXDataStore.getSetting('CONFIG_EXT_PWR_ALWAYS_AVAILABLE').set(true);
    toggleGpu();
    bus.getPublisher<GroundSupportEvents>().pub('ext_pwr_avail_1', true, true);
    vi.mocked(SimVar.SetSimVarValue).mockClear();

    toggleGpu();

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('L:A32NX_EXT_PWR_AVAIL:1', SimVarValueType.Bool, false);
    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith(
      'L:A32NX_OVHD_ELEC_EXT_PWR_PB_IS_ON',
      SimVarValueType.Bool,
      false,
    );
  });

  it('still disconnects external power when the aircraft starts moving', () => {
    NXDataStore.getSetting('CONFIG_EXT_PWR_ALWAYS_AVAILABLE').set(true);
    toggleGpu();
    bus.getPublisher<GroundSupportEvents>().pub('ext_pwr_avail_1', true, true);
    vi.mocked(SimVar.SetSimVarValue).mockClear();

    bus.getPublisher<MsfsFlightModelEvents>().pub('msfs_ground_velocity', 0.4, true);

    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith('L:A32NX_EXT_PWR_AVAIL:1', SimVarValueType.Bool, false);
    expect(SimVar.SetSimVarValue).toHaveBeenCalledWith(
      'L:A32NX_OVHD_ELEC_EXT_PWR_PB_IS_ON',
      SimVarValueType.Bool,
      false,
    );
  });
});

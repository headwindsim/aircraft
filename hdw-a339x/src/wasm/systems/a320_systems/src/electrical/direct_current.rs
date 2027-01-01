use super::{
    A320AlternatingCurrentElectricalSystem, A320DirectCurrentElectricalSystem,
    A320ElectricalOverheadPanel,
};
use std::time::Duration;
use systems::electrical::{BatteryPushButtons, ProvideCurrent, ProvidePotential};
use systems::shared::AdirsDiscreteOutputs;
use systems::simulation::InitContext;
use systems::{
    electrical::{
        Battery, BatteryChargeLimiter, Contactor, ElectricalBus, Electricity, EmergencyElectrical,
        EmergencyGenerator, StaticInverter,
    },
    shared::{
        ApuMaster, ApuStart, AuxiliaryPowerUnitElectrical, ContactorSignal, ElectricalBusType,
        LgciuWeightOnWheels,
    },
    simulation::{SimulationElement, SimulationElementVisitor, UpdateContext},
};
use uom::si::{electric_current::ampere, electric_potential::volt};

pub(crate) const APU_START_MOTOR_BUS_TYPE: ElectricalBusType = ElectricalBusType::Sub("49-42-00");

// Main battery limiters must not close for an APU start on the A330.
struct NoMainBatteryStart;
impl ApuMaster for NoMainBatteryStart {
    fn master_sw_is_on(&self) -> bool {
        false
    }
}
impl ApuStart for NoMainBatteryStart {
    fn start_is_on(&self) -> bool {
        false
    }
}

#[derive(Default)]
struct ApuBatteryLimiter {
    charging: bool,
    low_current: Duration,
    undervoltage: Duration,
    cutoff: bool,
    fault: bool,
}

impl ApuBatteryLimiter {
    // DSC-24-20. The fault input represents the BCL protection discrete.
    fn should_connect(
        &mut self,
        delta: Duration,
        auto: bool,
        fault: bool,
        starting: bool,
        on_ground: bool,
        mains: bool,
        tr_available: bool,
        volts: f64,
        amps: f64,
    ) -> bool {
        if !auto {
            *self = Self::default();
            return false;
        }
        self.fault |= fault;
        if on_ground && !mains && volts < 23. {
            self.undervoltage += delta;
            self.cutoff |= self.undervoltage > Duration::from_secs(16);
        } else {
            self.undervoltage = Duration::ZERO;
        }
        if self.cutoff || self.fault {
            self.charging = false;
            return false;
        }
        if !tr_available {
            self.charging = false;
            self.low_current = Duration::ZERO;
        } else if starting || !self.charging {
            self.charging = starting || volts < 26.5;
            self.low_current = Duration::ZERO;
        } else {
            self.low_current = if (0.0..4.0).contains(&amps) {
                self.low_current + delta
            } else {
                Duration::ZERO
            };
            if self.low_current >= Duration::from_secs(if on_ground { 10 } else { 900 }) {
                self.charging = false;
            }
        }
        starting || self.charging
    }
}

pub(super) struct A320DirectCurrentElectrical {
    apu_battery: Battery,
    apu_battery_contactor: Contactor,
    apu_battery_limiter: ApuBatteryLimiter,
    apu_tr_contactor: Contactor,
    dc_apu: ElectricalBus,
    dc_bus_1: ElectricalBus,
    dc_bus_2: ElectricalBus,
    dc_bus_1_tie_contactor: Contactor,
    dc_bus_2_tie_contactor: Contactor,
    dc_bat_bus: ElectricalBus,
    dc_ess_bus: ElectricalBus,
    dc_bat_bus_to_dc_ess_bus_contactor: Contactor,
    dc_ess_shed_bus: ElectricalBus,
    dc_ess_shed_contactor: Contactor,
    battery_1: Battery,
    battery_1_contactor: Contactor,
    battery_1_charge_limiter: BatteryChargeLimiter,
    battery_2: Battery,
    battery_2_contactor: Contactor,
    battery_2_charge_limiter: BatteryChargeLimiter,
    hot_bus_2_to_dc_ess_bus_contactor: Contactor,
    hot_bus_1_to_static_inv_contactor: Contactor,
    static_inverter: StaticInverter,
    hot_bus_1: ElectricalBus,
    hot_bus_2: ElectricalBus,
    tr_1_contactor: Contactor,
    tr_2_contactor: Contactor,
    tr_ess_contactor: Contactor,
    apu_start_contactors: Contactor,
    apu_start_motor_bus: ElectricalBus,
    dc_gnd_flt_service_bus: ElectricalBus,
    tr_2_to_dc_gnd_flt_service_bus_contactor: Contactor,
    dc_bus_2_to_dc_gnd_flt_service_bus_contactor: Contactor,
}
impl A320DirectCurrentElectrical {
    pub fn new(context: &mut InitContext) -> Self {
        A320DirectCurrentElectrical {
            apu_battery: Battery::full_40_ah(context, 3),
            apu_battery_contactor: Contactor::new(context, "6PB3"),
            apu_battery_limiter: ApuBatteryLimiter::default(),
            apu_tr_contactor: Contactor::new(context, "7PU"),
            dc_apu: ElectricalBus::new(context, ElectricalBusType::DirectCurrentNamed("DC_APU")),
            dc_bus_1: ElectricalBus::new(context, ElectricalBusType::DirectCurrent(1)),
            dc_bus_1_tie_contactor: Contactor::new(context, "1PC1"),
            dc_bus_2: ElectricalBus::new(context, ElectricalBusType::DirectCurrent(2)),
            dc_bus_2_tie_contactor: Contactor::new(context, "1PC2"),
            dc_bat_bus: ElectricalBus::new(context, ElectricalBusType::DirectCurrentBattery),
            dc_ess_bus: ElectricalBus::new(context, ElectricalBusType::DirectCurrentEssential),
            dc_bat_bus_to_dc_ess_bus_contactor: Contactor::new(context, "4PC"),
            dc_ess_shed_bus: ElectricalBus::new(
                context,
                ElectricalBusType::DirectCurrentEssentialShed,
            ),
            dc_ess_shed_contactor: Contactor::new(context, "8PH"),
            battery_1: Battery::full_40_ah(context, 1),
            battery_1_contactor: Contactor::new(context, "6PB1"),
            battery_1_charge_limiter: BatteryChargeLimiter::new(context, 1, "6PB1"),
            battery_2: Battery::full_40_ah(context, 2),
            battery_2_contactor: Contactor::new(context, "6PB2"),
            battery_2_charge_limiter: BatteryChargeLimiter::new(context, 2, "6PB2"),
            hot_bus_2_to_dc_ess_bus_contactor: Contactor::new(context, "2XB2"),
            hot_bus_1_to_static_inv_contactor: Contactor::new(context, "2XB1"),
            static_inverter: StaticInverter::new(context),
            hot_bus_1: ElectricalBus::new(context, ElectricalBusType::DirectCurrentHot(1)),
            hot_bus_2: ElectricalBus::new(context, ElectricalBusType::DirectCurrentHot(2)),
            tr_1_contactor: Contactor::new(context, "5PU1"),
            tr_2_contactor: Contactor::new(context, "5PU2"),
            tr_ess_contactor: Contactor::new(context, "3PE"),
            apu_start_contactors: Contactor::new(context, "10KA_AND_5KA"),
            apu_start_motor_bus: ElectricalBus::new(context, APU_START_MOTOR_BUS_TYPE),
            dc_gnd_flt_service_bus: ElectricalBus::new(
                context,
                ElectricalBusType::DirectCurrentGndFltService,
            ),
            tr_2_to_dc_gnd_flt_service_bus_contactor: Contactor::new(context, "3PX"),
            dc_bus_2_to_dc_gnd_flt_service_bus_contactor: Contactor::new(context, "8PN"),
        }
    }

    pub fn update(
        &mut self,
        context: &UpdateContext,
        electricity: &mut Electricity,
        overhead: &A320ElectricalOverheadPanel,
        ac_state: &impl A320AlternatingCurrentElectricalSystem,
        emergency_elec: &EmergencyElectrical,
        emergency_generator: &EmergencyGenerator,
        apu: &mut impl AuxiliaryPowerUnitElectrical,
        apu_overhead: &(impl ApuMaster + ApuStart),
        lgciu1: &impl LgciuWeightOnWheels,
        adirs: &impl AdirsDiscreteOutputs,
        spd_cond: bool,
    ) {
        self.tr_1_contactor
            .close_when(electricity.is_powered(ac_state.tr_1()));
        electricity.flow(ac_state.tr_1(), &self.tr_1_contactor);

        self.tr_2_contactor.close_when(
            electricity.is_powered(ac_state.tr_2()) && ac_state.ac_bus_2_powered(electricity),
        );
        electricity.flow(ac_state.tr_2(), &self.tr_2_contactor);

        self.tr_2_to_dc_gnd_flt_service_bus_contactor.close_when(
            electricity.is_powered(ac_state.tr_2()) && !ac_state.ac_bus_2_powered(electricity),
        );
        electricity.flow(
            ac_state.tr_2(),
            &self.tr_2_to_dc_gnd_flt_service_bus_contactor,
        );

        self.tr_ess_contactor
            .close_when(electricity.is_powered(ac_state.tr_ess()));
        electricity.flow(ac_state.tr_ess(), &self.tr_ess_contactor);

        electricity.flow(&self.tr_1_contactor, &self.dc_bus_1);
        electricity.flow(&self.tr_2_contactor, &self.dc_bus_2);

        self.dc_bus_2_to_dc_gnd_flt_service_bus_contactor
            .close_when(
                electricity.is_powered(ac_state.tr_2()) && ac_state.ac_bus_2_powered(electricity),
            );
        electricity.flow(
            &self.dc_bus_2,
            &self.dc_bus_2_to_dc_gnd_flt_service_bus_contactor,
        );

        electricity.flow(
            &self.tr_2_to_dc_gnd_flt_service_bus_contactor,
            &self.dc_gnd_flt_service_bus,
        );
        electricity.flow(
            &self.dc_bus_2_to_dc_gnd_flt_service_bus_contactor,
            &self.dc_gnd_flt_service_bus,
        );

        electricity.flow(&self.dc_bus_1, &self.dc_bus_1_tie_contactor);
        electricity.flow(&self.dc_bus_2, &self.dc_bus_2_tie_contactor);

        let dc_bus_1_is_powered = electricity.is_powered(&self.dc_bus_1);
        let dc_bus_2_is_powered = electricity.is_powered(&self.dc_bus_2);
        self.dc_bus_1_tie_contactor
            .close_when(dc_bus_1_is_powered || dc_bus_2_is_powered);
        self.dc_bus_2_tie_contactor.close_when(
            (!dc_bus_1_is_powered && dc_bus_2_is_powered)
                || (!dc_bus_2_is_powered && dc_bus_1_is_powered),
        );

        electricity.flow(&self.dc_bus_1_tie_contactor, &self.dc_bat_bus);
        electricity.flow(&self.dc_bus_2_tie_contactor, &self.dc_bat_bus);

        electricity.supplied_by(&self.battery_1);
        self.battery_1_charge_limiter.update(
            context,
            electricity,
            emergency_elec,
            emergency_generator,
            &self.battery_1,
            &self.dc_bat_bus,
            lgciu1,
            overhead,
            apu,
            &NoMainBatteryStart,
            ac_state,
            adirs,
        );
        self.battery_1_contactor
            .close_when(self.battery_1_charge_limiter.should_close_contactor());
        electricity.flow(&self.dc_bat_bus, &self.battery_1_contactor);
        electricity.flow(&self.battery_1_contactor, &self.hot_bus_1);
        electricity.flow(&self.hot_bus_1, &self.battery_1);

        electricity.supplied_by(&self.battery_2);
        self.battery_2_charge_limiter.update(
            context,
            electricity,
            emergency_elec,
            emergency_generator,
            &self.battery_2,
            &self.dc_bat_bus,
            lgciu1,
            overhead,
            apu,
            &NoMainBatteryStart,
            ac_state,
            adirs,
        );
        self.battery_2_contactor
            .close_when(self.battery_2_charge_limiter.should_close_contactor());
        electricity.flow(&self.dc_bat_bus, &self.battery_2_contactor);
        electricity.flow(&self.battery_2_contactor, &self.hot_bus_2);
        electricity.flow(&self.hot_bus_2, &self.battery_2);

        let crank = matches!(apu.signal(), Some(ContactorSignal::Close));
        let tr_available = electricity.is_powered(ac_state.tr_apu());
        self.apu_tr_contactor.close_when(tr_available);
        electricity.flow(ac_state.tr_apu(), &self.apu_tr_contactor);
        electricity.flow(&self.apu_tr_contactor, &self.dc_apu);
        electricity.supplied_by(&self.apu_battery);
        self.apu_battery_contactor
            .close_when(self.apu_battery_limiter.should_connect(
                context.delta(),
                overhead.bat_is_auto(3),
                overhead.batteries[2].has_fault(),
                crank
                    || (apu_overhead.master_sw_is_on()
                        && apu_overhead.start_is_on()
                        && !apu.is_available()),
                lgciu1.left_and_right_gear_compressed(false),
                ac_state.any_non_essential_bus_powered(electricity),
                tr_available,
                self.apu_battery.potential().get::<volt>(),
                self.apu_battery.current().get::<ampere>(),
            ));
        electricity.flow(&self.apu_battery, &self.apu_battery_contactor);
        electricity.flow(&self.apu_battery_contactor, &self.dc_apu);
        self.apu_start_contactors
            .close_when(crank && electricity.is_powered(&self.dc_apu));
        electricity.flow(&self.dc_apu, &self.apu_start_contactors);
        electricity.flow(&self.apu_start_contactors, &self.apu_start_motor_bus);

        let should_close_2xb_contactor =
            self.should_close_2xb_contactors(electricity, emergency_generator, ac_state, spd_cond);
        self.hot_bus_1_to_static_inv_contactor
            .close_when(should_close_2xb_contactor);
        electricity.flow(&self.hot_bus_1, &self.hot_bus_1_to_static_inv_contactor);
        electricity.flow(
            &self.hot_bus_1_to_static_inv_contactor,
            &self.static_inverter,
        );
        electricity.transform_in(&self.static_inverter);

        self.hot_bus_2_to_dc_ess_bus_contactor
            .close_when(should_close_2xb_contactor);
        electricity.flow(&self.hot_bus_2, &self.hot_bus_2_to_dc_ess_bus_contactor);

        // DSC-24-10. With ESS TR lost, TR 1 takes DC ESS via DC BAT.
        // Losing a second TR removes that backup. Never parallel DC sources.
        self.dc_bat_bus_to_dc_ess_bus_contactor.close_when(
            ac_state.tr_ess().has_failed()
                && ac_state.tr_1_and_2_available(electricity)
                && self.tr_ess_contactor.is_open(),
        );
        electricity.flow(&self.dc_bat_bus, &self.dc_bat_bus_to_dc_ess_bus_contactor);

        electricity.flow(&self.dc_bat_bus_to_dc_ess_bus_contactor, &self.dc_ess_bus);
        electricity.flow(&self.tr_ess_contactor, &self.dc_ess_bus);
        electricity.flow(&self.hot_bus_2_to_dc_ess_bus_contactor, &self.dc_ess_bus);

        self.dc_ess_shed_contactor
            .close_when(self.hot_bus_2_to_dc_ess_bus_contactor.is_open());
        electricity.flow(&self.dc_ess_bus, &self.dc_ess_shed_contactor);

        electricity.flow(&self.dc_ess_shed_contactor, &self.dc_ess_shed_bus);
    }

    /// Determines if the 2XB contactors should be closed. 2XB are the two contactors
    /// which connect BAT2 to DC ESS BUS; and BAT 1 to the static inverter.
    fn should_close_2xb_contactors(
        &self,
        electricity: &Electricity,
        emergency_generator: &EmergencyGenerator,
        ac_state: &impl A320AlternatingCurrentElectricalSystem,
        spd_cond: bool,
    ) -> bool {
        !ac_state.any_non_essential_bus_powered(electricity)
            && !electricity.is_powered(emergency_generator)
            && (spd_cond || self.batteries_connected_to_bat_bus())
    }

    fn batteries_connected_to_bat_bus(&self) -> bool {
        self.battery_1_contactor.is_closed() && self.battery_2_contactor.is_closed()
    }

    pub fn apu_battery_fault(&self) -> bool {
        self.apu_battery_limiter.fault
    }

    pub fn debug_assert_invariants(&self) {
        debug_assert!(self.battery_never_powers_dc_ess_shed());
        debug_assert!(self.max_one_source_powers_dc_ess_bus());
        debug_assert!(
            self.batteries_power_both_static_inv_and_dc_ess_bus_at_the_same_time_or_not_at_all()
        );
    }

    fn battery_never_powers_dc_ess_shed(&self) -> bool {
        !(self.hot_bus_2_to_dc_ess_bus_contactor.is_closed()
            && self.dc_ess_shed_contactor.is_closed())
    }

    fn max_one_source_powers_dc_ess_bus(&self) -> bool {
        (!self.hot_bus_2_to_dc_ess_bus_contactor.is_closed()
            && !self.dc_bat_bus_to_dc_ess_bus_contactor.is_closed()
            && !self.tr_ess_contactor.is_closed())
            || (self.hot_bus_2_to_dc_ess_bus_contactor.is_closed()
                ^ self.dc_bat_bus_to_dc_ess_bus_contactor.is_closed()
                ^ self.tr_ess_contactor.is_closed())
    }

    fn batteries_power_both_static_inv_and_dc_ess_bus_at_the_same_time_or_not_at_all(
        &self,
    ) -> bool {
        self.hot_bus_1_to_static_inv_contactor.is_closed()
            == self.hot_bus_2_to_dc_ess_bus_contactor.is_closed()
    }

    #[cfg(test)]
    pub fn battery_1(&self) -> &Battery {
        &self.battery_1
    }

    #[cfg(test)]
    pub fn battery_2(&self) -> &Battery {
        &self.battery_2
    }

    #[cfg(test)]
    pub fn empty_apu_battery(&mut self) {
        self.apu_battery.set_empty_battery_charge();
    }

    #[cfg(test)]
    pub fn empty_battery_1(&mut self) {
        self.battery_1.set_empty_battery_charge();
    }

    #[cfg(test)]
    pub fn empty_battery_2(&mut self) {
        self.battery_2.set_empty_battery_charge();
    }
}
impl A320DirectCurrentElectricalSystem for A320DirectCurrentElectrical {
    fn static_inverter(&self) -> &StaticInverter {
        &self.static_inverter
    }
}
impl SimulationElement for A320DirectCurrentElectrical {
    fn accept<T: SimulationElementVisitor>(&mut self, visitor: &mut T) {
        self.battery_1.accept(visitor);
        self.battery_1_charge_limiter.accept(visitor);
        self.battery_2.accept(visitor);
        self.battery_2_charge_limiter.accept(visitor);
        self.static_inverter.accept(visitor);

        self.dc_bus_1_tie_contactor.accept(visitor);
        self.dc_bus_2_tie_contactor.accept(visitor);
        self.dc_bat_bus_to_dc_ess_bus_contactor.accept(visitor);
        self.dc_ess_shed_contactor.accept(visitor);
        self.battery_1_contactor.accept(visitor);
        self.battery_2_contactor.accept(visitor);
        self.hot_bus_2_to_dc_ess_bus_contactor.accept(visitor);
        self.hot_bus_1_to_static_inv_contactor.accept(visitor);
        self.tr_1_contactor.accept(visitor);
        self.tr_2_contactor.accept(visitor);
        self.tr_ess_contactor.accept(visitor);

        self.dc_bus_1.accept(visitor);
        self.dc_bus_2.accept(visitor);
        self.dc_bat_bus.accept(visitor);
        self.dc_ess_bus.accept(visitor);
        self.dc_ess_shed_bus.accept(visitor);
        self.hot_bus_1.accept(visitor);
        self.hot_bus_2.accept(visitor);

        self.apu_battery.accept(visitor);
        self.apu_battery_contactor.accept(visitor);
        self.apu_tr_contactor.accept(visitor);
        self.dc_apu.accept(visitor);
        self.apu_start_contactors.accept(visitor);
        self.apu_start_motor_bus.accept(visitor);

        self.dc_gnd_flt_service_bus.accept(visitor);
        self.tr_2_to_dc_gnd_flt_service_bus_contactor
            .accept(visitor);
        self.dc_bus_2_to_dc_gnd_flt_service_bus_contactor
            .accept(visitor);

        visitor.visit(self);
    }
}

#[cfg(test)]
mod apu_battery_tests {
    use super::*;

    #[test]
    fn charge_limit_and_current_dwell() {
        for (ground, seconds) in [(true, 10), (false, 900)] {
            let mut limiter = ApuBatteryLimiter::default();
            let mut charge = |dt, v, a| {
                limiter.should_connect(
                    Duration::from_secs(dt),
                    true,
                    false,
                    false,
                    ground,
                    true,
                    true,
                    v,
                    a,
                )
            };
            assert!(!charge(1, 26.5, 0.));
            assert!(charge(1, 26.49, 0.));
            assert!(charge(seconds - 1, 28., 3.9));
            assert!(charge(1, 28., 4.0));
            assert!(charge(seconds - 1, 28., 3.9));
            assert!(!charge(1, 28., 3.9));
        }
    }

    #[test]
    fn parking_cutoff_and_charge_fault_latch_until_off_auto() {
        let mut limiter = ApuBatteryLimiter::default();
        let mut crank = |dt, auto, fault, ground, volts| {
            limiter.should_connect(
                Duration::from_secs(dt),
                auto,
                fault,
                true,
                ground,
                false,
                false,
                volts,
                0.,
            )
        };
        assert!(crank(17, true, false, false, 22.));
        assert!(crank(16, true, false, true, 22.));
        assert!(!crank(1, true, false, true, 22.));
        assert!(!crank(1, true, false, true, 27.));
        assert!(!crank(1, false, false, true, 27.));
        assert!(crank(1, true, false, true, 27.));
        assert!(!crank(1, true, true, true, 27.));
        assert!(!crank(1, true, false, true, 27.));
        assert!(!crank(1, false, false, true, 27.));
        assert!(crank(1, true, false, true, 27.));
    }
}

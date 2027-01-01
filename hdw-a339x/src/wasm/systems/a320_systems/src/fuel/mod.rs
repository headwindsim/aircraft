// Note: Fuel system for now is still handled in MSFS. This is used for calculating fuel-related factors.

use crate::airframe::A320Airframe;
use nalgebra::Vector3;
use systems::{
    fuel::{FuelCG, FuelInfo, FuelPayload, FuelPump, FuelPumpProperties, FuelSystem},
    shared::ElectricalBusType,
    simulation::{InitContext, SimulationElement, SimulationElementVisitor},
};
use uom::si::f64::*;

#[cfg(test)]
mod test;

#[allow(dead_code)]
pub trait FuelLevel {
    fn left_inner_tank_has_fuel(&self) -> bool;
    fn right_inner_tank_has_fuel(&self) -> bool;
    fn left_outer_tank_has_fuel(&self) -> bool;
    fn right_outer_tank_has_fuel(&self) -> bool;
    fn center_tank_has_fuel(&self) -> bool;
    fn trim_tank_has_fuel(&self) -> bool;
}

pub enum A320FuelTankType {
    Center,
    LeftInner,
    LeftOuter,
    RightInner,
    RightOuter,
    Trim,
}

impl From<A320FuelTankType> for usize {
    fn from(value: A320FuelTankType) -> Self {
        value as usize
    }
}
impl From<usize> for A320FuelTankType {
    fn from(value: usize) -> Self {
        match value {
            0 => A320FuelTankType::Center,
            1 => A320FuelTankType::LeftInner,
            2 => A320FuelTankType::LeftOuter,
            3 => A320FuelTankType::RightInner,
            4 => A320FuelTankType::RightOuter,
            5 => A320FuelTankType::Trim,
            i => panic!("Cannot convert from {} to A320FuelTankType.", i),
        }
    }
}

pub struct A320Fuel {
    fuel_system: FuelSystem<6, 7>,
}
impl A320Fuel {
    // The longitudinal positions are chosen so that the total fuel has its real center of gravity. They have to be the same as
    // in flight_model.cfg of the A339X and the A338X. Only the trim tank is at a different place in each aircraft.
    pub const A320_FUEL: [FuelInfo<'static>; 6] = [
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:1",
            position: (-22.9, 0., 4.),
            total_capacity_gallons: 10979.,
        },
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:2",
            position: (-23., -33.8, 1.3),
            total_capacity_gallons: 11095.,
        },
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:4",
            position: (-45.7, -70.0, 6.1),
            total_capacity_gallons: 964.,
        },
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:3",
            position: (-23., 33.8, 1.3),
            total_capacity_gallons: 11095.,
        },
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:5",
            position: (-45.7, 70.0, 6.1),
            total_capacity_gallons: 964.,
        },
        FuelInfo {
            fuel_tank_id: "FUELSYSTEM TANK QUANTITY:6",
            position: A320Airframe::TRIM_TANK_POSITION,
            total_capacity_gallons: 1646.,
        },
    ];

    // TODO: connect MSFS fuel pumps to power logic
    const FUEL_PUMPS: [(usize, FuelPumpProperties); 7] = [
        // Left main tank pump 1
        (
            2,
            FuelPumpProperties {
                powered_by: ElectricalBusType::Virtual("FUEL_PUMP_1_SUPPLY"),
                consumption_current_ampere: 8.,
            },
        ),
        // Left main tank pump 2
        (
            5,
            FuelPumpProperties {
                powered_by: ElectricalBusType::Virtual("FUEL_PUMP_2_SUPPLY"),
                consumption_current_ampere: 8.,
            },
        ),
        // Right main tank pump 1
        (
            3,
            FuelPumpProperties {
                powered_by: ElectricalBusType::Virtual("FUEL_PUMP_1_SUPPLY"),
                consumption_current_ampere: 8.,
            },
        ),
        // Right main tank pump 2
        (
            6,
            FuelPumpProperties {
                powered_by: ElectricalBusType::Virtual("FUEL_PUMP_2_SUPPLY"),
                consumption_current_ampere: 8.,
            },
        ),
        // Left main tank standby pump
        (
            8,
            FuelPumpProperties {
                powered_by: ElectricalBusType::AlternatingCurrent(1),
                consumption_current_ampere: 8.,
            },
        ),
        // Right main tank standby pump
        (
            9,
            FuelPumpProperties {
                powered_by: ElectricalBusType::AlternatingCurrent(1),
                consumption_current_ampere: 8.,
            },
        ),
        // APU fuel pump
        (
            7,
            FuelPumpProperties {
                powered_by: ElectricalBusType::Virtual("FUEL_PUMP_APU_SUPPLY"),
                consumption_current_ampere: 1.,
            },
        ),
    ];

    pub fn new(context: &mut InitContext) -> Self {
        let fuel_tanks = Self::A320_FUEL.map(|f| f.into_fuel_tank(context, false));
        let fuel_pumps =
            Self::FUEL_PUMPS.map(|(id, properties)| FuelPump::new(context, id, properties));
        A320Fuel {
            fuel_system: FuelSystem::new(context, fuel_tanks, fuel_pumps),
        }
    }

    pub fn left_inner_tank_has_fuel_remaining(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::LeftInner.into())
    }

    #[allow(dead_code)]
    fn center_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::Center.into())
    }

    #[allow(dead_code)]
    fn left_inner_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::LeftInner.into())
    }

    #[allow(dead_code)]
    fn left_outer_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::LeftOuter.into())
    }

    #[allow(dead_code)]
    fn right_inner_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::RightInner.into())
    }

    #[allow(dead_code)]
    fn right_outer_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::RightOuter.into())
    }

    #[allow(dead_code)]
    fn trim_tank_has_fuel(&self) -> bool {
        self.fuel_system
            .tank_has_fuel(A320FuelTankType::Trim.into())
    }

    fn fore_aft_center_of_gravity(&self) -> f64 {
        self.center_of_gravity().x
    }

    fn total_load(&self) -> Mass {
        self.fuel_system.total_load()
    }

    fn center_of_gravity(&self) -> Vector3<f64> {
        self.fuel_system.center_of_gravity()
    }
}
impl FuelLevel for A320Fuel {
    fn left_inner_tank_has_fuel(&self) -> bool {
        self.left_inner_tank_has_fuel()
    }
    fn right_inner_tank_has_fuel(&self) -> bool {
        self.right_inner_tank_has_fuel()
    }
    fn left_outer_tank_has_fuel(&self) -> bool {
        self.left_outer_tank_has_fuel()
    }
    fn right_outer_tank_has_fuel(&self) -> bool {
        self.right_outer_tank_has_fuel()
    }
    fn center_tank_has_fuel(&self) -> bool {
        self.center_tank_has_fuel()
    }
    fn trim_tank_has_fuel(&self) -> bool {
        self.trim_tank_has_fuel()
    }
}
impl FuelPayload for A320Fuel {
    fn total_load(&self) -> Mass {
        self.total_load()
    }
    fn fore_aft_center_of_gravity(&self) -> f64 {
        self.fore_aft_center_of_gravity()
    }
}
impl FuelCG for A320Fuel {
    fn center_of_gravity(&self) -> Vector3<f64> {
        self.center_of_gravity()
    }
}
impl SimulationElement for A320Fuel {
    fn accept<T: SimulationElementVisitor>(&mut self, visitor: &mut T) {
        self.fuel_system.accept(visitor);
        visitor.visit(self);
    }
}

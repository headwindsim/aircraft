use super::*;
use crate::systems::simulation::{
    test::{ReadByName, SimulationTestBed, TestBed, WriteByName},
    Aircraft, SimulationElement, SimulationElementVisitor,
};

struct FuelTestAircraft {
    fuel: A320Fuel,
}

impl FuelTestAircraft {
    fn new(context: &mut InitContext) -> Self {
        Self {
            fuel: A320Fuel::new(context),
        }
    }
}

impl Aircraft for FuelTestAircraft {}
impl SimulationElement for FuelTestAircraft {
    fn accept<T: SimulationElementVisitor>(&mut self, visitor: &mut T) {
        self.fuel.accept(visitor);

        visitor.visit(self);
    }
}

const CENTER: usize = 1;
const LEFT_INNER: usize = 2;
const RIGHT_INNER: usize = 3;
const LEFT_OUTER: usize = 4;
const RIGHT_OUTER: usize = 5;
const TRIM: usize = 6;

struct FuelTestBed {
    test_bed: SimulationTestBed<FuelTestAircraft>,
}
impl FuelTestBed {
    /// The tanks have the number of the tank in flight_model.cfg, the quantities are in gallons.
    fn with_fuel(quantities: &[(usize, f64)]) -> Self {
        let mut test_bed = FuelTestBed {
            test_bed: SimulationTestBed::new(FuelTestAircraft::new),
        };
        for (tank, quantity) in quantities {
            test_bed.write_by_name(&format!("FUELSYSTEM TANK QUANTITY:{}", tank), *quantity);
        }
        test_bed.run();

        test_bed
    }

    fn center_of_gravity(&self) -> Vector3<f64> {
        self.query(|a| a.fuel.center_of_gravity())
    }

    fn total_gallons(&mut self) -> f64 {
        self.read_by_name("TOTAL_FUEL_VOLUME")
    }
}

impl TestBed for FuelTestBed {
    type Aircraft = FuelTestAircraft;

    fn test_bed(&self) -> &SimulationTestBed<FuelTestAircraft> {
        &self.test_bed
    }

    fn test_bed_mut(&mut self) -> &mut SimulationTestBed<FuelTestAircraft> {
        &mut self.test_bed
    }
}

fn assert_about_eq(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() < 0.01,
        "expected {}, got {}",
        expected,
        actual
    );
}

#[test]
fn every_tank_has_its_position() {
    let trim = A320Airframe::TRIM_TANK_POSITION;
    for (tank, x, y, z) in [
        (CENTER, -22.9, 0., 4.),
        (LEFT_INNER, -23., -33.8, 1.3),
        (RIGHT_INNER, -23., 33.8, 1.3),
        (LEFT_OUTER, -45.7, -70., 6.1),
        (RIGHT_OUTER, -45.7, 70., 6.1),
        (TRIM, trim.0, trim.1, trim.2),
    ] {
        let cg = FuelTestBed::with_fuel(&[(tank, 500.)]).center_of_gravity();

        assert_about_eq(cg.x, x);
        assert_about_eq(cg.y, y);
        assert_about_eq(cg.z, z);
    }
}

#[test]
fn all_tanks_count_for_the_total() {
    let mut test_bed = FuelTestBed::with_fuel(&[
        (CENTER, 10979.),
        (LEFT_INNER, 11095.),
        (RIGHT_INNER, 11095.),
        (LEFT_OUTER, 964.),
        (RIGHT_OUTER, 964.),
        (TRIM, 1646.),
    ]);

    assert_about_eq(test_bed.total_gallons(), 36743.);
}

#[test]
fn fuel_in_the_trim_tank_moves_the_center_of_gravity_aft() {
    let before = FuelTestBed::with_fuel(&[(CENTER, 5000.), (TRIM, 0.)]).center_of_gravity();
    let after = FuelTestBed::with_fuel(&[(CENTER, 4000.), (TRIM, 1000.)]).center_of_gravity();

    assert_about_eq(
        after.x,
        (before.x * 4000. + A320Airframe::TRIM_TANK_POSITION.0 * 1000.) / 5000.,
    );
    assert!(after.x < before.x);
}

#[test]
fn empty_tanks_have_no_fuel() {
    let test_bed = FuelTestBed::with_fuel(&[(TRIM, 100.)]);

    assert!(test_bed.query(|a| a.fuel.trim_tank_has_fuel()));
    assert!(!test_bed.query(|a| a.fuel.center_tank_has_fuel()));
    assert!(!test_bed.query(|a| a.fuel.left_inner_tank_has_fuel()));
}

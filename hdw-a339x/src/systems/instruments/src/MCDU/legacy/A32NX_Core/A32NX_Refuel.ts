// Copyright (c) 2021-2025 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import { NXUnits } from '@flybywiresim/fbw-sdk';

// total refuel time for all fuel tank for A330 are roughly 33 minutes (1980 seconds) -> 1300 seconds wing + 680 seconds center
const WING_FUELRATE_GAL_SEC = 18.5523; // 2 * (inner + outer wing fuel)/ 1300 seconds = 2 * (11095 + 964)/1300
const CENTER_MODIFIER = 1.00075; // (center + trim)/680 seconds / WING_FUELRATE_GAL_SEC = 12625/680 /18.5523
const CENTER_TANK_SHARE = 10979 / 12625; // center / (center + trim), the last step of the refuelling fills both together
enum RefuelRateNumeric {
  REAL = 0,
  FAST = 1,
  INSTANT = 2,
}

// FIXME move to systems host
export class A32NX_Refuel {
  constructor() {}

  init() {
    const totalFuelGallons = 36743;
    const fuelWeight = SimVar.GetSimVarValue('FUEL WEIGHT PER GALLON', 'kilograms');
    const centerCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:1', 'Gallons');
    const LInnCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:2', 'Gallons');
    const LOutCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:4', 'Gallons');
    const RInnCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:3', 'Gallons');
    const ROutCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:5', 'Gallons');
    const trimCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:6', 'Gallons');
    const total = Math.round(
      Math.max(
        LInnCurrentSimVar +
          LOutCurrentSimVar +
          RInnCurrentSimVar +
          ROutCurrentSimVar +
          centerCurrentSimVar +
          trimCurrentSimVar,
        0,
      ),
    );
    const totalConverted = Math.round(NXUnits.kgToUser(total * fuelWeight));
    SimVar.SetSimVarValue('L:A32NX_REFUEL_STARTED_BY_USR', 'Bool', false);
    SimVar.SetSimVarValue('L:A32NX_FUEL_TOTAL_DESIRED', 'Number', total);
    SimVar.SetSimVarValue('L:A32NX_FUEL_DESIRED', 'Number', totalConverted); // TODO this looks sus... should not be user units in simvars
    SimVar.SetSimVarValue('L:A32NX_FUEL_DESIRED_PERCENT', 'Number', Math.round((total / totalFuelGallons) * 100));
    SimVar.SetSimVarValue('L:A32NX_FUEL_CENTER_DESIRED', 'Number', centerCurrentSimVar);
    SimVar.SetSimVarValue('L:A32NX_FUEL_LEFT_MAIN_DESIRED', 'Number', LInnCurrentSimVar);
    SimVar.SetSimVarValue('L:A32NX_FUEL_LEFT_AUX_DESIRED', 'Number', LOutCurrentSimVar);
    SimVar.SetSimVarValue('L:A32NX_FUEL_RIGHT_MAIN_DESIRED', 'Number', RInnCurrentSimVar);
    SimVar.SetSimVarValue('L:A32NX_FUEL_RIGHT_AUX_DESIRED', 'Number', ROutCurrentSimVar);
    SimVar.SetSimVarValue('L:A32NX_FUEL_TRIM_DESIRED', 'Number', trimCurrentSimVar);
  }

  defuelTank(multiplier: number) {
    return -WING_FUELRATE_GAL_SEC * multiplier;
  }
  refuelTank(multiplier: number) {
    return WING_FUELRATE_GAL_SEC * multiplier;
  }

  update(_deltaTime: number) {
    const refuelStartedByUser = SimVar.GetSimVarValue('L:A32NX_REFUEL_STARTED_BY_USR', 'Bool');
    if (!refuelStartedByUser) {
      return;
    }
    const busDC2 = SimVar.GetSimVarValue('L:A32NX_ELEC_DC_2_BUS_IS_POWERED', 'Bool');
    const busDCHot1 = SimVar.GetSimVarValue('L:A32NX_ELEC_DC_HOT_1_BUS_IS_POWERED', 'Bool');
    const gs = SimVar.GetSimVarValue('GPS GROUND SPEED', 'knots');
    const onGround = SimVar.GetSimVarValue('SIM ON GROUND', 'Bool');
    const eng1Running = SimVar.GetSimVarValue('ENG COMBUSTION:1', 'Bool');
    const eng2Running = SimVar.GetSimVarValue('ENG COMBUSTION:2', 'Bool');
    const refuelRate = SimVar.GetSimVarValue('L:A32NX_EFB_REFUEL_RATE_SETTING', 'number');
    if (refuelRate !== RefuelRateNumeric.INSTANT) {
      if (!onGround || eng1Running || eng2Running || gs > 0.1 || (!busDC2 && !busDCHot1)) {
        return;
      }
    }
    const centerTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_CENTER_DESIRED', 'Number');
    const LInnTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_LEFT_MAIN_DESIRED', 'Number');
    const LOutTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_LEFT_AUX_DESIRED', 'Number');
    const RInnTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_RIGHT_MAIN_DESIRED', 'Number');
    const ROutTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_RIGHT_AUX_DESIRED', 'Number');
    const trimTargetSimVar = SimVar.GetSimVarValue('L:A32NX_FUEL_TRIM_DESIRED', 'Number');
    const centerCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:1', 'Gallons');
    const LInnCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:2', 'Gallons');
    const LOutCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:4', 'Gallons');
    const RInnCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:3', 'Gallons');
    const ROutCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:5', 'Gallons');
    const trimCurrentSimVar = SimVar.GetSimVarValue('FUELSYSTEM TANK QUANTITY:6', 'Gallons');
    let centerCurrent = centerCurrentSimVar;
    let LInnCurrent = LInnCurrentSimVar;
    let LOutCurrent = LOutCurrentSimVar;
    let RInnCurrent = RInnCurrentSimVar;
    let ROutCurrent = ROutCurrentSimVar;
    let trimCurrent = trimCurrentSimVar;
    const centerTarget = centerTargetSimVar;
    const LInnTarget = LInnTargetSimVar;
    const LOutTarget = LOutTargetSimVar;
    const RInnTarget = RInnTargetSimVar;
    const ROutTarget = ROutTargetSimVar;
    const trimTarget = trimTargetSimVar;
    if (refuelRate === RefuelRateNumeric.INSTANT) {
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:1', 'Gallons', centerTarget);
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:2', 'Gallons', LInnTarget);
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:4', 'Gallons', LOutTarget);
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:3', 'Gallons', RInnTarget);
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:5', 'Gallons', ROutTarget);
      SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:6', 'Gallons', trimTarget);
    } else {
      let multiplier = 1;
      if (refuelRate === RefuelRateNumeric.FAST) {
        multiplier = 5;
      }
      multiplier *= _deltaTime / 1000;
      //DEFUELING (center and trim tank first, then main, then aux)
      if (trimCurrent > trimTarget) {
        const share = centerCurrent > centerTarget ? 1 - CENTER_TANK_SHARE : 1;
        trimCurrent = Math.max(trimCurrent + this.defuelTank(multiplier) * CENTER_MODIFIER * share, trimTarget);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:6', 'Gallons', trimCurrent);
      }
      if (centerCurrent > centerTarget) {
        const share = trimCurrent > trimTarget ? CENTER_TANK_SHARE : 1;
        centerCurrent += this.defuelTank(multiplier) * CENTER_MODIFIER * share;
        if (centerCurrent < centerTarget) {
          centerCurrent = centerTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:1', 'Gallons', centerCurrent);
      }
      if (LInnCurrent > LInnTarget || RInnCurrent > RInnTarget) {
        LInnCurrent += this.defuelTank(multiplier) / 2;
        RInnCurrent += this.defuelTank(multiplier) / 2;
        if (LInnCurrent < LInnTarget) {
          LInnCurrent = LInnTarget;
        }
        if (RInnCurrent < RInnTarget) {
          RInnCurrent = RInnTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:3', 'Gallons', RInnCurrent);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:2', 'Gallons', LInnCurrent);
        if (LInnCurrent != LInnTarget || RInnCurrent != RInnTarget) {
          return;
        }
      }
      if (LOutCurrent > LOutTarget || ROutCurrent > ROutTarget) {
        LOutCurrent += this.defuelTank(multiplier) / 2;
        ROutCurrent += this.defuelTank(multiplier) / 2;
        if (LOutCurrent < LOutTarget) {
          LOutCurrent = LOutTarget;
        }
        if (ROutCurrent < ROutTarget) {
          ROutCurrent = ROutTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:5', 'Gallons', ROutCurrent);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:4', 'Gallons', LOutCurrent);
        if (LOutCurrent != LOutTarget || ROutCurrent != ROutTarget) {
          return;
        }
      }
      // REFUELING (aux first, then main, then center and trim tank)
      if (trimCurrent < trimTarget) {
        const share = centerCurrent < centerTarget ? 1 - CENTER_TANK_SHARE : 1;
        trimCurrent = Math.min(trimCurrent + this.refuelTank(multiplier) * CENTER_MODIFIER * share, trimTarget);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:6', 'Gallons', trimCurrent);
      }
      if (centerCurrent < centerTarget) {
        const share = trimCurrent < trimTarget ? CENTER_TANK_SHARE : 1;
        centerCurrent += this.refuelTank(multiplier) * CENTER_MODIFIER * share;
        if (centerCurrent > centerTarget) {
          centerCurrent = centerTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:1', 'Gallons', centerCurrent);
      }
      if (LOutCurrent < LOutTarget || ROutCurrent < ROutTarget) {
        LOutCurrent += this.refuelTank(multiplier) / 2;
        ROutCurrent += this.refuelTank(multiplier) / 2;
        if (LOutCurrent > LOutTarget) {
          LOutCurrent = LOutTarget;
        }
        if (ROutCurrent > ROutTarget) {
          ROutCurrent = ROutTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:5', 'Gallons', ROutCurrent);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:4', 'Gallons', LOutCurrent);
        if (LOutCurrent != LOutTarget || ROutCurrent != ROutTarget) {
          return;
        }
      }
      if (LInnCurrent < LInnTarget || RInnCurrent < RInnTarget) {
        LInnCurrent += this.refuelTank(multiplier) / 2;
        RInnCurrent += this.refuelTank(multiplier) / 2;
        if (LInnCurrent > LInnTarget) {
          LInnCurrent = LInnTarget;
        }
        if (RInnCurrent > RInnTarget) {
          RInnCurrent = RInnTarget;
        }
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:3', 'Gallons', RInnCurrent);
        SimVar.SetSimVarValue('FUELSYSTEM TANK QUANTITY:2', 'Gallons', LInnCurrent);
        if (LInnCurrent != LInnTarget || RInnCurrent != RInnTarget) {
          return;
        }
      }
    }

    if (
      parseInt(centerCurrent) === parseInt(centerTarget) &&
      parseInt(LInnCurrent) === parseInt(LInnTarget) &&
      parseInt(LOutCurrent) === parseInt(LOutTarget) &&
      parseInt(RInnCurrent) === parseInt(RInnTarget) &&
      parseInt(ROutCurrent) === parseInt(ROutTarget) &&
      parseInt(trimCurrent) === parseInt(trimTarget)
    ) {
      // DONE FUELING
      SimVar.SetSimVarValue('L:A32NX_REFUEL_STARTED_BY_USR', 'Bool', false);
    }
  }
}

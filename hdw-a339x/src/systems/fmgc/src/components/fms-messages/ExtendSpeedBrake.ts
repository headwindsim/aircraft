// SPDX-License-Identifier: GPL-3.0

import { AltitudeDescriptor, Arinc429Word, FMMessage } from '@flybywiresim/fbw-sdk';
import { GuidanceController } from '@fmgc/guidance/GuidanceController';
import { ProfilePhase, VerticalCheckpointReason } from '@fmgc/guidance/vnav/profile/NavGeometryProfile';
import { Navigation } from '@fmgc/navigation/Navigation';
import { VerticalMode } from '@shared/autopilot';
import { FMMessageSelector, FMMessageUpdate } from './FmsMessages';

const pfdFlag = 'L:A32NX_PFD_MSG_EXTEND_SPD_BRK';
const ceilings = new Set([
  AltitudeDescriptor.AtAlt1,
  AltitudeDescriptor.AtAlt1GsIntcptAlt2,
  AltitudeDescriptor.AtAlt1AngleAlt2,
  AltitudeDescriptor.AtOrBelowAlt1,
  AltitudeDescriptor.AtOrBelowAlt1AngleAlt2,
  AltitudeDescriptor.BetweenAlt1Alt2,
]);

// Simulation estimates, not FCOM thresholds. Use the same speed tolerance as NavGeometryProfile.
const lookAheadSeconds = 120;
const speedTolerance = 5;
const highDeviationFeet = 250;

function needsDrag(guidance: GuidanceController): boolean {
  const params = guidance.verticalProfileComputationParametersObserver.get();
  if (
    params?.fcuVerticalMode !== VerticalMode.DES ||
    !Arinc429Word.fromSimVarValue('L:A32NX_FCU_ATS_FMA_DISCRETE_WORD').bitValueOr(16, false) ||
    SimVar.GetSimVarValue('L:A32NX_SPOILERS_HANDLE_POSITION', 'percent') > 0
  ) {
    return false;
  }

  const driver = guidance.vnavDriver;
  const { mcduProfile, ndProfile } = driver;
  const deviation = driver.getLinearDeviation();
  if (
    !mcduProfile?.isReadyToDisplay ||
    !ndProfile?.isReadyToDisplay ||
    deviation === null ||
    !Number.isFinite(deviation)
  ) {
    return false;
  }

  const high = deviation > highDeviationFeet;
  const ias = guidance.atmosphericConditions.currentAirspeed;
  const intercept = ndProfile.findVerticalCheckpoint(VerticalCheckpointReason.InterceptDescentProfileManaged);
  const interceptAhead =
    intercept &&
    Number.isFinite(intercept.distanceFromStart) &&
    intercept.distanceFromStart > ndProfile.distanceToPresentPosition;
  let checkedAltitude = false;
  let checkedSpeed = false;

  // Predictions are inserted in route order, starting one leg before the active leg.
  for (const [index, prediction] of mcduProfile.waypointPredictions) {
    if (
      index < guidance.activeLegIndex ||
      prediction.profilePhase !== ProfilePhase.Descent ||
      !(prediction.distanceFromAircraft > 0)
    ) {
      continue;
    }

    const { altitudeConstraint, speedConstraint, secondsFromPresent } = prediction;
    const soon = secondsFromPresent >= 0 && secondsFromPresent <= lookAheadSeconds;
    if (!checkedAltitude && altitudeConstraint && ceilings.has(altitudeConstraint.altitudeDescriptor)) {
      checkedAltitude = true;
      // Both tactical profiles use distance from route start. A missing symbol alone proves nothing.
      if (
        interceptAhead
          ? deviation > 0 && intercept.distanceFromStart >= prediction.distanceFromStart
          : high && soon && prediction.altError > 0 && prediction.isAltitudeConstraintMet === false
      ) {
        return true;
      }
    }

    if (!checkedSpeed && speedConstraint) {
      checkedSpeed = true;
      if (soon && ias > speedConstraint.speed && prediction.isSpeedConstraintMet === false) {
        return true;
      }
    }
    if (checkedAltitude && checkedSpeed) {
      break;
    }
  }

  const limit = params.descentSpeedLimit;
  if (limit && ias >= limit.speed + speedTolerance) {
    const crossing = mcduProfile.findVerticalCheckpoint(VerticalCheckpointReason.CrossingDescentSpeedLimit);
    if (
      params.presentPosition.alt <= limit.underAltitude ||
      (crossing &&
        crossing.secondsFromPresent >= 0 &&
        crossing.secondsFromPresent <= lookAheadSeconds &&
        crossing.speed >= limit.speed + speedTolerance)
    ) {
      return true;
    }
  }

  // Without a usable intercept, require both high path and excess speed for unconstrained recovery.
  const upper = SimVar.GetSimVarValue('L:A32NX_PFD_UPPER_SPEED_MARGIN', 'knots');
  return high && !interceptAhead && upper > 0 && ias > upper + speedTolerance;
}

export class ExtendSpeedBrake implements FMMessageSelector {
  readonly message: FMMessage = { id: 23, text: 'EXTEND SPD BRK', color: 'White', clearable: true };

  private guidance!: GuidanceController;

  private active = false;

  init(_navigation: Navigation, guidance: GuidanceController): void {
    this.guidance = guidance;
    this.active = false;
    SimVar.SetSimVarValue(pfdFlag, 'Bool', false);
  }

  process(): FMMessageUpdate {
    const active = needsDrag(this.guidance);
    if (active === this.active) {
      return FMMessageUpdate.NO_ACTION;
    }

    this.active = active;
    SimVar.SetSimVarValue(pfdFlag, 'Bool', active);
    return active ? FMMessageUpdate.SEND : FMMessageUpdate.RECALL;
  }
}

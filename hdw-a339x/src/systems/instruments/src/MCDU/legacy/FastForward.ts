// SPDX-License-Identifier: GPL-3.0

import { Arinc429Word, LegType } from '@flybywiresim/fbw-sdk';
import { EventBus, GeoPoint, UnitType } from '@microsoft/msfs-sdk';
import type {
  FastForwardEvents,
  FastForwardRequest,
  FastForwardProgress,
  FastForwardWaypoint,
} from '../../../../../../../build-common/src/systems/shared/src/FastForward';
import { FmgcFlightPhase } from '@shared/flightphase';
import { A330AircraftConfig } from '@fmgc/flightplanning/A330AircraftConfig';
import { Predictions } from '@fmgc/guidance/vnav/Predictions';
import { FlightPlanIndex } from '@fmgc/flightplanning/FlightPlanManager';
import type { FMCMainDisplay } from './A32NX_FMCMainDisplay';

const OFFSET_NM = 2;
const PREFIX = 'L:A339X_FAST_FORWARD_';
const read = (name: string, unit = 'number'): number => SimVar.GetSimVarValue(name, unit);
const write = (name: string, value: number) => SimVar.SetSimVarValue(PREFIX + name, 'number', value);
const requestResult = (name: string) => read(PREFIX + name);
const fuelOnBoard = () => read('FUEL TOTAL QUANTITY WEIGHT', 'kilograms');
const position = () => new GeoPoint(read('PLANE LATITUDE', 'degrees'), read('PLANE LONGITUDE', 'degrees'));
const distanceNm = (first: GeoPoint, second: GeoPoint) =>
  UnitType.GA_RADIAN.convertTo(first.distance(second), UnitType.NMILE);

function waypointLabel(ident: string, lat: number, lon: number) {
  if (!/^LL\d+$/i.test(ident)) return ident;
  const coordinate = (value: number, width: number, direction: string) => {
    const minutes = Math.round(Math.abs(value) * 60);
    const degrees = String(Math.floor(minutes / 60)).padStart(width, '0');
    return degrees + (minutes % 60 ? String(minutes % 60).padStart(2, '0') : '') + direction;
  };
  return coordinate(lat, 2, lat < 0 ? 'S' : 'N') + coordinate(lon, 3, lon < 0 ? 'W' : 'E');
}

function cruiseAltitudeHeld() {
  const mode = read('L:A32NX_FMA_VERTICAL_MODE');
  if (mode === 10) return true;
  // The A339 shim omits ALT CRZ. Require positive confirmation from both
  // FMGCs instead of treating an unassigned mode (0) as altitude hold.
  return (
    mode === 0 &&
    [1, 2].every((side) => {
      const prefix = 'L:A32NX_FMGC_' + side;
      const modes = Arinc429Word.fromSimVarValue(prefix + '_DISCRETE_WORD_1');
      const constraint = Arinc429Word.fromSimVarValue(prefix + '_FM_ALTITUDE_CONSTRAINT');
      return modes.bitValueOr(26, false) && constraint.isNoComputedData();
    })
  );
}

function managedCruiseReady() {
  return (
    (read('L:A32NX_AUTOPILOT_1_ACTIVE') === 1 || read('L:A32NX_AUTOPILOT_2_ACTIVE') === 1) &&
    read('L:A32NX_AUTOTHRUST_STATUS') === 2 &&
    [1, 2].every((engine) => Math.abs(read('L:A32NX_AUTOTHRUST_TLA:' + engine) - 25) < 0.5) &&
    cruiseAltitudeHeld() &&
    Simplane.getAutoPilotAirspeedManaged() &&
    read('L:A32NX_FMA_LATERAL_MODE') === 20 &&
    SimVar.GetGlobalVarValue('SIMULATION RATE', 'number') === 1
  );
}

async function waitFor(check: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) {
      return true;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function requestNative(name: string, command: number) {
  await write(name, 0);
  await write(name, command);
  const responded = await waitFor(() => [2, -1].includes(requestResult(name)));
  return responded && requestResult(name) === 2;
}

interface Target extends FastForwardWaypoint {
  point: GeoPoint;
  course: number;
}

export class FastForward {
  private busy = false;
  private readonly samples: { time: number; left: number; right: number; altitude: number; mach: number }[] = [];

  // Use cumulative FADEC counters (kg), not instantaneous thrust or tank transfers.
  // Collect in the background so opening the flyPad does not start a new wait.
  public sampleCruiseFuel(): void {
    if (this.busy || this.fms.flightPhaseManager.phase !== FmgcFlightPhase.Cruise) {
      this.samples.length = 0;
      return;
    }
    const time = read('E:SIMULATION TIME');
    const last = this.samples[this.samples.length - 1];
    if (last && time >= last.time && time - last.time < 5) return;
    const left = read('L:A32NX_FUEL_USED:1');
    const right = read('L:A32NX_FUEL_USED:2');
    const altitude = read('INDICATED ALTITUDE', 'feet');
    const mach = read('AIRSPEED MACH', 'mach');
    if (
      ![time, left, right, altitude, mach].every(Number.isFinite) ||
      mach <= 0 ||
      Math.abs(read('VERTICAL SPEED', 'feet per minute')) > 150 ||
      Math.abs(read('PLANE BANK DEGREES', 'degrees')) > 10 ||
      read('IS SLEW ACTIVE', 'bool') ||
      read('SIM ON GROUND', 'bool') ||
      read('L:A32NX_REFUEL_STARTED_BY_USR')
    ) {
      this.samples.length = 0;
      return;
    }
    if (last && (time < last.time || time - last.time > 10 || left <= last.left || right <= last.right)) {
      this.samples.length = 0;
    }
    while (
      this.samples.some(
        (s) => time - s.time > 65 || Math.abs(altitude - s.altitude) > 60 || Math.abs(mach - s.mach) > 0.002,
      )
    )
      this.samples.shift();
    this.samples.push({ time, left, right, altitude, mach });
  }

  private cruiseFactor(altitude: number, fuelKg: number): number | undefined {
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (!first || last.time - first.time < 30 || Math.abs(last.altitude - altitude) > 150) return;
    const middle = this.samples[Math.floor(this.samples.length / 2)];
    const flow = (from: typeof first, to: typeof first) =>
      ((to.left - from.left + to.right - from.right) * 3600) / (to.time - from.time);
    const measured = flow(first, last);
    if (Math.abs(flow(first, middle) - flow(middle, last)) > measured * 0.05) return;
    const tropo = this.fms.getTropoPause() ?? 36090;
    const isa = read('AMBIENT TEMPERATURE', 'celsius') - (altitude > tropo ? -56.5 : 15 - 0.0019812 * altitude);
    const weight = read('TOTAL WEIGHT', 'kilograms');
    if (!(weight > fuelKg && Number.isFinite(weight) && Number.isFinite(isa))) return;
    const pounds = (kg: number) => UnitType.KILOGRAM.convertTo(kg, UnitType.POUND);
    // Compare at the same Mach and mass. A high CAS ceiling selects the Mach
    // branch. No wind is needed for an hourly rate. VNAV retains route winds.
    const step = Predictions.levelFlightStep(
      A330AircraftConfig,
      altitude,
      1,
      500,
      last.mach,
      pounds(weight - fuelKg),
      pounds(fuelKg),
      0,
      isa,
      tropo,
    );
    const predicted = (UnitType.POUND.convertTo(step.fuelBurned, UnitType.KILOGRAM) * 3600) / step.timeElapsed;
    const ratio = measured / predicted;
    // Reject transient or corrupt samples instead of applying an extreme correction.
    return ratio >= 0.75 && ratio <= 1.25 ? ratio : undefined;
  }
  private transferDeadline = 0;

  // Never feed the new position into the geometry of the old leg. Bound the
  // interruption independently of the native acknowledgement timeout.
  get transferringLeg(): boolean {
    return this.busy && Date.now() < this.transferDeadline;
  }

  constructor(
    private readonly fms: FMCMainDisplay,
    bus: EventBus,
  ) {
    const subscriber = bus.getSubscriber<FastForwardEvents>();
    const publisher = bus.getPublisher<FastForwardEvents>();
    subscriber.on('a339x_fast_forward_preview_request').handle((requestId) => {
      const { planVersion, targets, message, fuelSampleSeconds } = this.getTargets();
      const waypoints = targets.map(({ point: _point, course: _course, ...waypoint }) => waypoint);
      publisher.pub(
        'a339x_fast_forward_preview',
        { requestId, planVersion, waypoints, message, fuelSampleSeconds },
        true,
        false,
      );
    });
    subscriber.on('a339x_fast_forward_execute').handle(async (request) => {
      const { requestId } = request;
      const result = await this.execute(request, (progress) => {
        // Display updates must never interrupt a transfer.
        try {
          publisher.pub('a339x_fast_forward_progress', { requestId, progress }, true, false);
        } catch (error) {
          console.warn('Fast Forward status unavailable', error);
        }
      });
      const completed = typeof result !== 'string';
      const message = typeof result === 'string' ? result : result.message;
      publisher.pub('a339x_fast_forward_result', { requestId, message, completed }, true, false);
    });
  }

  // Plan.version also tracks internal recomputations. Only invalidate a preview
  // when the active route changes. Recheck predictions separately at execution.
  private routeKey = '';
  private routeRevision = 0;

  private routeVersion() {
    const plan = this.fms.flightPlanService.active;
    const key = JSON.stringify([
      plan.activeLegIndex,
      plan.destinationLegIndex,
      plan.allLegs.map((leg) => {
        if (!leg || leg.isDiscontinuity === true) {
          return null;
        }
        const fix = leg.terminationWaypoint();
        return [leg.definition.type, fix?.ident, fix?.location?.lat, fix?.location?.long, leg.cruiseStep];
      }),
    ]);
    if (key !== this.routeKey) {
      this.routeKey = key;
      this.routeRevision++;
    }
    return this.routeRevision;
  }

  private getTargets(): { planVersion: number; targets: Target[]; message?: string; fuelSampleSeconds?: number } {
    const service = this.fms.flightPlanService;
    const unavailable = { planVersion: -1, targets: [] };
    if (this.busy) {
      return { ...unavailable, message: 'A jump is already in progress.' };
    }
    if (this.fms.flightPhaseManager.phase !== FmgcFlightPhase.Cruise) {
      return { ...unavailable, message: 'Fast Forward is available in cruise only.' };
    }
    if (read('SIM ON GROUND', 'bool') || read('IS SLEW ACTIVE', 'bool')) {
      return { ...unavailable, message: 'Fast Forward requires airborne flight with slew off.' };
    }
    // Simulation rate is an environment variable, as in the A339X TCAS computer.
    const rate = SimVar.GetGlobalVarValue('SIMULATION RATE', 'number');
    if (rate !== 1) {
      return { ...unavailable, message: `Fast Forward requires 1× sim rate (current: ${rate}×).` };
    }
    const lateralMode = read('L:A32NX_FMA_LATERAL_MODE');
    if (lateralMode !== 20) {
      return { ...unavailable, message: `Engage managed NAV for Fast Forward (lateral mode ${lateralMode}).` };
    }
    if (read('L:A32NX_REFUEL_STARTED_BY_USR', 'bool')) {
      return { ...unavailable, message: 'Finish refueling before using Fast Forward.' };
    }
    if (!service.hasActive || service.hasTemporary) {
      return { ...unavailable, message: 'Insert an active flight plan before using Fast Forward.' };
    }
    const plan = service.active;
    const profile = this.fms.guidanceController?.vnavDriver.mcduProfile;
    if (!profile?.isReadyToDisplay) {
      return { ...unavailable, message: 'Waiting for MCDU fuel predictions. Refresh the route to try again.' };
    }

    const targets: Target[] = [];
    const currentFuel = fuelOnBoard();
    const currentAltitude = read('INDICATED ALTITUDE', 'feet');
    const cruiseAltitude = (plan.performanceData.cruiseFlightLevel.get() ?? NaN) * 100;
    if (
      !(Math.abs(currentAltitude - cruiseAltitude) < 150 && Math.abs(read('VERTICAL SPEED', 'feet per minute')) < 200)
    ) {
      return { ...unavailable, message: 'Wait for level cruise at the planned flight level.' };
    }
    const topOfDescent = profile.checkpoints.find((cp) => cp.reason === 'TopOfDescent');
    if (!topOfDescent || !Number.isFinite(topOfDescent.distanceFromStart)) {
      return { ...unavailable, message: 'Waiting for the MCDU top of descent prediction.' };
    }
    const factor = this.cruiseFactor(cruiseAltitude, currentFuel);
    if (factor === undefined) {
      const first = this.samples[0];
      const last = this.samples[this.samples.length - 1];
      const fuelSampleSeconds = first && last ? Math.floor(last.time - first.time) : 0;
      return { ...unavailable, fuelSampleSeconds, message: 'Waiting for stable cruise fuel flow.' };
    }
    // Integrate each climb once. The shared VNAV solver can return reversed or
    // discontinuous climb times near the cruise ceiling. Keep its route and winds.
    const tropo = this.fms.getTropoPause() ?? 36090;
    const isa =
      read('AMBIENT TEMPERATURE', 'celsius') - (cruiseAltitude > tropo ? -56.5 : 15 - 0.0019812 * cruiseAltitude);
    const pounds = (kg: number) => UnitType.KILOGRAM.convertTo(kg, UnitType.POUND);
    const zfw = pounds(read('TOTAL WEIGHT', 'kilograms') - currentFuel);
    const originDistance = profile.distanceToPresentPosition;
    const headwind = (d: number, h: number) => -profile.winds.getCruiseTailwind(d, d - originDistance, h);
    const state = { distance: originDistance, altitude: cruiseAltitude, fuel: pounds(currentFuel), seconds: 0 };
    const integrate = (s: typeof state, result: { fuelBurned: number; timeElapsed: number }) => {
      if (
        !(
          result.fuelBurned > 0 &&
          result.fuelBurned < s.fuel &&
          result.timeElapsed > 0 &&
          Number.isFinite(result.timeElapsed)
        )
      )
        return false;
      s.fuel -= result.fuelBurned;
      s.seconds += result.timeElapsed;
      return true;
    };
    const levelTo = (s: typeof state, end: number) => {
      if (!(end >= s.distance && end - s.distance <= 15000 && zfw > 0)) return false;
      while (s.distance < end) {
        const next = Math.min(end, s.distance + 50);
        const segment = Predictions.levelFlightStep(
          A330AircraftConfig,
          s.altitude,
          next - s.distance,
          this.fms.getManagedCruiseSpeed(),
          this.fms.getManagedCruiseSpeedMach(),
          zfw,
          s.fuel,
          headwind(s.distance, s.altitude),
          isa,
          tropo,
        );
        if (!integrate(s, { ...segment, fuelBurned: segment.fuelBurned * factor })) return false;
        s.distance = next;
      }
      return true;
    };
    const climbTo = (s: typeof state, altitude: number) => {
      while (s.altitude < altitude) {
        const next = Math.min(altitude, s.altitude + 2000);
        const mid = (s.altitude + next) / 2;
        // The uninterrupted reference took 4 and 7 minutes for 2,000 ft
        // at 193 and 186 tonnes. Bound extrapolation outside these samples.
        const tonnes = UnitType.POUND.convertTo(zfw + s.fuel, UnitType.KILOGRAM) / 1000;
        const rate = Math.max(150, Math.min(1200, 500 - (mid - 31000) * 0.12 - (tonnes - 193) * 6));
        const climb = Predictions.verticalSpeedStep(
          A330AircraftConfig,
          s.altitude,
          next,
          rate,
          this.fms.getManagedCruiseSpeed(),
          this.fms.getManagedCruiseSpeedMach(),
          zfw,
          s.fuel,
          isa,
          headwind(s.distance, mid),
          tropo,
        );
        if (!(climb.distanceTraveled > 0 && Number.isFinite(climb.distanceTraveled)) || !integrate(s, climb))
          return false;
        s.distance += climb.distanceTraveled;
        s.altitude = next;
      }
      return true;
    };
    const currentPosition = position();
    const legs = plan.allLegs;
    const steps: number[] = [];
    let boundary: string | undefined;
    for (let index = plan.activeLegIndex; index < plan.destinationLegIndex; index++) {
      const leg = legs[index];
      if (!leg || leg.isDiscontinuity === true || [LegType.HA, LegType.HF, LegType.HM].includes(leg.definition.type)) {
        break;
      }
      const step = leg.cruiseStep;
      const prediction = profile.waypointPredictions.get(index);
      const endpoint = (prediction?.distanceFromStart ?? NaN) - OFFSET_NM;
      const before = steps.length;
      const estimate = { ...state };
      if (step) {
        const planned = profile.cruiseSteps.find((item) => item.waypointIndex === index);
        if (
          !planned ||
          planned.isIgnored ||
          step.isIgnored ||
          planned.toAltitude !== step.toAltitude ||
          !Number.isFinite(planned.distanceFromStart) ||
          !(
            step.toAltitude > (steps[before - 1] ?? currentAltitude) + 150 &&
            step.toAltitude <= 41000 &&
            step.toAltitude % 100 === 0
          )
        ) {
          boundary = 'Check the next step in the MCDU before continuing.';
          break;
        }
        if (!levelTo(state, planned.distanceFromStart) || !climbTo(state, step.toAltitude)) {
          boundary = 'Check the next step and fuel prediction before continuing.';
          break;
        }
        steps.push(step.toAltitude);
        if (step.distanceBeforeTermination > OFFSET_NM) Object.assign(estimate, state);
      }
      const crossed = step && step.distanceBeforeTermination <= OFFSET_NM ? steps.slice(0, before) : steps.slice();
      const stepAltitude = crossed[crossed.length - 1];
      const previous = legs[index - 1];
      if (
        leg.definition.type !== LegType.TF ||
        previous?.isDiscontinuity !== false ||
        !prediction ||
        !(prediction.distanceFromAircraft >= OFFSET_NM + 8) ||
        !(prediction.distanceFromStart < topOfDescent.distanceFromStart)
      ) {
        continue;
      }
      const from = previous.terminationWaypoint()?.location;
      const to = leg.terminationWaypoint();
      if (!from || !to?.location) {
        continue;
      }
      // The jump ends short of the fix. Use the same point for fuel and elapsed time.
      const original = profile.interpolateEverythingFromStart(endpoint);
      if (!Number.isFinite(original.altitude) || original.altitude < cruiseAltitude - 200) continue;
      const ceiling = steps[steps.length - 1] ?? cruiseAltitude;
      if (original.altitude > ceiling + 200) {
        // A reversed VNAV climb sorts its top before its start. Interpolation can then
        // put an intermediate fix above cruise. Only the steps already crossed
        // determine the jump altitude, and levelTo still requires the climb to fit.
        const next = profile.cruiseSteps.find((item) => item.waypointIndex > index && !item.isIgnored);
        if (
          !stepAltitude ||
          !next ||
          !(
            next.distanceFromStart > endpoint &&
            next.toAltitude > ceiling &&
            next.toAltitude <= 41000 &&
            original.altitude <= next.toAltitude + 200
          )
        )
          continue;
        const reversed = profile.checkpoints.some(
          (cp) =>
            cp.reason === 'TopOfStepClimb' &&
            cp.altitude === next.toAltitude &&
            cp.distanceFromStart < next.distanceFromStart,
        );
        if (!reversed) continue;
      }
      if (stepAltitude && !levelTo(estimate, endpoint)) continue;
      const remainingLb = stepAltitude ? estimate.fuel : original.remainingFuelOnBoard;
      const burnKg =
        (currentFuel - UnitType.POUND.convertTo(remainingLb, UnitType.KILOGRAM)) * (stepAltitude ? 1 : factor);
      const remainingKg = currentFuel - burnKg;
      const eta = profile.getTimeToDestination();
      const elapsed = stepAltitude ? estimate.seconds : original.secondsFromPresent;
      if (!(elapsed > 0 && Number.isFinite(elapsed))) continue;
      const savedSeconds = Number.isFinite(elapsed) && elapsed > 0 ? elapsed : null;
      const touchdownSeconds =
        savedSeconds !== null && eta != null && Number.isFinite(eta) && eta >= original.secondsFromPresent
          ? eta - original.secondsFromPresent
          : null;

      const fix = new GeoPoint(to.location.lat, to.location.long);
      const origin = new GeoPoint(from.lat, from.long);
      const inboundDistance = distanceNm(fix, origin);
      if (!(remainingKg > 0 && burnKg >= 50 && inboundDistance > OFFSET_NM + 2 && Number.isFinite(burnKg))) {
        continue;
      }
      const point = fix.offset(
        fix.bearingTo(origin),
        UnitType.NMILE.convertTo(OFFSET_NM, UnitType.GA_RADIAN),
        new GeoPoint(0, 0),
      );
      if (distanceNm(currentPosition, point) > 5) {
        targets.push({
          index,
          ident: to.ident,
          label: waypointLabel(to.ident, to.location.lat, to.location.long),
          stepAltitude,
          crossed,
          skippedNm: prediction.distanceFromAircraft - OFFSET_NM,
          savedSeconds,
          touchdownSeconds,
          burnKg,
          remainingKg,
          point,
          course: point.bearingTo(fix),
        });
      }
    }
    return {
      planVersion: this.routeVersion(),
      targets,
      message:
        boundary ??
        (targets.length ? undefined : 'There are no eligible cruise waypoints ahead before top of descent.'),
    };
  }

  private async execute(
    request: FastForwardRequest,
    report?: (progress: FastForwardProgress) => void,
  ): Promise<string | { message: string }> {
    const { planVersion, targets, message } = this.getTargets();
    const target = targets.find(
      ({ index, ident }) => index === request.waypoint.index && ident === request.waypoint.ident,
    );
    if (
      !target ||
      target.stepAltitude !== request.waypoint.stepAltitude ||
      JSON.stringify(target.crossed) !== JSON.stringify(request.waypoint.crossed) ||
      planVersion !== request.planVersion
    ) {
      return message ?? 'The selected route changed. Refresh and select the waypoint again.';
    }
    if (
      !Number.isFinite(request.waypoint.burnKg) ||
      !Number.isFinite(request.waypoint.remainingKg) ||
      Math.abs(target.burnKg - request.waypoint.burnKg) > 100 ||
      Math.abs(target.remainingKg - request.waypoint.remainingKg) > 100
    ) {
      return message ?? 'The fuel estimate changed. Refresh and select the waypoint again.';
    }

    const plan = this.fms.flightPlanService.active;
    if (target.stepAltitude && !managedCruiseReady()) {
      if (!cruiseAltitudeHeld()) return 'Step requires confirmed ALT or ALT CRZ altitude hold.';
      return 'Step requires autopilot, managed speed and active A/THR with both levers in CL.';
    }
    const firstLeg = plan.activeLegIndex;
    const route = plan.allLegs.slice(firstLeg, target.index + 1);
    this.busy = true;
    try {
      await write('FUEL_TARGET_KG', target.remainingKg);
      const fuelAccepted = await requestNative('FUEL_REQUEST', 3);
      if (!fuelAccepted) {
        return 'The fuel system could not accept the estimated fuel adjustment.';
      }
      const initialAltitude = read('INDICATED ALTITUDE', 'feet');
      const targetAltitude = target.stepAltitude ?? initialAltitude;
      const initialMach = read('AIRSPEED MACH', 'mach');
      await Promise.all([
        write('LEVEL_FT', targetAltitude),
        write('LATITUDE', target.point.lat),
        write('LONGITUDE', target.point.lon),
        write('ALTITUDE', read('PLANE ALTITUDE', 'feet') + targetAltitude - initialAltitude),
        write('PITCH', -read('PLANE PITCH DEGREES', 'degrees')),
        write('HEADING', target.course),
      ]);
      if (
        !this.fms.flightPlanService.hasActive ||
        this.fms.flightPlanService.hasTemporary ||
        this.fms.flightPlanService.active !== plan ||
        (target.stepAltitude && !managedCruiseReady()) ||
        this.routeVersion() !== planVersion
      ) {
        return 'The active flight plan changed. Refresh and select the waypoint again.';
      }
      const initialSpeed = read('AIRSPEED INDICATED', 'knots');
      report?.({ stage: 'moving' });
      this.transferDeadline = Date.now() + 1500;
      const moved = await requestNative('POSITION_REQUEST', target.stepAltitude ? 3 : 1);
      const positionConfirmed = moved && (await waitFor(() => distanceNm(position(), target.point) < 0.4, 1000));
      // Confirm horizontal placement across frames. The barometric indication
      // takes longer to settle, so check it separately before debiting fuel.
      if (positionConfirmed) {
        await new Promise<void>((resolve) => setTimeout(resolve, 250));
      }
      if (
        !positionConfirmed ||
        !(distanceNm(position(), target.point) < 0.4) ||
        !(target.stepAltitude
          ? Math.abs(read('AIRSPEED MACH', 'mach') - initialMach) < 0.06
          : Math.abs(read('AIRSPEED INDICATED', 'knots') - initialSpeed) < 20) ||
        read('SIM ON GROUND') !== 0
      ) {
        return 'The simulator did not confirm the jump. Check your position before retrying.';
      }

      if (
        this.fms.flightPlanService.active !== plan ||
        plan.activeLegIndex > target.index ||
        route.some((leg, offset) => plan.allLegs[firstLeg + offset] !== leg)
      ) {
        return 'The aircraft moved while the flight plan changed. Check the active leg and fuel.';
      }
      while (plan.activeLegIndex < target.index) {
        plan.sequence();
      }
      this.transferDeadline = 0;
      const levelUpdated =
        !target.stepAltitude ||
        this.fms.trySetCruiseFlCheckInput(String(target.stepAltitude / 100), FlightPlanIndex.Active);
      const finalLeg = plan.legElementAt(target.index);
      if (target.stepAltitude && finalLeg.cruiseStep?.toAltitude === target.stepAltitude) {
        plan.removeCruiseStep(target.index);
      }
      this.fms.guidanceController?.vnavDriver.invalidateFlightPlanProfile();

      const levelConfirmed = await waitFor(
        () => Math.abs(read('INDICATED ALTITUDE', 'feet') - targetAltitude) < 150,
        8000,
      );
      if (levelConfirmed) {
        await new Promise<void>((resolve) => setTimeout(resolve, 750));
      }
      if (
        !levelConfirmed ||
        !(Math.abs(read('INDICATED ALTITUDE', 'feet') - targetAltitude) < 150) ||
        !(distanceNm(position(), target.point) < 1.6) ||
        read('SIM ON GROUND') !== 0 ||
        this.fms.flightPlanService.active !== plan ||
        plan.activeLegIndex !== target.index ||
        plan.legElementAt(target.index) !== finalLeg
      ) {
        return 'The aircraft moved but the level or route could not be confirmed. Fuel was not adjusted.';
      }
      report?.({ stage: 'fuel' });
      const adjusted = await requestNative('FUEL_REQUEST', 1);
      const fuelConfirmed = adjusted && (await waitFor(() => Math.abs(fuelOnBoard() - target.remainingKg) < 50, 2000));
      if (!fuelConfirmed) {
        return 'The aircraft moved, but the fuel adjustment could not be verified. Check fuel on board.';
      }
      if (read('L:A32NX_FMA_LATERAL_MODE') !== 20) {
        return `Fast Forward complete. Re-engage managed NAV for ${target.label}.`;
      }
      if (target.stepAltitude) {
        // Keep speed managed and A/THR active. Never push CLB or set fixed N1.
        const altitude = target.stepAltitude;
        const stable = () =>
          managedCruiseReady() &&
          plan.performanceData.cruiseFlightLevel.get() === altitude / 100 &&
          Simplane.getAutoPilotDisplayedAltitudeLockValue('feet') === altitude &&
          Math.abs(read('INDICATED ALTITUDE', 'feet') - altitude) < 50 &&
          Math.abs(read('VERTICAL SPEED', 'feet per minute')) < 300 &&
          Math.abs(read('AIRSPEED MACH', 'mach') - initialMach) < 0.06;
        // The previous transfer passed a one-frame check before descending.
        // Require an uninterrupted hold in simulator time, including after the fuel debit.
        let stableSince: number | undefined;
        const started = Date.now();
        let lastUpdate = '';
        const showHold = (stableSeconds: number) => {
          const elapsedSeconds = Math.floor((Date.now() - started) / 1000);
          const key = `${elapsedSeconds}/${stableSeconds}`;
          if (key === lastUpdate) return;
          lastUpdate = key;
          report?.({ stage: 'hold', stableSeconds, elapsedSeconds });
        };
        const captured =
          levelUpdated &&
          (await waitFor(() => {
            const now = read('E:ABSOLUTE TIME', 'seconds');
            if (!Number.isFinite(now) || !stable()) {
              stableSince = undefined;
              showHold(0);
              return false;
            }
            if (stableSince === undefined || now < stableSince) stableSince = now;
            showHold(Math.min(8, Math.floor(now - stableSince)));
            return now - stableSince >= 8;
          }, 60000));
        if (!captured) return `Position and fuel updated. Verify FL${altitude / 100}, FCU, NAV, speed and thrust.`;
        return { message: `Fast Forward complete · ${target.label} · FL${altitude / 100}` };
      }
      return { message: `Fast Forward complete · ${target.label}` };
    } catch (error) {
      console.error('A339X Fast Forward failed', error);
      return 'Fast Forward was interrupted. Check aircraft position, active leg and fuel.';
    } finally {
      this.samples.length = 0;
      this.transferDeadline = 0;
      await Promise.all(
        ['POSITION_REQUEST', 'FUEL_REQUEST'].map((name) =>
          Promise.resolve(write(name, 0)).catch((error) => console.error('Fast Forward reset failed', name, error)),
        ),
      );
      this.busy = false;
    }
  }
}

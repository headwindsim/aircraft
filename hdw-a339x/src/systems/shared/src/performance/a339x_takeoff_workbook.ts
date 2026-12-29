// SPDX-License-Identifier: GPL-3.0
import {
  RunwayCondition,
  TakeoffPerfomanceError,
  TakeoffPerformanceCalculator,
  TakeoffPerformanceInputs,
  TakeoffPerformanceOptions,
  TakeoffPerformanceResult,
} from '@flybywiresim/fbw-sdk';
import { A330941TakeoffPerformanceCalculator } from './a339x_takeoff';
import { a339CrosswindLimit, calculateA339Takeoff, feetToMetres } from './a339x_takeoff_model';

type FixedArguments = Parameters<TakeoffPerformanceCalculator['calculateTakeoffPerformance']>;
type OptimumArguments = Parameters<TakeoffPerformanceCalculator['calculateTakeoffPerformanceOptConf']>;

/** EFB adapter for the calibrated A330-941 simulator model. */
export class A330941WorkbookTakeoff extends A330941TakeoffPerformanceCalculator {
  public override getCrosswindLimit(runwayCondition: RunwayCondition, _oat: number): number {
    return a339CrosswindLimit(runwayCondition);
  }

  public override calculateTakeoffPerformance(...args: FixedArguments): TakeoffPerformanceResult {
    const [
      tow,
      forwardCg,
      conf,
      tora,
      slope,
      lineupAngle,
      wind,
      elevation,
      qnh,
      oat,
      antiIce,
      packs,
      forceToga,
      runwayCondition,
      cg,
    ] = args;
    return this.calculateWithOptions({
      tow,
      forwardCg,
      conf,
      tora,
      slope,
      lineupAngle,
      wind,
      elevation,
      qnh,
      oat,
      antiIce,
      packs,
      forceToga,
      runwayCondition,
      cg,
    });
  }

  public override calculateTakeoffPerformanceOptConf(...args: OptimumArguments): TakeoffPerformanceResult {
    const [
      tow,
      forwardCg,
      tora,
      slope,
      lineupAngle,
      wind,
      elevation,
      qnh,
      oat,
      antiIce,
      packs,
      forceToga,
      runwayCondition,
      cg,
    ] = args;
    return this.calculateWithOptions({
      tow,
      forwardCg,
      conf: 0,
      tora,
      slope,
      lineupAngle,
      wind,
      elevation,
      qnh,
      oat,
      antiIce,
      packs,
      forceToga,
      runwayCondition,
      cg,
    });
  }

  public calculateWithOptions(
    inputs: TakeoffPerformanceInputs,
    options: TakeoffPerformanceOptions = {},
  ): TakeoffPerformanceResult {
    const evaluation = calculateA339Takeoff({
      weight: inputs.tow,
      cg: inputs.cg ?? (inputs.forwardCg ? 25 : 27),
      flap: inputs.conf,
      tora: inputs.tora,
      toda: options.toda ?? inputs.tora,
      asda: options.asda ?? inputs.tora,
      lineup: inputs.lineupAngle,
      elevation: inputs.elevation,
      temperature: inputs.oat,
      qnh: inputs.qnh,
      slope: inputs.slope,
      headwind: inputs.wind,
      crosswind: options.crosswind ?? 0,
      antiIce: inputs.antiIce,
      surface: inputs.runwayCondition,
      packs: options.packsAutomatic ? 'Auto' : inputs.packs ? 'On' : 'Off',
      flexAllowed: !inputs.forceToga,
      improvedClimb: options.improvedClimb ?? true,
    });
    const errorByStatus = {
      invalid: TakeoffPerfomanceError.InvalidData,
      coverage: TakeoffPerfomanceError.OutsideChartRange,
      altitude: TakeoffPerfomanceError.MaximumPressureAlt,
      wind:
        inputs.wind < -this.maxTailwind
          ? TakeoffPerfomanceError.MaximumTailwind
          : TakeoffPerfomanceError.OutsideWindSettings,
      weight: TakeoffPerfomanceError.TooHeavy,
      distance: TakeoffPerfomanceError.InsufficientRunway,
      ok: TakeoffPerfomanceError.None,
    };
    const candidate = evaluation.candidate;
    const result: TakeoffPerformanceResult = {
      inputs,
      params: {
        adjustedTora: evaluation.available.tora,
        pressureAlt: evaluation.pressureAltitude,
        isaTemp: evaluation.isa,
        tRef: evaluation.thrustReference,
        tMax: Number.NaN,
        tFlexMax: Number.NaN,
        headwind: inputs.wind,
      },
      error: errorByStatus[evaluation.status],
      mtow: candidate?.limit ?? (evaluation.status === 'weight' ? this.structuralMtow : undefined),
    };
    if (evaluation.status !== 'ok' || !candidate) return result;

    const [v1, vR, v2] = candidate.speeds;
    return {
      ...result,
      inputs: { ...inputs, conf: candidate.flap, packs: candidate.packsOn },
      v1,
      vR,
      v2,
      flex: candidate.flex || undefined,
      asd: candidate.stop * feetToMetres,
      takeoffDistance: candidate.takeoff * feetToMetres,
      stopMargin: evaluation.available.asda - candidate.stop * feetToMetres,
      provisionalSurface: evaluation.provisionalSurface,
    };
  }
}

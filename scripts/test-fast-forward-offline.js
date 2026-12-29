// SPDX-License-Identifier: GPL-3.0
const fs = require('fs'),
  assert = require('assert/strict'),
  ts = require((process.argv[2] || process.cwd()) + '/node_modules/typescript/lib/typescript.js');
const src = fs.readFileSync(
  __dirname + '/../hdw-common/src/systems/instruments/src/EFB/Navigation/FastForwardPage.tsx',
  'utf8',
);
const code = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020 },
}).outputText;
let state = [],
  n = 0;
const react = {
  __esModule: true,
  useEffect() {},
  useRef() {
    return {};
  },
  useState(x) {
    let i = n++;
    if (!(i in state)) state[i] = x;
    return [state[i], (v) => (state[i] = v)];
  },
  default: { createElement: (type, p, ...c) => ({ type, p: p || {}, c: c.flat(Infinity) }) },
};
let out = {};
new Function('exports', 'require', code)(out, (k) => (k === 'react' ? react : { useEventBus: () => ({}) }));
function all(o) {
  return o && o.c ? [o, ...o.c.flatMap(all)] : [];
}
function render() {
  n = 0;
  return all(out.FastForwardPage());
}
for (const size of [0, 1, 6, 7, 10, 12, 13, 24, 25, 61]) {
  state = [
    {
      waypoints: Array.from({ length: size }, (_, index) => ({
        index,
        label: index === 9 ? '51N050W' : 'WPT' + index,
        ident: index === 9 ? 'LL04' : 'WPT' + index,
        savedSeconds: 11700,
        skippedNm: 1399,
        burnKg: 22000,
        remainingKg: 15000,
        touchdownSeconds: 4000,
      })),
    },
  ];
  let seen = [];
  do {
    let nodes = render(),
      rows = nodes.filter((x) => 'aria-pressed' in x.p);
    assert(rows.length <= 12);
    for (const row of rows) {
      assert.equal(row.c.length, 1);
      assert.equal(row.c[0].c.length, 3);
      assert.match(row.c[0].p.className, /grid-cols-3/);
      if (row.p.key === 9) assert.equal(row.c[0].c[0].c[0], '51N050W');
      seen.push(row.p.key);
      row.p.onClick();
      assert(render().some((x) => x.p.role === 'group'));
    }
    let next = nodes.find((x) => x.c[0] === 'Next');
    if (!next || next.p.disabled) break;
    next.p.onClick();
  } while (seen.length <= size);
  assert.deepEqual(
    seen,
    Array.from({ length: size }, (_, i) => i),
  );
}
console.log(
  'PASS: all rows reachable in order, single inner grid, preview on every selection, 10 route sizes including 61 fixes',
);
// Exercise effects using a deterministic clock and a synchronous avionics bus.
{
  const timers = new Map(),
    listeners = new Map(),
    refs = [],
    effects = [];
  let ri = 0,
    ei = 0,
    version = 5,
    requests = 0,
    executed,
    measuring = false;
  const clock = {
    setTimeout(fn, ms) {
      timers.set(ms, fn);
      return ms;
    },
    clearTimeout(ms) {
      timers.delete(ms);
    },
  };
  const bus = {
    getSubscriber: () => ({
      on: (key) => ({
        handle(fn) {
          listeners.set(key, fn);
          return {
            destroy() {
              listeners.delete(key);
            },
          };
        },
      }),
    }),
    getPublisher: () => ({
      pub(key, requestId) {
        if (key === 'a339x_fast_forward_execute') {
          executed = requestId;
          return;
        }
        assert.equal(key, 'a339x_fast_forward_preview_request');
        if (measuring) {
          listeners.get('a339x_fast_forward_preview')({
            requestId,
            planVersion: -1,
            waypoints: [],
            fuelSampleSeconds: 15,
          });
          return;
        }
        requests++;
        listeners.get('a339x_fast_forward_preview')({
          requestId,
          planVersion: version,
          waypoints: [
            {
              index: 9,
              ident: 'LL04',
              label: '51N050W',
              burnKg: 1000 + requests,
              remainingKg: 15000,
              skippedNm: 800,
              savedSeconds: 6000,
              touchdownSeconds: 4000,
            },
          ],
        });
      },
    }),
  };
  const hooks = {
    ...react,
    useRef() {
      return (refs[ri++] ??= {});
    },
    useState(x) {
      const i = n++;
      if (!(i in state)) state[i] = x;
      return [state[i], (v) => (state[i] = typeof v === 'function' ? v(state[i]) : v)];
    },
    useEffect(fn, deps) {
      const i = ei++,
        last = effects[i];
      if (!last || deps.some((dep, j) => dep !== last.deps[j])) {
        last?.cleanup?.();
        effects[i] = { deps, cleanup: fn() };
      }
    },
  };
  const ui = {};
  state = [];
  new Function('exports', 'require', 'window', code)(
    ui,
    (k) => (k === 'react' ? hooks : { useEventBus: () => bus }),
    clock,
  );
  const draw = () => {
    ri = ei = n = 0;
    return all(ui.FastForwardPage());
  };
  draw();
  draw()
    .find((x) => 'aria-pressed' in x.p)
    .p.onClick();
  draw();
  timers.get(15000)();
  draw();
  assert(draw().some((x) => x.p['aria-pressed'] === true));
  assert.equal(state[0].waypoints[0].burnKg, 1002);
  version++;
  timers.get(15000)();
  draw();
  assert(!draw().some((x) => x.p['aria-pressed'] === true));
  console.log('PASS: 15-second refresh, selection retention and route-change reset');
  const clickJump = () => {
    draw()
      .find((x) => 'aria-pressed' in x.p)
      .p.onClick();
    draw()
      .find((x) => x.type === 'button' && String(x.c[0]).startsWith('Fast Forward to'))
      .p.onClick();
    draw();
    return executed.requestId;
  };
  const first = clickJump();
  const progress = (requestId, progress) => listeners.get('a339x_fast_forward_progress')({ requestId, progress });
  const result = (requestId, completed, message) =>
    listeners.get('a339x_fast_forward_result')({ requestId, completed, message });
  progress(first, { stage: 'hold', elapsedSeconds: 12, stableSeconds: 5 });
  assert(draw().some((x) => x.c.join('') === 'Stable for 5 of 8 s'));
  progress(first, { stage: 'hold', elapsedSeconds: 13, stableSeconds: 0 });
  assert(draw().some((x) => x.c.join('') === 'Stable for 0 of 8 s'));
  assert(!timers.has(15000));
  measuring = true;
  result(first, true, 'Jump completed');
  draw();
  assert(draw().some((x) => x.c.join('').includes('15 s sampled')));
  assert(!draw().some((x) => 'aria-pressed' in x.p));
  measuring = false;
  timers.get(2000)();
  draw();
  assert(draw().some((x) => x.p['aria-pressed'] === false));
  assert(!timers.has(95000));
  const second = clickJump();
  assert.notEqual(first, second);
  result(first, true, 'Old result');
  assert(!draw().some((x) => 'aria-pressed' in x.p));
  result(second, false, 'Check fuel on board');
  assert(draw().some((x) => x.c[0] === 'Check fuel on board'));
  assert(!timers.has(2000) && !timers.has(15000));
  console.log(
    'PASS: live hold reset, fuel sampling, automatic route reload, second jump, stale result and warning retention',
  );
}
const mcdu = fs.readFileSync(
  __dirname + '/../hdw-a339x/src/systems/instruments/src/MCDU/legacy/FastForward.ts',
  'utf8',
);
const lib = {},
  vars = {
    'TOTAL WEIGHT': 200145,
    'PLANE ALTITUDE': 34120,
    'AIRSPEED MACH': 0.82,
    'L:A32NX_FMA_VERTICAL_MODE': 10,
    'INDICATED ALTITUDE': 34000,
    'FUEL TOTAL QUANTITY WEIGHT': 36225.11747,
    'L:A32NX_FMA_LATERAL_MODE': 20,
    'L:A32NX_AUTOPILOT_1_ACTIVE': 1,
    'L:A32NX_AUTOTHRUST_STATUS': 2,
    'L:A32NX_AUTOTHRUST_TLA:1': 25,
    'L:A32NX_AUTOTHRUST_TLA:2': 25,
  };
const prefix = 'L:A339X_FAST_FORWARD_',
  commands = [];
let simSeconds = 0;
let rate = 1;
const sim = {
  GetGlobalVarValue: () => rate,
  GetSimVarValue: (k) => {
    if (k === 'E:ABSOLUTE TIME') {
      simSeconds++;
      vars['VERTICAL SPEED'] = simSeconds === 4 ? -1500 : 0;
      vars['INDICATED ALTITUDE'] = selected + (simSeconds >= 5 && simSeconds <= 17 ? 89 : 0);
      return simSeconds;
    }
    return vars[k] ?? 0;
  },
  SetSimVarValue(k, v, x) {
    vars[k] = x;
    if (!k.endsWith('_REQUEST') || !x) return;
    if (k.endsWith('POSITION_REQUEST')) {
      assert(ff.transferringLeg);
      if (x === 3) {
        commands.push(x);
        selected = vars[prefix + 'LEVEL_FT'];
        setTimeout(() => {
          assert.equal(plan.activeLegIndex, 4);
          assert(!ff.transferringLeg);
          assert.equal(vars['FUEL TOTAL QUANTITY WEIGHT'], 36225.11747);
          vars['INDICATED ALTITUDE'] = selected;
        }, 3400);
        assert.equal(vars[prefix + 'ALTITUDE'], 38120);
      }
      vars['PLANE LATITUDE'] = vars[prefix + 'LATITUDE'];
      vars['PLANE LONGITUDE'] = vars[prefix + 'LONGITUDE'];
    }
    if (k.endsWith('FUEL_REQUEST') && x === 1) vars['FUEL TOTAL QUANTITY WEIGHT'] = vars[prefix + 'FUEL_TARGET_KG'];
    vars[k] = 2;
  },
};
class GeoPoint {
  constructor(lat, lon) {
    Object.assign(this, { lat, lon });
  }
  distance(other) {
    return Math.hypot(this.lat - other.lat, this.lon - other.lon) * 60;
  }
  bearingTo() {
    return 90;
  }
  offset(_, nm) {
    return new GeoPoint(this.lat, this.lon + nm / 60);
  }
}
const Arinc429Word = {
  fromSimVarValue(name) {
    const raw = vars[name] ?? 0,
      ssm = Math.floor(raw / 2 ** 32),
      value = new Float32Array(new Uint32Array([raw]).buffer)[0];
    return {
      bitValueOr: (bit, fallback) => (ssm === 3 ? Boolean(value & (1 << (bit - 1))) : fallback),
      isNoComputedData: () => ssm === 1,
    };
  },
};
const sdk = {
  Arinc429Word,
  GeoPoint,
  Predictions: {
    levelFlightStep: (_c, _h, d) =>
      d === 1
        ? { timeElapsed: 60, fuelBurned: 100 / 0.45359237 }
        : { timeElapsed: d * 7.3, fuelBurned: (d * 10) / 0.45359237 },
    verticalSpeedStep: () => ({ distanceTraveled: 50, timeElapsed: 425, fuelBurned: 500 / 0.45359237 }),
  },
  UnitType: {
    KILOGRAM: { convertTo: (x) => x / 0.45359237 },
    GA_RADIAN: { convertTo: (x) => x },
    NMILE: { convertTo: (x) => x },
    POUND: { convertTo: (x) => x * 0.45359237 },
  },
  FlightPlanIndex: { Active: 0 },
  FmgcFlightPhase: { Cruise: 3 },
  LegType: { TF: 1, HA: 2, HF: 3, HM: 4 },
};
let selected = 34000,
  level = 34000;
const coherent = {
  call(_, cmd, flag, value) {
    commands.push(cmd);
    if (cmd.endsWith('_SET')) selected = value;
    else {
      level = selected;
      vars['L:A32NX_FMA_VERTICAL_MODE'] = 22;
    }
  },
};
new Function(
  'exports',
  'require',
  'SimVar',
  'Simplane',
  'Coherent',
  ts.transpileModule(mcdu, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText,
)(
  lib,
  () => sdk,
  sim,
  { getAutoPilotDisplayedAltitudeLockValue: () => selected, getAutoPilotAirspeedManaged: () => true },
  coherent,
);
const legs = [
  [50, 0],
  [54, -20],
  [55, -30],
  [53, -40],
  [51, -50],
].map(([lat, long], i) => ({
  definition: { type: 1 },
  isDiscontinuity: false,
  terminationWaypoint: () => ({ ident: 'LL0' + i, location: { lat, long } }),
}));
const plan = {
  allLegs: legs,
  activeLegIndex: 1,
  destinationLegIndex: 5,
  sequence() {
    this.activeLegIndex++;
  },
  legElementAt: (i) => legs[i],
};
const profile = {
  distanceToPresentPosition: 0,
  winds: { getCruiseTailwind: () => 0 },
  checkpoints: [],
  isReadyToDisplay: true,
  cruiseSteps: [],
  waypointPredictions: new Map(
    legs.map((_, i) => [
      i,
      {
        distanceFromStart: i * 500,
        distanceFromAircraft: i * 500,
      },
    ]),
  ),
  interpolateEverythingFromStart: (d) => ({
    altitude: level,
    secondsFromPresent: d * 7.3,
    remainingFuelOnBoard: (14318.95524 + (1498 - d) * 10) / 0.45359237,
  }),
  getTimeToDestination: () => 20000,
};
plan.performanceData = { cruiseFlightLevel: { get: () => level / 100 } };
const fms = {
  getManagedCruiseSpeed: () => 300,
  getManagedCruiseSpeedMach: () => 0.82,
  getTropoPause: () => 36090,
  trySetCruiseFlCheckInput: (fl, index) => {
    assert.equal(index, 0);
    return Boolean((level = Number(fl) * 100));
  },
  flightPlanService: { active: plan, hasActive: true },
  flightPhaseManager: { phase: 3 },
  guidanceController: { vnavDriver: { mcduProfile: profile, invalidateFlightPlanProfile() {} } },
};
const ff = new lib.FastForward(fms, {
  getSubscriber: () => ({ on: () => ({ handle() {} }) }),
  getPublisher: () => ({}),
});
function sample(flow = 6000) {
  for (let t = 0; t <= 60; t += 5) {
    vars['E:SIMULATION TIME'] = t;
    vars['L:A32NX_FUEL_USED:1'] = vars['L:A32NX_FUEL_USED:2'] = (t * flow) / 7200;
    ff.sampleCruiseFuel();
  }
}
const request = () => {
  const { planVersion, targets } = ff.getTargets();
  return { planVersion, waypoint: targets.at(-1) };
};
(async () => {
  assert.equal(ff.getTargets().targets.length, 0);
  const tod = { reason: 'TopOfDescent', distanceFromStart: 2000 };
  profile.checkpoints.push(tod);
  assert.match(ff.getTargets().message, /stable cruise/);
  sample(5400);
  assert(Math.abs(ff.getTargets().targets[2].burnKg - 21906.16223 * 0.9) < 0.001);
  vars['E:SIMULATION TIME'] = 65;
  vars['L:A32NX_FUEL_USED:1'] = 0;
  ff.sampleCruiseFuel();
  assert.match(ff.getTargets().message, /stable cruise/);
  sample(6000);
  vars['E:SIMULATION TIME'] = 65;
  vars['L:A32NX_FUEL_USED:1'] = vars['L:A32NX_FUEL_USED:2'] = 58;
  ff.sampleCruiseFuel();
  assert.match(ff.getTargets().message, /stable cruise/);
  sample(8500);
  assert.match(ff.getTargets().message, /stable cruise/);
  sample();
  assert.equal(ff.getTargets().targets.length, 3);
  tod.distanceFromStart = 2100;
  assert.deepEqual(
    ff.getTargets().targets.map((x) => x.label),
    ['54N020W', '55N030W', '53N040W', '51N050W'],
  );
  // EDDF-CYYT. The LL02 top can sort ahead of the LL02 climb start,
  // raising the interpolated altitude at LL01 even though only MALOT was crossed.
  {
    const malot = { ...legs[0], terminationWaypoint: () => ({ ident: 'MALOT', location: { lat: 53, long: -15 } }) };
    const route = [legs[0], malot, ...legs.slice(1).map((leg) => ({ ...leg }))];
    const steps = [1, 3].map(
      (i, n) =>
        (route[i].cruiseStep = {
          waypointIndex: i,
          distanceFromStart: n ? 1272 : 730,
          toAltitude: n ? 34000 : 32000,
          distanceBeforeTermination: 0,
          isIgnored: false,
        }),
    );
    const distances = [0, 730, 922, 1272, 1643, 2030];
    const testPlan = { ...plan, allLegs: route, destinationLegIndex: route.length, legElementAt: (i) => route[i] };
    const testProfile = {
      ...profile,
      cruiseSteps: steps,
      waypointPredictions: new Map(distances.map((d, i) => [i, { distanceFromStart: d, distanceFromAircraft: d }])),
    };
    const probe = new lib.FastForward(
      {
        ...fms,
        flightPlanService: { active: testPlan, hasActive: true },
        guidanceController: { vnavDriver: { mcduProfile: testProfile } },
      },
      { getSubscriber: () => ({ on: () => ({ handle() {} }) }), getPublisher: () => ({}) },
    );
    level = vars['INDICATED ALTITUDE'] = 30000;
    probe.samples = ff.samples.map((s) => ({ ...s, altitude: level }));
    const preview = (top, override) => {
      const points = [
        [0, 30000, 'PresentPosition'],
        [730, 30000, 'StepClimb'],
        [780, 32000, 'TopOfStepClimb'],
        [1272, 32000, 'StepClimb'],
        [top, 34000, 'TopOfStepClimb'],
        [2100, 34000, 'TopOfDescent'],
      ];
      testProfile.checkpoints = points
        .sort((a, b) => a[0] - b[0])
        .map(([distanceFromStart, altitude, reason]) => ({ distanceFromStart, altitude, reason }));
      testProfile.interpolateEverythingFromStart = (d) => {
        const i = points.findIndex(([x]) => x >= d),
          [x, h] = points[i - 1],
          [y, k] = points[i];
        return {
          ...profile.interpolateEverythingFromStart(d),
          altitude: d === 920 && override !== undefined ? override : h + ((k - h) * (d - x)) / (y - x),
        };
      };
      return probe.getTargets().targets;
    };
    const light = preview(1565);
    assert.deepEqual(
      light.map((x) => x.ident),
      ['MALOT', 'LL01', 'LL02', 'LL03', 'LL04'],
    );
    assert.deepEqual(
      light.map((x) => x.crossed),
      [[], [32000], [32000], [32000, 34000], [32000, 34000]],
    );
    for (const top of [925, 1114]) {
      const targets = preview(top);
      assert.deepEqual(
        targets.map((x) => x.ident),
        light.map((x) => x.ident),
      );
      assert.deepEqual(targets[1], light[1]);
    }
    for (const altitude of [NaN, 17000, 35000]) assert(!preview(925, altitude).some((x) => x.ident === 'LL01'));
    assert(!preview(1565, 34000).some((x) => x.ident === 'LL01'));
    level = vars['INDICATED ALTITUDE'] = 34000;
    console.log('PASS: LL01 after MALOT with normal and reversed LL02 tops and altitude guards');
  }
  const stale = request(),
    ll03 = ff.getTargets().targets[2];
  const before = JSON.stringify(vars);
  for (const [object, key, value, reason] of [
    [fms.flightPhaseManager, 'phase', 2, /cruise only/],
    [fms.flightPhaseManager, 'phase', 4, /cruise only/],
    [vars, 'SIM ON GROUND', 1, /airborne/],
    [vars, 'IS SLEW ACTIVE', 1, /slew/],
    [vars, 'L:A32NX_FMA_LATERAL_MODE', 10, /managed NAV/],
    [vars, 'L:A32NX_REFUEL_STARTED_BY_USR', 1, /refueling/],
    [vars, 'VERTICAL SPEED', 300, /level cruise/],
    [vars, 'INDICATED ALTITUDE', 32000, /level cruise/],
    [fms.flightPlanService, 'hasTemporary', true, /active flight plan/],
  ]) {
    const saved = object[key];
    object[key] = value;
    assert.equal(ff.getTargets().targets.length, 0);
    assert.match(await ff.execute(stale), reason);
    if (saved === undefined) delete object[key];
    else object[key] = saved;
  }
  for (rate of [0.5, 2, 4, 8]) {
    assert.equal(ff.getTargets().targets.length, 0);
    assert.match(await ff.execute(stale), /sim rate/);
  }
  rate = 1;
  assert.equal(JSON.stringify(vars), before);
  console.log(
    'PASS: rejected stale activation in climb, descent, heading, ground, slew, refuel, off-level, temporary plan and non-1x states without writes',
  );
  assert(Math.abs(ll03.burnKg - 21906.16223) < 0.001);
  sample(5400);
  assert.match(await ff.execute({ ...stale, waypoint: ll03 }), /fuel estimate changed/);
  const revised = ff.getTargets().targets[2];
  assert.match(
    (
      await ff.execute({
        ...stale,
        waypoint: { ...revised, burnKg: revised.burnKg + 60, remainingKg: revised.remainingKg - 60 },
      })
    ).message,
    /complete/,
  );
  assert(Math.abs(vars['FUEL TOTAL QUANTITY WEIGHT'] - (36225.11747 - 21906.16223 * 0.9)) < 0.01);
  assert.deepEqual(commands, []);
  sample();
  plan.activeLegIndex = 1;
  vars['FUEL TOTAL QUANTITY WEIGHT'] = 36225.11747;
  vars['PLANE LATITUDE'] = 0;
  for (const i of [1, 2]) {
    legs[i].cruiseStep = {
      distanceFromStart: i * 500,
      waypointIndex: i,
      toAltitude: 34000 + i * 2000,
      distanceBeforeTermination: 0,
      isIgnored: false,
    };
    profile.checkpoints.push({
      reason: 'TopOfStepClimb',
      distanceFromStart: i * 500 + 50,
      altitude: 34000 + i * 2000,
      remainingFuelOnBoard:
        profile.interpolateEverythingFromStart(i * 500 + 50).remainingFuelOnBoard - 500 / 0.45359237,
    });
    profile.cruiseSteps.push(legs[i].cruiseStep);
  }
  const flat = profile.interpolateEverythingFromStart;
  profile.interpolateEverythingFromStart = (d) => ({
    ...flat(d),
    altitude: d > 1050 ? 38000 : d > 550 ? 36000 : 34000,
    secondsFromPresent: flat(d).secondsFromPresent + 120,
    remainingFuelOnBoard: flat(d).remainingFuelOnBoard - 500 / 0.45359237,
  });
  assert.match(await ff.execute(stale), /step|changed/i);
  assert.deepEqual(
    ff.getTargets().targets.map((x) => x.crossed),
    [[], [36000], [36000, 38000], [36000, 38000]],
  );
  profile.checkpoints[2].distanceFromStart = 1500;
  assert(ff.getTargets().targets.some((x) => x.index === 3)); // Ignore an inconsistent VNAV top.
  sdk.Predictions.verticalSpeedStep = () => ({ distanceTraveled: 510, timeElapsed: 3700, fuelBurned: 7000 });
  assert(!ff.getTargets().targets.some((x) => x.index === 3)); // Actual private climb overlaps the next step.
  sdk.Predictions.verticalSpeedStep = () => ({ distanceTraveled: 50, timeElapsed: 425, fuelBurned: 500 / 0.45359237 });
  profile.checkpoints[2].distanceFromStart = 1050;
  // EDDF-CYYT showed sloping prediction altitudes on level cruise segments.
  const levelPrediction = profile.interpolateEverythingFromStart;
  profile.interpolateEverythingFromStart = (d) => ({
    ...levelPrediction(d),
    altitude: d < 500 ? 35400 : d < 1000 ? 35200 : 37200,
  });
  profile.checkpoints.push({ reason: 'StepClimb', distanceFromStart: 500, altitude: 34000 });
  profile.checkpoints.push({ reason: 'StepClimb', distanceFromStart: 1000, altitude: 36000 });
  profile.interpolateEverythingFromStart = (d) => ({
    ...levelPrediction(d),
    altitude: d > 550 && d < 1000 ? 37000 : levelPrediction(d).altitude,
  });
  assert.equal(ff.getTargets().targets.find((x) => x.index === 2).stepAltitude, 36000);
  assert.deepEqual(
    ff.getTargets().targets.map((x) => x.label),
    ['54N020W', '55N030W', '53N040W', '51N050W'],
  );
  profile.interpolateEverythingFromStart = (d) => ({ ...levelPrediction(d), altitude: 17000 });
  assert.equal(ff.getTargets().targets.length, 0);
  profile.interpolateEverythingFromStart = levelPrediction;
  vars['L:A32NX_AUTOTHRUST_STATUS'] = 1;
  assert.match(await ff.execute(request()), /A\/THR/);
  vars['L:A32NX_AUTOTHRUST_STATUS'] = 2;
  // Recorded ALT CRZ on both FMGCs. Zero alone is also an unknown vertical mode.
  vars['L:A32NX_FMA_VERTICAL_MODE'] = 0;
  assert.match(await ff.execute(request()), /ALT CRZ/);
  for (const i of [1, 2]) {
    vars['L:A32NX_FMGC_' + i + '_DISCRETE_WORD_1'] = 14160166912;
    vars['L:A32NX_FMGC_' + i + '_FM_ALTITUDE_CONSTRAINT'] = 4294967296;
    if (i === 1) assert.match(await ff.execute(request()), /ALT CRZ/);
  }
  vars['L:A32NX_FMA_VERTICAL_MODE'] = 22;
  assert.match(await ff.execute(request()), /ALT CRZ/);
  vars['L:A32NX_FMA_VERTICAL_MODE'] = 0;
  sample(5400);
  const corrected = request().waypoint;
  assert(Math.abs(corrected.burnKg - (1000 + 0.9 * 18980)) < 0.001);
  assert(Math.abs(corrected.remainingKg + corrected.burnKg - 36225.11747) < 0.001);
  assert.equal(corrected.savedSeconds, 1898 * 7.3 + 850);
  console.log('PASS: measured cruise correction, engine counter reset, outlier, two unscaled climb burns and time');
  sample();
  const direct = request();
  assert.equal(direct.waypoint.label, '51N050W');
  assert(Math.abs(direct.waypoint.remainingKg - 16245.11747) < 0.001);
  assert.equal(direct.waypoint.savedSeconds, 1898 * 7.3 + 850);
  const updates = [];
  assert.match((await ff.execute(direct, (p) => updates.push(p))).message, /complete .*FL380/);
  assert.deepEqual(
    updates.slice(0, 2).map((p) => p.stage),
    ['moving', 'fuel'],
  );
  const holds = updates.filter((p) => p.stage === 'hold').map((p) => p.stableSeconds);
  assert(holds.some((v, i) => v === 0 && holds[i - 1] > 0));
  assert.equal(holds.at(-1), 8);
  assert(simSeconds >= 26, 'a late descent and a sustained 89 ft offset must reset the verification window');
  assert.equal(level, 38000);
  assert.equal(plan.activeLegIndex, 4);
  assert.deepEqual(commands, [3]);
  assert(Math.abs(vars['FUEL TOTAL QUANTITY WEIGHT'] - 16245.11747) < 0.001);
  console.log(
    'PASS: mocked LL03 debit, LL04, route change, A/THR guard, mid-climb exclusion, one move FL340 to FL380 over two steps using private step estimates',
  );
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

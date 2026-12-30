// SPDX-License-Identifier: GPL-3.0
/* eslint-env es6 */
// Standalone offline checks with Node 24. Load the production TS without the simulator SDK.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const read = (file) => readFileSync(new URL('../systems/' + file, import.meta.url), 'utf8');
const messages = 'fmgc/src/components/fms-messages/';
const selector = read(messages + 'ExtendSpeedBrake.ts');
const manager = read(messages + 'FmsMessages.ts');
const publisher = read('instruments/src/PFD/shared/PFDSimvarPublisher.tsx');
const fma = read('instruments/src/PFD/FMA.tsx');
const flag = 'L:A32NX_PFD_MSG_EXTEND_SPD_BRK';
assert.ok(!publisher.includes('L:A32NX_TCAS_STATE'), 'Keep TCAS on the upstream event bus');
assert.match(fma, /text = 'EXTEND SPD BRK';\s+className = 'FontMediumSmaller White Fill';/);
assert.ok(manager.includes('new ExtendSpeedBrake()'));
assert.ok(publisher.includes("extendSpeedBrake = '" + flag + "'"));
assert.ok(publisher.includes("['extendSpeedBrake', { name: PFDVars.extendSpeedBrake, type: SimVarValueType.Bool }]"));
assert.ok(fma.includes("sub.on('extendSpeedBrake').handle(this.extendSpeedBrake.set.bind(this.extendSpeedBrake))"));

const params = { fcuVerticalMode: 23, presentPosition: { alt: 13000 } };
let idle = true;
let brakes = 0;
let deviation = 950;
let intercept = 110;
let crossing;
const writes = [];
const events = [];
const vars = {
  'L:A32NX_SPOILERS_HANDLE_POSITION': () => brakes,
  'L:A32NX_PFD_UPPER_SPEED_MARGIN': () => 300,
};
const context = {
  AltitudeDescriptor: new Proxy({}, { get: (_, key) => key }),
  VerticalMode: { DES: 23 },
  ProfilePhase: { Descent: 2 },
  VerticalCheckpointReason: { InterceptDescentProfileManaged: 'managed', CrossingDescentSpeedLimit: 'limit' },
  Arinc429Word: {
    fromSimVarValue(name) {
      assert.equal(name, 'L:A32NX_FCU_ATS_FMA_DISCRETE_WORD');
      return { bitValueOr: (bit, fallback) => (bit === 16 ? idle : fallback) };
    },
  },
  SimVar: {
    GetSimVarValue: (key) => vars[key](),
    SetSimVarValue(key, unit, value) {
      assert.equal(key, flag);
      writes.push(value);
    },
  },
  FMMessageUpdate: { NO_ACTION: 0, SEND: 1, RECALL: 2 },
  FMMessageTriggers: { SEND_TO_MCDU: 'send', RECALL_FROM_MCDU_WITH_ID: 'recall' },
};
const load = (code) => runInNewContext(stripTypeScriptTypes(code), context);
const cue = load(selector.replace(/^import .*$/gm, '').replace('export class', 'class') + '\nnew ExtendSpeedBrake()');
const waypoint = {
  distanceFromAircraft: 10,
  distanceFromStart: 110,
  secondsFromPresent: 110,
  profilePhase: 2,
  altitudeConstraint: { altitudeDescriptor: 'AtAlt1' },
  isAltitudeConstraintMet: false,
  altError: 9390,
};
const mcduProfile = {
  isReadyToDisplay: true,
  waypointPredictions: new Map([[2, waypoint]]),
  findVerticalCheckpoint: (reason) => reason === 'limit' && crossing,
};
const ndProfile = {
  isReadyToDisplay: true,
  distanceToPresentPosition: 100,
  findVerticalCheckpoint: (reason) =>
    reason === 'managed' && intercept ? { distanceFromStart: intercept } : undefined,
};
const air = { currentAirspeed: 280 };
cue.init(null, {
  activeLegIndex: 2,
  atmosphericConditions: air,
  verticalProfileComputationParametersObserver: { get: () => params },
  vnavDriver: { mcduProfile, ndProfile, getLinearDeviation: () => deviation },
});
const methods = manager.slice(manager.indexOf('  update(deltaTime:'), manager.indexOf('  send(messageClass:'));
const bus = load(
  'class Bus { ' +
    methods +
    manager.slice(manager.indexOf('  recallId('), manager.indexOf('\n}', manager.indexOf('  recallId('))) +
    '\n}\nnew Bus()',
);
bus.messageSelectors = [cue];
bus.listener = { triggerToAllSubscribers: (event, payload) => events.push([event, payload.text ?? payload]) };
let checks = 0;
function check(name, expected) {
  const prior = writes.at(-1);
  const count = writes.length;
  events.length = 0;
  bus.update(100);
  bus.update(100);
  assert.equal(writes.at(-1), expected, name);
  assert.equal(writes.length, count + Number(prior !== expected), name);
  assert.deepEqual(events, prior === expected ? [] : [[expected ? 'send' : 'recall', 'EXTEND SPD BRK']], name);
  checks++;
}
params.fcuVerticalMode = 13;
check('TESOX OP DES', false);
params.fcuVerticalMode = 23;
idle = false;
check('DES with thrust', false);
idle = true;
brakes = 0.1;
check('already deployed', false);
brakes = 0;
intercept = 109;
check('intercept before crossing', false);
intercept = 110;
deviation = -100;
check('intercept from below', false);
deviation = 100;
check('intercept at crossing', true);
deviation = 950;
assert.equal(cue.message.clearable, true);
events.length = 0;
bus.recallId(cue.message.id);
assert.deepEqual(events, [['recall', 'EXTEND SPD BRK']]);
check('CLR keeps PFD and suppresses repeat', true);
brakes = 1;
check('extension clears', false);
brakes = 0;
intercept = 112;
check('late intercept rearms', true);
params.fcuVerticalMode = 13;
check('OP DES clears', false);
params.fcuVerticalMode = 23;
waypoint.altitudeConstraint.altitudeDescriptor = 'AtOrAboveAlt1';
check('floor only', false);
intercept = undefined;
waypoint.altitudeConstraint.altitudeDescriptor = 'AtAlt1';
waypoint.secondsFromPresent = 160;
check('distant prediction alone', false);
waypoint.secondsFromPresent = 110;
check('near predicted high miss', true);
idle = false;
check('thrust restored', false);
idle = true;
ndProfile.isReadyToDisplay = false;
check('ND profile invalid', false);
ndProfile.isReadyToDisplay = true;
waypoint.altError = -500;
check('low miss', false);
air.currentAirspeed = 306;
check('high and fast without intercept', true);
deviation = 0;
check('speed alone', false);
waypoint.speedConstraint = { speed: 250 };
waypoint.isSpeedConstraintMet = false;
waypoint.secondsFromPresent = 180;
check('distant speed constraint', false);
waypoint.secondsFromPresent = 90;
air.currentAirspeed = 245;
check('already below speed constraint', false);
air.currentAirspeed = 280;
check('speed miss', true);
mcduProfile.isReadyToDisplay = false;
check('invalid profile', false);
mcduProfile.isReadyToDisplay = true;
waypoint.isSpeedConstraintMet = true;
check('predicted compliance', false);
params.descentSpeedLimit = { speed: 250, underAltitude: 10000 };
crossing = { speed: 257, secondsFromPresent: 80 };
check('limit crossing', true);
crossing.speed = 250;
check('limit recovered', false);
params.presentPosition.alt = 9900;
check('below limit altitude and fast', true);
air.currentAirspeed = 250;
check('slow enough', false);

const bc3 = load(fma.slice(fma.indexOf('const getBC3Message ='), fma.indexOf('class BC3Cell')) + '\ngetBC3Message');
const normal = { bitValue: (bit) => bit === 11, isFailureWarning: () => false };
function display(td, drag, excessive = false, tcas = false) {
  return bc3(excessive, { bitValueOr: (bit) => tcas && bit === 24 }, false, normal, 6, td, drag, true)[0];
}
assert.equal(display(true, true), 'T/D REACHED');
assert.equal(display(false, true), 'EXTEND SPD BRK');
assert.equal(display(false, false), 'CHECK SPEED MODE');
assert.equal(display(false, true, true), null);
assert.equal(display(false, true, false, true), 'TCAS RA INHIBITED');
normal.bitValue = () => false;
assert.equal(display(false, true), 'MAN PITCH TRIM ONLY');
console.log(checks + ' selector/queue scenarios and 6 FMA priority checks passed');

// Exercise the actual Type II queue with both orders of arrival and independent recalls.
const queueCode = read('instruments/src/MCDU/legacy/A32NX_MessageQueue.ts')
  .replace(/^import .*$/gm, '')
  .replace('export class', 'class');
const Queue = runInNewContext(stripTypeScriptTypes(queueCode, { mode: 'transform' }) + '\nA32NX_MessageQueue');
const advisory = 'EXTEND SPD BRK';
const limitText = 'SPD LIM EXCEEDED';
const entry = (text, isAmber = false) => ({ text, isAmber, isResolved: () => false, onClear() {} });
const scratchpad = {
  setMessage(message) {
    this.visible = message.text;
  },
  removeMessage(text) {
    if (text === this.visible) this.visible = undefined;
  },
};
for (const amberFirst of [true, false]) {
  const queue = new Queue({ fmgcScratchpad: scratchpad });
  const amber = entry(limitText, true);
  const white = entry(advisory);
  for (const msg of amberFirst ? [amber, white] : [white, amber]) queue.addMessage(msg);
  queue.addMessage(entry(advisory));
  assert.equal(scratchpad.visible, limitText);
  queue.removeMessage(limitText);
  assert.equal(scratchpad.visible, advisory);
  queue.removeMessage(advisory);
  assert.equal(scratchpad.visible, undefined);
  queue.addMessage(amber);
  queue.addMessage(white);
  queue.removeMessage(advisory);
  assert.equal(scratchpad.visible, limitText);
  queue.removeMessage(limitText);
  assert.equal(scratchpad.visible, undefined);
}
const pendingQueue = new Queue({ fmgcScratchpad: scratchpad });
for (let i = 0; i < 5; i++) pendingQueue.addMessage(entry('amber ' + i, true));
pendingQueue.addMessage(entry(advisory));
for (let i = 4; i >= 0; i--) {
  assert.equal(scratchpad.visible, 'amber ' + i);
  pendingQueue.removeMessage('amber ' + i);
}
assert.equal(scratchpad.visible, undefined);
const old = entry(limitText, true);
pendingQueue.addMessage(old);
pendingQueue.addMessage(entry(advisory));
old.isResolved = () => true;
pendingQueue.updateDisplayedMessage();
assert.equal(scratchpad.visible, advisory);
console.log('Type II overlap, duplicates, recall, clearance, capacity and resolution passed');

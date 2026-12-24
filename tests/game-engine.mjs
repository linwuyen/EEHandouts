/* 職涯遊戲階段 0：可逐拍推進的 Buck 引擎。
 * 與現有的一次算完引擎（workbench/assets/engineering-sandbox-core.js，不可修改）逐拍比對，
 * 並確認結果可重現、新 Duty 晚一拍生效、壞掉的 Duty 不會讓模型壞掉。 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as engine from '../game/engine/buck-stepper.js';
import {FIRST_SHIFT, runScenario, piecewise} from '../game/engine/scenario.js';

const legacy = createRequire(import.meta.url)('../workbench/assets/engineering-sandbox-core.js');
const {createState, step} = engine;
const TOLERANCE_V = 0.1;
const PLANT = {inductanceUh: 500, capacitanceUf: 220, dcrOhm: 0.2};
const legacyPlant = extra => Object.assign({controlPeriodUs: 10, inductanceUh: 500, capacitanceUf: 220, inductorDcrOhm: 0.2}, extra);
const loadAt = (profile, k) => profile.reduce((ohm, p) => p.cycle <= k ? p.ohm : ohm, profile[0].ohm);

/* 手動 Duty：現有引擎在第 k 拍算出的 Duty 於第 k+1 拍生效，所以第 0 拍是 0。 */
function compareManual(label, {vin, duty, loadProfile, cycles, tripCurrent = 18}) {
  const old = legacy.simulateSystem(legacyPlant({controlMode: 'manual', manualDuty: duty, vin, loadProfile, cycles, tripCurrent}));
  let state = createState(Object.assign({tripCurrentA: tripCurrent}, PLANT)), worstV = 0, worstI = 0, zeroCurrent = 0, tripCycle = -1;
  for (let k = 0; k < cycles; k++) {
    const out = step(state, {vin, loadOhm: loadAt(loadProfile, k), duty: k === 0 ? 0 : duty});
    state = out.state;
    worstV = Math.max(worstV, Math.abs(out.record.vOut - old.trace[k].vOut));
    worstI = Math.max(worstI, Math.abs(out.record.iL - old.trace[k].iL));
    if (out.record.iL === 0 && k > 100) zeroCurrent++;
    if (out.record.trippedThisCycle) tripCycle = k;
  }
  assert.ok(worstV <= TOLERANCE_V, label + ': worst voltage gap ' + worstV);
  assert.ok(worstI <= 0.05, label + ': worst current gap ' + worstI);
  return {old, state, worstV, zeroCurrent, tripCycle};
}

const startup = compareManual('startup', {vin: 48, duty: 0.5, loadProfile: [{cycle: 0, ohm: 12}], cycles: 4000});
assert.ok(Math.abs(startup.state.vOut - 23.6) < 0.2, 'startup settles near 23.6 V');

const loadStep = compareManual('load step', {vin: 48, duty: 0.5, loadProfile: [{cycle: 0, ohm: 12}, {cycle: 4000, ohm: 6}], cycles: 8000});
assert.ok(Math.abs(loadStep.state.vOut - 23.23) < 0.1, 'load step settles near 23.2 V');

const lightLoad = compareManual('light load', {vin: 48, duty: 0.3, loadProfile: [{cycle: 0, ohm: 2000}], cycles: 6000});
assert.ok(lightLoad.zeroCurrent > 1000, 'light load reaches zero inductor current: ' + lightLoad.zeroCurrent);

const trip = compareManual('overcurrent trip', {vin: 80, duty: 0.9, loadProfile: [{cycle: 0, ohm: 1}], cycles: 1500});
assert.equal(trip.old.summary.tripSeen, true, 'the existing engine trips in this case');
assert.ok(trip.tripCycle > 0 && trip.state.tripped, 'the stepper trips too');
assert.equal(trip.tripCycle, trip.old.trace.findIndex(x => x.state === 'FAULT'), 'both trip in the same cycle');

/* 閉迴路：用現有引擎的雙迴路 PI（含 12 位元 ADC）驅動兩邊，確認取樣與 Duty 時序一致。 */
{
  const cfg = legacyPlant({vin: 48, cycles: 6000, commandProfile: [{cycle: 0, vref: 24}], loadProfile: [{cycle: 0, ohm: 12}, {cycle: 3000, ohm: 6}]});
  const old = legacy.simulateSystem(cfg), c = old.config;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pi = (integ, err, kp, ki, hi) => {
    const proposed = integ + ki * err * 1e-5, unsat = kp * err + proposed;
    const next = (unsat > hi && err > 0) || (unsat < 0 && err < 0) ? integ : proposed;
    return {integ: clamp(next, 0, hi), out: clamp(kp * err + next, 0, hi)};
  };
  let state = createState(Object.assign({adcBits: 12, voltageFullScale: c.voltageFullScale, currentFullScale: c.currentFullScale}, PLANT));
  let duty = 0, vInt = 0, iInt = 0, worst = 0;
  for (let k = 0; k < cfg.cycles; k++) {
    const out = step(state, {vin: 48, loadOhm: k < 3000 ? 12 : 6, duty});
    state = out.state;
    const outer = pi(vInt, 24 - out.record.measuredV, c.kpV, c.kiV, c.currentLimit); vInt = outer.integ;
    const inner = pi(iInt, outer.out - out.record.measuredI, c.kpI, c.kiI, c.dutyMax); iInt = inner.integ;
    duty = inner.out;
    worst = Math.max(worst, Math.abs(out.record.vOut - old.trace[k].vOut));
  }
  assert.ok(worst <= TOLERANCE_V, 'closed loop: worst voltage gap ' + worst);
  assert.ok(Math.abs(state.vOut - 24) < 1, 'closed loop is pulling toward 24 V: ' + state.vOut);
}

/* 可重現：相同輸入得到完全相同的紀錄；step 不修改傳入的狀態。 */
{
  const run = () => runScenario(FIRST_SHIFT, engine, (t, m) => 0.3 + 0.01 * (t - m));
  assert.deepEqual(run().records, run().records, 'two runs are identical');
  const s0 = createState(PLANT), frozen = JSON.stringify(s0);
  const a = step(s0, {vin: 48, loadOhm: 12, duty: 0.5}), b = step(s0, {vin: 48, loadOhm: 12, duty: 0.5});
  assert.equal(JSON.stringify(s0), frozen, 'step leaves its input state untouched');
  assert.deepEqual(a, b, 'the same state and inputs give the same result');
  assert.throws(() => { s0.vOut = 1; }, TypeError, 'state is frozen');
}

/* 新 Duty 晚一拍生效：取樣在拍中，用它算出的 Duty 只能交給下一拍。 */
{
  let state = createState(PLANT);
  const first = step(state, {vin: 48, loadOhm: 12, duty: 0});
  assert.equal(first.record.vOut, 0); assert.equal(first.record.iL, 0);
  const second = step(first.state, {vin: 48, loadOhm: 12, duty: 0.5});
  assert.ok(second.record.iL > 0.2, 'duty acts in the cycle it is passed to');
  assert.equal(second.record.k, 1); assert.equal(second.record.tUs, 10);
  assert.ok(second.record.sampleI > 0 && second.record.sampleI <= second.record.peakI, 'the sample is taken inside the cycle');
}

/* 壞掉的 Duty：NaN 當成 0，超出範圍就限制，都要標示。 */
{
  const s = createState(PLANT);
  const nan = step(s, {vin: 48, loadOhm: 12, duty: NaN}).record;
  assert.deepEqual([nan.duty, nan.dutyInvalid, nan.dutyLimited, nan.iL], [0, true, true, 0]);
  const high = step(s, {vin: 48, loadOhm: 12, duty: 7}).record;
  assert.deepEqual([high.duty, high.dutyInvalid, high.dutyLimited], [0.95, false, true]);
  const low = step(s, {vin: 48, loadOhm: 12, duty: -1}).record;
  assert.deepEqual([low.duty, low.dutyLimited], [0, true]);
  assert.equal(step(s, {vin: 48, loadOhm: 12, duty: 0.5}).record.dutyLimited, false);
  assert.throws(() => step(s, {vin: 48, loadOhm: 0, duty: 0.5}), RangeError);
  assert.throws(() => step(s, {vin: NaN, loadOhm: 12, duty: 0.5}), RangeError);
  assert.throws(() => createState({inductanceUh: 0}), RangeError);
}

/* 跳脫會鎖住：之後不管給什麼 Duty，開關都不再導通。 */
{
  let state = createState(PLANT), k = 0;
  while (!state.tripped && k < 5000) { state = step(state, {vin: 80, loadOhm: 1, duty: 0.9}).state; k++; }
  assert.ok(state.tripped, 'trips');
  for (let n = 0; n < 5000; n++) state = step(state, {vin: 80, loadOhm: 1, duty: 0.9}).state;
  assert.ok(state.vOut < 0.01 && state.iL === 0, 'stays off after the trip');
}

/* 規格第 6.3 節的情境與數字。 */
{
  assert.equal(piecewise([[60, 48], [100, 60]], 80), 54);
  assert.deepEqual(FIRST_SHIFT.inputsAt(0), {vin: 48, loadOhm: 12, targetV: 0});
  assert.deepEqual(FIRST_SHIFT.inputsAt(130), {vin: 60, loadOhm: 6, targetV: 24});
  assert.deepEqual(FIRST_SHIFT.inputsAt(240), {vin: 36, loadOhm: 6, targetV: 24});
  const pi = (kp, ki) => { let integ = 0; return (t, m) => { const e = t - m; integ = Math.max(0, Math.min(0.9, integ + ki * e * 1e-5)); return Math.max(0, Math.min(0.9, kp * e + integ)); }; };
  const range = r => [Number(r.minV.toFixed(1)), Number(r.maxV.toFixed(1))];
  const fixed = runScenario(FIRST_SHIFT, engine, () => 0.5);
  assert.deepEqual(range(fixed), [15.8, 30.5]); assert.equal(fixed.pass, false);
  const integralOnly = runScenario(FIRST_SHIFT, engine, pi(0, 4));
  assert.deepEqual(range(integralOnly), [21.4, 25.9]); assert.equal(integralOnly.pass, false);
  const slow = runScenario(FIRST_SHIFT, engine, pi(0.02, 8));
  assert.deepEqual(range(slow), [22.0, 25.6]); assert.equal(slow.pass, true);
  const reference = runScenario(FIRST_SHIFT, engine, pi(0.05, 20));
  assert.deepEqual(range(reference), [22.3, 25.4]); assert.equal(reference.pass, true);
  assert.equal(reference.records.length, 26000);
  // psu.h 告訴玩家 Duty 上限是 0.9；情境要用同一個上限，超過就限制並標示。
  const over = runScenario(FIRST_SHIFT, engine, () => 0.93).records;
  assert.deepEqual([over[1].duty, over[1].dutyLimited], [0.9, true]);
  // 感測增益 0.9：韌體讀到 24.0 V，實際輸出是 26.7 V。
  const skewed = runScenario(Object.assign({}, FIRST_SHIFT, {inputsAt: () => ({vin: 48, loadOhm: 12, targetV: 24})}), engine, pi(0, 4), {sensorGain: 0.9});
  const last = skewed.records.at(-1);
  assert.ok(Math.abs(last.measuredV - 24) < 0.05 && Math.abs(last.vOut - 26.67) < 0.05, 'gain 0.9: firmware ' + last.measuredV + ', real ' + last.vOut);
}

console.log('PASS game engine:', JSON.stringify({startupGapV: +startup.worstV.toFixed(4), loadStepGapV: +loadStep.worstV.toFixed(4), lightLoadGapV: +lightLoad.worstV.toFixed(4), tripGapV: +trip.worstV.toFixed(4), tripCycle: trip.tripCycle}));

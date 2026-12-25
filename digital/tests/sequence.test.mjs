// 「系統行為：順序、狀態與故障」章的模型測試（node:test）。
// 每個模型函式都和手算值核對；每一題計算題的答案都和這裡手寫的數字比對；每個互動圖解都通過 sweepLab。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../sequence/model.js';
import { LABS, FEATURED } from '../sequence/labs.js';
import { exercises } from '../sequence/exercises.js';
import { sweepLab } from '../shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('power-up: RC precharge time, step times and budgets', () => {
  // 100 Ω × 1000 µF = 100 ms；ln 10 = 2.302585
  near(m.prechargeMs(100, 1000, 0.9), 230.2585, 1e-3);
  near(m.prechargeVolts(100, 1000, 300), 325 * (1 - 0.0497871), 1e-3); // 308.82 V
  near(m.prechargeVolts(300, 1000, 300), 205.44, 0.01);                // 325 × (1 − e^−1)
  const r = m.powerUp({ rOhm: 100, slope: 0.5, holdMs: 20 });
  assert.deepEqual(r.steps.map((s) => s.key), ['precharge', 'relay', 'bus', 'enable']);
  near(r.steps[0].ms, 250.2585, 1e-3); near(r.steps[2].ms, 130); near(r.totalMs, 415.2585, 1e-3);
  assert.equal(r.failed, null); assert.equal(r.ready, true);
  near(r.deltaV, 26.61, 0.01); near(r.inrushA, 26.61, 0.01);
  near(m.sum([250, 15, 130, 20]), 415);
  near(m.sum(Object.values(m.POWERUP.timeoutMs)), 1050);
});
test('power-up: timeouts, a fixed wait and an open precharge resistor', () => {
  // 300 Ω：到 90% 要 690.8 ms，超過 600 ms 逾時
  const slow = m.powerUp({ rOhm: 300, slope: 0.5, holdMs: 20 });
  assert.deepEqual([slow.failed, slow.totalMs, slow.deltaV, slow.inrushA], ['precharge', 600, null, null]);
  // 固定等 300 ms：只充到 205 V，差 120 V，1 Ω 線路約 120 A
  const fixed = m.powerUp({ rOhm: 300, slope: 0.5, holdMs: 20, mode: 'fixed' });
  near(fixed.deltaV, 119.56, 0.01); near(fixed.inrushA, 119.56, 0.01); assert.equal(fixed.failed, null);
  const open = m.powerUp({ rOhm: 100, slope: 0.5, holdMs: 20, precharge: 'open' });
  assert.deepEqual([open.failed, open.totalMs], ['precharge', 600]);
  near(m.powerUp({ rOhm: 100, slope: 0.5, holdMs: 20, mode: 'fixed', precharge: 'open' }).deltaV, 325);
  // 斜率 0.1 V/ms：55 V 要 550 ms，超過 300 ms
  const bus = m.powerUp({ rOhm: 100, slope: 0.1, holdMs: 20 });
  assert.equal(bus.failed, 'bus'); near(bus.totalMs, 250.2585 + 15 + 300, 1e-3);
  for (const res of [r0(), slow, fixed, open, bus]) for (const [x, y] of res.points) assert.ok(Number.isFinite(x) && y >= 0 && y <= 400);
  function r0() { return m.powerUp({ rOhm: 100, slope: 0.5, holdMs: 20 }); }
});
test('range change: the transaction either completes or returns to a known state', () => {
  const ok = m.rangeChange({ setV: 30, slope: 2 });
  assert.deepEqual([ok.totalMs, ok.relay, ok.cal, ok.output, ok.actualV, ok.upAtMs], [69, 'high', 'high', 'on', 30, 54]);
  near(m.mismatchVolts(30, 0.01, 0.02), 15); near(m.mismatchVolts(30, 0.02, 0.01), 60);
  // 退回安全狀態：電流不歸零 15 + 100；繼電器沒回報 15 + 8 + 60 + 30；係數錯 15 + 8 + 30 + 1 + 30
  const safe = (failAt) => m.rangeChange({ setV: 30, slope: 2, failAt, policy: 'safe' });
  assert.deepEqual(['zero', 'relay', 'cal'].map((k) => safe(k).totalMs), [115, 113, 84]);
  for (const k of ['zero', 'relay', 'cal']) assert.deepEqual([safe(k).relay, safe(k).cal, safe(k).output, safe(k).actualV, safe(k).consistent], ['low', 'low', 'off', 0, true]);
  const ignore = (failAt) => m.rangeChange({ setV: 30, slope: 2, failAt, policy: 'ignore' });
  assert.deepEqual([ignore('zero').hazard, ignore('relay').actualV, ignore('cal').actualV], ['arc', 15, 60]);
  assert.equal(ignore('relay').consistent, false);
  const stay = m.rangeChange({ setV: 30, slope: 2, failAt: 'cal', policy: 'stay' });
  assert.deepEqual([stay.totalMs, stay.output, stay.relay, stay.cal], [null, 'stuck', 'high', 'low']);
});
test('command rules: every state answers every command, range is checked last', () => {
  const at = (state, cmd, value = 30) => m.commandRule({ state, cmd, value });
  for (const state of Object.keys(m.STATES)) for (const cmd of Object.keys(m.COMMANDS)) {
    const r = at(state, cmd);
    assert.ok(['accept', 'queue', 'reject'].includes(r.result) && m.REASONS[r.code] && m.STATES[r.next], state + ' ' + cmd);
    assert.equal(r.result === 'reject', r.code !== 0);
    if (cmd === 'off') assert.equal(r.result, 'accept', 'off is always accepted');
  }
  assert.equal(m.ruleCells(7, 5), 35);
  assert.deepEqual([at('starting', 'setv').result, at('starting', 'on').code, at('starting', 'clear').code], ['queue', 3, 1]);
  assert.deepEqual([at('ranging', 'setv').code, at('clearing', 'clear').code, at('stopping', 'setv').result], [3, 3, 'accept']);
  assert.deepEqual([at('latched', 'setv', 100).code, at('standby', 'setv', 100).code, at('starting', 'setv', 100).code], [4, 2, 2]);
  assert.deepEqual([at('standby', 'on').next, at('running', 'range').next, at('latched', 'clear').next, at('ranging', 'off').next], ['starting', 'ranging', 'clearing', 'stopping']);
  assert.deepEqual(m.queuedCommand({ receivedMs: 120, validMs: 500, doneMs: 415 }), { waitMs: 295, leftMs: 205, expired: false });
  assert.equal(m.queuedCommand({ receivedMs: 120, validMs: 500, doneMs: 700 }).expired, true);
});
test('heartbeat: timeout, detection window, tolerated losses and generations', () => {
  assert.deepEqual(m.heartbeat({ periodMs: 10, misses: 3, marginMs: 2, jitterMs: 1 }), { timeoutMs: 32, worstMs: 33, bestMs: 22, tolerated: 2 });
  assert.deepEqual([1, 2, 3, 5].map((n) => m.heartbeat({ periodMs: 10, misses: n, marginMs: 2, jitterMs: 1 }).worstMs), [13, 23, 33, 53]);
  assert.equal(m.heartbeat({ periodMs: 10, misses: 3, marginMs: 2, jitterMs: 4 }).tolerated, 1); // 餘裕小於晚到量
  assert.equal(m.heartbeat({ periodMs: 10, misses: 1, marginMs: 0, jitterMs: 4 }).tolerated, -1); // 沒掉也誤判
  assert.deepEqual([m.maxMisses(50, 10, 2), m.maxMisses(50, 8, 3)], [4, 5]);
  const link = { generation: 7, lastSeq: 5231 };
  assert.deepEqual([[7, 5232], [7, 5230], [8, 0], [6, 9999]].map(([generation, sequence]) => m.acceptMessage({ generation, sequence }, link)),
    ['accept', 'stale', 'new-generation', 'old-generation']);
});
test('AC qualification: counters, zero-cross measures and hold-up', () => {
  near(m.freqFromTicks(20000), 50); near(m.freqFromTicks(21277), 47, 0.001); near(m.freqFromTicks(15873), 63, 0.001);
  near(m.offsetDuty(0), 0.5); near(m.offsetDuty(0.1), 0.53188, 1e-5); // 1/2 + asin(0.1)/π
  assert.equal(m.halfCycleOk({ vrms: 230, hz: 50, duty: 0.5 }), true);
  assert.deepEqual([{ vrms: 170, hz: 50, duty: 0.5 }, { vrms: 230, hz: 65, duty: 0.5 }, { vrms: 230, hz: 50, duty: 0.575 }].map(m.halfCycleOk), [false, false, false]);
  // 連續 10 次合格才進入；兩次不合格離開；交替時狀態不變
  const good = Array(10).fill(true);
  assert.deepEqual(m.qualifyTrace(good).map(Number), [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(m.qualifyTrace([false, true, false, false], { start: true }), [true, true, true, false]);
  assert.ok(m.qualifyTrace(Array.from({ length: 40 }, (_, k) => k % 2 === 0), { start: true }).every(Boolean));
  assert.ok(m.qualifyTrace(Array.from({ length: 40 }, (_, k) => k % 2 === 0)).every((s) => !s));
  near(m.busEnergy(1000), 28.8); near(m.holdupMs(1000, 800), 36); near(m.holdupMs(800, 800), 28.8); near(m.holdupMs(1000, 400), 72);
  near(m.busAfterMs(1000, 800, 36), 320, 1e-6); near(m.busAfterMs(1000, 800, 16), Math.sqrt(160000 - 25600), 1e-9); // 366.6 V
});
test('AC dropout: which comes first', () => {
  const at = (dropMs, mm, powerW = 800, capUf = 1000) => m.acQualify({ dropMs, m: mm, powerW, capUf });
  const d = at(16, 2);
  near(d.holdMs, 36); assert.deepEqual([d.worstMs, d.rideMs, d.outcome], [30, 0, 'maybe']); near(d.marginMs, 6);
  assert.deepEqual([at(0, 2).outcome, at(50, 2).outcome, at(32, 2).outcome], ['ride', 'declared', 'declared']);
  assert.deepEqual([at(8, 3).rideMs, at(8, 3).outcome, at(20, 3).outcome, at(50, 3).outcome], [10, 'ride', 'maybe', 'uv']); // M = 3：最慢 40 ms，超過 36 ms
  assert.deepEqual([at(50, 4).outcome, at(50, 3, 600).outcome], ['uv', 'declared']); // 600 W 時撐 48 ms
  // 剛好 (M − 2) 個半週的瞬斷最多碰到 M − 1 次結算：M = 3 時 10 ms 一定不被宣告，12 ms 就不保證
  assert.deepEqual([at(10, 3).outcome, at(12, 3).outcome, at(20, 4).outcome, at(2, 2).outcome], ['ride', 'maybe', 'ride', 'maybe']);
  near(at(100, 2).endV, 320, 1e-6);
});
test('fault pipeline: debounce delay, false alarms, first fault and report order', () => {
  const d = m.debounce({ n: 5, periodMs: 1, pFalse: 0.01 });
  near(d.worstMs, 5); near(d.bestMs, 4); near(d.falsePerHour, 3.6e-4, 1e-12); near(d.hoursBetween, 2777.78, 0.01);
  near(m.debounce({ n: 3, periodMs: 1, pFalse: 0.01 }).falsePerHour, 3.6, 1e-9);
  near(m.debounce({ n: 1, periodMs: 1, pFalse: 0.01 }).falsePerHour, 36000, 1e-6);
  near(m.debounce({ n: 7, periodMs: 1, pFalse: 0.01 }).hoursBetween / 8760, 3171, 1);
  const latched = [{ name: 'link', seq: 4 }, { name: 'out-uv', seq: 3 }, { name: 'bus-uv', seq: 2 }, { name: 'ac', seq: 1 }];
  assert.equal(m.firstFault(latched).name, 'ac'); assert.equal(m.firstFault([]), null);
  assert.deepEqual(m.reportOrder(latched), ['ac', 'bus-uv', 'out-uv', 'link']);
  assert.equal(latched[0].name, 'link', 'reportOrder leaves its input alone');
  assert.deepEqual([m.reportAtMs(1, 50), m.reportAtMs(4, 50)], [50, 200]);
});
test('FMEA: RPN, the action rule and re-scoring', () => {
  assert.deepEqual([m.rpn(7, 3, 4), m.rpn(9, 2, 6), m.rpn(8, 3, 8), m.rpn(6, 4, 7), m.rpn(5, 5, 2)], [84, 108, 192, 168, 50]);
  assert.deepEqual([m.rpn(8, 3, 3), m.rpn(6, 2, 2), m.rpn(10, 1, 2), m.rpn(2, 5, 2)], [72, 24, 20, 20]);
  assert.deepEqual([{ s: 7, o: 3, d: 4 }, { s: 9, o: 2, d: 6 }, { s: 10, o: 1, d: 2 }, { s: 5, o: 5, d: 4 }].map(m.needsAction), [false, true, true, true]);
  const a = m.fmeaAfter({ s: 9, o: 2, d: 6, action: 'detect' });
  assert.deepEqual([a.before, a.rpn, a.stillNeeded, a.severe], [108, 36, true, true]); near(a.dropPct, 66.6667, 1e-3);
  const b = m.fmeaAfter({ s: 6, o: 4, d: 7, action: 'both' });
  assert.deepEqual([b.after, b.rpn, b.stillNeeded], [{ s: 6, o: 2, d: 2 }, 24, false]);
  assert.deepEqual(m.fmeaAfter({ s: 8, o: 3, d: 8, action: 'prevent' }).after, { s: 8, o: 2, d: 8 });
  assert.equal(m.fmeaAfter({ s: 4, o: 1, d: 1, action: 'both' }).rpn, 4);
});

// 每一題計算題的手算答案（不呼叫模型）。
test('exercise answers match hand calculation', () => {
  const all = Object.values(exercises).flat();
  const answers = Object.fromEntries(all.filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'dseq-powerup-tau': 345.39,          // 150 ms × 2.302585
    'dseq-powerup-budget': 250,          // 1200 − 950
    'dseq-range-time': 63,               // 12 + 8 + 30 + 1 + 12
    'dseq-range-mismatch': 50,           // 25 × 20 ÷ 10
    'dseq-transition-left': 70,          // 400 − (530 − 200)
    'dseq-transition-cells': 48,         // 6 × 8
    'dseq-heartbeat-timeout': 21.5,      // 4 × 5 + 1.5
    'dseq-heartbeat-nmax': 5,            // 5 × 8 + 3 + 1 = 44 ≤ 50 < 52
    'dseq-ac-qualify-hold': 52.5,        // ½ × 0.0015 × 70000 ÷ 1000 W
    'dseq-ac-qualify-freq': 62.5,        // 1 ÷ 16 ms
    'dseq-fault-pipeline-delay': 4,      // 8 × 0.5
    'dseq-fault-pipeline-false': 14.4,   // 1 800 000 × 0.000008
    'dseq-fmea-rpn': 160,                // 8 × 4 × 5
    'dseq-fmea-drop': 70,                // (160 − 48) ÷ 160
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 0.01);
  assert.equal(new Set(all.map((e) => e.id)).size, all.length, 'exercise ids are unique');
  for (const [lesson, list] of Object.entries(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'), lesson + ' has a number and a choice exercise');
    for (const e of list) {
      assert.ok(e.id.startsWith(lesson + '-'), e.id + ' starts with its lesson id');
      if (e.type === 'choice') assert.equal(e.options.filter((o) => o.correct).length, 1, e.id);
    }
  }
});
test('labs stay sound across their whole control range', () => {
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs and exercises list the same lessons in the same order');
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
});
test('labs: default settings show the numbers used in the lesson text', () => {
  const pick = (id, values = {}) => {
    const lab = LABS[id], v = {};
    for (const [key, , , , , value] of lab.knobs || []) v[key] = value;
    for (const [key, , items] of lab.choices || []) v[key] = items[0][0];
    return lab.compute({ ...v, ...values });
  };
  const text = (r) => r.readouts.map((p) => p[1]).join(' | ');
  assert.match(text(pick('dseq-powerup')), /第 250 ms.*27 V.*花 130 ms.*第 415 ms 就緒/);
  assert.match(text(pick('dseq-range')), /高壓檔.*69\.0 ms/);
  assert.match(text(pick('dseq-range', { failAt: 'relay', policy: 'ignore' })), /低壓檔 \| 高壓檔.*實際 15\.0 V，畫面顯示 30\.0 V/);
  assert.match(text(pick('dseq-transition', { state: 'latched', cmd: 'setv', value: 100 })), /拒絕 \| 4 被保護鎖住/);
  assert.match(text(pick('dseq-heartbeat')), /32\.0 ms \| 33\.0 ms \| 22\.0 ms \| 2 筆/);
  assert.match(text(pick('dseq-ac-qualify')), /36\.0 ms \| 30 ms \| 沒有保證/);
  assert.match(text(pick('dseq-fault-pipeline', { n: 5 })), /5\.0 ms \| 4\.0 ms \| 3\.6 × 10 的 −4 次方 次 \| 116 天/);
  assert.match(text(pick('dseq-fmea', { action: 'detect' })), /= 108 \| 9 × 2 × 2 = 36 \| 66\.7%/);
  assert.equal(pick('dseq-powerup', { rOhm: 300, mode: 'fixed' }).status[0], 'bad');
  // 固定等 300 ms：130 Ω 充到 292.7 V（過 292.5 V 的門檻），150 Ω 只到 281 V（沒過）
  assert.deepEqual([130, 150].map((rOhm) => pick('dseq-powerup', { rOhm, mode: 'fixed' }).status[0]), ['idle', 'bad']);
  assert.match(pick('dseq-ac-qualify', { m: 3, dropMs: 10 }).status[1], /一定不會被宣告/);
  assert.match(pick('dseq-transition', { state: 'latched', cmd: 'off' }).status[1], /本來就關著/);
  assert.equal(pick('dseq-ac-qualify', { m: 4, dropMs: 50 }).status[0], 'bad');
});

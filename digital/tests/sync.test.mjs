// 並聯、同步與輸出波形章：模型以手算值核對；每一題計算題的答案和這裡手寫的數字比對；
// 每個互動圖解都通過 sweepLab（整個參數範圍沒有壞掉的數字）。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../sync/model.js';
import { LABS, FEATURED } from '../sync/labs.js';
import { exercises } from '../sync/exercises.js';
import { sweepLab, defaults } from '../shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('droop sharing: hand-computed currents, circulating current and negative resistance', () => {
  const s = m.droopShare({ v1: 48, v2: 48.2, rd1: 0.02, rd2: 0.02, load: 20 });
  near(s.i1, 5); near(s.i2, 15); near(s.v, 47.9); near(s.circulating, 0);
  near(m.droopShare({ v1: 48, v2: 48.2, rd1: 0.02, rd2: 0.02, load: 0 }).circulating, 5);
  const light = m.droopShare({ v1: 48, v2: 48.2, rd1: 0.02, rd2: 0.02, load: 4 });
  near(light.i1, -3); near(light.i2, 7); near(light.circulating, 3);
  // 只有線阻 2 mΩ：電流差 100 A，無載環流 50 A
  const stiff = m.droopShare({ v1: 48, v2: 48.2, rd1: 0.002, rd2: 0.002, load: 0 });
  near(stiff.circulating, 50, 1e-6);
  near(m.cplIncrementalOhm({ v: 48, p: 960 }), -2.4);
  near(m.cplIncrementalOhm({ v: 48, p: 1920 }), -1.2);
});

test('closing: vector difference, phase window, dwell time and lead angle', () => {
  const at = (thetaDeg, v2 = 230) => m.closeInrush({ v1: 230, v2, thetaDeg, zLoop: 1 });
  near(at(10).dv, 40.09, 0.01); near(at(2).dv, 8.03, 0.01); near(at(60).dv, 230, 1e-6); near(at(180).dv, 460, 1e-6);
  near(at(0, 232).amps, 2); near(at(2, 232).amps, 8.31, 0.01);
  near(m.closeInrush({ v1: 230, v2: 230, thetaDeg: 10, zLoop: 2 }).amps, 20.05, 0.01);
  near(m.phaseWindowDeg({ v: 230, zLoop: 1, limitA: 10 }), 2.49, 0.005);
  near(m.phaseWindowDeg({ v: 230, zLoop: 1, limitA: 1000 }), 180);
  // 大小差 8 V：sin²(θ/2) = (10² − 8²) / (4 × 230 × 238)，θ = 1.469°；大小差 12 V 已經超過 10 V，沒有窗
  near(m.phaseWindowDeg({ v: 230, v2: 238, zLoop: 1, limitA: 10 }), 1.469, 0.005);
  near(at(1.469, 238).amps, 10, 0.01);
  near(m.phaseWindowDeg({ v: 230, v2: 242, zLoop: 1, limitA: 10 }), 0);
  near(m.windowTimeS({ thetaDeg: 2, dfHz: 0.1 }), 0.1111, 1e-4);
  near(m.windowTimeS({ thetaDeg: 2, dfHz: 1 }), 0.0111, 1e-4);
  near(m.leadAngleDeg({ dfHz: 0.1, relayMs: 15 }), 0.54);
});

test('phase-locked loop: gains, first step, slew limit and holdover drift', () => {
  const g = m.pllGains({ fnHz: 2, zeta: 0.707 });
  near(g.kp, 17.77, 0.01); near(g.ki, 157.9, 0.05); near(g.settleS, 0.45, 0.005);
  near(m.pllGains({ fnHz: 0.5 }).kp, 4.44, 0.01); near(m.pllGains({ fnHz: 5 }).kp, 44.4, 0.05);
  const free = m.pllStep({ fnHz: 2, jumpDeg: 30 });
  // 第一拍：Kp × e + Ki × e × T = 1.4807 + 0.2632
  near(free.firstStepHz, 1.7439, 1e-3); near(free.peakDevHz, 1.7439, 1e-3);
  assert.equal(free.settled, true); assert.ok(free.settleS < 1);
  const slow = m.pllStep({ fnHz: 2, jumpDeg: 30, slewHzPerS: 1 });
  near(slow.firstStepHz, 0.02); // 1 Hz/s × 20 ms
  assert.ok(slow.peakDevHz < free.peakDevHz && slow.settled && slow.settleS > free.settleS);
  for (let k = 1; k < slow.points.length; k++) assert.ok(Math.abs(slow.points[k].devHz - slow.points[k - 1].devHz) <= 0.02 + 1e-12);
  assert.equal(m.pllStep({ fnHz: 5, jumpDeg: 90, slewHzPerS: 0.2, seconds: 6 }).settled, false);
  near(m.holdoverDriftDeg({ dfHz: 0.002, seconds: 60 }), 43.2);
});

test('start and stop phase: flux offset, wait time and accumulator word', () => {
  near(m.fluxAtClose({ alphaDeg: 0 }).peak, 2); near(m.fluxAtClose({ alphaDeg: 60 }).peak, 1.5); near(m.fluxAtClose({ alphaDeg: 90 }).peak, 1);
  near(m.fluxAtClose({ alphaDeg: 180 }).offset, -1); near(m.fluxAtClose({ alphaDeg: 180 }).peak, 2);
  near(m.fluxAtClose({ alphaDeg: 0, remanence: 0.5 }).peak, 2.5); near(m.fluxAtClose({ alphaDeg: 120, remanence: 0.5 }).peak, 1);
  // 波形的最大值就是峰值；投入瞬間等於剩磁
  let top = 0;
  for (let t = 0; t <= 720; t += 1) top = Math.max(top, Math.abs(m.fluxWave({ alphaDeg: 60, thetaDeg: t })));
  near(top, 1.5, 1e-9); near(m.fluxWave({ alphaDeg: 37, remanence: 0.3, thetaDeg: 0 }), 0.3);
  near(m.stopWaitMs({ nowDeg: 100, stopDeg: 90, fHz: 50 }), 19.4444, 1e-4);
  near(m.stopWaitMs({ nowDeg: 80, stopDeg: 90, fHz: 50 }), 0.5556, 1e-4);
  near(m.stopWaitMs({ nowDeg: 90, stopDeg: 90, fHz: 50 }), 0);
  assert.equal(m.phaseWord(90), 1073741824); assert.equal(m.phaseWord(270), 3221225472); assert.equal(m.phaseWord(360), 0);
  near(m.phaseStepDeg({ fHz: 50, tsUs: 50 }), 0.9); near(m.phaseStepDeg({ fHz: 400, tsUs: 50 }), 7.2);
});

test('multi-unit trigger and cross-board delay: time turned into phase', () => {
  const s = m.triggerSkew({ tsUs: 50, propUs: 0.5, units: 3, fHz: 50 });
  near(s.dtUs, 51); near(s.phaseDeg, 0.918);
  near(m.triggerSkew({ tsUs: 50, propUs: 0.5, units: 3, fHz: 400 }).phaseDeg, 7.344);
  near(m.triggerSkew({ tsUs: 50, propUs: 0.5, units: 3, fHz: 1000 }).phaseDeg, 18.36);
  near(m.closeInrush({ v1: 230, v2: 230, thetaDeg: 0.918, zLoop: 1 }).dv, 3.69, 0.01);
  near(m.loopDelayUs({ waitUs: 25, linkUs: 20, calcUs: 50, pwmUs: 25 }), 120);
  near(m.phaseLossDeg({ fcHz: 1000, delayUs: 120 }), 43.2); near(m.phaseLossDeg({ fcHz: 1000, delayUs: 45 }), 16.2);
  near(m.phaseLossDeg({ fcHz: 1000, delayUs: 145 }), 52.2);
  near(m.maxCrossoverHz({ budgetDeg: 30, delayUs: 120 }), 694.44, 0.01);
  near(m.maxCrossoverHz({ budgetDeg: 30, delayUs: 75 }), 1111.11, 0.01);
  near(m.maxCrossoverHz({ budgetDeg: 30, delayUs: 145 }), 574.71, 0.01);
});

test('arbitrary waveform: crest factor, dc content and what the peak limit allows', () => {
  const stats = (kind, n, duty) => m.tableStats(m.waveTable(kind, n, duty));
  near(stats('sine', 1024).cf, 1.41421, 1e-5); near(stats('sine', 1024).dc, 0, 1e-12);
  near(stats('square', 1024).cf, 1); near(stats('triangle', 1024).cf, 1.7320, 1e-3);
  near(stats('pulse', 1024, 0.25).cf, 2); near(stats('pulse', 1800, 1 / 9).cf, 3, 1e-9);
  const half = stats('halfwave', 3600);
  near(half.dc, 0.3183, 1e-4); near(half.rms, 0.5, 1e-9); near(half.cf, 2, 1e-9);
  near(half.rmsAc, 0.3856, 1e-4); near(half.peakAc, 0.6817, 1e-4); near(half.cfAc, 1.768, 1e-3);
  assert.deepEqual([m.tableStats([0, 0, 0, 0]).cf, m.tableStats([0, 0, 0, 0]).cfAc], [0, 0]);
  near(m.peakNeeded({ rms: 230, cf: 3 }), 690); near(m.peakNeeded({ rms: 230, cf: Math.SQRT2 }), 325.27, 0.01);
  near(m.maxRmsFor({ peakLimit: 425, cf: 3 }), 141.67, 0.01); near(m.maxRmsFor({ peakLimit: 425, cf: Math.SQRT2 }), 300.52, 0.01);
  near(m.maxRmsFor({ peakLimit: 425, cf: Math.sqrt(3) }), 245.37, 0.01);
});

test('sequence compiler: fixed-format table, and the first failing step with its reason', () => {
  const steps = [{ v: 230, f: 50, rampMs: 200, dwellMs: 1000 }, { v: 161, f: 50, rampMs: 20, dwellMs: 500 }, { v: 230, f: 60, rampMs: 100, dwellMs: 2000 }];
  const r = m.compileSequence(steps);
  assert.equal(r.ok, true); assert.equal(r.totalMs, 3820);
  assert.deepEqual(r.table.map((t) => [t.from, t.target, t.rampTicks, t.dwellTicks]), [[0, 230, 200, 1000], [230, 161, 20, 500], [161, 230, 100, 2000]]);
  near(r.table[0].perTick, 1.15); near(r.table[1].perTick, -3.45); near(r.table[2].perTick, 0.69);
  const fail = (patch, k = 1) => { const c = m.compileSequence(steps.map((s, i) => (i === k ? { ...s, ...patch } : s))); return [c.ok, c.step, c.reason]; };
  assert.deepEqual(fail({ rampMs: 10 }), [false, 2, 'slew']);       // 69 V / 10 ms = 6900 V/s
  assert.deepEqual(fail({ rampMs: 0 }), [false, 2, 'slew']);        // 跳變
  assert.deepEqual(fail({ rampMs: 14 })[0], true);                  // 4929 V/s
  assert.deepEqual(fail({ rampMs: 13 }), [false, 2, 'slew']);       // 5308 V/s
  assert.deepEqual(fail({ v: 350 }), [false, 2, 'voltage']);
  assert.deepEqual(fail({ f: 10 }), [false, 2, 'frequency']);
  assert.deepEqual(fail({ v: 230, rampMs: 0, dwellMs: 0 }), [false, 2, 'time']);
  assert.deepEqual(fail({ dwellMs: 700000 }), [false, 2, 'total']);
  // 改了第 2 步，第 3 步才變成不合法：0 V 升回 230 V 只給 40 ms 是 5750 V/s
  const chained = m.compileSequence([steps[0], { v: 0, f: 50, rampMs: 100, dwellMs: 500 }, { v: 230, f: 60, rampMs: 40, dwellMs: 2000 }]);
  assert.deepEqual([chained.ok, chained.step, chained.reason], [false, 3, 'slew']);
  assert.deepEqual([m.compileSequence([]).ok, m.compileSequence([]).reason], [false, 'count']);
  assert.equal(m.minRampTicks({ spanV: 69 }), 14); assert.equal(m.minRampTicks({ spanV: 230 }), 46);
});

test('integer low-pass: dead zone from below, exact from above, fixed by keeping fraction bits', () => {
  const run = (o) => m.iirRun({ n: 40 * 2 ** o.k, scaled: false, ...o });
  assert.equal(run({ x: 1000, y0: 0, k: 6 }).y, 937);
  assert.equal(run({ x: 1000, y0: 0, k: 6 }).error, 63);
  assert.equal(run({ x: 1000, y0: 4095, k: 6 }).y, 1000);
  assert.equal(run({ x: 1000, y0: 0, k: 12 }).y, 0);                 // 整個誤差都在死區內，一步都不動
  assert.equal(run({ x: 1000, y0: 0, k: 6, scaled: true }).y, 1000);
  assert.equal(run({ x: 1000, y0: 4095, k: 6, scaled: true }).y, 1000);
  assert.equal(run({ x: 1000, y0: 0, k: 12, scaled: true }).y, 1000);
  // 課文的小表：k = 2、輸入 10
  const trace = (scaled) => m.iirRun({ x: 10, y0: 0, k: 2, n: 11, scaled, every: 1 }).points.map((p) => p[1]);
  assert.deepEqual(trace(false), [0, 2, 4, 5, 6, 7, 7, 7, 7, 7, 7, 7]);
  assert.deepEqual(trace(true), [0, 2, 4, 6, 7, 7, 8, 9, 9, 9, 9, 10]);
  for (let k = 1; k <= 10; k++) assert.equal(run({ x: 3000, y0: 0, k }).error, m.iirDeadCounts(k));
  assert.equal(m.iirDeadCounts(14), 16383);
  near(m.iirTauMs({ k: 6, tsUs: 50 }), 3.2); near(m.iirTauMs({ k: 14, tsUs: 50 }), 819.2);
  near(m.iirCutoffHz({ k: 6, tsUs: 50 }), 49.74, 0.01); near(m.iirCutoffHz({ k: 14, tsUs: 50 }), 0.194, 0.001);
  near(m.iirCutoffHz({ k: 4, tsUs: 50 }), 198.9, 0.1); near(m.iirCutoffHz({ k: 10, tsUs: 50 }), 3.108, 0.001);
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'dsync-droop-share': 15, 'dsync-droop-circ': 5, 'dsync-droop-cpl': -2.4,
    'dsync-close-inrush': 40.0916, 'dsync-close-window': 111.1111,
    'dsync-pll-kick': 1.4807, 'dsync-pll-holdover': 43.2,
    'dsync-phase-flux': 1.5, 'dsync-phase-wait': 19.4444,
    'dsync-multi-phase': 7.344, 'dsync-multi-budget': 6.9444,
    'dsync-two-board-loss': 43.2, 'dsync-two-board-fc': 694.4444,
    'dsync-arb-peak': 690, 'dsync-arb-max': 170, 'dsync-arb-dc': 0.3856,
    'dsync-sequence-delta': 1.15, 'dsync-sequence-minramp': 14, 'dsync-sequence-total': 3820,
    'dsync-ext-analog-dead': 63, 'dsync-ext-analog-tau': 819.2,
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 1e-3);
});

test('exercises: every lesson has a number and a choice question, ids are unique', () => {
  const all = Object.values(exercises).flat();
  assert.equal(new Set(all.map((e) => e.id)).size, all.length);
  for (const [lesson, list] of Object.entries(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'), lesson);
    for (const e of list) assert.ok(e.id.startsWith(lesson + '-'), e.id);
  }
  assert.deepEqual(Object.keys(exercises), Object.keys(LABS), 'labs and exercises list the lessons in the same order');
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
});

test('labs: default readouts agree with the worked examples in the lesson text', () => {
  const first = (id, patch = {}) => { const lab = LABS[id]; return lab.compute({ ...defaults(lab), ...patch }); };
  const read = (r) => Object.fromEntries(r.readouts);
  assert.equal(read(first('dsync-droop'))['第二台電流'], '15.0 A');
  assert.equal(read(first('dsync-close'))['衝擊電流'], '40.1 A');
  assert.equal(read(first('dsync-close', { theta: 2 }))['窗內停留時間'], '138.4 ms');
  // 大小差 8 V 時窗縮到 ±1.47°：2° 已經在窗外，狀態與讀值要一致
  assert.equal(read(first('dsync-close', { theta: 2, dv: 8 }))['允許的相位窗'], '±1.47°');
  assert.equal(first('dsync-close', { theta: 2, dv: 8 }).status[0], 'bad');
  assert.equal(first('dsync-close', { theta: 1, dv: 8 }).status[0], 'ok');
  assert.equal(first('dsync-close', { theta: 0, dv: 2, z: 0.2 }).status[0], 'bad');
  assert.equal(read(first('dsync-phase'))['磁通峰值'], '2.00 倍');
  assert.equal(first('dsync-phase', { alpha: 90 }).status[0], 'ok');
  assert.equal(read(first('dsync-multi'))['相位誤差'], '0.92°');
  assert.equal(first('dsync-multi', { trig: 'bus' }).status[0], 'bad');
  assert.equal(read(first('dsync-two-board'))['剩下的相位裕度'], '31.8°');
  assert.equal(read(first('dsync-two-board'))['留 45° 時的頻寬上限'], '694 Hz');
  assert.equal(first('dsync-arb', { cf: 3 }).status[0], 'bad');
  assert.equal(read(first('dsync-sequence', { ramp: 10 }))['編譯結果'], '第 2 步失敗');
  assert.equal(read(first('dsync-ext-analog'))['最後停在'], '937 計數');
  assert.equal(first('dsync-ext-analog', { method: 'scaled' }).status[0], 'ok');
  assert.equal(first('dsync-pll', { limit: 'off' }).status[0], 'idle');
});

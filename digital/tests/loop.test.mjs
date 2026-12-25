// 多迴路、限制與保護時序章：模型以手算值核對；每一題計算題的答案和手寫的數字比對；
// 每個互動圖解掃過整個參數範圍（sweepLab）。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../loop/model.js';
import { LABS, FEATURED } from '../loop/labs.js';
import { exercises } from '../loop/exercises.js';
import { sweepLab, defaults } from '../shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('min-select: who controls at each load, and the two boundaries', () => {
  const at = (r) => m.minSelect({ vset: 200, iset: 10, pset: 1000, r });
  assert.deepEqual([at(100).mode, at(50).mode, at(20).mode, at(5).mode], ['cv', 'cv', 'cp', 'cc']);
  near(at(50).v, 200); near(at(50).cp, Math.sqrt(50000)); near(at(50).cc, 500);
  near(at(20).v, 141.4213562, 1e-6); near(at(20).i, 7.0710678, 1e-6); near(at(20).p, 1000, 1e-9);
  near(at(5).v, 50); near(at(5).i, 10); near(at(5).p, 500);
  // 交界：40 Ω 時定電壓與定功率相等，10 Ω 時定功率與定電流相等
  near(at(40).cv, at(40).cp); near(at(10).cp, at(10).cc); near(at(10).v, 100);
});

test('integral loop: stable for 0 < g < 2, and only 0 < g < 1 with one extra sample of delay', () => {
  near(m.integralPole(0.25, 0), 0.75); near(m.integralPole(1, 0), 0); near(m.integralPole(1.5, 0), 0.5); near(m.integralPole(2, 0), 1);
  near(m.integralPole(0.25, 1), 0.5); near(m.integralPole(0.5, 1), Math.SQRT1_2); near(m.integralPole(1, 1), 1); near(m.integralPole(1.5, 1), Math.sqrt(1.5));
  // 特徵方程的結論用時域模擬再確認一次（不靠同一條式子）
  const settles = (g, delay) => { const y = m.integralRun({ g, delay, n: 400 }); return Math.abs(y.at(-1) - 1) < 1e-3 && Math.abs(y.at(-2) - 1) < 1e-3; };
  const blowsUp = (g, delay) => Math.max(...m.integralRun({ g, delay, n: 400 }).map(Math.abs)) > 1e3;
  for (const g of [0.1, 0.5, 1, 1.5, 1.9]) assert.ok(settles(g, 0), 'no delay settles at g = ' + g);
  assert.ok(blowsUp(2.1, 0));
  for (const g of [0.1, 0.25, 0.5, 0.9]) assert.ok(settles(g, 1), 'one delay settles at g = ' + g);
  for (const g of [1.1, 1.5]) assert.ok(blowsUp(g, 1), 'one delay diverges at g = ' + g);
  // 手算前幾拍：g = 0.25、無延遲 → 0, 0.25, 0.4375；g = 0.5、多一拍 → 0, 0, 0.5, 1, 1.25
  const a = m.integralRun({ g: 0.25, delay: 0, n: 3 }); near(a[1], 0.25); near(a[2], 0.4375);
  const b = m.integralRun({ g: 0.5, delay: 1, n: 5 }); assert.deepEqual(b, [0, 0, 0.5, 1, 1.25]);
});

test('tracking: where an unselected integrator rests, and how fast it takes over', () => {
  near(m.trackingRest({ ki: 0.5, kt: 0.25, err: 9.5 }), 19);
  const slow = m.takeover({ start: 220, cv: 48, r: 4, iset: 10, ki: 0.5 });
  assert.equal(slow.steps, 173); near(slow.peak, 12);
  const fast = m.takeover({ start: 67, cv: 48, r: 4, iset: 10, ki: 0.5, kt: 0.25 });
  assert.equal(fast.steps, 7);
  near(fast.trace[1], 61.25); near(fast.trace[2], 56.9375);   // 67 − 1 − 0.25×19；61.25 − 1 − 0.25×13.25
});

test('slow trim: convergence, freeze and wind-up against the limit', () => {
  const hold = m.trimRun({ k: 0.25, droop: 0.985, freeze: true });
  near(hold.gain[1], 1.00375); near(hold.gain[2], 1.00375 + 0.25 * (1 - 1.00375 * 0.985));
  near(hold.gain[15], 1 / 0.985, 3e-4);
  assert.equal(hold.gain[25], hold.gain[15]);              // 凍結期間沒有累積
  near(hold.peakAfter, 1, 5e-4);
  const run = m.trimRun({ k: 0.25, droop: 0.985, freeze: false });
  near(run.gain[16], run.gain[15] + 0.05); near(run.gain[17], 1.1); near(run.gain[25], 1.1);
  near(run.peakAfter, 1.1 * 0.985);                         // 放開的那個週期：108.35%
  assert.deepEqual([m.trimCycles(0.1 * 0.985, 0.1), m.trimCycles(0.25 * 0.985, 0.1), m.trimCycles(0.5 * 0.985, 0.1), m.trimCycles(0.985, 0.1)], [23, 9, 4, 1]);
  near(-20 / Math.log(1 - 0.25 * 0.985), 70.75, 0.01);
});

test('fixed point: Q15 integers, rounding, saturation before the cast, centred scaling', () => {
  assert.deepEqual([m.toQ(1), m.toQ(1.0152), m.toQ(1.2), m.toQ(1, 14)], [32768, 33266, 39322, 16384]);
  assert.equal(20000 * 33266, 665320000);
  assert.deepEqual([m.qMul({ x: 20000, gainQ: 33266 }), m.qMul({ x: 20000, gainQ: 33266, round: false })], [20304, 20303]);
  const wide = m.qMul({ x: 30000, gainQ: 39322 });
  assert.deepEqual([wide, m.sat16(wide), m.wrap16(wide)], [36000, 32767, -29536]);
  assert.deepEqual([m.sat16(-40000), m.wrap16(-40000), m.wrap16(32767), m.wrap16(-32768), m.wrap16(40000)], [-32768, 25536, 32767, -32768, -25536]);
  // 真值 1.25、1.5、−1.25、−1.5、−1.75（輸入 ×0.25，Q15 = 8192）
  const q = (x, round) => m.qMul({ x, gainQ: 8192, round });
  assert.deepEqual([5, 6, -5, -6, -7].map((x) => q(x, false)), [1, 1, -2, -2, -2]);
  assert.deepEqual([5, 6, -5, -6, -7].map((x) => q(x, true)), [1, 2, -1, -1, -2]);
  assert.deepEqual([2048, 3048, 1048].map((code) => m.scaleCode({ code, gainQ: 33266 })), [2048, 3063, 1033]);
  assert.deepEqual([2048, 3048, 1048].map((code) => m.scaleCode({ code, gainQ: 33266, centered: false })), [2079, 3094, 1064]);
  assert.ok(32768 * 65535 < 2 ** 31 && 2 * 32768 * 65535 > 2 ** 31);
});

test('threshold ladder: stacked errors decide whether limit and trip overlap', () => {
  const base = { rated: 10, limit: 10.5, trip: 12.5, device: 15, errLimit: 0.3, errTrip: 0.5, overshoot: 0.8 };
  const s = m.ladder(base);
  near(s.limitLow, 10.2); near(s.limitHigh, 10.8); near(s.tripLow, 12); near(s.tripHigh, 13);
  near(s.ratedMargin, 0.2); near(s.gap, 0.4); near(s.deviceMargin, 2);
  near(m.ladder({ ...base, trip: 11.5 }).gap, -0.6);
});

test('trip chain: delay sum, overshoot and the feasible threshold band', () => {
  near(m.chainTotal(), 3.0);
  const o = m.tripOvershoot({ v: 400, lUH: 400, delayUs: 3 });
  near(o.slope, 1); near(o.overshoot, 3);
  const b = m.tripBand({ normalPeak: 16, device: 30, overshoot: 3, err: 1 });
  assert.deepEqual([b.low, b.high, b.width, b.feasible, b.mid], [17, 26, 9, true, 21.5]);
  const widths = [1, 8, 12, 15].map((d) => m.tripBand({ normalPeak: 16, device: 30, overshoot: d, err: 1 }));
  assert.deepEqual(widths.map((w) => w.width), [11, 4, 0, -3]);
  assert.deepEqual(widths.map((w) => w.feasible), [true, true, false, false]);
});

test('dc link: time from energy balance, and the bleeder', () => {
  near(m.busTimeMs({ cUF: 470, v1: 400, v2: 450, dP: 1000 }), 9.9875);
  near(m.busTimeMs({ cUF: 470, v1: 450, v2: 500, dP: 1000 }), 11.1625);
  near(m.busTimeMs({ cUF: 47, v1: 450, v2: 500, dP: 1000 }), 1.11625);
  near(470e-6 * 425 * 50 / 1000 * 1000, 9.9875);           // 平均電壓的寫法
  near(m.busVolt({ cUF: 470, v1: 400, dP: 1000, tMs: 9.9875 }), 450);
  near(m.busVolt({ cUF: 470, v1: 400, dP: -1000, tMs: 1e6 }), 0);
  near(m.bleedWatt(430, 560), 330.18, 0.01); near(430 * 430 / 300, 616.33, 0.01);
  // 洩放電阻：功率吃得完就到不了門檻；吃不完時，閉式解與逐步積分一致
  assert.equal(m.busTimeBleedMs({ cUF: 470, v1: 430, v2: 450, dP: 300, ohm: 560 }), Infinity);
  const t = m.busTimeBleedMs({ cUF: 470, v1: 430, v2: 450, dP: 1000, ohm: 560 });
  near(m.busVoltBleed({ cUF: 470, v1: 430, dP: 1000, ohm: 560, tMs: t }), 450, 1e-6);
  let v = 430, steps = 0;
  while (v < 450) { v += (1000 - v * v / 560) / (470e-6 * v) * 1e-7; steps++; }
  near(steps * 1e-4, t, 0.01);
  assert.ok(t > m.busTimeMs({ cUF: 470, v1: 430, v2: 450, dP: 1000 }));
});

test('dead time: duty loss, voltage error, duty window and compensation', () => {
  const d = m.deadTime({ vbus: 400, tdNs: 200, fswKHz: 100 });
  near(d.frac, 0.02); near(d.dV, 8); near(d.dMin, 0.05); near(d.dMax, 0.95);
  near(m.deadTime({ vbus: 400, tdNs: 200, fswKHz: 50 }).dV, 4);
  near(m.squareFundamental(8), 10.186, 0.001);
  const e = (i, comp) => m.deadError({ i, ripple: 1.25, dV: 8, comp });
  assert.deepEqual([e(5, 'none'), e(-5, 'none'), e(0.5, 'none'), e(-0.5, 'none')], [-8, 8, 0, 0]);
  assert.deepEqual([e(5, 'sign'), e(-5, 'sign'), e(0.5, 'sign'), e(-0.5, 'sign')], [0, 0, 8, -8]);
  assert.deepEqual([e(5, 'band'), e(-5, 'band'), e(0.5, 'band'), e(-0.5, 'band')], [0, 0, 0, 0]);
});

test('centre sampling: the midpoint is the average, an offset costs slope × time', () => {
  const r = m.legRipple({ duty: 0.25 });
  near(r.vo, 100); near(r.up, 0.75); near(r.down, -0.25); near(r.pp, 1.875); near(r.onUs, 2.5); near(r.offUs, 7.5);
  near(m.rippleAt({ duty: 0.25, t: 0 }), 0); near(m.rippleAt({ duty: 0.25, t: 5 }), 0);
  near(m.rippleAt({ duty: 0.25, t: 1.25 }), 0.9375); near(m.rippleAt({ duty: 0.25, t: -1.25 }), -0.9375);
  near(m.rippleAt({ duty: 0.25, t: 10 }), 0);              // 週期性
  // 一個週期的數值平均是 0：中點值就是平均值
  let sum = 0; for (let k = 0; k < 10000; k++) sum += m.rippleAt({ duty: 0.25, t: -1.25 + (k + 0.5) * 0.001 });
  near(sum / 10000, 0, 1e-6);
  const on = m.sampleAt({ duty: 0.25, at: 'on', offsetUs: 0.5 }), off = m.sampleAt({ duty: 0.25, at: 'off', offsetUs: 0.5 });
  near(on.error, 0.375); near(on.edgeUs, 0.75); near(off.error, -0.125); near(off.edgeUs, 3.25);
  near(m.sampleAt({ duty: 0.06, at: 'on' }).edgeUs, 0.3); near(m.sampleAt({ duty: 0.06, at: 'off' }).edgeUs, 4.7);
  near(m.sampleAt({ duty: 0.08, at: 'on' }).edgeUs, 0.4); near(m.sampleAt({ duty: 0.94, at: 'off' }).edgeUs, 0.3);
  assert.equal(m.sampleAt({ duty: 0.25, at: 'on', offsetUs: 1.5 }).inside, false);
});

test('analogue carrier: offset, delay and edge skew', () => {
  near(m.carrierDutyError(6, 3), 0.002); near(m.carrierDutyError(15, 3), 0.005);
  near(m.phaseLagDeg(5000, 150), 0.27); near(m.skewDuty(50, 100), 0.005);
  near(0.002 * 400, 0.8); near(15e-3 / 0.6, 0.025);         // 0.8 V；遲滯多出 25 ns
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'dloop-cvccp-cp': 158.1139, 'dloop-cvccp-rest': 12,
    'dloop-slow-trim-step': 1.005, 'dloop-slow-trim-cycles': 5,
    'dloop-fixed-gain-q': 32276, 'dloop-fixed-gain-mul': 11820, 'dloop-fixed-gain-center': 2598,
    'dloop-limit-first-gap': 1.5, 'dloop-limit-first-rated': 20.8,
    'dloop-trip-chain-os': 5, 'dloop-trip-chain-high': 33.5,
    'dloop-bus-runaway-time': 20, 'dloop-bus-runaway-bleed': 320,
    'dloop-deadtime-dv': 7, 'dloop-deadtime-dmin': 4,
    'dloop-center-sample-pp': 2.5, 'dloop-center-sample-err': 0.15,
    'dloop-carrier-offset': 0.4, 'dloop-carrier-phase': 0.72,
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 1e-4);
  for (const list of Object.values(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'), 'each lesson has a number and a choice exercise');
  }
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(Object.values(LABS).filter(Boolean).length, 8);
});

test('labs: the default view and the telling cases say the right thing', () => {
  const run = (id, patch = {}) => LABS[id].compute({ ...defaults(LABS[id]), ...patch });
  assert.equal(run('dloop-cvccp').readouts[3][1], '定電壓');
  assert.equal(run('dloop-cvccp', { r: 20 }).readouts[3][1], '定功率');
  assert.equal(run('dloop-cvccp', { r: 5 }).readouts[3][1], '定電流');
  assert.equal(run('dloop-slow-trim').status[0], 'ok');
  assert.equal(run('dloop-slow-trim', { freeze: 'run' }).status[0], 'bad');
  assert.equal(run('dloop-fixed-gain', { order: 'wrap' }).status[0], 'bad');
  assert.equal(run('dloop-fixed-gain', { order: 'wrap' }).readouts[2][1], '−29536');
  assert.equal(run('dloop-limit-first').status[0], 'ok');
  assert.equal(run('dloop-limit-first', { trip: 11.5 }).status[0], 'bad');
  assert.equal(run('dloop-trip-chain').status[0], 'ok');
  assert.equal(run('dloop-trip-chain', { delayUs: 12 }).status[0], 'bad');
  assert.equal(run('dloop-bus-runaway').status[0], 'ok');
  assert.equal(run('dloop-bus-runaway', { cUF: 50 }).status[0], 'bad');
  assert.equal(run('dloop-bus-runaway', { dP: 300, bleed: 'on' }).readouts[0][1], '不會到達');
  assert.equal(run('dloop-deadtime', { comp: 'band' }).status[0], 'ok');
  assert.equal(run('dloop-deadtime', { comp: 'sign' }).status[0], 'bad');
  assert.equal(run('dloop-center-sample').status[0], 'ok');
  assert.equal(run('dloop-center-sample', { dutyPct: 6 }).status[0], 'bad');
  assert.equal(run('dloop-center-sample', { dutyPct: 6, at: 'off' }).status[0], 'ok');
});

test('labs: a value exactly on a threshold is judged by the value, not by floating-point noise', () => {
  const run = (id, patch = {}) => LABS[id].compute({ ...defaults(LABS[id]), ...patch });
  // 10.3 − 0.3 剛好是額定 10 A：限制沒有低於額定，不能說「比額定還低」
  assert.ok(!run('dloop-limit-first', { limit: 10.3, errLimit: 0.3, trip: 14, errTrip: 0.5 }).status[1].startsWith('限制最早'));
  // 間隔剛好 0：(11.1 − 0.3) − (10 + 0 + 0.8) = 0，不算成立（間隔要大於 0）
  assert.equal(run('dloop-limit-first', { limit: 10, errLimit: 0, trip: 11.1, errTrip: 0.3 }).status[0], 'bad');
  // 間隔剛好 0.2 A：不該被當成「不到 0.2」
  assert.equal(run('dloop-limit-first', { limit: 10, errLimit: 0, trip: 11, errTrip: 0 }).status[0], 'ok');
  // duty 18% 的導通段半寬 0.9 µs，偏 0.4 µs 後離切換剛好 0.5 µs：符合規則
  for (const offsetUs of [0.4, -0.4]) assert.notEqual(run('dloop-center-sample', { dutyPct: 18, offsetUs }).status[0], 'bad');
  assert.equal(run('dloop-center-sample', { dutyPct: 18, offsetUs: 0.45 }).status[0], 'bad');
  // 洩放 560 Ω 在 430 V 吃 330 W：多出 350 W 時吃不完，電壓停在 √(350 × 560) ≈ 443 V，仍低於 450 V
  near(Math.sqrt(350 * 560), 442.72, 0.01);
  const over = run('dloop-bus-runaway', { dP: 350, bleed: 'on' }).status;
  assert.equal(over[0], 'ok'); assert.ok(over[1].includes('443 V') && !over[1].includes('只有'));
  assert.ok(run('dloop-bus-runaway', { dP: 300, bleed: 'on' }).status[1].includes('只有 300 W'));
});

// 單相變流器章的模型測試（node:test）。每個模型函式都和手算值比對；
// 每一題計算題的答案和這裡手寫的數字比對；每個互動圖解都掃過整個參數範圍。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../inv1/model.js';
import { LABS, FEATURED } from '../inv1/labs.js';
import { exercises } from '../inv1/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('SPWM ripple: bipolar peaks at zero crossing, unipolar at half of Vdc', () => {
  const base = { vdc: 400, l: 1e-3, fsw: 20000 };
  near(m.rippleBipolar({ ...base, u: 0 }), 10);            // 400 / (2 × 1 mH × 20 kHz)
  near(m.rippleBipolar({ ...base, u: 0.5 }), 7.5);         // 10 × (1 − 0.25)
  near(m.rippleUnipolar({ ...base, u: 0 }), 0);
  near(m.rippleUnipolar({ ...base, u: 0.5 }), 2.5);        // 400 / (8 × 1 mH × 20 kHz)
  near(m.rippleUnipolar({ ...base, u: -0.5 }), 2.5);
  near(m.rippleUnipolar({ ...base, u: 0.8 }), 1.6);        // 400 × 0.8 × 0.2 / 40
  near(m.rippleMax({ ...base, m: 0.78, mode: 'bipolar' }), 10);
  near(m.rippleMax({ ...base, m: 0.78, mode: 'unipolar' }), 2.5);
  near(m.rippleMax({ ...base, m: 0.3, mode: 'unipolar' }), 2.1); // 400 × 0.3 × 0.7 / 40
  // 單極性 ÷ 雙極性 = |u| / (1 + |u|)，不超過一半
  for (const u of [0.1, 0.4, 0.9]) near(m.rippleUnipolar({ ...base, u }) / m.rippleBipolar({ ...base, u }), u / (1 + u), 1e-9);
});

test('modulation index: linear region, overmodulation and the square-wave limit', () => {
  near(m.fundamentalGain(0.8), 0.8);
  near(m.fundamentalGain(1), 1);
  near(m.fundamentalGain(1.2), 1.1045, 5e-4);              // (2/π)(1.2 × 0.98511 + 0.55277)
  near(m.fundamentalGain(1.5), 1.1713, 5e-4);
  near(m.fundamentalGain(2), 1.2180, 5e-4);                // (2/π)(2 × π/6 + √0.75)
  near(m.fundamentalGain(1e6), 4 / Math.PI, 1e-6);
  near(m.clippedHarmonic(0.8, 1), 0.8, 1e-6);
  near(m.clippedHarmonic(0.8, 3), 0, 1e-6);
  near(m.clippedHarmonic(1.2, 1), m.fundamentalGain(1.2), 1e-4); // 數值積分與公式一致
  near(m.clippedHarmonic(1.2, 3) / m.fundamentalGain(1.2), 0.065, 1e-3);
  near(m.clippedHarmonic(1.5, 3) / m.fundamentalGain(1.5), 0.150, 1e-3);
  near(m.clippedHarmonic(2, 3) / m.fundamentalGain(2), 0.226, 1e-3);
  near(m.clippedHarmonic(1e4, 3) / m.clippedHarmonic(1e4, 1), 1 / 3, 2e-3); // 方波
  near(m.outputRms({ vdc: 400, m: 0.78 }), 220.617, 1e-3); // 312 / √2
  near(m.requiredVdc({ vrms: 242, mMax: 0.95 }), 360.252, 1e-3);
  near(m.requiredVdc({ vrms: 220 }), 311.127, 1e-3);
  near(m.squareFundamental(400), 509.296, 1e-3);
});

test('dead time: error per leg and bridge, square-wave harmonics, compensation cases', () => {
  const e = m.deadtimeError({ vdc: 400, td: 1e-6, fsw: 20000 });
  near(e.leg, 8); near(e.bridge, 16);
  near(m.squareHarmonic(16, 1), 20.372, 1e-3);
  near(m.squareHarmonic(16, 3), 6.791, 1e-3);
  near(m.squareHarmonic(16, 5), 4.074, 1e-3);
  near(m.squareHarmonic(16, 2), 0);
  // 電阻負載：命令小於誤差時輸出停在零；大於時少掉一個誤差
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 90 }), 295);
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 270 }), -295);
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 2 }), 0);        // 311 × sin 2° = 10.9 V < 16 V
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 90, comp: 'ideal' }), 311);
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 5, comp: 'late', lateDeg: 10 }), 0);   // 27.1 V < 32 V
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 9, comp: 'late', lateDeg: 10 }), 311 * Math.sin(9 * Math.PI / 180) - 32, 1e-9);
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: 20, comp: 'late', lateDeg: 10 }), 311 * Math.sin(20 * Math.PI / 180), 1e-9);
  near(m.deadtimeOutput({ amp: 311, err: 16, thetaDeg: -5, comp: 'late', lateDeg: 10 }), 311 * Math.sin(-5 * Math.PI / 180), 1e-9);
  // 數值諧波：純正弦只有基波；方波的三次是基波的三分之一
  near(m.harmonicAmplitude((d) => 100 * Math.sin(d * Math.PI / 180), 1), 100, 1e-6);
  near(m.harmonicAmplitude((d) => 100 * Math.sin(d * Math.PI / 180), 3), 0, 1e-6);
  const sq = (d) => (d % 360 < 180 ? 16 : -16);
  near(m.harmonicAmplitude(sq, 1), 20.372, 0.01);
  near(m.harmonicAmplitude(sq, 3), 6.791, 0.01);
  // 小誤差時，死區波形的三次諧波接近方波公式
  const wave = (d) => m.deadtimeOutput({ amp: 311.13, err: 16, thetaDeg: d });
  near(m.harmonicAmplitude(wave, 3), 6.79, 0.1);
  near(m.harmonicAmplitude(wave, 1), 311.13 - 20.37, 0.1);
});

test('LC filter: resonance, attenuation, Q and capacitor ripple', () => {
  const lc = { l: 1e-3, c: 10e-6 };
  const r = m.lcResonance(lc);
  near(r.f0, 1591.55, 0.01); near(r.z0, 10);
  near(m.toDb(m.lcGain({ ...lc, f: 40000 })), -56.0, 0.05);   // 1 / (25.13² − 1)
  near(m.toDb(m.lcGain({ ...lc, f: 20000 })), -43.9, 0.05);
  near(m.lcGain({ ...lc, f: 60 }), 1.0014, 1e-4);              // 1 / (1 − (60/1591.5)²)
  near(m.lcQ({ ...lc, r: 0.2 }), 50);
  near(m.lcGain({ ...lc, r: 0.2, f: r.f0 }), 50, 1e-6);        // 無載共振峰 = Q
  near(m.lcQ({ ...lc, r: 0.2, load: 24.2 }), 2.308, 1e-3);     // 1 / (0.02 + 0.4132)
  near(m.lcQ({ ...lc, r: 10.2 }), 0.980, 1e-3);
  near(m.lcGain({ ...lc, r: 10.2, load: 24.2, f: 0.001 }), 24.2 / 34.4, 1e-6); // 直流增益 = R / (R + r)
  assert.equal(m.lcQ(lc), Infinity);
  near(m.capRipple({ di: 2.5, c: 10e-6, f: 40000 }), 0.78125);
  near(m.toDb(10), 20);
});

test('voltage loop: tracking error, PR gain and output impedance', () => {
  const t = m.trackingError({ fc: 600, f1: 60 });
  near(t.loopGain, 10); near(t.gain, 0.99504, 1e-5); near(t.phaseLagDeg, 5.7106, 1e-4); near(t.errorRatio, 0.099504, 1e-6);
  const slow = m.trackingError({ fc: 300, f1: 60 });
  near(slow.ampError, -0.019419, 1e-6); near(slow.phaseLagDeg, 11.3099, 1e-4);
  near(m.trackingError({ fc: 600, f1: 60, boost: 101 }).errorRatio, 1 / 1010, 1e-6);
  const pr = { kp: 1, kr: 100, fcBand: 0.5, f0: 60 };
  near(m.prGain({ ...pr, f: 60 }), 101, 1e-9);
  near(m.prGain({ ...pr, f: 60.5 }), 71.4, 0.3);               // |1 + 50 ∓ j50| ≈ 71.4
  near(m.prGain({ ...pr, f: 59.5 }), 71.4, 0.3);
  near(m.prGain({ ...pr, f: 180 }), 1.18, 0.01);
  near(m.outputImpedance({ l: 1e-3, c: 10e-6, f: 180 }), 1.1456, 1e-4);
});

test('grid connection: P, Q, inverter voltage and LCL resonance', () => {
  const a = m.gridPQ({ v: 220, i: 10, phiDeg: 60 });
  near(a.p, 1100, 1e-6); near(a.q, 1905.256, 1e-3); near(a.s, 2200); near(a.pf, 0.5, 1e-9);
  near(m.gridPQ({ v: 220, i: 10, phiDeg: 180 }).p, -2200, 1e-6);
  near(m.gridPQ({ v: 220, i: 10, phiDeg: 90 }).q, 2200, 1e-6);
  const inv = m.inverterVoltage({ v: 220, i: 2000 / 220, phiDeg: 0, l: 3e-3, f: 60 });
  near(inv.drop, 10.2816, 1e-4); near(inv.mag, 220.240, 1e-3); near(inv.angleDeg, 2.6757, 1e-4);
  // 純無功（落後 90 度）：電壓同相相加，角度為零
  const q = m.inverterVoltage({ v: 220, i: 10, phiDeg: 90, l: 3e-3, f: 60 });
  near(q.mag, 220 + 11.3097, 1e-3); near(q.angleDeg, 0, 1e-9);
  near(m.lclResonance({ l1: 1.5e-3, l2: 0.5e-3, c: 5e-6 }), 3675.53, 0.01);
  near(m.lclResonance({ l1: 1.5e-3, l2: 1e-3, c: 5e-6 }), 2905.76, 0.01);
});

test('DC link: double-frequency ripple, third harmonic estimate and energy balance', () => {
  const r = m.dcLinkRipple({ power: 2000, c: 1e-3, vdc: 400, f: 60 });
  near(r.pp, 13.2629, 1e-4); near(r.amp, 6.6315, 1e-4); near(r.valley, 393.3685, 1e-4); near(r.energy, 5.30516, 1e-5);
  near(m.dcLinkRipple({ power: 2000, c: 0.5e-3, vdc: 400, f: 60 }).pp, 26.5258, 1e-4);
  near(m.dcLinkRipple({ power: 2000, c: 1e-3, vdc: 400, f: 50 }).pp / r.pp, 1.2, 1e-9);
  const base = { power: 2000, c: 1e-3, vdc: 400, f: 60 };
  near(m.dcLinkWave({ ...base, t: 0 }), 0);
  near(m.dcLinkWave({ ...base, t: 1 / 480 }), 6.6315, 1e-4);   // 過零後 1/8 週期：最高點
  near(m.dcLinkWave({ ...base, t: 3 / 480 }), -6.6315, 1e-4);  // 3/8 週期：最低點
  const t3 = m.thirdFromVoltageLoop({ fc: 12, f: 60 });
  near(t3.k, 0.1); near(t3.third, 0.05 / 0.95, 1e-12);
  near(m.thirdFromVoltageLoop({ fc: 2.4, f: 60 }).third, 0.0101, 1e-4);
  near(m.dcLinkAfter({ c: 1e-3, v0: 400, dp: 50, t: 0.1 }), 412.31, 0.01);  // √(160000 + 10000)
  near(m.dcLinkAfter({ c: 1e-3, v0: 400, dp: -2000, t: 1 }), 0);
});

test('PLL: gains, closed-loop gain, quarter-cycle delay and time response', () => {
  const g = m.pllGains({ fn: 20, zeta: 0.707 });
  near(g.wn, 125.664, 1e-3); near(g.kp, 177.69, 0.01); near(g.ki, 15791.4, 0.1); near(g.settle, 0.04502, 1e-5);
  near(m.pllClosedLoopGain({ fn: 20, zeta: 0.707, f: 0.001 }), 1, 1e-6);
  near(m.pllClosedLoopGain({ fn: 20, zeta: 0.707, f: 120 }), 0.237, 2e-3);  // |1 + j8.48| / |−35 + j8.48|
  near(m.quarterDelayPhaseDeg({ fNom: 60, f: 59 }), 88.5);
  const jump = m.pllSim({ fn: 20, zeta: 0.707 });
  near(jump.peakDeg, 30, 1e-9);
  near(jump.peakHz, 14.14, 0.05);                              // 177.7 × sin30° ÷ 2π
  assert.equal(jump.settled, true);
  assert.ok(jump.settleMs > 25 && jump.settleMs < 50, 'settles within the 4/(ζωn) estimate: ' + jump.settleMs);
  near(jump.jitterDeg, 0, 0.01);
  near(jump.points.at(-1)[0], 200, 1e-6);
  const step = m.pllSim({ fn: 20, zeta: 0.707, event: 'freq', dfHz: 1 });
  near(step.peakDeg, 1.31, 0.03);                              // (Δω/ωd) e^(−π/4) sin45° = 0.0228 rad
  near(step.jitterDeg, 0, 0.01);                               // 第二類迴路：頻率偏移的穩態誤差為零
  const mult = m.pllSim({ fn: 20, zeta: 0.707, pd: 'mult' });
  assert.equal(mult.settled, false);
  near(mult.jitterDeg, 13.5, 1);                               // 接近線性估算 0.237 rad = 13.6 度
  const slow = m.pllSim({ fn: 5, zeta: 0.707 }), fast = m.pllSim({ fn: 50, zeta: 0.707 });
  assert.ok(slow.settleMs > jump.settleMs && jump.settleMs > fast.settleMs, 'higher bandwidth settles sooner');
  assert.ok(slow.peakHz < jump.peakHz && jump.peakHz < fast.peakHz, 'higher bandwidth gives a larger frequency spike');
});

test('controller comparison: P matches the textbook error, PR beats PI only near its centre', () => {
  const a = m.trackingCompare({ fc: 600, f: 60 });
  near(a.p.ratio, 1 / Math.sqrt(101), 1e-12);
  near(a.p.ratio, m.trackingError({ fc: 600, f1: 60 }).errorRatio, 1e-12);
  near(a.pi.ratio, 1 / Math.hypot(9, 10), 1e-12);            // −1 ÷ (−1 + j10 + 10)
  near(a.pr.ratio, 1 / Math.hypot(1, 1010), 1e-12);
  const off = m.trackingCompare({ fc: 600, f: 63 });
  assert.ok(off.pr.ratio > 5 * a.pr.ratio, 'resonance misses the command');
  near(m.trackingCompare({ fc: 600, f: 63, f0: 63 }).pr.ratio, 63 / Math.hypot(63, 60600), 1e-12);
});

test('power reversal: energy balance, feedforward, absorb-only front end', () => {
  near(m.busRiseTime({ c: 1e-3, v0: 400, v1: 450, dp: 2000 }), 0.010625, 1e-12);
  const slow = m.reverseRun({ busHz: 4 }), mid = m.reverseRun({ busHz: 16 }), fast = m.reverseRun({ busHz: 40 });
  assert.ok(slow.trip > 0.010625 && slow.trip < 0.014, 'a slow loop is close to no loop at all: ' + slow.trip);
  assert.equal(mid.trip, null); assert.equal(fast.trip, null);
  near(mid.busMax, 439, 1); near(fast.busMax, 419, 1);
  near(mid.gridP, 998, 2);                                     // 1000 W 減去 0.1 Ω × 4.55² = 2 W
  near(mid.third, m.thirdFromVoltageLoop({ fc: 16, f: 60 }).third, 0.005);
  assert.ok(fast.third > 0.15);
  for (const busHz of [4, 8, 40]) near(m.reverseRun({ busHz, feedforward: true }).busMax, 403.7, 0.5);
  near(m.reverseRun({ busHz: 8 }).trip, 0.0155, 5e-4);
  assert.ok(m.reverseRun({ busHz: 40, canReturn: false, feedforward: true }).trip !== null, 'absorb-only always trips');
  const steady = m.reverseRun({ busHz: 8, before: 1000, after: 1000 });
  near(steady.gridP, -1002, 2);                                // 取電時 P 為負，多付 2 W 的電阻損失
  near(steady.busMax - steady.busMin, m.dcLinkRipple({ power: 1000, c: 1e-3, vdc: 400, f: 60 }).pp, 0.5);
});

test('start-up: charge current, early bypass, unlocked switching, early load', () => {
  const ok = m.startupRun({}), big = m.startupRun({ rCharge: 100 });
  assert.ok(ok.chargePeak < 311.13 / 47 && ok.chargePeak > 0.9 * 311.13 / 47, 'resistor limits the current: ' + ok.chargePeak);
  assert.ok(ok.bypassPeak < 5 && ok.final === 400);
  assert.ok(big.chargePeak < ok.chargePeak && big.ready > ok.ready, 'a larger resistor charges slower');
  assert.ok(m.startupRun({ order: 'bypass' }).bypassPeak > 40);
  near(m.startupRun({ order: 'pll', slipDeg: 60 }).slope / 1000, 103.71, 0.01);   // 311.13 V ÷ 3 mH
  near(m.startupRun({ order: 'pll', slipDeg: 180 }).slope / 1000, 207.42, 0.01);
  assert.ok(m.startupRun({ order: 'load' }).low < 1);
});

test('faulty currents: each cause leaves its own number', () => {
  const q = (kind, k = 1) => m.measureCurrent((x) => m.faultyCurrent(kind, x, k));
  const good = q('none');
  near(good.mean, 0); near(good.lagDeg, 0, 1e-9); near(good.third, 0); near(good.flatDeg, 0);
  near(q('late').lagDeg, 25, 1e-6); near(q('late').third, 0);
  near(q('offset').mean, 0.2); near(q('offset').third, 0);
  near(q('ring').high, 0.1);
  near(q('bus').third, 0.12 / Math.hypot(1, 0.12), 1e-9);
  near(q('dead').flatDeg, 2 * Math.asin(0.15) * 180 / Math.PI, 0.2);
  assert.ok(q('clip').third > 0.05 && q('clip').flatDeg === 0 && q('clip').max < 0.8);
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'inv1-spwm-fund': 229.103,          // 0.9 × 360 ÷ √2
    'inv1-spwm-ripple': 2.0,            // 360 ÷ (8 × 1.5 mH × 15 kHz)
    'inv1-index-vdc': 384.297,          // √2 × 250 ÷ 0.92
    'inv1-index-square': 315.111,       // 4 × 350 ÷ π ÷ √2
    'inv1-deadtime-bridge': 17.28,      // 2 × 360 × 1.5 µs × 16 kHz
    'inv1-deadtime-h3': 5.0930,         // 4 × 12 ÷ (3π)
    'inv1-filter-f0': 1641.56,          // 1 ÷ (2π √(2 mH × 4.7 µF))
    'inv1-filter-damp': 10,             // √(2 mH ÷ 5 µF) ÷ 2
    'inv1-voltage-loop-lag': 7.1250,    // arctan(1/8)
    'inv1-voltage-loop-zo': 4.0583,     // 3.7699 ÷ (1 − 0.07106)
    'inv1-grid-p': 2501.41,             // 230 × 12 × cos25°
    'inv1-grid-angle': 3.1273,          // arctan(12.566 ÷ 230)
    'inv1-grid-lcl': 3082.02,           // √(3 mH ÷ (2 mH × 1 mH × 4 µF)) ÷ 2π
    'inv1-dclink-pp': 16.7532,          // 3000 ÷ (314.16 × 1.5 mF × 380)
    'inv1-dclink-cap': 994.72,          // 1500 ÷ (376.99 × 400 × 10) F → µF
    'inv1-pll-kp': 150.796,             // 2 × 0.8 × 2π × 15
    'inv1-pll-delay': 91.8,             // 90 × 51 ÷ 50
    'inv1-reverse-time': 25.3125,       // 0.0015 × 40500 ÷ 2400 秒
    'inv1-reverse-brake': 123.2667,     // 184900 ÷ 1500
    'inv1-waveform-lag': 15.12,         // 360 × 60 × 0.0007
    'inv1-waveform-ring': 1400,         // 28 × 50
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, Math.max(Math.abs(value) * 1e-4, 1e-3));
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) for (const one of [lab].flat()) assert.deepEqual(sweepLab(one), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs and exercises list the same lessons in the same order');
});

test('lab statuses follow the inputs (spot checks at meaningful settings)', () => {
  const at = (id, over = {}, n = 0) => {
    const lab = [LABS[id]].flat()[n], v = {};
    for (const [key, , , , , value] of lab.knobs || []) v[key] = value;
    for (const [key, , items] of lab.choices || []) v[key] = items[0][0];
    return lab.compute({ ...v, ...over });
  };
  assert.equal(at('inv1-spwm').status[0], 'ok');
  assert.equal(at('inv1-spwm', { l: 0.5, fsw: 5 }).status[0], 'bad');           // 單極性 20 A
  assert.equal(at('inv1-spwm', { m: 0.3 }).status[0], 'idle');
  assert.equal(at('inv1-spwm').readouts[2][1], '2.50 A');
  assert.equal(at('inv1-index').status[0], 'ok');
  assert.equal(at('inv1-index', { vdc: 300 }).status[0], 'bad');                 // m = 1.037
  assert.equal(at('inv1-index', { vdc: 320 }).status[0], 'bad');                 // m = 0.972 > 0.95
  assert.equal(at('inv1-deadtime').readouts[1][1], '16.0 V');
  assert.equal(at('inv1-deadtime').status[0], 'bad');                            // 16 V ÷ 311 V = 5.1%
  assert.equal(at('inv1-deadtime', { td: 0 }).status[0], 'idle');
  assert.equal(at('inv1-deadtime', { comp: 'ideal' }).status[0], 'ok');
  assert.equal(at('inv1-deadtime', { comp: 'late' }).status[0], 'bad');
  assert.equal(at('inv1-deadtime', { vout: 30, td: 3, fsw: 50 }).status[0], 'bad'); // 誤差大於命令峰值
  assert.equal(at('inv1-filter').status[0], 'bad');                              // 無載、無阻尼：共振峰 34 dB
  assert.equal(at('inv1-filter', { load: 'rated' }).status[0], 'ok');
  assert.equal(at('inv1-filter', { damp: 'on' }).status[0], 'ok');
  assert.equal(at('inv1-filter', { c: 50, l: 3 }).status[0], 'bad');             // f0 = 411 Hz
  assert.equal(at('inv1-filter', { fsw: 5 }).status[0], 'bad');                  // 10 kHz ÷ 1592 Hz = 6.3
  assert.equal(at('inv1-grid').status[0], 'ok');
  assert.equal(at('inv1-grid', { i: 0 }).status[0], 'idle');
  assert.equal(at('inv1-grid', { phi: 150 }).status[0], 'bad');
  assert.equal(at('inv1-grid', { i: 10, phi: 60 }).readouts[0][1], '1100 W');
  assert.equal(at('inv1-dclink').status[0], 'ok');
  assert.equal(at('inv1-dclink').readouts[0][1], '13.3 V');
  assert.equal(at('inv1-dclink', { fc: 20 }).status[0], 'bad');                  // 三次諧波約 9%
  assert.equal(at('inv1-dclink', { c: 200, p: 3000 }).status[0], 'bad');         // 漣波超過 10%
  assert.equal(at('inv1-pll').status[0], 'ok');
  assert.equal(at('inv1-pll', { pd: 'mult' }).status[0], 'bad');
  assert.equal(at('inv1-pll', { event: 'freq' }).status[0], 'ok');
  assert.equal(at('inv1-voltage-loop').readouts[0][1], '31.0 V');                // 311.1 ÷ √101
  assert.equal(at('inv1-voltage-loop').readouts[2][1], '0.3 V');
  assert.equal(at('inv1-voltage-loop').status[0], 'ok');
  assert.equal(at('inv1-voltage-loop', { f: 63 }).status[0], 'bad');
  assert.equal(at('inv1-voltage-loop', { f: 63, f0: 'follow' }).status[0], 'ok');
  assert.equal(at('inv1-reverse').status[0], 'bad');
  assert.equal(at('inv1-reverse', { ff: 'on' }).status[0], 'ok');
  assert.equal(at('inv1-reverse', { ff: 'on', way: 'in' }).status[0], 'bad');
  assert.equal(at('inv1-reverse', { fc: 40 }).status[0], 'bad');                 // 撐住了，但三次諧波 17%
  const start = (over) => at('inv1-reverse', over, 1).status[0];
  assert.equal(start({}), 'ok');
  assert.equal(start({ order: 'bypass' }), 'bad');
  assert.equal(start({ order: 'bypass', r: 20 }), 'idle');
  assert.equal(start({ order: 'pll', deg: 10 }), 'bad');
  assert.equal(start({ order: 'load' }), 'bad');
  for (const [wave] of LABS['inv1-waveform'].choices[0][2]) for (const [guess] of LABS['inv1-waveform'].choices[1][2]) {
    assert.equal(at('inv1-waveform', { wave, guess }).status[0], guess === 'none' ? 'idle' : guess === wave ? 'ok' : 'bad', wave + ' / ' + guess);
  }
});

// 軟切換與諧振轉換器章的模型測試（node:test）。
// 每個模型函式都和手算值核對；每一題計算題的答案都和這裡手寫的數字比對；每個互動圖解都通過 sweepLab。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../res/model.js';
import { LABS, FEATURED } from '../res/labs.js';
import { exercises } from '../res/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Coss energy and loss: 100 pF at 400 V', () => {
  near(m.cossEnergy(100e-12, 400), 8e-6, 1e-12);                    // 8 µJ
  near(m.cossLoss({ coss: 100e-12, v: 400, fsw: 100e3 }), 0.8);
  near(m.cossLoss({ coss: 100e-12, v: 400, fsw: 500e3 }), 4);
  near(m.cossLoss({ coss: 100e-12, v: 200, fsw: 100e3 }), 0.2);     // 一半電壓，四分之一
  near(m.cossLoss({ coss: 100e-12, v: 0, fsw: 100e3 }), 0);
});

test('PSFB lagging leg: energy balance, critical current and duty loss', () => {
  const s = m.zvsLeg({ lr: 20e-6, i: 8, ceq: 200e-12, vin: 400 });
  near(s.stored, 640e-6, 1e-12);                                    // 0.5 × 20 µH × 64
  near(s.need, 32e-6, 1e-12);                                       // 200 pF × 160000
  near(s.iCrit, 1.7889, 1e-4);                                      // √3.2
  near(s.quarter, 140.5e-9, 0.1e-9);                                // (π/2) × √(20 µH × 400 pF)
  assert.equal(s.ok, true);
  assert.equal(m.zvsLeg({ lr: 20e-6, i: 1.5, ceq: 200e-12, vin: 400 }).ok, false);
  near(m.zvsLeg({ lr: 10e-6, i: 1, ceq: 200e-12, vin: 400 }).iCrit, 2.5298, 1e-4);
  near(m.zvsLeg({ lr: 40e-6, i: 1, ceq: 200e-12, vin: 400 }).iCrit, 1.2649, 1e-4);
  // 變壓器雜散電容 100 pF 再加 0.5 × 100 pF × 160000 = 8 µJ
  near(m.zvsLeg({ lr: 20e-6, i: 8, ceq: 200e-12, vin: 400, ctr: 100e-12 }).need, 40e-6, 1e-12);
  near(m.psfbDutyLoss({ lr: 20e-6, i1: 8, i2: 8, fsw: 100e3, vin: 400 }), 0.16);
  near(m.psfbDutyLoss({ lr: 40e-6, i1: 8, i2: 8, fsw: 100e3, vin: 400 }), 0.32);
  near(m.psfbVout({ vin: 400, n: 5, d: 0.76, loss: 0.16 }), 48);
  near(m.psfbVout({ vin: 400, n: 5, d: 0.1, loss: 0.16 }), 0);
});

test('peak current mode: perturbation ratio and slope compensation', () => {
  const s = m.buckSlopes({ vin: 20, vo: 12, l: 10e-6 });
  near(s.m1, 0.8e6, 1e-3); near(s.m2, 1.2e6, 1e-3); near(s.d, 0.6);
  near(m.pcmRatio({ m1: 0.8, m2: 1.2, ma: 0 }), -1.5);
  near(m.pcmRatio({ m1: 0.8, m2: 1.2, ma: 0.3 }), -9 / 11);
  near(m.pcmRatio({ m1: 0.8, m2: 1.2, ma: 0.6 }), -3 / 7);
  near(m.pcmRatio({ m1: 0.8, m2: 1.2, ma: 1.2 }), 0);
  near(m.pcmRatio({ m1: 0.8, m2: 1.2, ma: 2.4 }), 0.375);
  // 不補償：−D/(1−D)
  near(m.pcmRatio({ m1: 0.25, m2: 0.75, ma: 0 }), -3);
  const run = m.pcmSeries({ m1: 0.8, m2: 1.2, ma: 0, d0: 0.1, cycles: 3 });
  assert.equal(run.length, 4); near(run[3], -0.3375);
  near(m.pcmSeries({ m1: 0.8, m2: 1.2, ma: 0.6, d0: 0.1, cycles: 3 })[3], -0.1 * 27 / 343);
  // ma = m2/2 時，即使 m1 趨近 0 也不發散
  assert.ok(Math.abs(m.pcmRatio({ m1: 1e-9, m2: 1, ma: 0.5 })) < 1);
  assert.ok(Math.abs(m.pcmRatio({ m1: 1e-9, m2: 1, ma: 0.49 })) > 1);
});

test('resonant tank: fr, Z0, fp and series impedance', () => {
  const t = m.tank({ lr: 100e-6, cr: 25e-9, lm: 500e-6 });
  near(t.fr, 100658, 1); near(t.z0, 63.2456, 1e-3); near(t.fp, 41094, 1);
  near(t.fp, t.fr / Math.sqrt(6), 1e-6);
  near(m.seriesImpedance({ lr: 100e-6, cr: 25e-9, r: 160, f: t.fr }), 160, 1e-6);
  // 兩倍 fr：感抗 2 Z0、容抗 Z0/2，淨電抗 1.5 Z0
  near(m.seriesImpedance({ lr: 100e-6, cr: 25e-9, r: 0, f: 2 * t.fr }), 1.5 * 63.2456, 1e-3);
});

test('LLC gain: FHA formula, unity at resonance, boundary of the inductive region', () => {
  near(m.racOf({ n: 8, ro: 3.125 }), 162.114, 1e-3);
  for (const [ln, qe] of [[3, 0.2], [5, 0.4], [7, 1.2]]) near(m.llcGain({ ln, qe, fn: 1 }), 1);
  near(m.llcGain({ ln: 5, qe: 0.4, fn: 0.7 }), 1.1852, 1e-4);        // 2.45 ÷ √(1.94² + 0.714²)
  near(m.llcGain({ ln: 5, qe: 0.4, fn: 1.5 }), 0.8620, 1e-4);        // 11.25 ÷ √(12.5² + 3.75²)
  near(m.llcGain({ ln: 5, qe: 0, fn: 2 }), 20 / 23);
  // 與「阻抗分壓」的原始形式獨立比對
  const direct = ({ ln, qe, fn }) => 1 / Math.hypot(1 + (1 - 1 / fn ** 2) / ln, qe * (fn - 1 / fn));
  for (const p of [{ ln: 4, qe: 0.3, fn: 0.8 }, { ln: 6, qe: 0.9, fn: 1.7 }, { ln: 2, qe: 0.1, fn: 0.45 }]) near(m.llcGain(p), direct(p), 1e-12);
  // 分界：輸入阻抗為純電阻
  const b = m.llcBoundary({ ln: 5, qe: 0.4 });
  near(b.fn, 0.5559, 1e-4); near(b.gain, 1.3450, 1e-4);
  near(m.llcReactance({ ln: 5, qe: 0.4, fn: b.fn }), 0, 1e-9);
  assert.ok(m.llcReactance({ ln: 5, qe: 0.4, fn: 0.7 }) > 0);
  assert.ok(m.llcReactance({ ln: 5, qe: 0.4, fn: 0.5 }) < 0);
  near(m.llcBoundary({ ln: 5, qe: 0 }).fn, 1 / Math.sqrt(6));          // 無載時分界在 fp
  near(m.llcBoundary({ ln: 3, qe: 0.4 }).gain, 1.7628, 1e-4);
  near(m.llcBoundary({ ln: 7, qe: 0.4 }).gain, 1.1694, 1e-4);
  // 斜率：諧振點是 −2/Ln，與 Qe 無關
  near(m.llcSlope({ ln: 5, qe: 0.4, fn: 1 }), -0.4, 1e-6);
  near(m.llcSlope({ ln: 5, qe: 0.04, fn: 1 }), -0.4, 1e-6);
  near(m.llcSlope({ ln: 5, qe: 0.4, fn: 0.7 }), -0.947, 1e-3);
  near(m.llcSlope({ ln: 5, qe: 0.04, fn: 1.5 }), -0.097, 1e-3);
  // 反查頻率
  near(m.llcFreqForGain({ ln: 5, qe: 0.4, gain: 400 / 340 }), 0.7093, 1e-4);
  assert.equal(m.llcFreqForGain({ ln: 7, qe: 0.4, gain: 400 / 340 }), null);
});

test('LLC design: the lesson example (400 V to 25 V, 8 A, 100 kHz)', () => {
  const d = m.llcDesign({ vinNom: 400, vinMin: 340, vinMax: 420, vo: 25, io: 8, ln: 5, qe: 0.4, fr: 100e3 });
  near(d.n, 8); near(d.ro, 3.125); near(d.rac, 162.11, 0.01); near(d.z0, 64.85, 0.01);
  near(d.cr, 24.54e-9, 0.01e-9); near(d.lr, 103.2e-6, 0.1e-6); near(d.lm, 516.0e-6, 0.1e-6);
  near(d.mMax, 1.1765, 1e-4); near(d.mMin, 0.9524, 1e-4);
  near(d.imPk, 0.969, 1e-3);                                         // 200 ÷ (4 × 516 µH × 100 kHz)
  near(d.iLoadRms, 1.1107, 1e-4); near(d.irRms, 1.2436, 1e-4); near(d.vcrAcPk, 114.05, 0.01);
  near(m.zvsDeadTime({ coss: 100e-12, vin: 400, imPk: d.imPk }), 82.56e-9, 0.01e-9);
  near(m.lmMaxForZvs({ tDead: 200e-9, coss: 100e-12, fs: 100e3 }), 1.25e-3, 1e-9);
  near(m.chargeDeltaV({ pin: 200, vin: 400, cr: 24.5e-9, fs: 100e3 }), 204.08, 0.01);
});

test('quasi-resonant: ZCS buck and flyback valley switching', () => {
  const s = m.zcsBuck({ vin: 24, io: 4, lr: 1.6e-6, cr: 100e-9 });
  near(s.z0, 4); near(s.iMax, 6); near(s.iPeak, 10); near(s.vPeak, 48);
  near(s.f0, 397887, 1); near(s.t1, 0.26667e-6, 1e-11); near(s.tZero, 1.8152e-6, 1e-10);
  assert.equal(s.ok, true);
  const over = m.zcsBuck({ vin: 24, io: 8, lr: 1.6e-6, cr: 100e-9 });
  assert.equal(over.ok, false); near(over.iMin, 2);
  const wave = m.zcsWave({ vin: 24, io: 4, lr: 1.6e-6, cr: 100e-9 });
  near(wave[0][1], 0); near(wave.at(-1)[1], 0);
  near(Math.max(...wave.map((p) => p[1])), 10, 0.05);
  near(m.zcsCharge({ vin: 24, io: 4, lr: 1.6e-6, cr: 100e-9 }), 10.916e-6, 0.001e-6);
  near(m.zcsFreq({ vin: 24, vo: 12, io: 4, lr: 1.6e-6, cr: 100e-9 }), 183212, 5);
  near(m.zcsFreq({ vin: 24, vo: 12, io: 2, lr: 1.6e-6, cr: 100e-9 }), 131905, 5);
  near(m.zcsFreq({ vin: 24, vo: 12, io: 1, lr: 1.6e-6, cr: 100e-9 }), 81654, 5);
  assert.equal(m.zcsFreq({ vin: 24, vo: 12, io: 8, lr: 1.6e-6, cr: 100e-9 }), 0);
  const v = m.valley({ vin: 325, vor: 100, cd: 80e-12, lp: 600e-6, fsw: 65e3 });
  near(v.vValley, 225); near(v.tValley, 688.3e-9, 0.1e-9);
  near(v.lossValley, 0.131625); near(v.lossFlat, 0.274625); near(v.lossPeak, 0.469625);
  near(m.valley({ vin: 100, vor: 150, cd: 80e-12, lp: 600e-6, fsw: 65e3 }).lossValley, 0); // 反射電壓夠高：完整 ZVS
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'res-soft-loss': 2.4,            // 12 µJ × 200 kHz
    'res-soft-energy': 14.4,         // 0.5 × 80 pF × 360000
    'res-psfb-icrit': 2.8284,        // √8
    'res-psfb-dloss': 15,            // 2 × 15 µH × 20 A × 100 kHz ÷ 400 V
    'res-pcm-ratio': -0.6,           // −0.75 ÷ 1.25
    'res-pcm-min': 1.25,             // 2.5 ÷ 2
    'res-tank-fr': 125.823,          // 1 ÷ (2π × 1.26491 µs)
    'res-tank-z0': 31.6228,          // √1000
    'res-tank-fp': 51.367,           // 125.823 ÷ √6
    'res-llc-gain-rac': 116.722,     // 1152 ÷ π²
    'res-llc-gain-m': 1.14954,       // 2.56 ÷ √4.95944
    'res-llc-gain-noload': 0.869565, // 20 ÷ 23
    'res-llc-design-n': 16.25,       // 390 ÷ 24
    'res-llc-design-cr': 39.7887,    // 1 ÷ (2π × 80 kHz × 50 Ω)
    'res-llc-design-dead': 80,       // 96 nC ÷ 1.2 A
    'res-llc-control-dv': 250,       // 300 ÷ 1.2
    'res-llc-control-slope': -0.48,  // −0.5 × 0.02 × 48
    'res-qrc-imax': 9.6,             // 48 ÷ 5
    'res-qrc-ipk': 14.6,             // 5 + 9.6
    'res-qrc-valley': 81,            // 1.62 µJ × 50 kHz
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, Math.max(1e-6, Math.abs(value) * 1e-4));
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
  // 斜率補償圖解：只有補償斜率真的等於下降斜率時，才能說「下一個週期就歸零」
  const pcm = (d, k) => LABS['res-pcm'].compute({ d, k }).status[1];
  assert.ok(pcm(0.6, 1).startsWith('補償斜率等於下降斜率'));
  for (const [d, k] of [[0.1, 0.85], [0.1, 0.95], [0.3, 1.05]]) assert.ok(!pcm(d, k).startsWith('補償斜率等於下降斜率'), `d=${d}, k=${k}`);
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs and exercises list the same lessons in the same order');
});

// 多階變流器章的模型測試（node:test）。
// 每個模型函式都和手算值核對；每一題計算題的答案都和這裡手寫的數字比對；每個互動圖解都通過 sweepLab。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../mlv/model.js';
import { LABS, FEATURED } from '../mlv/labs.js';
import { exercises } from '../mlv/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('levels, step voltage and edge rate', () => {
  near(m.stepVoltage(800, 2), 800); near(m.stepVoltage(800, 3), 400); near(m.stepVoltage(800, 5), 200);
  assert.equal(m.lineLevels(2), 3); assert.equal(m.lineLevels(3), 5); assert.equal(m.lineLevels(5), 9);
  near(m.edgeRate(800, 50e-9), 16e9); near(m.edgeRate(400, 50e-9), 8e9);      // 16 與 8 kV/µs
});

test('ripple and inductor: the lesson example (800 V, 20 kHz, 10 A)', () => {
  near(m.inductorFor({ vstep: 800, ripple: 10, fEff: 20000 }), 1.0e-3);       // 兩階
  near(m.inductorFor({ vstep: 400, ripple: 10, fEff: 20000 }), 0.5e-3);       // I 型、T 型三階
  near(m.inductorFor({ vstep: 400, ripple: 10, fEff: 40000 }), 0.25e-3);      // 飛跨電容三階
  near(m.rippleMax({ vstep: 800, l: 1e-3, fEff: 20000 }), 10);
  // 直接用伏秒驗算：兩階 d = 0.5，電感電壓 400 V 持續 25 µs。
  near(m.rippleAt({ vstep: 800, l: 1e-3, fEff: 20000, d: 0.5 }), 400 * 25e-6 / 1e-3);
  near(m.rippleAt({ vstep: 400, l: 1e-3, fEff: 20000, d: 0.25 }), 3.75);      // 400 × 0.25 × 0.75 ÷ 20
  near(m.rippleAt({ vstep: 400, l: 1e-3, fEff: 20000, d: 0 }), 0);
  assert.deepEqual(m.bandOf(0.25, 3), { band: 0, d: 0.5 });
  assert.deepEqual(m.bandOf(0.75, 3), { band: 1, d: 0.5 });
  assert.deepEqual(m.bandOf(1, 3), { band: 1, d: 1 });
  assert.deepEqual(m.bandOf(0.5, 2), { band: 0, d: 0.5 });
});

test('NPC leg: states, paths and blocking voltages', () => {
  const p = m.npcLeg({ state: 'P', dir: 'out', vdc: 800 });
  assert.deepEqual(p.gates, ['S1', 'S2']); assert.deepEqual(p.path, ['S1', 'S2']);
  near(p.vout, 400); assert.deepEqual(p.block, { S1: 0, S2: 0, S3: 400, S4: 400 });
  const o = m.npcLeg({ state: 'O', dir: 'out', vdc: 800 });
  assert.deepEqual(o.path, ['上鉗位二極體', 'S2']); near(o.vout, 0); assert.deepEqual(o.block, { S1: 400, S2: 0, S3: 0, S4: 400 });
  assert.deepEqual(m.npcLeg({ state: 'O', dir: 'in', vdc: 800 }).path, ['S3', '下鉗位二極體']);
  const n = m.npcLeg({ state: 'N', dir: 'in', vdc: 800 });
  assert.deepEqual(n.path, ['S3', 'S4']); near(n.vout, -400); near(n.worst, 400);
  // 每個正常狀態都剛好兩顆元件導通，關斷元件的電壓加起來等於直流電壓。
  for (const state of ['P', 'O', 'N']) for (const dir of ['out', 'in']) {
    const r = m.npcLeg({ state, dir, vdc: 800 });
    assert.equal(r.path.length, 2);
    near(Object.values(r.block).reduce((a, b) => a + b, 0), 800);
  }
  // 內管先關：S2 一顆擋整個直流電壓。
  const bad = m.npcLeg({ state: 'bad', dir: 'out', vdc: 800 });
  near(bad.block.S2, 800); near(bad.worst, 800); near(bad.vout, -400);
  near(m.npcLeg({ state: 'bad', dir: 'in', vdc: 800 }).worst, 400);
  near(m.overshoot(30e-9, 2e9), 60); near(m.overshoot(80e-9, 2e9), 160);
});

test('I-type against T-type loss: the lesson example', () => {
  near(m.conductionLoss({ type: 'i', ipk: 50, m: 0.9 }), 95.493, 1e-3);       // 2 × 1.5 × 50 × 2/π
  near(m.conductionLoss({ type: 't', ipk: 50, m: 0.9 }), 70.743, 1e-3);       // 50 × (1.9 × 0.45 + 3 × 0.18662)
  near(m.switchingLoss({ ipk: 50, fsw: 16000, e: 40e-6 }), 20.372, 1e-3);
  near(m.switchingLoss({ ipk: 50, fsw: 16000, e: 75e-6 }), 38.197, 1e-3);
  const a = m.legLoss({ ipk: 50, m: 0.9, fsw: 16000 }), b = m.legLoss({ ipk: 50, m: 0.9, fsw: 32000 });
  near(a.totalI - a.totalT, 6.925, 2e-3);      // 16 kHz：T 型少約 7 W
  near(b.totalT - b.totalI, 10.900, 2e-3);     // 32 kHz：T 型多約 10.9 W
  near(m.crossoverFreq({ m: 0.9 }), 22215, 1);
  // 在交叉頻率上，兩者相等。
  const x = m.legLoss({ ipk: 37, m: 0.9, fsw: m.crossoverFreq({ m: 0.9 }) });
  near(x.totalI, x.totalT, 1e-9);
  // 調變比為零時輸出一直停在 O，兩種架構的導通損耗相同。
  near(m.conductionLoss({ type: 't', ipk: 50, m: 0 }), m.conductionLoss({ type: 'i', ipk: 50, m: 0 }));
});

test('flying capacitor: pole voltage, ripple, drift and waveform', () => {
  assert.deepEqual(m.fcPole({ s1: 1, s2: 1, vdc: 800, vcf: 400 }), { vout: 800, cap: 0, vOuterOff: 400, vInnerOff: 400 });
  assert.deepEqual(m.fcPole({ s1: 1, s2: 0, vdc: 800, vcf: 400 }), { vout: 400, cap: 1, vOuterOff: 400, vInnerOff: 400 });
  assert.deepEqual(m.fcPole({ s1: 0, s2: 1, vdc: 800, vcf: 400 }), { vout: 400, cap: -1, vOuterOff: 400, vInnerOff: 400 });
  near(m.fcPole({ s1: 0, s2: 0, vdc: 800, vcf: 400 }).vout, 0);
  near(m.fcPole({ s1: 1, s2: 0, vdc: 800, vcf: 0 }).vOuterOff, 800);          // 未預充：外側擋全壓
  near(m.fcPole({ s1: 1, s2: 0, vdc: 800, vcf: 550 }).vout, 250);
  near(m.fcRipple({ i: 30, d: 0.3, ts: 50e-6, c: 100e-6 }), 4.5);
  near(m.fcRipple({ i: 30, d: 0.5, ts: 50e-6, c: 100e-6 }), 7.5);
  near(m.fcRipple({ i: 30, d: 0.7, ts: 50e-6, c: 100e-6 }), 4.5);
  near(m.fcDriftRate({ i: 30, d1: 0.31, d2: 0.30, c: 100e-6 }), 3000, 1e-6);
  for (const d of [0.1, 0.3, 0.5, 0.7, 0.95]) {
    const w = m.fcWave({ i: 30, d, ts: 50e-6, c: 100e-6, vcf: 400 });
    near(w.pp, m.fcRipple({ i: 30, d, ts: 50e-6, c: 100e-6 }), 1e-9);
    near(w.points[0][1], w.points[w.points.length - 1][1], 1e-9);             // 一個週期後回到原值
    near(w.points[w.points.length - 1][0], 100e-6, 1e-12);                     // 兩個週期
    const ys = w.points.map((p) => p[1]);
    near((Math.max(...ys) + Math.min(...ys)) / 2, 400, 1e-9);
  }
  near(m.fcWave({ i: 30, d: 0.3, ts: 50e-6, c: 100e-6, vcf: 400, shifted: false }).pp, 0);
});

test('neutral point: drift, third-harmonic current and ripple', () => {
  near(m.npDrift({ inp: 2, cUp: 2000e-6, cDn: 2000e-6, dt: 0.1 }), 50);
  near(m.npDrift({ inp: 1, cUp: 1000e-6, cDn: 1000e-6, dt: 0.01 }), 5);
  near(m.npThirdAmp({ m: 0.9, ipk: 30, phiDeg: 0 }), 13.751, 1e-3);           // (2/π) × 0.9 × 30 × 0.8
  near(m.npThirdAmp({ m: 0.9, ipk: 30, phiDeg: 30 }), 15.753, 2e-3);
  near(m.npThirdAmp({ m: 0.9, ipk: 30, phiDeg: 60 }), 19.140, 2e-3);
  near(m.npThirdAmp({ m: 0.9, ipk: 30, phiDeg: 90 }), 20.626, 1e-3);          // (2/π) × 0.9 × 30 × 1.2
  near(m.npRippleAmp({ i3: 13.751, f: 50, cUp: 2000e-6, cDn: 2000e-6 }), 3.6475, 1e-3);
  // 用另一條路核對三倍頻公式：直接把一個週期的中點電流做傅立葉分析。
  for (const [mi, phiDeg] of [[0.9, 0], [0.6, 30], [1, 60], [0.9, 90]]) {
    let re = 0, im = 0, mean = 0;
    const N = 3600;
    for (let k = 0; k < N; k++) {
      const thetaDeg = 360 * k / N, i = m.npCurrent({ m: mi, ipk: 30, phiDeg, thetaDeg });
      re += i * Math.cos(3 * thetaDeg * Math.PI / 180); im += i * Math.sin(3 * thetaDeg * Math.PI / 180); mean += i;
    }
    near(2 * Math.hypot(re, im) / N, m.npThirdAmp({ m: mi, ipk: 30, phiDeg }), 1e-3);
    near(mean / N, 0, 1e-9);                                                  // 對稱運轉時平均為零
  }
  // 三相電流相加為零，所以全停在 O（m = 0）時中點電流為零。
  near(m.npCurrent({ m: 0, ipk: 30, phiDeg: 20, thetaDeg: 77 }), 0, 1e-9);
  const w = m.npWave({ vdc: 800, inp: 2, i3: 0, f: 50, cUp: 2000e-6, cDn: 2000e-6, t: 0.1 });
  near(w.up, 450); near(w.down, 350);
  // 手算：5 A × 0.2 s ÷ 1000 µF = 1000 V，超過半個直流電壓；電容電壓和固定在 800 V，所以停在 800 V 與 0 V。
  const far = m.npWave({ vdc: 800, inp: 5, i3: 0, f: 50, cUp: 500e-6, cDn: 500e-6, t: 0.2 });
  near(far.up, 800); near(far.down, 0);
});

test('cascaded H-bridge and modular multilevel', () => {
  assert.deepEqual(m.chb({ cells: 5, vCell: 900, fsw: 1000 }), { phaseLevels: 11, lineLevels: 21, vPeak: 4500, fEff: 10000, switches: 60, sources: 15 });
  assert.deepEqual(m.chb({ cells: 1, vCell: 400, fsw: 10000 }), { phaseLevels: 3, lineLevels: 5, vPeak: 400, fEff: 20000, switches: 12, sources: 3 });
  assert.equal(m.nearestLevel({ m: 1, n: 5, theta: Math.PI / 2 }), 5);
  assert.equal(m.nearestLevel({ m: 0.9, n: 5, theta: Math.PI / 2 }), 4);       // 4.5 取較低的一階
  assert.equal(m.nearestLevel({ m: 1, n: 5, theta: -Math.PI / 2 }), -5);
  assert.equal(m.nearestLevel({ m: 1, n: 5, theta: 0 }), 0);
  assert.equal(m.nearestLevel({ m: 1, n: 5, theta: Math.asin(0.31) }), 2);     // 1.55 → 2
  assert.deepEqual(m.mmc({ vdc: 20000, n: 10, idc: 600, iacPk: 500 }), { vSm: 2000, levels: 11, armDc: 200, armPeak: 450, modules: 60, switches: 120 });
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'mlv-why-levels': 13,
    'mlv-why-induct': 1.5,
    'mlv-npc-spike': 620,
    'mlv-tnpc-cond': 58.501,
    'mlv-tnpc-cross': 20.106,
    'mlv-fc-ripple': 4,
    'mlv-fc-drift': 5,
    'mlv-balance-drift': 40,
    'mlv-balance-ripple': 4.421,
    'mlv-chb-mmc-feff': 7.2,
    'mlv-chb-mmc-arm': 700,
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 1e-3);
});

test('every lesson has exercises of both kinds', () => {
  for (const [lesson, list] of Object.entries(exercises)) {
    assert.ok(list.some((e) => e.type === 'number'), lesson + ' has a number exercise');
    assert.ok(list.some((e) => e.type === 'choice'), lesson + ' has a choice exercise');
  }
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
});

test('lab defaults reproduce the lesson examples', () => {
  const text = (lab, values) => Object.fromEntries(lab.compute(values).readouts);
  const why = text(LABS['mlv-why'], { vdc: 800, fsw: 20, ripple: 10, edge: 50, kind: 'npc' });
  assert.equal(why['兩階所需電感'], '1.00 mH'); assert.equal(why['三階所需電感'], '0.50 mH');
  assert.equal(text(LABS['mlv-why'], { vdc: 800, fsw: 20, ripple: 10, edge: 50, kind: 'fc' })['三階所需電感'], '0.25 mH');
  const fc = text(LABS['mlv-fc'], { i: 30, d: 0.3, c: 100, fsw: 20, shift: 'on' });
  assert.equal(fc['電容漣波（峰對峰）'], '4.5 V'); assert.equal(fc['輸出漣波頻率'], '40 kHz');
  const np = text(LABS['mlv-balance'], { inp: 2, i3: 0, c: 2000, t: 100, bal: 'off' });
  assert.equal(np['觀察時間內的平均漂移'], '50.0 V'); assert.equal(np['上電容最高'], '450.0 V');
  const chb = text(LABS['mlv-chb-mmc'], { cells: 5, vcell: 900, fsw: 1, m: 1 });
  assert.equal(chb['輸出等效頻率'], '10.0 kHz'); assert.equal(chb['相電壓可達的峰值'], '4.50 kV');
  assert.equal(LABS['mlv-npc'].compute({ vdc: 800, state: 'bad', dir: 'out' }).status[0], 'bad');
  assert.equal(LABS['mlv-tnpc'].compute({ ipk: 50, fsw: 16, m: 0.9 }).status[0], 'ok');
  assert.equal(LABS['mlv-tnpc'].compute({ ipk: 50, fsw: 32, m: 0.9 }).status[0], 'bad');
});

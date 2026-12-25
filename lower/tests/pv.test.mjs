// 下冊 CH05 太陽能變流器：模型、練習題與互動圖解的測試（node:test）。
// 模型函式用手算值核對；每一題計算題的答案和這裡手寫的數字比對；每個圖解掃過整個參數範圍。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../pv/model.js';
import { LABS, FEATURED } from '../pv/labs.js';
import { exercises } from '../pv/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('cell model: end points, irradiance and temperature', () => {
  const stc = m.pvParams({});
  near(stc.iph, 10); near(stc.voc, 40);
  near(m.pvCurrent(0, stc), 10, 1e-6); near(m.pvCurrent(40, stc), 0, 1e-9);
  // 照度減半：電流減半，Voc 少 2.4 × ln 2 = 1.6636 V
  const half = m.pvParams({ g: 500 });
  near(half.iph, 5); near(half.voc, 38.3364, 1e-4);
  // 65 °C：Voc × (1 − 0.003 × 40)，電流 × (1 + 0.0005 × 40)
  const hot = m.pvParams({ t: 65 });
  near(hot.voc, 35.2); near(hot.iph, 10.2);
  near(m.pvParams({ t: -10 }).voc, 44.2);
  // 三分之一片：電壓與 a 都是三分之一
  const third = m.pvParams({ frac: 1 / 3 });
  near(third.voc, 40 / 3); near(third.a, 0.8); near(third.iph, 10);
  assert.deepEqual(m.pvParams({ g: 0 }), { iph: 0, voc: 0, a: 2.4, i0: 0 });
  near(m.pvCurrent(10, m.pvParams({ g: 0 })), 0);
});
test('maximum power point: x + ln(1 + x) = Voc/a solved by hand', () => {
  // Voc/a = 16.6667 → x = 13.9612（13.9612 + ln 14.9612 = 16.6667）
  const q = m.pvMpp(m.pvParams({}));
  near(q.vmp, 2.4 * 13.9612, 1e-3); near(q.imp, 10 * 13.9612 / 14.9612, 1e-3);
  near(q.pmp, 312.67, 0.01); near(q.ff, 0.7817, 1e-4);
  near(q.vmp / 2.4 + Math.log(1 + q.vmp / 2.4), 40 / 2.4, 1e-9);
  // 兩側都比峰頂低
  const p = m.pvParams({}), power = (v) => v * m.pvCurrent(v, p);
  assert.ok(power(q.vmp - 0.5) < q.pmp && power(q.vmp + 0.5) < q.pmp);
  near(m.pvMpp(m.pvParams({ g: 500 })).pmp, 148.59, 0.01);
  near(m.pvMpp(m.pvParams({ t: 65 })).pmp, 273.46, 0.01);
  assert.deepEqual(m.pvMpp(m.pvParams({ g: 0 })), { vmp: 0, imp: 0, pmp: 0, ff: 0 });
});
test('fill factor, temperature coefficient and array ratings', () => {
  near(m.fillFactor({ voc: 40, isc: 10, vmp: 32, imp: 9 }), 0.72);
  near(m.atTemp(40, -0.003, 65), 35.2); near(m.atTemp(33.5, -0.0035, 70), 28.22375);
  const a = m.arrayRating({ vmp: 33.5, imp: 9.33, series: 12, parallel: 2 });
  near(a.v, 402); near(a.i, 18.66); near(a.p, 7501.32, 1e-6);
});
test('partial shading: bypass diodes give two power peaks', () => {
  const full = m.shadedModule({});
  assert.equal(full.peaks.length, 1); near(full.best.p, 312.67, 0.01); near(full.voc, 40); near(full.isc, 10);
  // 一段剩 40%：低電壓的峰是兩段亮的，正好是整片的三分之二
  const s = m.shadedModule({ shade: 0.4 });
  assert.equal(s.peaks.length, 2);
  near(s.peaks[0].p, 312.67 * 2 / 3, 0.01); near(s.peaks[0].v, 33.507 * 2 / 3, 0.01); near(s.peaks[0].i, 9.3316, 1e-3);
  near(s.peaks[1].p, 138.6, 0.1); near(s.peaks[1].v, 35.45, 0.02); near(s.peaks[1].i, 3.909, 0.005);
  assert.equal(s.best, s.peaks[0]);
  // 剩 80% 時，高電壓的峰反而比較高
  const mild = m.shadedModule({ shade: 0.8 });
  assert.equal(mild.best, mild.peaks[1]); near(mild.best.p, 268.7, 0.1);
  // 串聯電壓：電流超過某一段的光電流，那一段就被旁路（電壓 0）
  near(m.seriesVoltage(s.units, 0), s.voc, 1e-9);
  near(m.seriesVoltage(s.units, 5), 2 * 0.8 * Math.log1p(5 / s.units[0].i0), 1e-9);
  const curve = m.seriesCurve(s.units, 20);
  for (let k = 1; k < curve.length; k++) assert.ok(curve[k].v >= curve[k - 1].v && curve[k].i <= curve[k - 1].i);
});
test('shaded string: one tracker against one tracker per module', () => {
  const r = m.shadedString({ n: 10, shaded: 3, ratio: 0.4 });
  near(r.best.p, 7 * 312.673, 0.05);              // 3 片暗的被旁路
  near(r.each, 7 * 312.673 + 3 * 116.878, 0.05);  // 每片各自追蹤
  near(r.lossRatio, 0.138, 1e-3);
  near(r.peaks[1].p, 1399, 1);
  near(m.shadedString({ n: 10, shaded: 0, ratio: 0.4 }).lossRatio, 0, 1e-6);
});
test('perturb and observe: step size, steady oscillation and irradiance ramp', () => {
  near(m.powerSlope({ v: 30, i: 9, didv: -0.2 }), 3); near(m.powerSlope({ v: 30, i: 9, didv: -0.3 }), 0);
  near(m.oscLoss({ k: 1.13, step: 1 }), 0.565);
  const one = m.perturbObserve({ step: 1 });
  assert.equal(one.reachStep, 5);                 // 26 → 31 V，峰值在 31.95 V
  assert.deepEqual([...new Set(one.trace.slice(46, 70).map((s) => s.v))].sort(), [31, 32, 33]);
  near(one.steadyLoss, 0.58, 0.01); near(one.steadyLossRatio, 0.0039, 1e-4);
  near(one.trace[0].vmp, 31.95, 0.005); near(one.trace[0].pmp, 148.59, 0.01);
  const big = m.perturbObserve({ step: 3 }), small = m.perturbObserve({ step: 0.2 });
  assert.equal(big.reachStep, 2); assert.equal(small.reachStep, 24);
  near(big.steadyLoss, 5.93, 0.01); near(small.steadyLoss, 0.026, 0.001);
  assert.ok(big.steadyLoss > 9 * one.steadyLoss && small.efficiency < one.efficiency);
  // 照度每步 +10 W/m²：基本規則走偏，扣掉照度變化後不會
  const fooled = m.perturbObserve({ step: 0.5, ramp: 10 }), fixed = m.perturbObserve({ step: 0.5, ramp: 10, fix: true });
  near(fooled.rampMaxDev, 5.9, 0.05); near(fixed.rampMaxDev, 0.7, 0.05);
  near(Math.min(...fooled.trace.filter((s) => s.k >= 70).map((s) => s.v)), 26.5, 1e-9);  // 從 32 V 一路走到 26.5 V
  near(fooled.trace.at(-1).g, 800); assert.ok(fixed.efficiency > fooled.efficiency && fixed.efficiency <= 1);
  assert.deepEqual(m.perturbObserve({ step: 1, fix: true }).trace.map((s) => s.v), one.trace.map((s) => s.v));
});
test('string sizing window and boost duty', () => {
  const base = { ...m.PANEL, tCold: -10, tHot: 70, vMax: 1000, mpptMin: 500 };
  const w = m.stringWindow({ n: 20, ...base });
  near(w.vocColdEach, 44.2); near(w.vmpHotEach, 28.22375); near(w.vocCold, 884); near(w.vmpHot, 564.475);
  assert.deepEqual([w.nMax, w.nMin, w.tooHigh, w.tooLow], [22, 18, false, false]);
  assert.equal(m.stringWindow({ n: 17, ...base }).tooLow, true);   // 17 × 28.22 = 479.8 V
  assert.equal(m.stringWindow({ n: 23, ...base }).tooHigh, true);  // 23 × 44.2 = 1016.6 V
  assert.equal(m.stringWindow({ n: 18, ...base }).tooLow, false);
  assert.equal(m.stringWindow({ n: 22, ...base }).tooHigh, false);
  // 剛好整除時不能因為浮點誤差少算一片：25 片 × 40 V = 1000 V
  assert.equal(m.stringWindow({ n: 25, voc: 40, vmp: 30, betaVoc: 0, betaVmp: 0, tCold: 25, tHot: 25, vMax: 1000, mpptMin: 600 }).nMax, 25);
  assert.equal(m.stringWindow({ n: 25, voc: 40, vmp: 30, betaVoc: 0, betaVmp: 0, tCold: 25, tHot: 25, vMax: 1000, mpptMin: 600 }).nMin, 20);
  near(m.boostDuty({ vin: 280, vout: 400 }), 0.3);
});
test('common-mode voltage and leakage current estimates', () => {
  const at = (aHigh, bHigh) => m.bridgeState({ aHigh, bHigh, vdc: 400 });
  assert.deepEqual([at(true, false).vab, at(true, false).vcm], [400, 200]);
  assert.deepEqual([at(false, true).vab, at(false, true).vcm], [-400, 200]);
  assert.deepEqual([at(true, true).vab, at(true, true).vcm], [0, 400]);
  assert.deepEqual([at(false, false).vab, at(false, false).vcm], [0, 0]);
  near(m.capCurrent({ c: 100e-9, dv: 200, dt: 20e-6 }), 1);
  const uni = m.leakage({ cNf: 100, vdc: 400, fsKhz: 16, mode: 'uni' });
  near(uni.jump, 200); near(uni.edges, 32000); near(uni.charge, 20e-6); near(uni.hfAvg, 0.64);
  near(uni.lfRms, 0.003613, 1e-6);                // 2π × 50 × 100 nF × 115 V
  const fixed = m.leakage({ cNf: 100, vdc: 400, fsKhz: 16, mode: 'fixed' });
  near(fixed.hfAvg, 0); near(fixed.lfRms, uni.lfRms);
});
test('islanding, ride-through and reactive headroom', () => {
  near(m.islandVoltage({ v: 230, pInv: 3, pLoad: 2.4 }), 257.15, 0.005);
  near(m.islandVoltage({ v: 230, pInv: 3, pLoad: 2.9 }), 233.93, 0.005);
  near(m.islandVoltage({ v: 230, pInv: 3, pLoad: 3 }), 230);
  // 非偵測區的邊界：110% 與 85%
  near(m.islandVoltage({ v: 1, pInv: 3, pLoad: 3 / 1.21 }), 1.1); near(m.islandVoltage({ v: 1, pInv: 3, pLoad: 3 / 0.7225 }), 0.85);
  const load = m.rlcLoad({ r: 10, l: 0.1, c: 100e-6 });
  near(load.f0, 50.329, 0.001); near(load.q, 0.31623, 1e-5);
  const dip = m.rideThrough({ k: 2, dip: 0.3 });
  near(dip.iq, 0.6); near(dip.id, 0.8);
  assert.deepEqual(m.rideThrough({ k: 2, dip: 0.6 }), { iq: 1, id: 0 });
  near(m.reactiveRoom({ s: 5, p: 4 }), 3); near(m.reactiveRoom({ s: 5, p: 6 }), 0);
});
test('loss model and weighted efficiencies', () => {
  const loss = { p0: 0.006, k1: 0.01, k2: 0.015 }, eta = (load) => m.lossEfficiency({ load, ...loss });
  near(eta(1), 1 / 1.031); near(eta(0.5), 0.5 / 0.51475); near(eta(0.05), 0.05 / 0.0565375);
  const peak = m.peakEfficiency(loss);
  near(peak.load, 0.632456, 1e-6); near(peak.eta, 0.971842, 1e-6); near(eta(peak.load), peak.eta);
  assert.ok(eta(0.6) < peak.eta && eta(0.66) < peak.eta);
  for (const w of [m.EU_WEIGHTS, m.CEC_WEIGHTS]) near(w.reduce((sum, [, x]) => sum + x, 0), 1);
  assert.deepEqual(m.EU_WEIGHTS.map(([load]) => load), [0.05, 0.1, 0.2, 0.3, 0.5, 1]);
  assert.deepEqual(m.CEC_WEIGHTS.map(([load]) => load), [0.1, 0.2, 0.3, 0.5, 0.75, 1]);
  // 手算：0.026531 + 0.055996 + 0.124640 + 0.096665 + 0.466246 + 0.193986
  near(m.weightedEfficiency(eta, m.EU_WEIGHTS), 0.964064, 2e-6);
  // 手算：0.037331 + 0.047939 + 0.115998 + 0.203982 + 0.514938 + 0.048497
  near(m.weightedEfficiency(eta, m.CEC_WEIGHTS), 0.968685, 2e-6);
  near(m.weightedEfficiency(() => 0.97, m.EU_WEIGHTS), 0.97);
});
test('Z-source: boost factor, capacitor voltage and the simple-boost limit', () => {
  const z = m.zSource({ vin: 300, d0: 0.2 });
  near(z.b, 5 / 3); near(z.vLink, 500); near(z.vc, 400, 1e-9); near(z.mMax, 0.8); near(z.gainMax, 4 / 3); near(z.vPhaseMax, 200, 1e-9);
  near(2 * z.vc - 300, z.vLink, 1e-9);            // 直流鏈峰值 = 2Vc − Vin
  const none = m.zSource({ vin: 400, d0: 0 });
  assert.deepEqual([none.b, none.vc, none.vPhaseMax], [1, 400, 200]);
  const g = m.zSourceForGain({ gain: 1.555 });
  near(g.m, 1.555 / 2.11); near(g.d0, 1 - 1.555 / 2.11); near(g.b, 2.11);
  const back = m.zSource({ vin: 400, d0: g.d0 });
  near(back.gainMax, 1.555, 1e-9); near(back.vLink, 844, 1e-9); near(back.vc, 622, 0.05); near(back.vPhaseMax, 311, 1e-9);
});
test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'pv-curve-ff': 314.5 / 405,          // 0.7765
    'pv-curve-voc-hot': 35.2,
    'pv-mppt-slope': 5.4,
    'pv-mppt-osc': 3,
    'pv-arch-nmax': 28,                  // 1500 ÷ 53.376 = 28.1
    'pv-arch-nmin': 27,                  // 860 ÷ 33.0 = 26.06
    'pv-arch-duty': 0.25,
    'pv-transformerless-avg': 1080,      // 27 µC × 40000
    'pv-transformerless-lf': 7.22566,    // 2π × 50 × 200 nF × 115 V
    'pv-grid-code-island': 241.226,      // 230 × √1.1
    'pv-grid-code-eu': 96.72,
    'pv-grid-code-lvrt': 0.6,
    'pv-zsource-link': 500,
    'pv-zsource-vc': 425,
    'pv-zsource-phase': 375,
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 1e-3);
  for (const list of Object.values(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'));
  }
});
test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
});
test('lab statuses describe what the model shows', () => {
  const run = (id, v) => { const lab = LABS[id]; const base = {}; for (const k of lab.knobs) base[k[0]] = k[5]; for (const c of lab.choices || []) base[c[0]] = c[2][0][0]; return lab.compute({ ...base, ...v }); };
  assert.equal(run('pv-curve', {}).status[0], 'ok');
  assert.equal(run('pv-curve', { shade: 40 }).status[0], 'bad');
  assert.deepEqual(run('pv-curve', {}).readouts.map((r) => r[1]), ['10.00 A', '40.0 V', '33.5 V、9.33 A', '313 W', '0.78']);
  assert.equal(run('pv-mppt', {}).status[0], 'ok');
  assert.equal(run('pv-mppt', { step: 3 }).status[0], 'bad');
  assert.equal(run('pv-mppt', { step: 0.2 }).status[0], 'idle');
  assert.equal(run('pv-mppt', { step: 0.4, ramp: 10 }).status[0], 'bad');
  assert.equal(run('pv-arch', {}).status[0], 'ok');
  assert.equal(run('pv-arch', { n: 23 }).status[0], 'bad');
  assert.equal(run('pv-arch', { n: 17 }).status[0], 'bad');
  assert.equal(run('pv-arch', { cls: '1500', n: 32 }).status[0], 'ok');
  assert.match(run('pv-arch', { cls: '1500', tCold: -30, tHot: 85 }).status[1], /沒有可用的片數/);
  assert.equal(run('pv-transformerless', {}).status[0], 'bad');
  assert.equal(run('pv-transformerless', { mode: 'fixed' }).status[0], 'ok');
  // 直流鏈的下限高於 230 V 電網的峰值 325 V；最小的組合是 2 × 4000 × 10 nF × 165 V = 13.2 mA
  assert.ok(LABS['pv-transformerless'].knobs.find((k) => k[0] === 'vdc')[2] > Math.SQRT2 * 230);
  assert.equal(run('pv-transformerless', { c: 10, vdc: 330, fs: 4 }).status[0], 'idle');
  assert.equal(run('pv-transformerless', { c: 10, vdc: 330, fs: 4 }).readouts[2][1], '13 mA');
  assert.equal(run('pv-transformerless', {}).readouts[2][1], '640 mA');
  assert.deepEqual(run('pv-grid-code', {}).readouts.slice(0, 3).map((r) => r[1]), ['97.18%（63% 負載）', '96.41%', '96.87%']);
  assert.equal(run('pv-grid-code', { p0: 2 }).status[0], 'bad');
  assert.match(run('pv-grid-code', { p0: 2 }).status[1], /固定損失讓輕載效率掉得快/);
  // 固定損失最小、平方項最大：峰值在 √(0.1 ÷ 4) = 16% 負載，10% 負載（98.4%）比滿載（1 ÷ 1.043 = 95.9%）高，拖累的是重載
  assert.match(run('pv-grid-code', { p0: 0.1, k1: 0.2, k2: 4 }).status[1], /^平方項讓重載效率掉得快：峰值在 16% 負載，滿載只剩 95\.9%/);
  assert.equal(run('pv-grid-code', { p0: 0.3, k2: 0.2 }).status[0], 'idle');
  assert.match(run('pv-curve', { shade: 95 }).status[1], /還沒有分出第二個峰/);
  // 開路電壓的變化分成溫度與照度兩份：100 W/m² 時 2.4 × ln 0.1 = −5.5 V 全部來自照度；65 °C 時 40 × (−0.003) × 40 = −4.8 V 全部來自溫度
  assert.match(run('pv-curve', { g: 100 }).status[1], /開路電壓低了 5\.5 V（溫度 0 V、照度 −5\.5 V）/);
  assert.match(run('pv-curve', { t: 65 }).status[1], /開路電壓低了 4\.8 V（溫度 −4\.8 V、照度 0 V）/);
  assert.match(run('pv-curve', {}).status[1], /開路電壓幾乎相同。/);
  assert.match(run('pv-curve', { g: 600, t: -10 }).status[1], /開路電壓高了 3\.0 V（溫度 \+4\.2 V、照度 −1\.2 V）/);  // 40 × 0.003 × 35 = 4.2；2.4 × ln 0.6 = −1.23
  assert.equal(run('pv-zsource', {}).status[0], 'ok');
  assert.equal(run('pv-zsource', { d0: 0 }).status[0], 'idle');
  assert.equal(run('pv-zsource', { d0: 0.4 }).status[0], 'bad');
});

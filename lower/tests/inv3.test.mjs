// 下冊 CH03 三相變流器：模型、練習題與互動圖解的測試。
// 每個模型函式都和手算值比對；每一題計算題的答案都列在 hand 裡，和手寫的數字比對；所有圖解通過 sweepLab。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../inv3/model.js';
import { LABS, FEATURED } from '../inv3/labs.js';
import { exercises } from '../inv3/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Clarke and Park: the worked example, a wrong angle, and the round trip', () => {
  const abc = m.threePhase(100, 30);
  near(abc[0], 86.603, 1e-3); near(abc[1], 0, 1e-9); near(abc[2], -86.603, 1e-3);
  const ab = m.clarke(abc);
  near(ab.alpha, 86.603, 1e-3); near(ab.beta, 50, 1e-9); near(ab.zero, 0, 1e-9);
  const aligned = m.park(ab, 30);
  near(aligned.d, 100, 1e-9); near(aligned.q, 0, 1e-9);
  // 座標落後 10 度：vd = 100 cos 10°，vq = +100 sin 10°；超前則 vq 為負
  near(m.abcToDq(abc, 20).d, 98.481, 1e-3); near(m.abcToDq(abc, 20).q, 17.365, 1e-3);
  near(m.abcToDq(abc, 40).q, -17.365, 1e-3);
  near(m.abcToDq(abc, -60).d, 0, 1e-9); near(m.abcToDq(abc, -60).q, 100, 1e-9);
  // 零序不影響 αβ；三相各加 25 V，zero = 25
  const shifted = m.clarke(abc.map((x) => x + 25));
  near(shifted.alpha, ab.alpha, 1e-9); near(shifted.beta, ab.beta, 1e-9); near(shifted.zero, 25, 1e-9);
  // 反轉換回到原值
  const back = m.inverseClarke(m.inversePark(aligned, 30));
  back.forEach((x, k) => near(x, abc[k], 1e-9));
  // 負序（反轉）在正轉座標上以兩倍頻旋轉：θ = 45° 時轉了 −90°
  const neg = m.abcToDq(m.threePhase(10, -45), 45);
  near(neg.d, 0, 1e-9); near(neg.q, -10, 1e-9);
});

test('three-phase SPWM: pole, line and the linear limits', () => {
  const s = m.spwmOutput({ vdc: 700, m: 0.889 });
  near(s.phasePeak, 311.15, 0.01); near(s.linePeak, 538.93, 0.01); near(s.lineRms, 381.08, 0.01);
  near(m.spwmOutput({ vdc: 600, m: 1 }).lineRms, 367.42, 0.01);
  const lim = m.linearLimit(700);
  near(lim.spwm.phasePeak, 350); near(lim.spwm.linePeak, 606.22, 0.01); near(lim.spwm.lineRms, 428.66, 0.01);
  near(lim.svpwm.phasePeak, 404.15, 0.01); near(lim.svpwm.linePeak, 700, 1e-9); near(lim.svpwm.lineRms, 494.97, 0.01);
  near(lim.gain, 1.1547, 1e-4);
  near(m.minVdc({ lineRms: 381, method: 'spwm' }), 622.17, 0.01);
  near(m.minVdc({ lineRms: 381, method: 'svpwm' }), 538.82, 0.01);
});

test('eight switch states: pole, neutral, phase and line voltages', () => {
  const at = (bits) => m.switchState([...bits].map(Number), 600);
  const s100 = at('100');
  assert.deepEqual(s100.pole, [300, -300, -300]);
  near(s100.neutral, -100); near(s100.phase[0], 400); near(s100.phase[1], -200); near(s100.phase[2], -200);
  assert.deepEqual(s100.line, [600, 0, -600]);
  near(at('110').neutral, 100); near(at('110').phase[0], 200); near(at('110').line[0], 0);
  near(at('011').phase[0], -400); near(at('011').line[0], -600);
  // 六個有效向量長 2Vdc/3、彼此相隔 60 度；兩個零向量在原點
  m.VECTORS.forEach((bits, k) => { near(at(bits).mag, 400, 1e-9); near(at(bits).angleDeg, 60 * k, 1e-9); });
  for (const zero of ['000', '111']) { near(at(zero).mag, 0, 1e-9); assert.deepEqual(at(zero).line, [0, 0, 0]); }
  near(at('000').neutral, -300); near(at('111').neutral, 300);
});

test('SVPWM dwell times: hand values, sectors and the inscribed circle', () => {
  const t = m.svpwmTimes({ vref: 311, thetaDeg: 20, vdc: 700, ts: 100 });
  assert.deepEqual([t.sector, t.first, t.second], [1, '100', '110']);
  near(t.t1, 49.46, 0.01); near(t.t2, 26.32, 0.01); near(t.t0, 24.22, 0.01);
  near(t.circle, 404.15, 0.01); near(t.edge, 410.38, 0.01);
  const s2 = m.svpwmTimes({ vref: 280, thetaDeg: 100, vdc: 600, ts: 200 });
  assert.deepEqual([s2.sector, s2.localDeg, s2.first, s2.second], [2, 40, '110', '010']);
  near(s2.t1, 55.29, 0.01); near(s2.t2, 103.91, 0.01); near(s2.t0, 40.80, 0.01);
  // 扇區交界：60 度時只剩向量 110 有時間
  const edge = m.svpwmTimes({ vref: 300, thetaDeg: 60, vdc: 600, ts: 100 });
  assert.deepEqual([edge.sector, edge.first], [2, '110']); near(edge.t2, 0, 1e-9); near(edge.t1, 75, 1e-9);
  assert.deepEqual([m.svpwmTimes({ vref: 1, thetaDeg: 359, vdc: 600, ts: 1 }).sector, m.svpwmTimes({ vref: 1, thetaDeg: -20, vdc: 600, ts: 1 }).second], [6, '100']);
  // 內切圓：扇區中央、長度 Vdc/√3 時 T0 剛好是 0；再長就做不出來；頂點方向可以到 2Vdc/3
  const full = m.svpwmTimes({ vref: 600 / Math.sqrt(3), thetaDeg: 30, vdc: 600, ts: 100 });
  near(full.t0, 0, 1e-9); assert.equal(full.feasible, true);
  assert.equal(m.svpwmTimes({ vref: 350, thetaDeg: 30, vdc: 600, ts: 100 }).feasible, false);
  assert.equal(m.svpwmTimes({ vref: 399, thetaDeg: 0, vdc: 600, ts: 100 }).feasible, true);
  near(m.svpwmTimes({ vref: 1, thetaDeg: 0, vdc: 600, ts: 100 }).edge, 400, 1e-9);
  // 伏秒平衡：兩個向量依時間加權後等於參考向量
  for (const thetaDeg of [5, 77, 143, 200, 266, 331]) {
    const d = m.svpwmTimes({ vref: 250, thetaDeg, vdc: 600, ts: 1 });
    const a = m.switchState([...d.first].map(Number), 600), b = m.switchState([...d.second].map(Number), 600);
    near(d.t1 * a.alpha + d.t2 * b.alpha, 250 * Math.cos((thetaDeg * Math.PI) / 180), 1e-9);
    near(d.t1 * a.beta + d.t2 * b.beta, 250 * Math.sin((thetaDeg * Math.PI) / 180), 1e-9);
  }
});

test('seven-segment SVPWM equals carrier PWM with min-max injection', () => {
  for (let thetaDeg = 0; thetaDeg < 360; thetaDeg += 7) {
    const duty = m.svpwmDuties({ vref: 311, thetaDeg, vdc: 700, ts: 1 });
    const c = m.commands({ m: 311 / 350, thetaDeg, method: 'minmax' });
    c.cmd.forEach((u, k) => near(duty[k], (1 + u) / 2, 1e-9));
  }
  // 第 1 扇區手算：A 相占空比 = (T1 + T2 + T0/2)/Ts
  const d = m.svpwmDuties({ vref: 311, thetaDeg: 20, vdc: 700, ts: 100 });
  near(d[0], 0.8789, 1e-4); near(d[1], 0.3843, 1e-4); near(d[2], 0.1211, 1e-4);
});

test('zero-sequence injection: hand values, and the line voltage never changes', () => {
  const c = m.commands({ m: 1.1, thetaDeg: 0, method: 'minmax' });
  near(c.v0, -0.275); c.cmd.forEach((u, k) => near(u, [0.825, -0.825, -0.825][k], 1e-9));
  near(m.commands({ m: 1, thetaDeg: 30, method: 'third' }).cmd[0], 0.8660, 1e-4);
  near(m.commands({ m: 1, thetaDeg: 0, method: 'third' }).cmd[0], 0.8333, 1e-4);
  const u = [0.6, 0.1, -0.7];
  near(m.zeroSequence('minmax', u), 0.05); near(m.zeroSequence('dpwmmax', u), 0.4); near(m.zeroSequence('dpwmmin', u), -0.3);
  near(m.zeroSequence('dpwm60', u), -0.3); near(m.zeroSequence('dpwm60', [0.7, -0.1, -0.6]), 0.3); near(m.zeroSequence('none', u), 0);
  for (const method of Object.keys(m.INJECTION_LIMIT)) for (const thetaDeg of [0, 17, 95, 180, 251, 333]) {
    const r = m.commands({ m: 0.9, thetaDeg, method });
    near(r.cmd[0] - r.cmd[1], r.raw[0] - r.raw[1], 1e-9); near(r.cmd[1] - r.cmd[2], r.raw[1] - r.raw[2], 1e-9);
    r.cmd.forEach((x) => assert.ok(Math.abs(x) <= 1 + 1e-9, method + ' stays inside the carrier at m = 0.9'));
  }
});

test('modulation statistics: linear limits, clamped angle and the switching-loss estimate', () => {
  const plain = m.modulationStats({ m: 1, method: 'none' });
  near(plain.peak, 1, 1e-4); near(plain.clampDeg, 0); near(plain.lossRatio, 1); near(plain.linePeakPerVdc, 0.8660, 1e-4);
  assert.equal(plain.saturated, false);
  assert.equal(m.modulationStats({ m: 1.05, method: 'none' }).saturated, true);
  for (const method of ['third', 'minmax']) {
    near(m.modulationStats({ m: 1, method }).peak, 0.8660, 1e-3);
    assert.equal(m.modulationStats({ m: 1.15, method }).saturated, false);
    assert.equal(m.modulationStats({ m: 1.16, method }).saturated, true);
  }
  near(m.modulationStats({ m: 2 / Math.sqrt(3), method: 'minmax' }).linePeakPerVdc, 1, 1e-4);   // 線電壓峰值 = Vdc
  // 不連續 PWM：每相 120 度不切換；損耗 = 1 − (休息區間內 |i| 的積分 ÷ 4)
  const loss = (method, phiDeg) => m.modulationStats({ m: 1, method, phiDeg }).lossRatio;
  near(m.modulationStats({ m: 1, method: 'dpwm60' }).clampDeg, 120); near(m.modulationStats({ m: 0.5, method: 'dpwmmax' }).clampDeg, 120);
  near(loss('dpwm60', 0), 0.5, 1e-3); near(loss('dpwm60', 30), 0.567, 1e-3); near(loss('dpwm60', 60), 0.75, 1e-3); near(loss('dpwm60', 90), 0.866, 1e-3);
  near(loss('dpwmmax', 0), 0.567, 1e-3); near(loss('dpwmmin', 0), 0.567, 1e-3);
  near(m.modulationStats({ m: 1, method: 'dpwm60' }).linePeakPerVdc, 0.8660, 1e-4);
  // 過調變：基波比線性公式小
  assert.ok(m.modulationStats({ m: 1.3, method: 'none' }).linePeakPerVdc < 1.3 * 0.866);
});

test('dq power: the 3/2 factor, the sign of Q, and the current limit', () => {
  const p = m.dqPower({ vd: 311, id: 20, iq: 0 });
  near(p.p, 9330); near(p.q, 0); near(p.pf, 1); near(p.iPeak, 20);
  near(m.dqPower({ vd: 311, id: 20, iq: -15 }).q, 6997.5); near(m.dqPower({ vd: 311, id: 20, iq: 15 }).q, -6997.5);
  near(m.dqPower({ vd: 300, vq: 40, id: 10, iq: 5 }).p, 4800); near(m.dqPower({ vd: 300, vq: 40, id: 10, iq: 5 }).q, -1650);
  // 和三相瞬時功率相加一致（任何角度都是常數）
  for (const thetaDeg of [0, 40, 155, 290]) {
    const v = m.threePhase(311, thetaDeg), i = m.inverseClarke(m.inversePark({ d: 20, q: -15 }, thetaDeg));
    near(v[0] * i[0] + v[1] * i[1] + v[2] * i[2], 9330, 1e-6);
  }
  // iq 為負：A 相電流落後 A 相電壓
  near(m.phaseCurrent({ id: 20, iq: 0 }, 0), 20); near(m.phaseCurrent({ id: 0, iq: -10 }, 90), 10); near(m.phaseCurrent({ id: 0, iq: -10 }, 0), 0);
  const c = m.currentForPower({ p: 10000, q: 3000, vd: 311 });
  near(c.id, 21.436, 1e-3); near(c.iq, -6.431, 1e-3);
  assert.deepEqual(m.limitVector({ id: 24, iq: 18, iMax: 30 }), { id: 24, iq: 18, limited: false });
  const lim = m.limitVector({ id: 40, iq: -30, iMax: 30 });
  near(lim.id, 24); near(lim.iq, -18); assert.equal(lim.limited, true);
});

test('dq current loop: coupling, PI design and the delay margin', () => {
  const c = m.coupling({ freq: 50, L: 0.002, id: 20, iq: 10 });
  near(c.wL, 0.62832, 1e-5); near(c.qTerm, 12.566, 1e-3); near(c.dTerm, -6.283, 1e-3);
  const v = m.steadyVoltage({ freq: 50, L: 0.002, R: 0.1, id: 20, iq: 0, ed: 311 });
  near(v.vd, 313); near(v.vq, 12.566, 1e-3);
  const pi = m.piDesign({ L: 0.002, R: 0.1, fc: 500 });
  near(pi.wc, 3141.6, 0.1); near(pi.kp, 6.2832, 1e-4); near(pi.ki, 314.16, 0.01); near(pi.tau, 0.3183e-3, 1e-7);
  near(m.delayMargin({ fc: 500, fs: 10000 }).lagDeg, 27, 1e-9); near(m.delayMargin({ fc: 500, fs: 10000 }).pmDeg, 63, 1e-9);
  near(m.delayMargin({ fc: 1000, fs: 10000 }).pmDeg, 36, 1e-9); near(m.delayMargin({ fc: 1500, fs: 10000 }).pmDeg, 9, 1e-9);
  near(m.delayMargin({ fc: 1000, fs: 10000, delay: 0.75 }).pmDeg, 63, 1e-9);
  near(m.bandwidthForMargin({ fs: 10000, pmDeg: 60 }), 555.56, 0.01);
});

test('dq loop simulation: tracking, decoupling and the effect of too much bandwidth', () => {
  const base = { L: 0.002, fc: 300, idStep: 20 };
  const on = m.simulateDq({ ...base, decouple: true }), off = m.simulateDq({ ...base, decouple: false });
  assert.equal(on.saturatedSteps, 0);
  near(on.finalId, 20, 0.05); near(on.finalIq, 0, 0.05); assert.ok(on.overshoot < 0.1);
  // 命令在 2 ms 步階。含一拍延遲的離散迴路：z² − z + ωc·Ts = 0，ωc·Ts = 0.1885，z = 0.748 與 0.252；
  // 主極點每拍剩 0.748，步階後 10 拍（1 ms）約走到九成，介於理想一階響應的 85% 與 95% 之間
  const at3ms = on.points.find((p) => Math.abs(p.t - 3) < 1e-6);
  assert.ok(at3ms.id > 0.85 * 20 && at3ms.id < 0.95 * 20, 'id one millisecond after the step: ' + at3ms.id);
  assert.equal(on.points.find((p) => Math.abs(p.t - 1.9) < 1e-6).id, 0);
  assert.ok(on.rise95Ms > 1 && on.rise95Ms < 1.6, 'time to 95%: ' + on.rise95Ms);   // 理想一階響應是 3 × 0.53 = 1.6 ms，延遲讓它略快
  // 沒有解耦：iq 被推開，上限約為 耦合電壓 ÷ Kp = 12.57 ÷ 3.77 = 3.3 A，而且 40 ms 後還沒完全回來
  assert.ok(off.iqPeak > 2.5 && off.iqPeak < 3.34, 'iq deviation without decoupling: ' + off.iqPeak);
  assert.ok(on.iqPeak < off.iqPeak / 4);
  assert.ok(Math.abs(off.finalIq) > 0.3 && Math.abs(off.finalIq) < 1);
  // 頻寬太高：相位餘裕 9 度，明顯過衝
  const fast = m.simulateDq({ L: 0.002, fc: 1500, idStep: 5, decouple: true });
  assert.ok(fast.overshoot > 3, 'overshoot at 1.5 kHz: ' + fast.overshoot);
  near(fast.finalId, 5, 0.1);
  // 輸出電壓上限 Vdc/√3
  near(on.vMax, 404.15, 0.01);
  assert.ok(m.simulateDq({ L: 0.005, fc: 1000, idStep: 30, decouple: true }).saturatedSteps > 5);
});

test('stand-alone operation: LC resonance, sequence components and current limiting', () => {
  near(m.lcResonance({ L: 0.002, C: 20e-6 }), 795.77, 0.01);
  const s = m.sequences({ ia: 10, ib: 10, ic: 4 });
  near(s.pos, 8); near(s.neg, 2); near(s.zero, 2); near(s.neutral, 6);
  const balanced = m.sequences({ ia: 7, ib: 7, ic: 7 });
  near(balanced.pos, 7); near(balanced.neutral, 0);
  near(m.sequences({ ia: 9, ib: 0, ic: 0 }).neutral, 9); near(m.sequences({ ia: 9, ib: 0, ic: 0 }).neg, 3);
  // dq 上：平均 = √2 × 正序，擺動峰對峰 = 2 × √2 × 負序，一個週期擺動兩次
  const r = m.dqRipple({ ia: 10, ib: 10, ic: 4 });
  near(r.dMean, 11.314, 1e-3); near(r.ripplePp, 5.657, 1e-3); near(r.dMin, 8.485, 1e-3); near(r.dMax, 14.142, 1e-3);
  near(r.points[0].d, r.points[180].d, 1e-9); near(r.points[0].q, r.points[180].q, 1e-9);
  const flat = m.dqRipple({ ia: 10, ib: 10, ic: 10 });
  near(flat.ripplePp, 0, 1e-9); near(flat.dMean, 14.142, 1e-3);
  const ok = m.currentLimit({ vCmd: 311, rLoad: 20, iMax: 30 });
  near(ok.current, 15.55); near(ok.voltage, 311); assert.equal(ok.limited, false);
  const over = m.currentLimit({ vCmd: 311, rLoad: 5, iMax: 30 });
  near(over.wanted, 62.2); near(over.current, 30); near(over.voltage, 150); assert.equal(over.limited, true);
  near(m.currentLimit({ vCmd: 311, rLoad: 0.5, iMax: 30 }).voltage, 15);
});

test('grid connection: DC-link ripple from a double-frequency power swing', () => {
  near(m.dcRipple({ pRipple: 10000, freq: 50, c: 1e-3, vdc: 700 }), 45.47, 0.01);
  near(m.unbalancedPower({ vNeg: 15.55, iPos: 21.44 }), 500.1, 0.1);
  near(m.dcRipple({ pRipple: 500, freq: 50, c: 1e-3, vdc: 700 }), 2.274, 1e-3);
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  // [手算值, 手算的有效位數對應的誤差]
  const hand = {
    'inv3-spwm-line-rms': [416.4, 0.05],        // 0.85 × 0.8660 × 800 ÷ 1.4142
    'inv3-spwm-min-vdc': [653.2, 0.05],         // 400 × 1.4142 ÷ 0.8660
    'inv3-svpwm-t1': [55.67, 0.01],             // 100 × 0.8660 × 0.6428
    'inv3-svpwm-t0': [40.80, 0.01],             // 200 − 55.29 − 103.91
    'inv3-zero-seq-minmax': [0.938, 0.001],     // 1.034 − (1.034 − 0.843) ÷ 2
    'inv3-zero-seq-clamp': [0.30, 1e-9],        // 0.60 + (−1 + 0.70)
    'inv3-clarke-park-beta': [34.64, 0.01],     // 60 ÷ 1.7321
    'inv3-clarke-park-vq': [27.11, 0.01],       // 311 × sin 5° = 311 × 0.08716
    'inv3-dq-control-couple': [28.27, 0.01],    // 376.99 × 0.003 × 25
    'inv3-dq-control-kp': [7.54, 0.005],        // 0.0015 × 5026.5
    'inv3-dq-control-pm': [63, 1e-9],           // 90 − 360 × 1000 × 75e-6
    'inv3-standalone-f0': [711.8, 0.05],        // 1 ÷ (2π × 2.2361e-4)
    'inv3-standalone-neutral': [6, 1e-9],       // 12 − 6
    'inv3-standalone-limit': [120, 1e-9],       // 40 × 3
    'inv3-grid-id': [30.77, 0.005],             // 15000 ÷ 487.5
    'inv3-grid-q': [6.9975, 1e-9],              // 1.5 × 311 × 15 ÷ 1000
    'inv3-grid-headroom': [18, 1e-9],           // √(900 − 576)
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, [value, tol]] of Object.entries(hand)) near(answers[id], value, tol);
});

test('exercises: ids, structure and tolerances', () => {
  const all = Object.values(exercises).flat();
  assert.equal(new Set(all.map((e) => e.id)).size, all.length, 'ids are unique');
  for (const [lesson, list] of Object.entries(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'), lesson + ' has a number and a choice exercise');
    for (const e of list) {
      assert.ok(e.id.startsWith(lesson + '-'), e.id + ' starts with its lesson id');
      if (e.type === 'number') assert.ok(e.tolerance > 0 && e.tolerance <= Math.max(Math.abs(e.answer) * 0.05, 0.5), e.id + ' tolerance');
      else assert.equal(e.options.filter((o) => o.correct).length, 1, e.id + ' has one correct option');
    }
  }
});

test('labs stay sound across their whole control range', () => {
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs are listed for every lesson, in lesson order');
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  assert.equal(FEATURED.length, 2);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
});

test('labs show the numbers the lesson text quotes', () => {
  const read = (id, v) => Object.fromEntries(LABS[id].compute(v).readouts);
  const sv = read('inv3-svpwm', { vref: 311, angle: 20, vdc: 700 });
  assert.equal(sv['T1（前一個向量）'], '49.5 µs'); assert.equal(sv['T2（後一個向量）'], '26.3 µs'); assert.equal(sv['T0（零向量）'], '24.2 µs');
  assert.equal(LABS['inv3-svpwm'].compute({ vref: 420, angle: 30, vdc: 700 }).status[0], 'bad');
  const cp = read('inv3-clarke-park', { theta: 30, delta: 10, neg: 0 });
  assert.equal(cp.vd, '306.3 V'); assert.equal(cp.vq, '54.0 V');
  assert.equal(LABS['inv3-clarke-park'].compute({ theta: 30, delta: 0, neg: 0 }).status[0], 'ok');
  const grid = read('inv3-grid', { id: 20, iq: -15, grid: 100 });
  assert.equal(grid['有功功率 P'], '9.33 kW'); assert.equal(grid['無功功率 Q'], '7.00 kvar'); assert.equal(grid['相電流峰值'], '25.0 A');
  const load = read('inv3-standalone', { ia: 10, ib: 10, ic: 4 });
  assert.equal(load['中性線電流'], '6.0 A'); assert.equal(load['負序電流'], '2.0 A');
  assert.equal(read('inv3-spwm', { vdc: 700, m: 1, mode: 'spwm' })['線電壓基波有效值'], '429 V');
  assert.equal(read('inv3-zero-seq', { m: 1, phi: 0, method: 'dpwm60' })['相對開關損耗'], '50%');
  assert.equal(read('inv3-dq-control', { fc: 500, l: 2, step: 20, dec: 'on' })['Kp = L × ωc'], '6.28 V/A');
});

test('lab status text stays true at the edges', () => {
  const status = (id, v) => LABS[id].compute(v).status;
  // 剛過線性上限：四捨五入後和公式值相同時，不說「只有 X V，比 X V 少」
  const just = status('inv3-spwm', { vdc: 700, m: 1.01, mode: 'spwm' });
  assert.equal(just[0], 'bad'); assert.ok(just[1].includes('差不到 1 V') && !just[1].includes('只有'));
  assert.ok(status('inv3-spwm', { vdc: 700, m: 1.3, mode: 'spwm' })[1].includes('只有 687 V，比公式算的 788 V 少'));
  // 電壓驟降：id = 0 時沒有有功可談；id 為負時用功率的大小描述
  assert.ok(!status('inv3-grid', { id: 0, iq: 10, grid: 50 })[1].includes('掉到'));
  const rect = status('inv3-grid', { id: -20, iq: 0, grid: 50 });
  assert.equal(rect[0], 'bad'); assert.ok(rect[1].includes('吸收的有功從 9.33 kW 掉到 4.67 kW'));
  assert.ok(status('inv3-grid', { id: 21, iq: 0, grid: 50 })[1].includes('有功從 9.80 kW 掉到 4.90 kW。想送回原來的功率，id 要放大到 42.0 A'));
});

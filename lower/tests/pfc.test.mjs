// 功因修正章的模型測試（node:test）。
// 每個模型函式都和手算值核對；每一題計算題的答案都和這裡手寫的數字比對；每個互動圖解都通過 sweepLab。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../pfc/model.js';
import { LABS, FEATURED } from '../pfc/labs.js';
import { exercises } from '../pfc/exercises.js';
import { sweepLab } from '../../digital/shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('power factor from THD, and what a socket can deliver', () => {
  near(m.pfFromThd(1, 1), 0.70711, 1e-5);                 // 1/√2
  near(m.pfFromThd(1, 0.14), 0.9903, 1e-4);               // THD 14% → 0.99
  near(m.pfFromThd(0.98, 1.73), 0.4905, 1e-3);            // 課文例：0.98 / √(1 + 1.73²)
  near(m.socketPower(110, 15, 0.6), 990);
  near(m.socketPower(110, 15, 0.99), 1633.5);
});

test('capacitor-input rectifier: energy balance, PF identity and the lesson example', () => {
  const r = m.capRectifier({ vrms: 230, fline: 50, capUf: 220, power: 200, rs: 1 });
  near(r.pf, m.pfFromThd(r.cosPhi, r.thd), 1e-9);         // PF = cosφ / √(1 + THD²)
  near(r.pIn, 200 + 1 * r.iRms ** 2, 2);                  // 輸入實功 = 負載 + 線路電阻損耗
  near(r.iRms, 1.80, 0.03); near(r.iPk, 6.5, 0.2); near(r.thd, 1.73, 0.03); near(r.cosPhi, 0.98, 0.005); near(r.pf, 0.49, 0.01);
  assert.equal(r.collapsed, false);
  // 幾乎沒有線路電阻時，谷底電壓可以手算：Vpk²cos²θ1 = 2P·t/C，t 從 90° 算到 180° + θ1，解得 θ1 ≈ 66.1°，谷底 ≈ 297.4 V。
  const ideal = m.capRectifier({ vrms: 230, fline: 50, capUf: 200, power: 200, rs: 0.01 });
  near(ideal.vMin, 297.4, 1); near(ideal.vMax, 325.27, 0.1);
  near(ideal.conductionDeg, 90 - 66.1, 2.5);              // 從 66° 導通到略過 90°
  // 線路越硬，尖峰越高、功因越低
  const soft = m.capRectifier({ vrms: 230, fline: 50, capUf: 220, power: 200, rs: 3 });
  assert.ok(soft.iPk < r.iPk && soft.pf > r.pf);
  // 電容太小：標記為撐不住，數字仍是有限值
  const weak = m.capRectifier({ vrms: 110, fline: 60, capUf: 50, power: 500, rs: 1 });
  assert.equal(weak.collapsed, true); assert.ok(Number.isFinite(weak.pf) && Number.isFinite(weak.thd));
});

test('boost duty follows the line phase; emulated resistance', () => {
  near(m.emulatedR(230, 1000), 52.9);
  const pk = m.boostDuty({ vac: 230, vo: 400, thetaDeg: 90 });
  near(pk.vin, 325.27, 0.01); near(pk.d, 0.18683, 1e-5);
  near(m.boostDuty({ vac: 230, vo: 400, thetaDeg: 30 }).d, 0.59341, 1e-5);
  near(m.boostDuty({ vac: 115, vo: 400, thetaDeg: 90 }).d, 0.59341, 1e-5);
  near(m.boostDuty({ vac: 230, vo: 400, thetaDeg: 0 }).d, 1);
  near(m.boostDuty({ vac: 264, vo: 400, thetaDeg: 90 }).d, 0.0666, 1e-4);
  assert.ok(m.boostDuty({ vac: 264, vo: 350, thetaDeg: 90 }).d < 0);   // 輸出低於輸入峰值
});

test('inductor current envelope: CCM ripple, DCM peak and the CCM share', () => {
  const base = { vac: 230, vo: 400, lUh: 500, fsw: 65000 };
  const full = m.inductorAt({ ...base, pin: 1000, thetaDeg: 90 });
  assert.equal(full.mode, 'ccm');
  near(full.iAvg, 6.149, 1e-3); near(full.ripple, 1.870, 1e-3); near(full.iPk, 7.084, 1e-3); near(full.iValley, 5.214, 1e-3);
  near(m.ccmShare({ ...base, pin: 1000 }).k, 1.2287, 1e-4); near(m.ccmShare({ ...base, pin: 1000 }).share, 1);
  const light = m.ccmShare({ ...base, pin: 200 });
  near(light.k, 0.24575, 1e-5); near(light.edge, 301.7, 0.01); near(light.share, 0.2438, 1e-3);
  const dcm = m.inductorAt({ ...base, pin: 200, thetaDeg: 30 });      // vin = 162.6 V，低於 301.7 V
  assert.equal(dcm.mode, 'dcm'); near(dcm.iAvg, 0.6149, 1e-4); near(dcm.iPk, 1.911, 1e-3); near(dcm.iValley, 0);
  assert.equal(m.inductorAt({ ...base, pin: 200, thetaDeg: 90 }).mode, 'ccm');
  // 邊界上兩個算式要接得起來：峰值 = 2 × 平均
  const edgeDeg = m.deg(Math.asin(light.edge / (230 * Math.SQRT2)));
  const edge = m.inductorAt({ ...base, pin: 200, thetaDeg: edgeDeg });
  near(edge.iPk, 2 * edge.iAvg, 1e-6);
});

test('multiplier feedforward, cusp time and current-loop gain', () => {
  near(m.multiplierPower({ vea: 0.5, vrms: 90, feedforward: false }).pin, 600);
  near(m.multiplierPower({ vea: 0.5, vrms: 180, feedforward: false }).pin, 2400);
  const high = m.multiplierPower({ vea: 0.5, vrms: 264, feedforward: false });
  near(high.gain, 8.6044, 1e-4); near(high.pin, 5162.7, 0.1);
  const ff = m.multiplierPower({ vea: 0.5, vrms: 264, feedforward: true });
  near(ff.pin, 600); near(ff.iRms, 2.2727, 1e-4);
  near(m.multiplierPower({ vea: 0.5, vrms: 90, feedforward: true }).iRms, 6.6667, 1e-4);
  near(m.cuspTime({ lUh: 500, vac: 230, pin: 1000 }), 18.90e-6, 1e-8);
  near(m.cuspTime({ lUh: 500, vac: 90, pin: 1000 }), 123.46e-6, 1e-8);
  near(m.currentLoopKp({ fc: 6500, lUh: 500, vo: 400 }), 0.05105, 1e-5);
});

test('output ripple and the third harmonic made by a fast voltage loop', () => {
  near(m.rippleVpp({ po: 1000, fline: 50, cUf: 680, vo: 400 }), 11.703, 1e-3);
  near(m.rippleVpp({ po: 960, fline: 50, cUf: 820, vo: 400 }), 9.317, 1e-3);
  const g10 = m.loopRipple({ fc: 10, fline: 50 });
  near(g10.m, 0.1); near(g10.third, 0.05); near(g10.pf, 0.99751, 1e-5);      // 1/√(1 + 0.05² + 0.05²)
  near(m.loopRipple({ fc: 20, fline: 50 }).third, 0.1);
  near(m.loopRipple({ fc: 20, fline: 60 }).m, 20 / 120);
  near(m.loopRipple({ fc: 5, fline: 50, comp: 'pole' }).third, 0.00278, 1e-5);
  near(m.loopRipple({ fc: 10, fline: 50, comp: 'pole' }).third, 0.01096, 1e-5);   // 0.1 × √1.25 / √26 ÷ 2
  near(m.loopRipple({ fc: 20, fline: 50, comp: 'pole' }).third, 0.04152, 1e-5);
  near(m.loopRipple({ fc: 10, fline: 50, comp: 'notch' }).m, 0.005);
  // 波形和它的展開式一致：(1 + m sin 2x) sin x 在 45° 是 (1 + 0.1) × 0.70711
  near(g10.wave(45), 0.77782, 1e-5); near(g10.wave(90), 1); near(g10.wave(0), 0);
});

test('critical mode: constant on-time, frequency range and valley voltage', () => {
  const low = m.crmAt({ vac: 115, vo: 400, pin: 200, lUh: 300, thetaDeg: 90 });
  near(low.ton, 9.0737e-6, 1e-10); near(low.iPk, 4.919, 1e-3); near(low.iAvg, 2.4595, 1e-4);
  near(low.fMax, 110208, 1); near(low.fsw, 65399, 1); near(low.fMin, 65399, 1);
  const high = m.crmAt({ vac: 230, vo: 400, pin: 200, lUh: 300, thetaDeg: 30 });
  near(high.ton, 2.2684e-6, 1e-10); near(high.fMax, 440833, 1); near(high.fMin, 82360, 1); near(high.fsw, 261596, 1);
  near(m.crmAt({ vac: 90, vo: 400, pin: 200, lUh: 300, thetaDeg: 90 }).fsw, 46022, 1);
  near(m.crmAt({ vac: 264, vo: 400, pin: 200, lUh: 300, thetaDeg: 90 }).fsw, 38692, 2);
  near(m.crmAt({ vac: 115, vo: 400, pin: 20, lUh: 300, thetaDeg: 90 }).fsw, 653991, 1);
  near(m.valleyVoltage(325.27, 400), 250.54, 1e-9 + 0.001); near(m.valleyVoltage(162.6, 400), 0);
});

test('bridge loss, totem-pole conduction and interleaved ripple cancellation', () => {
  const b = m.bridgeLoss({ pin: 1000, vac: 115, vf: 0.9 });
  near(b.iRms, 8.6957, 1e-4); near(b.iAvg, 7.8288, 1e-4); near(b.loss, 14.092, 1e-3);
  near(m.totemConduction({ pin: 1000, vac: 115, rdsMohm: 50 }), 7.5614, 1e-4);
  near(m.cancelFactor(0.1), 8 / 9); near(m.cancelFactor(0.25), 2 / 3); near(m.cancelFactor(0.5), 0);
  near(m.cancelFactor(0.75), 2 / 3); near(m.cancelFactor(0.9), 8 / 9); near(m.cancelFactor(1), 1); near(m.cancelFactor(0), 1);
  const pk = m.interleaveAt({ vac: 230, vo: 400, lUh: 300, fsw: 65000, thetaDeg: 90 });
  near(pk.single, 3.1164, 1e-4); near(pk.k, 0.7702, 1e-4); near(pk.total, 2.4004, 1e-4);
  near(m.interleaveAt({ vac: 115, vo: 400, lUh: 300, fsw: 65000, thetaDeg: 90 }).k, 0.3148, 1e-4);
  // vin = Vo/2 的相位：asin(200 / 325.27) = 37.94°
  near(m.interleaveAt({ vac: 230, vo: 400, lUh: 300, fsw: 65000, thetaDeg: 37.943 }).total, 0, 1e-3);
});

test('design: the lesson example worked by hand', () => {
  const r = m.design({ po: 960, eff: 0.96, vacMin: 90, vo: 400, fsw: 65000, ripple: 0.3, fline: 50, dvpp: 20, tHold: 0.02, vMin: 300 });
  near(r.pin, 1000, 1e-9); near(r.iRms, 11.111, 1e-3); near(r.iPk, 15.713, 1e-3); near(r.dPk, 0.6818, 1e-4);
  near(r.dI, 4.714, 1e-3); near(r.l, 283.2e-6, 1e-7); near(r.iLpk, 18.07, 1e-2);
  near(r.cRipple, 382.0e-6, 1e-7); near(r.cHold, 548.6e-6, 1e-7); near(r.c, r.cHold); assert.equal(r.limit, 'hold');
  near(r.iSwRms, 9.493, 1e-3); near(r.iDiodeAvg, 2.4); near(r.iDiodeRms, 5.775, 1e-3); near(r.iCapRms, 1.697, 1e-3);
  near(r.iSwRms ** 2 + r.iDiodeRms ** 2, r.iRms ** 2, 1e-9);          // 開關與二極體輪流承擔電感電流
  // 保持時間短於約 13.9 ms 時，換成漣波條件決定
  assert.equal(m.design({ po: 960, eff: 0.96, vacMin: 90, vo: 400, fsw: 65000, ripple: 0.3, fline: 50, dvpp: 20, tHold: 0.012, vMin: 300 }).limit, 'ripple');
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'pfc-why-pf': 0.5436,                 // 0.98 / √3.25
    'pfc-why-socket': 990,                // 110 × 15 × 0.6
    'pfc-boost-duty': 0.2929,             // 1 − 282.84 / 400
    'pfc-boost-re': 22,                   // 12100 / 550
    'pfc-modes-ripple': 5,                // 200 × 0.5 / (400 µH × 50 kHz)
    'pfc-modes-crmpeak': 7.3786,          // 2 × √2 × 300 / 115
    'pfc-current-loop-gain': 5.76,        // 2.4²
    'pfc-current-loop-cusp': 40,          // 2 × 400 µH / 20 Ω
    'pfc-voltage-loop-ripple': 8.4657,    // 500 / (2π × 50 × 470 µF × 400)
    'pfc-voltage-loop-third': 4,          // (8 / 100) / 2
    'pfc-crm-ton': 5,                     // 2 × 250 µH × 100 / 100²
    'pfc-crm-fsw': 129.29,                // (1 − 141.42 / 400) / 5 µs
    'pfc-bridgeless-loss': 9.0032,        // 2 × 1.0 × (2√2/π) × 5
    'pfc-bridgeless-cancel': 2,           // 3 × (0.5 / 0.75)
    'pfc-design-ipk': 7.0711,             // √2 × 500 / 100
    'pfc-design-l': 430.96,               // 141.42 × 0.64645 / (100 kHz × 2.1213)
    'pfc-design-chold': 266.67,           // 15.36 / 57600
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, Math.max(Math.abs(value) * 2e-4, 1e-4));
  // 每一節至少一題計算題與一題選擇題；容許誤差不超過答案的 5%（或 0.5）
  for (const [lesson, list] of Object.entries(exercises)) {
    assert.ok(list.some((e) => e.type === 'number') && list.some((e) => e.type === 'choice'), lesson);
    for (const e of list) if (e.type === 'number') assert.ok(e.tolerance <= Math.max(Math.abs(e.answer) * 0.05, 0.5), e.id);
  }
});

test('labs stay sound across their whole control range', () => {
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs and exercises list the same lessons in the same order');
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
});

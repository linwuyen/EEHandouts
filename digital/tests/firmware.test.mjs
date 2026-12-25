// 韌體工程章（CH08）的模型測試。每個模型函式都和手算值核對；
// 每一題計算題的答案都和這裡手寫的數字比對；每個互動圖解都掃過整個參數範圍。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../firmware/model.js';
import { LABS, FEATURED } from '../firmware/labs.js';
import { exercises } from '../firmware/exercises.js';
import { sweepLab, defaults } from '../shared/param-lab.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('paramPass: torn window, chance per update and the cost of masking', () => {
  const one = m.paramPass({ count: 3, gapUs: 0.25, updatesPerSec: 1, method: 'single' });
  near(one.windowUs, 0.5); near(one.p, 0.01); near(one.perHour, 36); near(one.maskUs, 0);
  near(m.passChance(0.01, 20), 0.8179, 1e-4);                 // 0.99^20
  near(m.passChance(0, 300), 1);
  const buffer = m.paramPass({ count: 3, gapUs: 0.25, method: 'buffer' });
  near(buffer.p, 0); near(buffer.maskUs, 0);
  const mask = m.paramPass({ count: 3, gapUs: 0.25, method: 'mask' });
  near(mask.p, 0); near(mask.maskUs, 0.75); near(mask.delayPct, 1.5);
  assert.deepEqual([mask.overrun, mask.lostTrigger], [false, false]);
  const long = m.paramPass({ count: 8, gapUs: 4, method: 'mask' });   // 32 µs 關中斷 + 23 µs 中斷 = 55 µs > 50 µs
  assert.deepEqual([long.maskUs, long.overrun, long.lostTrigger], [32, true, false]);
  assert.equal(m.paramPass({ count: 8, gapUs: 10, method: 'mask' }).lostTrigger, true);   // 80 µs > 一個週期
  near(m.paramPass({ count: 8, gapUs: 10, method: 'single' }).p, 1);   // 70 µs 的時間窗：一定撞上
});

test('interrupt supervision: expected count, detection time and the four signatures', () => {
  near(m.expectedCount({ elapsedUs: 2000 }), 40);
  near(m.detectWorstMs({ windowMs: 2, need: 3 }), 6.1);
  // 30 µs 每拍：40 次都準時，主迴圈分到 1 − 30/50。
  assert.deepEqual(m.isrWindow({ execUs: 30, windowMs: 2 }), { expected: 40, entered: 40, overruns: 0, lost: 0, mainShare: 0.4 });
  // 第 10 與第 30 拍各多花 40 µs（70 µs）：次數不變，各留下一次 overrun；忙碌 40×30 + 2×40 = 1280 µs。
  const spike = m.isrWindow({ execUs: 30, windowMs: 2, scene: 'spike' });
  assert.deepEqual([spike.entered, spike.overruns, spike.lost], [40, 2, 0]); near(spike.mainShare, 0.36);
  // 45 µs 每拍、尖峰 85 µs：落後 35 µs，每拍只追回 5 µs，要 7 拍才追上；兩次尖峰共 14 次 overrun。
  assert.equal(m.isrWindow({ execUs: 45, windowMs: 2, scene: 'spike' }).overruns, 14);
  // 80 µs 每拍：中斷接連執行，2 ms 內只開始 25 次（0、80、…、1920 µs），主迴圈沒有時間。
  const slow = m.isrWindow({ execUs: 80, windowMs: 2 });
  assert.deepEqual([slow.entered, slow.overruns, slow.lost, slow.mainShare], [25, 25, 14, 0]);
  assert.deepEqual(m.isrWindow({ execUs: 80, windowMs: 2, scene: 'stopped' }), { expected: 40, entered: 0, overruns: 0, lost: 0, mainShare: 1 });
});

test('interrupt budget: cycle count, time, margin and the reconciliation gap', () => {
  const ram = m.isrBudget({ instr: 1400 });                    // 60 + 2100 + 80 + 60
  assert.deepEqual([ram.cycles, ram.timeUs, ram.budgetUs, ram.marginUs, ram.usagePct], [2300, 23, 30, 7, 46]);
  const flash = m.isrBudget({ instr: 1400, cpi: m.COST.flash });   // 60 + 3500 + 80 + 60
  assert.deepEqual([flash.cycles, flash.timeUs, flash.marginUs], [3700, 37, -7]);
  near(m.isrBudget({ instr: 900 }).timeUs, 15.5); near(m.isrBudget({ instr: 1050 }).timeUs, 17.75); near(m.isrBudget({ instr: 1250 }).timeUs, 20.75);
  near(m.gapPct({ estUs: 23, measUs: 25.3 }), 10, 1e-9);
  near(m.gapPct({ estUs: 20, measUs: 18 }), -10, 1e-9);
});

test('crash handling: time to kill the outputs and the current rise of a stretched pulse', () => {
  near(m.shutdownUs({ cycles: 20, clockMHz: 100 }), 0.2);
  near(m.shutdownUs({ cycles: 20, clockMHz: 10 }), 2);
  near(m.shutdownUs({ cycles: 800, clockMHz: 10 }), 80);
  near(m.currentRise({ volts: 200, mH: 1, onUs: 10 }), 2);
  near(m.currentRise({ volts: 200, mH: 1, onUs: 100 }), 20);
});

test('stack: nested levels add up, margin and watermark', () => {
  assert.equal(m.stackWorst({ main: 310, comm: 150, ctrl: 180 }), 700);
  assert.equal(m.stackWorst({ main: 310, comm: 150, ctrl: 180, nested: false }), 550);
  const margin = m.stackMargin({ size: 1024, used: 700 });
  assert.deepEqual([margin.free, margin.overflow, margin.needFor25], [324, false, 934]);   // 700 ÷ 0.75 = 933.3
  near(margin.freePct, 31.640625);
  assert.equal(m.stackMargin({ size: 640, used: 700 }).overflow, true);
  assert.equal(m.watermark({ size: 1024, untouched: 504 }), 520);
});

test('mutation testing: score excludes equivalent mutants', () => {
  near(m.mutationScore({ mutants: 40, equivalent: 4, killed: 27 }), 75);
  const r = m.mutationModel({ mutants: 40, coveragePct: 90, assertedPct: 85 });   // 36 × 0.9 × 0.85 = 27.54 → 27
  assert.deepEqual([r.equivalent, r.valid, r.killed, r.survived, r.scorePct], [4, 36, 27, 9, 75]);
  assert.equal(m.mutationModel({ mutants: 40, coveragePct: 100, assertedPct: 100 }).survived, 0);
  assert.equal(m.mutationModel({ mutants: 40, coveragePct: 100, assertedPct: 0 }).killed, 0);
});

test('bypass word: bits to mask and back, and the ship condition', () => {
  assert.equal(m.bypassMask([2, 5]), 36);
  assert.deepEqual(m.bypassBits(36), [2, 5]);
  assert.deepEqual(m.bypassBits(0), []);
  assert.deepEqual([m.canShip({ mask: 0, build: 'release' }), m.canShip({ mask: 36, build: 'release' }), m.canShip({ mask: 0, build: 'debug' })], [true, false, false]);
});

test('register map: scaling, range, two-word values and torn reads', () => {
  const v = m.encodeReg({ value: 230.5, lsb: 0.01 });
  assert.deepEqual([v.raw, v.min, v.max, v.inRange, v.wire], [23050, 0, 65535, true, 23050]);
  near(v.maxValue, 655.35); near(v.wrappedValue, 230.5);
  const minus = m.encodeReg({ value: -0.01, lsb: 0.01, signed: true });   // 二的補數：−1 在線上是 65535
  assert.deepEqual([minus.raw, minus.inRange, minus.wire], [-1, true, 65535]); near(minus.wrappedValue, -0.01);
  const over = m.encodeReg({ value: 230.5, lsb: 0.001 });                 // 230500 − 3 × 65536 = 33892
  assert.deepEqual([over.raw, over.inRange, over.wire], [230500, false, 33892]); near(over.wrappedValue, 33.892);
  const neg = m.encodeReg({ value: -10, lsb: 0.01 });                     // 65536 − 1000
  assert.deepEqual([neg.inRange, neg.wire], [false, 64536]);
  assert.equal(m.encodeReg({ value: 230.5, lsb: 0.001, bits: 32 }).inRange, true);
  assert.deepEqual(m.splitWords(131071), { high: 1, low: 65535 });
  assert.deepEqual(m.splitWords(230500), { high: 3, low: 33892 });
  assert.equal(m.joinWords(2, 0), 131072);
  assert.equal(m.tornRead({ before: 131071, after: 131072 }), 65536);                  // 舊高字 1、新低字 0
  assert.equal(m.tornRead({ before: 131071, after: 131072, first: 'low' }), 196607);   // 新高字 2、舊低字 65535
});

test('exercise answers match hand calculation', () => {
  const answers = Object.fromEntries(Object.values(exercises).flat().filter((e) => e.type === 'number').map((e) => [e.id, e.answer]));
  const hand = {
    'dfw-param-pass-window': 3,          // (4 − 1) × 0.5 ÷ 50
    'dfw-param-pass-hour': 72,           // 1% × 2 × 3600
    'dfw-isr-alive-count': 52,        // 2600 ÷ 50
    'dfw-isr-alive-detect': 20.1,     // 4 × 5 + 2 × 0.05
    'dfw-isr-budget-time': 21.5,      // (1500 + 120 + 40 + 60) ÷ 80
    'dfw-isr-budget-gap': 20,         // (24 − 20) ÷ 20
    'dfw-crash-time': 4,              // 20 ÷ 5
    'dfw-crash-rise': 24,             // 150 ÷ 0.5 mH × 80 µs
    'dfw-memory-worst': 660,          // 280 + 120 + 200 + 60
    'dfw-memory-free': 17.5,          // 140 ÷ 800
    'dfw-toolchain-score': 80,        // 36 ÷ 45
    'dfw-bypass-mask': 26,            // 2 + 8 + 16
    'dfw-bypass-count': 3,            // 41 = 32 + 8 + 1
    'dfw-regmap-encode': 1250,        // 12.5 ÷ 0.01
    'dfw-regmap-join': 199072,        // 3 × 65536 + 2464
    'dfw-regmap-torn': 131072,        // 2 × 65536 + 0
  };
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(hand).sort(), 'every number exercise is hand-checked');
  for (const [id, value] of Object.entries(hand)) near(answers[id], value, 1e-6);
});

test('labs stay sound across their whole control range', () => {
  for (const [id, lab] of Object.entries(LABS)) if (lab) assert.deepEqual(sweepLab(lab), [], id);
  for (const id of FEATURED) assert.ok(LABS[id], 'featured lab exists: ' + id);
  assert.equal(FEATURED.length, 2);
  assert.deepEqual(Object.keys(LABS), Object.keys(exercises), 'labs and exercises list the same lessons in the same order');
  assert.ok(Object.values(LABS).filter(Boolean).length >= Object.keys(LABS).length / 2, 'at least half of the lessons have a lab');
});

test('lab status follows the inputs', () => {
  const run = (id, extra) => LABS[id].compute({ ...defaults(LABS[id]), ...extra });
  assert.equal(run('dfw-param-pass', {}).status[0], 'bad');                          // 一個一個寫：1% 會撞上
  assert.equal(run('dfw-param-pass', { method: 'buffer' }).status[0], 'ok');
  assert.equal(run('dfw-param-pass', { method: 'mask' }).status[0], 'ok');           // 0.75 µs，週期的 1.5%
  assert.equal(run('dfw-param-pass', { method: 'mask', gapUs: 4 }).status[0], 'bad'); // 12 µs，24%
  assert.match(run('dfw-param-pass', { count: 6, gapUs: 10 }).status[1], /不比中斷週期短/);   // 時間窗 5 × 10 = 50 µs，剛好等於週期
  assert.equal(run('dfw-isr-alive', {}).status[0], 'ok');
  assert.equal(run('dfw-isr-alive', { scene: 'spike' }).status[0], 'bad');        // 23 + 40 = 63 µs > 50 µs
  assert.match(run('dfw-isr-alive', { scene: 'spike' }).status[1], /進入次數看起來正常/);   // 落後 13 µs，下一拍就追回來，次數不變
  // 49 µs 每拍、尖峰 89 µs：落後 39 µs，每拍只追回 1 µs；第二次尖峰前還落後 20 µs，再加 39 µs 就超過一個週期，丟掉一次觸發。
  const behind = m.isrWindow({ execUs: 49, windowMs: 2, scene: 'spike' });
  assert.deepEqual([behind.entered, behind.lost], [38, 1]);
  assert.match(run('dfw-isr-alive', { scene: 'spike', execUs: 49 }).status[1], /1 次觸發被丟掉，進入次數少了 2 次/);
  assert.equal(run('dfw-isr-alive', { scene: 'stopped' }).status[0], 'bad');
  assert.equal(run('dfw-isr-alive', { execUs: 80 }).status[0], 'bad');
  assert.equal(run('dfw-isr-budget', {}).status[0], 'ok');
  assert.equal(run('dfw-isr-budget', { mem: 'flash' }).status[0], 'bad');         // 37 µs > 30 µs
  assert.equal(run('dfw-memory', {}).status[0], 'ok');
  assert.equal(run('dfw-memory', { size: 768 }).status[0], 'bad');                // 剩 8.9%
  assert.equal(run('dfw-memory', { size: 768, nest: 'off' }).status[0], 'ok');    // 550 字，剩 28.4%
  assert.equal(run('dfw-toolchain', {}).status[0], 'bad');
  assert.equal(run('dfw-toolchain', { coveragePct: 100, assertedPct: 100 }).status[0], 'ok');
  assert.equal(run('dfw-regmap', {}).status[0], 'ok');
  assert.equal(run('dfw-regmap', { lsb: '0.001' }).status[0], 'bad');             // 230500 > 65535
  assert.equal(run('dfw-regmap', { value: -10 }).status[0], 'bad');
  assert.equal(run('dfw-regmap', { value: -10, kind: 's16' }).status[0], 'ok');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { exercises, checkAnswer, parseNumber } from '../measure/exercises.js';

// 獨立手算的標準答案；不重用 math.js，避免同一公式自己驗自己。
const handAnswers = {
  'start-dc-vrms': 3,
  'start-dc-power': 6,
  'signal-window-500': 10,
  'signal-interrupt-interval': 10.416667,
  'signal-ring-guard': 9.92,
  'cal-negative-side': -40,
  'cal-positive-side': 61.2,
  'cal-centered-load': 0.202,
  'power-30deg': 433.0127,
  'power-120deg-pf': -0.5,
  'power-merge-rms': 3.605551,
};

const all = Object.values(exercises).flat();

test('every measurement lesson with exercises has one to three, with unique ids', () => {
  for (const id of ['dmeas-first-test', 'dmeas-pipeline', 'dmeas-accumulate', 'dmeas-calibration', 'dmeas-branch', 'dmeas-power', 'dmeas-evidence', 'dmeas-roadmap']) {
    const n = exercises[id]?.length ?? 0;
    assert.ok(n >= 1 && n <= 3, `${id} has ${n} exercises`);
  }
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
});

test('numeric answer key matches independent hand calculations', () => {
  const numeric = all.filter((x) => x.type === 'number');
  assert.deepEqual(numeric.map((x) => x.id).sort(), Object.keys(handAnswers).sort());
  for (const ex of numeric) {
    assert.ok(Math.abs(ex.answer - handAnswers[ex.id]) < 1e-4, `${ex.id}: ${ex.answer} vs ${handAnswers[ex.id]}`);
    assert.ok(ex.tolerance > 0 && ex.tolerance < Math.max(0.01, Math.abs(ex.answer) * 0.01), `${ex.id} tolerance too loose`);
    assert.ok(ex.hint && ex.explanation, `${ex.id} needs hint and explanation`);
  }
});

test('rounded answers a learner would type are accepted; common mistakes are rejected', () => {
  const byId = Object.fromEntries(all.map((x) => [x.id, x]));
  assert.equal(checkAnswer(byId['signal-interrupt-interval'], '10.42'), 'correct');
  assert.equal(checkAnswer(byId['power-30deg'], '433.0'), 'correct');
  assert.equal(checkAnswer(byId['power-merge-rms'], '3.61'), 'correct');
  assert.equal(checkAnswer(byId['cal-negative-side'], '−40'), 'correct');
  assert.equal(checkAnswer(byId['cal-centered-load'], '0.202 A'), 'correct');
  // 誤把 Fs 當成 100 kHz（斜率只除一個取樣間隔）會得到 0.200 A。
  assert.equal(checkAnswer(byId['cal-centered-load'], '0.200'), 'wrong');
  // 典型錯誤：直接平均 RMS、誤用負段斜率、PF 截成正值。
  assert.equal(checkAnswer(byId['power-merge-rms'], '3'), 'wrong');
  assert.equal(checkAnswer(byId['cal-positive-side'], '60'), 'wrong');
  assert.equal(checkAnswer(byId['power-120deg-pf'], '0.5'), 'wrong');
  assert.equal(checkAnswer(byId['start-dc-vrms'], 'abc'), 'invalid');
  assert.equal(checkAnswer(byId['start-dc-vrms'], ''), 'invalid');
});

test('each choice question has exactly one correct option and grades by index', () => {
  for (const ex of all.filter((x) => x.type === 'choice')) {
    const correct = ex.options.filter((o) => o.correct);
    assert.equal(correct.length, 1, ex.id);
    assert.ok(ex.explanation, ex.id);
    const idx = ex.options.indexOf(correct[0]);
    assert.equal(checkAnswer(ex, String(idx)), 'correct');
    assert.equal(checkAnswer(ex, String((idx + 1) % ex.options.length)), 'wrong');
    assert.equal(checkAnswer(ex, '99'), 'invalid');
  }
});

test('parseNumber accepts the ways people type numbers', () => {
  assert.equal(parseNumber('１２．５'), 12.5);
  assert.equal(parseNumber('−0.5'), -0.5);
  assert.equal(parseNumber('1,024'), 1024);
  assert.equal(parseNumber(' 9.92 ms '), 9.92);
  assert.equal(parseNumber('10.42µs'), 10.42);
  assert.equal(parseNumber('.5'), 0.5);
  assert.equal(parseNumber('1e3'), 1000);
  assert.equal(parseNumber('1.2.3'), null);
  assert.equal(parseNumber('--1'), null);
  assert.equal(parseNumber(undefined), null);
});

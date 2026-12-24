import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../embedded/model.js';
import { embeddedExercises } from '../embedded/exercises.js';
import { exercises, checkAnswer } from '../measure/exercises.js';

test('CRC-16 matches the published check value and packets stop at the right gate', () => {
  assert.equal(m.crc16([...'123456789'].map((c) => c.charCodeAt(0))), 0x4b37);
  const good = m.buildPacket(0x0101, [300]);
  assert.equal(good.length, 5);
  assert.equal(m.parsePacket(good).ok, true);
  assert.equal(m.parsePacket(good.slice(1)).stage, 'header');
  assert.equal(m.parsePacket(m.flipBit(good, 2, 12)).stage, 'length');
  assert.equal(m.parsePacket(m.buildPacket(0x0999, [300])).stage, 'command');
  assert.equal(m.parsePacket(m.buildPacket(0x0101, [900])).stage, 'range');
  assert.equal(m.parsePacket(m.buildPacket(0x0101, [300, 900])).stage, 'range');
  assert.equal(m.parsePacket(m.buildPacket(0x0101, [300, 600])).ok, true);
  assert.equal(m.parsePacket(m.buildPacket(0x0101, [])).stage, 'range');
  // 任何單一位元錯誤都不可以通過。
  good.forEach((_, w) => { for (let b = 0; b < 16; b++) assert.equal(m.parsePacket(m.flipBit(good, w, b)).ok, false, `word ${w} bit ${b}`); });
});

test('buffer deadlines match the worked example', () => {
  const b = m.bufferBudget({ clockMHz: 8, fifo: 8, threshold: 4, half: 64, worstUs: 150 });
  assert.deepEqual([b.wordUs, b.reactUs, b.swapUs, b.marginUs, b.ok], [2, 8, 128, -22, false]);
});

test('sequence numbers wrap', () => {
  assert.equal(m.isNewer(0, 65535), true);
  assert.equal(m.isNewer(65535, 0), false);
  assert.equal(m.isNewer(7, 7), false);
});

test('applied state changes only when switching finishes', () => {
  const run = (...ev) => ev.reduce(m.coreEvent, m.initialCore());
  assert.equal(m.initialCore().applied, m.SAFE);
  assert.equal(run('A').applied, m.SAFE);
  assert.equal(run('A', 'finish').applied, 'A');
  assert.equal(run('A', 'finish', 'B', 'C', 'finish').applied, 'C');
  assert.equal(run('A', 'finish', 'B', 'A', 'finish').applied, 'A');
  const rejected = run('A', 'finish', 'bad');
  assert.deepEqual([rejected.applied, rejected.rejected], ['A', 1]);
  assert.equal(run('A', 'finish', 'B', 'silence', 'finish').applied, m.SAFE);
  assert.equal(run('A', 'silence', 'A', 'finish').applied, 'A');
});

test('too many column bits alias; read-back right after write does not notice', () => {
  const wrong = m.memoryTest(4, 3, 2);
  assert.deepEqual([wrong.immediate, wrong.sweep, wrong.cells], [0, 32, 32]);
  assert.deepEqual([wrong.first.address, wrong.first.writer], [0, 8]);
  assert.equal(m.memoryTest(3, 3, 2).sweep, 0);
  const small = m.memoryTest(2, 3, 2);
  assert.deepEqual([small.sweep, small.cells], [0, 16]);
  assert.equal(m.physicalCell(0, 10, 9, 12), m.physicalCell(512, 10, 9, 12));
  assert.deepEqual([18, 42, 63].map((ns) => m.minCycles(ns, 8)), [3, 6, 8]);
  assert.equal(m.minCycles(16, 8), 2);
});

test('acquisition window and shutdown numbers match the lesson text', () => {
  const a = m.acquisition({ rKohm: 10, windowNs: 100 });
  assert.equal(a.tauNs, 100);
  assert.ok(Math.abs(a.neededNs - 901.09) < 0.1);
  assert.ok(Math.abs(a.residual - 0.3679) < 1e-3);
  assert.ok(Math.abs(m.acquisition({ rKohm: 10, windowNs: 5000 }).tempC - 40) < 1e-6);
  assert.equal(m.shutdown('normal', 60).command, 0);
  assert.equal(m.shutdown('normal', 69.9).enabled, true);
  assert.equal(m.shutdown('normal', 70).enabled, false);
  assert.deepEqual(m.shutdown('fault', 0), { command: 0, enabled: false });
});

// 獨立手算的標準答案。
const hand = {
  'emb-packet-share': 75, 'emb-dma-swap': 160, 'emb-link-time': 11.4583, 'emb-core-seq': 5, 'emb-sdram-cycles': 5, 'emb-sdram-col': 9,
  'emb-acq-window': 450.5, 'emb-cal-inverse': 25.4054, 'emb-wave-off': 45, 'emb-bringup-energy': 9.9, 'emb-bench-alias': 0.5,
};
test('exercises: hand-computed answers, unique ids, one correct option', () => {
  const all = Object.values(embeddedExercises).flat();
  const taken = new Set(Object.values(exercises).flat().map((x) => x.id));
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  assert.ok(all.every((x) => !taken.has(x.id)));
  assert.deepEqual(all.filter((x) => x.type === 'number').map((x) => x.id).sort(), Object.keys(hand).sort());
  for (const ex of all) {
    assert.ok(ex.explanation, ex.id);
    if (ex.type === 'number') {
      assert.equal(checkAnswer(ex, String(hand[ex.id])), 'correct', ex.id);
      assert.ok(ex.hint && ex.tolerance <= Math.max(0.01, Math.abs(ex.answer) * 0.01), ex.id + ' tolerance');
    } else assert.equal(ex.options.filter((o) => o.correct).length, 1, ex.id);
  }
});

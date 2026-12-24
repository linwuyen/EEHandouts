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

test('high-resolution PWM: worked example, and a stale scale factor breaks monotonicity', () => {
  const e = m.hrEdge(746);
  assert.deepEqual([e.ticks, e.steps, e.coarseNs], [93, 13, 744]);
  assert.ok(Math.abs(e.edgeNs - 746.08) < 1e-9);
  assert.equal(m.stepsPerTick(160), 50);
  assert.equal(m.stepsPerTick(200), 40);
  assert.ok(Math.abs(m.boundaryJump(160, 50)) < 0.01);
  assert.ok(Math.abs(m.boundaryJump(200, 40)) < 0.01);
  assert.ok(Math.abs(m.boundaryJump(200, 50) + 2) < 0.01);
  assert.ok(Math.abs(m.boundaryJump(120, 50) - 2) < 0.01);
});

test('serial frame time counts the fields every lane repeats; delay window is centred', () => {
  assert.deepEqual([m.linkFrame({ words: 12, lanes: 2 }).edges, m.linkFrame({ words: 12, lanes: 2 }).us], [128, 1.6]);
  assert.deepEqual([m.linkFrame({ words: 12, lanes: 1 }).edges, m.linkFrame({ words: 12, lanes: 1 }).us], [232, 2.9]);
  assert.deepEqual([m.linkFrame({ words: 1, lanes: 2 }).us, m.linkFrame({ words: 1, lanes: 2 }).payloadMbps], [0.5, 32]);
  assert.deepEqual(m.tapWindow(0), { first: -7, last: 7, center: 0 });
  assert.deepEqual(m.tapWindow(5), { first: 3, last: 17, center: 10 });
  assert.equal(m.samplePoint(5, 0).ok, false);
  for (let s = -8; s <= 8; s += 0.5) assert.ok(m.samplePoint(s, m.tapWindow(s).center).ok, `skew ${s}`);
});

test('ring arrivals, capacity and late nodes match the lesson', () => {
  const r = m.ringSchedule({ nodes: 3, updateUs: 12 });
  assert.equal(r.words, 11);
  [3.5, 5.4, 7.3, 9.2].forEach((t, k) => assert.ok(Math.abs(r.arrivals[k] - t) < 1e-9));
  assert.deepEqual(m.ringSchedule({ nodes: 3, updateUs: 7 }).late, [false, false, true, true]);
  const five = m.ringSchedule({ nodes: 5, updateUs: 20 });
  assert.deepEqual([five.words, five.fits], [15, true]);
  assert.ok(Math.abs(five.arrivals.at(-1) - 15.4) < 1e-9);
  assert.equal(m.ringSchedule({ nodes: 6, updateUs: 20 }).fits, false);
});

test('flash: programming only clears bits and wraps inside a page', () => {
  assert.equal(m.flashWrite([0x5a], 0, [0xa7], { page: 1, split: true }).memory[0], 0x02);
  const blank = Array(32).fill(0xff), data = [1, 2, 3, 4, 5, 6, 7, 8];
  const wrapped = m.flashWrite(blank, 5, data, { page: 8, split: false });
  assert.deepEqual(wrapped.memory.slice(0, 9), [4, 5, 6, 7, 8, 1, 2, 3, 0xff]);
  const good = m.flashWrite(blank, 5, data, { page: 8, split: true });
  assert.deepEqual([good.memory.slice(5, 13), good.programs], [data, 2]);
  assert.deepEqual(m.pageChunks(240, 1000, 256).map((c) => c.length), [16, 256, 256, 256, 216]);
});

test('DMA chain: source of every word, round-robin order and cycle count', () => {
  const ok = m.dmaChain({ arriveUs: 5.5, triggerUs: 7, method: 'copy' });
  assert.equal(ok.length, 12);
  assert.deepEqual(ok.map((c, i) => c === 'local' ? i : -1).filter((i) => i >= 0), [4, 5, 6]);
  assert.ok(ok.every((c) => c === 'local' || c === 'new'));
  assert.ok(m.dmaChain({ arriveUs: 8, triggerUs: 7, method: 'pieces' }).includes('old'));
  assert.ok(m.dmaChain({ arriveUs: 7, triggerUs: 7, method: 'copy' }).includes('old'));
  assert.ok(m.dmaChain({ arriveUs: 5, triggerUs: 7, method: 'reverse' }).includes('wrong'));
  assert.deepEqual([0, 1, 2, 5].map((b) => m.dmaOrder(b, [1, 2, 3]).join('')), ['123', '231', '312', '123']);
});
test('SPI slave: one late reply shifts every later answer unless the link recovers', () => {
  const base = { gapUs: 15, serviceUs: 5 };
  assert.equal(m.spiExchange({ ...base, stallUs: 0, recover: false }).wrong, 0);
  const shifted = m.spiExchange({ ...base, stallUs: 20, recover: false });
  assert.deepEqual([shifted.rows[3].got, shifted.rows[4].got, shifted.tailWrong], [null, 3, true]);
  const fixed = m.spiExchange({ ...base, stallUs: 20, recover: true });
  assert.deepEqual([fixed.wrong, fixed.tailWrong], [1, false]);
  // 答案剛好在下一筆開始時才放好，算來不及。
  assert.ok(m.spiExchange({ gapUs: 5, serviceUs: 5, stallUs: 0, recover: false }).wrong > 0);
});
test('main-loop slicing and the second-completion rule', () => {
  assert.deepEqual(m.sliceLoop({ total: 4000, itemUs: 0.5, otherUs: 16, chunk: 56 }), { pieceUs: 28, loopUs: 44, laps: 72, totalUs: 3168 });
  const first = m.applyMoment({ writeUs: 34, wait: 1 });
  assert.deepEqual([first.fresh, first.believeUs, first.effectiveUs], [false, 37, 64]);
  for (let writeUs = 0; writeUs < 64; writeUs += 0.5) assert.equal(m.applyMoment({ writeUs, wait: 2 }).fresh, true, 'write at ' + writeUs);
});

// 獨立手算的標準答案。
const hand = {
  'emb-packet-share': 75, 'emb-dma-swap': 160, 'emb-link-time': 11.4583, 'emb-core-seq': 5, 'emb-sdram-cycles': 5, 'emb-sdram-col': 9,
  'emb-acq-window': 450.5, 'emb-cal-inverse': 25.4054, 'emb-wave-off': 45, 'emb-bringup-energy': 9.9, 'emb-bench-alias': 0.5,
  'emb-hrpwm-steps': 12, 'emb-link-frame': 2.4, 'emb-ring-arrival': 8.5, 'emb-flash-pages': 4,
  'emb-chain-time': 1.1, 'emb-spi-gap': 23, 'emb-slice-chunk': 50, 'emb-slice-total': 2.4, 'emb-done-second': 101,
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

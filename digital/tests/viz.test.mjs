import test from 'node:test';
import assert from 'node:assert/strict';
import { accumulate, FINISH_STEP, WINDOW } from '../measure/accumulator.js';
import { simulate, safeGapMs, LIMIT } from '../measure/ring-buffer.js';
import { runEvents } from '../measure/center-diff.js';
import { powerSeries, averagePower } from '../measure/power-curve.js';
import { residual } from '../measure/calibration-chart.js';
import { claimStatus } from '../measure/evidence.js';
import { prerequisites, STAGES } from '../measure/roadmap-stages.js';
import { fmt } from '../measure/viz-util.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('accumulator reproduces the chapter 1 DC case only after the finish step', () => {
  assert.equal(accumulate(10, 10, 'dc', WINDOW).result, null, 'no result right after the 8th sample');
  const s = accumulate(10, 10, 'dc', FINISH_STEP);
  near(s.sv, 16); near(s.sv2, 32); near(s.svi, 16);
  near(s.result.vrms, 2); near(s.result.irms, 1); near(s.result.p, 2); near(s.result.pf, 1);
});

test('alternating samples give zero average but full RMS', () => {
  const s = accumulate(10, 10, 'alt', FINISH_STEP);
  near(s.sv, 0); near(s.result.vavg, 0); near(s.result.vrms, 2); near(s.result.p, 2);
  near(accumulate(10, 10, 'alt', 3).sv, 2); // +2 −2 +2
});

test('ring buffer overruns exactly past the 9.92 ms guard boundary', () => {
  near(safeGapMs(), 9.92);
  assert.equal(LIMIT, 496);
  assert.equal(simulate(9.92, 30).overrun, false);
  assert.equal(simulate(9.92, 30).maxPending, 496);
  assert.equal(simulate(9.94, 30).overrun, true);
  assert.equal(simulate(4, 6).pending, 100);
  assert.equal(simulate(12, 4).overrun, false, 'not yet: only 200 frames written');
  assert.equal(simulate(12, 12).overrun, true);
});

test('centred difference warms up, outputs n−1 and restarts after a gap', () => {
  assert.equal(runEvents(['next', 'next'], 12).status, 'warmup2');
  const ok = runEvents(['next', 'next', 'next'], 12);
  assert.equal(ok.output.index, 1);
  // 獨立手算：v = 10 sin(2πk/12)，Fs = 1200；(v2 − v0)·Fs/2 = 10·sin(60°)·600
  near(ok.output.slope, 10 * Math.sin(Math.PI / 3) * 600, 1e-6);
  const gap = runEvents(['next', 'next', 'next', 'drop', 'next', 'next'], 12);
  assert.equal(gap.status, 'warmup2');
  assert.deepEqual(gap.lost, [3]);
  assert.equal(runEvents(['next', 'next', 'next', 'drop', 'next', 'next', 'next'], 12).output.index, 5);
  // 12 筆／週期時，割線相對真實斜率小 1 − sin(30°)/(π/6) ≈ 4.5%
  const ratio = ok.output.slope / ok.output.trueSlope;
  near(ratio, Math.sin(Math.PI / 6) / (Math.PI / 6), 1e-9);
});

test('instantaneous power averages to Vp·Ip/2·cos φ over whole periods', () => {
  for (const phase of [0, 30, 60, 90, 120, 180]) {
    near(averagePower(powerSeries(100, 2, phase)), 100 * cos(phase), 1e-9);
  }
  const s = powerSeries(100, 2, 0);
  assert.ok(s.every((d) => d.p >= -1e-9), 'in phase: never negative');
  function cos(deg) { return Math.cos((deg * Math.PI) / 180); }
});

test('calibration residual is zero on the negative side and 2 V at +10000', () => {
  near(residual(-5000), 0);
  near(residual(0), 0);
  near(residual(5000), 1, 1e-9);
  near(residual(10000), 2, 1e-9);
});

test('evidence matrix never proves untested conditions', () => {
  const none = claimStatus([]);
  assert.ok(Object.entries(none).every(([k, v]) => (k === 'untested' ? v === 'impossible' : v === 'missing')));
  const all = claimStatus(['host', 'build', 'timing', 'accuracy']);
  assert.equal(all.untested, 'impossible');
  assert.equal(Object.values(all).filter((v) => v === 'proven').length, 5);
  assert.equal(claimStatus(['host']).realtime, 'missing');
});

test('roadmap prerequisites follow table order', () => {
  assert.deepEqual(prerequisites('A'), []);
  assert.deepEqual(prerequisites('D'), ['A', 'B', 'C']);
  assert.equal(STAGES.length, 7);
});

test('fmt uses a Unicode minus and never prints −0', () => {
  assert.equal(fmt(-1.5, 1), '−1.5');
  assert.equal(fmt(-0.0001, 2), '0.00');
  assert.equal(fmt(null), '—');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../protect/model.js';
import { protectExercises } from '../protect/exercises.js';
import { embeddedExercises } from '../embedded/exercises.js';
import { exercises, checkAnswer } from '../measure/exercises.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('current sensing: hand-computed stages, loading and clipping', () => {
  const s = p.senseChain({ amps: 40 });
  near(s.mA, 20); near(s.senseV, 1); near(s.adcV, 2.85); near(s.readA, 40);
  near(p.senseChain({ amps: -40 }).adcV, 0.45);
  near(p.senseChain({ amps: 40, loadOhm: 2000 }).ohm, 100000 / 2050);
  const top = p.senseChain({ amps: 70 });
  assert.equal(top.clipped, true); near(top.readA, 55);
});
test('remote sense: compensation, limit and open lead', () => {
  const base = { amps: 20, wireMohm: 15, clamp: true };
  near(p.remoteSense({ ...base, remote: false }).load, 11.4);
  const ok = p.remoteSense({ ...base, remote: true, broken: false });
  near(ok.terminal, 12.6); near(ok.load, 12);
  near(p.remoteSense({ ...base, remote: true, broken: true }).terminal, 13);
  assert.equal(p.remoteSense({ ...base, remote: true, broken: true, clamp: false }).tripped, true);
  assert.equal(p.remoteSense({ ...base, amps: 40, remote: true, broken: false }).limited, true);
});
test('enable chain: reset state is decided by the resistor and the inversion', () => {
  const at = (pin, pull, invert) => p.enableChain({ pin, pull, invert }).state;
  assert.equal(at('float', 'none', false), 'unknown');
  assert.deepEqual([at('float', 'down', false), at('float', 'up', false), at('float', 'down', true), at('float', 'up', true)], ['off', 'on', 'on', 'off']);
  assert.deepEqual([at('high', 'down', false), at('high', 'up', true)], ['on', 'off']);
});
test('peak current: latch stops chatter, a missing comparator gives no protection', () => {
  const base = { limitA: 45, sign: 1, both: true };
  assert.equal(p.currentTrip({ ...base, latch: true }).trips, 1);
  assert.ok(p.currentTrip({ ...base, latch: false }).trips > 5);
  const blind = p.currentTrip({ ...base, sign: -1, both: false, latch: true });
  assert.deepEqual([blind.trips, blind.watched], [0, false]);
  assert.ok(blind.peak > 200 && blind.points.at(-1).i < -200);
  assert.equal(p.currentTrip({ ...base, sign: -1, latch: true }).trips, 1);
  assert.equal(p.dacCode(1.125, 2.5, 10), 461);
});
test('fault qualification: the timer must start when the stage is really on', () => {
  const base = { stageMs: 6, blankMs: 10, need: 4 };
  const early = p.faultJudge({ ...base, from: 'command', scene: 'none' });
  assert.deepEqual([early.armMs, early.tripMs, early.verdict], [10, 12, 'false']);
  const good = (scene, extra) => p.faultJudge({ ...base, from: 'stage', scene, ...extra });
  assert.equal(good('none').verdict, 'quiet');
  assert.equal(good('spike').verdict, 'quiet');
  assert.equal(good('spike', { need: 1 }).verdict, 'false');
  assert.deepEqual([good('real').tripMs, good('real').verdict], [31.5, 'correct']);
});
test('ramp: exact terminal, no overshoot, and specification time never shorter', () => {
  assert.equal(p.rampSteps(4800, 40), 150);
  assert.equal(p.rampSteps(1, 40), 1);
  for (const [from, to, steps] of [[0, 1730, 150], [0, 10, 4], [900, 37, 64], [-500, 500, 7], [0, 3, 50], [5, 5, 9]]) {
    const { values } = p.rampRun({ from, to, steps, method: 'exact' });
    assert.equal(values.length, steps + 1);
    assert.equal(values.at(-1), to);
    const dir = Math.sign(to - from);
    for (let k = 1; k < values.length; k++) assert.ok((values[k] - values[k - 1]) * dir >= 0 && (to - values[k]) * dir >= 0);
  }
  const end = (method) => p.rampRun({ from: 0, to: 1730, steps: 150, method }).values.at(-1);
  assert.deepEqual([end('round'), end('decay')], [1800, 1723]);
  for (let spec = 100; spec < 5000; spec += 130) assert.ok(p.rampSteps(spec, 40) * 40 * 0.8 >= spec);
});
test('fan: floor, applied command and tachometer', () => {
  assert.deepEqual([p.fanFloor(20), p.fanFloor(52), p.fanFloor(70), p.fanFloor(20, false)], [25, 55, 100, 100]);
  near(p.fanRpm(1 / 0.015, 2), 2000);
  const base = { tempC: 52, request: 40, sensorOk: true, spinning: true, pulses: 2 };
  const s = p.fanState(base);
  assert.equal(s.applied, 55); near(s.shown, 2200); assert.equal(s.healthy, true);
  assert.equal(p.fanState({ ...base, spinning: false }).healthy, false);
  near(p.fanState({ ...base, pulses: 4 }).shown, 1100);
});

// 獨立手算的標準答案。
const hand = {
  'prot-sense-invert': 20, 'prot-sense-burden': 40, 'prot-remote-term': 24.5, 'prot-logic-margin': 0.5, 'prot-window-code': 120,
  'prot-believe-time': 13, 'prot-ramp-steps': 160, 'prot-ramp-extra': 4, 'prot-fan-rpm': 3300,
};
test('exercises: hand-computed answers, unique ids, one correct option', () => {
  const all = Object.values(protectExercises).flat();
  const taken = new Set([exercises, embeddedExercises].flatMap((group) => Object.values(group).flat().map((x) => x.id)));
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

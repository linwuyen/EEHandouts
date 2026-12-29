/* 《爆機夜班》原型的規則與難度層次，全部用真的引擎跑完整局來確認：
 * 放著不動會爆機；只靠反應（延遲 200–250 ms）的模擬玩家撐得過前段、後段吃力；自動控制穩定通過。
 * 這裡量的是規則，不是手感；好不好玩要人在手機上試。 */
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import * as engine from '../game/engine/buck-stepper.js';
import {Round, START_DUTY, TRACE} from '../game/burst/round.js';
import {CYCLES_PER_SEC, ROUND_SEC, ROUND_CYCLES, TARGET_V, GREEN_V, FLASHOVER_V, BASE_VIN, SURGES, DISTRICTS, vinAt, loadOhmFor} from '../game/burst/level.js';
import {PILOT_DEFAULT, PILOT_RANGE, makePilot} from '../game/burst/pilot.js';
import {bundleBurst} from '../scripts/bundle-burst.mjs';

/* 跑完一局。drive(round) 每拍被叫一次；能量滿了就立刻釋放（最壞情況：負載一直加重）。 */
function play(auto, drive, release = true) {
  const r = new Round(auto), events = [], heat = [0, 0, 0], outside = [0, 0, 0];
  let worst = 0;
  while (!r.done) {
    if (drive) drive(r);
    r.advance(1, events);
    if (release && r.ready) r.release();
    const stage = Math.min(2, Math.floor(r.tSec / 10)), e = Math.abs(r.error);
    heat[stage] = Math.max(heat[stage], r.heat); if (e > GREEN_V) outside[stage]++; worst = Math.max(worst, e);
  }
  return {r, events, heat, outside: outside.map(n => n / (10 * CYCLES_PER_SEC)), worst};
}
/* 只會反應的玩家：看得到輸入變化，但要 delaySec 之後手才跟上，手速也有限。不會預判。 */
function reactivePlayer(delaySec, dutyPerSec = 3) {
  let duty = START_DUTY;
  return r => {
    const target = TARGET_V / (vinAt(Math.max(0, r.tSec - delaySec)) * 0.97), step = dutyPerSec / CYCLES_PER_SEC;
    duty += Math.max(-step, Math.min(step, target - duty)); r.setDuty(duty);
  };
}

/* 時間比例：一局 12000 拍，LC 振盪在畫面上約半秒一次。 */
{
  assert.equal(ROUND_CYCLES, 12000); assert.equal(ROUND_SEC, 30);
  const c = engine.DEFAULT_CONFIG, lcSec = 2 * Math.PI * Math.sqrt(c.inductanceUh * 1e-6 * c.capacitanceUf * 1e-6);
  const onScreen = lcSec / (c.periodUs * 1e-6) / CYCLES_PER_SEC;
  assert.ok(onScreen > 0.45 && onScreen < 0.6, 'LC period on screen: ' + onScreen);
  let end = 0;
  for (const s of SURGES) { assert.ok(s.t >= end && s.dur > 0 && s.t + s.dur <= ROUND_SEC, 'surges are ordered and inside the round'); end = s.t + s.dur; assert.ok(s.to >= 40 && s.to <= 75); }
  assert.equal(vinAt(0), BASE_VIN); assert.equal(vinAt(ROUND_SEC), SURGES.at(-1).to);
  assert.ok(SURGES.slice(0, 4).every(s => s.dur >= 0.8) && SURGES.slice(-6).every(s => s.dur <= 0.25), 'slow first, fast last');
}

/* 電壓真的是引擎逐拍算的：拿同樣的輸入、同樣的 Duty 另外跑一次引擎，每一拍都要一樣。 */
{
  const r = new Round(null), drive = reactivePlayer(0.1), duties = [], sink = [];
  for (let k = 0; k < 4000; k++) { drive(r); duties.push(r.duty); r.advance(1, sink); }
  let s = engine.createState({periodUs: 10, plantDtUs: 1, dutyMax: 0.95});
  for (let k = 0; k < 6000; k++) s = engine.step(s, {vin: BASE_VIN, loadOhm: 12, duty: START_DUTY}).state;
  assert.ok(Math.abs(s.vOut - TARGET_V) < 0.1, 'the round starts settled at 24 V: ' + s.vOut);
  for (let k = 0; k < 4000; k++) {
    const out = engine.step(s, {vin: vinAt(k / CYCLES_PER_SEC), loadOhm: 12, duty: duties[k]}); s = out.state;
    if (k >= 4000 - TRACE) assert.equal(r.traceV[k & (TRACE - 1)], Math.fround(out.record.vOut), 'cycle ' + k);
  }
  assert.equal(r.vOut, s.vOut); assert.equal(r.iL, s.iL);
  const a = play(null, reactivePlayer(0.2)), b = play(null, reactivePlayer(0.2));
  assert.deepEqual([a.r.k, a.r.vOut, a.r.score, a.events], [b.r.k, b.r.vOut, b.r.score, b.events], 'no randomness: two rounds are identical');
}

/* 已知事實：負載突變後這台電源自己會穩住；難的是輸入變化。 */
{
  let s = engine.createState({periodUs: 10, plantDtUs: 1});
  for (let k = 0; k < 6000; k++) s = engine.step(s, {vin: BASE_VIN, loadOhm: 12, duty: START_DUTY}).state;
  let worstLoad = 0;
  for (let k = 0; k < 4000; k++) { s = engine.step(s, {vin: BASE_VIN, loadOhm: loadOhmFor(2), duty: START_DUTY}).state; worstLoad = Math.max(worstLoad, Math.abs(s.vOut - TARGET_V)); }
  assert.ok(worstLoad < GREEN_V, 'a load step stays in the green band without touching anything: ' + worstLoad);
  assert.ok(loadOhmFor(0) === 12 && loadOhmFor(DISTRICTS) < 7 && loadOhmFor(99) === loadOhmFor(DISTRICTS + 2));
}

/* 第一層：放著不動會爆機，而且不是一開場就爆。 */
{
  const idle = play(null, null, false);
  assert.ok(idle.r.blown, 'doing nothing fails');
  assert.ok(idle.r.tSec > 6 && idle.r.tSec < 15, 'idle fails at ' + idle.r.tSec + ' s');
  assert.equal(idle.r.districts, 0);
}

/* 第二層：只靠反應的玩家，前段撐得過，後段吃力。 */
const reactive = {};
for (const delay of [0.2, 0.225, 0.25]) {
  const p = play(null, reactivePlayer(delay)); reactive[delay] = p;
  assert.ok(!p.r.blown || p.r.tSec > 18, delay + ' s: survives the front of the round, got ' + p.r.tSec + ' s');
  assert.ok(p.heat[0] < 0.3, delay + ' s: the first 10 s are comfortable, heat ' + p.heat[0]);
  assert.ok(p.r.districts >= 1, delay + ' s: lights at least one district');
  assert.ok(p.r.blown || p.heat[2] > 0.5, delay + ' s: the back of the round hurts');
  assert.ok(p.outside[1] > p.outside[0] * 2, delay + ' s: the middle is clearly harder than the start');
}
assert.ok(reactive[0.25].r.score <= reactive[0.2].r.score, 'slower reactions never score higher');

/* 第三層：自動控制穩定通過，不管玩家多常釋放（負載多重）。 */
{
  for (const release of [true, false]) {
    const p = play(PILOT_DEFAULT, null, release);
    assert.equal(p.r.blown, null, 'auto finishes the round'); assert.equal(p.r.ended, true);
    assert.ok(p.heat.every(h => h < 0.3), 'auto never gets hot: ' + p.heat);
    assert.ok(p.worst < FLASHOVER_V - TARGET_V - 3, 'auto stays far from flashover: ' + p.worst);
    if (release) { assert.ok(p.r.districts >= DISTRICTS, 'auto lights the whole city: ' + p.r.districts); assert.ok(p.r.score > reactive[0.2].r.score * 1.5, 'and clearly beats the reactive player'); }
  }
  // 升級有意義：調得好更準，亂調真的會爆。
  const tuned = play({kp: 0.15, ki: 30}), stock = play(PILOT_DEFAULT);
  assert.ok(tuned.worst < stock.worst && tuned.r.score > stock.r.score, 'better tuning is visibly better');
  assert.ok(play({kp: 0, ki: 90}).r.blown, 'all patience, no reflexes: blows up');
  assert.ok(play({kp: 0.01, ki: 5}).r.blown, 'too timid: blows up');
  for (const key of ['kp', 'ki']) assert.ok(PILOT_DEFAULT[key] > PILOT_RANGE[key][0] && PILOT_DEFAULT[key] < PILOT_RANGE[key][1]);
  const pilot = makePilot(0.05, 20, 0.5);
  assert.ok(pilot(24, 20) > 0.5 && pilot(24, 30) < 0.5, 'low output raises the duty, high output lowers it');
  // 手動時 setDuty 有效、自動時無效。
  const manual = new Round(null); manual.setDuty(2); assert.equal(manual.duty, 0.9); manual.setDuty(-1); assert.equal(manual.duty, 0.05);
  const auto = new Round(PILOT_DEFAULT); auto.setDuty(0.9); assert.equal(auto.duty, START_DUTY);
  assert.equal(new Round(null).release(), 0, 'nothing to release before the energy is full');
}

/* 單檔打包：所有模組都在裡面，不向外要任何東西，語法正確。 */
{
  const {html, script, modules} = bundleBurst();
  assert.deepEqual(modules.slice().sort(), ['game/burst/audio.js', 'game/burst/level.js', 'game/burst/main.js', 'game/burst/pilot.js', 'game/burst/render.js', 'game/burst/round.js', 'game/engine/buck-stepper.js']);
  assert.doesNotMatch(html, /<script[^>]*\bsrc=|<link\b|@import|url\(|https?:\/\//, 'the single file loads nothing');
  assert.match(html, /<meta name="robots" content="noindex">[\s\S]*原型/);
  const dir = mkdtempSync(join(tmpdir(), 'eehandouts-burst-'));
  try { writeFileSync(join(dir, 'bundle.mjs'), script); const check = spawnSync(process.execPath, ['--check', join(dir, 'bundle.mjs')], {encoding: 'utf8'}); assert.equal(check.status, 0, check.stderr); }
  finally { rmSync(dir, {recursive: true, force: true}); }
  // 原始碼也一樣：不向外載入、標示原型、不被索引、沒有課文與外部連結。
  const page = readFileSync('game/burst/index.html', 'utf8');
  assert.doesNotMatch(page, /https?:\/\/|<a\b/); assert.match(page, /<title>[^<]*原型/);
  for (const f of modules) assert.doesNotMatch(readFileSync(f, 'utf8'), /\bfetch\(|XMLHttpRequest|https?:\/\/|engineering-sandbox-core/, f + ' stays self-contained');
}
console.log('PASS game burst balance:', JSON.stringify({idle: play(null, null, false).r.tSec, reactive: Object.fromEntries(Object.entries(reactive).map(([d, p]) => [d, (p.r.blown || 'ok') + '@' + p.r.tSec.toFixed(1) + ' districts ' + p.r.districts])), auto: play(PILOT_DEFAULT).r.score}));

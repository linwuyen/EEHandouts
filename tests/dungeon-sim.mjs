/* 《過衝巨像》原型的模擬層：二階系統是真的在算、同種子同結果、文案長度、
 * 三種自動玩家的勝負關係、三件裝備都有用、試玩頁面沒有測試後門。
 * 這些只說明機制與數值站得住；好不好玩要由人在實機上判斷。 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim, step, retry, choose, makePlant, stepPlant, DT, OV, SKILLS, GEAR, CAUSE} from '../game/dungeon/sim.js';
import {makePlayer, summarize} from '../scripts/dungeon-bots.mjs';

// ---- 二階系統 ----
function surge(zeta, press, dt = DT) {   // 在 t=0 階躍；press 是按下控制的時刻（null = 不按）
  const P = makePlant(zeta); let peak = 0;
  for (let t = -2; t < 4; t += dt) {
    if (press !== null && Math.abs(t - press) < dt / 2) P.ctrl = SKILLS.control.dur;
    if (Math.abs(t) < dt / 2) P.r = 1.42;
    stepPlant(P, dt); if (P.v > peak) peak = P.v;
  }
  return peak;
}
for (const z of [0.36, 0.27, 0.16, 0.24, 0.13]) {
  const free = surge(z, null);
  assert.ok(free > OV + 0.08, 'ζ=' + z + ' 不控制會越線：' + free.toFixed(3));
  assert.ok(surge(z, 0) < OV - 0.02 && surge(z, -0.15) < OV && surge(z, 0.15) < OV, 'ζ=' + z + ' 抓準時機壓得住');
  assert.ok(surge(z, -1.0) > OV + 0.05, 'ζ=' + z + ' 太早放沒用');
  assert.ok(surge(z, 0.7) > OV + 0.05, 'ζ=' + z + ' 太晚放沒用');
  assert.ok(Math.abs(surge(z, null, DT / 4) - free) < 0.012, 'ζ=' + z + ' 步長縮成 1/4 峰值幾乎不變（是在積分方程式，不是預錄）');
}
assert.ok(surge(0.13, null) > surge(0.36, null) + 0.1, '阻尼越低甩越大');
{ // 無阻尼自然頻率與解析解一致：ζ=0.2 時過衝比例 ≈ exp(-πζ/√(1-ζ²))
  const P = makePlant(0.2, 4.2, 0); let peak = 0; P.r = 2; for (let t = 0; t < 3; t += DT / 8) { stepPlant(P, DT / 8); peak = Math.max(peak, P.v); }
  assert.ok(Math.abs((peak - 2) - Math.exp(-Math.PI * 0.2 / Math.sqrt(1 - 0.04))) < 0.01, '過衝比例符合二階系統解析解：' + (peak - 2).toFixed(4));
}
{ // 打得越猛踢得越高：同一瞬間的衝量越大，峰值越高
  const kick = j => { const P = makePlant(0.16); P.dv += j; let m = 0; for (let t = 0; t < 3; t += DT) { stepPlant(P, DT); m = Math.max(m, P.v); } return m; };
  assert.ok(kick(2) > kick(1) && kick(1) > kick(0.5));
}

// ---- 文案 ----
const len = s => [...s].length;
for (const k of Object.values(SKILLS)) assert.ok(len(k.line) <= 20, k.name + ' 說明 ≤ 20 字');
assert.equal(GEAR.length, 3); assert.equal(new Set(GEAR.map(g => g.id)).size, 3);
for (const g of GEAR) assert.ok(len(g.line) <= 20 && len(g.line) > 0, g.name + ' 說明 ≤ 20 字：' + g.line);
for (const k of ['slam', 'burst', 'oc', 'heavy', 'beam']) assert.ok(CAUSE[k]);

// ---- 同種子同結果；從進場打到結算 ----
function playthrough(seed, gearIndex) {
  const S = createSim(seed), pl = makePlayer('reader', {seed}); const seen = new Set();
  while (S.stage !== 'end' && S.t < 1500) {
    seen.add(S.stage);
    if (S.stage === 'dead') { retry(S); continue; }
    if (S.stage === 'loot') { assert.deepEqual(S.choices, GEAR.map(g => g.id)); choose(S, gearIndex); continue; }
    step(S, pl(S)); S.events.length = 0;
  }
  return {S, seen};
}
const a = playthrough(3, 1), b = playthrough(3, 1);
assert.equal(a.S.stage, 'end', '自動玩家能從進場打到結算');
assert.equal(a.S.t, b.S.t); assert.equal(a.S.p.hp, b.S.p.hp); assert.deepEqual(a.S.stats, b.S.stats);
for (const st of ['w1', 'w1done', 'walk', 'w2', 'w2done', 'bossIntro', 'boss', 'collapse', 'loot', 'boss2Intro', 'boss2', 'collapse2']) assert.ok(a.seen.has(st), '經過階段 ' + st);
assert.equal(a.S.p.gear, 'coil'); assert.ok(a.S.p.skills.control && a.S.p.maxEn === 100);
assert.ok(a.S.stats.kill1 > 120 && a.S.stats.kill1 < 300, '第一次首領約三分鐘：' + a.S.stats.kill1.toFixed(0) + ' s');
assert.ok(a.S.stats.kill2 < a.S.stats.kill1 * 0.7, '帶裝備回打明顯更快');

// ---- 倒下後從首領門口重來，不必重打小怪 ----
{
  const S = createSim(5, {start: 'boss'});
  while (S.stage !== 'dead' && S.t < 200) { step(S, {x: 0, y: 0}); S.events.length = 0; }   // 站著不動
  assert.equal(S.stage, 'dead'); assert.ok(S.deathCause in CAUSE);
  const frac = S.boss.hp / S.boss.maxHp; retry(S);
  assert.equal(S.stage, 'bossIntro'); assert.equal(S.p.hp, S.p.maxHp); assert.equal(S.boss.hp, S.boss.maxHp); assert.equal(S.enemies.length, 0); assert.ok(S.p.y > 560 && frac <= 1);
  let t = 0; while (S.stage === 'bossIntro') { step(S, {}); t += DT; } assert.ok(t < 3, '重來後 3 秒內開打');
}

// ---- 三種自動玩家 ----
const N = 14;
const dps = summarize('dps', N, {maxTries: 3});
assert.equal(dps.winRate, 0, '不理機制只輸出：一定輸');
const reader = summarize('reader', N);
assert.ok(reader.winRate >= 0.9, '看預兆、慢 250 ms 的玩家幾次內會贏：' + reader.winRate);
assert.ok(reader.time > 120 && reader.time < 240, '第一次首領擊殺時間：' + reader.time.toFixed(0));
const novice = summarize('reader', N, {bot: {latency: 0.4, sigma: 0.16}});
assert.ok(novice.deaths > reader.deaths && novice.deaths >= N * 0.4, '反應慢的玩家比較常倒：' + novice.deaths + ' vs ' + reader.deaths);
const late = Object.entries(novice.phases).filter(([k]) => k >= 2).reduce((s, [, v]) => s + v, 0);
assert.ok(late >= novice.deaths * 0.7, '倒下多半在後段：' + JSON.stringify(novice.phases));
const bare = summarize('reader', N, {start: 'boss2'}), bareNovice = summarize('reader', N, {start: 'boss2', bot: {latency: 0.4, sigma: 0.16}});
const mix = {};
for (const g of GEAR) {
  const r = summarize('reader', N, {start: 'boss2', gear: g.id}), rn = summarize('reader', N, {start: 'boss2', gear: g.id, bot: {latency: 0.4, sigma: 0.16}});
  assert.ok(r.winRate >= bare.winRate && r.time < bare.time * 0.85, g.name + ' 讓強化版明顯更快：' + r.time.toFixed(0) + ' vs ' + bare.time.toFixed(0));
  assert.ok(rn.winRate > bareNovice.winRate + 0.2, g.name + ' 讓反應慢的玩家也打得過：' + rn.winRate + ' vs ' + bareNovice.winRate);
  mix[g.id] = r;
}
// 打法不同：線圈把功率全留到控制期間（功率次數 ≈ 控制次數），其他兩件功率放得更勤
assert.ok(Math.abs(mix.coil.casts.power - mix.coil.casts.control) < 1.5 && mix.coil.casts.power / mix.coil.time < mix.cap.casts.power / mix.cap.time && mix.coil.casts.power / mix.coil.time < mix.boots.casts.power / mix.boots.time);

// ---- 試玩頁面沒有測試後門、不載入外部資源 ----
const page = readFileSync('game/dungeon/index.html', 'utf8'), main = readFileSync('game/dungeon/main.js', 'utf8');
assert.match(page, /<meta name="robots" content="noindex">/); assert.match(page, /<title>原型｜/); assert.match(page, /id="tag">原型</);
assert.doesNotMatch(page + main, /https?:\/\/|location\.(search|hash)|URLSearchParams|window\.__|start:\s*['"]boss/, '沒有外部資源、沒有網址參數或除錯入口');
for (const f of ['sim.js', 'render.js', 'audio.js']) assert.doesNotMatch(readFileSync('game/dungeon/' + f, 'utf8'), /https?:\/\/|location\.|fetch\(|import\(/, f + ' 不對外連線');
assert.equal((main.match(/createSim\(/g) || []).length, 1); assert.match(main, /createSim\(\(Math\.random\(\) \* 4294967296\) >>> 0\)/, '頁面只會從頭開始一局');
console.log('PASS dungeon sim:', JSON.stringify({reader: {win: reader.winRate, first: reader.firstTry, time: Math.round(reader.time)}, novice: {win: novice.winRate, first: novice.firstTry}, boss2: {bare: Math.round(bare.time), cap: Math.round(mix.cap.time), coil: Math.round(mix.coil.time), boots: Math.round(mix.boots.time)}}));

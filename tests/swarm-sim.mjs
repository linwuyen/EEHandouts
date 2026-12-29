/* 《電流割草》原型（game/swarm/）的 Node 檢查：卡片規則、同種子同結果、PI 砲塔與熱的行為、
 * 三種自動玩家的存活差距、開場節奏、不留測試後門、可以併成單一 HTML。
 * 完整的平衡表用 node scripts/swarm-balance.mjs 另外跑；這裡只擋明顯退步。 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {UPGRADES, SYNERGIES, ENEMY, createSim, step, grant, turretStep, SIM_DT} from '../game/swarm/sim.js';
import {playRun} from '../scripts/swarm-bots.mjs';

// 卡片：至少 12 種、每張一句不超過 15 字、至少 4 組共鳴且都指向存在的卡。
assert.ok(UPGRADES.length >= 12, 'at least 12 upgrades');
assert.equal(new Set(UPGRADES.map(u => u.id)).size, UPGRADES.length, 'upgrade ids are unique');
for (const u of [...UPGRADES, ...SYNERGIES]) assert.ok([...u.line].length <= 15 && u.line.length > 0, u.name + ' 的說明要在 15 字內：' + u.line);
assert.ok(SYNERGIES.length >= 4, 'at least 4 synergies');
for (const y of SYNERGIES) assert.ok(UPGRADES.some(u => u.id === y.a) && UPGRADES.some(u => u.id === y.b) && y.a !== y.b, 'synergy pair exists: ' + y.id);
assert.ok(Object.keys(ENEMY).filter(k => k !== 'm').length >= 5, 'at least 5 enemy behaviours');

// 同一個種子、同一個自動玩家，結果完全相同；換種子就不同。
const a = playRun(42, 'smart', 'random', 60), b = playRun(42, 'smart', 'random', 60), c = playRun(43, 'smart', 'random', 60);
assert.deepEqual([a.t, a.stats.kills, a.stats.picks], [b.t, b.stats.kills, b.stats.picks], 'deterministic for a seed');
assert.notDeepEqual(a.stats.picks, c.stats.picks, 'a different seed offers different cards');

// PI 砲塔。步階：Kp 越大甩得越過頭。
const overshoot = kp => { const p = {ang: 0, angVel: 0, integ: 0, aimErr: 0}; let max = 0; for (let i = 0; i < 120; i++) { turretStep(p, kp, 0, 1, SIM_DT); max = Math.max(max, p.ang); } return max - 1; };
assert.ok(overshoot(6) < 0.02, 'base Kp barely overshoots: ' + overshoot(6));
assert.ok(overshoot(6 * 1.7 ** 4) > 0.25, 'four stacks of Kp overshoot visibly: ' + overshoot(6 * 1.7 ** 4));
// 目標等速繞行（1 rad/s）：只有 P 會固定落後約 ω/Kp，加上 Ki 落後消失。
const lag = ki => { const p = {ang: 0, angVel: 0, integ: 0, aimErr: 0}; let e = 0; for (let i = 0; i < 600; i++) e = turretStep(p, 6, ki, i * SIM_DT * 1, SIM_DT); return Math.abs(e); };
assert.ok(Math.abs(lag(0) - 1 / 6) < 0.02, 'P only lags a moving target by ω/Kp: ' + lag(0));
assert.ok(lag(18) < 0.01, 'Ki removes the steady lag: ' + lag(18));

// 熱：不升級不會過熱；超頻疊滿會反覆過熱停火；加散熱片後過熱變少。
const heatRun = ids => { const S = createSim(7); ids.forEach(id => grant(S, id)); S.p.maxHp = S.p.hp = 1e9; let hot = 0; for (let i = 0; i < 60 * 40; i++) { S.choices = null; step(S, {x: 0, y: 0}); if (S.p.hot) hot++; S.events.length = 0; } return {S, hot: hot / (60 * 40)}; };
const base = heatRun([]), oc = heatRun(['oc', 'oc', 'oc', 'oc']), cooled = heatRun(['oc', 'oc', 'oc', 'oc', 'sink', 'sink', 'sink']);
assert.equal(base.S.stats.overheats, 0, 'the stock weapon never overheats');
assert.ok(oc.S.stats.overheats >= 5 && oc.hot > 0.1, 'full overclock keeps overheating: ' + oc.S.stats.overheats);
assert.ok(cooled.S.stats.overheats < oc.S.stats.overheats / 2, 'heat sinks cut overheating: ' + cooled.S.stats.overheats + ' vs ' + oc.S.stats.overheats);
// 壓短死區：過熱時直通會傷到自己；有接地（洩放）就不會。
const selfHit = ids => { const S = createSim(7); ids.forEach(id => grant(S, id)); let ev = []; for (let i = 0; i < 90 && !ev.includes('shootThrough'); i++) { S.p.heat = 99.9; step(S, {x: 0, y: 0}); ev = S.events.map(e => e.type); } assert.ok(ev.includes('shootThrough'), 'shoot-through fires on overheat'); return ev.includes('hurt'); };
assert.equal(selfHit(['dead']), true, 'short dead time hurts the player on overheat');
assert.equal(selfHit(['dead', 'gnd']), false, 'grounding bleeds the shoot-through away');

// 三種玩家的存活時間要拉開，開場就在殺怪，第一次升級在 20 秒內。
const med = v => [...v].sort((x, y) => x - y)[v.length >> 1], seeds = [11, 22, 33, 44, 55, 66, 77];
const life = mover => med(seeds.map(s => playRun(s, mover, 'random', 420).t));
const still = life('still'), random = life('random'), smartRuns = seeds.map(s => playRun(s, 'smart', 'random', 420)), smart = med(smartRuns.map(S => S.t));
assert.ok(still < random && random * 2 < smart, `survival spreads out: still ${still.toFixed(0)} s, random ${random.toFixed(0)} s, smart ${smart.toFixed(0)} s`);
assert.ok(smartRuns.filter(S => S.stats.bossSeen).length >= 4, 'a dodging player usually reaches the boss');
for (const S of smartRuns) assert.ok(S.stats.levelTimes[0] < 20, 'first level-up inside 20 s: ' + S.stats.levelTimes[0]);
const early = seeds.map(s => playRun(s, 'smart', 'random', 10).stats.kills);
assert.ok(med(early) >= 10, 'killing plenty in the first 10 s: ' + early);

// 數百隻怪時一步模擬要夠快（60 fps 的一格是 16.7 ms；這裡只擋數量級的退步）。
const big = createSim(3); for (let i = 0; i < 20; i++) grant(big, UPGRADES[i % UPGRADES.length].id); big.t = 200; big.p.maxHp = big.p.hp = 1e9;
let steps = 0; const t0 = performance.now();
for (let i = 0; i < 1200; i++) { big.choices = null; const k = i / 60; step(big, {x: Math.cos(k), y: Math.sin(k)}); big.events.length = 0; steps++; }
const ms = (performance.now() - t0) / steps;
assert.ok(big.stats.peak >= 150, 'the stress run really has a crowd: ' + big.stats.peak);
assert.ok(ms < 5, 'one step with a crowd stays far under a frame: ' + ms.toFixed(2) + ' ms');

// 試玩版不留測試後門、不向外載入任何東西，頁面有標示且不被索引。
const files = readdirSync('game/swarm');
assert.deepEqual(files.sort(), ['audio.js', 'index.html', 'main.js', 'render.js', 'sim.js'], 'game/swarm ships only the game');
for (const f of files) {
  const text = readFileSync('game/swarm/' + f, 'utf8');
  assert.doesNotMatch(text, /https?:\/\/|\/\/cdn|@import|fetch\(|XMLHttpRequest|WebSocket/, f + ' loads nothing from outside');
  assert.doesNotMatch(text, /\b(?:window|globalThis|self)\.(?!AudioContext|webkitAudioContext|innerWidth|innerHeight|devicePixelRatio)\w+/, f + ' exposes no globals');
  assert.doesNotMatch(text, /location\.(search|hash)|URLSearchParams|debug|cheat|__\w+/i, f + ' has no debug switches');
}
const page = readFileSync('game/swarm/index.html', 'utf8');
assert.match(page, /<meta name="robots" content="noindex">/); assert.match(page, /<title>原型｜/); assert.match(page, /id="tag">原型</);
for (const f of readdirSync('.').filter(f => f.endsWith('.html'))) assert.doesNotMatch(readFileSync(f, 'utf8'), /game\/swarm/, f + ' must not link to the prototype');

// 單一 HTML：模組都併進去了，沒有殘留的 import/export，也沒有外部請求。
const dir = mkdtempSync(join(tmpdir(), 'swarm-single-'));
try {
  execFileSync(process.execPath, ['scripts/build-swarm.mjs', join(dir, 'one.html')], {stdio: 'pipe'});
  const one = readFileSync(join(dir, 'one.html'), 'utf8');
  assert.doesNotMatch(one, /^\s*(import|export)\s/m); assert.doesNotMatch(one, /src=|https?:\/\//);
  assert.match(one, /noindex/); assert.match(one, /function createSim/); assert.match(one, /function createRenderer/);
} finally { rmSync(dir, {recursive: true, force: true}); }
console.log('PASS swarm sim:', JSON.stringify({upgrades: UPGRADES.length, synergies: SYNERGIES.length, still: Math.round(still), random: Math.round(random), smart: Math.round(smart), stepMs: +ms.toFixed(2), crowd: big.stats.peak}));

/* 《電流割草》平衡批次：node scripts/swarm-balance.mjs [局數=40]
 * 三種自動玩家 × 各升級路線，印出存活時間、到頭目與通關比例、升級節奏。 */
import {playRun, ROUTES} from './swarm-bots.mjs';
import {BOSS_TIME} from '../game/swarm/sim.js';

const N = Number(process.argv[2]) || 40;
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };
const pct = (a, f) => Math.round(100 * a.filter(f).length / a.length) + '%';
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const rows = [];
function batch(mover, route) {
  const runs = [];
  for (let i = 0; i < N; i++) {
    const alive = {};
    const S = playRun(1000 + i * 7919, mover, route, 420, S => { const m = S.t / 60; if (Math.abs(m - Math.round(m)) < 1 / 7000 && m > 0.5) alive[Math.round(m)] = S.enemies.length; });
    S.alive = alive; runs.push(S);
  }
  const gaps = runs.flatMap(S => S.stats.levelTimes.slice(1).map((t, i) => t - S.stats.levelTimes[i]));
  rows.push({玩家: mover, 路線: route, 存活中位: mmss(med(runs.map(S => S.t))), '存活P10–P90': mmss(q(runs.map(S => S.t), 0.1)) + '–' + mmss(q(runs.map(S => S.t), 0.9)),
    到頭目: pct(runs, S => S.stats.bossSeen), 通關: pct(runs, S => S.over === 'win'), 等級: med(runs.map(S => S.p.lvl)), 首升秒: med(runs.map(S => S.stats.levelTimes[0] ?? 999)).toFixed(1),
    升級間隔中位: med(gaps).toFixed(1), 擊殺: med(runs.map(S => S.stats.kills)), 同場最多怪: med(runs.map(S => S.stats.peak)), '場上怪數@1–4分': [1, 2, 3, 4].map(m => med(runs.filter(S => S.alive[m] !== undefined).map(S => S.alive[m]))).join('/'), 放電: med(runs.map(S => S.stats.ults)), 頭目戰秒: med(runs.filter(S => S.over === 'win').map(S => S.t - BOSS_TIME)).toFixed(0)});
}
const t0 = Date.now();
batch('still', 'random'); batch('random', 'random');
for (const r of Object.keys(ROUTES)) batch('smart', r);
console.table(rows);
console.log('頭目出場 ' + mmss(BOSS_TIME) + '；每格 ' + N + ' 局；' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');

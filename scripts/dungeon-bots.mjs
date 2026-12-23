/* 《過衝巨像》的自動玩家：node scripts/dungeon-bots.mjs [每種跑幾個種子，預設 40]
 * dps    ：不理機制，貼臉一直放功率（應該輸）
 * reader ：會看預兆，但所有判斷晚 250 ms、按鍵時機有 ±70 ms 誤差（幾次內應該贏）
 * 初見   ：同一個 reader，但晚 450 ms、誤差 ±180 ms、每次預兆有 25% 沒注意到（粗略代表第一次玩的人）
 * 再讓 reader 帶每件裝備打強化版，和不帶裝備比較。
 * 這只能說明機制與數值站得住，不能說明人玩起來興不興奮。 */
import {createSim, step, retry, canCast, DT, OV, SKILLS, ROOMS} from '../game/dungeon/sim.js';

function gauss(rng) { return Math.sqrt(-2 * Math.log(1 - rng() * 0.999999)) * Math.cos(6.283185 * rng()); }
function rngOf(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** 玩家從畫面上讀得到的東西（預兆的時間點都能從波形或地板看出來）。 */
export function observe(S) {
  const B = S.boss, o = {t: S.t, haz: S.haz.filter(h => !h.done).map(h => ({x: h.x, y: h.y, r: h.r, at: S.t + h.at - h.t})), step: null, rel: null, trip: null, zones: null, beam: null, v: 1, dv: 0, ctrl: 0, stun: 0, phase: 0};
  if (!B) return o;
  o.v = B.plant.v; o.dv = B.plant.dv; o.ctrl = B.plant.ctrl; o.stun = B.stun; o.phase = B.phase;
  for (const a of B.acts) {
    if (a.type === 'surge' && !a.stepped) o.step = S.t + a.pre + a.wind - a.t;
    if (a.type === 'load' && !a.rel) o.rel = S.t + a.tele + a.on - a.t;
    if (a.type === 'oc' && !a.fired) o.trip = S.t + a.dur - a.t;
  }
  if (B.zones) o.zones = {q: B.zones.q.slice(), state: B.zones.state};
  if (B.beam && B.beam.warm <= 0) o.beam = {ang: B.beam.ang, dir: B.zones ? 0 : B.beam.dir};
  return o;
}

export function makeBot(kind, opts = {}) {
  const lat = Math.round((opts.latency ?? 0.25) / DT), sigma = opts.sigma ?? 0.07, rng = rngOf(opts.seed ?? 7), buf = [], lag = opts.inputLag ?? 0, miss = opts.miss ?? 0;   // inputLag：瀏覽器測試裡觸控事件本身的延遲，提早按來抵銷
  const plan = {step: null, rel: null, trip: null};   // 每個預兆只決定一次按鍵時刻
  const done = new Set();
  return function bot(S) {
    const p = S.p, B = S.boss, input = {x: 0, y: 0, cast: {}};
    if (!B || (S.stage !== 'boss' && S.stage !== 'boss2')) return input;
    buf.push(observe(S)); if (buf.length > lat + 1) buf.shift();
    const o = buf[0], gear = p.gear, cx = B.x, cy = B.y;
    const ang = Math.atan2(p.y - cy, p.x - cx);
    if (kind === 'dps') {
      const tx = cx, ty = cy + 118; const d = Math.hypot(tx - p.x, ty - p.y);
      if (d > 4) { input.x = (tx - p.x) / d; input.y = (ty - p.y) / d; }
      if (canCast(S, 'power')) input.cast.power = true;
      return input;
    }
    // ---- 站位 ----
    let ta = ang, rad = 122;
    if (o.zones && !(gear === 'boots')) {   // 走到最近的安全象限
      let best = null, bd = 9;
      for (let q = 0; q < 4; q++) if (!o.zones.q[q]) { const a = Math.atan2(q & 2 ? 1 : -1, q & 1 ? 1 : -1), d = Math.abs(Math.atan2(Math.sin(a - ang), Math.cos(a - ang))); if (d < bd) { bd = d; best = a; } }
      if (best !== null) ta = best;
    } else if (o.zones && gear === 'boots' && o.zones.state === 'on') {   // 長靴：故意踩進重場充能
      let best = null, bd = 9;
      for (let q = 0; q < 4; q++) if (o.zones.q[q]) { const a = Math.atan2(q & 2 ? 1 : -1, q & 1 ? 1 : -1), d = Math.abs(Math.atan2(Math.sin(a - ang), Math.cos(a - ang))); if (d < bd) { bd = d; best = a; } }
      if (best !== null) ta = best;
    } else if (o.beam) {   // 待在兩臂中間，跟著轉
      const rel = Math.atan2(Math.sin(ang - o.beam.ang), Math.cos(ang - o.beam.ang));
      ta = o.beam.ang + (rel >= 0 ? Math.PI / 2 : -Math.PI / 2) + o.beam.dir * 0.25;
    }
    let tx = cx + Math.cos(ta) * rad, ty = cy + Math.sin(ta) * rad;
    // 繞著首領走弧線，不穿過身體
    const da = Math.atan2(Math.sin(ta - ang), Math.cos(ta - ang));
    if (Math.abs(da) > 0.5) { const a2 = ang + Math.sign(da) * 0.5; tx = cx + Math.cos(a2) * (rad + 10); ty = cy + Math.sin(a2) * (rad + 10); }
    tx = Math.max(40, Math.min(320, tx)); ty = Math.max(ROOMS.boss.y0 + 14, Math.min(ROOMS.boss.y1 - 14, ty));
    let mx = tx - p.x, my = ty - p.y; const md = Math.hypot(mx, my);
    if (md > 5) { mx /= md; my /= md; } else { mx = my = 0; }
    for (const h of o.haz) {   // 重錘：往圈外走
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (d < h.r + 16) { let ax = (p.x - h.x) / (d || 1), ay = (p.y - h.y) / (d || 1); if (d < 3) { ax = Math.cos(ang + 1.57); ay = Math.sin(ang + 1.57); } mx = ax; my = ay; }
    }
    input.x = mx; input.y = my;
    // ---- 技能時機 ----
    const mark = (key, at, lead) => { const id = key + Math.round(at * 10); if (!done.has(id) && plan[key]?.id !== id) { if (rng() < miss) done.add(id); else plan[key] = {id, t: at - lead - lag + gauss(rng) * sigma}; } };   // miss：沒注意到這次預兆
    if (o.step !== null) mark('step', o.step, 0.03);
    if (o.rel !== null) mark('rel', o.rel, 0.03);
    if (o.trip !== null) mark('trip', o.trip, gear === 'cap' ? 0.7 : 0.2);
    const due = key => plan[key] && S.t >= plan[key].t;
    const fin = key => { done.add(plan[key].id); plan[key] = null; };
    for (const key of ['step', 'rel']) if (due(key)) {
      if (S.t > plan[key].t + (gear === 'cap' ? 0.9 : 0.5)) fin(key);
      else if (canCast(S, 'control')) { input.cast.control = true; fin(key); }
      else if (gear === 'cap' && canCast(S, 'shield') && S.t >= plan[key].t + 0.1) { input.cast.shield = true; fin(key); }   // 反射電容：沒控制就拿盾吃電弧
    }
    if (due('trip')) { if (S.t > plan.trip.t + 0.3) fin('trip'); else if (canCast(S, 'shield')) { input.cast.shield = true; fin('trip'); } }
    if (o.v > OV - 0.04 && o.dv > 0.1 && o.ctrl <= 0 && p.shieldT <= 0 && canCast(S, 'shield') && !input.cast.shield && !(plan.trip && plan.trip.t - S.t < 1.5)) input.cast.shield = true;   // 眼看要越線
    // ---- 功率：留夠接下來要用的 ----
    const soon = Math.min(plan.step ? plan.step.t : 99, plan.rel ? plan.rel.t : 99) - S.t;
    const reserve = gear === 'boots' && p.heavy ? 0 : o.phase >= 3 || B.enh ? 55 : 30;
    let fire = canCast(S, 'power') && !input.cast.control && !input.cast.shield && (p.en >= SKILLS.power.cost + reserve) && (soon > 2.6 || o.ctrl > 0.3) && (o.v < OV - 0.4 || o.ctrl > 0.3);   // 波形還沒回穩就不貪
    if (gear === 'coil') {   // 阻尼線圈：功率留到控制期間（控制本身留給下一次暴衝）
      fire = canCast(S, 'power') && o.ctrl > 0.3 && p.en >= SKILLS.power.cost + 25;
    }
    
    if (fire) input.cast.power = true;
    return input;
  };
}

/** 從進場一路打到結算的玩家：小怪階段用簡單規則，首領戰交給 makeBot。 */
export function makePlayer(kind = 'reader', opts = {}) {
  let bot = null, key = '';
  return function player(S) {
    const p = S.p, out = {x: 0, y: 0, cast: {}};
    const go = (tx, ty) => { const d = Math.hypot(tx - p.x, ty - p.y); if (d > 4) { out.x = (tx - p.x) / d; out.y = (ty - p.y) / d; } };
    if (S.stage === 'boss' || S.stage === 'boss2') {
      const k = S.stage + S.attempts.boss + '/' + S.attempts.boss2;
      if (k !== key) { key = k; bot = makeBot(kind, {...opts, seed: (opts.seed ?? 7) + S.attempts.boss * 3 + S.attempts.boss2 * 5}); }
      return bot(S);
    }
    if (S.pickups.length) { go(S.pickups[0].x, S.pickups[0].y); return out; }
    if (S.stage === 'walk') { go(180, p.y - 60); if (Math.abs(p.x - 180) > 12) { out.x = Math.sign(180 - p.x); out.y *= 0.4; } return out; }
    if (S.stage === 'w1' || S.stage === 'w2') {
      let tg = null, td = 1e9, cr = null, cd = 1e9;
      for (const e of S.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (e.kind === 'crawler') { if (d < cd) { cd = d; cr = e; } } else if (d < td) { td = d; tg = e; } }
      const main = tg || cr;
      if (main && main.kind === 'sentry') {   // 一次只進一座哨兵的射程：站在遠離其他哨兵的那一側
        let ox = 0, oy = 0, n = 0; for (const e of S.enemies) if (e.kind === 'sentry' && e !== main) { ox += e.x; oy += e.y; n++; }
        let ax = n ? main.x - ox / n : 0, ay = n ? main.y - oy / n : 1; const al = Math.hypot(ax, ay) || 1;
        go(Math.max(40, Math.min(320, main.x + ax / al * 80)), main.y + ay / al * 80);
      } else if (main) { const want = main.kind === 'spring' ? 95 : 60, d = Math.hypot(main.x - p.x, main.y - p.y) || 1; if (d > want + 10) go(main.x, main.y); else if (d < want - 10) { out.x = (p.x - main.x) / d; out.y = (p.y - main.y) / d; } }
      if (cr && cd < 40 && cr !== main) { out.x = (p.x - cr.x) / cd; out.y = (p.y - cr.y) / cd; }
      for (const e of S.enemies) { if (e.kind === 'sentry' && e.state === 'ramp' && e.t < 0.25 && Math.hypot(e.x - p.x, e.y - p.y) < 180 && canCast(S, 'shield')) out.cast.shield = true; if (e.kind === 'spring' && e.state === 'wind' && e.t < 0.06 && canCast(S, 'control')) out.cast.control = true; }
      if (canCast(S, 'power') && p.en > 62 && !out.cast.shield && !out.cast.control) out.cast.power = true;
    }
    return out;
  };
}

/** 打一場首領戰（含重來），回傳第幾次嘗試贏、每次倒在哪。 */
export function runFight(kind, {seed = 1, start = 'boss', gear = null, maxTries = 5, bot = {}} = {}) {
  const S = createSim(seed, {start, gear}), want = start === 'boss' ? 'collapse' : 'collapse2';
  const deaths = []; let b = makeBot(kind, {...bot, seed: seed * 31 + 5}), n = 0;
  for (let tries = 1; tries <= maxTries; tries++) {
    const t0 = S.t;
    while (S.stage !== 'dead' && S.stage !== want && S.t - t0 < 420) { step(S, b(S)); S.events.length = 0; if (++n > 4e6) break; }
    if (S.stage === want) return {win: tries, time: S.t - S.fightT0 - (S.t - S.fightT0 - S.stats[start === 'boss' ? 'kill1' : 'kill2']), hp: S.p.hp, deaths, stats: S.stats, S};
    if (S.stage !== 'dead') { deaths.push({phase: S.boss.phase, cause: 'timeout', frac: S.boss.hp / S.boss.maxHp}); return {win: 0, deaths, stats: S.stats, S}; }
    deaths.push({phase: S.boss.phase, cause: S.deathCause, frac: S.boss.hp / S.boss.maxHp, t: S.t - S.fightT0});
    retry(S); b = makeBot(kind, {...bot, seed: seed * 31 + 5 + tries});
  }
  return {win: 0, deaths, stats: S.stats, S};
}

export function summarize(kind, n, o = {}) {
  const res = []; for (let s = 1; s <= n; s++) res.push(runFight(kind, {...o, seed: s}));
  const wins = res.filter(r => r.win), first = res.filter(r => r.win === 1), avg = (a, f) => a.length ? a.reduce((x, r) => x + f(r), 0) / a.length : 0;
  const d = res.flatMap(r => r.deaths), causes = {}, phases = {};
  for (const x of d) { causes[x.cause] = (causes[x.cause] || 0) + 1; phases[x.phase] = (phases[x.phase] || 0) + 1; }
  return {n, winRate: wins.length / n, firstTry: first.length / n, avgTries: avg(wins, r => r.win), time: avg(wins, r => r.time), hp: avg(wins, r => r.hp), deaths: d.length, causes, phases,
    fracAtDeath: avg(d.map(x => ({f: x.frac})), r => r.f), casts: {power: avg(res, r => r.stats.casts.power), control: avg(res, r => r.stats.casts.control), shield: avg(res, r => r.stats.casts.shield)},
    perfect: avg(res, r => r.stats.perfect), stabilized: avg(res, r => r.stats.stabilized)};
}

if (typeof process !== 'undefined' && import.meta.url === 'file://' + process.argv[1]) {
  const n = Number(process.argv[2]) || 40, f = x => typeof x === 'number' ? x.toFixed(2) : JSON.stringify(x);
  const show = (label, r) => console.log(label.padEnd(26) + ` 勝率 ${(r.winRate * 100).toFixed(0)}%  一次過 ${(r.firstTry * 100).toFixed(0)}%  平均第 ${f(r.avgTries)} 次贏  擊殺 ${r.time.toFixed(0)} s  剩血 ${r.hp.toFixed(0)}  倒下 ${r.deaths} 次 階段${f(r.phases)} 死因${f(r.causes)} 倒下時首領剩 ${(r.fracAtDeath * 100).toFixed(0)}%\n` + ' '.repeat(26) + ` 施放 功率${f(r.casts.power)} 控制${f(r.casts.control)} 保護${f(r.casts.shield)} 完美格擋${f(r.perfect)} 穩住${f(r.stabilized)}`);
  console.log('== 第一次首領（每個種子最多 5 次嘗試）==');
  show('只輸出 dps', summarize('dps', n));
  show('看預兆 reader (250ms)', summarize('reader', n));
  const NEW = {latency: 0.45, sigma: 0.18, miss: 0.25};
  show('初見 (450ms,±180,漏25%)', summarize('reader', n, {bot: NEW}));
  console.log('== 強化版首領 ==');
  show('reader 不帶裝備', summarize('reader', n, {start: 'boss2'}));
  for (const g of ['cap', 'coil', 'boots']) show('reader + ' + g, summarize('reader', n, {start: 'boss2', gear: g}));
  show('初見 + cap', summarize('reader', n, {start: 'boss2', gear: 'cap', bot: NEW}));
  show('初見 + coil', summarize('reader', n, {start: 'boss2', gear: 'coil', bot: NEW}));
  show('初見 + boots', summarize('reader', n, {start: 'boss2', gear: 'boots', bot: NEW}));
  show('初見 不帶裝備', summarize('reader', n, {start: 'boss2', bot: NEW}));
}

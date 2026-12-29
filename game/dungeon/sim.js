/* 《過衝巨像》原型的模擬層：不碰畫面與聲音，固定步長，同種子同結果。
 * 首領的「輸出電壓」是一個真的二階系統（stepPlant），玩家的控制技能就是加進去的阻尼輸入；
 * 傷害數字、過流斜坡、重場、時間軸都是遊戲誇飾。 */
export const DT = 1 / 60, W = 360, WALL = 26, OV = 1.5;
export const ROOMS = {boss: {y0: 40, y1: 640, cx: 180, cy: 300}, r2: {y0: 700, y1: 1180}, r1: {y0: 1240, y1: 1720}};
export const SKILLS = {
  power: {name: '功率', cost: 35, cd: 7, line: '爆發一擊，接著連射三秒'},
  control: {name: '控制', cost: 30, cd: 6, dur: 0.9, line: '壓住正要暴衝的波形'},
  shield: {name: '保護', cost: 25, cd: 5, dur: 0.9, perfect: 0.5, line: '擋下一擊，抓準會反彈'},
};
export const GEAR = [
  {id: 'cap', name: '反射電容', glyph: '◈', hue: 'gold', line: '護盾加長，擋到就完美反彈'},
  {id: 'coil', name: '阻尼線圈', glyph: '◎', hue: 'violet', line: '控制拉長，期間傷害加倍'},
  {id: 'boots', name: '接地長靴', glyph: '⏚', hue: 'green', line: '站進重場：免傷、充能、火力加倍'},
];
export const CAUSE = {slam: '重錘', burst: '過衝電弧', oc: '過流爆發', heavy: '重場', beam: '匯流排光束', bite: '碎屑蟲', sentry: '哨兵爆發', spring: '彈簧衛士電弧'};
export const SENTRY_RANGE = 170;
const HP1 = 10500, HP2 = 8000, KICK = 0.0105, RANGE = 250, NEAR = 140;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---- 二階系統：v'' + 2ζω v' + ω² v = ω²(r + i − L)，i 是首領自己的慢積分器（沒有抗飽和）。
 * 控制技能 = ctrl 秒內多加 ctrlZ 的阻尼（速度回授）並凍結積分器。半隱式尤拉，dt = 1/60 s 時穩定。 ---- */
export function makePlant(zeta, w = 4.2, ki = 0.6) { return {v: 1, dv: 0, i: 0, r: 1, L: 0, zeta, w, ki, ctrl: 0, ctrlZ: 0.8}; }
export function stepPlant(P, dt) {
  const z = P.zeta + (P.ctrl > 0 ? P.ctrlZ : 0), target = P.r + P.i - P.L;
  P.dv += (-2 * z * P.w * P.dv - P.w * P.w * (P.v - target)) * dt;
  P.v += P.dv * dt;
  if (P.ctrl > 0) P.ctrl -= dt;   // 控制期間也凍結積分器
  else P.i = clamp(P.i + P.ki * (P.r - P.v) * dt, -0.6, 0.6);
}

const SCRIPT = {
  1: {period: 15, ev: [[0.6, 'slam'], [2.6, 'surge'], [5.6, 'slam'], [7.6, 'slam'], [9, 'oc', 2.6], [12.8, 'slam']]},
  2: {period: 22, ev: [[0.5, 'load', 2], [9, 'slam'], [10.4, 'oc', 2.6], [14.6, 'surge'], [17.6, 'slam'], [19.2, 'oc', 2.2]]},
  3: {period: 19, ev: [[0.5, 'surge'], [2.3, 'oc', 2.0], [5.8, 'slam2'], [7.6, 'load', 3], [11.2, 'oc', 2.4], [15.6, 'slam2'], [17.4, 'slam']]},
};
const SCRIPT2 = {
  1: {period: 17, ev: [[0.5, 'load', 2], [7.6, 'oc', 2.4], [11, 'surge'], [14.5, 'slam'], [15.7, 'slam']]},
  2: {period: 17.5, ev: [[0.5, 'surge'], [2.2, 'oc', 2.0], [5.5, 'slam2'], [6.8, 'load', 3], [10.4, 'oc', 2.4], [15, 'slam2']]},
};
const ZETA = {1: 0.36, 2: 0.27, 3: 0.16}, ZETA2 = {1: 0.24, 2: 0.13};

export function createSim(seed = 1, opts = {}) {
  const S = {
    t: 0, rng: mulberry32(seed), stage: 'w1', sub: 0, stageT: 0, events: [], enemies: [], haz: [], pickups: [], boss: null,
    gates: {g1: false, g2: false, door: false}, fight: null, tryDmg: {}, deadT: 0, deathCause: null, attempts: {boss: 0, boss2: 0}, choices: null,
    p: {x: 180, y: 1660, r: 9, hp: 100, maxHp: 100, en: 70, maxEn: 70, cd: {power: 0, control: 0, shield: 0}, skills: {power: true, control: false, shield: true},
      gear: null, shieldT: 0, shieldAt: -9, hasteT: 0, atkT: 0.4, hurtT: 0, heavy: false, beamImm: 0, fx: 0, fy: -1, moving: false, target: null},
    stats: {casts: {power: 0, control: 0, shield: 0}, perfect: 0, blocked: 0, stabilized: 0, early: 0, late: 0, shieldMiss: 0, deaths: 0, kill1: 0, kill2: 0, dmgTaken: {}, hpAtKill: [0, 0]},
  };
  spawnWave1(S, 0);
  S.boss = makeBoss(false);   // 進房前就看得到沉睡的巨像
  if (opts.start === 'boss' || opts.start === 'boss2') {   // 自動玩家與測試用；試玩頁面沒有任何進入點
    S.enemies.length = 0; S.gates.g1 = S.gates.g2 = true; S.p.skills.control = true; S.p.maxEn = S.p.en = 100;
    S.p.x = 180; S.p.y = 600;
    if (opts.start === 'boss2') { if (opts.gear) equip(S.p, opts.gear); startBoss(S, true); } else startBoss(S, false);
  }
  return S;
}

const ev = (S, type, d) => { S.events.push(d ? Object.assign(d, {type}) : {type}); };
const popup = (S, text, x, y, kind) => ev(S, 'popup', {text, x, y, kind});

/* ---------------- 小怪 ---------------- */
function crawler(S, x, y) { S.enemies.push({kind: 'crawler', x, y, r: 8, hp: 22, maxHp: 22, biteT: 0.6, stun: 0, wob: S.rng() * 6}); }
function sentry(S, x, y, delay) { S.enemies.push({kind: 'sentry', x, y, r: 14, hp: 300, maxHp: 300, cur: 0, state: 'idle', t: delay, n: 0, stun: 0}); }
function spring(S, x, y) { S.enemies.push({kind: 'spring', x, y, r: 20, hp: 2600, maxHp: 2600, plant: makePlant(0.3), state: 'idle', t: 2.2, n: 0, stun: 0, fired: false, judge: null, adds: 0}); }
function spawnWave1(S, sub) {
  S.sub = sub;
  if (sub === 0) { sentry(S, 180, 1400, 1.2); for (const [x, y] of [[100, 1440], [260, 1440], [180, 1320]]) crawler(S, x, y); }
  else if (sub === 1) { sentry(S, 96, 1350, 1.0); sentry(S, 264, 1350, 3.7); for (const [x, y] of [[60, 1280], [300, 1280], [150, 1270], [210, 1270]]) crawler(S, x, y); }
  else { sentry(S, 180, 1310, 1.0); sentry(S, 70, 1500, 2.8); sentry(S, 290, 1500, 4.6); for (const [x, y] of [[60, 1270], [300, 1270], [120, 1700], [240, 1700], [180, 1270]]) crawler(S, x, y); }
}
function spawnWave2(S) { S.sub = 0; spring(S, 180, 860); for (const [x, y] of [[80, 800], [280, 800], [180, 760]]) crawler(S, x, y); }

function hurtEnemy(S, e, dmg, src) {
  const m = e.stun > 0 && e.kind === 'spring' ? 2.5 : 1;
  e.hp -= dmg * m; e.flash = 0.12;
  if (e.plant && src !== 'reflect') e.plant.dv += KICK * dmg * 1.4;
  ev(S, 'hitE', {x: e.x, y: e.y, dmg: dmg * m, big: src === 'power' || src === 'reflect'});
  if (e.hp <= 0 && !e.dead) { e.dead = true; ev(S, 'killE', {x: e.x, y: e.y, kind: e.kind}); }
}

function stepEnemies(S) {
  const p = S.p;
  for (const e of S.enemies) {
    if (e.flash > 0) e.flash -= DT;
    if (e.stun > 0) { e.stun -= DT; if (e.kind !== 'spring') continue; }
    if (e.kind === 'crawler') {
      const d = dist(e.x, e.y, p.x, p.y) || 1; e.wob += DT * 5;
      if (d > e.r + p.r + 1) { const s = 56 * DT, wx = Math.cos(e.wob) * 0.35; e.x += ((p.x - e.x) / d + (p.y - e.y) / d * wx) * s; e.y += ((p.y - e.y) / d - (p.x - e.x) / d * wx) * s; }
      e.biteT -= DT;
      if (d < e.r + p.r + 4 && e.biteT <= 0) { e.biteT = 1.0; damagePlayer(S, 4, 'bite', false, e); }
    } else if (e.kind === 'sentry') {
      e.t -= DT;
      if (e.state === 'idle') { e.cur = Math.max(0, e.cur - DT * 3); if (e.t <= 0) { e.state = 'ramp'; e.t = 2.4; ev(S, 'sentryRamp', {x: e.x, y: e.y}); } }
      else { e.cur = 1 - e.t / 2.4;
        if (e.t <= 0) { e.state = 'idle'; e.t = 3.0; e.n++; const res = dist(e.x, e.y, p.x, p.y) <= SENTRY_RANGE ? damagePlayer(S, 22, 'sentry', true, e) : 'miss'; ev(S, 'sentryBlast', {x: e.x, y: e.y, res}); if (res === 'perfect') hurtEnemy(S, e, 300, 'reflect'); } }
    } else if (e.kind === 'spring') {
      const P = e.plant; stepPlant(P, DT);
      const d = dist(e.x, e.y, p.x, p.y) || 1;
      if (e.stun <= 0 && d > 70) { e.x += (p.x - e.x) / d * 26 * DT; e.y += (p.y - e.y) / d * 26 * DT; }
      if (e.stun <= 0) e.t -= DT;
      if (e.state === 'idle' && e.t <= 0) { e.state = 'wind'; e.t = 1.0; ev(S, 'springWind', {x: e.x, y: e.y}); }
      else if (e.state === 'wind' && e.t <= 0) { e.state = 'hold'; e.t = 2.0; P.r = 1.44; e.judge = {t0: S.t, ctrl: false, burst: false}; }
      else if (e.state === 'hold' && e.t <= 0) { e.state = 'idle'; e.t = 2.4; P.r = 1; e.n++; }
      if (P.v > OV) { if (P.dv <= 0 && !e.fired) { e.fired = true; if (e.judge) e.judge.burst = true; const hit = d < 165; ev(S, 'springBurst', {x: e.x, y: e.y, r: 165}); if (hit) damagePlayer(S, 20, 'spring', true, e); } }
      else if (P.v < OV - 0.03) e.fired = false;
      if (e.judge) { const j = e.judge; if (P.ctrl > 0) j.ctrl = true;
        if ((S.t - j.t0 > 0.35 && P.dv <= 0) || S.t - j.t0 > 1.4) { if (!j.burst && j.ctrl) { e.stun = 3; P.ctrl = Math.max(P.ctrl, 3); S.stats.stabilized++; p.en = Math.min(p.maxEn, p.en + 15); ev(S, 'stabilize', {x: e.x, y: e.y, small: true}); popup(S, '穩住！', e.x, e.y - 34, 'good'); } else if (j.burst) timingPopup(S, j, e); e.judge = null; } }
      if (e.adds < 2 && e.hp < e.maxHp * (e.adds ? 0.33 : 0.66)) { e.adds++; for (const [x, y] of [[60, 730], [300, 730], [180, 1150]]) crawler(S, x, y); ev(S, 'adds'); }
    }
  }
  if (S.enemies.some(e => e.dead)) S.enemies = S.enemies.filter(e => !e.dead);
}
function timingPopup(S, j, at) {
  const c = S.p.lastCtrl ?? -99;
  if (c > j.t0 - 2.5 && c < j.t0 - SKILLS.control.dur + 0.05) { S.stats.early++; popup(S, '太早', at.x, at.y - 34, 'bad'); }
  else if (c >= j.t0 && j.burst) { S.stats.late++; popup(S, '太晚', at.x, at.y - 34, 'bad'); }
}

/* ---------------- 玩家 ---------------- */
function damagePlayer(S, amt, cause, heavy, src) {
  const p = S.p;
  if (p.hp <= 0 || S.stage === 'dead') return 'none';
  if (p.shieldT > 0) {
    const perfect = heavy && (p.gear === 'cap' || S.t - p.shieldAt <= SKILLS.shield.perfect);
    if (perfect) {
      S.stats.perfect++; p.en = Math.min(p.maxEn, p.en + (p.gear === 'cap' ? 50 : 25));
      if (p.gear === 'cap') p.cd.power = 0;
      ev(S, 'perfect', {x: p.x, y: p.y, cause, cap: p.gear === 'cap'}); popup(S, '完美格擋！', p.x, p.y - 26, 'good');
      if (S.boss && src === S.boss) { hitBoss(S, p.gear === 'cap' ? 420 : 200, 'reflect'); S.boss.stun = Math.max(S.boss.stun, 1.6); }
      return 'perfect';
    }
    S.stats.blocked++; ev(S, 'block', {x: p.x, y: p.y, cause}); return 'block';
  }
  p.hp -= amt; p.hurtT = 0.35; S.stats.dmgTaken[cause] = (S.stats.dmgTaken[cause] || 0) + amt; S.tryDmg[cause] = (S.tryDmg[cause] || 0) + amt;
  ev(S, 'hurt', {amt, cause, heavy: !!heavy});
  if (heavy && S.t - p.shieldAt < 2.6 && S.t - p.shieldAt > (p.shieldDur || SKILLS.shield.dur)) { S.stats.shieldMiss++; popup(S, '太早', p.x, p.y - 26, 'bad'); }
  if (p.hp <= 0) { p.hp = 0; S.deathCause = cause; S.fight = S.stage; S.stage = 'dead'; S.deadT = 0; S.stats.deaths++; ev(S, 'dead', {cause, bossFrac: S.boss ? Math.max(0, S.boss.hp / S.boss.maxHp) : null, phase: S.boss ? S.boss.phase : 0}); }
  return 'hit';
}

function nearestTarget(S, range) {
  const p = S.p; let best = null, bd = range;
  for (const e of S.enemies) { const d = dist(p.x, p.y, e.x, e.y) - e.r - (e.kind === 'crawler' ? 40 : 0); if (d < bd) { bd = d; best = e; } }
  const B = S.boss;
  if (B && B.hp > 0 && (S.stage === 'boss' || S.stage === 'boss2')) { const d = dist(p.x, p.y, B.x, B.y) - B.r; if (d < bd) best = B; }
  return best;
}
function strike(S, target, dmg, src) {
  const p = S.p, near = dist(p.x, p.y, target.x, target.y) < (target === S.boss ? NEAR : 90);
  const d = dmg * (near ? 1.5 : 1);
  ev(S, 'shot', {x0: p.x, y0: p.y, x1: target.x, y1: target.y, near, power: src === 'power'});
  if (target === S.boss) hitBoss(S, d, src); else hurtEnemy(S, target, d, src);
  p.en = Math.min(p.maxEn, p.en + (src === 'power' ? 0 : 0.6));
}
export function canCast(S, k) { const p = S.p; return p.skills[k] && p.cd[k] <= 0 && p.en >= SKILLS[k].cost; }
function tryCast(S, k) {
  const p = S.p, K = SKILLS[k];
  if (!p.skills[k]) return;
  if (p.cd[k] > 0 || p.en < K.cost) { ev(S, 'nocast', {skill: k, why: p.cd[k] > 0 ? 'cd' : 'en'}); return; }
  if (k === 'power') {
    const tg = nearestTarget(S, RANGE + 60);
    if (!tg) { ev(S, 'nocast', {skill: k, why: 'range'}); return; }
    p.hasteT = 3; strike(S, tg, 115, 'power');
  } else if (k === 'control') {
    const dur = p.gear === 'coil' ? 3.4 : K.dur; p.lastCtrl = S.t;
    if (S.boss) S.boss.plant.ctrl = dur;
    for (const e of S.enemies) { if (e.plant) e.plant.ctrl = dur; else if (e.kind === 'crawler' && dist(p.x, p.y, e.x, e.y) < 150) e.stun = 1.6; }
  } else { p.shieldT = p.shieldDur = p.gear === 'cap' ? 1.6 : K.dur; p.shieldAt = S.t; }
  p.en -= K.cost; p.cd[k] = k === 'control' && p.gear === 'coil' ? 4.5 : K.cd; S.stats.casts[k]++;
  ev(S, 'cast', {skill: k, x: p.x, y: p.y});
}

function stepPlayer(S, input) {
  const p = S.p, B = S.boss;
  let mx = input.x || 0, my = input.y || 0; const m = Math.hypot(mx, my);
  if (m > 1) { mx /= m; my /= m; }
  p.moving = m > 0.05;
  p.heavy = !!(B && B.zones && B.zones.state === 'on' && B.zones.q[quadrant(B, p.x, p.y)]);
  const boots = p.gear === 'boots';
  const sp = 150 * (boots ? (p.heavy ? 1.3 : 1.1) : p.heavy ? 0.4 : 1);
  const py = p.y;
  p.x += mx * sp * DT; p.y += my * sp * DT;
  if (p.moving) { p.fx = mx / (m > 1 ? 1 : m || 1); p.fy = my / (m > 1 ? 1 : m || 1); }
  // 牆、門與走道
  const minY = !S.gates.g1 ? ROOMS.r1.y0 + 9 : !S.gates.g2 ? ROOMS.r2.y0 + 9 : ROOMS.boss.y0 + 9;
  const maxY = S.gates.door ? ROOMS.boss.y1 - 9 : ROOMS.r1.y1 - 9;
  p.y = clamp(p.y, minY, maxY); p.x = clamp(p.x, WALL + 9, W - WALL - 9);
  for (const [a, b] of [[ROOMS.r2.y1 - 9, ROOMS.r1.y0 + 9], [ROOMS.boss.y1 - 9, ROOMS.r2.y0 + 9]]) {
    if (p.y > a && p.y < b && (p.x < 152 || p.x > 208)) { if (py <= a) p.y = a; else if (py >= b) p.y = b; else p.x = clamp(p.x, 152, 208); }
  }
  const solids = S.enemies.filter(e => e.kind !== 'crawler');
  if (B && S.stage !== 'w1' && S.stage !== 'w2') solids.push(B);
  for (const o of solids) { const d = dist(p.x, p.y, o.x, o.y), min = o.r + p.r; if (d < min && d > 0) { p.x = o.x + (p.x - o.x) / d * min; p.y = o.y + (p.y - o.y) / d * min; } }

  p.en = Math.min(p.maxEn, p.en + (boots && p.heavy ? 25 : 5) * DT);
  for (const k in p.cd) if (p.cd[k] > 0) p.cd[k] = Math.max(0, p.cd[k] - DT * (boots && p.heavy ? 3 : 1));
  if (p.shieldT > 0) p.shieldT -= DT;
  if (p.hasteT > 0) p.hasteT -= DT;
  if (p.hurtT > 0) p.hurtT -= DT;
  if (p.beamImm > 0) p.beamImm -= DT;
  if (p.heavy && !boots) { p.heavyTick = (p.heavyTick || 0) + DT; if (p.heavyTick >= 0.5) { p.heavyTick = 0; damagePlayer(S, 4, 'heavy', false); } }
  if (input.cast) for (const k of ['power', 'control', 'shield']) if (input.cast[k]) tryCast(S, k);
  p.atkT -= DT * (p.hasteT > 0 ? 2 : 1);
  const tg = nearestTarget(S, RANGE); p.target = tg;
  if (tg && p.atkT <= 0) { p.atkT = 0.4; strike(S, tg, 9 * (p.atkMul || 1), 'auto'); }
  else if (p.atkT < 0) p.atkT = 0;
}

/* ---------------- 首領 ---------------- */
const quadrant = (B, x, y) => (x < B.x ? 0 : 1) + (y < B.y ? 0 : 2);
function makeBoss(enh) {
  return {x: ROOMS.boss.cx, y: ROOMS.boss.cy, r: 58, enh, hp: enh ? HP2 : HP1, maxHp: enh ? HP2 : HP1, phase: 1, plant: makePlant(enh ? ZETA2[1] : ZETA[1]),
    cur: 0, acts: [], clock: 0, li: 0, stun: 0, trans: 0, judge: null, fired: false, zones: null, beam: enh ? {ang: Math.PI * 0.15, dir: 1, warm: 3} : null, t: 0, hitFlash: 0, sag: false};
}
function startBoss(S, enh) {
  S.haz.length = 0;
  S.boss = makeBoss(enh);
  S.gates.door = true; S.stage = enh ? 'boss2Intro' : 'bossIntro'; S.stageT = 0;
  S.attempts[enh ? 'boss2' : 'boss']++; S.fightT0 = S.t; S.tryDmg = {};
  ev(S, enh ? 'boss2Intro' : 'bossIntro');
}
const hurtScale = B => (B.enh ? [0.7, 0.85] : [0.6, 0.8, 1])[B.phase - 1];   // 第一次的首領前段比較手下留情，後段才是牆
const scriptOf = B => (B.enh ? SCRIPT2 : SCRIPT)[B.phase];

function hitBoss(S, dmg, src) {
  const B = S.boss, P = B.plant, p = S.p;
  if (B.hp <= 0) return;
  const m = (B.stun > 0 ? 1.5 : 1) * (P.v < 0.8 ? 1.3 : 1) * (p.gear === 'coil' && P.ctrl > 0 ? 2 : 1) * (p.gear === 'boots' && p.heavy ? 2 : 1);
  B.hp -= dmg * m; B.hitFlash = 0.1;
  if (src !== 'reflect' && B.stun <= 0 && !(p.gear === 'coil' && P.ctrl > 0)) P.dv += KICK * dmg;   // 被穩住時打它不會再把波形踢高
  ev(S, 'hitB', {dmg: dmg * m, big: src !== 'auto', crit: m > 1.2, src});
  const th = B.enh ? [0.5] : [0.7, 0.35];
  if (B.hp <= 0) { B.hp = 0; bossDown(S); }
  else if (B.phase <= th.length && B.hp <= B.maxHp * th[B.phase - 1]) {
    B.phase++; B.acts.length = 0; S.haz.length = 0; B.zones = null; B.cur = 0; B.judge = null; B.trans = 2.4; B.clock = 0; B.li = 0; B.stun = 0;
    P.L = 0; P.r = 1; P.i = 0; p.hp = Math.min(p.maxHp, p.hp + 30);
    ev(S, 'phase', {n: B.phase, enh: B.enh});
  }
}
function bossDown(S) {
  const B = S.boss, first = !B.enh;
  B.acts.length = 0; S.haz.length = 0; B.zones = null; B.cur = 0; B.beam = null; B.plant.L = 0; B.plant.r = 1; B.plant.ctrl = 0;
  S.stats[first ? 'kill1' : 'kill2'] = S.t - S.fightT0; S.stats.hpAtKill[first ? 0 : 1] = S.p.hp;
  S.stage = first ? 'collapse' : 'collapse2'; S.stageT = 0; S.p.shieldT = 0;
  ev(S, 'bossDown', {enh: B.enh});
}

function addSlam(S, x, y, r, delay, dmg) { S.haz.push({kind: 'slam', x: clamp(x, WALL + 10, W - WALL - 10), y: clamp(y, ROOMS.boss.y0 + 10, ROOMS.boss.y1 - 10), r, t: 0, at: delay, dmg}); ev(S, 'slamTele', {x, y, r, delay}); }
function slamAtPlayer(S, B) { const p = S.p, big = B.phase >= 3 || B.enh; addSlam(S, p.x + (p.moving ? p.fx * 14 : 0), p.y + (p.moving ? p.fy * 14 : 0), big ? 50 : 44, 0.9, B.enh ? 16 : big ? 22 : 20); }

function startAct(S, B, type, arg) {
  const p = S.p;
  if (type === 'slam') slamAtPlayer(S, B);
  else if (type === 'slam2') B.acts.push({type, t: 0, n: 0});
  else if (type === 'surge') { B.acts.push({type, t: 0, pre: 0.5, wind: 0.9, hold: 2.3, A: 0.42, stepped: false, down: false}); ev(S, 'surgePre'); }
  else if (type === 'oc') { B.acts.push({type, t: 0, dur: arg}); ev(S, 'ocStart', {dur: arg}); }
  else if (type === 'load') {
    const q = [false, false, false, false], pq = quadrant(B, p.x, p.y);
    if (arg === 2) { const side = S.rng() < 0.5 ? (pq & 1 ? [1, 3] : [0, 2]) : (pq & 2 ? [2, 3] : [0, 1]); for (const i of side) q[i] = true; }
    else { const safe = [0, 1, 2, 3].filter(i => i !== pq)[Math.floor(S.rng() * 3)]; for (let i = 0; i < 4; i++) q[i] = i !== safe; }
    B.zones = {q, state: 'tele', t: 0};
    B.acts.push({type, t: 0, tele: 1.4, on: 4.0, s1: false, s2: false, rel: false}); ev(S, 'loadTele', {q});
  }
}

function stepActs(S, B) {
  const P = B.plant, p = S.p;
  for (const a of B.acts) {
    a.t += DT;
    if (a.type === 'slam2') { if (a.n === 0) { slamAtPlayer(S, B); a.n = 1; } else if (a.n === 1 && a.t >= 0.55) { slamAtPlayer(S, B); a.n = 2; a.done = true; } }
    else if (a.type === 'surge') {
      const t0 = a.pre + a.wind;
      if (!a.winded && a.t >= a.pre) { a.winded = true; ev(S, 'surgeWind', {dur: a.wind}); }
      if (!a.stepped && a.t >= t0) { a.stepped = true; P.r = 1 + a.A; B.judge = {t0: S.t, ctrl: false, burst: false}; ev(S, 'surgeStep'); }
      if (!a.down && a.t >= t0 + a.hold) { a.down = true; P.r = 1; }
      if (a.t >= t0 + a.hold + 0.6) a.done = true;
    } else if (a.type === 'oc') {
      B.cur = Math.min(1, a.t / a.dur);
      if (a.t >= a.dur && !a.fired) { a.fired = true; const res = damagePlayer(S, 45 * hurtScale(B), 'oc', true, B); ev(S, 'ocBlast', {res, x: p.x, y: p.y}); }
      if (a.fired) { B.cur = Math.max(0, 1 - (a.t - a.dur) * 4); if (a.t >= a.dur + 0.7) { a.done = true; B.cur = 0; } }
    } else if (a.type === 'load') {
      const Z = B.zones;
      if (a.t >= 0.5 && !a.rel) P.L = Math.min(0.42, P.L + DT * 1.2);   // 電壓先掉，地板才變重
      if (Z && Z.state === 'tele' && a.t >= a.tele) { Z.state = 'on'; ev(S, 'loadOn', {q: Z.q}); }
      if (!a.s1 && a.t >= a.tele + 1.0) { a.s1 = true; slamAtPlayer(S, B); }
      if (!a.s2 && a.t >= a.tele + 2.5) { a.s2 = true; slamAtPlayer(S, B); }
      if (Z) { Z.t = a.t; Z.left = a.tele + a.on - a.t; }
      if (!a.rel && a.t >= a.tele + a.on) { a.rel = true; P.L = 0; B.zones = null; B.judge = {t0: S.t, ctrl: false, burst: false}; ev(S, 'loadOff'); if (B.beam) B.beam.dir *= -1; }
      if (a.t >= a.tele + a.on + 1.2) a.done = true;
    }
  }
  if (B.acts.some(a => a.done)) B.acts = B.acts.filter(a => !a.done);
}

function stepBoss(S) {
  const B = S.boss, P = B.plant, p = S.p;
  B.t += DT; if (B.hitFlash > 0) B.hitFlash -= DT;
  stepPlant(P, DT);
  B.sag = P.v < 0.8;
  if (B.trans > 0) { B.trans -= DT; if (B.trans <= 0) { P.zeta = (B.enh ? ZETA2 : ZETA)[B.phase]; ev(S, 'phaseGo', {n: B.phase}); } }
  else {
    if (B.stun > 0) B.stun -= DT;
    else {
      B.clock += DT; const sc = scriptOf(B);
      while (B.li < sc.ev.length && B.clock >= sc.ev[B.li][0]) { const e = sc.ev[B.li++]; startAct(S, B, e[1], e[2]); }
      if (B.clock >= sc.period) { B.clock -= sc.period; B.li = 0; }
    }
    stepActs(S, B);
  }
  if (B.cur > 0 && !B.acts.some(a => a.type === 'oc')) B.cur = Math.max(0, B.cur - DT * 4);   // 換階段時被清掉的過流要自己退掉
  // 過衝越過紅線：在峰值放出電弧，越線越多越痛
  if (P.v > OV) {
    if (P.dv <= 0 && !B.fired) {
      B.fired = true; if (B.judge) B.judge.burst = true;
      const far = dist(p.x, p.y, B.x, B.y) > 200, dmg = (18 + 190 * (P.v - OV)) * (far ? 0.55 : 1) * hurtScale(B);
      const res = damagePlayer(S, dmg, 'burst', true, B); ev(S, 'burst', {power: P.v - OV, res, dmg});
    }
  } else if (P.v < OV - 0.03) B.fired = false;
  if (B.judge) {
    const j = B.judge; if (P.ctrl > 0) j.ctrl = true;
    if ((S.t - j.t0 > 0.35 && P.dv <= 0) || S.t - j.t0 > 1.4) {
      if (!j.burst && j.ctrl) { B.stun = Math.max(B.stun, 2.6); P.ctrl = Math.max(P.ctrl, 2.6); S.stats.stabilized++; p.en = Math.min(p.maxEn, p.en + 15); ev(S, 'stabilize', {x: B.x, y: B.y}); popup(S, '穩住！', B.x, B.y - 84, 'good'); }
      else if (j.burst) timingPopup(S, j, {x: B.x, y: B.y - 50});
      B.judge = null;
    }
  }
  // 重錘
  for (const h of S.haz) { h.t += DT; if (h.t >= h.at && !h.done) { h.done = true; const hit = dist(p.x, p.y, h.x, h.y) < h.r + p.r - 2; ev(S, 'slamHit', {x: h.x, y: h.y, r: h.r}); if (hit) damagePlayer(S, h.dmg, 'slam', false, B); } }
  if (S.haz.some(h => h.done && h.t > h.at + 0.4)) S.haz = S.haz.filter(h => !(h.done && h.t > h.at + 0.4));
  // 強化版：繞著首領轉的雙臂光束（重場期間停住）
  if (B.beam) {
    const bm = B.beam;
    if (bm.warm > 0) bm.warm -= DT;
    else {
      if (!B.zones && B.trans <= 0) bm.ang += bm.dir * (B.phase >= 2 ? 0.62 : 0.5) * DT;
      const dx = p.x - B.x, dy = p.y - B.y, perp = Math.abs(dx * Math.sin(bm.ang) - dy * Math.cos(bm.ang));
      if (perp < 11 && p.beamImm <= 0) { p.beamImm = 0.9; const res = damagePlayer(S, 15, 'beam', false, B); ev(S, 'beamHit', {x: p.x, y: p.y, res}); }
    }
  }
}

/* ---------------- 主迴圈 ---------------- */
export function step(S, input = {}) {
  S.t += DT; S.stageT += DT;
  const p = S.p;
  switch (S.stage) {
    case 'w1': case 'w2': case 'w1done': case 'w2done': case 'walk':
      stepPlayer(S, input); stepEnemies(S);
      if (S.stage === 'w1' && !S.enemies.length) {
        if (S.sub < 2) { spawnWave1(S, S.sub + 1); p.hp = Math.min(p.maxHp, p.hp + 25); ev(S, 'adds'); }
        else { S.stage = 'w1done'; S.pickups.push({kind: 'control', x: 180, y: 1400, t: 0}); ev(S, 'drop', {kind: 'control'}); }
      } else if (S.stage === 'w2' && !S.enemies.length) { S.stage = 'w2done'; S.pickups.push({kind: 'bigcap', x: 180, y: 900, t: 0}); ev(S, 'drop', {kind: 'bigcap'}); }
      else if (S.stage === 'walk' && !S.gates.g2 && p.y < ROOMS.r2.y1 - 20) { S.stage = 'w2'; spawnWave2(S); ev(S, 'wave2'); }
      else if (S.stage === 'walk' && S.gates.g2 && p.y < ROOMS.boss.y1 - 28) startBoss(S, false);
      for (const k of S.pickups) { k.t += DT;
        if (k.t > 0.5 && dist(p.x, p.y, k.x, k.y) < 22) { k.got = true;
          if (k.kind === 'control') { p.skills.control = true; S.gates.g1 = true; } else { p.maxEn = 100; p.en = 100; S.gates.g2 = true; }
          p.hp = p.maxHp; S.stage = 'walk'; ev(S, 'pickup', {kind: k.kind}); ev(S, 'gate'); } }
      if (S.pickups.some(k => k.got)) S.pickups = S.pickups.filter(k => !k.got);
      break;
    case 'bossIntro': case 'boss2Intro':
      stepPlayer(S, {x: input.x, y: input.y}); stepPlant(S.boss.plant, DT); S.boss.t += DT;
      if (S.stageT >= 2.2) { S.stage = S.stage === 'bossIntro' ? 'boss' : 'boss2'; S.stageT = 0; S.fightT0 = S.t; ev(S, 'fight'); }
      break;
    case 'boss': case 'boss2':
      stepPlayer(S, input); if (S.stage !== 'dead') stepBoss(S);
      break;
    case 'dead': S.deadT += DT; if (S.boss) { stepPlant(S.boss.plant, DT); S.boss.t += DT; } break;
    case 'collapse': case 'collapse2':
      stepPlayer(S, {x: input.x, y: input.y}); S.boss.t += DT;
      if (S.stageT < 2.3) { const P = S.boss.plant; P.zeta = 0.03; P.r = 1; P.i = 0; P.dv += (S.rng() - 0.5) * 2.4; stepPlant(P, DT); P.v = clamp(P.v, 0.5, 1.7); }   // 垮掉前波形亂甩，然後拉平
      if (S.stageT >= 5.2) {
        if (S.stage === 'collapse') { S.stage = 'loot'; S.choices = GEAR.map(g => g.id); ev(S, 'loot'); }
        else { S.stage = 'end'; ev(S, 'win'); }
        S.stageT = 0;
      }
      break;
    case 'loot': case 'end': stepPlayer(S, {x: input.x, y: input.y}); break;
  }
}

/** 倒下後重來：首領戰從門口，小怪從該房間入口。 */
export function retry(S) {
  if (S.stage !== 'dead') return;
  const p = S.p, f = S.fight;
  Object.assign(p, {hp: p.maxHp, en: p.maxEn, shieldT: 0, hasteT: 0, hurtT: 0, beamImm: 0, heavy: false, cd: {power: 0, control: 0, shield: 0}});
  S.haz.length = 0; S.deathCause = null; S.tryDmg = {};
  if (f === 'boss' || f === 'boss2') { p.x = 180; p.y = 600; startBoss(S, f === 'boss2'); }
  else if (f === 'w1') { S.enemies.length = 0; p.x = 180; p.y = 1660; S.stage = 'w1'; spawnWave1(S, 0); }
  else if (f === 'w2') { S.enemies.length = 0; p.x = 180; p.y = 1150; S.stage = 'w2'; spawnWave2(S); }
  else { S.stage = f; }
  ev(S, 'retry');
}

// 穿上任何一件都順帶變壯一點（血量、普攻），打法的改變來自各件自己的效果
function equip(p, gear) { p.gear = gear; p.maxHp = 130; p.hp = 130; p.atkMul = 1.3; }

/** 掉寶三選一。 */
export function choose(S, i) {
  if (S.stage !== 'loot' || !S.choices || !S.choices[i]) return;
  const p = S.p; equip(p, S.choices[i]); S.choices = null;
  Object.assign(p, {en: p.maxEn, cd: {power: 0, control: 0, shield: 0}});
  ev(S, 'equip', {gear: p.gear});
  startBoss(S, true);
}

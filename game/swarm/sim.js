/* 《電流割草》原型：純模擬層。不碰 DOM，固定 1/60 秒一步，同一個種子結果相同，
 * 所以同一份程式可以給瀏覽器畫，也可以給自動玩家在 Node 裡批次跑平衡。 */
export const SIM_DT = 1 / 60;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 每張卡一句白話，不超過 15 個字。 */
export const UPGRADES = [
  {id: 'oc', name: '超頻', glyph: '頻', hue: 'hot', max: 4, line: '射更快，也更燙'},
  {id: 'sink', name: '散熱片', glyph: '散', hue: 'cool', max: 3, line: '熱散得更快'},
  {id: 'liquid', name: '液冷', glyph: '冷', hue: 'cool', max: 2, line: '越燙打越痛'},
  {id: 'cap', name: '電容', glyph: '容', hue: 'volt', max: 3, line: '放電更大更痛'},
  {id: 'surge', name: '突波', glyph: '突', hue: 'volt', max: 3, line: '有機會三倍傷害'},
  {id: 'chain', name: '連鎖', glyph: '鏈', hue: 'arc', max: 3, line: '電弧跳向旁邊的怪'},
  {id: 'phase', name: '多相', glyph: '相', hue: 'arc', max: 3, line: '多一路輸出'},
  {id: 'ind', name: '電感', glyph: '感', hue: 'arc', max: 3, line: '電流不肯停，直接貫穿'},
  {id: 'xf', name: '變壓器', glyph: '變', hue: 'volt', max: 3, line: '打更痛，射稍慢'},
  {id: 'dead', name: '壓短死區', glyph: '死', hue: 'hot', max: 2, line: '更猛，過熱會炸到自己'},
  {id: 'gnd', name: '接地', glyph: '地', hue: 'guard', max: 2, line: '受傷時電翻周圍'},
  {id: 'fuse', name: '保險絲', glyph: '絲', hue: 'guard', max: 2, line: '擋下一次致命傷'},
  {id: 'kp', name: '反應力', glyph: '快', hue: 'ctrl', max: 4, line: '砲塔轉更快，太多會甩'},
  {id: 'ki', name: '耐心', glyph: '穩', hue: 'ctrl', max: 3, line: '邊走邊打也瞄得準'},
  {id: 'mag', name: '磁吸線圈', glyph: '磁', hue: 'guard', max: 3, line: '能量從更遠吸過來'},
  {id: 'orbit', name: '環流', glyph: '環', hue: 'arc', max: 3, line: '電弧繞著你轉'},
  {id: 'regen', name: '回授', glyph: '饋', hue: 'guard', max: 2, line: '撿能量順便回血'},
  {id: 'static', name: '靜電', glyph: '靜', hue: 'volt', max: 2, line: '走動替電容充電'},
];
export const SYNERGIES = [
  {id: 'fork', a: 'chain', b: 'phase', name: '分裂電弧', line: '每次跳電再分岔'},
  {id: 'overcharge', a: 'cap', b: 'surge', name: '過充', line: '爆擊替電容充電'},
  {id: 'throttle', a: 'oc', b: 'liquid', name: '熱節流', line: '過熱只降速不停火'},
  {id: 'bleed', a: 'dead', b: 'gnd', name: '洩放', line: '直通不傷己，炸更大'},
  {id: 'flyback', a: 'ind', b: 'xf', name: '返馳', line: '每貫穿一隻更痛'},
  {id: 'lock', a: 'kp', b: 'ki', name: '鎖定', line: '瞄準時傷害加倍'},
];
const UP_BY_ID = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

/* r 半徑、hp 基礎血量、sp 速度、dmg 碰撞傷害、xp 掉落能量、mass 擊退質量 */
export const ENEMY = {
  n: {r: 8, hp: 10, sp: 58, dmg: 4, xp: 1, mass: 1},      // 雜訊：直線追
  m: {r: 5, hp: 4, sp: 100, dmg: 4, xp: 1, mass: 0.6},    // 碎屑：寄生體裂開後的小隻
  w: {r: 7, hp: 7, sp: 92, dmg: 5, xp: 1, mass: 0.8},     // 漣波：成排蛇行
  d: {r: 9, hp: 16, sp: 64, dmg: 14, xp: 2, mass: 1.4},   // 突波：停頓、預告、直線衝刺
  p: {r: 16, hp: 60, sp: 36, dmg: 10, xp: 3, mass: 4},    // 寄生：慢、厚，死了裂成三隻
  e: {r: 9, hp: 18, sp: 62, dmg: 6, xp: 2, mass: 1.2},    // 干擾源：保持距離、發射雜訊彈
  E: {r: 22, hp: 520, sp: 46, dmg: 16, xp: 0, mass: 14},  // 菁英：蓄力後放一圈衝擊
  B: {r: 36, hp: 5200, sp: 40, dmg: 24, xp: 0, mass: 60}, // 頭目：振盪器
};
export const BOSS_TIME = 255;
const TIMELINE = [
  {t: 60, k: 'elite'}, {t: 90, k: 'ring'}, {t: 120, k: 'elite'}, {t: 160, k: 'ring'},
  {t: 180, k: 'elite2'}, {t: 215, k: 'ring'}, {t: 225, k: 'elite'}, {t: BOSS_TIME, k: 'boss'},
];
const RANGE = 235;   // 砲塔射程比半個螢幕寬一點：怪要先進到畫面裡才會被打
const GC = 44, GW = 40, GHALF = GC * GW / 2;

export function createSim(seed, opts = {}) {
  const S = {
    seed, rng: makeRng(seed), t: 0, viewW: opts.viewW || 400, viewH: opts.viewH || 800,
    p: {x: 0, y: 0, r: 10, hp: 100, maxHp: 100, ang: -Math.PI / 2, angVel: 0, integ: 0, aimErr: 0, target: null, retarget: 0,
      heat: 0, hot: false, fireCd: 0.25, cap: 0, capMax: 30, hold: 0, charging: false, invuln: 0, lvl: 0, xp: 0, xpNeed: 6,
      fuse: 0, mx: 0, my: 0, novaCd: 0, precise: false},
    st: {}, syn: {}, d: {},
    enemies: [], bolts: [], ebullets: [], orbs: [], events: [], choices: null, over: null,
    stats: {kills: 0, best: {label: '', dmg: 0, kills: 0}, picks: [], syn: [], levelTimes: [], ults: 0, dmgTaken: 0, bossFrac: 1, bossSeen: false, overheats: 0, peak: 0},
    dir: {acc: 0, evi: 0, nextCell: 16, nextZap: 28, boss: null}, zaps: [],
    mark: 1, head: new Int32Array(GW * GW), next: new Int32Array(1024), gox: 0, goy: 0,
  };
  recompute(S);
  for (let i = 0; i < 12; i++) { const a = S.rng() * TAU, d = 150 + i * 22; spawn(S, 'n', Math.cos(a) * d, Math.sin(a) * d); }
  return S;
}

function recompute(S) {
  const g = k => S.st[k] || 0, d = S.d;
  for (const y of SYNERGIES) S.syn[y.id] = g(y.a) > 0 && g(y.b) > 0;
  d.rate = 3 * Math.pow(1.38, g('oc')) * Math.pow(1.22, g('dead')) * Math.pow(0.9, g('xf'));
  d.heatShot = 3.4 * Math.pow(1.08, g('oc')) * Math.pow(1.35, g('dead')) * (1 + 0.2 * g('phase'));
  d.coolK = 0.25 * (1 + 0.45 * g('sink') + 0.15 * g('liquid'));   // 散熱與溫度成正比：熱量會停在「發熱＝散熱」的地方
  d.dmg = 10 * Math.pow(1.6, g('xf')) * Math.pow(1.2, g('dead')) * (1 + 0.11 * S.p.lvl);
  d.kp = 6 * Math.pow(1.7, g('kp')); d.ki = 18 * g('ki');
  d.crit = 0.15 * g('surge');
  d.jumps = g('chain') ? Math.round((1 + g('chain')) * (S.syn.fork ? 1.5 : 1)) : 0; d.chainR = S.syn.fork ? 120 : 90;
  d.phases = 1 + g('phase'); d.phaseMul = g('phase') ? 0.8 : 1;
  d.pierce = 2 * g('ind'); d.boltSp = 520 * (1 + 0.1 * g('ind')); d.boltLife = 0.5 * (1 + 0.15 * g('ind'));
  d.pick = 85 * Math.pow(1.4, g('mag'));
  d.ultR = 175 * (1 + 0.22 * g('cap')); d.ultMul = 1 + 0.5 * g('cap');
  d.orbit = g('orbit') ? 1 + g('orbit') : 0; d.orbitR = 46 + 7 * g('orbit');
  d.armor = 1 - 0.12 * g('gnd');
  d.liquid = g('liquid'); d.dead = g('dead'); d.gnd = g('gnd'); d.regen = g('regen'); d.static = g('static');
}

export const hpMul = t => { const m = t / 60; return 1 + 0.25 * m + 0.05 * m * m; };

function spawn(S, type, x, y, hpScale = 1) {
  const T = ENEMY[type], hp = T.hp * hpMul(S.t) * hpScale;
  const e = {type, x, y, r: T.r, hp, maxHp: hp, sp: T.sp * (0.9 + S.rng() * 0.2), dmg: T.dmg, mass: T.mass, kx: 0, ky: 0,
    flash: 0, atk: 0, orbCd: 0, state: 0, timer: 1 + S.rng() * 2, ph: S.rng() * TAU, side: S.rng() < 0.5 ? -1 : 1, dx: 0, dy: 0, n: 0,
    mark: 0, dead: false, big: type === 'E' || type === 'B', boss: type === 'B'};
  S.enemies.push(e);
  return e;
}
function edgePoint(S) {
  const hw = S.viewW / 2 + 30, hh = S.viewH / 2 + 30, r = S.rng(), s = S.rng() * 2 - 1;
  if (r < 0.3) return [S.p.x + s * hw, S.p.y - hh];
  if (r < 0.6) return [S.p.x + s * hw, S.p.y + hh];
  return [S.p.x + (r < 0.8 ? -hw : hw), S.p.y + s * hh];
}
const ev = (S, type, o) => { const e = o || {}; e.type = type; S.events.push(e); };

function director(S, dt) {
  const D = S.dir, t = S.t;
  while (D.evi < TIMELINE.length && t >= TIMELINE[D.evi].t) {
    const k = TIMELINE[D.evi++].k;
    if (k === 'elite' || k === 'elite2') {
      for (let i = 0; i < (k === 'elite2' ? 2 : 1); i++) { const [x, y] = edgePoint(S); spawn(S, 'E', x, y); }
      ev(S, 'banner', {text: '菁英', kind: 'elite'});
    } else if (k === 'ring') {
      const n = 40 + Math.round(t / 6), rx = S.viewW / 2 + 40, ry = Math.min(S.viewH / 2 + 40, 380), o = S.rng() * TAU;
      for (let i = 0; i < n; i++) { const a = o + i / n * TAU; spawn(S, 'n', S.p.x + Math.cos(a) * rx, S.p.y + Math.sin(a) * ry, 1.4).sp = 50; }
      ev(S, 'banner', {text: '包圍網', kind: 'wave'});
    } else if (k === 'boss') {
      D.boss = spawn(S, 'B', S.p.x, S.p.y - S.viewH / 2 - 60); D.boss.timer = 2.5; S.stats.bossSeen = true;
      ev(S, 'banner', {text: '振盪器', kind: 'boss'});
    }
  }
  // 導演：讓場上維持一個隨時間長大的怪數。清得快就補得快（上限 hi），清不動也至少照 lo 的速度來。
  const cyc = t % 30, surge = t > 20 && cyc >= 17 && cyc < 26, rest = t > 20 && cyc >= 26;
  if (t > 20 && cyc - dt < 17 && cyc >= 17) ev(S, 'banner', {text: '怪潮', kind: 'wave'});
  const want = (30 + 0.85 * t) * (surge ? 1.7 : 1), lo = 4 + 0.05 * t + 0.0001 * t * t, hi = (10 + 0.16 * t) * (surge ? 1.5 : 1);
  let rate = clamp((want - S.enemies.length) * 1.2, lo, hi);
  if (rest) rate *= 0.15;
  if (D.boss && !D.boss.dead) rate *= 0.5;
  D.acc += rate * dt;
  while (D.acc >= 1) {
    if (S.enemies.length >= 600) { D.acc = 0; break; }
    const r = S.rng(), [x, y] = edgePoint(S);
    let n = 1;
    if (t > 75 && r < 0.05) { spawn(S, 'e', x, y); spawn(S, 'e', x + 30, y + 30); n = 4; }
    else if (t > 80 && r < 0.1) { spawn(S, 'p', x, y); n = 5; }
    else if (t > 32 && r < 0.18) { spawn(S, 'd', x, y); spawn(S, 'd', x - 26, y + 26); n = 4; }
    else if (t > 25 && r < 0.32) {
      const dx = S.p.x - x, dy = S.p.y - y, d = Math.hypot(dx, dy) || 1, px = -dy / d, py = dx / d;
      for (let i = -3; i <= 3; i++) spawn(S, 'w', x + px * i * 20, y + py * i * 20).ph = i * 0.5;
      n = 7;
    } else {   // 雜訊成團出現，才有一團一團可以割
      n = 4 + ((S.rng() * 4) | 0);
      for (let i = 0; i < n; i++) { const a = S.rng() * TAU, q = S.rng() * 34; spawn(S, 'n', x + Math.cos(a) * q, y + Math.sin(a) * q); }
    }
    D.acc -= n;
  }
  if (t >= D.nextZap) {   // 落雷：預告圈打在你現在站的地方，停在原地就會中
    D.nextZap = t + Math.max(3.2, 7 - t / 70);
    S.zaps.push({x: S.p.x, y: S.p.y, r: 54, t: 1.1, T: 1.1});
  }
  if (t >= D.nextCell) {   // 場上的大能量包：要穿過怪群去拿，放太久會消失
    D.nextCell = t + 24;
    const a = S.rng() * TAU, d = 230 + S.rng() * 90;
    S.orbs.push({x: S.p.x + Math.cos(a) * d * 0.7, y: S.p.y + Math.sin(a) * d, v: Math.ceil(S.p.xpNeed * 0.4), vx: 0, vy: 0, pull: false, big: true, ttl: 20});
    ev(S, 'cell');
  }
}

function buildGrid(S) {
  const E = S.enemies, n = E.length;
  if (S.next.length < n) S.next = new Int32Array(n * 2);
  S.head.fill(-1);
  const ox = S.gox = S.p.x - GHALF, oy = S.goy = S.p.y - GHALF;
  for (let i = 0; i < n; i++) {
    const e = E[i], c = clamp(((e.x - ox) / GC) | 0, 0, GW - 1) + clamp(((e.y - oy) / GC) | 0, 0, GW - 1) * GW;
    e.cell = c; S.next[i] = S.head[c]; S.head[c] = i;
  }
}
/* 對圓 (x,y,rad) 內（含怪自己的半徑）的每隻怪呼叫 fn；格子在這一步開頭建好。 */
function near(S, x, y, rad, fn) {
  const R = rad + 40, E = S.enemies;
  const x0 = clamp(((x - R - S.gox) / GC) | 0, 0, GW - 1), x1 = clamp(((x + R - S.gox) / GC) | 0, 0, GW - 1);
  const y0 = clamp(((y - R - S.goy) / GC) | 0, 0, GW - 1), y1 = clamp(((y + R - S.goy) / GC) | 0, 0, GW - 1);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    for (let i = S.head[cx + cy * GW]; i >= 0; i = S.next[i]) {
      const e = E[i];
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, rr = rad + e.r;
      if (dx * dx + dy * dy <= rr * rr) fn(e, dx, dy);
    }
  }
}

function strike(S, label, dmg, kills) {
  const b = S.stats.best;
  if (dmg > b.dmg) { b.label = label; b.dmg = dmg; b.kills = kills; }
}
function hitEnemy(S, e, amt, acc, nx, ny, kb) {
  if (e.dead) return;
  e.hp -= amt; e.flash = 0.09; acc.dmg += Math.min(amt, e.hp + amt);
  if (kb) { const m = kb / e.mass; e.kx += nx * m; e.ky += ny * m; }
  if (e.boss) S.stats.bossFrac = Math.max(0, e.hp / e.maxHp);
  if (e.hp <= 0) killEnemy(S, e, acc);
}
function dropOrb(S, x, y, v) {
  if (S.orbs.length > 340) { S.orbs[(S.rng() * S.orbs.length) | 0].v += v; return; }
  const a = S.rng() * TAU;
  S.orbs.push({x, y, v, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, pull: false, big: false, ttl: 0});
}
function killEnemy(S, e, acc) {
  e.dead = true; S.stats.kills++; acc.kills++;
  ev(S, 'kill', {x: e.x, y: e.y, r: e.r, k: e.type});
  const T = ENEMY[e.type];
  if (T.xp) dropOrb(S, e.x, e.y, T.xp);
  if (e.type === 'p') for (let i = 0; i < 3; i++) { const a = e.ph + i * TAU / 3, m = spawn(S, 'm', e.x + Math.cos(a) * 10, e.y + Math.sin(a) * 10); m.kx = Math.cos(a) * 160; m.ky = Math.sin(a) * 160; }
  if (e.type === 'E') {
    S.orbs.push({x: e.x, y: e.y, v: Math.ceil(S.p.xpNeed * 0.6), vx: 0, vy: 0, pull: false, big: true, ttl: 40});
    S.p.hp = Math.min(S.p.maxHp, S.p.hp + 12);
  }
  if (e.boss) {
    S.over = 'win'; S.stats.bossFrac = 0;
    for (const o of S.enemies) if (!o.dead) { o.dead = true; S.stats.kills++; ev(S, 'kill', {x: o.x, y: o.y, r: o.r, k: o.type}); }
    ev(S, 'win');
  }
}
function blast(S, x, y, rad, dmg, kb, label) {
  const acc = {dmg: 0, kills: 0};
  near(S, x, y, rad, (e, dx, dy) => { const d = Math.hypot(dx, dy) || 1; hitEnemy(S, e, dmg, acc, dx / d, dy / d, kb); });
  if (label) strike(S, label, acc.dmg, acc.kills);   // 升級衝擊與落雷不算玩家的「最猛一擊」
  return acc;
}

function hurt(S, amt, raw) {
  const p = S.p;
  if (p.invuln > 0 || S.over) return;
  amt *= S.d.armor; p.hp -= amt; S.stats.dmgTaken += amt; p.invuln = 0.2;
  ev(S, 'hurt', {amt});
  if (S.d.gnd && p.novaCd <= 0 && !raw) {
    p.novaCd = 0.6; ev(S, 'nova', {x: p.x, y: p.y, r: 90});
    blast(S, p.x, p.y, 90, 2.5 * S.d.dmg * S.d.gnd, 340, '接地反擊');
  }
  if (p.hp <= 0) {
    if (p.fuse > 0) {
      p.fuse--; p.hp = p.maxHp * 0.35; p.invuln = 1.6;
      ev(S, 'fuse', {x: p.x, y: p.y, r: 210});
      blast(S, p.x, p.y, 210, 12 * S.d.dmg, 420, '保險絲熔斷');
      S.ebullets.length = 0;
    } else { p.hp = 0; S.over = 'dead'; ev(S, 'dead'); }
  }
}

/* 砲塔：真的 PI 控制器推一顆有慣性的馬達。
 * 馬達：ω' = (u − ω)/τ，θ' = ω；控制：u = Kp·e + Ki·∫e。
 * Kp 大 → 阻尼比 1/(2√(Kp·τ)) 變小 → 甩過頭；目標在繞你轉時只有 P 會固定落後 ω/Kp，Ki 把它補掉。 */
export const MOTOR_TAU = 0.06;
export function turretStep(p, kp, ki, want, dt) {
  const e = want === null ? 0 : wrapAngle(want - p.ang);
  p.integ = clamp(p.integ + e * dt, -0.15, 0.15);
  const u = kp * e + ki * p.integ;
  p.angVel = clamp(p.angVel + (u - p.angVel) / MOTOR_TAU * dt, -40, 40);
  p.ang = wrapAngle(p.ang + p.angVel * dt);
  p.aimErr = e;
  return e;
}

function pickTarget(S) {
  const p = S.p; let best = null, bd = RANGE;
  for (const e of S.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.r;
    if (d < bd) { bd = d; best = e; }
  }
  const cur = p.target;
  if (cur && !cur.dead && best) {
    const cd = Math.hypot(cur.x - p.x, cur.y - p.y) - cur.r;
    if (cd < RANGE && cd < bd * 1.35 + 12) return;   // 黏住目前目標，砲塔才不會每一格都換人
  }
  p.target = best;
}

function fire(S) {
  const p = S.p, d = S.d;
  const precise = Math.abs(p.aimErr) < 0.09;
  p.precise = precise;
  for (let i = 0; i < d.phases; i++) {
    const a = p.ang + (i - (d.phases - 1) / 2) * 0.17;
    let dmg = d.dmg * d.phaseMul * (precise ? (S.syn.lock ? 2 : 1.4) : 1) * (1 + 0.9 * d.liquid * p.heat / 100);
    const crit = d.crit > 0 && S.rng() < d.crit;
    if (crit) { dmg *= 3; if (S.syn.overcharge) p.cap = Math.min(p.capMax, p.cap + 2); }
    S.bolts.push({x: p.x + Math.cos(a) * 14, y: p.y + Math.sin(a) * 14, vx: Math.cos(a) * d.boltSp, vy: Math.sin(a) * d.boltSp,
      life: d.boltLife, dmg, pierce: d.pierce, crit, precise, hits: 0, mark: ++S.mark, acc: {dmg: 0, kills: 0}, dead: false});
  }
  ev(S, 'shoot', {n: d.phases});
  p.heat += d.heatShot;
  if (p.heat >= 100 && !p.hot) {
    p.heat = 100; p.hot = true; S.stats.overheats++;
    ev(S, 'overheat');
    if (d.dead) {   // 死區太短：上下臂同時導通，直通
      const R = S.syn.bleed ? 190 : 105;
      ev(S, 'shootThrough', {x: p.x, y: p.y, r: R});
      blast(S, p.x, p.y, R, 9 * d.dmg, 300, '直通爆炸');
      if (!S.syn.bleed) hurt(S, 5 * d.dead / d.armor, true);
    }
  }
}

function chain(S, b, from) {
  let cur = from, dmg = b.dmg, pts = [from.x, from.y];
  for (let j = 0; j < S.d.jumps; j++) {
    let best = null, bd = 1e9;
    near(S, cur.x, cur.y, S.d.chainR, (e, dx, dy) => { if (e.mark === b.mark) return; const q = dx * dx + dy * dy; if (q < bd) { bd = q; best = e; } });
    if (!best) break;
    dmg = Math.max(dmg * 0.7, b.dmg * 0.25);
    best.mark = b.mark; pts.push(best.x, best.y);
    hitEnemy(S, best, dmg, b.acc, 0, 0, 0);
    cur = best;
  }
  if (pts.length > 2) ev(S, 'chain', {pts});
}

function stepBolts(S, dt) {
  const B = S.bolts;
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0) b.dead = true;
    else near(S, b.x, b.y, 4, e => {
      if (b.dead || e.mark === b.mark) return;
      e.mark = b.mark;
      const sp = Math.hypot(b.vx, b.vy), dmg = b.dmg * (S.syn.flyback ? 1 + 0.5 * b.hits : 1);
      if (b.crit) ev(S, 'crit', {x: e.x, y: e.y, dmg});
      hitEnemy(S, e, dmg, b.acc, b.vx / sp, b.vy / sp, 70);
      // 每一發都會電到貼在旁邊的怪：怪擠成一堆時效率最高，所以值得把牠們引成堆
      near(S, e.x, e.y, 26, o => { if (o.mark !== b.mark) hitEnemy(S, o, dmg * 0.7, b.acc, 0, 0, 0); });
      if (b.hits === 0 && S.d.jumps) chain(S, b, e);
      b.hits++;
      if (b.pierce-- <= 0) b.dead = true;
    });
    if (b.dead) {
      if (b.acc.dmg > 0) strike(S, S.d.jumps ? '連鎖閃電' : b.crit ? '突波爆擊' : b.hits > 1 ? '貫穿' : '閃電', b.acc.dmg, b.acc.kills);
      B[i--] = B[B.length - 1]; B.pop();
    }
  }
}

function shootAt(S, x, y, a, sp, dmg) { S.ebullets.push({x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 6, r: 5, dmg}); }

function stepBoss(S, e, dx, dy, d, dt) {
  const p2 = e.hp < e.maxHp * 0.5, ux = dx / d, uy = dy / d;
  dt *= 1 + Math.max(0, S.t - BOSS_TIME - 60) / 60;   // 拖太久頭目會越來越急
  if (e.state === 0) {              // 逼近，倒數下一招
    const sp = d > 520 ? 220 : e.sp;
    e.x += ux * sp * dt; e.y += uy * sp * dt;
    e.timer -= dt;
    if (e.timer <= 0) { e.state = 1 + e.n % 3; e.n++; e.timer = e.state === 3 ? 0.9 : 0.5; e.sub = 0; if (e.state === 3) { e.dx = ux; e.dy = uy; } }
  } else if (e.state === 1) {       // 一圈一圈的雜訊彈
    e.timer -= dt;
    if (e.timer <= 0) {
      const n = p2 ? 18 : 14, o = e.sub * 0.21 + e.ph;
      for (let i = 0; i < n; i++) shootAt(S, e.x, e.y, o + i / n * TAU, 105, 12);
      ev(S, 'bossRing', {x: e.x, y: e.y});
      if (++e.sub >= (p2 ? 4 : 3)) { e.state = 0; e.timer = p2 ? 1.6 : 2.4; } else e.timer = 0.42;
    }
  } else if (e.state === 2) {       // 召喚
    e.timer -= dt;
    if (e.timer <= 0) {
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; spawn(S, 'w', e.x + Math.cos(a) * 50, e.y + Math.sin(a) * 50).ph = i; }
      if (p2) for (let i = 0; i < 3; i++) { const a = S.rng() * TAU; spawn(S, 'd', e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60); }
      ev(S, 'bossSummon', {x: e.x, y: e.y});
      e.state = 0; e.timer = p2 ? 1.6 : 2.4;
    }
  } else if (e.state === 3) {       // 預告後直線衝撞
    e.timer -= dt;
    if (e.timer <= 0) { e.state = 4; e.timer = 0.55; ev(S, 'bossDash'); }
  } else {
    e.x += e.dx * 560 * dt; e.y += e.dy * 560 * dt; e.timer -= dt;
    if (e.timer <= 0) { e.state = 0; e.timer = p2 ? 1.4 : 2.2; }
  }
}

function stepEnemies(S, dt) {
  const E = S.enemies, p = S.p, n = E.length, next = S.next, head = S.head, kd = Math.pow(0.0008, dt);
  for (let i = 0; i < n; i++) {
    const e = E[i];
    if (e.dead) continue;
    let dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    if (e.flash > 0) e.flash -= dt;
    if (e.atk > 0) e.atk -= dt;
    if (e.orbCd > 0) e.orbCd -= dt;
    const k = e.type;
    if (k === 'n' || k === 'm' || k === 'p') { e.x += ux * e.sp * dt; e.y += uy * e.sp * dt; }
    else if (k === 'w') { const s = Math.sin(S.t * 4 + e.ph) * 0.9; e.x += (ux - uy * s) * e.sp * dt; e.y += (uy + ux * s) * e.sp * dt; }
    else if (k === 'd') {
      if (e.state === 0) { e.x += ux * e.sp * dt; e.y += uy * e.sp * dt; if (d < 190) { e.state = 1; e.timer = 0.6; e.dx = ux; e.dy = uy; } }
      else if (e.state === 1) { e.timer -= dt; if (e.timer <= 0) { e.state = 2; e.timer = 0.5; } }
      else if (e.state === 2) { e.x += e.dx * 400 * dt; e.y += e.dy * 400 * dt; e.timer -= dt; if (e.timer <= 0) { e.state = 3; e.timer = 0.8; } }
      else { e.timer -= dt; if (e.timer <= 0) e.state = 0; }
    } else if (k === 'e') {
      const rad = clamp((d - 215) / 40, -1, 1);
      e.x += (ux * rad - uy * 0.55 * e.side) * e.sp * dt; e.y += (uy * rad + ux * 0.55 * e.side) * e.sp * dt;
      e.timer -= dt; e.state = e.timer < 0.35 ? 1 : 0;
      if (e.timer <= 0) { e.timer = 2.6; if (d < 340) { shootAt(S, e.x, e.y, Math.atan2(dy, dx), 125, 9); ev(S, 'eshot'); } }
    } else if (k === 'E') {
      if (e.state === 0) { e.x += ux * e.sp * dt; e.y += uy * e.sp * dt; e.timer -= dt; if (e.timer <= 0 && d < 220) { e.state = 1; e.timer = 0.9; } }
      else { e.timer -= dt; if (e.timer <= 0) { e.state = 0; e.timer = 3.6; ev(S, 'elitePulse', {x: e.x, y: e.y, r: 105}); if (d < 105 + p.r) hurt(S, 20); } }
    } else stepBoss(S, e, dx, dy, d, dt);
    if (e.kx || e.ky) { e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= kd; e.ky *= kd; if (Math.abs(e.kx) + Math.abs(e.ky) < 2) e.kx = e.ky = 0; }
    // 同一格的怪互相推開，才會是一片而不是疊成一點
    if (!e.big) for (let j = head[e.cell]; j >= 0; j = next[j]) {
      if (j === i) continue;
      const o = E[j], ox = e.x - o.x, oy = e.y - o.y, rr = e.r + o.r, q = ox * ox + oy * oy;
      if (q < rr * rr && q > 0.01) { const m = Math.sqrt(q), push = (rr - m) * (o.big ? 0.5 : 0.22) / m; e.x += ox * push; e.y += oy * push; }
    }
    dx = p.x - e.x; dy = p.y - e.y;
    const rr = e.r + p.r;
    if (e.atk <= 0 && dx * dx + dy * dy < rr * rr) { e.atk = 0.7; hurt(S, e.boss && e.state === 4 ? 32 : e.dmg); }
    if (d > 760 && !e.big) { const [x, y] = edgePoint(S); e.x = x; e.y = y; }
  }
}

function stepOrbs(S, dt) {
  const O = S.orbs, p = S.p, pick = S.d.pick, fr = Math.pow(0.02, dt);
  for (let i = 0; i < O.length; i++) {
    const o = O[i], dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
    let gone = false;
    if (o.big) { o.ttl -= dt; if (o.ttl <= 0) gone = true; if (d < p.r + 20) o.pull = true; }
    else if (d < pick) o.pull = true;
    if (o.pull) { const sp = 300 + (o.t = (o.t || 0) + dt) * 900; o.x += dx / d * sp * dt; o.y += dy / d * sp * dt; }
    else if (o.vx || o.vy) { o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= fr; o.vy *= fr; }
    if (d < 14 || (o.pull && d < 22)) {
      p.xp += o.v; p.cap = Math.min(p.capMax, p.cap + (o.big ? p.capMax * 0.4 : o.v));
      if (S.d.regen) p.hp = Math.min(p.maxHp, p.hp + 0.5 * S.d.regen * (o.big ? 6 : 1));
      if (o.big) p.hp = Math.min(p.maxHp, p.hp + 8);
      ev(S, o.big ? 'cellGet' : 'orb'); gone = true;
    }
    if (gone) { O[i--] = O[O.length - 1]; O.pop(); }
  }
}

function discharge(S) {
  const p = S.p, d = S.d, R = d.ultR, base = (38 + 11 * p.lvl) * d.ultMul, acc = {dmg: 0, kills: 0}, pts = [];
  for (const e of S.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x, dy = e.y - p.y, q = Math.hypot(dx, dy) || 1;
    if (q > R + e.r) continue;
    if (pts.length < 120) pts.push(e.x, e.y);
    const crit = S.syn.overcharge && S.rng() < d.crit;
    hitEnemy(S, e, e.boss ? Math.max(base * 2.5, e.maxHp * (0.1 + 0.03 * (S.st.cap || 0))) : base * (crit ? 3 : 1), acc, dx / q, dy / q, 300);   // 放電至少削掉頭目一成血，任何路線都打得完
  }
  for (let i = 0; i < S.ebullets.length; i++) { const b = S.ebullets[i]; if (Math.hypot(b.x - p.x, b.y - p.y) < R) { S.ebullets[i--] = S.ebullets[S.ebullets.length - 1]; S.ebullets.pop(); } }
  for (const o of S.orbs) if (!o.big && Math.hypot(o.x - p.x, o.y - p.y) < R * 1.25) o.pull = true;
  p.cap = 0; p.capMax = Math.min(200, p.capMax + 10); p.charging = false; p.hold = 0; p.invuln = Math.max(p.invuln, 0.5);
  S.stats.ults++;
  ev(S, 'ult', {x: p.x, y: p.y, r: R, pts, kills: acc.kills});
  strike(S, '大放電', acc.dmg, acc.kills);
}

function rollChoices(S) {
  const pool = [];
  for (const u of UPGRADES) {
    const have = S.st[u.id] || 0;
    if (have >= u.max) continue;
    let w = have ? 1.4 : 1;
    for (const y of SYNERGIES) if (!S.syn[y.id] && ((y.a === u.id && S.st[y.b]) || (y.b === u.id && S.st[y.a]))) w = 2.6;
    pool.push({u, w});
  }
  const out = [];
  while (out.length < 3 && pool.length) {
    let r = S.rng() * pool.reduce((s, c) => s + c.w, 0), i = 0;
    while (i < pool.length - 1 && (r -= pool[i].w) > 0) i++;
    out.push(pool.splice(i, 1)[0].u.id);
  }
  return out;
}
export function synergyFor(S, id) {
  for (const y of SYNERGIES) if (!S.syn[y.id] && ((y.a === id && S.st[y.b]) || (y.b === id && S.st[y.a]))) return y;
  return null;
}
export const upgradeInfo = id => UP_BY_ID[id];

/* 拿到一張升級並重算能力值。 */
export function grant(S, id) {
  S.st[id] = (S.st[id] || 0) + 1; S.stats.picks.push(id);
  if (id === 'fuse') S.p.fuse++;
  recompute(S);
}

/* 選卡：i 是 S.choices 的索引。選完全場衝擊波，馬上感覺得到。 */
export function choose(S, i) {
  if (!S.choices) return;
  const id = S.choices[i], p = S.p, before = SYNERGIES.filter(y => S.syn[y.id]).length;
  S.choices = null;
  grant(S, id);
  for (const y of SYNERGIES) if (S.syn[y.id] && !S.stats.syn.includes(y.id)) { S.stats.syn.push(y.id); ev(S, 'synergy', {name: y.name}); }
  p.hp = Math.min(p.maxHp, p.hp + 6); p.invuln = Math.max(p.invuln, 0.6);
  buildGrid(S);
  ev(S, 'pick', {id, x: p.x, y: p.y, r: 140, syn: SYNERGIES.filter(y => S.syn[y.id]).length > before});
  blast(S, p.x, p.y, 140, 6 + 2.5 * p.lvl, 380, null);
}

/* 往前一步。input = {x, y}，長度 0–1。等選卡或已結束時不動。 */
export function step(S, input) {
  if (S.over || S.choices) return;
  const dt = SIM_DT, p = S.p, d = S.d;
  S.t += dt;
  if (p.xp >= p.xpNeed) {
    p.xp -= p.xpNeed; p.lvl++; p.xpNeed = Math.round(6 + 14 * p.lvl + 3.2 * p.lvl * p.lvl);
    S.stats.levelTimes.push(S.t);
    const c = rollChoices(S);
    if (c.length) { S.choices = c; ev(S, 'level'); return; }
    p.hp = Math.min(p.maxHp, p.hp + 15);
  }
  let ix = input.x, iy = input.y; const im = Math.hypot(ix, iy);
  if (im > 1) { ix /= im; iy /= im; }
  p.mx = ix; p.my = iy;
  p.x += ix * 150 * dt; p.y += iy * 150 * dt;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.novaCd > 0) p.novaCd -= dt;
  buildGrid(S);
  director(S, dt);

  if ((p.retarget -= dt) <= 0 || !p.target || p.target.dead) { p.retarget = 0.15; pickTarget(S); }
  const tg = p.target;
  turretStep(p, d.kp, d.ki, tg ? Math.atan2(tg.y - p.y, tg.x - p.x) : null, dt);
  const throttled = p.hot && S.syn.throttle;
  if (p.fireCd > 0) p.fireCd -= dt;
  if (tg && p.fireCd <= 0 && Math.abs(p.aimErr) < 0.6 && (!p.hot || throttled)) { p.fireCd = 1 / (d.rate * (p.hot ? 0.5 : 1)); fire(S); }
  p.heat = Math.max(0, p.heat - (d.coolK * p.heat + 1) * dt * (p.hot && !throttled ? 2.5 : 1));
  if (p.hot && p.heat <= 50) { p.hot = false; ev(S, 'cool'); }

  stepBolts(S, dt);
  stepEnemies(S, dt);
  for (let i = 0; i < S.ebullets.length; i++) {
    const b = S.ebullets[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    const hit = Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r;
    if (hit) { hurt(S, b.dmg); if (S.ebullets[i] !== b) break; }   // 保險絲熔斷會清掉所有子彈
    if (hit || b.life <= 0) { S.ebullets[i--] = S.ebullets[S.ebullets.length - 1]; S.ebullets.pop(); }
  }
  for (let i = 0; i < S.zaps.length; i++) {
    const z = S.zaps[i];
    if ((z.t -= dt) > 0) continue;
    ev(S, 'zap', {x: z.x, y: z.y, r: z.r});
    if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + p.r) hurt(S, 18);
    blast(S, z.x, z.y, z.r, 12 * hpMul(S.t), 120, null);
    S.zaps[i--] = S.zaps[S.zaps.length - 1]; S.zaps.pop();
  }
  if (d.orbit) {
    const acc = {dmg: 0, kills: 0};
    for (let i = 0; i < d.orbit; i++) {
      const a = S.t * 3.4 + i * TAU / d.orbit, x = p.x + Math.cos(a) * d.orbitR, y = p.y + Math.sin(a) * d.orbitR;
      near(S, x, y, 9, (e, dx, dy) => { if (e.orbCd > 0) return; e.orbCd = 0.25; hitEnemy(S, e, d.dmg * 2.2, acc, -Math.sin(a), Math.cos(a), 110); });
    }
    if (acc.dmg) strike(S, '環流', acc.dmg, acc.kills);
  }
  stepOrbs(S, dt);
  if (d.static && im > 0.3) p.cap = Math.min(p.capMax, p.cap + 1.0 * d.static * dt);

  // 大招：電容充滿後鬆手站定 0.5 秒蓄力，再一次放掉。動了就取消。
  if (p.cap >= p.capMax && im < 0.15 && !S.over) {
    if (!p.charging) { p.charging = true; p.hold = 0; ev(S, 'ultStart'); }
    // 蓄力時電場把貼身的怪往外推，被包圍時也放得出來
    near(S, p.x, p.y, 75, (e, dx, dy) => { const q = Math.hypot(dx, dy) || 1, f = 900 * dt / e.mass; e.kx += dx / q * f; e.ky += dy / q * f; });
    if ((p.hold += dt) >= 0.5) discharge(S);
  } else if (p.charging) { p.charging = false; p.hold = 0; ev(S, 'ultCancel'); }

  const E = S.enemies; let w = 0;
  for (let i = 0; i < E.length; i++) if (!E[i].dead) E[w++] = E[i];
  E.length = w;
  if (w > S.stats.peak) S.stats.peak = w;
}

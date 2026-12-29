/* 《過衝巨像》原型：觸控、主迴圈、技能鍵、倒下／掉寶／結算畫面。 */
import {createSim, step, retry, choose, DT, SKILLS, GEAR, CAUSE, SENTRY_RANGE} from './sim.js';
import {createRenderer} from './render.js';
import {createAudio} from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('game'), motion = matchMedia('(prefers-reduced-motion: reduce)');
const R = createRenderer(canvas, motion.matches), A = createAudio();
motion.addEventListener?.('change', () => { R.reduced = motion.matches; });

let S, mode = 'ready', freeze = 0, acc = 0, last = 0, deadAt = 0, endAt = 0, lootAt = 0, armAt = 0;
const joy = {active: false, id: null, ox: 0, oy: 0, x: 0, y: 0}, keys = new Set(), want = {power: false, control: false, shield: false};
const perf = {frames: 0, time: 0, winF: 0, winT: 0, worst: 999, slow: 0};
const btn = {power: $('skPower'), control: $('skControl'), shield: $('skShield')}, btnState = {};
const SOUND = new Set(['shot', 'hitE', 'hitB', 'killE', 'cast', 'nocast', 'slamTele', 'slamHit', 'surgeWind', 'springWind', 'burst', 'springBurst', 'stabilize', 'ocBlast', 'sentryBlast', 'perfect', 'block', 'hurt', 'loadTele', 'loadOn', 'loadOff', 'beamHit', 'phase', 'bossIntro', 'boss2Intro', 'bossDown', 'loot', 'equip', 'drop', 'pickup', 'gate', 'dead', 'win', 'adds']);
const HINT = {oc: '過流爆發：線碰紅線前開保護', burst: '過衝電弧：波形上衝時放控制', slam: '重錘：紅圈亮起就離開', heavy: '重場：亮起的地板別久站', beam: '光束：跟著它繞，別被掃到', bite: '碎屑蟲：邊退邊打', sentry: '哨兵爆發：開保護，或退到圈外', spring: '衛士電弧：圈縮到牠身上時放控制'};
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const show = (id, on) => { $(id).hidden = !on; };
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* 不支援就算了 */ } };
const safe = () => { const cs = getComputedStyle($('safe')); return {top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0}; };

function newRun() {
  S = createSim((Math.random() * 4294967296) >>> 0);
  R.reset(); acc = 0; freeze = 0;
  Object.assign(perf, {frames: 0, time: 0, winF: 0, winT: 0, worst: 999, slow: 0});
  for (const id of ['dead', 'loot', 'end', 'pause']) show(id, false);
}

function input() {
  let x = joy.active ? joy.x : 0, y = joy.active ? joy.y : 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  const cast = {power: want.power, control: want.control, shield: want.shield};
  want.power = want.control = want.shield = false;
  return {x, y, cast};
}

function drain(now) {
  for (const e of S.events) {
    const f = R.fx(e, S);
    if (!R.reduced && f > freeze) freeze = f;
    if (SOUND.has(e.type)) A.play(e.type, e);
    switch (e.type) {
      case 'hurt': buzz(e.heavy ? 60 : 15); break;
      case 'perfect': buzz(40); break;
      case 'cast': press(e.skill, 'on', 120); break;
      case 'nocast': press(e.skill, 'no', 200); break;
      case 'pickup': if (e.kind === 'control') { btn.control.classList.remove('lock'); press('control', 'new', 900); } break;
      case 'dead': deadAt = now + 900; joy.active = false; break;
      case 'loot': lootAt = now + 500; joy.active = false; break;
      case 'win': endAt = now + 1600; joy.active = false; break;
    }
  }
  S.events.length = 0;
}
function press(k, cls, ms) { const b = btn[k]; b.classList.remove(cls); void b.offsetWidth; b.classList.add(cls); setTimeout(() => b.classList.remove(cls), ms); }

function syncButtons() {
  const p = S.p;
  // 小怪階段的教學提示：圈快縮到底時，對應的鍵會閃
  let hintS = false, hintC = false;
  for (const e of S.enemies) {
    if (e.kind === 'sentry' && e.n < 2 && e.state === 'ramp' && e.t < 0.45 && Math.hypot(e.x - p.x, e.y - p.y) <= SENTRY_RANGE) hintS = true;
    if (e.kind === 'spring' && e.n < 2 && ((e.state === 'wind' && e.t < 0.3) || (e.state === 'hold' && e.t > 1.75))) hintC = true;
  }
  for (const k of ['power', 'control', 'shield']) {
    const cd = p.skills[k] ? Math.min(1, Math.round(p.cd[k] / SKILLS[k].cd * 50) / 50) : 0, off = p.skills[k] && (p.cd[k] > 0 || p.en < SKILLS[k].cost), lock = !p.skills[k];
    const hint = (k === 'shield' && hintS) || (k === 'control' && hintC && p.skills.control);
    const key = cd + '|' + off + '|' + lock + '|' + hint;
    if (btnState[k] === key) continue;
    btnState[k] = key; const b = btn[k];
    b.style.setProperty('--cd', cd); b.classList.toggle('off', off); b.classList.toggle('lock', lock); b.classList.toggle('hint', hint);
  }
}

function showDead() {
  const B = S.boss, inBoss = S.fight === 'boss' || S.fight === 'boss2';
  // 講這一次最痛的來源，不只是最後一擊：玩家才知道下一次要改什麼
  const worst = Object.keys(S.tryDmg).sort((a, b) => S.tryDmg[b] - S.tryDmg[a])[0] || S.deathCause;
  $('deadWhy').textContent = HINT[worst] || ('倒在：' + (CAUSE[worst] || ''));
  $('deadMost').textContent = '這次最痛：' + CAUSE[worst] + '（共 ' + Math.round(S.tryDmg[worst] || 0) + '）';
  $('deadBar').hidden = !inBoss;
  if (inBoss) {
    const f = Math.max(0.01, B.hp / B.maxHp); $('deadBar').firstElementChild.style.width = (f * 100).toFixed(1) + '%';
    $('deadNear').textContent = (f < 0.25 ? '只差一點——' : '') + '首領還剩 ' + Math.max(1, Math.round(f * 100)) + '%';
  } else $('deadNear').textContent = '';
  $('retry').disabled = true; show('dead', true); armAt = performance.now() + 450;
  setTimeout(() => { $('retry').disabled = false; }, 450);
}
function doRetry() { if (S.stage !== 'dead' || $('dead').hidden || performance.now() < armAt) return; A.unlock(); retry(S); show('dead', false); drain(performance.now()); freeze = 0; last = performance.now(); }

function showLoot(now) {
  const box = $('lootList'); box.textContent = '';
  S.choices.forEach((id, i) => {
    const G = GEAR.find(g => g.id === id), b = document.createElement('button');
    b.type = 'button'; b.className = 'card hue-' + G.hue; b.dataset.i = i;
    const gl = document.createElement('span'); gl.className = 'glyph'; gl.textContent = G.glyph;
    const body = document.createElement('span'), name = document.createElement('b'), line = document.createElement('em');
    name.textContent = G.name; line.textContent = G.line; body.append(name, line); b.append(gl, body); box.append(b);
  });
  show('loot', true); armAt = now + 700;   // 拇指還壓在螢幕上，先擋一下誤觸
}
function pick(i) { if (S.stage !== 'loot' || $('loot').hidden || performance.now() < armAt) return; A.unlock(); choose(S, i); show('loot', false); drain(performance.now()); freeze = 0; }

function showEnd() {
  const st = S.stats, rows = $('endRows'); rows.textContent = '';
  const add = (k, v) => { const a = document.createElement('span'), b = document.createElement('b'); a.textContent = k; b.textContent = v; rows.append(a, b); };
  add('第一次打倒', mmss(st.kill1) + '・試了 ' + S.attempts.boss + ' 次');
  add('帶著' + GEAR.find(g => g.id === S.p.gear).name, mmss(st.kill2) + '・試了 ' + S.attempts.boss2 + ' 次');
  add('穩住波形', st.stabilized + ' 次'); add('完美格擋', st.perfect + ' 次');
  const hand = st.casts.control + st.casts.shield, miss = st.early + st.late + st.shieldMiss;
  $('endNote').textContent = '你親手按了 ' + hand + ' 次控制與保護' + (miss ? '，其中 ' + miss + ' 次沒抓準時機。' : '。');
  $('endPerf').textContent = perf.time > 3 ? '畫面更新：平均 ' + Math.round(perf.frames / perf.time) + '・最低 ' + (perf.worst > 900 ? '—' : perf.worst) + ' fps（請回報這行）' : '';
  show('end', true); armAt = performance.now() + 600;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (innerWidth !== R.cw || innerHeight !== R.ch) R.resize();   // 有些外框一開始給 0×0，之後才給尺寸
  if (!R.ready) return;
  if (mode === 'paused') return;
  if (mode === 'play') {
    perf.frames++; perf.time += dt; perf.winF++; perf.winT += dt;
    if (perf.winT >= 1) {
      const fps = Math.round(perf.winF / perf.winT); perf.winF = perf.winT = 0;
      if (fps < perf.worst) perf.worst = fps;
      perf.slow = fps < 48 ? perf.slow + 1 : 0;
      if (perf.slow >= 3 && R.maxDpr > 1) { R.maxDpr -= 0.5; R.resize(); perf.slow = 0; }   // 跟不上就先降解析度
    }
    if (freeze > 0) freeze -= dt;
    else {
      acc += dt;
      for (let n = 0; acc >= DT && n < 4 && freeze <= 0; n++) { step(S, input()); acc -= DT; drain(now); R.sample(S); }
      if (acc > DT * 4) acc = 0;
    }
    if (S.stage === 'dead' && $('dead').hidden && now >= deadAt) showDead();
    else if (S.stage === 'loot' && $('loot').hidden && now >= lootAt) showLoot(now);
    else if (S.stage === 'end' && $('end').hidden && now >= endAt) showEnd();
    A.track(S, dt);
  }
  syncButtons();
  R.update(dt, S);
  const sf = safe();
  R.draw(S, {joy, safeTop: sf.top, safeBottom: sf.bottom, ready: mode === 'ready'});
}

function begin() {
  A.unlock();
  if (mode === 'ready') { mode = 'play'; show('start', false); last = performance.now(); }
}
function pause(on) {
  if (on && mode === 'play') { mode = 'paused'; joy.active = false; keys.clear(); show('pause', true); }
  else if (!on && mode === 'paused') { mode = 'play'; show('pause', false); last = performance.now(); acc = 0; }
  A.suspend(mode === 'paused' || document.hidden);
}

canvas.addEventListener('pointerdown', e => {
  e.preventDefault(); begin();
  if (mode !== 'play' || joy.active) return;
  Object.assign(joy, {active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0});
});
addEventListener('pointermove', e => {
  if (!joy.active || e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const m = Math.hypot(dx, dy), max = 44;
  if (m > max) { joy.ox += dx * (1 - max / m); joy.oy += dy * (1 - max / m); dx *= max / m; dy *= max / m; }   // 搖桿底座跟著手指走
  const v = Math.min(1, m / max);
  joy.x = m > 5 ? dx / Math.min(m, max) * v : 0; joy.y = m > 5 ? dy / Math.min(m, max) * v : 0;
});
const lift = e => { if (joy.active && e.pointerId === joy.id) joy.active = false; };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
for (const k of ['power', 'control', 'shield']) btn[k].addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); begin(); if (mode === 'play') want[k] = true; });
// iOS 只在手指放開或點擊時才允許啟動聲音，所以這幾個時機都再試一次
for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => A.unlock(), {passive: true});
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  begin();
  if (mode === 'paused') return pause(false);
  if (S.stage === 'loot' && '123'.includes(k)) return pick(Number(k) - 1);
  if (S.stage === 'dead' && (k === 'enter' || k === ' ')) return doRetry();
  if (k === '1') want.power = true; else if (k === '2') want.control = true; else if (k === '3') want.shield = true;
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
$('retry').addEventListener('click', doRetry);
$('lootList').addEventListener('click', e => { const b = e.target.closest('.card'); if (b) pick(Number(b.dataset.i)); });
$('again').addEventListener('click', () => { if (performance.now() < armAt) return; A.unlock(); newRun(); btn.control.classList.add('lock'); last = performance.now(); });
$('pause').addEventListener('click', () => { A.unlock(); pause(false); });
$('mute').addEventListener('click', () => { A.unlock(); A.setMuted(!A.muted); $('mute').setAttribute('aria-pressed', String(A.muted)); $('mute').textContent = A.muted ? '🔇' : '🔊'; });
$('mute').textContent = A.muted ? '🔇' : '🔊'; $('mute').setAttribute('aria-pressed', String(A.muted));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); else A.suspend(mode === 'paused'); });
addEventListener('blur', () => pause(true));
addEventListener('resize', () => R.resize());
for (const t of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), {passive: false});

newRun();
last = performance.now();
requestAnimationFrame(frame);
document.documentElement.dataset.booted = '1';

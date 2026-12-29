/* 《電流割草》原型：觸控、主迴圈、選卡與結算畫面。 */
import {createSim, step, choose, SIM_DT, UPGRADES, SYNERGIES, BOSS_TIME, upgradeInfo, synergyFor} from './sim.js';
import {createRenderer} from './render.js';
import {createAudio} from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('game'), motion = matchMedia('(prefers-reduced-motion: reduce)');
const R = createRenderer(canvas, motion.matches), A = createAudio();
motion.addEventListener?.('change', () => { R.reduced = motion.matches; });

let S, mode = 'ready', freeze = 0, acc = 0, last = 0, cardsAt = 0, overAt = 0, armAt = 0;
const joy = {active: false, id: null, ox: 0, oy: 0, x: 0, y: 0}, keys = new Set();
const perf = {frames: 0, time: 0, winF: 0, winT: 0, worst: 999, slow: 0};
const SFX = new Set(['shoot', 'kill', 'orb', 'cellGet', 'crit', 'chain', 'level', 'pick', 'synergy', 'ultStart', 'ult', 'overheat', 'cool', 'shootThrough', 'nova', 'hurt', 'fuse', 'zap', 'eshot', 'bossDash', 'dead', 'win']);
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const show = (id, on) => { $(id).hidden = !on; };
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* 不支援就算了 */ } };
const safeTop = () => parseFloat(getComputedStyle($('safe')).paddingTop) || 0;

function newRun() {
  S = createSim((Math.random() * 4294967296) >>> 0, {viewW: R.vw, viewH: R.vh});
  R.reset(); acc = 0; freeze = 0;
  Object.assign(perf, {frames: 0, time: 0, winF: 0, winT: 0, worst: 999});
  show('cards', false); show('over', false); show('pause', false);
}

function input() {
  let x = joy.active ? joy.x : 0, y = joy.active ? joy.y : 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  return {x, y};
}

function drain(now) {
  for (const e of S.events) {
    const f = R.fx(e, S);
    if (!R.reduced && f > freeze) freeze = f;
    if (SFX.has(e.type)) A.play(e.type);
    else if (e.type === 'banner') A.play(e.kind === 'boss' ? 'boss' : 'banner');
    if (e.type === 'hurt') buzz(15);
    else if (e.type === 'ult') { buzz(60); R.ultHints++; }
    else if (e.type === 'level') { mode = 'cards'; cardsAt = now + (R.reduced ? 0 : 260); joy.active = false; }
    else if (e.type === 'dead' || e.type === 'win') { mode = 'over'; overAt = now + (e.type === 'dead' ? 900 : 1500); joy.active = false; }
  }
  S.events.length = 0;
}

function showCards(now) {
  const box = $('cardList'); box.textContent = '';
  S.choices.forEach((id, i) => {
    const u = upgradeInfo(id), have = S.st[id] || 0, syn = synergyFor(S, id), b = document.createElement('button');
    b.type = 'button'; b.className = 'card hue-' + u.hue; b.dataset.i = i;
    const g = document.createElement('span'); g.className = 'glyph'; g.textContent = u.glyph;
    const body = document.createElement('span'); body.className = 'body';
    const name = document.createElement('b'); name.textContent = u.name;
    const pips = document.createElement('span'); pips.className = 'pips'; pips.textContent = '●'.repeat(have + 1) + '○'.repeat(u.max - have - 1);
    const line = document.createElement('i'); line.textContent = u.line;
    body.append(name, pips, line);
    if (syn) { const s = document.createElement('em'); s.textContent = '✦ 共鳴「' + syn.name + '」' + syn.line; body.append(s); b.classList.add('syn'); }
    b.append(g, body); box.append(b);
  });
  $('cardTitle').textContent = '升級　Lv ' + (S.p.lvl + 1);
  show('cards', true); armAt = now + 350;   // 拇指還壓在螢幕上，先擋一下誤觸
}
function pick(i, now) {
  if (mode !== 'cards' || $('cards').hidden || now < armAt || !S.choices || i >= S.choices.length) return;
  choose(S, i); show('cards', false); mode = 'play'; drain(now); freeze = 0;
}

function showOver() {
  const win = S.over === 'win', st = S.stats, left = BOSS_TIME - S.t;
  $('overTitle').textContent = win ? '振盪器停振！' : '燒毀';
  $('over').className = 'layer ' + (win ? 'win' : 'dead');
  $('overNear').textContent = win ? '這一局用 ' + mmss(S.t) + ' 清場' : st.bossSeen ? '頭目只剩 ' + Math.max(1, Math.round(st.bossFrac * 100)) + '% 血'
    : left < 90 ? '只差 ' + Math.ceil(left) + ' 秒，頭目就出場' : '撐了 ' + mmss(S.t) + '，頭目在 ' + mmss(BOSS_TIME) + ' 出場';
  $('overStats').textContent = '時間 ' + mmss(S.t) + '　擊殺 ' + st.kills + '　Lv ' + (S.p.lvl + 1);
  $('overBest').textContent = st.best.dmg > 0 ? st.best.label + '　' + Math.round(st.best.dmg).toLocaleString('en-US') + ' 傷害' + (st.best.kills > 1 ? '・一次 ' + st.best.kills + ' 殺' : '') : '—';
  const build = $('overBuild'); build.textContent = '';
  for (const y of SYNERGIES) if (S.syn[y.id]) { const c = document.createElement('span'); c.className = 'chip syn'; c.textContent = '✦ ' + y.name; build.append(c); }
  for (const u of UPGRADES) if (S.st[u.id]) { const c = document.createElement('span'); c.className = 'chip hue-' + u.hue; c.textContent = u.name + (S.st[u.id] > 1 ? ' ×' + S.st[u.id] : ''); build.append(c); }
  if (!build.childNodes.length) build.textContent = '還沒拿到升級';
  $('overPerf').textContent = perf.time > 3 ? '畫面更新：平均 ' + Math.round(perf.frames / perf.time) + '・最低 ' + (perf.worst > 900 ? '—' : perf.worst) + ' fps（請回報這行）' : '';
  show('over', true); armAt = performance.now() + 500;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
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
      for (let n = 0; acc >= SIM_DT && n < 4 && mode === 'play' && freeze <= 0; n++) { step(S, input()); acc -= SIM_DT; drain(now); }
      if (acc > SIM_DT * 4) acc = 0;
    }
  } else if (mode === 'cards' && $('cards').hidden && now >= cardsAt) showCards(now);
  else if (mode === 'over' && $('over').hidden && now >= overAt) showOver();
  R.update(dt);
  R.draw(S, {joy, safeTop: safeTop()});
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
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const m = Math.hypot(dx, dy), max = 46 * R.scale;
  if (m > max) { joy.ox += dx * (1 - max / m); joy.oy += dy * (1 - max / m); dx *= max / m; dy *= max / m; }   // 搖桿底座跟著手指走
  const v = Math.min(1, m / max);
  joy.x = m > 4 ? dx / Math.min(m, max) * v : 0; joy.y = m > 4 ? dy / Math.min(m, max) * v : 0;
});
const lift = e => { if (joy.active && e.pointerId === joy.id) joy.active = false; };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
// iOS 只在手指放開或點擊時才允許啟動聲音，所以這幾個時機都再試一次
for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => A.unlock(), {passive: true});
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  begin();
  if (mode === 'paused') return pause(false);
  if (mode === 'cards' && '123'.includes(k)) return pick(Number(k) - 1, performance.now());
  if (mode === 'over' && !$('over').hidden && (k === 'enter' || k === ' ') && performance.now() >= armAt) { newRun(); mode = 'play'; return; }
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
$('cardList').addEventListener('click', e => { const b = e.target.closest('.card'); if (b) pick(Number(b.dataset.i), performance.now()); });
$('over').addEventListener('click', () => { if (performance.now() >= armAt) { A.unlock(); newRun(); mode = 'play'; last = performance.now(); } });
$('pause').addEventListener('click', () => { A.unlock(); pause(false); });
$('mute').addEventListener('click', () => { A.unlock(); A.setMuted(!A.muted); $('mute').setAttribute('aria-pressed', String(A.muted)); $('mute').textContent = A.muted ? '🔇' : '🔊'; });
$('mute').textContent = A.muted ? '🔇' : '🔊'; $('mute').setAttribute('aria-pressed', String(A.muted));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); else A.suspend(mode === 'paused'); });
addEventListener('blur', () => pause(true));
addEventListener('resize', () => { R.resize(); if (S) { S.viewW = R.vw; S.viewH = R.vh; } });
for (const t of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), {passive: false});

newRun();
last = performance.now();
requestAnimationFrame(frame);

/* 《爆機夜班》原型：流程、操作、每幀迴圈。
 * 物理固定一拍一拍算，拍數只看經過的時間；掉幀時一次多算幾拍並減少粒子，物理不變。 */
import {Round, START_DUTY} from './round.js';
import {CYCLES_PER_SEC, ROUND_CYCLES, TARGET_V, GREEN_V, SURGES, DISTRICTS, DUTY_MIN, DUTY_MAX} from './level.js';
import {PILOT_DEFAULT} from './pilot.js';
import {createRenderer} from './render.js';
import {createAudio} from './audio.js';

const $ = id => document.getElementById(id);
const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const KEY = 'ee.game.burst', UNLOCK_AFTER = 3;
const params = new URLSearchParams(location.search);
const warp = lim(Number(params.get('warp')) || 1, 1, 20);          // 只給自動測試用：一幀多算幾倍的拍數
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const save = Object.assign({rounds: 0, best: 0, unlocked: false, auto: false, tuned: false, kp: PILOT_DEFAULT.kp, ki: PILOT_DEFAULT.ki, muted: false, holds: 0}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 存不了就算了 */ } };

const canvas = $('stage'), view = createRenderer(canvas, reducedMotion), audio = createAudio(), fx = view.fx;
audio.setMuted(save.muted);
const buzz = pattern => { if (navigator.vibrate && !save.muted) try { navigator.vibrate(pattern); } catch (e) { /* 不支援就不震 */ } };

let mode = 'title', round = new Round({kp: 0.12, ki: 30}), modeAt = 0, now = 0;
let charge = null, hitstop = 0, slow = 1, simDebt = 0, dawn = 0, accuracy = 1, nextTick = 0, tickStage = 0;
let pointer = null, pressed = false, pressedAt = 0, stillAt = 0, movedEver = false, inputAt = 0, latency = 0;
const keys = new Set();
const events = [];

/* ---- 流程 ---- */
function start() {
  round = new Round(save.auto ? {kp: save.kp, ki: save.ki} : null);
  mode = 'play'; modeAt = now; charge = null; hitstop = 0; slow = 1; simDebt = 0; dawn = 0; nextTick = 0; tickStage = 0; stillAt = now; movedEver = false;
  fx.reset(); audio.chargeStop();
  $('title').hidden = true; $('panel').hidden = true; $('chips').hidden = true;
}
function finish(blown) {
  save.rounds++; save.best = Math.max(save.best, round.score);
  if (save.auto) save.tuned = true;
  store();
  mode = blown ? 'blown' : 'tally'; modeAt = now; charge = null; audio.chargeStop();
}
function showPanel() {
  const blown = mode === 'blown', offer = !save.unlocked && save.rounds >= UNLOCK_AFTER;
  $('kicker').textContent = blown ? '爆機' : round.districts >= DISTRICTS ? '全城通電' : '天亮了';
  $('score').textContent = round.score.toLocaleString('en-US');
  $('meta').textContent = '點亮 ' + round.districts + ' 區　最佳 ' + save.best.toLocaleString('en-US');
  $('unlock').hidden = !offer; $('tune').hidden = true; $('tuneBtn').setAttribute('aria-pressed', 'false');
  $('again').hidden = blown || offer; $('tapHint').hidden = !blown || offer;
  $('panel').hidden = false; chips();
}
function chips() {
  $('chips').hidden = !save.unlocked || mode === 'play';
  $('modeBtn').setAttribute('aria-pressed', String(save.auto));
  $('tuneBtn').hidden = !save.tuned;
}
const canRestart = () => (mode === 'blown' && now - modeAt > 0.45 && $('unlock').hidden) || mode === 'title';

function fire() {
  const level = Math.min(1, charge.t / 0.85); charge = null; audio.chargeStop();
  const n = round.release(); if (!n) return;
  fx.release(round, n, level); audio.release(level, n, n === DISTRICTS); buzz([30, 30, 90]);
  hitstop = reducedMotion ? 0 : 0.1; slow = reducedMotion ? 1 : 0.2; save.holds++; store();
}

function handle(ev) {
  if (ev.type === 'catch') { fx.catch(round, ev.grade, ev.combo); audio.catchNote(ev.combo, ev.grade); if (ev.grade === 2) buzz(12); }
  else if (ev.type === 'full') { fx.full(round); audio.full(); buzz(20); stillAt = now; }
  else if (ev.type === 'blow') { finish(true); fx.blow(round); audio.blow(); buzz([70, 40, 140]); hitstop = reducedMotion ? 0 : 0.09; slow = reducedMotion ? 1 : 0.22; }
  else if (ev.type === 'end') { finish(false); audio.dawn(round.districts); fx.ring(view.geometry.headX, view.geometry.yc, '#ffe38a', 300, 0.9, 6); }
}

/* ---- 操作：整個畫面都是拉桿，只看拇指移動多少，不看按在哪裡 ---- */
const dutyPerPx = () => 1 / Math.max(440, innerHeight * 0.8);
function press() { pressed = true; pressedAt = now; stillAt = now; if (mode === 'play' && round.ready && !charge) beginCharge(); }
function lift() { pressed = false; if (charge) { if (charge.t >= 0.25) fire(); else { charge = null; audio.chargeStop(); } } }
function beginCharge() { charge = {t: 0}; audio.chargeStart(); }
function nudge(dDuty) { if (mode !== 'play' || charge || save.auto) return; round.setDuty(round.duty + dDuty); inputAt = performance.now(); }

canvas.addEventListener('pointerdown', e => {
  e.preventDefault(); audio.ensure();
  if (pointer) return;
  if (canRestart()) start();
  pointer = {id: e.pointerId, y: e.clientY, travel: 0};
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 舊瀏覽器 */ }
  press();
});
canvas.addEventListener('pointermove', e => {
  if (!pointer || e.pointerId !== pointer.id) return;
  const dy = e.clientY - pointer.y; pointer.y = e.clientY; pointer.travel += Math.abs(dy);
  if (pointer.travel > 7) { pointer.travel = 0; stillAt = now; movedEver = true; }
  nudge(-dy * dutyPerPx());
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => { audio.ensure(); if (pointer && e.pointerId === pointer.id) { pointer = null; lift(); } });
canvas.addEventListener('wheel', e => { e.preventDefault(); nudge(-Math.sign(e.deltaY) * 0.012); }, {passive: false});
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key;
  if (k === 'm' || k === 'M') { toggleMute(); return; }
  if (['ArrowUp', 'ArrowDown', 'w', 's', 'W', 'S', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  audio.ensure(); keys.add(k);
  if (k === ' ' || k === 'Enter') {
    if (e.target instanceof HTMLButtonElement) return;
    if (canRestart()) start(); else if (mode === 'tally' && !$('again').hidden) start();
    if (k === ' ') press();
  }
});
addEventListener('keyup', e => { keys.delete(e.key); if (e.key === ' ' && !pointer) lift(); });
// iPhone 只在手指離開或點擊時才准許開聲音，所以這裡也試一次。
for (const type of ['touchend', 'click']) document.addEventListener(type, () => audio.ensure(), {passive: true});
// 頁面不能捲、不能縮放。
for (const type of ['touchmove', 'gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(type, e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }, {passive: false});

function toggleMute() { save.muted = !save.muted; audio.setMuted(save.muted); $('mute').setAttribute('aria-pressed', String(save.muted)); store(); }
$('mute').setAttribute('aria-pressed', String(save.muted));
$('mute').addEventListener('click', () => { audio.ensure(); toggleMute(); });
$('again').addEventListener('click', () => { audio.ensure(); audio.ui(); start(); });
$('install').addEventListener('click', () => { audio.ensure(); save.unlocked = true; save.auto = true; store(); start(); fx.install(); audio.install(); buzz([20, 40, 20, 40, 60]); });
$('modeBtn').addEventListener('click', () => { audio.ensure(); audio.ui(); save.auto = !save.auto; store(); chips(); if (!save.auto) { $('tune').hidden = true; $('tuneBtn').setAttribute('aria-pressed', 'false'); } });
$('tuneBtn').addEventListener('click', () => {
  audio.ensure(); audio.ui();
  const open = $('tune').hidden; $('tune').hidden = !open; $('tuneBtn').setAttribute('aria-pressed', String(open));
  if (open) { save.auto = true; store(); chips(); $('kp').value = save.kp; $('ki').value = save.ki; $('result').hidden = true; $('again').hidden = false; $('tapHint').hidden = true; $('unlock').hidden = true; preview(); }
  else $('result').hidden = false;
});
for (const id of ['kp', 'ki']) $(id).addEventListener('input', () => { save[id] = Number($(id).value); store(); preview(); });

/* 升級畫面：用這組設定讓真的引擎把整個夜班跑完，畫出光束。亂調也會真的爆機。 */
function preview() {
  const c = $('preview'), x = c.getContext('2d'), w = c.width, h = c.height, test = new Round({kp: save.kp, ki: save.ki}), per = ROUND_CYCLES / w, y = v => h / 2 - lim(v - TARGET_V, -9, 9) * h / 19;
  x.fillStyle = '#070515'; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(93,251,208,0.16)'; x.fillRect(0, y(TARGET_V + GREEN_V), w, y(TARGET_V - GREEN_V) - y(TARGET_V + GREEN_V));
  x.globalCompositeOperation = 'lighter';
  const sink = [];
  for (let col = 0; col < w && !test.done; col++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < per && !test.done; i++) { test.advance(1, sink); if (test.ready) test.release(); lo = Math.min(lo, test.vOut); hi = Math.max(hi, test.vOut); }
    const out = Math.max(Math.abs(hi - TARGET_V), Math.abs(lo - TARGET_V)) > GREEN_V;
    x.fillStyle = out ? 'rgba(255,61,122,0.9)' : 'rgba(93,251,208,0.95)'; x.fillRect(col, y(hi) - 2, 1.5, Math.max(4, y(lo) - y(hi) + 4));
    x.fillStyle = out ? 'rgba(255,61,122,0.25)' : 'rgba(93,251,208,0.22)'; x.fillRect(col, y(hi) - 8, 1.5, y(lo) - y(hi) + 16);
  }
  x.globalCompositeOperation = 'source-over';
  if (test.blown) { const bx = test.k / per; x.strokeStyle = '#ffb238'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(bx - 12, h / 2 - 12); x.lineTo(bx + 12, h / 2 + 12); x.moveTo(bx + 12, h / 2 - 12); x.lineTo(bx - 12, h / 2 + 12); x.stroke(); x.fillStyle = 'rgba(7,5,21,0.7)'; x.fillRect(bx + 14, 0, w, h); }
  c.dataset.blown = String(!!test.blown); c.dataset.districts = String(test.districts);
}

/* ---- 每幀 ---- */
let last = 0, slowFrames = 0, ema = 1 / 60;
function frame(ms) {
  requestAnimationFrame(frame);
  const t = ms / 1000;
  let rawDt = t - last; last = t;
  if (!(rawDt > 0) || rawDt > 0.25) rawDt = 1 / 60;     // 切走再回來：當成暫停，不補算
  now += rawDt;
  // 掉幀就減少粒子與解析度；物理不動。
  ema += (rawDt - ema) * 0.05;
  if (ema > 1 / 45) { if (++slowFrames > 80 && view.quality > 0.3) { view.setQuality(Math.max(0.3, view.quality * 0.6)); slowFrames = 0; } } else slowFrames = 0;

  if (mode === 'play') {
    const rate = (keys.has('ArrowUp') || keys.has('w') || keys.has('W') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('s') || keys.has('S') ? 1 : 0);
    if (rate) { nudge(rate * 0.32 * rawDt); stillAt = now; movedEver = true; }
    if (round.ready && pressed && !charge && now - stillAt > 0.22) beginCharge();
  }
  let fxDt = rawDt;
  if (hitstop > 0) { hitstop -= rawDt; fxDt = 0; }
  else if (charge) {
    charge.t += rawDt; fx.charging(round, Math.min(1, charge.t / 0.85));
    if (charge.t > 1.7) fire();
  } else {
    slow = Math.min(1, slow + rawDt * 1.3); fxDt = rawDt * slow;
    if (mode === 'play' || mode === 'title') {
      simDebt += rawDt * slow * CYCLES_PER_SEC * (mode === 'play' ? warp : 1);
      const n = Math.floor(simDebt); simDebt -= n;
      events.length = 0; round.advance(n, events);
      if (mode === 'play') {
        for (const ev of events) handle(ev);
        // 突波的預兆聲：兩聲提示，到了再一聲風切
        const s = SURGES[nextTick];
        if (s && mode === 'play') { const lead = s.t - round.tSec; if (tickStage === 0 && lead < 0.6) { audio.tick(false); tickStage = 1; } else if (tickStage === 1 && lead < 0.3) { audio.tick(true); tickStage = 2; } else if (lead <= 0) { audio.whoosh(s.to > s.from); nextTick++; tickStage = 0; } }
        // 準的時候光球往後甩出亮點
        if (accuracy > 0.6 && Math.random() < accuracy * 0.5) fx.motes(view.geometry.headX, view.geometry.yc - (round.vOut - TARGET_V) * view.geometry.pxV, 1, 'mint', {vx: -view.geometry.pps, speed: 30, life: 0.7, size: 7});
        if (round.heat > 0.5 && Math.random() < round.heat * 0.4) fx.sparks(view.geometry.headX, view.geometry.yc - lim(round.vOut - TARGET_V, -9, 9) * view.geometry.pxV, 2, {colors: ['#ff3d7a', '#ffb238'], speed: 260, life: 0.4});
      } else if (round.done) round = new Round({kp: 0.12, ki: 30});
    }
  }
  view.update(fxDt, rawDt);
  if (mode === 'tally') dawn = Math.min(1, dawn + rawDt * 0.7);
  if ((mode === 'tally' && now - modeAt > 0.9 || mode === 'blown' && now - modeAt > 0.55) && $('panel').hidden) showPanel();

  const err = Math.abs(round.error);
  accuracy += ((mode === 'blown' ? 0 : 1 - Math.min(1, err / GREEN_V)) - accuracy) * Math.min(1, rawDt * 14);
  audio.frame(accuracy, mode === 'play' ? round.heat : 0, round.vOut, mode === 'play' || mode === 'title');
  const ready = mode === 'play' && round.ready;
  view.draw({mode, round, auto: mode === 'title' || save.auto, accuracy, ready, charge: charge ? Math.min(1, charge.t / 0.85) : -1, dawn, progress: mode === 'title' ? 0.12 : round.k / ROUND_CYCLES,
    hint: mode === 'title' ? 'drag' : ready && !charge ? 'hold' : mode === 'play' && !save.auto && save.rounds === 0 && !movedEver && now - modeAt > 1.2 ? 'drag' : '',
    hintText: save.holds < 2 ? '長按　再放開' : ''});
  if (inputAt) { latency = performance.now() - inputAt; inputAt = 0; }
}
document.addEventListener('visibilitychange', () => { last = 0; keys.clear(); });
requestAnimationFrame(frame);
chips();

/* 給自動測試與除錯看狀態用；遊戲本身不讀它。 */
window.burstDebug = {
  get mode() { return mode; }, get round() { return round; }, get save() { return save; }, get charging() { return !!charge; },
  get quality() { return view.quality; }, get particles() { return view.particles; }, get inputLatencyMs() { return latency; }, get audioMuted() { return audio.muted; }
};

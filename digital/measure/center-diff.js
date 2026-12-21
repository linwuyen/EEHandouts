// 圖解：中心差分的三筆視窗。收到第 n 筆時，才算得出 n−1 的 dv/dt；缺樣要重新暖機。
// 教學波形：10 V、100 Hz 正弦，每週期取樣數可調，用來看「取樣越密，估計越準」。
import { fmt, linear, play, stopWhenDetached } from './viz-util.js';

export const AMP = 10;
export const FREQ = 100;
export const MAX_SAMPLES = 25;

export const volt = (k, perPeriod) => AMP * Math.sin((2 * Math.PI * k) / perPeriod);
export const trueSlope = (k, perPeriod) => AMP * 2 * Math.PI * FREQ * Math.cos((2 * Math.PI * k) / perPeriod);

/**
 * 依序處理事件：'next' 收到下一筆，'drop' 下一筆遺失。
 * 回傳最新狀態：received 為收到的序號、lost 為遺失的序號、history 為目前連續的序號（最多 3 筆）。
 */
export function runEvents(events, perPeriod) {
  const fs = FREQ * perPeriod;
  const received = [], lost = [];
  let history = [];
  let k = 0;
  let output = null;
  let status = 'empty';
  for (const ev of events) {
    if (k >= MAX_SAMPLES) break;
    if (ev === 'drop') {
      lost.push(k);
      history = [];
      output = null;
      status = 'gap';
      k++;
      continue;
    }
    received.push(k);
    history.push(k);
    if (history.length > 3) history.shift();
    if (history.length === 3) {
      const [a, mid, b] = history;
      const slope = ((volt(b, perPeriod) - volt(a, perPeriod)) * fs) / 2;
      output = { index: mid, slope, trueSlope: trueSlope(mid, perPeriod) };
      status = 'ok';
    } else {
      output = null;
      status = `warmup${history.length}`;
    }
    k++;
  }
  return { next: k, received, lost, history, output, status, fs };
}

let W = 560;
const H = 280, L = 46, TOP = 34, BOT = 230;

function chart(st, perPeriod) {
  const R = W - 16;
  const x = linear([0, MAX_SAMPLES - 1], [L, R]);
  const y = linear([-AMP * 1.25, AMP * 1.25], [BOT, TOP]);
  const curve = Array.from({ length: 241 }, (_, j) => {
    const k = (j / 240) * (MAX_SAMPLES - 1);
    return `${j ? 'L' : 'M'}${x(k).toFixed(1)},${y(volt(k, perPeriod)).toFixed(1)}`;
  }).join('');
  const grid = [-10, -5, 0, 5, 10].map((v) => `<line class="gridline" x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11">${fmt(v, 0)}</text>`).join('');
  const xt = Array.from({ length: MAX_SAMPLES }, (_, k) => k).filter((k) => k % 4 === 0).map((k) => `<text x="${x(k)}" y="${BOT + 18}" text-anchor="middle" font-size="11">${k}</text>`).join('');

  let band = '', secant = '', tangent = '', tag = '';
  if (st.history.length) {
    const h0 = st.history[0], h1 = st.history[st.history.length - 1];
    band = `<rect x="${x(h0) - 10}" y="${TOP - 6}" width="${x(h1) - x(h0) + 20}" height="${BOT - TOP + 12}" rx="6" fill="#2a6fb012" stroke="#2a6fb055" stroke-dasharray="4 4"/>`;
  }
  if (st.output) {
    const { index: m } = st.output;
    const [a, , b] = st.history;
    // 割線斜率（每單位 k）平移到中間點，左右各畫一個取樣間隔
    const perK = (volt(b, perPeriod) - volt(a, perPeriod)) / 2;
    const ym = volt(m, perPeriod);
    secant = `<line x1="${x(m - 1.4)}" y1="${y(ym - perK * 1.4)}" x2="${x(m + 1.4)}" y2="${y(ym + perK * 1.4)}" stroke="var(--v)" stroke-width="2.5" stroke-linecap="round"/>`;
    const tPerK = st.output.trueSlope / st.fs;
    tangent = `<line x1="${x(m - 1.4)}" y1="${y(ym - tPerK * 1.4)}" x2="${x(m + 1.4)}" y2="${y(ym + tPerK * 1.4)}" stroke="#5d6f63" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    tag = `<text x="${x(m)}" y="${TOP - 12}" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--v)">輸出屬於 #${m}</text>`;
  }
  const dots = st.received.map((k) => {
    const inWin = st.history.includes(k);
    const isMid = st.output && k === st.output.index;
    return `<circle cx="${x(k)}" cy="${y(volt(k, perPeriod))}" r="${isMid ? 7 : 5}" fill="${inWin ? (isMid ? 'var(--v)' : '#fffefa') : '#b9c4b6'}" stroke="${inWin ? 'var(--v)' : '#fffefa'}" stroke-width="2"/>`;
  }).join('');
  const lost = st.lost.map((k) => {
    const cx = x(k), cy = y(volt(k, perPeriod));
    return `<g stroke="var(--critical)" stroke-width="2.2" stroke-linecap="round"><line x1="${cx - 5}" y1="${cy - 5}" x2="${cx + 5}" y2="${cy + 5}"/><line x1="${cx - 5}" y1="${cy + 5}" x2="${cx + 5}" y2="${cy - 5}"/></g><text x="${cx}" y="${BOT + 34}" text-anchor="middle" font-size="10" style="fill:var(--critical)">缺</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="中心差分三筆視窗：藍色框是目前用來計算的連續三筆">
${grid}${xt}
<text x="${(L + R) / 2}" y="${H - 4}" text-anchor="middle" font-size="11">取樣序號 k</text>
<path d="${curve}" fill="none" stroke="#c9d2c4" stroke-width="1.5"/>
${band}${tangent}${secant}${dots}${lost}${tag}</svg>`;
}

export function render() {
  return `
<section class="viz" data-viz="centerdiff">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 三筆視窗</div>
<h3>為什麼輸出總是晚一筆？</h3></div>
<div class="viz-legend"><span><i style="background:var(--v)"></i>由左右兩筆估計的斜率</span><span><i style="background:#5d6f63"></i>真實斜率</span><span><i class="box" style="background:var(--critical)"></i>遺失的樣本</span></div></div>
<p>一筆一筆收資料。湊滿連續三筆後，用左右兩筆的差估計<b>中間那一筆</b>的變化速度，所以輸出永遠屬於 n−1。按「讓下一筆遺失」，看看缺樣後為什麼要重新暖機。</p>
<div class="viz-controls">
<button type="button" data-cd="next">收下一筆 ▸</button>
<button type="button" data-cd="drop">讓下一筆遺失</button>
<button type="button" data-cd="play" aria-pressed="false">自動播放</button>
<button type="button" data-cd="reset">重來</button>
<label>每週期取樣 <select data-cd="density"><option value="8">8 筆</option><option value="12" selected>12 筆</option><option value="24">24 筆</option></select></label></div>
<div class="viz-plot" data-cd="plot"></div>
<div class="viz-readout">
<div><small>剛收到</small><strong data-cd="n">—</strong></div>
<div><small>輸出時刻</small><strong data-cd="out">—</strong></div>
<div><small>估計 dv/dt</small><strong data-cd="est">—</strong> V/s</div>
<div><small>真實 dv/dt</small><strong data-cd="true">—</strong> V/s</div></div>
<p style="margin-top:12px"><span class="viz-status idle" data-cd="status" role="status" aria-live="polite"></span></p>
<div class="viz-note" data-cd="note"></div>
</section>`;
}

export function bind(root) {
  const $ = (s) => root.querySelector(`[data-cd="${s}"]`);
  const plot = $('plot');
  let events = [];
  let stop = null;

  function draw() {
    const perPeriod = Number($('density').value);
    const st = runEvents(events, perPeriod);
    W = Math.max(300, Math.round(plot.clientWidth || 560));
    plot.innerHTML = chart(st, perPeriod);
    const last = st.received.length && st.received[st.received.length - 1] === st.next - 1 ? `#${st.next - 1}` : st.lost.includes(st.next - 1) ? `#${st.next - 1} 遺失` : '—';
    $('n').textContent = last;
    $('out').textContent = st.output ? `#${st.output.index}（n−1）` : '—';
    $('est').textContent = st.output ? fmt(st.output.slope, 0) : '—';
    $('true').textContent = st.output ? fmt(st.output.trueSlope, 0) : '—';
    const status = $('status');
    const messages = {
      empty: ['idle', '還沒有資料'],
      warmup1: ['idle', '暖機 1 / 3：只有一筆，不能輸出'],
      warmup2: ['idle', '暖機 2 / 3：還差一筆才湊得出左右兩點'],
      ok: ['ok', '✓ 三筆連續，輸出中間那一筆'],
      gap: ['bad', '⚠ 缺樣：清掉舊歷史，下一筆重新開始暖機'],
    };
    const [cls, text] = messages[st.status];
    status.className = `viz-status ${cls}`;
    status.textContent = text;
    const err = st.output && Math.abs(st.output.trueSlope) > 1 ? Math.abs(st.output.slope / st.output.trueSlope - 1) * 100 : null;
    $('note').innerHTML = st.status === 'gap'
      ? '不能跨過缺口，拿缺口兩邊的資料做差分；那樣算出的斜率屬於一個不存在的時刻。'
      : err !== null
        ? `這一筆的估計誤差約 ${fmt(err, 1)}%。每週期取樣越多，左右兩點越靠近，誤差越小；100 kHz 量 50／60 Hz 時，每週期有上千筆。`
        : '估計值用的是割線斜率：(右 − 左) ÷ 兩個取樣間隔。';
    const done = st.next >= MAX_SAMPLES;
    $('next').disabled = done;
    $('drop').disabled = done;
    return !done;
  }

  function stopPlay() {
    stop?.();
    stop = null;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = '自動播放';
  }

  $('next').addEventListener('click', () => { stopPlay(); events.push('next'); draw(); });
  $('drop').addEventListener('click', () => { stopPlay(); events.push('drop'); draw(); });
  $('reset').addEventListener('click', () => { stopPlay(); events = []; draw(); });
  $('density').addEventListener('change', () => { stopPlay(); events = []; draw(); });
  $('play').addEventListener('click', () => {
    if (stop) return stopPlay();
    if (runEvents(events, Number($('density').value)).next >= MAX_SAMPLES) events = [];
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = '暫停';
    stop = play(() => { events.push('next'); return draw(); }, 700, () => {
      stop = null;
      $('play').setAttribute('aria-pressed', 'false');
      $('play').textContent = '自動播放';
    });
    stopWhenDetached(root, () => stop?.());
  });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (Math.abs((plot.clientWidth || W) - W) > 2) draw(); }).observe(plot);
  draw();
}

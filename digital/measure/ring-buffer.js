// 圖解：環形暫存區（教學虛構量測鏈）。DMA 以 50 kHz 持續寫入，CPU 每隔一段時間才來讀。
// 512 frames、guard 16 frames、50 kHz → 保護邊界 (512 − 16) ÷ 50 kHz = 9.92 ms。
import { fmt, play, stopWhenDetached } from './viz-util.js';

export const RING = 512;
export const GUARD = 16;
export const FRAMES_PER_MS = 50; // 50 kHz
export const LIMIT = RING - GUARD; // 可安全積壓的 frames

const EPS = 1e-9;

/** CPU 每 gapMs 讀走全部積壓。回傳時間 tMs 的狀態。 */
export function simulate(gapMs, tMs) {
  const written = Math.floor(tMs * FRAMES_PER_MS + EPS);
  const lastService = gapMs > 0 ? Math.floor(tMs / gapMs + EPS) * gapMs : tMs;
  const read = Math.floor(lastService * FRAMES_PER_MS + EPS);
  const pending = written - read;
  // 每次服務前一刻積壓最多，約等於一個服務間隔內寫入的 frames。
  const perGap = Math.floor(gapMs * FRAMES_PER_MS + EPS);
  const maxPending = Math.max(pending, tMs + EPS >= gapMs ? perGap : 0);
  return { written, read, pending, maxPending, overrun: maxPending > LIMIT };
}

/** 不會覆寫的最長服務間隔（ms）。 */
export const safeGapMs = () => LIMIT / FRAMES_PER_MS;

const C = 130, R_OUT = 108, R_IN = 80;
const angle = (frame) => ((frame % RING) / RING) * Math.PI * 2 - Math.PI / 2;
const pt = (r, a) => `${(C + r * Math.cos(a)).toFixed(2)},${(C + r * Math.sin(a)).toFixed(2)}`;

/** 從 frame a 到 frame b（b ≥ a）的環形扇段路徑。 */
function arc(a, b) {
  const len = Math.min(b - a, RING - 0.001);
  if (len <= 0) return '';
  const a0 = angle(a), a1 = a0 + (len / RING) * Math.PI * 2;
  const large = len > RING / 2 ? 1 : 0;
  return `M${pt(R_OUT, a0)} A${R_OUT},${R_OUT} 0 ${large} 1 ${pt(R_OUT, a1)} L${pt(R_IN, a1)} A${R_IN},${R_IN} 0 ${large} 0 ${pt(R_IN, a0)} Z`;
}

function pointer(frame, color, label, outside) {
  const a = angle(frame);
  const r = outside ? R_OUT + 22 : R_IN - 26;
  const [x, y] = pt(r, a).split(',').map(Number);
  return `<line x1="${pt(R_IN - 6, a).split(',')[0]}" y1="${pt(R_IN - 6, a).split(',')[1]}" x2="${pt(R_OUT + 6, a).split(',')[0]}" y2="${pt(R_OUT + 6, a).split(',')[1]}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>
<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="700" style="fill:${color}">${label}</text>`;
}

function ringSvg(st) {
  const ticks = [0, 128, 256, 384].map((f) => {
    const a = angle(f);
    const [x, y] = pt(R_OUT + 40, a).split(',').map(Number);
    return `<line x1="${pt(R_OUT, a).split(',')[0]}" y1="${pt(R_OUT, a).split(',')[1]}" x2="${pt(R_OUT + 8, a).split(',')[0]}" y2="${pt(R_OUT + 8, a).split(',')[1]}" stroke="#9aa89c"/><text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9">${f}</text>`;
  }).join('');
  const color = st.overrun ? 'var(--critical)' : 'var(--v)';
  return `<svg viewBox="-30 -30 320 320" role="img" aria-label="環形暫存區：目前積壓 ${st.pending} frames，上限 ${LIMIT} frames">
<defs><pattern id="guard-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#eceee8"/><line x1="0" y1="0" x2="0" y2="5" stroke="#b9c0b2" stroke-width="2"/></pattern></defs>
<circle cx="${C}" cy="${C}" r="${(R_OUT + R_IN) / 2}" fill="none" stroke="#eef2ea" stroke-width="${R_OUT - R_IN}"/><circle cx="${C}" cy="${C}" r="${R_OUT}" fill="none" stroke="#dfe5d9"/><circle cx="${C}" cy="${C}" r="${R_IN}" fill="none" stroke="#dfe5d9"/>
<path d="${arc(st.read + RING - GUARD, st.read + RING)}" fill="url(#guard-hatch)" stroke="#b9c0b2" stroke-width=".8"/>
<path d="${arc(st.read, st.read + st.pending)}" fill="${st.overrun ? '#b3261e33' : 'var(--v-soft)'}" stroke="${color}" stroke-width="1.5"/>
${ticks}
${pointer(st.read, 'var(--i)', 'CPU 讀', false)}
${pointer(st.written, color, 'DMA 寫', true)}
<text x="${C}" y="${C - 8}" text-anchor="middle" font-size="26" font-weight="700" style="fill:${st.pending > LIMIT ? 'var(--critical)' : 'var(--ink)'};font-family:var(--mono)">${st.pending > LIMIT ? '覆寫' : st.pending}</text>
<text x="${C}" y="${C + 16}" text-anchor="middle" font-size="11">${st.pending > LIMIT ? '舊資料已被蓋掉' : 'frames 等待讀取'}</text>
</svg>`;
}

export function render() {
  return `
<section class="viz" data-viz="ring">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 環形暫存區</div>
<h3>CPU 晚來多久，資料會被覆寫？</h3></div></div>
<p>教學虛構量測鏈：DMA 每 20 µs 寫入一個 frame，一刻也不停；CPU 每隔一段時間才來把積壓的資料讀走。藍色是還沒被讀走的資料，斜線是 guard 預留的 ${GUARD} frames。拉長 CPU 的服務間隔，看看藍色什麼時候碰到斜線。</p>
<div class="ring-layout">
<div class="viz-plot ring-plot" data-ring="plot"></div>
<div>
<div class="viz-controls"><label style="flex-direction:column;align-items:stretch;width:100%">CPU 最長服務間隔 <output data-ring="gap-out" style="font-family:var(--mono);color:var(--ink)">6.00 ms</output><input type="range" data-ring="gap" min="2" max="14" step="0.02" value="6"></label></div>
<div class="viz-controls">
<button type="button" data-ring="play" aria-pressed="false">播放</button>
<button type="button" data-ring="step">前進 0.4 ms</button>
<button type="button" data-ring="reset">重來</button></div>
<div class="ring-meter" aria-hidden="true"><div class="ring-meter-fill" data-ring="meter"></div><div class="ring-meter-max" data-ring="max"></div><div class="ring-meter-limit" style="left:${LIMIT / RING * 100}%"><span>上限 ${LIMIT}</span></div></div>
<div class="viz-readout">
<div><small>模擬時間</small><strong data-ring="t">0.00</strong> ms</div>
<div><small>最高積壓</small><strong data-ring="peak">0</strong> / ${LIMIT}</div>
<div><small>安全邊界</small><strong>${fmt(safeGapMs(), 2)}</strong> ms</div></div>
<p style="margin-top:12px"><span class="viz-status idle" data-ring="status" role="status" aria-live="polite"></span></p>
</div></div>
<div class="viz-note">這是固定間隔的簡化模型：CPU 每次來都讀完全部積壓。實際上要量「最長」服務間隔，平均速度夠快，只要有一次停頓太久仍會遺失資料。</div>
</section>`;
}

export function bind(root) {
  const $ = (s) => root.querySelector(`[data-ring="${s}"]`);
  let t = 0;
  let stop = null;

  function draw() {
    const gap = Number($('gap').value);
    const st = simulate(gap, t);
    $('plot').innerHTML = ringSvg(st);
    $('gap-out').textContent = `${fmt(gap, 2)} ms`;
    $('t').textContent = fmt(t, 2);
    $('peak').textContent = String(st.maxPending);
    $('meter').style.width = `${Math.min(st.pending, RING) / RING * 100}%`;
    $('meter').classList.toggle('bad', st.overrun);
    $('max').style.left = `${Math.min(st.maxPending, RING) / RING * 100}%`;
    const status = $('status');
    if (st.overrun) {
      status.className = 'viz-status bad';
      status.textContent = `⚠ 覆寫：間隔 ${fmt(gap, 2)} ms 內寫入 ${st.maxPending} frames，超過 ${LIMIT}`;
    } else if (t + 1e-9 >= gap) {
      status.className = 'viz-status ok';
      status.textContent = `✓ 跟得上：每次最多積壓 ${st.maxPending} frames`;
    } else {
      status.className = 'viz-status idle';
      status.textContent = 'CPU 還沒來讀，資料持續累積中';
    }
  }

  function stopPlay() {
    stop?.();
    stop = null;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = '播放';
  }

  $('play').addEventListener('click', () => {
    if (stop) return stopPlay();
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = '暫停';
    // 模擬 1 ms 約等於現實 0.2 秒；每 50 ms 前進 0.25 ms。
    stop = play(() => {
      t = Math.round((t + 0.25) * 10000) / 10000;
      draw();
      return t < 40;
    }, 50, () => {
      stop = null;
      $('play').setAttribute('aria-pressed', 'false');
      $('play').textContent = '播放';
    });
    stopWhenDetached(root, () => stop?.());
  });
  $('step').addEventListener('click', () => {
    stopPlay();
    t = Math.round((t + 0.4) * 10000) / 10000;
    draw();
  });
  $('reset').addEventListener('click', () => {
    stopPlay();
    t = 0;
    draw();
  });
  $('gap').addEventListener('input', () => {
    t = 0;
    draw();
  });
  // 不自動播放：頁面打開時保持靜止，由讀者按播放。
  draw();
}

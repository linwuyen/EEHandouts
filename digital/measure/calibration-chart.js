// 圖解：三點分段校正的折線圖，加上「與單一斜率的差」放大條。
// 可直接在圖上拖曳，會同步上方的 raw 滑桿。
import { threePoint } from './math.js';
import { fmt, linear, pointerX } from './viz-util.js';

export const POINTS = { rNeg: -10000, r0: 0, rPos: 10000, yNeg: -100, y0: 0, yPos: 102 };
const singleGain = (POINTS.y0 - POINTS.yNeg) / (POINTS.r0 - POINTS.rNeg); // 只用負段斜率
/** 分段校正值與「整條都用負段斜率」的差，單位 V。 */
export const residual = (raw) => threePoint(raw, POINTS).value - (POINTS.y0 + singleGain * (raw - POINTS.r0));

// 以容器實際寬度（px）作為 viewBox 寬度，字級在手機上也維持可讀。
const H = 360, L = 54, RES_TOP = 262, RES_BOT = 318;
let W = 560, R = W - 18;
let x = linear([-10000, 10000], [L, R]);
const y = linear([-110, 110], [222, 22]);
const yr = linear([0, 2.5], [RES_BOT, RES_TOP]);
function setWidth(width) {
  W = Math.max(300, Math.round(width));
  R = W - 18;
  x = linear([-10000, 10000], [L, R]);
}

function staticLayer() {
  const vTicks = [-100, -50, 0, 50, 100];
  const rTicks = [-10000, -5000, 0, 5000, 10000];
  const grid = vTicks.map((v) => `<line class="gridline" x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11">${fmt(v, 0)}</text>`).join('');
  const xt = rTicks.map((r) => `<line class="gridline" x1="${x(r)}" x2="${x(r)}" y1="${y(110)}" y2="${y(-110)}"/><text x="${x(r)}" y="${RES_BOT + 16}" text-anchor="middle" font-size="11">${r === 0 ? '0' : fmt(r / 1000, 0) + 'k'}</text>`).join('');
  const pts = [[POINTS.rNeg, POINTS.yNeg, 'start', 8, 18], [POINTS.r0, POINTS.y0, 'start', 10, 18], [POINTS.rPos, POINTS.yPos, 'end', -10, -10]]
    .map(([r, v, anchor, dx, dy]) => `<circle cx="${x(r)}" cy="${y(v)}" r="5" fill="var(--v)" stroke="#fffefa" stroke-width="2"/><text x="${x(r) + dx}" y="${y(v) + dy}" text-anchor="${anchor}" font-size="11" font-weight="600">${fmt(r, 0)} → ${fmt(v, 0)} V</text>`).join('');
  const resPath = `M${x(-10000)},${yr(0)} L${x(0)},${yr(0)} L${x(10000)},${yr(residual(10000))} L${x(10000)},${yr(0)} Z`;
  return `
<g>${grid}${xt}</g>
<text x="${L - 40}" y="${y(0)}" font-size="11" transform="rotate(-90 ${L - 40} ${y(0)})" text-anchor="middle">校正後電壓（V）</text>
<line x1="${x(-10000)}" y1="${y(singleGain * -10000)}" x2="${x(10000)}" y2="${y(singleGain * 10000)}" stroke="#8a958a" stroke-width="1.5" stroke-dasharray="5 5"/>
<polyline points="${x(POINTS.rNeg)},${y(POINTS.yNeg)} ${x(POINTS.r0)},${y(POINTS.y0)} ${x(POINTS.rPos)},${y(POINTS.yPos)}" fill="none" stroke="var(--v)" stroke-width="2.5" stroke-linejoin="round"/>
${pts}
<line x1="${L}" x2="${R}" y1="${yr(0)}" y2="${yr(0)}" stroke="var(--axis)"/>
<line class="gridline" x1="${L}" x2="${R}" y1="${yr(2)}" y2="${yr(2)}"/>
<text x="${L - 8}" y="${yr(0) + 4}" text-anchor="end" font-size="11">0</text>
<text x="${L - 8}" y="${yr(2) + 4}" text-anchor="end" font-size="11">2</text>
<path d="${resPath}" fill="var(--v-soft)" stroke="var(--v)" stroke-width="1.5"/>
<text x="${L}" y="${RES_TOP - 10}" font-size="11" font-weight="600">放大看：分段結果比虛線多出多少 V</text>
<text x="${(L + R) / 2}" y="${RES_BOT + 32}" text-anchor="middle" font-size="11">ADC 原始刻度 raw（count）</text>`;
}

function markerLayer(raw) {
  const { value } = threePoint(raw, POINTS);
  const d = residual(raw);
  const mx = x(raw), my = y(value);
  const labelRight = mx < (L + R) / 2 + 40;
  return `
<line x1="${mx}" x2="${mx}" y1="${y(110)}" y2="${RES_BOT}" stroke="var(--i)" stroke-width="1" stroke-dasharray="3 3"/>
<line x1="${L}" x2="${mx}" y1="${my}" y2="${my}" stroke="var(--i)" stroke-width="1" stroke-dasharray="3 3"/>
<circle cx="${mx}" cy="${my}" r="7" fill="var(--i)" stroke="#fffefa" stroke-width="2"/>
<rect x="${labelRight ? mx + 12 : mx - 132}" y="${my - 30}" width="120" height="22" rx="4" fill="#183736"/>
<text x="${labelRight ? mx + 72 : mx - 72}" y="${my - 15}" text-anchor="middle" font-size="11" style="fill:#f2f6ef;font-family:var(--mono)">${fmt(raw, 0)} → ${fmt(value, 2)} V</text>
<circle cx="${mx}" cy="${yr(d)}" r="5" fill="var(--i)" stroke="#fffefa" stroke-width="2"/>
<text x="${mx + (labelRight ? 10 : -10)}" y="${yr(d) - 8}" text-anchor="${labelRight ? 'start' : 'end'}" font-size="11" style="font-family:var(--mono)">差 ${fmt(d, 2)} V</text>`;
}

export function render() {
  return `
<section class="viz" data-viz="calchart">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 分段校正</div>
<h3>兩段直線在中央點接起來</h3></div>
<div class="viz-legend"><span><i style="background:var(--v)"></i>三點分段</span><span><i style="background:#8a958a"></i>只用負段斜率</span><span><i class="box" style="background:var(--i);border-radius:50%"></i>目前的 raw</span></div></div>
<p>直接在圖上左右拖曳，或用上方滑桿。教學示例三點：−10000 → −100 V、0 → 0 V、10000 → 102 V。負半段斜率 0.0100 V/count，正半段 0.0102 V/count；兩者只差 2%，在主圖上幾乎看不出來，所以下方把「差多少 V」單獨放大。到 +10000 時已經差 2 V。</p>
<div class="viz-plot draggable" data-cal="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="三點分段校正折線圖：負段 0.0100、正段 0.0102 V/count，在 raw = 0 相接"><g data-cal="static"></g><g data-cal="marker"></g></svg></div>
</section>`;
}

/** onRaw(raw) 由使用者在圖上拖曳時呼叫；外部改了滑桿再呼叫 update(raw)。 */
export function bind(root, onRaw) {
  const svg = root.querySelector('svg');
  const marker = root.querySelector('[data-cal="marker"]');
  const plot = root.querySelector('.viz-plot');
  let dragging = false;
  let lastRaw = 0;
  function layout() {
    setWidth(plot.clientWidth || 560);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    root.querySelector('[data-cal="static"]').innerHTML = staticLayer();
    marker.innerHTML = markerLayer(lastRaw);
  }
  layout();
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (Math.abs((plot.clientWidth || W) - W) > 2) layout(); }).observe(plot);
  const fromEvent = (e) => {
    const raw = x.invert(pointerX(e, svg, W));
    return Math.max(-10000, Math.min(10000, Math.round(raw / 100) * 100));
  };
  svg.addEventListener('pointerdown', (e) => {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    root.querySelector('.viz-plot').classList.add('dragging');
    onRaw(fromEvent(e));
  });
  svg.addEventListener('pointermove', (e) => {
    if (dragging) onRaw(fromEvent(e));
  });
  const end = () => {
    dragging = false;
    root.querySelector('.viz-plot').classList.remove('dragging');
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  return {
    update(raw) {
      lastRaw = raw;
      marker.innerHTML = markerLayer(raw);
    },
  };
}

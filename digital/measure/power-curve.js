// 圖解：瞬時功率 p(t) = v(t) × i(t)。藍色面積是負載吸收、橘色是回送，平均就是 P。
import { fmt, linear, pointerX } from './viz-util.js';

/** 兩個週期的取樣；電流落後電壓 phaseDeg 度，與上方示波器相同。 */
export function powerSeries(vPeak, iPeak, phaseDeg, n = 400) {
  const phi = (phaseDeg * Math.PI) / 180;
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = (2 * k) / n; // 單位：週期 T
    const w = 2 * Math.PI * t;
    const v = vPeak * Math.sin(w);
    const i = iPeak * Math.sin(w - phi);
    return { t, v, i, p: v * i };
  });
}

/** 整數週期內的平均功率（梯形積分，最後一點與第一點重疊故略去）。 */
export const averagePower = (series) => series.slice(0, -1).reduce((s, d) => s + d.p, 0) / (series.length - 1);

const H = 250, L = 52, TOP = 18, BOT = 210;

export function render() {
  return `
<section class="viz" data-viz="pcurve">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 瞬時功率</div>
<h3>把每一刻的 v × i 畫出來</h3></div>
<div class="viz-legend"><span><i class="box" style="background:#2a6fb066;border:1px solid var(--v)"></i>p &gt; 0：負載吸收</span><span><i class="box" style="background:#c4612d66;border:1px solid var(--i)"></i>p &lt; 0：能量回送</span><span><i style="background:var(--teal)"></i>平均＝P</span></div></div>
<p>跟著上方滑桿一起變。同相時 p(t) 全在零線以上；電流越落後，橘色面積越大，互相抵消後平均值 P 越小。把滑鼠移到圖上，可以看每一刻的 v、i、p。</p>
<div class="viz-plot" data-pc="plot"></div>
<div class="viz-readout">
<div><small>吸收面積占比</small><strong data-pc="pos">—</strong></div>
<div><small>平均功率 P</small><strong data-pc="avg">—</strong> W</div>
<div><small>p(t) 最大／最小</small><strong data-pc="range">—</strong> W</div></div>
</section>`;
}

export function bind(root) {
  const plot = root.querySelector('[data-pc="plot"]');
  let series = [];
  let W = 560, x, y;

  function draw(vPeak, iPeak, phase) {
    series = powerSeries(vPeak, iPeak, phase);
    W = Math.max(300, Math.round(plot.clientWidth || 560));
    const R = W - 14;
    const amp = Math.max(vPeak * iPeak, 1);
    x = linear([0, 2], [L, R]);
    y = linear([-amp * 1.08, amp * 1.08], [BOT, TOP]);
    const avg = averagePower(series);
    const line = series.map((d, k) => `${k ? 'L' : 'M'}${x(d.t).toFixed(1)},${y(d.p).toFixed(1)}`).join('');
    const area = (sign) => `M${x(0)},${y(0)} ` + series.map((d) => `L${x(d.t).toFixed(1)},${y(sign > 0 ? Math.max(d.p, 0) : Math.min(d.p, 0)).toFixed(1)}`).join(' ') + ` L${x(2)},${y(0)} Z`;
    const ticks = [-amp, -amp / 2, 0, amp / 2, amp].map((p) => `<line class="gridline" x1="${L}" x2="${R}" y1="${y(p)}" y2="${y(p)}"/><text x="${L - 8}" y="${y(p) + 4}" text-anchor="end" font-size="11">${fmt(p, 0)}</text>`).join('');
    const xt = [[0, '0'], [0.5, 'T/2'], [1, 'T'], [1.5, '3T/2'], [2, '2T']].map(([t, l]) => `<text x="${x(t)}" y="${BOT + 18}" text-anchor="middle" font-size="11">${l}</text>`).join('');
    const avgY = y(avg);
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="瞬時功率曲線，平均 ${fmt(avg, 2)} W">
${ticks}${xt}
<path d="${area(1)}" fill="#2a6fb04d"/>
<path d="${area(-1)}" fill="#c4612d4d"/>
<line x1="${L}" x2="${R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/>
<path d="${line}" fill="none" stroke="#183736" stroke-width="2"/>
<line x1="${L}" x2="${R}" y1="${avgY}" y2="${avgY}" stroke="var(--teal)" stroke-width="2" stroke-dasharray="6 4"/>
<rect x="${R - 118}" y="${avgY - 22}" width="116" height="18" rx="3" fill="#fffefa" opacity=".9"/>
<text x="${R - 4}" y="${avgY - 9}" text-anchor="end" font-size="11" font-weight="700" style="fill:var(--teal)">平均 P = ${fmt(avg, 1)} W</text>
<g data-pc="hover" style="display:none"><line data-pc="hline" y1="${TOP}" y2="${BOT}" stroke="#183736" stroke-width="1" stroke-dasharray="2 3"/><circle data-pc="hdot" r="5" fill="#183736" stroke="#fffefa" stroke-width="2"/></g>
</svg><div class="viz-tip" data-pc="tip"></div>`;
    const posArea = series.reduce((s, d) => s + Math.max(d.p, 0), 0);
    const total = series.reduce((s, d) => s + Math.abs(d.p), 0);
    root.querySelector('[data-pc="pos"]').textContent = total > 0 ? `${fmt((posArea / total) * 100, 0)}%` : '—';
    root.querySelector('[data-pc="avg"]').textContent = fmt(avg, 2);
    const ps = series.map((d) => d.p);
    root.querySelector('[data-pc="range"]').textContent = `${fmt(Math.max(...ps), 0)} / ${fmt(Math.min(...ps), 0)}`;
  }

  function hover(e) {
    const svg = plot.querySelector('svg');
    if (!svg || !series.length) return;
    const t = Math.max(0, Math.min(2, x.invert(pointerX(e, svg, W))));
    const d = series[Math.round((t / 2) * (series.length - 1))];
    const g = svg.querySelector('[data-pc="hover"]');
    g.style.display = '';
    g.querySelector('[data-pc="hline"]').setAttribute('x1', x(d.t));
    g.querySelector('[data-pc="hline"]').setAttribute('x2', x(d.t));
    g.querySelector('[data-pc="hdot"]').setAttribute('cx', x(d.t));
    g.querySelector('[data-pc="hdot"]').setAttribute('cy', y(d.p));
    const tip = plot.querySelector('[data-pc="tip"]');
    const scale = svg.getBoundingClientRect().width / W;
    tip.style.left = `${Math.max(70, Math.min(plot.clientWidth - 70, x(d.t) * scale))}px`;
    tip.style.top = `${y(d.p) * scale}px`;
    tip.innerHTML = `t = ${fmt(d.t, 2)} T<br>v = ${fmt(d.v, 1)} V · i = ${fmt(d.i, 2)} A<br>p = ${fmt(d.p, 1)} W`;
    tip.style.opacity = '1';
  }
  function leave() {
    plot.querySelector('[data-pc="hover"]')?.style.setProperty('display', 'none');
    const tip = plot.querySelector('[data-pc="tip"]');
    if (tip) tip.style.opacity = '0';
  }
  plot.addEventListener('pointermove', hover);
  plot.addEventListener('pointerdown', hover);
  plot.addEventListener('pointerleave', leave);

  let last = [100, 2, 0];
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (Math.abs((plot.clientWidth || W) - W) > 2) draw(...last); }).observe(plot);
  return {
    update(vPeak, iPeak, phase) {
      last = [vPeak, iPeak, phase];
      draw(vPeak, iPeak, phase);
    },
  };
}

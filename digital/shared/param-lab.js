// 參數式互動圖解：一節課只要宣告滑桿、選項與一個純函式 compute()，這裡負責畫面。
// 數位分冊的新章節與下冊共用。compute() 不碰 DOM，所以 Node 測試可以直接掃過全部參數範圍（sweepLab）。
//
// 宣告格式（文字一律是純文字，由這裡跳脫）：
//   { kicker, title, intro,
//     knobs:   [[key, 標籤, min, max, step, 預設值, 單位], ...],
//     choices: [[key, 標籤, [[值, 文字], ...]], ...],           // 可省略；預設選第一個
//     compute(values) -> { readouts: [[標籤, 文字], ...],        // 每次回傳的標籤與順序要相同
//                          status: ['ok' | 'bad' | 'idle', 一句話],
//                          plot: { xLabel, yLabel, x: [min, max], y: [min, max],
//                                  series:  [{ label, points: [[x, y], ...], tone, dashed }],
//                                  markers: [{ x, y, label, tone }],
//                                  hlines:  [{ y, label }], vlines: [{ x, label }] } } }   // plot 可省略
import '../../escape-html.js';
import { linear } from '../measure/viz-util.js';
import { slider, frame, readout, bindSliders, setter, setStatus } from '../embedded/labs.js';

const esc = globalThis.EE_ESC;
const TONES = { main: '#146b5d', alt: '#d9822b', warn: '#b5483a', calm: '#4a6fa5', mute: '#8a978f' };
const WIDE = { W: 560, H: 230 }, NARROW = { W: 340, H: 250 }, PAD = { l: 56, r: 14, t: 14, b: 38 };
// The drawing scales with its box, so on a phone the wide drawing would shrink its 12 px labels to about 6 px. A narrow box gets a narrower drawing instead.
export const plotSize = (boxWidth) => (boxWidth > 0 && boxWidth < 460 ? NARROW : WIDE);

export function defaults(lab) {
  const v = {};
  for (const [key, , , , , value] of lab.knobs || []) v[key] = value;
  for (const [key, , items] of lab.choices || []) v[key] = items[0][0];
  return v;
}

/** Every combination of each knob at min / default / max and every choice, one input changed at a time. */
export function sweepInputs(lab) {
  const base = defaults(lab), list = [base];
  for (const [key, , min, max, step] of lab.knobs || []) {
    list.push({ ...base, [key]: min }, { ...base, [key]: max }, { ...base, [key]: Math.min(max, min + step) });
  }
  for (const [key, , items] of lab.choices || []) for (const [value] of items) list.push({ ...base, [key]: value });
  // And the corners: everything at min, everything at max, for each combination of choices.
  const corner = (pick) => Object.fromEntries((lab.knobs || []).map(([key, , min, max]) => [key, pick(min, max)]));
  const combos = (lab.choices || []).reduce((acc, [key, , items]) => acc.flatMap((c) => items.map(([value]) => ({ ...c, [key]: value }))), [{}]);
  for (const c of combos) list.push({ ...corner((a) => a), ...c }, { ...corner((a, b) => b), ...c });
  return list;
}

/** Problems with one compute() result, as a list of strings (empty when it is well formed). */
export function resultProblems(r) {
  const out = [];
  if (!r || typeof r !== 'object') return ['compute() must return an object'];
  if (!Array.isArray(r.readouts) || !r.readouts.length) out.push('readouts missing');
  else for (const pair of r.readouts) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string' || !pair[0] || !pair[1]) out.push('readout must be [label, text]: ' + JSON.stringify(pair));
    else if (/NaN|undefined|Infinity/.test(pair[1])) out.push('readout shows a broken number: ' + pair.join(' = '));
  }
  if (!Array.isArray(r.status) || !['ok', 'bad', 'idle'].includes(r.status[0]) || typeof r.status[1] !== 'string' || !r.status[1]) out.push('status must be [ok|bad|idle, text]');
  else if (/NaN|undefined|Infinity/.test(r.status[1])) out.push('status shows a broken number: ' + r.status[1]);
  const p = r.plot;
  if (p) {
    const finite = (n) => typeof n === 'number' && Number.isFinite(n);
    for (const axis of ['x', 'y']) if (!Array.isArray(p[axis]) || p[axis].length !== 2 || !p[axis].every(finite) || !(p[axis][1] > p[axis][0])) out.push('plot.' + axis + ' must be [min, max] with max > min');
    if (typeof p.xLabel !== 'string' || typeof p.yLabel !== 'string' || !p.xLabel || !p.yLabel) out.push('plot needs xLabel and yLabel');
    if (!Array.isArray(p.series) || !p.series.length) out.push('plot.series missing');
    else for (const s of p.series) {
      if (typeof s.label !== 'string' || !s.label) out.push('series needs a label');
      if (!Array.isArray(s.points) || s.points.length < 2 || !s.points.every((pt) => Array.isArray(pt) && pt.length === 2 && pt.every(finite))) out.push('series points must be at least two finite [x, y]: ' + s.label);
      if (s.tone && !TONES[s.tone]) out.push('unknown tone ' + s.tone);
    }
    for (const m of p.markers || []) if (!finite(m.x) || !finite(m.y) || (m.tone && !TONES[m.tone])) out.push('marker must have finite x, y and a known tone');
    for (const l of p.hlines || []) if (!finite(l.y)) out.push('hline needs a finite y');
    for (const l of p.vlines || []) if (!finite(l.x)) out.push('vline needs a finite x');
  }
  return out;
}

/** Run compute() across the whole control range. Returns the problems found (empty when sound). */
export function sweepLab(lab) {
  const out = [];
  for (const k of ['kicker', 'title', 'intro']) if (typeof lab[k] !== 'string' || !lab[k].trim()) out.push('lab.' + k + ' missing');
  if (!(lab.knobs || []).length && !(lab.choices || []).length) out.push('a lab needs at least one knob or choice');
  for (const k of lab.knobs || []) {
    const [key, label, min, max, step, value, unit] = k;
    if (k.length !== 7 || typeof key !== 'string' || typeof label !== 'string' || typeof unit !== 'string' || ![min, max, step, value].every(Number.isFinite)) out.push('knob must be [key, label, min, max, step, value, unit]: ' + JSON.stringify(k));
    else if (!(max > min) || !(step > 0) || value < min || value > max) out.push('knob range: ' + key);
  }
  for (const c of lab.choices || []) if (c.length !== 3 || !Array.isArray(c[2]) || c[2].length < 2 || !c[2].every((i) => Array.isArray(i) && i.length === 2 && i.every((s) => typeof s === 'string'))) out.push('choice must be [key, label, [[value, text], ...]]: ' + JSON.stringify(c));
  if (typeof lab.compute !== 'function' || out.length) return out.concat(typeof lab.compute === 'function' ? [] : ['lab.compute missing']);
  let labels = null, hasPlot = null;
  for (const v of sweepInputs(lab)) {
    let r;
    try { r = lab.compute({ ...v }); } catch (err) { out.push('compute() threw at ' + JSON.stringify(v) + ': ' + err.message); continue; }
    for (const p of resultProblems(r)) out.push(p + ' at ' + JSON.stringify(v));
    if (!r || !Array.isArray(r.readouts)) continue;
    const now = r.readouts.map((p) => p[0]).join('|');
    if (labels === null) { labels = now; hasPlot = !!r.plot; }
    else if (labels !== now) out.push('readout labels change with the inputs: ' + now + ' vs ' + labels);
    else if (hasPlot !== !!r.plot) out.push('plot appears and disappears with the inputs');
  }
  return [...new Set(out)];
}

const clampTo = ([a, b]) => (n) => Math.min(b, Math.max(a, n));
const tick = (n) => {
  const a = Math.abs(n);
  const s = a === 0 ? '0' : a >= 100 ? n.toFixed(0) : a >= 10 ? n.toFixed(1) : a >= 1 ? n.toFixed(2) : n.toPrecision(2);
  return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('-', '−');
};

export function plotSvg(p, { W, H } = WIDE) {
  const perRow = Math.max(1, Math.floor((W - PAD.l - PAD.r - 8) / 150)), rows = Math.ceil(p.series.length / perRow);
  const x = linear(p.x, [PAD.l, W - PAD.r]), y = linear(p.y, [H - PAD.b, PAD.t]);
  const cx = clampTo(p.x), cy = clampTo(p.y);
  const text = (px, py, s, extra = '') => `<text x="${px.toFixed(1)}" y="${py.toFixed(1)}" font-size="12" fill="#52615a" ${extra}>${esc(s)}</text>`;
  // A label next to a line or a dot goes to its right, or to its left when the right edge is too close to hold it.
  const beside = (px, py, s, gap) => (px > W - PAD.r - 12 * String(s).length - gap ? text(px - gap, py, s, 'text-anchor="end"') : text(px + gap, py, s));
  const path = (points) => points.map(([px, py], i) => `${i ? 'L' : 'M'}${x(cx(px)).toFixed(1)} ${y(cy(py)).toFixed(1)}`).join('');
  const series = p.series.map((s) => `<path d="${path(s.points)}" fill="none" stroke="${TONES[s.tone || 'main']}" stroke-width="2.4"${s.dashed ? ' stroke-dasharray="6 5"' : ''}/>`).join('');
  const legend = p.series.map((s, i) => `<g transform="translate(${PAD.l + 8 + (i % perRow) * 150} ${PAD.t + 4 + Math.floor(i / perRow) * 16})"><path d="M0 4H22" stroke="${TONES[s.tone || 'main']}" stroke-width="2.4"${s.dashed ? ' stroke-dasharray="6 5"' : ''}/>${text(27, 8, s.label)}</g>`).join('');
  const hlines = (p.hlines || []).map((l) => `<path d="M${PAD.l} ${y(cy(l.y)).toFixed(1)}H${W - PAD.r}" stroke="#b5483a" stroke-dasharray="3 4"/>${l.label ? text(W - PAD.r - 4, y(cy(l.y)) - 4, l.label, 'text-anchor="end"') : ''}`).join('');
  const vlines = (p.vlines || []).map((l) => `<path d="M${x(cx(l.x)).toFixed(1)} ${PAD.t}V${H - PAD.b}" stroke="#4a6fa5" stroke-dasharray="3 4"/>${l.label ? beside(x(cx(l.x)), PAD.t + 10 + rows * 16, l.label, 4) : ''}`).join('');
  const markers = (p.markers || []).map((m) => `<circle cx="${x(cx(m.x)).toFixed(1)}" cy="${y(cy(m.y)).toFixed(1)}" r="5.5" fill="${TONES[m.tone || 'alt']}"/>${m.label ? beside(x(cx(m.x)), y(cy(m.y)) - 8, m.label, 8) : ''}`).join('');
  const zero = p.y[0] < 0 && p.y[1] > 0 ? `<path d="M${PAD.l} ${y(0).toFixed(1)}H${W - PAD.r}" stroke="#d5dfd2"/>` : '';
  return `<title>${esc(p.yLabel)}對${esc(p.xLabel)}</title><desc>${esc(p.series.map((s) => s.label).join('、'))}</desc>
<path d="M${PAD.l} ${PAD.t}V${H - PAD.b}H${W - PAD.r}" fill="none" stroke="#9db0a5"/>${zero}${hlines}${vlines}${series}${markers}${legend}
${text(PAD.l - 6, PAD.t + 10, tick(p.y[1]), 'text-anchor="end"')}${text(PAD.l - 6, H - PAD.b, tick(p.y[0]), 'text-anchor="end"')}
${text(PAD.l, H - PAD.b + 16, tick(p.x[0]))}${text(W - PAD.r, H - PAD.b + 16, tick(p.x[1]), 'text-anchor="end"')}
${text((PAD.l + W - PAD.r) / 2, H - 6, p.xLabel, 'text-anchor="middle"')}${text(14, (PAD.t + H - PAD.b) / 2, p.yLabel, `text-anchor="middle" transform="rotate(-90 14 ${(PAD.t + H - PAD.b) / 2})"`)}`;
}

export function renderParamLab(host, id, lab) {
  const state = {};
  for (const [key, , items] of lab.choices || []) state[key] = items[0][0];
  const first = lab.compute(defaults(lab));
  const choices = (lab.choices || []).map(([key, label, items]) =>
    `<div class="viz-controls" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span>${items.map(([value, text]) => `<button type="button" data-choice="${esc(key)}" data-value="${esc(value)}" aria-pressed="${value === state[key]}">${esc(text)}</button>`).join('')}</div>`).join('');
  host.innerHTML = frame(esc(id), esc(lab.kicker), esc(lab.title), esc(lab.intro),
    `${(lab.knobs || []).length ? `<div class="viz-controls">${lab.knobs.map(([key, label, min, max, step, value, unit]) => slider(esc(key), esc(label), min, max, step, value, esc(unit))).join('')}</div>` : ''}${choices}
${first.plot ? `<svg viewBox="0 0 ${WIDE.W} ${WIDE.H}" role="img"></svg>` : ''}
${readout(first.readouts.map(([label], i) => ['r' + i, esc(label)]))}<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host), svg = host.querySelector('svg');
  let last = {}, size = WIDE;
  const draw = (values = last) => {
    last = values;
    const r = lab.compute({ ...values, ...state });
    r.readouts.forEach(([, text], i) => set('r' + i, text));
    setStatus(host, r.status[0], r.status[1]);
    if (svg && r.plot) {
      size = plotSize(svg.clientWidth);
      svg.setAttribute('viewBox', `0 0 ${size.W} ${size.H}`);
      svg.innerHTML = plotSvg(r.plot, size);
    }
  };
  host.addEventListener('click', (event) => {
    const button = event.target.closest('[data-choice]');
    if (!button) return;
    state[button.dataset.choice] = button.dataset.value;
    for (const b of host.querySelectorAll(`[data-choice="${button.dataset.choice}"]`)) b.setAttribute('aria-pressed', String(b === button));
    draw();
  });
  if ((lab.knobs || []).length) bindSliders(host, draw); else draw({});
  // Turning the phone or resizing the window can cross the narrow/wide line; redraw only then.
  if (svg && typeof ResizeObserver === 'function') new ResizeObserver(() => { if (plotSize(svg.clientWidth) !== size) draw(); }).observe(svg);
}

// 韌體實作章的互動圖解。markup 沿用 .dg-measure 的 viz 樣式；數值全部由 model.js 計算。
import { fmt, linear } from '../measure/viz-util.js';
import {
  HEADER, COMMANDS, buildPacket, parsePacket, flipBit, bufferBudget, initialCore, coreEvent,
  memoryTest, physicalCell, acquisition, shutdown, hrEdge, stepsPerTick, boundaryJump,
  linkFrame, samplePoint, tapWindow, ringSchedule, RING_MAX_WORDS, flashWrite,
  spiExchange, SPI_FRAME_US, dmaChain, dmaOrder,
  sliceLoop, applyMoment, APPLY_PERIOD_US, APPLY_SEND_US,
} from './model.js';

const hex = (w) => w.toString(16).toUpperCase().padStart(4, '0');
export const slider = (key, label, min, max, step, value, unit) =>
  `<label style="flex-direction:column;align-items:stretch;flex:1 1 180px">${label} <output data-out="${key}" style="font-family:var(--mono);color:var(--ink)">${value} ${unit}</output><input type="range" data-in="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}（${unit}）"></label>`;
export const frame = (id, kicker, title, intro, body) =>
  `<section class="viz" data-viz="${id}"><div class="viz-head"><div><div class="viz-kicker">${kicker}</div><h3>${title}</h3></div></div><p>${intro}</p>${body}</section>`;
export const readout = (items) => `<div class="viz-readout">${items.map(([key, label]) => `<div><small>${label}</small><strong data-val="${key}">—</strong></div>`).join('')}</div>`;

export function bindSliders(root, update) {
  const inputs = [...root.querySelectorAll('[data-in]')];
  const run = () => {
    const values = {};
    for (const el of inputs) {
      values[el.dataset.in] = Number(el.value);
      root.querySelector(`[data-out="${el.dataset.in}"]`).textContent = `${el.value} ${el.dataset.unit}`;
    }
    update(values);
  };
  inputs.forEach((el) => el.addEventListener('input', run));
  run();
}
export const setter = (root) => (key, text) => { root.querySelector(`[data-val="${key}"]`).textContent = text; };
export function setStatus(root, cls, text) {
  const el = root.querySelector('[data-status]');
  el.className = `viz-status ${cls}`;
  el.textContent = text;
}

export function packetLab(host) {
  const names = ['標頭', '命令', '長度', '內容', 'CRC'];
  const cases = [
    ['good', '正常封包', () => buildPacket(0x0101, [300])],
    ['noise', '內容被雜訊改一個位元', () => flipBit(buildPacket(0x0101, [300]), 3, 4)],
    ['length', '長度欄位壞掉', () => flipBit(buildPacket(0x0101, [300]), 2, 12)],
    ['command', '命令不支援', () => buildPacket(0x0999, [300])],
    ['range', '設定值太大，CRC 正確', () => buildPacket(0x0101, [900])],
    ['shift', '少收第一個字', () => buildPacket(0x0101, [300]).slice(1)],
  ];
  const gates = [['header', '標頭'], ['length', '長度'], ['crc', 'CRC'], ['command', '命令'], ['range', '範圍']];
  host.innerHTML = frame('packet', 'LAB · 封包檢查', '弄壞一個地方，看它停在哪一關',
    `教學封包每字 16 位元，標頭固定是 ${hex(HEADER)}，命令 ${Object.entries(COMMANDS).map(([k, v]) => `${hex(Number(k))} 是${v}`).join('、')}，設定值上限 600。數字以十六進位顯示。`,
    `<div class="viz-controls" role="group" aria-label="封包情境">${cases.map(([id, label]) => `<button type="button" data-case="${id}" aria-pressed="false">${label}</button>`).join('')}</div>
<div class="viz-readout" data-words></div><div class="viz-controls" data-gates aria-label="檢查關卡"></div><div role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const show = (id) => {
    const words = cases.find((c) => c[0] === id)[2]();
    const r = parsePacket(words);
    host.querySelectorAll('[data-case]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.case === id)));
    host.querySelector('[data-words]').innerHTML = words.map((w, i) => `<div><small>${id === 'shift' ? `收到第 ${i + 1} 字` : names[i]}</small><strong>${hex(w)}</strong></div>`).join('');
    const stopAt = r.ok ? gates.length : gates.findIndex((g) => g[0] === r.stage);
    host.querySelector('[data-gates]').innerHTML = gates.map(([, label], i) => `<span class="viz-status ${i < stopAt ? 'ok' : i === stopAt ? 'bad' : 'idle'}">${i < stopAt ? '✓' : i === stopAt ? '✕' : '·'} ${label}</span>`).join('');
    setStatus(host, r.ok ? 'ok' : 'bad', r.ok ? '五關都通過，才可以採用這個設定。' : r.reason);
  };
  host.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => show(b.dataset.case)));
  show('good');
}

export function bufferLab(host) {
  host.innerHTML = frame('buffer', 'LAB · 雙緩衝期限', '處理得完，還是被下一塊追上？',
    '資料不停進來，每字 16 位元。DMA 寫滿一塊就交換，CPU 要在下一次交換之前處理完。',
    `<div class="viz-controls">${slider('clockMHz', '通訊時脈', 1, 20, 1, 8, 'MHz')}${slider('half', '每塊字數', 8, 256, 8, 64, '字')}${slider('worstUs', 'CPU 最慢處理時間', 10, 400, 10, 60, 'µs')}</div>
<svg viewBox="0 0 560 150" role="img" aria-label="DMA 寫入與 CPU 處理的時間軸"></svg>
${readout([['word', '每字時間'], ['react', '8 字 FIFO 半滿後的反應時間'], ['swap', '每塊的期限'], ['margin', '剩餘時間']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host);
  bindSliders(host, (v) => {
    const b = bufferBudget({ ...v, fifo: 8, threshold: 4 });
    set('word', `${fmt(b.wordUs, 2)} µs`);
    set('react', `${fmt(b.reactUs, 1)} µs`);
    set('swap', `${fmt(b.swapUs, 1)} µs`);
    set('margin', `${fmt(b.marginUs, 1)} µs`);
    setStatus(host, b.ok ? 'ok' : 'bad', b.ok ? '最慢的一次也來得及。' : '來不及：DMA 會開始覆寫還沒處理完的那一塊。');
    // 時間軸固定畫四塊；CPU 列只畫第一塊的處理時間，超出下一次交換的部分標成紅色。
    const x = linear([0, 4], [70, 550]);
    const n = v.worstUs / b.swapUs;
    const block = [0, 1, 2, 3].map((k) => `<rect x="${x(k) + 1}" y="30" width="${x(1) - x(0) - 2}" height="30" rx="3" fill="${k % 2 ? '#f6e4da' : '#dce9f5'}"/><text x="${(x(k) + x(k + 1)) / 2}" y="50" text-anchor="middle" font-size="13">${k % 2 ? '寫 B' : '寫 A'}</text>`).join('');
    const okEnd = x(1 + Math.min(n, 1)), badEnd = x(Math.min(1 + n, 4));
    host.querySelector('svg').innerHTML = `<text x="4" y="50" font-size="13">DMA</text><text x="4" y="95" font-size="13">CPU</text>${block}
<rect x="${x(1)}" y="75" width="${Math.max(2, okEnd - x(1))}" height="30" rx="3" fill="#cfe5d3"/>${n > 1 ? `<rect x="${x(2)}" y="75" width="${badEnd - x(2)}" height="30" fill="#efb8b1"/>` : ''}
<text x="${x(1) + 6}" y="95" font-size="13">處理 A</text><line x1="${x(2)}" y1="20" x2="${x(2)}" y2="118" stroke="#b3261e" stroke-dasharray="4 3"/><text x="${x(2)}" y="136" text-anchor="middle" font-size="13">期限：A 又要被寫入</text>${1 + n > 4 ? `<text x="546" y="95" text-anchor="end" font-size="13">還沒完 →</text>` : ''}`;
  });
}

export function coreLab(host) {
  const events = [['A', '送 A'], ['B', '送 B'], ['C', '送 C'], ['bad', '送不支援的命令'], ['finish', '切換完成'], ['silence', '停止送命令'], ['reset', '重新開機']];
  host.innerHTML = frame('cores', 'LAB · 要求與已套用', '試著讓畫面說的和實際輸出不一樣',
    '建議順序：送 A、切換完成、送 B、不等完成就送 C、切換完成。最後應該是 C。',
    `<div class="viz-controls" role="group" aria-label="事件">${events.map(([id, label]) => `<button type="button" data-event="${id}">${label}</button>`).join('')}</div>
${readout([['requested', '要求（解析核心寫）'], ['pending', '待切換（輸出核心寫）'], ['applied', '已套用（輸出核心寫）'], ['rejected', '拒絕次數']])}
<p class="viz-note" data-note role="status" aria-live="polite"></p>`);
  const set = setter(host);
  let s = initialCore();
  const show = () => {
    set('requested', s.requested); set('pending', s.pending ?? '無'); set('applied', s.applied); set('rejected', String(s.rejected));
    host.querySelector('[data-note]').textContent = s.note;
  };
  host.querySelectorAll('[data-event]').forEach((b) => b.addEventListener('click', () => { s = b.dataset.event === 'reset' ? initialCore() : coreEvent(s, b.dataset.event); show(); }));
  show();
}

export function memoryLab(host) {
  const REAL = 3, ROWS = 2;
  host.innerHTML = frame('memory', 'LAB · 位址摺疊', '同一格，為什麼有兩個位址？',
    '縮小版記憶體：晶片實際每列 8 格（行 3 位元）、共 4 列。改變控制器設定的行位元數，再選一個要寫入的位址。',
    `<div class="viz-controls" role="group" aria-label="控制器設定的行位元數">${[2, 3, 4].map((n) => `<button type="button" data-col="${n}">行 ${n} 位元${n === REAL ? '（正確）' : ''}</button>`).join('')}</div>
<div class="viz-controls">${slider('address', '寫入的位址', 0, 63, 1, 1, '')}</div>
<svg viewBox="0 0 560 190" role="img" aria-label="記憶體格子與對應的位址"></svg>
${readout([['now', '寫完立刻讀的錯誤'], ['sweep', '整片寫完再讀的錯誤'], ['cells', '用得到的格數'], ['first', '第一個錯誤']])}
<p class="viz-note" data-note role="status" aria-live="polite"></p>`);
  const set = setter(host), input = host.querySelector('[data-in="address"]');
  let col = 4;
  const show = () => {
    const t = memoryTest(col, REAL, ROWS);
    input.max = String(t.count - 1);
    const address = Math.min(Number(input.value), t.count - 1);
    host.querySelector('[data-out="address"]').textContent = String(address);
    host.querySelectorAll('[data-col]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.col) === col)));
    const owners = Array.from({ length: 32 }, () => []);
    for (let a = 0; a < t.count; a++) owners[physicalCell(a, col, REAL, ROWS)].push(a);
    const hit = physicalCell(address, col, REAL, ROWS);
    host.querySelector('svg').innerHTML = owners.map((list, cell) => {
      const cx = 8 + (cell % 8) * 68, cy = 6 + Math.floor(cell / 8) * 45;
      const fill = cell === hit ? '#146b5d' : list.length > 1 ? '#fbe9e7' : list.length ? '#eef5ec' : '#ececec';
      return `<rect x="${cx}" y="${cy}" width="64" height="39" rx="4" fill="${fill}" stroke="#c9d7bd"/><text x="${cx + 32}" y="${cy + 24}" text-anchor="middle" font-size="13" style="fill:${cell === hit ? '#fff' : '#4a5f4e'}">${list.join('、') || '用不到'}</text>`;
    }).join('');
    set('now', `${t.immediate} 個`); set('sweep', `${t.sweep} 個`); set('cells', `${t.cells} / 32`);
    set('first', t.first ? `位址 ${t.first.address}` : '沒有');
    const twins = owners[hit].filter((a) => a !== address);
    host.querySelector('[data-note]').textContent = twins.length
      ? `位址 ${address} 和位址 ${twins.join('、')} 指到同一格：寫其中一個，另一個也跟著變。立刻讀回完全正常，要整片寫完再讀才會發現。`
      : col < REAL ? '設得太小不會互相覆蓋，但每列有一半的格子永遠用不到，容量少一半。' : '每個位址各有自己的一格，兩種測試都通過。';
  };
  host.querySelectorAll('[data-col]').forEach((b) => b.addEventListener('click', () => { col = Number(b.dataset.col); show(); }));
  input.addEventListener('input', show);
  show();
}

export function acquisitionLab(host) {
  host.innerHTML = frame('acq', 'LAB · 取樣窗', '把取樣窗拉長，看溫度何時不再變',
    '教學虛構感測器：真正的溫度是 40 °C，充飽時讀到 1700 格；取樣電容 10 pF，從 0 開始充電。',
    `<div class="viz-controls">${slider('rKohm', '訊號源內阻', 1, 20, 1, 10, 'kΩ')}${slider('windowNs', '取樣窗', 20, 2000, 20, 140, 'ns')}</div>
<svg viewBox="0 0 560 220" role="img" aria-label="取樣電容充電曲線與取樣窗結束的時間"></svg>
${readout([['count', 'ADC 讀值'], ['temp', '換算溫度'], ['err', '還沒充到的比例'], ['need', '12 位元至少需要']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host);
  bindSliders(host, (v) => {
    const r = acquisition(v);
    set('count', fmt(r.count, 0)); set('temp', `${fmt(r.tempC, 1)} °C`); set('err', `${fmt(r.residual * 100, 2)} %`); set('need', `${fmt(r.neededNs, 0)} ns`);
    setStatus(host, r.ok ? 'ok' : 'bad', r.ok ? '已充到半格以內，再加長也不會變。' : '還沒充飽：程式沒有錯，讀值卻是錯的。');
    const x = linear([0, 2000], [50, 545]), y = linear([0, 1], [170, 25]);
    const path = Array.from({ length: 101 }, (_, k) => `${k ? 'L' : 'M'}${x(k * 20).toFixed(1)},${y(1 - Math.exp(-(k * 20) / r.tauNs)).toFixed(1)}`).join('');
    const px = x(v.windowNs), py = y(1 - r.residual);
    host.querySelector('svg').innerHTML = `<g class="axis"><line x1="50" y1="170" x2="545" y2="170"/><line x1="50" y1="20" x2="50" y2="170"/></g>
<line class="gridline" x1="50" y1="25" x2="545" y2="25"/><text x="44" y="30" text-anchor="end" font-size="13">充飽</text><text x="44" y="174" text-anchor="end" font-size="13">0</text>
<path d="${path}" fill="none" stroke="#2a6fb0" stroke-width="2.5"/><line x1="${px}" y1="20" x2="${px}" y2="170" stroke="#c4612d" stroke-dasharray="4 3"/><circle cx="${px}" cy="${py}" r="5" fill="#c4612d"/>
<text x="${px > 420 ? px - 8 : px + 8}" y="160" text-anchor="${px > 420 ? 'end' : 'start'}" font-size="13">開始轉換</text>${[500, 1000, 1500, 2000].map((t) => `<text x="${x(t)}" y="190" text-anchor="${t === 2000 ? 'end' : 'middle'}" font-size="13">${t}</text>`).join('')}<text x="298" y="214" text-anchor="middle" font-size="13">取樣窗（ns）</text>`;
  });
}

export function shutdownLab(host) {
  host.innerHTML = frame('shutdown', 'LAB · 兩種關機', '同樣要關機，第一個動作不同',
    '時間 0 收到關機。圖中是輸出命令的幅度；實際電壓還要看電容放電，要以量測為準。',
    `<div class="viz-controls" role="group" aria-label="關機方式"><button type="button" data-kind="normal">正常關機</button><button type="button" data-kind="fault">保護關機</button></div>
<div class="viz-controls">${slider('amplitude', '原本幅度', 20, 160, 10, 120, 'V')}${slider('rate', '下降速率', 1, 10, 1, 2, 'V/ms')}${slider('delay', '關閉延遲', 0, 30, 5, 10, 'ms')}</div>
<svg viewBox="0 0 560 200" role="img" aria-label="關機過程的命令幅度與開關狀態"></svg>
${readout([['zero', '命令到 0'], ['off', '開關元件關閉'], ['report', '回報']])}`);
  const set = setter(host);
  let kind = 'normal', last = null;
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
    const ramp = kind === 'normal' ? v.amplitude / v.rate : 0, off = kind === 'normal' ? ramp + v.delay : 0;
    set('zero', kind === 'normal' ? `${fmt(ramp, 1)} ms` : '下一個控制週期');
    set('off', kind === 'normal' ? `${fmt(off, 1)} ms` : '立即（硬體）');
    set('report', kind === 'normal' ? '關完才回報關閉' : '立即回報故障原因');
    const span = Math.max(40, v.amplitude / v.rate + v.delay) * 1.15, start = -span * 0.12;
    const x = linear([start, span], [50, 545]), y = linear([0, 160], [120, 15]);
    const p = [[start, v.amplitude], [0, v.amplitude], [0, shutdown(kind, 0, v).command], ...(kind === 'normal' ? [[ramp, 0]] : []), [span, 0]];
    const line = p.map(([t, a], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(a).toFixed(1)}`).join('');
    host.querySelector('svg').innerHTML = `<g class="axis"><line x1="50" y1="120" x2="545" y2="120"/></g><text x="4" y="24" font-size="13">命令</text><path d="${line}" fill="none" stroke="#2a6fb0" stroke-width="2.5"/>
<text x="4" y="158" font-size="13">開關</text><path d="M50,140 H${x(off).toFixed(1)} V164 H545" fill="none" stroke="#c4612d" stroke-width="2.5"/>
<line x1="${x(0)}" y1="10" x2="${x(0)}" y2="172" stroke="#9aa89c" stroke-dasharray="4 3"/><text x="${x(0)}" y="190" text-anchor="middle" font-size="13">收到關機</text><text x="545" y="190" text-anchor="end" font-size="13">${fmt(span, 0)} ms</text>`;
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => { kind = b.dataset.kind; draw(last); }));
}

export function hrpwmLab(host) {
  host.innerHTML = frame('hrpwm', 'LAB · 微調步', '同一個命令，邊緣真的走到那裡嗎？',
    '教學電源：輸入 48 V、開關週期 2000 ns、計數器每格 8 ns。程式原本量到每步 160 ps，也就是每格 50 步。',
    `<div class="viz-controls" role="group" aria-label="每格步數的來源"><button type="button" data-cal="old">沿用原本的 50 步</button><button type="button" data-cal="new">依現況重新估計</button></div>
<div class="viz-controls">${slider('target', '想要的脈寬', 744, 768, 0.5, 750, 'ns')}${slider('stepPs', '實際每步長度', 120, 300, 10, 160, 'ps')}</div>
<svg viewBox="0 0 560 230" role="img" aria-label="想要的脈寬與實際脈寬的關係"></svg>
${readout([['steps', '計數格＋微調步'], ['edge', '實際脈寬'], ['coarse', '只用整格的電壓誤差'], ['fine', '加上微調的電壓誤差']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host);
  let cal = 'old', last = null;
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-cal]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cal === cal)));
    const opt = { stepPs: v.stepPs, assumedSteps: cal === 'new' ? stepsPerTick(v.stepPs) : 50 };
    const e = hrEdge(v.target, opt), mv = (ns) => `${fmt(ns / 2000 * 48000, 1)} mV`;
    set('steps', `${e.ticks} 格＋${e.steps} 步`); set('edge', `${fmt(e.edgeNs, 2)} ns`);
    set('coarse', mv(e.coarseNs - v.target)); set('fine', mv(e.edgeNs - v.target));
    const jump = boundaryJump(v.stepPs, opt.assumedSteps);
    setStatus(host, Math.abs(jump) < 0.5 ? 'ok' : 'bad', Math.abs(jump) < 0.5 ? '每格步數正確，跨過整格時平順。'
      : jump < 0 ? `跨過整格時，命令變大，脈寬反而縮短 ${fmt(-jump, 1)} ns。` : `跨過整格時，脈寬一次跳 ${fmt(jump, 1)} ns。`);
    const x = linear([744, 768], [60, 545]), y = linear([744, 772], [185, 15]);
    const pts = Array.from({ length: 481 }, (_, k) => 744 + k * 0.05).map((t, k) => `${k ? 'L' : 'M'}${x(t).toFixed(1)},${y(hrEdge(t, opt).edgeNs).toFixed(1)}`).join('');
    host.querySelector('svg').innerHTML = `<g class="axis"><line x1="60" y1="185" x2="545" y2="185"/><line x1="60" y1="10" x2="60" y2="185"/></g>
${[752, 760, 768].map((t) => `<line class="gridline" x1="${x(t)}" y1="10" x2="${x(t)}" y2="185"/>`).join('')}
${[744, 752, 760].map((t) => `<line x1="${x(t)}" y1="${y(t)}" x2="${x(t + 8)}" y2="${y(t)}" stroke="#9aa89c" stroke-width="2" stroke-dasharray="5 3"/>`).join('')}
<path d="${pts}" fill="none" stroke="#2a6fb0" stroke-width="2.5"/><circle cx="${x(v.target)}" cy="${y(e.edgeNs)}" r="5" fill="#c4612d"/>
<text x="66" y="24" font-size="13">實際脈寬</text><text x="540" y="${y(760) + 20}" text-anchor="end" font-size="13">虛線：只用整格</text>
${[744, 752, 760, 768].map((t) => `<text x="${x(t)}" y="204" text-anchor="${t === 768 ? 'end' : 'middle'}" font-size="13">${t}</text>`).join('')}<text x="300" y="225" text-anchor="middle" font-size="13">想要的脈寬（ns）</text>`;
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-cal]').forEach((b) => b.addEventListener('click', () => { cal = b.dataset.cal; draw(last); }));
}

export function linkLab(host) {
  host.innerHTML = frame('link', 'LAB · 時間差與框架', '把取樣點移回資料中間',
    '教學線路：時脈 40 MHz，每個邊緣送一位元，所以一位元 12.5 ns。取樣點離資料變換處不到 2.5 ns 就可能讀錯。延遲每格 0.5 ns；正的延後時脈，負的延後資料。',
    `<div class="viz-controls">${slider('skew', '資料比時脈晚到', -8, 8, 0.5, 5, 'ns')}${slider('tap', '延遲設定', -31, 31, 1, 0, '格')}</div>
<svg viewBox="0 0 560 170" role="img" aria-label="一個位元內的取樣點，以及可用的延遲設定範圍"></svg>
<div class="viz-controls"><button type="button" data-train>自動掃描並取中間</button></div>
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>
<div class="viz-controls">${slider('words', '每框架字數', 1, 16, 1, 12, '字')}${slider('lanes', '資料線數', 1, 2, 1, 2, '條')}</div>
${readout([['edges', '時脈邊緣數'], ['time', '框架時間'], ['rate', '實際資料速率']])}`);
  const set = setter(host), tapInput = host.querySelector('[data-in="tap"]');
  let window = null;
  bindSliders(host, (v) => {
    const s = samplePoint(v.skew, v.tap);
    window = tapWindow(v.skew);
    setStatus(host, s.ok ? 'ok' : 'bad', `可用範圍 ${window.first} 到 ${window.last} 格，中間是 ${window.center}。${s.ok ? '目前讀得到。' : '目前取樣點太靠近資料變換處，會出現 CRC 錯誤。'}`);
    const f = linkFrame(v);
    set('edges', String(f.edges)); set('time', `${fmt(f.us, 2)} µs`); set('rate', `${fmt(f.payloadMbps, 0)} Mbps`);
    const x = linear([-12.5, 25], [20, 540]), t = linear([-31, 31], [90, 540]);
    host.querySelector('svg').innerHTML = `${[-1, 0, 1].map((k) => `<rect x="${x(k * 12.5)}" y="25" width="${x(12.5) - x(0)}" height="40" fill="#fbe9e7" stroke="#c9d7bd"/><rect x="${x(k * 12.5 + 2.5)}" y="25" width="${x(10) - x(2.5)}" height="40" fill="${k ? '#eef5ec' : '#cfe5d3'}"/><text x="${x(k * 12.5 + 6.25)}" y="17" text-anchor="middle" font-size="13">${['前一位元', '要讀的位元', '後一位元'][k + 1]}</text>`).join('')}
<line x1="${x(s.ns)}" y1="20" x2="${x(s.ns)}" y2="78" stroke="#b3261e" stroke-width="3"/><text x="${Math.min(500, Math.max(50, x(s.ns)))}" y="96" text-anchor="middle" font-size="13">取樣點</text>
<text x="4" y="133" font-size="13">延遲設定</text><rect x="90" y="120" width="450" height="16" rx="3" fill="#fbe9e7"/><rect x="${t(window.first)}" y="120" width="${t(window.last) - t(window.first)}" height="16" fill="#8fc09a"/><line x1="${t(v.tap)}" y1="114" x2="${t(v.tap)}" y2="142" stroke="#b3261e" stroke-width="3"/>
${[-31, 0, 31].map((k) => `<text x="${t(k)}" y="160" text-anchor="${k > 0 ? 'end' : k ? 'start' : 'middle'}" font-size="13">${k}</text>`).join('')}`;
  });
  host.querySelector('[data-train]').addEventListener('click', () => { tapInput.value = String(window.center); tapInput.dispatchEvent(new Event('input')); });
}

export function ringLab(host) {
  host.innerHTML = frame('ring', 'LAB · 一圈接力', '最後一台收到之前，誰都不要先更新',
    '教學系統：控制週期 25 µs，主機在 2 µs 開始送，每站處理 0.4 µs。框架有主機 5 個字，加每台從機 2 個字，最多 16 字。',
    `<div class="viz-controls">${slider('nodes', '從機台數', 1, 6, 1, 3, '台')}${slider('updateUs', '共同更新時刻', 3, 25, 0.5, 12, 'µs')}</div>
<svg viewBox="0 0 560 262" role="img" aria-label="各台收到資料的時間與共同更新時刻"></svg>
${readout([['words', '框架字數'], ['frame', '框架時間'], ['last', '最後收到的時間'], ['spread', '若收到就更新，從機先後差']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host);
  bindSliders(host, (v) => {
    const r = ringSchedule(v), last = r.arrivals.at(-1), late = r.late.filter(Boolean).length;
    set('words', `${r.words} / ${RING_MAX_WORDS}`); set('frame', r.fits ? `${fmt(r.frameUs, 2)} µs` : '—');
    set('last', r.fits ? `${fmt(last, 1)} µs` : '—'); set('spread', r.fits ? `${fmt(r.arrivals[v.nodes - 1] - r.arrivals[0], 1)} µs` : '—');
    setStatus(host, r.fits && !late ? 'ok' : 'bad', !r.fits ? '一個框架放不下。要減少欄位、分兩個框架，或輪流回報。'
      : late ? `有 ${late} 台在更新時刻還沒收到，會拿舊資料和別台的新資料一起輸出。` : `全部都收到了，還留 ${fmt(v.updateUs - last, 1)} µs 餘裕。`);
    const x = linear([0, 25], [90, 545]);
    host.querySelector('svg').innerHTML = `${r.fits ? r.arrivals.map((t, k) => {
      const y = 12 + k * 30;
      return `<text x="4" y="${y + 16}" font-size="13">${k < v.nodes ? `從機 ${k + 1}` : '回主機'}</text><rect x="${x(t - r.frameUs)}" y="${y}" width="${x(r.frameUs) - x(0)}" height="22" rx="3" fill="${r.late[k] ? '#efb8b1' : '#cfe5d3'}"/><text x="${x(t) + 6}" y="${y + 16}" font-size="13">${fmt(t, 1)}</text>`;
    }).join('') : `<text x="320" y="110" text-anchor="middle" font-size="13">${r.words} 字，超過 ${RING_MAX_WORDS} 字</text>`}
<g class="axis"><line x1="90" y1="222" x2="545" y2="222"/></g>${[0, 5, 10, 15, 20, 25].map((t) => `<text x="${x(t)}" y="240" text-anchor="${t === 25 ? 'end' : 'middle'}" font-size="13">${t}</text>`).join('')}<text x="318" y="258" text-anchor="middle" font-size="13">週期內的時間（µs）</text>
<line x1="${x(v.updateUs)}" y1="4" x2="${x(v.updateUs)}" y2="222" stroke="#b3261e" stroke-width="2" stroke-dasharray="4 3"/>`;
  });
}

export function flashLab(host) {
  const PAGE = 8;
  host.innerHTML = frame('flash', 'LAB · 抹除與換頁', '寫進去，再讀出來，一樣嗎？',
    '縮小版快閃記憶體：每頁 8 格、共 4 頁，數字以十六進位顯示。寫入的資料從 A1 開始依序增加。',
    `<div class="viz-controls" role="group" aria-label="寫入前的內容"><button type="button" data-erased="1">先抹除（全部 FF）</button><button type="button" data-erased="0">不抹除（留著舊資料 5A）</button></div>
<div class="viz-controls" role="group" aria-label="寫入方式"><button type="button" data-split="0">一口氣寫完</button><button type="button" data-split="1">依頁切開</button></div>
<div class="viz-controls">${slider('address', '起始位址', 0, 16, 1, 5, '')}${slider('length', '寫入長度', 1, 16, 1, 8, '格')}</div>
<svg viewBox="0 0 560 190" role="img" aria-label="寫入後每一格的內容"></svg>
${readout([['programs', '寫入指令次數'], ['wrong', '沒寫對的格數'], ['damaged', '範圍外被改到的格數']])}
<p class="viz-note" data-note role="status" aria-live="polite"></p>`);
  const set = setter(host), hex2 = (b) => b.toString(16).toUpperCase().padStart(2, '0');
  let erased = true, split = false, last = null;
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-erased]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.erased === '1') === erased)));
    host.querySelectorAll('[data-split]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.split === '1') === split)));
    const before = Array(32).fill(erased ? 0xff : 0x5a);
    const data = Array.from({ length: v.length }, (_, i) => 0xa1 + i);
    const r = flashWrite(before, v.address, data, { page: PAGE, split });
    let wrong = 0, damaged = 0;
    host.querySelector('svg').innerHTML = r.memory.map((value, cell) => {
      const i = cell - v.address, wanted = i >= 0 && i < v.length;
      const bad = wanted ? value !== data[i] : value !== before[cell];
      if (bad) wanted ? wrong++ : damaged++;
      const cx = 8 + (cell % PAGE) * 68, cy = 6 + Math.floor(cell / PAGE) * 45;
      return `<rect x="${cx}" y="${cy}" width="64" height="39" rx="4" fill="${bad ? '#efb8b1' : wanted ? '#cfe5d3' : '#f1f1ec'}" stroke="${wanted ? '#146b5d' : '#c9d7bd'}"/><text x="${cx + 32}" y="${cy + 25}" text-anchor="middle" font-size="14">${hex2(value)}</text>`;
    }).join('');
    set('programs', String(r.programs)); set('wrong', String(wrong)); set('damaged', String(damaged));
    host.querySelector('[data-note]').textContent = !wrong && !damaged ? '讀回來和寫入的一樣。綠框是應該寫入的範圍。'
      : !erased ? '沒有先抹除：寫入只能把 1 變成 0，結果是新舊資料逐位元 AND。' : '超過頁尾的資料沒有到下一頁，而是繞回同一頁的開頭。';
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-erased]').forEach((b) => b.addEventListener('click', () => { erased = b.dataset.erased === '1'; draw(last); }));
  host.querySelectorAll('[data-split]').forEach((b) => b.addEventListener('click', () => { split = b.dataset.split === '1'; draw(last); }));
}

export function spiLab(host) {
  host.innerHTML = frame('spi', 'LAB · 晚一次，錯一排', '讓從機慢一次，看後面的答案',
    `教學連線：每筆傳輸 ${SPI_FRAME_US} µs，共 10 筆。第 k 筆應該拿到第 k−1 題的答案。第 3 筆收完後，主迴圈會被別的工作占住一次。`,
    `<div class="viz-controls">${slider('gapUs', '兩筆之間的空檔', 2, 40, 1, 15, 'µs')}${slider('serviceUs', '平常要多久才放好答案', 1, 20, 1, 5, 'µs')}${slider('stallUs', '那一次多占住', 0, 40, 1, 20, 'µs')}</div>
<div class="viz-controls" role="group" aria-label="發現編號不對時"><button type="button" data-recover="0">不處理，繼續送</button><button type="button" data-recover="1">停下來，清空重來</button></div>
<svg viewBox="0 0 560 150" role="img" aria-label="每一筆傳輸應該拿到與實際拿到的答案編號"></svg>
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>
<p class="viz-note">「空」是約定好的空回覆；「無」表示時脈開始時沒有任何答案可送。</p>`);
  let recover = false, last = null;
  const name = (id) => (id === null ? '無' : id === 0 ? '空' : String(id));
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-recover]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.recover === '1') === recover)));
    const r = spiExchange({ ...v, recover });
    const x = (i) => 82 + i * 47;
    host.querySelector('svg').innerHTML = `${['第幾筆', '應拿到', '實際'].map((t, i) => `<text x="4" y="${28 + i * 46}" font-size="13">${t}</text>`).join('')}${r.rows.map((row, i) => `<text x="${x(i) + 20}" y="28" text-anchor="middle" font-size="13">${row.k}</text><text x="${x(i) + 20}" y="74" text-anchor="middle" font-size="14">${name(row.expected)}</text><rect x="${x(i)}" y="96" width="41" height="38" rx="4" fill="${row.ok ? '#cfe5d3' : '#efb8b1'}" stroke="#c9d7bd"/><text x="${x(i) + 20}" y="121" text-anchor="middle" font-size="14">${name(row.got)}</text>`).join('')}`;
    setStatus(host, r.wrong ? 'bad' : 'ok', !r.wrong ? '每一題都對到自己的答案。'
      : v.serviceUs >= v.gapUs ? '空檔比平常的處理時間還短，每一筆都會遲到；清空重來也沒有用。'
      : r.tailWrong ? `錯了 ${r.wrong} 筆，而且到最後都沒有對回來。` : `錯了 ${r.wrong} 筆，之後重新對齊。`);
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-recover]').forEach((b) => b.addEventListener('click', () => { recover = b.dataset.recover === '1'; draw(last); }));
}

export function chainLab(host) {
  const methods = [['copy', '整包複製，再蓋上本機'], ['reverse', '先放本機，再整包複製'], ['pieces', '分段搬，不重疊']];
  const colors = { new: '#cfe5d3', old: '#f3dfae', local: '#cfe0ef', wrong: '#efb8b1' };
  const names = { new: '新', old: '舊', local: '本機', wrong: '錯值' };
  host.innerHTML = frame('chain', 'LAB · 搬運接力', '封包裡的每一格，是誰放的？',
    '教學封包 12 字，第 4 到 6 格要放本機的量測值。上游送來的那三格刻意放了錯誤值，方便看出先後有沒有反。',
    `<div class="viz-controls" role="group" aria-label="組封包的方法">${methods.map(([id, label]) => `<button type="button" data-method="${id}">${label}</button>`).join('')}</div>
<div class="viz-controls">${slider('arriveUs', '上游資料抵達', 3, 9, 0.5, 5.5, 'µs')}${slider('triggerUs', '開始搬的時刻', 3, 10, 0.5, 7, 'µs')}</div>
<svg viewBox="0 0 560 76" role="img" aria-label="封包十二格的資料來源"></svg>
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>
<p style="margin-top:18px">三個通道同時觸發時，DMA 正在忙哪一個通道？</p>
<div class="viz-controls" role="group" aria-label="正在服務的通道">${[0, 1, 2, 5].map((ch) => `<button type="button" data-busy="${ch}">${ch ? `通道 ${ch}` : '閒置'}</button>`).join('')}</div>
${readout([['order', '接下來的服務順序']])}`);
  const set = setter(host);
  let method = 'copy', last = null;
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-method]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.method === method)));
    const cells = dmaChain({ ...v, method });
    host.querySelector('svg').innerHTML = cells.map((c, i) => `<text x="${27 + i * 46}" y="16" text-anchor="middle" font-size="13">${i}</text><rect x="${6 + i * 46}" y="24" width="42" height="44" rx="4" fill="${colors[c]}" stroke="#c9d7bd"/><text x="${27 + i * 46}" y="51" text-anchor="middle" font-size="13">${names[c]}</text>`).join('');
    const issues = [];
    if (cells.includes('old')) issues.push('搬得比資料抵達早，拿到的是上一個週期的舊資料，而且沒有錯誤旗標');
    if (cells.includes('wrong')) issues.push('本機的值先放好，又被整包複製蓋掉');
    setStatus(host, issues.length ? 'bad' : 'ok', issues.length ? `${issues.join('；')}。` : '上游是新的，本機的值也在正確位置。');
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-method]').forEach((b) => b.addEventListener('click', () => { method = b.dataset.method; draw(last); }));
  const busy = (ch) => {
    host.querySelectorAll('[data-busy]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.busy) === ch)));
    set('order', dmaOrder(ch, [1, 2, 3]).join(' → '));
  };
  host.querySelectorAll('[data-busy]').forEach((b) => b.addEventListener('click', () => busy(Number(b.dataset.busy))));
  busy(0);
}

export function sliceLab(host) {
  const total = 4000, itemUs = 0.5, otherUs = 16, limitUs = 60;
  host.innerHTML = frame('slice', 'LAB · 長工作切段', '每段做多少，通訊才等得到？',
    `總共 ${total} 筆，每筆 ${itemUs} µs。主迴圈的其他工作要 ${otherUs} µs，通訊最多等 ${limitUs} µs。`,
    `<div class="viz-controls">${slider('chunk', '每段筆數', 4, 200, 4, 120, '筆')}</div>
<svg viewBox="0 0 560 110" role="img" aria-label="主迴圈前幾圈的時間分配"></svg>
${readout([['piece', '每段時間'], ['loop', '一圈時間'], ['laps', '需要幾圈'], ['total', '全部完成']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host), x = linear([0, 180], [20, 546]);
  bindSliders(host, ({ chunk }) => {
    const r = sliceLoop({ total, itemUs, otherUs, chunk });
    let bars = '';
    for (let t = 0; t < 180; t += r.loopUs) {
      const a = Math.min(180, t + r.pieceUs), b = Math.min(180, t + r.loopUs);
      bars += `<rect x="${x(t)}" y="30" width="${x(a) - x(t)}" height="36" fill="#f3dfae" stroke="#c9b98a"/><rect x="${x(a)}" y="30" width="${x(b) - x(a)}" height="36" fill="#cfe5d3" stroke="#9fc3a6"/>`;
    }
    host.querySelector('svg').innerHTML = `${bars}<path d="M${x(limitUs)} 20V76" stroke="#b5483a" stroke-width="2" stroke-dasharray="5 4"/>
<text x="${x(limitUs)}" y="14" text-anchor="middle" font-size="13">最多等 ${limitUs} µs</text><text x="20" y="94" font-size="13">黃：長工作　綠：通訊與其他</text><text x="546" y="94" text-anchor="end" font-size="13">180 µs</text>`;
    set('piece', `${fmt(r.pieceUs, 0)} µs`); set('loop', `${fmt(r.loopUs, 0)} µs`); set('laps', `${r.laps} 圈`); set('total', `${fmt(r.totalUs / 1000, 2)} ms`);
    const spare = limitUs - r.loopUs;
    setStatus(host, spare >= 0 ? 'ok' : 'bad', spare >= 0 ? `一圈還剩 ${fmt(spare, 0)} µs，通訊等得到。` : `一圈超過 ${fmt(-spare, 0)} µs，通訊會來不及。`);
  });
}

export function doneLab(host) {
  host.innerHTML = frame('done', 'LAB · 真的生效了嗎', '收到一次完成，送出去的是新值嗎？',
    `每 ${APPLY_PERIOD_US} µs 開始傳一筆，傳送 ${APPLY_SEND_US} µs。開始傳的那一刻，硬體才把緩衝裡的值拿走。寫入新值時，同時清除完成旗標。`,
    `<div class="viz-controls">${slider('writeUs', '寫入新值的時刻', 1, 63, 1, 34, 'µs')}</div>
<div class="viz-controls" role="group" aria-label="等幾次完成"><button type="button" data-wait="1">等 1 次完成</button><button type="button" data-wait="2">等 2 次完成</button></div>
<svg viewBox="0 0 560 136" role="img" aria-label="傳送時間軸與寫入時刻"></svg>
${readout([['effective', '新值開始傳送'], ['believe', '程式認為完成']])}
<div style="margin-top:12px" role="status" aria-live="polite"><span data-status class="viz-status idle"></span></div>`);
  const set = setter(host), x = linear([0, 140], [16, 546]);
  let wait = 1, last = null;
  const draw = (v) => {
    last = v;
    host.querySelectorAll('[data-wait]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.wait) === wait)));
    const r = applyMoment({ ...v, wait });
    host.querySelector('svg').innerHTML = `<path d="M16 80H546" stroke="#9db0a5"/>${r.frames.map((f) => `<rect x="${x(f.start)}" y="48" width="${x(f.end) - x(f.start)}" height="32" fill="${f.fresh ? '#8fc39c' : '#f3dfae'}" stroke="#8b9a86"/><text x="${x(f.start)}" y="100" font-size="13" text-anchor="${f.start ? 'middle' : 'start'}">${f.start}</text>`).join('')}
<path d="M${x(v.writeUs)} 26V80" stroke="#146b5d" stroke-width="2"/><text x="${x(v.writeUs)}" y="18" font-size="13" text-anchor="middle">寫入</text>
<path d="M${x(r.believeUs)} 34V80" stroke="#b5483a" stroke-width="2" stroke-dasharray="4 3"/><text x="${x(r.believeUs) + 4}" y="42" font-size="13">認為完成</text><text x="546" y="130" text-anchor="end" font-size="13">黃：舊值　綠：新值</text>`;
    set('effective', `${r.effectiveUs} µs`); set('believe', `${r.believeUs} µs`);
    setStatus(host, r.fresh ? 'ok' : 'bad', r.fresh ? (wait === 1 ? '這次剛好正確，因為寫入時沒有舊資料正在傳送。換一個時刻就不一定。' : '不管什麼時候寫入，第二次完成時，新值一定已經送出去。')
      : '太早了：這次完成的是寫入前就開始傳的舊值。');
  };
  bindSliders(host, draw);
  host.querySelectorAll('[data-wait]').forEach((b) => b.addEventListener('click', () => { wait = Number(b.dataset.wait); draw(last); }));
}

export const EMBEDDED = {
  'demb-packet': packetLab,
  'demb-dma': bufferLab,
  'demb-dma-chain': chainLab,
  'demb-link-debug': null,
  'demb-spi-slave': spiLab,
  'demb-fast-link': linkLab,
  'demb-ring': ringLab,
  'demb-multicore': coreLab,
  'demb-slice': sliceLab,
  'demb-done': doneLab,
  'demb-sdram': memoryLab,
  'demb-flash': flashLab,
  'demb-acq': acquisitionLab,
  'demb-output-cal': null,
  'demb-hrpwm': hrpwmLab,
  'demb-wave-core': shutdownLab,
  'demb-bringup': null,
  'demb-bench': null,
};

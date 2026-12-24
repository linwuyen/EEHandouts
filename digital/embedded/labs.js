// 韌體實作章的互動圖解。markup 沿用 .dg-measure 的 viz 樣式；數值全部由 model.js 計算。
import { fmt, linear } from '../measure/viz-util.js';
import {
  HEADER, COMMANDS, buildPacket, parsePacket, flipBit, bufferBudget, initialCore, coreEvent,
  memoryTest, physicalCell, acquisition, shutdown,
} from './model.js';

const hex = (w) => w.toString(16).toUpperCase().padStart(4, '0');
const slider = (key, label, min, max, step, value, unit) =>
  `<label style="flex-direction:column;align-items:stretch;flex:1 1 180px">${label} <output data-out="${key}" style="font-family:var(--mono);color:var(--ink)">${value} ${unit}</output><input type="range" data-in="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}（${unit}）"></label>`;
const frame = (id, kicker, title, intro, body) =>
  `<section class="viz" data-viz="${id}"><div class="viz-head"><div><div class="viz-kicker">${kicker}</div><h3>${title}</h3></div></div><p>${intro}</p>${body}</section>`;
const readout = (items) => `<div class="viz-readout">${items.map(([key, label]) => `<div><small>${label}</small><strong data-val="${key}">—</strong></div>`).join('')}</div>`;

function bindSliders(root, update) {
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
const setter = (root) => (key, text) => { root.querySelector(`[data-val="${key}"]`).textContent = text; };
function setStatus(root, cls, text) {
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

export const EMBEDDED = {
  'demb-packet': packetLab,
  'demb-dma': bufferLab,
  'demb-link-debug': null,
  'demb-multicore': coreLab,
  'demb-sdram': memoryLab,
  'demb-acq': acquisitionLab,
  'demb-output-cal': null,
  'demb-wave-core': shutdownLab,
  'demb-bringup': null,
  'demb-bench': null,
};

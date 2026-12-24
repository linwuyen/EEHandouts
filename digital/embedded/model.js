// 韌體實作章的教學模型。純函式，不碰 DOM，可在 Node 直接測試。所有數值都是教學虛構。

/** CRC-16（多項式 0x8005 反射為 0xA001、初始值 0xFFFF），輸入為位元組陣列。 */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b & 0xff;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

const toBytes = (words) => words.flatMap((w) => [(w >>> 8) & 0xff, w & 0xff]);

export const HEADER = 0xa55a;
export const MAX_LENGTH = 32;
export const COMMANDS = { 0x0101: '設定電壓', 0x0102: '設定電流' };

/** 教學封包：標頭、命令、長度、內容、CRC，每字 16 位元。 */
export function buildPacket(command, payload) {
  const body = [HEADER, command, payload.length, ...payload];
  return [...body, crc16(toBytes(body))];
}

/** 依序檢查，回傳第一個不通過的關卡；reason 為 null 表示全部通過。limit 為每個內容字的上限。 */
export function parsePacket(words, limit = 600) {
  const stop = (stage, reason) => ({ stage, reason, ok: false });
  if (words[0] !== HEADER) return stop('header', '標頭不對，往後移一個字繼續找');
  if (words[2] > MAX_LENGTH) return stop('length', `長度 ${words[2]} 超出上限 ${MAX_LENGTH}，丟掉整包`);
  const end = 3 + words[2];
  if (words.length < end + 1) return stop('length', '資料還沒收完，等到逾時後丟掉');
  if (crc16(toBytes(words.slice(0, end))) !== words[end]) return stop('crc', 'CRC 不一致，內容不可採用');
  if (!COMMANDS[words[1]]) return stop('command', '命令不認識，拒絕並回報不支援');
  if (words[2] < 1) return stop('range', '沒有內容，拒絕執行');
  const over = words.slice(3, end).find((w) => w > limit);
  if (over !== undefined) return stop('range', `內容 ${over} 超出允許範圍 0 到 ${limit}，整包拒絕執行`);
  return { stage: 'done', reason: null, ok: true };
}

export function flipBit(words, wordIndex, bit) {
  return words.map((w, i) => (i === wordIndex ? w ^ (1 << bit) : w));
}

/** 緩衝期限（µs）。clockMHz 為位元時脈，margin 為正表示來得及。 */
export function bufferBudget({ clockMHz, bits = 16, fifo, threshold, half, worstUs }) {
  const wordUs = bits / clockMHz;
  const swapUs = half * wordUs;
  return { wordUs, reactUs: (fifo - threshold) * wordUs, swapUs, marginUs: swapUs - worstUs, ok: worstUs < swapUs };
}

/** 16 位元序號比較：可跨過 65535 → 0。 */
export function isNewer(next, last) {
  const d = (next - last) & 0xffff;
  return d > 0 && d < 0x8000;
}

/** 兩顆核心的要求／待切換／已套用。事件：start、A、B、C、bad、finish、silence。 */
export const SAFE = '安全輸出';
export function initialCore() {
  return { requested: '—', pending: null, applied: SAFE, rejected: 0, note: '剛開機，還沒收到命令，輸出是安全值。' };
}
export function coreEvent(s, ev) {
  if (ev === 'bad') return { ...s, rejected: s.rejected + 1, note: '命令不支援：拒絕並計數，已套用的輸出沒有改變。' };
  if (ev === 'silence') return { ...s, requested: '—', pending: null, applied: SAFE, note: '太久沒有有效命令：放棄進行中的切換，回到安全輸出。' };
  if (ev === 'finish') {
    if (!s.pending) return { ...s, note: '目前沒有切換在進行。' };
    return { ...s, applied: s.pending, pending: null, note: `切換完成，現在真正輸出的是 ${s.pending}。` };
  }
  if (s.applied === ev && !s.pending) return { ...s, requested: ev, note: `${ev} 確實正在輸出，重送不需要再做一次。` };
  if (s.applied === ev) return { ...s, requested: ev, pending: null, note: `放棄切換到 ${s.pending}，維持正在輸出的 ${ev}。` };
  if (s.pending === ev) return { ...s, requested: ev, note: `已經在切換到 ${ev}，不重新開始。` };
  const dropped = s.pending ? `放棄 ${s.pending}，` : '';
  return { ...s, requested: ev, pending: ev, note: `${dropped}開始切換到 ${ev}；完成之前，輸出仍是 ${s.applied}。` };
}

/** 縮小版記憶體：晶片實際的行位元 realCol，控制器設定為 setCol。位址的多餘行位元會被晶片忽略。 */
export function physicalCell(address, setCol, realCol, rowBits) {
  const col = address & ((1 << setCol) - 1);
  const row = (address >>> setCol) & ((1 << rowBits) - 1);
  return row * (1 << realCol) + (col & ((1 << realCol) - 1));
}
export function memoryTest(setCol, realCol, rowBits) {
  const count = 1 << (setCol + rowBits);
  const mem = new Map();
  const pattern = (a) => ~a & 0xffff;
  let immediate = 0;
  for (let a = 0; a < count; a++) {
    const cell = physicalCell(a, setCol, realCol, rowBits);
    mem.set(cell, pattern(a));
    if (mem.get(cell) !== pattern(a)) immediate++;
  }
  let sweep = 0, first = null;
  for (let a = 0; a < count; a++) {
    const got = mem.get(physicalCell(a, setCol, realCol, rowBits));
    if (got !== pattern(a)) { sweep++; first ??= { address: a, expected: pattern(a), actual: got, writer: ~got & 0xffff }; }
  }
  return { count, cells: mem.size, immediate, sweep, first };
}

/** 至少的時間規格：無條件進位成週期數。 */
export const minCycles = (specNs, periodNs) => Math.ceil(specNs / periodNs - 1e-9);

/** 取樣電容從 0 充電。N0 = 1500 格、每格 0.2 °C，為教學虛構。 */
export function acquisition({ rKohm, cPf = 10, windowNs, trueCount = 1700, bits = 12 }) {
  const tauNs = rKohm * cPf;
  const residual = Math.exp(-windowNs / tauNs);
  const count = trueCount * (1 - residual);
  const neededNs = tauNs * Math.log(2 ** (bits + 1));
  return { tauNs, residual, count, tempC: (count - 1500) * 0.2, neededNs, ok: windowNs >= neededNs };
}

/** 關機時的命令幅度。normal：依速率下降後再延遲；fault：立即為 0。 */
export function shutdown(kind, tMs, { amplitude = 120, rate = 2, delay = 10 } = {}) {
  if (tMs < 0) return { command: amplitude, enabled: true };
  if (kind === 'fault') return { command: 0, enabled: false };
  const ramp = amplitude / rate;
  return { command: Math.max(0, amplitude - rate * tMs), enabled: tMs < ramp + delay };
}

/** 高解析度 PWM：整格由計數器決定，小數由微調步補上。assumedSteps 是程式以為的每格步數，stepPs 是實際每步長度。 */
export function hrEdge(targetNs, { tickNs = 8, stepPs = 160, assumedSteps = 50 } = {}) {
  const ticks = Math.floor(targetNs / tickNs + 1e-9);
  const fraction = Math.max(0, targetNs / tickNs - ticks);
  const steps = Math.floor(fraction * assumedSteps + 0.5 + 1e-9);
  return { ticks, fraction, steps, coarseNs: ticks * tickNs, edgeNs: ticks * tickNs + steps * stepPs / 1000 };
}
export const stepsPerTick = (stepPs, tickNs = 8) => Math.round(tickNs * 1000 / stepPs);
/** 命令越過一整格的瞬間，邊緣移動多少（ns）。負值表示命令變大、脈寬反而變窄。 */
export function boundaryJump(stepPs, assumedSteps, tickNs = 8) {
  const before = hrEdge(tickNs * 2 - 1e-4, { tickNs, stepPs, assumedSteps }).edgeNs;
  return hrEdge(tickNs * 2, { tickNs, stepPs, assumedSteps }).edgeNs - before;
}

/** 高速序列框架：每個時脈邊緣送一位元。固定欄位共 24 個邊緣，每條資料線都要各送一份；其餘由資料線分攤。 */
export function linkFrame({ words, lanes, clockMHz = 40 }) {
  const edges = 24 + (16 + 16 * words) / lanes;
  const us = edges / (2 * clockMHz);
  return { edges, us, payloadMbps: 16 * words / us };
}
/** 取樣點離資料變換邊緣多遠。skewNs 為資料比時脈晚到的時間；tap 正值延後時脈、負值延後資料。 */
export function samplePoint(skewNs, tap, { bitNs = 12.5, tapNs = 0.5, guardNs = 2.5 } = {}) {
  const ns = bitNs / 2 - skewNs + tap * tapNs;
  return { ns, ok: ns >= guardNs && ns <= bitNs - guardNs };
}
export function tapWindow(skewNs, max = 31) {
  const pass = [];
  for (let t = -max; t <= max; t++) if (samplePoint(skewNs, t).ok) pass.push(t);
  return pass.length ? { first: pass[0], last: pass.at(-1), center: Math.round((pass[0] + pass.at(-1)) / 2) } : null;
}

/** 串成一圈的 1 台主機＋nodes 台從機。arrivals 依序為各從機，最後一個是回到主機。 */
export const RING_MAX_WORDS = 16;
export function ringSchedule({ nodes, updateUs, startUs = 2, processUs = 0.4 }) {
  const words = 5 + 2 * nodes;
  const frameUs = linkFrame({ words, lanes: 2 }).us;
  const arrivals = Array.from({ length: nodes + 1 }, (_, k) => startUs + (k + 1) * frameUs + k * processUs);
  return { words, frameUs, arrivals, fits: words <= RING_MAX_WORDS, late: arrivals.map((t) => t > updateUs + 1e-9) };
}

/** 外部快閃記憶體：寫入只能把 1 變成 0；一次寫入超過頁尾會繞回同一頁開頭。 */
export function pageChunks(address, length, page) {
  const chunks = [];
  for (let a = address, left = length; left > 0;) {
    const n = Math.min(left, page - a % page);
    chunks.push({ address: a, length: n });
    a += n; left -= n;
  }
  return chunks;
}
export function flashWrite(memory, address, data, { page, split }) {
  const next = [...memory];
  const parts = split ? pageChunks(address, data.length, page) : [{ address, length: data.length }];
  let used = 0;
  for (const part of parts) {
    const base = part.address - part.address % page;
    const buffer = new Map();
    for (let i = 0; i < part.length; i++) buffer.set(base + (part.address - base + i) % page, data[used + i]);
    for (const [cell, value] of buffer) next[cell] &= value;
    used += part.length;
  }
  return { memory: next, programs: parts.length };
}

/** SPI 從機：第 k 筆收到問題 k，同時送出佇列最前面的答案。答案晚於下一筆開始才放好，就會留給再下一筆。
 *  stallUs 是第 3 筆收完後，主迴圈被別的工作占住的時間。recover 開啟時，主機發現編號不對就停一段時間，從機清空佇列重來。 */
export const SPI_FRAME_US = 6;
export function spiExchange({ gapUs, serviceUs, stallUs, recover, count = 10, silenceUs = 60 }) {
  const rows = [], pending = [];
  let queue = [0], start = 0, freeAt = 0, resumed = false;
  for (let k = 1; k <= count; k++) {
    while (pending.length && pending[0].ready < start - 1e-9) queue.push(pending.shift().id);
    const got = queue.length ? queue.shift() : null;
    const expected = resumed || k === 1 ? 0 : k - 1;
    const ok = got === expected;
    rows.push({ k, start, got, expected, ok });
    const end = start + SPI_FRAME_US;
    const ready = Math.max(end + (k === 3 ? stallUs : 0), freeAt) + serviceUs;
    freeAt = ready;
    pending.push({ id: k, ready });
    resumed = false;
    start = end + gapUs;
    if (recover && !ok) {
      start = Math.max(end, freeAt) + silenceUs;
      pending.length = 0; queue = [0]; freeAt = start; resumed = true;
    }
  }
  return { rows, wrong: rows.filter((r) => !r.ok).length, tailWrong: !rows.at(-1).ok };
}

/** DMA 接力組一包 12 字：第 4–6 字是本機的位置。method：copy 先整包後覆蓋、reverse 順序相反、pieces 分段不重疊。 */
export const CHAIN_WORDS = 12, CHAIN_LOCAL = [4, 6];
export function dmaChain({ arriveUs, triggerUs, method }) {
  const upstream = triggerUs > arriveUs ? 'new' : 'old';
  return Array.from({ length: CHAIN_WORDS }, (_, i) =>
    i >= CHAIN_LOCAL[0] && i <= CHAIN_LOCAL[1] ? (method === 'reverse' ? 'wrong' : 'local') : upstream);
}
export const dmaCycles = (words) => 3 * words + 1;
/** 輪流制仲裁：busy 為正在服務的通道（0 表示閒置），回傳 pending 依序被服務的順序。 */
export function dmaOrder(busy, pending) {
  const rank = (ch) => (ch > busy ? ch - busy : ch - busy + 6);
  return [...pending].sort((a, b) => rank(a) - rank(b));
}

/** 主迴圈長工作切段。 */
export function sliceLoop({ total, itemUs, otherUs, chunk }) {
  const pieceUs = chunk * itemUs, loopUs = pieceUs + otherUs, laps = Math.ceil(total / chunk);
  return { pieceUs, loopUs, laps, totalUs: laps * loopUs };
}

/** 週期傳送：每筆在開始那一刻取走緩衝值。寫入新值並清旗標後，等第 wait 次完成。 */
export const APPLY_PERIOD_US = 32, APPLY_SEND_US = 5;
export function applyMoment({ writeUs, wait, count = 5 }) {
  const frames = Array.from({ length: count }, (_, k) => {
    const start = k * APPLY_PERIOD_US;
    return { start, end: start + APPLY_SEND_US, fresh: start > writeUs };
  });
  const seen = frames.filter((f) => f.end > writeUs)[wait - 1];
  return { frames, effectiveUs: frames.find((f) => f.fresh).start, believeUs: seen.end, fresh: seen.fresh };
}

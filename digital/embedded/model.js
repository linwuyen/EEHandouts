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

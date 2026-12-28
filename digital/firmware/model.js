// 韌體工程章的模型：純函式（不碰 DOM、不讀時間、不用亂數）。互動圖解與練習題的數字都從這裡算。
// 全章共用一顆「教學虛構」的 MCU：時脈 100 MHz，控制中斷每 50 µs 一次，中斷最多佔用 60%，最壞執行時間估 23 µs。
export const FW = { periodUs: 50, clockMHz: 100, sharePct: 60, isrUs: 23, backupMHz: 10 };

/* ---------- 01 主迴圈交參數給中斷 ---------- */
// count 個參數，寫一個（含計算）要 gapUs。method：'single' 一個一個寫、'buffer' 雙組緩衝加索引、'mask' 關中斷後複製。
export function paramPass({ count, gapUs, updatesPerSec = 1, method = 'single', periodUs = FW.periodUs, isrUs = FW.isrUs }) {
  const windowUs = method === 'single' ? (count - 1) * gapUs : 0;      // 第一個寫完到最後一個寫完
  const p = Math.min(1, windowUs / periodUs);                           // 每次更新被中斷撞上的機率
  const maskUs = method === 'mask' ? count * gapUs : 0;                 // 關中斷的時間＝控制中斷的最壞延後
  return {
    windowUs, p, perHour: p * updatesPerSec * 3600, maskUs,
    delayPct: (maskUs / periodUs) * 100,
    overrun: maskUs + isrUs > periodUs,                                 // 延後加上執行時間超過一個週期
    lostTrigger: maskUs > periodUs,                                     // 關閉期間可能來兩次觸發，只記得一次
  };
}
// 連續 n 次更新都沒被撞上的機率。
export const passChance = (p, n) => Math.pow(1 - p, n);

/* ---------- 02 中斷還活著嗎 ---------- */
export const expectedCount = ({ elapsedUs, periodUs = FW.periodUs }) => elapsedUs / periodUs;
// 連續 need 個檢查窗都不對才判定。最慢：失效發生在某一窗快結束時（那一窗最多只少一次，仍算正常），再等 need 個完整的窗。
export const detectWorstMs = ({ windowMs, need, periodUs = FW.periodUs }) => need * windowMs + (2 * periodUs) / 1000;

// 一個檢查窗裡，觸發每 periodUs 來一次；中斷的觸發旗標只有一位元，執行中再來一次會留著（overrun），來第二次就丟掉。
// scene：'steady' 每一拍都花 execUs、'spike' 每 20 拍有一拍多花 40 µs、'stopped' 觸發源停了。
export const SPIKE = { every: 20, at: 10, extraUs: 40 };
export function isrWindow({ execUs, windowMs, scene = 'steady', periodUs = FW.periodUs }) {
  const expected = Math.round((windowMs * 1000) / periodUs);
  if (scene === 'stopped') return { expected, entered: 0, overruns: 0, lost: 0, mainShare: 1 };
  const cost = (i) => (scene === 'spike' && i % SPIKE.every === SPIKE.at ? execUs + SPIKE.extraUs : execUs);
  let free = 0, pending = false, entered = 0, overruns = 0, lost = 0, busy = 0;
  const start = (at) => { const d = cost(entered); entered += 1; busy += d; free = at + d; };
  for (let k = 0; k < expected; k += 1) {
    const now = k * periodUs;
    if (pending && free <= now) { start(free); pending = false; }       // 上一次結束後，留著的那一次馬上開始
    if (free <= now) start(now);                                        // CPU 有空：這次觸發立刻進中斷
    else if (pending) lost += 1;                                        // 已經有一次在等：這次被丟掉
    else { pending = true; overruns += 1; }                             // 執行中又來一次：離開前會看到旗標已經亮了
  }
  return { expected, entered, overruns, lost, mainShare: Math.max(0, 1 - busy / (expected * periodUs)) };
}

/* ---------- 03 數指令估中斷時間 ---------- */
export const COST = { ram: 1.5, flash: 2.5, div: 40, call: 10, overhead: 60 };
export function isrBudget({ instr, cpi = COST.ram, divs = 2, calls = 6, clockMHz = FW.clockMHz, periodUs = FW.periodUs, sharePct = FW.sharePct }) {
  const cycles = COST.overhead + instr * cpi + divs * COST.div + calls * COST.call;
  const timeUs = cycles / clockMHz, budgetUs = (periodUs * sharePct) / 100;
  return { cycles, timeUs, budgetUs, marginUs: budgetUs - timeUs, usagePct: (timeUs / periodUs) * 100 };
}
// 實測比估算多（正）或少（負）百分之幾。
export const gapPct = ({ estUs, measUs }) => ((measUs - estUs) / estUs) * 100;

/* ---------- 04 CPU 當機 ---------- */
export const shutdownUs = ({ cycles, clockMHz }) => cycles / clockMHz;
// 電感兩端電壓 volts、電感 mH、導通 onUs：電流上升幾安培。
export const currentRise = ({ volts, mH, onUs }) => (volts * onUs) / (mH * 1000);

/* ---------- 05 記憶體與堆疊 ---------- */
// nested：控制中斷可以打斷通訊中斷（兩層相加）；否則中斷只會有一層（取大的）。例外處理永遠疊在最上面。
export function stackWorst({ main, comm, ctrl, fault = 60, nested = true }) {
  return main + (nested ? comm + ctrl : Math.max(comm, ctrl)) + fault;
}
export function stackMargin({ size, used }) {
  return { free: size - used, freePct: ((size - used) / size) * 100, overflow: used > size, needFor25: Math.ceil(used / 0.75) };
}
export const watermark = ({ size, untouched }) => size - untouched;

/* ---------- 06 工具鏈與變異測試 ---------- */
export const mutationScore = ({ mutants, equivalent = 0, killed }) => (killed / (mutants - equivalent)) * 100;
// 簡化模型：變異平均落在各行；落在「有執行到、而且結果有被檢查」的行才會被抓到。
export function mutationModel({ mutants, coveragePct, assertedPct, equivalentPct = 10 }) {
  const equivalent = Math.round((mutants * equivalentPct) / 100), valid = mutants - equivalent;
  const killed = Math.floor((valid * coveragePct * assertedPct) / 10000 + 1e-9);
  return { equivalent, valid, killed, survived: valid - killed, scorePct: mutationScore({ mutants, equivalent, killed }) };
}

/* ---------- 07 測試旁路 ---------- */
export const bypassMask = (bits) => bits.reduce((sum, k) => sum + 2 ** k, 0);
export const bypassBits = (mask) => Array.from({ length: 16 }, (_, k) => k).filter((k) => Math.floor(mask / 2 ** k) % 2 === 1);
export const canShip = ({ mask, build }) => mask === 0 && build === 'release';

/* ---------- 08 暫存器表 ---------- */
export function encodeReg({ value, lsb, bits = 16, signed = false }) {
  const raw = Math.round(value / lsb), mod = 2 ** bits;
  const min = signed ? -mod / 2 : 0, max = signed ? mod / 2 - 1 : mod - 1;
  const wire = ((raw % mod) + mod) % mod;                               // 只留下 bits 個位元之後，線上的樣子
  const wrapped = signed && wire >= mod / 2 ? wire - mod : wire;         // 對方照同一張表解讀回來
  return { raw, min, max, inRange: raw >= min && raw <= max, wire, wrappedValue: wrapped * lsb, minValue: min * lsb, maxValue: max * lsb };
}
export const splitWords = (v) => ({ high: Math.floor(v / 65536), low: v % 65536 });
export const joinWords = (high, low) => high * 65536 + low;
// 分兩次讀：第一個字讀到 before 的，第二個字讀到 after 的。
export function tornRead({ before, after, first = 'high' }) {
  const a = splitWords(before), b = splitWords(after);
  return first === 'high' ? joinWords(a.high, b.low) : joinWords(b.high, a.low);
}

/* ---------- 09 把 Buck 韌體從頭串到尾 ---------- */
// buck/buck_firmware.c 的同一套邏輯與同一份劇本，給互動圖解用；測試會編譯 C 版並逐毫秒比對。改一邊就要改另一邊。
export const BUCK = {
  tsUs: 50, ticksPerMs: 20, vSet: 12, rampVPerMs: 0.6, iLimit: 10, iTrip: 15, vTrip: 14,
  vinOk: 40, vinOkMs: 10, vinLow: 36, voutLow: 9.6, voutLowMs: 5, dutyMax: 0.9, kpV: 1.9, kiV: 0.03, kpI: 2.8,
  L: 220e-6, C: 1000e-6, dcr: 0.05, endMs: 200, loadMs: 70, shortMs: 100, shortEndMs: 130, clearMs: 150,
};
// ramp / limit / check / latch 設成 false，就是把那一段從韌體拿掉。
export function buckRun({ ramp = true, limit = true, check = true, latch = true } = {}) {
  const B = BUCK, dt = B.tsUs * 1e-6 / 10;
  const iLimit = limit ? B.iLimit : 1000, rampStep = ramp ? B.rampVPerMs : 100;
  const vinOk = check ? B.vinOk : -1, vinOkMs = check ? B.vinOkMs : 1;
  const adc = (x, full) => Math.floor(Math.min(4095, Math.max(0, x / full * 4096))) * full / 4096;
  let vin = 0, il = 0, vout = 0, duty = 0;                                  // 功率級
  let state = 'OFF', fault = null, allowed = false, vref = 0, integ = 0, okMs = 0, lowMs = 0;
  const enter = (next) => { allowed = next === 'RAMP' || next === 'RUN'; state = next; };
  const samples = [], events = [], faults = [];
  let peak = 0, startPeak = 0, retries = 0, peakBucket = 0, vBefore = 0, vDip = Infinity;
  const trip = (name) => { fault = name; faults.push(name); };
  for (let k = 0; k <= B.endMs * B.ticksPerMs; k++) {
    const ms = k / B.ticksPerMs, shorted = ms >= B.shortMs && ms < B.shortEndMs;
    vin = Math.min(48, 48 * ms / 20);
    const load = shorted ? 0.05 : ms >= B.loadMs ? 2 : 6, was = state;
    // 控制中斷
    const mVin = adc(vin, 80), mV = adc(vout, 20), mI = adc(il, 25);
    if (!fault) { if (mI > B.iTrip) trip('OC'); else if (mV > B.vTrip) trip('OV'); }
    if (fault || !allowed) { duty = 0; integ = 0; }
    else {
      const ev = vref - mV;
      let iref = B.kpV * ev + integ;
      if (iref > iLimit) iref = iLimit; else if (iref < 0) iref = 0; else integ += B.kiV * ev;
      duty = Math.min(B.dutyMax, Math.max(0, (mV + B.kpI * (iref - mI)) / Math.max(1, mVin)));
    }
    // 慢速工作：第 20、40… 次中斷之後
    if ((k + 1) % B.ticksPerMs === 0) {
      if (allowed && mVin < B.vinLow && !fault) trip('VIN');
      if (fault) enter('FAULT'); else if (ms < 5) enter('OFF');
      if (state === 'OFF') { if (ms >= 5) { okMs = 0; enter('CHECK'); } }
      else if (state === 'CHECK') { okMs = mVin > vinOk ? okMs + 1 : 0; if (okMs >= vinOkMs) { vref = mV; enter('RAMP'); if (shorted) retries++; } }
      else if (state === 'RAMP') { vref = Math.fround(vref + Math.fround(rampStep)); if (vref >= B.vSet) { vref = B.vSet; lowMs = 0; enter('RUN'); } }
      else if (state === 'RUN') { lowMs = mV < B.voutLow ? lowMs + 1 : 0; if (lowMs >= B.voutLowMs) { trip('SHORT'); enter('FAULT'); } }
      else if (state === 'FAULT') { if (!latch || (ms >= B.clearMs && ms < B.clearMs + 1)) { fault = null; enter('OFF'); } }
    }
    if (state !== was) events.push({ ms, state, fault });
    if (k % 10 === 0) { samples.push({ ms, vin, vout, il: Math.max(il, peakBucket), state, fault }); peakBucket = 0; }
    for (let i = 0; i < 10; i++) {
      il = Math.max(0, il + (vin * duty - vout - il * B.dcr) / B.L * dt);
      vout += (il - vout / load) / B.C * dt;
      if (il > peak) peak = il;
      if (il > peakBucket) peakBucket = il;
      if (ms < B.loadMs && il > startPeak) startPeak = il;
    }
    if (ms === B.loadMs - 1) vBefore = vout;
    if (ms >= B.loadMs && ms < B.shortMs) vDip = Math.min(vDip, vout);
  }
  return { samples, events, faults, peak, startPeak, retries, vBefore, vDip, vEnd: vout, state };
}
// 緩升時，電容要的充電電流（A）：C × 每秒上升幾伏。
export const rampCurrent = ({ C, vPerMs }) => C * vPerMs * 1000;
// 滿刻度 full 的 12 位元 ADC，量到 value 時的整數。
export const adcCount = (value, full, bits = 12) => Math.min(2 ** bits - 1, Math.floor(value / full * 2 ** bits));

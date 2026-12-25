// 「系統行為：順序、狀態與故障」章的計算模型。純函式，不碰畫面、不讀時間、不用亂數。
// 貫穿全章的電源是教學虛構：輸入級、直流鏈、輸出級三段；所有常數都是為了好算而設計的。

/** 教學電源：輸入峰值 325 V，直流鏈 400 V（欠壓 320 V）、1000 µF，額定 800 W，線路阻抗 1 Ω。 */
export const PSU = { vPeak: 325, busV: 400, busMinV: 320, capUf: 1000, ratedW: 800, lineOhm: 1 };

/* ------------------------------------------------------------------ 上電順序 */
export const POWERUP = {
  prechargeFraction: 0.9, readyFraction: 0.95, relayMs: 15, enableMs: 20, fixedMs: 300,
  timeoutMs: { precharge: 600, relay: 50, bus: 300, enable: 100 },
};
/** RC 充電到比例 k 要幾毫秒。電阻 Ω、電容 µF，所以 R × C ÷ 1000 就是毫秒。 */
export const prechargeMs = (rOhm, capUf, k) => rOhm * capUf / 1000 * Math.log(1 / (1 - k));
/** 預充 ms 毫秒後的直流鏈電壓。把整流後的輸入簡化成固定的 325 V 直流源。 */
export const prechargeVolts = (rOhm, capUf, ms) => PSU.vPeak * (1 - Math.exp(-ms / (rOhm * capUf / 1000)));

/**
 * 四步上電。mode：confirm 等量測確認、fixed 固定等 300 ms 就閉合主繼電器；precharge：ok 或 open（預充電阻開路）。
 * 回傳每一步花的時間、是否逾時、閉合主繼電器時的電壓差與湧浪估計，以及直流鏈電壓曲線。
 */
export function powerUp({ rOhm, slope, holdMs, mode = 'confirm', precharge = 'ok' }) {
  const T = POWERUP.timeoutMs, open = precharge === 'open';
  const vAt = (ms) => (open ? 0 : prechargeVolts(rOhm, PSU.capUf, ms));
  const need1 = open ? Infinity : prechargeMs(rOhm, PSU.capUf, POWERUP.prechargeFraction) + holdMs;
  const steps = [], points = [];
  let t = 0, failed = null;

  // 1 預充
  const t1 = mode === 'fixed' ? POWERUP.fixedMs : Math.min(need1, T.precharge);
  if (mode !== 'fixed' && need1 > T.precharge) failed = 'precharge';
  steps.push({ key: 'precharge', ms: t1, ok: !failed });
  for (let ms = 0; ms < t1; ms += 5) points.push([ms, vAt(ms)]);
  points.push([t1, vAt(t1)]);
  t = t1;
  const closeV = failed ? null : vAt(t1);
  const deltaV = failed ? null : PSU.vPeak - closeV;

  if (!failed) {
    // 2 主繼電器：直流鏈被拉到輸入峰值
    steps.push({ key: 'relay', ms: POWERUP.relayMs, ok: true });
    points.push([t, PSU.vPeak]);
    t += POWERUP.relayMs;
    points.push([t, PSU.vPeak]);
    // 3 輸入級把直流鏈升到目標；到 95% 並維持 holdMs 才算
    const readyV = POWERUP.readyFraction * PSU.busV;
    const need3 = (readyV - PSU.vPeak) / slope + holdMs;
    const t3 = Math.min(need3, T.bus);
    if (need3 > T.bus) failed = 'bus';
    steps.push({ key: 'bus', ms: t3, ok: !failed });
    // 輸入級逾時就停止升壓；否則繼續升到 400 V
    const topMs = (PSU.busV - PSU.vPeak) / slope;
    if (failed && topMs > t3) points.push([t + t3, PSU.vPeak + slope * t3]);
    else points.push([t + topMs, PSU.busV]);
    t += t3;
    if (!failed) {
      // 4 輸出級致能
      steps.push({ key: 'enable', ms: POWERUP.enableMs, ok: true });
      t += POWERUP.enableMs;
    }
  }
  const last = points.at(-1);
  if (last[0] < 1200) points.push([1200, last[1]]);
  return {
    tauMs: rOhm * PSU.capUf / 1000, steps, failed, ready: !failed, totalMs: t,
    closeV, deltaV, inrushA: deltaV === null ? null : deltaV / PSU.lineOhm, points,
  };
}
/** 各步典型時間相加，與各步逾時相加。 */
export const sum = (list) => list.reduce((a, b) => a + b, 0);

/* ------------------------------------------------------------------ 換檔交易 */
export const RANGE = {
  low: { maxV: 40, maxA: 20, voltPerCount: 0.01 },
  high: { maxV: 80, maxA: 10, voltPerCount: 0.02 },
  zeroMs: 8, zeroTimeoutMs: 100, relayMs: 30, relayTimeoutMs: 60, calMs: 1,
};
/** 檔位與係數不一致時的實際輸出：控制器把「格數 × 係數每格」調到設定值，硬體卻是另一個每格電壓。 */
export const mismatchVolts = (setV, hwVoltPerCount, calVoltPerCount) => setV * hwVoltPerCount / calVoltPerCount;

/**
 * 低壓檔換到高壓檔。failAt：none、zero（電流不歸零）、relay（繼電器沒動也沒回報）、cal（新係數檢查碼錯）。
 * policy：safe（失敗就退回安全狀態）、ignore（不檢查，照順序做完）、stay（停在失敗的那一步）。
 */
export function rangeChange({ setV, slope, failAt = 'none', policy = 'safe' }) {
  const R = RANGE, rampMs = setV / slope;
  const t3 = rampMs + R.zeroMs, t4 = t3 + R.relayMs, t5 = t4 + R.calMs;
  const done = (totalMs, relay, cal, output, hazard) => ({
    rampMs, totalMs, relay, cal, output, hazard, consistent: relay === cal,
    actualV: output === 'on' ? mismatchVolts(setV, R[relay].voltPerCount, R[cal].voltPerCount) : 0,
    upAtMs: output === 'on' ? totalMs - rampMs : null,
  });
  if (failAt === 'none') return done(t5 + rampMs, 'high', 'high', 'on', 'none');
  if (policy === 'ignore') {
    if (failAt === 'zero') return done(t5 + rampMs, 'high', 'high', 'on', 'arc');
    if (failAt === 'relay') return done(t5 + rampMs, 'low', 'high', 'on', 'mismatch');
    return done(t5 + rampMs, 'high', 'low', 'on', 'mismatch');
  }
  if (policy === 'stay') return done(null, failAt === 'cal' ? 'high' : 'low', 'low', 'stuck', 'stuck');
  // safe：逾時後退回。繼電器已經動過（或不確定）的，要切回原檔位並讀回。
  if (failAt === 'zero') return done(rampMs + R.zeroTimeoutMs, 'low', 'low', 'off', 'none');
  if (failAt === 'relay') return done(t3 + R.relayTimeoutMs + R.relayMs, 'low', 'low', 'off', 'none');
  return done(t5 + R.relayMs, 'low', 'low', 'off', 'none');
}

/* ------------------------------------------------------------------ 過渡狀態的命令規則 */
export const STATES = { standby: '待機', starting: '啟動中', running: '運轉中', ranging: '換檔中', stopping: '停止中', clearing: '故障清除中', latched: '故障鎖住' };
export const COMMANDS = { setv: '設定電壓', on: '輸出開', off: '輸出關', range: '換檔', clear: '清除故障' };
export const REASONS = ['成功', '狀態不允許', '超出範圍', '上一筆未完成', '被保護鎖住'];
// 每一格只有一個答案；數字是拒絕的原因碼。檢查順序（鎖住 → 狀態 → 未完成）已經寫進這張表，範圍最後才查。
const RULES = {
  standby: { setv: 'accept', on: 'accept', off: 'accept', range: 'accept', clear: 1 },
  starting: { setv: 'queue', on: 3, off: 'accept', range: 3, clear: 1 },
  running: { setv: 'accept', on: 'accept', off: 'accept', range: 'accept', clear: 1 },
  ranging: { setv: 3, on: 3, off: 'accept', range: 3, clear: 1 },
  stopping: { setv: 'accept', on: 3, off: 'accept', range: 3, clear: 1 },
  clearing: { setv: 3, on: 3, off: 'accept', range: 3, clear: 3 },
  latched: { setv: 4, on: 4, off: 'accept', range: 4, clear: 'accept' },
};
const NEXT = {
  standby: { on: 'starting', range: 'ranging' },
  starting: { off: 'stopping' },
  running: { off: 'stopping', range: 'ranging' },
  ranging: { off: 'stopping' },
  latched: { clear: 'clearing' },
};
/** 一筆命令的回應：result 為 accept、queue 或 reject；code 是原因碼（0 表示沒有拒絕）；next 是之後的狀態。 */
export function commandRule({ state, cmd, value = 0, maxV = RANGE.low.maxV }) {
  const rule = RULES[state][cmd];
  if (typeof rule === 'number') return { result: 'reject', code: rule, next: state };
  if (cmd === 'setv' && (value < 0 || value > maxV)) return { result: 'reject', code: 2, next: state };
  return { result: rule, code: 0, next: rule === 'accept' ? NEXT[state]?.[cmd] ?? state : state };
}
export const ruleCells = (states, commands) => states * commands;
/** 排隊的命令：等了多久、還剩多少有效時間、是否已過期。 */
export function queuedCommand({ receivedMs, validMs, doneMs }) {
  const waitMs = doneMs - receivedMs;
  return { waitMs, leftMs: validMs - waitMs, expired: waitMs > validMs };
}

/* ------------------------------------------------------------------ 心跳與世代 */
export const HB_CHECK_MS = 1;
export const heartbeatTimeout = (periodMs, misses, marginMs) => misses * periodMs + marginMs;
/**
 * 心跳逾時。worstMs：從最後一筆心跳算起最慢多久判定；bestMs：對方在下一筆之前一刻當掉，從當掉算起最快多久判定；
 * tolerated：對方最多晚 jitterMs 送出時，撐得過連續掉幾筆（−1 表示沒有掉包也會誤判）。
 */
export function heartbeat({ periodMs, misses, marginMs, jitterMs = 0, checkMs = HB_CHECK_MS }) {
  const timeoutMs = heartbeatTimeout(periodMs, misses, marginMs);
  return {
    timeoutMs, worstMs: timeoutMs + checkMs, bestMs: timeoutMs - periodMs,
    tolerated: Math.floor((timeoutMs - jitterMs) / periodMs + 1e-9) - 1,
  };
}
/** 最慢偵測時間不超過 limitMs 時，n 最大可以取多少。 */
export const maxMisses = (limitMs, periodMs, marginMs, checkMs = HB_CHECK_MS) => Math.floor((limitMs - marginMs - checkMs) / periodMs + 1e-9);
/** 收到一筆訊息：依世代與序號決定怎麼處理。link 是目前連線的 { generation, lastSeq }。 */
export function acceptMessage({ generation, sequence }, link) {
  if (generation < link.generation) return 'old-generation';
  if (generation > link.generation) return 'new-generation';
  return sequence > link.lastSeq ? 'accept' : 'stale';
}

/* ------------------------------------------------------------------ 交流輸入資格 */
export const AC = { halfMs: 10, nIn: 10, mOut: 2, vLow: 180, vHigh: 264, fLow: 47, fHigh: 63, dutyLow: 0.45, dutyHigh: 0.55 };
export const freqFromTicks = (ticks, tickUs = 1) => 1e6 / (ticks * tickUs);
/** 弦波帶直流偏移（偏移 ÷ 峰值 = ratio）時，正半週佔整個週期的比例。 */
export const offsetDuty = (ratio) => 0.5 + Math.asin(ratio) / Math.PI;
export const halfCycleOk = ({ vrms, hz, duty }) => vrms >= AC.vLow && vrms <= AC.vHigh && hz >= AC.fLow && hz <= AC.fHigh && duty >= AC.dutyLow && duty <= AC.dutyHigh;
/** 連續 n 次合格才變成正常、連續 m 次不合格才變成異常。回傳每一次結算後的狀態。 */
export function qualifyTrace(results, { n = AC.nIn, m = AC.mOut, start = false } = {}) {
  let state = start, good = 0, bad = 0;
  return results.map((ok) => {
    if (ok) { good += 1; bad = 0; } else { bad += 1; good = 0; }
    if (!state && good >= n) state = true;
    if (state && bad >= m) state = false;
    return state;
  });
}
/** 直流鏈可用能量（焦耳）與定功率負載下的保持時間（毫秒）。 */
export const busEnergy = (capUf, v0 = PSU.busV, vMin = PSU.busMinV) => 0.5 * capUf * 1e-6 * (v0 * v0 - vMin * vMin);
export const holdupMs = (capUf, powerW, v0 = PSU.busV, vMin = PSU.busMinV) => busEnergy(capUf, v0, vMin) / powerW * 1000;
export const busAfterMs = (capUf, powerW, ms, v0 = PSU.busV) => Math.sqrt(Math.max(0, v0 * v0 - 2 * powerW * (ms / 1000) / (capUf * 1e-6)));
/**
 * 一次瞬斷：直流鏈欠壓、輸入異常宣告與瞬斷結束，誰先到。每半週結算一次，連續 m 次不合格才宣告。
 * 瞬斷不會剛好從半週起點開始，所以只用兩個保守的界線：
 *   worstMs = (m + 1) 個半週：瞬斷這麼長一定被宣告，而且宣告不會比這更晚（第一個半週可能只缺一小段，還算合格）。
 *   rideMs  = (m − 2) 個半週：不超過這個長度的瞬斷最多碰到 m − 1 次結算，一定不會被宣告（m ≤ 2 時沒有這種保證）。
 *             只考慮電壓有效值這一項；頻率與對稱的量測若也被瞬斷打亂，還會多影響一次結算。
 * outcome：ride（一定撐過）、maybe（可能宣告，直流鏈沒有欠壓）、declared（一定先宣告）、uv（欠壓可能先到）。
 */
export function acQualify({ dropMs, m, powerW, capUf, halfMs = AC.halfMs }) {
  const holdMs = holdupMs(capUf, powerW), worstMs = (m + 1) * halfMs, rideMs = Math.max(0, m - 2) * halfMs;
  const dischargeMs = Math.min(dropMs, holdMs);
  const eps = 1e-9; // 36 ms 這類整數結果會帶浮點尾數
  const outcome = dropMs <= holdMs + eps && (dropMs === 0 || dropMs <= rideMs) ? 'ride'
    : worstMs <= holdMs + eps ? (dropMs >= worstMs ? 'declared' : 'maybe')
      : dropMs > holdMs + eps ? 'uv' : 'maybe';
  return { holdMs, worstMs, rideMs, dischargeMs, endV: busAfterMs(capUf, powerW, dischargeMs), marginMs: holdMs - worstMs, outcome };
}

/* ------------------------------------------------------------------ 故障資料管線 */
/** 去彈跳：連續 n 次才算。誤報率假設每次誤判互相獨立，只是粗估。pFalse 是 0 到 1 的機率。 */
export function debounce({ n, periodMs, pFalse }) {
  const falsePerHour = 3.6e6 / periodMs * pFalse ** n;
  return { worstMs: n * periodMs, bestMs: (n - 1) * periodMs, falsePerHour, hoursBetween: 1 / falsePerHour };
}
/** 鎖存中的故障 [{ name, seq }]：序號最小的是第一個故障。 */
export const firstFault = (latched) => latched.reduce((first, f) => (first === null || f.seq < first.seq ? f : first), null);
/** 回報順序：第一個故障（關機原因）最先，其餘依序號。不改動傳入的陣列。 */
export const reportOrder = (latched) => [...latched].sort((a, b) => a.seq - b.seq).map((f) => f.name);
/** 節流：每 slotMs 送一筆，排在第 position 位（從 1 算起）的訊息何時送出。 */
export const reportAtMs = (position, slotMs) => position * slotMs;

/* ------------------------------------------------------------------ FMEA */
export const RPN_LIMIT = 100, SEVERITY_LIMIT = 9;
export const rpn = (s, o, d) => s * o * d;
export const needsAction = ({ s, o, d }) => rpn(s, o, d) >= RPN_LIMIT || s >= SEVERITY_LIMIT;
/** 對策後重新評分。detect：加一道獨立偵測，難檢度降到 2；prevent：發生度減半（進位）；both：兩者都做。 */
export function fmeaAfter({ s, o, d, action = 'none' }) {
  const after = {
    s,
    o: action === 'prevent' || action === 'both' ? Math.max(1, Math.ceil(o / 2)) : o,
    d: action === 'detect' || action === 'both' ? Math.min(d, 2) : d,
  };
  const before = rpn(s, o, d), now = rpn(after.s, after.o, after.d);
  return { before, after, rpn: now, dropPct: (before - now) / before * 100, needed: needsAction({ s, o, d }), stillNeeded: needsAction(after), severe: s >= SEVERITY_LIMIT };
}

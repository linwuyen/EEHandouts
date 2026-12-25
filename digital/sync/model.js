// 並聯、同步與輸出波形章的計算模型。純函式：不碰 DOM、不讀時間、不用亂數。
// 例子是一台「教學虛構的可程式交流電源」，常數都放在 UNIT，不代表任何實機。

export const UNIT = {
  vRms: 230,        // 例題常用的輸出電壓（V rms）
  iRms: 13,         // 單機額定電流（A rms）
  vPeakMax: 425,    // 單機能輸出的最大瞬間電壓（V）
  tsUs: 50,         // 控制週期（µs）
  relayMs: 15,      // 並聯繼電器的動作時間（ms）
};

const rad = (deg) => deg * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* ---------------------------------------------------------------- 01 下垂均流 */

/** 兩台電源並聯，各自的輸出電壓隨電流下垂：V = Vset − Rd × I。 */
export function droopShare({ v1, v2, rd1, rd2, load }) {
  // 節點電壓 V 滿足 (v1 − V)/rd1 + (v2 − V)/rd2 = load
  const v = (v1 / rd1 + v2 / rd2 - load) / (1 / rd1 + 1 / rd2);
  const i1 = (v1 - v) / rd1, i2 = (v2 - v) / rd2;
  return { v, i1, i2, circulating: Math.min(i1, i2) < 0 ? Math.abs(Math.min(i1, i2)) : 0 };
}

/** 恆功率負載在工作點的增量電阻：dV/dI = −V/I = −V²/P（Ω，負值）。 */
export const cplIncrementalOhm = ({ v, p }) => -v * v / p;

/* ---------------------------------------------------------------- 02 並聯投入 */

/** 合閘瞬間兩台的向量電壓差與穩態衝擊電流（rms）。thetaDeg 為相位差。 */
export function closeInrush({ v1, v2, thetaDeg, zLoop }) {
  const dv = Math.sqrt(Math.max(0, v1 * v1 + v2 * v2 - 2 * v1 * v2 * Math.cos(rad(thetaDeg))));
  return { dv, amps: dv / zLoop };
}

/** 衝擊電流不超過 limitA 所允許的相位差（±度）。v2 省略時兩台電壓大小相同；
 *  由 v² + v2² − 2·v·v2·cos θ = (limitA·zLoop)² 解出。光是大小差就超過上限時回傳 0。 */
export function phaseWindowDeg({ v, v2 = v, zLoop, limitA }) {
  const dvMax = limitA * zLoop, dMag = v2 - v;
  return 2 * deg(Math.asin(Math.sqrt(clamp((dvMax * dvMax - dMag * dMag) / (4 * v * v2), 0, 1))));
}

/** 頻率差 dfHz 之下，相位差停留在 ±thetaDeg 窗內的時間（秒）。 */
export const windowTimeS = ({ thetaDeg, dfHz }) => 2 * thetaDeg / (360 * dfHz);

/** 繼電器動作期間相位差滑過的角度：發令要提前這麼多度。 */
export const leadAngleDeg = ({ dfHz, relayMs }) => 360 * dfHz * relayMs / 1000;

/* ---------------------------------------------------------------- 03 數位鎖相 */

/** 二階鎖相迴路的增益。誤差以「圈」為單位、修正量為 Hz 時，Kp = 2ζωn、Ki = ωn²。 */
export function pllGains({ fnHz, zeta = 0.707 }) {
  const wn = 2 * Math.PI * fnHz;
  return { kp: 2 * zeta * wn, ki: wn * wn, settleS: 4 / (zeta * wn) };
}

/** 外部訊號的相位突然跳 jumpDeg 之後的反應。每個輸入週期更新一次（updateHz）。
 *  slewHzPerS 為頻率修正的速度上限；被限制的那一拍，積分器不累加（條件積分）。 */
export function pllStep({ fnHz, zeta = 0.707, jumpDeg, slewHzPerS = Infinity, updateHz = 50, seconds = 4 }) {
  const { kp, ki } = pllGains({ fnHz, zeta });
  const T = 1 / updateHz, maxStep = slewHzPerS * T;
  let err = jumpDeg / 360, integ = 0, dev = 0, peakDevHz = 0, lastOutside = 0;
  const points = [];
  const steps = Math.round(seconds * updateHz);
  for (let n = 0; n <= steps; n++) {
    const t = n * T;
    points.push({ t, errDeg: err * 360, devHz: dev });
    if (Math.abs(err * 360) > 1) lastOutside = t;
    const tryInteg = integ + ki * err * T;
    const want = kp * err + tryInteg;
    const step = clamp(want - dev, -maxStep, maxStep);
    if (step === want - dev) integ = tryInteg;
    dev += step;
    peakDevHz = Math.max(peakDevHz, Math.abs(dev));
    err -= dev * T;
  }
  const settled = lastOutside < steps * T;
  return { points, peakDevHz, settleS: settled ? lastOutside + T : seconds, settled, firstStepHz: points[1].devHz };
}

/** 保持最後頻率（holdover）時，殘留頻率誤差累積出的相位偏移（度）。 */
export const holdoverDriftDeg = ({ dfHz, seconds }) => 360 * dfHz * seconds;

/* ---------------------------------------------------------------- 04 起始與停止相位 */

/** 變壓器在電壓相位 alphaDeg 投入。磁通以穩態峰值為 1：φ(θ) = r + cos α − cos(θ + α)。 */
export function fluxAtClose({ alphaDeg, remanence = 0 }) {
  const offset = remanence + Math.cos(rad(alphaDeg));
  return { offset, peak: 1 + Math.abs(offset) };
}
export const fluxWave = ({ alphaDeg, remanence = 0, thetaDeg }) =>
  remanence + Math.cos(rad(alphaDeg)) - Math.cos(rad(thetaDeg + alphaDeg));

/** 收到關閉命令時相位在 nowDeg，要等到 stopDeg 才關：等待時間（ms）。 */
export function stopWaitMs({ nowDeg, stopDeg, fHz }) {
  const ahead = (((stopDeg - nowDeg) % 360) + 360) % 360;
  return ahead / 360 / fHz * 1000;
}

/** 角度換成相位累加器的值。 */
export const phaseWord = (degrees, bits = 32) => Math.round(degrees / 360 * 2 ** bits) % 2 ** bits;

/** 每一個控制週期，相位前進幾度。 */
export const phaseStepDeg = ({ fHz, tsUs }) => 360 * fHz * tsUs / 1e6;

/* ---------------------------------------------------------------- 05 多台同步 */

/** 共同觸發的最大時間差：一個控制週期，加上觸發線逐台傳遞的延遲。 */
export function triggerSkew({ tsUs, propUs, units, fHz }) {
  const dtUs = tsUs + propUs * (units - 1);
  return { dtUs, phaseDeg: 360 * fHz * dtUs / 1e6 };
}

/* ---------------------------------------------------------------- 06 跨板閉迴路 */

/** 端到端延遲（µs）：取樣等待 + 傳輸 + 計算 + PWM 更新。 */
export const loopDelayUs = ({ waitUs, linkUs, calcUs, pwmUs }) => waitUs + linkUs + calcUs + pwmUs;

/** 純延遲在頻率 fcHz 造成的相位損失（度）。 */
export const phaseLossDeg = ({ fcHz, delayUs }) => 360 * fcHz * delayUs / 1e6;

/** 願意讓延遲吃掉 budgetDeg 度時，交越頻率的上限（Hz）。 */
export const maxCrossoverHz = ({ budgetDeg, delayUs }) => budgetDeg / (360 * delayUs / 1e6);

/* ---------------------------------------------------------------- 07 任意波形 */

/** 一個週期的波形表（峰值為 1）。pulse 是寬度占 duty 的正負窄脈衝。 */
export function waveTable(kind, n = 1024, duty = 0.25) {
  return Array.from({ length: n }, (_, k) => {
    const x = k / n, s = Math.sin(2 * Math.PI * x);
    if (kind === 'square') return x < 0.5 ? 1 : -1;
    if (kind === 'triangle') return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4;
    if (kind === 'halfwave') return Math.max(0, s);
    if (kind === 'pulse') return x < duty / 2 ? 1 : x >= 0.5 && x < 0.5 + duty / 2 ? -1 : 0;
    return s;
  });
}

/** 波形表的峰值、直流成分、RMS 與峰值因數；Ac 結尾的是去掉直流之後的值。 */
export function tableStats(samples) {
  const n = samples.length;
  const dc = samples.reduce((a, b) => a + b, 0) / n;
  const rms = Math.sqrt(samples.reduce((a, b) => a + b * b, 0) / n);
  const peak = samples.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  const rmsAc = Math.sqrt(Math.max(0, rms * rms - dc * dc));
  const peakAc = samples.reduce((a, b) => Math.max(a, Math.abs(b - dc)), 0);
  return { dc, rms, peak, cf: rms > 0 ? peak / rms : 0, rmsAc, peakAc, cfAc: rmsAc > 0 ? peakAc / rmsAc : 0 };
}

/** 同樣的 RMS，需要多少峰值；以及峰值上限之下，最多能出多少 RMS。 */
export const peakNeeded = ({ rms, cf }) => rms * cf;
export const maxRmsFor = ({ peakLimit, cf }) => peakLimit / cf;

/* ---------------------------------------------------------------- 08 輸出序列 */

export const SEQ = { tickMs: 1, vMax: 300, fMin: 15, fMax: 1000, slewMax: 5000, totalMaxMs: 600000, maxSteps: 100 };

/** 把使用者的步驟編譯成固定格式的表。steps: [{ v, f, rampMs, dwellMs }]；startV 為序列開始前的電壓。
 *  成功回傳 { ok: true, table, totalMs }；失敗回傳 { ok: false, step（從 1 起算）, reason }。 */
export function compileSequence(steps, { startV = 0, limits = SEQ } = {}) {
  if (!steps.length || steps.length > limits.maxSteps) return { ok: false, step: 0, reason: 'count' };
  const table = [];
  let from = startV, totalMs = 0;
  for (let k = 0; k < steps.length; k++) {
    const s = steps[k], fail = (reason) => ({ ok: false, step: k + 1, reason });
    if (!(s.v >= 0 && s.v <= limits.vMax)) return fail('voltage');
    if (!(s.f >= limits.fMin && s.f <= limits.fMax)) return fail('frequency');
    if (!(s.rampMs >= 0 && s.dwellMs >= 0) || s.rampMs + s.dwellMs < limits.tickMs) return fail('time');
    const rampTicks = Math.round(s.rampMs / limits.tickMs), dwellTicks = Math.round(s.dwellMs / limits.tickMs);
    const span = Math.abs(s.v - from);
    if (span > 0 && (rampTicks === 0 || span / (rampTicks * limits.tickMs / 1000) > limits.slewMax)) return fail('slew');
    table.push({ from, target: s.v, f: s.f, rampTicks, dwellTicks, perTick: rampTicks ? (s.v - from) / rampTicks : 0 });
    totalMs += (rampTicks + dwellTicks) * limits.tickMs;
    if (totalMs > limits.totalMaxMs) return fail('total');
    from = s.v;
  }
  return { ok: true, table, totalMs };
}

/** 電壓變化 span 伏特時，斜率上限允許的最短斜坡拍數。 */
export const minRampTicks = ({ spanV, limits = SEQ }) => Math.ceil(spanV / limits.slewMax * 1000 / limits.tickMs);

/* ---------------------------------------------------------------- 09 外加類比訊號 */

/** 整數一階低通跑 n 拍。scaled 為 false：y += (x − y) >> k；為 true：狀態放大 2^k 倍儲存。
 *  右移用向下取整（算術右移）。every > 0 時每隔 every 拍記錄一點。 */
export function iirRun({ x, y0, k, n, scaled, every = 0 }) {
  const shift = (v) => Math.floor(v / 2 ** k);
  let y = y0, acc = y0 * 2 ** k;
  const points = every ? [[0, y0]] : [];
  for (let i = 1; i <= n; i++) {
    if (scaled) { acc += x - shift(acc); y = shift(acc); }
    else y += shift(x - y);
    if (every && i % every === 0) points.push([i, y]);
  }
  return { y, error: x - y, points };
}

/** 直接右移的寫法，從下方接近時最多卡住幾個計數。 */
export const iirDeadCounts = (k) => 2 ** k - 1;

/** 時間常數約為 2^k 個取樣週期（ms）；截止頻率約 1 / (2π τ)（Hz）。 */
export const iirTauMs = ({ k, tsUs }) => 2 ** k * tsUs / 1000;
export const iirCutoffHz = ({ k, tsUs }) => 1 / (2 * Math.PI * 2 ** k * tsUs / 1e6);

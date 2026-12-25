// 單相變流器章的計算模型。純函式：不碰畫面、不讀時間、不用亂數。
// 單位一律用 SI（V、A、H、F、Hz、秒）；角度的參數名稱以 Deg 結尾時才是「度」。
// 所有數字都是教學用的簡化模型，不代表任何實機。

const TAU = 2 * Math.PI;
const rad = (deg) => deg * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;

/* ------------------------------------------------------------------ 01 正弦 PWM */

/** 電感漣波電流（峰對峰）。u 是瞬時命令（瞬時輸出電壓 ÷ Vdc），−1 到 +1。
 *  假設一個開關週期內濾波電容電壓不變、電感值固定。 */
export function rippleBipolar({ vdc, l, fsw, u }) {
  return vdc * (1 - u * u) / (2 * l * fsw);
}
export function rippleUnipolar({ vdc, l, fsw, u }) {
  const a = Math.abs(u);
  return vdc * a * (1 - a) / (2 * l * fsw);
}
/** 一個交流週期內的最大漣波。單極性在 |u| = 0.5 最大；m < 0.5 時到不了，改用 |u| = m。 */
export function rippleMax({ vdc, l, fsw, m, mode }) {
  if (mode === 'bipolar') return vdc / (2 * l * fsw);
  const a = Math.min(0.5, Math.abs(m));
  return vdc * a * (1 - a) / (2 * l * fsw);
}

/* ------------------------------------------------------------------ 02 調變指數 */

/** 基波振幅 ÷ Vdc。m ≤ 1 是線性區；m > 1 時把開關平均掉，輸出是削頂的正弦波。 */
export function fundamentalGain(m) {
  const a = Math.abs(m);
  if (a <= 1) return a;
  return (2 / Math.PI) * (a * Math.asin(1 / a) + Math.sqrt(1 - 1 / (a * a)));
}
/** 削頂正弦波 clip(m·sinθ, ±1) 的第 n 次諧波振幅（÷ Vdc），數值積分。 */
export function clippedHarmonic(m, n, steps = 3600) {
  let sum = 0;
  for (let k = 0; k < steps; k++) {
    const th = (k + 0.5) / steps * TAU;
    const v = Math.max(-1, Math.min(1, m * Math.sin(th)));
    sum += v * Math.sin(n * th);
  }
  return 2 * sum / steps;
}
/** 線性區輸出有效值 = m·Vdc/√2；過調變時用削頂後的基波。 */
export const outputRms = ({ vdc, m }) => fundamentalGain(m) * vdc / Math.SQRT2;
/** 要輸出 vrms（有效值）所需的最低直流電壓；mMax 是允許的最大調變指數。 */
export const requiredVdc = ({ vrms, mMax = 1 }) => Math.SQRT2 * vrms / mMax;
/** 方波的基波振幅。 */
export const squareFundamental = (vdc) => 4 * vdc / Math.PI;

/* ------------------------------------------------------------------ 03 死區 */

/** 死區造成的平均電壓誤差。leg：單一橋臂；bridge：全橋輸出（兩個橋臂相加）。 */
export function deadtimeError({ vdc, td, fsw }) {
  const leg = vdc * td * fsw;
  return { leg, bridge: 2 * leg };
}
/** 方波（振幅 e）的第 n 次諧波振幅；n 為偶數時是 0。 */
export const squareHarmonic = (e, n) => (n % 2 ? 4 * e / (n * Math.PI) : 0);

const deadZone = (x, w) => (Math.abs(x) > w ? x - w * Math.sign(x) : 0);
/** 電阻負載下的平均輸出電壓（電流與電壓同相，所以誤差跟著輸出的正負號）。
 *  comp：'off' 不補償；'ideal' 完全抵消；'late' 過零後的 lateDeg 度內仍用上半週的方向（補錯，誤差變兩倍）。 */
export function deadtimeOutput({ amp, err, thetaDeg, comp = 'off', lateDeg = 0 }) {
  const u = amp * Math.sin(rad(thetaDeg));
  if (comp === 'ideal') return u;
  if (comp === 'late') {
    const sinceCross = ((thetaDeg % 180) + 180) % 180;
    return sinceCross < lateDeg ? deadZone(u, 2 * err) : u;
  }
  return deadZone(u, err);
}
/** 一個週期的波形取樣後，第 n 次諧波的振幅（正弦與餘弦分量合成）。fn(thetaDeg) 回傳瞬時值。 */
export function harmonicAmplitude(fn, n, steps = 1440) {
  let a = 0, b = 0;
  for (let k = 0; k < steps; k++) {
    const d = (k + 0.5) / steps * 360, v = fn(d);
    a += v * Math.cos(n * rad(d)); b += v * Math.sin(n * rad(d));
  }
  return 2 * Math.hypot(a, b) / steps;
}

/* ------------------------------------------------------------------ 04 LC 濾波器 */

/** LC 的共振（截止）頻率與特性阻抗。 */
export function lcResonance({ l, c }) {
  return { f0: 1 / (TAU * Math.sqrt(l * c)), z0: Math.sqrt(l / c) };
}
/** 橋輸出到電容電壓的增益大小。r 與電感串聯（寄生電阻加虛擬電阻），load 與電容並聯（Infinity = 無載）。
 *  H = 1 / [(1 + r/R − ω²LC) + jω(rC + L/R)] */
export function lcGain({ l, c, r = 0, load = Infinity, f }) {
  const w = TAU * f, g = Number.isFinite(load) ? 1 / load : 0;
  const re = 1 + r * g - w * w * l * c, im = w * (r * c + l * g);
  return 1 / Math.hypot(re, im);
}
/** 共振的尖銳程度：1/Q = r/Z0 + Z0/R。 */
export function lcQ({ l, c, r = 0, load = Infinity }) {
  const z0 = Math.sqrt(l / c);
  const inv = r / z0 + (Number.isFinite(load) ? z0 / load : 0);
  return inv > 0 ? 1 / inv : Infinity;
}
/** 三角波電流（峰對峰 di、頻率 f）在電容上造成的電壓漣波（峰對峰）。 */
export const capRipple = ({ di, c, f }) => di / (8 * c * f);
export const toDb = (x) => 20 * Math.log10(x);

/* ------------------------------------------------------------------ 05 電壓迴路 */

/** 追正弦命令的穩態誤差。把迴路近似成在 fc 穿越、斜率 −20 dB/decade：T(jω1) = −j·boost·fc/f1。
 *  boost 是控制器在 f1 額外提供的增益倍數（PR 的諧振項）。 */
export function trackingError({ fc, f1, boost = 1 }) {
  const t = boost * fc / f1;                 // |T|
  const mag = t / Math.hypot(1, t);          // |Vo/R|
  return { loopGain: t, gain: mag, ampError: mag - 1, phaseLagDeg: deg(Math.atan(1 / t)), errorRatio: 1 / Math.hypot(1, t) };
}
/** 帶寬度的 PR 控制器 Kp + 2·Kr·ωc·s / (s² + 2·ωc·s + ω0²) 在頻率 f 的增益大小。 */
export function prGain({ kp, kr, fcBand, f0, f }) {
  const w = TAU * f, w0 = TAU * f0, wc = TAU * fcBand;
  // 諧振項 = (j·2·Kr·ωc·ω) / ((ω0² − ω²) + j·2·ωc·ω)
  const dr = w0 * w0 - w * w, di = 2 * wc * w, n = 2 * kr * wc * w;
  const den = dr * dr + di * di;
  const re = kp + n * di / den, im = n * dr / den;
  return Math.hypot(re, im);
}
/** LC 濾波器從輸出端看進去的開迴路阻抗大小（L 與 C 並聯），忽略電阻。 */
export function outputImpedance({ l, c, f }) {
  const w = TAU * f;
  return Math.abs(w * l / (1 - w * w * l * c));
}

/* ------------------------------------------------------------------ 06 併網 */

/** 有功、無功與視在功率。phiDeg 是電流落後電網電壓的角度；送出為正。 */
export function gridPQ({ v, i, phiDeg }) {
  const s = v * i, p = s * Math.cos(rad(phiDeg)), q = s * Math.sin(rad(phiDeg));
  return { p, q, s, pf: Math.cos(rad(phiDeg)) };
}
/** 變流器需要輸出的基波電壓（有效值）與相對電網的角度：Vinv = Vg + jωL·I。 */
export function inverterVoltage({ v, i, phiDeg, l, f }) {
  const x = TAU * f * l * i;
  const re = v + x * Math.sin(rad(phiDeg)), im = x * Math.cos(rad(phiDeg));
  return { drop: x, mag: Math.hypot(re, im), angleDeg: deg(Math.atan2(im, re)) };
}
/** LCL 濾波器的共振頻率。 */
export const lclResonance = ({ l1, l2, c }) => Math.sqrt((l1 + l2) / (l1 * l2 * c)) / TAU;

/* ------------------------------------------------------------------ 07 直流鏈 */

/** 直流鏈二倍頻漣波（小漣波近似）。power 用視在功率也成立。f 是線頻率。 */
export function dcLinkRipple({ power, c, vdc, f }) {
  const pp = power / (TAU * f * c * vdc);
  return { pp, amp: pp / 2, valley: vdc - pp / 2, energy: power / (TAU * f) };
}
/** 某一瞬間的漣波電壓（相對平均值）。t = 0 是電網電壓過零。 */
export const dcLinkWave = ({ power, c, vdc, f, t }) => power / (2 * TAU * f * c * vdc) * Math.sin(2 * TAU * f * t);
/** 電壓迴路（近似純比例、穿越頻率 fc）把二倍頻漣波帶進電流振幅命令後，三次諧波電流佔基波的比例。 */
export function thirdFromVoltageLoop({ fc, f }) {
  const k = fc / (2 * f);
  return { k, third: (k / 2) / (1 - k / 2) };
}
/** 功率不平衡 dp（進多於出為正）持續 t 秒後的直流鏈電壓，用能量守恆精確計算。 */
export const dcLinkAfter = ({ c, v0, dp, t }) => Math.sqrt(Math.max(0, v0 * v0 + 2 * dp * t / c));

/* ------------------------------------------------------------------ 08 鎖相迴路 */

/** 二階 PLL 的增益（相位偵測增益正規化為 1）。fn 是自然頻率（Hz）。 */
export function pllGains({ fn, zeta }) {
  const wn = TAU * fn;
  return { wn, kp: 2 * zeta * wn, ki: wn * wn, settle: 4 / (zeta * wn) };
}
/** 線性化閉迴路 (Kp·s + Ki)/(s² + Kp·s + Ki) 在頻率 f 的增益大小。 */
export function pllClosedLoopGain({ fn, zeta, f }) {
  const { kp, ki } = pllGains({ fn, zeta }), w = TAU * f;
  return Math.hypot(ki, kp * w) / Math.hypot(ki - w * w, kp * w);
}
/** 固定延遲四分之一個「額定」週期時，實際頻率 f 下得到的相位（度）。 */
export const quarterDelayPhaseDeg = ({ fNom, f }) => 90 * f / fNom;

/** PLL 時域模擬（尤拉法，固定步長）。t = 0 時已鎖定，同一瞬間發生事件：
 *  event 'jump'：電網相位跳 jumpDeg 度；'freq'：電網頻率改變 dfHz。
 *  pd 'dq'：正交型相位偵測 sin(θg − θ̂)；'mult'：乘法型，多一項 sin(θg + θ̂)（二倍頻）。 */
export function pllSim({ fn, zeta, event = 'jump', jumpDeg = 30, dfHz = 1, pd = 'dq', f1 = 60, ms = 200, dt = 5e-5 }) {
  const { kp, ki } = pllGains({ fn, zeta }), w1 = TAU * f1;
  const steps = Math.round(ms / 1000 / dt);
  let est = 0, integ = 0, peakDeg = 0, peakHz = 0, lastOut = 0, lo = Infinity, hi = -Infinity;
  const points = [], band = 1; // 「回到鎖定」的門檻：1 度
  for (let k = 0; k <= steps; k++) {
    const t = k * dt;
    const grid = event === 'jump' ? w1 * t + rad(jumpDeg) : (w1 + TAU * dfHz) * t;
    const errRad = grid - est;
    const detect = Math.sin(errRad) + (pd === 'mult' ? Math.sin(grid + est) : 0);
    const dw = kp * detect + integ;
    const eDeg = deg(errRad);
    if (k % 20 === 0) points.push([t * 1000, eDeg]);
    peakDeg = Math.max(peakDeg, Math.abs(eDeg));
    peakHz = Math.max(peakHz, Math.abs(dw) / TAU);
    if (Math.abs(eDeg) > band) lastOut = t;
    if (t >= (ms - 50) / 1000) { lo = Math.min(lo, eDeg); hi = Math.max(hi, eDeg); }
    integ += ki * detect * dt;
    est += (w1 + dw) * dt;
  }
  const settled = lastOut < (ms - 5) / 1000;
  return { points, peakDeg, peakHz, settled, settleMs: lastOut * 1000, jitterDeg: (hi - lo) / 2, kp, ki };
}

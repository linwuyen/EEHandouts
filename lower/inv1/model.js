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

/* ------------------------------------------------------------------ 05 補充：比例、PI 與比例諧振的對照 */

/** 三種控制器追正弦命令的穩態誤差（相量法）。假設內迴路理想、負載電流已經前饋，
 *  電壓迴路是「比例項在 fc 穿越的積分器」：誤差 ÷ 命令 = s ÷ (s + ωc·G(s))，s = jω。
 *  PI 的積分轉折頻率是 fc/10；諧振項用 prGain 的同一組寫法，中心頻率 f0、增益 kr、寬度 fcBand。
 *  回傳誤差比例（ratio）與相位（弧度）。 */
export function trackingCompare({ fc, f, f0 = 60, kr = 100, fcBand = 0.5 }) {
  const wc = TAU * fc, w = TAU * f, w0 = TAU * f0, wb = TAU * fcBand;
  const error = (re, im) => {                 // G = re + j·im
    const dRe = wc * re, dIm = w + wc * im;   // 分母 jω + ωc·G
    return { ratio: w / Math.hypot(dRe, dIm), phase: Math.PI / 2 - Math.atan2(dIm, dRe) };
  };
  const dr = w0 * w0 - w * w, di = 2 * wb * w, n = 2 * kr * wb * w, den = dr * dr + di * di;
  return { p: error(1, 0), pi: error(1, -wc / 10 / w), pr: error(1 + n * di / den, n * dr / den) };
}

/* ------------------------------------------------------------------ 09 換方向 */

export const FRONT = { vRms: 220, hz: 60, l: 3e-3, r: 0.1, vdc: 400, c: 1e-3, ovp: 450, iMax: 25 };

/** 功率突然少了 dp（或突然送回來）之後，直流鏈從 v0 升到 v1 要多久（秒），能量守恆。 */
export const busRiseTime = ({ c, v0, v1, dp }) => c * (v1 * v1 - v0 * v0) / (2 * dp);

/** 雙迴路平均模型：市電 — 電感 — H 橋 — 直流鏈電容 — 後級。
 *  before / after 是後級的功率（W）：正是用電，負是送回來。t = 0 時從 before 換成 after。
 *  模型內部以「從電網吸進來」的電流為正；回傳的 gridP 依本章約定，送往電網為正。
 *  電流迴路：1 kHz 穿越的比例諧振，加電網電壓前饋，算出的電壓晚一拍生效。電壓迴路：PI，比例項在 busHz 穿越。 */
export function reverseRun({ busHz = 8, before = 1000, after = -1000, canReturn = true, feedforward = false }) {
  const { vRms, hz, l, r, vdc, c, ovp, iMax } = FRONT, w = TAU * hz, peak = vRms * Math.SQRT2;
  const ts = 5e-5, sub = 5, h = ts / sub, pre = 12 / hz, end = 0.4;
  const kp = TAU * 1000 * l, kr = kp * 200, kv = TAU * busHz * c * vdc / vRms, kvi = kv * TAU * busHz / 4;
  const steps = Math.round((pre + end) / ts), at = Math.round(pre / ts), tail = Math.round(6 / hz / ts);
  let i = 0, bus = vdc, integ = feedforward ? 0 : before / vRms, x1 = 0, x2 = 0, vc = 0, trip = null;
  let busMax = 0, busMin = Infinity, sumP = 0, s1 = 0, c1 = 0, s3 = 0, c3 = 0;
  const points = [];
  for (let n = 0; n < steps; n++) {
    const t = n * ts, load = n < at ? before : after, a = w * t, vg = peak * Math.sin(a);
    const ev = vdc - bus, lo = canReturn ? -iMax : 0;
    const want = kv * ev + integ + (feedforward ? load / vRms : 0);
    if (!((want > iMax && ev > 0) || (want < lo && ev < 0))) integ += kvi * ev * ts;
    const amp = Math.max(lo, Math.min(iMax, want));
    const e = amp * Math.SQRT2 * Math.sin(a) - i;
    x1 += (kr * e - w * x2) * ts; x2 += w * x1 * ts;
    if (n >= at) { busMax = Math.max(busMax, bus); busMin = Math.min(busMin, bus); }
    if (n % 10 === 0) points.push([(t - pre) * 1000, bus, i]);
    if (n >= steps - tail) {
      sumP += vg * i;
      s1 += i * Math.sin(a); c1 += i * Math.cos(a); s3 += i * Math.sin(3 * a); c3 += i * Math.cos(3 * a);
    }
    if (bus > ovp) { trip = t - pre; points.push([trip * 1000, bus, i]); break; } // 保護動作：關閉開關，之後不再計算
    const next = Math.max(-bus, Math.min(bus, vg - kp * e - x1));
    for (let k = 0; k < sub; k++) {
      i += (peak * Math.sin(w * (t + (k + 0.5) * h)) - vc - r * i) / l * h;
      bus = Math.max(1, bus + (vc * i - load) / (c * bus) * h);
    }
    vc = next;
  }
  const one = Math.hypot(s1, c1);
  return { points, trip, busMax, busMin, gridP: trip === null ? -sumP / tail : 0, third: trip === null && one > 1 ? Math.hypot(s3, c3) / one : 0 };
}

/** 開機過程的直流鏈電壓。order：'right' 照順序；'bypass' 電容沒充飽就短接充電電阻；
 *  'pll' 還沒鎖相就打開開關（與電網差 slipDeg 度）；'load' 充電電阻還在路上就接 load 瓦的負載。
 *  打開開關之前是二極體整流：電流只能往電容流，經過電感與充電電阻。打開之後用電壓目標的斜坡表示。 */
export function startupRun({ order = 'right', rCharge = 47, slipDeg = 60, load = 1000 }) {
  const { vRms, hz, l, vdc, c } = FRONT, peak = vRms * Math.SQRT2, w = TAU * hz, h = 2e-5, end = 2;
  const early = 5.25 / hz;                     // 第六個週期的電壓峰值，電容還沒充飽
  let v = 0, i = 0, chargePeak = 0, bypassPeak = 0, ready = null, onAt = null, closeAt = order === 'bypass' ? early : Infinity, low = Infinity;
  const points = [];
  for (let k = 0; k <= Math.round(end / h); k++) {
    const t = k * h;
    if (k % 100 === 0) points.push([t * 1000, v]);
    if (ready === null && v >= 0.95 * peak) {
      ready = t;
      // 充飽後：等鎖相 0.1 秒，短接電阻，再過 0.05 秒才打開開關。沒等鎖相的做法是充飽就短接、打開。
      if (order === 'right') { closeAt = t + 0.1; onAt = t + 0.15; }
      if (order === 'pll') { closeAt = t; onAt = t + 0.05; }
    }
    if (onAt !== null && t >= onAt) break;
    const closed = t >= closeAt, draw = order === 'load' && t >= early ? load / Math.max(v, 50) : 0;
    i = Math.max(0, i + (Math.abs(peak * Math.sin(w * t)) - v - (closed ? 0.1 : rCharge) * i) / l * h);
    v = Math.max(0, v + (i - draw) / c * h);
    if (closed) bypassPeak = Math.max(bypassPeak, i); else chargePeak = Math.max(chargePeak, i);
    if (t > early) low = Math.min(low, v);
  }
  let loadAt = null, slope = 0;
  if (order === 'pll') {
    slope = 2 * peak * Math.abs(Math.sin(rad(slipDeg) / 2)) / l;   // 橋與電網的電壓差，最壞瞬間 ÷ L
    points.push([onAt * 1000, v], [end * 1000, v]);
  } else if (order === 'right') {
    const top = onAt + 0.3; loadAt = top + 0.1;
    points.push([onAt * 1000, v], [top * 1000, vdc], [loadAt * 1000, vdc]);
    for (let t = loadAt; t <= end; t += 0.001) points.push([t * 1000, vdc - dcLinkWave({ power: load, c, vdc, f: hz, t })]);
  }
  return { points, chargePeak, bypassPeak, ready, onAt, loadAt, early, slope, low, final: order === 'right' ? vdc : v };
}

/* ------------------------------------------------------------------ 10 看波形找原因 */

/** 有問題的電流，一個週期。x 是 0 到 1，正常峰值為 1；k 是嚴重程度（1 為預設）。 */
export function faultyCurrent(kind, x, k = 1) {
  const a = TAU * x, s = Math.sin(a);
  if (kind === 'clip') { const top = 1 - 0.22 * k; return Math.max(-top, Math.min(top, s)); }
  if (kind === 'bus') return s + 0.12 * k * (Math.cos(a) - Math.cos(3 * a));   // sin a × (1 + 0.24k·sin 2a)
  if (kind === 'late') return Math.sin(a - rad(25 * k));
  if (kind === 'dead') { const d = 0.15 * k; return Math.sign(s) * Math.max(0, Math.abs(s) - d); }
  if (kind === 'offset') return s + 0.2 * k;
  if (kind === 'ring') return s + 0.1 * k * Math.sin(21 * a);
  return s;
}
/** 從一個週期的波形量出幾個數字：平均值、基波落後角、三次與二十一次諧波比例、過零平台寬度。 */
export function measureCurrent(wave, n = 2520) {
  const sum = (order, fn) => { let r = 0; for (let j = 0; j < n; j++) r += wave((j + 0.5) / n) * fn(order * TAU * (j + 0.5) / n); return 2 * r / n; };
  const s1 = sum(1, Math.sin), c1 = sum(1, Math.cos), one = Math.hypot(s1, c1);
  const part = (order) => Math.hypot(sum(order, Math.sin), sum(order, Math.cos)) / one;
  let mean = 0, flat = 0, max = -Infinity, min = Infinity;
  for (let j = 0; j < n; j++) { const y = wave((j + 0.5) / n); mean += y / n; if (Math.abs(y) < 1e-9) flat++; max = Math.max(max, y); min = Math.min(min, y); }
  return { mean, lagDeg: -deg(Math.atan2(c1, s1)), third: part(3), high: part(21), flatDeg: flat / n * 180, max, min };
}

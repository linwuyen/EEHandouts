// 下冊 CH03 三相變流器：空間向量與 dq 控制。教學模型，純函式：不碰 DOM、不讀時間、不用亂數。
// 全章慣例：
//   · 三相量以餘弦表示，A 相在角度 0 時為正峰值；B 相落後 120 度，C 相超前 120 度。
//   · Clarke 轉換採「振幅不變」形式（係數 2/3）：平衡三相轉換後的向量長度等於相量的峰值。
//   · Park 轉換的 d 軸對齊電壓向量：角度準確時 vd = 相電壓峰值、vq = 0。
//   · 電流以流出變流器為正；P = 1.5 (vd id + vq iq)，Q = 1.5 (vq id − vd iq)。
//   · 調變命令以 Vdc/2 為 1，載波範圍 −1 到 +1。
const SQRT3 = Math.sqrt(3);
const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// 本章共用的例子（教學設計的數字，不代表任何實機）。
export const BASE = Object.freeze({ vdc: 700, vPeak: 311, freq: 50, L: 0.002, R: 0.1, fs: 10000, iMax: 30 });

// ---------------------------------------------------------------- 座標轉換
/** 平衡三相瞬時值 [a, b, c]。thetaDeg 給負值就是反方向旋轉（負序）。 */
export function threePhase(amp, thetaDeg) {
  const t = rad(thetaDeg), s = (2 * Math.PI) / 3;
  return [amp * Math.cos(t), amp * Math.cos(t - s), amp * Math.cos(t + s)];
}
export function clarke([a, b, c]) {
  return { alpha: (2 / 3) * (a - b / 2 - c / 2), beta: (b - c) / SQRT3, zero: (a + b + c) / 3 };
}
export function park({ alpha, beta }, thetaDeg) {
  const c = Math.cos(rad(thetaDeg)), s = Math.sin(rad(thetaDeg));
  return { d: alpha * c + beta * s, q: -alpha * s + beta * c };
}
export function inversePark({ d, q }, thetaDeg) {
  const c = Math.cos(rad(thetaDeg)), s = Math.sin(rad(thetaDeg));
  return { alpha: d * c - q * s, beta: d * s + q * c };
}
export function inverseClarke({ alpha, beta }) {
  return [alpha, -alpha / 2 + (SQRT3 / 2) * beta, -alpha / 2 - (SQRT3 / 2) * beta];
}
export function abcToDq(abc, thetaDeg) {
  return park(clarke(abc), thetaDeg);
}

// ---------------------------------------------------------------- 三相橋與 SPWM
/** 線性範圍內的三相 SPWM 基波：極電壓（相對直流中點）與線電壓。 */
export function spwmOutput({ vdc, m }) {
  const phasePeak = (m * vdc) / 2, linePeak = SQRT3 * phasePeak;
  return { phasePeak, linePeak, lineRms: linePeak / Math.SQRT2 };
}
/** 兩種調變的線性上限（基波）。 */
export function linearLimit(vdc) {
  const of = (phasePeak) => ({ phasePeak, linePeak: SQRT3 * phasePeak, lineRms: (SQRT3 * phasePeak) / Math.SQRT2 });
  return { spwm: of(vdc / 2), svpwm: of(vdc / SQRT3), gain: 2 / SQRT3 };
}
/** 要輸出指定線電壓有效值，直流鏈至少要多高。 */
export function minVdc({ lineRms, method }) {
  const linePeak = lineRms * Math.SQRT2;
  return method === 'svpwm' ? linePeak : linePeak / (SQRT3 / 2);
}
/** 一個開關狀態 [A, B, C]（1 = 上管導通）對應的各種電壓。負載假設為平衡星形、中性點浮接。 */
export function switchState(bits, vdc) {
  const pole = bits.map((s) => (s ? vdc / 2 : -vdc / 2));
  const neutral = (pole[0] + pole[1] + pole[2]) / 3;
  const { alpha, beta } = clarke(pole);
  const mag = Math.hypot(alpha, beta);
  return {
    pole, neutral, phase: pole.map((v) => v - neutral),
    line: [pole[0] - pole[1], pole[1] - pole[2], pole[2] - pole[0]],
    alpha, beta, mag, angleDeg: mag < 1e-9 ? 0 : (deg(Math.atan2(beta, alpha)) + 360) % 360,
  };
}

// ---------------------------------------------------------------- 空間向量 PWM
// 六個有效向量，依角度 0、60、…、300 度排列；第 n 扇區夾在第 n 與第 n+1 個之間。
export const VECTORS = Object.freeze(['100', '110', '010', '011', '001', '101']);

export function svpwmTimes({ vref, thetaDeg, vdc, ts }) {
  const angle = ((thetaDeg % 360) + 360) % 360;
  const sector = Math.min(6, Math.floor(angle / 60) + 1);
  const localDeg = angle - (sector - 1) * 60;
  const k = (SQRT3 * vref) / vdc;
  const t1 = ts * k * Math.sin(rad(60 - localDeg)), t2 = ts * k * Math.sin(rad(localDeg));
  const t0 = ts - t1 - t2;
  return {
    sector, localDeg, t1, t2, t0,
    first: VECTORS[sector - 1], second: VECTORS[sector % 6],
    feasible: t0 >= -1e-9 * ts,                                   // 還在六邊形內
    circle: vdc / SQRT3,                                          // 內切圓半徑（線性上限）
    edge: vdc / (SQRT3 * Math.cos(rad(localDeg - 30))),           // 這個角度下六邊形邊界的長度
  };
}
/** 七段對稱排列（零向量時間平分）之下，三個橋臂上管的占空比。 */
export function svpwmDuties(input) {
  const t = svpwmTimes(input);
  return [0, 1, 2].map((x) => (t.t0 / 2 + t.t1 * Number(t.first[x]) + t.t2 * Number(t.second[x])) / input.ts);
}

// ---------------------------------------------------------------- 零序注入
export const INJECTION_LIMIT = Object.freeze({ none: 1, third: 2 / SQRT3, minmax: 2 / SQRT3, dpwm60: 2 / SQRT3, dpwmmax: 2 / SQRT3, dpwmmin: 2 / SQRT3 });

/** 依三相命令 u 的最大、最小值決定零序量（三次諧波注入另外需要 m 與角度）。 */
export function zeroSequence(method, u, m = 0, thetaDeg = 0) {
  const max = Math.max(...u), min = Math.min(...u);
  if (method === 'third') return -(m / 6) * Math.cos(3 * rad(thetaDeg));
  if (method === 'minmax') return -(max + min) / 2;
  if (method === 'dpwmmax') return 1 - max;
  if (method === 'dpwmmin') return -1 - min;
  if (method === 'dpwm60') return max >= -min ? 1 - max : -1 - min;
  return 0;
}
/** 某個角度的三相命令：原始弦波、零序量、注入後、以及被載波範圍削頂後實際做得出來的值。 */
export function commands({ m, thetaDeg, method }) {
  const raw = threePhase(m, thetaDeg);
  const v0 = zeroSequence(method, raw, m, thetaDeg);
  const cmd = raw.map((u) => u + v0);
  return { raw, v0, cmd, out: cmd.map((u) => clamp(u, -1, 1)) };
}
/** 掃過一個基本波週期的統計。開關損耗假設和切換瞬間的電流大小成正比；phiDeg 是電流落後電壓的角度。 */
export function modulationStats({ m, method, phiDeg = 0, samples = 720 }) {
  let peak = 0, still = 0, lossOn = 0, lossAll = 0, a1 = 0, b1 = 0, saturated = false;
  for (let k = 0; k < samples; k++) {
    const thetaDeg = ((k + 0.5) * 360) / samples;
    const c = commands({ m, thetaDeg, method });
    peak = Math.max(peak, Math.abs(c.cmd[0]));
    if (c.cmd.some((u) => Math.abs(u) > 1 + 1e-9)) saturated = true;
    const clamped = Math.abs(c.out[0]) >= 1 - 1e-9;                // A 相這個開關週期不切換
    if (clamped) still++;
    const current = Math.abs(Math.cos(rad(thetaDeg - phiDeg)));
    lossAll += current;
    if (!clamped) lossOn += current;
    const ab = c.out[0] - c.out[1];
    a1 += ab * Math.cos(rad(thetaDeg)); b1 += ab * Math.sin(rad(thetaDeg));
  }
  return {
    peak, saturated,
    clampDeg: (360 * still) / samples,
    lossRatio: lossOn / lossAll,
    linePeakPerVdc: Math.hypot(a1, b1) / samples,                 // 線電壓基波峰值 ÷ Vdc（線性時 = √3 m / 2）
  };
}

// ---------------------------------------------------------------- dq 功率與電流控制
export function dqPower({ vd, vq = 0, id, iq }) {
  const p = 1.5 * (vd * id + vq * iq), q = 1.5 * (vq * id - vd * iq), s = Math.hypot(p, q);
  return { p, q, s, pf: s > 0 ? p / s : 1, iPeak: Math.hypot(id, iq) };
}
/** d 軸對齊電壓（vq = 0）時，由功率命令反算電流命令。 */
export function currentForPower({ p, q = 0, vd }) {
  return { id: (2 * p) / (3 * vd), iq: (-2 * q) / (3 * vd) };
}
/** 電流命令的向量限幅：超過上限時 id、iq 等比例縮小，方向不變。 */
export function limitVector({ id, iq, iMax }) {
  const mag = Math.hypot(id, iq);
  if (mag <= iMax) return { id, iq, limited: false };
  return { id: (id * iMax) / mag, iq: (iq * iMax) / mag, limited: true };
}
/** 交叉耦合電壓：vd 多出 −ωL iq，vq 多出 +ωL id。 */
export function coupling({ freq, L, id, iq }) {
  const w = 2 * Math.PI * freq, wL = w * L;
  return { w, wL, dTerm: -wL * iq, qTerm: wL * id };
}
/** 穩態時變流器要輸出的 dq 電壓。 */
export function steadyVoltage({ freq, L, R, id, iq, ed, eq = 0 }) {
  const c = coupling({ freq, L, id, iq });
  return { vd: R * id + c.dTerm + ed, vq: R * iq + c.qTerm + eq };
}
/** 極零點對消的 PI：Kp = L ωc、Ki = R ωc；fc 是目標頻寬（Hz）。 */
export function piDesign({ L, R, fc }) {
  const wc = 2 * Math.PI * fc;
  return { wc, kp: L * wc, ki: R * wc, tau: 1 / wc };
}
/** 延遲（預設 1.5 個取樣週期）吃掉的相位與剩下的相位餘裕。開迴路視為純積分器。 */
export function delayMargin({ fc, fs, delay = 1.5 }) {
  const td = delay / fs, lagDeg = 360 * fc * td;
  return { td, lagDeg, pmDeg: 90 - lagDeg };
}
export function bandwidthForMargin({ fs, pmDeg, delay = 1.5 }) {
  return ((90 - pmDeg) * fs) / (360 * delay);
}
/** dq 電流迴路的離散時間模擬：每個取樣週期計算一次，結果下一個週期才輸出（一拍延遲），
 *  電感在每個週期內用精確解推進。id 命令在 stepMs 由 0 跳到 idStep；iq 命令維持 0。
 *  modelL 是韌體以為的電感值（預設等於實際值）。 */
export function simulateDq({ L, R = BASE.R, freq = BASE.freq, fs = BASE.fs, fc, idStep, decouple, ed = BASE.vPeak, vdc = BASE.vdc, ms = 40, stepMs = 2, modelL = L }) {
  const ts = 1 / fs, w = 2 * Math.PI * freq;
  const { kp, ki } = piDesign({ L: modelL, R, fc });
  // 複數 i = id + j iq：di/dt = (−R/L − jω) i + (v − e)/L，在一個週期內輸入固定時的精確解
  const decay = Math.exp((-R / L) * ts), ar = decay * Math.cos(w * ts), ai = -decay * Math.sin(w * ts);
  const den = R * R + w * L * w * L;                              // b = (1 − a) / (R + jωL)
  const br = ((1 - ar) * R - ai * w * L) / den, bi = (-ai * R - (1 - ar) * w * L) / den;
  const vMax = vdc / SQRT3;
  let id = 0, iq = 0, intD = 0, intQ = 0, heldD = ed, heldQ = 0;
  const steps = Math.round(ms / 1000 / ts), points = [];
  let iqPeak = 0, idPeak = 0, saturatedSteps = 0;
  for (let k = 0; k <= steps; k++) {
    const t = k * ts * 1000, ref = t >= stepMs ? idStep : 0;
    points.push({ t, id, iq, ref });
    iqPeak = Math.max(iqPeak, Math.abs(iq)); idPeak = Math.max(idPeak, id);
    // 這一拍算出的命令
    const errD = ref - id, errQ = 0 - iq;
    let cmdD = kp * errD + intD + ed + (decouple ? -w * modelL * iq : 0);
    let cmdQ = kp * errQ + intQ + (decouple ? w * modelL * id : 0);
    const mag = Math.hypot(cmdD, cmdQ);
    if (mag > vMax) { cmdD *= vMax / mag; cmdQ *= vMax / mag; saturatedSteps++; }   // 飽和：縮回上限，積分暫停
    else { intD += ki * errD * ts; intQ += ki * errQ * ts; }
    // 這個週期實際輸出的是上一拍的命令
    const ud = heldD - ed, uq = heldQ;
    const nextD = ar * id - ai * iq + br * ud - bi * uq, nextQ = ai * id + ar * iq + bi * ud + br * uq;
    id = nextD; iq = nextQ; heldD = cmdD; heldQ = cmdQ;
  }
  const reached = points.find((p) => p.t >= stepMs && p.id >= 0.95 * idStep);   // 步階後第一次到達命令的 95%
  return { points, kp, ki, vMax, iqPeak, overshoot: Math.max(0, idPeak - idStep), saturatedSteps, rise95Ms: reached ? reached.t - stepMs : null, finalId: id, finalIq: iq };
}

// ---------------------------------------------------------------- 獨立運轉
export function lcResonance({ L, C }) {
  return 1 / (2 * Math.PI * Math.sqrt(L * C));
}
/** 三相四線、各相電阻性負載（電流與自己那一相的電壓同相）。輸入與輸出都是有效值。 */
export function sequences({ ia, ib, ic }) {
  const pos = (ia + ib + ic) / 3;
  const rest = Math.sqrt(Math.max(0, ia * ia + ib * ib + ic * ic - ia * ib - ib * ic - ic * ia));
  return { pos, neg: rest / 3, zero: rest / 3, neutral: rest };
}
/** 同樣的負載電流在 d 軸對齊電壓的座標上的樣子（峰值，單位 A）。 */
export function dqRipple({ ia, ib, ic, samples = 360 }) {
  const points = [];
  let dMin = Infinity, dMax = -Infinity, dSum = 0;
  for (let k = 0; k <= samples; k++) {
    const thetaDeg = (k * 360) / samples, t = rad(thetaDeg), s = (2 * Math.PI) / 3;
    const abc = [Math.SQRT2 * ia * Math.cos(t), Math.SQRT2 * ib * Math.cos(t - s), Math.SQRT2 * ic * Math.cos(t + s)];
    const { d, q } = abcToDq(abc, thetaDeg);
    points.push({ deg: thetaDeg, d, q });
    dMin = Math.min(dMin, d); dMax = Math.max(dMax, d);
    if (k < samples) dSum += d;
  }
  return { points, dMean: dSum / samples, dMin, dMax, ripplePp: dMax - dMin };
}
/** 電阻性負載下的電流限制：超過上限後變流器變成電流源，電壓由負載決定。全部用峰值。 */
export function currentLimit({ vCmd, rLoad, iMax }) {
  const wanted = vCmd / rLoad, limited = wanted > iMax;
  const current = limited ? iMax : wanted;
  return { wanted, current, voltage: current * rLoad, limited };
}

// ---------------------------------------------------------------- 併網
/** 兩倍頻功率脈動（振幅 pRipple）在直流鏈電容上造成的電壓漣波，峰對峰。 */
export function dcRipple({ pRipple, freq, c, vdc }) {
  return pRipple / (2 * Math.PI * freq * c * vdc);
}
/** 電網含負序電壓、電流只有正序時，兩倍頻功率脈動的振幅。 */
export function unbalancedPower({ vNeg, iPos }) {
  return 1.5 * vNeg * iPos;
}
/** A 相電流瞬時值（由 id、iq 反 Park 得到）。 */
export function phaseCurrent({ id, iq }, thetaDeg) {
  return inversePark({ d: id, q: iq }, thetaDeg).alpha;
}

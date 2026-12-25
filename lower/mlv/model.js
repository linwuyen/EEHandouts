// 多階變流器章的教學模型。純函式：不碰 DOM、不讀時間、不用亂數；Node 測試直接呼叫。
// 所有數字都是教學虛構；元件參數是為了說明趨勢而設計的，不代表任何實際元件。
// 單位：電壓 V、電流 A、頻率 Hz、時間 s、電感 H、電容 F、能量 J。

// ---------------------------------------------------------------- 階數與漣波
/** 每一階的電壓：N 階橋臂把直流電壓分成 N − 1 份。 */
export const stepVoltage = (vdc, n) => vdc / (n - 1);
/** 相電壓 N 階時，線電壓最多有幾階。 */
export const lineLevels = (n) => 2 * n - 1;
/** 邊緣時間固定時的電壓變化率（V/s）。 */
export const edgeRate = (vstep, tEdge) => vstep / tEdge;

/** 相鄰兩階之間切換、電感接到固定電壓時，一個漣波週期內的峰對峰漣波電流。d 是停在較高那一階的時間比例。 */
export const rippleAt = ({ vstep, l, fEff, d }) => vstep * d * (1 - d) / (l * fEff);
/** 最大的峰對峰漣波電流（d = 0.5）。 */
export const rippleMax = ({ vstep, l, fEff }) => vstep / (4 * l * fEff);
/** 讓最大峰對峰漣波不超過 ripple 所需的電感。 */
export const inductorFor = ({ vstep, ripple, fEff }) => vstep / (4 * ripple * fEff);
/** 輸出位置 u（0 到 1，占整個直流電壓的比例）落在第幾段，以及段內的比例 d。 */
export function bandOf(u, n) {
  const x = Math.min(Math.max(u, 0), 1) * (n - 1);
  const band = Math.min(Math.floor(x), n - 2);
  return { band, d: x - band };
}

// ---------------------------------------------------------------- I 型中性點鉗位（NPC）
// 由上而下 S1（外）、S2（內）、S3（內）、S4（外），另有上、下兩顆鉗位二極體。
// dir = 'out'：電流由橋臂流向負載；'in'：由負載流回橋臂。
// state：'P' | 'O' | 'N' | 'bad'（從 P 狀態出發，內管 S2 先關而外管 S1 還開著）。
export function npcLeg({ state, dir, vdc }) {
  const half = vdc / 2, out = dir === 'out';
  if (state === 'P') {
    return { gates: ['S1', 'S2'], path: out ? ['S1', 'S2'] : ['S2 的反並聯二極體', 'S1 的反並聯二極體'], vout: half,
      block: { S1: 0, S2: 0, S3: half, S4: half }, worst: half };
  }
  if (state === 'O') {
    return { gates: ['S2', 'S3'], path: out ? ['上鉗位二極體', 'S2'] : ['S3', '下鉗位二極體'], vout: 0,
      block: { S1: half, S2: 0, S3: 0, S4: half }, worst: half };
  }
  if (state === 'N') {
    return { gates: ['S3', 'S4'], path: out ? ['S4 的反並聯二極體', 'S3 的反並聯二極體'] : ['S3', 'S4'], vout: -half,
      block: { S1: half, S2: half, S3: 0, S4: 0 }, worst: half };
  }
  // 錯誤關斷：S1 還開著，S2 已經關掉。
  if (out) {
    // 電流沒有路，只能改走下半部的兩顆反並聯二極體；輸出被拉到負端，S2 上端在正端、下端在負端。
    return { gates: ['S1'], path: ['S4 的反並聯二極體', 'S3 的反並聯二極體'], vout: -half,
      block: { S1: 0, S2: vdc, S3: 0, S4: 0 }, worst: vdc };
  }
  // 電流流回橋臂時，S2 與 S1 的反並聯二極體本來就在導通，暫時看不出問題。
  return { gates: ['S1'], path: ['S2 的反並聯二極體', 'S1 的反並聯二極體'], vout: half,
    block: { S1: 0, S2: 0, S3: half, S4: half }, worst: half };
}
/** 關斷時雜散電感造成的電壓尖峰。 */
export const overshoot = (lStray, didt) => lStray * didt;

// ---------------------------------------------------------------- I 型對 T 型的損耗
// 簡化條件：弦波電流、功率因數 1、每顆元件導通時是固定壓降、切換能量與電流成正比。
// LOSS：低壓元件（耐壓約為直流電壓的一半再加餘裕）與高壓元件（耐全部直流電壓）各一組虛構參數。
export const LOSS = { vLow: 1.5, vHigh: 1.9, eLow: 40e-6, eHigh: 75e-6 };   // V、V、J/A、J/A
const AVG = 2 / Math.PI;   // 弦波半週的平均值 ÷ 峰值

/** 一相的導通損耗（W）。I 型的電流永遠經過兩顆低壓元件；T 型在 P、N 狀態只經過一顆高壓元件。 */
export function conductionLoss({ type, ipk, m, vLow = LOSS.vLow, vHigh = LOSS.vHigh }) {
  if (type === 'i') return 2 * vLow * ipk * AVG;
  return ipk * (vHigh * m / 2 + 2 * vLow * (AVG - m / 2));
}
/** 一相的切換損耗（W）。e 是「每安培、每切換一次（開加關，含二極體反向恢復）」的能量。 */
export const switchingLoss = ({ ipk, fsw, e }) => fsw * e * ipk * AVG;
/** 兩種架構的合計損耗。 */
export function legLoss({ ipk, m, fsw }) {
  const condI = conductionLoss({ type: 'i', ipk, m }), condT = conductionLoss({ type: 't', ipk, m });
  const swI = switchingLoss({ ipk, fsw, e: LOSS.eLow }), swT = switchingLoss({ ipk, fsw, e: LOSS.eHigh });
  return { condI, condT, swI, swT, totalI: condI + swI, totalT: condT + swT };
}
/** T 型與 I 型損耗相等的開關頻率。低於它 T 型損耗較低。 */
export const crossoverFreq = ({ m, vLow = LOSS.vLow, vHigh = LOSS.vHigh, eLow = LOSS.eLow, eHigh = LOSS.eHigh }) =>
  (m * Math.PI / 4) * (2 * vLow - vHigh) / (eHigh - eLow);

// ---------------------------------------------------------------- 飛跨電容三階
/** 橋臂輸出對直流負端的電壓，以及飛跨電容電流的方向（+1 充電、−1 放電、0 不經過；以電流流出橋臂為準）。 */
export function fcPole({ s1, s2, vdc, vcf }) {
  return { vout: s1 * (vdc - vcf) + s2 * vcf, cap: s1 - s2, vOuterOff: vdc - vcf, vInnerOff: vcf };
}
/** 相移 180° 載波、一個開關週期內負載電流視為固定時，飛跨電容的峰對峰漣波電壓。 */
export const fcRipple = ({ i, d, ts, c }) => i * Math.min(d, 1 - d) * ts / c;
/** 兩個開關的占空比不相等時，飛跨電容電壓的漂移速度（V/s）。 */
export const fcDriftRate = ({ i, d1, d2, c }) => (d1 - d2) * i / c;
/**
 * 飛跨電容電壓波形（以平均值為中心）。shifted = true 時兩個載波相差半個週期。
 * 回傳 points: [[t, v], ...]（t 的單位是秒）與峰對峰值。
 */
export function fcWave({ i, d, ts, c, vcf, shifted = true, periods = 2 }) {
  const wrap = (x) => ((x % 1) + 1) % 1;
  const on = (start, t) => wrap(t - start) < d;           // 從 start 開始導通 d 個週期（以週期為單位）
  const s2Start = shifted ? 0.5 : 0;
  const edges = [...new Set([0, d, s2Start, wrap(s2Start + d), 1].map((x) => +x.toFixed(9)))].sort((a, b) => a - b);
  const one = [[0, 0]];
  let v = 0;
  for (let k = 0; k < edges.length - 1; k++) {
    const mid = (edges[k] + edges[k + 1]) / 2;
    const sign = (on(0, mid) ? 1 : 0) - (on(s2Start, mid) ? 1 : 0);
    v += sign * i * (edges[k + 1] - edges[k]) * ts / c;
    one.push([edges[k + 1], v]);
  }
  const vs = one.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), centre = (lo + hi) / 2;
  const points = [];
  for (let p = 0; p < periods; p++) for (const [x, y] of (p ? one.slice(1) : one)) points.push([(p + x) * ts, vcf + y - centre]);
  return { points, pp: hi - lo };
}

// ---------------------------------------------------------------- 中性點電壓平衡
/** 直流電壓總和固定時，中點看到的是兩顆電容並聯。中點電位的變化量（V）。 */
export const npDrift = ({ inp, cUp, cDn, dt }) => inp * dt / (cUp + cDn);
/** 弦波調變、不加零序時，中點電流的三倍頻成分振幅（A）。m ≤ 1。 */
export const npThirdAmp = ({ m, ipk, phiDeg }) =>
  (2 / Math.PI) * m * ipk * Math.sqrt(1.04 - 0.4 * Math.cos(2 * phiDeg * Math.PI / 180));
/** 三倍頻中點電流在中點電位上造成的脈動振幅（V，峰值）。 */
export const npRippleAmp = ({ i3, f, cUp, cDn }) => i3 / (2 * Math.PI * 3 * f * (cUp + cDn));
/** 某個角度下，一個開關週期平均的中點電流：每一相停在 O 狀態的時間比例乘上該相電流，三相相加。 */
export function npCurrent({ m, ipk, phiDeg, thetaDeg, zero = 0 }) {
  const rad = Math.PI / 180;
  let sum = 0;
  for (const shift of [0, -120, 120]) {
    const ref = Math.min(1, Math.max(-1, m * Math.cos((thetaDeg + shift) * rad) + zero));
    sum += (1 - Math.abs(ref)) * ipk * Math.cos((thetaDeg + shift - phiDeg) * rad);
  }
  return sum;
}
/** 上下電容電壓隨時間的變化：平均中點電流造成漂移，三倍頻成分造成脈動。 */
export function npWave({ vdc, inp, i3, f, cUp, cDn, t }) {
  const raw = npDrift({ inp, cUp, cDn, dt: t }) + npRippleAmp({ i3, f, cUp, cDn }) * Math.sin(2 * Math.PI * 3 * f * t);
  // 兩顆電容的電壓和固定在 vdc，任何一顆都不會低於 0 或高於 vdc：中點最多偏移半個直流電壓。
  const shift = Math.max(-vdc / 2, Math.min(vdc / 2, raw));
  return { up: vdc / 2 + shift, down: vdc / 2 - shift };
}

// ---------------------------------------------------------------- 串接 H 橋與模組化多階
/** 串接 H 橋：每相 cells 個單元，每個單元直流電壓 vCell，每個開關的頻率 fsw。 */
export function chb({ cells, vCell, fsw }) {
  return {
    phaseLevels: 2 * cells + 1, lineLevels: 4 * cells + 1, vPeak: cells * vCell,
    fEff: 2 * cells * fsw, switches: 12 * cells, sources: 3 * cells,
  };
}
/** 最接近的階：把 m × n × sin(θ) 取到最近的整數（單位是「一個單元的電壓」）。 */
export function nearestLevel({ m, n, theta }) {
  const x = m * n * Math.sin(theta);
  // 剛好落在兩階正中間時取較低的那一階，弦波峰值才不會冒出一個沒有寬度的尖點。
  const level = Math.sign(x) * Math.ceil(Math.abs(x) - 0.5 - 1e-9) + 0;
  return Math.max(-n, Math.min(n, level));
}
/** 模組化多階：每臂 n 個子模組。回傳子模組電壓、相電壓階數與臂電流峰值。 */
export function mmc({ vdc, n, idc, iacPk }) {
  return { vSm: vdc / n, levels: n + 1, armDc: idc / 3, armPeak: idc / 3 + iacPk / 2, modules: 6 * n, switches: 12 * n };
}

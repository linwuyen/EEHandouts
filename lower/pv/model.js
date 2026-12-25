// 下冊 CH05 太陽能變流器的計算模型。純函式，不碰畫面、不用亂數與時間；常數全部是教學虛構。
// 電池模型是「理想單二極體」的簡化版：光電流源並聯一顆二極體，忽略串聯與並聯電阻，
// 並把 a = n·Ns·kT/q（二極體的電壓刻度）當成常數。它只用來說明曲線的形狀，不代表任何實際模組。

/** 教學用模組（60 顆電池串聯）：標準測試條件（1000 W/m²、電池 25 °C）下的標示值與溫度係數。 */
export const MODULE = { cells: 60, isc: 10, voc: 40, a: 2.4, alphaI: 0.0005, betaV: -0.003 };

/** 某個照度 g（W/m²）與電池溫度 t（°C）下的模型參數。frac 是取模組的幾分之幾（三段旁路中的一段是 1/3）。 */
export function pvParams({ g = 1000, t = 25, frac = 1, m = MODULE } = {}) {
  if (!(g > 0)) return { iph: 0, voc: 0, a: m.a * frac, i0: 0 };
  const iph = m.isc * (g / 1000) * (1 + m.alphaI * (t - 25));
  const a = m.a * frac;
  const voc = Math.max(0, (m.voc * (1 + m.betaV * (t - 25)) + m.a * Math.log(g / 1000)) * frac);
  const i0 = voc > 0 ? iph / Math.expm1(voc / a) : 0;
  return { iph, voc, a, i0 };
}

/** 端電壓 v 時的輸出電流：I = Iph − I0·(exp(V/a) − 1)。 */
export function pvCurrent(v, p) {
  if (!(p.iph > 0) || !(p.voc > 0)) return 0;
  return p.iph - p.i0 * Math.expm1(v / p.a);
}

/** 最大功率點。令 x = Vmp/a，dP/dV = 0 化簡成 x + ln(1 + x) = Voc/a，用牛頓法解。 */
export function pvMpp(p) {
  if (!(p.iph > 0) || !(p.voc > 0)) return { vmp: 0, imp: 0, pmp: 0, ff: 0 };
  const k = p.voc / p.a;
  let x = Math.max(0.1, k - Math.log(1 + k));
  for (let n = 0; n < 40; n++) x -= (x + Math.log(1 + x) - k) / (1 + 1 / (1 + x));
  const vmp = p.a * x, imp = (p.iph + p.i0) * x / (1 + x);
  return { vmp, imp, pmp: vmp * imp, ff: vmp * imp / (p.voc * p.iph) };
}

/** 填充因子：最大功率的長方形，佔「開路電壓 × 短路電流」這個大長方形的比例。 */
export const fillFactor = ({ voc, isc, vmp, imp }) => (vmp * imp) / (voc * isc);

/** 線性溫度係數換算：beta 為每 °C 的比例（例如 −0.003），t 為電池溫度。 */
export const atTemp = (value, beta, t) => value * (1 + beta * (t - 25));

/** 串聯加電壓、並聯加電流。 */
export function arrayRating({ vmp, imp, series, parallel }) {
  return { v: vmp * series, i: imp * parallel, p: vmp * imp * series * parallel };
}

// ---- 串聯且各段照度不同：旁路二極體讓電流繞過較暗的那一段（二極體壓降當成 0） ----

/** 串聯電流為 i 時，各段電壓的總和。某一段的光電流不夠時，它的旁路二極體導通，電壓當成 0。 */
export function seriesVoltage(units, i) {
  let v = 0;
  for (const u of units) if (u.iph > 0 && i < u.iph) v += u.a * Math.log1p((u.iph - i) / u.i0);
  return v;
}

/** 整條串聯的曲線，依電壓由低到高。每一段各自在自己的電壓範圍內均勻取點，合起來才不會漏掉轉折。 */
export function seriesCurve(units, n = 120) {
  const set = new Set([0]);
  for (const u of units) {
    if (!(u.iph > 0)) continue;
    for (let k = 0; k <= n; k++) set.add(Math.max(0, pvCurrent(u.voc * k / n, u)));
    set.add(u.iph);
  }
  const currents = [...set].sort((x, y) => y - x);
  return currents.map((i) => { const v = seriesVoltage(units, i); return { v, i, p: v * i }; });
}

/** 功率對電壓曲線上所有的峰（局部最大值），依電壓由低到高；best 是其中最高的那一個。 */
export function seriesPeaks(units) {
  const c = seriesCurve(units, 240), peaks = [];
  const power = (i) => i * seriesVoltage(units, i);
  for (let k = 1; k < c.length - 1; k++) {
    if (!(c[k].p > c[k - 1].p && c[k].p >= c[k + 1].p) || c[k].p <= 0) continue;
    // 在左右鄰點之間用黃金分割法收斂（以電流為自變數）
    let lo = c[k + 1].i, hi = c[k - 1].i;
    const r = (Math.sqrt(5) - 1) / 2;
    for (let n = 0; n < 80; n++) {
      const m1 = hi - r * (hi - lo), m2 = lo + r * (hi - lo);
      if (power(m1) < power(m2)) lo = m1; else hi = m2;
    }
    const i = (lo + hi) / 2, v = seriesVoltage(units, i);
    peaks.push({ v, i, p: v * i });
  }
  peaks.sort((x, y) => x.v - y.v);
  const best = peaks.reduce((b, q) => (q.p > b.p ? q : b), { v: 0, i: 0, p: 0 });
  return { peaks, best };
}

/** 一片模組分三段（每段 20 顆電池配一顆旁路二極體），其中一段的照度只剩 shade 倍（0 到 1）。 */
export function shadedModule({ g = 1000, t = 25, shade = 1 } = {}) {
  const lit = pvParams({ g, t, frac: 1 / 3 }), dim = pvParams({ g: g * shade, t, frac: 1 / 3 });
  const units = [lit, lit, dim];
  const { peaks, best } = seriesPeaks(units);
  return { units, peaks, best, isc: lit.iph, voc: 2 * lit.voc + dim.voc };
}

/** n 片串聯成一條串列，其中 shaded 片的照度只剩 ratio 倍；每片各有旁路二極體。 */
export function shadedString({ n, shaded, ratio, g = 1000, t = 25 }) {
  const lit = pvParams({ g, t }), dim = pvParams({ g: g * ratio, t });
  const units = [...Array(n - shaded).fill(lit), ...Array(shaded).fill(dim)];
  const { peaks, best } = seriesPeaks(units);
  const each = (n - shaded) * pvMpp(lit).pmp + shaded * pvMpp(dim).pmp; // 每片各自追蹤時的總和
  return { peaks, best, each, lossRatio: each > 0 ? 1 - best.p / each : 0 };
}

// ---- 最大功率點追蹤（MPPT） ----

/** 增量電導法的判別量：dP/dV = I + V·dI/dV。大於 0 在峰的左邊，小於 0 在右邊。 */
export const powerSlope = ({ v, i, didv }) => i + v * didv;

/** 峰值附近把功率近似成 Pmp − k·d²（d 是離峰值幾伏特）。三點擺動 0、+Δ、0、−Δ 的平均損失是 k·Δ²/2。 */
export const oscLoss = ({ k, step }) => k * step * step / 2;

/** 擾動觀察法的時間安排（單位：步）：先在固定照度下收斂，再讓照度每步上升 ramp。 */
export const PO = { steps: 120, start: 26, gBase: 500, rampFrom: 70, rampLen: 30, steadyFrom: 46, steadyTo: 69 };
export function perturbObserve({ step, ramp = 0, fix = false, t = 25 }) {
  const gAt = (k) => PO.gBase + ramp * Math.min(PO.rampLen, Math.max(0, k - PO.rampFrom));
  const cache = new Map();
  const at = (g) => {
    if (!cache.has(g)) { const p = pvParams({ g, t }); cache.set(g, { p, mpp: pvMpp(p) }); }
    return cache.get(g);
  };
  const power = (v, g) => v * pvCurrent(v, at(g).p);
  let v = PO.start, dir = 1, prev = power(v, gAt(0));
  const trace = [{ k: 0, v, p: prev, g: gAt(0), vmp: at(gAt(0)).mpp.vmp, pmp: at(gAt(0)).mpp.pmp }];
  for (let k = 1; k <= PO.steps; k++) {
    const g = gAt(k), last = v;
    v = Math.min(MODULE.voc, Math.max(1, v + dir * step));
    const now = power(v, g);
    // 基本規則：只比前後兩次量到的功率。修正版：在同一個照度下比（等於把照度造成的變化扣掉）。
    const before = fix ? power(last, g) : prev;
    if (!(now > before)) dir = -dir;
    prev = now;
    trace.push({ k, v, p: now, g, vmp: at(g).mpp.vmp, pmp: at(g).mpp.pmp });
  }
  const reach = trace.find((s) => s.p >= 0.99 * s.pmp);
  const steady = trace.filter((s) => s.k >= PO.steadyFrom && s.k <= PO.steadyTo);
  const mean = (list, pick) => list.reduce((sum, s) => sum + pick(s), 0) / list.length;
  const steadyLoss = mean(steady, (s) => s.pmp - s.p);
  const rampPart = trace.filter((s) => s.k >= PO.rampFrom && s.k <= PO.rampFrom + PO.rampLen);
  return {
    trace,
    reachStep: reach ? reach.k : null,
    steadyLoss,
    steadyLossRatio: steadyLoss / mean(steady, (s) => s.pmp),
    rampMaxDev: Math.max(...rampPart.map((s) => Math.abs(s.v - s.vmp))),
    efficiency: trace.reduce((sum, s) => sum + s.p, 0) / trace.reduce((sum, s) => sum + s.pmp, 0),
  };
}

// ---- 串列電壓的設計窗 ----

/** 設計窗用的模組標示值（和上面的教學模組同一片）：電壓與每 °C 的溫度係數。 */
export const PANEL = { voc: 40, vmp: 33.5, betaVoc: -0.003, betaVmp: -0.0035 };

/** 最冷時的開路電壓不可超過系統耐壓；最熱時的最大功率點電壓不可低於 MPPT 下限。 */
export function stringWindow({ n, voc, vmp, betaVoc, betaVmp, tCold, tHot, vMax, mpptMin }) {
  const vocColdEach = atTemp(voc, betaVoc, tCold), vmpHotEach = atTemp(vmp, betaVmp, tHot);
  const nMax = Math.floor(vMax / vocColdEach + 1e-9), nMin = Math.ceil(mpptMin / vmpHotEach - 1e-9);
  const vocCold = n * vocColdEach, vmpHot = n * vmpHotEach;
  return { vocColdEach, vmpHotEach, vocCold, vmpHot, nMax, nMin, tooHigh: vocCold > vMax, tooLow: vmpHot < mpptMin };
}

/** 升壓級（Boost）的責任週期：Vout = Vin / (1 − D)。 */
export const boostDuty = ({ vin, vout }) => 1 - vin / vout;

// ---- 無變壓器變流器的漏電流 ----

/** 全橋四種開關狀態：A、B 兩個橋臂中點對直流負端的電壓，差模輸出與共模電壓。 */
export function bridgeState({ aHigh, bHigh, vdc }) {
  const van = aHigh ? vdc : 0, vbn = bHigh ? vdc : 0;
  return { van, vbn, vab: van - vbn, vcm: (van + vbn) / 2 };
}

/** 電容電流：i = C·dv/dt。 */
export const capCurrent = ({ c, dv, dt }) => c * dv / dt;

/**
 * 漏電流的粗估。假設每次共模跳動後，寄生電容都充（放）到位：
 * 每次搬動電荷 C·ΔV，每個開關週期跳兩次，所以平均絕對電流 = 2·fs·C·ΔV（和波形形狀無關）。
 * 共模固定時，面板對地仍帶著半個電網電壓的工頻成分：有效值 = 2π·f·C·Vg/2。
 */
export function leakage({ cNf, vdc, fsKhz, mode, vGrid = 230, fGrid = 50 }) {
  const c = cNf * 1e-9, fs = fsKhz * 1000;
  const jump = mode === 'uni' ? vdc / 2 : 0;
  return { jump, edges: 2 * fs, charge: c * jump, hfAvg: 2 * fs * c * jump, lfRms: 2 * Math.PI * fGrid * c * vGrid / 2 };
}

// ---- 併網要求與效率 ----

/** 孤島後的電壓：變流器維持輸出功率 pInv，本地負載原本在電壓 v 下消耗 pLoad（電阻性）。 */
export const islandVoltage = ({ v, pInv, pLoad }) => v * Math.sqrt(pInv / pLoad);

/** 並聯 RLC 負載的諧振頻率與品質因數。 */
export const rlcLoad = ({ r, l, c }) => ({ f0: 1 / (2 * Math.PI * Math.sqrt(l * c)), q: r * Math.sqrt(c / l) });

/** 低電壓穿越時的電流分配（標么值）：無功電流 = k × 電壓跌落深度，總電流不超過 iMax。 */
export function rideThrough({ k, dip, iMax = 1 }) {
  const iq = Math.min(iMax, k * dip);
  return { iq, id: Math.sqrt(iMax * iMax - iq * iq) };
}

/** 視在功率額定下還能提供多少無功：Q = √(S² − P²)。 */
export const reactiveRoom = ({ s, p }) => Math.sqrt(Math.max(0, s * s - p * p));

/** 損失三分法：固定損失 p0、正比於電流的 k1、正比於電流平方的 k2（都以額定功率為 1）。load 為輸出功率比例。 */
export const lossEfficiency = ({ load, p0, k1, k2 }) => load / (load + p0 + k1 * load + k2 * load * load);
export function peakEfficiency({ p0, k1, k2 }) {
  return { load: Math.sqrt(p0 / k2), eta: 1 / (1 + k1 + 2 * Math.sqrt(p0 * k2)) };
}

/** 加權效率的負載點與權重：[負載比例, 權重]。兩組權重各自加總為 1。 */
export const EU_WEIGHTS = [[0.05, 0.03], [0.10, 0.06], [0.20, 0.13], [0.30, 0.10], [0.50, 0.48], [1.00, 0.20]];
export const CEC_WEIGHTS = [[0.10, 0.04], [0.20, 0.05], [0.30, 0.12], [0.50, 0.21], [0.75, 0.53], [1.00, 0.05]];
export const weightedEfficiency = (etaAt, weights) => weights.reduce((sum, [load, w]) => sum + w * etaAt(load), 0);

// ---- Z 源變流器 ----

/** 直通佔空比 d0（小於 0.5）下的升壓因子、電容電壓與直流鏈峰值；簡單升壓法的調變指數上限是 1 − d0。 */
export function zSource({ vin, d0 }) {
  const b = 1 / (1 - 2 * d0);
  const mMax = 1 - d0;
  return { b, vc: (1 - d0) * b * vin, vLink: b * vin, mMax, gainMax: mMax * b, vPhaseMax: mMax * b * vin / 2 };
}

/** 簡單升壓法：要得到電壓增益 gain（= 相電壓峰值 ÷ (Vin/2)）需要的調變指數、直通佔空比與升壓因子。 */
export function zSourceForGain({ gain }) {
  const m = gain / (2 * gain - 1);
  return { m, d0: 1 - m, b: 2 * gain - 1 };
}

// 下冊 CH06 軟切換與諧振轉換器：教學模型。純函式，不碰 DOM、不讀時間、不用亂數。
// 單位一律用 SI（V、A、H、F、Hz、s、W、J）；畫面上的 µH、nF、kHz 由 labs.js 換算。
// 所有模型都是理想化的教學近似，不代表任何實機。

const TAU = 2 * Math.PI;

/** 開關輸出電容在電壓 v 時存的能量（線性電容，或能量等效電容）。 */
export const cossEnergy = (coss, v) => 0.5 * coss * v * v;

/** 硬切換時，每次開通把 Coss 的能量在通道裡燒掉：P = (1/2) Coss V² fsw。 */
export const cossLoss = ({ coss, v, fsw }) => cossEnergy(coss, v) * fsw;

/**
 * 橋臂靠串聯電感的能量完成 ZVS（相移全橋的落後臂）。
 * 中點電壓要擺動一個 Vin：上下兩顆開關各有電荷等效電容 ceq，中點另有變壓器雜散電容 ctr。
 * 電感必須付出的能量 = Vin × 換相電荷 = (2 ceq + ctr) Vin² / 2 = ceq Vin² + ctr Vin² / 2。
 */
export function zvsLeg({ lr, i, ceq, vin, ctr = 0 }) {
  const stored = 0.5 * lr * i * i;
  const need = ceq * vin * vin + 0.5 * ctr * vin * vin;
  return {
    stored, need,
    iCrit: Math.sqrt(2 * need / lr),
    ok: stored >= need,
    quarter: (Math.PI / 2) * Math.sqrt(lr * (2 * ceq + ctr)), // 臨界電流時，中點走完全程的時間
  };
}

/** 相移全橋的 duty 損失：一次側電流在 Lr 上由 −i2 翻到 +i1 的時間，占半個週期的比例。 */
export const psfbDutyLoss = ({ lr, i1, i2, fsw, vin }) => 2 * lr * (i1 + i2) * fsw / vin;

/** 相移全橋輸出電壓（理想整流，n = Np/Ns，d 與 loss 都以半個週期為 1）。 */
export const psfbVout = ({ vin, n, d, loss = 0 }) => vin * Math.max(0, d - loss) / n;

/** 峰值電流模式：電流擾動每過一個週期乘上的倍率。m1 上升斜率、m2 下降斜率（取正值）、ma 補償斜率。 */
export const pcmRatio = ({ m1, m2, ma }) => -(m2 - ma) / (m1 + ma);

/** 擾動逐週期的數列：[d0, d0·a, d0·a², ...]，共 cycles + 1 個。 */
export function pcmSeries({ m1, m2, ma, d0 = 1, cycles = 8 }) {
  const a = pcmRatio({ m1, m2, ma });
  return Array.from({ length: cycles + 1 }, (_, k) => d0 * a ** k);
}

/** Buck 電感電流的兩個斜率（A/s）。 */
export const buckSlopes = ({ vin, vo, l }) => ({ m1: (vin - vo) / l, m2: vo / l, d: vo / vin });

/** 諧振槽：諧振頻率、特性阻抗；給了 lm 再算含激磁電感的第二個諧振頻率。 */
export function tank({ lr, cr, lm = 0 }) {
  return {
    fr: 1 / (TAU * Math.sqrt(lr * cr)),
    z0: Math.sqrt(lr / cr),
    fp: 1 / (TAU * Math.sqrt((lr + lm) * cr)),
  };
}

/** 串聯 RLC 在頻率 f 的阻抗大小。 */
export const seriesImpedance = ({ lr, cr, r, f }) => Math.hypot(r, TAU * f * lr - 1 / (TAU * f * cr));

/** 基波近似的等效交流負載：全波整流加電容濾波，折算到一次側。n = Np/Ns。 */
export const racOf = ({ n, ro }) => 8 * n * n * ro / (Math.PI * Math.PI);

/** LLC 基波近似增益 M(fn)。ln = Lm/Lr，qe = Z0/Rac，fn = fs/fr。 */
export function llcGain({ ln, qe, fn }) {
  const a = (ln + 1) * fn * fn - 1;
  const b = ln * fn * (fn * fn - 1) * qe;
  return ln * fn * fn / Math.hypot(a, b);
}

/** 輸入阻抗的虛部除以 Z0。大於 0 是電感性（電流落後，能 ZVS），小於 0 是電容性。 */
export function llcReactance({ ln, qe, fn }) {
  return fn - 1 / fn + fn * ln / (1 + (fn * ln * qe) ** 2);
}

/** 電感性區與電容性區的分界頻率（輸入阻抗為純電阻），以及那一點的增益。 */
export function llcBoundary({ ln, qe }) {
  const a = (ln * qe) ** 2, b = 1 + ln - a;
  const y = a < 1e-12 ? 1 / (1 + ln) : (-b + Math.sqrt(b * b + 4 * a)) / (2 * a);
  const fn = Math.sqrt(y);
  return { fn, gain: llcGain({ ln, qe, fn }) };
}

/** 增益對正規化頻率的斜率 dM/dfn（中央差分）。 */
export function llcSlope({ ln, qe, fn }) {
  const h = 1e-4;
  return (llcGain({ ln, qe, fn: fn + h }) - llcGain({ ln, qe, fn: fn - h })) / (2 * h);
}

/** 半橋 LLC 的一階設計：由規格與選定的 Ln、Qe 算出元件值。忽略二極體壓降與損耗。 */
export function llcDesign({ vinNom, vinMin, vinMax, vo, io, ln, qe, fr }) {
  const n = vinNom / (2 * vo);
  const ro = vo / io;
  const rac = racOf({ n, ro });
  const z0 = qe * rac;
  const cr = 1 / (TAU * fr * z0);
  const lr = z0 / (TAU * fr);
  const lm = ln * lr;
  const imPk = n * vo / (4 * lm * fr);            // 在 fr：n·Vo 的方波加在 Lm 上半個週期
  const iLoadRms = Math.PI * io / (2 * Math.SQRT2 * n);
  const irRms = Math.hypot(iLoadRms, imPk / Math.sqrt(3));
  return {
    n, ro, rac, z0, cr, lr, lm, imPk, iLoadRms, irRms,
    vcrAcPk: Math.SQRT2 * irRms * z0,             // 在 fr，1/(ωCr) = Z0
    mMax: 2 * n * vo / vinMin,
    mMin: 2 * n * vo / vinMax,
    boundary: llcBoundary({ ln, qe }),
  };
}

/** 死區內完成 ZVS 需要的最短時間（電荷觀點）：Im_pk × t ≥ 2 Coss Vin。 */
export const zvsDeadTime = ({ coss, vin, imPk }) => 2 * coss * vin / imPk;

/** 給定死區與 Coss，激磁電感的上限：Lm ≤ t_dead / (16 Coss fs)（在 fr、n·Vo = Vin/2）。 */
export const lmMaxForZvs = ({ tDead, coss, fs }) => tDead / (16 * coss * fs);

/** 電荷控制：半橋每週期由輸入取走的電荷 = Cr × ΔVcr，所以 ΔVcr = Pin / (Vin Cr fs)。 */
export const chargeDeltaV = ({ pin, vin, cr, fs }) => pin / (vin * cr * fs);

/** ZCS 準諧振 Buck（半波式）：開關串 Lr、二極體並 Cr。 */
export function zcsBuck({ vin, io, lr, cr }) {
  const z0 = Math.sqrt(lr / cr), w0 = 1 / Math.sqrt(lr * cr);
  const iSwing = vin / z0;
  const ok = io <= iSwing;
  const t1 = lr * io / vin;                                   // 電流由 0 線性升到 Io
  const theta = ok ? Math.PI + Math.asin(io / iSwing) : Math.PI * 1.5;
  return {
    z0, f0: w0 / TAU, iMax: iSwing, ok, t1,
    iPeak: io + iSwing, vPeak: 2 * vin,
    tZero: t1 + theta / w0,                                    // 開通到電流回到零（不成立時為最低點的時刻）
    iMin: ok ? 0 : io - iSwing,
  };
}

/** ZCS Buck 導通期間的開關電流波形點 [t, i]（t 與輸出同單位秒）。 */
export function zcsWave({ vin, io, lr, cr, points = 80 }) {
  const s = zcsBuck({ vin, io, lr, cr }), w0 = TAU * s.f0;
  const end = s.t1 + 1.5 * Math.PI / w0;
  const out = [];
  for (let k = 0; k <= points; k++) {
    const t = end * k / points;
    let i = t <= s.t1 ? (s.t1 > 0 ? io * t / s.t1 : io) : io + s.iMax * Math.sin(w0 * (t - s.t1));
    if (s.ok && t > s.tZero) i = 0;
    out.push([t, i]);
  }
  return out;
}

/** 返馳式谷底切換：退磁後漏極在 Vin 上下以 vor（反射電壓）為振幅振鈴。 */
export function valley({ vin, vor, cd, lp, fsw }) {
  const vValley = Math.max(0, vin - vor);
  return {
    vValley,
    tValley: Math.PI * Math.sqrt(lp * cd),         // 半個振鈴週期
    lossValley: cossEnergy(cd, vValley) * fsw,
    lossFlat: cossEnergy(cd, vin) * fsw,           // 振鈴已衰減完才開通
    lossPeak: cossEnergy(cd, vin + vor) * fsw,     // 最差：剛好在振鈴的峰開通
  };
}

/** 在電感性區找出增益等於 gain 的正規化頻率（二分法）。達不到時回傳 null。 */
export function llcFreqForGain({ ln, qe, gain, fnMax = 4 }) {
  const lo0 = llcBoundary({ ln, qe }).fn;
  if (llcGain({ ln, qe, fn: lo0 }) < gain || llcGain({ ln, qe, fn: fnMax }) > gain) return null;
  let lo = lo0, hi = fnMax;                       // 分界右邊，增益隨頻率單調下降
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (llcGain({ ln, qe, fn: mid }) > gain) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** ZCS Buck（半波式）每次導通從輸入取走的電荷；ZCS 不成立時回傳 0。 */
export function zcsCharge({ vin, io, lr, cr }) {
  const s = zcsBuck({ vin, io, lr, cr });
  if (!s.ok) return 0;
  const w0 = TAU * s.f0, theta = Math.PI + Math.asin(io / s.iMax);
  return io * s.t1 / 2 + io * theta / w0 + s.iMax * (1 - Math.cos(theta)) / w0;
}

/** 無損耗的能量平衡 Vo Io = Vin Q fs，求需要的開關頻率；ZCS 不成立時回傳 0。 */
export function zcsFreq({ vin, vo, io, lr, cr }) {
  const q = zcsCharge({ vin, io, lr, cr });
  return q > 0 ? vo * io / (vin * q) : 0;
}

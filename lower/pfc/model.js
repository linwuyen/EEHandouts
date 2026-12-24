// 功因修正章的教學模型。純函式：不碰畫面、不讀時間、不用亂數。
// 所有數字都是為了說明而設計的；模型只保留每一節要講的那個關係，不代表任何實機。

const SQRT2 = Math.SQRT2;
export const rad = (deg) => deg * Math.PI / 180;
export const deg = (r) => r * 180 / Math.PI;

/* ------------------------------------------------------------ 01 為什麼要功因修正 */

/** 電壓是弦波時：功率因數 = 位移功因 × 失真功因，失真功因 = 1/√(1+THD²)。thd 以比例表示（1 = 100%）。 */
export function pfFromThd(cosPhi, thd) { return cosPhi / Math.sqrt(1 + thd * thd); }

/** 插座能送出的實功：電壓 × 允許電流 × 功率因數。 */
export function socketPower(v, iMax, pf) { return v * iMax * pf; }

/**
 * 橋式整流接大電容、後面是恆功率負載。rs 是線路與濾波器的等效串聯電阻（Ω）。
 * 用後向尤拉法一步一步算到穩態，再對最後半個週期做傅立葉分析。
 * 電容撐不到下一個峰值時，電壓停在峰值的 20%（collapsed = true），只是為了讓模型不發散。
 */
export function capRectifier({ vrms, fline, capUf, power, rs, steps = 2000, halfCycles = 40 }) {
  const vpk = SQRT2 * vrms, c = capUf * 1e-6, dt = 1 / (2 * fline) / steps, a = dt / (rs * c), floor = 0.2 * vpk;
  let v = vpk, collapsed = false, wave = [];
  let vMin = vpk, vMax = 0;
  for (let h = 0; h < halfCycles; h++) {
    const last = h === halfCycles - 1;
    for (let k = 0; k < steps; k++) {
      const theta = Math.PI * (k + 1) / steps, e = vpk * Math.sin(theta);
      const free = Math.sqrt(Math.max(v * v - 2 * power * dt / c, 0));
      let i = 0;
      if (e > free) {
        v = (v + a * e - dt * power / (c * v)) / (1 + a);
        i = Math.max(0, (e - v) / rs);
      } else v = free;
      if (v < floor) { v = floor; collapsed = true; }
      if (last) { wave.push([theta, i, v]); vMin = Math.min(vMin, v); vMax = Math.max(vMax, v); }
    }
  }
  // 半波對稱：另一個半週是同一個波形取負號，只有奇次諧波。
  let sq = 0, a1 = 0, b1 = 0, iPk = 0, on = 0;
  for (const [theta, i] of wave) {
    sq += i * i; a1 += i * Math.sin(theta); b1 += i * Math.cos(theta);
    iPk = Math.max(iPk, i); if (i > 0) on++;
  }
  const iRms = Math.sqrt(sq / steps);
  a1 *= 2 / steps; b1 *= 2 / steps;                       // 基波的同相與正交振幅
  const i1 = Math.hypot(a1, b1) / SQRT2;                  // 基波有效值
  const thd = Math.sqrt(Math.max(iRms * iRms - i1 * i1, 0)) / i1;
  const cosPhi = a1 / Math.hypot(a1, b1);
  const pIn = vrms * a1 / SQRT2;                          // 只有基波的同相分量送實功
  return {
    vpk, iPk, iRms, i1, thd, cosPhi, pIn, pf: pIn / (vrms * iRms), crest: iPk / iRms,
    conductionDeg: 180 * on / steps, vMin, vMax, collapsed,
    points: wave.filter((_, k) => k % Math.round(steps / 100) === 0).map(([theta, i]) => [deg(theta), i]),
  };
}

/* ------------------------------------------------------------ 02 Boost PFC */

/** 輸入看起來像一顆電阻：Re = Vac² / Pin。 */
export function emulatedR(vac, pin) { return vac * vac / pin; }

/** 某個相位的整流電壓與 CCM 下需要的 duty：d = 1 − |vin| / Vo。d < 0 表示輸出低於輸入，Boost 管不住。 */
export function boostDuty({ vac, vo, thetaDeg }) {
  const vin = SQRT2 * vac * Math.abs(Math.sin(rad(thetaDeg)));
  return { vin, d: 1 - vin / vo };
}

/* ------------------------------------------------------------ 03 三種電感電流模式 */

/**
 * 固定頻率、平均電流被控制成弦波時，某個相位的電感電流。
 * CCM：漣波 = vin(1 − vin/Vo)/(L fsw)。漣波的一半大於平均值時進入 DCM，谷底停在零。
 */
export function inductorAt({ vac, vo, pin, lUh, fsw, thetaDeg }) {
  const { vin, d } = boostDuty({ vac, vo, thetaDeg });
  const l = lUh * 1e-6, iAvg = vin / emulatedR(vac, pin);
  const ripple = vin * d / (l * fsw);
  if (iAvg >= ripple / 2) return { vin, d, iAvg, ripple, mode: 'ccm', iPk: iAvg + ripple / 2, iValley: iAvg - ripple / 2 };
  const iPk = Math.sqrt(2 * iAvg * vin * (vo - vin) / (l * fsw * vo));
  return { vin, d, iAvg, ripple: iPk, mode: 'dcm', iPk, iValley: 0 };
}

/** K = 2 L fsw / Re。vin > Vo(1 − K) 的相位是 CCM；回傳半個週期裡 CCM 所佔的比例。 */
export function ccmShare({ vac, vo, pin, lUh, fsw }) {
  const k = 2 * lUh * 1e-6 * fsw / emulatedR(vac, pin);
  const edge = vo * (1 - k), vpk = SQRT2 * vac;
  const share = edge <= 0 ? 1 : edge >= vpk ? 0 : 1 - 2 * Math.asin(edge / vpk) / Math.PI;
  return { k, edge, share };
}

/* ------------------------------------------------------------ 04 平均電流控制 */

/**
 * 乘法器：電流命令 = vea × 整流電壓波形 ÷ Vrms²（有前饋）或 vea × 整流電壓波形（沒有前饋）。
 * vea 是電壓迴路輸出（0 到 1）。兩種接法都調成「90 V、vea = 1 時是 pMax」。
 */
export function multiplierPower({ vea, vrms, feedforward, pMax = 1200, vRef = 90 }) {
  const gain = feedforward ? 1 : (vrms / vRef) ** 2;      // 相對於 90 V 的功率增益，也是電壓迴路增益的倍數
  const pin = pMax * vea * gain;
  return { pin, gain, iRms: pin / vrms, iPk: SQRT2 * pin / vrms };
}

/** 過零之後開關全開也追不上命令的時間：t = 2L / Re（秒）。 */
export function cuspTime({ lUh, vac, pin }) { return 2 * lUh * 1e-6 / emulatedR(vac, pin); }

/** 高頻時受控體近似 Vo/(sL)；想在 fc 交越，比例增益 = 2π fc L / Vo（每安培的 duty）。 */
export function currentLoopKp({ fc, lUh, vo }) { return 2 * Math.PI * fc * lUh * 1e-6 / vo; }

/* ------------------------------------------------------------ 05 電壓迴路 */

/** 輸出電容上的二倍線頻漣波，峰對峰：ΔV = Po / (2π f_line C Vo)。 */
export function rippleVpp({ po, fline, cUf, vo }) { return po / (2 * Math.PI * fline * cUf * 1e-6 * vo); }

/**
 * 電壓迴路在二倍線頻的增益 m，就是電流命令被調變的比例；三次諧波約為 m/2。
 * 迴路增益假設為 −20 dB/十倍頻、在 fc 交越（恆功率負載）；comp 可再加一個 2fc 的極點，或一個留下 5% 的陷波。
 * 小訊號估算：m 很大時只表示「已經太快」，數字不再準確。
 */
export function loopRipple({ fc, fline, comp = 'gain' }) {
  const f2 = 2 * fline;
  let m = fc / f2, lag = 0;
  if (comp === 'pole') {
    const fp = 2 * fc;
    m *= Math.sqrt(1 + (fc / fp) ** 2) / Math.sqrt(1 + (f2 / fp) ** 2);
    lag = Math.atan(f2 / fp);
  } else if (comp === 'notch') m *= 0.05;
  // 電流 ∝ (1 + m sin(2x − lag)) sin x = sin x + (m/2)[cos(x − lag) − cos(3x − lag)]
  const inPhase = 1 + m / 2 * Math.sin(lag), quad = m / 2 * Math.cos(lag), third = m / 2;
  const i1 = Math.hypot(inPhase, quad);
  return {
    m, lag, third, thd: third / i1, cosPhi: inPhase / i1, pf: inPhase / Math.hypot(inPhase, quad, third),
    wave: (xDeg) => (1 + m * Math.sin(2 * rad(xDeg) - lag)) * Math.sin(rad(xDeg)),
  };
}

/* ------------------------------------------------------------ 06 臨界模式 */

/** 固定導通時間的臨界模式：ton = 2 L Pin / Vac²；fsw = (1 − vin/Vo) / ton；峰值是平均的兩倍。 */
export function crmAt({ vac, vo, pin, lUh, thetaDeg }) {
  const { vin } = boostDuty({ vac, vo, thetaDeg });
  const l = lUh * 1e-6, ton = 2 * l * pin / (vac * vac);
  const iPk = vin * ton / l;
  return { vin, ton, iPk, iAvg: iPk / 2, fsw: Math.max(0, 1 - vin / vo) / ton, fMax: 1 / ton, fMin: Math.max(0, 1 - SQRT2 * vac / vo) / ton };
}

/** 電流歸零後，開關節點以 vin 為中心振盪，最低擺到 2 vin − Vo；小於零就是零電壓切換。 */
export function valleyVoltage(vin, vo) { return Math.max(0, 2 * vin - vo); }

/* ------------------------------------------------------------ 07 無橋、圖騰柱與交錯 */

/** 橋式整流的導通損耗：永遠有兩顆二極體串在電流路徑上，平均電流 = (2√2/π) × Irms。 */
export function bridgeLoss({ pin, vac, vf }) {
  const iRms = pin / vac, iAvg = 2 * SQRT2 / Math.PI * iRms;
  return { iRms, iAvg, loss: 2 * vf * iAvg };
}

/** 圖騰柱：電流路徑上是兩個通道電阻（快臂一顆、慢臂一顆），損耗 = 2 × Irms² × Rds。不含漣波與切換損耗。 */
export function totemConduction({ pin, vac, rdsMohm }) { return 2 * (pin / vac) ** 2 * rdsMohm / 1000; }

/** 兩相錯開 180° 時，輸入漣波相對於單相漣波的比例。d = 0.5 時為零。 */
export function cancelFactor(d) {
  if (d <= 0) return 1;
  return d <= 0.5 ? (1 - 2 * d) / (1 - d) : (2 * d - 1) / d;
}

/** 某個相位的單相漣波與兩相合成後的輸入漣波（峰對峰）。 */
export function interleaveAt({ vac, vo, lUh, fsw, thetaDeg }) {
  const { vin, d } = boostDuty({ vac, vo, thetaDeg });
  const single = vin * d / (lUh * 1e-6 * fsw), k = cancelFactor(d);
  return { vin, d, single, k, total: single * k };
}

/* ------------------------------------------------------------ 08 設計一台 PFC */

/**
 * 從規格算出主要元件。ripple 是低線峰值處的漣波佔輸入電流峰值的比例；
 * dvpp 是允許的輸出漣波（峰對峰），tHold 是保持時間（秒），vMin 是保持時間結束時的最低輸出電壓。
 */
export function design({ po, eff, vacMin, vo, fsw, ripple, fline, dvpp, tHold, vMin }) {
  const pin = po / eff, iRms = pin / vacMin, iPk = SQRT2 * iRms, vpk = SQRT2 * vacMin;
  const dPk = 1 - vpk / vo, dI = ripple * iPk;
  const l = vpk * dPk / (fsw * dI);
  const cRipple = po / (2 * Math.PI * fline * dvpp * vo);
  const cHold = 2 * po * tHold / (vo * vo - vMin * vMin);
  const share = 8 * vpk / (3 * Math.PI * vo);             // 二極體分到的電流平方比例
  return {
    pin, iRms, iPk, dPk, dI, l, iLpk: iPk + dI / 2,
    cRipple, cHold, c: Math.max(cRipple, cHold), limit: cHold >= cRipple ? 'hold' : 'ripple',
    iSwRms: iRms * Math.sqrt(1 - share), iDiodeAvg: po / vo, iDiodeRms: iRms * Math.sqrt(share),
    iCapRms: po / (SQRT2 * vo),
  };
}

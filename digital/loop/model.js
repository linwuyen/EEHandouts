// 多迴路、限制與保護時序章的計算模型。純函式，不碰畫面、不讀時間、不用亂數。
// 貫穿全章的例子是一台教學虛構的可程式電源；下面的常數全部是虛構的，不代表任何實機。
export const UNIT = {
  vMax: 200, iMax: 10, pMax: 1000,   // 輸出額定：200 V、10 A、1000 W
  vbus: 400,                         // 直流鏈電壓（V）
  fswKHz: 100, tsUs: 10,             // 開關頻率與控制週期
  lUH: 400,                          // 輸出電感（µH）
  cBusUF: 470,                       // 直流鏈電容（µF）
};

/* ---------- 01 三個迴路取最小 ---------- */

/** 穩態：負載電阻 r 時，三個迴路各自想要的輸出電壓，以及取最小之後的結果。 */
export function minSelect({ vset, iset, pset, r }) {
  const cv = vset, cc = iset * r, cp = Math.sqrt(pset * r);
  const v = Math.min(cv, cc, cp);
  const mode = v === cv ? 'cv' : v === cp ? 'cp' : 'cc';
  return { cv, cc, cp, v, i: v / r, p: v * v / r, mode };
}

/** 純積分控制、對象是固定增益：迴路增益 g = Ki·K。回傳特徵根的最大絕對值（小於 1 才穩定）。
 *  delay = 0：z − (1 − g) = 0；delay = 1（多一拍）：z² − z + g = 0。 */
export function integralPole(g, delay = 0) {
  if (delay === 0) return Math.abs(1 - g);
  const disc = 1 - 4 * g;
  if (disc >= 0) return Math.max(Math.abs((1 + Math.sqrt(disc)) / 2), Math.abs((1 - Math.sqrt(disc)) / 2));
  return Math.sqrt(g); // 共軛複根：|z|² = 兩根相乘 = g
}

/** 同一個迴路的步階響應（目標 = 1）。回傳每一拍的輸出。 */
export function integralRun({ g, delay = 0, n = 30 }) {
  const w = [0], y = [];
  for (let k = 0; k < n; k++) {
    y.push(delay === 0 ? w[k] : k >= 1 ? w[k - 1] : 0);
    w.push(w[k] + g * (1 - y[k]));
  }
  return y;
}

/** 沒被選中的積分器穩定後，停在實際輸出上方多少：Ki·e = Kt·(自己 − 實際)。 */
export const trackingRest = ({ ki, kt, err }) => ki * err / kt;

/** 負載突然變小，定電流迴路要花幾拍才接手。start 是它的命令在那一刻的位置。 */
export function takeover({ start, cv, r, iset, ki, kt = 0, maxSteps = 500 }) {
  let ui = start, steps = 0, peak = 0;
  const trace = [ui];
  while (ui >= cv && steps < maxSteps) {
    const u = Math.min(cv, ui), i = u / r;
    peak = Math.max(peak, i);
    ui += ki * (iset - i) + kt * (u - ui);
    trace.push(ui);
    steps++;
  }
  return { steps, peak, trace };
}

/* ---------- 02 慢速修正 ---------- */

export const TRIM = { min: 0.9, max: 1.1, start: 1.0 };

/** 每個輸出週期修一次增益。droop：修正值為 1.0 時，實際輸出 ÷ 設定值。
 *  limitFrom ≤ 週期 < limitTo 這段時間輸出被限制在 limitRatio × 設定值。freeze：限制時是否凍結。 */
export function trimRun({ k, droop, cycles = 40, limitFrom = 15, limitTo = 25, limitRatio = 0.8, freeze = true }) {
  let m = TRIM.start;
  const gain = [], out = [], state = [];
  for (let n = 0; n < cycles; n++) {
    const limited = n >= limitFrom && n < limitTo;
    const y = limited ? Math.min(m * droop, limitRatio) : m * droop;
    gain.push(m); out.push(y); state.push(limited ? (freeze ? 'hold' : 'run-limited') : 'run');
    if (!(limited && freeze)) m = Math.min(TRIM.max, Math.max(TRIM.min, m + k * (1 - y)));
  }
  const after = out.slice(limitTo);
  return { gain, out, state, peakAfter: after.length ? Math.max(...after) : out.at(-1), final: out.at(-1) };
}

/** 誤差每個週期乘上 (1 − g)。回傳縮到 frac 以下需要幾個週期（0 < g < 1）。 */
export const trimCycles = (g, frac) => Math.ceil(Math.log(frac) / Math.log(1 - g) - 1e-9);

/* ---------- 03 定點增益 ---------- */

export const toQ = (gain, bits = 15) => Math.round(gain * 2 ** bits);
/** x × gainQ 後右移 bits 位。round 為真時先加半格。回傳還沒縮回 16 位元的中間值。 */
export function qMul({ x, gainQ, bits = 15, round = true }) {
  return Math.floor((x * gainQ + (round ? 2 ** (bits - 1) : 0)) / 2 ** bits);
}
export const sat16 = (n) => Math.min(32767, Math.max(-32768, n));
/** 直接取低 16 位元當成有號數（沒有飽和的轉型）。 */
export const wrap16 = (n) => ((((n + 32768) % 65536) + 65536) % 65536) - 32768;
/** 對一個有中心碼的數字（例如 12 位元、零點 2048）乘增益。centered 為假時直接整個乘。 */
export function scaleCode({ code, gainQ, center = 2048, centered = true, bits = 15 }) {
  return centered ? qMul({ x: code - center, gainQ, bits }) + center : qMul({ x: code, gainQ, bits });
}

/* ---------- 04 門檻排序 ---------- */

/** 限制與跳脫各有量測誤差；overshoot 是限制把輸出壓回來之前多衝出去的量。 */
export function ladder({ rated, limit, trip, device, errLimit, errTrip, overshoot = 0 }) {
  const limitLow = limit - errLimit, limitHigh = limit + errLimit;
  const tripLow = trip - errTrip, tripHigh = trip + errTrip;
  return {
    limitLow, limitHigh, tripLow, tripHigh,
    ratedMargin: limitLow - rated,               // 額定輸出會不會被限制誤擋
    gap: tripLow - (limitHigh + overshoot),      // 限制動作時會不會先碰到跳脫
    deviceMargin: device - tripHigh,             // 跳脫最晚動作時離元件極限多遠
  };
}

/* ---------- 05 跳脫延遲鏈 ---------- */

export const CHAIN = [['電流感測器', 0.6], ['雜訊濾波', 1.2], ['比較器', 0.2], ['邏輯與鎖存', 0.1], ['閘極驅動器', 0.3], ['開關元件關斷', 0.6]];
export const chainTotal = (chain = CHAIN) => chain.reduce((s, [, us]) => s + us, 0);
/** 斜率（A/µs）＝ V ÷ L；過衝 ＝ 斜率 × 延遲。 */
export function tripOvershoot({ v, lUH, delayUs }) {
  const slope = v / lUH;
  return { slope, overshoot: slope * delayUs };
}
/** 門檻可行區間：下限 ＝ 正常峰值 + 誤差；上限 ＝ 元件極限 − 過衝 − 誤差。 */
export function tripBand({ normalPeak, device, overshoot, err }) {
  const low = normalPeak + err, high = device - overshoot - err;
  return { low, high, width: high - low, feasible: high > low, mid: (low + high) / 2 };
}

/* ---------- 06 直流鏈 ---------- */

/** 功率差 dP（W）全部進電容時，從 v1 到 v2 要幾毫秒。 */
export const busTimeMs = ({ cUF, v1, v2, dP }) => cUF * 1e-6 * (v2 * v2 - v1 * v1) / (2 * dP) * 1000;
/** 經過 tMs 毫秒後的電壓。dP 為負（輸出多於輸入）時電壓下降，最低到 0。 */
export const busVolt = ({ cUF, v1, dP, tMs }) => Math.sqrt(Math.max(0, v1 * v1 + 2 * dP * (tMs / 1000) / (cUF * 1e-6)));
/** 洩放電阻在電壓 v 時能消耗的功率。 */
export const bleedWatt = (v, ohm) => v * v / ohm;
/** 洩放電阻一直接著時：令 x = V²，則 dx/dt = (2/C)(dP − x/R)，x 以時間常數 RC/2 走向 dP·R。 */
export function busVoltBleed({ cUF, v1, dP, ohm, tMs }) {
  const c = cUF * 1e-6, end = dP * ohm;
  return Math.sqrt(Math.max(0, end + (v1 * v1 - end) * Math.exp(-2 * (tMs / 1000) / (ohm * c))));
}
/** 同上，從 v1 升到 v2 要幾毫秒；最後停在 v2 以下時回傳 Infinity。 */
export function busTimeBleedMs({ cUF, v1, v2, dP, ohm }) {
  const c = cUF * 1e-6, end = dP * ohm;
  if (end <= v2 * v2) return Infinity;
  return -(ohm * c / 2) * Math.log((v2 * v2 - end) / (v1 * v1 - end)) * 1000;
}

/* ---------- 07 死區 ---------- */

export function deadTime({ vbus, tdNs, fswKHz, tminNs = 300 }) {
  const frac = tdNs * 1e-9 * fswKHz * 1e3;                 // 死區佔一個週期的比例
  const edge = (tdNs + tminNs) * 1e-9 * fswKHz * 1e3;      // duty 上下各要讓出的範圍
  return { frac, dV: vbus * frac, dMin: edge, dMax: 1 - edge };
}
/** 某一瞬間的平均電壓誤差。ripple 是電感電流漣波的一半；|i| 小於它時，一個週期內電流會換方向。
 *  comp：'none' 不補償；'sign' 只看平均電流的方向；'band' 電流小於漣波時不補。 */
export function deadError({ i, ripple, dV, comp = 'none' }) {
  const natural = Math.abs(i) > ripple ? -Math.sign(i) * dV : 0;
  const added = comp === 'none' ? 0 : comp === 'sign' ? Math.sign(i) * dV : Math.abs(i) > ripple ? Math.sign(i) * dV : 0;
  return natural + added;
}
/** 方波誤差的基波峰值。 */
export const squareFundamental = (dV) => 4 / Math.PI * dV;

/* ---------- 08 中點取樣 ---------- */

/** 橋的一臂加電感（等效降壓）：duty 決定輸出電壓與上升、下降斜率（A/µs）。 */
export function legRipple({ vbus = UNIT.vbus, duty, lUH = UNIT.lUH, tUs = UNIT.tsUs }) {
  const vo = duty * vbus, up = (vbus - vo) / lUH, down = -vo / lUH;
  return { vo, up, down, pp: up * duty * tUs, onUs: duty * tUs, offUs: (1 - duty) * tUs };
}
/** 以導通段中點為 t = 0，回傳時間 t（µs）的漣波（相對於平均值）。 */
export function rippleAt({ duty, t, vbus = UNIT.vbus, lUH = UNIT.lUH, tUs = UNIT.tsUs }) {
  const r = legRipple({ vbus, duty, lUH, tUs }), half = r.onUs / 2;
  const x = ((t + half) % tUs + tUs) % tUs - half;          // 摺回 [−half, T − half)
  return x <= half ? r.up * x : r.up * half + r.down * (x - half);
}
/** 取樣點相對於中點偏移 offsetUs。at：'on' 導通段中點，'off' 關斷段中點。 */
export function sampleAt({ duty, at = 'on', offsetUs = 0, vbus = UNIT.vbus, lUH = UNIT.lUH, tUs = UNIT.tsUs }) {
  const r = legRipple({ vbus, duty, lUH, tUs });
  const t = (at === 'on' ? 0 : tUs / 2) + offsetUs;
  const halfSeg = (at === 'on' ? r.onUs : r.offUs) / 2;
  const inside = Math.abs(offsetUs) < halfSeg;
  return {
    t, error: rippleAt({ duty, t, vbus, lUH, tUs }),
    slope: at === 'on' ? r.up : r.down,
    edgeUs: halfSeg - Math.abs(offsetUs),                   // 離最近切換瞬間的時間；負值表示已經跨過去
    inside, halfSeg,
  };
}

/* ---------- 09 類比載波 ---------- */

/** 比較器輸入偏移造成的 duty 誤差（比例）。 */
export const carrierDutyError = (offsetMv, vppV) => offsetMv / 1000 / vppV;
/** 固定延遲在頻率 f 造成的相位落後（度）。 */
export const phaseLagDeg = (fHz, delayNs) => 360 * fHz * delayNs * 1e-9;
/** 上升與下降延遲不相等時多出來的 duty（比例）。 */
export const skewDuty = (diffNs, fswKHz) => diffNs * 1e-9 * fswKHz * 1e3;

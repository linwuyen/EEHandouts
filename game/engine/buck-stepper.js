/* 可逐拍推進的 Buck 模型（階段 0）。無畫面、無 DOM、無亂數：
 * 相同的狀態與輸入一定得到相同的結果。
 *
 * 用法：
 *   let state = createState();
 *   let duty = 0;
 *   for (...) {
 *     const out = step(state, {vin, loadOhm, duty});
 *     state = out.state;
 *     duty = 控制器(out.record.measuredV);   // 下一拍才生效
 *   }
 *
 * 一拍是一個 PWM 週期。record 裡的取樣值是「這一拍」中途取到的；
 * 控制器用它算出的 Duty 交給下一次 step，所以新 Duty 一定晚一拍生效。
 *
 * 模型沒有算：開關損耗、二極體壓降、電容 ESR、電感飽和、雜訊、溫度。 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const DEFAULT_CONFIG = Object.freeze({
  periodUs: 10,            // 控制與 PWM 週期
  plantDtUs: 0.25,         // 積分步長上限
  inductanceUh: 500,
  capacitanceUf: 220,
  dcrOhm: 0.2,             // 線圈電阻
  samplePct: 50,           // 一拍中的取樣位置
  dutyMax: 0.95,
  tripCurrentA: 18,        // 硬體過流跳脫
  tripLatencyUs: 0.4,
  sensorGain: 1,           // 韌體讀值 = 實際值 × gain + offset
  sensorOffset: 0,
  currentSensorGain: 1,
  currentSensorOffset: 0,
  adcBits: 0,              // 0 = 不量化
  voltageFullScale: 80,
  currentFullScale: 20
});

export function createState(config) {
  const c = Object.freeze(Object.assign({}, DEFAULT_CONFIG, config || {}));
  for (const key of ['periodUs', 'plantDtUs', 'inductanceUh', 'capacitanceUf', 'tripCurrentA', 'voltageFullScale', 'currentFullScale']) {
    if (!(Number.isFinite(c[key]) && c[key] > 0)) throw new RangeError(key + ' must be positive and finite');
  }
  for (const key of ['dcrOhm', 'tripLatencyUs']) {
    if (!(Number.isFinite(c[key]) && c[key] >= 0)) throw new RangeError(key + ' cannot be negative');
  }
  if (!(c.samplePct >= 0 && c.samplePct < 100)) throw new RangeError('samplePct must be between 0 and 100 (exclusive)');
  if (!(c.dutyMax >= 0 && c.dutyMax <= 1)) throw new RangeError('dutyMax must be between 0 and 1');
  if (!(Number.isInteger(c.adcBits) && c.adcBits >= 0 && c.adcBits <= 24)) throw new RangeError('adcBits must be an integer between 0 and 24');
  return Object.freeze({config: c, k: 0, iL: 0, vOut: 0, tripped: false, tripDueUs: null});
}

function adc(value, fullScale, bits, gain, offset) {
  const sensed = value * gain + offset;
  if (!bits) return sensed;
  const maxCode = (1 << bits) - 1;
  return Math.round(clamp(sensed, 0, fullScale) / fullScale * maxCode) / maxCode * fullScale;
}

/* 推進一拍。inputs = {vin, loadOhm, duty}。回傳 {state, record}，不修改傳入的 state。 */
export function step(state, inputs) {
  const c = state.config, T = c.periodUs;
  const vin = Number(inputs.vin), loadOhm = Number(inputs.loadOhm);
  if (!(Number.isFinite(vin) && vin >= 0)) throw new RangeError('vin must be finite and nonnegative');
  if (!(Number.isFinite(loadOhm) && loadOhm > 0)) throw new RangeError('loadOhm must be positive and finite');
  // 壞掉的 Duty 不能讓模型壞掉：NaN 當成 0，超出範圍就限制，並在紀錄上標示。
  const requested = Number(inputs.duty);
  const dutyInvalid = !Number.isFinite(requested);
  const safeDuty = dutyInvalid ? 0 : clamp(requested, 0, c.dutyMax);
  const dutyLimited = dutyInvalid || safeDuty !== requested;

  const L = c.inductanceUh * 1e-6, C = c.capacitanceUf * 1e-6, dcr = c.dcrOhm;
  const substeps = Math.max(1, Math.ceil(T / Math.min(c.plantDtUs, T))), dtUs = T / substeps;
  const cycleStart = state.k * T, eps = T * 1e-10;
  const sampleAt = T * c.samplePct / 100;

  let iL = state.iL, vOut = state.vOut, tripped = state.tripped, tripDueUs = state.tripDueUs;
  let duty = tripped ? 0 : safeDuty, peakI = iL, trippedThisCycle = false;
  let sampled = false, sampleV = vOut, sampleI = iL;

  const slope = (i, v, gate, free) => {
    const vL = (gate ? vin : 0) - v - i * dcr;
    // 二極體擋住反向電流：開關關閉且電流為零時，電感電流停在零。
    return {di: !free && !gate && i <= 0 ? 0 : vL / L, dv: (i - v / loadOhm) / C};
  };
  const actuateTrip = abs => {
    if (tripDueUs !== null && abs + eps >= tripDueUs && !tripped) {
      tripped = true; trippedThisCycle = true; duty = 0; tripDueUs = null;
    }
  };
  const capture = () => { sampleV = vOut; sampleI = iL; sampled = true; };

  actuateTrip(cycleStart);
  if (sampleAt === 0) capture();
  for (let s = 0; s < substeps; s++) {
    let t0 = s * dtUs;
    const gridEnd = (s + 1) * dtUs;
    while (t0 < gridEnd) {
      actuateTrip(cycleStart + t0);
      const pwmEdge = duty * T, gate = !tripped && t0 < pwmEdge;
      // 開關邊緣、取樣點、跳脫動作都會把積分步切開，事件才會落在正確的時間。
      let t1 = gridEnd;
      if (gate && pwmEdge > t0) t1 = Math.min(t1, pwmEdge);
      if (!sampled && sampleAt > t0) t1 = Math.min(t1, sampleAt);
      if (tripDueUs !== null && tripDueUs > cycleStart + t0 + eps) t1 = Math.min(t1, tripDueUs - cycleStart);
      const h = (t1 - t0) * 1e-6, d = slope(iL, vOut, gate, false);
      if (!gate && iL <= 0) {
        iL = 0; vOut *= Math.exp(-h / (loadOhm * C));
      } else {
        // 中點法。試算時不限制電流，否則會把仍為正的起始電流算成零斜率。
        const advance = span => {
          const mid = slope(iL + d.di * span / 2, vOut + d.dv * span / 2, gate, true);
          return {i: iL + mid.di * span, v: vOut + mid.dv * span};
        };
        const next = advance(h);
        if (!gate && next.i <= 0) {
          let lo = 0, hi = h;
          for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; if (advance(mid).i > 0) lo = mid; else hi = mid; }
          const zeroAt = (lo + hi) / 2, zeroV = Math.max(0, advance(zeroAt).v);
          iL = 0; vOut = zeroV * Math.exp(-(h - zeroAt) / (loadOhm * C));
        } else {
          iL = Math.max(0, next.i); vOut = Math.max(0, next.v);
        }
      }
      if (!Number.isFinite(iL) || !Number.isFinite(vOut)) throw new RangeError('Model left its finite operating range');
      peakI = Math.max(peakI, iL);
      if (iL >= c.tripCurrentA && tripDueUs === null && !tripped) tripDueUs = cycleStart + t1 + c.tripLatencyUs;
      if (!sampled && t1 === sampleAt) capture();
      actuateTrip(cycleStart + t1);
      t0 = t1;
    }
  }

  const record = {
    k: state.k, tUs: cycleStart, vin, loadOhm,
    duty: tripped && !trippedThisCycle ? 0 : safeDuty,   // 這一拍送進 PWM 的 Duty
    dutyRequested: requested, dutyInvalid, dutyLimited,
    vOut, iL, peakI,                                     // 拍末的實際值（電表、示波器看到的）
    sampleV, sampleI,                                    // 取樣瞬間的實際值
    measuredV: adc(sampleV, c.voltageFullScale, c.adcBits, c.sensorGain, c.sensorOffset),         // 韌體讀到的值
    measuredI: adc(sampleI, c.currentFullScale, c.adcBits, c.currentSensorGain, c.currentSensorOffset),
    tripped, trippedThisCycle
  };
  return {state: Object.freeze({config: c, k: state.k + 1, iL, vOut, tripped, tripDueUs}), record};
}

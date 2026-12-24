/* 輸入、負載、目標電壓的時間表。階段 0 只有規格第 6.3 節的那一組條件，沒有亂數。 */

const lerp = (a, b, x) => a + (b - a) * Math.max(0, Math.min(1, x));

/* 分段線性：points = [[毫秒, 值], ...]，依時間排序。 */
export function piecewise(points, tMs) {
  if (tMs <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (tMs <= points[i][0]) return lerp(points[i - 1][1], points[i][1], (tMs - points[i - 1][0]) / (points[i][0] - points[i - 1][0]));
  }
  return points[points.length - 1][1];
}

export const FIRST_SHIFT = Object.freeze({
  id: 'first-shift',
  periodUs: 10,
  durationMs: 260,
  targetV: 24,
  windowMs: [50, 260],          // 統計輸出範圍的區間
  limitsV: [21.6, 26.4],        // 24 V ±10%
  // dutyMax 與 psu.h 寫給玩家的上限一致。
  config: {inductanceUh: 500, capacitanceUf: 220, dcrOhm: 0.2, dutyMax: 0.9},
  inputsAt(tMs) {
    return {
      vin: piecewise([[60, 48], [100, 60], [140, 60], [200, 36]], tMs),
      loadOhm: (tMs >= 120 && tMs < 160) || tMs >= 230 ? 6 : 12,
      targetV: piecewise([[0, 0], [30, 24]], tMs)
    };
  }
});

/* 跑完整個情境。control(targetV, measuredV, record) 回傳下一拍的 Duty。
 * 回傳每拍紀錄與統計區間內的輸出範圍。 */
export function runScenario(scenario, engine, control, config) {
  let state = engine.createState(Object.assign({periodUs: scenario.periodUs}, scenario.config, config || {}));
  const cycles = Math.round(scenario.durationMs * 1000 / scenario.periodUs), records = new Array(cycles);
  let duty = 0, minV = Infinity, maxV = -Infinity;
  for (let k = 0; k < cycles; k++) {
    const tMs = k * scenario.periodUs / 1000, inp = scenario.inputsAt(tMs);
    const out = engine.step(state, {vin: inp.vin, loadOhm: inp.loadOhm, duty});
    state = out.state; out.record.targetV = inp.targetV; records[k] = out.record;
    if (tMs >= scenario.windowMs[0] && tMs < scenario.windowMs[1]) { minV = Math.min(minV, out.record.vOut); maxV = Math.max(maxV, out.record.vOut); }
    duty = control(inp.targetV, out.record.measuredV, out.record);
  }
  return {records, minV, maxV, pass: minV >= scenario.limitsV[0] && maxV <= scenario.limitsV[1], tripped: state.tripped};
}

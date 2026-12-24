// 感測、保護與輸出控制章的計算模型。純函式，不碰畫面；常數全部是教學虛構。

/** 電流感測鏈：匝數比、量測電阻、倍率與中央電壓。loadOhm 為下一級輸入電阻，Infinity 表示不影響。 */
export const SENSE = { ratio: 2000, burdenOhm: 50, gain: 1.2, refV: 1.65, fullV: 3.3 };
export function senseChain({ amps, burdenOhm = SENSE.burdenOhm, loadOhm = Infinity }) {
  const mA = amps / SENSE.ratio * 1000;
  const ohm = Number.isFinite(loadOhm) ? burdenOhm * loadOhm / (burdenOhm + loadOhm) : burdenOhm;
  const senseV = mA / 1000 * ohm;
  const ideal = SENSE.refV + SENSE.gain * senseV;
  const adcV = Math.min(SENSE.fullV, Math.max(0, ideal));
  const perAmp = SENSE.gain * SENSE.burdenOhm / SENSE.ratio; // 韌體依設計值反算
  return { mA, ohm, senseV, adcV, clipped: adcV !== ideal, readA: (adcV - SENSE.refV) / perAmp };
}

/** 遠端量測穩態：量測線斷時控制器看到 0 V，會升到補償上限；沒有上限就升到過電壓保護動作。 */
export const REMOTE = { setV: 12, maxCompV: 1, ovpV: 13.5 };
export function remoteSense({ amps, wireMohm, remote, broken, clamp }) {
  const drop = amps * 2 * wireMohm / 1000;
  const want = !remote ? 0 : broken ? Infinity : drop;
  const comp = clamp ? Math.min(want, REMOTE.maxCompV) : want;
  const terminal = REMOTE.setV + comp;
  if (terminal > REMOTE.ovpV) return { drop, terminal: 0, load: 0, tripped: true, limited: false };
  return { drop, terminal, load: terminal - drop, tripped: false, limited: want > comp };
}

/** 啟動線：pin 為 high／low／float；float 時由外部電阻決定。invert 表示中間有一級反相。 */
export function enableChain({ pin, pull, invert }) {
  const level = pin !== 'float' ? pin : pull === 'up' ? 'high' : pull === 'down' ? 'low' : null;
  if (!level) return { level, state: 'unknown' };
  return { level, state: (level === 'high') !== invert ? 'on' : 'off' };
}

/** 短路時的電流：開通時每微秒上升 4 A，關閉時每微秒下降 2 A。不含比較器與關斷延遲。 */
export function currentTrip({ limitA, sign, both, latch, us = 60, dt = 0.5 }) {
  const watched = sign > 0 || both;
  let i = 0, on = true, locked = false, trips = 0, peak = 0;
  const points = [];
  for (let t = 0; t <= us + 1e-9; t += dt) {
    points.push({ t, i: sign * i, on });
    peak = Math.max(peak, i);
    if (on && watched && i >= limitA) { on = false; trips++; if (latch) locked = true; }
    else if (!on && !locked && i <= limitA - 8) on = true; // 比較器遲滯 8 A
    i = Math.max(0, i + (on ? 4 : -2) * dt);
  }
  return { points, trips, peak, watched };
}
export const dacCode = (volts, fullV, bits) => Math.round(volts / fullV * 2 ** bits);

/** 低電壓保護何時判定。功率級在 stageMs 才打開，再花 RISE_MS 升到正常；scene 為之後的狀況。 */
export const CHECK_MS = 0.5, RISE_MS = 8, EVENT_MS = 30, SPIKE_MS = 1.5;
export function faultJudge({ from, stageMs, blankMs, need, scene, untilMs = 45 }) {
  const armMs = (from === 'stage' ? stageMs : 0) + blankMs;
  const bad = (t) => t < stageMs + RISE_MS
    || (scene === 'real' && t >= EVENT_MS) || (scene === 'spike' && t >= EVENT_MS && t < EVENT_MS + SPIKE_MS);
  let count = 0, tripMs = null;
  for (let k = 1; k * CHECK_MS <= untilMs && tripMs === null; k++) {
    const t = k * CHECK_MS;
    if (t <= armMs) continue;
    count = bad(t) ? count + 1 : 0;
    if (count >= need) tripMs = t;
  }
  return { armMs, tripMs, verdict: tripMs === null ? (scene === 'real' ? 'missed' : 'quiet') : scene === 'real' && tripMs >= EVENT_MS ? 'correct' : 'false' };
}

/** 緩升。規格時間為 10%–90%，全程乘 1.25；步數進位且至少一步。 */
export const rampSteps = (specUs, tickUs) => Math.max(1, Math.ceil(specUs * 5 / (4 * tickUs)));
export function rampRun({ from, to, steps, method }) {
  const sign = Math.sign(to - from), span = Math.abs(to - from);
  const q = Math.floor(span / steps), r = span % steps;
  const values = [from];
  let y = 0, acc = 0;
  for (let k = 0; k < steps; k++) {
    if (method === 'exact') { y += q; acc += r; if (acc >= steps) { acc -= steps; y += 1; } }
    else if (method === 'round') y += Math.round(span / steps);
    else y += Math.trunc((span - y) / 8);
    values.push(from + sign * y);
  }
  return { values, q, r, error: y - span };
}

/** 風扇：使用者要求與溫度下限取大。sensorOk 為 false 時量測不可信，送最大。 */
export const FAN = { fullRpm: 4000, pulses: 2, coolC: 40, hotC: 70, coolDuty: 25 };
export function fanFloor(tempC, sensorOk = true) {
  if (!sensorOk || tempC >= FAN.hotC) return 100;
  if (tempC <= FAN.coolC) return FAN.coolDuty;
  return FAN.coolDuty + (100 - FAN.coolDuty) * (tempC - FAN.coolC) / (FAN.hotC - FAN.coolC);
}
export const fanRpm = (hz, pulses) => 60 * hz / pulses;
export function fanState({ tempC, request, sensorOk, spinning, pulses }) {
  const floor = fanFloor(tempC, sensorOk);
  const applied = Math.max(request, floor);
  const actual = spinning ? FAN.fullRpm * applied / 100 : 0;
  const shown = fanRpm(actual * FAN.pulses / 60, pulses);
  return { floor, applied, actual, shown, healthy: shown >= 0.7 * FAN.fullRpm * applied / 100 };
}

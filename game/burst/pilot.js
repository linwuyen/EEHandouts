/* 自動控制：對輸出電壓做的 PI。遊戲裡叫「反應力」（Kp）與「耐心」（Ki）。
 * 每拍用韌體讀到的電壓算下一拍的 Duty，和真的數位電源一樣晚一拍生效。 */

const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const PILOT_DEFAULT = Object.freeze({kp: 0.045, ki: 22});
export const PILOT_RANGE = Object.freeze({kp: [0, 0.25], ki: [0, 90]});

export function makePilot(kp, ki, startDuty, periodSec = 1e-5, dutyHi = 0.9) {
  let integ = startDuty;
  return function pilot(targetV, measuredV) {
    const err = targetV - measuredV, proposed = integ + ki * err * periodSec, unsat = kp * err + proposed;
    // 輸出頂到上下限時不再累積，免得卡住回不來。
    if (!((unsat > dutyHi && err > 0) || (unsat < 0 && err < 0))) integ = proposed;
    integ = lim(integ, 0, dutyHi);
    return lim(kp * err + integ, 0, dutyHi);
  };
}

/* 一局的規則。無畫面、無 DOM、無亂數：電壓與電流全部由 buck-stepper 逐拍算出，
 * 這裡只決定輸入電壓、負載，以及看著算出來的電壓記熱度、能量、連擊。 */
import {createState, step} from '../engine/buck-stepper.js';
import {CYCLES_PER_SEC, ROUND_CYCLES, TARGET_V, GREEN_V, FLASHOVER_V, BASE_VIN, DUTY_MIN, DUTY_MAX,
  SURGES, DISTRICTS, loadOhmFor, HEAT, ENERGY, JUDGE_TAIL_SEC} from './level.js';
import {makePilot} from './pilot.js';

const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const TRACE = 2048;            // 保留最近這麼多拍給畫面畫光束
const PLANT = {periodUs: 10, plantDtUs: 1, dutyMax: 0.95};
export const START_DUTY = TARGET_V / (BASE_VIN * 12 / 12.2);

/* 開局前先讓電源在 48 V、12 Ω 穩在 24 V。狀態不可變，所以每局重用同一份，重來不用等。 */
let settled = null;
function settledState() {
  if (!settled) {
    let s = createState(PLANT);
    for (let k = 0; k < 6000; k++) s = step(s, {vin: BASE_VIN, loadOhm: 12, duty: START_DUTY}).state;
    settled = s;
  }
  return settled;
}

export class Round {
  /* auto: null 表示手動；{kp, ki} 表示交給自動控制。 */
  constructor(auto) {
    this.state = settledState();
    this.k = 0;                         // 這一局走了幾拍
    this.duty = START_DUTY;             // 下一拍送進去的 Duty
    this.auto = auto ? makePilot(auto.kp, auto.ki, START_DUTY, 1e-5, DUTY_MAX) : null;
    this.vin = BASE_VIN; this.vOut = this.state.vOut; this.iL = this.state.iL;
    this.heat = 0; this.energy = 0; this.combo = 0; this.maxCombo = 0;
    this.districts = 0; this.catches = 0; this.greenCycles = 0;
    this.blown = null; this.ended = false;
    this.surge = 0; this.surgeWorst = 0; this.segment = 0;
    this.traceV = new Float32Array(TRACE).fill(this.vOut);
    this.traceI = new Float32Array(TRACE).fill(this.iL);
  }
  get tSec() { return this.k / CYCLES_PER_SEC; }
  get ready() { return this.energy >= 1; }
  get done() { return this.ended || !!this.blown; }
  get loadOhm() { return loadOhmFor(this.districts); }
  get error() { return this.vOut - TARGET_V; }
  get score() { return this.districts * 1000 + this.catches * 150 + this.maxCombo * 50 + Math.round(this.greenCycles / CYCLES_PER_SEC * 20); }

  setDuty(d) { if (!this.auto) this.duty = lim(d, DUTY_MIN, DUTY_MAX); }

  /* 釋放：多接一區，負載立刻變重。回傳點亮的是第幾區（從 1 起算）。 */
  release() {
    if (!this.ready || this.done) return 0;
    this.energy = 0; this.districts++;
    return this.districts;
  }

  /* 推進 n 拍，把途中發生的事放進 events。 */
  advance(n, events) {
    const dt = 1 / CYCLES_PER_SEC;
    for (let i = 0; i < n && !this.done; i++) {
      const t = this.k / CYCLES_PER_SEC;
      // 輸入電壓：只看時間表。
      while (this.segment < SURGES.length && t >= SURGES[this.segment].t + SURGES[this.segment].dur) this.segment++;
      const seg = SURGES[this.segment];
      this.vin = !seg ? SURGES[SURGES.length - 1].to : t < seg.t ? seg.from : seg.from + (seg.to - seg.from) * (t - seg.t) / seg.dur;

      const out = step(this.state, {vin: this.vin, loadOhm: this.loadOhm, duty: this.duty});
      this.state = out.state;
      const r = out.record;
      this.vOut = r.vOut; this.iL = r.iL;
      this.traceV[this.k & (TRACE - 1)] = r.vOut; this.traceI[this.k & (TRACE - 1)] = r.iL;
      if (this.auto) this.duty = this.auto(TARGET_V, r.measuredV);
      this.k++;

      const e = Math.abs(r.vOut - TARGET_V), inGreen = e <= GREEN_V;
      if (inGreen) {
        this.greenCycles++;
        this.heat = Math.max(0, this.heat - HEAT.coolPerSec * dt);
        if (this.energy < 1) {
          this.energy += ENERGY.perSec * dt * (1 + ENERGY.accuracyBonus * (1 - e / GREEN_V)) * (1 + ENERGY.comboBonus * Math.min(this.combo, ENERGY.comboCap));
          if (this.energy >= 1) { this.energy = 1; events.push({type: 'full'}); }
        }
      } else this.heat += (e - GREEN_V) * HEAT.perVoltSec * dt;

      // 突波判定：從突波開始到結束後一小段，輸出離目標最遠多少。
      const s = SURGES[this.surge];
      if (s && t >= s.t) {
        if (e > this.surgeWorst) this.surgeWorst = e;
        if (t >= s.t + s.dur + JUDGE_TAIL_SEC) {
          const grade = this.surgeWorst <= GREEN_V ? 2 : this.surgeWorst <= GREEN_V * 2 ? 1 : 0;
          if (grade === 2) { this.combo++; this.catches++; this.maxCombo = Math.max(this.maxCombo, this.combo); if (this.energy < 1) { this.energy = Math.min(1, this.energy + ENERGY.catchBonus); if (this.energy >= 1) events.push({type: 'full'}); } }
          else if (grade === 0) this.combo = 0;
          events.push({type: 'catch', grade, combo: this.combo, surge: s});
          this.surge++; this.surgeWorst = 0;
        }
      }

      if (r.tripped) this.blown = 'overcurrent';
      else if (r.vOut >= FLASHOVER_V) this.blown = 'flashover';
      else if (this.heat >= 1) this.blown = r.vOut > TARGET_V ? 'overheat-high' : 'overheat-low';
      if (this.blown) events.push({type: 'blow', cause: this.blown});
      else if (this.k >= ROUND_CYCLES) { this.ended = true; events.push({type: 'end'}); }
    }
    return events;
  }
}
export {DISTRICTS};

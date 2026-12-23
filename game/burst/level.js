/* 《爆機夜班》原型：一局的時間表與判定門檻。沒有亂數，每局都是同一道難關。
 * 時間單位是「畫面秒」。約 1:250 慢動作：畫面 1 秒 = 400 拍（每拍 10 µs），
 * 一局 30 秒 = 12000 拍，LC 振盪在畫面上約 0.5 秒一次。 */

export const CYCLES_PER_SEC = 400;
export const ROUND_SEC = 30;
export const ROUND_CYCLES = ROUND_SEC * CYCLES_PER_SEC;
export const TARGET_V = 24;
export const GREEN_V = 1.5;          // 綠色區間：24 V ± 1.5 V
export const FLASHOVER_V = 32;       // 輸出衝到這裡直接爆機
export const BASE_VIN = 48;
export const DUTY_MIN = 0.05, DUTY_MAX = 0.9;

/* 輸入突波：在 t 秒開始，花 dur 秒把輸入電壓線性拉到 to。
 * 前段慢（看得到就跟得上），中段變快，後段快到只靠反應來不及，要看預兆抓時機。 */
export const SURGES = Object.freeze([
  {t: 1.6, dur: 1.2, to: 52}, {t: 4.0, dur: 1.0, to: 45}, {t: 6.4, dur: 1.0, to: 55}, {t: 8.6, dur: 0.8, to: 48},
  {t: 10.6, dur: 0.6, to: 57}, {t: 12.3, dur: 0.6, to: 45}, {t: 14.0, dur: 0.55, to: 59}, {t: 15.6, dur: 0.5, to: 49},
  {t: 17.2, dur: 0.5, to: 61}, {t: 18.7, dur: 0.45, to: 47},
  {t: 20.3, dur: 0.3, to: 63}, {t: 21.6, dur: 0.28, to: 49}, {t: 22.8, dur: 0.25, to: 65}, {t: 23.8, dur: 0.25, to: 52},
  {t: 24.8, dur: 0.22, to: 67}, {t: 25.7, dur: 0.22, to: 48}, {t: 26.6, dur: 0.2, to: 69}, {t: 27.5, dur: 0.2, to: 51},
  {t: 28.4, dur: 0.2, to: 71}, {t: 29.2, dur: 0.2, to: 55}
].map((s, i, all) => Object.freeze(Object.assign({from: i ? all[i - 1].to : BASE_VIN, index: i}, s))));

/* 第 from 個突波起往後找，回傳 tSec 時的輸入電壓。 */
export function vinAt(tSec) {
  let v = BASE_VIN;
  for (const s of SURGES) {
    if (tSec < s.t) break;
    v = tSec >= s.t + s.dur ? s.to : s.from + (s.to - s.from) * (tSec - s.t) / s.dur;
  }
  return v;
}

/* 點亮的區越多，負載越重（每一區並聯 96 Ω）。這是真的負載突變，交給引擎算。 */
export const DISTRICTS = 6;
export function loadOhmFor(districts) { return 1 / (1 / 12 + Math.min(districts, DISTRICTS + 2) / 96); }

/* 熱度：離開綠區越遠累積越快，回到綠區慢慢降。滿了就爆機。 */
export const HEAT = Object.freeze({perVoltSec: 1 / 3.4, coolPerSec: 0.2});
/* 能量：待在綠區才累積，越準、連擊越高越快。 */
export const ENERGY = Object.freeze({perSec: 0.14, accuracyBonus: 0.6, comboBonus: 0.07, comboCap: 10, catchBonus: 0.06});
export const JUDGE_TAIL_SEC = 0.3;   // 突波結束後再看這麼久才判定

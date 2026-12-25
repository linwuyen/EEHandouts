// 功因修正章的互動圖解（參數式）。畫面由 digital/shared/param-lab.js 產生；數字全部由 model.js 計算。
// 文字都是純文字；compute() 是純函式；讀值的標籤與順序固定。
import {
  capRectifier, boostDuty, emulatedR, inductorAt, ccmShare, multiplierPower, cuspTime,
  rippleVpp, loopRipple, crmAt, valleyVoltage, interleaveAt, design,
} from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');
const pct = (n, d = 0) => `${f(n * 100, d)}%`;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
const VO = 400;                                           // 除了第 2 節，輸出電壓都固定 400 V
const LINES = { 230: { vrms: 230, fline: 50 }, 110: { vrms: 110, fline: 60 } };

export const LABS = {
  /* ------------------------------------------------------------ 01 */
  'pfc-why': {
    kicker: 'LAB · 整流器的電流尖峰',
    title: '電容越大、線路越硬，尖峰越高',
    intro: '橋式整流接電容，後面是固定功率的負載。調整電容與線路電阻，看電流波形、THD 與功率因數怎麼變。虛線是同樣功率、功率因數為 1 時的電流。模型是教學用的簡化，數字不代表實機。',
    knobs: [
      ['power', '負載功率', 50, 500, 10, 200, 'W'],
      ['cpw', '每瓦配多少電容', 1, 5, 0.1, 1.1, 'µF/W'],
      ['rs', '線路等效電阻', 0.2, 3, 0.1, 1, 'Ω'],
    ],
    choices: [['line', '市電', [['230', '230 V、50 Hz'], ['110', '110 V、60 Hz']]]],
    compute(v) {
      const { vrms, fline } = LINES[v.line];
      const r = capRectifier({ vrms, fline, capUf: v.cpw * v.power, power: v.power, rs: v.rs });
      const idealPk = Math.SQRT2 * r.pIn / vrms;
      const top = Math.max(1, Math.ceil(r.iPk * 1.15));
      const wave = [...r.points, ...r.points.map(([x, i]) => [x + 180, -i])];
      const ratio = r.iPk / idealPk;
      return {
        readouts: [['電流峰值', `${f(r.iPk, 1)} A`], ['電流有效值', `${f(r.iRms)} A`], ['THD', pct(r.thd)], ['位移功因', f(r.cosPhi)], ['功率因數', f(r.pf)]],
        status: r.collapsed ? ['bad', `電容只有 ${f(v.cpw * v.power, 0)} µF，加上線路電阻的壓降，電壓撐不到下一個峰值。這時負載會先撐不住，圖上的數字只是示意。`]
          : r.pf < 0.6 ? ['bad', `電流只在每半週的 ${f(r.conductionDeg, 0)}° 裡流動，峰值是同功率弦波的 ${f(ratio, 1)} 倍。位移功因有 ${f(r.cosPhi)}，功率因數卻只有 ${f(r.pf)}：問題在波形，不在相位。`]
          : ['idle', `線路電阻把尖峰壓矮、拉寬到 ${f(r.conductionDeg, 0)}°，功率因數升到 ${f(r.pf)}。但這是靠線路上的壓降與損耗換來的，THD 仍有 ${pct(r.thd)}。`],
        plot: {
          xLabel: '相位（度）', yLabel: '輸入電流（A）', x: [0, 360], y: [-top, top],
          series: [
            { label: '整流器的電流', points: wave, tone: 'warn' },
            { label: '同功率的弦波', points: steps(0, 360, 72).map((x) => [x, idealPk * Math.sin(x * Math.PI / 180)]), tone: 'main', dashed: true },
          ],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 02 */
  'pfc-boost': {
    kicker: 'LAB · duty 隨相位變化',
    title: '半個週期裡，duty 從 1 掃到最小再回來',
    intro: '整流後接 Boost，輸出固定在 Vo。拖動相位，看這一刻的輸入電壓與需要的 duty；再把輸入電壓調高或把 Vo 調低，看 duty 什麼時候變成負的。',
    knobs: [
      ['vac', '輸入電壓（有效值）', 90, 264, 2, 230, 'V'],
      ['vo', '輸出電壓 Vo', 300, 450, 5, 400, 'V'],
      ['theta', '相位', 0, 180, 1, 90, '°'],
      ['pin', '輸入功率', 100, 2000, 50, 1000, 'W'],
    ],
    compute(v) {
      const at = (thetaDeg) => boostDuty({ vac: v.vac, vo: v.vo, thetaDeg });
      const now = at(v.theta), peak = at(90), re = emulatedR(v.vac, v.pin);
      const margin = v.vo - peak.vin;
      return {
        readouts: [
          ['輸入峰值電壓', `${f(peak.vin, 0)} V`],
          ['此刻輸入電壓／電流', `${f(now.vin, 0)} V／${f(now.vin / re)} A`],
          ['此刻需要的 duty', now.d < 0 ? '小於 0（管不住）' : f(now.d)],
          ['峰值處的 duty', peak.d < 0 ? '小於 0（管不住）' : f(peak.d, 3)],
          ['模擬電阻 Re', `${f(re, 1)} Ω`],
        ],
        status: margin <= 0 ? ['bad', `輸入峰值 ${f(peak.vin, 0)} V 已經高過輸出 ${f(v.vo, 0)} V。這一段 duty 算出來是負的：開關完全不導通，電流仍經二極體直接灌進電容，PFC 管不住。`]
          : peak.d < 0.05 ? ['bad', `峰值處的 duty 只剩 ${f(peak.d, 3)}，輸出只比輸入峰值高 ${f(margin, 0)} V。導通時間太短，加上輸出漣波，峰值附近的電流很難控制，Vo 要再高一點。`]
          : ['ok', `duty 從過零的 1 降到峰值處的 ${f(peak.d)}，每半個週期來回一次。這一刻 vin = ${f(now.vin, 0)} V，所以 d = 1 − ${f(now.vin, 0)} ÷ ${f(v.vo, 0)} = ${f(now.d)}。`],
        plot: {
          xLabel: '相位（度）', yLabel: 'duty', x: [0, 180], y: [-0.3, 1],
          series: [{ label: 'd(θ) = 1 − |vin| / Vo', points: steps(0, 180, 90).map((x) => [x, at(x).d]), tone: 'main' }],
          markers: [{ x: v.theta, y: now.d, tone: now.d < 0 ? 'warn' : 'alt' }],
          hlines: [{ y: 0, label: 'duty = 0' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 03 */
  'pfc-modes': {
    kicker: 'LAB · 電感電流的包絡',
    title: '同一台機器，什麼時候是 CCM、什麼時候掉進 DCM',
    intro: `固定頻率的 Boost PFC，Vo = ${VO} V，平均電流被控制成弦波。圖上是半個週期裡電感電流的平均、峰值與谷底。把功率或電感調小，看谷底從過零附近開始碰到零。`,
    knobs: [
      ['pin', '輸入功率', 50, 1500, 50, 1000, 'W'],
      ['lUh', '電感', 100, 1000, 20, 500, 'µH'],
      ['vac', '輸入電壓（有效值）', 90, 264, 2, 230, 'V'],
    ],
    choices: [['fsw', '切換頻率', [['65', '65 kHz'], ['130', '130 kHz']]]],
    compute(v) {
      const base = { vac: v.vac, vo: VO, pin: v.pin, lUh: v.lUh, fsw: Number(v.fsw) * 1000 };
      const xs = steps(0, 180, 90), env = xs.map((x) => inductorAt({ ...base, thetaDeg: x }));
      const peak = inductorAt({ ...base, thetaDeg: 90 }), s = ccmShare(base);
      const iMax = Math.max(...env.map((e) => e.iPk));
      const top = Math.max(1, Math.ceil(iMax * 1.2));
      return {
        readouts: [
          ['電感電流最大值', `${f(iMax)} A`],
          ['峰值處的漣波', `${f(peak.ripple)} A`],
          ['K = 2·L·fsw ÷ Re', f(s.k)],
          ['CCM 佔半週的比例', pct(s.share)],
          ['改用 CRM 的峰值', `${f(2 * peak.iAvg)} A`],
        ],
        status: s.share >= 1 ? ['ok', `K = ${f(s.k)}，大於等於 1，整個半週都是 CCM。峰值處的漣波是平均電流的 ${pct(peak.ripple / peak.iAvg)}，電感電流最大 ${f(iMax)} A。`]
          : s.share <= 0 ? ['bad', `K 只有 ${f(s.k)}，整個半週谷底都碰到零，全程 DCM。當成 CCM 來控制的話，取樣到的電流不等於平均值；要加大電感、提高頻率，或改用為 DCM 設計的控制。`]
          : ['idle', `K = ${f(s.k)}：vin 高於 ${f(s.edge, 0)} V 的部分（佔半週 ${pct(s.share)}）是 CCM；靠近過零的地方谷底碰到零，進入 DCM。負載越輕，DCM 這一段越寬。`],
        plot: {
          xLabel: '相位（度）', yLabel: '電感電流（A）', x: [0, 180], y: [0, top],
          series: [
            { label: '峰值', points: xs.map((x, k) => [x, env[k].iPk]), tone: 'warn' },
            { label: '平均', points: xs.map((x, k) => [x, env[k].iAvg]), tone: 'main' },
            { label: '谷底', points: xs.map((x, k) => [x, env[k].iValley]), tone: 'calm' },
          ],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 04 */
  'pfc-current-loop': {
    kicker: 'LAB · 輸入電壓前饋',
    title: '同一個電壓迴路輸出，換了輸入電壓會要多少功率',
    intro: '電流命令 = 電壓迴路輸出 × 整流電壓波形，再除以（或不除以）Vrms 平方。兩種接法都調成「90 V、輸出滿刻度時是 1200 W」。固定電壓迴路輸出，拖動輸入電壓，看功率怎麼變。',
    knobs: [
      ['vrms', '輸入電壓（有效值）', 90, 264, 2, 230, 'V'],
      ['vea', '電壓迴路輸出（滿刻度 = 1）', 0.1, 1, 0.05, 0.5, ''],
      ['lUh', '電感', 100, 1000, 50, 500, 'µH'],
    ],
    choices: [['ff', '乘法器', [['on', '有 Vrms 平方前饋'], ['off', '沒有前饋']]]],
    compute(v) {
      const on = v.ff === 'on';
      const r = multiplierPower({ vea: v.vea, vrms: v.vrms, feedforward: on });
      const cusp = cuspTime({ lUh: v.lUh, vac: v.vrms, pin: r.pin }) * 1e6;
      const xs = steps(90, 264, 58);
      const line = (feedforward) => xs.map((x) => [x, multiplierPower({ vea: v.vea, vrms: x, feedforward }).pin]);
      return {
        readouts: [
          ['輸入功率', `${f(r.pin, 0)} W`],
          ['輸入電流有效值', `${f(r.iRms)} A`],
          ['迴路增益（相對 90 V）', `${f(r.gain)} 倍`],
          ['過零後追不上的時間', `${f(cusp, 0)} µs`],
        ],
        status: on ? ['ok', `有前饋：功率只由電壓迴路輸出決定，維持 ${f(r.pin, 0)} W。輸入電壓改變時，電流振幅自動反比調整（現在 ${f(r.iRms)} A），電壓迴路不必動。`]
          : r.pin > 1200 ? ['bad', `沒有前饋：同一個輸出在 ${f(v.vrms, 0)} V 要求 ${f(r.pin, 0)} W，是 90 V 時的 ${f(r.gain)} 倍，已經超過 1200 W 的額定。要等很慢的電壓迴路把輸出降到 ${f(r.gain, 1)} 分之一，這段時間輸出電壓會先衝高。`]
          : ['idle', `沒有前饋：功率隨輸入電壓的平方變，現在是 90 V 時的 ${f(r.gain)} 倍。電壓迴路的增益也跟著變這麼多倍，很難在整個輸入範圍都補償得好。`],
        plot: {
          xLabel: '輸入電壓（V）', yLabel: '輸入功率（W）', x: [90, 264], y: [0, 11000],
          series: [
            { label: '沒有前饋', points: line(false), tone: 'warn', dashed: on },
            { label: '有前饋', points: line(true), tone: 'main', dashed: !on },
          ],
          markers: [{ x: v.vrms, y: r.pin, tone: on ? 'main' : 'warn' }],
          hlines: [{ y: 1200, label: '額定 1200 W' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 05 */
  'pfc-voltage-loop': {
    kicker: 'LAB · 二倍頻漣波與三次諧波',
    title: '電壓迴路越快，電流越不像弦波',
    intro: `Vo = ${VO} V。上半部算輸出電容上的二倍頻漣波；下半部估算電壓迴路把這個漣波帶進電流命令之後的波形。這是小訊號估算：調變比例很大時，只代表「已經太快」。`,
    knobs: [
      ['po', '輸出功率', 100, 2000, 50, 1000, 'W'],
      ['cUf', '輸出電容', 100, 2000, 20, 680, 'µF'],
      ['fc', '電壓迴路交越頻率', 2, 50, 1, 10, 'Hz'],
    ],
    choices: [
      ['comp', '補償器', [['gain', '單純增益'], ['pole', '加一個極點（2 倍交越頻率）'], ['notch', '加二倍頻陷波']]],
      ['line', '線頻', [['50', '50 Hz'], ['60', '60 Hz']]],
    ],
    compute(v) {
      const fline = Number(v.line);
      const vpp = rippleVpp({ po: v.po, fline, cUf: v.cUf, vo: VO });
      const r = loopRipple({ fc: v.fc, fline, comp: v.comp });
      const xs = steps(0, 360, 120);
      return {
        readouts: [
          ['輸出漣波（峰對峰）', `${f(vpp, 1)} V`],
          ['漣波頻率', `${2 * fline} Hz`],
          ['電流命令被調變', pct(r.m, 1)],
          ['三次諧波', pct(r.third, 1)],
          ['功率因數（只算這一項）', f(r.pf, 4)],
        ],
        status: r.third > 0.05 ? ['bad', `電壓迴路在 ${2 * fline} Hz 還有 ${f(r.m)} 的增益，把 ${f(vpp, 1)} V 的漣波當成誤差去修，電流命令被調變 ${pct(r.m, 0)}，三次諧波約 ${pct(r.third, 1)}。要降低交越頻率，或加極點、陷波。`]
          : r.third > 0.02 ? ['idle', `三次諧波約 ${pct(r.third, 1)}。這個量只由迴路在 ${2 * fline} Hz 的增益決定：加大電容會讓漣波（現在 ${f(vpp, 1)} V）變小，但交越頻率不變的話，失真一樣。`]
          : ['ok', `迴路在 ${2 * fline} Hz 的增益只有 ${f(r.m, 3)}，幾乎看不見 ${f(vpp, 1)} V 的漣波，三次諧波約 ${pct(r.third, 1)}。代價是負載突變時要等很久才修得回來。`],
        plot: {
          xLabel: '相位（度）', yLabel: '輸入電流（峰值 = 1）', x: [0, 360], y: [-1.6, 1.6],
          series: [
            { label: '被漣波調變', points: xs.map((x) => [x, r.wave(x)]), tone: 'warn' },
            { label: '理想弦波', points: xs.map((x) => [x, Math.sin(x * Math.PI / 180)]), tone: 'main', dashed: true },
          ],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 06 */
  'pfc-crm': {
    kicker: 'LAB · 臨界模式的切換頻率',
    title: '導通時間固定，頻率跟著相位與負載跑',
    intro: `固定導通時間的臨界模式，Vo = ${VO} V。圖上是半個週期裡的切換頻率。把功率調小或輸入電壓調高，看整條曲線往上抬；把電感或功率調大，看峰值處的頻率掉下來。`,
    knobs: [
      ['vac', '輸入電壓（有效值）', 90, 264, 1, 115, 'V'],
      ['pin', '輸入功率', 10, 300, 10, 200, 'W'],
      ['lUh', '電感', 100, 600, 10, 300, 'µH'],
      ['theta', '相位', 0, 180, 1, 90, '°'],
    ],
    compute(v) {
      const at = (thetaDeg) => crmAt({ vac: v.vac, vo: VO, pin: v.pin, lUh: v.lUh, thetaDeg });
      const now = at(v.theta), peak = at(90);
      const fMin = now.fMin / 1000, fMax = now.fMax / 1000;
      return {
        readouts: [
          ['導通時間 ton', `${f(now.ton * 1e6)} µs`],
          ['此相位的切換頻率', `${f(now.fsw / 1000, 0)} kHz`],
          ['最低頻率（峰值處）', `${f(fMin, 0)} kHz`],
          ['電感電流峰值', `${f(peak.iPk)} A`],
          ['此相位的谷底電壓', `${f(valleyVoltage(now.vin, VO), 0)} V`],
        ],
        status: fMin < 20 ? ['bad', `峰值處的頻率只有 ${f(fMin, 1)} kHz，掉進可聽範圍。導通時間 ${f(now.ton * 1e6, 1)} µs 太長：電感太大，或這個電感不適合這麼大的功率。`]
          : fMax > 500 ? ['bad', `導通時間只有 ${f(now.ton * 1e6)} µs，公式算出過零處要切到 ${f(fMax, 0)} kHz。實際的控制器會限制最高頻率或跳過谷底，這一段不再是臨界模式。`]
          : ['ok', `ton 固定 ${f(now.ton * 1e6)} µs，頻率從過零處的 ${f(fMax, 0)} kHz 降到峰值處的 ${f(fMin, 0)} kHz。電感電流峰值 ${f(peak.iPk)} A，是輸入電流峰值 ${f(peak.iAvg)} A 的兩倍。`],
        plot: {
          xLabel: '相位（度）', yLabel: '切換頻率（kHz）', x: [0, 180], y: [0, 500],
          series: [{ label: 'fsw(θ)', points: steps(0, 180, 90).map((x) => [x, at(x).fsw / 1000]), tone: 'main' }],
          markers: [{ x: v.theta, y: now.fsw / 1000, tone: 'alt' }],
          hlines: [{ y: 20, label: '20 kHz' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 07 */
  'pfc-bridgeless': {
    kicker: 'LAB · 兩相交錯的漣波抵銷',
    title: 'duty 走到 0.5，輸入漣波就消失',
    intro: `兩個相同的 Boost 錯開 180°，Vo = ${VO} V。圖上是半個週期裡單相電感的漣波，以及兩相合成後的輸入漣波（都是峰對峰）。拖動相位，找出合成漣波為零的地方。`,
    knobs: [
      ['vac', '輸入電壓（有效值）', 90, 264, 2, 230, 'V'],
      ['lUh', '每一相的電感', 100, 600, 10, 300, 'µH'],
      ['theta', '相位', 0, 180, 1, 90, '°'],
    ],
    choices: [['fsw', '每一相的切換頻率', [['65', '65 kHz'], ['130', '130 kHz']]]],
    compute(v) {
      const fsw = Number(v.fsw) * 1000;
      const at = (thetaDeg) => interleaveAt({ vac: v.vac, vo: VO, lUh: v.lUh, fsw, thetaDeg });
      const now = at(v.theta), vpk = Math.SQRT2 * v.vac;
      const crosses = vpk > VO / 2;
      const zeroAt = crosses ? Math.asin(VO / 2 / vpk) * 180 / Math.PI : 0;
      const xs = steps(0, 180, 180);
      const top = Math.ceil(VO / (4 * v.lUh * 1e-6 * fsw) * 1.15);
      return {
        readouts: [
          ['此相位的 duty', f(now.d)],
          ['單相漣波', `${f(now.single)} A`],
          ['合成輸入漣波', `${f(now.total)} A`],
          ['剩下的比例 K', pct(now.k)],
          ['完全抵銷的相位', crosses ? `${f(zeroAt, 0)}° 與 ${f(180 - zeroAt, 0)}°` : '不會出現'],
        ],
        status: now.single <= 0.05 ? ['idle', `這一刻在過零附近，vin 只有 ${f(now.vin, 0)} V，兩相的漣波本身都接近零，談不上抵銷。把相位往中間移，看漣波長出來之後剩下多少。`]
          : now.k < 0.06 ? ['ok', `這一刻 vin = ${f(now.vin, 0)} V，幾乎是 Vo 的一半，duty = ${f(now.d)}。一相上升的斜率等於另一相下降的斜率，合成的輸入漣波幾乎為零。`]
          : !crosses ? ['idle', `輸入峰值只有 ${f(vpk, 0)} V，到不了 ${VO / 2} V，duty 一直大於 0.5，不會出現完全抵銷的點。這一刻還剩 ${pct(now.k)}（${f(now.total)} A），漣波頻率是 ${2 * Number(v.fsw)} kHz。`]
          : ['idle', `這一刻 duty = ${f(now.d)}，合成漣波是單相的 ${pct(now.k)}（${f(now.total)} A），頻率變成 ${2 * Number(v.fsw)} kHz。把相位移到 ${f(zeroAt, 0)}° 或 ${f(180 - zeroAt, 0)}°，duty 剛好 0.5，漣波抵銷為零。`],
        plot: {
          xLabel: '相位（度）', yLabel: '漣波峰對峰（A）', x: [0, 180], y: [0, top],
          series: [
            { label: '單相電感', points: xs.map((x) => [x, at(x).single]), tone: 'mute' },
            { label: '兩相合成', points: xs.map((x) => [x, at(x).total]), tone: 'main' },
          ],
          markers: [{ x: v.theta, y: now.total, tone: 'alt' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 08 */
  'pfc-design': {
    kicker: 'LAB · 設計計算器',
    title: '從規格算出電感與輸出電容',
    intro: '固定條件：效率 0.96、Vo = 400 V、線頻 50 Hz、允許漣波 20 V（峰對峰）、保持時間結束時最低 300 V。調整功率、最低輸入電壓、保持時間與漣波比例，看電感與電容怎麼變，以及電容是被哪個條件決定的。',
    knobs: [
      ['po', '輸出功率', 200, 3000, 20, 960, 'W'],
      ['vacMin', '最低輸入電壓', 85, 120, 1, 90, 'V'],
      ['tHold', '保持時間', 5, 40, 1, 20, 'ms'],
      ['ripple', '漣波佔輸入電流峰值', 10, 50, 1, 30, '%'],
    ],
    choices: [['fsw', '切換頻率', [['65', '65 kHz'], ['130', '130 kHz']]]],
    compute(v) {
      const spec = { po: v.po, eff: 0.96, vacMin: v.vacMin, vo: VO, fsw: Number(v.fsw) * 1000, ripple: v.ripple / 100, fline: 50, dvpp: 20, vMin: 300 };
      const r = design({ ...spec, tHold: v.tHold / 1000 });
      const uF = (c) => c * 1e6;
      const xs = steps(5, 40, 35);
      const top = Math.ceil(uF(design({ ...spec, tHold: 0.04 }).c) * 1.1 / 100) * 100;
      return {
        readouts: [
          ['輸入電流峰值', `${f(r.iPk, 1)} A`],
          ['電感量', `${f(r.l * 1e6, 0)} µH`],
          ['電感峰值電流', `${f(r.iLpk, 1)} A`],
          ['輸出電容（取大者）', `${f(uF(r.c), 0)} µF`],
          ['開關電流有效值', `${f(r.iSwRms, 1)} A`],
        ],
        status: r.iLpk > 30 ? ['bad', `電感峰值電流 ${f(r.iLpk, 1)} A，單相的電感、開關與整流橋都很吃力。這個功率通常會拆成兩相交錯，或提高最低輸入電壓的規格。`]
          : r.limit === 'hold' ? ['ok', `電容由保持時間決定：撐 ${f(v.tHold, 0)} ms 需要 ${f(uF(r.cHold), 0)} µF，比漣波條件的 ${f(uF(r.cRipple), 0)} µF 大。電感 ${f(r.l * 1e6, 0)} µH，飽和電流要高於 ${f(r.iLpk, 1)} A 並留餘裕。`]
          : ['idle', `保持時間只要 ${f(v.tHold, 0)} ms，需要 ${f(uF(r.cHold), 0)} µF；這時反而是 20 V 漣波的條件比較嚴，需要 ${f(uF(r.cRipple), 0)} µF。兩個條件都要算，取大的。`],
        plot: {
          xLabel: '保持時間（ms）', yLabel: '需要的電容（µF）', x: [5, 40], y: [0, top],
          series: [
            { label: '保持時間條件', points: xs.map((x) => [x, uF(design({ ...spec, tHold: x / 1000 }).cHold)]), tone: 'main' },
            { label: '漣波條件', points: xs.map((x) => [x, uF(r.cRipple)]), tone: 'calm', dashed: true },
          ],
          markers: [{ x: v.tHold, y: uF(r.c), tone: 'alt' }],
        },
      };
    },
  },
};

// 章節頁並排顯示的兩個圖解：問題（電流尖峰）與解法（duty 隨相位變化）。
export const FEATURED = ['pfc-why', 'pfc-boost'];

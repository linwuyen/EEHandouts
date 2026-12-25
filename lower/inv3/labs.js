// 下冊 CH03 三相變流器：參數式互動圖解的宣告。畫面由 digital/shared/param-lab.js 產生。
// 文字都是純文字；compute() 是純函式，數字全部由 model.js 計算。例子的數字是教學設計，不代表任何實機。
import {
  BASE, VECTORS, threePhase, clarke, abcToDq, linearLimit, svpwmTimes, switchState, commands, modulationStats, INJECTION_LIMIT,
  dqPower, limitVector, coupling, delayMargin, simulateDq, sequences, dqRipple, phaseCurrent,
} from './model.js';

const f = (n, d = 2) => (Math.abs(n) < 0.5 * 10 ** -d ? 0 : n).toFixed(d).replace('-', '−');
const range = (n, from, to) => Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n);
const SQRT3 = Math.sqrt(3);
// 圖的繪圖區寬高比（param-lab.js：寬 490、高 178），向量平面用它讓六邊形不變形。
const ASPECT = 490 / 178;

export const LABS = {
  /* ------------------------------------------------------------ 01 */
  'inv3-spwm': {
    kicker: 'LAB · 三相 SPWM',
    title: '同一個直流鏈，線電壓最多能到多少',
    intro: '拖動直流鏈電壓與調變指數 m，看線電壓的基波。再切換調變方式，比較純弦波命令與加了零序量之後的線性上限。超過上限的部分用削頂後的平均模型計算。',
    knobs: [
      ['vdc', '直流鏈電壓 Vdc', 500, 900, 10, BASE.vdc, 'V'],
      ['m', '調變指數 m', 0, 1.3, 0.01, 0.89, ''],
    ],
    choices: [['mode', '調變方式', [['spwm', '純弦波命令（SPWM）'], ['svpwm', '加零序量（等效 SVPWM）']]]],
    compute(v) {
      const method = v.mode === 'svpwm' ? 'minmax' : 'none';
      const limit = INJECTION_LIMIT[method];
      const s = modulationStats({ m: v.m, method, samples: 360 });
      const linePeak = s.linePeakPerVdc * v.vdc, ideal = (SQRT3 / 2) * v.m * v.vdc;
      const curve = (name) => range(26, 0, 1.3).map((m) => [m, (modulationStats({ m, method: name, samples: 180 }).linePeakPerVdc * v.vdc) / Math.SQRT2]);
      const top = linearLimit(v.vdc)[v.mode === 'svpwm' ? 'svpwm' : 'spwm'];
      return {
        readouts: [
          ['相電壓基波峰值', `${f(linePeak / SQRT3, 0)} V`],
          ['線電壓基波峰值', `${f(linePeak, 0)} V`],
          ['線電壓基波有效值', `${f(linePeak / Math.SQRT2, 0)} V`],
          ['線性上限', `m = ${f(limit, 3)}（線電壓有效值 ${f(top.lineRms, 0)} V）`],
        ],
        status: v.m === 0 ? ['idle', 'm = 0：三個橋臂的占空比都是 50%，三相輸出相同，線電壓沒有基波。']
          : s.saturated ? ['bad', `m = ${f(v.m)} 超過線性上限 ${f(limit, 3)}：命令的頂端被載波削掉，線電壓基波峰值${f(linePeak, 0) === f(ideal, 0) ? `約 ${f(linePeak, 0)} V，已經比公式算的略少（差不到 1 V）` : `只有 ${f(linePeak, 0)} V，比公式算的 ${f(ideal, 0)} V 少`}，而且多出低次諧波。`]
          : v.mode === 'svpwm' ? ['ok', `三相一起加零序量，線電壓不變，m 可以用到 1.155。現在線電壓峰值是 Vdc 的 ${f((100 * linePeak) / v.vdc, 1)}%，上限是 100%。`]
          : ['ok', `線電壓基波峰值 = ${f(v.m)} × 0.866 × ${f(v.vdc, 0)} = ${f(linePeak, 0)} V。純弦波命令最多用到 m = 1，也就是 Vdc 的 86.6%。`],
        plot: {
          xLabel: '調變指數 m', yLabel: '線電壓有效值（V）', x: [0, 1.3], y: [0, 750],
          series: [
            { label: '純弦波命令', points: curve('none'), tone: 'main' },
            { label: '加零序量', points: curve('minmax'), tone: 'alt', dashed: true },
          ],
          markers: [{ x: v.m, y: linePeak / Math.SQRT2, tone: v.mode === 'svpwm' ? 'alt' : 'main' }],
          vlines: [{ x: limit, label: '線性上限' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 02 */
  'inv3-svpwm': {
    kicker: 'LAB · 空間向量',
    title: '參考向量落在哪個扇區，三段時間各多長',
    intro: '開關週期固定 100 µs。拖動參考向量的長度（相電壓峰值）與角度，看它用到哪兩個相鄰向量、各輸出多久。圖上的六邊形是做得出來的範圍，虛線圓是能轉一整圈的上限。',
    knobs: [
      ['vref', '參考向量長度', 0, 420, 1, BASE.vPeak, 'V'],
      ['angle', '參考向量角度', 0, 359, 1, 20, '°'],
      ['vdc', '直流鏈電壓 Vdc', 520, 900, 10, BASE.vdc, 'V'],
    ],
    compute(v) {
      const ts = 100;
      const t = svpwmTimes({ vref: v.vref, thetaDeg: v.angle, vdc: v.vdc, ts });
      const tip = [v.vref * Math.cos((v.angle * Math.PI) / 180), v.vref * Math.sin((v.angle * Math.PI) / 180)];
      const hexagon = [...VECTORS, VECTORS[0]].map((bits) => { const s = switchState([...bits].map(Number), v.vdc); return [s.alpha, s.beta]; });
      const circle = range(72, 0, 2 * Math.PI).map((a) => [t.circle * Math.cos(a), t.circle * Math.sin(a)]);
      const half = 0.82 * v.vdc;
      return {
        readouts: [
          ['扇區', `第 ${t.sector} 扇區（扇區內 ${f(t.localDeg, 0)}°）`],
          ['相鄰向量', `${t.first} 與 ${t.second}`],
          ['T1（前一個向量）', `${f(t.t1, 1)} µs`],
          ['T2（後一個向量）', `${f(t.t2, 1)} µs`],
          ['T0（零向量）', `${f(t.t0, 1)} µs`],
        ],
        status: v.vref === 0 ? ['idle', '參考向量長度是 0：整個週期都輸出零向量，三相輸出相同，線電壓為 0。']
          : !t.feasible ? ['bad', `參考向量超出六邊形：T1 + T2 = ${f(t.t1 + t.t2, 1)} µs，比週期 100 µs 還長，T0 變成負的，做不出來。這個角度最長只能到 ${f(t.edge, 0)} V。`]
          : v.vref > t.circle ? ['bad', `這個角度還做得出來，但長度已超過內切圓 ${f(t.circle, 0)} V。轉到扇區中央（扇區內 30°）就會超出六邊形，輸出不再是圓。`]
          : ['ok', `${t.first} 輸出 ${f(t.t1, 1)} µs、${t.second} 輸出 ${f(t.t2, 1)} µs，平均起來就是參考向量；剩下的 ${f(t.t0, 1)} µs 給零向量。長度是線性上限 ${f(t.circle, 0)} V 的 ${f((100 * v.vref) / t.circle, 0)}%。`],
        plot: {
          xLabel: 'α 軸電壓（V）', yLabel: 'β 軸電壓（V）', x: [-half * ASPECT, half * ASPECT], y: [-half, half],
          series: [
            { label: '六邊形邊界', points: hexagon, tone: 'main' },
            { label: '內切圓', points: circle, tone: 'mute', dashed: true },
            { label: '參考向量', points: [[0, 0], tip], tone: t.feasible ? 'alt' : 'warn' },
          ],
          markers: [{ x: tip[0], y: tip[1], tone: t.feasible ? 'alt' : 'warn' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 03 */
  'inv3-zero-seq': {
    kicker: 'LAB · 零序注入',
    title: '三相一起加一個量，命令波形變成什麼樣子',
    intro: '命令以 Vdc/2 為 1，載波範圍是 −1 到 +1。選一種零序量，看 A 相命令怎麼變；線電壓不會變。不連續 PWM 會讓命令貼在 ±1 上，那段時間這一相不切換。開關損耗假設和切換瞬間的電流大小成正比。',
    knobs: [
      ['m', '調變指數 m', 0.1, 1.3, 0.01, 1, ''],
      ['phi', '電流落後電壓的角度', -90, 90, 5, 0, '°'],
    ],
    choices: [['method', '零序量', [['none', '不注入'], ['third', '三次諧波'], ['minmax', 'min-max'], ['dpwm60', '不連續：正負峰各 60°'], ['dpwmmax', '不連續：夾上軌 120°']]]],
    compute(v) {
      const s = modulationStats({ m: v.m, method: v.method, phiDeg: v.phi });
      const limit = INJECTION_LIMIT[v.method];
      const angles = range(180, 0, 360);
      const at = angles.map((a) => commands({ m: v.m, thetaDeg: a, method: v.method }));
      const discontinuous = v.method.startsWith('dpwm');
      return {
        readouts: [
          ['A 相命令峰值', f(s.peak, 3)],
          ['線電壓基波峰值', `${f(s.linePeakPerVdc, 3)} × Vdc`],
          ['每相不切換的角度', `${f(s.clampDeg, 0)}°`],
          ['相對開關損耗', `${f(100 * s.lossRatio, 0)}%`],
        ],
        status: s.saturated ? ['bad', `命令峰值 ${f(s.peak, 3)} 超過載波的 ±1，超出的部分被削頂，線電壓開始失真。這種方式的線性上限是 m = ${f(limit, 3)}。`]
          : discontinuous && s.lossRatio > 0.7 ? ['idle', `每相有 ${f(s.clampDeg, 0)}° 不切換，切換次數少三分之一。但電流相位差 ${f(Math.abs(v.phi), 0)}°，休息的區間對到電流較小的時候，開關損耗只降到連續 PWM 的 ${f(100 * s.lossRatio, 0)}%。`]
          : discontinuous ? ['ok', `命令貼在 ±1 的 ${f(s.clampDeg, 0)}° 內，這一相不切換，切換次數少三分之一。休息的區間對到電流較大的時候，開關損耗降到連續 PWM 的 ${f(100 * s.lossRatio, 0)}%。`]
          : v.method === 'none' ? ['ok', `純弦波命令，峰值就是 m = ${f(v.m)}。離載波上限還有 ${f(1 - s.peak, 3)}，m 最多只能到 1。`]
          : ['ok', `零序量把命令峰值從 ${f(v.m)} 壓到 ${f(s.peak, 3)}（0.866 倍），線電壓不變。所以 m 可以開到 1.155 才碰到載波。`],
        plot: {
          xLabel: '角度（度）', yLabel: '命令（Vdc/2 為 1）', x: [0, 360], y: [-1.5, 1.5],
          series: [
            { label: '原始 A 相', points: angles.map((a, k) => [a, at[k].raw[0]]), tone: 'mute', dashed: true },
            { label: '注入後 A 相', points: angles.map((a, k) => [a, at[k].cmd[0]]), tone: 'main' },
            { label: '零序量', points: angles.map((a, k) => [a, at[k].v0]), tone: 'alt' },
          ],
          hlines: [{ y: 1, label: '載波上限' }, { y: -1, label: '載波下限' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 04 */
  'inv3-clarke-park': {
    kicker: 'LAB · 座標轉換',
    title: '三條弦波，怎麼變成兩個不動的數字',
    intro: `平衡電網的相電壓峰值固定 ${BASE.vPeak} V。拖動電壓向量的角度，看三相瞬時值、αβ 與 dq。再把 Park 轉換用的角度故意弄偏，或加入一點負序電壓，看 d、q 還是不是直流。`,
    knobs: [
      ['theta', '電壓向量角度', 0, 360, 5, 30, '°'],
      ['delta', 'Park 用的角度落後多少', -90, 90, 1, 0, '°'],
      ['neg', '負序電壓（正序的百分比）', 0, 20, 1, 0, '%'],
    ],
    compute(v) {
      const vNeg = (BASE.vPeak * v.neg) / 100;
      const abcAt = (theta) => { const p = threePhase(BASE.vPeak, theta), n = threePhase(vNeg, -theta); return p.map((x, k) => x + n[k]); };
      const dqAt = (theta) => abcToDq(abcAt(theta), theta - v.delta);
      const abc = abcAt(v.theta), ab = clarke(abc), dq = dqAt(v.theta);
      const angles = range(180, 0, 360), all = angles.map(dqAt);
      return {
        readouts: [
          ['三相瞬時值 a、b、c', abc.map((x) => f(x, 0)).join('、') + ' V'],
          ['vα、vβ', `${f(ab.alpha, 0)}、${f(ab.beta, 0)} V`],
          ['vd', `${f(dq.d, 1)} V`],
          ['vq', `${f(dq.q, 1)} V`],
        ],
        status: v.neg > 0 ? ['bad', `負序電壓 ${f(vNeg, 1)} V 是反方向旋轉的向量。在正轉的座標上，它讓 vd、vq 每個電網週期擺動兩次（50 Hz 系統是 100 Hz），幅度 ±${f(vNeg, 1)} V。這不是直流，PI 追不乾淨。`]
          : v.delta !== 0 ? ['bad', `座標${v.delta > 0 ? '落後' : '超前'}電壓向量 ${f(Math.abs(v.delta), 0)}°：vd = ${BASE.vPeak} × cos(${f(v.delta, 0)}°) = ${f(dq.d, 1)} V，vq = ${BASE.vPeak} × sin(${f(v.delta, 0)}°) = ${f(dq.q, 1)} V。PLL 看到 vq 為${v.delta > 0 ? '正，會把角度往前推' : '負，會把角度往後拉'}，直到 vq 回到 0。`]
          : ['ok', `d 軸對準電壓向量：不管向量轉到哪個角度，vd 都是 ${BASE.vPeak} V、vq 都是 0。三條一直在變的弦波，變成兩個不動的數字。`],
        plot: {
          xLabel: '電壓向量角度（度）', yLabel: '電壓（V）', x: [0, 360], y: [-400, 400],
          series: [
            { label: 'A 相電壓', points: angles.map((a) => [a, abcAt(a)[0]]), tone: 'mute', dashed: true },
            { label: 'vd', points: angles.map((a, k) => [a, all[k].d]), tone: 'main' },
            { label: 'vq', points: angles.map((a, k) => [a, all[k].q]), tone: 'alt' },
          ],
          markers: [{ x: v.theta, y: dq.d, tone: 'main' }, { x: v.theta, y: dq.q, tone: 'alt' }],
          vlines: [{ x: v.theta, label: '現在' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 05 */
  'inv3-dq-control': {
    kicker: 'LAB · dq 電流迴路',
    title: '改 id 的命令，iq 會不會被帶走',
    intro: `電網 ${BASE.freq} Hz、相電壓峰值 ${BASE.vPeak} V，電阻 ${BASE.R} Ω，取樣與開關頻率 ${BASE.fs / 1000} kHz，直流鏈 ${BASE.vdc} V。PI 用極零點對消設計，電網電壓前饋一直開著。在 2 ms 把 id 命令從 0 拉高，比較有沒有解耦前饋的差別；再把頻寬拉高，看延遲的影響。`,
    knobs: [
      ['fc', '電流迴路頻寬', 100, 1500, 50, 500, 'Hz'],
      ['l', '濾波電感 L', 1, 5, 0.5, BASE.L * 1000, 'mH'],
      ['step', 'id 命令', 5, 30, 1, 20, 'A'],
    ],
    choices: [['dec', '解耦前饋', [['on', '開啟'], ['off', '關閉']]]],
    compute(v) {
      const L = v.l / 1000;
      const s = simulateDq({ L, fc: v.fc, idStep: v.step, decouple: v.dec === 'on' });
      const c = coupling({ freq: BASE.freq, L, id: v.step, iq: 0 });
      const pm = delayMargin({ fc: v.fc, fs: BASE.fs });
      const clipped = s.saturatedSteps > 0 ? `另外，PI 一開始要的電壓超過上限 ${f(s.vMax, 0)} V，輸出被夾住 ${s.saturatedSteps} 拍，電流只能以固定斜率上升。` : '';
      return {
        readouts: [
          ['Kp = L × ωc', `${f(s.kp)} V/A`],
          ['Ki = R × ωc', `${f(s.ki, 0)} V/(A·s)`],
          ['q 軸耦合電壓 ωL × id', `${f(c.qTerm, 1)} V`],
          ['iq 最大偏移', `${f(s.iqPeak)} A`],
          ['估算相位餘裕', `${f(pm.pmDeg, 0)}°`],
        ],
        status: pm.pmDeg < 45 ? ['bad', `頻寬 ${f(v.fc, 0)} Hz 太接近取樣頻率：1.5 拍延遲在這個頻率落後 ${f(pm.lagDeg, 0)}°，相位餘裕只剩 ${f(pm.pmDeg, 0)}°，id 衝過頭 ${f(s.overshoot, 1)} A${pm.pmDeg < 20 ? '，而且來回震盪很久才停' : ''}。${clipped}`]
          : v.dec === 'off' ? ['bad', `沒有解耦：id 上升時，q 軸多出 ${f(c.qTerm, 1)} V 的耦合電壓，把 iq 推開 ${f(s.iqPeak)} A，再以 L/R = ${f((1000 * L) / BASE.R, 0)} ms 的時間常數慢慢回來。${clipped}`]
          : ['ok', `解耦前饋先把 ωL × id = ${f(c.qTerm, 1)} V 加到 q 軸輸出，iq 只偏移 ${f(s.iqPeak)} A（殘餘來自一拍的延遲）。${s.rise95Ms === null ? '' : `id 在步階後 ${f(s.rise95Ms, 1)} ms 到達命令的九成五。`}${clipped}`],
        plot: {
          xLabel: '時間（ms）', yLabel: '電流（A）', x: [0, 40], y: [-10, 40],
          series: [
            { label: 'id 命令', points: s.points.map((p) => [p.t, p.ref]), tone: 'mute', dashed: true },
            { label: 'id', points: s.points.map((p) => [p.t, p.id]), tone: 'main' },
            { label: 'iq', points: s.points.map((p) => [p.t, p.iq]), tone: 'alt' },
          ],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 06 */
  'inv3-standalone': {
    kicker: 'LAB · 不平衡負載',
    title: '三相負載不一樣大時，dq 與中性線看到什麼',
    intro: '三相四線，各相接電阻性負載。拖動三相電流的有效值，看它拆成正序、負序、零序各多少，以及 id、iq 在一個基本波週期內的樣子（峰值）。',
    knobs: [
      ['ia', 'A 相電流（有效值）', 0, 30, 1, 10, 'A'],
      ['ib', 'B 相電流（有效值）', 0, 30, 1, 10, 'A'],
      ['ic', 'C 相電流（有效值）', 0, 30, 1, 4, 'A'],
    ],
    compute(v) {
      const s = sequences(v), r = dqRipple({ ...v, samples: 180 });
      return {
        readouts: [
          ['正序電流', `${f(s.pos, 1)} A`],
          ['負序電流', `${f(s.neg, 1)} A`],
          ['中性線電流', `${f(s.neutral, 1)} A`],
          ['id 的平均', `${f(r.dMean, 1)} A`],
          ['id 的擺動（峰對峰）', `${f(r.ripplePp, 1)} A`],
        ],
        status: s.pos === 0 ? ['idle', '沒有負載：三相電流都是 0。']
          : s.neg < 0.05 ? ['ok', `三相一樣大：負序與零序都是 0，id 是一條 ${f(r.dMean, 1)} A 的直線，中性線沒有電流。PI 可以把它控制得很好。`]
          : ['bad', `三相不一樣大：負序 ${f(s.neg, 1)} A 讓 id、iq 以兩倍頻（100 Hz）擺動 ±${f(r.ripplePp / 2, 1)} A；零序讓中性線流過 ${f(s.neutral, 1)} A。只靠 PI 的電壓迴路壓不住這個擺動，三相輸出電壓會大小不一。`],
        plot: {
          xLabel: '電氣角（度）', yLabel: '電流（A）', x: [0, 360], y: [-20, 50],
          series: [
            { label: 'id', points: r.points.map((p) => [p.deg, p.d]), tone: 'main' },
            { label: 'iq', points: r.points.map((p) => [p.deg, p.q]), tone: 'alt' },
          ],
          hlines: [{ y: r.dMean, label: 'id 平均' }],
        },
      };
    },
  },

  /* ------------------------------------------------------------ 07 */
  'inv3-grid': {
    kicker: 'LAB · 併網功率',
    title: 'id 管有功，iq 管無功',
    intro: `d 軸已對齊電網電壓（vq = 0）。額定相電壓峰值 ${BASE.vPeak} V，變流器電流上限是峰值 ${BASE.iMax} A。拖動 id 與 iq，看有功、無功與相電流；再把電網電壓拉低，模擬電壓驟降。`,
    knobs: [
      ['id', 'd 軸電流 id', -40, 40, 1, 21, 'A'],
      ['iq', 'q 軸電流 iq', -40, 40, 1, 0, 'A'],
      ['grid', '電網電壓（額定的百分比）', 20, 110, 5, 100, '%'],
    ],
    compute(v) {
      const vd = (BASE.vPeak * v.grid) / 100;
      const s = dqPower({ vd, id: v.id, iq: v.iq });
      const lim = limitVector({ id: v.id, iq: v.iq, iMax: BASE.iMax });
      const rated = dqPower({ vd: BASE.vPeak, id: v.id, iq: v.iq });
      const angles = range(180, 0, 360);
      const side = v.id > 0 ? (v.iq < 0 ? '送出有功，電流落後電壓' : v.iq > 0 ? '送出有功，電流超前電壓' : '送出有功，電流與電壓同相') : v.id < 0 ? '吸收有功' : '只有無功';
      return {
        readouts: [
          ['有功功率 P', `${f(s.p / 1000)} kW`],
          ['無功功率 Q', `${f(s.q / 1000)} kvar`],
          ['功率因數', s.iPeak === 0 ? '—（沒有電流）' : `${f(Math.abs(s.pf), 3)}（${side}）`],
          ['相電流峰值', `${f(s.iPeak, 1)} A`],
        ],
        status: s.iPeak === 0 ? ['idle', '沒有電流：變流器掛在電網上，但不送也不收功率。']
          : lim.limited ? ['bad', `相電流峰值 ${f(s.iPeak, 1)} A 超過上限 ${BASE.iMax} A。控制器會把電流向量等比例縮回去：id = ${f(lim.id, 1)} A、iq = ${f(lim.iq, 1)} A，功率跟著變少。`]
          : v.grid < 90 && v.id !== 0 ? ['bad', `電網電壓只剩 ${f(v.grid, 0)}%：同樣的電流，${v.id < 0 ? '吸收的有功' : '有功'}從 ${f(Math.abs(rated.p) / 1000)} kW 掉到 ${f(Math.abs(s.p) / 1000)} kW。想${v.id < 0 ? '維持' : '送回'}原來的功率，id 要放大到 ${f((v.id * 100) / v.grid, 1)} A${Math.hypot((v.id * 100) / v.grid, v.iq) > BASE.iMax ? '，已經超過電流上限' : ''}。`]
          : v.iq !== 0 ? ['ok', `iq 為${v.iq < 0 ? '負，Q 為正：變流器向電網送出無功' : '正，Q 為負：變流器從電網吸收無功'}。有功仍然只由 id 決定，但相電流峰值從 ${f(Math.abs(v.id), 1)} A 增加到 ${f(s.iPeak, 1)} A，佔用了電流額度。`]
          : v.id < 0 ? ['ok', `id 為負、iq = 0：功率由電網流向直流鏈，變流器當整流器用。A 相電流和 A 相電壓剛好反相，${f(-s.p / 1000)} kW 全部是有功。`]
          : ['ok', `iq = 0，功率因數 1：P = 1.5 × ${f(vd, 0)} × ${f(v.id, 0)} = ${f(s.p / 1000)} kW，A 相電流和 A 相電壓完全同相。`],
        plot: {
          xLabel: '電氣角（度）', yLabel: '電壓 ÷ 10（V）、電流（A）', x: [0, 360], y: [-60, 60],
          series: [
            { label: 'A 相電壓 ÷ 10', points: angles.map((a) => [a, threePhase(vd, a)[0] / 10]), tone: 'mute', dashed: true },
            { label: 'A 相電流', points: angles.map((a) => [a, phaseCurrent({ id: v.id, iq: v.iq }, a)]), tone: 'main' },
          ],
          hlines: [{ y: BASE.iMax, label: '電流上限' }, { y: -BASE.iMax }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩節的圖解。
export const FEATURED = ['inv3-svpwm', 'inv3-clarke-park'];

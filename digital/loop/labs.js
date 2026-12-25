// 多迴路、限制與保護時序章的互動圖解。畫面由 digital/shared/param-lab.js 產生；數值全部由 model.js 計算。
// 文字都是純文字；compute() 是純函式；所有數字都是教學虛構。
import {
  UNIT, minSelect, trimRun, TRIM, toQ, qMul, sat16, wrap16, ladder, tripOvershoot, tripBand,
  busTimeMs, busVolt, busVoltBleed, busTimeBleedMs, deadTime, deadError, squareFundamental, legRipple, rippleAt, sampleAt,
} from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');
// 旋鈕的值是 0.1、0.05 這種小數，相減後會差一點點；和門檻比較之前先消掉浮點誤差。
const snap = (n) => Math.round(n * 1e6) / 1e6;
const MODE = { cv: '定電壓', cp: '定功率', cc: '定電流' };

export const LABS = {
  'dloop-cvccp': {
    kicker: 'LAB · 三迴路取最小',
    title: '改變負載，看誰在控制輸出',
    intro: '三個迴路各算一個想要的輸出電壓，實際輸出取最小的那一個。拖動負載電阻，工作點會沿著定電壓、定功率、定電流三段邊界移動。數字都是教學虛構。',
    knobs: [
      ['r', '負載電阻', 2, 100, 1, 50, 'Ω'],
      ['vset', '電壓設定', 20, 200, 5, 200, 'V'],
      ['iset', '電流設定', 1, 10, 0.5, 10, 'A'],
      ['pset', '功率設定', 100, 1000, 50, 1000, 'W'],
    ],
    compute(v) {
      const s = minSelect(v);
      const sorted = [s.cv, s.cp, s.cc].sort((a, b) => a - b), lead = sorted[1] - sorted[0];
      const env = [];
      for (let i = 0.02; i < v.iset; i += 0.02) env.push([i, Math.min(v.vset, v.pset / i)]);
      env.push([v.iset, Math.min(v.vset, v.pset / v.iset)], [v.iset, 0]);
      const top = Math.min(12, 220 / v.r);
      return {
        readouts: [
          ['輸出電壓', `${f(s.v, 1)} V`], ['輸出電流', `${f(s.i, 2)} A`], ['輸出功率', `${f(s.p, 0)} W`],
          ['誰在控制', MODE[s.mode]], ['三個迴路想要的電壓', `${f(s.cv, 0)}／${f(s.cp, 0)}／${f(s.cc, 0)} V`],
        ],
        status: lead < 0.02 * v.vset
          ? ['idle', `最小的兩個命令只差 ${f(lead, 1)} V。量測雜訊就能讓模式旗標來回跳，所以旗標要加遲滯；輸出本身因為兩個命令幾乎相等，不會跳。`]
          : s.mode === 'cv' ? ['ok', `定電壓的命令 ${f(s.cv, 0)} V 最小，所以它在控制。另外兩個迴路的命令比較高，沒有被選中，它們的積分器要跟著實際輸出走。`]
          : s.mode === 'cp' ? ['ok', `照電壓設定輸出，功率會超過 ${f(v.pset, 0)} W。定功率的命令 ${f(s.cp, 1)} V 變成最小，輸出電壓被它往下壓。`]
          : ['ok', `照定電壓或定功率的命令輸出，電流都會超過 ${f(v.iset, 1)} A。定電流的命令 ${f(s.cc, 1)} V 最小，輸出電壓＝電流設定 × 負載電阻。`],
        plot: {
          xLabel: '輸出電流（A）', yLabel: '輸出電壓（V）', x: [0, 12], y: [0, 220],
          series: [
            { label: '輸出邊界', points: env, tone: 'main' },
            { label: '負載線 V = I × R', points: [[0, 0], [top, top * v.r]], tone: 'mute', dashed: true },
          ],
          markers: [{ x: s.i, y: s.v, label: MODE[s.mode], tone: 'alt' }],
        },
      };
    },
  },

  'dloop-slow-trim': {
    kicker: 'LAB · 慢速修正',
    title: '限制期間，修正器該不該繼續算',
    intro: '快迴路讓波形跟上命令，慢修正每個輸出週期看一次有效值，把增益補回來。第 15 到 25 個週期輸出被限流壓在設定值的 80%。比較凍結與繼續修正。數字都是教學虛構。',
    knobs: [
      ['k', '每週期修正比例', 0.05, 1.9, 0.05, 0.25, ''],
      ['drop', '未修正時輸出少掉', 0.5, 5, 0.5, 1.5, '%'],
    ],
    choices: [['freeze', '限制期間', [['hold', '凍結，保持現值'], ['run', '繼續修正']]]],
    compute(v) {
      const droop = 1 - v.drop / 100, g = v.k * droop, q = Math.abs(1 - g);
      const r = trimRun({ k: v.k, droop, freeze: v.freeze === 'hold' });
      const cycles = q < 1e-9 ? 1 : Math.ceil(Math.log(0.1) / Math.log(q) - 1e-9);
      const over = (r.peakAfter - 1) * 100;
      return {
        readouts: [
          ['限制前的修正值', f(r.gain[15], 4)], ['限制結束時的修正值', f(r.gain[25], 4)],
          ['放開後最高輸出', `${f(r.peakAfter * 100, 1)} %`], ['誤差縮到一成', `${cycles} 個週期`],
        ],
        status: v.freeze === 'run' && over > 1
          ? ['bad', `限制期間輸出只有 80%，修正器以為增益不夠，一路加到 ${f(r.gain[25], 3)}（上限 ${TRIM.max}）。限制一放開，輸出衝到 ${f(r.peakAfter * 100, 1)}%。輸出低不是增益的錯，這段時間不該修。`]
          : g > 1 ? ['idle', `每次修正的量大於誤差本身（迴路增益 ${f(g, 2)} 大於 1），修正值在目標兩邊交替。它還會收斂，但輸出每個週期都在跳。`]
          : Math.abs(r.gain[15] * droop - 1) > 0.002 ? ['idle', `修得太慢：限制開始前誤差還有 ${f(Math.abs(r.gain[15] * droop - 1) * 100, 2)}%，還沒補完。`]
          : ['ok', `限制期間修正值停在 ${f(r.gain[25], 4)}，沒有累積。放開後輸出直接回到設定值，最高 ${f(r.peakAfter * 100, 1)}%。`],
        plot: {
          xLabel: '輸出週期（第幾個）', yLabel: '相對於設定值（%）', x: [0, 39], y: [75, 115],
          series: [
            { label: '輸出有效值', points: r.out.map((y, n) => [n, y * 100]), tone: 'main' },
            { label: '修正值 × 100', points: r.gain.map((m, n) => [n, m * 100]), tone: 'alt', dashed: true },
          ],
          vlines: [{ x: 15, label: '限制開始' }, { x: 25, label: '放開' }],
        },
      };
    },
  },

  'dloop-fixed-gain': {
    kicker: 'LAB · 定點增益',
    title: '乘上增益之後，數字還裝得下嗎',
    intro: '輸入是有號 16 位元的波形樣本，增益用 Q15 表示（1.0 = 32768）。相乘、右移 15 位，再縮回 16 位元。換一下飽和與轉型的順序，看大訊號會變成什麼。',
    knobs: [
      ['x', '輸入樣本', -32000, 32000, 250, 30000, '格'],
      ['gain', '增益', 0.5, 1.99, 0.01, 1.2, '倍'],
    ],
    choices: [
      ['order', '縮回 16 位元', [['sat', '先飽和再轉型'], ['wrap', '直接轉型（取低 16 位元）']]],
      ['round', '右移之前', [['half', '先加半格'], ['none', '不加，直接右移']]],
    ],
    compute(v) {
      const gainQ = toQ(v.gain), round = v.round === 'half';
      const out = (x) => { const wide = qMul({ x, gainQ, round }); return [wide, v.order === 'sat' ? sat16(wide) : wrap16(wide)]; };
      const [wide, y] = out(v.x), ideal = v.x * gainQ / 32768, over = wide > 32767 || wide < -32768;
      const xs = Array.from({ length: 257 }, (_, k) => -32768 + k * 256).concat(32767);
      return {
        readouts: [
          ['增益的整數', `${gainQ}`], ['右移後的中間值', `${wide}`.replace('-', '−')], ['16 位元結果', `${y}`.replace('-', '−')],
          ['和理想值的差', `${f(y - ideal, 2)} 格`],
        ],
        status: over && v.order === 'wrap'
          ? ['bad', `中間值 ${wide} 超出 16 位元的範圍，直接轉型只留下低 16 位元，變成 ${y}。命令的正負號反了：應該頂到上限的輸出，變成往反方向打。`.replace(/-/g, '−')]
          : over ? ['idle', `中間值 ${wide} 超出範圍，被夾在 ${y}。波形頂端被削平，但方向沒有錯；該檢查的是增益或輸入為什麼這麼大。`.replace(/-/g, '−')]
          : round ? ['ok', `沒有超出範圍。先加半格（16384）再右移，等於四捨五入，誤差在正負半格之內。`]
          : ['idle', `沒有超出範圍。但直接右移是無條件往下捨，正數負數都偏小，平均少半格；每個樣本都這樣，就是一個固定的直流偏移。`],
        plot: {
          xLabel: '輸入樣本（格）', yLabel: '輸出（格）', x: [-32768, 32767], y: [-34000, 34000],
          series: [
            { label: '16 位元結果', points: xs.map((x) => [x, out(x)[1]]), tone: 'main' },
            { label: '理想值（不限範圍）', points: xs.map((x) => [x, x * gainQ / 32768]), tone: 'mute', dashed: true },
          ],
          markers: [{ x: v.x, y, tone: over && v.order === 'wrap' ? 'warn' : 'alt' }],
        },
      };
    },
  },

  'dloop-limit-first': {
    kicker: 'LAB · 門檻排序',
    title: '限制接得住，還是跳脫先到',
    intro: '額定 10 A，元件連續額定 15 A。負載突然加重時，限流要花一點時間把電流壓回來，這段時間電流會多衝 0.8 A。把兩條量測路徑的誤差算進去，看限制和跳脫會不會撞在一起。數字都是教學虛構。',
    knobs: [
      ['limit', '限制門檻', 10, 12, 0.1, 10.5, 'A'],
      ['trip', '跳脫門檻', 11, 15, 0.1, 12.5, 'A'],
      ['errLimit', '限制路徑的量測誤差 ±', 0, 1, 0.05, 0.3, 'A'],
      ['errTrip', '跳脫路徑的量測誤差 ±', 0, 1, 0.05, 0.5, 'A'],
    ],
    compute(v) {
      const overshoot = 0.8, rated = 10, device = 15;
      const s = ladder({ rated, device, overshoot, ...v });
      for (const key of ['ratedMargin', 'gap', 'deviceMargin']) s[key] = snap(s[key]);
      // 間隔要大於 0 才成立：剛好等於 0 時，限制的最高點已經碰到跳脫最早的動作點。
      const peak = s.limitHigh + overshoot, trips = s.gap <= 0;
      // 最壞情況的波形：限制在最高動作點才開始壓，0.3 ms 內衝到峰值，再回到限制值。
      const wave = [[0, 8], [1, 8]];
      const rise = (peak - 8) / 0.3;
      if (trips) {
        const tx = 1 + (s.tripLow - 8) / rise;
        wave.push([tx, Math.max(8, s.tripLow)], [tx + 0.05, 0], [4, 0]);
      } else {
        wave.push([1.3, peak]);
        for (let t = 1.35; t <= 4.001; t += 0.05) wave.push([t, s.limitHigh + overshoot * Math.exp(-(t - 1.3) / 0.3)]);
      }
      return {
        readouts: [
          ['額定到限制最早動作', `${f(s.ratedMargin, 2)} A`], ['限制最晚動作再加過衝', `${f(peak, 2)} A`],
          ['跳脫最早動作', `${f(s.tripLow, 2)} A`], ['兩者的間隔', `${f(s.gap, 2)} A`], ['跳脫最晚動作到元件額定', `${f(s.deviceMargin, 2)} A`],
        ],
        status: s.ratedMargin < 0 ? ['bad', `限制最早在 ${f(s.limitLow, 2)} A 就動作，比額定 10 A 還低。誤差偏到這一邊的機台，會輸出不到額定電流。`]
          : trips ? ['bad', `限制還在把電流壓回來（最高到 ${f(peak, 2)} A），跳脫最早在 ${f(s.tripLow, 2)} A 就會動作。本來限流撐得過去的過載，變成關機。`]
          : s.deviceMargin < 0 ? ['bad', `跳脫最晚要到 ${f(s.tripHigh, 2)} A 才動作，已經超過元件連續額定 15 A。保護存在，但保護不到元件。`]
          : s.gap < 0.2 ? ['idle', `順序成立，但限制與跳脫之間只剩 ${f(s.gap, 2)} A。溫度漂移或負載再快一點就會撞上。`]
          : ['ok', `順序成立：額定不會被限制擋到，限制的過衝碰不到跳脫（間隔 ${f(s.gap, 2)} A），跳脫最晚動作時也還在元件額定之內。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '輸出電流（A）', x: [0, 4], y: [0, 16],
          series: [{ label: '最壞情況的電流', points: wave, tone: trips ? 'warn' : 'main' }],
          hlines: [{ y: s.tripLow, label: '跳脫最早動作' }, { y: rated, label: '額定' }],
        },
      };
    },
  },

  'dloop-trip-chain': {
    kicker: 'LAB · 跳脫延遲',
    title: '比較器翻轉之後，電流還會再衝多少',
    intro: `短路時電感兩端幾乎是整個直流鏈 ${UNIT.vbus} V，電流以 V ÷ L 的斜率上升。從超過門檻到開關真的關斷，中間每一級都要時間。正常峰值 16 A，門檻誤差 ±1 A。數字都是教學虛構。`,
    knobs: [
      ['delayUs', '延遲鏈合計', 0.5, 12, 0.5, 3, 'µs'],
      ['lUH', '電感', 100, 800, 50, 400, 'µH'],
      ['device', '元件瞬間極限', 20, 40, 1, 30, 'A'],
    ],
    compute(v) {
      const normalPeak = 16, err = 1;
      const o = tripOvershoot({ v: UNIT.vbus, lUH: v.lUH, delayUs: v.delayUs });
      const b = tripBand({ normalPeak, device: v.device, overshoot: o.overshoot, err });
      const maxDelay = (v.device - err - b.low) / o.slope;
      return {
        readouts: [
          ['電流斜率', `${f(o.slope, 2)} A/µs`], ['關斷前的過衝', `${f(o.overshoot, 1)} A`],
          ['門檻可行區間', b.feasible ? `${f(b.low, 1)} 到 ${f(b.high, 1)} A` : '不存在'],
          ['區間寬度', `${f(b.width, 1)} A`], ['最多容許的延遲', `${f(maxDelay, 1)} µs`],
        ],
        status: !b.feasible ? ['bad', `門檻要高於 ${f(b.low, 1)} A 才不會誤動作，又要低於 ${f(b.high, 1)} A 才來得及。兩個條件沒有交集，不管設多少都不對。要縮短延遲、加大電感，或換極限更高的元件。`]
          : b.width < 3 ? ['idle', `可行區間只有 ${f(b.width, 1)} A。門檻的溫度漂移或電感在大電流下變小，就會把它用完。`]
          : ['ok', `門檻設在 ${f(b.low, 1)} 到 ${f(b.high, 1)} A 之間都成立，取中間的 ${f(b.mid, 1)} A。比較器翻轉後電流還會再衝 ${f(o.overshoot, 1)} A，這段已經算在上限裡。`],
        plot: {
          xLabel: '延遲鏈合計（µs）', yLabel: '門檻（A）', x: [0, 12], y: [0, 45],
          series: [
            { label: '門檻上限', points: [[0, v.device - err], [12, v.device - err - o.slope * 12]], tone: 'main' },
            { label: '門檻下限', points: [[0, b.low], [12, b.low]], tone: 'alt' },
          ],
          markers: [{ x: v.delayUs, y: b.high, tone: b.feasible ? 'main' : 'warn' }],
          vlines: [{ x: v.delayUs, label: '目前的延遲' }],
        },
      };
    },
  },

  'dloop-bus-runaway': {
    kicker: 'LAB · 直流鏈可用時間',
    title: '多出來的功率，多久把電容充到過壓',
    intro: '直流鏈平常 400 V，過壓門檻 450 V，電容額定 500 V。輸入比輸出多出來的功率全部進電容。軟體要連續 3 次取樣都超過門檻才判定。數字都是教學虛構。',
    knobs: [
      ['cUF', '直流鏈電容', 50, 2000, 10, 470, 'µF'],
      ['dP', '多出來的功率', 50, 2000, 50, 1000, 'W'],
      ['tsMs', '電壓取樣週期', 0.1, 5, 0.1, 1, 'ms'],
    ],
    choices: [['bleed', '洩放電阻', [['off', '沒有'], ['on', '560 Ω，430 V 以上接上']]]],
    compute(v) {
      const ohm = 560, on = v.bleed === 'on', base = { cUF: v.cUF, dP: v.dP };
      const t430 = busTimeMs({ ...base, v1: 400, v2: 430 });
      const seg = (v1, v2) => on ? busTimeBleedMs({ ...base, v1, v2, ohm }) : busTimeMs({ ...base, v1, v2 });
      const t450 = t430 + seg(430, 450), t500 = seg(450, 500), detect = 3 * v.tsMs;
      const volt = (t) => t <= t430 ? busVolt({ ...base, v1: 400, tMs: t })
        : on ? Math.max(430, busVoltBleed({ ...base, v1: 430, ohm, tMs: t - t430 })) : busVolt({ ...base, v1: 400, tMs: t });
      const ms = (t) => Number.isFinite(t) ? `${f(t, t < 10 ? 2 : 1)} ms` : '不會到達';
      const margin = t500 - detect;
      const settle = Math.sqrt(v.dP * ohm);
      return {
        readouts: [
          ['400 到 450 V', ms(t450)], ['450 到 500 V', Number.isFinite(t450) ? ms(t500) : '不會到達'],
          ['判定需要', `${f(detect, 1)} ms`], ['判定後剩下的時間', Number.isFinite(margin) ? `${f(margin, 2)} ms` : '不受限'],
        ],
        status: !Number.isFinite(t450) ? ['ok', settle <= 430
          ? `洩放電阻在 430 V 能吃掉 330 W，多出來的只有 ${f(v.dP, 0)} W。電壓停在約 430 V，到不了過壓門檻。它是限制，不是保護：電阻的發熱要另外算。`
          : `洩放電阻在 430 V 只吃得掉 330 W，比多出來的 ${f(v.dP, 0)} W 少，電壓還會再升；但它消耗的功率隨電壓平方增加，到約 ${f(settle, 0)} V 就吃得掉全部，電壓停在那裡，到不了過壓門檻。它是限制，不是保護：電阻的發熱要另外算。`]
          : !Number.isFinite(t500) ? ['idle', `電壓會越過 450 V，保護會動作；但就算沒有人關斷，洩放電阻也讓它停在約 ${f(settle, 0)} V，到不了電容額定。電阻此時要長時間消耗 ${f(v.dP, 0)} W，撐不久，還是得靠保護把來源關掉。`]
          : margin < 0 ? ['bad', `電壓從 450 V 走到 500 V 只要 ${ms(t500)}，軟體判定卻要 ${f(detect, 1)} ms。等判定完成，電容已經超過額定。要用比較器直接關、加大電容，或縮短取樣週期。`]
          : margin < detect ? ['idle', `來得及，但判定完只剩 ${f(margin, 2)} ms 讓功率級真的停下來。關斷動作與下一次取樣的等待都要算進去。`]
          : ['ok', `${ms(t450)} 後碰到門檻，判定用掉 ${f(detect, 1)} ms，離電容額定還有 ${ms(margin)}。${on ? '洩放電阻吃掉一部分功率，但不夠全部吃掉，電壓仍會上升。' : '這段時間就是保護可以用的預算。'}`],
        plot: {
          xLabel: '時間（ms）', yLabel: '直流鏈電壓（V）', x: [0, 50], y: [390, 520],
          series: [{ label: '沒有人關斷時的電壓', points: Array.from({ length: 201 }, (_, k) => [k * 0.25, Math.min(520, volt(k * 0.25))]), tone: 'main' }],
          hlines: [{ y: 500, label: '電容額定' }, { y: 450, label: '過壓門檻' }],
          vlines: Number.isFinite(t450) ? [{ x: t450 + detect, label: '判定完成' }] : [],
        },
      };
    },
  },

  'dloop-deadtime': {
    kicker: 'LAB · 死區誤差',
    title: '死區讓輸出電壓少掉多少，方向跟誰走',
    intro: `直流鏈 ${UNIT.vbus} V，看橋的一臂。輸出電流是弦波，電感電流漣波的一半是 1.25 A。圖是一個輸出週期內，每個開關週期的平均電壓誤差。這是理想開關的模型，數字都是教學虛構。`,
    knobs: [
      ['tdNs', '死區時間', 50, 500, 50, 200, 'ns'],
      ['fswKHz', '開關頻率', 20, 150, 10, 100, 'kHz'],
      ['ipk', '輸出電流峰值', 1, 15, 0.5, 10, 'A'],
    ],
    choices: [['comp', '補償方式', [['none', '不補償'], ['sign', '只看電流方向'], ['band', '電流小於漣波的一半時不補']]]],
    compute(v) {
      const ripple = 1.25, d = deadTime({ vbus: UNIT.vbus, tdNs: v.tdNs, fswKHz: v.fswKHz });
      const pts = Array.from({ length: 361 }, (_, k) => {
        const i = v.ipk * Math.sin(k * Math.PI / 180);
        return [k, deadError({ i: Math.abs(i) < 1e-9 ? 0 : i, ripple, dV: d.dV, comp: v.comp }), i];
      });
      const rms = Math.sqrt(pts.slice(0, 360).reduce((s, p) => s + p[1] * p[1], 0) / 360);
      const small = v.ipk <= ripple;
      return {
        readouts: [
          ['死區佔一個週期', `${f(d.frac * 100, 2)} %`], ['每臂的電壓誤差', `${f(d.dV, 1)} V`],
          ['可用的 duty 範圍', `${f(d.dMin * 100, 1)} 到 ${f(d.dMax * 100, 1)} %`], ['一個輸出週期的誤差有效值', `${f(rms, 2)} V`],
        ],
        status: v.comp === 'none' && small ? ['ok', `電流峰值小於漣波的一半，每個開關週期電流都會換方向，兩個切換都由電感電流自己完成，這個理想模型裡沒有死區誤差。`]
          : v.comp === 'none' ? ['bad', `電流為正時少 ${f(d.dV, 1)} V，為負時多 ${f(d.dV, 1)} V：誤差是一個和電流反向的方波，基波峰值 ${f(squareFundamental(d.dV), 1)} V，另外帶 3、5、7 次諧波。過零附近有一小段沒有誤差，所以誤差在那裡連跳兩次，輸出波形出現折角。`]
          : v.comp === 'sign' ? ['bad', `${small ? '整個週期' : '大電流的部分補掉了；但過零附近'}電流小於漣波的一半，本來沒有誤差，補償卻照樣加了 ${f(d.dV, 1)} V，反而做出誤差。只看方向的補償，在過零附近是幫倒忙。`]
          : ['ok', `大電流時依方向補 ${f(d.dV, 1)} V，電流小於漣波的一半時不補，理想模型下誤差為零。實際元件的切換快慢隨電流改變，邊界不會這麼乾淨，補償量要用實測微調。`],
        plot: {
          xLabel: '輸出相位（度）', yLabel: '平均電壓誤差（V）', x: [0, 360], y: [-35, 35],
          series: [
            { label: '電壓誤差', points: pts.map(([k, e]) => [k, e]), tone: 'main' },
            { label: '輸出電流（只看方向）', points: pts.map(([k, , i]) => [k, i / v.ipk * 30]), tone: 'mute', dashed: true },
          ],
        },
      };
    },
  },

  'dloop-center-sample': {
    kicker: 'LAB · 中點取樣',
    title: '取樣點偏一點，電流就讀錯多少',
    intro: `橋的一臂加 ${UNIT.lUH} µH 電感，直流鏈 ${UNIT.vbus} V，開關週期 ${UNIT.tsUs} µs。圖的 0 是導通段正中間，5 µs 是關斷段正中間。規則：取樣點前後 0.5 µs 內不能有切換。數字都是教學虛構。`,
    knobs: [
      ['dutyPct', 'duty', 5, 95, 1, 25, '%'],
      ['offsetUs', '取樣點相對中點的偏移', -2, 2, 0.05, 0, 'µs'],
    ],
    choices: [['at', '在哪一段取樣', [['on', '導通段中點'], ['off', '關斷段中點']]]],
    compute(v) {
      const duty = v.dutyPct / 100, r = legRipple({ duty }), s = sampleAt({ duty, at: v.at, offsetUs: v.offsetUs });
      s.edgeUs = snap(s.edgeUs);
      const other = v.at === 'on' ? '關斷段' : '導通段', here = v.at === 'on' ? '導通段' : '關斷段';
      const wave = Array.from({ length: 301 }, (_, k) => { const t = -5 + k * 0.05; return [t, rippleAt({ duty, t })]; });
      return {
        readouts: [
          ['漣波峰對峰', `${f(r.pp, 2)} A`], ['這一段的斜率', `${f(s.slope, 2)} A/µs`],
          ['取樣值減平均值', `${f(s.error, 3)} A`], ['離最近的切換', s.edgeUs >= 0 ? `${f(s.edgeUs, 2)} µs` : '已經跨到另一段'],
        ],
        status: s.edgeUs < 0 ? ['bad', `偏移 ${f(v.offsetUs, 2)} µs 已經超過${here}的一半（${f(s.halfSeg, 2)} µs），取樣點落到另一段去了，讀到的值和中點無關。`]
          : s.edgeUs < 0.5 ? ['bad', `取樣點離切換瞬間只有 ${f(s.edgeUs, 2)} µs，不到 0.5 µs。取樣窗會碰到切換的振鈴。${s.halfSeg < 0.5 ? `這個 duty 下${here}太短，改到${other}中點取樣。` : '把取樣點拉回中點。'}`]
          : Math.abs(s.error) > 0.02 ? ['idle', `取樣點在安靜區裡，但偏了 ${f(v.offsetUs, 2)} µs。這一段每微秒變化 ${f(Math.abs(s.slope), 2)} A，所以讀值和平均值差 ${f(s.error, 3)} A；這個誤差不是雜訊，每個週期都一樣。`]
          : ['ok', `取樣點在${here}正中間，讀到的就是這個開關週期的平均電流，離切換瞬間 ${f(s.edgeUs, 2)} µs。`],
        plot: {
          xLabel: '時間（µs，0 是導通段中點）', yLabel: '電感電流減平均值（A）', x: [-5, 10], y: [-1.6, 1.6],
          series: [{ label: '電感電流漣波', points: wave, tone: 'main' }],
          markers: [{ x: s.t, y: s.error, tone: s.edgeUs < 0.5 ? 'warn' : 'alt' }],
          vlines: [{ x: s.t, label: '取樣' }],
        },
      };
    },
  },

  // 沒有互動圖解，只顯示練習題。
  'dloop-carrier': null,
};

// 章節頁的實驗區並排顯示這兩節的圖解。
export const FEATURED = ['dloop-cvccp', 'dloop-trip-chain'];

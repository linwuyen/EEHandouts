// 單相變流器章的互動圖解宣告。畫面由 digital/shared/param-lab.js 產生。
// 文字都是純文字；compute() 是純函式；所有數字由 model.js 計算，屬於教學用的簡化模型。
import {
  rippleBipolar, rippleUnipolar, rippleMax, fundamentalGain, clippedHarmonic, requiredVdc,
  deadtimeError, deadtimeOutput, harmonicAmplitude, lcResonance, lcGain, toDb,
  gridPQ, inverterVoltage, dcLinkRipple, dcLinkWave, thirdFromVoltageLoop, pllSim,
  trackingCompare, FRONT, reverseRun, startupRun, faultyCurrent, measureCurrent,
} from './model.js';

// 固定小數位；四捨五入後是零就不帶負號。
const f = (n, d = 2) => { const s = n.toFixed(d); return Number(s) === 0 ? (0).toFixed(d) : s.replace('-', '−'); };
const range = (n, fn) => Array.from({ length: n + 1 }, (_, k) => fn(k / n));
// 電流波形的六種問題。題目用 wave 的順序，判斷按鈕用這裡的順序，兩者刻意不同。
const FAULTS = {
  clip: ['直流電壓不夠', '頂部被壓平，左右仍然對稱', '看直流鏈漣波的谷底，算調變指數有沒有超過 1'],
  bus: ['電壓迴路太快', '波形往一邊歪，頂點偏離中央', '把電壓迴路的頻寬降一半，看三次諧波是否也大約少一半'],
  late: ['角度沒有對準', '形狀漂亮，但整條晚了', '比對電壓與電流的過零時間差，再查鎖相與量測延遲'],
  dead: ['死區沒有補償', '過零附近停住一小段', '把死區時間改短一點點（仍要在元件允許範圍內），看平台是否跟著變窄'],
  offset: ['電流零點偏移', '整條往上移，正負不一樣高', '開關全部關閉時讀電流，應該要是零'],
  ring: ['電流迴路在振盪', '疊著固定頻率的小波', '把電流迴路的增益降三成，看小波是否變小'],
};
const RATED_PEAK = 2000 / 220 * Math.SQRT2; // 2 kW、220 V 的電流峰值，約 12.9 A

export const LABS = {
  /* ---------------------------------------------------------------- 01 */
  'inv1-spwm': {
    kicker: 'LAB · 正弦 PWM',
    title: '同一顆電感，雙極性與單極性的漣波差多少',
    intro: '橫軸是正弦命令走過的半個週期（0 到 180 度），縱軸是那一刻的電感漣波電流（峰對峰）。拿 2 kW、220 V 的電流峰值 12.9 A 當參考。假設電容電壓在一個開關週期內不變、電感沒有飽和。',
    knobs: [
      ['vdc', '直流電壓 Vdc', 300, 450, 10, 400, 'V'],
      ['m', '調變指數 m', 0.1, 1, 0.01, 0.78, ''],
      ['l', '濾波電感 L', 0.5, 3, 0.1, 1, 'mH'],
      ['fsw', '開關頻率 fsw', 5, 50, 1, 20, 'kHz'],
    ],
    compute(v) {
      const base = { vdc: v.vdc, l: v.l / 1000, fsw: v.fsw * 1000 };
      const bip = rippleMax({ ...base, m: v.m, mode: 'bipolar' }), uni = rippleMax({ ...base, m: v.m, mode: 'unipolar' });
      const curve = (fn) => range(180, (x) => [x * 180, fn({ ...base, u: v.m * Math.sin(x * Math.PI) })]);
      const uniAt = v.m >= 0.5 ? Math.asin(0.5 / v.m) * 180 / Math.PI : 90;
      const limit = 0.3 * RATED_PEAK;
      return {
        readouts: [
          ['基波有效值', `${f(v.m * v.vdc / Math.SQRT2, 1)} V`],
          ['雙極性最大漣波', `${f(bip)} A`],
          ['單極性最大漣波', `${f(uni)} A`],
          ['單極性的漣波頻率', `${f(2 * v.fsw, 0)} kHz`],
        ],
        status: uni > limit ? ['bad', `連單極性的漣波都有 ${f(uni)} A，超過電流峰值 12.9 A 的 30%。電感太小，或開關頻率太低。`]
          : v.m < 0.5 ? ['idle', `m 小於 0.5，瞬時輸出到不了 Vdc 的一半，單極性的最大漣波 ${f(uni)} A 比 Vdc/(8 L fsw) 還小；雙極性在過零處仍然是 ${f(bip)} A。`]
          : bip > limit ? ['ok', `單極性 ${f(uni)} A 在 30% 以內；同樣的 L 與 fsw 改用雙極性會是 ${f(bip)} A，四倍大。注意兩條曲線最大值的位置不同。`]
          : ['ok', `兩種調變的漣波都在電流峰值的 30% 以內。這組 L 與 fsw 很寬裕，可以考慮縮小電感。`],
        plot: {
          xLabel: '正弦命令的相位（度）', yLabel: '漣波電流（A，峰對峰）', x: [0, 180], y: [0, bip * 1.1],
          series: [{ label: '雙極性', points: curve(rippleBipolar), tone: 'main' }, { label: '單極性', points: curve(rippleUnipolar), tone: 'alt' }],
          markers: [{ x: uniAt, y: uni, tone: 'alt' }, { x: 0, y: bip, tone: 'main' }],
          hlines: [{ y: limit, label: '電流峰值的 30%' }],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 02 */
  'inv1-index': {
    kicker: 'LAB · 調變指數',
    title: '這個直流電壓，夠不夠輸出這個交流電壓',
    intro: '設定想要的輸出電壓與直流電壓，看需要的調變指數落在哪裡。超過 1 就進入過調變：基波跟不上命令，三次諧波出現。過調變的數字是把開關動作平均掉之後的估算。',
    knobs: [
      ['vrms', '想要的輸出電壓（有效值）', 100, 300, 2, 220, 'V'],
      ['vdc', '直流電壓 Vdc', 280, 450, 5, 400, 'V'],
      ['mmax', 'm 的上限', 0.85, 1, 0.01, 0.95, ''],
    ],
    compute(v) {
      const m = Math.SQRT2 * v.vrms / v.vdc, gain = fundamentalGain(m);
      const got = gain * v.vdc / Math.SQRT2, need = requiredVdc({ vrms: v.vrms, mMax: v.mmax });
      const h3 = m > 1 ? Math.abs(clippedHarmonic(m, 3)) / gain : 0;
      return {
        readouts: [
          ['需要的調變指數 m', f(m, 3)],
          ['實際輸出的基波（有效值）', `${f(got, 1)} V`],
          ['三次諧波 ÷ 基波', `${f(h3 * 100, 1)} %`],
          ['這個輸出所需的最低 Vdc', `${f(need, 1)} V`],
        ],
        status: m > 1 ? ['bad', `過調變：命令的頂部超過載波，被削平。基波只有 ${f(got, 1)} V，比要求少 ${f(v.vrms - got, 1)} V，三次諧波是基波的 ${f(h3 * 100, 1)}%。`]
          : m > v.mmax ? ['bad', `m = ${f(m, 3)} 超過你設的上限 ${f(v.mmax)}。理想上還是正弦波，但留給死區、最小脈波與直流鏈漣波的餘裕已經用掉了；Vdc 至少要 ${f(need, 1)} V。`]
          : ['ok', `線性區：m = ${f(m, 3)}，輸出與命令成正比。直流電壓比下限 ${f(need, 1)} V 多 ${f(v.vdc - need, 1)} V。`],
        plot: {
          xLabel: '調變指數 m', yLabel: '基波振幅 ÷ Vdc', x: [0, 2], y: [0, 1.4],
          series: [
            { label: '實際的基波', points: range(100, (x) => [2 * x, fundamentalGain(2 * x)]), tone: 'main' },
            { label: '如果一直成正比', points: [[0, 0], [1.4, 1.4]], tone: 'mute', dashed: true },
          ],
          markers: [{ x: m, y: gain, tone: 'alt' }],
          hlines: [{ y: 4 / Math.PI, label: '方波極限 1.273' }],
          vlines: [{ x: v.mmax, label: 'm 上限' }],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 03 */
  'inv1-deadtime': {
    kicker: 'LAB · 死區',
    title: '一微秒的死區，在過零點留下什麼',
    intro: '圖是輸出電壓在過零點前後 30 度的放大（開關漣波已平均掉）。負載是電阻，所以電流和電壓同時過零。調整死區、開關頻率與輸出電壓，看平台有多寬、低次諧波有多大。',
    knobs: [
      ['td', '死區時間', 0, 3, 0.1, 1, 'µs'],
      ['fsw', '開關頻率 fsw', 5, 50, 1, 20, 'kHz'],
      ['vdc', '直流電壓 Vdc', 300, 450, 10, 400, 'V'],
      ['vout', '輸出電壓命令（有效值）', 30, 240, 5, 220, 'V'],
    ],
    choices: [['comp', '死區補償', [['off', '不補償'], ['ideal', '依電流方向補償（每次都判對）'], ['late', '補償，但過零後 10 度內判錯方向']]]],
    compute(v) {
      const e = deadtimeError({ vdc: v.vdc, td: v.td * 1e-6, fsw: v.fsw * 1000 });
      const amp = v.vout * Math.SQRT2;
      const wave = (d) => deadtimeOutput({ amp, err: e.bridge, thetaDeg: d, comp: v.comp, lateDeg: 10 });
      const h1 = harmonicAmplitude(wave, 1);
      const rel = (x) => (h1 > 1e-6 ? x / h1 * 100 : 0);
      const h3 = harmonicAmplitude(wave, 3);
      let sum = 0;
      for (let n = 3; n <= 19; n += 2) sum += harmonicAmplitude(wave, n) ** 2;
      const flat = e.bridge >= amp ? 90 : Math.asin(e.bridge / amp) * 180 / Math.PI;
      const total = rel(Math.sqrt(sum));
      const yr = amp / 2;
      return {
        readouts: [
          ['每個橋臂的誤差', `${f(e.leg, 1)} V`],
          ['全橋輸出端的誤差', `${f(e.bridge, 1)} V`],
          ['誤差 ÷ 命令峰值', `${f(e.bridge / amp * 100, 1)} %`],
          ['3 次諧波 ÷ 基波', `${f(rel(h3), 1)} %`],
          ['3 到 19 次合計 ÷ 基波', `${f(total, 1)} %`],
        ],
        status: e.bridge === 0 ? ['idle', '死區為零，沒有誤差。實機不能這樣做：上下臂會有一小段時間同時導通，把直流鏈短路。']
          : v.comp === 'ideal' ? ['ok', `補償把 ${f(e.bridge, 1)} V 的誤差先加回命令，兩者抵消，波形回到命令上。這是每次都判對電流方向的理想情況。`]
          : v.comp === 'late' ? ['bad', `過零後的 10 度內，補償還在用上半週的方向，和誤差同向：這一段的誤差從 ${f(e.bridge, 1)} V 變成 ${f(2 * e.bridge, 1)} V。其他角度都補對了，但平台沒有消失，只是被推到過零之後；低次諧波合計還有 ${f(total, 1)}%。`]
          : e.bridge >= amp ? ['bad', `誤差 ${f(e.bridge, 1)} V 比命令的峰值 ${f(amp, 1)} V 還大：在這個簡化模型裡，輸出整個被死區吃掉。`]
          : e.bridge / amp > 0.03 ? ['bad', `誤差佔命令峰值的 ${f(e.bridge / amp * 100, 1)}%。過零前後各約 ${f(flat, 1)} 度輸出停在零，形成平台；3 次諧波是基波的 ${f(rel(h3), 1)}%。`]
          : ['ok', `誤差只佔命令峰值的 ${f(e.bridge / amp * 100, 1)}%，平台很窄。把輸出電壓調低或把開關頻率調高，比例就會變大。`],
        plot: {
          xLabel: '相位（度，0 是過零點）', yLabel: '輸出電壓（V）', x: [-30, 30], y: [-yr, yr],
          series: [
            { label: '命令', points: range(120, (x) => [-30 + 60 * x, amp * Math.sin((-30 + 60 * x) * Math.PI / 180)]), tone: 'mute', dashed: true },
            { label: '實際輸出', points: range(240, (x) => [-30 + 60 * x, wave(-30 + 60 * x)]), tone: 'main' },
          ],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 04 */
  'inv1-filter': {
    kicker: 'LAB · LC 濾波器',
    title: '截止頻率放在哪裡，共振峰有多高',
    intro: '圖是橋輸出到電容電壓的增益。橫軸是頻率的對數（2 代表 100 Hz，4 代表 10 kHz）。單極性調變、Vdc 400 V；寄生電阻固定 0.2 Ω。切換負載與主動阻尼，看共振峰的變化。',
    knobs: [
      ['l', '電感 L', 0.2, 3, 0.1, 1, 'mH'],
      ['c', '電容 C', 1, 50, 1, 10, 'µF'],
      ['fsw', '開關頻率 fsw', 5, 50, 1, 20, 'kHz'],
    ],
    choices: [
      ['load', '負載', [['none', '無載'], ['rated', '額定電阻 24.2 Ω']]],
      ['damp', '主動阻尼', [['off', '沒有'], ['on', '電感電流回授（等效串聯 10 Ω）']]],
    ],
    compute(v) {
      const l = v.l / 1000, c = v.c * 1e-6, fr = 2 * v.fsw * 1000;
      const r = 0.2 + (v.damp === 'on' ? 10 : 0), load = v.load === 'rated' ? 24.2 : Infinity;
      const { f0, z0 } = lcResonance({ l, c });
      const gain = (hz) => toDb(lcGain({ l, c, r, load, f: hz }));
      const points = range(200, (x) => [1 + 4 * x, gain(10 ** (1 + 4 * x))]);
      const peak = Math.max(gain(f0), ...points.map((p) => p[1]));
      const dc = gain(10), atten = gain(fr);
      const ripple = 400 / (8 * l * v.fsw * 1000);
      return {
        readouts: [
          ['截止頻率 f0', `${f(f0, 0)} Hz`],
          ['特性阻抗 Z0', `${f(z0, 1)} Ω`],
          ['增益的最高點', `${f(peak, 1)} dB`],
          ['漣波頻率（2 fsw）的增益', `${f(atten, 1)} dB`],
          ['最大漣波電流', `${f(ripple)} A`],
        ],
        status: f0 < 600 ? ['bad', `截止頻率只有 60 Hz 的 ${f(f0 / 60, 1)} 倍。濾波器開始影響基波附近的低次諧波，電容的基波電流也偏大。`]
          : fr / f0 < 10 && atten > -6 ? ['bad', `漣波頻率 ${f(fr / 1000, 0)} kHz 只有 f0 的 ${f(fr / f0, 1)} 倍，落在共振附近：開關漣波幾乎沒有被衰減，甚至被放大。`]
          : fr / f0 < 10 ? ['bad', `漣波頻率 ${f(fr / 1000, 0)} kHz 只有 f0 的 ${f(fr / f0, 1)} 倍，衰減只有 ${f(-atten, 0)} dB，開關漣波擋不乾淨。`]
          : peak - dc > 12 ? ['bad', `共振峰比低頻高出 ${f(peak - dc, 0)} dB：${f(f0, 0)} Hz 附近的任何擾動都會被放大約 ${f(10 ** ((peak - dc) / 20), 0)} 倍。接上負載或加上阻尼再看一次。`]
          : dc < -1 ? ['ok', `共振被壓住了，但低頻增益只有 ${f(dc, 1)} dB：虛擬電阻連負載電流一起擋，輸出隨負載下降。這個落差要靠外面的電壓迴路補回來。`]
          : ['ok', `f0 是 60 Hz 的 ${f(f0 / 60, 0)} 倍、漣波頻率的 1/${f(fr / f0, 0)}，共振峰只比低頻高 ${f(Math.max(0, peak - dc), 1)} dB。位置與阻尼都合理。`],
        plot: {
          xLabel: '頻率（10 的幾次方 Hz）', yLabel: '增益（dB）', x: [1, 5], y: [-80, 40],
          series: [{ label: '電容電壓 ÷ 橋輸出', points, tone: 'main' }],
          markers: [{ x: Math.log10(f0), y: gain(f0), tone: 'alt', label: 'f0' }],
          vlines: [{ x: Math.log10(60), label: '60 Hz' }, { x: Math.log10(fr), label: '2 fsw' }],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 05 */
  'inv1-voltage-loop': {
    kicker: 'LAB · 三種控制器',
    title: '同樣的頻寬，PI 和比例諧振差多少',
    intro: '命令是 220 V（峰值 311 V）的正弦波，圖是「命令減輸出」剩下的誤差電壓，越貼近零越好。三種控制器的比例項都在同一個頻率穿越；PI 的積分轉折頻率是穿越頻率的十分之一；諧振項 Kr = 100、寬度 ±0.5 Hz。假設內迴路理想、負載電流已經前饋，只看已經穩定之後的誤差，不檢查穩定度。',
    knobs: [
      ['fc', '穿越頻率 fc', 200, 1500, 50, 600, 'Hz'],
      ['f', '命令的頻率', 55, 65, 0.5, 60, 'Hz'],
    ],
    choices: [['f0', '諧振項的中心頻率', [['fixed', '固定在 60 Hz'], ['follow', '跟著命令頻率走']]]],
    compute(v) {
      const peak = 220 * Math.SQRT2;
      const r = trackingCompare({ fc: v.fc, f: v.f, f0: v.f0 === 'follow' ? v.f : 60 });
      const wave = (e) => range(160, (x) => [40 * x, peak * e.ratio * Math.sin(2 * Math.PI * v.f * 0.04 * x + e.phase)]);
      const [p, pi, pr] = [r.p, r.pi, r.pr].map((e) => e.ratio * peak);
      return {
        readouts: [
          ['只有比例：誤差峰值', `${f(p, 1)} V`],
          ['PI：誤差峰值', `${f(pi, 1)} V`],
          ['比例諧振：誤差峰值', `${f(pr, 1)} V`],
          ['PI 是比例諧振的幾倍', `${f(pi / pr, 0)} 倍`],
        ],
        status: Math.abs(v.f - 60) > 0.75 && v.f0 === 'fixed' ? ['bad', `命令是 ${f(v.f, 1)} Hz，諧振項卻停在 60 Hz：比例諧振的誤差變成 ${f(pr, 1)} V，已經離開增益最高的位置。改成「跟著命令頻率走」再看一次。`]
          : ['ok', `PI 還剩 ${f(pi, 1)} V 的誤差，等再久也不會消失；比例諧振只剩 ${f(pr, 1)} V。穿越頻率一樣，差別只在 ${f(v.f, 1)} Hz 這個頻率上的增益。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '誤差電壓（V）', x: [0, 40], y: [-p * 1.6, p * 1.6],
          series: [
            { label: '只有比例', points: wave(r.p), tone: 'mute', dashed: true },
            { label: 'PI', points: wave(r.pi), tone: 'alt' },
            { label: '比例諧振', points: wave(r.pr), tone: 'main' },
          ],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 06 */
  'inv1-grid': {
    kicker: 'LAB · 併網',
    title: '轉動電流的相位，有功與無功怎麼變',
    intro: '電網電壓固定，你決定電流的大小與相位。角度是電流落後電網電壓幾度；P 與 Q 以送出為正。同時看變流器需要輸出多少電壓，才能在電感上推出這個電流。',
    knobs: [
      ['i', '電流（有效值）', 0, 20, 0.5, 9, 'A'],
      ['phi', '電流落後電網電壓的角度', -180, 180, 5, 0, '度'],
      ['l', '濾波電感 L', 1, 6, 0.5, 3, 'mH'],
    ],
    choices: [['grid', '電網', [['220-60', '220 V、60 Hz'], ['230-50', '230 V、50 Hz']]]],
    compute(v) {
      const [vg, hz] = v.grid === '230-50' ? [230, 50] : [220, 60];
      const s = gridPQ({ v: vg, i: v.i, phiDeg: v.phi });
      const inv = inverterVoltage({ v: vg, i: v.i, phiDeg: v.phi, l: v.l / 1000, f: hz });
      const top = Math.max(vg * v.i, 200) * 1.1;
      const curve = (pick) => range(72, (x) => [-180 + 360 * x, pick(gridPQ({ v: vg, i: v.i, phiDeg: -180 + 360 * x }))]);
      return {
        readouts: [
          ['有功 P', `${f(s.p, 0)} W`],
          ['無功 Q', `${f(s.q, 0)} var`],
          ['功率因數', f(s.pf, 3)],
          ['變流器基波電壓', `${f(inv.mag, 1)} V`],
          ['領先電網的角度', `${f(inv.angleDeg, 2)} 度`],
        ],
        status: v.i === 0 ? ['idle', '電流為零：變流器的電壓剛好等於電網電壓，電感兩端沒有壓差，沒有功率流動。']
          : s.p < -1 ? ['bad', `電流與電網電壓的相位差超過 90 度，P 是負的：${f(-s.p, 0)} W 從電網流進直流鏈。直流側若吸收不了，直流鏈電壓會上升。`]
          : Math.abs(s.pf) < 0.02 ? ['idle', `幾乎是純無功：平均不送能量，但 ${f(v.i, 1)} A 照樣流過開關與電感。這時變流器電壓和電網幾乎同相，大小${inv.mag >= vg ? '高於' : '低於'}電網 ${f(Math.abs(inv.mag - vg), 1)} V。`]
          : Math.abs(s.pf) >= 0.95 ? ['ok', `幾乎是純有功。變流器電壓只和電網差 ${f(Math.abs(inv.mag - vg), 1)} V，卻領先 ${f(inv.angleDeg, 1)} 度：功率是靠這個角度送出去的，不是靠電壓比較高。`]
          : ['ok', `同時有有功與無功。Q 是 ${f(s.q, 0)} var，變流器電壓的大小要${inv.mag >= vg ? '高於' : '低於'}電網 ${f(Math.abs(inv.mag - vg), 1)} V；電壓大小主要影響的是無功。`],
        plot: {
          xLabel: '電流落後的角度（度）', yLabel: '功率（W 或 var）', x: [-180, 180], y: [-top, top],
          series: [{ label: '有功 P', points: curve((r) => r.p), tone: 'main' }, { label: '無功 Q', points: curve((r) => r.q), tone: 'alt' }],
          markers: [{ x: v.phi, y: s.p, tone: 'main' }, { x: v.phi, y: s.q, tone: 'alt' }],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 07 */
  'inv1-dclink': {
    kicker: 'LAB · 直流鏈',
    title: '二倍頻漣波：電容多大才夠，迴路多慢才行',
    intro: '功率因數 1、直流側送入平穩的功率。圖是直流鏈電壓相對平均值的起伏，虛線是縮小示意的電網電壓，可以看出漣波是兩倍頻率。三次諧波是把電壓迴路當成純比例的估算。',
    knobs: [
      ['p', '輸出功率', 200, 3000, 100, 2000, 'W'],
      ['c', '直流鏈電容', 200, 3000, 100, 1000, 'µF'],
      ['vdc', '直流鏈電壓（平均）', 350, 450, 10, 400, 'V'],
      ['fc', '電壓迴路穿越頻率', 1, 40, 1, 5, 'Hz'],
    ],
    choices: [['line', '線頻率', [['60', '60 Hz'], ['50', '50 Hz']]]],
    compute(v) {
      const hz = Number(v.line), base = { power: v.p, c: v.c * 1e-6, vdc: v.vdc, f: hz };
      const r = dcLinkRipple(base), t3 = thirdFromVoltageLoop({ fc: v.fc, f: hz });
      const ms = (x) => 40 * x;
      return {
        readouts: [
          ['二倍頻漣波（峰對峰）', `${f(r.pp, 1)} V`],
          ['谷底電壓', `${f(r.valley, 1)} V`],
          ['電容來回吞吐的能量', `${f(r.energy)} J`],
          ['三次諧波電流（估算）', `${f(t3.third * 100, 1)} %`],
        ],
        status: r.pp > 0.1 * v.vdc ? ['bad', `漣波 ${f(r.pp, 1)} V 超過平均電壓的 10%。小漣波公式開始不準，谷底只剩約 ${f(r.valley, 0)} V，輸出可能削頂。加大電容，或提高直流電壓。`]
          : t3.third > 0.03 ? ['bad', `電壓迴路太快：穿越頻率 ${f(v.fc, 0)} Hz，在 ${2 * hz} Hz 還有不小的增益，電流振幅命令跟著起伏約 ${f(t3.k * 100, 0)}%，三次諧波估計有基波的 ${f(t3.third * 100, 1)}%。`]
          : ['ok', `漣波 ±${f(r.amp, 1)} V，是平均電壓的 ±${f(r.amp / v.vdc * 100, 1)}%。電壓迴路夠慢，對 ${2 * hz} Hz 的漣波反應很小，三次諧波估計只有 ${f(t3.third * 100, 1)}%；代價是功率突變時，直流鏈電壓要比較久才拉得回來。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '相對平均值的電壓（V）', x: [0, 40], y: [-40, 40],
          series: [
            { label: '直流鏈漣波', points: range(200, (x) => [ms(x), dcLinkWave({ ...base, t: ms(x) / 1000 })]), tone: 'main' },
            { label: '電網電壓（示意）', points: range(200, (x) => [ms(x), 30 * Math.sin(2 * Math.PI * hz * ms(x) / 1000)]), tone: 'mute', dashed: true },
          ],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 08 */
  'inv1-pll': {
    kicker: 'LAB · 鎖相迴路',
    title: '頻寬的取捨：跟得快，還是站得穩',
    intro: 'PLL 原本已經鎖定在 60 Hz，在 0 ms 發生電網事件。圖是電網角度減去估測角度。調整自然頻率與阻尼比，再把相位偵測換成只用乘法的做法，看二倍頻怎麼讓角度一直晃。',
    knobs: [
      ['fn', '自然頻率', 8, 100, 1, 20, 'Hz'],
      ['zeta', '阻尼比', 0.4, 1.5, 0.05, 0.7, ''],
      ['jump', '相位跳變的大小', 5, 60, 5, 30, '度'],
    ],
    choices: [
      ['event', '電網事件', [['jump', '相位跳變'], ['freq', '頻率升高 1 Hz']]],
      ['pd', '相位偵測', [['dq', '正交訊號（dq 型）'], ['mult', '只用乘法（帶二倍頻）']]],
    ],
    compute(v) {
      const s = pllSim({ fn: v.fn, zeta: v.zeta, event: v.event, jumpDeg: v.jump, dfHz: 1, pd: v.pd, ms: 300 });
      const top = Math.max(2, Math.ceil(s.peakDeg * 1.15));
      const settle = s.settled ? `${f(s.settleMs, 0)} ms` : '300 ms 內沒有';
      return {
        readouts: [
          ['比例增益 Kp', `${f(s.kp, 0)} rad/s`],
          ['回到 1 度以內', settle],
          ['頻率估測的最大偏差', `${f(s.peakHz, 1)} Hz`],
          ['最後 50 ms 的角度擺動', `±${f(s.jitterDeg, 2)} 度`],
        ],
        status: v.pd === 'mult' && s.jitterDeg > 1 ? ['bad', `只用乘法的相位偵測帶著 120 Hz 的成分，角度一直有 ±${f(s.jitterDeg, 1)} 度的擺動，電流命令也跟著失真。頻寬越高擺得越大；改用正交訊號，或把頻寬壓得很低。`]
          : !s.settled ? ['bad', '300 ms 內角度誤差沒有穩定回到 1 度以內。頻寬太低或阻尼太小，電網事件之後電流的相位會錯很久。']
          : v.event === 'jump' ? ['ok', `約 ${f(s.settleMs, 0)} ms 後回到 1 度以內。跳變的瞬間頻率估測偏了 ${f(s.peakHz, 1)} Hz，這是迴路在追角度，不是電網真的變頻；拿它做頻率保護之前要先濾波。`]
          : s.peakDeg <= 1 ? ['ok', `頻率變了 1 Hz，角度誤差最大只有 ${f(s.peakDeg, 2)} 度，一直在 1 度以內。頻寬高所以跟得緊，但電壓上的諧波與雜訊也比較容易通過。`]
          : ['ok', `頻率變了 1 Hz，角度誤差最大 ${f(s.peakDeg, 1)} 度，約 ${f(s.settleMs, 0)} ms 後回到 1 度以內。穩態誤差是零，因為 PI 的積分器記住了這 1 Hz。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '角度誤差（度）', x: [0, 300], y: [-top * 0.6, top],
          series: [{ label: '電網角度 − 估測角度', points: s.points, tone: 'main' }],
        },
      };
    },
  },
  /* ---------------------------------------------------------------- 09 */
  'inv1-reverse': [{
    kicker: 'LAB · 換方向',
    title: '負載突然把能量送回來，直流鏈撐得住嗎',
    intro: '220 V、60 Hz 的電網，3 mH 電感，直流鏈 400 V、1000 µF。0 ms 之前後級在用電，0 ms 起改成送回同樣大小的功率。直流鏈超過 450 V 就保護關機，圖也停在那裡。這是把開關動作平均掉的教學模型。',
    knobs: [
      ['p', '後級的功率', 300, 1500, 100, 1000, 'W'],
      ['fc', '電壓迴路穿越頻率', 4, 40, 1, 8, 'Hz'],
    ],
    choices: [
      ['ff', '後級功率前饋', [['off', '沒有'], ['on', '有（量到就直接換算成電流命令）']]],
      ['way', '前級', [['both', '能雙向'], ['in', '只能從電網吸電']]],
    ],
    compute(v) {
      const s = reverseRun({ busHz: v.fc, before: v.p, after: -v.p, canReturn: v.way === 'both', feedforward: v.ff === 'on' });
      const off = s.trip !== null, ms = off ? f(s.trip * 1000, 1) : '';
      return {
        readouts: [
          ['直流鏈最高', off ? '超過 450 V，關機' : `${f(s.busMax, 0)} V`],
          ['多久關機', off ? `${ms} ms` : '沒有關機'],
          ['最後的電網功率（送出為正）', off ? '已關機' : `${f(s.gridP, 0)} W`],
          ['三次諧波 ÷ 基波', off ? '已關機' : `${f(s.third * 100, 1)} %`],
        ],
        status: off && v.way === 'in' ? ['bad', `前級不能把電流反過來，送回來的能量只能留在電容裡，${ms} ms 後超過 450 V。調快電壓迴路或加前饋都救不了，要換成能雙向的前級，或把能量燒在煞車電阻上。`]
          : off ? ['bad', `電壓迴路還沒把電流反過來，直流鏈就先超過 450 V，只花了 ${ms} ms。可以把迴路調快，但先打開前饋看看差多少。`]
          : s.third > 0.05 ? ['bad', `撐住了，最高 ${f(s.busMax, 0)} V。但電壓迴路太快，把二倍頻漣波帶進電流命令，三次諧波有 ${f(s.third * 100, 1)}%。`]
          : v.ff === 'on' ? ['ok', `前饋先把電流命令換到新的方向，直流鏈最高只到 ${f(s.busMax, 0)} V。電壓迴路可以維持在 ${f(v.fc, 0)} Hz，三次諧波只有 ${f(s.third * 100, 1)}%。`]
          : ['ok', `撐住了，最高 ${f(s.busMax, 0)} V，三次諧波 ${f(s.third * 100, 1)}%。把功率調大再看一次，這個餘裕很快就會用完。`],
        plot: {
          xLabel: '時間（ms，0 是換方向的瞬間）', yLabel: '直流鏈電壓（V）', x: [-100, 250], y: [360, 480],
          series: [{ label: '直流鏈電壓', points: s.points.filter((q) => q[0] >= -100 && q[0] <= 250).map((q) => [q[0], q[1]]), tone: 'main' }],
          markers: off ? [{ x: s.trip * 1000, y: FRONT.ovp, label: '關機', tone: 'warn' }] : [],
          hlines: [{ y: FRONT.ovp, label: '保護 450 V' }],
          vlines: [{ x: 0 }],
        },
      };
    },
  }, {
    kicker: 'LAB · 開機順序',
    title: '少等一步，哪裡先出事',
    intro: '同一台前級的開機過程，圖是直流鏈電壓。照順序是：經電阻充電、鎖相、短接充電電阻、打開開關（電流命令從零開始）、升壓、接負載。選一種做錯的順序，看哪個數字先失控。過電流保護設在 30 A。',
    knobs: [
      ['r', '充電電阻', 20, 100, 1, 47, 'Ω'],
      ['p', '負載', 300, 1500, 100, 1000, 'W'],
      ['deg', '沒鎖相時，角度差多少', 10, 180, 10, 60, '度'],
    ],
    choices: [['order', '開機順序', [['right', '照順序'], ['bypass', '還沒充飽就短接電阻'], ['pll', '還沒鎖相就打開開關'], ['load', '電阻還在路上就接負載']]]],
    compute(v) {
      const s = startupRun({ order: v.order, rCharge: v.r, slipDeg: v.deg, load: v.p });
      const perMs = s.slope / 1000, reach = s.slope ? 30 / s.slope * 1e6 : 0;
      const at = (t) => t * 1000;
      return {
        readouts: [
          ['充電電流最大值', `${f(s.chargePeak, 1)} A`],
          ['短接電阻後的最大電流', v.order === 'load' ? '還沒短接' : `${f(s.bypassPeak, 1)} A`],
          ['打開開關後電流上升多快', v.order === 'right' ? '受控，從零開始' : v.order === 'pll' ? `每毫秒 ${f(perMs, 0)} A` : '還沒打開'],
          ['最後的直流鏈電壓', `${f(s.final, 0)} V`],
        ],
        status: v.order === 'right' ? ['ok', `每一步都等前一步完成。充電電流被電阻限制在 ${f(s.chargePeak, 1)} A，短接時電容已經快滿，只多出 ${f(s.bypassPeak, 1)} A。電阻越大，充電電流越小，但要等越久。`]
          : v.order === 'bypass' ? (s.bypassPeak > 30
            ? ['bad', `電容還差一大截就把電阻短接，電流一下衝到 ${f(s.bypassPeak, 0)} A，只剩電感與線路在擋。這時開關還沒動作，韌體的過電流保護幫不上忙，因為電流走的是二極體。`]
            : ['idle', `這次只衝到 ${f(s.bypassPeak, 0)} A，因為電阻小、電容已經充了不少。不要靠運氣：要量到電壓夠高才短接。把充電電阻調大再看一次。`])
          : v.order === 'pll' ? ['bad', `橋輸出的電壓和電網差了 ${f(v.deg, 0)} 度，最壞的瞬間電感上的壓差讓電流每毫秒上升 ${f(perMs, 0)} A，約 ${f(reach, 0)} µs 就到 30 A。圖上看不出直流鏈有事，因為開關一打開就跳脫了。`]
          : s.low < 100 ? ['bad', `電阻限制了能送進來的功率，負載卻一直要 ${f(v.p, 0)} W：電壓往下掉，負載就抽更大的電流，越掉越快，最後垮掉。充電電阻也會一直發熱，可能燒壞。`]
          : ['idle', `負載不大，電阻也小，直流鏈勉強停在 ${f(s.final, 0)} V。但電流一直流過充電電阻，它不是為連續工作選的。把負載或電阻調大，就會垮下來。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '直流鏈電壓（V）', x: [0, 2000], y: [0, 480],
          series: [{ label: '直流鏈電壓', points: s.points, tone: 'main' }],
          vlines: v.order === 'right' ? [{ x: at(s.onAt), label: '打開開關' }, { x: at(s.loadAt), label: '接負載' }]
            : [{ x: at(v.order === 'pll' ? s.onAt : s.early), label: '錯在這裡' }],
        },
      };
    },
  }],
  /* ---------------------------------------------------------------- 10 */
  'inv1-waveform': {
    kicker: 'LAB · 看波形找原因',
    title: '這條電流是哪裡出問題',
    intro: '灰色虛線是理想的電流，和電網電壓同相；實線是量到的電流。先說出形狀哪裡不對，再看下面量到的數字，最後按下你的判斷。波形是示意，峰值以正常電流為 1。',
    knobs: [['k', '嚴重程度', 0.5, 1.5, 0.1, 1, '倍']],
    choices: [
      ['wave', '波形', [['dead', '第 1 條'], ['offset', '第 2 條'], ['clip', '第 3 條'], ['ring', '第 4 條'], ['bus', '第 5 條'], ['late', '第 6 條']]],
      ['guess', '你的判斷', [['none', '還沒決定'], ...Object.entries(FAULTS).map(([id, [name]]) => [id, name])]],
    ],
    compute(v) {
      const wave = (x) => faultyCurrent(v.wave, x, v.k), q = measureCurrent(wave);
      const [name, look, next] = FAULTS[v.wave];
      return {
        readouts: [
          ['一週期的平均值', `${f(q.mean * 100, 0)} %`],
          ['基波落後', `${f(q.lagDeg, 0)} 度`],
          ['三次諧波', `${f(q.third * 100, 1)} %`],
          ['高頻小波（21 次）', `${f(q.high * 100, 1)} %`],
          ['每次過零停住', `${f(q.flatDeg, 0)} 度`],
        ],
        status: v.guess === 'none' ? ['idle', '先看形狀：上下一樣嗎？左右對稱嗎？頂部、過零點、整條的時間，哪一個不對？']
          : v.guess === v.wave ? ['ok', `對了，最可能是「${name}」：${look}。下一步：${next}。`]
          : ['bad', `不太像。「${FAULTS[v.guess][0]}」的樣子是：${FAULTS[v.guess][1]}。再和這條波形比一次。`],
        plot: {
          xLabel: '一個週期（度）', yLabel: '電流（正常峰值 = 1）', x: [0, 360], y: [-1.6, 1.6],
          series: [
            { label: '理想的電流', points: range(120, (x) => [360 * x, Math.sin(2 * Math.PI * x)]), tone: 'mute', dashed: true },
            { label: '量到的電流', points: range(720, (x) => [360 * x, wave(x)]), tone: 'main' },
          ],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩個圖解。
export const FEATURED = ['inv1-spwm', 'inv1-dclink'];

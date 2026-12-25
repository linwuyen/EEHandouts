// 並聯、同步與輸出波形章的互動圖解宣告。畫面由 digital/shared/param-lab.js 產生。
// 文字都是純文字；compute() 是純函式，數值全部由 model.js 計算，常數都是教學虛構。
import {
  UNIT, droopShare, closeInrush, phaseWindowDeg, windowTimeS, leadAngleDeg, pllGains, pllStep,
  fluxAtClose, fluxWave, triggerSkew, phaseLossDeg, maxCrossoverHz, peakNeeded, maxRmsFor,
  compileSequence, SEQ, iirRun, iirDeadCounts, iirTauMs,
} from './model.js';

const f = (n, d = 2) => (Math.abs(n) < 0.5 * 10 ** -d ? 0 : n).toFixed(d).replace('-', '−');
const range = (from, to, count) => Array.from({ length: count + 1 }, (_, k) => from + (to - from) * k / count);

const INRUSH_LIMIT_A = 10;   // 合閘時允許的衝擊電流（A rms）
const FLUX_SAT = 1.25;       // 鐵心開始飽和的磁通（穩態峰值的倍數）
const BUS_JITTER_US = 1000;  // 廣播命令由主迴圈處理時的時間抖動

export const LABS = {
  'dsync-droop': {
    kicker: 'LAB · 下垂均流',
    title: '兩台設定差一點點，電流差多少',
    intro: '兩台並聯供應同一個負載。第一台設定固定 48.00 V，拖動第二台的設定與下垂電阻，看兩台各出多少電流。數字都是教學虛構。',
    knobs: [
      ['v2', '第二台設定電壓', 47.5, 48.5, 0.05, 48.2, 'V'],
      ['rd', '下垂電阻（兩台相同）', 5, 100, 5, 20, 'mΩ'],
      ['load', '負載電流', 0, 40, 1, 20, 'A'],
    ],
    choices: [['mode', '第二台的下垂', [['on', '開啟'], ['off', '關閉（只剩線阻 2 mΩ）']]]],
    compute(v) {
      const rd1 = v.rd / 1000, rd2 = v.mode === 'on' ? v.rd / 1000 : 0.002;
      const s = droopShare({ v1: 48, v2: v.v2, rd1, rd2, load: v.load });
      const loads = Array.from({ length: 41 }, (_, k) => k);
      const line = (pick) => loads.map((a) => [a, pick(droopShare({ v1: 48, v2: v.v2, rd1, rd2, load: a }))]);
      return {
        readouts: [['第一台電流', `${f(s.i1, 1)} A`], ['第二台電流', `${f(s.i2, 1)} A`], ['負載端電壓', `${f(s.v, 3)} V`], ['環流', `${f(s.circulating, 1)} A`]],
        status: s.circulating > 0 ? ['bad', '有一台的電流是負的：它正在吸收另一台送出的電流，這就是環流。']
          : Math.abs(s.i1 - s.i2) > 0.2 * Math.max(v.load, 1) ? ['bad', '兩台電流差超過負載的 20%。加大下垂電阻，或把設定電壓校得更近。']
          : ['ok', '兩台電流接近。下垂電阻越大，設定誤差造成的電流差越小，但負載端電壓掉得越多。'],
        plot: {
          xLabel: '負載電流（A）', yLabel: '各台電流（A）', x: [0, 40], y: [-20, 40],
          series: [{ label: '第一台', points: line((r) => r.i1), tone: 'main' }, { label: '第二台', points: line((r) => r.i2), tone: 'alt' }],
          markers: [{ x: v.load, y: s.i1, tone: 'main' }, { x: v.load, y: s.i2, tone: 'alt' }],
        },
      };
    },
  },

  'dsync-close': {
    kicker: 'LAB · 並聯投入',
    title: '合閘那一瞬間，相位差幾度才安全',
    intro: `兩台都輸出 ${UNIT.vRms} V，接點閉合前各跑各的。允許的衝擊電流是 ${INRUSH_LIMIT_A} A，繼電器動作時間 ${UNIT.relayMs} ms。電流是穩態的有效值，不含暫態。`,
    knobs: [
      ['theta', '合閘瞬間的相位差', 0, 30, 0.5, 10, '°'],
      ['dv', '電壓大小差', 0, 10, 0.5, 0, 'V'],
      ['z', '迴路阻抗', 0.2, 2, 0.1, 1, 'Ω'],
      ['df', '兩台的頻率差', 0.01, 2, 0.01, 0.1, 'Hz'],
    ],
    compute(v) {
      const at = (thetaDeg) => closeInrush({ v1: UNIT.vRms, v2: UNIT.vRms + v.dv, thetaDeg, zLoop: v.z });
      const s = at(v.theta);
      const win = phaseWindowDeg({ v: UNIT.vRms, v2: UNIT.vRms + v.dv, zLoop: v.z, limitA: INRUSH_LIMIT_A });
      const stayMs = windowTimeS({ thetaDeg: win, dfHz: v.df }) * 1000;
      const lead = leadAngleDeg({ dfHz: v.df, relayMs: UNIT.relayMs });
      const top = at(30).amps * 1.05;
      const status = v.dv / v.z > INRUSH_LIMIT_A - 1e-9
        ?['bad', `相位對齊也沒用：光是 ${f(v.dv, 1)} V 的大小差，除以 ${f(v.z, 1)} Ω 就是 ${f(v.dv / v.z, 1)} A。先把兩台的電壓校近。`]
        : s.amps > INRUSH_LIMIT_A
          ? ['bad', `兩台之間有 ${f(s.dv, 1)} V 的向量電壓差，迴路只有 ${f(v.z, 1)} Ω，衝擊電流 ${f(s.amps, 1)} A，超過允許的 ${INRUSH_LIMIT_A} A。等相位差滑進窗內再合。`]
          : stayMs < UNIT.relayMs
            ? ['bad', `這個相位差可以合，但頻率差太大：相位只在窗內停留 ${f(stayMs, 1)} ms，比繼電器的 ${UNIT.relayMs} ms 還短。等進了窗才發令，接點還沒閉合就滑出去了；提前發令，又容不下動作時間的變動。先把頻率拉近。`]
            : ['ok', `衝擊電流在允許範圍內，窗內停留 ${f(stayMs, 0)} ms，夠繼電器動作。發令要提前 ${f(lead, 2)}°，接點閉合時才會落在 0° 附近。`];
      return {
        readouts: [['向量電壓差', `${f(s.dv, 1)} V`], ['衝擊電流', `${f(s.amps, 1)} A`], ['允許的相位窗', `±${f(win, 2)}°`], ['窗內停留時間', `${f(stayMs, 1)} ms`], ['發令提前角', `${f(lead, 2)}°`]],
        status,
        plot: {
          xLabel: '合閘瞬間的相位差（°）', yLabel: '衝擊電流（A）', x: [0, 30], y: [0, top],
          series: [{ label: '衝擊電流', points: range(0, 30, 60).map((t) => [t, at(t).amps]), tone: 'main' }],
          markers: [{ x: v.theta, y: s.amps, tone: s.amps > INRUSH_LIMIT_A ? 'warn' : 'alt' }],
          hlines: [{ y: INRUSH_LIMIT_A, label: `允許 ${INRUSH_LIMIT_A} A` }],
        },
      };
    },
  },

  'dsync-pll': {
    kicker: 'LAB · 數位鎖相',
    title: '外部訊號的相位突然跳一下，輸出頻率怎麼反應',
    intro: '外部同步訊號是 50 Hz，每個週期比對一次相位。阻尼比固定 0.707。拖動迴路的快慢與頻率修正的速度上限，看輸出頻率的偏移。',
    knobs: [
      ['fn', '迴路自然頻率', 0.2, 5, 0.1, 2, 'Hz'],
      ['jump', '相位跳變', 5, 90, 5, 30, '°'],
      ['slew', '頻率修正的速度上限', 0.2, 20, 0.2, 5, 'Hz/s'],
    ],
    choices: [['limit', '速度限制', [['on', '開啟'], ['off', '關閉']]]],
    compute(v) {
      const seconds = 6;
      const free = pllStep({ fnHz: v.fn, jumpDeg: v.jump, seconds });
      const r = v.limit === 'on' ? pllStep({ fnHz: v.fn, jumpDeg: v.jump, slewHzPerS: v.slew, seconds }) : free;
      const { kp } = pllGains({ fnHz: v.fn });
      const overshoot = Math.max(0, -Math.min(...r.points.map((p) => p.errDeg)));
      const top = Math.max(free.peakDevHz, 0.1);
      const line = (run) => run.points.map((p) => [p.t, p.devHz]);
      const status = !r.settled
        ? ['bad', `${seconds} 秒內相位還沒回到 1° 以內。速度上限對這個迴路太緊：頻率來不及減速，相位衝過頭 ${f(overshoot, 0)}° 再擺回來。把迴路調慢，或放寬上限。`]
        : overshoot > 0.5 * v.jump
          ? ['bad', `鎖得回來，但相位衝過頭 ${f(overshoot, 0)}°。速度上限壓住了頻率的跳動，卻也讓迴路煞不住車；兩者要一起調。`]
          : v.limit === 'off'
            ? ['idle', `沒有限制時，第一拍就把頻率拉開 ${f(free.firstStepHz, 2)} Hz（比例項加上第一拍的積分）。鎖得快，但接在後面的負載會看到頻率瞬間跳動。`]
            : ['ok', `頻率最多偏移 ${f(r.peakDevHz, 2)} Hz，${f(r.settleS, 2)} 秒後相位回到 1° 以內。沒有限制時第一拍就會跳 ${f(free.firstStepHz, 2)} Hz。`];
      return {
        readouts: [['比例增益 Kp', `${f(kp, 1)} Hz／圈`], ['頻率最大偏移', `${f(r.peakDevHz, 2)} Hz`], ['相位衝過頭', `${f(overshoot, 1)}°`], ['回到 1° 以內', r.settled ? `${f(r.settleS, 2)} s` : `超過 ${seconds} s`]],
        status,
        plot: {
          xLabel: '時間（s）', yLabel: '輸出頻率偏移（Hz）', x: [0, seconds], y: [-0.6 * top, 1.1 * top],
          series: [{ label: '沒有限制', points: line(free), tone: 'mute', dashed: true }, { label: '實際輸出', points: line(r), tone: 'main' }],
        },
      };
    },
  },

  'dsync-phase': {
    kicker: 'LAB · 起始相位',
    title: '變壓器在哪一個角度投入，磁通偏最多',
    intro: `磁通以穩態峰值為 1，鐵心在 ${FLUX_SAT} 開始飽和。投入角是輸出開啟那一刻的電壓相位。這裡不計線圈電阻造成的衰減，所以偏移不會消失。`,
    knobs: [
      ['alpha', '投入角', 0, 180, 5, 0, '°'],
      ['rem', '鐵心剩磁', -0.8, 0.8, 0.1, 0, '倍'],
    ],
    compute(v) {
      const s = fluxAtClose({ alphaDeg: v.alpha, remanence: v.rem });
      const xs = range(0, 720, 144);
      return {
        readouts: [['磁通偏移', `${f(s.offset, 2)} 倍`], ['磁通峰值', `${f(s.peak, 2)} 倍`], ['飽和點', `${f(FLUX_SAT, 2)} 倍`], ['超過飽和點', `${f(Math.max(0, s.peak - FLUX_SAT), 2)} 倍`]],
        status: s.peak > FLUX_SAT
          ? ['bad', `在 ${f(v.alpha, 0)}° 投入，磁通帶著 ${f(s.offset, 2)} 倍的偏移，峰值到穩態的 ${f(s.peak, 2)} 倍，超過飽和點。鐵心一飽和，電感大幅下降，湧浪電流只剩線圈電阻在擋。`]
          : ['ok', `在 ${f(v.alpha, 0)}° 投入，剩磁加上投入角帶來的偏移只有 ${f(s.offset, 2)} 倍，峰值 ${f(s.peak, 2)} 倍，沒有超過飽和點。偏移越接近 0，磁通一開始就越接近穩態的軌道。`],
        plot: {
          xLabel: '投入後經過的角度（°）', yLabel: '磁通（穩態峰值 = 1）', x: [0, 720], y: [-3, 3],
          series: [
            { label: '投入後的磁通', points: xs.map((t) => [t, fluxWave({ alphaDeg: v.alpha, remanence: v.rem, thetaDeg: t })]), tone: 'main' },
            { label: '穩態應有的磁通', points: xs.map((t) => [t, fluxWave({ alphaDeg: 90, thetaDeg: t + v.alpha - 90 })]), tone: 'mute', dashed: true },
          ],
          hlines: [{ y: FLUX_SAT, label: '飽和' }, { y: -FLUX_SAT }],
        },
      };
    },
  },

  'dsync-multi': {
    kicker: 'LAB · 同步啟動',
    title: '同一個觸發，各台差多少度',
    intro: `每一台都在自己的下一個控制週期才看到觸發，所以最多差一個週期，再加上觸發線一台傳一台的延遲。並聯的電壓差以 ${UNIT.vRms} V、迴路 1 Ω 估算。`,
    knobs: [
      ['ts', '控制週期', 10, 200, 10, 50, 'µs'],
      ['prop', '每台的傳遞延遲', 0, 5, 0.1, 0.5, 'µs'],
      ['fout', '輸出頻率', 15, 1000, 5, 50, 'Hz'],
      ['units', '台數', 2, 8, 1, 3, '台'],
    ],
    choices: [['trig', '觸發方式', [['wire', '硬體觸發線'], ['bus', '廣播命令，主迴圈處理']]]],
    compute(v) {
      const extra = v.trig === 'bus' ? BUS_JITTER_US : 0;
      const at = (fHz) => {
        const s = triggerSkew({ tsUs: v.ts, propUs: v.prop, units: v.units, fHz });
        return { dtUs: s.dtUs + extra, phaseDeg: s.phaseDeg + 360 * fHz * extra / 1e6 };
      };
      const s = at(v.fout);
      const gap = closeInrush({ v1: UNIT.vRms, v2: UNIT.vRms, thetaDeg: Math.min(s.phaseDeg, 180), zLoop: 1 });
      return {
        readouts: [['最大時間差', `${f(s.dtUs, 1)} µs`], ['相位誤差', `${f(s.phaseDeg, 2)}°`], ['並聯時的電壓差', `${f(gap.dv, 1)} V`], ['並聯時的環流', `${f(gap.amps, 1)} A`]],
        status: s.phaseDeg > 5
          ? ['bad', v.trig === 'bus'
            ? `廣播命令要等主迴圈輪到才處理，時間差多了約 ${BUS_JITTER_US} µs，在 ${f(v.fout, 0)} Hz 是 ${f(s.phaseDeg, 1)}°。命令只適合用來備妥，真正的起跑要交給硬體線或共同的節拍。`
            : `時間差 ${f(s.dtUs, 1)} µs 在 ${f(v.fout, 0)} Hz 相當於 ${f(s.phaseDeg, 1)}°。頻率越高，同樣的時間差占掉越多角度；要縮短控制週期，或讓各台的控制週期也對齊。`]
          : s.phaseDeg > 1
            ? ['idle', `相位誤差 ${f(s.phaseDeg, 2)}°。各台各出一相時還可以接受；直接並聯的話，兩台之間會有 ${f(gap.dv, 1)} V 的電壓差。`]
            : ['ok', `相位誤差 ${f(s.phaseDeg, 2)}°，在 1° 以內。主要來自「各台在自己的下一拍才看到觸發」這一個控制週期。`],
        plot: {
          xLabel: '輸出頻率（Hz）', yLabel: '相位誤差（°）', x: [15, 1000], y: [0, Math.max(at(1000).phaseDeg * 1.05, 6)],
          series: [{ label: '相位誤差', points: range(15, 1000, 50).map((hz) => [hz, at(hz).phaseDeg]), tone: 'main' }],
          markers: [{ x: v.fout, y: s.phaseDeg, tone: s.phaseDeg > 5 ? 'warn' : 'alt' }],
          hlines: [{ y: 1, label: '1°' }],
        },
      };
    },
  },

  'dsync-two-board': {
    kicker: 'LAB · 跨板延遲',
    title: '多繞一塊板子，相位裕度剩多少',
    intro: '量測在一塊板、控制在另一塊板。計算占一個控制週期，PWM 更新平均再等半個週期。這裡簡化成「不含延遲時，每個頻率的相位裕度都一樣」。',
    knobs: [
      ['link', '取樣等待加傳輸', 5, 300, 5, 45, 'µs'],
      ['ts', '控制週期', 20, 200, 10, 50, 'µs'],
      ['fc', '交越頻率', 100, 3000, 50, 1000, 'Hz'],
      ['pm0', '不含延遲的相位裕度', 40, 90, 1, 75, '°'],
    ],
    compute(v) {
      const delayUs = v.link + 1.5 * v.ts;
      const loss = phaseLossDeg({ fcHz: v.fc, delayUs });
      const pm = v.pm0 - loss;
      const fmax = v.pm0 > 45 ? maxCrossoverHz({ budgetDeg: v.pm0 - 45, delayUs }) : 0;
      return {
        readouts: [['端到端延遲', `${f(delayUs, 0)} µs`], ['延遲吃掉的相位', `${f(loss, 1)}°`], ['剩下的相位裕度', `${f(pm, 1)}°`], ['留 45° 時的頻寬上限', fmax > 0 ? `${f(fmax, 0)} Hz` : '達不到 45°']],
        status: pm < 0
          ? ['bad', `延遲 ${f(delayUs, 0)} µs 在 ${f(v.fc, 0)} Hz 吃掉 ${f(loss, 1)}°，比原本的裕度還多，迴路會振盪。延遲不會因為調增益而變短，只能降低交越頻率或縮短路徑。`]
          : pm < 30
            ? ['bad', `相位裕度只剩 ${f(pm, 1)}°。還沒算延遲的抖動；偶爾晚一拍，裕度就不夠了。`]
            : pm < 45
              ? ['idle', fmax > 0
                ? `相位裕度 ${f(pm, 1)}°，還能穩定，但步階響應會有明顯的過衝。頻寬降到 ${f(fmax, 0)} Hz 可以留到 45°。`
                : `相位裕度 ${f(pm, 1)}°，還能穩定，但過衝明顯。不含延遲時就只有 ${f(v.pm0, 0)}°，降低頻寬也回不到 45°，要先改控制器。`]
              : ['ok', `相位裕度 ${f(pm, 1)}°。延遲吃掉的相位和交越頻率成正比，所以頻寬最多只能開到 ${f(fmax, 0)} Hz。`],
        plot: {
          xLabel: '交越頻率（Hz）', yLabel: '剩下的相位裕度（°）', x: [100, 3000], y: [-60, 90],
          series: [{ label: '相位裕度', points: range(100, 3000, 58).map((hz) => [hz, v.pm0 - phaseLossDeg({ fcHz: hz, delayUs })]), tone: 'main' }],
          markers: [{ x: v.fc, y: pm, tone: pm < 30 ? 'warn' : 'alt' }],
          hlines: [{ y: 45, label: '45°' }],
        },
      };
    },
  },

  'dsync-arb': {
    kicker: 'LAB · 峰值因數',
    title: '同樣的有效值，尖的波形要多少峰值',
    intro: `這台機器的瞬間電壓最多到 ${UNIT.vPeakMax} V。弦波的峰值因數是 1.41，方波是 1，三角波是 1.73，窄脈衝可以到 3 以上。拖動峰值因數，看同樣的有效值需要多少峰值。`,
    knobs: [
      ['rms', '設定的有效值', 50, 300, 5, 230, 'V'],
      ['cf', '波形的峰值因數', 1, 5, 0.01, 1.41, ''],
    ],
    compute(v) {
      const need = peakNeeded({ rms: v.rms, cf: v.cf });
      const most = maxRmsFor({ peakLimit: UNIT.vPeakMax, cf: v.cf });
      return {
        readouts: [['需要的峰值', `${f(need, 0)} V`], ['是弦波峰值的', `${f(v.cf / Math.SQRT2, 2)} 倍`], ['峰值餘裕', `${f(UNIT.vPeakMax - need, 0)} V`], ['這個波形最多能出', `${f(most, 0)} V rms`]],
        status: need > UNIT.vPeakMax
          ? ['bad', `${f(v.rms, 0)} V 的有效值乘上峰值因數 ${f(v.cf, 2)}，峰值要 ${f(need, 0)} V，機器只到 ${UNIT.vPeakMax} V。硬出的話波峰會被削平，有效值和波形都不對；這個波形最多只能設到 ${f(most, 0)} V。`]
          : ['ok', `峰值 ${f(need, 0)} V，還有 ${f(UNIT.vPeakMax - need, 0)} V 的餘裕。啟用波形表之前，韌體就要用表的峰值因數算出這個上限，而不是等輸出削波才發現。`],
        plot: {
          xLabel: '峰值因數', yLabel: '需要的峰值（V）', x: [1, 5], y: [0, 1500],
          series: [{ label: '需要的峰值', points: range(1, 5, 40).map((c) => [c, peakNeeded({ rms: v.rms, cf: c })]), tone: 'main' }],
          markers: [{ x: v.cf, y: need, tone: need > UNIT.vPeakMax ? 'warn' : 'alt' }],
          hlines: [{ y: UNIT.vPeakMax, label: `上限 ${UNIT.vPeakMax} V` }],
          vlines: [{ x: Math.SQRT2, label: '弦波' }],
        },
      };
    },
  },

  'dsync-sequence': {
    kicker: 'LAB · 序列編譯',
    title: '第 2 步改一個數字，整張表過不過',
    intro: `序列有三步：先用 200 ms 升到 230 V 停 1 秒，第 2 步由你決定，第 3 步用 100 ms 回到 230 V 停 1 秒。節拍 ${SEQ.tickMs} ms，電壓上限 ${SEQ.vMax} V，斜率上限 ${SEQ.slewMax} V/s。`,
    knobs: [
      ['v2', '第 2 步目標電壓', 0, 350, 5, 160, 'V'],
      ['ramp', '第 2 步斜坡時間', 0, 200, 2, 20, 'ms'],
      ['dwell', '第 2 步停留時間', 0, 2000, 50, 500, 'ms'],
    ],
    compute(v) {
      const steps = [
        { v: 230, f: 50, rampMs: 200, dwellMs: 1000 },
        { v: v.v2, f: 50, rampMs: v.ramp, dwellMs: v.dwell },
        { v: 230, f: 50, rampMs: 100, dwellMs: 1000 },
      ];
      const r = compileSequence(steps);
      const span = Math.abs(v.v2 - 230);
      const slope = v.ramp > 0 ? `${f(span / v.ramp * 1000, 0)} V/s` : span > 0 ? '跳變，沒有斜坡' : '0 V/s';
      const perTick = v.ramp > 0 ? `${f((v.v2 - 230) / v.ramp * SEQ.tickMs, 2)} V` : '—';
      const why = { voltage: `目標電壓 ${f(v.v2, 0)} V 超出 0 到 ${SEQ.vMax} V`, slew: `電壓要變 ${f(span, 0)} V，斜率超過上限 ${SEQ.slewMax} V/s，斜坡至少要 ${Math.ceil(span / SEQ.slewMax * 1000)} ms`, time: '斜坡和停留都是 0，這一步沒有長度', frequency: '頻率超出範圍', total: '總時間太長', count: '步數不對' };
      // 圖：照使用者填的數字畫，不管編譯有沒有過
      const points = [[0, 0]];
      let t = 0;
      for (const s of steps) { t += s.rampMs; points.push([t, s.v]); t += s.dwellMs; points.push([t, s.v]); }
      return {
        readouts: [['編譯結果', r.ok ? '通過' : `第 ${r.step} 步失敗`], ['第 2 步的斜率', slope], ['第 2 步每拍增量', perTick], ['序列總時間', r.ok ? `${f(r.totalMs, 0)} ms` : '—']],
        status: r.ok
          ? ['ok', `三步都通過檢查，共 ${f(r.totalMs, 0)} ms。執行時每一拍只做一次加法和一次比較，不必再檢查任何範圍。`]
          : ['bad', `第 ${r.step} 步：${why[r.reason]}。整張表不會載入，輸出維持原狀；一步都不會先跑。`],
        plot: {
          xLabel: '時間（ms）', yLabel: '電壓設定（V rms）', x: [0, 4600], y: [0, 360],
          series: [{ label: '使用者編的序列', points, tone: r.ok ? 'main' : 'warn' }],
          hlines: [{ y: SEQ.vMax, label: `上限 ${SEQ.vMax} V` }],
        },
      };
    },
  },

  'dsync-ext-analog': {
    kicker: 'LAB · 整數低通的死區',
    title: '右移 k 位的低通，最後停在哪裡',
    intro: `輸入是 12 位元的 ADC 讀值，控制週期 ${UNIT.tsUs} µs。狀態從 0 或 4095 出發，輸入固定不動，看濾波器跑 12 個時間常數之後停在哪裡。`,
    knobs: [
      ['k', '右移位數 k', 1, 12, 1, 6, '位'],
      ['x', '輸入值', 0, 4000, 50, 1000, '計數'],
    ],
    choices: [
      ['start', '狀態的起點', [['up', '從 0 往上'], ['down', '從 4095 往下']]],
      ['method', '寫法', [['naive', '直接右移'], ['scaled', '狀態放大 2^k 倍']]],
    ],
    compute(v) {
      const span = 2 ** v.k, n = 12 * span;
      const y0 = v.start === 'up' ? 0 : 4095;
      const r = iirRun({ x: v.x, y0, k: v.k, n, scaled: v.method === 'scaled', every: Math.max(1, span / 16) });
      const dead = iirDeadCounts(v.k);
      return {
        readouts: [['時間常數', `${f(iirTauMs({ k: v.k, tsUs: UNIT.tsUs }), 2)} ms`], ['最後停在', `${f(r.y, 0)} 計數`], ['殘留誤差', `${f(r.error, 0)} 計數`], ['這個 k 的死區', `${dead} 計數`]],
        status: r.error !== 0
          ? ['bad', r.y === y0
            ? `狀態一步都沒有動，還停在 ${y0}。誤差 ${f(r.error, 0)} 比 ${span} 小，右移 ${v.k} 位的結果從第一拍起就是 0。`
            : `還差 ${f(r.error, 0)} 個計數就停住了。誤差小於 ${span} 時，右移 ${v.k} 位的結果是 0，狀態不再更新；k 越大濾得越慢，死區也越寬。`]
          : v.method === 'scaled'
            ? ['ok', `停在輸入值上。狀態多留了 ${v.k} 位小數，小於 ${span} 的誤差也會一點一點累積進去，不會被右移丟掉。`]
            : v.start === 'up'
              ? ['idle', '輸入和狀態一開始就相同，沒有東西要追。把輸入值調高，看它追到哪裡停住。']
              : ['idle', '這一次剛好走到輸入值：從上方接近時，負數右移是向下取整，每拍至少減 1。但從下方接近就會卡住，兩個方向不對稱，平均值會偏低。'],
        plot: {
          xLabel: '經過的時間（以時間常數為單位）', yLabel: '濾波器輸出（計數）', x: [0, 12], y: [0, 4095],
          series: [
            { label: '輸入', points: [[0, v.x], [12, v.x]], tone: 'mute', dashed: true },
            { label: '輸出', points: r.points.map(([i, y]) => [i / span, y]), tone: 'main' },
          ],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩節的圖解。
export const FEATURED = ['dsync-droop', 'dsync-phase'];

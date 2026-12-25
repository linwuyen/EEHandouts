// 下冊 CH05 太陽能變流器的互動圖解（參數式宣告；畫面由 digital/shared/param-lab.js 產生）。
// 文字都是純文字；compute() 是純函式，數值全部由 model.js 計算，是教學模型，不是實機量測。
import {
  MODULE, PANEL, PO, pvParams, pvMpp, seriesCurve, shadedModule, perturbObserve, stringWindow, leakage,
  lossEfficiency, peakEfficiency, weightedEfficiency, EU_WEIGHTS, CEC_WEIGHTS, zSource,
} from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');

// 標準測試條件下的參考曲線（不隨滑桿改變）
const STC_CURVE = seriesCurve([pvParams({})], 80);
const STC_POWER = pvMpp(pvParams({})).pmp;
// 兩種變流器等級：系統耐壓與 MPPT 下限（教學虛構）
const CLASSES = { 1000: { vMax: 1000, mpptMin: 500 }, 1500: { vMax: 1500, mpptMin: 850 } };
// 共模電壓波形：有效狀態佔 60%，其餘是零狀態（兩臂同時接低）
function commonModeWave(vdc, fsKhz, span) {
  const period = 1000 / fsKhz, half = vdc / 2, points = [[0, half]];
  for (let t0 = 0; t0 < span; t0 += period) {
    for (const [t, y] of [[t0 + 0.6 * period, half], [t0 + 0.6 * period, 0], [t0 + period, 0], [t0 + period, half]]) {
      if (t > span) { points.push([span, points[points.length - 1][1]]); return points; }
      points.push([t, y]);
    }
  }
  return points;
}

export const LABS = {
  'pv-curve': {
    kicker: 'LAB · I-V 與 P-V 曲線',
    title: '照度、溫度與一小片影子，各把曲線推向哪裡',
    intro: `教學用模組：標準條件下短路電流 ${MODULE.isc} A、開路電壓 ${MODULE.voc} V，內部分成三段，各有一顆旁路二極體。拖動照度與電池溫度，再把其中一段遮起來，看峰值怎麼移動。模型是簡化的，數字不代表任何實際模組。`,
    knobs: [
      ['g', '照度', 100, 1200, 50, 1000, 'W/m²'],
      ['t', '電池溫度', -10, 75, 5, 25, '°C'],
      ['shade', '其中一段剩下的照度', 10, 100, 5, 100, '%'],
    ],
    choices: [['view', '圖的縱軸', [['pv', '功率'], ['iv', '電流']]]],
    compute(v) {
      const s = shadedModule({ g: v.g, t: v.t, shade: v.shade / 100 });
      const power = v.view !== 'iv', pick = (c) => [c.v, power ? c.p : c.i];
      const best = s.best, ff = best.p / (s.voc * s.isc);
      const dVoc = s.voc - MODULE.voc;
      // 開路電壓的變化拆成兩份：溫度係數那一份，其餘是照度（含被遮那一段）的對數項
      const dT = MODULE.voc * MODULE.betaV * (v.t - 25), dG = dVoc - dT;
      const signed = (n) => { const r = Math.round(n * 10) / 10; return r === 0 ? '0' : (r < 0 ? '−' : '+') + f(Math.abs(r), 1); };
      const vocText = (Math.abs(dVoc) < 0.05 ? '開路電壓幾乎相同' : `開路電壓${dVoc > 0 ? '高' : '低'}了 ${f(Math.abs(dVoc), 1)} V`)
        + (Math.abs(dT) < 0.05 && Math.abs(dG) < 0.05 ? '' : `（溫度 ${signed(dT)} V、照度 ${signed(dG)} V）`);
      const lo = s.peaks[0], hi = s.peaks[s.peaks.length - 1];
      return {
        readouts: [
          ['短路電流', `${f(s.isc, 2)} A`], ['開路電壓', `${f(s.voc, 1)} V`],
          ['最大功率點', `${f(best.v, 1)} V、${f(best.i, 2)} A`], ['最大功率', `${f(best.p, 0)} W`], ['填充因子', f(ff, 2)],
        ],
        status: s.peaks.length > 1
          ? ['bad', `被遮的那一段電流不夠，旁路二極體導通，曲線出現兩個峰：${f(lo.v, 1)} V 處 ${f(lo.p, 0)} W，${f(hi.v, 1)} V 處 ${f(hi.p, 0)} W。只會爬坡的追蹤法可能停在較低的那一個。`]
          : ['ok', `和標準條件相比：短路電流是 ${f(s.isc / MODULE.isc, 2)} 倍（跟著照度），${vocText}。最大功率是標示值的 ${f(best.p / STC_POWER * 100, 0)}%。${v.shade < 100 ? '被遮的那一段只暗一點，還沒有分出第二個峰。' : ''}`],
        plot: {
          xLabel: '電壓（V）', yLabel: power ? '功率（W）' : '電流（A）', x: [0, 46], y: power ? [0, 440] : [0, 12.5],
          series: [
            { label: '目前條件', points: seriesCurve(s.units, 60).map(pick), tone: 'main' },
            { label: '標準條件', points: STC_CURVE.map(pick), tone: 'mute', dashed: true },
          ],
          markers: s.peaks.map((q) => ({ x: q.v, y: power ? q.p : q.i, tone: q === best ? 'alt' : 'warn' })),
        },
      };
    },
  },

  'pv-mppt': {
    kicker: 'LAB · 擾動觀察法',
    title: '步階大一點還是小一點：追得快，還是站得穩',
    intro: `教學模組在 ${PO.gBase} W/m² 下，從 ${PO.start} V 出發，用擾動觀察法走 ${PO.steps} 步。第 ${PO.rampFrom} 步起可以讓照度連續上升 ${PO.rampLen} 步，看演算法會不會被騙。擺動損失取第 ${PO.steadyFrom} 到 ${PO.steadyTo} 步的平均。`,
    knobs: [
      ['step', '擾動步階', 0.2, 3, 0.2, 1, 'V'],
      ['ramp', '照度上升速率', 0, 15, 1, 0, 'W/m² 每步'],
    ],
    choices: [['rule', '判斷規則', [['basic', '只比前後兩次功率'], ['fix', '多量一次，扣掉照度的變化']]]],
    compute(v) {
      const r = perturbObserve({ step: v.step, ramp: v.ramp, fix: v.rule === 'fix' });
      const lossPct = r.steadyLossRatio * 100;
      const drift = v.ramp > 0 && r.rampMaxDev > Math.max(2 * v.step, 1.5);
      const slow = r.reachStep === null || r.reachStep > 15;
      return {
        readouts: [
          ['到達峰值功率的 99%', r.reachStep === null ? '沒有到達' : `第 ${r.reachStep} 步`],
          ['穩定時的擺動損失', `${f(r.steadyLoss, 2)} W（${f(lossPct, 2)}%）`],
          [`第 ${PO.rampFrom} 到 ${PO.rampFrom + PO.rampLen} 步離峰頂最遠`, `${f(r.rampMaxDev, 1)} V`],
          ['整段的追蹤效率', `${f(r.efficiency * 100, 2)}%`],
        ],
        status: drift
          ? ['bad', v.rule === 'fix'
            ? `照度上升期間工作點離峰頂最遠 ${f(r.rampMaxDev, 1)} V：扣掉照度的變化後方向沒有錯，但峰頂本身在移動，這個步階跟得不夠緊。`
            : `照度上升期間，不管往哪邊走功率都變大，演算法以為方向對了，一路走到離峰頂 ${f(r.rampMaxDev, 1)} V 的地方才回頭。換成「多量一次」的規則再比一次。`]
          : lossPct > 1 ? ['bad', `步階太大：很快就到峰頂，但之後在峰的兩側來回，平均少拿 ${f(lossPct, 1)}%（${f(r.steadyLoss, 1)} W）。步階加倍，這個損失大約變四倍。`]
            : slow ? ['idle', `步階很小：擺動損失只有 ${f(r.steadyLoss, 2)} W，但${r.reachStep === null ? '走完全程還沒到峰頂附近' : `要 ${r.reachStep} 步才到峰頂附近`}；照度一變，它就得重新慢慢追。`]
              : ['ok', `第 ${r.reachStep} 步就到峰頂附近，之後三點來回只少拿 ${f(lossPct, 2)}%。這是追蹤速度與擺動損失之間的折衷。`],
        plot: {
          xLabel: '擾動步數', yLabel: '電壓（V）', x: [0, PO.steps], y: [20, 40],
          series: [
            { label: '工作電壓', points: r.trace.map((s) => [s.k, s.v]), tone: 'main' },
            { label: '真正的峰值電壓', points: r.trace.map((s) => [s.k, s.vmp]), tone: 'alt', dashed: true },
          ],
          vlines: v.ramp > 0 ? [{ x: PO.rampFrom, label: '照度開始上升' }, { x: PO.rampFrom + PO.rampLen }] : [],
        },
      };
    },
  },

  'pv-arch': {
    kicker: 'LAB · 串列電壓設計窗',
    title: '串幾片才不會冷天太高、熱天太低',
    intro: `每片模組 Voc ${PANEL.voc} V（每 °C ${f(PANEL.betaVoc * 100, 2)}%）、Vmp ${PANEL.vmp} V（每 °C ${f(PANEL.betaVmp * 100, 2)}%）。上限用最冷時的開路電壓對耐壓，下限用最熱時的最大功率點電壓對 MPPT 下限。數字都是教學虛構。`,
    knobs: [
      ['n', '串列片數', 10, 36, 1, 20, '片'],
      ['tCold', '最低氣溫', -30, 10, 5, -10, '°C'],
      ['tHot', '最高電池溫度', 45, 85, 5, 70, '°C'],
    ],
    choices: [['cls', '變流器等級', [['1000', '耐壓 1000 V、MPPT 下限 500 V'], ['1500', '耐壓 1500 V、MPPT 下限 850 V']]]],
    compute(v) {
      const c = CLASSES[v.cls] || CLASSES[1000];
      const w = stringWindow({ n: v.n, ...PANEL, tCold: v.tCold, tHot: v.tHot, ...c });
      return {
        readouts: [
          ['最冷時的開路電壓', `${f(w.vocCold, 0)} V`], ['最熱時的最大功率點電壓', `${f(w.vmpHot, 0)} V`],
          ['片數上限', `${w.nMax} 片`], ['片數下限', `${w.nMin} 片`],
        ],
        status: w.nMin > w.nMax
          ? ['bad', `這個溫度範圍下沒有可用的片數：至少要 ${w.nMin} 片，熱天才不會低於 MPPT 下限；最多卻只能 ${w.nMax} 片，冷天才不會超過耐壓。要換 MPPT 範圍更寬的機器。`]
          : w.tooHigh ? ['bad', `片數太多：最冷時開路電壓 ${f(w.vocCold, 0)} V，超過耐壓 ${c.vMax} V，可能損壞變流器。最多只能 ${w.nMax} 片。`]
            : w.tooLow ? ['bad', `片數太少：最熱時最大功率點只有 ${f(w.vmpHot, 0)} V，低於 MPPT 下限 ${c.mpptMin} V，熱天追不到峰值。至少要 ${w.nMin} 片。`]
              : ['ok', `${v.n} 片落在設計窗內（${w.nMin} 到 ${w.nMax} 片）：冷天離耐壓還有 ${f(c.vMax - w.vocCold, 0)} V，熱天比 MPPT 下限高 ${f(w.vmpHot - c.mpptMin, 0)} V。`],
        plot: {
          xLabel: '串列片數', yLabel: '電壓（V）', x: [10, 36], y: [0, 1800],
          series: [
            { label: '最冷時的開路電壓', points: [[10, 10 * w.vocColdEach], [36, 36 * w.vocColdEach]], tone: 'main' },
            { label: '最熱時的 Vmp', points: [[10, 10 * w.vmpHotEach], [36, 36 * w.vmpHotEach]], tone: 'alt' },
          ],
          markers: [{ x: v.n, y: w.vocCold, tone: 'main' }, { x: v.n, y: w.vmpHot, tone: 'alt' }],
          hlines: [{ y: c.vMax, label: '耐壓' }, { y: c.mpptMin, label: 'MPPT 下限' }],
        },
      };
    },
  },

  'pv-transformerless': {
    kicker: 'LAB · 共模電壓與漏電流',
    title: '共模電壓一跳，寄生電容就被充放電一次',
    intro: '全橋接 230 V、50 Hz 電網。圖是共模電壓在 250 µs 內的樣子（有效狀態佔 60%）。漏電流是粗估：假設每次跳動後寄生電容都充放到位，不含迴路電感與諧振的影響。30 mA 是本頁的教學參考線，實際門檻以適用標準為準。',
    knobs: [
      ['c', '電池板對地的寄生電容', 10, 400, 10, 100, 'nF'],
      ['vdc', '直流鏈電壓', 330, 450, 10, 400, 'V'],
      ['fs', '開關頻率', 4, 20, 1, 16, 'kHz'],
    ],
    choices: [['mode', '調變方式', [['uni', '單極性'], ['fixed', '雙極性或解耦型']]]],
    compute(v) {
      const uni = v.mode !== 'fixed';
      const l = leakage({ cNf: v.c, vdc: v.vdc, fsKhz: v.fs, mode: uni ? 'uni' : 'fixed' });
      const hf = l.hfAvg * 1000, lf = l.lfRms * 1000, half = v.vdc / 2;
      return {
        readouts: [
          ['共模電壓每次跳動', `${f(l.jump, 0)} V`], ['每次搬動的電荷', `${f(l.charge * 1e6, 1)} µC`],
          ['高頻漏電流（平均絕對值）', `${f(hf, 0)} mA`], ['共模固定時仍有的工頻分量（有效值）', `${f(lf, 1)} mA`],
        ],
        status: !uni
          ? ['ok', `共模電壓固定在 ${f(half, 0)} V，高頻分量消失。剩下的 ${f(lf, 1)} mA 來自電池板對地電壓裡那半個電網電壓（115 V、50 Hz）；寄生電容越大，它也越大。`]
          : hf > 30 ? ['bad', `零狀態時兩個橋臂同高或同低，共模電壓每個開關週期跳兩次、每次 ${f(l.jump, 0)} V。寄生電容每秒被充放 ${l.edges} 次，平均 ${f(hf, 0)} mA，超過教學參考線 30 mA。`]
            : ['idle', `共模電壓仍然每個週期跳兩次、每次 ${f(l.jump, 0)} V，只是電容小、頻率低，平均 ${f(hf, 0)} mA，還在教學參考線 30 mA 以下。下雨讓電容變大時就會超過。`],
        plot: {
          xLabel: '時間（µs）', yLabel: '共模電壓（V）', x: [0, 250], y: [0, 500],
          series: [
            { label: '單極性', points: commonModeWave(v.vdc, v.fs, 250), tone: 'warn', dashed: !uni },
            { label: '共模固定', points: [[0, half], [250, half]], tone: 'main', dashed: uni },
          ],
        },
      };
    },
  },

  'pv-grid-code': {
    kicker: 'LAB · 加權效率',
    title: '同一條效率曲線，兩種加權給出不同的數字',
    intro: '把損失分成三份：固定損失、正比於電流的損失、正比於電流平方的損失，都以額定功率的百分比表示（後兩項是滿載時的值）。拖動它們，看效率曲線的形狀，以及歐洲效率與 CEC 效率怎麼變。這是教學模型，不是任何機器的量測值。',
    knobs: [
      ['p0', '固定損失', 0.1, 2, 0.1, 0.6, '%'],
      ['k1', '正比於電流的損失', 0.2, 3, 0.1, 1, '%'],
      ['k2', '正比於電流平方的損失', 0.2, 4, 0.1, 1.5, '%'],
    ],
    compute(v) {
      const loss = { p0: v.p0 / 100, k1: v.k1 / 100, k2: v.k2 / 100 };
      const eta = (load) => lossEfficiency({ load, ...loss });
      const peak = peakEfficiency(loss), beyond = peak.load > 1;
      const top = beyond ? { load: 1, eta: eta(1) } : peak;
      const eu = weightedEfficiency(eta, EU_WEIGHTS), cec = weightedEfficiency(eta, CEC_WEIGHTS);
      const gap = (top.eta - eu) * 100;
      return {
        readouts: [
          ['峰值效率', `${f(top.eta * 100, 2)}%（${f(top.load * 100, 0)}% 負載）`],
          ['歐洲效率', `${f(eu * 100, 2)}%`], ['CEC 效率', `${f(cec * 100, 2)}%`], ['10% 負載時的效率', `${f(eta(0.1) * 100, 2)}%`],
        ],
        status: gap > 1
          ? (eta(1) < eta(0.1)
            ? ['bad', `平方項讓重載效率掉得快：峰值在 ${f(top.load * 100, 0)}% 負載，滿載只剩 ${f(eta(1) * 100, 1)}%。歐洲效率比峰值低 ${f(gap, 2)} 個百分點，主要是權重最大的 50% 與 100% 負載被拖累。`]
            : ['bad', `${beyond ? '效率一路上升到滿載才最高。' : ''}固定損失讓輕載效率掉得快：10% 負載只剩 ${f(eta(0.1) * 100, 1)}%。歐洲效率比峰值低 ${f(gap, 2)} 個百分點，在日照偏弱的地方會直接少發電。`])
          : beyond ? ['idle', `固定損失比平方項大，效率一路上升到滿載才最高。歐洲效率比滿載效率低 ${f(gap, 2)} 個百分點。`]
            : ['ok', `效率在 ${f(top.load * 100, 0)}% 負載最高。歐洲效率比峰值低 ${f(gap, 2)} 個百分點，CEC 效率比歐洲效率${cec >= eu ? '高' : '低'} ${f(Math.abs(cec - eu) * 100, 2)} 個百分點：差別來自兩組權重看重的負載點不同。`],
        plot: {
          xLabel: '負載（%）', yLabel: '效率（%）', x: [0, 100], y: [85, 100],
          series: [{ label: '轉換效率', points: Array.from({ length: 50 }, (_, k) => [(k + 1) * 2, eta((k + 1) / 50) * 100]), tone: 'main' }],
          markers: [{ x: top.load * 100, y: top.eta * 100, label: '峰值', tone: 'alt' }],
          hlines: [{ y: eu * 100, label: '歐洲效率' }],
        },
      };
    },
  },

  'pv-zsource': {
    kicker: 'LAB · Z 源升壓',
    title: '直通越久升得越高，能用的調變指數也越少',
    intro: '拖動直通佔空比，看升壓因子 B 與淨增益 G 怎麼分開：調變指數取簡單升壓法的上限 1 − D0。直流鏈峰值就是開關要承受的電壓。公式是理想元件、電感電流連續時的結果。',
    knobs: [
      ['d0', '直通佔空比 D0', 0, 0.45, 0.01, 0.2, ''],
      ['vin', '電池板電壓', 200, 600, 10, 400, 'V'],
      ['limit', '直流鏈峰值的上限', 600, 1500, 50, 900, 'V'],
    ],
    compute(v) {
      const z = zSource({ vin: v.vin, d0: v.d0 });
      const curve = (pick) => Array.from({ length: 46 }, (_, k) => [k / 100, pick(zSource({ vin: v.vin, d0: k / 100 }))]);
      return {
        readouts: [
          ['升壓因子 B', f(z.b, 2)], ['直流鏈峰值', `${f(z.vLink, 0)} V`], ['電容電壓', `${f(z.vc, 0)} V`],
          ['調變指數上限', f(z.mMax, 2)], ['相電壓峰值最多', `${f(z.vPhaseMax, 0)} V`],
        ],
        status: z.vLink > v.limit
          ? ['bad', `直流鏈峰值 ${f(z.vLink, 0)} V 超過上限 ${f(v.limit, 0)} V。開關承受的是升壓後的電壓，不是電池板電壓；要降低 D0，或改用耐壓更高的元件。`]
          : v.d0 < 0.005 ? ['idle', `沒有直通，就是一般的電壓源變流器：相電壓峰值最多是電池板電壓的一半，${f(z.vPhaseMax, 0)} V。`]
            : ['ok', `每個週期有 ${f(v.d0 * 100, 0)}% 的時間直通，直流鏈峰值升到電池板電壓的 ${f(z.b, 2)} 倍；調變指數最多只剩 ${f(z.mMax, 2)}，所以相電壓峰值是不升壓時的 ${f(z.gainMax, 2)} 倍，不是 ${f(z.b, 2)} 倍。`],
        plot: {
          xLabel: '直通佔空比 D0', yLabel: '倍數', x: [0, 0.45], y: [0, 10.5],
          series: [
            { label: '升壓因子 B', points: curve((r) => r.b), tone: 'main' },
            { label: '淨增益 G', points: curve((r) => r.gainMax), tone: 'alt' },
          ],
          markers: [{ x: v.d0, y: z.b, tone: 'main' }, { x: v.d0, y: z.gainMax, tone: 'alt' }],
          hlines: [{ y: v.limit / v.vin, label: '直流鏈上限 ÷ 電池板電壓' }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩節的圖解。
export const FEATURED = ['pv-curve', 'pv-mppt'];

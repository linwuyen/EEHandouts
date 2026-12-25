// 多階變流器章的互動圖解。畫面由 digital/shared/param-lab.js 產生；數值全部由 model.js 計算。
// 文字都是純文字；compute() 是純函式；readouts 的標籤與順序每次相同。數字都是教學虛構。
import {
  stepVoltage, edgeRate, rippleAt, inductorFor, bandOf, npcLeg, legLoss, crossoverFreq,
  fcRipple, fcWave, npDrift, npRippleAmp, npWave, chb, nearestLevel,
} from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');
const signed = (n, d = 0) => (n > 0 ? '+' : '') + f(n, d);
const RATED = 650;        // 教學設定：低壓元件的耐壓（V）
const VDC = 800;          // 飛跨電容與中點平衡兩個圖解固定用的直流電壓（V）
const DVDT_LIMIT = 10;    // 教學設定：需要留意的電壓變化率（kV/µs）
const CAP_LIMIT = 480;    // 教學設定：單顆直流電容允許的最高電壓（V）
const BALANCE_MAX = 3;    // 教學設定：平衡控制最多能抵銷的平均中點電流（A）

export const LABS = {
  'mlv-why': {
    kicker: 'LAB · 兩階對三階',
    title: '每一步變小，電感可以省多少',
    intro: '同一個直流電壓、同一個開關頻率，比較兩階與三階橋臂。圖中兩條線用的是同一顆電感（兩階剛好達標的那一顆），橫軸是輸出電壓在整個直流電壓中的位置。電壓變化率以相同的邊緣時間計算。數字都是教學虛構。',
    knobs: [
      ['vdc', '直流電壓', 400, 1500, 50, 800, 'V'],
      ['fsw', '開關頻率', 4, 40, 1, 20, 'kHz'],
      ['ripple', '允許的漣波電流（峰對峰）', 2, 30, 1, 10, 'A'],
      ['edge', '電壓邊緣時間', 20, 200, 10, 50, 'ns'],
    ],
    choices: [['kind', '三階的做法', [['npc', 'I 型或 T 型（漣波頻率不變）'], ['fc', '飛跨電容（漣波頻率加倍）']]]],
    compute(v) {
      const fsw = v.fsw * 1000, fe3 = v.kind === 'fc' ? 2 * fsw : fsw;
      const step2 = stepVoltage(v.vdc, 2), step3 = stepVoltage(v.vdc, 3);
      const l2 = inductorFor({ vstep: step2, ripple: v.ripple, fEff: fsw });
      const l3 = inductorFor({ vstep: step3, ripple: v.ripple, fEff: fe3 });
      const dv2 = edgeRate(step2, v.edge * 1e-9) / 1e9, dv3 = edgeRate(step3, v.edge * 1e-9) / 1e9;   // kV/µs
      const us = Array.from({ length: 201 }, (_, k) => k / 200);
      const two = us.map((u) => [u, rippleAt({ vstep: step2, l: l2, fEff: fsw, d: u })]);
      const three = us.map((u) => [u, rippleAt({ vstep: step3, l: l2, fEff: fe3, d: bandOf(u, 3).d })]);
      const worst3 = rippleAt({ vstep: step3, l: l2, fEff: fe3, d: 0.5 });
      const share = v.kind === 'fc' ? '四分之一：每一步減半，漣波頻率又加倍' : '一半：每一步的電壓減半，漣波頻率不變';
      const inductors = `電感從 ${f(l2 * 1000)} mH 降到 ${f(l3 * 1000)} mH，是兩階的${share}。`;
      return {
        readouts: [
          ['每次切換的電壓跳變', `兩階 ${f(step2, 0)} V，三階 ${f(step3, 0)} V`],
          ['電壓變化率', `兩階 ${f(dv2, 1)}，三階 ${f(dv3, 1)} kV/µs`],
          ['兩階所需電感', `${f(l2 * 1000)} mH`],
          ['三階所需電感', `${f(l3 * 1000)} mH`],
          ['三階改用兩階的電感時，最大漣波', `${f(worst3, 1)} A`],
        ],
        status: dv3 > DVDT_LIMIT ? ['bad', `連三階的電壓變化率都有 ${f(dv3, 1)} kV/µs，超過這裡設定的 ${DVDT_LIMIT} kV/µs。邊緣這麼陡時，階數幫不了全部，還要放慢邊緣或在輸出加濾波。${inductors}`]
          : dv2 > DVDT_LIMIT ? ['ok', `兩階每次跳 ${f(step2, 0)} V，電壓變化率 ${f(dv2, 1)} kV/µs，超過設定的 ${DVDT_LIMIT} kV/µs；三階只跳一半，沒有超過。${inductors}`]
          : ['ok', `邊緣夠慢，兩者的電壓變化率都在 ${DVDT_LIMIT} kV/µs 以內，差別主要在電感。${inductors}`],
        plot: {
          xLabel: '輸出電壓 ÷ 直流電壓', yLabel: '漣波電流（A，峰對峰）', x: [0, 1], y: [0, v.ripple * 1.2],
          series: [{ label: '兩階', points: two, tone: 'alt' }, { label: '三階，同一顆電感', points: three, tone: 'main' }],
          hlines: [{ y: v.ripple, label: '允許值' }],
        },
      };
    },
  },

  'mlv-npc': {
    kicker: 'LAB · I 型三階的狀態',
    title: '哪兩顆在導通，哪兩顆在擋電壓',
    intro: '選一個狀態與電流方向，看電流實際經過哪兩顆元件、S1 到 S4 各擋多少電壓。第四個選項是從 P 狀態關斷時順序錯了：內管 S2 先關，外管 S1 還開著。元件耐壓設為 650 V（教學設定）。',
    knobs: [['vdc', '直流電壓', 400, 1200, 50, 800, 'V']],
    choices: [
      ['state', '狀態', [['P', 'P：S1、S2 開'], ['O', 'O：S2、S3 開'], ['N', 'N：S3、S4 開'], ['bad', '由 P 關斷，S2 先關']]],
      ['dir', '電流方向', [['out', '流向負載'], ['in', '流回橋臂']]],
    ],
    compute(v) {
      const r = npcLeg({ state: v.state, dir: v.dir, vdc: v.vdc });
      const volts = ['S1', 'S2', 'S3', 'S4'].map((k) => r.block[k]);
      const bars = volts.flatMap((y, k) => [[k, y], [k + 1, y]]);
      const path = r.path.join('、');
      const over = r.worst > RATED;
      let status;
      if (v.state === 'bad' && v.dir === 'out') {
        status = ['bad', `S2 先關、S1 還開著：電流被迫改走下半部的二極體，輸出掉到負端，S2 一顆擋整個 ${f(v.vdc, 0)} V。${over ? `超過 ${RATED} V 耐壓，元件會崩潰。` : `這次沒有超過 ${RATED} V，只是因為直流電壓低；順序仍然是錯的。`}`];
      } else if (v.state === 'bad') {
        status = ['idle', '電流流回橋臂時，本來就走 S2、S1 的反並聯二極體，S2 先關暫時看不出差別。但電流一反向，S2 就要擋整個直流電壓；順序錯了只是還沒出事。'];
      } else if (over) {
        status = ['bad', `關斷的元件各擋 ${f(v.vdc / 2, 0)} V，已經超過 ${RATED} V 耐壓。直流電壓這麼高時要換耐壓更高的元件。`];
      } else {
        const why = v.state === 'O' ? '走上面還是下面那條鉗位路徑，由電流方向決定。' : '這個狀態的電流直接進出直流正端或負端，和中點無關。';
        status = ['ok', `${v.state} 狀態：電流路徑：${path}（兩顆元件）；輸出對中點 ${signed(r.vout)} V，關斷的兩顆各擋 ${f(v.vdc / 2, 0)} V，離 ${RATED} V 還有 ${f(RATED - v.vdc / 2, 0)} V。${why}`];
      }
      return {
        readouts: [
          ['輸出對中點', `${signed(r.vout)} V`],
          ['閘極開著的開關', r.gates.join('、')],
          ['電流經過', path],
          ['單顆開關最高電壓', `${f(r.worst, 0)} V`],
        ],
        status,
        plot: {
          xLabel: '由左到右：S1、S2、S3、S4', yLabel: '承受的電壓（V）', x: [0, 4], y: [0, 1300],
          series: [{ label: '各開關承受的電壓', points: bars, tone: over ? 'warn' : 'main' }],
          markers: volts.map((y, k) => ({ x: k + 0.5, y, label: `S${k + 1} ${f(y, 0)} V`, tone: y > RATED ? 'warn' : 'calm' })),
          hlines: [{ y: RATED, label: `耐壓 ${RATED} V` }],
        },
      };
    },
  },

  'mlv-tnpc': {
    kicker: 'LAB · I 型對 T 型',
    title: '開關頻率拉高，誰的損耗先追上來',
    intro: '一相的損耗，簡化成：弦波電流、功率因數 1、導通時固定壓降（低壓元件 1.5 V、高壓元件 1.9 V）、每安培每次切換的能量 I 型 40 µJ、T 型 75 µJ。元件參數是虛構的，要看的是兩條線交叉的趨勢。',
    knobs: [
      ['ipk', '相電流峰值', 10, 100, 5, 50, 'A'],
      ['fsw', '開關頻率', 2, 50, 1, 16, 'kHz'],
      ['m', '調變比', 0.1, 1, 0.05, 0.9, ''],
    ],
    compute(v) {
      const at = (khz) => legLoss({ ipk: v.ipk, m: v.m, fsw: khz * 1000 });
      const r = at(v.fsw), fx = crossoverFreq({ m: v.m }) / 1000;
      const ks = Array.from({ length: 49 }, (_, k) => k + 2);
      const top = Math.max(at(50).totalI, at(50).totalT) * 1.1;
      const saved = r.condI - r.condT, extra = r.swT - r.swI, diff = r.totalI - r.totalT;
      return {
        readouts: [
          ['I 型合計', `${f(r.totalI, 1)} W`],
          ['T 型合計', `${f(r.totalT, 1)} W`],
          ['T 型省下的導通損耗', `${f(saved, 1)} W`],
          ['T 型多出的切換損耗', `${f(extra, 1)} W`],
          ['交叉頻率', `${f(fx, 1)} kHz`],
        ],
        status: Math.abs(diff) < 0.01 * r.totalI ? ['idle', `幾乎在交叉點上：T 型省下的導通損耗 ${f(saved, 1)} W，和它多出來的切換損耗 ${f(extra, 1)} W 差不多。這時該用成本、散熱與耐壓來決定。`]
          : diff > 0 ? ['ok', `T 型少 ${f(diff, 1)} W：開關頻率低於交叉頻率 ${f(fx, 1)} kHz，少走一顆元件省下的 ${f(saved, 1)} W 比高壓外管多出來的切換損耗 ${f(extra, 1)} W 大。`]
          : ['bad', `T 型反而多 ${f(-diff, 1)} W：開關頻率超過交叉頻率 ${f(fx, 1)} kHz，高壓外管多出來的切換損耗 ${f(extra, 1)} W 蓋過了省下的導通損耗 ${f(saved, 1)} W。`],
        plot: {
          xLabel: '開關頻率（kHz）', yLabel: '每相損耗（W）', x: [2, 50], y: [0, top],
          series: [{ label: 'I 型', points: ks.map((k) => [k, at(k).totalI]), tone: 'alt' }, { label: 'T 型', points: ks.map((k) => [k, at(k).totalT]), tone: 'main' }],
          markers: [{ x: v.fsw, y: r.totalI, tone: 'alt' }, { x: v.fsw, y: r.totalT, tone: 'main' }],
          vlines: [{ x: Math.min(50, Math.max(2, fx)), label: fx > 50 ? '交叉點在 50 kHz 以上' : fx < 2 ? '交叉點在 2 kHz 以下' : '交叉' }],
        },
      };
    },
  },

  'mlv-fc': {
    kicker: 'LAB · 飛跨電容',
    title: '一充一放：電容電壓在一個週期裡怎麼走',
    intro: `直流電壓 ${VDC} V，飛跨電容平均 ${VDC / 2} V，一個開關週期內負載電流視為固定。圖是兩個開關週期的電容電壓。把載波改成同相，看看平衡與三階是怎麼一起消失的。開關耐壓設為 ${RATED} V（教學設定）。`,
    knobs: [
      ['i', '負載電流', 5, 60, 5, 30, 'A'],
      ['d', '占空比', 0.05, 0.95, 0.05, 0.3, ''],
      ['c', '飛跨電容', 20, 300, 10, 100, 'µF'],
      ['fsw', '開關頻率', 5, 50, 5, 20, 'kHz'],
    ],
    choices: [['shift', '兩對開關的載波', [['on', '相差 180°'], ['off', '同相']]]],
    compute(v) {
      const d = Math.round(v.d * 100) / 100, ts = 1 / (v.fsw * 1000), c = v.c * 1e-6, half = VDC / 2;
      const shifted = v.shift === 'on';
      const w = fcWave({ i: v.i, d, ts, c, vcf: half, shifted, periods: 2 });
      const pp = shifted ? fcRipple({ i: v.i, d, ts, c }) : 0;
      const peak = half + pp / 2, span = Math.max(5, pp);
      const levels = !shifted ? `0 與 ${VDC} V` : d === 0.5 ? `固定 ${half} V` : d < 0.5 ? `0 與 ${half} V` : `${half} 與 ${VDC} V`;
      const each = Math.min(d, 1 - d) * ts * 1e6;
      return {
        readouts: [
          ['電容漣波（峰對峰）', `${f(pp, 1)} V`],
          ['輸出在哪兩階之間跳', levels],
          ['輸出漣波頻率', `${f(shifted ? 2 * v.fsw : v.fsw, 0)} kHz`],
          ['開關最高承受', `${f(peak, 1)} V`],
        ],
        status: !shifted ? ['bad', `兩對開關同時動作：電流從不經過電容，輸出直接在 0 與 ${VDC} V 之間跳，每一步是整個直流電壓，等於退回兩階。電容電壓也沒有人在管。`]
          : pp > 0.1 * half ? ['bad', `漣波 ${f(pp, 1)} V 超過電容電壓的 10%，開關最高要擋 ${f(peak, 1)} V。每次單獨導通 ${f(each, 1)} µs，${f(v.i, 0)} A 對 ${f(v.c, 0)} µF 充得太多；加大電容或提高開關頻率。`]
          : ['ok', `每個週期電容先充電 ${f(each, 1)} µs、半個週期後再放電 ${f(each, 1)} µs，一來一回抵銷。漣波 ${f(pp, 1)} V，開關最高擋 ${f(peak, 1)} V，離 ${RATED} V 還有餘裕。`],
        plot: {
          xLabel: '時間（µs）', yLabel: '飛跨電容電壓（V）', x: [0, 2 * ts * 1e6], y: [half - span, half + span],
          series: [{ label: '電容電壓', points: w.points.map(([t, y]) => [t * 1e6, y]), tone: shifted ? 'main' : 'warn' }],
          hlines: [{ y: half, label: `平均 ${half} V` }],
        },
      };
    },
  },

  'mlv-balance': {
    kicker: 'LAB · 中點電壓',
    title: '一點點平均電流，中點多久會跑掉',
    intro: `直流總電壓固定 ${VDC} V，基本波 50 Hz。平均中點電流造成單方向漂移，三倍頻成分造成 150 Hz 的脈動。單顆電容上限設為 ${CAP_LIMIT} V，平衡控制最多能抵銷 ${BALANCE_MAX} A 的平均值（都是教學設定）。`,
    knobs: [
      ['inp', '中點電流的平均值', 0, 5, 0.1, 2, 'A'],
      ['i3', '中點電流的三倍頻振幅', 0, 30, 1, 14, 'A'],
      ['c', '上下電容（各）', 500, 5000, 100, 2000, 'µF'],
      ['t', '觀察時間', 20, 200, 10, 100, 'ms'],
    ],
    choices: [['bal', '平衡控制', [['off', '關閉'], ['on', '開啟']]]],
    compute(v) {
      const c = v.c * 1e-6, tEnd = v.t / 1000, on = v.bal === 'on';
      const net = on ? Math.max(0, v.inp - BALANCE_MAX) : v.inp;
      const drift = Math.min(VDC / 2, npDrift({ inp: net, cUp: c, cDn: c, dt: tEnd }));   // 中點最多偏移半個直流電壓
      const amp = npRippleAmp({ i3: v.i3, f: 50, cUp: c, cDn: c });
      const ts = Array.from({ length: 401 }, (_, k) => tEnd * k / 400);
      const wave = ts.map((t) => npWave({ vdc: VDC, inp: net, i3: v.i3, f: 50, cUp: c, cDn: c, t }));
      const upMax = Math.max(...wave.map((p) => p.up)), downMin = Math.min(...wave.map((p) => p.down));
      const room = CAP_LIMIT - VDC / 2, rate = net / (2 * c);            // V、V/s
      const hitMs = amp >= room ? 0 : rate > 0 ? (room - amp) / rate * 1000 : -1;
      const hitText = hitMs === 0 ? '脈動本身就超過' : hitMs < 0 ? '不會到達' : hitMs > 60000 ? '超過 1 分鐘後' : `約 ${f(hitMs, 0)} ms 後`;
      let status;
      if (upMax >= CAP_LIMIT || amp >= room) {
        status = ['bad', net > 0 ? `上電容碰到 ${CAP_LIMIT} V 上限。${f(net, 1)} A 的平均中點電流沒有被抵銷，中點以每秒 ${f(rate, 0)} V 的速度往同一邊走，下電容同時掉到 ${f(downMin, 0)} V。`
          : `沒有漂移，但三倍頻脈動的振幅 ${f(amp, 1)} V 已經讓上電容超過 ${CAP_LIMIT} V。電容太小，或中點電流的三倍頻成分太大。`];
      } else if (net > 0) {
        status = ['bad', on ? `平均中點電流超過平衡控制能抵銷的 ${BALANCE_MAX} A，剩下 ${f(net, 1)} A 繼續推著中點漂移，只是變慢；${hitText}會到上限。`
          : `還沒碰到上限，但中點正以每秒 ${f(rate, 0)} V 的速度漂移，${hitText}上電容就到 ${CAP_LIMIT} V。這個圖解把平均中點電流當成固定值：沒有人修正，就當它不會自己停。`];
      } else {
        status = ['ok', on && v.inp > 0 ? `平衡控制把 ${f(v.inp, 1)} A 的平均中點電流抵銷掉了，中點不再漂移。剩下峰對峰 ${f(2 * amp, 1)} V 的三倍頻脈動，要靠電容吸收。`
          : `平均中點電流是零，中點不漂移；只剩峰對峰 ${f(2 * amp, 1)} V 的三倍頻脈動。電容越大，脈動越小。`];
      }
      return {
        readouts: [
          ['觀察時間內的平均漂移', `${f(drift, 1)} V`],
          ['三倍頻脈動（峰對峰）', `${f(2 * amp, 1)} V`],
          ['上電容最高', `${f(upMax, 1)} V`],
          ['下電容最低', `${f(downMin, 1)} V`],
          [`到達 ${CAP_LIMIT} V 上限`, hitText],
        ],
        status,
        plot: {
          xLabel: '時間（ms）', yLabel: '電容電壓（V）', x: [0, v.t], y: [300, 500],
          series: [{ label: '上電容', points: wave.map((p, k) => [ts[k] * 1000, p.up]), tone: 'alt' }, { label: '下電容', points: wave.map((p, k) => [ts[k] * 1000, p.down]), tone: 'calm' }],
          hlines: [{ y: CAP_LIMIT, label: `上限 ${CAP_LIMIT} V` }],
        },
      };
    },
  },

  'mlv-chb-mmc': {
    kicker: 'LAB · 串接 H 橋',
    title: '多串一個單元，階梯多兩階',
    intro: '每相把幾個全橋單元串起來。圖是一個基本波週期的相電壓：虛線是想要的弦波，實線是用最接近的階去逼近的階梯。等效頻率以單極性調變加相移載波計算。數字都是教學虛構。',
    knobs: [
      ['cells', '每相單元數', 1, 8, 1, 5, '個'],
      ['vcell', '每個單元的直流電壓', 300, 1500, 100, 900, 'V'],
      ['fsw', '每個開關的頻率', 0.5, 5, 0.5, 1, 'kHz'],
      ['m', '調變比', 0.2, 1, 0.05, 1, ''],
    ],
    compute(v) {
      const n = Math.round(v.cells), r = chb({ cells: n, vCell: v.vcell, fsw: v.fsw * 1000 });
      const top = nearestLevel({ m: v.m, n, theta: Math.PI / 2 }), used = 2 * top + 1;
      const kv = (level) => level * v.vcell / 1000;
      const degs = Array.from({ length: 721 }, (_, k) => k / 2);
      const stairs = degs.map((deg) => [deg, kv(nearestLevel({ m: v.m, n, theta: deg * Math.PI / 180 }))]);
      const sine = degs.map((deg) => [deg, kv(v.m * n * Math.sin(deg * Math.PI / 180))]);
      const peak = r.vPeak / 1000;
      return {
        readouts: [
          ['相電壓階數', `${r.phaseLevels} 階（這個調變比用到 ${used} 階）`],
          ['相電壓可達的峰值', `${f(peak, 2)} kV`],
          ['輸出等效頻率', `${f(r.fEff / 1000, 1)} kHz`],
          ['三相的開關數', `${r.switches} 顆`],
          ['三相的隔離直流源', `${r.sources} 個`],
        ],
        status: n === 1 ? ['idle', '只有一個單元，就是普通的單相全橋：三階，等效頻率是開關頻率的 2 倍。再串一個單元，階數多兩階，等效頻率再加一份。']
          : used < r.phaseLevels ? ['idle', `調變比 ${f(v.m)} 時弦波峰值只到 ${f(v.m * n, 1)} 個單元電壓，用最接近的階去逼近時只用到 ${used} 階，階梯比滿載時粗。輸出電壓低的時候，多階的好處會打折。`]
          : ['ok', `每相 ${n} 個單元，相電壓 ${r.phaseLevels} 階全部用上；每個開關只切 ${f(v.fsw, 1)} kHz，輸出看到的卻是 ${f(r.fEff / 1000, 1)} kHz。代價是 ${r.sources} 個互相隔離的直流源。`],
        plot: {
          xLabel: '基本波角度（度）', yLabel: '相電壓（kV）', x: [0, 360], y: [-peak * 1.15, peak * 1.15],
          series: [{ label: '想要的弦波', points: sine, tone: 'mute', dashed: true }, { label: '階梯輸出', points: stairs, tone: 'main' }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩個圖解。
export const FEATURED = ['mlv-why', 'mlv-balance'];

// 下冊 CH06 軟切換與諧振轉換器：參數式互動圖解。畫面由 digital/shared/param-lab.js 產生。
// 文字都是純文字；compute() 是純函式；所有數字由 ./model.js 計算，是教學用的理想化模型。
import {
  cossEnergy, cossLoss, zvsLeg, psfbDutyLoss, pcmRatio, pcmSeries, tank, seriesImpedance,
  llcGain, llcReactance, llcBoundary, llcSlope, llcDesign, llcFreqForGain, zvsDeadTime,
  zcsBuck, zcsWave, zcsFreq,
} from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
const cap = (n, hi) => Math.min(hi, n);

export const LABS = {
  'res-soft': {
    kicker: 'LAB · Coss 損耗',
    title: '同一顆開關，電壓與頻率各加倍，哪一個比較傷',
    intro: '一顆 MOSFET 每次開通都要處理 Coss 裡的能量。拖動母線電壓、開關頻率與電容，再選開通瞬間的漏源電壓，看這一項損耗怎麼變。電容取能量等效值，並當成不隨電壓改變的定值；數字是教學用的。',
    knobs: [
      ['v', '母線電壓', 50, 800, 10, 400, 'V'],
      ['fsw', '開關頻率', 20, 1000, 10, 100, 'kHz'],
      ['coss', '能量等效輸出電容', 20, 500, 10, 100, 'pF'],
    ],
    choices: [['von', '開通瞬間的漏源電壓', [['full', '母線電壓（硬切換）'], ['half', '一半（谷底）'], ['zero', '零（ZVS）']]]],
    compute(v) {
      const c = v.coss * 1e-12, ratio = { full: 1, half: 0.5, zero: 0 }[v.von];
      const von = v.v * ratio;
      const e = cossEnergy(c, von), p = cossLoss({ coss: c, v: von, fsw: v.fsw * 1e3 });
      const hard = cossLoss({ coss: c, v: v.v, fsw: v.fsw * 1e3 });
      const fs = range(20, 1000, 49);
      const top = Math.max(cossLoss({ coss: c, v: v.v, fsw: 1e6 }) * 1.05, 0.01);
      return {
        readouts: [
          ['每次開通燒掉的能量', `${f(e * 1e6, 2)} µJ`],
          ['這顆開關的 Coss 損耗', `${f(p, 2)} W`],
          ['同條件硬切換的損耗', `${f(hard, 2)} W`],
          ['省下的比例', `${f((1 - ratio * ratio) * 100, 0)}%`],
        ],
        status: v.von === 'zero' ? ['ok', '開通前電壓已經是零：Coss 的能量被電感電流搬回電路，沒有在通道裡變成熱。這一項和頻率不再有關係。']
          : p > 2 ? ['bad', `光是 Coss 就燒掉 ${f(p, 1)} W，而且和負載電流無關，輕載時效率會很難看。損耗和電壓的平方成正比、和頻率成正比。`]
          : v.von === 'half' ? ['ok', '在一半電壓開通，能量只剩四分之一。電壓的影響是平方，所以谷底切換雖然不是零電壓，也省了大半。']
          : ['idle', `硬切換：每次開通把 ${f(e * 1e6, 2)} µJ 燒在通道裡。電壓加倍損耗變 4 倍，頻率加倍損耗變 2 倍。`],
        plot: {
          xLabel: '開關頻率（kHz）', yLabel: 'Coss 損耗（W）', x: [20, 1000], y: [0, top],
          series: [
            { label: '硬切換', points: fs.map((k) => [k, cossLoss({ coss: c, v: v.v, fsw: k * 1e3 })]), tone: 'warn' },
            { label: '所選的開通電壓', points: fs.map((k) => [k, cossLoss({ coss: c, v: von, fsw: k * 1e3 })]), tone: 'main' },
          ],
          markers: [{ x: v.fsw, y: p, tone: 'main' }],
        },
      };
    },
  },

  'res-psfb': {
    kicker: 'LAB · 落後臂 ZVS',
    title: '漏感裡的能量，夠不夠把中點推過去',
    intro: '相移全橋的落後臂只能用 Lr 的能量替兩顆 Coss 換相。拖動換相時的一次側電流與 Lr，看能量夠不夠；同時注意 Lr 加大後 duty 損失也變大。開關頻率固定 100 kHz，duty 損失以這個電流的兩倍估算。',
    knobs: [
      ['i', '換相時的一次側電流', 0.2, 12, 0.1, 4, 'A'],
      ['lr', '諧振電感 Lr（含漏感）', 5, 60, 1, 20, 'µH'],
      ['ceq', '每顆開關的電荷等效電容', 50, 500, 10, 200, 'pF'],
      ['vin', '輸入電壓', 300, 450, 10, 400, 'V'],
    ],
    compute(v) {
      const lr = v.lr * 1e-6, ceq = v.ceq * 1e-12;
      const s = zvsLeg({ lr, i: v.i, ceq, vin: v.vin });
      const loss = psfbDutyLoss({ lr, i1: v.i, i2: v.i, fsw: 100e3, vin: v.vin });
      const is = range(0, 12, 48);
      const top = Math.max(0.5 * lr * 144, s.need) * 1.1e6;
      return {
        readouts: [
          ['Lr 存的能量', `${f(s.stored * 1e6, 1)} µJ`],
          ['換相需要的能量', `${f(s.need * 1e6, 1)} µJ`],
          ['ZVS 的臨界電流', `${f(s.iCrit, 2)} A`],
          ['這個電流下的 duty 損失', `${f(loss * 100, 1)}%`],
          ['臨界時的換相時間', `${f(s.quarter * 1e9, 0)} ns`],
        ],
        status: !s.ok ? ['bad', `能量只有需要的 ${f(s.stored / s.need * 100, 0)}%：中點走不到對面的母線，落後臂在還有電壓時開通。電流要超過 ${f(s.iCrit, 2)} A 才有 ZVS。`]
          : loss > 0.2 ? ['bad', `ZVS 成立，但 duty 損失已經到 ${f(loss * 100, 0)}%：Lr 太大，電流換向花掉太多時間，可用的 duty 被吃掉。`]
          : ['ok', `能量是需要的 ${f(s.stored / s.need, 1)} 倍，落後臂可以零電壓開通。能量和電流的平方成正比，所以電流減半就只剩四分之一。`],
        plot: {
          xLabel: '換相時的一次側電流（A）', yLabel: '能量（µJ）', x: [0, 12], y: [0, top],
          series: [{ label: 'Lr 存的能量', points: is.map((a) => [a, 0.5 * lr * a * a * 1e6]), tone: 'main' }],
          hlines: [{ y: s.need * 1e6, label: '換相需要的能量' }],
          vlines: [{ x: Math.min(12, s.iCrit), label: '臨界電流' }],
          markers: [{ x: v.i, y: s.stored * 1e6, tone: s.ok ? 'main' : 'warn' }],
        },
      };
    },
  },

  'res-pcm': {
    kicker: 'LAB · 斜率補償',
    title: '一個小擾動，幾個週期後變大還是變小',
    intro: '峰值電流模式的電流在週期開始時多了 100%（相對值）的擾動。拖動 duty 與補償斜率，看它在接下來 10 個週期怎麼走。補償斜率以電流下降斜率 m2 的倍數表示。',
    knobs: [
      ['d', 'duty', 0.1, 0.9, 0.01, 0.6, ''],
      ['k', '補償斜率 ÷ 下降斜率', 0, 1.5, 0.05, 0, '倍'],
    ],
    compute(v) {
      const m2 = 1, m1 = m2 * (1 - v.d) / v.d, ma = v.k * m2;
      const a = pcmRatio({ m1, m2, ma }), a0 = pcmRatio({ m1, m2, ma: 0 });
      const mag = Math.abs(a);
      const series = pcmSeries({ m1, m2, ma, d0: 100, cycles: 10 });
      const cycles = mag >= 1 ? '不會衰減' : mag < 1e-6 ? '1 個週期' : `${Math.max(1, Math.ceil(Math.log(0.1) / Math.log(mag)))} 個週期`;
      const after3 = Math.abs(series[3]);
      return {
        readouts: [
          ['擾動每個週期的倍率', f(a, 2)],
          ['不補償時的倍率', f(a0, 2)],
          ['3 個週期後剩下', after3 > 9999 ? '超過 9999%' : `${f(after3, 1)}%`],
          ['衰減到 10% 以下需要', cycles],
        ],
        status: mag >= 1 ? ['bad', `倍率的大小是 ${f(mag, 2)}，擾動一高一低交替而且不會消失，這就是次諧波振盪。補償斜率至少要到下降斜率的一半。`]
          : mag < 1e-6 ? ['ok', '補償斜率等於下降斜率：擾動在下一個週期就歸零，是收斂最快的設定。']
          : a > 0 ? ['idle', `過補償：倍率是正的 ${f(a, 2)}，擾動不再正負交替，會收斂；但斜坡越大，電流訊號的份量越小，行為越接近電壓模式。`]
          : v.k < 0.5 ? ['ok', `這個 duty 下會收斂（倍率 ${f(a, 2)}），但補償不到下降斜率的一半，duty 再大一點就可能發散。`]
          : ['ok', `倍率 ${f(a, 2)}：擾動正負交替、逐週期縮小。補償斜率不小於下降斜率的一半，任何 duty 都穩定。`],
        plot: {
          xLabel: '週期', yLabel: '擾動（起始值的 %）', x: [0, 10], y: [-200, 200],
          series: [{ label: '週期開始時的電流擾動', points: series.map((y, k) => [k, Math.max(-1e6, Math.min(1e6, y))]), tone: mag >= 1 ? 'warn' : 'main' }],
          markers: [{ x: 3, y: Math.max(-200, Math.min(200, series[3])), tone: 'alt' }],
        },
      };
    },
  },

  'res-tank': {
    kicker: 'LAB · 諧振槽',
    title: '改 Lr 與 Cr：頻率和特性阻抗各看哪一個',
    intro: '串聯的 Lr、Cr 與一顆負載電阻。拖動元件值，看諧振頻率、特性阻抗與 Q；再加上激磁電感 Lm，看 LLC 的第二個諧振頻率落在哪裡。圖的橫軸是頻率除以 fr。',
    knobs: [
      ['lr', '諧振電感 Lr', 10, 200, 5, 100, 'µH'],
      ['cr', '諧振電容 Cr', 5, 100, 1, 25, 'nF'],
      ['lm', '激磁電感 Lm', 100, 1000, 20, 500, 'µH'],
      ['r', '串聯的負載電阻', 5, 200, 5, 160, 'Ω'],
    ],
    compute(v) {
      const lr = v.lr * 1e-6, cr = v.cr * 1e-9, lm = v.lm * 1e-6;
      const t = tank({ lr, cr, lm }), q = t.z0 / v.r;
      const xs = range(0.3, 3, 90);
      const top = Math.max(3 * t.z0, 1.5 * v.r);
      return {
        readouts: [
          ['諧振頻率 fr', `${f(t.fr / 1e3, 1)} kHz`],
          ['特性阻抗 Z0', `${f(t.z0, 1)} Ω`],
          ['品質因數 Q = Z0 ÷ R', f(q, 2)],
          ['含 Lm 的諧振頻率 fp', `${f(t.fp / 1e3, 1)} kHz`],
        ],
        status: q >= 1 ? ['ok', `Q = ${f(q, 2)}：槽路阻抗在 fr 兩側升得很快，頻率偏離一點，電流就少很多。諧振時電容上的交流電壓是負載電壓的 ${f(q, 1)} 倍。`]
          : q >= 0.3 ? ['ok', `Q = ${f(q, 2)}：在 fr 阻抗最低，只剩負載電阻 ${f(v.r, 0)} Ω。fr 看 Lr 與 Cr 的乘積，Z0 看兩者的比值。`]
          : ['idle', `Q 只有 ${f(q, 2)}：負載電阻比特性阻抗大很多，阻抗幾乎都是電阻，改頻率影響不大。這就是串聯諧振輕載難穩壓的原因。`],
        plot: {
          xLabel: '頻率 ÷ fr', yLabel: '串聯阻抗大小（Ω）', x: [0.3, 3], y: [0, top],
          series: [{ label: 'Lr、Cr 與 R 串聯', points: xs.map((x) => [x, seriesImpedance({ lr, cr, r: v.r, f: x * t.fr })]), tone: 'main' }],
          vlines: [{ x: 1, label: 'fr' }, { x: Math.max(0.3, t.fp / t.fr), label: 'fp' }],
          markers: [{ x: 1, y: v.r, tone: 'alt' }],
        },
      };
    },
  },

  'res-llc-gain': {
    kicker: 'LAB · LLC 增益曲線',
    title: '沿著曲線走：升壓、降壓，和不能進去的那一邊',
    intro: '基波近似的 LLC 增益。拖動電感比 Ln 與品質因數 Qe 改變曲線的形狀，再拖動正規化頻率 fn 移動操作點。虛線是負載只剩四分之一時的曲線。',
    knobs: [
      ['ln', '電感比 Ln = Lm ÷ Lr', 2, 10, 0.5, 5, ''],
      ['qe', '品質因數 Qe', 0.1, 1.5, 0.05, 0.4, ''],
      ['fn', '正規化頻率 fn = fs ÷ fr', 0.3, 2, 0.01, 1, ''],
    ],
    compute(v) {
      const m = llcGain(v), b = llcBoundary(v), x = llcReactance(v);
      const xs = range(0.3, 2, 170);
      return {
        readouts: [
          ['操作點的增益 M', f(m, 3)],
          ['分界頻率 fn', f(b.fn, 2)],
          ['電感性區的最大增益', f(b.gain, 2)],
          ['無載高頻端的增益', f(v.ln / (v.ln + 1), 2)],
        ],
        status: x < 0 ? ['bad', `電容性區：fn 低於分界 ${f(b.fn, 2)}，槽路電流超前。開關開通時對臂的本體二極體還在導通，會硬恢復；再往低頻越過峰值，頻率越低增益越低，迴路變成正回授。`]
          : Math.abs(v.fn - 1) < 0.005 ? ['ok', '在諧振點：Lr 與 Cr 互相抵消，增益是 1，而且和負載無關。所有 Qe 的曲線都通過這一點。']
          : v.fn < 1 ? ['ok', `升壓區（M = ${f(m, 2)}）：槽路呈電感性，一次側 ZVS；整流電流在半週結束前回零，二次側 ZCS。`]
          : ['ok', `降壓區（M = ${f(m, 2)}）：一次側仍然 ZVS，但整流管是在電流還沒到零時被強迫換流。輕載時這一段很平。`],
        plot: {
          xLabel: '正規化頻率 fn', yLabel: '增益 M', x: [0.3, 2], y: [0, 3],
          series: [
            { label: '目前的 Qe', points: xs.map((k) => [k, cap(llcGain({ ...v, fn: k }), 10)]), tone: 'main' },
            { label: '四分之一負載', points: xs.map((k) => [k, cap(llcGain({ ln: v.ln, qe: v.qe / 4, fn: k }), 10)]), tone: 'alt', dashed: true },
          ],
          vlines: [{ x: 1, label: 'fn = 1' }, { x: Math.max(0.3, b.fn), label: '分界' }],
          markers: [{ x: v.fn, y: cap(m, 3), tone: x < 0 ? 'warn' : 'main' }],
        },
      };
    },
  },

  'res-llc-design': {
    kicker: 'LAB · LLC 設計計算',
    title: '選 Ln 與 Qe：增益夠不夠，激磁電流大不大',
    intro: '半橋 LLC：額定輸入 400 V、最高 420 V，輸出 25 V，fr 取 100 kHz，每顆開關的電荷等效 Coss 取 100 pF。拖動負載電流、Ln、Qe 與最低輸入電壓，看算出來的元件與增益餘裕。',
    knobs: [
      ['io', '滿載輸出電流', 2, 12, 0.5, 8, 'A'],
      ['ln', '電感比 Ln', 3, 8, 0.5, 5, ''],
      ['qe', '滿載的 Qe', 0.2, 0.8, 0.02, 0.4, ''],
      ['vmin', '最低輸入電壓', 300, 390, 5, 340, 'V'],
    ],
    compute(v) {
      const d = llcDesign({ vinNom: 400, vinMin: v.vmin, vinMax: 420, vo: 25, io: v.io, ln: v.ln, qe: v.qe, fr: 100e3 });
      const avail = d.boundary.gain, margin = avail / d.mMax;
      const fmin = llcFreqForGain({ ln: v.ln, qe: v.qe, gain: d.mMax });
      const dead = zvsDeadTime({ coss: 100e-12, vin: 400, imPk: d.imPk });
      const xs = range(0.3, 2, 170);
      return {
        readouts: [
          ['匝比 n 與等效負載 Rac', `${f(d.n, 0)}，${f(d.rac, 0)} Ω`],
          ['Cr、Lr、Lm', `${f(d.cr * 1e9, 1)} nF、${f(d.lr * 1e6, 0)} µH、${f(d.lm * 1e6, 0)} µH`],
          ['最低輸入需要的增益', f(d.mMax, 2)],
          ['電感性區的最大增益', f(avail, 2)],
          ['激磁電流峰值與最短死區', `${f(d.imPk, 2)} A、${f(dead * 1e9, 0)} ns`],
        ],
        status: margin < 1 ? ['bad', `增益不夠：需要 ${f(d.mMax, 2)}，電感性區最多只有 ${f(avail, 2)}。最低輸入時會穩不住，或被推進電容性區。把 Ln 或 Qe 選小。`]
          : margin < 1.1 ? ['bad', `增益餘裕只有 ${f((margin - 1) * 100, 0)}%，不到一成。基波近似有誤差、元件有公差，實際很可能不夠。`]
          : dead > 300e-9 ? ['bad', `增益夠，但激磁電流只有 ${f(d.imPk, 2)} A，死區要 ${f(dead * 1e9, 0)} ns 以上才換相得完；Lm 太大了。`]
          : ['ok', `增益餘裕 ${f((margin - 1) * 100, 0)}%，最低輸入時操作在 fn ≈ ${f(fmin ?? d.boundary.fn, 2)}。激磁電流 ${f(d.imPk, 2)} A 負責 ZVS，也一直流過開關與繞組。`],
        plot: {
          xLabel: '正規化頻率 fn', yLabel: '增益 M', x: [0.3, 2], y: [0.5, 2],
          series: [{ label: '滿載的增益曲線', points: xs.map((k) => [k, cap(llcGain({ ln: v.ln, qe: v.qe, fn: k }), 10)]), tone: 'main' }],
          hlines: [{ y: d.mMax, label: '最低輸入需要的增益' }],
          vlines: [{ x: Math.max(0.3, d.boundary.fn), label: '分界' }],
          markers: [{ x: fmin ?? d.boundary.fn, y: Math.min(2, fmin ? d.mMax : avail), tone: margin < 1.1 ? 'warn' : 'main' }],
        },
      };
    },
  },

  'res-llc-control': {
    kicker: 'LAB · 變頻控制',
    title: '同樣移動 1 kHz，輸出變多少',
    intro: '半橋 LLC：Vin = 400 V、n = 8、fr = 100 kHz，增益 1 時輸出 25 V。拖動操作頻率與負載（Qe），看輸出電壓，以及頻率每升高 1 kHz 輸出掉多少。虛線是輕載（Qe = 0.05）。',
    knobs: [
      ['fn', '正規化頻率 fn', 0.5, 1.8, 0.01, 1, ''],
      ['qe', '品質因數 Qe（負載）', 0.05, 1, 0.05, 0.4, ''],
      ['ln', '電感比 Ln', 3, 8, 0.5, 5, ''],
    ],
    compute(v) {
      const base = 25, perKhz = (p) => llcSlope(p) * 0.01 * base * 1000; // mV per kHz
      const m = llcGain(v), s = llcSlope(v), mv = perKhz(v);
      const atRes = -2 / v.ln;
      const cap0 = llcReactance(v) < 0;
      const xs = range(0.5, 1.8, 130);
      const clamp = (y) => Math.max(-5000, Math.min(5000, y));
      return {
        readouts: [
          ['輸出電壓', `${f(m * base, 2)} V`],
          ['增益的斜率 dM/dfn', f(s, 2)],
          ['頻率升 1 kHz 的輸出變化', `${f(mv, 0)} mV`],
          ['是諧振點斜率的幾倍', f(s / atRes, 2)],
        ],
        status: cap0 ? ['bad', '這一點在電容性區：槽路電流超前，失去 ZVS，本體二極體會硬恢復。再往低頻越過增益的峰，頻率降低輸出反而下降，穩壓迴路變成正回授。最低頻率要鉗在分界之上。']
          : s / atRes > 2 ? ['bad', `這裡的曲線很陡：1 kHz 就讓輸出變 ${f(Math.abs(mv), 0)} mV，是諧振點的 ${f(s / atRes, 1)} 倍。補償器要用這種最陡的點來確保穩定。`]
          : s / atRes < 0.5 ? ['idle', `這裡的曲線很平：1 kHz 只讓輸出變 ${f(Math.abs(mv), 0)} mV。頻率要動很多才調得動，輕載時常常拉到上限還降不下來，只好改用間歇模式。`]
          : ['ok', `斜率接近諧振點的值 −2 ÷ Ln = ${f(atRes, 2)}。在 fn = 1，這個斜率和負載無關。`],
        plot: {
          xLabel: '正規化頻率 fn', yLabel: '頻率升 1 kHz 的輸出變化（mV）', x: [0.5, 1.8], y: [-600, 200],
          series: [
            { label: '目前的負載', points: xs.map((k) => [k, clamp(perKhz({ ...v, fn: k }))]), tone: 'main' },
            { label: '輕載', points: xs.map((k) => [k, clamp(perKhz({ ln: v.ln, qe: 0.05, fn: k }))]), tone: 'alt', dashed: true },
          ],
          vlines: [{ x: 1, label: 'fn = 1' }],
          markers: [{ x: v.fn, y: Math.max(-600, Math.min(200, mv)), tone: cap0 ? 'warn' : 'main' }],
        },
      };
    },
  },

  'res-qrc': {
    kicker: 'LAB · ZCS 準諧振 Buck',
    title: '負載加重，電流還回得到零嗎',
    intro: '開關串 Lr、飛輪二極體並 Cr 的半波式 ZCS Buck。圖是開關導通後的電流：先線性升到負載電流，再疊上一個幅度 Vin ÷ Z0 的弦波。拖動負載電流與元件值，看它能不能降回零。',
    knobs: [
      ['vin', '輸入電壓', 12, 48, 1, 24, 'V'],
      ['io', '負載電流', 0.5, 10, 0.1, 4, 'A'],
      ['lr', '諧振電感 Lr', 0.5, 5, 0.1, 1.6, 'µH'],
      ['cr', '諧振電容 Cr', 20, 300, 10, 100, 'nF'],
    ],
    compute(v) {
      const p = { vin: v.vin, io: v.io, lr: v.lr * 1e-6, cr: v.cr * 1e-9 };
      const s = zcsBuck(p), wave = zcsWave(p).map(([t, i]) => [t * 1e6, i]);
      const fs = zcsFreq({ ...p, vo: v.vin / 2 });
      const end = wave[wave.length - 1][0];
      return {
        readouts: [
          ['特性阻抗 Z0', `${f(s.z0, 2)} Ω`],
          ['能零電流關斷的最大負載', `${f(s.iMax, 2)} A`],
          ['開關電流峰值', `${f(s.iPeak, 1)} A`],
          ['開通到電流回零', s.ok ? `${f(s.tZero * 1e6, 2)} µs` : '回不到零'],
          ['輸出為 Vin 一半時的頻率', s.ok ? `${f(fs / 1e3, 0)} kHz` : '不適用'],
        ],
        status: !s.ok ? ['bad', `負載 ${f(v.io, 1)} A 超過 Vin ÷ Z0 = ${f(s.iMax, 2)} A：弦波的幅度不夠，電流最低只到 ${f(s.iMin, 1)} A，關斷時還有電流。把 Z0 降低（Lr 小一點或 Cr 大一點）。`]
          : s.iPeak > 3 * v.io ? ['idle', `零電流關斷成立，但峰值 ${f(s.iPeak, 1)} A 是負載電流的 ${f(s.iPeak / v.io, 1)} 倍。負載越輕，多出來的諧振電流越不划算。`]
          : ['ok', `零電流關斷成立：峰值是 ${f(v.io, 1)} + ${f(s.iMax, 1)} = ${f(s.iPeak, 1)} A。導通時間由 Lr 與 Cr 決定，穩壓只能靠改變頻率。`],
        plot: {
          xLabel: '開通後的時間（µs）', yLabel: '開關電流（A）', x: [0, end], y: [0, s.iPeak * 1.1],
          series: [{ label: '開關電流', points: wave, tone: s.ok ? 'main' : 'warn' }],
          hlines: [{ y: v.io, label: '負載電流' }],
          markers: [{ x: s.tZero * 1e6, y: Math.max(0, s.iMin), tone: s.ok ? 'main' : 'warn' }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩個圖解。
export const FEATURED = ['res-llc-gain', 'res-pcm'];

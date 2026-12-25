// 下冊 CH06 軟切換與諧振轉換器：練習題。數字是為了說明而設計的。
// lower/tests/res.test.mjs 以手算值獨立核對每一題計算題。
import {
  cossEnergy, cossLoss, zvsLeg, psfbDutyLoss, pcmRatio, tank, racOf, llcGain,
  zvsDeadTime, chargeDeltaV, zcsBuck, valley,
} from './model.js';

export const exercises = {
  'res-soft': [
    {
      id: 'res-soft-loss', type: 'number', unit: 'W',
      answer: cossLoss({ coss: 150e-12, v: 400, fsw: 200e3 }), tolerance: 0.05,
      prompt: '一顆 MOSFET 的能量等效輸出電容是 <b>150 pF</b>，母線 <b>400 V</b>，開關頻率 <b>200 kHz</b>，每次都是硬開通。Coss 造成的損耗是幾瓦？',
      hint: '先算每次開通的能量 (1/2) × C × V²，再乘上每秒開通的次數。',
      explanation: '0.5 × 150 pF × 400² = 12 µJ；12 µJ × 200 kHz = 2.4 W。',
    },
    {
      id: 'res-soft-energy', type: 'number', unit: 'µJ',
      answer: cossEnergy(80e-12, 600) * 1e6, tolerance: 0.2,
      prompt: '另一顆開關的能量等效輸出電容是 <b>80 pF</b>，在 <b>600 V</b> 下硬開通。每次開通燒掉多少微焦耳？',
      hint: '能量和電壓的平方成正比。',
      explanation: '0.5 × 80 pF × 600² = 0.5 × 80 × 10⁻¹² × 360000 = 14.4 µJ。',
    },
    {
      id: 'res-soft-which', type: 'choice',
      prompt: 'IGBT 的諧振式電路常選零電流切換（ZCS），主要是為了處理哪一筆損耗？',
      options: [
        { text: '開通時輸出電容放電的損耗', correct: false },
        { text: '關斷後拖尾電流與電壓重疊的損耗', correct: true },
        { text: '導通期間飽和壓降造成的損耗', correct: false },
      ],
      explanation: 'IGBT 關斷後，內部的載子要一段時間才消失，電流拖著尾巴，這時電壓已經升高。先讓電流歸零再關斷，拖尾就沒有電流可流。',
    },
  ],
  'res-psfb': [
    {
      id: 'res-psfb-icrit', type: 'number', unit: 'A',
      answer: zvsLeg({ lr: 10e-6, i: 1, ceq: 250e-12, vin: 400 }).iCrit, tolerance: 0.05,
      prompt: '相移全橋的 Vin = <b>400 V</b>，Lr = <b>10 µH</b>，每顆開關的電荷等效輸出電容是 <b>250 pF</b>（忽略變壓器雜散電容）。落後臂要 ZVS，換相時的一次側電流至少要幾安培？',
      hint: '需要的能量是 Ceq × Vin²，讓它等於 (1/2) × Lr × I²。',
      explanation: '需要 250 pF × 400² = 40 µJ。I = √(2 × 40 µJ ÷ 10 µH) = √8 ≈ 2.83 A。',
    },
    {
      id: 'res-psfb-dloss', type: 'number', unit: '%',
      answer: psfbDutyLoss({ lr: 15e-6, i1: 9, i2: 11, fsw: 100e3, vin: 400 }) * 100, tolerance: 0.3,
      prompt: 'Lr = <b>15 µH</b>、Vin = <b>400 V</b>、fsw = <b>100 kHz</b>。電流換向開始與結束時，一次側電流的大小分別是 <b>11 A</b> 與 <b>9 A</b>。duty 損失是百分之幾（以半個週期為 100%）？',
      hint: 'ΔD = 2 × Lr × (I1 + I2) × fsw ÷ Vin。',
      explanation: '2 × 15 µH × 20 A × 100 kHz ÷ 400 V = 0.15，也就是 15%。',
    },
    {
      id: 'res-psfb-leg', type: 'choice',
      prompt: '負載逐漸減輕時，相移全橋的哪一個橋臂先失去 ZVS？原因是什麼？',
      options: [
        { text: '超前臂，因為它換相時二次側被整流管短路', correct: false },
        { text: '落後臂，因為它換相時只有 Lr 的能量可用', correct: true },
        { text: '兩臂同時，因為流過兩臂的一次側電流相同', correct: false },
      ],
      explanation: '超前臂換相時，輸出電感還透過變壓器接在一次側，能量很大。落後臂換相時二次側兩顆整流管同時導通，只剩 Lr 的能量，電流一小就不夠。',
    },
  ],
  'res-pcm': [
    {
      id: 'res-pcm-ratio', type: 'number', unit: '',
      answer: pcmRatio({ m1: 0.5, m2: 1.5, ma: 0.75 }), tolerance: 0.01,
      prompt: '電感電流的上升斜率是 <b>0.5 A/µs</b>，下降斜率是 <b>1.5 A/µs</b>，補償斜率是 <b>0.75 A/µs</b>。電流擾動每過一個週期變成幾倍（含正負號）？',
      hint: 'a = −(m2 − ma) ÷ (m1 + ma)。',
      explanation: '−(1.5 − 0.75) ÷ (0.5 + 0.75) = −0.75 ÷ 1.25 = −0.6。正負交替，逐週期縮小。',
    },
    {
      id: 'res-pcm-min', type: 'number', unit: 'A/µs',
      answer: (15 / 6e-6) / 2 / 1e6, tolerance: 0.02,
      prompt: '一台 Buck 的輸出是 <b>15 V</b>，電感 <b>6 µH</b>。要讓峰值電流模式在任何 duty 都穩定，補償斜率至少要多少 A/µs？',
      hint: '先算下降斜率 m2 = Vo ÷ L，再取一半。',
      explanation: 'm2 = 15 V ÷ 6 µH = 2.5 A/µs；一半是 1.25 A/µs。',
    },
    {
      id: 'res-pcm-flux', type: 'choice',
      prompt: '全橋使用峰值電流模式時，為什麼變壓器比較不容易偏磁？',
      options: [
        { text: '補償斜坡會把激磁電流的直流成分濾掉', correct: false },
        { text: '兩個半週都被關在同一個電流峰值，伏秒自動拉平', correct: true },
        { text: '電流迴路的頻寬很高，可以直接控制磁通', correct: false },
      ],
      explanation: '一次側電流包含激磁電流。磁通偏向哪一邊，那半週就比較早碰到命令值、比較早關斷，伏秒縮短，偏差被拉回來。',
    },
  ],
  'res-tank': [
    {
      id: 'res-tank-fr', type: 'number', unit: 'kHz',
      answer: tank({ lr: 40e-6, cr: 40e-9 }).fr / 1e3, tolerance: 0.5,
      prompt: 'Lr = <b>40 µH</b>、Cr = <b>40 nF</b>。諧振頻率是幾 kHz？',
      hint: '先算 √(Lr × Cr)，單位是秒；再取 1 ÷ (2π × 這個值)。',
      explanation: '√(40 µH × 40 nF) = √(1.6 × 10⁻¹²) ≈ 1.265 µs；1 ÷ (2π × 1.265 µs) ≈ 125.8 kHz。',
    },
    {
      id: 'res-tank-z0', type: 'number', unit: 'Ω',
      answer: tank({ lr: 40e-6, cr: 40e-9 }).z0, tolerance: 0.2,
      prompt: '同一組 Lr = <b>40 µH</b>、Cr = <b>40 nF</b>，特性阻抗是幾歐姆？',
      hint: 'Z0 = √(Lr ÷ Cr)。',
      explanation: '40 µH ÷ 40 nF = 1000；開根號約 31.6 Ω。',
    },
    {
      id: 'res-tank-fp', type: 'number', unit: 'kHz',
      answer: tank({ lr: 40e-6, cr: 40e-9, lm: 200e-6 }).fp / 1e3, tolerance: 0.3,
      prompt: '承上題，變壓器的激磁電感 Lm = <b>200 µH</b>。LLC 的第二個諧振頻率 fp 是幾 kHz？',
      hint: '總電感變成 Lr + Lm，是 Lr 的 6 倍；頻率除以 √6。',
      explanation: '125.8 kHz ÷ √6 ≈ 51.4 kHz。',
    },
    {
      id: 'res-tank-src', type: 'choice',
      prompt: '串聯諧振轉換器（SRC）在輕載時為什麼難穩壓？',
      options: [
        { text: '負載電阻遠大於槽路阻抗，改變頻率幾乎不影響分壓', correct: true },
        { text: '輕載時諧振頻率大幅升高，超出控制器的頻率範圍', correct: false },
        { text: '輕載時槽路電流太大，開關被迫進入硬切換的狀態', correct: false },
      ],
      explanation: 'SRC 是槽路阻抗與負載串聯的分壓。輕載時負載電阻很大，槽路阻抗怎麼變，負載分到的電壓都接近輸入，所以頻率拉很高也降不了多少。',
    },
  ],
  'res-llc-gain': [
    {
      id: 'res-llc-gain-rac', type: 'number', unit: 'Ω',
      answer: racOf({ n: 6, ro: 4 }), tolerance: 0.5,
      prompt: 'LLC 的匝比 n = <b>6</b>，負載電阻 Ro = <b>4 Ω</b>。基波近似的等效交流負載 Rac 是幾歐姆？',
      hint: 'Rac = 8 × n² × Ro ÷ π²。',
      explanation: '8 × 36 × 4 = 1152；1152 ÷ 9.870 ≈ 116.7 Ω。',
    },
    {
      id: 'res-llc-gain-m', type: 'number', unit: '',
      answer: llcGain({ ln: 4, qe: 0.3, fn: 0.8 }), tolerance: 0.01,
      prompt: 'Ln = <b>4</b>、Qe = <b>0.3</b>，操作在 fn = <b>0.8</b>。用基波近似的增益式算 M。',
      hint: '分子是 Ln × fn²；分母的兩項分別是 (Ln + 1) × fn² − 1 與 Ln × fn × (fn² − 1) × Qe，平方相加再開根號。',
      explanation: '分子 4 × 0.64 = 2.56。第一項 5 × 0.64 − 1 = 2.2；第二項 4 × 0.8 × (−0.36) × 0.3 = −0.3456。分母 √(4.84 + 0.1194) ≈ 2.227。M ≈ 1.15。',
    },
    {
      id: 'res-llc-gain-noload', type: 'number', unit: '',
      answer: llcGain({ ln: 5, qe: 0, fn: 2 }), tolerance: 0.01,
      prompt: 'Ln = <b>5</b> 的 LLC 在無載（Qe = 0）時，把頻率拉到 fn = <b>2</b>。增益是多少？',
      hint: 'Qe = 0 時分母只剩 (Ln + 1) × fn² − 1。',
      explanation: '5 × 4 ÷ (6 × 4 − 1) = 20 ÷ 23 ≈ 0.87。頻率再高也只會趨近 5 ÷ 6 ≈ 0.83。',
    },
    {
      id: 'res-llc-gain-cap', type: 'choice',
      prompt: 'LLC 掉進電容性區時，最直接的危險是什麼？',
      options: [
        { text: '諧振電容的電壓歸零，輸出跟著消失', correct: false },
        { text: '變壓器的激磁電流消失，磁芯無法重置', correct: false },
        { text: '開關開通時，對臂的本體二極體被硬恢復', correct: true },
      ],
      explanation: '電容性區的電流超前：開關關斷前電流已經反向，走的是它自己的本體二極體。對臂一開通，就對著這顆還在導通的二極體接上母線電壓，反向恢復電流很大。',
    },
  ],
  'res-llc-design': [
    {
      id: 'res-llc-design-n', type: 'number', unit: '',
      answer: 390 / (2 * 12), tolerance: 0.05,
      prompt: '半橋 LLC 的額定輸入是 <b>390 V</b>，輸出 <b>12 V</b>。讓額定輸入操作在諧振點，匝比 n 要多少（忽略整流管壓降）？',
      hint: 'n = Vin_nom ÷ (2 × Vo)。',
      explanation: '390 ÷ 24 = 16.25。',
    },
    {
      id: 'res-llc-design-cr', type: 'number', unit: 'nF',
      answer: 1 / (2 * Math.PI * 80e3 * 0.5 * 100) * 1e9, tolerance: 0.4,
      prompt: '等效負載 Rac = <b>100 Ω</b>，選 Qe = <b>0.5</b>，fr = <b>80 kHz</b>。諧振電容 Cr 是幾 nF？',
      hint: '先算 Z0 = Qe × Rac，再用 Cr = 1 ÷ (2π × fr × Z0)。',
      explanation: 'Z0 = 50 Ω；Cr = 1 ÷ (2π × 80 kHz × 50 Ω) ≈ 39.8 nF。',
    },
    {
      id: 'res-llc-design-dead', type: 'number', unit: 'ns',
      answer: zvsDeadTime({ coss: 120e-12, vin: 400, imPk: 1.2 }) * 1e9, tolerance: 1,
      prompt: '激磁電流峰值 <b>1.2 A</b>，每顆開關的電荷等效 Coss 是 <b>120 pF</b>，輸入 <b>400 V</b>。死區至少要幾奈秒，中點才換相得完？',
      hint: '電流 × 時間 ≥ 2 × Coss × Vin。',
      explanation: '2 × 120 pF × 400 V = 96 nC；96 nC ÷ 1.2 A = 80 ns。',
    },
    {
      id: 'res-llc-design-ln', type: 'choice',
      prompt: '把 Ln 從 5 改成 3（Lr、Cr 不變），會發生什麼事？',
      options: [
        { text: '峰值增益變高，但 Lm 變小，循環電流變大', correct: true },
        { text: '峰值增益變低，但 Lm 變大，循環電流變小', correct: false },
        { text: '峰值增益不變，只有諧振頻率 fr 往高頻移動', correct: false },
      ],
      explanation: 'Ln 越小，增益曲線的峰越高，可以涵蓋更寬的輸入範圍。但 Lm = Ln × Lr 跟著變小，激磁電流變大，導通損耗增加。',
    },
  ],
  'res-llc-control': [
    {
      id: 'res-llc-control-dv', type: 'number', unit: 'V',
      answer: chargeDeltaV({ pin: 300, vin: 400, cr: 30e-9, fs: 100e3 }), tolerance: 2,
      prompt: '電荷控制的半橋 LLC：Vin = <b>400 V</b>、Cr = <b>30 nF</b>、fs = <b>100 kHz</b>，輸入功率 <b>300 W</b>。上管導通期間，諧振電容電壓的變化量是幾伏特？',
      hint: 'Pin = Vin × Cr × ΔVcr × fs。',
      explanation: '400 V × 30 nF × 100 kHz = 1.2 W/V；300 W ÷ 1.2 = 250 V。',
    },
    {
      id: 'res-llc-control-slope', type: 'number', unit: 'V',
      answer: (-2 / 4) * 0.02 * 48, tolerance: 0.02,
      prompt: 'Ln = <b>4</b> 的 LLC 操作在諧振點，fr = 100 kHz，輸出 <b>48 V</b>。用諧振點的斜率估算：頻率升高 <b>2 kHz</b>，輸出變化幾伏特（下降寫負值）？',
      hint: '諧振點的 dM/dfn = −2 ÷ Ln；2 kHz 相當於 fn 增加 0.02。',
      explanation: '斜率 −0.5；ΔM = −0.5 × 0.02 = −0.01；輸出變化 −0.01 × 48 V = −0.48 V。',
    },
    {
      id: 'res-llc-control-burst', type: 'choice',
      prompt: '輕載時頻率已經拉到上限，輸出還是偏高。控制器通常怎麼處理？',
      options: [
        { text: '把頻率降到 fr 以下，利用升壓區把輸出拉回來', correct: false },
        { text: '把死區縮到最短，讓每個週期多送一點能量', correct: false },
        { text: '改成間歇模式，送幾個週期再停一段時間', correct: true },
      ],
      explanation: '高頻端的增益有下限，寄生電容還會讓它回升。繼續升頻沒有用，所以改用送電與停止的比例來穩壓；降頻只會讓增益更高。',
    },
  ],
  'res-qrc': [
    {
      id: 'res-qrc-imax', type: 'number', unit: 'A',
      answer: zcsBuck({ vin: 48, io: 5, lr: 2e-6, cr: 80e-9 }).iMax, tolerance: 0.1,
      prompt: 'ZCS 準諧振 Buck：Vin = <b>48 V</b>、Lr = <b>2 µH</b>、Cr = <b>80 nF</b>。還能零電流關斷的最大負載電流是幾安培？',
      hint: '先算 Z0 = √(Lr ÷ Cr)，條件是 Io ≤ Vin ÷ Z0。',
      explanation: 'Z0 = √(2 µH ÷ 80 nF) = √25 = 5 Ω；48 ÷ 5 = 9.6 A。',
    },
    {
      id: 'res-qrc-ipk', type: 'number', unit: 'A',
      answer: zcsBuck({ vin: 48, io: 5, lr: 2e-6, cr: 80e-9 }).iPeak, tolerance: 0.1,
      prompt: '承上題，負載電流 <b>5 A</b> 時，開關電流的峰值是幾安培？',
      hint: '負載電流加上諧振電流的幅度 Vin ÷ Z0。',
      explanation: '5 + 9.6 = 14.6 A，將近負載電流的三倍。',
    },
    {
      id: 'res-qrc-valley', type: 'number', unit: 'mW',
      answer: valley({ vin: 300, vor: 120, cd: 100e-12, lp: 500e-6, fsw: 50e3 }).lossValley * 1e3, tolerance: 1,
      prompt: '準諧振返馳式：Vin = <b>300 V</b>，反射電壓 <b>120 V</b>，漏極節點電容 <b>100 pF</b>，頻率 <b>50 kHz</b>，每次都在第一個谷底開通。電容放電的損耗是幾毫瓦？',
      hint: '谷底電壓是 Vin 減反射電壓；損耗 = (1/2) × C × V² × fsw。',
      explanation: '谷底 300 − 120 = 180 V。0.5 × 100 pF × 180² = 1.62 µJ；× 50 kHz = 81 mW。',
    },
    {
      id: 'res-qrc-freq', type: 'choice',
      prompt: '谷底切換的準諧振返馳式，負載變輕時開關頻率會怎樣（控制器沒有另外限制時）？',
      options: [
        { text: '升高，因為導通與退磁的時間都變短', correct: true },
        { text: '降低，因為每個週期要送的能量變少', correct: false },
        { text: '不變，因為振鈴頻率由電感與電容決定', correct: false },
      ],
      explanation: '一個週期是導通、退磁，加半個振鈴週期。負載輕，峰值電流小，前兩段都縮短，頻率就升高。所以控制器要限制最高頻率，或改到後面的谷底開通。',
    },
  ],
};

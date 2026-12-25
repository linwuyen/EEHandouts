// 下冊 CH03 三相變流器的練習題。數字都是教學設計；lower/tests/inv3.test.mjs 以手算值獨立核對每一題計算題。
// prompt / hint / explanation 只使用 <b> 標籤。
import {
  spwmOutput, minVdc, svpwmTimes, commands, zeroSequence, clarke, abcToDq, threePhase,
  coupling, piDesign, delayMargin, lcResonance, sequences, currentLimit, currentForPower, dqPower,
} from './model.js';

export const exercises = {
  'inv3-spwm': [
    {
      id: 'inv3-spwm-line-rms', type: 'number', unit: 'V',
      answer: spwmOutput({ vdc: 800, m: 0.85 }).lineRms, tolerance: 2,
      prompt: '三相 SPWM，直流鏈 <b>800 V</b>，調變指數 <b>0.85</b>。線電壓基波的有效值是多少？',
      hint: '先算線電壓基波峰值 m × 0.866 × Vdc，再除以 √2。也可以直接用 0.612 × m × Vdc。',
      explanation: '線電壓峰值 = 0.85 × 0.866 × 800 = 588.9 V；除以 1.414 得 416.4 V。',
    },
    {
      id: 'inv3-spwm-min-vdc', type: 'number', unit: 'V',
      answer: minVdc({ lineRms: 400, method: 'spwm' }), tolerance: 3,
      prompt: '要輸出有效值 <b>400 V</b> 的線電壓，只用純弦波命令（m 最多 1）。直流鏈電壓至少要多少？',
      hint: '線電壓峰值是 400 × √2；m = 1 時線電壓峰值等於 0.866 × Vdc。',
      explanation: '線電壓峰值 = 400 × 1.414 = 565.7 V。Vdc 至少 565.7 ÷ 0.866 = 653.2 V。實務上還要留死區與壓降的餘裕。',
    },
    {
      id: 'inv3-spwm-state', type: 'choice',
      prompt: '平衡星形負載、中性點不接回直流鏈。開關狀態是 100（A 相接正端，B、C 相接負端）時，A 相負載兩端的電壓是多少？',
      options: [
        { text: 'Vdc 的二分之一', correct: false },
        { text: 'Vdc 的三分之二', correct: true },
        { text: 'Vdc 的三分之一', correct: false },
        { text: '等於 Vdc', correct: false },
      ],
      explanation: 'B、C 兩相並聯後再和 A 相串聯，接在 Vdc 兩端。A 相的阻抗是並聯部分的兩倍，所以分到三分之二；B、C 各分到三分之一。Vdc/2 是相對直流中點的極電壓，不是負載相電壓。',
    },
  ],
  'inv3-svpwm': [
    {
      id: 'inv3-svpwm-t1', type: 'number', unit: 'µs',
      answer: svpwmTimes({ vref: 300, thetaDeg: 20, vdc: 600, ts: 100 }).t1, tolerance: 0.5,
      prompt: '直流鏈 <b>600 V</b>，開關週期 <b>100 µs</b>。參考向量長 <b>300 V</b>、角度 <b>20 度</b>（第 1 扇區）。向量 100 的作用時間 T1 是多少？',
      hint: 'T1 = Ts × (√3 × Vref ÷ Vdc) × sin(60° − θ)。sin 40° = 0.643。',
      explanation: '√3 × 300 ÷ 600 = 0.866。T1 = 100 × 0.866 × sin 40° = 100 × 0.866 × 0.643 = 55.7 µs。',
    },
    {
      id: 'inv3-svpwm-t0', type: 'number', unit: 'µs',
      answer: svpwmTimes({ vref: 280, thetaDeg: 100, vdc: 600, ts: 200 }).t0, tolerance: 1,
      prompt: '直流鏈 <b>600 V</b>，開關週期 <b>200 µs</b>。參考向量長 <b>280 V</b>、角度 <b>100 度</b>。零向量的時間 T0 是多少？',
      hint: '100 度在第 2 扇區，扇區內的角度是 100 − 60 = 40 度。sin 20° = 0.342，sin 40° = 0.643。',
      explanation: '√3 × 280 ÷ 600 = 0.808。T1 = 200 × 0.808 × sin 20° = 55.3 µs，T2 = 200 × 0.808 × sin 40° = 103.9 µs，T0 = 200 − 55.3 − 103.9 = 40.8 µs。公式裡的角度一定要先換成扇區內的角度。',
    },
    {
      id: 'inv3-svpwm-negative', type: 'choice',
      prompt: '依公式算出來 T0 是負的。這代表什麼？',
      options: [
        { text: '參考向量超出六邊形，這個週期做不出來，要縮短向量', correct: true },
        { text: '零向量要從 000 改成 111，時間就會變回正的', correct: false },
        { text: '扇區判斷錯了，換成下一個扇區的兩個向量就會變回正的', correct: false },
      ],
      explanation: 'T0 為負表示 T1 + T2 比開關週期還長，兩個有效向量即使用滿整個週期也拼不出這麼長的向量。兩個零向量對線電壓沒有差別，換哪一個都沒用。',
    },
  ],
  'inv3-zero-seq': [
    {
      id: 'inv3-zero-seq-minmax', type: 'number', unit: '',
      answer: commands({ m: 1.1, thetaDeg: 20, method: 'minmax' }).cmd[0], tolerance: 0.01,
      prompt: '某一瞬間三相命令是 <b>1.034、−0.191、−0.843</b>（以 Vdc/2 為 1）。做 min-max 注入之後，A 相命令變成多少？',
      hint: '零序量 = −(最大值 + 最小值) ÷ 2，三相都加上它。',
      explanation: '零序量 = −(1.034 − 0.843) ÷ 2 = −0.096。A 相命令 = 1.034 − 0.096 = 0.938，回到載波範圍內；C 相變成 −0.938，上下對稱。',
    },
    {
      id: 'inv3-zero-seq-clamp', type: 'number', unit: '',
      answer: 0.6 + zeroSequence('dpwm60', [0.6, 0.1, -0.7]), tolerance: 0.01,
      prompt: '三相命令是 <b>0.60、0.10、−0.70</b>。用不連續 PWM，把絕對值最大的那一相夾到直流軌。注入之後，A 相命令變成多少？',
      hint: '絕對值最大的是 C 相（−0.70），要把它推到 −1。三相加的是同一個量。',
      explanation: '零序量 = −1 − (−0.70) = −0.30。A 相 = 0.60 − 0.30 = 0.30，B 相 = −0.20，C 相 = −1.00（下管整個週期導通，不切換）。線電壓 AB 注入前後都是 0.50。',
    },
    {
      id: 'inv3-zero-seq-wire', type: 'choice',
      prompt: '下面哪一種接法不能使用零序注入？',
      options: [
        { text: '三相三線，接到沒有引出中性點的馬達', correct: false },
        { text: '三相三線，經過濾波電感併入電網', correct: false },
        { text: '三相四線，中性線接回直流鏈的中點', correct: true },
      ],
      explanation: '零序注入靠的是「零序電壓沒有電流回路」。中性線接回直流中點之後，零序電壓就能推動電流，注入的量會變成真實的中性線電流。',
    },
  ],
  'inv3-clarke-park': [
    {
      id: 'inv3-clarke-park-beta', type: 'number', unit: 'V',
      answer: clarke([120, -30, -90]).beta, tolerance: 0.5,
      prompt: '三相瞬時電壓是 <b>120 V、−30 V、−90 V</b>。用本章的 Clarke 轉換，vβ 是多少？',
      hint: 'vβ = (vb − vc) ÷ √3。',
      explanation: 'vβ = (−30 − (−90)) ÷ 1.732 = 60 ÷ 1.732 = 34.6 V。三相相加為 0，所以 vα 就等於 va = 120 V。',
    },
    {
      id: 'inv3-clarke-park-vq', type: 'number', unit: 'V',
      answer: abcToDq(threePhase(311, 40), 35).q, tolerance: 0.5,
      prompt: '平衡電網，相電壓峰值 <b>311 V</b>。Park 轉換用的角度比實際的電壓向量落後 <b>5 度</b>。此時 vq 是多少？',
      hint: '座標落後 δ 時，vq = V × sin δ。sin 5° = 0.0872。',
      explanation: 'vq = 311 × 0.0872 = 27.1 V，vd = 311 × cos 5° = 309.8 V。vd 幾乎不變，vq 對小角度很敏感，所以 PLL 用 vq 當誤差訊號。',
    },
    {
      id: 'inv3-clarke-park-amplitude', type: 'choice',
      prompt: '採用振幅不變的 Clarke 轉換，而且 d 軸對齊電壓向量。平衡三相電壓轉換後，vd 的大小等於什麼？',
      options: [
        { text: '相電壓的峰值', correct: true },
        { text: '相電壓的有效值', correct: false },
        { text: '線電壓的有效值', correct: false },
        { text: '線電壓的峰值', correct: false },
      ],
      explanation: '係數 2/3 讓轉換後的向量長度等於相量的峰值。所以功率公式要多乘 3/2。換成功率不變的轉換，數值就不同，公式也沒有 3/2。',
    },
  ],
  'inv3-dq-control': [
    {
      id: 'inv3-dq-control-couple', type: 'number', unit: 'V',
      answer: coupling({ freq: 60, L: 0.003, id: 25, iq: 0 }).qTerm, tolerance: 0.3,
      prompt: '電網 <b>60 Hz</b>，濾波電感 <b>3 mH</b>，id = <b>25 A</b>。q 軸多出的交叉耦合電壓 ωL × id 是多少？',
      hint: 'ω = 2π × 60 = 377 rad/s。',
      explanation: 'ωL = 377 × 0.003 = 1.131 Ω；1.131 × 25 = 28.3 V。解耦前饋就是把這 28.3 V 直接加到 q 軸的電壓命令上。',
    },
    {
      id: 'inv3-dq-control-kp', type: 'number', unit: 'V/A',
      answer: piDesign({ L: 0.0015, R: 0.05, fc: 800 }).kp, tolerance: 0.1,
      prompt: '濾波電感 <b>1.5 mH</b>，電流迴路的目標頻寬 <b>800 Hz</b>。用極零點對消的設計，Kp 是多少？',
      hint: 'Kp = L × ωc，ωc 要用 rad/s：2π × 800 = 5027。',
      explanation: 'Kp = 0.0015 × 5027 = 7.54 V/A。忘記乘 2π 會得到 1.2，頻寬只有目標的六分之一。',
    },
    {
      id: 'inv3-dq-control-pm', type: 'number', unit: '度',
      answer: delayMargin({ fc: 1000, fs: 20000 }).pmDeg, tolerance: 1,
      prompt: '取樣與開關頻率 <b>20 kHz</b>，總延遲 1.5 個取樣週期。電流迴路頻寬設在 <b>1 kHz</b>，估算的相位餘裕是幾度？',
      hint: '延遲 = 1.5 × 50 µs = 75 µs。相位落後 = 360° × 頻率 × 延遲；開迴路本身是積分器，先有 90 度。',
      explanation: '相位落後 = 360 × 1000 × 75 µs = 27 度。相位餘裕 = 90 − 27 = 63 度。同樣的 1 kHz 放在 10 kHz 取樣下只剩 36 度。',
    },
    {
      id: 'inv3-dq-control-sign', type: 'choice',
      prompt: '依本章的座標慣例，q 軸的電壓命令要加上哪一項解耦前饋？',
      options: [
        { text: '加上 ωL × id', correct: true },
        { text: '減去 ωL × iq', correct: false },
        { text: '加上 ωL × iq', correct: false },
        { text: '加上 R × id', correct: false },
      ],
      explanation: 'q 軸方程是 vq = R iq + L diq/dt + ωL id + eq。耦合項來自另一軸的電流 id，符號為正；d 軸則是減去 ωL × iq。',
    },
  ],
  'inv3-standalone': [
    {
      id: 'inv3-standalone-f0', type: 'number', unit: 'Hz',
      answer: lcResonance({ L: 0.001, C: 50e-6 }), tolerance: 5,
      prompt: '輸出濾波器的電感 <b>1 mH</b>、電容 <b>50 µF</b>。共振頻率是多少？',
      hint: 'f0 = 1 ÷ (2π√(LC))。LC = 5 × 10⁻⁸，開根號是 2.236 × 10⁻⁴。',
      explanation: '2π × 2.236 × 10⁻⁴ = 1.405 × 10⁻³；倒數是 712 Hz。',
    },
    {
      id: 'inv3-standalone-neutral', type: 'number', unit: 'A',
      answer: sequences({ ia: 12, ib: 6, ic: 6 }).neutral, tolerance: 0.2,
      prompt: '三相四線，各相接電阻性負載，電流有效值是 <b>12 A、6 A、6 A</b>。中性線電流的有效值是多少？',
      hint: '先把三相都有的 6 A 拿掉：平衡的部分在中性線上互相抵銷。',
      explanation: '6 A、6 A、6 A 是平衡的，相加為 0。剩下 A 相多出的 6 A 沒有別的路可走，全部流過中性線，所以是 6 A。',
    },
    {
      id: 'inv3-standalone-limit', type: 'number', unit: 'V',
      answer: currentLimit({ vCmd: 311, rLoad: 3, iMax: 40 }).voltage, tolerance: 1,
      prompt: '獨立運轉，相電壓命令峰值 311 V，電流上限是峰值 <b>40 A</b>。負載變成每相 <b>3 Ω</b> 的電阻。限流之後，輸出相電壓的峰值剩多少？',
      hint: '先看負載想要多少電流，有沒有超過上限。',
      explanation: '負載想要 311 ÷ 3 = 104 A，超過上限。電流被限制在 40 A，電壓 = 40 × 3 = 120 V。',
    },
    {
      id: 'inv3-standalone-ripple', type: 'choice',
      prompt: '獨立運轉、50 Hz。只有一相接了負載，另外兩相空載。在 d 軸對齊電壓的座標上，id 看起來是什麼樣子？',
      options: [
        { text: '一個直流值，上面疊著 100 Hz 的擺動', correct: true },
        { text: '純直流，和三相負載平衡的時候一樣', correct: false },
        { text: '振幅固定的 50 Hz 弦波，平均值是 0', correct: false },
      ],
      explanation: '單相負載可以拆成正序、負序與零序。正序在 dq 上是直流；負序反方向旋轉，相對於正轉的座標是兩倍頻，所以是直流加 100 Hz 的擺動。零序不出現在 d、q 上。',
    },
  ],
  'inv3-grid': [
    {
      id: 'inv3-grid-id', type: 'number', unit: 'A',
      answer: currentForPower({ p: 15000, vd: 325 }).id, tolerance: 0.3,
      prompt: '電網相電壓峰值 <b>325 V</b>，d 軸已對齊電網電壓。要送出 <b>15 kW</b> 的有功、功率因數 1，id 命令是多少？',
      hint: 'P = 1.5 × vd × id。',
      explanation: 'id = 15000 ÷ (1.5 × 325) = 15000 ÷ 487.5 = 30.8 A。這是峰值；有效值是 21.8 A。',
    },
    {
      id: 'inv3-grid-q', type: 'number', unit: 'kvar',
      answer: dqPower({ vd: 311, id: 20, iq: -15 }).q / 1000, tolerance: 0.1,
      prompt: 'vd = <b>311 V</b>、vq = 0，id = 20 A，iq = <b>−15 A</b>。依本章的符號慣例，無功功率 Q 是多少？',
      hint: 'vq = 0 時，Q = −1.5 × vd × iq。注意負負得正。',
      explanation: 'Q = −1.5 × 311 × (−15) = 6998 var，約 7.0 kvar。Q 為正：電流落後電壓，變流器向電網送出無功。id 不影響 Q。',
    },
    {
      id: 'inv3-grid-headroom', type: 'number', unit: 'A',
      answer: Math.sqrt(30 ** 2 - 24 ** 2), tolerance: 0.2,
      prompt: '變流器的相電流上限是峰值 <b>30 A</b>。id 已經用了 <b>24 A</b>，iq 的大小最多還能給多少？',
      hint: '上限管的是向量長度：id 與 iq 的平方和開根號。',
      explanation: '√(30² − 24²) = √(900 − 576) = √324 = 18 A。有功用掉八成的電流額度，無功還能用六成，不是只剩兩成。',
    },
    {
      id: 'inv3-grid-constant', type: 'choice',
      prompt: '三相平衡併網時，直流鏈幾乎沒有兩倍電網頻率的漣波。主要原因是什麼？',
      options: [
        { text: '三相的瞬時功率相加是常數，各相的起伏互相抵銷', correct: true },
        { text: '三相變流器的開關頻率比單相高，漣波被濾掉了', correct: false },
        { text: '三相系統的直流鏈電容一定比單相大', correct: false },
      ],
      explanation: '每一相的功率都以兩倍頻起伏，但三相的起伏彼此錯開，加起來剛好是 0。電網不平衡時抵銷不完全，兩倍頻漣波就會回來。',
    },
  ],
};

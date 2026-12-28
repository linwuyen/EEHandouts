// 單相變流器章的練習題。數字都是為了練習而設計的；計算題的答案由 model.js 算出，
// lower/tests/inv1.test.mjs 另外用手算值核對。prompt / hint / explanation 只使用 <b> 標籤。
import {
  outputRms, rippleMax, requiredVdc, squareFundamental, deadtimeError, squareHarmonic,
  lcResonance, trackingError, outputImpedance, gridPQ, inverterVoltage, lclResonance,
  dcLinkRipple, pllGains, quarterDelayPhaseDeg, busRiseTime,
} from './model.js';

export const exercises = {
  'inv1-spwm': [
    {
      id: 'inv1-spwm-fund', type: 'number', unit: 'V', answer: outputRms({ vdc: 360, m: 0.9 }), tolerance: 0.5,
      prompt: '全橋正弦 PWM，Vdc = <b>360 V</b>，調變指數 m = <b>0.9</b>。輸出基波的有效值是多少？',
      hint: '先算基波振幅 m × Vdc，再除以 √2。',
      explanation: '振幅 = 0.9 × 360 = 324 V；有效值 = 324 ÷ 1.414 = 229.1 V。雙極性與單極性的答案相同。',
    },
    {
      id: 'inv1-spwm-ripple', type: 'number', unit: 'A', answer: rippleMax({ vdc: 360, l: 1.5e-3, fsw: 15000, m: 0.9, mode: 'unipolar' }), tolerance: 0.05,
      prompt: '承上題，用單極性調變，L = <b>1.5 mH</b>，fsw = <b>15 kHz</b>。電感漣波電流的最大值（峰對峰）是多少？',
      hint: 'm 大於 0.5，所以瞬時輸出會經過 Vdc 的一半，最大值是 Vdc ÷ (8 L fsw)。',
      explanation: '360 ÷ (8 × 0.0015 × 15000) = 360 ÷ 180 = 2.0 A。同樣條件改用雙極性，最大值是 360 ÷ (2 × 0.0015 × 15000) = 8.0 A。',
    },
    {
      id: 'inv1-spwm-freq', type: 'choice',
      prompt: '單極性調變，每顆開關的切換頻率是 16 kHz。輸出電壓上最低的一群開關諧波出現在哪裡？',
      options: [
        { text: '16 kHz 附近，和開關頻率相同', correct: false },
        { text: '32 kHz 附近，是開關頻率的兩倍', correct: true },
        { text: '8 kHz 附近，是開關頻率的一半', correct: false },
      ],
      explanation: '兩個橋臂的切換時刻錯開，各自在 16 kHz 附近的諧波在相減時抵消，輸出端看到的脈波頻率是 32 kHz。',
    },
  ],
  'inv1-index': [
    {
      id: 'inv1-index-vdc', type: 'number', unit: 'V', answer: requiredVdc({ vrms: 250, mMax: 0.92 }), tolerance: 1,
      prompt: '輸出電壓最高要到 <b>250 V</b>（有效值），調變指數最多用到 <b>0.92</b>。直流電壓的谷底至少要多少？',
      hint: '先把有效值換成峰值，再除以 m 的上限。',
      explanation: '峰值 = 250 × 1.414 = 353.6 V；353.6 ÷ 0.92 = 384.3 V。這是谷底的下限，平均值還要再加上直流鏈漣波的一半。',
    },
    {
      id: 'inv1-index-square', type: 'number', unit: 'V', answer: squareFundamental(350) / Math.SQRT2, tolerance: 1,
      prompt: 'Vdc = <b>350 V</b> 的全橋輸出方波（最極端的過調變）。基波的有效值是多少？',
      hint: '方波的基波振幅是 4 Vdc ÷ π。',
      explanation: '振幅 = 4 × 350 ÷ π = 445.6 V；有效值 = 445.6 ÷ 1.414 = 315.1 V，也就是 0.9 × Vdc。代價是三次諧波有基波的三分之一。',
    },
    {
      id: 'inv1-index-over', type: 'choice',
      prompt: '直流電壓不夠，控制器把 m 從 0.95 一路推到 1.3。輸出會怎樣？',
      options: [
        { text: '基波照比例增加，波形仍然是正弦波', correct: false },
        { text: '基波只多一點，頂部削平並出現低次諧波', correct: true },
        { text: '基波完全不再增加，但波形不受影響', correct: false },
      ],
      explanation: 'm 超過 1 之後，超出載波的部分被削平。基波還會增加，但比命令少；少掉的部分變成 3、5、7 次諧波，LC 濾波器擋不住。',
    },
  ],
  'inv1-deadtime': [
    {
      id: 'inv1-deadtime-bridge', type: 'number', unit: 'V', answer: deadtimeError({ vdc: 360, td: 1.5e-6, fsw: 16000 }).bridge, tolerance: 0.1,
      prompt: '全橋變流器，Vdc = <b>360 V</b>，死區 <b>1.5 µs</b>，fsw = <b>16 kHz</b>。輸出端（兩個橋臂合計）的平均電壓誤差是多少？',
      hint: '每個橋臂是 Vdc × td × fsw；全橋有兩個橋臂。',
      explanation: '每個橋臂 = 360 × 0.0000015 × 16000 = 8.64 V；全橋 = 2 × 8.64 = 17.28 V。',
    },
    {
      id: 'inv1-deadtime-h3', type: 'number', unit: 'V', answer: squareHarmonic(12, 3), tolerance: 0.05,
      prompt: '死區在輸出端造成振幅 <b>12 V</b> 的方波誤差。它的三次諧波振幅是多少？',
      hint: '方波第 n 次諧波的振幅是 4 × 振幅 ÷ (n × π)。',
      explanation: '4 × 12 ÷ (3 × π) = 5.09 V。輸出是 60 Hz 時，這個成分在 180 Hz，LC 濾波器幾乎不衰減它。',
    },
    {
      id: 'inv1-deadtime-zero', type: 'choice',
      prompt: '死區補償依量到的電流方向加上修正量。電流過零附近把方向判反了，那一小段會怎樣？',
      options: [
        { text: '誤差變成兩倍，因為補償和誤差同方向', correct: true },
        { text: '誤差剛好是零，因為電流很小不需要補', correct: false },
        { text: '誤差維持一倍，和完全不補償時一樣', correct: false },
      ],
      explanation: '補償量和死區誤差一樣大。方向對，兩者抵消；方向錯，兩者相加，變成兩倍。所以過零附近常改成隨電流大小漸漸加上去。',
    },
  ],
  'inv1-filter': [
    {
      id: 'inv1-filter-f0', type: 'number', unit: 'Hz', answer: lcResonance({ l: 2e-3, c: 4.7e-6 }).f0, tolerance: 10,
      prompt: 'LC 濾波器的 L = <b>2 mH</b>、C = <b>4.7 µF</b>。截止（共振）頻率是多少？',
      hint: 'f0 = 1 ÷ (2π × √(L × C))，記得把單位換成亨利與法拉。',
      explanation: 'L × C = 0.002 × 0.0000047 = 9.4 × 10⁻⁹；開根號是 9.70 × 10⁻⁵；f0 = 1 ÷ (2π × 9.70 × 10⁻⁵) ≈ 1642 Hz。',
    },
    {
      id: 'inv1-filter-damp', type: 'number', unit: 'Ω', answer: lcResonance({ l: 2e-3, c: 5e-6 }).z0 / 2, tolerance: 0.1,
      prompt: 'L = <b>2 mH</b>、C = <b>5 µF</b> 的濾波器在無載時共振很尖。想把無載的 Q 壓到 <b>2</b>，和電感串聯的總電阻（寄生加虛擬）要多少？',
      hint: '先算特性阻抗 Z0 = √(L ÷ C)；無載時 Q = Z0 ÷ 串聯電阻。',
      explanation: 'Z0 = √(0.002 ÷ 0.000005) = √400 = 20 Ω；串聯電阻 = 20 ÷ 2 = 10 Ω。用真的電阻會發熱，所以改用電流回授做出虛擬電阻。',
    },
    {
      id: 'inv1-filter-worst', type: 'choice',
      prompt: '檢查 LC 濾波器的共振會不會出問題，應該優先看哪一個狀況？',
      options: [
        { text: '滿載，因為電流最大、能量最多', correct: false },
        { text: '半載，因為這時效率通常最高', correct: false },
        { text: '無載，因為沒有負載幫忙消耗能量', correct: true },
      ],
      explanation: '電阻負載並在電容上，會消耗共振的能量。無載時只剩寄生電阻，Q 最高、共振峰最尖。',
    },
  ],
  'inv1-voltage-loop': [
    {
      id: 'inv1-voltage-loop-lag', type: 'number', unit: '度', answer: trackingError({ fc: 480, f1: 60 }).phaseLagDeg, tolerance: 0.1,
      prompt: '電壓迴路在 <b>480 Hz</b> 穿越，穿越前斜率每十倍頻 −20 dB，所以 60 Hz 的迴路增益約 <b>8</b> 倍、相位 −90 度。輸出落後正弦命令幾度？',
      hint: '輸出 ÷ 命令 = T ÷ (1 + T)，T = −j8；落後的角度是 arctan(1 ÷ 8)。',
      explanation: 'arctan(1/8) = 7.1 度。這時振幅是命令的 8 ÷ √65 = 0.992，只少 0.8%；誤差主要是相位落後造成的。',
    },
    {
      id: 'inv1-voltage-loop-zo', type: 'number', unit: 'Ω', answer: outputImpedance({ l: 2e-3, c: 10e-6, f: 300 }), tolerance: 0.05,
      prompt: 'LC 濾波器 L = <b>2 mH</b>、C = <b>10 µF</b>。不靠控制時，從輸出端看進去，在五次諧波 <b>300 Hz</b> 的阻抗大小是多少？',
      hint: 'L 與 C 並聯：ωL ÷ (1 − ω²LC)，ω = 2π × 300。',
      explanation: 'ω = 1885 rad/s；ωL = 3.77 Ω；ω²LC = 0.071；3.77 ÷ (1 − 0.071) = 4.06 Ω。負載若抽 3 A 的五次諧波電流，就會產生約 12 V 的五次諧波電壓。',
    },
    {
      id: 'inv1-voltage-loop-rms', type: 'choice',
      prompt: '只在瞬時迴路外面多加一個慢的 RMS 迴路。它能改善哪一件事？',
      options: [
        { text: '整流性負載造成的波形平頂', correct: false },
        { text: '負載變動後，輸出有效值的穩態準確度', correct: true },
        { text: '負載突然加上去那一瞬間的電壓下陷', correct: false },
      ],
      explanation: 'RMS 迴路每個週期才更新一次，只調整命令的振幅。它修得準有效值，但管不到波形的形狀，也來不及處理第一個週期的突變。',
    },
  ],
  'inv1-grid': [
    {
      id: 'inv1-grid-p', type: 'number', unit: 'W', answer: gridPQ({ v: 230, i: 12, phiDeg: 25 }).p, tolerance: 5,
      prompt: '電網 <b>230 V</b>，併網電流 <b>12 A</b>（有效值），電流落後電網電壓 <b>25 度</b>。送出的有功功率是多少？',
      hint: 'P = V × I × cosφ，cos25° ≈ 0.906。',
      explanation: '230 × 12 × 0.906 = 2501 W。同時的無功是 230 × 12 × sin25° ≈ 1166 var，視在功率 2760 VA。',
    },
    {
      id: 'inv1-grid-angle', type: 'number', unit: '度', answer: inverterVoltage({ v: 230, i: 10, phiDeg: 0, l: 4e-3, f: 50 }).angleDeg, tolerance: 0.05,
      prompt: '電網 <b>230 V、50 Hz</b>，濾波電感 <b>4 mH</b>，以功率因數 1 送出 <b>10 A</b>。變流器的基波電壓要領先電網幾度？',
      hint: '電感壓降 = 2π × 50 × L × I，和電網電壓垂直；角度 = arctan(壓降 ÷ 電網電壓)。',
      explanation: '電感阻抗 = 2π × 50 × 0.004 = 1.257 Ω；壓降 = 12.57 V；arctan(12.57 ÷ 230) = 3.13 度。電壓大小只從 230 V 變成 230.3 V。',
    },
    {
      id: 'inv1-grid-lcl', type: 'number', unit: 'Hz', answer: lclResonance({ l1: 2e-3, l2: 1e-3, c: 4e-6 }), tolerance: 20,
      prompt: 'LCL 濾波器：變流器側 <b>2 mH</b>、電網側 <b>1 mH</b>、電容 <b>4 µF</b>。共振頻率是多少？',
      hint: '兩顆電感並聯後和電容共振：並聯值 = 2 × 1 ÷ 3 mH。',
      explanation: '並聯電感 = 0.667 mH；0.000667 × 0.000004 = 2.667 × 10⁻⁹；開根號 5.164 × 10⁻⁵；1 ÷ (2π × 5.164 × 10⁻⁵) ≈ 3082 Hz。',
    },
    {
      id: 'inv1-grid-ff', type: 'choice',
      prompt: '併網電流控制加上電網電壓前饋，主要的好處是什麼？',
      options: [
        { text: '橋的輸出一開始就貼近電網，電流不必先出現誤差', correct: true },
        { text: '讓變流器不必再量測電流，省下一顆感測器', correct: false },
        { text: '把 LCL 濾波器的共振頻率移到更高的地方', correct: false },
      ],
      explanation: '電感很小，幾伏特的電壓差就是好幾安培。前饋先把電網電壓補上，電流控制器只需要處理電感上的那一點壓降。',
    },
  ],
  'inv1-dclink': [
    {
      id: 'inv1-dclink-pp', type: 'number', unit: 'V', answer: dcLinkRipple({ power: 3000, c: 1500e-6, vdc: 380, f: 50 }).pp, tolerance: 0.2,
      prompt: '單相變流器輸出 <b>3 kW</b>，線頻率 <b>50 Hz</b>，直流鏈 <b>1500 µF</b>、平均 <b>380 V</b>。二倍頻漣波的峰對峰值是多少？',
      hint: 'ΔVpp = P ÷ (ω × C × Vdc)，ω 用線頻率：2π × 50。',
      explanation: 'ω = 314.2 rad/s；3000 ÷ (314.2 × 0.0015 × 380) = 3000 ÷ 179.1 = 16.75 V，也就是約 ±8.4 V。',
    },
    {
      id: 'inv1-dclink-cap', type: 'number', unit: 'µF', answer: 1500 / (2 * Math.PI * 60 * 400 * 10) * 1e6, tolerance: 10,
      prompt: '輸出 <b>1.5 kW</b>、60 Hz，直流鏈平均 <b>400 V</b>。想把二倍頻漣波壓在峰對峰 <b>10 V</b> 以內，至少需要多少電容？',
      hint: '把漣波公式反過來：C = P ÷ (ω × Vdc × ΔVpp)。',
      explanation: '1500 ÷ (377 × 400 × 10) = 0.000995 F，約 995 µF。實際選用時還要看電容的漣波電流額定與容量誤差。',
    },
    {
      id: 'inv1-dclink-fast', type: 'choice',
      prompt: '把直流鏈電壓迴路的頻寬調到接近 120 Hz，併網電流會出現什麼現象？',
      options: [
        { text: '電流振幅跟著漣波起伏，出現明顯的三次諧波', correct: true },
        { text: '電流完全不變，因為直流鏈和交流側無關', correct: false },
        { text: '電流的相位整個平移，功率因數變成零', correct: false },
      ],
      explanation: '迴路把 120 Hz 的漣波當成功率不平衡，去調整電流的振幅。振幅以 120 Hz 起伏的 60 Hz 正弦，展開後就多出 180 Hz 的成分。',
    },
  ],
  'inv1-pll': [
    {
      id: 'inv1-pll-kp', type: 'number', unit: 'rad/s', answer: pllGains({ fn: 15, zeta: 0.8 }).kp, tolerance: 1,
      prompt: '把電壓振幅正規化成 1 的 PLL，想要自然頻率 <b>15 Hz</b>、阻尼比 <b>0.8</b>。比例增益 Kp 要設多少？',
      hint: 'Kp = 2 × ζ × ωn，ωn = 2π × 15。',
      explanation: 'ωn = 94.25 rad/s；Kp = 2 × 0.8 × 94.25 = 150.8。對應的 Ki = ωn² ≈ 8883。',
    },
    {
      id: 'inv1-pll-delay', type: 'number', unit: '度', answer: quarterDelayPhaseDeg({ fNom: 50, f: 51 }), tolerance: 0.1,
      prompt: '用固定延遲 <b>5 ms</b>（50 Hz 的四分之一週期）產生正交訊號。電網實際是 <b>51 Hz</b> 時，這個延遲相當於幾度？',
      hint: '同樣的時間，頻率越高走過的角度越多：90 × 實際頻率 ÷ 額定頻率。',
      explanation: '90 × 51 ÷ 50 = 91.8 度，比 90 度多了 1.8 度。兩個訊號不再垂直，相位偵測的輸出會帶著小幅的二倍頻。',
    },
    {
      id: 'inv1-pll-bw', type: 'choice',
      prompt: '把 PLL 的頻寬調低，會同時得到哪兩個結果？',
      options: [
        { text: '角度更不受諧波影響，相位跳變後也更快對準', correct: false },
        { text: '角度更容易被諧波帶著晃，但頻率變化跟得更緊', correct: false },
        { text: '角度更不受諧波影響，但相位跳變後要更久才對準', correct: true },
      ],
      explanation: '頻寬低等於濾波強：擾動進不來，真正的變化也跟得慢。選頻寬就是在這兩件事之間取捨。',
    },
  ],
  'inv1-reverse': [
    {
      id: 'inv1-reverse-time', type: 'number', unit: 'ms', answer: busRiseTime({ c: 1500e-6, v0: 380, v1: 430, dp: 1200 }) * 1000, tolerance: 0.2,
      prompt: '直流鏈 <b>1500 µF</b>，平常 <b>380 V</b>，<b>430 V</b> 就保護關機。後級突然送回能量，讓電容每秒多收 <b>1200 J</b>（1200 W）。如果控制完全沒反應，多久會關機？',
      hint: '電容多存的能量是 ½ × C × (430² − 380²)，再除以功率。',
      explanation: '½ × 0.0015 × (184900 − 144400) = 30.4 J；30.4 ÷ 1200 = 0.0253 秒，約 25.3 ms。這就是電壓迴路與前饋必須做出反應的期限。',
    },
    {
      id: 'inv1-reverse-brake', type: 'number', unit: 'Ω', answer: 430 * 430 / 1500, tolerance: 1,
      prompt: '前級只能吸電，所以加一顆煞車電阻，在直流鏈 <b>430 V</b> 時接上去。後級最多送回 <b>1500 W</b>，電阻最大可以是幾歐姆？',
      hint: '電阻吃掉的功率是 V² ÷ R，至少要等於送回來的功率。',
      explanation: '430² ÷ 1500 = 123.3 Ω。電阻再大，吃掉的功率就不到 1500 W，直流鏈還是會繼續上升。實際選用還要看它能發熱多久。',
    },
    {
      id: 'inv1-reverse-order', type: 'choice',
      prompt: '併網前級開機時，為什麼要先鎖相，才打開開關？',
      options: [
        { text: '先打開開關會讓電容充電太慢，開機時間變長', correct: false },
        { text: '沒有角度，橋的電壓對不上電網，電流會瞬間衝高', correct: true },
        { text: '鎖相會用到很多計算時間，必須在開關動作前做完', correct: false },
      ],
      explanation: '電流由橋與電網的電壓差決定，而中間只隔一顆小電感。角度對準了，兩邊電壓幾乎一樣，電流才能從零慢慢加上去。',
    },
  ],
  'inv1-waveform': [
    {
      id: 'inv1-waveform-lag', type: 'number', unit: '度', answer: 360 * 60 * 0.7e-3, tolerance: 0.15,
      prompt: '電網是 <b>60 Hz</b>。示波器上，電流的過零比電壓晚 <b>0.7 ms</b>。電流落後幾度？',
      hint: '一個週期是 360 度，所以角度 = 360 × 頻率 × 時間差。',
      explanation: '360 × 60 × 0.0007 = 15.1 度。如果這段延遲是量測濾波造成的，換到 50 Hz 時，同樣的時間只會是 12.6 度。',
    },
    {
      id: 'inv1-waveform-ring', type: 'number', unit: 'Hz', answer: 28 * 50, tolerance: 14,
      prompt: '電網是 <b>50 Hz</b>。電流上疊著小波，一個週期剛好數到 <b>28</b> 個。小波的頻率是多少？',
      hint: '一秒有 50 個週期，每個週期有 28 個小波。',
      explanation: '28 × 50 = 1400 Hz。拿這個數字去和濾波器的共振頻率、電流迴路的穿越頻率比，靠近哪一個，就先查哪一個。',
    },
    {
      id: 'inv1-waveform-test', type: 'choice',
      prompt: '電流往一邊歪，你懷疑是直流鏈電壓迴路太快。哪一個做法最能確認？',
      options: [
        { text: '把電壓迴路頻寬降一半，看三次諧波有沒有跟著變小', correct: true },
        { text: '同時改電壓迴路、電流迴路與死區，看波形有沒有變好', correct: false },
        { text: '把示波器的平均功能打開，讓波形看起來比較平滑一些', correct: false },
      ],
      explanation: '一次只改一個，而且先說好「如果我猜對了，數字應該怎麼變」。三個一起改，就算變好也不知道是誰的功勞；平均只是把問題藏起來。',
    },
  ],
};

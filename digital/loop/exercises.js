// 多迴路、限制與保護時序章的練習題。數值都是教學虛構。
// 每節至少 1 題計算題與 1 題選擇題；digital/tests/loop.test.mjs 以手算值獨立核對每一題計算題。
// prompt / hint / explanation 只使用 <b> 標籤；不等號一律用文字寫。
import {
  minSelect, trackingRest, trimCycles, toQ, qMul, scaleCode, ladder, tripOvershoot, tripBand,
  busTimeMs, deadTime, legRipple, sampleAt, carrierDutyError, phaseLagDeg,
} from './model.js';

export const exercises = {
  'dloop-cvccp': [
    {
      id: 'dloop-cvccp-cp', type: 'number', unit: 'V',
      answer: minSelect({ vset: 200, iset: 10, pset: 1000, r: 25 }).v, tolerance: 0.5,
      prompt: '設定 200 V、10 A、1000 W，負載 <b>25 Ω</b>。三個迴路取最小之後，輸出電壓是多少？',
      hint: '分別算出 Vset、Iset × R、√(Pset × R)，取最小的。',
      explanation: '三個命令是 200 V、250 V、√(1000 × 25) = 158.1 V。最小的是定功率的 158.1 V，輸出 6.32 A、1000 W。',
    },
    {
      id: 'dloop-cvccp-rest', type: 'number', unit: 'V',
      answer: trackingRest({ ki: 0.4, kt: 0.2, err: 6 }), tolerance: 0.1,
      prompt: '定電流迴路沒被選中，Ki = <b>0.4 V/A</b>，追蹤增益 Kt = <b>0.2</b>，目前電流比設定低 <b>6 A</b>。穩定後它的命令停在實際命令上方多少伏特？',
      hint: '停下來的地方，Ki × 誤差 剛好等於 Kt × (自己 − 實際命令)。',
      explanation: '0.4 × 6 ÷ 0.2 = 12 V。誤差越小，它貼得越近。',
    },
    {
      id: 'dloop-cvccp-stable', type: 'choice',
      prompt: '定電流迴路是純積分，Ki = 0.5 V/A，計算結果晚一拍才送出。負載電阻只有 0.4 Ω 時會怎樣？',
      options: [
        { text: 'Ki × K = 0.2，平順收斂', correct: false },
        { text: 'Ki × K = 1.25，仍在 2 以內，邊振盪邊收斂', correct: false },
        { text: 'Ki × K = 1.25，超過 1，振盪越來越大', correct: true },
      ],
      explanation: 'K = 1 ÷ 0.4 Ω = 2.5 A/V，Ki × K = 1.25。多一拍延遲時範圍只到 1，所以不穩定；沒有延遲時才是到 2。',
    },
  ],
  'dloop-slow-trim': [
    {
      id: 'dloop-slow-trim-step', type: 'number', unit: '',
      answer: 1 + 0.2 * (120 - 117) / 120, tolerance: 0.0005,
      prompt: '設定 <b>120 V</b>，這個週期量到 <b>117 V</b>，修正比例 k = <b>0.2</b>，修正值原本是 1.000。更新之後是多少？',
      hint: '先算相對誤差，再乘上 k，加到原來的修正值上。',
      explanation: '相對誤差 3 ÷ 120 = 0.025；乘 0.2 得 0.005；新的修正值是 1.005。',
    },
    {
      id: 'dloop-slow-trim-cycles', type: 'number', unit: '個週期',
      answer: trimCycles(0.5, 0.05), tolerance: 0.1,
      prompt: '修正迴路的增益 k × ρ = <b>0.5</b>，誤差每個週期剩一半。誤差要縮到原來的 <b>5%</b> 以下，至少要幾個週期？',
      hint: '0.5 連乘幾次才會小於 0.05？',
      explanation: '0.5 的 4 次方是 0.0625，還不夠；5 次方是 0.03125。所以要 5 個週期。',
    },
    {
      id: 'dloop-slow-trim-state', type: 'choice',
      prompt: '收到關閉輸出的命令，輸出電壓正在往下降，還沒有降到零。修正器應該在哪個狀態？',
      options: [
        { text: '執行：繼續把有效值補回設定值', correct: false },
        { text: '重置：馬上把修正值歸回 1.0', correct: false },
        { text: '停止中：保持現值，不再更新', correct: true },
        { text: '凍結：等電壓回升後繼續修正', correct: false },
      ],
      explanation: '輸出下降時有效值當然偏低，不能補。馬上歸回 1.0 會讓還沒關完的輸出突然變一下；凍結則表示之後會回到執行，但這裡的下一步一定是關閉後重置。',
    },
  ],
  'dloop-fixed-gain': [
    {
      id: 'dloop-fixed-gain-q', type: 'number', unit: '',
      answer: toQ(0.985), tolerance: 0.5,
      prompt: '增益 <b>0.985</b> 用 Q15 表示（1.0 = 32768），四捨五入後的整數是多少？',
      hint: '乘上 32768 再四捨五入。',
      explanation: '0.985 × 32768 = 32276.48，四捨五入得 32276。',
    },
    {
      id: 'dloop-fixed-gain-mul', type: 'number', unit: '格',
      answer: qMul({ x: 12000, gainQ: toQ(0.985) }), tolerance: 0.5,
      prompt: '樣本 <b>12000</b> 乘上 Q15 的增益整數 <b>32276</b>，先加半格再右移 15 位。結果是多少？',
      hint: '(12000 × 32276 + 16384) ÷ 32768，取整數部分。',
      explanation: '12000 × 32276 = 387,312,000；加 16384 後除以 32768 得 11820.3，取整數 11820。',
    },
    {
      id: 'dloop-fixed-gain-center', type: 'number', unit: '格',
      answer: scaleCode({ code: 2548, gainQ: toQ(1.1) }), tolerance: 0.5,
      prompt: '12 位元的碼，零點是 2048。輸入碼 <b>2548</b>，增益 <b>1.1</b>，以零點為中心縮放。輸出碼是多少？',
      hint: '先減 2048，乘 1.1，再加回 2048。',
      explanation: '2548 − 2048 = 500；500 × 1.1 = 550；550 + 2048 = 2598。如果整個碼直接乘，會得到 2803，連零點也被放大了。',
    },
    {
      id: 'dloop-fixed-gain-wrap', type: 'choice',
      prompt: '32 位元的中間值是 40000，沒有飽和就直接轉成有號 16 位元。會得到什麼？',
      options: [
        { text: '32767，轉型會自動停在最大值', correct: false },
        { text: '−25536，只留下低 16 位元', correct: true },
        { text: '7232，超出的部分從零重新算起', correct: false },
      ],
      explanation: '有號 16 位元只留下低 16 位元：40000 − 65536 = −25536。正的大命令變成負的大命令，所以一定要先飽和。',
    },
  ],
  'dloop-limit-first': [
    {
      id: 'dloop-limit-first-gap', type: 'number', unit: 'A',
      answer: ladder({ rated: 20, limit: 21, trip: 25, device: 30, errLimit: 0.5, errTrip: 0.8, overshoot: 1.2 }).gap, tolerance: 0.05,
      prompt: '限制 <b>21 A</b>（誤差 ±0.5 A），限制反應前多衝 <b>1.2 A</b>；跳脫 <b>25 A</b>（誤差 ±0.8 A）。限制的最高點和跳脫最早動作點之間，間隔多少？',
      hint: '跳脫最早 = 門檻 − 誤差；限制最高 = 門檻 + 誤差 + 過衝。',
      explanation: '跳脫最早在 25 − 0.8 = 24.2 A；限制最高到 21 + 0.5 + 1.2 = 22.7 A；間隔 1.5 A，順序成立。',
    },
    {
      id: 'dloop-limit-first-rated', type: 'number', unit: 'A',
      answer: 20 + 0.6 + 0.2, tolerance: 0.05,
      prompt: '額定 <b>20 A</b>，限制路徑的量測誤差 ±<b>0.6 A</b>。希望限制最早的動作點比額定高 <b>0.2 A</b>，限制門檻要設多少？',
      hint: '限制最早的動作點 = 門檻 − 誤差。',
      explanation: '門檻 − 0.6 = 20.2，所以門檻設 20.8 A。設成 20.5 A 的話，誤差偏低的機台在 19.9 A 就開始限制。',
    },
    {
      id: 'dloop-limit-first-order', type: 'choice',
      prompt: '限制動作時，電流短暫衝到警告門檻以上 0.3 ms 就回來了。警告應該怎麼設計？',
      options: [
        { text: '把警告門檻提高到跳脫門檻之上', correct: false },
        { text: '警告加上持續時間，短暫超過不算', correct: true },
        { text: '只要碰到警告門檻就直接關閉輸出', correct: false },
      ],
      explanation: '限制的過衝是正常現象。警告要表達的是「限制沒有壓住」，所以要持續一段時間才成立；門檻的順序仍然在限制與跳脫之間。',
    },
  ],
  'dloop-trip-chain': [
    {
      id: 'dloop-trip-chain-os', type: 'number', unit: 'A',
      answer: tripOvershoot({ v: 300, lUH: 150, delayUs: 2.5 }).overshoot, tolerance: 0.1,
      prompt: '短路時電感兩端 <b>300 V</b>，電感 <b>150 µH</b>，延遲鏈合計 <b>2.5 µs</b>。比較器翻轉之後，電流還會再上升多少？',
      hint: '斜率是 V ÷ L；伏特除以微亨利，單位剛好是 A/µs。',
      explanation: '300 ÷ 150 = 2 A/µs；2 × 2.5 = 5 A。',
    },
    {
      id: 'dloop-trip-chain-high', type: 'number', unit: 'A',
      answer: tripBand({ normalPeak: 20, device: 40, overshoot: 5, err: 1.5 }).high, tolerance: 0.1,
      prompt: '元件瞬間極限 <b>40 A</b>，關斷前的過衝 <b>5 A</b>，門檻誤差 ±<b>1.5 A</b>。門檻的上限是多少？',
      hint: '從元件極限往下扣：先扣過衝，再扣誤差。',
      explanation: '40 − 5 − 1.5 = 33.5 A。正常峰值 20 A 時，下限是 21.5 A，可行區間寬 12 A。',
    },
    {
      id: 'dloop-trip-chain-filter', type: 'choice',
      prompt: '延遲鏈裡，哪一項同時決定「抗雜訊的能力」與「過衝的大小」，調它就是在兩者之間取捨？',
      options: [
        { text: '比較器的傳播延遲', correct: false },
        { text: '開關元件的關斷時間', correct: false },
        { text: '雜訊濾波的時間常數', correct: true },
      ],
      explanation: '濾波的時間常數越大，越不會被雜訊誤觸發，但訊號越晚到比較器，過衝越大。其他幾項由元件決定，只能挑快的。',
    },
  ],
  'dloop-bus-runaway': [
    {
      id: 'dloop-bus-runaway-time', type: 'number', unit: 'ms',
      answer: busTimeMs({ cUF: 1000, v1: 380, v2: 420, dP: 800 }), tolerance: 0.2,
      prompt: '直流鏈電容 <b>1000 µF</b>，輸入比輸出多 <b>800 W</b>。電壓從 <b>380 V</b> 升到 <b>420 V</b> 要幾毫秒？',
      hint: 't = C × (V2² − V1²) ÷ (2 × ΔP)。也可以用 C × 平均電壓 × 電壓差 ÷ ΔP。',
      explanation: '420² − 380² = 32000；0.001 × 32000 ÷ 1600 = 0.02 秒，也就是 20 ms。',
    },
    {
      id: 'dloop-bus-runaway-bleed', type: 'number', unit: 'Ω',
      answer: 400 * 400 / 500, tolerance: 2,
      prompt: '回灌功率 <b>500 W</b>，洩放電阻在 <b>400 V</b> 接上。電阻最大可以是幾歐姆，電壓才停得住？',
      hint: '電阻消耗的功率 V² ÷ R 要不小於回灌的功率。',
      explanation: '400² ÷ 500 = 320 Ω。比它大，電阻吃不完，電壓還會繼續升。',
    },
    {
      id: 'dloop-bus-runaway-budget', type: 'choice',
      prompt: '平常 400 V，過壓門檻 450 V，電容額定 500 V。保護的時間預算是哪一段？',
      options: [
        { text: '從 400 V 升到 450 V 的時間', correct: false },
        { text: '從 450 V 升到 500 V 的時間', correct: true },
        { text: '從 400 V 升到 500 V 的時間', correct: false },
      ],
      explanation: '電壓越過門檻之前，保護不知道有事。偵測、判定、關斷都發生在越過門檻之後，所以預算是門檻到額定這一段。',
    },
  ],
  'dloop-deadtime': [
    {
      id: 'dloop-deadtime-dv', type: 'number', unit: 'V',
      answer: deadTime({ vbus: 350, tdNs: 400, fswKHz: 50 }).dV, tolerance: 0.1,
      prompt: '直流鏈 <b>350 V</b>，死區 <b>400 ns</b>，開關頻率 <b>50 kHz</b>。每臂的平均電壓誤差是幾伏特？',
      hint: '先算死區佔一個週期的比例：td × fsw。',
      explanation: '400 ns × 50 kHz = 2%；350 × 2% = 7 V。',
    },
    {
      id: 'dloop-deadtime-dmin', type: 'number', unit: '%',
      answer: deadTime({ vbus: 400, tdNs: 300, fswKHz: 50, tminNs: 500 }).dMin * 100, tolerance: 0.05,
      prompt: '死區 <b>300 ns</b>，最小脈寬 <b>500 ns</b>，開關頻率 <b>50 kHz</b>。命令的 duty 下限是百分之幾？',
      hint: '實際導通時間 = 命令時間 − 死區，要不小於最小脈寬。',
      explanation: '(300 + 500) ns × 50 kHz = 0.04，也就是 4%。上限對稱，是 96%。',
    },
    {
      id: 'dloop-deadtime-sign', type: 'choice',
      prompt: '電流往內流（流進橋臂中點）時，死區讓這一臂的平均電壓怎麼變？',
      options: [
        { text: '變高，死區裡中點被上臂的二極體拉到正端', correct: true },
        { text: '變低，死區裡中點被下臂的二極體拉到負端', correct: false },
        { text: '不變，死區裡沒有開關導通所以沒有電壓', correct: false },
      ],
      explanation: '電感電流不能中斷。往內流的電流只能經上臂的二極體流到正端，所以死區期間中點是高電位，高電位的時間多了一個死區。',
    },
  ],
  'dloop-center-sample': [
    {
      id: 'dloop-center-sample-pp', type: 'number', unit: 'A',
      answer: legRipple({ duty: 0.5 }).pp, tolerance: 0.05,
      prompt: '直流鏈 400 V，輸出 <b>200 V</b>（duty 50%），電感 <b>400 µH</b>，週期 <b>10 µs</b>。電感電流的漣波峰對峰是多少？',
      hint: '上升斜率 = (400 − 200) ÷ 400 A/µs；導通時間是半個週期。',
      explanation: '斜率 0.5 A/µs，導通 5 µs，漣波 2.5 A。',
    },
    {
      id: 'dloop-center-sample-err', type: 'number', unit: 'A',
      answer: sampleAt({ duty: 0.5, at: 'on', offsetUs: 0.3 }).error, tolerance: 0.005,
      prompt: '承上題，在導通段中點取樣，但取樣點晚了 <b>0.3 µs</b>。讀值比平均值多多少？',
      hint: '誤差 = 斜率 × 偏移時間。',
      explanation: '0.5 A/µs × 0.3 µs = 0.15 A。每個週期都多 0.15 A，濾波濾不掉。',
    },
    {
      id: 'dloop-center-sample-where', type: 'choice',
      prompt: 'duty 是 92%，週期 10 µs。應該在哪裡取樣？',
      options: [
        { text: '導通段中點，離切換 4.6 µs', correct: true },
        { text: '關斷段中點，離切換 0.4 µs', correct: false },
        { text: '導通段的終點，電流最大的地方', correct: false },
      ],
      explanation: '兩個中點讀到的都是平均值，選寬的那一段。關斷段只有 0.8 µs，中點離切換才 0.4 µs，振鈴還沒結束。',
    },
  ],
  'dloop-carrier': [
    {
      id: 'dloop-carrier-offset', type: 'number', unit: '%',
      answer: carrierDutyError(10, 2.5) * 100, tolerance: 0.01,
      prompt: '三角波峰對峰 <b>2.5 V</b>，比較器輸入偏移 <b>10 mV</b>。造成的 duty 誤差是百分之幾？',
      hint: '偏移 ÷ 三角波峰對峰。',
      explanation: '0.010 ÷ 2.5 = 0.004，也就是 0.4%。',
    },
    {
      id: 'dloop-carrier-phase', type: 'number', unit: '度',
      answer: phaseLagDeg(10000, 200), tolerance: 0.01,
      prompt: '比較器加驅動器共延遲 <b>200 ns</b>。對 <b>10 kHz</b> 的訊號，相位落後幾度？',
      hint: '360° × 頻率 × 延遲時間。',
      explanation: '10 kHz 的一個週期是 100 µs；200 ns 佔 0.2%，360° × 0.002 = 0.72°。',
    },
    {
      id: 'dloop-carrier-gate', type: 'choice',
      prompt: '要讓故障訊號不經過軟體就關掉 PWM，保護閘應該放在哪裡？',
      options: [
        { text: '放在 DAC 之前，把命令的數值強制改成零', correct: false },
        { text: '放在比較器之後、驅動器之前', correct: true },
        { text: '放在三角波產生器上，讓載波停止振盪', correct: false },
      ],
      explanation: '放在比較器之後，才能不管命令與三角波是什麼，直接讓驅動器的輸入變成關。改命令或停載波都還要經過比較器，結果不保證是關。',
    },
  ],
};

// 功因修正章的練習題。數字都是為了說明而設計的；lower/tests/pfc.test.mjs 以手算值獨立核對每一題計算題。
import {
  pfFromThd, socketPower, boostDuty, emulatedR, cuspTime, rippleVpp, loopRipple, crmAt,
  bridgeLoss, cancelFactor, design,
} from './model.js';

const crmCase = { vac: 100, vo: 400, pin: 100, lUh: 250, thetaDeg: 90 };
const designCase = { po: 480, eff: 0.96, vacMin: 100, vo: 400, fsw: 100000, ripple: 0.3, fline: 50, dvpp: 20, tHold: 0.016, vMin: 320 };

export const exercises = {
  'pfc-why': [
    {
      id: 'pfc-why-pf', type: 'number', unit: '', answer: pfFromThd(0.98, 1.5), tolerance: 0.01,
      prompt: '某整流器的輸入電流，位移功因是 <b>0.98</b>，THD 是 <b>150%</b>。功率因數是多少？',
      hint: '功率因數 = 位移功因 ÷ √(1 + THD²)，THD 要用比例 1.5 代入。',
      explanation: '√(1 + 1.5²) = √3.25 ≈ 1.803；0.98 ÷ 1.803 ≈ 0.54。相位幾乎沒有差，功率因數卻只有一半多一點。',
    },
    {
      id: 'pfc-why-socket', type: 'number', unit: 'W', answer: socketPower(110, 15, 0.6), tolerance: 5,
      prompt: '插座是 <b>110 V、15 A</b>。一台功率因數 <b>0.6</b> 的電源，最多能從這個插座拿到多少實功？',
      hint: '實功 = 電壓 × 電流 × 功率因數。',
      explanation: '110 × 15 × 0.6 = 990 W。同一個插座換成功率因數 0.99 的電源，可以拿到約 1630 W。',
    },
    {
      id: 'pfc-why-cause', type: 'choice',
      prompt: '橋式整流接大電容的電源，功率因數只有 0.5 左右。主要原因是什麼？',
      options: [
        { text: '電流的基波落後電壓將近 60 度', correct: false },
        { text: '電流是窄尖峰，含有大量諧波', correct: true },
        { text: '電容讓電流超前電壓將近 60 度', correct: false },
      ],
      explanation: '尖峰的基波和電壓幾乎同相，位移功因接近 1。功率因數低是因為諧波讓有效值變大，卻不送實功。',
    },
  ],
  'pfc-boost': [
    {
      id: 'pfc-boost-duty', type: 'number', unit: '', answer: boostDuty({ vac: 200, vo: 400, thetaDeg: 90 }).d, tolerance: 0.005,
      prompt: 'Boost PFC 的輸入是 <b>200 V</b>（有效值），輸出 <b>400 V</b>。在輸入電壓峰值那一刻，連續導通下的 duty 是多少？',
      hint: '先算峰值電壓 200 × √2，再用 d = 1 − vin ÷ Vo。',
      explanation: '峰值 = 200 × 1.414 = 282.8 V；d = 1 − 282.8 ÷ 400 ≈ 0.293。',
    },
    {
      id: 'pfc-boost-re', type: 'number', unit: 'Ω', answer: emulatedR(110, 550), tolerance: 0.2,
      prompt: '輸入 <b>110 V</b>、輸入功率 <b>550 W</b> 的 PFC，從插座看進去等於幾歐姆的電阻？',
      hint: 'Re = Vac² ÷ Pin。',
      explanation: '110² ÷ 550 = 12100 ÷ 550 = 22 Ω。輸入電流有效值就是 110 ÷ 22 = 5 A。',
    },
    {
      id: 'pfc-boost-vo', type: 'choice',
      prompt: '輸入最高 264 V 的 Boost PFC，如果把輸出設在 350 V，會發生什麼事？',
      options: [
        { text: '輸入峰值附近電流不受控制，直接經二極體灌進電容', correct: true },
        { text: '只是效率低一點，電流波形仍然可以控制成弦波', correct: false },
        { text: '控制器會自動把 duty 變成負值來降壓，維持弦波電流', correct: false },
      ],
      explanation: '264 V 的峰值是 373 V，高於 350 V。Boost 只能升壓，這一段開關完全關著，電流仍然直通，回到沒有 PFC 的情況。',
    },
  ],
  'pfc-modes': [
    {
      id: 'pfc-modes-ripple', type: 'number', unit: 'A', answer: 200 * (1 - 200 / 400) / (400e-6 * 50e3), tolerance: 0.1,
      prompt: 'CCM Boost PFC：<b>L = 400 µH</b>、<b>fsw = 50 kHz</b>、Vo = 400 V。輸入瞬時電壓走到 <b>200 V</b> 時，電感電流漣波的峰對峰值是多少？',
      hint: 'Δi = vin × (1 − vin ÷ Vo) ÷ (L × fsw)。這一刻 duty 是 0.5。',
      explanation: '200 × 0.5 ÷ (400 µH × 50 kHz) = 100 ÷ 20 = 5 A。vin 等於 Vo 的一半時，漣波是整個週期裡最大的。',
    },
    {
      id: 'pfc-modes-crmpeak', type: 'number', unit: 'A', answer: 2 * Math.SQRT2 * 300 / 115, tolerance: 0.1,
      prompt: '輸入 <b>115 V</b>、輸入功率 <b>300 W</b> 的臨界模式（CRM）PFC，電感電流的最大峰值是多少？',
      hint: '先算輸入電流的峰值，CRM 的電感峰值是它的兩倍。',
      explanation: '輸入電流有效值 300 ÷ 115 = 2.61 A，峰值 3.69 A；電感峰值 = 2 × 3.69 ≈ 7.38 A。',
    },
    {
      id: 'pfc-modes-light', type: 'choice',
      prompt: '一台滿載時全程 CCM 的 PFC，負載降到很輕。電感電流會先在哪裡變成不連續？',
      options: [
        { text: '輸入電壓峰值附近', correct: false },
        { text: '輸入電壓過零附近', correct: true },
        { text: '整個半週同時發生', correct: false },
      ],
      explanation: '維持 CCM 的條件是 vin ÷ Vo 大於 1 − K。負載變輕，K 變小，vin 低的過零附近最先不滿足，再往峰值擴大。',
    },
  ],
  'pfc-current-loop': [
    {
      id: 'pfc-current-loop-gain', type: 'number', unit: '倍', answer: (240 / 100) ** 2, tolerance: 0.05,
      prompt: '乘法器沒有輸入電壓前饋。電壓迴路輸出不變，輸入從 <b>100 V</b> 變成 <b>240 V</b>，輸入功率變成原來的幾倍？',
      hint: '電流命令隨電壓變大一次，功率是電壓乘電流，再變大一次。',
      explanation: '(240 ÷ 100)² = 2.4² = 5.76 倍。電壓迴路的增益也跟著變成 5.76 倍。',
    },
    {
      id: 'pfc-current-loop-cusp', type: 'number', unit: 'µs', answer: cuspTime({ lUh: 400, vac: 100, pin: 500 }) * 1e6, tolerance: 1,
      prompt: '<b>L = 400 µH</b>、輸入 <b>100 V</b>、<b>500 W</b>。過零之後，開關全開也追不上電流命令的時間大約是幾微秒？',
      hint: '先算模擬電阻 Re = Vac² ÷ Pin，再用 t = 2L ÷ Re。',
      explanation: 'Re = 100² ÷ 500 = 20 Ω；t = 2 × 400 µH ÷ 20 Ω = 40 µs。',
    },
    {
      id: 'pfc-current-loop-square', type: 'choice',
      prompt: '前饋為什麼要除以 Vrms 的「平方」，而不是只除一次？',
      options: [
        { text: '除一次只抵銷波形振幅；功率固定時電流還要再反比於電壓', correct: true },
        { text: '平方運算可以順便把整流電壓上的二倍頻漣波濾掉', correct: false },
        { text: '只是為了讓乘法器的輸出落在類比數位轉換器的範圍內', correct: false },
      ],
      explanation: '波形振幅正比於 Vrms，除一次後命令振幅和電壓無關，功率仍正比於電壓。再除一次，電流反比於電壓，功率才固定。',
    },
  ],
  'pfc-voltage-loop': [
    {
      id: 'pfc-voltage-loop-ripple', type: 'number', unit: 'V', answer: rippleVpp({ po: 500, fline: 50, cUf: 470, vo: 400 }), tolerance: 0.2,
      prompt: '<b>Po = 500 W</b>、<b>Vo = 400 V</b>、輸出電容 <b>470 µF</b>、線頻 <b>50 Hz</b>。輸出的二倍頻漣波峰對峰值是多少？',
      hint: 'ΔVpp = Po ÷ (2π × fline × C × Vo)。',
      explanation: '2π × 50 × 470 µF × 400 ≈ 59.06；500 ÷ 59.06 ≈ 8.47 V，頻率是 100 Hz。',
    },
    {
      id: 'pfc-voltage-loop-third', type: 'number', unit: '%', answer: loopRipple({ fc: 8, fline: 50 }).third * 100, tolerance: 0.1,
      prompt: '電壓迴路的補償器是單純增益，交越頻率 <b>8 Hz</b>，線頻 <b>50 Hz</b>。用本節的估算，輸入電流的三次諧波大約是基波的百分之幾？',
      hint: '迴路在 100 Hz 的增益 m = fc ÷ (2 × fline)，三次諧波約為 m 的一半。',
      explanation: 'm = 8 ÷ 100 = 0.08；三次諧波 ≈ 0.08 ÷ 2 = 4%。',
    },
    {
      id: 'pfc-voltage-loop-sample', type: 'choice',
      prompt: '只在輸入電壓過零的瞬間取樣輸出電壓，為什麼可以避開二倍頻漣波？',
      options: [
        { text: '過零時輸入功率是零，所以輸出電容上沒有漣波', correct: false },
        { text: '每次取樣時漣波都剛好走到中點，量到的幾乎是平均值', correct: true },
        { text: '過零時開關暫停切換，量測不會受到切換雜訊干擾', correct: false },
      ],
      explanation: '漣波一直都在，只是它每半個週期重複一次，而過零時刻正好通過平均值。每次都在同一個相位取樣，看到的就是不動的數值。',
    },
  ],
  'pfc-crm': [
    {
      id: 'pfc-crm-ton', type: 'number', unit: 'µs', answer: crmAt(crmCase).ton * 1e6, tolerance: 0.1,
      prompt: '臨界模式 PFC：<b>L = 250 µH</b>、輸入 <b>100 V</b>、輸入功率 <b>100 W</b>。固定的導通時間是幾微秒？',
      hint: 'ton = 2 × L × Pin ÷ Vac²。',
      explanation: '2 × 250 µH × 100 ÷ 100² = 0.05 ÷ 10000 = 5 µs。',
    },
    {
      id: 'pfc-crm-fsw', type: 'number', unit: 'kHz', answer: crmAt(crmCase).fsw / 1000, tolerance: 1.5,
      prompt: '承上題，Vo = <b>400 V</b>。在輸入電壓峰值處，切換頻率是多少 kHz？',
      hint: 'fsw = (1 − vin ÷ Vo) ÷ ton，峰值處 vin = 100 × √2。',
      explanation: 'vin = 141.4 V；1 − 141.4 ÷ 400 = 0.646；0.646 ÷ 5 µs ≈ 129 kHz。過零處則是 1 ÷ 5 µs = 200 kHz。',
    },
    {
      id: 'pfc-crm-light', type: 'choice',
      prompt: '固定導通時間的 CRM，負載從滿載降到十分之一，輸入電壓不變。照公式，切換頻率會怎樣？',
      options: [
        { text: '整條頻率曲線變成十倍', correct: true },
        { text: '整條頻率曲線變成十分之一', correct: false },
        { text: '不變，只有峰值電流變小', correct: false },
      ],
      explanation: '功率變小，導通時間等比例縮短，每個三角形都變窄，頻率等比例上升。所以實際的控制器要限制最高頻率或跳過谷底。',
    },
  ],
  'pfc-bridgeless': [
    {
      id: 'pfc-bridgeless-loss', type: 'number', unit: 'W', answer: bridgeLoss({ pin: 500, vac: 100, vf: 1 }).loss, tolerance: 0.2,
      prompt: '輸入 <b>100 V</b>、<b>500 W</b>，橋式整流每顆二極體的壓降以 <b>1.0 V</b> 計。整流橋的導通損耗大約是多少？',
      hint: '平均電流 = 0.90 × 有效值；路徑上永遠有兩顆二極體。',
      explanation: '有效值 5 A，平均 = 0.90 × 5 = 4.50 A；損耗 = 2 × 1.0 × 4.50 ≈ 9.0 W，佔 1.8%。',
    },
    {
      id: 'pfc-bridgeless-cancel', type: 'number', unit: 'A', answer: 3 * cancelFactor(0.25), tolerance: 0.05,
      prompt: '兩相交錯 180°，這一刻 duty 是 <b>0.25</b>，每一相電感的漣波是 <b>3 A</b>（峰對峰）。合成的輸入漣波是多少？',
      hint: 'duty 不超過 0.5 時，K = (1 − 2d) ÷ (1 − d)。',
      explanation: 'K = (1 − 0.5) ÷ (1 − 0.25) = 0.667；3 × 0.667 = 2 A。只減少三分之一，不是減半。',
    },
    {
      id: 'pfc-bridgeless-zero', type: 'choice',
      prompt: '圖騰柱 PFC 在輸入過零的時刻，快臂的控制為什麼特別麻煩？',
      options: [
        { text: '兩顆開關的角色互換，duty 要從接近 1 跳到接近 0', correct: true },
        { text: '過零時電感電流最大，快臂的開關容易過熱損壞', correct: false },
        { text: '過零時輸出電壓會掉到零，快臂必須重新緩啟動', correct: false },
      ],
      explanation: '過零前後，當升壓開關的那一顆換人，同一顆開關的 duty 一下子反過來；慢臂中點也要翻轉。處理不好就會有電流尖刺。',
    },
  ],
  'pfc-design': [
    {
      id: 'pfc-design-ipk', type: 'number', unit: 'A', answer: design(designCase).iPk, tolerance: 0.1,
      prompt: '<b>Po = 480 W</b>、效率 <b>0.96</b>、最低輸入 <b>100 V</b>。輸入電流的峰值是多少？',
      hint: '先除以效率得到輸入功率，再除以最低電壓，最後乘 √2。',
      explanation: 'Pin = 480 ÷ 0.96 = 500 W；有效值 500 ÷ 100 = 5 A；峰值 = 5 × 1.414 ≈ 7.07 A。',
    },
    {
      id: 'pfc-design-l', type: 'number', unit: 'µH', answer: design(designCase).l * 1e6, tolerance: 5,
      prompt: '承上題，Vo = <b>400 V</b>、fsw = <b>100 kHz</b>，漣波取輸入電流峰值的 <b>30%</b>（在最低輸入電壓的峰值處）。電感要多少 µH？',
      hint: '漣波 = 0.3 × 7.07 A；峰值電壓 141.4 V；L = Vpk × (1 − Vpk ÷ Vo) ÷ (fsw × ΔI)。',
      explanation: 'ΔI = 2.12 A；1 − 141.4 ÷ 400 = 0.646；L = 141.4 × 0.646 ÷ (100000 × 2.12) ≈ 431 µH。',
    },
    {
      id: 'pfc-design-chold', type: 'number', unit: 'µF', answer: design(designCase).cHold * 1e6, tolerance: 3,
      prompt: '同一台機器（Po = 480 W、Vo = 400 V），保持時間 <b>16 ms</b>，結束時輸出不可低於 <b>320 V</b>。保持時間條件需要多少 µF？',
      hint: 'C = 2 × Po × t ÷ (Vo² − Vmin²)。',
      explanation: '2 × 480 × 0.016 = 15.36；400² − 320² = 57600；15.36 ÷ 57600 ≈ 267 µF。',
    },
    {
      id: 'pfc-design-which', type: 'choice',
      prompt: '承上題，同一台機器若只要求漣波 20 V（峰對峰、50 Hz），需要約 191 µF。輸出電容應該怎麼選？',
      options: [
        { text: '選 191 µF 以上即可，漣波夠小保持時間自然足夠', correct: false },
        { text: '兩個數字相加，選 458 µF 以上', correct: false },
        { text: '取較大的 267 µF 以上，再把容差與老化算進去', correct: true },
      ],
      explanation: '兩個條件互不相干，各自都要滿足，所以取大的。電解電容的容量會隨容差、溫度與使用時間減少，選用值還要往上加。',
    },
  ],
};

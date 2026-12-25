// 多階變流器章的練習題。數值都是教學虛構；lower/tests/mlv.test.mjs 以手算值獨立核對。
// prompt / hint / explanation 只使用 <b> 這一種標籤。
import {
  lineLevels, stepVoltage, inductorFor, overshoot, conductionLoss, crossoverFreq,
  fcRipple, fcDriftRate, npDrift, npRippleAmp, chb, mmc,
} from './model.js';

export const exercises = {
  'mlv-why': [
    {
      id: 'mlv-why-levels', type: 'number', unit: '階', answer: lineLevels(7), tolerance: 0.5,
      prompt: '某台三相變流器每個橋臂的相電壓有 <b>7 階</b>。線電壓最多有幾階？',
      hint: '線電壓是兩個相電壓相減；N 個等距準位相減，可以得到 2N − 1 個不同的值。',
      explanation: '2 × 7 − 1 = 13 階。',
    },
    {
      id: 'mlv-why-induct', type: 'number', unit: 'mH',
      answer: inductorFor({ vstep: stepVoltage(600, 3), ripple: 5, fEff: 10000 }) * 1000, tolerance: 0.05,
      prompt: '直流電壓 <b>600 V</b> 的 I 型三階橋臂，開關頻率 <b>10 kHz</b>（漣波頻率也是 10 kHz）。希望電感的最大峰對峰漣波電流不超過 <b>5 A</b>，電感至少要多少？',
      hint: '先算每一階的電壓，再用「每階電壓 ÷ (4 × 漣波頻率 × 漣波電流)」。',
      explanation: '每階 600 ÷ 2 = 300 V。L = 300 ÷ (4 × 10000 × 5) = 1.5 mH。同樣條件的兩階需要 3 mH。',
    },
    {
      id: 'mlv-why-double', type: 'choice',
      prompt: '想把兩階變流器的漣波電流減半，有人提議「開關頻率加倍就好，不必改三階」。這個做法少了什麼？',
      options: [
        { text: '漣波其實不會減半，因為每一步還是整個直流電壓', correct: false },
        { text: '漣波會減半，但切換損耗加倍，元件耐壓與每次的電壓跳變都沒有改善', correct: true },
        { text: '漣波會減半，切換損耗不變，只是濾波電容要加大', correct: false },
      ],
      explanation: '頻率加倍確實讓漣波減半，但每秒切換次數加倍，每一步仍然跳整個直流電壓。三階是把每一步減半，耐壓、電壓變化率與每次切換的能量一起下降。',
    },
  ],
  'mlv-npc': [
    {
      id: 'mlv-npc-spike', type: 'number', unit: 'V', answer: 1000 / 2 + overshoot(80e-9, 1.5e9), tolerance: 5,
      prompt: '直流電壓 <b>1000 V</b> 的 I 型三階橋臂。長換流迴路的雜散電感 <b>80 nH</b>，關斷時電流以每奈秒 <b>1.5 A</b> 下降。關斷的那顆內管最高看到幾伏特？',
      hint: '穩態擋半個直流電壓，再加上雜散電感 × 電流變化率。每奈秒 1.5 A 就是每秒 1.5 × 10 的 9 次方安培。',
      explanation: '尖峰 = 80 nH × 1.5 A/ns = 120 V。穩態 500 V，合計 620 V；若用 650 V 等級的元件，只剩 30 V 餘裕，太少。',
    },
    {
      id: 'mlv-npc-order', type: 'choice',
      prompt: 'I 型三階橋臂在 P 狀態（S1、S2 導通）、電流流向負載時偵測到故障。哪一種關斷方式正確？',
      options: [
        { text: '四顆同時關，越快越好', correct: false },
        { text: '先關內管 S2，再關外管 S1', correct: false },
        { text: '先關外管 S1，等電流換到鉗位二極體後再關內管 S2', correct: true },
      ],
      explanation: '外管先關，鉗位二極體接手電流，並把 S1 的電壓限制在半個直流電壓。內管若先關，S1 還開著，S2 就得獨自擋整個直流電壓。同時關則要靠兩顆元件的關斷速度剛好一樣，沒有保證。',
    },
    {
      id: 'mlv-npc-path', type: 'choice',
      prompt: 'I 型三階在 O 狀態，電流由負載流回橋臂。電流經過哪兩顆元件？',
      options: [
        { text: '上鉗位二極體與 S2', correct: false },
        { text: 'S3 與下鉗位二極體', correct: true },
        { text: 'S2 與 S1 的反並聯二極體', correct: false },
      ],
      explanation: '流回橋臂的電流從輸出經 S3，再經下鉗位二極體回到中點。上鉗位二極體與 S2 那條路，是電流流向負載時用的。',
    },
  ],
  'mlv-tnpc': [
    {
      id: 'mlv-tnpc-cond', type: 'number', unit: 'W',
      answer: conductionLoss({ type: 't', ipk: 40, m: 0.8, vLow: 1.4, vHigh: 2.0 }), tolerance: 1,
      prompt: 'T 型三階，相電流峰值 <b>40 A</b>、調變比 <b>0.8</b>、功率因數 1。高壓外管導通壓降 <b>2.0 V</b>，中點支路每顆 <b>1.4 V</b>（都當成固定壓降）。每相的導通損耗是多少？',
      hint: '外管那一段：電流峰值 × 2.0 × (0.8 ÷ 2)。中點支路那一段：電流峰值 × 2 × 1.4 × (2/π − 0.8 ÷ 2)。',
      explanation: '外管：40 × 2.0 × 0.4 = 32 W。中點支路：40 × 2.8 × (0.6366 − 0.4) ≈ 26.5 W。合計約 58.5 W。同樣條件的 I 型是 2 × 1.4 × 40 × 0.6366 ≈ 71.3 W。',
    },
    {
      id: 'mlv-tnpc-cross', type: 'number', unit: 'kHz',
      answer: crossoverFreq({ m: 0.8, vLow: 1.4, vHigh: 2.0, eLow: 35e-6, eHigh: 60e-6 }) / 1000, tolerance: 0.5,
      prompt: '沿用上一題的壓降與調變比。每安培每次切換的能量：I 型 <b>35 µJ</b>，T 型 <b>60 µJ</b>。開關頻率低於多少 kHz 時，T 型的總損耗比較低？',
      hint: '交叉頻率 = (π × M ÷ 4) × (2 × VL − VH) ÷ (EH − EL)。',
      explanation: '(π × 0.8 ÷ 4) × (2.8 − 2.0) ÷ 25 µJ = 0.6283 × 0.8 ÷ 0.000025 ≈ 20100 Hz，約 20.1 kHz。',
    },
    {
      id: 'mlv-tnpc-rating', type: 'choice',
      prompt: 'T 型三階的外管為什麼要擋整個直流電壓？',
      options: [
        { text: '輸出接到另一端時，外管兩端剛好就是直流正端與負端', correct: true },
        { text: '因為 T 型沒有鉗位二極體，尖峰會是 I 型的兩倍', correct: false },
        { text: '因為中點支路的兩顆開關把電壓讓給了外管', correct: false },
      ],
      explanation: '上管一端接正端、一端接輸出。輸出在 N 狀態時接到負端，上管兩端就是整個直流電壓；下管同理。這和尖峰無關，是電路的接法決定的。',
    },
  ],
  'mlv-fc': [
    {
      id: 'mlv-fc-ripple', type: 'number', unit: 'V', answer: fcRipple({ i: 20, d: 0.25, ts: 1 / 25000, c: 50e-6 }), tolerance: 0.1,
      prompt: '三階飛跨電容橋臂，載波相差 180°。負載電流 <b>20 A</b>（一個開關週期內視為固定）、占空比 <b>0.25</b>、開關頻率 <b>25 kHz</b>、飛跨電容 <b>50 µF</b>。電容的峰對峰漣波電壓是多少？',
      hint: '一個週期 40 µs，電容單獨被充電的時間是 0.25 × 40 µs。',
      explanation: '充電時間 10 µs。ΔV = 20 A × 10 µs ÷ 50 µF = 4 V。',
    },
    {
      id: 'mlv-fc-drift', type: 'number', unit: 'ms', answer: 20 / fcDriftRate({ i: 20, d1: 0.26, d2: 0.25, c: 50e-6 }) * 1000, tolerance: 0.1,
      prompt: '沿用上一題。如果外側那一對的占空比其實是 <b>0.26</b>，內側是 0.25，而且沒有主動平衡，也不考慮自然平衡的修正。電容電壓偏移 <b>20 V</b> 需要幾毫秒？',
      hint: '平均電容電流 = 占空比的差 × 負載電流；除以電容值就是每秒漂移幾伏特。',
      explanation: '平均電容電流 0.01 × 20 = 0.2 A，漂移速度 0.2 ÷ 50 µF = 4000 V/s。20 V ÷ 4000 V/s = 5 ms。',
    },
    {
      id: 'mlv-fc-precharge', type: 'choice',
      prompt: '飛跨電容還沒預充（0 V），就把 800 V 的直流電壓加上去。哪些開關有危險？',
      options: [
        { text: '內側那一對，因為它們直接接在電容兩端', correct: false },
        { text: '外側那一對，它們擋的是直流電壓減掉電容電壓', correct: true },
        { text: '四顆平均分擔，每顆 200 V，沒有危險', correct: false },
      ],
      explanation: '外側一對擋 Vdc − Vcf，電容是 0 V 時就是整個 800 V。內側一對擋的是 Vcf，這時反而是 0 V。',
    },
  ],
  'mlv-balance': [
    {
      id: 'mlv-balance-drift', type: 'number', unit: 'V', answer: npDrift({ inp: 1.5, cUp: 1500e-6, cDn: 1500e-6, dt: 0.08 }), tolerance: 0.5,
      prompt: '直流總電壓固定，上下電容各 <b>1500 µF</b>。中點電流的平均值 <b>1.5 A</b>，持續 <b>80 ms</b>，沒有平衡控制。中點電位移動幾伏特？',
      hint: '總電壓固定時，中點看到的是兩顆電容並聯。',
      explanation: '1.5 A × 0.08 s ÷ 3000 µF = 40 V。一顆電容多 40 V，另一顆少 40 V，兩者相差 80 V。',
    },
    {
      id: 'mlv-balance-ripple', type: 'number', unit: 'V', answer: npRippleAmp({ i3: 10, f: 60, cUp: 1000e-6, cDn: 1000e-6 }), tolerance: 0.1,
      prompt: '基本波 <b>60 Hz</b>，中點電流的三倍頻成分振幅 <b>10 A</b>，上下電容各 <b>1000 µF</b>。中點電位的三倍頻脈動振幅（峰值）是多少？',
      hint: '三倍頻是 180 Hz；振幅 = 電流振幅 ÷ (2π × 180 × 兩顆電容相加)。',
      explanation: '10 ÷ (2π × 180 × 0.002) = 10 ÷ 2.262 ≈ 4.42 V，峰對峰約 8.8 V。',
    },
    {
      id: 'mlv-balance-zero', type: 'choice',
      prompt: '零序注入為什麼能調整中點電壓，又不影響負載？',
      options: [
        { text: '三相加同一個偏移量，線電壓不變，但各相停在 O 狀態的時間變了', correct: true },
        { text: '它讓三相電流都變小，所以流進中點的電流跟著變小', correct: false },
        { text: '它把直流電源的總電壓調高，讓比較低的那顆電容充回來', correct: false },
      ],
      explanation: '線電壓是兩相相減，共同的偏移量會消掉。但每一相接到中點的時間比例變了，中點電流的平均值就跟著改變。',
    },
  ],
  'mlv-chb-mmc': [
    {
      id: 'mlv-chb-mmc-feff', type: 'number', unit: 'kHz', answer: chb({ cells: 6, vCell: 700, fsw: 600 }).fEff / 1000, tolerance: 0.05,
      prompt: '串接 H 橋每相 <b>6 個</b>單元，每個開關 <b>600 Hz</b>，單極性調變並使用相移載波。輸出的等效頻率是多少？',
      hint: '單極性調變先乘 2，再乘上單元數。',
      explanation: '2 × 6 × 600 Hz = 7200 Hz = 7.2 kHz。相電壓有 2 × 6 + 1 = 13 階。',
    },
    {
      id: 'mlv-chb-mmc-arm', type: 'number', unit: 'A', answer: mmc({ vdc: 30000, n: 15, idc: 900, iacPk: 800 }).armPeak, tolerance: 5,
      prompt: '模組化多階變流器，直流電流 <b>900 A</b>，交流相電流峰值 <b>800 A</b>，環流的交流成分已被壓到可以忽略。臂電流的峰值是多少？',
      hint: '直流電流平均分給三相；交流電流由上下臂各分一半。',
      explanation: '900 ÷ 3 + 800 ÷ 2 = 300 + 400 = 700 A。',
    },
    {
      id: 'mlv-chb-mmc-sort', type: 'choice',
      prompt: '模組化多階的某一臂需要投入 4 個子模組，此時臂電流的方向會對投入的電容充電。應該挑哪 4 個？',
      options: [
        { text: '電容電壓最高的 4 個', correct: false },
        { text: '電容電壓最低的 4 個', correct: true },
        { text: '上一次沒有被投入的 4 個', correct: false },
      ],
      explanation: '充電時挑最低的，讓它們被充高；放電時挑最高的，讓它們被放低。這樣所有電容電壓會收攏在一起。',
    },
  ],
};

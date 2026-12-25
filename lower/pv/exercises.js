// 下冊 CH05 太陽能變流器的練習題。數值都是教學虛構；lower/tests/pv.test.mjs 以手算值獨立核對。
// prompt / hint / explanation 只使用 <b> 標籤；選項文字不含任何標籤。
import {
  fillFactor, atTemp, powerSlope, oscLoss, stringWindow, boostDuty, leakage,
  islandVoltage, rideThrough, weightedEfficiency, EU_WEIGHTS, zSource,
} from './model.js';

// 串列設計窗的題目共用一組資料
const WINDOW = stringWindow({ n: 27, voc: 48, vmp: 40, betaVoc: -0.0028, betaVmp: -0.0035, tCold: -15, tHot: 75, vMax: 1500, mpptMin: 860 });
// 歐洲效率的題目：各負載點量到的效率（%）
const MEASURED = { 0.05: 90, 0.1: 94, 0.2: 96, 0.3: 97, 0.5: 97.5, 1: 97 };

export const exercises = {
  'pv-curve': [
    {
      id: 'pv-curve-ff', type: 'number', unit: '',
      answer: fillFactor({ voc: 45, isc: 9, vmp: 37, imp: 8.5 }), tolerance: 0.01,
      prompt: '一片模組的開路電壓 <b>45 V</b>、短路電流 <b>9 A</b>，最大功率點在 <b>37 V、8.5 A</b>。填充因子是多少？（寫成小數）',
      hint: '最大功率除以「開路電壓 × 短路電流」。',
      explanation: '最大功率 = 37 × 8.5 = 314.5 W；開路電壓 × 短路電流 = 405 W。314.5 ÷ 405 ≈ 0.777。',
    },
    {
      id: 'pv-curve-voc-hot', type: 'number', unit: 'V',
      answer: atTemp(40, -0.003, 65), tolerance: 0.1,
      prompt: '模組在 25 °C 的開路電壓是 <b>40 V</b>，溫度係數每 °C <b>−0.30%</b>。電池溫度 <b>65 °C</b> 時，開路電壓大約是多少？',
      hint: '先算比 25 °C 高了幾度，再乘上每度的百分比。',
      explanation: '高了 40 °C，下降 40 × 0.30% = 12%。40 × (1 − 0.12) = 35.2 V。',
    },
    {
      id: 'pv-curve-half-sun', type: 'choice',
      prompt: '溫度不變，照度從 1000 W/m² 降到 500 W/m²。曲線的兩個端點怎麼變？',
      options: [
        { text: '短路電流約減半，開路電壓只略為下降', correct: true },
        { text: '開路電壓約減半，短路電流只略為下降', correct: false },
        { text: '短路電流與開路電壓都約減半，功率剩四分之一', correct: false },
      ],
      explanation: '光電流和照度成正比，所以電流減半。開路電壓只跟照度的對數有關，教學模組只從 40 V 降到 38.3 V。',
    },
    {
      id: 'pv-curve-bypass', type: 'choice',
      prompt: '模組的三段電池裡有一段被遮住，旁路二極體正常。功率對電壓的曲線會變成怎樣？',
      options: [
        { text: '出現兩個峰，較高的那個不一定在高電壓那一側', correct: true },
        { text: '仍然只有一個峰，只是整條曲線等比例縮小', correct: false },
        { text: '開路電壓變成零，因為被遮的那一段把整片短路', correct: false },
      ],
      explanation: '大電流時被遮的那一段被旁路，只剩兩段的電壓；小電流時三段都發電。兩種情況各有一個峰，哪個高要看遮得多深。',
    },
  ],
  'pv-mppt': [
    {
      id: 'pv-mppt-slope', type: 'number', unit: 'W/V',
      answer: powerSlope({ v: 28, i: 9.6, didv: -0.15 }), tolerance: 0.1,
      prompt: '工作點在 <b>28 V、9.6 A</b>，剛才的擾動量到 ΔI/ΔV = <b>−0.15 A/V</b>。功率對電壓的斜率 dP/dV 是多少？',
      hint: 'dP/dV = I + V × dI/dV。',
      explanation: '9.6 + 28 × (−0.15) = 9.6 − 4.2 = 5.4 W/V。斜率為正，工作點在峰的左側，要再調高電壓。',
    },
    {
      id: 'pv-mppt-osc', type: 'number', unit: 'W',
      answer: oscLoss({ k: 1.5, step: 2 }), tolerance: 0.1,
      prompt: '峰頂附近的功率可以近似成 Pmp − k × d²，k = <b>1.5 W/V²</b>，d 是離峰頂幾伏特。擾動步階 <b>2 V</b>，穩定後在峰頂與左右各一步之間來回（峰頂、右、峰頂、左）。平均少拿多少功率？',
      hint: '四步裡有兩步在峰頂（損失 0），兩步離峰頂一個步階。',
      explanation: '離峰頂 2 V 時少 1.5 × 2² = 6 W。四步的平均是 (0 + 6 + 0 + 6) ÷ 4 = 3 W，也就是 k × ΔV² ÷ 2。',
    },
    {
      id: 'pv-mppt-ramp', type: 'choice',
      prompt: '照度持續上升時，基本的擾動觀察法為什麼會走偏？',
      options: [
        { text: '不管往哪個方向走，量到的功率都變大，它誤以為方向正確', correct: true },
        { text: '照度上升讓最大功率點電壓大幅下降，步階來不及跟上', correct: false },
        { text: '功率變大時它會自動放大步階，所以越走越遠', correct: false },
      ],
      explanation: '它只比前後兩次的功率。照度造成的增加蓋過了走錯方向造成的減少，判斷就失效，直到偏得夠遠才回頭。',
    },
    {
      id: 'pv-mppt-global', type: 'choice',
      prompt: '部分遮蔭讓曲線出現兩個峰，追蹤停在較低的那一個。哪一個做法有效？',
      options: [
        { text: '定時或在功率突降時掃描整個電壓範圍，再交回爬坡法', correct: true },
        { text: '把擾動步階調小，讓工作點在峰值附近更穩定', correct: false },
        { text: '改用增量電導法，因為它能分辨區域的峰與最高的峰', correct: false },
      ],
      explanation: '擾動觀察與增量電導都只看當地的斜率，在任何一個峰頂斜率都是零。要知道別處有沒有更高的峰，只能掃過去看。',
    },
  ],
  'pv-arch': [
    {
      id: 'pv-arch-nmax', type: 'number', unit: '片',
      answer: WINDOW.nMax, tolerance: 0.4,
      prompt: '模組開路電壓 <b>48 V</b>，溫度係數每 °C <b>−0.28%</b>。當地最低氣溫 <b>−15 °C</b>，系統耐壓 <b>1500 V</b>。一條串列最多串幾片？',
      hint: '先算 −15 °C 時每片的開路電壓，再用耐壓去除，小數無條件捨去。',
      explanation: '比 25 °C 低 40 °C，每片 48 × (1 + 0.0028 × 40) = 53.38 V。1500 ÷ 53.38 = 28.1，最多 28 片。',
    },
    {
      id: 'pv-arch-nmin', type: 'number', unit: '片',
      answer: WINDOW.nMin, tolerance: 0.4,
      prompt: '同一種模組的最大功率點電壓 <b>40 V</b>，溫度係數每 °C <b>−0.35%</b>。電池最高 <b>75 °C</b>，變流器的 MPPT 下限 <b>860 V</b>。一條串列至少串幾片？',
      hint: '先算 75 °C 時每片的 Vmp，再去除 MPPT 下限，小數無條件進位。',
      explanation: '比 25 °C 高 50 °C，每片 40 × (1 − 0.0035 × 50) = 33.0 V。860 ÷ 33.0 = 26.06，至少 27 片。',
    },
    {
      id: 'pv-arch-duty', type: 'number', unit: '',
      answer: boostDuty({ vin: 300, vout: 400 }), tolerance: 0.01,
      prompt: '兩級式變流器的直流鏈是 <b>400 V</b>，串列目前的最大功率點電壓是 <b>300 V</b>。升壓級的責任週期是多少？（寫成小數）',
      hint: '升壓轉換器：輸出 = 輸入 ÷ (1 − D)。',
      explanation: 'D = 1 − 300 ÷ 400 = 0.25。照度或溫度改變時，MPPT 改的就是這個責任週期。',
    },
    {
      id: 'pv-arch-shade', type: 'choice',
      prompt: '屋頂的煙囪每天下午固定遮住串列裡的 2 片。哪一種做法的發電損失最小？',
      options: [
        { text: '每片各自追蹤，例如微型變流器或功率優化器', correct: true },
        { text: '把所有串列並聯，交給一台集中式變流器', correct: false },
        { text: '維持一條串列一個 MPPT，再多串幾片把電壓提高', correct: false },
      ],
      explanation: '被遮的 2 片和其他片的最佳電流不同。每片各自追蹤時，被遮的少發多少就只少那麼多，不會拖累其他片。',
    },
  ],
  'pv-transformerless': [
    {
      id: 'pv-transformerless-avg', type: 'number', unit: 'mA',
      answer: leakage({ cNf: 150, vdc: 360, fsKhz: 20, mode: 'uni' }).hfAvg * 1000, tolerance: 10,
      prompt: '寄生電容 <b>150 nF</b>，直流鏈 <b>360 V</b>，開關頻率 <b>20 kHz</b>。單極性調變讓共模電壓每個週期跳兩次，每次跳直流鏈電壓的一半。假設每次都充放到位，平均絕對漏電流是多少？',
      hint: '每次搬動的電荷是 C × ΔV；每秒跳 2 × fs 次。',
      explanation: '每次跳 180 V，電荷 = 150 nF × 180 V = 27 µC。每秒 40000 次：27 µC × 40000 = 1.08 A = 1080 mA。',
    },
    {
      id: 'pv-transformerless-lf', type: 'number', unit: 'mA',
      answer: leakage({ cNf: 200, vdc: 400, fsKhz: 16, mode: 'fixed' }).lfRms * 1000, tolerance: 0.2,
      prompt: '改用共模電壓固定的架構後，電池板對地只剩半個電網電壓的工頻成分：<b>115 V、50 Hz</b>。寄生電容 <b>200 nF</b> 時，這個漏電流的有效值是多少？',
      hint: '弦波電壓加在電容上：I = 2π × f × C × V。',
      explanation: '2π × 50 × 200 nF × 115 V = 7.2 mA。比上一題小了兩個數量級，但電容變大時它也跟著變大。',
    },
    {
      id: 'pv-transformerless-state', type: 'choice',
      prompt: '全橋的哪一個狀態，會讓共模電壓離開直流鏈電壓的一半？',
      options: [
        { text: '兩個橋臂同時接到直流正端的零狀態', correct: true },
        { text: 'A 接正端、B 接負端，輸出正電壓的狀態', correct: false },
        { text: 'A 接負端、B 接正端，輸出負電壓的狀態', correct: false },
      ],
      explanation: '共模電壓是兩個中點電壓的平均。一高一低時平均是一半；兩個都高時等於整個直流鏈電壓，兩個都低時是零。',
    },
    {
      id: 'pv-transformerless-rain', type: 'choice',
      prompt: '一台無變壓器變流器在下雨的清晨特別容易因殘餘電流過大而停機。最可能的原因是什麼？',
      options: [
        { text: '潮濕讓電池板對地的寄生電容變大，同樣的電壓變化造成更大的電流', correct: true },
        { text: '雨水讓電池板降溫，開路電壓升高到超過系統耐壓', correct: false },
        { text: '照度低讓變流器進入輕載，開關頻率自動變成兩倍', correct: false },
      ],
      explanation: '水膜讓電池片與接地框架之間的電容變大，絕緣電阻也下降。電容電流和電容成正比，所以潮濕時最容易超過門檻。',
    },
  ],
  'pv-grid-code': [
    {
      id: 'pv-grid-code-island', type: 'number', unit: 'V',
      answer: islandVoltage({ v: 230, pInv: 4.4, pLoad: 4.0 }), tolerance: 0.5,
      prompt: '變流器送出 <b>4.4 kW</b>，同一段線路上的電阻性負載在 230 V 時消耗 <b>4.0 kW</b>。電網斷開後變流器維持原功率，電壓會變成多少？',
      hint: '電阻不變，功率和電壓平方成正比。',
      explanation: '230 × √(4.4 ÷ 4.0) = 230 × 1.0488 = 241.2 V。只升了約 5%，一般的電壓窗看不出來，要靠主動偵測。',
    },
    {
      id: 'pv-grid-code-eu', type: 'number', unit: '%',
      answer: weightedEfficiency((load) => MEASURED[load], EU_WEIGHTS), tolerance: 0.05,
      prompt: '一台變流器在 5%、10%、20%、30%、50%、100% 負載的效率依序是 <b>90、94、96、97、97.5、97%</b>。歐洲效率是多少？（權重依序 0.03、0.06、0.13、0.10、0.48、0.20）',
      hint: '每個效率乘上自己的權重，再全部加起來。',
      explanation: '2.70 + 5.64 + 12.48 + 9.70 + 46.80 + 19.40 = 96.72%。50% 負載那一點就佔了將近一半。',
    },
    {
      id: 'pv-grid-code-lvrt', type: 'number', unit: '倍額定',
      answer: rideThrough({ k: 2, dip: 0.4 }).id, tolerance: 0.01,
      prompt: '低電壓穿越時要求無功電流 = <b>2</b> × 電壓跌落比例（教學設定）。電壓跌掉 <b>40%</b>，總電流不能超過額定。有功電流最多是額定的幾倍？',
      hint: '先算無功電流，再用直角三角形：有功² + 無功² = 額定²。',
      explanation: '無功電流 = 2 × 0.4 = 0.8 倍額定。有功電流最多 √(1 − 0.8²) = 0.6 倍額定。',
    },
    {
      id: 'pv-grid-code-ndz', type: 'choice',
      prompt: '「非偵測區」指的是什麼？',
      options: [
        { text: '負載和變流器輸出接近平衡，孤島後電壓與頻率仍留在窗口內的範圍', correct: true },
        { text: '變流器剛啟動、還沒開始監看電壓與頻率的那一段時間', correct: false },
        { text: '電壓驟降時規範允許變流器不必偵測孤島的那一段時間', correct: false },
      ],
      explanation: '被動偵測靠的是電網斷開後電壓或頻率跑出窗口。功率越接近平衡，跑得越少；在某個範圍內完全看不出來。',
    },
  ],
  'pv-zsource': [
    {
      id: 'pv-zsource-link', type: 'number', unit: 'V',
      answer: zSource({ vin: 350, d0: 0.15 }).vLink, tolerance: 2,
      prompt: 'Z 源變流器的輸入是 <b>350 V</b>，直通佔空比 <b>0.15</b>。直流鏈（橋臂）電壓的峰值是多少？',
      hint: '升壓因子 B = 1 ÷ (1 − 2 × D0)。',
      explanation: 'B = 1 ÷ (1 − 0.30) = 1.429。350 × 1.429 = 500 V，這也是每顆開關要承受的電壓。',
    },
    {
      id: 'pv-zsource-vc', type: 'number', unit: 'V',
      answer: zSource({ vin: 350, d0: 0.15 }).vc, tolerance: 2,
      prompt: '同上一題（輸入 <b>350 V</b>、直通佔空比 <b>0.15</b>），Z 源網路裡每顆電容的電壓是多少？',
      hint: 'Vc = (1 − D0) ÷ (1 − 2 × D0) × Vin。',
      explanation: '0.85 ÷ 0.70 × 350 = 425 V。它剛好是輸入電壓與直流鏈峰值的平均：(350 + 500) ÷ 2。',
    },
    {
      id: 'pv-zsource-phase', type: 'number', unit: 'V',
      answer: zSource({ vin: 500, d0: 0.25 }).vPhaseMax, tolerance: 2,
      prompt: '輸入 <b>500 V</b>，用簡單升壓法，直通佔空比 <b>0.25</b>，調變指數取上限。相電壓的峰值最多是多少？',
      hint: '先算 B 與 M = 1 − D0，相電壓峰值 = M × B × Vin ÷ 2。',
      explanation: 'B = 1 ÷ 0.5 = 2，M = 0.75，淨增益 1.5。相電壓峰值 = 1.5 × 500 ÷ 2 = 375 V；不升壓時只有 250 V。',
    },
    {
      id: 'pv-zsource-zero', type: 'choice',
      prompt: '為什麼直通只能放在零向量的時間裡？',
      options: [
        { text: '零向量與直通對負載都是線電壓為零，替換之後有效向量的時間不變', correct: true },
        { text: '只有零向量期間輸入二極體才導通，電感才能從電池板充電', correct: false },
        { text: '有效向量期間直通會讓電容電壓反向，損壞電解電容', correct: false },
      ],
      explanation: '輸出電壓的基波由有效向量的時間決定。直通若佔用有效向量的時間，輸出就會失真，所以它最多只能用完零向量。',
    },
  ],
};

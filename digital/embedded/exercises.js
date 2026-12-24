// 韌體實作章的練習題，格式與判分同 digital/measure/exercises.js。數值都是教學虛構。
// digital/tests/embedded.test.mjs 以手算值獨立核對。
import { bufferBudget, minCycles, acquisition, linkFrame, pageChunks, dmaCycles, sliceLoop, applyMoment } from './model.js';

export const embeddedExercises = {
  'demb-packet': [
    {
      id: 'emb-packet-share', type: 'number', unit: '%', answer: 12 / 16 * 100, tolerance: 0.1,
      prompt: '沿用本節的封包格式。一次送 <b>12</b> 個參數時，內容占整包的百分之幾？',
      hint: '總字數 = 內容 + 4。', explanation: '12 + 4 = 16 個字，12 ÷ 16 = 75%。',
    },
    {
      id: 'emb-packet-order', type: 'choice',
      prompt: '封包的 CRC 通過，電壓設定值是 900 V，但這台教學電源上限是 600 V。該怎麼做？',
      options: [
        { text: '照做，CRC 已經證明資料正確', correct: false },
        { text: '拒絕並回報超出範圍，輸出維持不變', correct: true },
        { text: '要求對方重送同一包', correct: false },
      ],
      explanation: 'CRC 只證明傳輸沒有出錯。對方本來就送了 900，重送還是 900，所以要靠範圍檢查擋下並說明原因。',
    },
  ],
  'demb-dma': [
    {
      id: 'emb-dma-swap', type: 'number', unit: 'µs', answer: bufferBudget({ clockMHz: 10, fifo: 8, threshold: 4, half: 100, worstUs: 0 }).swapUs, tolerance: 0.5,
      prompt: '時脈 10 MHz、每字 16 位元、連續傳送。雙緩衝每塊 <b>100</b> 字，處理一塊的期限是多少？',
      hint: '先算每字時間 16 ÷ 10 MHz。', explanation: '每字 1.6 µs，100 字就是 160 µs。最慢的一次也要小於它。',
    },
  ],
  'demb-dma-chain': [
    {
      id: 'emb-chain-time', type: 'number', unit: 'µs', answer: dmaCycles(40) / 110, tolerance: 0.01,
      prompt: 'DMA 時脈 110 MHz，搬一字要 3 個週期，每批開頭多 1 個週期。一批搬 <b>40</b> 個字要多久？',
      hint: '先算總週期數，再除以時脈。', explanation: '3 × 40 + 1 = 121 個週期，121 ÷ 110 MHz = 1.1 µs。這是沒有別人搶匯流排時的時間。',
    },
    {
      id: 'emb-chain-order', type: 'choice',
      prompt: '輪流制的 DMA 正在搬通道 2，這時通道 1 和通道 4 同時觸發。接下來誰先？',
      options: [
        { text: '通道 1，因為編號最小', correct: false },
        { text: '通道 4，因為從通道 2 往後輪先遇到它', correct: true },
        { text: '兩個通道各搬一字，輪流進行', correct: false },
      ],
      explanation: '輪流制從正在服務的通道往後找：3、4、5、6、1。通道 4 先，通道 1 後。',
    },
  ],
  'demb-link-debug': [
    {
      id: 'emb-link-time', type: 'number', unit: 'ms', answer: 20 * 11 / 19200 * 1000, tolerance: 0.05,
      prompt: '19200 鮑、每個字元 11 位元。<b>20</b> 個字元的回覆要傳多久？',
      hint: '總位元數 ÷ 鮑率 = 秒。', explanation: '20 × 11 = 220 位元，220 ÷ 19200 ≈ 0.01146 s = 11.46 ms。逾時只設 10 ms 就會每次失敗。',
    },
    {
      id: 'emb-link-layer', type: 'choice',
      prompt: '送一次詢問後：收到位元組增加、正確封包增加、送出位元組也增加，但電腦仍顯示沒有回覆。先查哪裡？',
      options: [
        { text: '板子的接收腳位', correct: false },
        { text: '板子送出的線路，以及電腦的接收與逾時設定', correct: true },
        { text: 'CRC 的高低位元組順序', correct: false },
      ],
      explanation: '前三站都動了，表示板子有收到、看懂，也送出去了。剩下最後一站：回程線路和電腦端。',
    },
  ],
  'demb-spi-slave': [
    {
      id: 'emb-spi-gap', type: 'number', unit: 'µs', answer: 14 + 4 + 5, tolerance: 0.1,
      prompt: '主迴圈最久 <b>14 µs</b> 才輪到通訊，處理並放好答案要 4 µs，另外想留 5 µs 餘裕。兩筆之間的空檔要設多少？',
      hint: '最壞等待 + 處理 + 餘裕。', explanation: '14 + 4 + 5 = 23 µs。用最壞情況算，不用平均。',
    },
    {
      id: 'emb-spi-shift', type: 'choice',
      prompt: '從機看不懂某一個問題，於是什麼都沒有放進送出緩衝。接下來會怎樣？',
      options: [
        { text: '只有那一題沒有答案，下一題照常', correct: false },
        { text: '送出和收到的筆數不再相等，答案可能對錯題', correct: true },
        { text: '主機會自動等到從機放好答案', correct: false },
      ],
      explanation: '一問一答靠筆數對齊。看不懂也要放一筆「看不懂」的答案，順序才不會亂。',
    },
  ],
  'demb-fast-link': [
    {
      id: 'emb-link-frame', type: 'number', unit: 'µs', answer: linkFrame({ words: 8, lanes: 2, clockMHz: 20 }).us, tolerance: 0.02,
      prompt: '沿用本節的框架格式。時脈 20 MHz、兩條資料線、每框架 <b>8</b> 個字，傳一個框架要多久？',
      hint: '邊緣數 = 24 + (16 + 16 × 字數) ÷ 線數，每個邊緣 25 ns。', explanation: '24 + (16 + 128) ÷ 2 = 96 個邊緣，96 × 25 ns = 2.4 µs。',
    },
  ],
  'demb-ring': [
    {
      id: 'emb-ring-arrival', type: 'number', unit: 'µs', answer: 1 + 4 * 1.5 + 3 * 0.5, tolerance: 0.05,
      prompt: '主機在 1 µs 開始送，每個框架 1.5 µs，每站處理 0.5 µs。第 <b>4</b> 台從機在何時收完？',
      hint: '經過 4 段傳送，但只經過前 3 台的處理。', explanation: '1 + 4 × 1.5 + 3 × 0.5 = 8.5 µs。',
    },
  ],
  'demb-multicore': [
    {
      id: 'emb-core-seq', type: 'number', unit: '', answer: (3 - 65534) & 0xffff, tolerance: 0.01,
      prompt: '16 位元序號，舊的是 <b>65534</b>，新的是 <b>3</b>。相減並取 16 位元後是多少？',
      hint: '在 65536 繞回：65534 → 65535 → 0 → …', explanation: '3 − 65534 + 65536 = 5，大於 0 且小於 32768，所以是較新的命令。',
    },
  ],
  'demb-slice': [
    {
      id: 'emb-slice-chunk', type: 'number', unit: '筆', answer: (45 - 15) / 0.6, tolerance: 0.4,
      prompt: '通訊最多等 <b>45 µs</b>，其他工作要 15 µs，每筆檢查 0.6 µs。每段最多幾筆？',
      hint: '先算還剩多少時間給長工作。', explanation: '45 − 15 = 30 µs；30 ÷ 0.6 = 50 筆。實際要再少一點，留下餘裕。',
    },
    {
      id: 'emb-slice-total', type: 'number', unit: 'ms', answer: sliceLoop({ total: 2000, itemUs: 0.6, otherUs: 15, chunk: 25 }).totalUs / 1000, tolerance: 0.02,
      prompt: '承上，共 <b>2000</b> 筆，實際每段做 <b>25</b> 筆。全部完成要幾毫秒？',
      hint: '圈數 × 一圈時間。', explanation: '2000 ÷ 25 = 80 圈；一圈 15 + 15 = 30 µs；80 × 30 = 2400 µs = 2.4 ms。',
    },
  ],
  'demb-done': [
    {
      id: 'emb-done-second', type: 'number', unit: 'µs', answer: applyMoment({ writeUs: 66, wait: 2 }).believeUs, tolerance: 0.5,
      prompt: '沿用本節：每 32 µs 開始傳一筆，傳送 5 µs。在 <b>66 µs</b> 寫入新值並清除旗標，第 2 次完成在第幾微秒？',
      hint: '64 µs 開始的那一筆還在傳。', explanation: '第 1 次在 69 µs，是舊值；96 µs 開始的那一筆帶新值，101 µs 完成。',
    },
    {
      id: 'emb-done-layer', type: 'choice',
      prompt: '設定、允許、送出、已套用都是 60 V，量到的卻一直是 48 V。先查哪裡？',
      options: [
        { text: '通訊封包有沒有送到', correct: false },
        { text: '功率級、量測或負載', correct: true },
        { text: '設定值的上下限', correct: false },
      ],
      explanation: '前四站都一致，表示命令一路到了硬體。第一個不同出現在量測，所以從輸出端往回查。',
    },
  ],
  'demb-sdram': [
    {
      id: 'emb-sdram-cycles', type: 'number', unit: '週期', answer: minCycles(50, 12), tolerance: 0.01,
      prompt: '時脈週期 12 ns，某項規格至少要 <b>50 ns</b>。最少設幾個週期？',
      hint: '「至少」的規格要無條件進位。', explanation: '50 ÷ 12 ≈ 4.17，進位成 5 個週期，也就是 60 ns。4 個只有 48 ns，不夠。',
    },
    {
      id: 'emb-sdram-col', type: 'number', unit: '位元', answer: 24 - 2 - 13, tolerance: 0.01,
      prompt: '記憶體共 16M 字（2 的 24 次方），4 個區塊、列位址 <b>13</b> 位元。行位址是幾位元？',
      hint: '4 個區塊用掉 2 位元。', explanation: '24 − 2 − 13 = 9 位元，一列有 512 字。',
    },
  ],
  'demb-flash': [
    {
      id: 'emb-flash-pages', type: 'number', unit: '次', answer: pageChunks(200, 700, 256).length, tolerance: 0.01,
      prompt: '每頁 256 位元組。從位址 200 開始寫 <b>700</b> 位元組，至少要分成幾次寫入？',
      hint: '第一次只能寫到位址 255。', explanation: '56 + 256 + 256 + 132 = 700，共 4 次。',
    },
    {
      id: 'emb-flash-power', type: 'choice',
      prompt: '設定值只存在一個區塊。更新時先抹除、再寫入，剛抹除完就斷電。下次開機會怎樣？',
      options: [
        { text: '讀到舊設定，因為新設定還沒寫入', correct: false },
        { text: '新舊設定都沒有，只能用預設值', correct: true },
        { text: '記憶體會自動恢復成抹除前的內容', correct: false },
      ],
      explanation: '抹除當下舊資料就消失了。用兩個區塊輪流存，新的寫好並驗證之前不碰舊的，才會永遠留有一份可用。',
    },
  ],
  'demb-acq': [
    {
      id: 'emb-acq-window', type: 'number', unit: 'ns', answer: acquisition({ rKohm: 5, windowNs: 0 }).neededNs, tolerance: 4,
      prompt: '訊號源內阻 <b>5 kΩ</b>、取樣電容 10 pF、12 位元 ADC。誤差要小於半格，取樣窗至少多長？（ln 8192 ≈ 9.01）',
      hint: '時間常數 = 5 kΩ × 10 pF。', explanation: '時間常數 50 ns，50 × 9.01 ≈ 451 ns。',
    },
  ],
  'demb-output-cal': [
    {
      id: 'emb-cal-inverse', type: 'number', unit: 'V', answer: 10 + (25 - 9.8) / (39.4 - 9.8) * 30, tolerance: 0.02,
      prompt: '設定 10 V 量到 9.8 V，設定 40 V 量到 39.4 V。想得到 <b>25 V</b>，應設定多少？',
      hint: '在量到的 9.8 與 39.4 之間找 25 的位置，再換回設定值。', explanation: '(25 − 9.8) ÷ (39.4 − 9.8) ≈ 0.5135，10 + 0.5135 × 30 ≈ 25.41 V。',
    },
  ],
  'demb-hrpwm': [
    {
      id: 'emb-hrpwm-steps', type: 'number', unit: '步', answer: 0.3 * 5000 / 125, tolerance: 0.1,
      prompt: '計數器每格 5 ns，實際量到每個微調步 125 ps。想要的脈寬是 100.3 格，小數部分要走幾步？',
      hint: '先算每格有幾步。', explanation: '5000 ÷ 125 = 40 步，0.3 × 40 = <b>12</b> 步。',
    },
  ],
  'demb-wave-core': [
    {
      id: 'emb-wave-off', type: 'number', unit: 'ms', answer: 90 / 3 + 15, tolerance: 0.1,
      prompt: '輸出幅度 90 V、下降速率 3 V/ms、關閉延遲 15 ms。正常關機共需多久？',
      hint: '先算降到 0 的時間，再加延遲。', explanation: '90 ÷ 3 = 30 ms，再加 15 ms，共 45 ms。',
    },
  ],
  'demb-bringup': [
    {
      id: 'emb-bringup-energy', type: 'number', unit: 'J', answer: 0.5 * 220e-6 * 300 ** 2, tolerance: 0.05,
      prompt: '220 µF 電容充到 <b>300 V</b>，儲存多少能量？',
      hint: 'E = ½ × C × V²。', explanation: '0.5 × 220 × 10⁻⁶ × 90000 = 9.9 J。',
    },
  ],
  'demb-bench': [
    {
      id: 'emb-bench-alias', type: 'number', unit: 'Hz', answer: Math.abs(20.5 - 2 * 10), tolerance: 0.004,
      prompt: '每秒讀 10 次，實際訊號是 <b>20.5 Hz</b>。畫出來看起來像幾 Hz？',
      hint: '找最接近 20.5 的 10 的倍數。', explanation: '|20.5 − 20| = 0.5 Hz，看起來是很慢的波，其實是假象。',
    },
  ],
};

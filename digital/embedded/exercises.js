// 韌體實作章的練習題，格式與判分同 digital/measure/exercises.js。數值都是教學虛構。
// digital/tests/embedded.test.mjs 以手算值獨立核對。
import { bufferBudget, minCycles, acquisition } from './model.js';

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
  'demb-multicore': [
    {
      id: 'emb-core-seq', type: 'number', unit: '', answer: (3 - 65534) & 0xffff, tolerance: 0.01,
      prompt: '16 位元序號，舊的是 <b>65534</b>，新的是 <b>3</b>。相減並取 16 位元後是多少？',
      hint: '在 65536 繞回：65534 → 65535 → 0 → …', explanation: '3 − 65534 + 65536 = 5，大於 0 且小於 32768，所以是較新的命令。',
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

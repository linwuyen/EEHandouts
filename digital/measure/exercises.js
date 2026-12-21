// 量測鏈練習題。純資料與判分函式，不碰 DOM，可在 Node 直接測試。
// 計算題的標準答案由 math.js 算出；digital/tests/exercises.test.mjs 另用手算值獨立核對。
// 數值都是教學虛構例，不是任何設備的規格或實測。
import { sineMetrics, threePoint, mergedRms, windowMetrics, centeredLoadCurrent } from './math.js';

const calPoints = { rNeg: -10000, r0: 0, rPos: 10000, yNeg: -100, y0: 0, yPos: 102 };
const dc = (n, value) => Array(n).fill(value);

export const exercises = {
  'dmeas-first-test': [
    {
      id: 'start-dc-vrms',
      type: 'number',
      prompt: '沿用本節 DC 測試的係數（電壓 0.2 V/count、電流 0.1 A/count、offset 都是 0）。若 8 筆的電壓 raw 都改成 <b>15</b>、電流 raw 都改成 <b>20</b>，Vrms 是多少？',
      unit: 'V',
      answer: windowMetrics(dc(8, 0.2 * 15), dc(8, 0.1 * 20)).vrms,
      tolerance: 0.001,
      hint: '先把 raw 換成每筆的 V。8 筆都一樣時，RMS 等於那個不變的值。',
      explanation: 'v = 0.2 × 15 = 3 V。每筆都是 3 V，所以 Σv² ÷ N = 9，開根號得 3 V。純直流的總 RMS 不是 0。',
    },
    {
      id: 'start-dc-power',
      type: 'number',
      prompt: '承上題，同一窗的有功功率 P 是多少？',
      unit: 'W',
      answer: windowMetrics(dc(8, 0.2 * 15), dc(8, 0.1 * 20)).p,
      tolerance: 0.001,
      hint: 'i = 0.1 × 20。P 是每筆 v × i 的平均。',
      explanation: 'i = 0.1 × 20 = 2 A，每筆 v × i = 3 × 2 = 6 W，平均仍是 6 W。此時 S = 3 × 2 = 6 VA，PF = 1。',
    },
    {
      id: 'start-exit-code',
      type: 'choice',
      prompt: '你在終端機執行測試腳本，畫面顯示「找不到命令」；接著查詢「上一個程式的結束碼」得到 <code>0</code>。可以判定測試通過嗎？',
      options: [
        { text: '可以，結束碼 0 就是通過', correct: false },
        { text: '不行，測試程式根本沒啟動，0 可能是更早的程式留下的舊值', correct: true },
        { text: '可以，只要沒有出現 assertion failed', correct: false },
      ],
      explanation: '結束碼只記錄上一個「有啟動」的外部程式。測試沒啟動時要先處理環境，並以測試自己印出的明確 PASS 訊息與筆數作為證據。',
    },
  ],
  'dmeas-pipeline': [
    {
      id: 'signal-window-500',
      type: 'number',
      prompt: '教學虛構量測鏈的取樣率是 50 kHz。若一窗改成 <b>500</b> 筆，一窗涵蓋多少時間？',
      unit: 'ms',
      answer: 500 / 50000 * 1000,
      tolerance: 0.001,
      hint: '筆數 ÷ 每秒筆數 = 秒；再乘 1000 換成 ms。',
      explanation: '500 ÷ 50000 = 0.01 s = 10 ms，是 50 Hz 的半個週期。這是設定推算，不代表硬體每筆都準時。',
    },
    {
      id: 'signal-interrupt-interval',
      type: 'number',
      prompt: '某控制中斷設定為 <b>96 kHz</b>。相鄰兩次中斷相隔幾 µs？（取到小數第二位）',
      unit: 'µs',
      answer: 1 / 96000 * 1e6,
      tolerance: 0.006,
      hint: '間隔 = 1 ÷ 頻率。1 秒 = 1,000,000 µs。',
      explanation: '1 ÷ 96000 ≈ 0.0000104167 s ≈ 10.42 µs。50 kHz 則是 20 µs。',
    },
    {
      id: 'signal-ring-guard',
      type: 'number',
      prompt: '環形暫存區有 512 frames，guard 預留 16 frames，取樣率 50 kHz。CPU 最長可以多久沒有服務，資料才會進入被覆寫的風險？',
      unit: 'ms',
      answer: (512 - 16) / 50000 * 1000,
      tolerance: 0.001,
      hint: '可用的 frames = 512 − 16；每個 frame 間隔 20 µs。',
      explanation: '(512 − 16) ÷ 50000 = 0.00992 s = 9.92 ms。這是保護邊界，不是每筆運算可用的時間預算。',
    },
  ],
  'dmeas-accumulate': [
    {
      id: 'power-merge-rms',
      type: 'number',
      prompt: '兩個視窗：第一窗 RMS = 2 V、100 筆；第二窗 RMS = 4 V、300 筆。合併後的 RMS 是多少？（取到小數第二位）',
      unit: 'V',
      answer: mergedRms([{ rms: 2, n: 100 }, { rms: 4, n: 300 }]),
      tolerance: 0.006,
      hint: '先還原各窗的均方值 × 筆數，加總後除以總筆數，再開根號。',
      explanation: '(2² × 100 + 4² × 300) ÷ 400 = 13，√13 ≈ 3.61 V。直接平均 (2 + 4) ÷ 2 = 3 V 是錯的。',
    },
  ],
  'dmeas-calibration': [
    {
      id: 'cal-negative-side',
      type: 'number',
      prompt: '使用本節示例三點（−10000 → −100 V、0 → 0 V、10000 → 102 V）。raw = <b>−4000</b> 時，校正後是多少 V？',
      unit: 'V',
      answer: threePoint(-4000, calPoints).value,
      tolerance: 0.001,
      hint: 'raw 小於 r₀，用負段斜率 (0 − (−100)) ÷ (0 − (−10000))。',
      explanation: '負段斜率 = 100 ÷ 10000 = 0.01 V/count，y = 0 + 0.01 × (−4000) = −40 V。',
    },
    {
      id: 'cal-positive-side',
      type: 'number',
      prompt: '同一組三點，raw = <b>6000</b> 時是多少 V？',
      unit: 'V',
      answer: threePoint(6000, calPoints).value,
      tolerance: 0.001,
      hint: '正段斜率 = (102 − 0) ÷ (10000 − 0)。',
      explanation: '正段斜率 = 0.0102 V/count，y = 0.0102 × 6000 = 61.2 V。若誤用負段斜率會得到 60 V。',
    },
  ],
  'dmeas-branch': [
    {
      id: 'cal-centered-load',
      type: 'number',
      prompt: 'Fs = 50 kHz，v[n−2] = 4.98 V、v[n−1] = 5.00 V、v[n] = 5.02 V。G = 0.002 S、C = 2 µF，中間那筆 shunt 電流 = 0.214 A。負載電流 i_load[n−1] 是多少？',
      unit: 'A',
      answer: centeredLoadCurrent({ vPrev2: 4.98, vPrev1: 5, vNow: 5.02, fs: 50000, g: 0.002, c: 2e-6, iShunt: 0.214 }).iLoad,
      tolerance: 0.0005,
      hint: '斜率 =（右 − 左）÷（2 ÷ Fs）＝（右 − 左）÷ 40 µs；再扣 G × v[n−1] 與 C × 斜率。',
      explanation: '斜率 = 0.04 ÷ 0.00004 = 1000 V/s；G·v = 0.002 × 5 = 0.010 A；C·dv/dt = 0.000002 × 1000 = 0.002 A；i_load = 0.214 − 0.010 − 0.002 = 0.202 A。',
    },
  ],
  'dmeas-power': [
    {
      id: 'power-30deg',
      type: 'number',
      prompt: '理想正弦波：電壓峰值 200 V、電流峰值 5 A、相位差 30°。有功功率 P 是多少？（取到小數第一位）',
      unit: 'W',
      answer: sineMetrics(200, 5, 30).p,
      tolerance: 0.06,
      hint: 'Vrms = 200 ÷ √2，Irms = 5 ÷ √2，P = Vrms × Irms × cos φ。',
      explanation: 'S = (200 ÷ √2) × (5 ÷ √2) = 500 VA；P = 500 × cos 30° ≈ 433.0 W。可以把參數輸入上方實驗室核對。',
    },
    {
      id: 'power-120deg-pf',
      type: 'number',
      prompt: '同樣的波形，相位差改成 120°。PF 是多少？',
      unit: '',
      answer: sineMetrics(200, 5, 120).pf,
      tolerance: 0.001,
      hint: '理想正弦、整週期時 PF = cos φ，而且保留正負號。',
      explanation: 'cos 120° = −0.5。負號表示依此方向定義的能量方向相反，不要截成 0。',
    },
  ],
  'dmeas-evidence': [
    {
      id: 'verify-host-scope',
      type: 'choice',
      prompt: '主機端（電腦上）的量測核心測試全部通過。這最多能證明什麼？',
      options: [
        { text: '指定測資下，公式與狀態轉移的程式寫對了', correct: true },
        { text: '板上 ADC 已達到精度要求', correct: false },
        { text: '50 kHz 下連續取樣不會漏樣', correct: false },
      ],
      explanation: '主機端測試回答的是公式與狀態。漏樣要靠板上時序量測，精度要和獨立參考比較。',
    },
    {
      id: 'verify-units',
      type: 'choice',
      prompt: '係數表仍是預設值 gain = 1、offset = 0，結果的有效性旗標標示「尚未校正」。畫面上的 Vrms 欄位顯示 1500，它的單位是？',
      options: [
        { text: 'V，欄位名稱已經寫 Vrms', correct: false },
        { text: '仍在 count 域，要先確認係數、檔位與有效性', correct: true },
        { text: 'mV，因為數字太大', correct: false },
      ],
      explanation: 'gain = 1、offset = 0 時沒有做物理換算。要確認係數來源、檔位與 validity，才能判定 V／A／W。',
    },
    {
      id: 'verify-first-step',
      type: 'choice',
      prompt: '測試執行了，但某個 RMS 算出的值和預期不同。第一步應該先做什麼？',
      options: [
        { text: '先上板量測，看實際硬體是否正確', correct: false },
        { text: '調整容差，讓測試通過', correct: false },
        { text: '固定失敗案例的輸入，用獨立手算值比單位、符號、N 與時間對齊', correct: true },
      ],
      explanation: '先把問題縮到單一公式與單一輸入。上板會同時引入時序與硬體變因；改容差只是掩蓋差異。',
    },
  ],
  'dmeas-roadmap': [
    {
      id: 'roadmap-order',
      type: 'choice',
      prompt: '想開始做「B · 逐筆校正」之前，哪一個階段應該先完成？',
      options: [
        { text: 'F · 目標建置', correct: false },
        { text: 'A · 係數身份：單位、三點資料、驗證與 generation', correct: true },
        { text: 'G · 實際精度', correct: false },
      ],
      explanation: '逐筆校正要用到係數。係數的單位、適用檔位與失效行為沒定義清楚，後面的計算就沒有可信的輸入。',
    },
    {
      id: 'roadmap-generation',
      type: 'choice',
      prompt: '連續讀取 P、S、PF 三個欄位時，校正 generation 都相同。這能證明三個值來自同一個統計窗嗎？',
      options: [
        { text: '可以，generation 相同代表同一批資料', correct: false },
        { text: '不能，同一版係數可用於很多窗；需要結果序號或整批快照', correct: true },
      ],
      explanation: '校正 generation 只辨識係數版本。跨欄位的一致讀取需要另外的結果序號或快照規則。',
    },
  ],
};

/** 接受全形數字、Unicode 負號、千分位逗號與單位文字。無法解析時回傳 null。 */
export function parseNumber(input) {
  const text = String(input ?? '')
    .replace(/[０-９．－＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[−–—]/g, '-')
    .replace(/[,\s]/g, '')
    .replace(/[a-zA-Zµ°Ω%]+$/u, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** 回傳 'correct' | 'wrong' | 'invalid'。 */
export function checkAnswer(exercise, input) {
  if (exercise.type === 'choice') {
    const option = exercise.options[Number(input)];
    if (!option) return 'invalid';
    return option.correct ? 'correct' : 'wrong';
  }
  const value = parseNumber(input);
  if (value === null) return 'invalid';
  return Math.abs(value - exercise.answer) <= exercise.tolerance ? 'correct' : 'wrong';
}

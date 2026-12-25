// 並聯、同步與輸出波形章的練習題。數值都是教學虛構。
// 計算題的 answer 用 model.js 的函式或算式寫出；digital/tests/sync.test.mjs 以手算值獨立核對。
// prompt / hint / explanation 只允許 <b> 這一種標籤。
import {
  droopShare, cplIncrementalOhm, closeInrush, windowTimeS, pllGains, holdoverDriftDeg, fluxAtClose, stopWaitMs,
  triggerSkew, loopDelayUs, phaseLossDeg, maxCrossoverHz, peakNeeded, maxRmsFor, tableStats, waveTable,
  compileSequence, minRampTicks, iirDeadCounts, iirTauMs,
} from './model.js';

export const exercises = {
  'dsync-droop': [
    {
      id: 'dsync-droop-share', type: 'number', unit: 'A',
      answer: droopShare({ v1: 48, v2: 48.2, rd1: 0.02, rd2: 0.02, load: 20 }).i2, tolerance: 0.1,
      prompt: '兩台並聯，下垂電阻都是 <b>20 mΩ</b>。第一台設定 48.0 V，第二台 <b>48.2 V</b>，負載 <b>20 A</b>。第二台出多少電流？',
      hint: '兩台接在同一個節點上，下垂電阻相同時，電流差等於設定電壓差除以一個下垂電阻。',
      explanation: '電流差 = 0.2 V ÷ 20 mΩ = 10 A。兩台合計 20 A，所以是 5 A 與 15 A；設定較高的第二台出 15 A。',
    },
    {
      id: 'dsync-droop-circ', type: 'number', unit: 'A',
      answer: droopShare({ v1: 48, v2: 48.2, rd1: 0.02, rd2: 0.02, load: 0 }).circulating, tolerance: 0.05,
      prompt: '同樣兩台（下垂電阻各 <b>20 mΩ</b>，設定差 <b>0.2 V</b>），把負載完全拿掉。兩台之間的環流是多少？',
      hint: '沒有負載時，電流只能從一台流進另一台，路上經過兩顆下垂電阻。',
      explanation: '環流 = 0.2 V ÷ (20 mΩ + 20 mΩ) = 5 A。第二台送出 5 A，第一台吸進 5 A。',
    },
    {
      id: 'dsync-droop-cpl', type: 'number', unit: 'Ω',
      answer: cplIncrementalOhm({ v: 48, p: 960 }), tolerance: 0.05,
      prompt: '恆功率負載在 <b>48 V</b> 抽 <b>960 W</b>。它在這個工作點的增量電阻是多少？請連正負號一起填。',
      hint: '先算電流，再用 dV/dI = −V/I。',
      explanation: 'I = 960 ÷ 48 = 20 A；增量電阻 = −48 ÷ 20 = −2.4 Ω。負號代表電壓下降時電流反而上升。',
    },
    {
      id: 'dsync-droop-why', type: 'choice',
      prompt: '把下垂電阻調大，會同時發生哪兩件事？',
      options: [
        { text: '均流變好，但負載端電壓隨負載掉得更多', correct: true },
        { text: '均流變好，負載端電壓也變得更穩', correct: false },
        { text: '均流變差，但負載端電壓變得更穩', correct: false },
      ],
      explanation: '下垂就是故意讓電壓隨電流下降。斜率越大，設定誤差越不重要，代價是穩壓變差。',
    },
  ],
  'dsync-close': [
    {
      id: 'dsync-close-inrush', type: 'number', unit: 'A',
      answer: closeInrush({ v1: 230, v2: 230, thetaDeg: 10, zLoop: 1 }).amps, tolerance: 0.5,
      prompt: '兩台都是 <b>230 V</b>，合閘瞬間相位差 <b>10°</b>，迴路阻抗 <b>1 Ω</b>。衝擊電流（有效值）大約是多少？',
      hint: '電壓差 = 2 × V × sin(相位差的一半)，再除以迴路阻抗。',
      explanation: 'ΔV = 2 × 230 × sin 5° = 40.1 V；40.1 V ÷ 1 Ω ≈ 40.1 A，大約是額定 13 A 的三倍。',
    },
    {
      id: 'dsync-close-window', type: 'number', unit: 'ms',
      answer: windowTimeS({ thetaDeg: 2, dfHz: 0.1 }) * 1000, tolerance: 1,
      prompt: '只允許在相位差 <b>±2°</b> 以內合閘，兩台的頻率差是 <b>0.1 Hz</b>。相位差每次經過 0° 時，在窗內停留多少毫秒？',
      hint: '頻率差 0.1 Hz 代表相位每秒滑動 36°；窗的寬度是 4°。',
      explanation: 't = 2 × 2° ÷ (360° × 0.1 Hz) = 4 ÷ 36 = 0.111 s，也就是 111 ms。',
    },
    {
      id: 'dsync-close-freq', type: 'choice',
      prompt: '相位窗內的停留時間只有 11 ms，繼電器的動作時間是 15 ms。最合理的作法是什麼？',
      options: [
        { text: '命令發早一點就好，不必理會頻率差', correct: false },
        { text: '先把兩台的頻率拉近，讓窗變長再合閘', correct: true },
        { text: '把允許的相位窗放寬到 ±10° 再直接合閘', correct: false },
      ],
      explanation: '窗比動作時間短時，動作時間稍有變動就會合在窗外。放寬相位窗等於接受更大的衝擊電流；縮小頻率差才是對的方向。',
    },
  ],
  'dsync-pll': [
    {
      id: 'dsync-pll-kick', type: 'number', unit: 'Hz',
      answer: pllGains({ fnHz: 2, zeta: 0.707 }).kp * 30 / 360, tolerance: 0.03,
      prompt: '鎖相迴路的自然頻率 <b>2 Hz</b>、阻尼比 <b>0.707</b>，相位誤差以圈為單位。外部相位突然跳 <b>30°</b>，比例項立刻要求多少 Hz 的頻率修正？',
      hint: 'Kp = 2 × ζ × ωn，ωn = 2π × 2 Hz；30° 是 30/360 圈。',
      explanation: 'ωn = 12.57 rad/s，Kp = 2 × 0.707 × 12.57 = 17.8；17.8 × (30 ÷ 360) = 1.48 Hz。',
    },
    {
      id: 'dsync-pll-holdover', type: 'number', unit: '°',
      answer: holdoverDriftDeg({ dfHz: 0.002, seconds: 60 }), tolerance: 0.5,
      prompt: '外部訊號消失，輸出保持最後的頻率。這個頻率和真正的外部頻率差 <b>0.002 Hz</b>。<b>60 秒</b>後，相位偏了幾度？',
      hint: '每秒偏移 360° × 頻率差。',
      explanation: '360° × 0.002 Hz × 60 s = 43.2°。保持只能讓偏移變慢，不能讓它消失。',
    },
    {
      id: 'dsync-pll-bandwidth', type: 'choice',
      prompt: '外部同步訊號上有明顯的過零抖動，輸出的頻率跟著忽快忽慢。應該怎麼調整？',
      options: [
        { text: '提高迴路頻寬，讓輸出跟得更緊', correct: false },
        { text: '降低迴路頻寬，並接受鎖定變慢', correct: true },
        { text: '改成每次過零就把相位歸零', correct: false },
      ],
      explanation: '比頻寬慢的變化會被跟著走，比頻寬快的才會被濾掉。頻寬降低，抖動進不來，代價是追得慢。',
    },
  ],
  'dsync-phase': [
    {
      id: 'dsync-phase-flux', type: 'number', unit: '倍',
      answer: fluxAtClose({ alphaDeg: 60 }).peak, tolerance: 0.02,
      prompt: '變壓器沒有剩磁，在電壓相位 <b>60°</b> 時投入。磁通峰值是穩態峰值的幾倍？',
      hint: '磁通偏移 = cos(投入角)；峰值 = 1 + |偏移|。',
      explanation: 'cos 60° = 0.5，所以磁通峰值 = 1 + 0.5 = 1.5 倍。在 90° 投入才沒有偏移。',
    },
    {
      id: 'dsync-phase-wait', type: 'number', unit: 'ms',
      answer: stopWaitMs({ nowDeg: 100, stopDeg: 90, fHz: 50 }), tolerance: 0.1,
      prompt: '輸出 <b>50 Hz</b>，停止相位設 <b>90°</b>。收到關閉命令時相位在 <b>100°</b>，要等多少毫秒才關？',
      hint: '已經過了 90°，要等下一次：還要走 350°。',
      explanation: '350° ÷ 360° × 20 ms = 19.4 ms。剛錯過目標角度時，等待接近一整個週期。',
    },
    {
      id: 'dsync-phase-cap', type: 'choice',
      prompt: '負載是整流器加上一顆大電容，電容一開始沒有電。輸出從哪個相位開始，湧浪電流最小？',
      options: [
        { text: '0°，電壓從零開始上升', correct: true },
        { text: '90°，和變壓器一樣從峰值開始', correct: false },
        { text: '任何角度都一樣，電容不看相位', correct: false },
      ],
      explanation: '電容上的電壓不能瞬間改變。在峰值投入，等於把 325 V 直接接到 0 V 的電容上，電流只受線阻限制；從過零開始，電容電壓可以跟著輸出一起上升。',
    },
  ],
  'dsync-multi': [
    {
      id: 'dsync-multi-phase', type: 'number', unit: '°',
      answer: triggerSkew({ tsUs: 50, propUs: 0.5, units: 3, fHz: 400 }).phaseDeg, tolerance: 0.1,
      prompt: '三台串接同一條觸發線，控制週期 <b>50 µs</b>，觸發每經過一台延遲 <b>0.5 µs</b>。輸出 <b>400 Hz</b> 時，最大的相位誤差是幾度？',
      hint: '時間差 = 一個控制週期 + 兩段傳遞延遲；相位 = 360° × 頻率 × 時間差。',
      explanation: 'Δt = 50 + 2 × 0.5 = 51 µs；360° × 400 Hz × 51 µs = 7.34°。',
    },
    {
      id: 'dsync-multi-budget', type: 'number', unit: 'µs',
      answer: 1 / (360 * 400) * 1e6, tolerance: 0.1,
      prompt: '輸出 <b>400 Hz</b>，希望各台的相位誤差不超過 <b>1°</b>。觸發的時間差最多可以是多少微秒？',
      hint: '把相位誤差的式子倒過來：Δt = 相位 ÷ (360° × 頻率)。',
      explanation: '1° ÷ (360° × 400 Hz) = 6.94 µs。比 50 µs 的控制週期小得多，所以各台的控制週期本身也要對齊。',
    },
    {
      id: 'dsync-multi-abort', type: 'choice',
      prompt: '四台準備同步啟動。三台回報備妥，第四台過了期限還沒有回報。主控端應該怎麼做？',
      options: [
        { text: '先觸發已經備妥的三台', correct: false },
        { text: '繼續等，直到第四台回報為止', correct: false },
        { text: '當成失敗，對四台都送出取消', correct: true },
      ],
      explanation: '沒有回報和回報失敗一樣處理。一直等會讓三台握著未生效的設定停在備妥；先跑三台則讓系統進入沒有人設計過的狀態。',
    },
  ],
  'dsync-two-board': [
    {
      id: 'dsync-two-board-loss', type: 'number', unit: '°',
      answer: phaseLossDeg({ fcHz: 1000, delayUs: loopDelayUs({ waitUs: 25, linkUs: 20, calcUs: 50, pwmUs: 25 }) }), tolerance: 0.3,
      prompt: '取樣等待 <b>25 µs</b>、傳輸 <b>20 µs</b>、計算 <b>50 µs</b>、PWM 更新等效 <b>25 µs</b>。交越頻率 <b>1 kHz</b> 時，延遲吃掉幾度相位？',
      hint: '先把四段加起來，再用 360° × 頻率 × 延遲。',
      explanation: '合計 120 µs；360° × 1000 Hz × 120 µs = 43.2°。',
    },
    {
      id: 'dsync-two-board-fc', type: 'number', unit: 'Hz',
      answer: maxCrossoverHz({ budgetDeg: 30, delayUs: 120 }), tolerance: 5,
      prompt: '端到端延遲 <b>120 µs</b>，最多只願意讓延遲吃掉 <b>30°</b> 的相位。交越頻率最高可以到多少？',
      hint: 'fc = 可讓出的相位 ÷ (360° × 延遲)。',
      explanation: '30 ÷ (360 × 120 µs) = 694 Hz。延遲加倍，這個上限就減半。',
    },
    {
      id: 'dsync-two-board-seq', type: 'choice',
      prompt: '控制板連續兩拍收到序號相同的量測封包，檢查碼都正確。這代表什麼？',
      options: [
        { text: '量測值剛好沒有變化，可以放心使用', correct: false },
        { text: '沒有新的樣本，手上的是舊資料', correct: true },
        { text: '封包內容損壞，應該當成通訊錯誤', correct: false },
      ],
      explanation: '檢查碼只保證內容完整，序號才說明它是不是新的。同一個序號出現兩次，代表量測板沒有送出新樣本，迴路正在用舊資料控制。',
    },
  ],
  'dsync-arb': [
    {
      id: 'dsync-arb-peak', type: 'number', unit: 'V',
      answer: peakNeeded({ rms: 230, cf: 3 }), tolerance: 2,
      prompt: '一張波形表的峰值因數是 <b>3</b>。要輸出 <b>230 V</b> 的有效值，需要多少伏特的峰值？',
      hint: '峰值 = 有效值 × 峰值因數。',
      explanation: '230 × 3 = 690 V，超過機器 425 V 的上限，這個設定必須被拒絕。',
    },
    {
      id: 'dsync-arb-max', type: 'number', unit: 'V',
      answer: maxRmsFor({ peakLimit: 425, cf: 2.5 }), tolerance: 1,
      prompt: '機器的瞬間電壓上限是 <b>425 V</b>，波形表的峰值因數是 <b>2.5</b>。這張表最多可以設定多少伏特的有效值？',
      hint: '最大有效值 = 峰值上限 ÷ 峰值因數。',
      explanation: '425 ÷ 2.5 = 170 V。',
    },
    {
      id: 'dsync-arb-dc', type: 'number', unit: '',
      answer: tableStats(waveTable('halfwave', 3600)).rmsAc, tolerance: 0.005,
      prompt: '半波整流的弦波（峰值 1）：有效值 <b>0.5</b>，平均值 <b>0.318</b>。把直流去掉之後，有效值剩多少？',
      hint: '去掉直流後的有效值 = √(有效值² − 平均值²)。',
      explanation: '√(0.5² − 0.318²) = √(0.25 − 0.101) = 0.386。',
    },
    {
      id: 'dsync-arb-page', type: 'choice',
      prompt: '新的波形表已經校驗通過，使用者在週期的 200° 送出啟用命令。什麼時候換到新的表？',
      options: [
        { text: '收到命令的那一拍立刻換', correct: false },
        { text: '等相位累加器繞回 0° 的那一拍', correct: true },
        { text: '等輸出關閉後，下一次開啟時', correct: false },
      ],
      explanation: '在週期中間換表，電壓會從舊表的 200° 跳到新表的 200°。啟用命令只是登記，真正換頁在週期邊界，而且表的指標和振幅換算要同一拍生效。',
    },
  ],
  'dsync-sequence': [
    {
      id: 'dsync-sequence-delta', type: 'number', unit: 'V',
      answer: compileSequence([{ v: 230, f: 50, rampMs: 200, dwellMs: 1000 }]).table[0].perTick, tolerance: 0.01,
      prompt: '序列節拍 <b>1 ms</b>。第 1 步用 <b>200 ms</b> 從 0 V 升到 <b>230 V</b>。編譯後的每拍增量是多少伏特？',
      hint: '斜坡拍數 = 200 ms ÷ 1 ms；每拍增量 = 電壓變化 ÷ 拍數。',
      explanation: '200 拍；230 V ÷ 200 = 1.15 V。',
    },
    {
      id: 'dsync-sequence-minramp', type: 'number', unit: '拍',
      answer: minRampTicks({ spanV: 69 }), tolerance: 0.4,
      prompt: '斜率上限 <b>5000 V/s</b>，節拍 1 ms。從 230 V 降到 161 V（變化 <b>69 V</b>），斜坡至少要幾拍？',
      hint: '最短時間 = 電壓變化 ÷ 斜率上限，再無條件進位成整數拍。',
      explanation: '69 ÷ 5000 = 13.8 ms，進位成 14 拍。13 拍的斜率是 5308 V/s，超過上限。',
    },
    {
      id: 'dsync-sequence-total', type: 'number', unit: 'ms',
      answer: compileSequence([{ v: 230, f: 50, rampMs: 200, dwellMs: 1000 }, { v: 161, f: 50, rampMs: 20, dwellMs: 500 }, { v: 230, f: 60, rampMs: 100, dwellMs: 2000 }]).totalMs, tolerance: 10,
      prompt: '三步的斜坡與停留分別是 <b>200 + 1000</b>、<b>20 + 500</b>、<b>100 + 2000</b> 毫秒。整個序列跑完要多少毫秒？',
      hint: '每一步的時間是斜坡加停留，三步相加。',
      explanation: '1200 + 520 + 2100 = 3820 ms。',
    },
    {
      id: 'dsync-sequence-fail', type: 'choice',
      prompt: '一個 10 步的序列，第 7 步的電壓超出範圍。按下執行後，機器應該怎麼做？',
      options: [
        { text: '執行前 6 步，到第 7 步停下並報錯', correct: false },
        { text: '把第 7 步的電壓限制在上限，繼續執行', correct: false },
        { text: '一步都不執行，回報第 7 步與原因', correct: true },
      ],
      explanation: '整張表在編譯階段一起檢查。不合格就不載入，輸出維持原狀；偷偷把數值改成上限，會讓使用者拿到和自己編的不一樣的測試。',
    },
  ],
  'dsync-ext-analog': [
    {
      id: 'dsync-ext-analog-dead', type: 'number', unit: '計數',
      answer: iirDeadCounts(6), tolerance: 0.4,
      prompt: '整數低通寫成 y += (x − y) >> k，<b>k = 6</b>。狀態從下方接近輸入時，最後最多還差幾個計數？',
      hint: '誤差小於 2^k 時右移的結果是 0；最大的這種誤差是 2^k − 1。',
      explanation: '2^6 = 64；誤差 63 右移 6 位是 0，所以最多卡在差 63 個計數的地方。',
    },
    {
      id: 'dsync-ext-analog-tau', type: 'number', unit: 'ms',
      answer: iirTauMs({ k: 14, tsUs: 50 }), tolerance: 5,
      prompt: '控制週期 <b>50 µs</b>，<b>k = 14</b>。這個低通的時間常數大約是多少毫秒？',
      hint: '時間常數約 2^k 個控制週期。',
      explanation: '2^14 = 16384；16384 × 50 µs = 819.2 ms，約 0.82 秒。',
    },
    {
      id: 'dsync-ext-analog-fix', type: 'choice',
      prompt: '要讓整數低通在 k 很大時也能走到輸入值，應該怎麼改？',
      options: [
        { text: '把 k 調小，死區就會自己消失', correct: false },
        { text: '狀態放大 2^k 倍儲存，用時再右移', correct: true },
        { text: '每拍多做幾次同樣的右移運算', correct: false },
      ],
      explanation: '把 k 調小只是縮小死區，同時也改掉了時間常數。狀態多帶 k 位小數，小於一格的修正會先累積起來，濾波器的快慢不變。',
    },
  ],
};

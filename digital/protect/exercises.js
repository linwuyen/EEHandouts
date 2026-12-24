// 感測、保護與輸出控制章的練習題。數值都是教學虛構。
// digital/tests/protect.test.mjs 以手算值獨立核對。
import { dacCode, rampSteps, fanRpm, SENSE } from './model.js';

export const protectExercises = {
  'dprot-sense': [
    {
      id: 'prot-sense-invert', type: 'number', unit: 'A', answer: (2.25 - SENSE.refV) / 0.03, tolerance: 0.1,
      prompt: '沿用本節電路：中央電壓 1.65 V，每安培 0.03 V。ADC 讀到 <b>2.25 V</b>，電流是多少？',
      hint: '先減掉中央電壓，再除以每安培幾伏特。', explanation: '(2.25 − 1.65) ÷ 0.03 = 20 A。',
    },
    {
      id: 'prot-sense-burden', type: 'number', unit: 'Ω', answer: 0.8 / (50 / 2500), tolerance: 0.2,
      prompt: '另一顆感測器匝數比是 <b>2500</b>。希望 50 A 時得到 <b>0.8 V</b>，量測電阻要幾歐姆？',
      hint: '先算感測器輸出幾毫安。', explanation: '50 ÷ 2500 = 20 mA；0.8 V ÷ 20 mA = 40 Ω。',
    },
  ],
  'dprot-remote': [
    {
      id: 'prot-remote-term', type: 'number', unit: 'V', answer: 24 + 10 * 2 * 0.025, tolerance: 0.02,
      prompt: '負載要 24 V、10 A，去程與回程導線各 <b>25 mΩ</b>。使用遠端量測時，電源端子是幾伏特？',
      hint: '壓降要算兩條線。', explanation: '10 A × 50 mΩ = 0.5 V；24 + 0.5 = 24.5 V。',
    },
    {
      id: 'prot-remote-ovp', type: 'choice',
      prompt: '過電壓保護應該看哪一個電壓？',
      options: [
        { text: '和回授共用遠端量測線，數字才一致', correct: false },
        { text: '另外看電源自己的端子', correct: true },
        { text: '看使用者的設定值', correct: false },
      ],
      explanation: '共用同一條線，線斷時兩邊一起看錯。保護要有自己的眼睛，才能發現回授出問題。',
    },
  ],
  'dprot-logic': [
    {
      id: 'prot-logic-margin', type: 'number', unit: 'V', answer: 2.7 - 2.2, tolerance: 0.005,
      prompt: '送端高電位最差 <b>2.7 V</b>，收端至少要 <b>2.2 V</b> 才保證算高。高電位餘裕是多少？',
      hint: '送得出的最差值，減掉需要的最小值。', explanation: '2.7 − 2.2 = 0.5 V，大於 0，所以可以直接接。',
    },
    {
      id: 'prot-logic-pull', type: 'choice',
      prompt: '控制線後面有一級反相，致能腳高電位才開。控制線的外部電阻要接哪裡，重置時才會關閉？',
      options: [
        { text: '接地', correct: false },
        { text: '接高電位', correct: true },
        { text: '不用接，反相器會決定', correct: false },
      ],
      explanation: '控制線為高，反相後致能腳為低，功率級關閉。所以重置時要由電阻把控制線帶到高電位。',
    },
  ],
  'dprot-window': [
    {
      id: 'prot-window-code', type: 'number', unit: '', answer: dacCode(60 * 0.02, 2.56, 8), tolerance: 0.5,
      prompt: '電流訊號每安培 20 mV，限制 <b>60 A</b>。門檻轉換器 8 位元、滿刻度 2.56 V，要寫入多少？',
      hint: '先算門檻電壓，再除以每格 10 mV。', explanation: '60 × 0.02 = 1.2 V；1.2 ÷ 0.01 = 120。',
    },
    {
      id: 'prot-window-order', type: 'choice',
      prompt: '開機時，哪一個順序正確？',
      options: [
        { text: '允許 PWM → 寫入門檻 → 確認門檻', correct: false },
        { text: '寫入門檻 → 允許 PWM → 有空再確認', correct: false },
        { text: '寫入門檻 → 確認門檻 → 允許 PWM', correct: true },
      ],
      explanation: '第一個脈波之前，保護就必須有效。寫入後要量到或讀到正確的門檻，才算準備好。',
    },
  ],
  'dprot-believe': [
    {
      id: 'prot-believe-time', type: 'number', unit: 'ms', answer: 5 + 6 + 8 * 0.25, tolerance: 0.05,
      prompt: '功率級在命令後 <b>5 ms</b> 打開，從那時起等 <b>6 ms</b>，之後每 0.25 ms 檢查一次，連續 <b>8 次</b>異常才判定。從命令算起，最早幾毫秒判定？',
      hint: '三段相加。', explanation: '5 + 6 + 8 × 0.25 = 13 ms。',
    },
    {
      id: 'prot-believe-class', type: 'choice',
      prompt: '哪一種異常不應該等啟動等待結束才處理？',
      options: [
        { text: '輸出電壓低於設定值', correct: false },
        { text: '瞬間電流超過元件上限', correct: true },
        { text: '輸出頻率還沒穩定', correct: false },
      ],
      explanation: '啟動時電壓偏低、頻率未穩都很正常。電流過大在任何時候都會損壞元件，要由硬體立即關閉。',
    },
  ],
  'dprot-ramp': [
    {
      id: 'prot-ramp-steps', type: 'number', unit: '步', answer: rampSteps(3200, 25), tolerance: 0.5,
      prompt: '規格：10% 到 90% 要 <b>3.2 ms</b>。每 <b>25 µs</b> 走一步，從 0% 到 100% 需要幾步？',
      hint: '先把規格時間換成全程時間。', explanation: '3.2 ms × 1.25 = 4 ms；4000 ÷ 25 = 160 步。',
    },
    {
      id: 'prot-ramp-extra', type: 'number', unit: '步', answer: 900 % 64, tolerance: 0.04,
      prompt: '從 0 走到 <b>900</b>，分成 <b>64</b> 步。商是 14，有幾步需要多走 1？',
      hint: '需要多走的步數就是餘數。', explanation: '14 × 64 = 896，900 − 896 = 4，所以有 4 步走 15。',
    },
  ],
  'dprot-fan': [
    {
      id: 'prot-fan-rpm', type: 'number', unit: 'rpm', answer: fanRpm(110, 2), tolerance: 5,
      prompt: '風扇每圈送 <b>2</b> 個脈波，量到 <b>110 Hz</b>。轉速是每分鐘幾轉？',
      hint: '先算每秒幾圈，再乘 60。', explanation: '110 ÷ 2 = 55 圈每秒；55 × 60 = 3300 rpm。',
    },
    {
      id: 'prot-fan-sensor', type: 'choice',
      prompt: '溫度突然從 60 °C 變成 −40 °C，而且固定不動。風扇應該怎麼做？',
      options: [
        { text: '降到最低轉速，因為很冷', correct: false },
        { text: '當成感測器故障，送最大風量並警告', correct: true },
        { text: '維持原轉速，等讀值恢復', correct: false },
      ],
      explanation: '這種跳變通常是斷線或短路。不知道溫度時，往散熱較多的方向處理，並讓人知道原因。',
    },
  ],
};

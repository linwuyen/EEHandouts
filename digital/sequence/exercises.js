// 「系統行為：順序、狀態與故障」章的練習題。數值都是教學虛構。
// 計算題的答案由 model.js 的函式或算式寫出；digital/tests/sequence.test.mjs 以手算值獨立核對。
import {
  prechargeMs, rangeChange, mismatchVolts, queuedCommand, ruleCells, heartbeatTimeout, maxMisses,
  holdupMs, freqFromTicks, debounce, rpn,
} from './model.js';

export const exercises = {
  'dseq-powerup': [
    {
      id: 'dseq-powerup-tau', type: 'number', unit: 'ms',
      answer: prechargeMs(150, 1000, 0.9), tolerance: 2,
      prompt: '預充電阻換成 <b>150 Ω</b>，直流鏈電容仍是 <b>1000 µF</b>。把輸入當成固定直流源，充到峰值的 <b>90%</b> 要幾毫秒？（ln 10 ≈ 2.303）',
      hint: '先算時間常數 R × C，再乘上 ln(1 ÷ (1 − 0.9))。',
      explanation: '時間常數 = 150 Ω × 1000 µF = 150 ms。到 90% 要 150 × ln 10 ≈ 150 × 2.303 ≈ 345 ms。加上 20 ms 的維持時間是 365 ms，離 600 ms 的逾時還有 235 ms；原本的 100 Ω 有 350 ms。',
    },
    {
      id: 'dseq-powerup-budget', type: 'number', unit: 'ms',
      answer: 1200 - (600 + 50 + 300), tolerance: 0.5,
      prompt: '規格要求上電後 <b>1.2 秒</b>內一定要回報「就緒」或「失敗」。前三步的逾時是 <b>600、50、300 ms</b>，第四步的逾時最多可以設幾毫秒？',
      hint: '最壞情況是每一步都拖到逾時前一刻才成功，所以四個逾時相加不能超過規格。',
      explanation: '600 + 50 + 300 = 950 ms，1200 − 950 = 250 ms。典型時間相加只是「通常多久」；能對外保證的是逾時相加。',
    },
    {
      id: 'dseq-powerup-confirm', type: 'choice',
      prompt: '閉合主繼電器這一步，哪一種「確認」最可靠？',
      options: [
        { text: '命令送出後固定等 20 ms，繼電器的規格書寫 15 ms', correct: false },
        { text: '讀到輔助接點回報閉合，並設 50 ms 逾時', correct: true },
        { text: '確認控制腳的輸出暫存器已經是高電位', correct: false },
      ],
      explanation: '固定等待與讀回自己的輸出，都只證明「命令送了」。輔助接點是另一條訊號，回報的是繼電器實際的位置；再加上逾時，線圈斷線或驅動壞掉時才會被發現。',
    },
  ],
  'dseq-range': [
    {
      id: 'dseq-range-time', type: 'number', unit: 'ms',
      answer: rangeChange({ setV: 36, slope: 3 }).totalMs, tolerance: 0.5,
      prompt: '輸出 <b>36 V</b>，緩降與緩升都是每毫秒 <b>3 V</b>。確認零電流 8 ms、繼電器加接點穩定 30 ms、換係數 1 ms。換檔全程幾毫秒？',
      hint: '降到零與升回去各算一次，再加中間三段。',
      explanation: '36 ÷ 3 = 12 ms。12 + 8 + 30 + 1 + 12 = 63 ms。這段時間輸出是中斷的，所以換檔不能在負載不容許斷電時自動發生。',
    },
    {
      id: 'dseq-range-mismatch', type: 'number', unit: 'V',
      answer: mismatchVolts(25, 0.02, 0.01), tolerance: 0.5,
      prompt: '繼電器實際在高壓檔（硬體每格 <b>20 mV</b>），韌體卻還用低壓檔係數（每格 <b>10 mV</b>）。設定 <b>25 V</b> 時，實際輸出幾伏特？',
      hint: '控制器把「格數 × 係數每格」調到 25 V；實際電壓是「同一個格數 × 硬體每格」。',
      explanation: '控制器看到 25 V 時，格數是 25 ÷ 0.01 = 2500 格。硬體每格其實是 20 mV，所以實際是 2500 × 0.02 = 50 V，是設定的兩倍，而畫面仍顯示 25 V。',
    },
    {
      id: 'dseq-range-zero', type: 'choice',
      prompt: '換檔時參考值已經降到零，但 100 ms 內輸出電流一直讀到 0.3 A。應該怎麼做？',
      options: [
        { text: '0.3 A 很小，照常切繼電器，把交易做完', correct: false },
        { text: '關閉輸出、留在原檔位與原係數，回報「電流未歸零」', correct: true },
        { text: '繼續等到電流歸零為止，期間拒絕所有命令', correct: false },
      ],
      explanation: '電流不歸零，可能是負載在回灌，也可能是電流量測的零點偏了；兩種都不該硬切。一直等則會讓機器卡在交易中。逾時後退回已知的安全狀態，並說明原因。',
    },
  ],
  'dseq-transition': [
    {
      id: 'dseq-transition-left', type: 'number', unit: 'ms',
      answer: queuedCommand({ receivedMs: 200, validMs: 400, doneMs: 530 }).leftMs, tolerance: 0.5,
      prompt: '「設定電壓」在上電開始後 <b>200 ms</b> 收到並排隊，有效期 <b>400 ms</b>。啟動在 <b>530 ms</b> 完成。這時命令還剩幾毫秒的有效時間？',
      hint: '先算它等了多久，再從有效期扣掉。',
      explanation: '等了 530 − 200 = 330 ms，還剩 400 − 330 = 70 ms，沒有過期。套用前仍要再檢查一次範圍。',
    },
    {
      id: 'dseq-transition-cells', type: 'number', unit: '格',
      answer: ruleCells(6, 8), tolerance: 0.5,
      prompt: '某台機器有 <b>6</b> 個狀態、<b>8</b> 種命令。規則表有幾格要填，也就是至少要寫幾個測試？',
      hint: '每個狀態遇到每種命令都要有答案。',
      explanation: '6 × 8 = 48 格。每一格一個測試：進入狀態、送命令、檢查回覆與原因碼、確認被拒絕的命令沒有留下副作用。',
    },
    {
      id: 'dseq-transition-code', type: 'choice',
      prompt: '依本節的規則表：換檔中收到「設定 30 V」，30 V 在新舊檔位都合法。應該回什麼？',
      options: [
        { text: '成功，並在換檔完成後自動套用', correct: false },
        { text: '拒絕，原因是狀態不允許', correct: false },
        { text: '拒絕，原因是上一筆未完成', correct: true },
        { text: '拒絕，原因是超出範圍', correct: false },
      ],
      explanation: '換檔中限制值正在更換，設定命令不做也不排隊。原因用「上一筆未完成」，對方就知道等一下重送會成功；回「狀態不允許」會讓它以為要先送別的命令。',
    },
  ],
  'dseq-heartbeat': [
    {
      id: 'dseq-heartbeat-timeout', type: 'number', unit: 'ms',
      answer: heartbeatTimeout(5, 4, 1.5), tolerance: 0.05,
      prompt: '心跳週期 <b>5 ms</b>，連續第 <b>4</b> 筆沒到就判失聯，抖動餘裕 <b>1.5 ms</b>。逾時時間是幾毫秒？',
      hint: '次數乘週期，再加餘裕。',
      explanation: '4 × 5 + 1.5 = 21.5 ms。從最後一筆心跳算起超過這個時間就判失聯；能撐過的是連續 3 筆掉包。',
    },
    {
      id: 'dseq-heartbeat-nmax', type: 'number', unit: '次',
      answer: maxMisses(50, 8, 3), tolerance: 0.25,
      prompt: '心跳週期 <b>8 ms</b>、抖動餘裕 <b>3 ms</b>，接收端每 <b>1 ms</b> 檢查一次。系統只容許最慢 <b>50 ms</b> 發現失聯，n 最大可以取多少？',
      hint: '最慢發現時間 = n × 週期 + 餘裕 + 檢查週期，要不超過 50 ms。',
      explanation: 'n = 5 時是 5 × 8 + 3 + 1 = 44 ms；n = 6 時是 52 ms，超過了。所以最大取 5。',
    },
    {
      id: 'dseq-heartbeat-generation', type: 'choice',
      prompt: '目前連線是世代 7、上一筆序號 5231。這時收到一筆（世代 8，序號 0）。應該怎麼處理？',
      options: [
        { text: '序號比 5231 小，當成舊訊息丟掉', correct: false },
        { text: '對方重開機了：重新握手，序號期望值歸零，設定重送', correct: true },
        { text: '直接接受，並把上一筆序號改成 0 繼續用', correct: false },
      ],
      explanation: '世代變大代表對方開過一次機。它不會記得之前的檔位與設定，所以不能只改序號就繼續；要重新握手，把設定重送並確認已套用。之後才到的世代 7 訊息一律丟掉。',
    },
  ],
  'dseq-ac-qualify': [
    {
      id: 'dseq-ac-qualify-hold', type: 'number', unit: 'ms',
      answer: holdupMs(1500, 1000, 400, 300), tolerance: 0.5,
      prompt: '直流鏈電容 <b>1500 µF</b>，平常 <b>400 V</b>，最低可用到 <b>300 V</b>。負載固定 <b>1000 W</b> 時，輸入中斷後可以撐幾毫秒？',
      hint: '可用能量 = ½ × C × (V0² − Vmin²)，再除以功率。',
      explanation: '½ × 0.0015 × (160000 − 90000) = 52.5 J。52.5 J ÷ 1000 W = 52.5 ms。',
    },
    {
      id: 'dseq-ac-qualify-freq', type: 'number', unit: 'Hz',
      answer: freqFromTicks(16000), tolerance: 0.1,
      prompt: '計時器每格 <b>1 µs</b>。兩次同方向零交越之間數到 <b>16000 格</b>，輸入頻率是幾赫茲？',
      hint: '週期 = 格數 × 每格時間；頻率是週期的倒數。',
      explanation: '週期 = 16000 µs = 16 ms，頻率 = 1 ÷ 0.016 = 62.5 Hz，在 47 到 63 Hz 的窗內，這一次算合格。韌體可以直接比格數：15873 到 21277 格之間就是合格。',
    },
    {
      id: 'dseq-ac-qualify-alternate', type: 'choice',
      prompt: 'N = 10、M = 2，目前狀態是「輸入正常」。之後每次結算的結果是合格、不合格、合格、不合格……一直交替。狀態會怎樣？',
      options: [
        { text: '第二次不合格時就變成「輸入異常」', correct: false },
        { text: '一直維持「輸入正常」，因為不合格從來沒有連續兩次', correct: true },
        { text: '每次結算都跟著切換一次', correct: false },
      ],
      explanation: '出現一次合格，不合格計數就歸零，所以永遠數不到 2。這避免了開開關關，但也表示有一半的時間輸入其實不合格；要靠進出不同門檻與另外的統計來發現這種情況。',
    },
  ],
  'dseq-fault-pipeline': [
    {
      id: 'dseq-fault-pipeline-delay', type: 'number', unit: 'ms',
      answer: debounce({ n: 8, periodMs: 0.5, pFalse: 0.01 }).worstMs, tolerance: 0.05,
      prompt: '每 <b>0.5 ms</b> 檢查一次，要連續 <b>8 次</b>超過門檻才算故障。故障出現後，最慢幾毫秒判定？',
      hint: '故障可能剛好在一次檢查之後才出現，所以用完整的 n 個週期。',
      explanation: '8 × 0.5 = 4 ms。最快則是 7 × 0.5 = 3.5 ms（故障剛好在檢查前一刻出現）。',
    },
    {
      id: 'dseq-fault-pipeline-false', type: 'number', unit: '次',
      answer: debounce({ n: 3, periodMs: 2, pFalse: 0.02 }).falsePerHour, tolerance: 0.3,
      prompt: '每 <b>2 ms</b> 檢查一次，單次誤判機率 <b>2%</b>，要連續 <b>3 次</b>才算。假設各次獨立，每小時大約誤報幾次？',
      hint: '每小時檢查幾次？再乘上「連續三次都誤判」的機率。',
      explanation: '每小時 3600 s ÷ 2 ms = 180 萬次。0.02³ = 0.000008。180 萬 × 0.000008 = 14.4 次，不能用；多等兩次（n = 5）就降到約 0.006 次。',
    },
    {
      id: 'dseq-fault-pipeline-first', type: 'choice',
      prompt: '鎖存裡已經有「輸入異常（序號 1）」。6 ms 後直流鏈欠壓也成立。「第一個故障」欄位應該怎麼處理？',
      options: [
        { text: '改成直流鏈欠壓，因為它是最新發生的', correct: false },
        { text: '維持輸入異常；欠壓鎖存並記下序號 2', correct: true },
        { text: '兩個都清掉，等下一次故障再重新記錄', correct: false },
      ],
      explanation: '第一個故障只在鎖存是空的時候寫入，之後不能被蓋掉。後來的故障照樣鎖存並編號，事後才看得出「輸入先出問題，直流鏈跟著掉」。',
    },
  ],
  'dseq-fmea': [
    {
      id: 'dseq-fmea-rpn', type: 'number', unit: '',
      answer: rpn(8, 4, 5), tolerance: 0.5,
      prompt: '某個失效模式的嚴重度 <b>8</b>、發生度 <b>4</b>、難檢度 <b>5</b>。風險優先數 RPN 是多少？',
      hint: '三個分數相乘。',
      explanation: '8 × 4 × 5 = 160，超過門檻 100，要有對策。',
    },
    {
      id: 'dseq-fmea-drop', type: 'number', unit: '%',
      answer: (rpn(8, 4, 5) - rpn(8, 2, 3)) / rpn(8, 4, 5) * 100, tolerance: 1,
      prompt: '承上題，對策讓發生度從 4 降到 <b>2</b>、難檢度從 5 降到 <b>3</b>，嚴重度不變。RPN 降了百分之幾？',
      hint: '先算對策後的 RPN，再算（前 − 後）÷ 前。',
      explanation: '對策後 8 × 2 × 3 = 48。（160 − 48）÷ 160 = 70%。嚴重度仍是 8：對策改變的是多常發生與多快發現，後果沒有變。',
    },
    {
      id: 'dseq-fmea-test', type: 'choice',
      prompt: 'FMEA 表上寫著「偵測方式：硬體過壓比較器」，難檢度評為 2。什麼時候這個 2 才算成立？',
      options: [
        { text: '電路圖上已經畫了比較器，而且審查通過', correct: false },
        { text: '做過測試：注入超過門檻的訊號，看到輸入級確實被關閉並鎖存', correct: true },
        { text: '比較器的規格書保證反應時間夠快', correct: false },
      ],
      explanation: '畫在圖上只代表有這個打算。門檻電阻焊錯、比較器輸出沒接到關斷腳、韌體把那條線遮住，都會讓偵測不存在。每個偵測方式都要有一項測試去證明它會動作。',
    },
  ],
};

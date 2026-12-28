// 韌體工程章的練習題。數值都是教學虛構；digital/tests/firmware.test.mjs 以手算值獨立核對。
// prompt / hint / explanation 只使用 <b> 標籤。
import { paramPass, expectedCount, detectWorstMs, isrBudget, gapPct, shutdownUs, currentRise, stackWorst, stackMargin, mutationScore, bypassMask, bypassBits, encodeReg, joinWords, tornRead, BUCK, rampCurrent, adcCount } from './model.js';

export const exercises = {
  'dfw-param-pass': [
    {
      id: 'dfw-param-pass-window', type: 'number', unit: '%',
      answer: paramPass({ count: 4, gapUs: 0.5, method: 'single' }).p * 100, tolerance: 0.1,
      prompt: '主迴圈一個一個寫 <b>4 個</b>有關聯的參數，寫一個要 <b>0.5 µs</b>。控制中斷每 <b>50 µs</b> 一次。每改一次設定，中斷讀到新舊混合的機率是百分之幾？',
      hint: '時間窗從第一個寫完算到最後一個寫完，所以是（個數 − 1）段。',
      explanation: '時間窗 = (4 − 1) × 0.5 = 1.5 µs。機率 = 1.5 ÷ 50 = 3%。',
    },
    {
      id: 'dfw-param-pass-hour', type: 'number', unit: '次',
      answer: paramPass({ count: 3, gapUs: 0.25, updatesPerSec: 2, method: 'single' }).perHour, tolerance: 1,
      prompt: '每次更新被撞上的機率是 <b>1%</b>。上位機在調機時每秒改 <b>2 次</b>設定，一小時平均會有幾次讀到混合的參數？',
      hint: '先算一小時改幾次，再乘上機率。',
      explanation: '一小時改 2 × 3600 = 7200 次；7200 × 1% = 72 次。',
    },
    {
      id: 'dfw-param-pass-inside', type: 'choice',
      prompt: '用「短暫關中斷」的做法更新一組參數。下面哪一件事應該留在關中斷的區間裡面？',
      options: [
        { text: '把使用者輸入的單位換算成內部使用的數值', correct: false },
        { text: '檢查新的數值有沒有超出允許範圍', correct: false },
        { text: '把已經算好的幾個數字複製到中斷使用的位置', correct: true },
      ],
      explanation: '關中斷多久，控制中斷就可能晚多久。換算與檢查都可以在外面先做完，裡面只留搬資料。',
    },
  ],
  'dfw-isr-alive': [
    {
      id: 'dfw-isr-alive-count', type: 'number', unit: '次',
      answer: expectedCount({ elapsedUs: 2600 }), tolerance: 0.5,
      prompt: '控制中斷每 <b>50 µs</b> 一次。主迴圈這一輪比較慢，硬體計時器顯示距離上次檢查已經過了 <b>2.6 ms</b>。這段時間中斷應該進來幾次？',
      hint: '用實際經過的時間除以週期，不要用預定的檢查間隔。',
      explanation: '2600 µs ÷ 50 µs = 52 次。如果還照 2 ms 的預定值算成 40 次，就會把正常的 52 次當成異常。',
    },
    {
      id: 'dfw-isr-alive-detect', type: 'number', unit: 'ms',
      answer: detectWorstMs({ windowMs: 5, need: 4 }), tolerance: 0.3,
      prompt: '主迴圈每 <b>5 ms</b> 檢查一次進入次數，連續 <b>4 窗</b>都不對才判定失效。中斷突然停掉，最慢大約要多久才會判定？（頭尾的一兩拍可以忽略）',
      hint: '最慢的情況：停掉的那一窗只少了一次，還算正常；之後要等完整的 4 窗。',
      explanation: '4 × 5 ms = 20 ms，再加上最多兩拍 0.1 ms，約 20.1 ms。這段時間功率級沒有人控制，所以檢查窗與連續次數不能隨便加大。',
    },
    {
      id: 'dfw-isr-alive-which', type: 'choice',
      prompt: '紀錄顯示：每個檢查窗的進入次數都等於預期，但 overrun 計數每秒增加幾次。這是哪一種狀況？',
      options: [
        { text: '偶爾有一拍執行太久，下一次觸發到來時還沒結束', correct: true },
        { text: '觸發源停了，中斷已經不再進來', correct: false },
        { text: '一切正常，overrun 計數本來就會慢慢增加', correct: false },
      ],
      explanation: '偶爾一拍太長，下一拍只是晚開始，次數不會少，只有 overrun 留下痕跡。要去找那條最壞路徑，量它的時間。',
    },
  ],
  'dfw-isr-budget': [
    {
      id: 'dfw-isr-budget-time', type: 'number', unit: 'µs',
      answer: isrBudget({ instr: 1000, divs: 3, calls: 4, clockMHz: 80 }).timeUs, tolerance: 0.2,
      prompt: '時脈 <b>80 MHz</b>。最壞路徑有 <b>1000 個</b>一般指令（平均 1.5 週期）、<b>3 次</b>除法（各 40 週期）、<b>4 次</b>函式呼叫（各 10 週期），進出中斷共 60 週期。估計執行時間是幾微秒？',
      hint: '先把四項的週期數加起來，再除以每微秒 80 個週期。',
      explanation: '1500 + 120 + 40 + 60 = 1720 週期；1720 ÷ 80 = 21.5 µs。',
    },
    {
      id: 'dfw-isr-budget-gap', type: 'number', unit: '%',
      answer: gapPct({ estUs: 20, measUs: 24 }), tolerance: 0.5,
      prompt: '估算的最壞執行時間是 <b>20 µs</b>，用測試腳量到最長 <b>24 µs</b>（已加回進出開銷）。實測比估算多百分之幾？',
      hint: '差距除以估算值。',
      explanation: '(24 − 20) ÷ 20 = 20%，超過這一章訂的 15%，要找原因：例如程式是不是放在比較慢的記憶體，或有函式沒被展開。',
    },
    {
      id: 'dfw-isr-budget-pin', type: 'choice',
      prompt: '進中斷的第一行把測試腳拉高，離開前的最後一行拉低。示波器量到的脈波寬度，和中斷真正佔用 CPU 的時間相比如何？',
      options: [
        { text: '比較短，因為不含保存與還原暫存器的時間', correct: true },
        { text: '比較長，因為腳位輸出的上升與下降需要時間', correct: false },
        { text: '完全相同，脈波寬度就是中斷佔用的全部時間', correct: false },
      ],
      explanation: '腳位是在暫存器保存之後才拉高、還原之前就拉低。和估算對帳時，要把這段固定開銷加回去。',
    },
  ],
  'dfw-crash': [
    {
      id: 'dfw-crash-time', type: 'number', unit: 'µs',
      answer: shutdownUs({ cycles: 12 + 8, clockMHz: 5 }), tolerance: 0.1,
      prompt: '主時脈失效後，CPU 改用 <b>5 MHz</b> 的備用時脈。進入例外處理要 <b>12 週期</b>，關閉輸出的指令要 <b>8 週期</b>。從事件發生到輸出關閉是幾微秒？',
      hint: '5 MHz 代表每微秒 5 個週期。',
      explanation: '(12 + 8) ÷ 5 = 4 µs。同樣的指令在 100 MHz 下只要 0.2 µs；時脈壞掉時，所有時間都要用備用時脈重算。',
    },
    {
      id: 'dfw-crash-rise', type: 'number', unit: 'A',
      answer: currentRise({ volts: 150, mH: 0.5, onUs: 80 }), tolerance: 0.5,
      prompt: '時脈變慢讓開關的導通時間被拉長到 <b>80 µs</b>。導通時電感兩端是 <b>150 V</b>，電感 <b>0.5 mH</b>。這一次導通，電感電流上升幾安培？',
      hint: '電流的上升速度是電壓除以電感；單位換成伏特、亨利與秒。',
      explanation: '150 V ÷ 0.5 mH = 每微秒 0.3 A；0.3 × 80 = 24 A。',
    },
    {
      id: 'dfw-crash-order', type: 'choice',
      prompt: '例外處理裡，哪一個順序正確？',
      options: [
        { text: '記錄原因與位址，關閉功率級，等待重置', correct: false },
        { text: '關閉功率級，記錄原因與位址，停住等待重置', correct: true },
        { text: '關閉功率級，修正出錯的變數，回到原來的程式繼續執行', correct: false },
      ],
      explanation: '功率級每多開一微秒都有風險，所以先關。紀錄可以慢一點；修正後繼續跑則不可行，因為不知道還有哪些資料是壞的。',
    },
  ],
  'dfw-memory': [
    {
      id: 'dfw-memory-worst', type: 'number', unit: '字',
      answer: stackWorst({ main: 280, comm: 120, ctrl: 200, fault: 60, nested: true }), tolerance: 0.5,
      prompt: '主迴圈最深的呼叫鏈用 <b>280 字</b>，通訊中斷 <b>120 字</b>，可以打斷通訊中斷的控制中斷 <b>200 字</b>，例外處理 <b>60 字</b>。最壞的堆疊用量是幾個字？',
      hint: '可以疊上來的每一層都要加。',
      explanation: '280 + 120 + 200 + 60 = 660 字。',
    },
    {
      id: 'dfw-memory-free', type: 'number', unit: '%',
      answer: stackMargin({ size: 800, used: 660 }).freePct, tolerance: 0.3,
      prompt: '承上題，堆疊大小是 <b>800 字</b>，最壞用量 <b>660 字</b>。剩餘比例是百分之幾？',
      hint: '剩餘的字數除以堆疊大小。',
      explanation: '(800 − 660) ÷ 800 = 17.5%，不到四分之一。要留足 25%，堆疊至少要 660 ÷ 0.75 = 880 字。',
    },
    {
      id: 'dfw-memory-ramfn', type: 'choice',
      prompt: '控制中斷被指定為 RAM 函式。啟動程式還沒把它從快閃記憶體複製到 RAM，就先把中斷打開了。第一次觸發時會怎樣？',
      options: [
        { text: 'CPU 跳進還沒有內容的 RAM，把殘值當成指令執行', correct: true },
        { text: 'CPU 自動改從快閃記憶體的那一份執行，只是慢一點', correct: false },
        { text: '連結器在建置時就會發現順序錯誤並且報錯', correct: false },
      ],
      explanation: '中斷的入口指向執行位址，也就是 RAM。複製之前那裡沒有程式，結果多半是非法指令的例外。啟動順序要寫明：先複製，再開中斷。',
    },
  ],
  'dfw-toolchain': [
    {
      id: 'dfw-toolchain-score', type: 'number', unit: '%',
      answer: mutationScore({ mutants: 50, equivalent: 5, killed: 36 }), tolerance: 0.5,
      prompt: '對保護模組做了 <b>50 個</b>變異，其中 <b>5 個</b>改了之後行為其實沒變。測試抓到 <b>36 個</b>。變異抓到率是百分之幾？',
      hint: '行為沒變的變異不可能被抓到，要先從分母扣掉。',
      explanation: '36 ÷ (50 − 5) = 80%。剩下 9 個存活的變異，各指出一行改壞了也沒人發現的程式。',
    },
    {
      id: 'dfw-toolchain-closed', type: 'choice',
      prompt: '建置流程最後有一個腳本負責統計測試結果。某次測試程式當掉，沒有輸出任何結果，腳本統計到「0 項失敗」。腳本應該回報什麼？',
      options: [
        { text: '通過，因為沒有任何一項測試失敗', correct: false },
        { text: '失敗，因為沒有看到預期數量的測試結果', correct: true },
        { text: '通過，但在訊息最後加註這次沒有執行測試', correct: false },
      ],
      explanation: '通過的條件是「看到了該有的結果，而且都通過」。看不到東西就要擋下，否則壞掉的測試流程會一直顯示通過。',
    },
    {
      id: 'dfw-toolchain-mutant', type: 'choice',
      prompt: '把過電壓門檻的比較從「大於」改成「小於」，全部測試仍然通過。這說明什麼？',
      options: [
        { text: '原本的程式有錯，改成「小於」才是對的', correct: false },
        { text: '沒有任何測試在檢查過電壓保護會不會動作', correct: true },
        { text: '編譯器把這一行最佳化掉了，所以改了沒有影響', correct: false },
      ],
      explanation: '改壞了卻沒有測試失敗，代表這一行的行為沒有被檢查。要補一個測試：超過門檻要動作、低於門檻不動作。',
    },
  ],
  'dfw-bypass': [
    {
      id: 'dfw-bypass-mask', type: 'number', unit: '',
      answer: bypassMask([1, 3, 4]), tolerance: 0.5,
      prompt: '旁路狀態字的第 k 位代表編號 k 的旁路。目前第 <b>1</b>、第 <b>3</b>、第 <b>4</b> 號旁路生效。讀回的狀態字（十進位）是多少？',
      hint: '第 k 位的值是 2 的 k 次方。',
      explanation: '2 + 8 + 16 = 26。',
    },
    {
      id: 'dfw-bypass-count', type: 'number', unit: '個',
      answer: bypassBits(41).length, tolerance: 0.5,
      prompt: '出貨檢查站讀回的旁路狀態字是 <b>41</b>（十進位）。有幾個旁路還開著？',
      hint: '把 41 拆成 2 的次方相加。',
      explanation: '41 = 32 + 8 + 1，是第 5、第 3、第 0 位，共 3 個。這台不能出貨，而且要查它為什麼會是開發版。',
    },
    {
      id: 'dfw-bypass-ship', type: 'choice',
      prompt: '出貨檢查清單上「確認沒有測試旁路」這一項，應該怎麼寫？',
      options: [
        { text: '由負責的工程師簽名，確認所有旁路都已經關閉', correct: false },
        { text: '讀回建置類型與旁路狀態字，確認是正式版與 0 並記錄', correct: true },
        { text: '檢查原始碼裡的旁路開關設定檔，確認每一個都是關閉', correct: false },
      ],
      explanation: '要檢查的是這一台機器裡實際燒錄的韌體。簽名靠記憶，原始碼不代表燒進去的是哪一版，只有讀回值是這台機器自己的證據。',
    },
  ],
  'dfw-regmap': [
    {
      id: 'dfw-regmap-encode', type: 'number', unit: '',
      answer: encodeReg({ value: 12.5, lsb: 0.01 }).raw, tolerance: 0.5,
      prompt: '電流限制一格代表 <b>0.01 A</b>。要設定成 <b>12.5 A</b>，應該寫入多少？',
      hint: '物理量除以一格代表的量。',
      explanation: '12.5 ÷ 0.01 = 1250。',
    },
    {
      id: 'dfw-regmap-join', type: 'number', unit: 'Wh',
      answer: joinWords(3, 2464), tolerance: 0.5,
      prompt: '累計電能是 32 位元，一格 1 Wh。讀到高字 <b>3</b>、低字 <b>2464</b>（都是十進位，而且來自同一個時刻）。電能是多少？',
      hint: '高字要乘上 65536。',
      explanation: '3 × 65536 + 2464 = 196608 + 2464 = 199072 Wh。',
    },
    {
      id: 'dfw-regmap-torn', type: 'number', unit: 'Wh',
      answer: tornRead({ before: 196607, after: 196608, first: 'high' }), tolerance: 0.5,
      prompt: '電能原本是 <b>196607</b>（高字 2、低字 65535）。上位機讀完高字之後，電能加 1 變成 <b>196608</b>（高字 3、低字 0），這時才讀低字。沒有鎖存的話，上位機拼出來的數字是多少？',
      hint: '高字是舊的，低字是新的。',
      explanation: '2 × 65536 + 0 = 131072 Wh，比真正的值少了 65536。兩個字都是「正確讀到的」，拼起來卻是錯的。',
    },
    {
      id: 'dfw-regmap-compat', type: 'choice',
      prompt: '電流限制原本一格 0.1 A，現在需要 0.01 A 的解析度。哪一種做法符合「只加不改」？',
      options: [
        { text: '新增一個位址使用新比例，原來的位址保留原本的意義', correct: true },
        { text: '直接修改原位址的比例，並通知所有使用者更新上位機', correct: false },
        { text: '沿用原位址並修改比例，只把表的次版本加一', correct: false },
      ],
      explanation: '舊的上位機不會因為收到通知就自動更新。原位址的比例一改，它寫進來的數字就被放大或縮小十倍，而且兩邊都不會發現。',
    },
  ],
  'dfw-whole-buck': [
    {
      id: 'dfw-whole-buck-adc', type: 'number', unit: '',
      answer: adcCount(12, 20), tolerance: 1,
      prompt: '輸出電壓的量測滿刻度是 <b>20 V</b>，ADC 是 <b>12 位元</b>（0 到 4095，一格是 20 ÷ 4096 V）。輸出剛好 <b>12 V</b> 時，程式讀到的整數是多少？',
      hint: '先算 12 V 佔滿刻度的幾分之幾，再乘 4096，小數捨去。',
      explanation: '12 ÷ 20 × 4096 = 2457.6，小數捨去是 2457。程式再乘回 20 ÷ 4096，得到 11.997 V。',
    },
    {
      id: 'dfw-whole-buck-ramp', type: 'number', unit: 'A',
      answer: rampCurrent({ C: BUCK.C, vPerMs: BUCK.rampVPerMs }), tolerance: 0.01,
      prompt: '輸出電容 <b>1000 µF</b>，緩升每 1 ms 加 <b>0.6 V</b>。只算替電容充電，電感要多給多少電流？',
      hint: '電流 = 電容 × 每秒上升幾伏。每 1 ms 加 0.6 V，就是每秒 600 V。',
      explanation: '1000 µF × 600 V/s = 0.6 A。拿掉緩升後，電壓迴路會一次要到上限 10 A。',
    },
    {
      id: 'dfw-whole-buck-short', type: 'number', unit: '次',
      answer: BUCK.voutLowMs * BUCK.ticksPerMs, tolerance: 0.5,
      prompt: '慢速工作要連續 <b>5 ms</b> 看到輸出太低，才判定短路。這段時間裡，每 <b>50 µs</b> 一次的控制中斷會進來幾次？',
      hint: '先把 5 ms 換成 µs。',
      explanation: '5000 ÷ 50 = 100 次。這 100 拍都由電流限制撐著，所以慢速工作可以從容判斷，不必搶快。',
    },
    {
      id: 'dfw-whole-buck-port', type: 'choice',
      prompt: '這支程式要從電腦搬到真的板子。下列哪一段<b>不需要</b>重寫？',
      options: [
        { text: '讀 ADC 與更新 PWM 的硬體介面', correct: false },
        { text: '每 1 ms 決定下一個狀態的慢速工作', correct: true },
        { text: '模擬電感與電容的功率級替身', correct: false },
      ],
      explanation: '狀態機只看電壓、命令與故障，不知道底下是哪一顆晶片。硬體介面要換成真的暫存器；功率級替身則整段拿掉，因為真的電路就在那裡。',
    },
  ],
};

// 韌體工程章的互動圖解。畫面由 digital/shared/param-lab.js 產生；數字全部由 model.js 計算，都是教學虛構。
import { FW, COST, SPIKE, paramPass, passChance, isrWindow, isrBudget, stackWorst, stackMargin, mutationModel, encodeReg, splitWords, BUCK, buckRun } from './model.js';

const f = (n, d = 2) => n.toFixed(d).replace('-', '−');
const range = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, k) => from + k * step);
const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');

const BUCK_NOW = {
  OFF: ['關機', '量測、檢查保護，PWM 保持關閉', '等開機命令'],
  CHECK: ['檢查輸入', '量測、檢查保護，PWM 保持關閉', '數輸入電壓連續正常了幾毫秒'],
  RAMP: ['緩升', '量測、保護、兩個迴路、更新 PWM', '每 1 ms 把目標往上加一點'],
  RUN: ['穩定輸出', '量測、保護、兩個迴路、更新 PWM', '看輸出是不是一直太低'],
  FAULT: ['故障', '量測，PWM 保持關閉', '等人清除故障'],
};
const BUCK_FAULT = { OC: '過電流', OV: '過電壓', VIN: '輸入太低', SHORT: '輸出短路' };
const buckCache = new Map();
const buckOf = (v) => {
  const key = [v.ramp, v.limit, v.check, v.latch].join();
  if (!buckCache.has(key)) buckCache.set(key, buckRun({ ramp: v.ramp === 'on', limit: v.limit === 'on', check: v.check === 'on', latch: v.latch === 'on' }));
  return buckCache.get(key);
};

export const LABS = {
  'dfw-param-pass': {
    kicker: 'LAB · 參數傳遞',
    title: '中斷會不會讀到一半新、一半舊',
    intro: `控制中斷每 ${FW.periodUs} µs 一次，最壞執行 ${FW.isrUs} µs。主迴圈要換一組參數：選一種傳遞方式，再調整參數個數與寫一個要多久，看多久會出一次錯，或控制中斷會被延後多少。`,
    knobs: [
      ['count', '一組有幾個參數', 2, 8, 1, 3, '個'],
      ['gapUs', '寫一個要多久（含計算）', 0.05, 10, 0.05, 0.25, 'µs'],
      ['rate', '每秒改幾次設定', 1, 50, 1, 1, '次'],
    ],
    choices: [['method', '傳遞方式', [['single', '一個一個直接寫'], ['buffer', '雙組緩衝，最後改索引'], ['mask', '關中斷後再寫']]]],
    compute(v) {
      const h = paramPass({ count: v.count, gapUs: v.gapUs, updatesPerSec: v.rate, method: v.method });
      const pass20 = passChance(h.p, 20);
      const status = v.method === 'buffer'
        ? ['ok', '主迴圈寫的是沒在用的那一組，最後只改一個索引。中斷不是看到整組舊的，就是整組新的；控制中斷也完全不用等。']
        : v.method === 'mask'
          ? (h.lostTrigger ? ['bad', `關中斷 ${f(h.maskUs)} µs，比一個週期還長：關閉期間可能來不只一次觸發，硬體只記得一次，其餘被丟掉。`]
            : h.overrun ? ['bad', `關中斷 ${f(h.maskUs)} µs，加上中斷最壞 ${FW.isrUs} µs，已經超過 ${FW.periodUs} µs：這一拍還沒做完，下一次觸發就到了。把計算移到關中斷之前。`]
            : h.delayPct > 2 ? ['bad', `不會讀到混合的參數，但控制中斷最多晚 ${f(h.maskUs)} µs（週期的 ${f(h.delayPct, 1)}%）。把換算與檢查移到外面，裡面只留複製。`]
            : ['ok', `不會讀到混合的參數，控制中斷最多晚 ${f(h.maskUs)} µs，只佔週期的 ${f(h.delayPct, 1)}%。前提是關中斷的區間裡真的只有複製。`])
          : h.p >= 1 ? ['bad', '時間窗不比中斷週期短：每一次改設定，中斷都一定會讀到一半新、一半舊。']
            : ['bad', `每次改設定有 ${f(h.p * 100, 1)}% 的機率被中斷撞上。連改 20 次有 ${f(pass20 * 100, 0)}% 的機會完全沒遇到，所以桌上測試常常看不出來；照這個頻率，一小時卻平均發生 ${f(h.perHour, 0)} 次。`];
      return {
        readouts: [
          ['新舊混在一起的時間窗', `${f(h.windowUs)} µs`],
          ['每次更新被撞上的機率', `${f(h.p * 100, 1)}%`],
          ['每小時讀到混合的次數', `${f(h.perHour, 0)} 次`],
          ['控制中斷最壞延後', `${f(h.maskUs)} µs`],
          ['連改 20 次都沒事的機率', `${f(pass20 * 100, 0)}%`],
        ],
        status,
        plot: {
          xLabel: '連續改設定的次數', yLabel: '一次都沒遇到的機率', x: [0, 300], y: [0, 1],
          series: [{ label: '都沒遇到混合', points: range(0, 300, 5).map((n) => [n, passChance(h.p, n)]), tone: 'main' }],
          markers: [{ x: 20, y: pass20, label: '測 20 次', tone: 'alt' }],
        },
      };
    },
  },

  'dfw-isr-alive': {
    kicker: 'LAB · 中斷監視',
    title: '跑不完，還是停掉了',
    intro: `觸發每 ${FW.periodUs} µs 來一次。主迴圈每隔一個檢查窗比對「應該進來幾次」與「實際進來幾次」，中斷離開前另外記下 overrun。換一種狀況，看兩個計數器各留下什麼痕跡。`,
    knobs: [
      ['execUs', '中斷一拍的執行時間', 10, 120, 1, 23, 'µs'],
      ['windowMs', '主迴圈的檢查窗', 1, 10, 1, 2, 'ms'],
    ],
    choices: [['scene', '狀況', [['steady', '每一拍都花這麼久'], ['spike', `每 ${SPIKE.every} 拍有一拍多花 ${SPIKE.extraUs} µs`], ['stopped', '觸發源停了']]]],
    compute(v) {
      const r = isrWindow({ execUs: v.execUs, windowMs: v.windowMs, scene: v.scene });
      const short = r.expected - r.entered;
      const status = v.scene === 'stopped'
        ? ['bad', '進入次數是 0，overrun 也沒有增加：中斷不是太慢，是根本沒進來。主迴圈反而跑得特別順，通訊也正常。先關功率級，再查觸發源與中斷有沒有被打開。']
        : v.execUs > FW.periodUs ? ['bad', `每一拍都跑不完：中斷一結束馬上又進來，主迴圈幾乎分不到時間。這個檢查窗的進入次數少了 ${short} 次，有 ${r.lost} 次觸發被丟掉。主迴圈的檢查自己也可能跑不到，所以還需要看門狗。`]
        : r.lost > 0 ? ['bad', `平常那一拍已經太接近週期：尖峰造成的落後還沒追回來，下一次尖峰又到了。有 ${r.overruns} 拍在下一次觸發到來時還沒結束，${r.lost} 次觸發被丟掉，進入次數少了 ${short} 次。`]
        : r.overruns > 0 ? ['bad', `進入次數看起來正常，但有 ${r.overruns} 拍在下一次觸發到來時還沒結束。只數次數會漏掉這種情況，所以 overrun 要另外記。`]
        : (1 - r.mainShare) * 100 > FW.sharePct + 1e-6 ? ['bad', `次數相符，也沒有 overrun，但中斷佔了 ${f((1 - r.mainShare) * 100, 0)}% 的時間，超過 ${FW.sharePct}% 的預算，主迴圈只剩 ${f(r.mainShare * 100, 0)}%。再長一點就會開始跑不完。`]
        : ['ok', `次數相符，也沒有 overrun。中斷佔 ${f((1 - r.mainShare) * 100, 0)}% 的時間，主迴圈還有 ${f(r.mainShare * 100, 0)}%。`];
      const share = (e) => isrWindow({ execUs: e, windowMs: v.windowMs, scene: v.scene }).mainShare * 100;
      return {
        readouts: [
          ['這段時間應該進來', `${r.expected} 次`],
          ['實際進來', `${r.entered} 次`],
          ['沒跑完就遇到下一次（overrun）', `${r.overruns} 次`],
          ['被丟掉的觸發', `${r.lost} 次`],
          ['留給主迴圈的時間', `${f(r.mainShare * 100, 0)}%`],
        ],
        status,
        plot: {
          xLabel: '中斷一拍的執行時間（µs）', yLabel: '留給主迴圈的時間（%）', x: [10, 120], y: [0, 100],
          series: [{ label: '主迴圈分到的比例', points: range(10, 120, 5).map((e) => [e, share(e)]), tone: 'main' }],
          markers: [{ x: v.execUs, y: r.mainShare * 100, tone: 'alt' }],
          vlines: [{ x: FW.periodUs, label: `週期 ${FW.periodUs} µs` }],
        },
      };
    },
  },

  'dfw-isr-budget': {
    kicker: 'LAB · 時間預算',
    title: '數指令，估中斷要跑多久',
    intro: `中斷最多佔用週期的 ${FW.sharePct}%。進出中斷固定 ${COST.overhead} 週期，除法每次 ${COST.div} 週期，另有 6 次函式呼叫各 ${COST.call} 週期。調整最壞路徑的指令數、時脈與週期，看估計時間落在預算的哪一邊。`,
    knobs: [
      ['instr', '最壞路徑的指令數', 200, 4000, 50, 1400, '個'],
      ['clockMHz', 'CPU 時脈', 20, 200, 10, 100, 'MHz'],
      ['periodUs', '控制中斷週期', 20, 200, 5, 50, 'µs'],
      ['divs', '除法次數', 0, 20, 1, 2, '次'],
    ],
    choices: [['mem', '程式從哪裡執行', [['ram', `RAM（每指令 ${COST.ram} 週期）`], ['flash', `快閃記憶體（每指令 ${COST.flash} 週期）`]]]],
    compute(v) {
      const at = (instr) => isrBudget({ instr, cpi: COST[v.mem], divs: v.divs, clockMHz: v.clockMHz, periodUs: v.periodUs });
      const b = at(v.instr), top = v.periodUs * 1.5;
      const status = b.timeUs > v.periodUs
        ? ['bad', `估計 ${f(b.timeUs, 1)} µs，比 ${v.periodUs} µs 的週期還長：每一拍都跑不完。要減少指令數、提高時脈，或把週期拉長。`]
        : b.marginUs < 0 ? ['bad', `超過預算 ${f(-b.marginUs, 1)} µs。這一拍還跑得完，但主迴圈只剩 ${f(100 - b.usagePct, 0)}% 的時間。${v.mem === 'flash' ? '程式從快閃記憶體執行，每個指令多等一個週期；搬到 RAM 試試。' : '最大的一項通常是一般指令，先從指令數下手。'}`]
        : ['ok', `離預算還有 ${f(b.marginUs, 1)} µs。這是照最壞路徑估的；接著用測試腳與示波器量，兩個數字差超過 15% 就要找原因。`];
      return {
        readouts: [
          ['總週期數', `${f(b.cycles, 0)} 週期`],
          ['估計的最壞執行時間', `${f(b.timeUs, 1)} µs`],
          [`時間預算（週期的 ${FW.sharePct}%）`, `${f(b.budgetUs, 1)} µs`],
          ['佔週期的比例', `${f(b.usagePct, 0)}%`],
          ['離預算還有', `${f(b.marginUs, 1)} µs`],
        ],
        status,
        plot: {
          xLabel: '最壞路徑的指令數', yLabel: '估計執行時間（µs）', x: [200, 4000], y: [0, top],
          series: [{ label: '估計時間', points: range(200, 4000, 100).map((n) => [n, at(n).timeUs]), tone: 'main' }],
          markers: [{ x: v.instr, y: b.timeUs, tone: 'alt' }],
          hlines: [{ y: b.budgetUs, label: '預算' }, { y: v.periodUs, label: '週期' }],
        },
      };
    },
  },

  // 規則與流程為主的課節不放圖解，只顯示練習題。
  'dfw-crash': null,

  'dfw-memory': {
    kicker: 'LAB · 堆疊水位',
    title: '各層疊起來，堆疊還剩多少',
    intro: '主迴圈、通訊中斷、控制中斷都用同一塊堆疊；例外處理固定 60 字，永遠算在最上面。調整每一層的用量與堆疊大小，看最壞情況還剩多少。這一章的規則是至少留四分之一。',
    knobs: [
      ['size', '堆疊大小', 512, 2048, 64, 1024, '字'],
      ['main', '主迴圈最深的呼叫鏈', 100, 600, 10, 310, '字'],
      ['comm', '通訊中斷', 50, 400, 10, 150, '字'],
      ['ctrl', '控制中斷', 50, 400, 10, 180, '字'],
    ],
    choices: [['nest', '中斷之間', [['on', '控制中斷可以打斷通訊中斷'], ['off', '不互相打斷']]]],
    compute(v) {
      const used = stackWorst({ main: v.main, comm: v.comm, ctrl: v.ctrl, nested: v.nest === 'on' });
      const m = stackMargin({ size: v.size, used });
      const status = m.overflow
        ? ['bad', `最壞情況要 ${used} 字，比堆疊多 ${-m.free} 字。多出來的部分會寫到堆疊旁邊的變數上，而且不會有任何錯誤訊息。`]
        : m.freePct < 25 ? ['bad', `最壞情況還放得下，但只剩 ${f(m.freePct, 1)}%，不到四分之一。估算只要低估一點，或下一版多一層呼叫，就會溢位。堆疊至少要 ${m.needFor25} 字。`]
        : ['ok', `最壞情況用 ${used} 字，還剩 ${f(m.freePct, 1)}%。${v.nest === 'on' ? '兩層中斷是相加的；' : '中斷只會有一層，取比較大的那個；'}實測的水位應該低於這個數字，高於它就代表估算漏了東西。`];
      return {
        readouts: [
          ['最壞堆疊用量', `${used} 字`],
          ['剩餘', `${String(m.free).replace('-', '−')} 字`],
          ['剩餘比例', `${f(m.freePct, 1)}%`],
          ['留足四分之一需要的大小', `${m.needFor25} 字`],
        ],
        status,
        plot: {
          xLabel: '堆疊大小（字）', yLabel: '最壞情況的剩餘比例（%）', x: [512, 2048], y: [-50, 100],
          series: [{ label: '剩餘比例', points: range(512, 2048, 64).map((s) => [s, stackMargin({ size: s, used }).freePct]), tone: 'main' }],
          markers: [{ x: v.size, y: m.freePct, tone: 'alt' }],
          hlines: [{ y: 25, label: '至少留 25%' }],
        },
      };
    },
  },

  'dfw-toolchain': {
    kicker: 'LAB · 變異測試',
    title: '覆蓋率很高，改壞了會不會被抓到',
    intro: '對一個模組做若干個變異，每個只改壞一處；其中一成改了之後行為其實沒變，不列入計算。簡化模型：變異平均落在各行，只有落在「測試執行得到，而且結果有被檢查」的行才會被抓到。',
    knobs: [
      ['mutants', '變異總數', 20, 200, 10, 40, '個'],
      ['coveragePct', '測試執行到的行（行覆蓋率）', 0, 100, 5, 90, '%'],
      ['assertedPct', '其中結果有被檢查的比例', 0, 100, 5, 85, '%'],
    ],
    compute(v) {
      const at = (assertedPct) => mutationModel({ mutants: v.mutants, coveragePct: v.coveragePct, assertedPct });
      const r = at(v.assertedPct);
      const status = r.survived === 0
        ? ['ok', `${r.valid} 個有效變異全部被抓到：每一處改壞，都至少有一個測試會失敗。這只代表這批變異；換一批改法，還是可能找到空洞。`]
        : r.scorePct >= 90 ? ['ok', `${r.valid} 個有效變異抓到 ${r.killed} 個。剩下 ${r.survived} 個逐一看：是測試該補，還是那一行其實不需要。`]
        : v.coveragePct >= 80 && r.scorePct < v.coveragePct - 10
          ? ['bad', `行覆蓋率 ${v.coveragePct}%，抓到率卻只有 ${f(r.scorePct, 0)}%。有 ${r.survived} 個改壞的版本照樣全部通過：這些行被執行過，但沒有測試去檢查它們算出來的結果。`]
          : ['bad', `抓到率 ${f(r.scorePct, 0)}%，還有 ${r.survived} 個改壞的版本沒被發現。${v.coveragePct < 80 ? '先補上沒被執行到的路徑，' : '為存活的變異各補一個會失敗的測試，'}優先處理保護與限制的邊界。`];
      return {
        readouts: [
          ['有效變異（扣掉行為沒變的）', `${r.valid} 個`],
          ['被測試抓到', `${r.killed} 個`],
          ['改壞了仍然全部通過', `${r.survived} 個`],
          ['變異抓到率', `${f(r.scorePct, 0)}%`],
        ],
        status,
        plot: {
          xLabel: '結果有被檢查的比例（%）', yLabel: '變異抓到率（%）', x: [0, 100], y: [0, 100],
          series: [{ label: '抓到率', points: range(0, 100, 5).map((a) => [a, at(a).scorePct]), tone: 'main' }],
          markers: [{ x: v.assertedPct, y: r.scorePct, tone: 'alt' }],
          hlines: [{ y: v.coveragePct, label: '行覆蓋率' }],
        },
      };
    },
  },

  'dfw-bypass': null,

  'dfw-regmap': {
    kicker: 'LAB · 暫存器比例',
    title: '輸入一個電壓，看線上傳的是什麼數字',
    intro: '選一格代表多少、暫存器是哪一種，再拖動要寫入的電壓。看它變成哪個整數、拆成哪些字，以及超出範圍卻硬寫進去時，對方會讀回什麼。',
    knobs: [['value', '要寫入的電壓', -400, 700, 0.5, 230.5, 'V']],
    choices: [
      ['lsb', '一格代表', [['0.01', '0.01 V'], ['0.1', '0.1 V'], ['0.001', '0.001 V']]],
      ['kind', '暫存器', [['u16', '16 位元無號'], ['s16', '16 位元有號'], ['u32', '32 位元無號（兩個字）']]],
    ],
    compute(v) {
      const lsb = Number(v.lsb), digits = v.lsb.length - 2;
      const opt = { lsb, bits: v.kind === 'u32' ? 32 : 16, signed: v.kind === 's16' };
      const r = encodeReg({ value: v.value, ...opt });
      const w = splitWords(r.wire);
      const raw = String(r.raw).replace('-', '−');
      const words = v.kind === 'u32' ? `高字 ${hex(w.high)}、低字 ${hex(w.low)}` : hex(r.wire);
      const status = r.inRange
        ? ['ok', `${f(v.value, 1)} V 寫成 ${raw}。對方照同一張表乘回 ${v.lsb} V 就是原值。如果對方以為一格是十倍大，會讀成 ${f(r.raw * lsb * 10, 1)} V，而且封包檢查完全正常。`]
        : r.raw < r.min ? ['bad', `${f(v.value, 1)} V 低於下限 ${f(r.minValue, digits)} V。不檢查就寫，剩下的位元會被對方讀成 ${f(r.wrappedValue, digits)} V。這筆寫入應該被拒絕並回報錯誤。`]
        : ['bad', `${f(v.value, 1)} V 換算後是 ${raw}，超過上限 ${r.max}（${f(r.maxValue, digits)} V）。硬寫進去高位元會被截掉，對方讀回 ${f(r.wrappedValue, digits)} V。要嘛拒絕，要嘛把一格放大或改用 32 位元。`];
      return {
        readouts: [
          ['換算後的整數', raw],
          ['線上的字（十六進位）', words],
          ['可表示的範圍', `${f(r.minValue, digits)} 到 ${f(r.maxValue, digits)} V`],
          ['不檢查範圍時對方讀回', `${f(r.wrappedValue, digits)} V`],
        ],
        status,
        plot: {
          xLabel: '要寫入的電壓（V）', yLabel: '對方讀回的電壓（V）', x: [-400, 700], y: [-400, 700],
          series: [
            { label: '不檢查範圍', points: range(-400, 700, 2.5).map((x) => [x, encodeReg({ value: x, ...opt }).wrappedValue]), tone: 'warn' },
            { label: '應該讀回的值', points: [[-400, -400], [700, 700]], tone: 'mute', dashed: true },
          ],
          markers: [{ x: v.value, y: Math.max(-400, Math.min(700, r.wrappedValue)), tone: r.inRange ? 'main' : 'warn' }],
        },
      };
    },
  },

  'dfw-whole-buck': {
    kicker: 'LAB · 一支完整的韌體',
    title: '拿掉一段，看是哪一段在保護你',
    intro: `48 V 降成 12 V 的 Buck。劇本固定：5 ms 下令開機，${BUCK.loadMs} ms 負載從 2 A 加到 6 A，${BUCK.shortMs} 到 ${BUCK.shortEndMs} ms 輸出短路，${BUCK.clearMs} ms 有人清除故障。拖動時間看每一層在做什麼，再試著拿掉其中一段。簡化模型：開關動作已經平均掉，數字都是教學虛構。`,
    knobs: [['ms', '看哪一個時刻', 0, BUCK.endMs, 1, 35, 'ms']],
    choices: [
      ['ramp', '緩升', [['on', '有'], ['off', '拿掉']]],
      ['limit', '電流限制', [['on', '有'], ['off', '拿掉']]],
      ['check', '開機前檢查輸入', [['on', '有'], ['off', '拿掉']]],
      ['latch', '故障鎖住，等人清除', [['on', '有'], ['off', '拿掉']]],
    ],
    compute(v) {
      const r = buckOf(v), s = r.samples[Math.min(r.samples.length - 1, Math.round(v.ms * 2))], now = BUCK_NOW[s.state];
      const missing = [v.ramp, v.limit, v.check, v.latch].filter((x) => x === 'off').length;
      const notes = [];
      if (r.faults[0] === 'VIN') notes.push('輸入還沒升上來就開機，馬上因為輸入太低跳故障。');
      if (r.startPeak > BUCK.iTrip) notes.push(`開機時電流衝到 ${f(r.startPeak, 1)} A，超過 ${BUCK.iTrip} A 的保護門檻，${v.latch === 'on' ? '電源開不起來' : '電源一再跳機'}。`);
      else if (v.ramp === 'off' && r.startPeak > 9) notes.push(`開機電流衝到 ${f(r.startPeak, 1)} A，靠電流限制擋住才沒有跳機。`);
      else if (v.ramp === 'off') notes.push('沒有緩升，清除故障後再開機，電流同樣會一下子衝上去。');
      if (v.limit === 'off' && r.peak <= BUCK.iTrip) notes.push('短路時電源沒在運轉，所以這次看不出少了電流限制的後果。');
      else if (v.limit === 'off' && r.startPeak <= BUCK.iTrip) notes.push(`碰到短路或突然開機時沒有限制擋著，電流最高衝到 ${f(r.peak, 1)} A，只剩過流保護這最後一道。`);
      if (v.latch === 'off') notes.push(`故障沒有鎖住，短路還在就自己重新送電 ${r.retries} 次。`);
      const status = missing === 0
        ? ['ok', `四段都在：開機電流最多 ${f(r.startPeak, 1)} A；短路時電流被限制在 ${f(r.peak, 1)} A，5 ms 後判定短路並關機，等人清除才重新開機。`]
        : ['bad', notes.join('')];
      return {
        readouts: [
          ['現在的狀態', now[0] + (s.fault ? `（${BUCK_FAULT[s.fault]}）` : '')],
          ['控制中斷（每 50 µs）', now[1]],
          ['慢速工作（每 1 ms）', now[2]],
          ['輸出電壓', `${f(s.vout, 2)} V`],
          ['電感電流', `${f(s.il, 2)} A`],
          ['整段最大電流', `${f(r.peak, 1)} A`],
        ],
        status,
        plot: {
          xLabel: '時間（ms）', yLabel: '電壓（V）、電流（A）', x: [0, BUCK.endMs], y: [0, 20],
          series: [
            { label: '輸出電壓', points: r.samples.map((p) => [p.ms, p.vout]), tone: 'main' },
            { label: '電感電流', points: r.samples.map((p) => [p.ms, p.il]), tone: 'alt' },
          ],
          hlines: [{ y: BUCK.iTrip, label: `過流保護 ${BUCK.iTrip} A` }],
          vlines: [{ x: v.ms, label: now[0] }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩個圖解。
export const FEATURED = ['dfw-param-pass', 'dfw-isr-budget'];

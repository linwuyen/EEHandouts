// 「系統行為：順序、狀態與故障」章的互動圖解宣告。畫面由 digital/shared/param-lab.js 產生。
// 文字都是純文字；compute() 是純函式，數值全部由 model.js 計算。數字都是教學虛構。
import {
  PSU, POWERUP, powerUp, RANGE, rangeChange, STATES, COMMANDS, REASONS, commandRule,
  heartbeat, heartbeatTimeout, acQualify, busAfterMs, debounce, rpn, fmeaAfter, RPN_LIMIT,
} from './model.js';

const f = (n, d = 0) => n.toFixed(d).replace('-', '−');
const RANGE_NAME = { low: '低壓檔', high: '高壓檔' };

// 很小或很大的次數，寫成「a × 10 的 b 次方」。
function count(x) {
  if (x >= 100) return f(x, 0);
  if (x >= 0.01) return f(x, 2);
  const [mant, exp] = x.toExponential(1).split('e');
  return `${mant} × 10 的 ${String(Number(exp)).replace('-', '−')} 次方`;
}
// 平均多久一次（輸入是小時）。
function span(hours) {
  if (hours < 1 / 60) return `${f(hours * 3600, 1)} 秒`;
  if (hours < 1) return `${f(hours * 60, 1)} 分鐘`;
  if (hours < 48) return `${f(hours, 1)} 小時`;
  if (hours < 2 * 8760) return `${f(hours / 24, 0)} 天`;
  if (hours < 8760e6) return `${f(hours / 8760, 0)} 年`;
  return '超過一百萬年';
}

export const LABS = {
  'dseq-powerup': {
    kicker: 'LAB · 上電順序',
    title: '等量測確認，還是等固定時間？',
    intro: '直流鏈電容 1000 µF，輸入峰值 325 V，線路阻抗 1 Ω。四步的逾時是 600、50、300、100 ms。拖動預充電阻與升壓斜率，看每一步花多久、會不會逾時。預充曲線把輸入簡化成固定直流源；數字都是教學虛構。',
    knobs: [
      ['rOhm', '預充電阻', 20, 300, 10, 100, 'Ω'],
      ['slope', '直流鏈升壓斜率', 0.1, 2, 0.1, 0.5, 'V/ms'],
      ['holdMs', '確認要維持', 0, 100, 10, 20, 'ms'],
    ],
    choices: [
      ['mode', '預充怎麼結束', [['confirm', '等電壓到 293 V'], ['fixed', '固定等 300 ms']]],
      ['precharge', '預充電路', [['ok', '正常'], ['open', '電阻開路']]],
    ],
    compute(v) {
      const r = powerUp(v), T = POWERUP.timeoutMs;
      const step = (key) => r.steps.find((s) => s.key === key);
      const bus = step('bus');
      const readouts = [
        ['預充結束', r.failed === 'precharge' ? `${T.precharge} ms 逾時` : `第 ${f(step('precharge').ms)} ms`],
        ['閉合主繼電器時的電壓差', r.deltaV === null ? '沒有閉合' : `${f(r.deltaV)} V`],
        ['估計湧浪電流', r.inrushA === null ? '沒有閉合' : `${f(r.inrushA)} A`],
        ['直流鏈到 380 V 並維持', !bus ? '沒有走到這一步' : bus.ok ? `花 ${f(bus.ms)} ms` : `${T.bus} ms 逾時`],
        ['結果', r.failed ? `第 ${f(r.totalMs)} ms 判定失敗` : `第 ${f(r.totalMs)} ms 就緒`],
      ];
      let status;
      if (r.failed === 'precharge') {
        status = v.precharge === 'open'
          ? ['idle', `預充電阻開路，直流鏈一直是 0 V。${T.precharge} ms 逾時後打開預充繼電器並回報；主繼電器沒有閉合，所以沒有湧浪。沒有逾時的話，程式會永遠停在這一步。`]
          : ['bad', `時間常數 ${f(r.tauMs)} ms，充到 90% 再維持，超過 ${T.precharge} ms 的逾時：正常的機器被判成失敗。電阻或電容改了，逾時要跟著重算。`];
      } else if (v.mode === 'fixed' && r.closeV < POWERUP.prechargeFraction * PSU.vPeak) {
        status = ['bad', `固定等 ${POWERUP.fixedMs} ms 就閉合：直流鏈才 ${f(r.closeV)} V，還沒到 293 V 的門檻，和輸入峰值差 ${f(r.deltaV)} V，湧浪約 ${f(r.inrushA)} A。命令照時間送了，電容其實還沒充好。`];
      } else if (r.failed === 'bus') {
        status = ['bad', `直流鏈沒有在 ${T.bus} ms 內到 380 V 並維持 ${f(v.holdMs)} ms，判定逾時，依相反順序退回：停輸入級、打開主繼電器、打開預充。`];
      } else if (v.mode === 'fixed') {
        status = ['idle', `這組數字下固定等 ${POWERUP.fixedMs} ms 剛好夠（電壓差 ${f(r.deltaV)} V）。但程式沒有在看電壓：把電阻調大或改成開路，它照樣會閉合。`];
      } else {
        status = ['ok', `四步都由量測確認，共 ${f(r.totalMs)} ms。閉合主繼電器時只差 ${f(r.deltaV)} V。最壞情況是四個逾時相加 1050 ms，之後一定會回報成功或失敗。`];
      }
      return {
        readouts, status,
        plot: {
          xLabel: '時間（ms）', yLabel: '直流鏈電壓（V）', x: [0, 1200], y: [0, 450],
          series: [{ label: '直流鏈電壓', points: r.points, tone: 'main' }],
          hlines: [{ y: POWERUP.prechargeFraction * PSU.vPeak, label: '預充門檻 293 V' }, { y: POWERUP.readyFraction * PSU.busV, label: '就緒門檻 380 V' }],
          vlines: r.deltaV === null ? [] : [{ x: step('precharge').ms, label: '閉合主繼電器' }],
        },
      };
    },
  },

  'dseq-range': {
    kicker: 'LAB · 換檔交易',
    title: '在某一步失敗時，機器停在哪裡？',
    intro: '從低壓檔（最高 40 V，每格 10 mV）換到高壓檔（最高 80 V，每格 20 mV）。選一個失敗點與處理方式，看結束時繼電器、係數與輸出是不是還一致。數字都是教學虛構。',
    knobs: [
      ['setV', '換檔前的輸出電壓', 5, 40, 1, 30, 'V'],
      ['slope', '緩降與緩升斜率', 0.5, 5, 0.5, 2, 'V/ms'],
    ],
    choices: [
      ['failAt', '哪一步出問題', [['none', '全部成功'], ['zero', '電流不歸零'], ['relay', '繼電器沒動'], ['cal', '新係數檢查碼錯']]],
      ['policy', '失敗時的處理', [['safe', '退回安全狀態'], ['ignore', '不檢查，照順序做完'], ['stay', '停在那一步等']]],
    ],
    compute(v) {
      const r = rangeChange(v);
      const points = [[0, v.setV], [r.rampMs, 0]];
      if (r.output === 'on') points.push([r.upAtMs, 0], [r.totalMs, r.actualV]);
      points.push([250, r.output === 'on' ? r.actualV : 0]);
      const readouts = [
        ['繼電器實際檔位', RANGE_NAME[r.relay]],
        ['使用中的係數', `${RANGE_NAME[r.cal]}（每格 ${f(RANGE[r.cal].voltPerCount * 1000)} mV）`],
        ['輸出', r.output === 'on' ? `實際 ${f(r.actualV, 1)} V，畫面顯示 ${f(v.setV, 1)} V` : r.output === 'off' ? '已關閉' : '停在 0 V，沒有關閉'],
        ['交易耗時', r.totalMs === null ? '不會結束' : `${f(r.totalMs, 1)} ms`],
      ];
      let status;
      if (r.hazard === 'stuck') {
        status = ['bad', `交易停在一半：輸出是 0 V 但沒有關閉，設定命令一直被拒絕${r.consistent ? '' : '，而且繼電器在高壓檔、係數還是低壓檔'}。沒有逾時與退回，機器就卡在沒有人定義過的狀態。`];
      } else if (r.hazard === 'arc') {
        status = ['bad', '沒有確認電流就切繼電器：接點帶著電流分開會拉弧。這一次看起來成功，接點壽命卻少了一截，而且沒有任何紀錄。'];
      } else if (r.hazard === 'mismatch' && r.relay === 'low') {
        status = ['bad', `繼電器其實沒動，係數卻換成高壓檔：畫面顯示 ${f(v.setV, 1)} V，實際只有 ${f(r.actualV, 1)} V。每個數字各自都合理，所以不會有任何警告。`];
      } else if (r.hazard === 'mismatch') {
        status = ['bad', `新係數載入失敗卻繼續升壓：硬體每格 20 mV，韌體還當成 10 mV。設定 ${f(v.setV, 1)} V，實際輸出 ${f(r.actualV, 1)} V，是設定的兩倍。`];
      } else if (v.failAt === 'none') {
        status = ['ok', `六步都確認過：降到零 ${f(r.rampMs, 1)} ms、確認零電流 ${RANGE.zeroMs} ms、繼電器 ${RANGE.relayMs} ms、換係數 ${RANGE.calMs} ms、升回 ${f(r.rampMs, 1)} ms。檔位、係數與限制值同屬高壓檔。`];
      } else {
        const why = { zero: `電流 ${RANGE.zeroTimeoutMs} ms 內沒有歸零，繼電器沒有動`, relay: `繼電器 ${RANGE.relayTimeoutMs} ms 內沒有讀回，命令切回低壓檔並讀回確認`, cal: '新係數檢查碼不對，把繼電器切回低壓檔並讀回' }[v.failAt];
        status = ['ok', `${why}。輸出關閉並回報原因：沒有換成，但繼電器與係數仍然同屬低壓檔，機器在已知的安全狀態。`];
      }
      return {
        readouts, status,
        plot: {
          xLabel: '時間（ms）', yLabel: '實際輸出電壓（V）', x: [0, 250], y: [0, 85],
          series: [{ label: '實際輸出', points, tone: r.hazard === 'none' ? 'main' : 'warn' }],
          hlines: [{ y: v.setV, label: `設定 ${f(v.setV)} V` }],
        },
      };
    },
  },

  'dseq-transition': {
    kicker: 'LAB · 狀態 × 命令',
    title: '這個狀態收到這筆命令，該怎麼回？',
    intro: '選一個狀態與一筆命令，看規則表的答案：接受、排隊，或拒絕並附原因碼。目前在低壓檔，設定電壓的上限是 40 V。規則是教學用的一種設計，不是唯一的答案。',
    knobs: [['value', '設定電壓的數值', 0, 100, 5, 30, 'V']],
    choices: [
      ['state', '機器狀態', Object.entries(STATES)],
      ['cmd', '收到的命令', Object.entries(COMMANDS)],
    ],
    compute(v) {
      const r = commandRule(v), state = STATES[v.state];
      const reply = r.result === 'accept' ? '成功' : r.result === 'queue' ? '已排隊（尚未生效）' : `拒絕，原因碼 ${r.code}`;
      const readouts = [
        ['結果', { accept: '接受', queue: '排隊', reject: '拒絕' }[r.result]],
        ['原因碼', `${r.code} ${REASONS[r.code]}`],
        ['之後的狀態', STATES[r.next]],
        ['回覆給對方', reply],
      ];
      let status;
      if (r.result === 'queue') {
        status = ['idle', '啟動中先記下來，回覆「已排隊」而不是「成功」。啟動完成時再檢查一次：沒有過期、仍在範圍內，才套用；過期就丟掉並通知對方。'];
      } else if (r.result === 'accept') {
        status = ['ok', v.cmd === 'off' ? (['standby', 'stopping', 'clearing', 'latched'].includes(v.state) ? '輸出本來就關著或正在關：往安全方向的命令重複送也回成功。' : '「輸出關」在任何狀態都接受：中止目前的動作，走停止或退回流程。')
          : v.cmd === 'setv' ? (v.state === 'running' ? `${f(v.value)} V 在上限 40 V 以內，運轉中直接套用，輸出由緩升或緩降走過去。` : `${f(v.value)} V 在範圍內，先存起來；輸出沒有開，所以不會輸出。`)
            : v.cmd === 'clear' ? '原因碼 0：開始清除。機器進入「故障清除中」，重新評估故障是否還成立。'
              : v.cmd === 'on' && v.state === 'running' ? '輸出已經開著，要求與現況一致，回覆成功，不重新啟動。'
                : `${state}可以直接執行這筆命令，回覆成功並開始動作。`];
      } else {
        status = ['bad', [
          '',
          '這個狀態沒有鎖住的故障可清。同一筆命令再送一次，結果也一樣；對方應該先讀狀態，確認自己的認知。',
          `${f(v.value)} V 超出目前檔位的 0 到 40 V。對方要改數值，或先換到高壓檔。`,
          `${state}還沒結束：這筆命令現在不做，也不排隊。等狀態穩定後重送就會成功。`,
          '保護鎖住時只接受「輸出關」與「清除故障」。對方要先讀故障原因，排除後再清除。',
        ][r.code]];
      }
      return { readouts, status };
    },
  },

  'dseq-heartbeat': {
    kicker: 'LAB · 心跳逾時',
    title: '多久沒聽到，才算失聯？',
    intro: '接收端每 1 ms 檢查一次「距離上一筆心跳多久了」。拖動週期、次數與餘裕，看逾時時間、最慢多久發現，以及撐得過連續掉幾筆。數字都是教學虛構。',
    knobs: [
      ['periodMs', '心跳週期', 1, 50, 1, 10, 'ms'],
      ['misses', '漏掉次數 n', 1, 10, 1, 3, '次'],
      ['marginMs', '抖動餘裕', 0, 10, 0.5, 2, 'ms'],
      ['limitMs', '系統容許的失聯時間', 10, 300, 10, 50, 'ms'],
    ],
    choices: [['jitter', '對方送出最多晚多少', [['1', '晚 1 ms'], ['4', '晚 4 ms']]]],
    compute(v) {
      const jitterMs = Number(v.jitter), r = heartbeat({ ...v, jitterMs });
      const line = Array.from({ length: 10 }, (_, k) => [k + 1, heartbeatTimeout(v.periodMs, k + 1, v.marginMs)]);
      const readouts = [
        ['逾時時間', `${f(r.timeoutMs, 1)} ms`],
        ['最慢多久發現', `${f(r.worstMs, 1)} ms`],
        ['最快多久發現', `${f(r.bestMs, 1)} ms`],
        ['撐得過連續掉包', r.tolerated < 0 ? '0 筆（沒掉也誤判）' : `${r.tolerated} 筆`],
      ];
      const status = r.tolerated < 0
        ? ['bad', `對方正常送出時，兩筆之間最長 ${f(v.periodMs + jitterMs, 1)} ms，已經超過逾時 ${f(r.timeoutMs, 1)} ms：一筆都沒掉也會被判失聯。抖動餘裕要大於對方的晚到量。`]
        : r.worstMs > v.limitMs
          ? ['bad', `對方當掉後最慢 ${f(r.worstMs, 1)} ms 才發現，超過系統容許的 ${f(v.limitMs)} ms。這段時間功率級還照舊命令運轉；要縮短週期或減少次數。`]
          : v.marginMs < jitterMs
            ? ['bad', `餘裕 ${f(v.marginMs, 1)} ms 小於對方的晚到量 ${f(jitterMs)} ms：第 ${v.misses} 筆晚一點到，就趕不上逾時。實際只撐得過連續 ${r.tolerated} 筆。`]
            : r.tolerated === 0
              ? ['idle', '掉一筆就判失聯。反應最快，但通訊偶爾掉一筆就會停機；確認現場的掉包率真的夠低再這樣設。']
              : ['ok', `連續掉 ${r.tolerated} 筆還撐得住，最慢 ${f(r.worstMs, 1)} ms 發現，在容許的 ${f(v.limitMs)} ms 以內。`];
      return {
        readouts, status,
        plot: {
          xLabel: '漏掉次數 n', yLabel: '逾時時間（ms）', x: [1, 10], y: [0, Math.max(v.limitMs, line[9][1]) * 1.1],
          series: [{ label: '逾時時間', points: line, tone: 'main' }],
          markers: [{ x: v.misses, y: r.timeoutMs, tone: 'alt' }],
          hlines: [{ y: v.limitMs, label: `容許 ${f(v.limitMs)} ms` }],
        },
      };
    },
  },

  'dseq-ac-qualify': {
    kicker: 'LAB · 輸入資格與瞬斷',
    title: '瞬斷時，誰先到：恢復、宣告異常，還是欠壓？',
    intro: '輸入 50 Hz，每半週 10 ms 結算一次；連續 M 次不合格才宣告輸入異常。直流鏈從 400 V 放電，低於 320 V 就欠壓。瞬斷不會剛好從半週起點開始，所以這裡只用保守的界線，而且只看電壓有效值這一項：最慢 M + 1 個半週一定宣告；不超過 M − 2 個半週一定不會。數字都是教學虛構。',
    knobs: [
      ['dropMs', '瞬斷長度', 0, 100, 2, 16, 'ms'],
      ['m', '不合格次數 M', 1, 6, 1, 2, '次'],
      ['powerW', '負載功率', 100, 800, 50, 800, 'W'],
      ['capUf', '直流鏈電容', 470, 2200, 10, 1000, 'µF'],
    ],
    compute(v) {
      const r = acQualify(v);
      const points = Array.from({ length: 51 }, (_, k) => [k * 2, busAfterMs(v.capUf, v.powerW, Math.min(k * 2, r.dischargeMs))]);
      const readouts = [
        ['直流鏈保持時間', `${f(r.holdMs, 1)} ms`],
        ['最慢多久宣告異常', `${f(r.worstMs)} ms`],
        ['保證不被宣告的瞬斷', r.rideMs > 0 ? `不超過 ${f(r.rideMs)} ms` : '沒有保證'],
        ['直流鏈最低電壓', `${f(r.endV)} V`],
        ['宣告到欠壓的餘裕', `${f(r.marginMs, 1)} ms`],
      ];
      const late = r.marginMs < 0 ? '但瞬斷再長一點，欠壓就可能比宣告先到。' : '';
      const status = {
        ride: v.dropMs === 0
          ? ['idle', `沒有瞬斷。在這個負載下，直流鏈可以撐 ${f(r.holdMs, 1)} ms；輸入異常最慢 ${f(r.worstMs)} ms 宣告。把瞬斷長度往右拖，看誰先到。`]
          : ['ok', `瞬斷 ${f(v.dropMs)} ms 最多碰到 ${v.m - 1} 次結算，不合格數不到 ${v.m} 次，一定不會被宣告。直流鏈只掉到 ${f(r.endV)} V，機器不停。${late}`],
        maybe: ['idle', `瞬斷 ${f(v.dropMs)} ms：會不會連續 ${v.m} 次不合格，要看它落在半週的哪裡${v.m <= 2 ? '（落在兩個半週的交界，兩次結算都可能不合格）' : ''}。直流鏈掉到 ${f(r.endV)} V，沒有欠壓；宣告或撐過都在掌握中。${late}`],
        declared: ['ok', v.dropMs > r.holdMs
          ? `瞬斷後最慢 ${f(r.worstMs)} ms 宣告輸入異常，直流鏈到 ${f(r.holdMs, 1)} ms 才欠壓，中間至少有 ${f(r.marginMs, 1)} ms 可以存紀錄、發預警。紀錄上的第一個故障是輸入異常，欠壓只是後續。`
          : `瞬斷 ${f(v.dropMs)} ms，最慢 ${f(r.worstMs)} ms 就宣告輸入異常；輸入回來時直流鏈還有 ${f(r.endV)} V，沒有欠壓。之後要重新連續合格 10 次，才算恢復正常。`],
        uv: ['bad', `直流鏈只能撐 ${f(r.holdMs, 1)} ms，宣告最慢卻要 ${f(r.worstMs)} ms：欠壓保護可能先動作，輸出無預警中斷，紀錄上也看不出是輸入的問題。減少 M、加大電容或降低負載。`],
      }[r.outcome];
      return {
        readouts, status,
        plot: {
          xLabel: '瞬斷開始後的時間（ms）', yLabel: '直流鏈電壓（V）', x: [0, 100], y: [280, 410],
          series: [{ label: '直流鏈電壓', points, tone: r.outcome === 'uv' ? 'warn' : 'main' }],
          hlines: [{ y: PSU.busMinV, label: '欠壓 320 V' }],
          vlines: [{ x: r.worstMs, label: '最慢宣告' }],
          markers: [{ x: v.dropMs, y: r.endV, tone: 'alt' }],
        },
      };
    },
  },

  'dseq-fault-pipeline': {
    kicker: 'LAB · 去彈跳',
    title: '多等幾次，換來多少誤報的減少？',
    intro: '連續 n 次都超過門檻才算故障。n 越大，偵測越慢，誤報越少。誤報率假設每次誤判互相獨立，只是粗估；實際雜訊常常成串出現，要用實機長時間測試確認。數字都是教學虛構。',
    knobs: [
      ['n', '去彈跳次數 n', 1, 10, 1, 3, '次'],
      ['periodMs', '檢查週期', 0.1, 5, 0.1, 1, 'ms'],
      ['pPct', '單次誤判機率', 0.1, 10, 0.1, 1, '%'],
      ['deadlineMs', '最久多久要反應', 1, 50, 1, 5, 'ms'],
    ],
    compute(v) {
      const at = (n) => debounce({ n, periodMs: v.periodMs, pFalse: v.pPct / 100 });
      const r = at(v.n);
      const line = Array.from({ length: 10 }, (_, k) => [k + 1, Math.log10(at(k + 1).falsePerHour)]);
      const readouts = [
        ['最慢偵測延遲', `${f(r.worstMs, 1)} ms`],
        ['最快偵測延遲', `${f(r.bestMs, 1)} ms`],
        ['每小時誤報（粗估）', `${count(r.falsePerHour)} 次`],
        ['平均多久誤報一次', span(r.hoursBetween)],
      ];
      const status = r.worstMs > v.deadlineMs
        ? ['bad', `最慢 ${f(r.worstMs, 1)} ms 才判定，超過這個故障能等的 ${f(v.deadlineMs)} ms。減少次數、縮短檢查週期，或把它交給硬體比較器。`]
        : r.hoursBetween < 1000
          ? ['bad', `來得及反應，但平均 ${span(r.hoursBetween)}就誤報一次。現場會覺得機器常常無故停機，最後有人把保護關掉。`]
          : r.hoursBetween < 100000
            ? ['idle', `來得及反應，單看一台平均 ${span(r.hoursBetween)}才誤報一次。但一百台同時運轉時，頻率就是一百倍；出貨量大的產品還要再多等幾次；延遲不夠用時，縮短檢查週期來換更多次數。`]
            : ['ok', `最慢 ${f(r.worstMs, 1)} ms 判定，在 ${f(v.deadlineMs)} ms 以內；誤報粗估平均 ${span(r.hoursBetween)}一次。每多一次，誤報再乘上 ${f(v.pPct, 1)}%。`];
      return {
        readouts, status,
        plot: {
          xLabel: '去彈跳次數 n', yLabel: '每小時誤報次數（10 的幾次方）', x: [1, 10], y: [-24, 8],
          series: [{ label: '誤報次數的對數', points: line, tone: 'main' }],
          markers: [{ x: v.n, y: Math.log10(r.falsePerHour), tone: 'alt' }],
          hlines: [{ y: -3, label: '一千小時一次' }],
        },
      };
    },
  },

  'dseq-fmea': {
    kicker: 'LAB · 風險優先數',
    title: '對策前後，RPN 差多少？',
    intro: '給一個失效模式打三個分數，再選一種對策重新評分。門檻是 RPN 100；嚴重度 9 以上不論 RPN 都要處理。對策的效果是教學用的假設：加偵測讓難檢度降到 2，預防讓發生度減半。',
    knobs: [
      ['s', '嚴重度 S', 1, 10, 1, 9, '分'],
      ['o', '發生度 O', 1, 10, 1, 2, '分'],
      ['d', '難檢度 D', 1, 10, 1, 6, '分'],
    ],
    choices: [['action', '對策', [['none', '還沒有對策'], ['detect', '加一道獨立偵測'], ['prevent', '降低發生率'], ['both', '兩種都做']]]],
    compute(v) {
      const r = fmeaAfter(v), a = r.after;
      const line = Array.from({ length: 10 }, (_, k) => [k + 1, rpn(v.s, a.o, k + 1)]);
      const readouts = [
        ['對策前 RPN', `${v.s} × ${v.o} × ${v.d} = ${r.before}`],
        ['對策後 RPN', `${a.s} × ${a.o} × ${a.d} = ${r.rpn}`],
        ['降幅', `${f(r.dropPct, 1)}%`],
        ['還需要處理嗎', r.stillNeeded ? (r.rpn >= RPN_LIMIT ? '要：RPN 達門檻' : '要：嚴重度 9 以上') : '不用，記錄並定期複查'],
      ];
      const status = !r.needed
        ? ['ok', `RPN ${r.before} 低於門檻 ${RPN_LIMIT}，嚴重度也不到 9：照規則記錄下來、定期複查。分數是排序用的，不代表這一列可以從表上刪掉。`]
        : v.action === 'none'
          ? ['bad', r.before >= RPN_LIMIT ? `RPN ${r.before} 達到門檻 ${RPN_LIMIT}，要有對策。先看三個分數哪一個最容易降。` : `RPN 只有 ${r.before}，但嚴重度 ${v.s}：後果太重，不能因為很少發生、容易發現就不處理。`]
          : r.rpn >= RPN_LIMIT
            ? ['bad', `對策後 RPN 還有 ${r.rpn}，仍達門檻 100。看哪一個分數還很高，針對它再加對策。`]
            : r.severe
              ? ['idle', `RPN 降到 ${r.rpn}，但嚴重度還是 ${v.s}。對策只改變多常發生與多快發現，後果沒有變；這一列要留在審查清單，並用測試證明新的偵測會動作。`]
              : ['ok', `RPN 從 ${r.before} 降到 ${r.rpn}。新的分數現在只是預估：要等對應的測試做過、偵測真的動作，才算數。`];
      return {
        readouts, status,
        plot: {
          xLabel: '難檢度 D', yLabel: '風險優先數 RPN', x: [1, 10], y: [0, Math.max(120, v.s * v.o * 10 * 1.05)],
          series: [{ label: '對策後的 S × O，隨 D 變化', points: line, tone: 'main' }],
          markers: [{ x: v.d, y: r.before, label: '前', tone: 'warn' }, { x: a.d, y: r.rpn, label: '後', tone: 'alt' }],
          hlines: [{ y: RPN_LIMIT, label: '門檻 100' }],
        },
      };
    },
  },
};

// 章節頁的實驗區並排顯示這兩個圖解。
export const FEATURED = ['dseq-powerup', 'dseq-fault-pipeline'];

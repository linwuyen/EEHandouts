// 圖解：A–G 開發階段。點一個階段，看它的交付物、過關條件與前置階段；「回去複習」連回本章課節。
export const STAGES = [
  { id: 'A', short: '係數身份', name: '校正資料', deliver: '單位、三點校正資料、係數有效性規則與獨立的 generation', gate: '三點重建正確；無效輸入被拒絕；寫入失敗能回退到上一版完整係數', learn: [['dmeas-calibration', '三點分段校正']] },
  { id: 'B', short: '逐筆校正', name: '逐筆轉換', deliver: '逐筆正負段校正、中心差分、支路補償與失效規則', gate: '三點、n−1 對齊、缺樣、換代與飽和情境都有獨立手算參考', learn: [['dmeas-branch', '支路補償與中心差分']] },
  { id: 'C', short: '功率統計', name: '物理量統計', deliver: '物理 V／I 的累加、RMS、P、S、PF、峰值', gate: 'DC、AC、負 P、大 DC 小 AC、非整週期、不同長度窗口', learn: [['dmeas-accumulate', '逐筆累加與結算'], ['dmeas-power', 'RMS、P、S、PF']] },
  { id: 'D', short: '連續吞吐', name: '排程', deliver: '持續接收資料、有限步驟結算、超載時明確失效', gate: '生產者不停的模型下，量測積壓、最長服務間隔與交錯情境', learn: [['dmeas-pipeline', '環形暫存區與服務期限']] },
  { id: 'E', short: '一致發布', name: '發布', deliver: '數值、有效性與結果身份一起交付', gate: '多欄位讀取、換代、跨窗讀取都有測試；讀取規則先寫清楚', learn: [['dmeas-evidence', '結果一致性']] },
  { id: 'F', short: '目標建置', name: '目標成本', deliver: '目標晶片建置、記憶體與執行時間紀錄', gate: '有指定產物與實測成本，含通訊負載下的最壞服務間隔', learn: [['dmeas-evidence', '驗證層次']] },
  { id: 'G', short: '實際精度', name: '真實精度', deliver: '以獨立參考校正，掃描檔位、頻率與負載', gate: '對照精度規格與原始量測紀錄，不靠猜測係數', learn: [['dmeas-evidence', '證據能說到哪裡']] },
];

/** 某階段之前的都是前置；順序即表格順序。 */
export const prerequisites = (id) => STAGES.slice(0, STAGES.findIndex((s) => s.id === id)).map((s) => s.id);

export function milestones() {
  return `<div class="milestones" role="group" aria-label="開發階段，點選查看細節">${STAGES.map((s) => `<button type="button" class="milestone" data-ms="${s.id}" aria-pressed="false"><b>${s.id}</b><span>${s.short}</span></button>`).join('')}</div>
<div class="ms-detail" data-ms-detail aria-live="polite"></div>`;
}

export function bind(root) {
  const detail = root.querySelector('[data-ms-detail]');
  function select(id) {
    const before = new Set(prerequisites(id));
    root.querySelectorAll('[data-ms]').forEach((b) => {
      const sid = b.dataset.ms;
      b.setAttribute('aria-pressed', String(sid === id));
      b.classList.toggle('before', before.has(sid));
      b.classList.toggle('current', sid === id);
    });
    const s = STAGES.find((x) => x.id === id);
    detail.innerHTML = `<div class="ms-detail-head"><b>${s.id} · ${s.name}</b><span>${before.size ? `建議先完成：${[...before].join(' → ')}` : '第一步，沒有前置階段'}</span></div>
<div class="ms-detail-grid"><div><small>你要交付什麼</small><p>${s.deliver}</p></div><div><small>怎樣才可進下一關</small><p>${s.gate}</p></div></div>
<p class="ms-learn">回去複習：${s.learn.map(([href, text]) => `<a href="#lesson/dmeas/${href}">${text}</a>`).join('、')}</p>`;
  }
  root.querySelectorAll('[data-ms]').forEach((b) => b.addEventListener('click', () => select(b.dataset.ms)));
  select('A');
}

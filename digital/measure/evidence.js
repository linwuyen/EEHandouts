// 圖解：勾選已取得的驗證證據，看哪些說法有依據、哪些還沒有。
export const LAYERS = [
  { id: 'host', label: '1 · Host 測試', short: 'Host' },
  { id: 'build', label: '2 · 目標晶片建置', short: '建置' },
  { id: 'timing', label: '3 · 板上 timing', short: 'Timing' },
  { id: 'accuracy', label: '4 · 校正與精度', short: '精度' },
];

export const CLAIMS = [
  { id: 'formula', text: '指定測資下，公式算對', needs: 'host' },
  { id: 'state', text: '失效、換代等狀態轉移正確', needs: 'host' },
  { id: 'link', text: '目標晶片程式能編譯與連結', needs: 'build' },
  { id: 'realtime', text: '實測負載下跟得上取樣、不漏樣', needs: 'timing' },
  { id: 'accuracy', text: '指定檔位、頻率、負載下，V／A／W 誤差達標', needs: 'accuracy' },
  { id: 'untested', text: '沒測過的條件也一定成立', needs: null },
];

/** 回傳每個說法的狀態：'proven' | 'missing' | 'impossible'。 */
export function claimStatus(selected) {
  const set = new Set(selected);
  return Object.fromEntries(CLAIMS.map((c) => [c.id, c.needs === null ? 'impossible' : set.has(c.needs) ? 'proven' : 'missing']));
}

const label = { proven: '✓ 有證據', missing: '— 尚未證明', impossible: '✗ 測試無法證明' };

export function render() {
  return `
<section class="viz" data-viz="evidence">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 證據範圍</div>
<h3>手上有哪些 PASS？能說到哪裡？</h3></div></div>
<p>按下你已經取得的驗證層。每一欄只照亮它能回答的那一列；最後一列沒有任何一層能證明。</p>
<div class="viz-controls" role="group" aria-label="已取得的驗證層">${LAYERS.map((l) => `<button type="button" data-ev="${l.id}" aria-pressed="false">${l.label}</button>`).join('')}<button type="button" data-ev-clear>清除</button></div>
<div class="table-wrap"><table class="ev-table"><thead><tr><th>想說的話</th>${LAYERS.map((l) => `<th data-col="${l.id}">${l.short}</th>`).join('')}<th>狀態</th></tr></thead><tbody>
${CLAIMS.map((c) => `<tr data-claim="${c.id}"><td>${c.text}</td>${LAYERS.map((l) => `<td data-col="${l.id}" class="ev-cell">${c.needs === l.id ? '<span class="ev-dot" aria-label="由這一層證明"></span>' : ''}</td>`).join('')}<td class="ev-state" data-state="${c.id}"></td></tr>`).join('')}
</tbody></table></div>
<p style="margin-top:12px"><span class="viz-status idle" data-ev-summary role="status" aria-live="polite"></span></p>
</section>`;
}

export function bind(root) {
  const selected = new Set();
  function draw() {
    const st = claimStatus([...selected]);
    root.querySelectorAll('[data-ev]').forEach((b) => b.setAttribute('aria-pressed', String(selected.has(b.dataset.ev))));
    root.querySelectorAll('[data-col]').forEach((el) => el.classList.toggle('on', selected.has(el.dataset.col)));
    for (const c of CLAIMS) {
      const cell = root.querySelector(`[data-state="${c.id}"]`);
      cell.textContent = label[st[c.id]];
      cell.className = `ev-state ${st[c.id]}`;
      root.querySelector(`[data-claim="${c.id}"]`).classList.toggle('proven', st[c.id] === 'proven');
    }
    const proven = Object.values(st).filter((s) => s === 'proven').length;
    const summary = root.querySelector('[data-ev-summary]');
    summary.className = `viz-status ${proven ? 'ok' : 'idle'}`;
    summary.textContent = selected.size === 0
      ? '還沒選任何證據：目前每一句都只是推測'
      : `${proven} / ${CLAIMS.length - 1} 句有證據支持${proven < CLAIMS.length - 1 ? '；其餘仍要寫成「尚未驗證」' : '；但未測條件仍不能保證'}`;
  }
  root.querySelectorAll('[data-ev]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.ev;
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    draw();
  }));
  root.querySelector('[data-ev-clear]').addEventListener('click', () => {
    selected.clear();
    draw();
  });
  draw();
}

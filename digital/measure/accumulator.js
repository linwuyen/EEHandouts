// 圖解：8 筆配對樣本逐筆送入累加器，送完再結算。
// 教學係數：電壓 0.2 V/count、電流 0.1 A/count、offset 0。
import { windowMetrics } from './math.js';
import { fmt, play, stopWhenDetached } from './viz-util.js';

export const GAIN_V = 0.2;
export const GAIN_I = 0.1;
export const WINDOW = 8;
export const FINISH_STEP = WINDOW + 1; // 第 9 步代表「結算」

/** 第 k 筆（0 起算）的 raw；alt 模式正負交替，電壓與電流同相。 */
export function sampleRaw(k, vRaw, iRaw, mode) {
  const sign = mode === 'alt' && k % 2 === 1 ? -1 : 1;
  return { v: sign * vRaw, i: sign * iRaw };
}

/** 回傳送入 step 筆後的累加狀態；step = 9 時附上結算結果。 */
export function accumulate(vRaw, iRaw, mode, step) {
  const n = Math.min(step, WINDOW);
  const v = [], i = [];
  for (let k = 0; k < n; k++) {
    const s = sampleRaw(k, vRaw, iRaw, mode);
    v.push(GAIN_V * s.v);
    i.push(GAIN_I * s.i);
  }
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  return {
    n,
    v,
    i,
    sv: sum(v),
    sv2: sum(v.map((x) => x * x)),
    svi: sum(v.map((x, k) => x * i[k])),
    result: step >= FINISH_STEP ? windowMetrics(v, i) : null,
  };
}

export function render() {
  return `
<section class="viz" data-viz="accumulator">
<div class="viz-head"><div><div class="viz-kicker">VISUAL · 逐筆累加</div>
<h3>看 8 筆資料怎麼變成一個結果</h3></div></div>
<p>每按一次「下一筆」，就送進一組同時刻的 v、i。核心只是一直加總；<b>送完第 8 筆還要「結算」</b>，才有可讀的 RMS 與功率。教學係數：0.2 V/count、0.1 A/count。</p>
<div class="viz-controls">
<label>電壓 raw <input type="number" data-acc="vraw" value="10" min="-50" max="50" step="1"></label>
<label>電流 raw <input type="number" data-acc="iraw" value="10" min="-50" max="50" step="1"></label>
<label>樣本 <select data-acc="mode"><option value="dc">每筆相同（直流）</option><option value="alt">正負交替（交流方波）</option></select></label></div>
<div class="viz-controls">
<button type="button" data-acc="step">下一筆 ▸</button>
<button type="button" data-acc="play" aria-pressed="false">自動播放</button>
<button type="button" data-acc="reset">重來</button>
<span class="viz-status idle" data-acc="status" role="status" aria-live="polite"></span></div>
<ol class="acc-slots" aria-label="8 筆樣本">${Array.from({ length: WINDOW }, (_, k) => `<li class="acc-slot" data-slot="${k}"><small>#${k + 1}</small><span class="acc-v">—</span><span class="acc-i">—</span></li>`).join('')}<li class="acc-slot acc-finish" data-slot="finish"><small>結算</small><span>Σ ÷ N</span></li></ol>
<div class="acc-rows">
${[['sv', 'Σv', 'V', 'var(--v)'], ['sv2', 'Σv²', 'V²', 'var(--v)'], ['svi', 'Σ(v × i)', 'W', 'var(--teal)'], ['n', 'N', '筆', '#9aa89c']].map(([key, label, unit, color]) => `<div class="acc-row"><span class="acc-label">${label}</span><span class="acc-track"><span class="acc-fill" data-fill="${key}" style="background:${color}"></span></span><span class="acc-value"><b data-sum="${key}">0</b> ${unit}</span></div>`).join('')}</div>
<div class="viz-readout">${[['vavg', 'Vavg', 'V'], ['vrms', 'Vrms', 'V'], ['irms', 'Irms', 'A'], ['p', 'P', 'W'], ['s', 'S', 'VA'], ['pf', 'PF', '']].map(([k, l, u]) => `<div><small>${l}</small><strong data-res="${k}">—</strong> ${u}</div>`).join('')}</div>
<div class="viz-note" data-acc="note"></div>
</section>`;
}

export function bind(root) {
  const $ = (s) => root.querySelector(`[data-acc="${s}"]`);
  let step = 0;
  let stop = null;

  const params = () => ({
    vRaw: Math.max(-50, Math.min(50, Math.round(Number($('vraw').value) || 0))),
    iRaw: Math.max(-50, Math.min(50, Math.round(Number($('iraw').value) || 0))),
    mode: $('mode').value,
  });

  function draw() {
    const { vRaw, iRaw, mode } = params();
    const st = accumulate(vRaw, iRaw, mode, step);
    // 長條長度以這一窗出現過的最大絕對值為滿格，正負交替時 Σv 會回到 0。
    const peak = { sv: 0, sv2: 0, svi: 0 };
    for (let k = 1; k <= WINDOW; k++) {
      const s = accumulate(vRaw, iRaw, mode, k);
      for (const key of Object.keys(peak)) peak[key] = Math.max(peak[key], Math.abs(s[key]));
    }
    for (const key of ['sv', 'sv2', 'svi']) {
      root.querySelector(`[data-sum="${key}"]`).textContent = fmt(st[key], 2);
      root.querySelector(`[data-fill="${key}"]`).style.width = `${peak[key] ? Math.abs(st[key]) / peak[key] * 100 : 0}%`;
    }
    root.querySelector('[data-sum="n"]').textContent = String(st.n);
    root.querySelector('[data-fill="n"]').style.width = `${st.n / WINDOW * 100}%`;

    root.querySelectorAll('[data-slot]').forEach((el) => {
      const k = el.dataset.slot;
      if (k === 'finish') {
        el.classList.toggle('filled', step >= FINISH_STEP);
        el.classList.toggle('current', step === FINISH_STEP);
        return;
      }
      const idx = Number(k);
      const filled = idx < st.n;
      el.classList.toggle('filled', filled);
      el.classList.toggle('current', idx === st.n - 1 && step <= WINDOW);
      el.querySelector('.acc-v').textContent = filled ? `${fmt(st.v[idx], 1)} V` : '—';
      el.querySelector('.acc-i').textContent = filled ? `${fmt(st.i[idx], 2)} A` : '—';
    });

    const r = st.result;
    for (const key of ['vavg', 'vrms', 'irms', 'p', 's', 'pf']) {
      root.querySelector(`[data-res="${key}"]`).textContent = r ? fmt(r[key], key === 'pf' ? 3 : 2) : '—';
    }

    const status = $('status');
    status.className = `viz-status ${step >= FINISH_STEP ? 'ok' : 'idle'}`;
    status.textContent = step === 0 ? '尚未送入資料'
      : step < WINDOW ? `已送入 ${step} / ${WINDOW} 筆`
      : step === WINDOW ? `8 筆已送完，但還沒結算：此時讀不到結果`
      : '✓ 結算完成，可以讀取結果';

    $('note').innerHTML = !r
      ? '先注意長條：Σv² 只會變大，不會被正負抵消；這就是 RMS 能描述交流大小的原因。'
      : mode === 'alt'
        ? `正負交替時 Σv 回到 0，所以 <b>Vavg = ${fmt(r.vavg, 2)} V</b>；但 Σv² 一路累積，<b>Vrms = ${fmt(r.vrms, 2)} V</b>。平均值為 0 不代表沒有訊號。`
        : `每筆都一樣時，Vavg 與 Vrms 相同（${fmt(r.vrms, 2)} V）。純直流的總 RMS 不是 0。`;

    $('step').disabled = step >= FINISH_STEP;
    $('step').textContent = step === WINDOW ? '結算 ▸' : '下一筆 ▸';
  }

  function stopPlay() {
    stop?.();
    stop = null;
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = '自動播放';
  }

  $('step').addEventListener('click', () => {
    stopPlay();
    if (step < FINISH_STEP) step++;
    draw();
  });
  $('play').addEventListener('click', () => {
    if (stop) return stopPlay();
    if (step >= FINISH_STEP) step = 0;
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = '暫停';
    draw();
    stop = play(() => {
      step++;
      draw();
      return step < FINISH_STEP;
    }, 650, () => {
      stop = null;
      $('play').setAttribute('aria-pressed', 'false');
      $('play').textContent = '自動播放';
    });
    stopWhenDetached(root, () => stop?.());
  });
  $('reset').addEventListener('click', () => {
    stopPlay();
    step = 0;
    draw();
  });
  for (const key of ['vraw', 'iraw', 'mode']) {
    $(key).addEventListener('input', draw);
    $(key).addEventListener('change', draw);
  }
  draw();
}

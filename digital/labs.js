// 數位控制與量測分冊的互動實驗入口（ES module）。
// 註冊 window.EE_LABS（章節頁的實驗）與 window.EE_INTERACTIVE（課節內的「操作、預測、驗證」）。
// 所有數值都由本資料夾的教學模型計算；不讀取、不控制任何設備。
import { renderLab } from './control/lab.js';
import * as ring from './measure/ring-buffer.js';
import * as acc from './measure/accumulator.js';
import * as calChart from './measure/calibration-chart.js';
import * as centerDiff from './measure/center-diff.js';
import * as pcurve from './measure/power-curve.js';
import * as evidence from './measure/evidence.js';
import * as stages from './measure/roadmap-stages.js';
import { practice, bindPractice } from './measure/practice.js';
import { threePoint, sineMetrics } from './measure/math.js';
import { fmt } from './measure/viz-util.js';
import { EMBEDDED, packetLab, bufferLab } from './embedded/labs.js';
import { PROTECT, faultLab, rampLab } from './protect/labs.js';
import { createChapters, markExploring } from './shared/chapters.js';
import * as loop from './loop/labs.js';
import * as sync from './sync/labs.js';
import * as sequence from './sequence/labs.js';
import * as firmware from './firmware/labs.js';
import { exercises as loopExercises } from './loop/exercises.js';
import { exercises as syncExercises } from './sync/exercises.js';
import { exercises as sequenceExercises } from './sequence/exercises.js';
import { exercises as firmwareExercises } from './firmware/exercises.js';

// CH05 到 CH08：圖解由宣告產生（shared/param-lab.js），每節下方接練習題。
const PARAM = createChapters([
  { lab: 'loop-lab', ...loop, exercises: loopExercises },
  { lab: 'sync-lab', ...sync, exercises: syncExercises },
  { lab: 'seq-lab', ...sequence, exercises: sequenceExercises },
  { lab: 'fw-lab', ...firmware, exercises: firmwareExercises },
]);

const CAL_POINTS = { rNeg: -10000, r0: 0, rPos: 10000, yNeg: -100, y0: 0, yPos: 102 };

function mountPi(host) {
  const card = document.createElement('div');
  card.className = 'dg-lab-card article-body';
  host.appendChild(card);
  renderLab(card);
}

function calibrationLab(root) {
  root.innerHTML = `<section class="viz" data-viz="calib">
<div class="viz-head"><div><div class="viz-kicker">LAB · 三點分段校正</div><h3>拖動 raw，看它如何變成 V</h3></div></div>
<p>教學示例三點：−10000 count → −100 V、0 count → 0 V、10000 count → 102 V。正半段與負半段的刻度稍微不同，所以每一筆都要先判斷落在中央點哪一側。</p>
<div class="viz-controls"><label style="flex-direction:column;align-items:stretch;width:100%">ADC 原始刻度 raw <output data-cal="raw-out" style="font-family:var(--mono);color:var(--ink)">5000 count</output><input type="range" data-cal="raw" min="-10000" max="10000" step="100" value="5000" aria-label="ADC 原始刻度 raw（count）"></label></div>
<div class="viz-readout"><div><small>校正後</small><strong data-cal="value">—</strong> V</div><div><small>使用的斜率</small><strong data-cal="gain">—</strong> V/count</div><div><small>落在哪一段</small><strong data-cal="side">—</strong></div></div>
</section>${calChart.render()}`;
  const slider = root.querySelector('[data-cal="raw"]');
  let chart = null;
  const update = () => {
    const raw = Number(slider.value);
    const r = threePoint(raw, CAL_POINTS);
    root.querySelector('[data-cal="raw-out"]').textContent = `${raw.toLocaleString('en-US')} count`;
    root.querySelector('[data-cal="value"]').textContent = r.value.toFixed(2);
    root.querySelector('[data-cal="gain"]').textContent = r.gain.toFixed(4);
    root.querySelector('[data-cal="side"]').textContent = r.side === 'positive' ? '正段' : '負段';
    chart?.update(raw);
  };
  chart = calChart.bind(root.querySelector('[data-viz="calchart"]'), (raw) => { slider.value = raw; update(); });
  slider.addEventListener('input', update);
  update();
}

function powerLab(root) {
  const knobs = [
    ['v', '電壓峰值', 0, 200, 5, 100, 'V'],
    ['i', '電流峰值', 0, 5, 0.1, 2, 'A'],
    ['phase', '電流落後角度', 0, 180, 5, 0, '°'],
  ];
  root.innerHTML = `<section class="viz" data-viz="power-lab">
<div class="viz-head"><div><div class="viz-kicker">LAB · 理想正弦功率</div><h3>拖動波形參數，讓公式變直覺</h3></div></div>
<p>理想正弦、整週期、無 DC 偏置。所有數字由你的設定計算，不是任何設備的量測。</p>
<div class="viz-controls">${knobs.map(([k, label, min, max, step, value, unit]) => `<label style="flex-direction:column;align-items:stretch;flex:1 1 180px">${label} <output data-pw="${k}-out" style="font-family:var(--mono);color:var(--ink)">${value} ${unit}</output><input type="range" data-pw="${k}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}（${unit}）"></label>`).join('')}</div>
<div class="viz-readout"><div><small>Vrms</small><strong data-pw="vrms">—</strong> V</div><div><small>Irms</small><strong data-pw="irms">—</strong> A</div><div><small>有功功率 P</small><strong data-pw="p">—</strong> W</div><div><small>視在功率 S</small><strong data-pw="s">—</strong> VA</div><div><small>功率因數 PF</small><strong data-pw="pf">—</strong></div></div>
<p class="viz-note" data-pw="note"></p>
</section>${pcurve.render()}`;
  const $ = (k) => root.querySelector(`[data-pw="${k}"]`);
  const curve = pcurve.bind(root.querySelector('[data-viz="pcurve"]'));
  const update = () => {
    const v = Number($('v').value), i = Number($('i').value), phase = Number($('phase').value);
    knobs.forEach(([k, , , , , , unit]) => { $(`${k}-out`).textContent = `${Number($(k).value)} ${unit}`; });
    const m = sineMetrics(v, i, phase);
    $('vrms').textContent = fmt(m.vrms, 2);
    $('irms').textContent = fmt(m.irms, 3);
    $('p').textContent = fmt(m.p, 2);
    $('s').textContent = fmt(m.s, 2);
    $('pf').textContent = m.pf === null ? '—' : fmt(m.pf, 3);
    $('note').textContent = m.pf === null
      ? '電壓或電流為零，S = 0。P 為 0，但 PF 的分母為零，因此顯示「—」，不把它當成功率因數 0。'
      : phase > 90
        ? `P 為負：依這個方向定義，能量從負載側回送。PF = ${fmt(m.pf, 3)} 保留負號，不要截成 0。`
        : `RMS 不隨相位改變；相位差 ${phase}° 讓 P = S × cos φ = ${fmt(m.p, 2)} W。`;
    curve.update(v, i, phase);
  };
  root.querySelectorAll('input[type=range]').forEach((el) => el.addEventListener('input', update));
  update();
}

function vizLab(module) {
  return (root) => {
    root.innerHTML = module.render();
    module.bind(root.querySelector('.viz'));
  };
}

function stagesLab(root) {
  root.innerHTML = `<section class="viz" data-viz="stages"><div class="viz-head"><div><div class="viz-kicker">VISUAL · 開發階段</div><h3>點一個階段，看交付物與過關條件</h3></div></div><p>A 到 G 依序完成；前面的階段是後面的前置。這是通用的分階段方法，不是任何產品的排程。</p>${stages.milestones()}</section>`;
  stages.bind(root.querySelector('[data-viz="stages"]'));
}

const MEASURE = {
  'dmeas-pipeline': vizLab(ring),
  'dmeas-accumulate': vizLab(acc),
  'dmeas-first-test': null,
  'dmeas-calibration': calibrationLab,
  'dmeas-branch': vizLab(centerDiff),
  'dmeas-power': powerLab,
  'dmeas-evidence': vizLab(evidence),
  'dmeas-roadmap': stagesLab,
  ...EMBEDDED,
  ...PROTECT,
};
const CONTROL = { 'dctl-lab-time': mountPi, 'dctl-lab-freq': mountPi, 'dctl-lab-delay': mountPi };

function mountMeasure(lessonId, host) {
  const wrap = document.createElement('div');
  wrap.className = 'dg-measure';
  host.appendChild(wrap);
  const stage = document.createElement('div');
  wrap.appendChild(stage);
  if (MEASURE[lessonId]) MEASURE[lessonId](stage);
  const drill = practice(lessonId);
  if (drill) {
    wrap.insertAdjacentHTML('beforeend', drill);
    bindPractice(wrap, lessonId);
  }
}

window.EE_INTERACTIVE = {
  has: (id) => Object.hasOwn(CONTROL, id) || Object.hasOwn(MEASURE, id) || PARAM.has(id),
  mount(chapter, lesson, host) {
    if (!host) return;
    host.innerHTML = '';
    if (CONTROL[lesson.id]) CONTROL[lesson.id](host);
    else if (Object.hasOwn(MEASURE, lesson.id)) mountMeasure(lesson.id, host);
    else if (PARAM.has(lesson.id)) PARAM.mountLesson(lesson.id, host);
    else return;
    markExploring(host);
  },
};

window.EE_LABS = {
  mount(id, el) {
    if (!el) return;
    if (PARAM.hasLab(id)) {
      PARAM.mountLab(id, el);
    } else if (id === 'pi-loop') {
      el.innerHTML = '';
      mountPi(el);
    } else if (id === 'measure-lab') {
      el.innerHTML = '<div class="dg-measure"><div data-part="power"></div><div data-part="cal"></div></div>';
      powerLab(el.querySelector('[data-part="power"]'));
      calibrationLab(el.querySelector('[data-part="cal"]'));
    } else if (id === 'embedded-lab') {
      el.innerHTML = '<div class="dg-measure"><div data-part="packet"></div><div data-part="buffer"></div></div>';
      packetLab(el.querySelector('[data-part="packet"]'));
      bufferLab(el.querySelector('[data-part="buffer"]'));
    } else if (id === 'protect-lab') {
      el.innerHTML = '<div class="dg-measure"><div data-part="fault"></div><div data-part="ramp"></div></div>';
      faultLab(el.querySelector('[data-part="fault"]'));
      rampLab(el.querySelector('[data-part="ramp"]'));
    }
  },
};

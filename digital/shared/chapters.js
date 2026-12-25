// 把「參數式圖解 + 練習題」的章節接到頁面上。數位分冊的新章節與下冊共用。
// 每一章交出 LABS（課節 id → 圖解宣告或 null）、FEATURED（章節頁要並排的圖解）與 exercises。
import { renderParamLab } from './param-lab.js';
import { practice, bindPractice, registerExercises } from './practice.js';

/** chapters: [{ lab: 章節實驗 id, LABS, FEATURED, exercises }] */
export function createChapters(chapters) {
  const labs = {}, featured = {};
  for (const c of chapters) {
    Object.assign(labs, c.LABS);
    registerExercises(c.exercises);
    featured[c.lab] = c.FEATURED.map((id) => [id, c.LABS[id]]);
  }
  return {
    has: (lessonId) => Object.hasOwn(labs, lessonId),
    hasLab: (labId) => Object.hasOwn(featured, labId),
    /** The lesson's lab (when it has one) followed by its exercises. */
    mountLesson(lessonId, host) {
      const wrap = document.createElement('div');
      wrap.className = 'dg-measure';
      host.appendChild(wrap);
      if (labs[lessonId]) {
        const stage = document.createElement('div');
        wrap.appendChild(stage);
        renderParamLab(stage, lessonId, labs[lessonId]);
      }
      const drill = practice(lessonId);
      if (drill) {
        wrap.insertAdjacentHTML('beforeend', drill);
        bindPractice(wrap, lessonId);
      }
    },
    /** The chapter page shows the chapter's featured labs one after another. */
    mountLab(labId, el) {
      el.innerHTML = '<div class="dg-measure"></div>';
      for (const [id, lab] of featured[labId]) {
        const part = document.createElement('div');
        el.firstChild.appendChild(part);
        renderParamLab(part, id, lab);
      }
    },
  };
}

// Unlock the lesson's "一句話解釋" box (learning-views.js watches this attribute)
// once the reader has actually operated the model.
export function markExploring(host) {
  const on = () => { if (host.dataset.learningState !== 'EXPLORING') host.dataset.learningState = 'EXPLORING'; };
  host.addEventListener('input', on);
  host.addEventListener('click', (e) => { if (e.target.closest('button,input,select,svg')) on(); });
}

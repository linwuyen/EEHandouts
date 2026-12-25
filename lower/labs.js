// 下冊的互動實驗入口（ES module）。
// 註冊 window.EE_LABS（章節頁的實驗）與 window.EE_INTERACTIVE（課節內的圖解與練習）。
// 所有數值都由各章 model.js 的教學模型計算；不讀取、不控制任何設備。
import { createChapters, markExploring } from '../digital/shared/chapters.js';
import * as pfc from './pfc/labs.js';
import * as inv1 from './inv1/labs.js';
import * as inv3 from './inv3/labs.js';
import * as mlv from './mlv/labs.js';
import * as pv from './pv/labs.js';
import * as res from './res/labs.js';
import { exercises as pfcExercises } from './pfc/exercises.js';
import { exercises as inv1Exercises } from './inv1/exercises.js';
import { exercises as inv3Exercises } from './inv3/exercises.js';
import { exercises as mlvExercises } from './mlv/exercises.js';
import { exercises as pvExercises } from './pv/exercises.js';
import { exercises as resExercises } from './res/exercises.js';

const CHAPTERS = createChapters([
  { lab: 'pfc-lab', ...pfc, exercises: pfcExercises },
  { lab: 'inv1-lab', ...inv1, exercises: inv1Exercises },
  { lab: 'inv3-lab', ...inv3, exercises: inv3Exercises },
  { lab: 'mlv-lab', ...mlv, exercises: mlvExercises },
  { lab: 'pv-lab', ...pv, exercises: pvExercises },
  { lab: 'res-lab', ...res, exercises: resExercises },
]);

window.EE_INTERACTIVE = {
  has: (id) => CHAPTERS.has(id),
  mount(chapter, lesson, host) {
    if (!host || !CHAPTERS.has(lesson.id)) return;
    host.innerHTML = '';
    CHAPTERS.mountLesson(lesson.id, host);
    markExploring(host);
  },
};

window.EE_LABS = {
  mount(id, el) {
    if (el && CHAPTERS.hasLab(id)) CHAPTERS.mountLab(id, el);
  },
};

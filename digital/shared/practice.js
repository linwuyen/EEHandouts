// 「動手練習」：計算題即時判分，選擇題附說明。答對紀錄只存在目前瀏覽器。
// 各章把自己的題目用 registerExercises() 登記進來；數位分冊與下冊共用這一份。
// 題目 id 全站唯一，所以兩冊的答對紀錄共用同一個儲存鍵（backup.js 也只認這一個）。
import { checkAnswer } from './answers.js';
import '../../escape-html.js';

const exercises = {};
/** Add exercise groups ({lessonId: [exercise, ...]}) before the first practice() call. */
export function registerExercises(groups) { Object.assign(exercises, groups); }
const STORE_KEY = 'ee.digital.exercises';
const esc = globalThis.EE_ESC;
const readSolved = () => {
  try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const solvedExercises = readSolved();
const optionSalt = Math.random();
function persistExercises() {
  Object.assign(solvedExercises, readSolved()); // 併入其他分頁剛答對的題目
  try { localStorage.setItem(STORE_KEY, JSON.stringify(solvedExercises)); return true; } catch { return false; }
}

const decimals = (tolerance) => (tolerance >= 0.05 ? 1 : tolerance >= 0.005 ? 2 : 3);
const formatAnswer = (ex) => `${ex.answer.toFixed(decimals(ex.tolerance)).replace('-', '−')}${ex.unit ? ' ' + ex.unit : ''}`;

function exerciseHtml(ex, index) {
  const solved = Boolean(solvedExercises[ex.id]);
  const input = ex.type === 'choice'
    ? `<div class="exercise-options" role="group" aria-label="選項">${window.EE_LEARN.choiceOrder(ex.id, ex.options.length, optionSalt).map((i) => `<button type="button" data-option="${i}">${ex.options[i].text}</button>`).join('')}</div>`
    : `<form class="exercise-form" novalidate><label class="sr-only" for="ex-${ex.id}">你的答案</label><input id="ex-${ex.id}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="輸入數字">${ex.unit ? `<span class="exercise-unit">${esc(ex.unit)}</span>` : ''}<button type="submit">檢查</button></form>`;
  return `<li class="exercise ${solved ? 'solved' : ''}" data-exercise="${ex.id}">
<div class="exercise-no">練習 ${index + 1}<span class="exercise-mark" aria-hidden="true">${solved ? '✓' : ''}</span></div>
<p class="exercise-prompt">${ex.prompt}</p>
${input}
<div class="exercise-actions">${ex.hint ? '<button type="button" class="text-button" data-hint>看提示</button>' : ''}<button type="button" class="text-button" data-solution>看解答</button></div>
<div class="exercise-feedback" role="status" aria-live="polite">${solved ? '<span class="ok">✓ 你之前已答對這題。</span>' : ''}</div></li>`;
}

function scoreText(list) {
  const done = list.filter((ex) => solvedExercises[ex.id]).length;
  return `已答對 ${done} / ${list.length}`;
}

export function practice(chapterId) {
  const list = exercises[chapterId];
  if (!list?.length) return '';
  return `
<section class="practice" data-practice="${chapterId}">
<div class="practice-head">
<h3>動手練習</h3><span class="practice-score">${scoreText(list)}</span></div>
<p class="tiny">讀完再算一次，比重讀更記得住。計算題輸入數字後按「檢查」，答錯可以再試；卡住時先看提示。紀錄只存在這個瀏覽器。</p>
<ol class="exercise-list">${list.map(exerciseHtml).join('')}</ol></section>`;
}

export function bindPractice(main, chapterId) {
  const list = exercises[chapterId];
  const root = main.querySelector(`[data-practice="${chapterId}"]`);
  if (!list || !root) return;
  const score = root.querySelector('.practice-score');

  for (const item of root.querySelectorAll('[data-exercise]')) {
    const ex = list.find((x) => x.id === item.dataset.exercise);
    const feedback = item.querySelector('.exercise-feedback');
    const show = (cls, html) => { feedback.innerHTML = `<span class="${cls}">${html}</span>`; };

    const grade = (input, button) => {
      const result = checkAnswer(ex, input);
      if (result === 'invalid') {
        show('warn', '請輸入數字，例如 12.5 或 −0.5。單位不用輸入。');
        return;
      }
      if (result === 'correct') {
        solvedExercises[ex.id] = true;
        persistExercises();
        item.classList.add('solved');
        item.querySelector('.exercise-mark').textContent = '✓';
        score.textContent = scoreText(list);
        show('ok', `答對了。${ex.explanation}`);
      } else {
        show('bad', ex.type === 'choice' ? '還不對，再想一下。' : '還不對，再算一次。可以先看提示。');
      }
      if (button) {
        item.querySelectorAll('[data-option]').forEach((b) => b.classList.toggle('picked', b === button));
        button.classList.toggle('right', result === 'correct');
        button.classList.toggle('wrong', result === 'wrong');
      }
    };

    item.querySelector('form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      grade(item.querySelector('input').value);
    });
    item.querySelectorAll('[data-option]').forEach((b) => b.addEventListener('click', () => grade(b.dataset.option, b)));
    item.querySelector('[data-hint]')?.addEventListener('click', () => show('hint', `提示：${ex.hint}`));
    item.querySelector('[data-solution]').addEventListener('click', () => {
      const answer = ex.type === 'choice' ? ex.options.find((o) => o.correct).text : formatAnswer(ex);
      show('hint', `解答：<b>${answer}</b>。${ex.explanation}`);
    });
  }
}

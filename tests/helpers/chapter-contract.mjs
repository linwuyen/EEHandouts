/* Shape rules for one chapter of a volume that has no handout pages (digital, lower):
 * lesson text, typeset formulas, parameter labs and exercises. Used by the volume
 * contract tests and by `node scripts/check-chapter.mjs` while writing a chapter. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import vm from 'node:vm';

export const ICONS = ['wave', 'magnet', 'pulse', 'chip', 'rectifier', 'triphase', 'signal'];
const HTML = /<\/?(?:p|br|b|i|strong|em|code|div|span|a|ul|ol|li|h[1-6]|table|tr|td|th|sup|sub|svg)\b[^>]*>/i;

/** Load a volume config and some of its chapter files the way the page does. */
export function loadChapters(config, files) {
  const window = {};
  window.window = window;
  const context = vm.createContext({window, console});
  for (const f of [config, ...files]) vm.runInContext(readFileSync(f, 'utf8'), context, {filename: f});
  return {D: window.EE_DATA, MATH: window.EE_MATH || {}};
}

export function checkTex(tex, where) {
  let depth = 0;
  for (const ch of tex.replace(/\\[{}]/g, '')) { if (ch === '{') depth++; if (ch === '}') depth--; assert.ok(depth >= 0, where + ' TeX braces: ' + tex); }
  assert.equal(depth, 0, where + ' TeX braces: ' + tex);
  assert.ok(!/[\u3400-\u9fff]/.test(tex), where + ' keep CJK out of TeX: ' + tex);
  assert.ok(!/[\u0000-\u001f]/.test(tex), where + ' TeX holds a control character (write it with String.raw): ' + JSON.stringify(tex));
}

/** One chapter object and the EE_MATH map. `diagrams` is the set of known diagram names. */
export function checkChapter(c, MATH, {diagrams = {}, minSections = 3} = {}) {
  for (const k of ['id', 'number', 'title', 'short', 'subtitle', 'accent', 'icon', 'lab']) assert.ok(typeof c[k] === 'string' && c[k].trim(), `${c.id}.${k}`);
  assert.match(c.id, /^[a-z][a-z0-9]*$/, 'chapter id');
  assert.match(c.accent, /^#[0-9A-Fa-f]{6}$/, c.id + ' accent');
  assert.ok(ICONS.includes(c.icon), `${c.id} icon must be one app.js knows: ${ICONS.join(', ')}`);
  assert.ok(Array.isArray(c.goals) && c.goals.length >= 3, `${c.id} goals`);
  assert.ok(Number.isInteger(c.minutes) && c.minutes > 0, `${c.id} minutes`);
  assert.deepEqual(Array.from(c.range), [0, 0], c.id + ' range is [0, 0] on a volume without handout pages');
  assert.ok(Array.isArray(c.lessons) && c.lessons.length >= 3, c.id + ' lessons');
  let formulas = 0;
  for (const l of c.lessons) {
    assert.match(l.id, new RegExp('^' + c.id + '-[a-z0-9-]+$'), 'lesson id starts with its chapter id: ' + l.id);
    assert.equal(l.pages, '', l.id + '.pages is an empty string');
    for (const k of ['title', 'lead', 'formula', 'example', 'trap']) assert.ok(typeof l[k] === 'string' && l[k].trim(), `${l.id}.${k}`);
    assert.ok(Array.isArray(l.explain) && l.explain.length >= 2, `${l.id} explain needs at least 2 paragraphs`);
    assert.ok(Array.isArray(l.points) && l.points.length >= 3, `${l.id} points needs at least 3`);
    assert.ok(l.quiz && Array.isArray(l.quiz.choices) && l.quiz.choices.length >= 3, `${l.id} quiz needs at least 3 choices`);
    assert.ok(Number.isInteger(l.quiz.correct) && l.quiz.correct >= 0 && l.quiz.correct < l.quiz.choices.length, `${l.id} quiz answer index`);
    assert.ok(l.quiz.q && l.quiz.reason, `${l.id} quiz text`);
    assert.equal(new Set(l.quiz.choices).size, l.quiz.choices.length, `${l.id} quiz choices differ`);
    assert.ok(Array.isArray(MATH[l.id]) && MATH[l.id].length >= 1, `${l.id} needs typeset key formulas in EE_MATH`);
    for (const m of MATH[l.id]) { assert.ok(m.label && m.tex, `${l.id} formula label/tex`); checkTex(m.tex, l.id); formulas++; }
    assert.ok(Array.isArray(l.sections) && l.sections.length >= minSections, `${l.id} needs at least ${minSections} deep sections`);
    for (const s of l.sections) {
      assert.ok(s.title && Array.isArray(s.paras) && s.paras.length, `${l.id} section text`);
      if (s.diagram) assert.ok(diagrams[s.diagram], `${l.id} unknown diagram ${s.diagram}`);
      for (const t of s.tex || []) { assert.ok(t.label && t.tex && t.plain, `${l.id} section equation needs label/tex/plain`); checkTex(t.tex, l.id); formulas++; }
      if (s.table) {
        assert.ok(Array.isArray(s.table.head) && s.table.head.length >= 2 && Array.isArray(s.table.rows) && s.table.rows.length, `${l.id} table`);
        for (const row of s.table.rows) assert.equal(row.length, s.table.head.length, `${l.id} table row width`);
      }
      for (const b of s.code || []) assert.ok(b.label && typeof b.text === 'string' && b.text.trim(), `${l.id} code block needs label/text`);
      if (s.detail) assert.ok(s.detail.q && s.detail.a, `${l.id} detail`);
      for (const k of Object.keys(s)) assert.ok(['title', 'paras', 'diagram', 'tex', 'table', 'detail', 'after', 'code'].includes(k), `${l.id} unknown section field ${k}`);
    }
    for (const k of Object.keys(l)) assert.ok(['id', 'title', 'pages', 'lead', 'explain', 'formula', 'example', 'points', 'trap', 'quiz', 'sections', 'open', 'hook'].includes(k), `${l.id} unknown lesson field ${k}`);
    if (l.open !== undefined) checkOpen(l);
  }
  // Choice wording must not give the answer away (the same rule tests/content-contracts.mjs applies to every volume):
  // a correct choice that is clearly the longest is a cue learners can use without knowing the topic.
  const longest = [];
  for (const l of c.lessons) {
    const lengths = l.quiz.choices.map(x => x.length), lead = lengths[l.quiz.correct] - Math.max(...lengths.filter((_, i) => i !== l.quiz.correct));
    if (lead > 0) longest.push(l.id);
    assert.ok(lead <= 6, `${l.id} quiz: the correct choice is ${lead} characters longer than every other choice; make the choices similar in length`);
  }
  assert.ok(longest.length <= c.lessons.length / 3, `${c.id} quiz: the correct choice is the longest in too many lessons (${longest.join(', ')}); at most one third may be`);
  // Text is HTML-escaped on render, so markup or Markdown would show up literally.
  (function walk(v) {
    if (typeof v === 'string') {
      assert.ok(!HTML.test(v), 'no HTML in lesson text: ' + v.slice(0, 60));
      assert.ok(!/\*\*|`/.test(v), 'no Markdown in lesson text: ' + v.slice(0, 60));
      assert.ok(!/\$[^$]+\$/.test(v), 'no inline TeX in lesson text: ' + v.slice(0, 60));
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })(c);
  return {lessons: c.lessons.length, formulas};
}

/** Exercise groups of one chapter: {lessonId: [exercise, ...]}. `seen` collects ids across chapters. */
// Open questions (learning-core kind 'open'): the learner writes an answer, compares it with the key points and grades it.
export function checkOpen(l) {
  assert.ok(Array.isArray(l.open) && l.open.length > 0, `${l.id}.open must be a non-empty list`);
  const ids = new Set();
  for (const o of l.open) {
    assert.ok(o && /^[a-z0-9-]+$/.test(o.id) && !ids.has(o.id), `${l.id} open id ${o && o.id} must be a unique slug`);
    ids.add(o.id);
    for (const k of ['q', 'hint', 'a']) assert.ok(typeof o[k] === 'string' && o[k].trim().length >= 10, `${l.id}:${o.id}.${k}`);
    assert.ok(Array.isArray(o.keys) && o.keys.length >= 3 && o.keys.length <= 5 && o.keys.every(k => typeof k === 'string' && k.trim()), `${l.id}:${o.id} needs 3 to 5 key points`);
    for (const k of Object.keys(o)) assert.ok(['id', 'q', 'hint', 'keys', 'a'].includes(k), `${l.id}:${o.id} unknown open field ${k}`);
    // The question must ask for a reason, not a number: numbers belong to the graded exercises.
    assert.ok(/為什麼|為何|怎麼|如何|什麼|哪|會不會|能不能|是否/.test(o.q), `${l.id}:${o.id} asks for an explanation`);
  }
  return l.open.length;
}

export function checkExercises(groups, c, {seen = new Set(), every = true, perLesson = 2} = {}) {
  const ids = Array.from(c.lessons, l => l.id);
  for (const key of Object.keys(groups)) assert.ok(ids.includes(key), 'exercise group for unknown lesson ' + key);
  if (every) assert.deepEqual(Object.keys(groups), ids, c.id + ' exercises cover every lesson, in lesson order');
  let count = 0;
  for (const [lesson, list] of Object.entries(groups)) {
    assert.ok(Array.isArray(list) && list.length >= perLesson, `${lesson} needs at least ${perLesson} exercises`);
    for (const ex of list) {
      assert.match(ex.id, /^[a-z0-9-]+$/, lesson + ' exercise id');
      assert.ok(!seen.has(ex.id), 'exercise id used twice: ' + ex.id);
      seen.add(ex.id); count++;
      for (const k of ['prompt', 'explanation']) assert.ok(typeof ex[k] === 'string' && ex[k].trim().length >= 6, `${ex.id}.${k}`);
      for (const k of ['prompt', 'explanation', 'hint']) if (ex[k] !== undefined) {
        assert.ok(typeof ex[k] === 'string' && !/<(?!\/?b>)/.test(ex[k]), `${ex.id}.${k} may use <b> only`);
        assert.ok(!/NaN|undefined|Infinity/.test(ex[k]), `${ex.id}.${k} shows a broken value`);
      }
      if (ex.type === 'number') {
        assert.ok(Number.isFinite(ex.answer), ex.id + ' answer is a finite number');
        assert.ok(Number.isFinite(ex.tolerance) && ex.tolerance > 0, ex.id + ' tolerance');
        assert.ok(ex.tolerance <= Math.max(Math.abs(ex.answer) * 0.05, 0.5), ex.id + ' tolerance is too loose for its answer');
        assert.equal(typeof ex.unit, 'string', ex.id + ' unit (may be empty)');
        assert.ok(typeof ex.hint === 'string' && ex.hint.trim(), ex.id + ' number exercises carry a hint');
      } else {
        assert.equal(ex.type, 'choice', ex.id + ' type is number or choice');
        assert.ok(Array.isArray(ex.options) && ex.options.length >= 3, ex.id + ' needs at least 3 options');
        assert.equal(ex.options.filter(o => o.correct === true).length, 1, ex.id + ' has exactly one correct option');
        for (const o of ex.options) assert.ok(typeof o.text === 'string' && o.text.trim() && typeof o.correct === 'boolean' && !/</.test(o.text), ex.id + ' option');
        assert.equal(new Set(ex.options.map(o => o.text)).size, ex.options.length, ex.id + ' options differ');
      }
    }
  }
  return count;
}

/** Parameter labs of one chapter: {lessonId: declaration | [declarations] | null}. */
export async function checkLabs(labs, c, {min = 1} = {}) {
  const {sweepLab} = await import('../../digital/shared/param-lab.js');
  const ids = Array.from(c.lessons, l => l.id);
  let count = 0;
  for (const [lesson, lab] of Object.entries(labs)) {
    assert.ok(ids.includes(lesson), 'lab for unknown lesson ' + lesson);
    if (lab === null) continue;
    assert.ok(!Array.isArray(lab) || lab.length >= 2, lesson + ' lists two or more labs, or declares one without a list');
    for (const one of [lab].flat()) { assert.deepEqual(sweepLab(one), [], lesson + ' lab'); count++; }
  }
  assert.ok(count >= min, `${c.id} needs at least ${min} labs, found ${count}`);
  return count;
}

/** Everything for one chapter directory holding labs.js and exercises.js. */
export async function checkChapterFiles({config, data, dir, seen, diagrams, minLabs}) {
  const {D, MATH} = loadChapters(config, [data]);
  assert.equal(D.chapters.length, 1, data + ' adds exactly one chapter');
  const c = D.chapters[0];
  const text = checkChapter(c, MATH, {diagrams});
  for (const key of Object.keys(MATH)) assert.ok(c.lessons.some(l => l.id === key), data + ' typesets formulas for an unknown lesson: ' + key);
  const at = f => pathToFileURL(resolve(dir, f)).href;
  const {LABS} = await import(at('labs.js')), {exercises} = await import(at('exercises.js'));
  assert.ok(LABS && exercises, dir + ' exports LABS (labs.js) and exercises (exercises.js)');
  const labs = await checkLabs(LABS, c, {min: minLabs ?? Math.ceil(c.lessons.length / 2)});
  const ex = checkExercises(exercises, c, {seen});
  return {chapter: c, ...text, labs, exercises: ex, LABS, groups: exercises};
}

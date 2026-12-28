/* Contracts for the 下冊 volume (lower.html): course data shape, labs and exercises of every
 * chapter, navigation entry points, and what the published package must contain. */
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {checkChapterFiles, loadChapters} from './helpers/chapter-contract.mjs';

const read = f => readFileSync(f, 'utf8');
const {D} = loadChapters('lower-data.js', []);
assert.equal(D.volume, 'lower');
assert.equal(D.noPages, true, 'this volume has no handout pages');
assert.equal(D.progressKey, 'ee.lower.done', 'progress is stored apart from the other volumes');
const SOURCES = Array.from(D.chapterSources);

// Lesson ids are part of saved progress and review cards: once published they must not change.
const expected = {
  pfc: ['pfc-why', 'pfc-boost', 'pfc-modes', 'pfc-current-loop', 'pfc-voltage-loop', 'pfc-crm', 'pfc-bridgeless', 'pfc-design'],
  inv1: ['inv1-spwm', 'inv1-index', 'inv1-deadtime', 'inv1-filter', 'inv1-voltage-loop', 'inv1-grid', 'inv1-dclink', 'inv1-pll', 'inv1-reverse', 'inv1-waveform'],
  inv3: ['inv3-spwm', 'inv3-svpwm', 'inv3-zero-seq', 'inv3-clarke-park', 'inv3-dq-control', 'inv3-standalone', 'inv3-grid'],
  mlv: ['mlv-why', 'mlv-npc', 'mlv-tnpc', 'mlv-fc', 'mlv-balance', 'mlv-chb-mmc'],
  pv: ['pv-curve', 'pv-mppt', 'pv-arch', 'pv-transformerless', 'pv-grid-code', 'pv-zsource'],
  res: ['res-soft', 'res-psfb', 'res-pcm', 'res-tank', 'res-llc-gain', 'res-llc-design', 'res-llc-control', 'res-qrc']
};
assert.deepEqual(SOURCES, Object.keys(expected).map(id => 'lower-' + id + '-data.js'));

const seen = new Set(), totals = {lessons: 0, formulas: 0, labs: 0, exercises: 0}, lessonIds = new Set();
let openTotal = 0;
for (const [i, id] of Object.keys(expected).entries()) {
  const r = await checkChapterFiles({config: 'lower-data.js', data: 'lower-' + id + '-data.js', dir: 'lower/' + id, seen});
  const c = r.chapter;
  assert.equal(c.id, id);
  assert.equal(c.number, String(i + 1).padStart(2, '0'), id + ' chapter number');
  assert.equal(c.lab, id + '-lab', id + ' chapter lab is mounted by lower/labs.js');
  assert.deepEqual(Array.from(c.lessons, l => l.id), expected[id], id + ' lesson order');
  assert.deepEqual(Object.keys(r.LABS), expected[id], id + ' labs.js lists every lesson, in order');
  const {FEATURED} = await import('../lower/' + id + '/labs.js');
  assert.ok(Array.isArray(FEATURED) && FEATURED.length >= 1 && FEATURED.length <= 3 && FEATURED.every(k => r.LABS[k]), id + ' FEATURED names real labs');
  // Four open questions a chapter; their format is checked by checkChapter (tests/helpers/chapter-contract.mjs).
  let open = 0;
  for (const l of c.lessons) { open += l.open ? l.open.length : 0; lessonIds.add(l.id); }
  assert.equal(open, 4, id + ' has four open questions');
  openTotal += open;
  for (const k of Object.keys(totals)) totals[k] += r[k];
  assert.ok(existsSync('lower/tests/' + id + '.test.mjs'), id + ' has a model test file');
  assert.ok(read('lower/labs.js').includes(`lab: '${id}-lab'`), 'lower/labs.js mounts ' + id);
}
assert.equal(totals.lessons, 45, 'lesson count (update README when it changes)');
assert.ok(read('README.md').includes(`下冊每章 4 題，共 ${openTotal} 題`), 'README documents the open questions');
// Exercise ids share one storage key with the digital volume, so they must not collide with it.
for (const f of ['measure', 'embedded', 'protect', 'loop', 'sync', 'sequence', 'firmware']) {
  const m = await import('../digital/' + f + '/exercises.js');
  for (const ex of Object.values(m.exercises || m.embeddedExercises || m.protectExercises).flat()) assert.ok(!seen.has(ex.id), 'exercise id also used by the digital volume: ' + ex.id);
}

// ---- suggested prerequisite links on the knowledge map point at real lessons
const prereq = read('visual-views.js').match(/\n    lower: \[([\s\S]*?)\n    \]/);
assert.ok(prereq, 'visual-views.js lists prerequisite links for the lower volume');
const pairs = [...prereq[1].matchAll(/\['([a-z0-9-]+)', '([a-z0-9-]+)'\]/g)];
assert.ok(pairs.length >= 12, 'cross-chapter links: ' + pairs.length);
for (const [, a, b] of pairs) assert.ok(lessonIds.has(a) && lessonIds.has(b) && a.split('-')[0] !== b.split('-')[0], 'prerequisite link ' + a + ' → ' + b + ' joins two chapters');

// ---- entry page loads only files that exist, and the volume is reachable from every other page
const html = read('lower.html');
for (const [, file] of html.matchAll(/(?:href|src)="\.\/([^"#?]+)"/g)) assert.ok(existsSync(file) || file.startsWith('chapters/'), 'lower.html references missing ' + file);
for (const f of ['index.html', 'middle.html', 'advanced.html', 'digital.html', 'power-firmware-map.html']) assert.ok(read(f).includes('href="./lower.html"'), f + ' links to the 下冊 volume');
for (const f of ['index.html', 'middle.html', 'advanced.html', 'digital.html', 'power-firmware-map.html']) assert.ok(html.includes('href="./' + f + '"'), 'lower.html links to ' + f);
assert.ok(!html.includes('href="./lower.html"'), 'lower.html does not list itself as another volume');
assert.ok(read('app.js').includes("'lower.html'") && read('learning-views.js').includes("'lower.html'"), 'home panels and the learning path list the volume');
assert.ok(read('backup.js').includes("'ee.lower.done'"), 'the backup page knows the volume');
assert.ok(read('README.md').includes('lower.html') && read('README.md').includes('六章 45 節'), 'README documents the volume and its size');
for (const asset of ['lower.html', 'lower-data.js', 'lower/labs.js', 'chapters/lower-index.js', ...Object.keys(expected).map(id => 'chapters/lower-' + id + '.js')]) assert.ok(read('scripts/check-published-head.sh').includes(asset), 'post-deploy check covers ' + asset);

// ---- this volume is written from the course outline; no handout page is shown or quoted
assert.equal(D.pageCount, 0);
assert.ok(!/#slide/.test(html), 'no handout page route');

console.log(`PASS lower volume contracts: ${Object.keys(expected).length} chapters, ${totals.lessons} lessons, ${totals.formulas} formulas, ${totals.labs} labs, ${totals.exercises} exercises, ${openTotal} open questions`);

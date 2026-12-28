/* Contracts for the 數位控制與量測 volume (digital.html):
 * course data shape, links between lessons/labs/diagrams, navigation entry points,
 * and a guard that keeps employer/product material out of the public site. */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {checkChapterFiles} from './helpers/chapter-contract.mjs';

const read = f => readFileSync(f, 'utf8');
if (process.argv[2] === '--hash') {
  const t = process.argv[3].toLowerCase().replace(/[\s_-]+/g, '');
  console.log(JSON.stringify([t.length, [31, 131].map(b => { let h = 0; for (let k = 0; k < t.length; k++) h = (Math.imul(h, b) + t.charCodeAt(k)) >>> 0; return h; }).join(':')]));
  process.exit(0);
}
const ctx = {window: {}, console};
ctx.window.window = ctx.window;
vm.createContext(ctx);
// The chapter source files are named once, in digital-data.js (the published page loads them by chapter).
for (const f of ['escape-html.js', 'digital-data.js']) vm.runInContext(read(f), ctx, {filename: f});
const SOURCES = Array.from(ctx.window.EE_DATA.chapterSources);
assert.deepEqual(SOURCES, ['digital-control-data.js', 'digital-measure-data.js', 'digital-embedded-data.js', 'digital-protect-data.js', 'digital-loop-data.js', 'digital-sync-data.js', 'digital-sequence-data.js', 'digital-firmware-data.js']);
for (const f of SOURCES.concat('digital-diagrams.js')) vm.runInContext(read(f), ctx, {filename: f});
const D = ctx.window.EE_DATA, MATH = ctx.window.EE_MATH, DIAGRAMS = ctx.window.EE_DIAGRAMS;

// ---- volume and chapter shape
assert.equal(D.volume, 'digital');
assert.equal(D.noPages, true, 'this volume has no handout pages');
assert.equal(D.progressKey, 'ee.digital.done', 'progress is stored apart from the upper/middle volumes');
assert.deepEqual(Array.from(D.chapters, c => c.id), ['dctl', 'dmeas', 'demb', 'dprot', 'dloop', 'dsync', 'dseq', 'dfw']);
const expected = {
  dctl: ['dctl-architecture', 'dctl-timing', 'dctl-feedback', 'dctl-pi', 'dctl-iir', 'dctl-dds', 'dctl-protection', 'dctl-verification', 'dctl-lab-time', 'dctl-lab-freq', 'dctl-lab-delay'],
  dmeas: ['dmeas-pipeline', 'dmeas-accumulate', 'dmeas-first-test', 'dmeas-calibration', 'dmeas-branch', 'dmeas-power', 'dmeas-evidence', 'dmeas-roadmap'],
  demb: ['demb-packet', 'demb-dma', 'demb-dma-chain', 'demb-link-debug', 'demb-spi-slave', 'demb-fast-link', 'demb-ring', 'demb-multicore', 'demb-slice', 'demb-done', 'demb-sdram', 'demb-flash', 'demb-acq', 'demb-output-cal', 'demb-hrpwm', 'demb-wave-core', 'demb-bringup', 'demb-bench'],
  dprot: ['dprot-sense', 'dprot-remote', 'dprot-logic', 'dprot-window', 'dprot-believe', 'dprot-ramp', 'dprot-fan'],
  dloop: ['dloop-cvccp', 'dloop-slow-trim', 'dloop-fixed-gain', 'dloop-limit-first', 'dloop-trip-chain', 'dloop-bus-runaway', 'dloop-deadtime', 'dloop-center-sample', 'dloop-carrier'],
  dsync: ['dsync-droop', 'dsync-close', 'dsync-pll', 'dsync-phase', 'dsync-multi', 'dsync-two-board', 'dsync-arb', 'dsync-sequence', 'dsync-ext-analog'],
  dseq: ['dseq-powerup', 'dseq-range', 'dseq-transition', 'dseq-heartbeat', 'dseq-ac-qualify', 'dseq-fault-pipeline', 'dseq-fmea'],
  dfw: ['dfw-param-pass', 'dfw-isr-alive', 'dfw-isr-budget', 'dfw-crash', 'dfw-memory', 'dfw-toolchain', 'dfw-bypass', 'dfw-regmap', 'dfw-whole-buck']
};
const icons = ['wave', 'magnet', 'pulse', 'chip', 'rectifier', 'triphase', 'signal'];
const lessons = [];
for (const c of D.chapters) {
  for (const k of ['id', 'number', 'title', 'short', 'subtitle', 'accent', 'icon', 'lab']) assert.ok(c[k], `${c.id}.${k}`);
  assert.ok(icons.includes(c.icon), `${c.id} icon must be one app.js knows`);
  assert.ok(Array.isArray(c.goals) && c.goals.length >= 3, `${c.id} goals`);
  assert.ok(Number.isInteger(c.minutes) && c.minutes > 0, `${c.id} minutes`);
  assert.deepEqual(Array.from(c.lessons, l => l.id), expected[c.id], `${c.id} lesson order`);
  for (const l of c.lessons) {
    lessons.push(l);
    for (const k of ['title', 'lead', 'formula', 'example', 'trap']) assert.ok(typeof l[k] === 'string' && l[k].trim(), `${l.id}.${k}`);
    assert.ok(Array.isArray(l.explain) && l.explain.length >= 2, `${l.id} explain`);
    assert.ok(Array.isArray(l.points) && l.points.length >= 3, `${l.id} points`);
    assert.ok(l.quiz && Array.isArray(l.quiz.choices) && l.quiz.choices.length >= 3, `${l.id} quiz`);
    assert.ok(Number.isInteger(l.quiz.correct) && l.quiz.correct >= 0 && l.quiz.correct < l.quiz.choices.length, `${l.id} quiz answer index`);
    assert.ok(l.quiz.q && l.quiz.reason, `${l.id} quiz text`);
    assert.ok(Array.isArray(MATH[l.id]) && MATH[l.id].length >= 1, `${l.id} needs typeset key formulas`);
    for (const m of MATH[l.id]) assert.ok(m.label && m.tex, `${l.id} formula label/tex`);
    assert.ok(Array.isArray(l.sections) && l.sections.length >= 3, `${l.id} needs deep sections`);
    for (const s of l.sections) {
      assert.ok(s.title && Array.isArray(s.paras) && s.paras.length, `${l.id} section text`);
      if (s.diagram) assert.ok(DIAGRAMS[s.diagram], `${l.id} unknown diagram ${s.diagram}`);
      for (const t of s.tex || []) assert.ok(t.label && t.tex && t.plain, `${l.id} section equation needs label/tex/plain`);
      if (s.table) for (const row of s.table.rows) assert.equal(row.length, s.table.head.length, `${l.id} table row width`);
      if (s.detail) assert.ok(s.detail.q && s.detail.a, `${l.id} detail`);
    }
  }
}
assert.equal(lessons.length, 78);
assert.equal(new Set(lessons.map(l => l.id)).size, lessons.length, 'lesson ids are unique');

// Text fields are HTML-escaped on render, so markup or Markdown would show up literally.
const strings = [];
(function walk(v) { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(D.chapters);
for (const s of strings) {
  assert.ok(!/<\/?(?:p|br|b|i|strong|em|code|div|span|a|ul|ol|li|h[1-6]|table|tr|td|th|sup|sub|svg)\b[^>]*>/i.test(s), 'no HTML in lesson text: ' + s.slice(0, 60));
  assert.ok(!/\*\*|`/.test(s), 'no Markdown in lesson text: ' + s.slice(0, 60));
}
// TeX: balanced braces, no CJK inside math (KaTeX strict mode warns on it).
const allTex = lessons.flatMap(l => MATH[l.id].map(m => m.tex).concat(l.sections.flatMap(s => (s.tex || []).map(t => t.tex))));
for (const tex of allTex) {
  let depth = 0;
  for (const ch of tex.replace(/\\[{}]/g, '')) { if (ch === '{') depth++; if (ch === '}') depth--; assert.ok(depth >= 0, 'TeX braces: ' + tex); }
  assert.equal(depth, 0, 'TeX braces: ' + tex);
  assert.ok(!/[\u3400-\u9fff]/.test(tex), 'keep CJK out of TeX: ' + tex);
}

// ---- diagrams render without invalid coordinates and carry text alternatives
for (const [name, dg] of Object.entries(DIAGRAMS)) {
  const svg = dg.svg('contract-' + name);
  assert.ok(!/undefined|NaN/.test(svg), `${name} diagram coordinates`);
  assert.ok(svg.includes('<title') && svg.includes('<desc'), `${name} diagram text alternatives`);
}

// ---- interactive mounts and in-page links point at real lessons
const lessonIds = new Set(lessons.map(l => l.id));
const labs = read('digital/labs.js');
for (const [, id] of labs.matchAll(/'((?:dctl|dmeas)-[a-z-]+)'/g)) assert.ok(lessonIds.has(id), 'labs.js mounts unknown lesson ' + id);
for (const f of ['digital/control/lab.js', 'digital/control/frequency-view.js', 'digital/measure/roadmap-stages.js']) {
  for (const [, ch, id] of read(f).matchAll(/#lesson\/(dctl|dmeas)\/((?:dctl|dmeas)-[a-z-]+)/g)) assert.ok(lessonIds.has(id) && id.startsWith(ch), `${f} links to unknown lesson ${id}`);
}
for (const [, id] of read('digital/measure/roadmap-stages.js').matchAll(/\['(dmeas-[a-z-]+)'/g)) assert.ok(lessonIds.has(id), 'roadmap learn link ' + id);
for (const [chapter, dir] of [['demb', 'embedded'], ['dprot', 'protect']]) {
  for (const f of [`digital/${dir}/labs.js`, `digital/${dir}/exercises.js`]) {
    const ids = [...read(f).matchAll(/^  '((?:demb|dprot)-[a-z-]+)':/gm)].map(m => m[1]);
    assert.deepEqual(ids, expected[chapter], f + ' covers every lesson of the chapter');
  }
}
const exerciseKeys = [...read('digital/measure/exercises.js').matchAll(/^  '(dmeas-[a-z-]+)': \[/gm)].map(m => m[1]);
assert.ok(exerciseKeys.length >= 6);
for (const id of exerciseKeys) assert.ok(lessonIds.has(id), 'exercise group for unknown lesson ' + id);
assert.ok(D.chapters.every(c => ['pi-loop', 'measure-lab', 'embedded-lab', 'protect-lab', 'loop-lab', 'sync-lab', 'seq-lab', 'fw-lab'].includes(c.lab)), 'chapter labs are mounted by digital/labs.js');

// ---- CH05 to CH08 are declared chapters: parameter labs (digital/shared/param-lab.js) and at least two exercises per lesson
const declared = {dloop: 'loop', dsync: 'sync', dseq: 'sequence', dfw: 'firmware'}, exerciseIds = new Set();
for (const m of [await import('../digital/measure/exercises.js'), await import('../digital/embedded/exercises.js'), await import('../digital/protect/exercises.js')]) {
  for (const ex of Object.values(m.exercises || m.embeddedExercises || m.protectExercises).flat()) { assert.ok(!exerciseIds.has(ex.id), 'exercise id used twice: ' + ex.id); exerciseIds.add(ex.id); }
}
let declaredLabs = 0, declaredExercises = 0;
for (const [chapter, dir] of Object.entries(declared)) {
  const c = D.chapters.find(x => x.id === chapter), file = SOURCES[D.chapters.indexOf(c)];
  const r = await checkChapterFiles({config: 'digital-data.js', data: file, dir: 'digital/' + dir, seen: exerciseIds});
  assert.equal(r.chapter.id, chapter, file + ' holds ' + chapter);
  assert.deepEqual(Object.keys(r.LABS), expected[chapter], dir + '/labs.js lists every lesson, in order');
  const {FEATURED} = await import('../digital/' + dir + '/labs.js');
  assert.ok(Array.isArray(FEATURED) && FEATURED.length >= 1 && FEATURED.length <= 3 && FEATURED.every(k => r.LABS[k]), dir + ' FEATURED names real labs');
  assert.ok(labs.includes(`lab: '${c.lab}'`), 'digital/labs.js mounts ' + c.lab);
  assert.ok(existsSync('digital/tests/' + dir + '.test.mjs'), dir + ' has a model test file');
  declaredLabs += r.labs; declaredExercises += r.exercises;
}

// ---- entry page loads only files that exist, and the volume is reachable
const html = read('digital.html');
for (const [, file] of html.matchAll(/(?:href|src)="\.\/([^"#?]+)"/g)) assert.ok(existsSync(file), 'digital.html references missing ' + file);
for (const f of ['index.html', 'middle.html', 'advanced.html']) assert.ok(read(f).includes('href="./digital.html"'), f + ' links to the 數位控制與量測 volume');
for (const f of ['index.html', 'middle.html', 'advanced.html', 'digital.html']) assert.ok(read(f).includes('href="./power-firmware-map.html"'), f + ' links to the 電源韌體全圖 page');
assert.ok(read('learning-views.js').includes("'digital.html'"), 'learning path lists the volume');
assert.ok(read('README.md').includes('digital.html'), 'README documents the volume');
for (const asset of ['digital.html', 'chapter-loader.js', 'chapters/digital-index.js', ...D.chapters.map(c => 'chapters/digital-' + c.id + '.js'), 'power-firmware-map.html', 'digital/labs.js']) assert.ok(read('scripts/check-published-head.sh').includes(asset), 'post-deploy check covers ' + asset);

// ---- the 電源韌體全圖 page carries its own stylesheet; its text must still follow the site's size multiplier
{
  const map = read('power-firmware-map.html'), scale = read('styles.css').match(/--fs:\s*([\d.]+)/)[1];
  assert.equal(map.match(/--fs:\s*([\d.]+)/)[1], scale, 'power-firmware-map.html uses the same --fs as styles.css');
  assert.deepEqual(map.match(/font-size:\s*[\d.]+px/g), null, 'power-firmware-map.html font sizes are written calc(Npx*var(--fs))');
  assert.ok(map.match(/font-size:\s*calc\(\d+px\*var\(--fs\)\)/g).length >= 50);
}

// ---- open questions: write an answer, compare with key points, self-grade (learning-core kind 'open')
const openItems = [];
for (const c of D.chapters) for (const l of c.lessons) {
  if (l.open === undefined) continue;
  assert.ok(Array.isArray(l.open) && l.open.length > 0, `${l.id}.open must be a non-empty list`);
  const ids = new Set();
  for (const o of l.open) {
    assert.ok(/^[a-z0-9-]+$/.test(o.id) && !ids.has(o.id), `${l.id} open id ${o.id} must be a unique slug`);
    ids.add(o.id);
    for (const k of ['q', 'hint', 'a']) assert.ok(typeof o[k] === 'string' && o[k].trim().length >= 10, `${l.id}:${o.id}.${k}`);
    assert.ok(Array.isArray(o.keys) && o.keys.length >= 3 && o.keys.every(k => typeof k === 'string' && k.trim()), `${l.id}:${o.id} needs at least 3 key points`);
    openItems.push(l.id + ':' + o.id);
  }
}
assert.equal(openItems.length, 29, 'open question count (update README when it changes)');
assert.ok(read('README.md').includes('數位分冊共 29 題開放題'), 'README documents the open questions');
for (const id of ['dloop', 'dsync', 'dseq', 'dfw']) {
  const n = D.chapters.find(c => c.id === id).lessons.reduce((sum, l) => sum + (l.open ? l.open.length : 0), 0);
  assert.equal(n, 4, id + ' has four open questions');
}

// ---- employer/product material must not reach the public site
// The blocked terms (employer and product names, private-repository commit prefixes, board part
// numbers and firmware-study wording) are stored only as rolling-hash fingerprints, so this public
// file does not spell them out. Text is lower-cased and spaces, "_" and "-" are removed before
// matching. To add a term: node tests/digital-contracts.mjs --hash "term", then paste the pair.
const BASES = [31, 131];
const norm = s => s.toLowerCase().replace(/[\s_-]+/g, '');
const fingerprint = t => BASES.map(b => { let h = 0; for (let k = 0; k < t.length; k++) h = (Math.imul(h, b) + t.charCodeAt(k)) >>> 0; return h; }).join(':');
// Blocked in every tracked file.
const SITE_WIDE = [[5, '93118806:3057182430'], [7, '3587771483:1281154427'], [7, '3587771705:1281155349'], [7, '3587772599:1281172243'], [2, '722485:2949085'], [8, '2123336207:1562873715'], [6, '3111188844:3283007944'], [8, '898806436:2231628804'], [8, '4239227215:1957122171'], [8, '1295138716:3687026956'], [8, '1270302491:3056911199'], [12, '1633105348:2641990532']];
// Also blocked in the 數位控制與量測 files (numbers that would collide with unrelated data elsewhere).
const DIGITAL_ONLY = [[4, '1626809:119979809'], [4, '1627703:119996703'], [7, '692806304:1310184340'], [2, '649601:2662801'], [5, '94775253:3632460277'], [6, '1512628980:3897108524'], [13, '1845762317:2378179457'], [5, '47895117:1966869729'], [5, '47895145:1966869857'], [6, '3425121879:2160009675'], [4, '2999215:223426515'], [7, '3159350153:2710690957'], [7, '480100090:64622430'], [6, '2879261481:3445236493'], [5, '108876228:3773149056'], [5, '94962886:3646104210'], [2, '694525:2835225'], [4, '1196525512:2144776792']];
function byLength(list) { const m = new Map(); for (const [len, key] of list) { if (!m.has(len)) m.set(len, new Set()); m.get(len).add(key); } return m; }
function findBlocked(text, targets) {
  const t = norm(text);
  for (const [len, keys] of targets) {
    const pow = BASES.map(b => { let p = 1; for (let k = 0; k < len - 1; k++) p = Math.imul(p, b) >>> 0; return p; });
    const h = [0, 0];
    for (let k = 0; k < t.length; k++) {
      for (let j = 0; j < 2; j++) {
        if (k >= len) h[j] = (h[j] - Math.imul(t.charCodeAt(k - len), pow[j])) >>> 0;
        h[j] = (Math.imul(h[j], BASES[j]) + t.charCodeAt(k)) >>> 0;
      }
      if (k >= len - 1 && keys.has(h[0] + ':' + h[1])) return k - len + 1;
    }
  }
  return -1;
}
// Self-check of the matcher with harmless words, so a broken scanner cannot pass silently.
const probe = byLength([[5, fingerprint('probe')]]);
assert.equal(findBlocked('a Pro-Be here', probe), 1, 'matcher normalises case, spaces and dashes');
assert.equal(findBlocked('no match', probe), -1);
const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'}).split('\n').filter(f => f && !f.startsWith('vendor/') && !f.startsWith('node_modules/') && existsSync(f) && statSync(f).isFile());
const siteWide = byLength(SITE_WIDE), digitalOnly = byLength(SITE_WIDE.concat(DIGITAL_ONLY));
// The stricter list also covers the lower volume: it is written from scratch and must not pick up wording from private notes.
const lowerFiles = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'lower.html', 'lower-data.js', 'lower-*-data.js', 'lower/'], {encoding: 'utf8'}).split('\n').filter(Boolean);
const digitalFiles = new Set(['digital.html', 'power-firmware-map.html', 'digital-data.js', ...SOURCES, 'digital-diagrams.js', 'docs/MATERIAL-INVENTORY.md', ...lowerFiles]
  .concat(readdirSync('digital', {recursive: true}).map(f => 'digital/' + f).filter(f => statSync(f).isFile())));
assert.ok(lowerFiles.length >= 20, 'lower volume files are scanned: ' + lowerFiles.length);
for (const f of tracked) {
  if (/\.(png|jpe?g|gif|pdf|woff2?|ttf|ico)$/i.test(f)) continue;
  const at = findBlocked(read(f), digitalFiles.has(f) ? digitalOnly : siteWide);
  assert.equal(at, -1, `${f} contains a blocked employer/product term (normalised offset ${at})`);
}

console.log(`PASS digital volume contracts: ${D.chapters.length} chapters, ${lessons.length} lessons, ${allTex.length} formulas, ${Object.keys(DIAGRAMS).length} diagrams, ${declaredLabs} declared labs, ${declaredExercises} declared exercises, ${tracked.length} files guarded`);

/* The digital volume is published one file per chapter (scripts/build-chapters.mjs).
 * The split must lose nothing, and the review cards built from the index alone
 * must be the same cards the full lessons give, so counts and schedules never move. */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {VOLUMES, buildChapters, loadVolume, sourceFiles, splitChapters} from '../scripts/build-chapters.mjs';

await import('../learning-core.js');
const L = globalThis.EE_LEARN;
const plain = v => JSON.parse(JSON.stringify(v));
const identity = c => [c.id, c.kind, c.lesson, c.chapter, c.source].join('|');
const loader = readFileSync('chapter-loader.js', 'utf8');
const build = readFileSync('scripts/build-site.sh', 'utf8');

const dir = mkdtempSync(join(tmpdir(), 'eehandouts-chapters-'));
try {
  const summary = [];
  for (const v of VOLUMES) {
    const {D} = loadVolume(v);
    for (const f of [v.config, ...D.chapterSources]) cpSync(f, join(dir, f));
  }
  assert.equal(buildChapters(dir), readdirSync(join(dir, 'chapters')).length);
  for (const v of VOLUMES) {
    const {D, MATH} = loadVolume(v), {chunks, index} = splitChapters(v);
    const full = plain(D.chapters), lessonCount = full.reduce((n, c) => n + c.lessons.length, 0);

    // Every chapter keeps its metadata in the index; its lessons there are stubs with the same ids.
    assert.equal(index.volume, D.volume);
    assert.deepEqual(Array.from(index.chapters, c => c.id), full.map(c => c.id));
    for (const [i, c] of Array.from(index.chapters).entries()) {
      const {lessons, ...meta} = plain(c), {lessons: fullLessons, ...fullMeta} = full[i];
      assert.deepEqual(meta, fullMeta, c.id + ' chapter fields unchanged');
      assert.deepEqual(lessons.map(l => [l.id, l.title]), fullLessons.map(l => [l.id, l.title]), c.id + ' lesson titles');
      for (const l of lessons) assert.ok(!l.sections && !l.explain && !l.formula && !l.example && !l.lead, l.id + ' stub carries no lesson text');
    }
    // Every lesson and every typeset formula is in exactly one chapter file, unchanged.
    assert.deepEqual(Object.keys(chunks), full.map(c => c.id));
    for (const c of full) assert.deepEqual(plain(chunks[c.id].lessons), c.lessons, c.id + ' lessons unchanged');
    const math = {};
    for (const [id, chunk] of Object.entries(chunks)) for (const [key, list] of Object.entries(chunk.math)) {
      assert.ok(!(key in math), key + ' formulas are in two files');
      assert.ok(chunk.lessons.some(l => l.id === key), key + ' formulas travel with their own chapter (' + id + ')');
      math[key] = list;
    }
    assert.deepEqual(plain(math), plain(MATH), v.id + ' formulas unchanged');

    // Cards from the stubs are the same cards, in the same order, as cards from the full lessons.
    const fromStubs = L.buildCards({...D, chapters: plain(index.chapters)}, {}, {}), fromFull = L.buildCards(D, {}, {});
    assert.deepEqual(fromStubs.map(identity), fromFull.map(identity), v.id + ' stub cards match');
    assert.ok(JSON.stringify(index).length < JSON.stringify(full).length / 15, v.id + ' index stays small');

    // The written files replay through the real loader to the same lessons and formulas.
    const window = {};
    window.window = window;
    const context = {window};
    runInNewContext(readFileSync(v.config, 'utf8'), context);
    runInNewContext(readFileSync(join(dir, 'chapters', v.id + '-index.js'), 'utf8'), context);
    runInNewContext(loader, context);
    const page = window.EE_DATA, CL = window.EE_CHAPTERS, firstLesson = page.chapters[0].lessons[0], seen = [];
    assert.equal(CL.chunked, true);
    assert.equal(CL.ready('boot'), true, 'the index is enough to start the page');
    assert.equal(CL.ready({chapter: full[0].id}), false);
    assert.equal(CL.ready({chapter: 'no-such-chapter'}), true, 'an unknown chapter needs nothing');
    CL.onLoad(id => seen.push(id));
    const files = readdirSync(join(dir, 'chapters')).filter(f => f.startsWith(v.id + '-') && f !== v.id + '-index.js');
    assert.deepEqual(files.sort(), full.map(c => v.id + '-' + c.id + '.js').sort());
    for (const f of files) runInNewContext(readFileSync(join(dir, 'chapters', f), 'utf8'), context);
    assert.deepEqual(seen.sort(), full.map(c => c.id).sort());
    assert.equal(CL.ready('all'), true);
    assert.equal(page.chapters[0].lessons[0], firstLesson, 'lessons are filled in place, so lists built from stubs stay valid');
    assert.deepEqual(plain(page.chapters), full, v.id + ' replayed lessons');
    assert.deepEqual(plain(window.EE_MATH), plain(MATH), v.id + ' replayed formulas');

    // Without the index the loader says the page cannot start yet, and reports no chunking.
    const bare = {};
    bare.window = bare;
    runInNewContext(readFileSync(v.config, 'utf8'), {window: bare});
    runInNewContext(loader, {window: bare});
    assert.equal(bare.EE_CHAPTERS.chunked, false);
    assert.equal(bare.EE_CHAPTERS.ready('boot'), false, 'a checkout without chapters/ loads the source files first');

    // The page loads the index and the loader before app.js, and never a chapter source file.
    const scripts = [...readFileSync(v.page, 'utf8').matchAll(/<script\b[^>]*\bsrc="\.\/([^"]+)"/g)].map(m => m[1]);
    const at = s => scripts.indexOf(s);
    assert.ok(at(v.config) >= 0 && at('chapters/' + v.id + '-index.js') > at(v.config) && at('chapter-loader.js') > at('chapters/' + v.id + '-index.js') && at('app.js') > at('chapter-loader.js'), v.id + ' script order');
    for (const f of D.chapterSources) {
      assert.ok(!scripts.includes(f), v.page + ' must not load ' + f + ' up front');
      assert.ok(sourceFiles().includes(f), f + ' is listed as a source file, so build-site.sh does not publish it');
    }
    summary.push(v.id + ' ' + lessonCount + ' lessons in ' + files.length + ' files, ' + fromFull.length + ' cards, index ' + Math.round(Buffer.byteLength(JSON.stringify(index)) / 1024) + ' KB of ' + Math.round(Buffer.byteLength(JSON.stringify(full)) / 1024) + ' KB');
  }
  // Volumes that do not opt in are untouched: the loader does nothing without chapterSources.
  const other = {EE_DATA: {volume: 'upper', chapters: []}};
  runInNewContext(loader, {window: other});
  assert.equal(other.EE_CHAPTERS, undefined);
  assert.match(build, /node scripts\/build-chapters\.mjs/, 'the site package is built with fresh chapter files');
  assert.match(build, /cp -R -- [^\n]*\bchapters\b/, 'chapter files are published');
  assert.match(build, /build-chapters\.mjs --sources \| while IFS= read -r f; do rm -- "\$OUT\/\$f"; done/, 'the source files are removed from the package');
  assert.match(readFileSync('.gitignore', 'utf8'), /^\/chapters\/$/m, 'generated chapter files are not committed');
  console.log('PASS chapter chunks: ' + summary.join('; '));
} finally { rmSync(dir, {recursive: true, force: true}); }

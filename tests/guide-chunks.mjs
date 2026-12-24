/* Page guides are published one file per chapter (scripts/build-guides.mjs).
 * The split must lose nothing, and the review cards built from the index alone
 * must be the same cards the full guides give, so counts and schedules never move. */
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {VOLUMES, buildGuides, splitGuides} from '../scripts/build-guides.mjs';

await import('../learning-core.js');
const L = globalThis.EE_LEARN;
const html = {upper: readFileSync('index.html', 'utf8'), middle: readFileSync('middle.html', 'utf8')};
const loader = readFileSync('guide-loader.js', 'utf8');
const identity = c => [c.id, c.kind, c.lesson, c.chapter, c.page, c.source].join('|');

const dir = mkdtempSync(join(tmpdir(), 'eehandouts-guides-'));
try {
  for (const v of VOLUMES) for (const f of [v.data, v.source]) cpSync(f, join(dir, f));
  assert.equal(buildGuides(dir), readdirSync(join(dir, 'guides')).length);
  const summary = [];
  for (const v of VOLUMES) {
    const window = {};
    for (const f of [v.data, v.source]) runInNewContext(readFileSync(f, 'utf8'), {window});
    const D = window.EE_DATA, full = window[v.global], {chunks, index} = splitGuides(v);
    const chapterIds = D.chapters.map(c => c.id);
    const options = {chapterForPage: p => (D.chapters.find(c => c.range[0] <= p && p <= c.range[1]) || {}).id || null};

    // Every page is in exactly one chapter file, unchanged.
    const merged = {};
    for (const [chapter, guides] of Object.entries(chunks)) {
      assert.ok(chapterIds.includes(chapter), v.id + ' chunk is a real chapter: ' + chapter);
      for (const [page, g] of Object.entries(guides)) {
        assert.ok(!(page in merged), v.id + ' P.' + page + ' is in two files');
        merged[page] = g;
      }
      assert.deepEqual(index.pages[chapter], Object.keys(guides).map(Number), v.id + ' index lists ' + chapter);
    }
    for (const page of Object.keys(full)) assert.deepEqual(JSON.parse(JSON.stringify(merged[page])), JSON.parse(JSON.stringify(full[page])), v.id + ' P.' + page + ' unchanged');
    assert.deepEqual(Object.keys(merged).sort(), Object.keys(full).sort(), v.id + ' same pages');

    // Cards from the stubs are the same cards, in the same order, as cards from the full guides.
    const fromStubs = L.buildCards(D, index.stubs, options), fromFull = L.buildCards(D, full, options);
    assert.deepEqual(fromStubs.map(identity), fromFull.map(identity), v.id + ' stub cards match');
    assert.ok(JSON.stringify(index).length < JSON.stringify(full).length / 10, v.id + ' index stays small');

    // The written files replay to the same data through the loader's add().
    const page = {EE_GUIDES: {add(id, guides) { page.added[id] = guides; }}, added: {}};
    for (const f of readdirSync(join(dir, 'guides')).filter(f => f.startsWith(v.id + '-'))) runInNewContext(readFileSync(join(dir, 'guides', f), 'utf8'), {window: page});
    assert.deepEqual(JSON.parse(JSON.stringify(page.EE_GUIDE_INDEX)), JSON.parse(JSON.stringify(index)));
    assert.deepEqual(Object.keys(page.added).sort(), Object.keys(chunks).sort());
    assert.deepEqual(JSON.parse(JSON.stringify(Object.assign({}, ...Object.values(page.added)))), JSON.parse(JSON.stringify(full)));

    // The page loads the index and the loader before app.js, and never the whole source file.
    const scripts = [...html[v.id].matchAll(/<script\b[^>]*\bsrc="\.\/([^"]+)"/g)].map(m => m[1]);
    const at = s => scripts.indexOf(s);
    assert.ok(at('guides/' + v.id + '-index.js') >= 0 && at('guide-loader.js') > at('guides/' + v.id + '-index.js') && at('app.js') > at('guide-loader.js'), v.id + ' script order');
    assert.ok(at('guide-loader.js') > at(v.data) && (v.id !== 'middle' || at('guide-loader.js') > at('middle-edition.js')), v.id + ' loader runs after the course data');
    assert.ok(!scripts.includes(v.source), v.id + ' page must not load ' + v.source + ' up front');
    assert.ok(loader.includes(v.global) && loader.includes("'-page-guides.js'"), 'loader knows ' + v.global + ' and its fallback file');
    summary.push(v.id + ' ' + Object.keys(full).length + ' pages in ' + Object.keys(chunks).length + ' files, ' + fromFull.length + ' cards');
  }
  const build = readFileSync('scripts/build-site.sh', 'utf8');
  assert.match(build, /node scripts\/build-guides\.mjs/, 'the site package is built with fresh chapter files');
  assert.match(build, /rm -- "\$OUT\/upper-page-guides\.js" "\$OUT\/middle-page-guides\.js"/, 'the whole source files are not published');
  assert.match(readFileSync('.gitignore', 'utf8'), /^\/guides\/$/m, 'generated chapter files are not committed');
  console.log('PASS guide chunks: ' + summary.join('; '));
} finally { rmSync(dir, {recursive: true, force: true}); }

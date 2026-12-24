#!/usr/bin/env node
/* Split each volume's page guides into one file per chapter, so a page downloads
 * only the chapter it shows. upper-page-guides.js and middle-page-guides.js stay
 * the authored source; guides/ is generated (not committed) and published by
 * scripts/build-site.sh.
 *
 *   guides/<volume>-index.js      which pages each chapter file holds, plus a
 *                                 stub per page: just enough for the review
 *                                 cards to exist before their text arrives
 *   guides/<volume>-<chapter>.js  the full guides of one chapter
 *
 * Usage: node scripts/build-guides.mjs */
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

export const VOLUMES = [
  {id: 'upper', data: 'data.js', source: 'upper-page-guides.js', global: 'EE_UPPER_PAGE_GUIDES'},
  {id: 'middle', data: 'middle-data.js', source: 'middle-page-guides.js', global: 'EE_PAGE_GUIDES'}
];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* The fields learning-core.js buildCards() reads to decide which cards exist. */
const stub = g => ({
  lesson: g.lesson, title: g.title,
  ...(g.check && g.check.q ? {check: {q: ' '}} : {}),
  ...(g.pitfall ? {pitfall: ' '} : {}),
  equations: (g.equations || []).map(eq => (eq.why ? {why: ' '} : {}))
});

export function splitGuides(volume, root = ROOT) {
  const window = {};
  for (const f of [volume.data, volume.source]) runInNewContext(readFileSync(join(root, f), 'utf8'), {window});
  const chapters = window.EE_DATA.chapters, guides = window[volume.global], chapterOf = {};
  chapters.forEach(c => c.lessons.forEach(l => { chapterOf[l.id] = c.id; }));
  const chunks = {}, pages = {}, stubs = {};
  for (const key of Object.keys(guides)) {
    const page = Number(key), g = guides[key];
    const byRange = chapters.find(c => c.range[0] <= page && page <= c.range[1]);
    const chapter = chapterOf[g.lesson] || (byRange && byRange.id);
    if (!/^[a-z0-9-]+$/.test(chapter || '')) throw new Error(volume.source + ' P.' + key + ' belongs to no chapter');
    (chunks[chapter] ||= {})[key] = g;
    (pages[chapter] ||= []).push(page);
    stubs[key] = stub(g);
  }
  return {chunks, index: {volume: volume.id, global: volume.global, pages, stubs}};
}

export function buildGuides(root = ROOT) {
  const out = join(root, 'guides');
  rmSync(out, {recursive: true, force: true});
  mkdirSync(out, {recursive: true});
  let files = 0;
  for (const volume of VOLUMES) {
    const {chunks, index} = splitGuides(volume, root);
    writeFileSync(join(out, volume.id + '-index.js'), 'window.EE_GUIDE_INDEX=' + JSON.stringify(index) + ';\n');
    for (const [chapter, guides] of Object.entries(chunks)) {
      writeFileSync(join(out, volume.id + '-' + chapter + '.js'), 'window.EE_GUIDES.add(' + JSON.stringify(chapter) + ',' + JSON.stringify(guides) + ');\n');
      files++;
    }
    files++;
  }
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log('Built guides/: ' + buildGuides() + ' files');

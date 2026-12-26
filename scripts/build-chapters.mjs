#!/usr/bin/env node
/* Split a volume's lessons into one file per chapter, so a page downloads only
 * the chapter it shows. The files named in EE_DATA.chapterSources stay the
 * authored source; chapters/ is generated (not committed) and published by
 * scripts/build-site.sh.
 *
 *   chapters/<volume>-index.js      every chapter with its lessons as stubs:
 *                                   titles, plus just enough for the review
 *                                   cards to exist before their text arrives
 *   chapters/<volume>-<chapter>.js  the full lessons and typeset formulas of
 *                                   one chapter
 *
 * Usage: node scripts/build-chapters.mjs            build chapters/
 *        node scripts/build-chapters.mjs --sources  list the source files, which are not published */
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createContext, runInContext} from 'node:vm';

export const VOLUMES = [
  {id: 'digital', config: 'digital-data.js', page: 'digital.html'},
  {id: 'lower', config: 'lower-data.js', page: 'lower.html'}
];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* The fields learning-core.js buildCards() reads to decide which cards exist. */
export const stubLesson = l => ({
  id: l.id, title: l.title, pages: l.pages,
  // The chapter list and the "next question" link show the teaser before the chapter is loaded.
  ...(l.hook ? {hook: {teaser: l.hook.teaser}} : {}),
  ...(l.quiz && Array.isArray(l.quiz.choices) ? {quiz: {choices: []}} : {}),
  ...(l.trap ? {trap: ' '} : {}),
  ...(Array.isArray(l.open) ? {open: l.open.map(o => ({id: o.id, q: ' ', a: ' '}))} : {})
});

export function loadVolume(volume, root = ROOT) {
  const window = {};
  window.window = window;
  const context = createContext({window});
  runInContext(readFileSync(join(root, volume.config), 'utf8'), context, {filename: volume.config});
  const D = window.EE_DATA;
  if (!Array.isArray(D.chapterSources) || !D.chapterSources.length) throw new Error(volume.config + ' lists no chapterSources');
  const owner = {};
  for (const f of D.chapterSources) {
    const before = new Set(Object.keys(window.EE_MATH || {})), had = D.chapters.length;
    runInContext(readFileSync(join(root, f), 'utf8'), context, {filename: f});
    const added = D.chapters.slice(had);
    if (!added.length) throw new Error(f + ' adds no chapter');
    const lessonOf = {};
    added.forEach(c => c.lessons.forEach(l => { lessonOf[l.id] = c.id; }));
    for (const key of Object.keys(window.EE_MATH || {})) {
      if (before.has(key)) continue;
      if (!lessonOf[key]) throw new Error(f + ' typesets formulas for ' + key + ', which is not one of its lessons');
      owner[key] = lessonOf[key];
    }
  }
  return {D, MATH: window.EE_MATH || {}, owner};
}

export function splitChapters(volume, root = ROOT) {
  const {D, MATH, owner} = loadVolume(volume, root);
  const chunks = {};
  for (const c of D.chapters) {
    if (!/^[a-z0-9-]+$/.test(c.id) || chunks[c.id]) throw new Error(volume.config + ' chapter id: ' + c.id);
    chunks[c.id] = {lessons: c.lessons, math: Object.fromEntries(Object.keys(MATH).filter(k => owner[k] === c.id).map(k => [k, MATH[k]]))};
  }
  const chapters = D.chapters.map(c => ({...c, lessons: c.lessons.map(stubLesson)}));
  return {chunks, index: {volume: D.volume, chapters}};
}

export function buildChapters(root = ROOT) {
  const out = join(root, 'chapters');
  rmSync(out, {recursive: true, force: true});
  mkdirSync(out, {recursive: true});
  let files = 0;
  for (const volume of VOLUMES) {
    const {chunks, index} = splitChapters(volume, root);
    writeFileSync(join(out, volume.id + '-index.js'), 'window.EE_CHAPTER_INDEX=' + JSON.stringify(index) + ';\n');
    for (const [id, chunk] of Object.entries(chunks)) {
      writeFileSync(join(out, volume.id + '-' + id + '.js'), 'window.EE_CHAPTERS.add(' + JSON.stringify(id) + ',' + JSON.stringify(chunk.lessons) + ',' + JSON.stringify(chunk.math) + ');\n');
      files++;
    }
    files++;
  }
  return files;
}

/** The authored chapter files of every volume: the published site serves chapters/ in their place. */
export function sourceFiles(root = ROOT) {
  return VOLUMES.flatMap(volume => {
    const window = {};
    runInContext(readFileSync(join(root, volume.config), 'utf8'), createContext({window}), {filename: volume.config});
    return Array.from(window.EE_DATA.chapterSources);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === '--sources') console.log(sourceFiles().join('\n'));
  else console.log('Built chapters/: ' + buildChapters() + ' files');
}

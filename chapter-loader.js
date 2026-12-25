/* Loads a volume's lessons one chapter at a time.
 *
 * A volume opts in by listing its chapter source files in EE_DATA.chapterSources.
 * scripts/build-chapters.mjs writes chapters/<volume>-index.js (every chapter and
 * lesson as a stub: titles, and just enough for the review cards to exist) and one
 * file per chapter with the full text and formulas. With the index loaded the page
 * starts from the stubs, and a route asks only for the chapters it shows. Without
 * it (the repository opened straight from a checkout, before any build) the source
 * files are loaded in order before the page starts, so nothing is lost.
 *
 * A need is 'boot', 'all' or {chapter: id}. */
(function (root) {
  'use strict';
  var D = root.EE_DATA;
  if (!D || !Array.isArray(D.chapterSources) || !D.chapterSources.length) return;
  var index = root.EE_CHAPTER_INDEX && root.EE_CHAPTER_INDEX.volume === D.volume ? root.EE_CHAPTER_INDEX : null;
  var PREFIX = './chapters/' + D.volume + '-';
  var loaded = {}, pending = {}, listeners = [];
  if (index) D.chapters = index.chapters;

  function chapter(id) { return D.chapters.filter(function (c) { return c.id === id; })[0] || null; }
  function files(need) {
    if (!index) return ['*'];
    if (need === 'all') return D.chapters.map(function (c) { return c.id; });
    return need && need.chapter && chapter(need.chapter) ? [need.chapter] : [];
  }
  function missing(need) { return files(need).filter(function (id) { return !loaded[id]; }); }
  function finish(id) {
    loaded[id] = true;
    listeners.forEach(function (fn) { fn(id); });
  }
  function script(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error('Chapter did not load: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function load(id) {
    if (!pending[id]) {
      var work;
      if (id === '*') {
        // A retry starts over, or the files that did arrive would add their chapters twice.
        D.chapters.length = 0;
        work = D.chapterSources.reduce(function (p, f) { return p.then(function () { return script('./' + f); }); }, Promise.resolve())
          .then(function () { if (!D.chapters.length) throw new Error('No chapters in ' + D.chapterSources.join(', ')); finish('*'); });
      } else {
        work = script(PREFIX + id + '.js').then(function () { if (!loaded[id]) throw new Error('Chapter file did not register: ' + id); });
      }
      pending[id] = work.catch(function (err) { delete pending[id]; throw err; });
    }
    return pending[id];
  }

  root.EE_CHAPTERS = {
    /* Called by each chapters/<volume>-<chapter>.js. Lessons are filled in place, so lists built from the stubs stay valid. */
    add: function (id, lessons, math) {
      var c = chapter(id);
      if (!c) return;
      var byId = {};
      c.lessons.forEach(function (l) { byId[l.id] = l; });
      lessons.forEach(function (l) { if (byId[l.id]) Object.assign(byId[l.id], l); });
      root.EE_MATH = Object.assign(root.EE_MATH || {}, math);
      finish(id);
    },
    ready: function (need) { return !missing(need).length; },
    ensure: function (need) { return Promise.all(missing(need).map(load)).then(function () {}); },
    onLoad: function (fn) { listeners.push(fn); },
    /* false when the source files are loaded whole before the page starts. */
    chunked: !!index
  };
})(window);

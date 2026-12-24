/* Loads the page guides one chapter at a time.
 *
 * scripts/build-guides.mjs writes guides/<volume>-index.js and one file per chapter.
 * With the index loaded, a route asks only for the chapters it shows. Without it
 * (the repository opened straight from a checkout, before any build) the whole
 * <volume>-page-guides.js is loaded in the background instead, so nothing is lost.
 *
 * A need is 'all', {chapter: id} or {page: number}. */
(function (root) {
  'use strict';
  var D = root.EE_DATA;
  if (!D || D.noPages) return;
  var middle = D.volume === 'middle';
  var NAME = middle ? 'EE_PAGE_GUIDES' : 'EE_UPPER_PAGE_GUIDES';
  var WHOLE = './' + (middle ? 'middle' : 'upper') + '-page-guides.js';
  var PREFIX = './guides/' + (middle ? 'middle' : 'upper') + '-';
  var index = root.EE_GUIDE_INDEX && root.EE_GUIDE_INDEX.global === NAME ? root.EE_GUIDE_INDEX : null;
  var loaded = {}, pending = {}, listeners = [], chapterOfPage = {};
  if (index) Object.keys(index.pages).forEach(function (id) {
    index.pages[id].forEach(function (p) { chapterOfPage[p] = id; });
  });

  function files(need) {
    if (!index) return ['*'];
    if (need === 'all') return Object.keys(index.pages);
    var id = need && (need.chapter || chapterOfPage[need.page]);
    return id && index.pages[id] ? [id] : [];
  }
  function missing(need) { return files(need).filter(function (id) { return !loaded[id]; }); }
  function finish(id) {
    loaded[id] = true;
    listeners.forEach(function (fn) { fn(); });
  }
  function load(id) {
    if (!pending[id]) pending[id] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      function fail() { delete pending[id]; s.remove(); reject(new Error('Page guides did not load: ' + s.src)); }
      s.src = id === '*' ? WHOLE : PREFIX + id + '.js';
      s.onload = function () {
        if (id === '*' && root[NAME]) finish(id);
        if (loaded[id]) resolve(); else fail();
      };
      s.onerror = fail;
      document.head.appendChild(s);
    });
    return pending[id];
  }

  root.EE_GUIDES = {
    /* Called by each guides/<volume>-<chapter>.js. */
    add: function (id, guides) {
      root[NAME] = Object.assign(root[NAME] || {}, guides);
      finish(id);
    },
    ready: function (need) { return !missing(need).length; },
    ensure: function (need) { return Promise.all(missing(need).map(load)).then(function () {}); },
    /* Full guides loaded so far. */
    guides: function () { return root[NAME] || {}; },
    /* Every page: a stub until its chapter arrives, then the full guide. For building review cards. */
    cardGuides: function () { return Object.assign({}, index ? index.stubs : {}, root[NAME] || {}); },
    onLoad: function (fn) { listeners.push(fn); },
    /* false when the whole file is loaded in the background: cards then appear late, not just their text. */
    chunked: !!index
  };
  if (!index) root.EE_GUIDES.ensure('all').catch(function () {});
})(window);

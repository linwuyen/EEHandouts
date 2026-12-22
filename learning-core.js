/*
 * EEHandouts learning core: review cards, spaced-review scheduling and mastery.
 *
 * Pure functions plus a small localStorage-backed store. It is shared by the
 * upper and middle volumes (app.js) and loaded directly by Node tests.
 *
 * Scheduling follows the same 0–4 retention ladder as the workbench formal
 * assessments (learning-assessment.js RETENTION_INTERVALS_MS: 1, 7, 30, 90 days),
 * so "複習 3/4" means the same thing everywhere on the site.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EE_LEARN = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MINUTE_MS = 60 * 1000;
  var DAY_MS = 24 * 60 * MINUTE_MS;
  // Same ladder as workbench/assets/learning/learning-assessment.js.
  var RETENTION_INTERVALS_MS = [DAY_MS, 7 * DAY_MS, 30 * DAY_MS, 90 * DAY_MS];
  var RELEARN_MS = 10 * MINUTE_MS;
  var MAX_STAGE = RETENTION_INTERVALS_MS.length;
  var MASTERED_STAGE = 3; // survived a 7-day gap and earned the 30-day interval
  var NEW_PER_DAY = 20;
  var GRADES = ['again', 'hard', 'good'];
  var GRADE_LABELS = { again: '不會', hard: '模糊', good: '會' };
  var KIND_LABELS = {
    quiz: '選擇題', trap: '常見誤解', check: '想過再揭曉',
    pitfall: '易錯點', formula: '公式條件', reading: '讀圖說明', open: '開放題'
  };

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function dayStamp(key) { var p = String(key).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime(); }

  /** Consecutive days with at least one rating, ending today (or yesterday if today is empty). */
  function streak(log, now) {
    var n = 0, d = new Date(now);
    if (!(log && log[dayKey(d.getTime())])) d.setDate(d.getDate() - 1);
    while (log && log[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  /** Pure scheduler. Returns the next card record; never mutates `prev`. */
  function schedule(prev, grade, now) {
    if (GRADES.indexOf(grade) < 0) throw new Error('Unknown grade: ' + grade);
    var p = prev || {};
    var stage = Math.max(0, Math.min(MAX_STAGE, Number(p.stage) || 0));
    var next;
    if (grade === 'again') next = 0;
    else if (grade === 'hard') next = Math.max(1, stage - 1);
    else next = Math.min(MAX_STAGE, stage + 1);
    var wait = next === 0 ? RELEARN_MS : RETENTION_INTERVALS_MS[next - 1];
    return {
      stage: next,
      due: now + wait,
      reps: (Number(p.reps) || 0) + 1,
      lapses: (Number(p.lapses) || 0) + (grade === 'again' && stage > 0 ? 1 : 0),
      last: now,
      lastGrade: grade,
      introduced: p.introduced || now
    };
  }

  function stageOf(rec) { return rec ? Math.max(0, Math.min(MAX_STAGE, Number(rec.stage) || 0)) : 0; }

  /** 0–1 mastery for a set of card ids. Unseen cards count as zero. */
  function mastery(ids, records) {
    if (!ids.length) return 0;
    var sum = 0;
    ids.forEach(function (id) { sum += stageOf(records[id]) / MAX_STAGE; });
    return sum / ids.length;
  }

  function masteredCount(ids, records) {
    return ids.filter(function (id) { return stageOf(records[id]) >= MASTERED_STAGE; }).length;
  }

  /**
   * Cards to show now: reviewed cards whose due time has passed (oldest first),
   * then never-rated introduced cards within today's new-card allowance.
   */
  function queue(cards, records, meta, now, newPerDay) {
    var limit = newPerDay == null ? NEW_PER_DAY : newPerDay;
    var today = dayKey(now);
    var seenToday = meta && meta.newDay === today ? Number(meta.newCount) || 0 : 0;
    var due = [], fresh = [];
    cards.forEach(function (card) {
      var rec = records[card.id];
      if (!rec) return;
      if (rec.reps) { if (rec.due <= now) due.push(card); }
      else fresh.push(card);
    });
    due.sort(function (a, b) { return records[a.id].due - records[b.id].due; });
    fresh.sort(function (a, b) { return records[a.id].introduced - records[b.id].introduced; });
    var allowance = Math.max(0, limit - seenToday);
    return { due: due, fresh: fresh.slice(0, allowance), freshWaiting: Math.max(0, fresh.length - allowance) };
  }

  /** Deterministic PRNG so tests and repeated renders are stable for one seed. */
  function rng(seed) {
    var s = (Number(seed) >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function shuffle(list, seed) {
    var out = list.slice(), r = rng(seed);
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  /**
   * Interleave items so that adjacent items come from different groups where
   * possible. Groups are visited round-robin in shuffled order.
   */
  function interleave(items, groupOf, count, seed) {
    var groups = {}, order = [];
    shuffle(items, seed).forEach(function (item) {
      var g = groupOf(item);
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(item);
    });
    var out = [];
    while (out.length < count) {
      var added = false;
      for (var i = 0; i < order.length && out.length < count; i++) {
        var bucket = groups[order[i]];
        if (bucket.length) { out.push(bucket.shift()); added = true; }
      }
      if (!added) break;
    }
    return out;
  }

  /**
   * Build review cards from content that already exists in the course data.
   * Nothing is invented: every front/back string comes from data.js,
   * *-page-guides.js or the R2 reading notes.
   */
  function buildCards(D, guides, opts) {
    var options = opts || {};
    var cards = [];
    var lessonChapter = {};
    D.chapters.forEach(function (c) {
      c.lessons.forEach(function (l) {
        lessonChapter[l.id] = c.id;
        if (l.quiz && Array.isArray(l.quiz.choices)) {
          cards.push({
            id: 'quiz:' + l.id, kind: 'quiz', lesson: l.id, chapter: c.id, page: null,
            front: l.quiz.q, choices: l.quiz.choices.slice(), correct: l.quiz.correct,
            back: l.quiz.reason, source: l.title
          });
        }
        if (l.trap) {
          cards.push({
            id: 'trap:' + l.id, kind: 'trap', lesson: l.id, chapter: c.id, page: null,
            front: '這個想法哪裡有問題？「' + l.trap + '」',
            back: [l.lead].concat(l.explain && l.explain[0] ? [l.explain[0]] : []).join(' '),
            source: l.title
          });
        }
        // Open questions: write an answer, compare it with the key points, then self-grade.
        (Array.isArray(l.open) ? l.open : []).forEach(function (o) {
          if (!o || !o.id || !o.q || !o.a) return;
          cards.push({
            id: 'open:' + l.id + ':' + o.id, kind: 'open', lesson: l.id, chapter: c.id, page: null,
            front: o.q, back: o.a, hint: o.hint || '', keys: Array.isArray(o.keys) ? o.keys.slice() : [],
            source: l.title
          });
        });
      });
    });
    Object.keys(guides || {}).forEach(function (key) {
      var p = Number(key), g = guides[key];
      if (!g || !Number.isFinite(p)) return;
      var lesson = g.lesson && lessonChapter[g.lesson] ? g.lesson : null;
      var chapter = lesson ? lessonChapter[lesson] : (options.chapterForPage ? options.chapterForPage(p) : null);
      var base = { lesson: lesson, chapter: chapter, page: p, source: 'P.' + p + ' ' + g.title };
      if (g.check && g.check.q) {
        cards.push(Object.assign({ id: 'check:' + p, kind: 'check', front: g.check.q, back: g.check.a }, base));
      }
      if (g.pitfall) {
        cards.push(Object.assign({
          id: 'pitfall:' + p, kind: 'pitfall',
          front: '「' + g.title + '」這頁最容易搞錯的是什麼？',
          back: g.pitfall + (g.takeaway ? ' 一句話記住：' + g.takeaway : '')
        }, base));
      }
      (g.equations || []).forEach(function (eq, i) {
        if (!eq.why) return;
        cards.push(Object.assign({
          id: 'formula:' + p + ':' + i, kind: 'formula',
          front: eq.label + '：' + eq.plain + ' —— 這條式子在什麼條件下使用？',
          tex: eq.tex, back: eq.why
        }, base));
      });
    });
    var readings = options.readings || {};
    Object.keys(readings).forEach(function (key) {
      var p = Number(key), note = readings[key];
      if (!note || !note.title || !note.paragraphs || !note.paragraphs.length) return;
      cards.push({
        id: 'reading:' + p, kind: 'reading', lesson: null, page: p,
        chapter: options.sectionForPage ? options.sectionForPage(p) : null,
        front: '不看講義，用自己的話說明：「' + note.title + '」',
        back: note.paragraphs[0], source: 'P.' + p + ' ' + note.title
      });
    });
    return cards;
  }

  /** Display order of a question's choices: original indexes, stable for one question and salt. */
  function choiceOrder(id, count, salt) {
    var hash = 2166136261, text = salt + '|' + id, list = [];
    for (var i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0;
    for (var k = 0; k < count; k++) list.push(k);
    return shuffle(list, hash);
  }

  var SECTIONS = ['cards', 'meta', 'notes', 'pretest'];
  function isMap(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function emptyLearn() { return { cards: {}, meta: {}, notes: {}, pretest: {} }; }
  function num(v) { var n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; }
  function eachEntry(map, fn) {
    if (isMap(map)) Object.keys(map).forEach(function (k) { if (k !== '__proto__' && isMap(map[k])) fn(k, map[k]); });
  }
  function cleanCard(r) {
    var out = { stage: Math.min(MAX_STAGE, Math.floor(num(r.stage))), due: num(r.due), reps: num(r.reps), lapses: num(r.lapses), introduced: num(r.introduced) };
    if (r.last) out.last = num(r.last);
    if (GRADES.indexOf(r.lastGrade) >= 0) out.lastGrade = r.lastGrade;
    return out;
  }
  function cleanScore(r) {
    var out = { score: num(r.score), total: num(r.total), at: num(r.at) };
    if (r.best !== undefined) out.best = num(r.best);
    return out;
  }

  /**
   * Combine two learning records without losing either side: the latest rating,
   * note and score win, best scores and daily counts keep the larger value.
   * Values are rebuilt field by field because `b` may come from an imported file.
   */
  function mergeLearn(a, b) {
    var out = emptyLearn(), days = {}, quiz = {};
    [a, b].forEach(function (side) {
      if (!isMap(side)) return;
      eachEntry(side.cards, function (id, raw) {
        var r = cleanCard(raw), prev = out.cards[id];
        if (!prev || (r.last || 0) > (prev.last || 0) || ((r.last || 0) === (prev.last || 0) && r.reps > prev.reps)) out.cards[id] = r;
      });
      eachEntry(side.notes, function (id, raw) {
        var prev = out.notes[id];
        if (typeof raw.text === 'string' && raw.text && (!prev || num(raw.at) > prev.at)) out.notes[id] = { text: raw.text.slice(0, 2000), at: num(raw.at) };
      });
      eachEntry(side.pretest, function (id, raw) {
        var r = cleanScore(raw);
        if (!out.pretest[id] || r.at > out.pretest[id].at) out.pretest[id] = r;
      });
      var m = isMap(side.meta) ? side.meta : {};
      eachEntry(m.quiz, function (id, raw) {
        var r = cleanScore(raw), prev = quiz[id], best = Math.max(r.best || r.score, prev ? prev.best : 0);
        quiz[id] = !prev || r.at > prev.at ? r : prev;
        quiz[id].best = best;
      });
      if (isMap(m.log)) Object.keys(m.log).forEach(function (d) {
        if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(d)) days[d] = Math.max(days[d] || 0, num(m.log[d]));
      });
      if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(m.newDay || '')) {
        var cur = out.meta.newDay ? dayStamp(out.meta.newDay) : -1, mine = dayStamp(m.newDay);
        if (mine > cur) { out.meta.newDay = m.newDay; out.meta.newCount = num(m.newCount); }
        else if (mine === cur) out.meta.newCount = Math.max(out.meta.newCount, num(m.newCount));
      }
    });
    if (Object.keys(days).length) out.meta.log = days;
    if (Object.keys(quiz).length) out.meta.quiz = quiz;
    return out;
  }

  /**
   * localStorage-backed store; storage is injectable for tests. Other tabs share
   * the same key, so every change re-reads it first and only then writes.
   * onSave(ok) reports whether the last write reached storage.
   */
  function createStore(storage, key, onSave) {
    var data = emptyLearn();
    var unsaved = false; // a failed write: memory holds changes that storage does not
    var cleared = {}; // notes removed since the last successful write: id → time
    function reload() {
      var raw, parsed = null;
      try { raw = storage ? storage.getItem(key) : undefined; } catch (err) { return; }
      if (raw === undefined) return;
      if (raw) {
        try { parsed = JSON.parse(raw); } catch (err) { parsed = null; }
        // Keep an unreadable record aside before a later save replaces it.
        if (!isMap(parsed)) { try { storage.setItem(key + '.corrupt', raw); } catch (err) { /* no room */ } }
      }
      var next = isMap(parsed) ? parsed : {};
      if (unsaved) {
        next = mergeLearn(next, data);
        Object.keys(cleared).forEach(function (id) { if (next.notes[id] && next.notes[id].at <= cleared[id]) delete next.notes[id]; });
      }
      SECTIONS.forEach(function (k) { data[k] = isMap(next[k]) ? next[k] : {}; });
    }
    function save() {
      var ok = false;
      try { if (storage) { storage.setItem(key, JSON.stringify(data)); ok = true; } } catch (err) { /* quota or privacy mode */ }
      unsaved = !ok;
      if (ok) cleared = {};
      if (onSave) onSave(ok);
      return ok;
    }
    function update(fn) { reload(); var result = fn(data); save(); return result; }
    reload();
    return {
      data: data,
      reload: reload,
      update: update,
      records: function () { return data.cards; },
      introduce: function (ids, now) {
        reload();
        var changed = 0;
        ids.forEach(function (id) {
          if (!data.cards[id]) { data.cards[id] = { stage: 0, due: now, reps: 0, lapses: 0, introduced: now }; changed++; }
        });
        if (changed) save();
        return changed;
      },
      rate: function (id, grade, now) {
        return update(function () {
          var prev = data.cards[id], next = schedule(prev, grade, now);
          if (!prev || !prev.reps) {
            var today = dayKey(now);
            if (data.meta.newDay !== today) { data.meta.newDay = today; data.meta.newCount = 0; }
            data.meta.newCount = (Number(data.meta.newCount) || 0) + 1;
          }
          data.cards[id] = next;
          // Daily activity for the progress heatmap; keep about 13 months.
          var log = isMap(data.meta.log) ? data.meta.log : (data.meta.log = {});
          var key = dayKey(now);
          log[key] = (Number(log[key]) || 0) + 1;
          var days = Object.keys(log);
          if (days.length > 400) days.sort(function (a, b) { return dayStamp(a) - dayStamp(b); }).slice(0, days.length - 400).forEach(function (d) { delete log[d]; });
          return next;
        });
      },
      note: function (lessonId, text, now) {
        return update(function () {
          var value = String(text || '').trim();
          if (value) data.notes[lessonId] = { text: value.slice(0, 2000), at: now };
          else { delete data.notes[lessonId]; cleared[lessonId] = now; }
          return data.notes[lessonId] || null;
        });
      },
      setPretest: function (chapterId, score, total, now) {
        update(function () { data.pretest[chapterId] = { score: score, total: total, at: now }; });
      }
    };
  }

  return {
    DAY_MS: DAY_MS, RELEARN_MS: RELEARN_MS, RETENTION_INTERVALS_MS: RETENTION_INTERVALS_MS,
    MAX_STAGE: MAX_STAGE, MASTERED_STAGE: MASTERED_STAGE, NEW_PER_DAY: NEW_PER_DAY,
    GRADES: GRADES, GRADE_LABELS: GRADE_LABELS, KIND_LABELS: KIND_LABELS,
    schedule: schedule, stageOf: stageOf, mastery: mastery, masteredCount: masteredCount,
    queue: queue, shuffle: shuffle, interleave: interleave, buildCards: buildCards,
    createStore: createStore, mergeLearn: mergeLearn, choiceOrder: choiceOrder, dayKey: dayKey, dayStamp: dayStamp, streak: streak
  };
});

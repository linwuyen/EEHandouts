/*
 * EEHandouts learning views: 今日複習, 混合測驗, 學習路徑, 前測, 條件速查卡.
 * Created by app.js with its routing helpers; state lives in EE_LEARN's store.
 */
(function () {
  'use strict';
  var L = window.EE_LEARN;

  // Workbench pages that continue a chapter. Paths are relative to the site root.
  var WORKBENCH = {
    analog: [
      ['OP 動態響應六課', 'workbench/opamp-course.html'],
      ['OP 診斷三題', 'workbench/opamp-diagnosis.html'],
      ['OP 正式評量與到期複習', 'workbench/opamp-assessment.html'],
      ['ADC 訊號鏈五課', 'workbench/adc-course.html'],
      ['ADC 正式評量與到期複習', 'workbench/adc-assessment.html']
    ],
    'mid-basics': [
      ['Buck 連續實驗', 'workbench/index.html'],
      ['Buck 正式評量與到期複習', 'workbench/buck-assessment.html']
    ],
    'mid-boost': [
      ['Buck／Boost 比較', 'workbench/topology.html'],
      ['功率拓撲正式評量與到期複習', 'workbench/topology-assessment.html']
    ]
  };
  var NEW_BATCH = 10;
  var ADVANCED = [
    ['進階電力電子實驗室（PFC、LLC、PSFB…）', 'advanced.html'],
    ['四種電路應用', 'workbench/applications.html'],
    ['電源韌體正式評量', 'workbench/power-firmware-assessment.html'],
    ['SPI 正式評量', 'workbench/spi-assessment.html'],
    ['V8 正式評量', 'workbench/v8-assessment.html'],
    ['實驗紀錄與備份', 'workbench/records.html'],
    ['下冊（PFC、變流器、多階、太陽能與諧振）', 'lower.html'],
    ['數位控制與量測（PI、Bode、量測鏈與韌體實作）', 'digital.html'],
    ['電源韌體全圖（開機到保護，每一刻誰在做什麼）', 'power-firmware-map.html']
  ];

  function create(ctx) {
    var D = ctx.D, e = ctx.e, flat = ctx.flat;
    var isMiddle = D.volume === 'middle', isDigital = D.volume === 'digital', isLower = D.volume === 'lower';
    var store = L.createStore(ctx.storage, ctx.progressKey + '.learn', ctx.onSave);
    // ctx.guides and ctx.cardGuides may be functions: page guides arrive one chapter at a time (guide-loader.js).
    function live(v) { return typeof v === 'function' ? v() : v; }
    var cards = [], byId = {};
    /* Rebuild the cards from the guides loaded so far. Card objects keep their identity; only their text is filled in. */
    function hydrate() {
      var built = L.buildCards(D, live(ctx.cardGuides || ctx.guides), {
        readings: D.readings,
        chapterForPage: function (p) { var c = ctx.chapterForPage(p); return c ? c.id : null; },
        sectionForPage: function (p) { var s = ctx.readingSection(p); return s ? 'sec-' + s[0] : null; }
      });
      cards.length = 0;
      built.forEach(function (c) {
        if (byId[c.id]) c = Object.assign(byId[c.id], c); else byId[c.id] = c;
        cards.push(c);
      });
    }
    hydrate();
    var st = { reviewId: null, revealed: false, picked: null, mixed: null, pre: null, reviewSalt: ctx.newSalt(), openText: '' };
    var now = ctx.now || Date.now;

    function meta(k) { var m = store.data.meta; if (!m[k] || typeof m[k] !== 'object') m[k] = {}; return m[k]; }
    function idsWhere(fn) { return cards.filter(fn).map(function (c) { return c.id; }); }
    function lessonCardIds(lessonId) { return idsWhere(function (c) { return c.lesson === lessonId; }); }
    function chapterCardIds(chapterId) { return idsWhere(function (c) { return c.chapter === chapterId; }); }
    function lessonMastery(lessonId) { return L.mastery(lessonCardIds(lessonId), store.records()); }
    function chapterMastery(chapterId) { return L.mastery(chapterCardIds(chapterId), store.records()); }
    function pctText(x) { return Math.round(100 * x) + '%'; }
    function introducedIds() { return Object.keys(store.records()).filter(function (id) { return byId[id]; }); }
    function currentQueue() { return L.queue(cards, store.records(), store.data.meta, now()); }
    function dueCount() { var q = currentQueue(); return q.due.length + q.fresh.length; }

    function introduceLesson(lessonId) { return store.introduce(lessonCardIds(lessonId), now()); }
    function rate(id, grade) { if (byId[id]) store.rate(id, grade, now()); }
    function rateQuiz(lessonId, correct) { rate('quiz:' + lessonId, correct ? 'good' : 'again'); }
    function introducePage(p) {
      return store.introduce(idsWhere(function (c) { return c.page === p; }), now());
    }
    function quizRecord(chapterId, score, total) {
      store.update(function () {
        var q = meta('quiz'), prev = q[chapterId];
        q[chapterId] = { score: score, total: total, best: Math.max(score, prev ? prev.best || 0 : 0), at: now() };
      });
    }

    function stepStatus(c) {
      var done = ctx.chapterDone(c), total = c.lessons.length;
      var notes = c.lessons.filter(function (l) { return store.data.notes[l.id]; }).length;
      var quiz = meta('quiz')[c.id], pre = store.data.pretest[c.id];
      return {
        pre: pre, done: done, total: total, notes: notes, quiz: quiz,
        mastery: chapterMastery(c.id)
      };
    }

    /** One recommended next action for the whole volume. */
    function nextStep() {
      var q = currentQueue();
      // Overdue reviews always come first. Brand-new cards wait until a batch
      // builds up, so reading is not interrupted by unspaced "review".
      if (q.due.length) return { url: '#review', label: '複習到期卡片 ' + q.due.length + ' 張' };
      if (q.fresh.length >= NEW_BATCH) return { url: '#review', label: '學新卡片 ' + q.fresh.length + ' 張' };
      for (var i = 0; i < D.chapters.length; i++) {
        var c = D.chapters[i], s = stepStatus(c);
        if (!s.pre && s.done === 0) return { url: '#pretest/' + c.id, label: '前測：' + c.short };
        var l = c.lessons.find(function (x) { return !ctx.completed.has(x.id); });
        if (l) return { url: ctx.lessonPath(c, l), label: '讀：' + l.title };
        if (!s.quiz) return { url: '#quiz/' + c.id, label: '章末評量：' + c.short };
      }
      if (q.fresh.length) return { url: '#review', label: '學新卡片 ' + q.fresh.length + ' 張' };
      return { url: '#mixed', label: '跨章混合測驗' };
    }

    /* ---------- shared fragments ---------- */
    function stepBar(c) {
      var s = stepStatus(c);
      function chip(label, value, url, ok) {
        return '<a class="step-chip' + (ok ? ' ok' : '') + '" href="' + e(url) + '"><small>' + e(label) + '</small><strong>' + e(value) + '</strong></a>';
      }
      var first = c.lessons.find(function (l) { return !ctx.completed.has(l.id); }) || c.lessons[0];
      return '<div class="step-bar" aria-label="本章學習迴路">' +
        chip('① 前測', s.pre ? s.pre.score + '/' + s.pre.total : '未做', '#pretest/' + c.id, !!s.pre) +
        chip('② 導讀', s.done + '/' + s.total + ' 節', ctx.lessonPath(c, first), s.done === s.total) +
        chip('③ 實驗＋解釋', s.notes + '/' + s.total + ' 則', ctx.lessonPath(c, first), s.notes === s.total) +
        chip('④ 評量', s.quiz ? '最佳 ' + s.quiz.best + '/' + s.quiz.total : '未做', '#quiz/' + c.id, !!s.quiz && s.quiz.best === s.quiz.total) +
        chip('⑤ 複習', '掌握 ' + pctText(s.mastery), '#review', s.mastery >= 0.75) +
        '</div>';
    }
    function gradeButtons(id) {
      return '<div class="grade-row" role="group" aria-label="自評掌握程度">' + L.GRADES.map(function (g, i) {
        return '<button type="button" class="btn grade-' + g + '" data-action="grade" data-card="' + e(id) + '" data-grade="' + g + '"><kbd>' + (i + 1) + '</kbd>' + L.GRADE_LABELS[g] + '</button>';
      }).join('') + '</div>';
    }
    function rateBlock(id, prompt) {
      var rec = store.records()[id];
      var status = rec && rec.reps ? '上次自評：' + L.GRADE_LABELS[rec.lastGrade] + '　·　複習階段 ' + L.stageOf(rec) + '/' + L.MAX_STAGE + '　·　下次 ' + new Date(rec.due).toLocaleDateString('zh-TW') : '自評後會排入「今日複習」。';
      return '<div class="rate-block" data-rate-card="' + e(id) + '"><p><strong>' + e(prompt) + '</strong></p>' + gradeButtons(id) + '<small class="muted">' + e(status) + '</small></div>';
    }
    function texBlock(tex) { return tex ? '<div class="learn-math" data-learn-tex="' + e(tex) + '"></div>' : ''; }
    function typeset(root) {
      if (!window.katex) return;
      (root || document).querySelectorAll('[data-learn-tex]:not(.done)').forEach(function (el) {
        try { window.katex.render(el.dataset.learnTex, el, { displayMode: true, throwOnError: true, trust: false, strict: 'warn' }); el.classList.add('done'); }
        catch (err) { el.hidden = true; }
      });
    }

    /* ---------- ① 前測 ---------- */
    function pretest(c) {
      if (!st.pre || st.pre.chapter !== c.id) {
        var pool = c.lessons.filter(function (l) { return l.quiz; });
        st.pre = { chapter: c.id, items: L.shuffle(pool, now() % 100000).slice(0, Math.min(3, pool.length)), index: 0, score: 0, answer: null, done: false, salt: ctx.newSalt() };
      }
      var p = st.pre, n = p.items.length;
      var head = '<div class="quiz-shell" style="--c:' + c.accent + '"><a class="back-link" href="' + ctx.chapterPath(c) + '">← 返回 ' + e(c.title) + '</a>' +
        '<div class="page-header"><div class="eyebrow">PRE-TEST · 不計分</div><h1>' + e(c.short) + ' · 前測</h1><p>還沒讀就先猜。答錯沒關係：先試著回答，讀的時候大腦會主動找答案，記得更牢。前測不影響複習排程。</p></div>';
      if (p.done) {
        var first = c.lessons.find(function (l) { return !ctx.completed.has(l.id); }) || c.lessons[0];
        return head + '<div class="panel quiz-result"><div class="score">' + p.score + ' / ' + n + '</div><h2>前測完成</h2><p class="muted">帶著剛才猜錯的題目去讀，找到答案時特別留意原因。</p>' +
          '<a class="btn btn-primary" href="' + ctx.lessonPath(c, first) + '">開始讀：' + e(first.title) + ' →</a> <button class="btn" data-action="pre-restart">再試一次</button></div></div>';
      }
      var l = p.items[p.index], item = l.quiz;
      var choices = ctx.choiceButtons('quiz:' + l.id, item, p.answer, 'pre-answer', p.salt);
      return head + '<div class="quiz-meter"><span>第 ' + (p.index + 1) + ' / ' + n + ' 題</span><span>猜對 ' + p.score + '</span></div>' +
        '<div class="panel quiz-card"><div class="quiz-prompt">' + e(item.q) + '</div><div class="quiz-choices">' + choices + '</div>' +
        (p.answer === null ? '' : '<div class="quiz-feedback">' + e(item.reason) + '<br><small class="muted">出自：' + e(l.title) + '</small></div><div class="quiz-next"><button class="btn btn-primary" data-action="pre-next">' + (p.index + 1 < n ? '下一題 →' : '看結果 →') + '</button></div>') +
        '</div></div>';
    }

    /* ---------- ⑤ 今日複習 ---------- */
    function review() {
      var q = currentQueue();
      // A just-answered multiple-choice card is no longer due but stays on screen
      // until「下一張」; otherwise show the current card if still queued, or the next one.
      var queued = q.due.concat(q.fresh);
      var answered = st.reviewId && st.picked !== null;
      if (!answered && !queued.some(function (c) { return c.id === st.reviewId; })) {
        st.reviewId = queued[0] ? queued[0].id : null; st.revealed = false; st.picked = null;
      }
      var introduced = introducedIds(), records = store.records();
      var stats = '<div class="review-stats">' +
        '<div><strong>' + q.due.length + '</strong><span>到期</span></div>' +
        '<div><strong>' + q.fresh.length + '</strong><span>新卡（每日上限 ' + L.NEW_PER_DAY + '）</span></div>' +
        '<div><strong>' + L.masteredCount(introduced, records) + '</strong><span>已掌握 / ' + introduced.length + ' 張已加入</span></div>' +
        '<div><strong>' + cards.length + '</strong><span>本冊卡片總數</span></div></div>';
      var body;
      var card = st.reviewId && byId[st.reviewId];
      if (!card) {
        var future = introduced.map(function (id) { return records[id]; }).filter(function (r) { return r.reps && r.due > now(); }).sort(function (a, b) { return a.due - b.due; })[0];
        body = '<div class="panel review-empty"><h2>' + (introduced.length ? '今天的複習完成了' : '還沒有複習卡片') + '</h2><p class="muted">' +
          (introduced.length ? (future ? '下一張在 ' + new Date(future.due).toLocaleString('zh-TW') + ' 到期。' : '') + (q.freshWaiting ? '另有 ' + q.freshWaiting + ' 張新卡等明天釋出。' : '') :
            '讀完一節按「標記完成」、在逐頁導讀自評，或從下方加入整章卡片。') + '</p><a class="btn btn-primary" href="#mixed">做一份跨章混合測驗 →</a> <a class="btn" href="#path">看學習路徑</a></div>';
      } else {
        var rec = records[card.id];
        var where = card.lesson ? flat.find(function (x) { return x.lesson.id === card.lesson; }) : null;
        var link = where ? ctx.lessonPath(where.chapter, where.lesson) : card.page ? '#slide/' + card.page : '#home';
        var head = '<div class="review-card-head"><span class="pill">' + e(L.KIND_LABELS[card.kind]) + '</span><span class="pill">' + (rec && rec.reps ? '階段 ' + L.stageOf(rec) + '/' + L.MAX_STAGE : '新卡') + '</span><a class="text-link" href="' + e(link) + '">' + e(card.source) + ' ↗</a></div>';
        if (card.kind === 'quiz') {
          var choices = ctx.choiceButtons(card.id, card, st.picked, 'review-pick', st.reviewSalt);
          body = '<div class="panel review-card">' + head + '<div class="quiz-prompt">' + e(card.front) + '</div><div class="quiz-choices">' + choices + '</div>' +
            (st.picked === null ? '' : '<div class="quiz-feedback"><strong>' + (st.picked === card.correct ? '答對了，間隔拉長' : '答錯，10 分鐘後再出現') + '</strong><div>' + e(card.back) + '</div></div><div class="quiz-next"><button class="btn btn-primary" data-action="review-next">下一張 →</button></div>') + '</div>';
        } else if (card.kind === 'open') {
          body = '<div class="panel review-card review-open">' + head + '<div class="quiz-prompt">' + e(card.front) + '</div>' +
            (st.revealed ? openReveal(card, st.openText) + '<p class="muted">對照要點誠實自評：漏掉關鍵要點就選「不會」或「模糊」。</p>' + gradeButtons(card.id) :
              openHint(card) + '<label class="open-label" for="review-open-text">先寫下你的答案</label><textarea id="review-open-text" class="open-text" rows="5" maxlength="4000" placeholder="用自己的話寫，條列也可以。">' + e(st.openText) + '</textarea>' +
              '<p class="muted">只留在這個畫面，換卡就清掉。</p><button class="btn btn-primary" data-action="review-reveal">對照要點與解答</button>') + '</div>';
        } else {
          body = '<div class="panel review-card">' + head + '<div class="quiz-prompt">' + e(card.front) + '</div>' + texBlock(card.tex) +
            (st.revealed ? '<div class="review-answer">' + e(card.back) + '</div><p class="muted">誠實自評：說不出來就選「不會」，它會很快再出現。</p>' + gradeButtons(card.id) :
              '<p class="muted">先在腦中或紙上回答，再揭曉。</p><button class="btn btn-primary" data-action="review-reveal"><kbd>Space</kbd> 顯示答案</button>') + '</div>';
        }
      }
      var groups = D.chapters.map(function (c) { return { id: c.id, title: c.short, accent: c.accent }; });
      (D.readingSections || []).forEach(function (s) { groups.push({ id: 'sec-' + s[0], title: 'P.' + s[0] + '–' + s[1] + ' ' + s[2], accent: '#4899EF' }); });
      var adders = groups.map(function (g) {
        var ids = chapterCardIds(g.id), have = ids.filter(function (id) { return records[id]; }).length;
        if (!ids.length) return '';
        return '<div class="adder-row" style="--c:' + g.accent + '"><div><strong>' + e(g.title) + '</strong><small>' + have + ' / ' + ids.length + ' 張已加入 · 掌握 ' + pctText(L.mastery(ids, records)) + '</small></div>' +
          (have < ids.length ? '<button class="btn btn-muted" data-action="introduce-group" data-group="' + e(g.id) + '">加入 ' + (ids.length - have) + ' 張</button>' : '<span class="muted">全部已加入</span>') + '</div>';
      }).join('');
      return '<div class="review-shell"><div class="page-header"><div class="eyebrow">SPACED REVIEW</div><h1>今日複習</h1><p>卡片全部取自本站既有的課節測驗、常見誤解、逐頁「想過再揭曉」、易錯點與公式條件。間隔沿用 workbench 正式評量的 1／7／30／90 天四階；答錯 10 分鐘後重來。</p></div>' +
        stats + body + '<section class="reading-block"><h2>加入卡片</h2><p class="muted">讀完的章節再加入；新卡每天最多釋出 ' + L.NEW_PER_DAY + ' 張，避免一次塞爆。</p><div class="adder-list">' + adders + '</div></section></div>';
    }

    /* ---------- 跨章混合測驗 ---------- */
    function startMixed() {
      var quizCards = cards.filter(function (c) { return c.kind === 'quiz'; });
      var studied = D.chapters.filter(function (c) { return ctx.chapterDone(c) > 0; }).map(function (c) { return c.id; });
      var pool = studied.length >= 2 ? quizCards.filter(function (c) { return studied.indexOf(c.chapter) >= 0; }) : quizCards;
      var items = L.interleave(pool, function (c) { return c.chapter; }, Math.min(10, pool.length), now() % 2147483647);
      st.mixed = { items: items.map(function (c) { return c.id; }), index: 0, answer: null, results: [], scope: studied.length >= 2 ? 'studied' : 'all', salt: ctx.newSalt() };
    }
    function mixed() {
      if (!st.mixed) startMixed();
      var m = st.mixed, n = m.items.length;
      var head = '<div class="quiz-shell"><div class="page-header"><div class="eyebrow">INTERLEAVED PRACTICE</div><h1>跨章混合測驗</h1><p>' + n + ' 題來自不同章節、刻意打散。真正的難點是先判斷「這題該用哪個模型」，分章練習練不到這件事。' + (m.scope === 'studied' ? '範圍：你已開始讀的章節。' : '範圍：全部章節（讀過兩章以上會自動只出讀過的章）。') + '</p></div>';
      if (m.index >= n) {
        var by = {};
        m.results.forEach(function (r) { var c = byId[r.id].chapter; by[c] = by[c] || { ok: 0, n: 0 }; by[c].n++; if (r.ok) by[c].ok++; });
        var score = m.results.filter(function (r) { return r.ok; }).length;
        var rows = D.chapters.filter(function (c) { return by[c.id]; }).map(function (c) {
          var b = by[c.id];
          return '<a class="adder-row" style="--c:' + c.accent + '" href="' + ctx.chapterPath(c) + '"><div><strong>' + e(c.short) + '</strong><small>' + b.ok + ' / ' + b.n + '</small></div><span>' + (b.ok < b.n ? '回去看 →' : '✓') + '</span></a>';
        }).join('');
        return head + '<div class="panel quiz-result"><div class="score">' + score + ' / ' + n + '</div><h2>混合測驗完成</h2><p class="muted">每題都已排進複習：答錯的 10 分鐘後重來。</p><div class="adder-list">' + rows + '</div><button class="btn btn-primary" data-action="mixed-restart">再來一份</button> <a class="btn" href="#review">去今日複習</a></div></div>';
      }
      var card = byId[m.items[m.index]];
      var chapter = D.chapters.find(function (c) { return c.id === card.chapter; });
      var choices = ctx.choiceButtons(card.id, card, m.answer, 'mixed-answer', m.salt);
      return head + '<div class="quiz-meter"><span>第 ' + (m.index + 1) + ' / ' + n + ' 題</span><span>答對 ' + m.results.filter(function (r) { return r.ok; }).length + '</span></div>' +
        '<div class="panel quiz-card"><span class="pill">' + (m.answer === null ? '章節隱藏：先判斷是哪個主題' : e(chapter.short) + ' · ' + e(card.source)) + '</span><div class="quiz-prompt">' + e(card.front) + '</div><div class="quiz-choices">' + choices + '</div>' +
        (m.answer === null ? '' : '<div class="quiz-feedback">' + e(card.back) + '</div><div class="quiz-next"><button class="btn btn-primary" data-action="mixed-next">' + (m.index + 1 < n ? '下一題 →' : '看結果 →') + '</button></div>') + '</div></div>';
    }

    /* ---------- 學習路徑 ---------- */
    function path() {
      var ns = nextStep();
      var rows = D.chapters.map(function (c) {
        var wb = (WORKBENCH[c.id] || []).map(function (x) { return '<a class="text-link" href="' + e(x[1]) + '">' + e(x[0]) + ' →</a>'; }).join('');
        return '<article class="path-row" style="--c:' + c.accent + '"><header><span class="chapter-number">' + e(c.number) + '</span><a href="' + ctx.chapterPath(c) + '"><h3>' + e(c.title) + '</h3></a></header>' + stepBar(c) +
          (wb ? '<div class="path-workbench"><small>延伸到 workbench：</small>' + wb + '</div>' : '') + '</article>';
      }).join('');
      var sections = (D.readingSections || []).map(function (s) {
        var ids = chapterCardIds('sec-' + s[0]);
        return '<a class="adder-row" href="#slide/' + s[0] + '"><div><strong>P.' + s[0] + '–' + s[1] + '　' + e(s[2]) + '</strong><small>' + ids.length + ' 張讀圖卡 · 掌握 ' + pctText(L.mastery(ids, store.records())) + '</small></div><span>→</span></a>';
      }).join('');
      var volumes = isLower ?
        '<a class="adder-row" href="./index.html#path"><div><strong>← 上冊：交流、磁性、半導體、整流、OP/ADC</strong><small>功率因數、THD、三相與整流是 PFC 與變流器的起點</small></div><span>→</span></a>' +
        '<a class="adder-row" href="./middle.html#path"><div><strong>← 中冊 DC-DC R2</strong><small>Boost、H-Bridge PWM、隔離式全橋與磁芯，是 PFC、變流器與諧振轉換器的前提</small></div><span>→</span></a>' :
        isDigital ?
        '<a class="adder-row" href="./index.html#path"><div><strong>上冊：交流、磁性、半導體、整流、OP/ADC</strong><small>功率、RMS、OP 與 ADC 是量測鏈與控制迴路的基礎</small></div><span>→</span></a>' +
        '<a class="adder-row" href="./middle.html#path"><div><strong>中冊 DC-DC R2</strong><small>Buck 控制迴路、補償與 PWM 控制器</small></div><span>→</span></a>' :
        isMiddle ?
        '<a class="adder-row" href="./index.html#path"><div><strong>← 上冊：交流、磁性、半導體、整流、OP/ADC</strong><small>中冊的 DC-DC 以上冊的功率、磁路與開關觀念為前提</small></div><span>→</span></a>' +
        '<a class="adder-row" href="./lower.html#path"><div><strong>下一冊：下冊 PFC、變流器與諧振</strong><small>功因修正、單相與三相變流器、多階、太陽能、相移全橋與 LLC</small></div><span>→</span></a>' :
        '<a class="adder-row" href="./middle.html#path"><div><strong>下一冊：中冊 DC-DC R2</strong><small>Buck、Boost、Flyback、Forward、橋式與磁芯，含 R2 驅動、保護與控制</small></div><span>→</span></a>';
      var adv = ADVANCED.map(function (x) { return '<a class="adder-row" href="' + e(x[1]) + '"><div><strong>' + e(x[0]) + '</strong></div><span>→</span></a>'; }).join('');
      return '<div class="path-shell"><div class="page-header"><div class="eyebrow">LEARNING PATH</div><h1>學習路徑</h1><p>建議順序：上冊 → 中冊 → 下冊 → 進階實驗室與 workbench 正式評量。每章走同一個迴路：<strong>前測 → 導讀 → 實驗＋一句話解釋 → 評量 → 間隔複習</strong>。</p>' +
        '<a class="hero-cta" href="' + e(ns.url) + '">下一步：' + e(ns.label) + ' →</a></div>' +
        '<section class="path-list">' + rows + '</section>' +
        (sections ? '<section class="reading-block"><h2>R2 逐頁導讀段落</h2><div class="adder-list">' + sections + '</div></section>' : '') +
        '<section class="reading-block"><h2>' + (isDigital ? '其他分冊' : isLower ? '先修分冊' : isMiddle ? '前後冊' : '完成上冊之後') + '</h2><div class="adder-list">' + volumes + '</div></section>' +
        '<section class="reading-block"><h2>進階與正式評量</h2><p class="muted">workbench 的正式評量有自己的到期複習與遷移題，紀錄保存在同一台瀏覽器。</p><div class="adder-list">' + adv + '</div></section></div>';
    }

    /* ---------- 條件速查卡 ---------- */
    function sheet(c) {
      var chapters = c ? [c] : D.chapters;
      var guides = live(ctx.guides) || {};
      var blocks = chapters.map(function (ch) {
        var rows = ch.lessons.map(function (l) {
          var math = window.EE_MATH && window.EE_MATH[l.id];
          // Typeset TeX when KaTeX loads; otherwise the lesson's plain-text formula stays readable.
          var formulas = Array.isArray(math) && math.length ?
            '<div class="sheet-formulas">' + math.map(function (m) { return '<div class="sheet-eq"><small>' + e(m.label) + '</small>' + texBlock(m.tex) + '</div>'; }).join('') +
              '<div class="sheet-fallback">' + e(l.formula) + '</div></div>' :
            '<div class="sheet-eq">' + e(l.formula) + '</div>';
          var conds = [], fails = [l.trap];
          Object.keys(guides).forEach(function (p) {
            var g = guides[p];
            if (!g || g.lesson !== l.id) return;
            (g.equations || []).forEach(function (eq) { if (eq.why && conds.indexOf(eq.why) < 0) conds.push(eq.why); });
            (g.assumptions || []).slice(0, 1).forEach(function (a) { if (conds.indexOf(a) < 0) conds.push(a); });
            if (g.pitfall && fails.indexOf(g.pitfall) < 0) fails.push(g.pitfall);
          });
          var note = store.data.notes[l.id];
          return '<tr><th scope="row"><a href="' + ctx.lessonPath(ch, l) + '">' + e(l.title) + '</a>' + (D.noPages ? '' : '<small>P.' + e(l.pages) + '</small>') + '</th>' +
            '<td>' + formulas + '</td><td><ul>' + conds.slice(0, 5).map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul></td>' +
            '<td><ul>' + fails.slice(0, 4).map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul>' +
            (note ? '<p class="sheet-note"><strong>我的解釋：</strong>' + e(note.text) + '</p>' : '') + '</td></tr>';
        }).join('');
        return '<section class="sheet-chapter" style="--c:' + ch.accent + '"><h2>CH ' + e(ch.number) + '　' + e(ch.title) + '</h2>' +
          '<table class="sheet-table"><thead><tr><th>課節</th><th>公式</th><th>適用條件</th><th>失效徵兆／易錯</th></tr></thead><tbody>' + rows + '</tbody></table></section>';
      }).join('');
      var pick = '<div class="sheet-pick">' + buttonish('#sheet/all', '全部章節', !c) + D.chapters.map(function (ch) { return buttonish('#sheet/' + ch.id, ch.short, c && c.id === ch.id); }).join('') + '</div>';
      return '<div class="sheet-shell"><div class="page-header"><div class="eyebrow">CONDITIONS CHEAT SHEET</div><h1>' + (c ? e(c.short) + ' · ' : '') + '公式條件速查卡</h1><p>每條公式和它成立的條件、失效的徵兆放在同一列。內容取自課節與逐頁導讀；寫過的「一句話解釋」也會印上。教學模型，不是設計驗收依據。</p>' +
        '<button class="btn btn-primary" data-action="print">列印／另存 PDF</button></div>' + pick + blocks + '</div>';
    }
    function buttonish(url, label, active) { return '<a class="btn ' + (active ? 'btn-primary' : 'btn-muted') + '" href="' + e(url) + '">' + e(label) + '</a>'; }

    /* ---------- 開放題：寫答案 → 對照要點 → 自評 ---------- */
    function openHint(card) {
      return card.hint ? '<details class="open-hint"><summary>提示</summary><p>' + e(card.hint) + '</p></details>' : '';
    }
    function openReveal(card, text) {
      var mine = String(text || '').trim();
      return (mine ? '<div class="open-mine"><strong>你的答案</strong><p>' + e(mine) + '</p></div>' : '<p class="muted">這次沒有寫答案。</p>') +
        (card.keys && card.keys.length ? '<div class="open-keys"><strong>對照要點</strong><ul>' + card.keys.map(function (k) { return '<li>' + e(k) + '</li>'; }).join('') + '</ul></div>' : '') +
        '<div class="review-answer"><strong>參考解答</strong><p>' + e(card.back) + '</p></div>';
    }
    function openSection(l) {
      var list = cards.filter(function (c) { return c.kind === 'open' && c.lesson === l.id; });
      if (!list.length) return '';
      return '<section class="reading-block open-block" id="lesson-open"><h2>開放題：說出為什麼</h2>' +
        '<p class="muted">沒有選項。先用自己的話寫下答案，再對照要點和參考解答自評；自評會排進間隔複習。答案只留在這個畫面。</p>' +
        list.map(function (c, i) {
          var tid = 'open-text-' + i;
          return '<div class="open-item" data-open-card="' + e(c.id) + '"><p class="open-q"><strong>' + (i + 1) + '.</strong> ' + e(c.front) + '</p>' + openHint(c) +
            '<label class="sr-only" for="' + tid + '">第 ' + (i + 1) + ' 題我的答案</label><textarea id="' + tid + '" class="open-text" rows="4" maxlength="4000" placeholder="先寫下你的答案"></textarea>' +
            '<div class="open-actions"><button type="button" class="btn btn-primary" data-action="open-reveal" data-card="' + e(c.id) + '">對照要點與解答</button></div>' +
            '<div class="open-result" hidden></div></div>';
        }).join('') + '</section>';
    }

    /* ---------- ③ 一句話解釋 ---------- */
    function explainSection(l) {
      var note = store.data.notes[l.id];
      return '<section class="reading-block explain-block" id="lesson-explain" data-locked="true"><h2>用一句話解釋你看到的結果</h2>' +
        '<p class="explain-locked muted">先完成上面的「預測 → 驗證」或自由探索，再寫下原因。</p>' +
        '<div class="explain-open"><p class="muted">寫「因為……所以……」。例如：「DCM 時 Duty 增加，Vout 比 CCM 預測升更多，因為電感電流歸零後不再受伏秒平衡 D 限制。」自我解釋是最省時間的加深記憶方法。只存在這台瀏覽器。</p>' +
        '<label class="sr-only" for="explain-text">我的解釋</label><textarea id="explain-text" rows="3" maxlength="2000" placeholder="因為……所以……">' + e(note ? note.text : '') + '</textarea>' +
        '<div class="explain-actions"><button type="button" class="btn btn-primary" data-action="save-explain">儲存解釋</button><small class="muted" id="explain-status">' + (note ? '已儲存 ' + new Date(note.at).toLocaleString('zh-TW') : '') + '</small></div></div></section>';
    }
    function watchExplain(host) {
      var box = document.getElementById('lesson-explain');
      if (!box) return;
      function sync() {
        var s = host && host.dataset.learningState;
        var open = !host || !host.childElementCount || s === 'REVIEWED' || s === 'EXPLORING' || !!store.data.notes[ctx.currentLessonId()];
        box.dataset.locked = String(!open);
      }
      sync();
      if (host && window.MutationObserver) new MutationObserver(sync).observe(host, { attributes: true, attributeFilter: ['data-learning-state'] });
    }

    /* ---------- events ---------- */
    function onClick(b, c, l, rerender) {
      var act = b.dataset.action;
      if (act === 'grade') {
        var id = b.dataset.card;
        rate(id, b.dataset.grade);
        if (/^check:/.test(id)) introducePage(Number(id.split(':')[1]));
        if (st.reviewId === id) { st.reviewId = null; st.revealed = false; st.picked = null; st.openText = ''; }
        var block = b.closest('.rate-block');
        if (block) { block.outerHTML = rateBlock(id, block.querySelector('strong').textContent); ctx.toast('已排入複習：' + L.GRADE_LABELS[b.dataset.grade]); }
        else rerender();
        ctx.refreshChrome();
        return true;
      }
      if (act === 'review-reveal') { captureOpen(); st.revealed = true; rerender(); return true; }
      if (act === 'open-reveal') {
        var item = b.closest('.open-item'), oc = byId[b.dataset.card];
        if (!item || !oc) return true;
        var res = item.querySelector('.open-result'), ta = item.querySelector('textarea');
        res.innerHTML = openReveal(oc, ta ? ta.value : '') + rateBlock(oc.id, '對照之後，你剛才答得出來嗎？');
        res.hidden = false;
        if (ta) ta.readOnly = true;
        b.closest('.open-actions').remove();
        return true;
      }
      if (act === 'review-pick' && st.picked === null) {
        st.picked = Number(b.dataset.index);
        var card = byId[st.reviewId];
        rate(card.id, st.picked === card.correct ? 'good' : 'again');
        rerender(); ctx.refreshChrome(); return true;
      }
      if (act === 'review-next') { st.reviewSalt = ctx.newSalt(); st.reviewId = null; st.revealed = false; st.picked = null; st.openText = ''; rerender(); return true; }
      if (act === 'introduce-group') {
        var n = store.introduce(chapterCardIds(b.dataset.group), now());
        ctx.toast('已加入 ' + n + ' 張卡片'); st.reviewId = null; rerender(); ctx.refreshChrome(); return true;
      }
      if (act === 'pre-answer' && st.pre && st.pre.answer === null) {
        st.pre.answer = Number(b.dataset.index);
        if (st.pre.answer === st.pre.items[st.pre.index].quiz.correct) st.pre.score++;
        rerender(); return true;
      }
      if (act === 'pre-next' && st.pre) {
        st.pre.index++; st.pre.answer = null;
        if (st.pre.index >= st.pre.items.length) { st.pre.done = true; store.setPretest(st.pre.chapter, st.pre.score, st.pre.items.length, now()); ctx.refreshChrome(); }
        rerender(); window.scrollTo(0, 0); return true;
      }
      if (act === 'pre-restart') { st.pre = null; rerender(); return true; }
      if (act === 'mixed-answer' && st.mixed && st.mixed.answer === null) {
        var m = st.mixed, mc = byId[m.items[m.index]];
        m.answer = Number(b.dataset.index);
        var ok = m.answer === mc.correct;
        m.results.push({ id: mc.id, ok: ok });
        store.introduce([mc.id], now()); rate(mc.id, ok ? 'good' : 'again');
        rerender(); ctx.refreshChrome(); return true;
      }
      if (act === 'mixed-next' && st.mixed) { st.mixed.index++; st.mixed.answer = null; rerender(); window.scrollTo(0, 0); return true; }
      if (act === 'mixed-restart') { st.mixed = null; rerender(); return true; }
      if (act === 'print') { window.print(); return true; }
      if (act === 'save-explain' && l) {
        var text = document.getElementById('explain-text').value;
        var saved = store.note(l.id, text, now());
        document.getElementById('explain-status').textContent = saved ? '已儲存 ' + new Date(saved.at).toLocaleString('zh-TW') : '已清除';
        ctx.toast(saved ? '解釋已儲存' : '解釋已清除'); ctx.refreshChrome(); return true;
      }
      return false;
    }
    function onKey(ev, routeType) {
      if (routeType !== 'review' || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      var t = ev.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return false;
      var card = st.reviewId && byId[st.reviewId];
      if (!card || card.kind === 'quiz') return false;
      if (!st.revealed && (ev.key === ' ' || ev.key === 'Enter')) { ev.preventDefault(); return 'reveal'; }
      if (st.revealed && /^[123]$/.test(ev.key)) { ev.preventDefault(); return L.GRADES[Number(ev.key) - 1]; }
      return false;
    }
    function captureOpen() {
      var ta = document.getElementById('review-open-text');
      if (ta) st.openText = ta.value;
    }
    function keyAction(action, rerender) {
      if (action === 'reveal') { captureOpen(); st.revealed = true; }
      else { rate(st.reviewId, action); st.reviewId = null; st.revealed = false; st.picked = null; st.openText = ''; ctx.refreshChrome(); }
      rerender();
    }

    return {
      store: store, cards: cards, byId: byId, hydrate: hydrate,
      dueCount: dueCount, nextStep: nextStep, stepBar: stepBar,
      lessonMastery: lessonMastery, chapterMastery: chapterMastery, pctText: pctText,
      introduceLesson: introduceLesson, rateQuiz: rateQuiz, quizRecord: quizRecord, rateBlock: rateBlock, openSection: openSection,
      pretest: pretest, review: review, mixed: mixed, path: path, sheet: sheet,
      explainSection: explainSection, watchExplain: watchExplain, typeset: typeset,
      onClick: onClick, onKey: onKey, keyAction: keyAction,
      overallMastery: function () { return L.mastery(cards.map(function (c) { return c.id; }), store.records()); }
    };
  }

  window.EE_LEARN_VIEWS = { create: create, WORKBENCH: WORKBENCH, ADVANCED: ADVANCED };
})();

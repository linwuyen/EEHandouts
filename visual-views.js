/*
 * EEHandouts visual views: 知識地圖 (#map), 學習儀表板 (#progress), 電路動畫 (#visual/<topology>).
 * Created by app.js after learning-views; reads mastery from the same store.
 */
(function () {
  'use strict';
  var L = window.EE_LEARN;

  // Suggested prerequisite links across chapters (this site's curriculum design, not the
  // handout's). Within a chapter, lessons follow their listed order.
  var PREREQ = {
    upper: [
      ['inductor', 'pwm'], ['power', 'linear'], ['pwm', 'switchloss'], ['diodes', 'half'],
      ['thd', 'capacitor'], ['thd', 'harmonics'], ['fourier', 'harmonics'], ['inductor', 'overlap'],
      ['bridge', 'sixpulse'], ['threephase', 'neutral'], ['threephase', 'sixpulse'], ['overlap', 'commutation'],
      ['capacitor', 'bus'], ['pwm', 'pi'], ['timing', 'adc'], ['mosfet', 'wbg']
    ],
    middle: [
      ['mid-voltsecond', 'mid-ccm-dcm'], ['mid-voltsecond', 'mid-boost-ccm'], ['mid-voltsecond', 'mid-buckboost-ccm'],
      ['mid-voltsecond', 'mid-flyback-ccm'], ['mid-voltsecond', 'mid-forward-reset'], ['mid-ccm-dcm', 'mid-boost-dcm'],
      ['mid-ccm-dcm', 'mid-buckboost-dcm'], ['mid-ccm-dcm', 'mid-flyback-dcm'], ['mid-buck-dcm', 'mid-boost-dcm'],
      ['mid-boost-ccm', 'mid-buckboost-ccm'], ['mid-buckboost-ccm', 'mid-flyback-ccm'], ['mid-buckboost-ccm', 'mid-four-switch'],
      ['mid-buck-pwm', 'mid-bipolar'], ['mid-bidirectional', 'mid-quadrants'], ['mid-switching-lc', 'mid-boost-ripple'],
      ['mid-flyback-ccm', 'mid-forward-reset'], ['mid-isolated-types', 'mid-forward-reset']
    ],
    digital: [
      ['dctl-timing', 'dmeas-pipeline'], ['dmeas-accumulate', 'dctl-feedback'], ['dmeas-calibration', 'dctl-feedback'],
      ['dmeas-branch', 'dctl-feedback'], ['dmeas-power', 'dctl-feedback'], ['dctl-verification', 'dmeas-evidence'],
      ['dctl-iir', 'dctl-lab-delay'], ['dctl-pi', 'dctl-lab-time'],
      ['dmeas-pipeline', 'demb-dma'], ['dmeas-calibration', 'demb-output-cal'], ['dctl-dds', 'demb-wave-core'],
      ['dctl-protection', 'demb-bringup'], ['dmeas-evidence', 'demb-bench'],
      ['demb-packet', 'demb-fast-link'], ['demb-multicore', 'demb-ring'], ['demb-packet', 'demb-flash'], ['dctl-timing', 'demb-hrpwm'],
      ['dmeas-calibration', 'dprot-sense'], ['dctl-feedback', 'dprot-remote'], ['demb-bringup', 'dprot-logic'],
      ['dprot-sense', 'dprot-window'], ['dctl-protection', 'dprot-believe'], ['dprot-window', 'dprot-believe'],
      ['demb-wave-core', 'dprot-ramp'], ['demb-done', 'dprot-ramp'], ['demb-done', 'dprot-fan'],
      ['dctl-pi', 'dloop-cvccp'], ['dctl-protection', 'dloop-limit-first'], ['dprot-window', 'dloop-trip-chain'], ['dctl-timing', 'dloop-center-sample'],
      ['demb-hrpwm', 'dloop-deadtime'], ['dmeas-calibration', 'dloop-fixed-gain'], ['dloop-cvccp', 'dsync-droop'], ['dctl-dds', 'dsync-phase'],
      ['demb-ring', 'dsync-multi'], ['demb-fast-link', 'dsync-two-board'], ['dctl-lab-delay', 'dsync-two-board'], ['demb-wave-core', 'dsync-arb'],
      ['dctl-iir', 'dsync-ext-analog'], ['demb-bringup', 'dseq-powerup'], ['demb-done', 'dseq-range'], ['demb-multicore', 'dseq-heartbeat'],
      ['dprot-believe', 'dseq-fault-pipeline'], ['dctl-protection', 'dseq-fmea'], ['dctl-architecture', 'dfw-param-pass'], ['dctl-timing', 'dfw-isr-budget'],
      ['demb-slice', 'dfw-isr-alive'], ['demb-flash', 'dfw-memory'], ['dctl-verification', 'dfw-toolchain'], ['demb-bench', 'dfw-bypass'],
      ['demb-packet', 'dfw-regmap'], ['dseq-heartbeat', 'dfw-crash']
    ],
    lower: [
      ['pfc-voltage-loop', 'inv1-dclink'], ['pfc-current-loop', 'inv1-grid'], ['inv1-spwm', 'inv3-spwm'], ['inv1-index', 'inv3-svpwm'],
      ['inv1-grid', 'inv3-dq-control'], ['inv1-pll', 'inv3-grid'], ['inv1-filter', 'mlv-why'], ['inv3-spwm', 'mlv-npc'],
      ['inv3-zero-seq', 'mlv-balance'], ['pfc-boost', 'pv-mppt'], ['inv1-dclink', 'pv-arch'], ['inv1-grid', 'pv-transformerless'],
      ['inv3-grid', 'pv-grid-code'], ['inv3-svpwm', 'pv-zsource'], ['pfc-bridgeless', 'res-soft'], ['pfc-modes', 'res-qrc'],
      ['pfc-design', 'res-llc-design']
    ]
  };
  // Upper-volume lessons a middle-volume lesson builds on: [middle lesson, upper chapter, upper lesson].
  var EXTERNAL = [
    ['mid-buck-pwm', 'architecture', 'pwm'], ['mid-switching-lc', 'magnetics', 'inductor'], ['mid-voltsecond', 'magnetics', 'faraday'],
    ['mid-boost-efficiency', 'devices', 'switchloss'], ['mid-isolated-types', 'magnetics', 'transformer'],
    ['mid-magnetization', 'magnetics', 'bh'], ['mid-coreloss', 'magnetics', 'bh'], ['mid-isolation-feedback', 'analog', 'op']
  ];

  function create(ctx) {
    var D = ctx.D, e = ctx.e, LV = ctx.LV, isMiddle = D.volume === 'middle';
    var now = ctx.now || Date.now;
    var VM = window.EE_VISUAL_MODEL;

    function records() { return LV.store.records(); }
    function dueByLesson() {
      var q = L.queue(LV.cards, records(), LV.store.data.meta, now()), out = {};
      q.due.concat(q.fresh).forEach(function (c) { if (c.lesson) out[c.lesson] = (out[c.lesson] || 0) + 1; });
      return out;
    }
    function step(m) { return m <= 0 ? 0 : Math.min(5, 1 + Math.floor(m * 5 - 1e-9)); }
    function pct(x) { return Math.round(100 * x) + '%'; }
    function tipAttr(text) { return ' data-tip="' + e(text) + '"'; }

    /* ------------------------------------------------------ 知識地圖 */
    function edges() {
      var list = [];
      D.chapters.forEach(function (c) { for (var i = 1; i < c.lessons.length; i++) list.push([c.lessons[i - 1].id, c.lessons[i].id, 'seq']); });
      (PREREQ[isMiddle ? 'middle' : D.volume || 'upper'] || []).forEach(function (p) { list.push([p[0], p[1], 'cross']); });
      return list;
    }
    function related(id, list) {
      var up = {}, down = {};
      function walk(start, dir, seen) {
        list.forEach(function (ed) {
          var from = dir > 0 ? ed[0] : ed[1], to = dir > 0 ? ed[1] : ed[0];
          if (from === start && !seen[to]) { seen[to] = true; walk(to, dir, seen); }
        });
      }
      walk(id, -1, up); walk(id, 1, down);
      return { up: up, down: down };
    }
    function map() {
      var LANE = 178, NODE_W = 156, NODE_H = 50, GAP = 66, X0 = 16, Y0 = 64;
      var pos = {}, list = edges(), due = dueByLesson(), maxRows = 0;
      D.chapters.forEach(function (c, ci) {
        maxRows = Math.max(maxRows, c.lessons.length);
        c.lessons.forEach(function (l, li) { pos[l.id] = { x: X0 + ci * LANE, y: Y0 + li * GAP, c: c, l: l }; });
      });
      var W = X0 * 2 + D.chapters.length * LANE - (LANE - NODE_W), H = Y0 + maxRows * GAP + 10;
      var ext = {};
      if (isMiddle) EXTERNAL.forEach(function (x) { (ext[x[0]] = ext[x[0]] || []).push(x); });
      var lanes = D.chapters.map(function (c, ci) {
        var x = X0 + ci * LANE;
        return '<g class="km-lane"><rect x="' + (x - 6) + '" y="8" width="' + (NODE_W + 12) + '" height="' + (H - 12) + '" rx="14" style="--c:' + c.accent + '"/>' +
          '<a href="' + ctx.chapterPath(c) + '"><text class="km-lane-title" x="' + (x + NODE_W / 2) + '" y="34" text-anchor="middle">CH ' + e(c.number) + ' ' + e(c.short.length > 10 ? c.short.slice(0, 10) + '…' : c.short) + '</text></a>' +
          '<text class="km-lane-sub" x="' + (x + NODE_W / 2) + '" y="50" text-anchor="middle">掌握 ' + pct(LV.chapterMastery(c.id)) + '</text></g>';
      }).join('');
      var paths = list.map(function (ed) {
        var a = pos[ed[0]], b = pos[ed[1]];
        if (!a || !b) return '';
        var d;
        if (ed[2] === 'seq') d = 'M' + (a.x + NODE_W / 2) + ' ' + (a.y + NODE_H) + 'V' + b.y;
        else if (b.x > a.x) {
          var x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, mx = (x1 + x2) / 2;
          d = 'M' + x1 + ' ' + y1 + 'C' + mx + ' ' + y1 + ' ' + mx + ' ' + y2 + ' ' + (x2 - 6) + ' ' + y2;
        } else {
          var sx = a.x, sy = a.y + NODE_H / 2, tx = b.x, ty = b.y + NODE_H / 2, bend = Math.min(a.x, b.x) - 22;
          d = 'M' + sx + ' ' + sy + 'C' + bend + ' ' + sy + ' ' + bend + ' ' + ty + ' ' + (tx - 6) + ' ' + ty;
        }
        return '<path class="km-edge km-' + ed[2] + '" data-from="' + e(ed[0]) + '" data-to="' + e(ed[1]) + '" d="' + d + '"' + (ed[2] === 'cross' ? ' marker-end="url(#km-arrow)"' : '') + '/>';
      }).join('');
      var nodes = Object.keys(pos).map(function (id) {
        var p = pos[id], m = LV.lessonMastery(id), s = step(m), done = ctx.completed.has(id), dn = due[id] || 0;
        var title = p.l.title.length > 11 ? p.l.title.slice(0, 11) + '…' : p.l.title;
        var extList = (ext[id] || []).map(function (x) { return '上冊 ' + x[2]; });
        var tip = p.l.title + '\n掌握 ' + pct(m) + (done ? '　已讀' : '　未讀') + (dn ? '　待複習 ' + dn + ' 張' : '') + (extList.length ? '\n需要：' + extList.join('、') : '');
        return '<a class="km-node m' + s + (done ? ' done' : '') + '" href="' + ctx.lessonPath(p.c, p.l) + '" data-id="' + e(id) + '"' + tipAttr(tip) + ' aria-label="' + e(p.l.title + '，掌握 ' + pct(m) + (done ? '，已讀' : '') + (dn ? '，待複習 ' + dn + ' 張' : '')) + '">' +
          '<rect x="' + p.x + '" y="' + p.y + '" width="' + NODE_W + '" height="' + NODE_H + '" rx="10"/>' +
          '<text class="km-title" x="' + (p.x + 10) + '" y="' + (p.y + 21) + '">' + e(title) + '</text>' +
          '<text class="km-sub" x="' + (p.x + 10) + '" y="' + (p.y + 39) + '">' + (done ? '✓ ' : '') + pct(m) + (extList.length ? '　↖上冊' : '') + '</text>' +
          (dn ? '<g class="km-badge"><circle cx="' + (p.x + NODE_W - 14) + '" cy="' + (p.y + 35) + '" r="9"/><text x="' + (p.x + NODE_W - 14) + '" y="' + (p.y + 39) + '" text-anchor="middle">' + dn + '</text></g>' : '') + '</a>';
      }).join('');
      var legend = '<div class="km-legend" aria-label="圖例"><span>掌握度</span>' + [0, 1, 2, 3, 4, 5].map(function (s) {
        return '<span class="km-swatch m' + s + '"></span><small>' + (s === 0 ? '0' : (s * 20 - 20) + '–' + s * 20 + '%') + '</small>';
      }).join('') + '<span class="km-key-seq"></span><small>章內順序</small><span class="km-key-cross"></span><small>跨章先修（本站編排）</small><span class="km-key-badge">3</span><small>待複習卡片</small></div>';
      var extList = isMiddle ? '<section class="reading-block"><h2>上冊先修</h2><div class="adder-list">' + EXTERNAL.map(function (x) {
        var target = D.chapters.reduce(function (f, c) { return f || c.lessons.find(function (l) { return l.id === x[0]; }); }, null);
        return '<a class="adder-row" href="./index.html#lesson/' + x[1] + '/' + x[2] + '"><div><strong>上冊 ' + e(x[2]) + ' → ' + e(target ? target.title : x[0]) + '</strong><small>到上冊複習這個觀念</small></div><span>→</span></a>';
      }).join('') + '</div></section>' : '';
      var textList = '<details class="km-text"><summary>以文字列出先修關係</summary><ul>' + list.filter(function (ed) { return ed[2] === 'cross'; }).map(function (ed) {
        return '<li>' + e(pos[ed[0]].l.title) + ' → ' + e(pos[ed[1]].l.title) + '</li>';
      }).join('') + '</ul></details>';
      return '<div class="km-shell"><div class="page-header"><div class="eyebrow">KNOWLEDGE MAP</div><h1>知識地圖</h1><p>每一欄是一章、每個方塊是一節。顏色越深代表間隔複習的掌握度越高；箭頭是建議的先修關係。滑過或聚焦一節，會標出它的先修與後續；點一下直接進課節。</p></div>' +
        legend + '<div class="km-scroll"><svg class="km" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="group" aria-label="課節知識地圖">' +
        '<defs><marker id="km-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="km-arrowhead"/></marker></defs>' +
        lanes + '<g class="km-edges">' + paths + '</g>' + nodes + '</svg></div>' + textList + extList + '</div>';
    }
    function bindMap(root) {
      var svg = root.querySelector('svg.km'); if (!svg) return;
      var list = edges();
      function focus(id) {
        if (!id) { svg.classList.remove('km-focus'); svg.querySelectorAll('.km-hit').forEach(function (n) { n.classList.remove('km-hit'); }); return; }
        var r = related(id, list), keep = Object.assign({}, r.up, r.down); keep[id] = true;
        svg.classList.add('km-focus');
        svg.querySelectorAll('.km-node').forEach(function (n) { n.classList.toggle('km-hit', !!keep[n.dataset.id]); });
        svg.querySelectorAll('.km-edge').forEach(function (p) { p.classList.toggle('km-hit', !!keep[p.dataset.from] && !!keep[p.dataset.to]); });
      }
      svg.addEventListener('mouseover', function (ev) { var n = ev.target.closest('.km-node'); focus(n && n.dataset.id); });
      svg.addEventListener('mouseleave', function () { focus(null); });
      svg.addEventListener('focusin', function (ev) { var n = ev.target.closest('.km-node'); focus(n && n.dataset.id); });
      svg.addEventListener('focusout', function () { focus(null); });
    }

    /* ---------------------------------------------------- 學習儀表板 */
    function progress() {
      var recs = records(), ids = Object.keys(recs).filter(function (id) { return LV.byId[id]; });
      var meta = LV.store.data.meta, log = meta.log || {}, t = now();
      var q = L.queue(LV.cards, recs, meta, t);
      var mastered = L.masteredCount(ids, recs), streak = L.streak(log, t);
      var kpi = '<div class="pd-kpis">' +
        '<div><small>整體掌握</small><strong>' + pct(LV.overallMastery()) + '</strong><span>全部 ' + LV.cards.length + ' 張卡平均</span></div>' +
        '<div><small>已掌握卡片</small><strong>' + mastered + '</strong><span>已加入 ' + ids.length + ' 張，撐過 7 天間隔才算</span></div>' +
        '<div><small>連續學習</small><strong>' + streak + ' 天</strong><span>每天至少複習一張</span></div>' +
        '<div><small>今日待複習</small><strong>' + (q.due.length + q.fresh.length) + '</strong><span>到期 ' + q.due.length + '　新卡 ' + q.fresh.length + '</span></div></div>';

      // 12-week activity heatmap, weeks as columns, Monday first.
      var CELL = 15, G = 3, today = new Date(t); today.setHours(0, 0, 0, 0);
      var dow = (today.getDay() + 6) % 7, start = new Date(today); start.setDate(start.getDate() - dow - 7 * 11);
      var cells = '', maxCount = 0, total = 0;
      for (var w = 0; w < 12; w++) for (var dd = 0; dd < 7; dd++) {
        var day = new Date(start); day.setDate(start.getDate() + w * 7 + dd);
        if (day > today) continue;
        var n = Number(log[L.dayKey(day.getTime())]) || 0; total += n; maxCount = Math.max(maxCount, n);
        var lvl = n === 0 ? 0 : n < 5 ? 1 : n < 10 ? 2 : n < 20 ? 3 : n < 40 ? 4 : 5;
        cells += '<rect class="pd-cell m' + lvl + '" x="' + (28 + w * (CELL + G)) + '" y="' + (18 + dd * (CELL + G)) + '" width="' + CELL + '" height="' + CELL + '" rx="3"' +
          tipAttr(day.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', weekday: 'short' }) + '：' + n + ' 次自評') + '/>';
      }
      var dayLabels = ['一', '三', '五'].map(function (d, i) { return '<text class="pd-axis" x="20" y="' + (30 + i * 2 * (CELL + G)) + '" text-anchor="end">' + d + '</text>'; }).join('');
      var heat = '<section class="pd-card"><h2>每日複習</h2><p class="muted">近 12 週，每格一天，顏色越深複習越多。共 ' + total + ' 次自評。紀錄從這個版本開始累積。</p>' +
        '<svg class="pd-heat" viewBox="0 0 ' + (28 + 12 * (CELL + G)) + ' ' + (18 + 7 * (CELL + G)) + '" role="img" aria-label="近 12 週每日複習次數熱力圖，共 ' + total + ' 次">' + dayLabels + cells + '</svg>' +
        '<div class="km-legend"><small>少</small>' + [0, 1, 2, 3, 4, 5].map(function (s) { return '<span class="km-swatch m' + s + '"></span>'; }).join('') + '<small>多（0／1–4／5–9／10–19／20–39／40+ 次）</small></div></section>';

      // 14-day due forecast (day 0 includes overdue and today's new allowance).
      var days = [], BW = 26, BG = 6, PH = 120;
      for (var k = 0; k < 14; k++) days.push(0);
      ids.forEach(function (id) {
        var r = recs[id]; if (!r.reps) return;
        var off = Math.floor((new Date(r.due).setHours(0, 0, 0, 0) - today.getTime()) / L.DAY_MS);
        if (off < 14) days[Math.max(0, off)]++;
      });
      days[0] += q.fresh.length;
      var maxDue = Math.max(1, Math.max.apply(null, days)), peak = days.indexOf(Math.max.apply(null, days));
      var bars = days.map(function (n, i) {
        var h = Math.round(PH * n / maxDue), x = 34 + i * (BW + BG), d = new Date(today); d.setDate(d.getDate() + i);
        var label = i === 0 ? '今天' : (d.getMonth() + 1) + '/' + d.getDate();
        return '<g' + tipAttr(label + '：' + n + ' 張' + (i === 0 ? '（含逾期與今日新卡）' : '')) + '><rect class="pd-hit" x="' + (x - BG / 2) + '" y="10" width="' + (BW + BG) + '" height="' + (PH + 30) + '"/>' +
          (n ? '<path class="pd-bar" d="M' + x + ' ' + (PH + 14) + 'V' + (PH + 14 - h + 4) + 'Q' + x + ' ' + (PH + 14 - h) + ' ' + (x + 4) + ' ' + (PH + 14 - h) + 'H' + (x + BW - 4) + 'Q' + (x + BW) + ' ' + (PH + 14 - h) + ' ' + (x + BW) + ' ' + (PH + 14 - h + 4) + 'V' + (PH + 14) + 'Z"/>' : '') +
          (i % 2 === 0 ? '<text class="pd-axis" x="' + (x + BW / 2) + '" y="' + (PH + 30) + '" text-anchor="middle">' + label + '</text>' : '') +
          (i === peak && n ? '<text class="pd-val" x="' + (x + BW / 2) + '" y="' + (PH + 9 - h) + '" text-anchor="middle">' + n + '</text>' : '') + '</g>';
      }).join('');
      var forecast = '<section class="pd-card"><h2>未來 14 天到期</h2><p class="muted">預先看到哪天會比較多，可以提前分散。只標出最多的一天，其餘滑過看數字。</p>' +
        '<svg class="pd-forecast" viewBox="0 0 ' + (34 + 14 * (BW + BG)) + ' ' + (PH + 36) + '" role="img" aria-label="未來 14 天每日到期卡片數">' +
        '<path class="pd-base" d="M30 ' + (PH + 14) + 'H' + (34 + 14 * (BW + BG)) + '"/><text class="pd-axis" x="26" y="' + (PH + 18) + '" text-anchor="end">0</text>' +
        '<text class="pd-axis" x="26" y="18" text-anchor="end">' + maxDue + '</text>' + bars + '</svg></section>';

      // Per-chapter mastery and stage distribution.
      var rows = D.chapters.map(function (c) {
        var cid = LV.cards.filter(function (x) { return x.chapter === c.id; }).map(function (x) { return x.id; });
        var counts = [0, 0, 0, 0, 0], added = 0; // stage 0..4 among cards already added
        cid.forEach(function (id) { var r = recs[id]; if (r) { counts[L.stageOf(r)]++; added++; } });
        var m = L.mastery(cid, recs), x = 0, seg = '';
        counts.forEach(function (n, si) {
          if (!n) return;
          var w = 100 * n / added;
          seg += '<span class="pd-seg s' + (si + 1) + '" style="left:' + x + '%;width:calc(' + w + '% - 2px)"' + tipAttr(c.short + '：階段 ' + si + ' 共 ' + n + ' 張') + '></span>';
          x += w;
        });
        return '<div class="pd-row"><a href="' + ctx.chapterPath(c) + '">' + e(c.short) + '</a>' +
          '<div class="pd-mbar"' + tipAttr(c.short + ' 掌握 ' + pct(m)) + '><span style="width:' + (100 * m) + '%"></span></div><strong>' + pct(m) + '</strong>' +
          '<div class="pd-stack-wrap"><div class="pd-stack">' + (added ? seg : '') + '</div><small>' + added + '／' + cid.length + '</small></div></div>';
      }).join('');
      var stageLegend = '<div class="km-legend">' + ['', '階段 0（學習中）', '階段 1（1 天）', '階段 2（7 天）', '階段 3（30 天）', '階段 4（90 天）'].map(function (t2, i) {
        return t2 ? '<span class="km-swatch pd-s s' + i + '"></span><small>' + t2 + '</small>' : '';
      }).join('') + '</div>';
      var chapters = '<section class="pd-card pd-wide"><h2>各章掌握度與卡片階段</h2><p class="muted">左邊的條是掌握度（未加入的卡片算 0）；右邊只看已加入的卡片，按複習階段排開，越往右越牢。</p>' +
        '<div class="pd-rows"><div class="pd-row pd-row-head"><span>章節</span><span>掌握度</span><span></span><span>已加入卡片的階段分布（已加入／全部）</span></div>' + rows + '</div>' + stageLegend + '</section>';

      // Weakest cards: most lapses, then lowest stage among ones answered wrong last time.
      var weak = ids.map(function (id) { return { id: id, r: recs[id], c: LV.byId[id] }; })
        .filter(function (x) { return x.r.reps && (x.r.lapses > 0 || x.r.lastGrade === 'again'); })
        .sort(function (a, b) { return (b.r.lapses - a.r.lapses) || (L.stageOf(a.r) - L.stageOf(b.r)); }).slice(0, 8);
      var weakList = '<section class="pd-card pd-wide"><h2>最需要加強</h2>' + (weak.length ? '<div class="adder-list">' + weak.map(function (x) {
        var where = x.c.lesson ? ctx.flat.find(function (f) { return f.lesson.id === x.c.lesson; }) : null;
        var href = where ? ctx.lessonPath(where.chapter, where.lesson) : x.c.page ? '#slide/' + x.c.page : '#review';
        return '<a class="adder-row" href="' + href + '"><div><strong>' + e(x.c.front.length > 46 ? x.c.front.slice(0, 46) + '…' : x.c.front) + '</strong><small>' + e(L.KIND_LABELS[x.c.kind]) + '　·　忘記 ' + x.r.lapses + ' 次　·　' + e(x.c.source) + '</small></div><span>回去看 →</span></a>';
      }).join('') + '</div>' : '<p class="muted">還沒有答錯過的卡片。答錯或自評「不會」的卡片會出現在這裡。</p>') + '</section>';

      return '<div class="pd-shell"><div class="page-header"><div class="eyebrow">PROGRESS DASHBOARD</div><h1>學習儀表板</h1><p>這裡的數字全部來自這台瀏覽器的複習紀錄。掌握度依間隔複習階段計算，不是讀過幾頁。</p><a class="btn btn-primary" href="#review">去今日複習 →</a> <a class="btn" href="#map">看知識地圖</a> <a class="btn" href="./backup.html">備份與還原</a></div>' +
        kpi + '<div class="pd-grid">' + heat + forecast + chapters + weakList + '</div></div>';
    }

    /* ---------------------------------------------------- 電路動畫頁 */
    function visualPage(topo) {
      var names = VM ? Object.keys(VM.TOPOLOGIES) : [];
      return '<div class="cv-shell"><div class="page-header"><div class="eyebrow">CIRCUIT ANIMATION</div><h1>電路電流動畫與公式推導</h1>' +
        '<p>看每個開關區間電流走哪條路、電感是在儲能還是放能，再一步一步推出轉換比。拖 R 讓負載變輕，就能看到 CCM 掉進 DCM、多出零電流區間。</p>' +
        '<div class="sheet-pick">' + names.map(function (k) { return '<a class="btn ' + (k === topo ? 'btn-primary' : 'btn-muted') + '" href="#visual/' + k + '">' + e(VM.TOPOLOGIES[k].name) + '</a>'; }).join('') + '</div></div>' +
        '<div id="visual-host"></div></div>';
    }
    function lessonEmbed(lessonId) {
      if (!VM || !VM.LESSONS[lessonId]) return '';
      return '<section class="reading-block" id="circuit-visual"><h2>看電流怎麼走</h2><p class="muted">動畫與下方「操作、預測、驗證」是不同的理想模型：這裡只看電流路徑與伏秒推導。想換拓撲，到<a href="#visual/' + VM.LESSONS[lessonId][0] + '">電路動畫頁</a>。</p><div id="circuit-visual-host"></div></section>';
    }
    function mountLesson(lessonId) {
      var host = document.getElementById('circuit-visual-host');
      if (!host || !VM || !VM.LESSONS[lessonId]) return null;
      var cfg = VM.LESSONS[lessonId];
      return VM.mount(host, { topo: cfg[0], derivation: cfg[1] });
    }
    function mountVisual(topo) {
      var host = document.getElementById('visual-host');
      return host && VM ? VM.mount(host, { topo: topo, free: false }) : null;
    }

    /* ---------------------------------------------------- shared tooltip */
    function bindTips(root) {
      var tip = document.getElementById('viz-tip');
      if (!tip) { tip = document.createElement('div'); tip.id = 'viz-tip'; tip.className = 'viz-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip); }
      function show(ev) {
        var t = ev.target.closest && ev.target.closest('[data-tip]');
        if (!t || !root.contains(t)) { tip.hidden = true; return; }
        tip.textContent = t.dataset.tip; tip.hidden = false;
        var r = t.getBoundingClientRect(), x = ev.clientX || r.left + r.width / 2, y = ev.clientY || r.top;
        var w = tip.offsetWidth, h = tip.offsetHeight;
        tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px';
        tip.style.top = Math.max(8, y - h - 12) + 'px';
      }
      root.addEventListener('mousemove', show);
      root.addEventListener('focusin', show);
      root.addEventListener('mouseleave', function () { tip.hidden = true; });
      root.addEventListener('focusout', function () { tip.hidden = true; });
    }

    return {
      map: map, bindMap: bindMap, progress: progress, visualPage: visualPage, mountVisual: mountVisual,
      lessonEmbed: lessonEmbed, mountLesson: mountLesson, bindTips: bindTips,
      hasVisual: function (topo) { return !!(VM && VM.TOPOLOGIES[topo]); }
    };
  }

  window.EE_VISUAL_VIEWS = { create: create, PREREQ: PREREQ, EXTERNAL: EXTERNAL };
})();

/*
 * 備份與還原：export every learning record of this site to one JSON file and
 * merge such a file back. Planning is pure (EE_BACKUP) so Node tests can run it.
 *
 * Course volumes (ee.*) are merged with what this browser already has.
 * Workbench records are versioned and locked by their own pages, so they are
 * only restored when this browser has none; an existing record is never changed.
 */
(function (root) {
  'use strict';
  var L = root.EE_LEARN;
  var FORMAT = 'eehandouts-learning-backup', VERSION = 1;
  // Raw export of workbench/records.html: same key → raw string layout.
  var RAW_FORMAT = 'eehandouts-raw-storage-backup-v1';
  var MAX_BYTES = 20 * 1024 * 1024;
  var VOLUMES = [['ee.done', '上冊'], ['ee.middle.done', '中冊'], ['ee.digital.done', '數位控制與量測'], ['ee.lower.done', '下冊']];
  var EXERCISES = 'ee.digital.exercises';
  var WORKBENCH = /^(circuit-learning-state-v\d+|circuit-core-flow-v\d+|opamp-dc-reasoning-trainer-v\d+)$/;

  function isMap(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function parse(raw) { try { return JSON.parse(raw); } catch (err) { return undefined; } }

  /** What a key holds, or null when it is not a learning record (theme, unknown keys). */
  function describe(key) {
    for (var i = 0; i < VOLUMES.length; i++) {
      if (key === VOLUMES[i][0]) return { kind: 'done', label: VOLUMES[i][1] + '：已完成課節' };
      if (key === VOLUMES[i][0] + '.learn') return { kind: 'learn', label: VOLUMES[i][1] + '：複習卡、筆記與測驗' };
    }
    if (key === EXERCISES) return { kind: 'exercises', label: '數位控制與量測、下冊：動手練習' };
    if (WORKBENCH.test(key)) return { kind: 'workbench', label: 'workbench：' + key };
    return null;
  }

  function collect(storage) {
    var values = {};
    for (var i = 0; i < storage.length; i++) {
      var key = storage.key(i);
      if (describe(key)) values[key] = storage.getItem(key);
    }
    return values;
  }

  function create(storage, now) {
    return { format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(), values: collect(storage) };
  }

  /** Validated key → raw string map; throws a readable message for any other file. */
  function read(text) {
    var file = parse(text);
    if (!isMap(file) || !isMap(file.values) || (file.format !== FORMAT && file.format !== RAW_FORMAT)) throw new Error('這不是 EE Handouts 的備份檔。');
    if (file.format === FORMAT && file.version !== VERSION) throw new Error('這個備份檔的版本（' + String(file.version) + '）無法在這個頁面還原。');
    return file.values;
  }

  function doneList(v) { return Array.isArray(v) ? v.filter(function (id) { return typeof id === 'string'; }) : null; }
  function exerciseMap(v) {
    if (!isMap(v)) return null;
    var out = {};
    Object.keys(v).forEach(function (k) { if (k !== '__proto__' && v[k] === true) out[k] = true; });
    return out;
  }
  function summary(kind, v) {
    if (kind === 'done') return v.length + ' 節';
    if (kind === 'exercises') return Object.keys(v).length + ' 題';
    return Object.keys(v.cards).length + ' 張卡、' + Object.keys(v.notes).length + ' 則筆記';
  }

  /** Decide what a restore would do. Nothing is written here. */
  function plan(values, storage) {
    var rows = [];
    Object.keys(values).forEach(function (key) {
      var info = describe(key), raw = values[key];
      if (!info) return;
      var row = { key: key, label: info.label, write: null, note: '' };
      rows.push(row);
      var incoming = typeof raw === 'string' ? parse(raw) : undefined;
      if (incoming === undefined || incoming === null) { row.note = '備份中的這一項已損壞，略過。'; return; }
      var currentRaw = storage.getItem(key);
      if (info.kind === 'workbench') {
        if (!isMap(incoming)) row.note = '備份中的這一項已損壞，略過。';
        else if (currentRaw === raw) row.note = '與目前相同。';
        else if (currentRaw !== null) row.note = '這台瀏覽器已有紀錄，保留現有內容、不覆蓋。';
        else { row.write = raw; row.note = '還原。'; }
        return;
      }
      var current = currentRaw === null ? undefined : parse(currentRaw), next;
      if (info.kind === 'done') {
        var add = doneList(incoming);
        if (add) next = Array.from(new Set((doneList(current) || []).concat(add)));
      } else if (info.kind === 'exercises') {
        var solved = exerciseMap(incoming);
        if (solved) next = Object.assign(exerciseMap(current) || {}, solved);
      } else if (isMap(incoming)) next = L.mergeLearn(current, incoming);
      if (!next) { row.note = '備份中的這一項已損壞，略過。'; return; }
      row.write = JSON.stringify(next);
      row.note = '合併後共 ' + summary(info.kind, next) + '。';
      if (row.write === currentRaw) { row.write = null; row.note = '與目前相同。'; }
      // An unreadable local record is kept aside, as the course pages do.
      else if (currentRaw !== null && !(info.kind === 'done' ? Array.isArray(current) : isMap(current))) row.aside = currentRaw;
    });
    return rows;
  }

  /** Write the plan; if any write fails, put every key back and rethrow. */
  function apply(rows, storage) {
    var before = [];
    function put(key, value) { before.push([key, storage.getItem(key)]); storage.setItem(key, value); }
    try {
      rows.forEach(function (row) {
        if (row.write === null) return;
        if (row.aside) put(row.key + '.corrupt', row.aside);
        put(row.key, row.write);
      });
    } catch (err) {
      before.reverse().forEach(function (x) { if (x[1] === null) storage.removeItem(x[0]); else storage.setItem(x[0], x[1]); });
      throw err;
    }
  }

  root.EE_BACKUP = { FORMAT: FORMAT, VERSION: VERSION, describe: describe, create: create, read: read, plan: plan, apply: apply };

  if (!root.document) return;
  var $ = function (id) { return document.getElementById(id); };
  var pending = null;
  function status(text) { $('backup-status').textContent = text; }
  function list(host, rows) {
    host.textContent = '';
    rows.forEach(function (row) {
      var li = document.createElement('li'), name = document.createElement('strong');
      name.textContent = row.label; li.append(name, ' ' + row.note); host.append(li);
    });
  }
  function storage() { try { return root.localStorage; } catch (err) { return null; } }
  function showCurrent() {
    var values = collect(storage());
    var rows = Object.keys(values).sort().map(function (key) {
      var info = describe(key), v = parse(values[key]);
      if (info.kind === 'learn') v = isMap(v) ? L.mergeLearn(v) : null;
      else if (info.kind === 'done') v = doneList(v);
      else if (info.kind === 'exercises') v = exerciseMap(v);
      return { label: info.label, note: info.kind === 'workbench' ? '' : v ? summary(info.kind, v) : '內容無法讀取，會原樣備份' };
    });
    list($('backup-current'), rows);
    $('backup-empty').hidden = rows.length > 0;
    $('backup-export').disabled = rows.length === 0;
  }

  try { document.documentElement.dataset.theme = root.localStorage.getItem('ee.theme') || 'light'; } catch (err) { /* keep light */ }
  if (!storage()) {
    $('backup-export').disabled = $('backup-file').disabled = true;
    status('這個瀏覽器禁止網站儲存資料，無法備份或還原。');
    return;
  }
  showCurrent();
  root.addEventListener('storage', showCurrent);

  $('backup-export').addEventListener('click', function () {
    var now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(function (n) { return String(n).padStart(2, '0'); }).join('-');
    var url = URL.createObjectURL(new Blob([JSON.stringify(create(storage(), now.getTime()), null, 2)], { type: 'application/json' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'eehandouts-backup-' + day + '.json'; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    status('已產生備份檔，請確認下載完成。');
  });

  $('backup-file').addEventListener('change', async function () {
    var file = this.files[0];
    pending = null; $('backup-preview').hidden = true;
    if (!file) return;
    try {
      if (file.size > MAX_BYTES) throw new Error('檔案太大，不是 EE Handouts 的備份檔。');
      var values = read(await file.text()), rows = plan(values, storage());
      if (!rows.length) throw new Error('備份檔裡沒有學習紀錄。');
      pending = values;
      list($('backup-plan'), rows);
      $('backup-apply').disabled = !rows.some(function (r) { return r.write !== null; });
      $('backup-preview').hidden = false;
      status($('backup-apply').disabled ? '沒有需要還原的內容。' : '尚未寫入。請確認下方內容，再按「合併到這台瀏覽器」。');
    } catch (err) { status(err.message); }
  });

  $('backup-apply').addEventListener('click', function () {
    if (!pending) return;
    try {
      // Plan again: another tab may have saved progress since the preview.
      var rows = plan(pending, storage());
      apply(rows, storage());
      list($('backup-plan'), rows);
      status('還原完成。已開啟的課程分頁會自動更新。');
    } catch (err) { status('還原失敗，已恢復原本的紀錄：' + err.message); }
    pending = null; $('backup-apply').disabled = true; $('backup-file').value = '';
    showCurrent();
  });
})(typeof window !== 'undefined' ? window : globalThis);

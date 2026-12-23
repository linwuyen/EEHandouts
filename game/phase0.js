/* 階段 0 測試頁：量測編譯器在這台裝置上是否可用，並產生可以整段複製的結果。 */
import * as engine from './engine/buck-stepper.js';
import {FIRST_SHIFT, runScenario} from './engine/scenario.js';
import {createCompiler, COMPILER_SIZE_BYTES, COMPILER_DOWNLOAD_BYTES} from './firmware/compiler.js';
import {runFirmware} from './firmware/runner.js';

const LOG_KEY = 'ee.game.phase0';
const REPEAT = 10, RECOMPILE_LIMIT_MS = 3000, LOOP_LIMIT_MS = 2000;
const $ = id => document.getElementById(id);
const ms = v => Math.round(v) + ' ms', volts = v => v.toFixed(2) + ' V', mb = v => (v / 1e6).toFixed(1) + ' MB';

const STARTER = `#include "psu.h"

/* 每 10 µs 執行一次。回傳 0.0 到 0.9 的 Duty。 */
static float integral;

float control_step(float target_v, float measured_v)
{
    float error = target_v - measured_v;
    integral += 20.0f * error * PSU_PERIOD_S;
    if (integral > 0.9f) integral = 0.9f;
    if (integral < 0.0f) integral = 0.0f;
    float duty = 0.05f * error + integral;
    if (duty > 0.9f) duty = 0.9f;
    if (duty < 0.0f) duty = 0.0f;
    return duty;
}
`;
const LOOP_SOURCE = `#include "psu.h"
volatile int stuck = 1;
float control_step(float target_v, float measured_v)
{
    while (stuck) { }
    return 0.5f;
}
`;

/* 紀錄存在 localStorage：頁面若被系統關掉重開，還看得到上次停在哪一步。 */
const storage = (() => { try { localStorage.setItem(LOG_KEY + '.probe', '1'); localStorage.removeItem(LOG_KEY + '.probe'); return localStorage; } catch { return null; } })();
const readLog = () => { try { return JSON.parse(storage.getItem(LOG_KEY)) || {}; } catch { return {}; } };
let log = readLog();
const pageLoads = (log.pageLoads || 0) + 1;
const interrupted = log.inProgress || null;
log = Object.assign({}, log, {pageLoads, inProgress: null});
if (interrupted) log.interrupted = [...(log.interrupted || []), interrupted];
const save = () => { try { if (storage) storage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* 存不進去不影響測試 */ } renderReport(); };
const begin = step => { log.inProgress = step; save(); };
const end = (key, value) => { log.inProgress = null; log[key] = value; save(); };

function renderReport() {
  const lines = ['EEHandouts 職涯遊戲 階段 0 結果', '時間：' + new Date().toISOString(), '瀏覽器：' + navigator.userAgent,
    '畫面：' + screen.width + '×' + screen.height + ' @' + devicePixelRatio + 'x；記憶體提示：' + (navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '瀏覽器未提供') + '；核心：' + (navigator.hardwareConcurrency || '未提供'),
    '安全連線（HTTPS）：' + (isSecureContext ? '是' : '否') + '；紀錄可保存：' + (storage ? '是' : '否'),
    '本頁載入次數：' + pageLoads + (log.interrupted ? '；曾在這些步驟中被重新載入（可能當機）：' + log.interrupted.join('、') : '；沒有偵測到中途重新載入')];
  const e = log.engine, l = log.load, r = log.run, p = log.repeat, o = log.loop;
  lines.push('1 引擎：' + (e ? (e.ok ? '通過' : '未通過') + '；固定 Duty ' + e.fixed + '；JS 參考解 ' + e.reference + '；計算 ' + e.ms + ' ms' : '未執行'));
  lines.push('2 下載：' + (l ? (l.ok ? '完成，' + l.seconds + ' 秒；預期下載 ' + l.downloadMb + ' MB、解開後 ' + l.sizeMb + ' MB；瀏覽器回報的傳輸 ' + l.transferMb + '；來自快取：' + l.cached + '；版本 ' + l.version : '失敗：' + l.error) : '未執行'));
  lines.push('3 編譯執行：' + (r ? (r.error ? '失敗：' + r.error : '編譯 ' + r.compileMs + ' ms（本頁第 ' + r.ordinal + ' 次）；執行 ' + r.runMs + ' ms；輸出 ' + r.range + '；' + (r.pass ? '在 21.6–26.4 V 內' : '超出 21.6–26.4 V')) : '未執行'));
  lines.push('  下載後第一次編譯：' + (log.firstCompileMs === undefined ? '尚無' : log.firstCompileMs + ' ms'));
  lines.push('4 連續 ' + REPEAT + ' 次：' + (p ? (p.error ? '第 ' + (p.times.length + 1) + ' 次失敗：' + p.error + '；已完成 ' + p.times.join(', ') : p.times.join(', ') + ' ms；最慢 ' + p.max + ' ms；' + (p.ok ? '全部不超過 3 秒' : '有超過 3 秒')) + '；期間頁面未重新載入：' + (p.samePage ? '是' : '否') : '未執行'));
  lines.push('5 無窮迴圈：' + (o ? (o.error ? '失敗：' + o.error : (o.stopped ? '在 ' + o.ms + ' ms 停下' : '沒有停下') + '；玩家程式保留：' + (o.codeKept ? '是' : '否') + '；之後仍可編譯：' + (o.compilerAlive ? '是' : '否')) : '未執行'));
  $('report').value = lines.join('\n');
}

const compiler = createCompiler();
let compileCount = 0;
const sessionId = Math.random().toString(36).slice(2);
const busy = on => { for (const id of ['runBtn', 'repeatBtn', 'loopBtn']) $(id).disabled = on || !compilerLoaded; $('loadBtn').disabled = on || compilerLoaded; $('engineBtn').disabled = on; };
let compilerLoaded = false;

/* 編譯，並記下這次載入頁面後的第一次編譯花多久（之後的都算「再次編譯」）。 */
async function timedCompile(source) {
  const compiled = await compiler.compile(source);
  if (++compileCount === 1) { log.firstCompileMs = Math.round(compiled.ms); save(); }
  return compiled;
}

function describeRun(result) {
  if (result.status === 'stalled') return '中斷沒有結束：程式在 ' + ms(result.wallMs) + ' 後被停止。你的程式還在編輯框裡。';
  if (result.status === 'crashed') return '程式執行失敗：' + result.message;
  const limited = result.dutyInvalidCycles ? '；有 ' + result.dutyInvalidCycles + ' 拍回傳 NaN，已當成 0' : result.dutyLimitedCycles ? '；有 ' + result.dutyLimitedCycles + ' 拍的 Duty 超出範圍，已限制' : '';
  return '輸出範圍（50–260 ms）：' + volts(result.minV) + ' – ' + volts(result.maxV) + '\n' + (result.pass ? '在 21.6–26.4 V 內' : '超出 21.6–26.4 V') + (result.tripped ? '；過流跳脫' : '') + limited + '\n模擬 ' + result.cycles + ' 拍，用時 ' + ms(result.ms);
}

$('engineBtn').onclick = () => {
  begin('引擎自測'); busy(true);
  setTimeout(() => {
    try {
      const started = performance.now();
      const fixed = runScenario(FIRST_SHIFT, engine, () => 0.5);
      let integral = 0;
      const reference = runScenario(FIRST_SHIFT, engine, (target, measured) => {
        const error = target - measured;
        integral = Math.max(0, Math.min(0.9, integral + 20 * error * 1e-5));
        return Math.max(0, Math.min(0.9, 0.05 * error + integral));
      });
      const took = Math.round(performance.now() - started), ok = !fixed.pass && reference.pass;
      const range = r => volts(r.minV) + ' – ' + volts(r.maxV);
      $('engineOut').textContent = (ok ? '通過' : '未通過') + '\n固定 Duty 50%：' + range(fixed) + '（應超出範圍）\nKp 0.05、Ki 20：' + range(reference) + '（應在 21.6–26.4 V 內）\n兩次模擬共 ' + took + ' ms';
      end('engine', {ok, fixed: range(fixed), reference: range(reference), ms: took});
    } catch (error) { $('engineOut').textContent = '失敗：' + error.message; end('engine', {ok: false, fixed: '-', reference: '-', ms: 0}); }
    busy(false);
  }, 30);
};

$('loadBtn').onclick = async () => {
  begin('下載編譯器'); busy(true);
  const bar = $('loadBar'), started = performance.now();
  bar.hidden = false; $('loadOut').textContent = '下載中…（共 ' + mb(COMPILER_DOWNLOAD_BYTES) + '）';
  try {
    const loaded = await compiler.load(({totalLength, doneLength}) => {
      bar.max = totalLength; bar.value = doneLength;
      $('loadOut').textContent = '下載並解開中… ' + Math.floor(100 * doneLength / totalLength) + '%';
    });
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    const transfer = typeof loaded.transferBytes === 'number' ? loaded.transferBytes : null;
    const transferMb = transfer === null ? '無法得知' : mb(transfer), cached = transfer === null ? '無法得知' : transfer < 1e6 ? '是' : '否';
    compilerLoaded = true; delete log.firstCompileMs;
    $('loadOut').textContent = '完成，' + seconds + ' 秒。預期下載 ' + mb(COMPILER_DOWNLOAD_BYTES) + '、解開後 ' + mb(COMPILER_SIZE_BYTES) + '；瀏覽器回報的傳輸 ' + transferMb + '；來自快取：' + cached;
    for (const id of ['runOut', 'repeatOut', 'loopOut']) $(id).textContent = '尚未執行';
    end('load', {ok: true, seconds, sizeMb: (COMPILER_SIZE_BYTES / 1e6).toFixed(1), downloadMb: (COMPILER_DOWNLOAD_BYTES / 1e6).toFixed(1), transferMb, cached, version: loaded.version});
  } catch (error) {
    $('loadOut').textContent = '下載或載入失敗：' + error.message;
    end('load', {ok: false, error: error.message});
  }
  bar.hidden = true; busy(false);
};

function showCompileErrors(result) {
  const list = result.diagnostics.filter(d => d.severity === 'error').map(d => '第 ' + d.line + ' 行第 ' + d.column + ' 欄：' + d.message);
  return '編譯失敗（' + ms(result.ms) + '）\n' + (list.length ? list.join('\n') + '\n\n' : '') + result.text;
}

$('runBtn').onclick = async () => {
  begin('編譯並執行'); busy(true);
  $('runOut').textContent = '編譯中…';
  try {
    const compiled = await timedCompile($('code').value), ordinal = compileCount;
    if (!compiled.ok) { $('runOut').textContent = showCompileErrors(compiled); end('run', {error: '編譯錯誤 ' + compiled.diagnostics.length + ' 項（' + ms(compiled.ms) + '）'}); busy(false); return; }
    $('runOut').textContent = '編譯 ' + ms(compiled.ms) + '，執行中…';
    const result = await runFirmware(compiled.wasm);
    const warnings = compiled.diagnostics.filter(d => d.severity === 'warning').map(d => '警告，第 ' + d.line + ' 行：' + d.message).join('\n');
    $('runOut').textContent = '編譯 ' + ms(compiled.ms) + '（本頁第 ' + ordinal + ' 次）\n' + describeRun(result) + (warnings ? '\n' + warnings : '');
    end('run', result.status === 'done'
      ? {compileMs: Math.round(compiled.ms), ordinal, runMs: Math.round(result.ms), range: volts(result.minV) + ' – ' + volts(result.maxV), pass: result.pass}
      : {error: result.message});
  } catch (error) { $('runOut').textContent = '失敗：' + error.message; end('run', {error: error.message}); }
  busy(false);
};

$('repeatBtn').onclick = async () => {
  begin('連續編譯'); busy(true);
  const times = [];
  log.repeat = {times, max: 0, ok: false, samePage: true, session: sessionId}; save();
  try {
    for (let i = 1; i <= REPEAT; i++) {
      $('repeatOut').textContent = '第 ' + i + ' / ' + REPEAT + ' 次…\n' + times.join(', ');
      // 每次的原始碼都不同，避免任何一層把結果快取起來。
      const compiled = await timedCompile($('code').value + '\n/* run ' + i + ' ' + Date.now() + ' */\n');
      if (!compiled.ok) throw new Error('編譯錯誤（請先讓第 3 步通過）');
      const result = await runFirmware(compiled.wasm);
      if (result.status !== 'done') throw new Error(result.message);
      times.push(Math.round(compiled.ms));
      log.repeat.times = times; log.inProgress = '連續編譯（已完成 ' + i + ' 次）'; save();
    }
    const max = Math.max(...times), ok = max <= RECOMPILE_LIMIT_MS;
    $('repeatOut').textContent = (ok ? '通過' : '未通過') + '：' + times.join(', ') + ' ms\n最慢 ' + ms(max) + '（門檻 3000 ms）';
    end('repeat', {times, max, ok, samePage: true});
  } catch (error) {
    $('repeatOut').textContent = '第 ' + (times.length + 1) + ' 次失敗：' + error.message;
    end('repeat', {times, max: times.length ? Math.max(...times) : 0, ok: false, samePage: true, error: error.message});
  }
  busy(false);
};

$('loopBtn').onclick = async () => {
  begin('無窮迴圈'); busy(true);
  const before = $('code').value;
  $('loopOut').textContent = '編譯中…';
  try {
    const compiled = await timedCompile(LOOP_SOURCE);
    if (!compiled.ok) throw new Error('測試程式編譯失敗：' + compiled.text);
    $('loopOut').textContent = '執行中（預期約 1 秒後被停止）…';
    const result = await runFirmware(compiled.wasm);
    const stopped = result.status === 'stalled' && result.wallMs <= LOOP_LIMIT_MS, codeKept = $('code').value === before;
    // 停下後編譯器應該還能用，不必重新下載。
    const again = await timedCompile(before);
    const ok = stopped && codeKept && again.ok;
    $('loopOut').textContent = (ok ? '通過' : '未通過') + '\n' + (result.status === 'stalled' ? '顯示「' + result.message + '」，在 ' + ms(result.wallMs) + ' 停下（門檻 2000 ms）' : '程式沒有被判定為卡住：' + result.status)
      + '\n玩家程式保留：' + (codeKept ? '是' : '否') + '\n之後仍可編譯：' + (again.ok ? '是（' + ms(again.ms) + '）' : '否');
    end('loop', {stopped, ms: Math.round(result.wallMs), codeKept, compilerAlive: again.ok});
  } catch (error) { $('loopOut').textContent = '失敗：' + error.message; end('loop', {error: error.message}); }
  busy(false);
};

$('copyBtn').onclick = async () => {
  const area = $('report');
  let copied = false;
  try { if (navigator.clipboard && isSecureContext) { await navigator.clipboard.writeText(area.value); copied = true; } } catch { /* 改用下面的方式 */ }
  if (!copied) { area.focus(); area.select(); area.setSelectionRange(0, area.value.length); try { copied = document.execCommand('copy'); } catch { copied = false; } }
  $('copyOut').textContent = copied ? '已複製' : '無法自動複製：文字已全選，請長按後選「複製」。';
};
$('resetBtn').onclick = () => { try { if (storage) storage.removeItem(LOG_KEY); } catch { /* 無妨 */ } location.reload(); };

$('code').value = STARTER;
if (interrupted) { $('crash').hidden = false; $('crash').textContent = '上次在「' + interrupted + '」進行中，頁面被重新載入或關閉（可能是當機）。這件事已記在結果裡。'; }
// 重新載入後，上一輪「未重新載入」的說法不再成立。
if (log.repeat && log.repeat.session !== sessionId && log.inProgress === null && interrupted && /連續編譯/.test(interrupted)) log.repeat.samePage = false;
save(); busy(false);

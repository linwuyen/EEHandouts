/* 職涯遊戲階段 0 測試頁（game/phase0.html）的桌面 Chromium 回歸，對象是發布包：
 * 引擎自測、下載並解開編譯器、編譯並執行 control_step、連續編譯 10 次、無窮迴圈在 2 秒內停下、
 * 編譯錯誤有行號、320 與 390 px 不會水平溢出。
 * 這只證明桌面 Chromium 可用；手機要由人在實機上測。
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173). */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const BASE = (process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const browser = await chromium.launch({headless: true});
const failures = [];
async function run(label, fn) {
  try { await fn(); console.log('PASS', label); }
  catch (err) { failures.push(label); console.error('FAIL', label, err.stack); }
}
const text = (page, id) => page.locator('#' + id).textContent();
const waitFor = (page, id, pattern, timeout = 60000) => page.waitForFunction(([i, p]) => new RegExp(p).test(document.getElementById(i).textContent), [id, pattern], {timeout});
const COMPILER_FILES = ['bundle.js', 'llvm-resources.tar.gz', 'llvm.core.wasm.gz', 'llvm.core2.wasm.gz', 'llvm.core3.wasm.gz', 'llvm.core4.wasm.gz'];
const isCompilerFile = url => /vendor\/clang\//.test(url);
/* 頁面顯示「完成」時，最後一個 requestfinished 可能還沒送到，或它的 r.sizes() 還沒回來。
 * 等到六個檔案都記下、而且每個發出的編譯器請求都已記錄才往下；逾時就照常往下，讓後面的斷言指出缺了哪個檔案。 */
async function compilerSizesRecorded(sizes, compiler, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline && !(compiler.stored === compiler.asked && COMPILER_FILES.every(f => sizes.has(f)))) await new Promise(r => setTimeout(r, 50));
}

try {
  for (const host of ['package']) {
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}});
    const page = await ctx.newPage(), errors = [], external = [], navigations = [], sizes = new Map(), compiler = {asked: 0, stored: 0};
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (!r.url().startsWith(BASE + '/game/')) external.push(r.url()); if (isCompilerFile(r.url())) compiler.asked++; });
    page.on('requestfinished', async r => { if (isCompilerFile(r.url())) { sizes.set(r.url().split('/').pop(), (await r.sizes()).responseBodySize); compiler.stored++; } });
    page.on('framenavigated', f => { if (f === page.mainFrame()) navigations.push(f.url()); });
    const url = BASE + '/game/phase0.html';

    await run(host + ': page loads without the compiler', async () => {
      await page.goto(url);
      assert.equal(await page.locator('#runBtn').isDisabled(), true);
      assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(x => /vendor\/clang/.test(x.name))), false, 'no compiler request before consent');
      await page.locator('#engineBtn').click();
      await waitFor(page, 'engineOut', '^通過');
      assert.match(await text(page, 'engineOut'), /固定 Duty 50%：15\.81 V – 30\.50 V[\s\S]*Kp 0\.05、Ki 20：22\.34 V – 25\.37 V/);
    });

    await run(host + ': download, compile and run control_step', async () => {
      await page.locator('#loadBtn').click();
      await waitFor(page, 'loadOut', '^完成', 120000);
      // 傳輸的是 .gz：總量要和頁面上寫的「約 27 MB」相符，而且沒有抓未壓縮的檔案。
      await compilerSizesRecorded(sizes, compiler);
      assert.deepEqual([...sizes.keys()].sort(), COMPILER_FILES);
      const total = [...sizes.values()].reduce((a, b) => a + b, 0);
      assert.ok(total > 26.5e6 && total < 27.9e6, 'compiler transfer is about 27 MB: ' + total);
      assert.match(await text(page, 'loadOut'), /預期下載 27\.2 MB、解開後 104\.1 MB/);
      assert.match(await page.locator('#loadBtn').textContent(), /約 27 MB/);
      console.log('  compiler bytes on the wire:', total);
      await page.locator('#runBtn').click();
      await waitFor(page, 'runOut', '輸出範圍|失敗');
      const out = await text(page, 'runOut');
      // 32 位元浮點的 C 與 JavaScript 參考解只差在精度。
      assert.match(out, /輸出範圍（50–260 ms）：22\.3\d V – 25\.3\d V\n在 21\.6–26\.4 V 內/);
      assert.match(out, /模擬 26000 拍/);
    });

    await run(host + ': ten compiles in a row on one page', async () => {
      await page.locator('#repeatBtn').click();
      await waitFor(page, 'repeatOut', '^(通過|未通過|第 \\d+ 次失敗)', 120000);
      const out = await text(page, 'repeatOut');
      assert.match(out, /^通過/);
      const times = out.match(/：([\d, ]+) ms/)[1].split(', ').map(Number);
      assert.equal(times.length, 10); assert.ok(Math.max(...times) <= 3000);
      console.log('  recompile ms:', times.join(', '));
    });

    await run(host + ': an endless loop stops within 2 s and the code is kept', async () => {
      await page.locator('#code').fill(await page.locator('#code').inputValue() + '\n/* mine */\n');
      await page.locator('#loopBtn').click();
      await waitFor(page, 'loopOut', '^(通過|未通過|失敗)');
      const out = await text(page, 'loopOut');
      assert.match(out, /^通過\n顯示「中斷沒有結束」，在 (\d+) ms 停下/);
      const stoppedMs = Number(out.match(/在 (\d+) ms 停下/)[1]);
      assert.ok(stoppedMs >= 900 && stoppedMs <= 2000, 'stopped after ' + stoppedMs + ' ms');
      assert.match(out, /玩家程式保留：是\n之後仍可編譯：是/);
      assert.match(await page.locator('#code').inputValue(), /\/\* mine \*\/\n$/);
    });

    await run(host + ': compile errors carry line numbers; bad return values are contained', async () => {
      await page.locator('#code').fill('#include "psu.h"\nfloat control_step(float target_v, float measured_v)\n{\n    float error = target_v - measured_v\n    return error;\n}\n');
      await page.locator('#runBtn').click();
      await waitFor(page, 'runOut', '^編譯失敗');
      assert.match(await text(page, 'runOut'), /第 4 行第 \d+ 欄：expected ';'/);
      await page.locator('#code').fill('#include "psu.h"\nfloat control_step(float target_v, float measured_v)\n{\n    return (target_v - target_v) / (target_v - target_v);\n}\n');
      await page.locator('#runBtn').click();
      await waitFor(page, 'runOut', '輸出範圍|失敗');
      assert.match(await text(page, 'runOut'), /有 \d+ 拍回傳 NaN，已當成 0/);
      await page.locator('#code').fill('#include "psu.h"\nfloat control_step(float target_v, float measured_v)\n{\n    return 5.0f;\n}\n');
      await page.locator('#runBtn').click();
      await waitFor(page, 'runOut', '輸出範圍|失敗');
      assert.match(await text(page, 'runOut'), /超出 21\.6–26\.4 V[\s\S]*拍的 Duty 超出範圍，已限制/);
    });

    await run(host + ': report, layout and isolation', async () => {
      const report = await page.locator('#report').inputValue();
      assert.match(report, /1 引擎：通過/); assert.match(report, /2 下載：完成/);
      assert.match(report, /2 下載：完成，[\d.]+ 秒；預期下載 27\.2 MB、解開後 104\.1 MB；瀏覽器回報的傳輸 [\d.]+ MB；來自快取：(是|否)/);
      assert.match(report, /下載後第一次編譯：\d+ ms/);
      assert.match(report, /4 連續 10 次：[\d, ]+ ms；最慢 \d+ ms；全部不超過 3 秒；期間頁面未重新載入：是/);
      assert.match(report, /5 無窮迴圈：在 \d+ ms 停下；玩家程式保留：是；之後仍可編譯：是/);
      assert.match(report, /沒有偵測到中途重新載入/);
      await page.locator('#copyBtn').click();
      await waitFor(page, 'copyOut', '已複製|請長按', 5000);
      console.log(report.split('\n').slice(6).map(x => '  ' + x).join('\n'));
      for (const width of [320, 390]) {
        await page.setViewportSize({width, height: 700});
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, width + ' px horizontal overflow');
      }
      assert.match(await page.locator('h1 + .badge').textContent(), /測試中/);
      assert.equal((await page.request.get(BASE + '/vendor/clang-licenses/README.txt')).ok(), true);
      assert.equal(navigations.length, 1, 'the page never reloaded: ' + navigations);
      assert.deepEqual(external, [], 'nothing is requested outside /game/');
      assert.deepEqual(errors, [], 'no page errors');
      // 只用自己的儲存鍵，不碰課程與評量紀錄。
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['ee.game.phase0']);
    });

    await run(host + ': an interrupted step is reported after a reload', async () => {
      await page.evaluate(() => { const log = JSON.parse(localStorage.getItem('ee.game.phase0')); log.inProgress = '下載編譯器'; localStorage.setItem('ee.game.phase0', JSON.stringify(log)); });
      await page.reload();
      assert.match(await text(page, 'crash'), /上次在「下載編譯器」進行中/);
      assert.match(await page.locator('#report').inputValue(), /本頁載入次數：2；曾在這些步驟中被重新載入（可能當機）：下載編譯器/);
    });
    await ctx.close();
  }
} finally {
  await browser.close();
}
if (failures.length) { console.error('FAILED:', failures.join('; ')); process.exit(1); }
console.log('PASS game phase 0 smoke');

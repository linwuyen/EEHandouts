/* 《電流割草》原型（game/swarm/index.html）的桌面 Chromium 冒煙測試，對象是發布包：
 * 只載入自己資料夾的檔案、模擬觸控拖曳後開始、25 秒內出現三選一、選完繼續、
 * 失去焦點自動暫停、靜音鍵、320 與 390 px 不捲動。
 * 這只證明桌面 Chromium 模擬觸控可玩；手感、順暢度與好不好玩要由人在實機上判斷。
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

try {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
  const page = await ctx.newPage(), errors = [], outside = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!r.url().startsWith(BASE + '/game/swarm/')) outside.push(r.url()); });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
  const hidden = id => page.locator('#' + id).evaluate(el => el.hidden);

  await run('loads as a labelled, self-contained page', async () => {
    await page.goto(BASE + '/game/swarm/index.html');
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex');
    assert.match(await page.title(), /^原型｜/);
    assert.equal(await page.locator('#tag').textContent(), '原型');
    assert.equal(await hidden('start'), false, 'title is up before the first touch');
    assert.equal(await page.evaluate(() => typeof AudioContext === 'function'), true);
  });

  await run('touch-drag starts the run; first three-way upgrade arrives inside 25 s', async () => {
    await touch('touchStart', 195, 640);
    const t0 = Date.now();
    while (Date.now() - t0 < 25000 && await hidden('cards')) {   // 繞圈走，像拇指在畫圓
      const a = (Date.now() - t0) / 900; await touch('touchMove', 195 + Math.cos(a) * 44, 640 + Math.sin(a) * 44);
      await page.waitForTimeout(40);
    }
    assert.equal(await hidden('start'), true, 'title goes away on the first touch');
    assert.equal(await hidden('cards'), false, 'upgrade cards appeared after ' + (Date.now() - t0) + ' ms');
    await touch('touchEnd');
    const cards = page.locator('#cardList .card');
    assert.equal(await cards.count(), 3);
    for (const line of await page.locator('#cardList .card i').allTextContents()) assert.ok([...line].length <= 15 && line.length > 0, 'card line ≤ 15 chars: ' + line);
    assert.equal(new Set(await page.locator('#cardList .card b').allTextContents()).size, 3, 'three different cards');
  });

  await run('picking a card resumes play', async () => {
    await page.waitForTimeout(450);   // 誤觸保護
    await page.locator('#cardList .card').nth(1).tap();
    assert.equal(await hidden('cards'), true);
  });

  await run('losing focus pauses; a tap resumes', async () => {
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    assert.equal(await hidden('pause'), false);
    await page.locator('#pause').tap();
    assert.equal(await hidden('pause'), true);
  });

  await run('mute button toggles and is remembered', async () => {
    assert.equal(await page.locator('#mute').getAttribute('aria-pressed'), 'false');
    await page.locator('#mute').tap();
    assert.equal(await page.locator('#mute').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => localStorage.getItem('swarm-muted')), '1');
    await page.locator('#mute').tap();
  });

  await run('page never scrolls or overflows at 320 and 390 px', async () => {
    for (const width of [320, 390]) {
      await page.setViewportSize({width, height: 640});
      const m = await page.evaluate(() => ({sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, cw: document.getElementById('game').getBoundingClientRect().width}));
      assert.ok(m.sw <= m.w && m.sh <= m.h && Math.round(m.cw) === m.w, width + ' px: ' + JSON.stringify(m));
    }
  });

  await run('no errors and no requests outside game/swarm/', async () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
  });
  await ctx.close();
} finally { await browser.close(); }
if (failures.length) { console.error('FAILED:', failures.join('; ')); process.exit(1); }
console.log('PASS swarm smoke');

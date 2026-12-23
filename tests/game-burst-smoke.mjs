/* 《爆機夜班》原型（game/burst/）的 Chromium 回歸，用模擬觸控實際玩：
 * 打開就能玩、拖曳在下一幀反應、頁面不捲不縮放、聲音在第一次觸碰後才建立、靜音、
 * 放著不動會爆機且一秒內能重來、長按再放開會點亮一區、三局後解鎖自動控制並通過整局、
 * 升級滑桿亂調會爆、鍵盤與滑鼠可玩、減少動態效果與 320 px 可用、單檔打包可玩。
 * 這只證明桌面 Chromium 的行為；手機上順不順、好不好玩要人在實機上試。
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173). */
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {bundleBurst} from '../scripts/bundle-burst.mjs';

const BASE = (process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const URL = BASE + '/game/burst/index.html';
const browser = await chromium.launch({headless: true});
const failures = [];
async function run(label, fn) {
  try { await fn(); console.log('PASS', label); }
  catch (err) { failures.push(label); console.error('FAIL', label, err.stack); }
}

async function open({url = URL, query = '', save = null, width = 390, height = 844, touch = true, reducedMotion = 'no-preference'} = {}) {
  const ctx = await browser.newContext({viewport: {width, height}, hasTouch: touch, isMobile: touch, reducedMotion});
  const page = await ctx.newPage(), errors = [], requests = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => requests.push(r.url()));
  await page.addInitScript(saved => {
    window.audioContexts = 0;
    const AC = window.AudioContext;
    window.AudioContext = class extends AC { constructor(...a) { super(...a); window.audioContexts++; } };
    if (saved && !localStorage.getItem('ee.game.burst')) localStorage.setItem('ee.game.burst', saved);
  }, save && JSON.stringify(save));
  await page.goto(url + query);
  await page.waitForFunction(() => window.burstDebug && burstDebug.mode === 'title');
  const cdp = await ctx.newCDPSession(page);
  const finger = {
    down: (x, y) => cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]}),
    move: (x, y) => cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y}]}),
    up: () => cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []})
  };
  const tap = async (x = width / 2, y = height * 0.8) => { await finger.down(x, y); await finger.up(); };
  const mode = () => page.evaluate(() => burstDebug.mode);
  const until = (m, timeout = 20000) => page.waitForFunction(want => burstDebug.mode === want, m, {timeout});
  return {ctx, page, errors, requests, finger, tap, mode, until, width, height};
}
const noScroll = page => page.evaluate(() => ({x: document.documentElement.scrollWidth <= innerWidth, y: document.documentElement.scrollHeight <= innerHeight, top: scrollY, scale: visualViewport.scale}));

try {
  await run('opens ready to play, labelled as a prototype, silent until touched', async () => {
    const g = await open();
    assert.equal(await g.page.locator('meta[name=robots]').getAttribute('content'), 'noindex');
    assert.equal(await g.page.locator('.proto').textContent(), '原型');
    assert.match(await g.page.title(), /原型/);
    assert.equal(await g.page.locator('a').count(), 0, 'no links out of the prototype');
    assert.equal(await g.page.evaluate(() => audioContexts), 0, 'no audio before the first touch');
    assert.deepEqual(await noScroll(g.page), {x: true, y: true, top: 0, scale: 1});

    await g.finger.down(195, 700);
    await g.until('play', 500);
    assert.equal(await g.page.evaluate(() => audioContexts), 1, 'audio starts with the first touch');
    assert.equal(await g.page.locator('#title').isHidden(), true);
    const before = await g.page.evaluate(() => burstDebug.round.duty);
    for (let i = 1; i <= 6; i++) await g.finger.move(195, 700 - i * 10);
    await g.page.waitForFunction(d => burstDebug.round.duty > d + 0.05, before, {timeout: 500});
    const after = await g.page.evaluate(() => ({duty: burstDebug.round.duty, lag: burstDebug.inputLatencyMs}));
    assert.ok(Math.abs(after.duty - before - 60 / 675.2) < 0.005, 'dragging up 60 px raises the duty by 60/675: ' + (after.duty - before));
    assert.ok(after.lag < 34, 'the drag is drawn within the next frame: ' + after.lag + ' ms');
    for (let i = 1; i <= 12; i++) await g.finger.move(195, 640 + i * 12);
    assert.deepEqual(await noScroll(g.page), {x: true, y: true, top: 0, scale: 1}, 'dragging never scrolls or zooms the page');
    await g.finger.up();

    await g.page.locator('#mute').click();
    assert.equal(await g.page.locator('#mute').getAttribute('aria-pressed'), 'true');
    assert.equal(await g.page.evaluate(() => burstDebug.audioMuted), true);
    await g.page.reload(); await g.page.waitForFunction(() => window.burstDebug);
    assert.equal(await g.page.locator('#mute').getAttribute('aria-pressed'), 'true', 'mute is remembered');
    assert.deepEqual(await g.page.evaluate(() => Object.keys(localStorage)), ['ee.game.burst']);
    assert.deepEqual(g.requests.filter(u => !u.startsWith(BASE + '/game/burst/') && !u.startsWith(BASE + '/game/engine/')), [], 'nothing is requested outside the game');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  await run('doing nothing blows up; one tap restarts in under a second', async () => {
    const g = await open({query: '?warp=10'});
    await g.tap(); await g.until('play', 500);
    await g.until('blown');
    const blown = await g.page.evaluate(() => ({cause: burstDebug.round.blown, t: burstDebug.round.tSec, rounds: burstDebug.save.rounds, parts: burstDebug.particles}));
    assert.match(blown.cause, /overheat|flashover/); assert.ok(blown.t > 6 && blown.t < 15, 'idle fails at ' + blown.t + ' s');
    assert.equal(blown.rounds, 1); assert.ok(blown.parts > 100, 'the failure throws sparks and parts: ' + blown.parts);
    await g.page.locator('#tapHint').waitFor({state: 'visible', timeout: 1500});
    assert.equal(await g.page.locator('#kicker').textContent(), '爆機');
    const t0 = Date.now(); await g.tap(); await g.until('play', 1000);
    const restart = Date.now() - t0;
    assert.ok(restart < 1000, 'restart took ' + restart + ' ms');
    assert.ok(await g.page.evaluate(() => burstDebug.round.tSec) < 3, 'a fresh round');
    assert.equal(await g.page.locator('#panel').isHidden(), true);
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  await run('three rounds unlock the automatic control; it clears the same round; hold and release lights a district', async () => {
    const g = await open({query: '?warp=8', save: {rounds: 2, best: 100}});
    await g.tap(); await g.until('blown');
    await g.page.locator('#install').waitFor({state: 'visible', timeout: 1500});
    assert.equal(await g.page.locator('#again').isHidden(), true);
    await g.page.waitForTimeout(500); await g.tap(195, 420);
    assert.equal(await g.mode(), 'blown', 'the offer is not skipped by a stray tap');
    await g.page.locator('#install').click(); await g.until('play', 1000);
    assert.deepEqual(await g.page.evaluate(() => [burstDebug.save.unlocked, burstDebug.save.auto, !!burstDebug.round.auto]), [true, true, true]);
    // 自動控制在壓住；玩家只要長按再放開。
    await g.page.waitForFunction(() => burstDebug.round.ready, null, {timeout: 5000});
    await g.finger.down(195, 700);
    await g.page.waitForFunction(() => burstDebug.charging, null, {timeout: 500});
    const frozen = await g.page.evaluate(() => burstDebug.round.k);
    await g.page.waitForTimeout(450);
    assert.equal(await g.page.evaluate(() => burstDebug.round.k), frozen, 'time stands still while charging');
    await g.finger.up();
    await g.page.waitForFunction(() => burstDebug.round.districts === 1 && !burstDebug.charging, null, {timeout: 500});
    assert.ok(await g.page.evaluate(() => burstDebug.particles) > 60, 'the release is a burst');
    await g.until('tally', 15000);
    const end = await g.page.evaluate(() => ({blown: burstDebug.round.blown, heat: burstDebug.round.heat, t: burstDebug.round.tSec, tuned: burstDebug.save.tuned}));
    assert.deepEqual([end.blown, end.t, end.tuned], [null, 30, true]); assert.ok(end.heat < 0.3);
    await g.page.locator('#again').waitFor({state: 'visible', timeout: 2000});
    assert.match(await g.page.locator('#kicker').textContent(), /天亮了|全城通電/);
    assert.match(await g.page.locator('#score').textContent(), /^[\d,]+$/);

    // 升級：兩支滑桿，用真的引擎試跑；亂調會爆。
    await g.page.locator('#tuneBtn').click();
    assert.deepEqual([await g.page.locator('label[for=kp]').textContent(), await g.page.locator('label[for=ki]').textContent()], ['反應力', '耐心']);
    assert.doesNotMatch(await g.page.locator('body').innerText(), /Kp|Ki|PID|Duty|積分|比例/i, 'no jargon on screen');
    const set = (id, v) => g.page.locator('#' + id).evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', {bubbles: true})); }, v);
    await set('kp', 0); await set('ki', 90);
    assert.equal(await g.page.locator('#preview').getAttribute('data-blown'), 'true');
    await set('kp', 0.15); await set('ki', 30);
    assert.equal(await g.page.locator('#preview').getAttribute('data-blown'), 'false');
    assert.deepEqual(await g.page.evaluate(() => [burstDebug.save.kp, burstDebug.save.ki]), [0.15, 30]);
    await g.page.locator('#again').click(); await g.until('play', 1000);
    await g.until('tally', 15000);
    await g.page.locator('#modeBtn').click();
    assert.equal(await g.page.evaluate(() => burstDebug.save.auto), false, 'the player can go back to manual');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  await run('mouse and keyboard can play', async () => {
    const g = await open({touch: false, width: 1100, height: 760});
    await g.page.keyboard.press('Space'); await g.until('play', 500);
    const d0 = await g.page.evaluate(() => burstDebug.round.duty);
    await g.page.keyboard.down('ArrowUp'); await g.page.waitForTimeout(300); await g.page.keyboard.up('ArrowUp');
    const d1 = await g.page.evaluate(() => burstDebug.round.duty);
    assert.ok(d1 > d0 + 0.05 && d1 < d0 + 0.15, 'arrow up raises the duty: ' + (d1 - d0));
    await g.page.mouse.move(500, 400); await g.page.mouse.down(); await g.page.mouse.move(500, 460, {steps: 4}); await g.page.mouse.up();
    const d2 = await g.page.evaluate(() => burstDebug.round.duty);
    assert.ok(Math.abs(d1 - d2 - 60 / 608) < 0.005, 'dragging down with the mouse lowers it: ' + (d1 - d2));
    await g.page.keyboard.press('m');
    assert.equal(await g.page.locator('#mute').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  await run('small screen with reduced motion still plays, fails and restarts', async () => {
    const g = await open({query: '?warp=10', width: 320, height: 568, reducedMotion: 'reduce'});
    assert.deepEqual(await noScroll(g.page), {x: true, y: true, top: 0, scale: 1});
    await g.tap(160, 480); await g.until('play', 500); await g.until('blown');
    await g.page.locator('#tapHint').waitFor({state: 'visible', timeout: 1500});
    const box = await g.page.locator('#score').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, 'the score fits at 320 px');
    assert.ok(await g.page.evaluate(() => burstDebug.particles) < 130, 'reduced motion keeps the particle count low');
    await g.tap(160, 480); await g.until('play', 1000);
    assert.deepEqual(await noScroll(g.page), {x: true, y: true, top: 0, scale: 1});
    assert.deepEqual(g.errors, []);
    await g.ctx.close();
  });

  await run('the single-file build plays without loading anything else', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'eehandouts-burst-'));
    try {
      const file = join(dir, 'burst.html'); writeFileSync(file, bundleBurst().html);
      const g = await open({url: 'file://' + file});
      await g.tap(); await g.until('play', 500);
      await g.page.waitForFunction(() => burstDebug.round.tSec > 0.5);
      assert.deepEqual(g.requests, ['file://' + file]);
      assert.deepEqual(g.errors, []);
      await g.ctx.close();
    } finally { rmSync(dir, {recursive: true, force: true}); }
  });
} finally { await browser.close(); }

if (failures.length) { console.error('\n' + failures.length + ' failed: ' + failures.join('; ')); process.exit(1); }
console.log('PASS game burst smoke');

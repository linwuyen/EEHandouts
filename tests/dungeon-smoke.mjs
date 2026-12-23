/* 《過衝巨像》原型的 Chromium 冒煙測試。對象有兩個：
 * 1. 發布包裡的 game/dungeon/index.html（PLAYWRIGHT_BASE_URL，預設 http://127.0.0.1:4173）；
 * 2. scripts/build-dungeon.mjs 併出來、實際拿去當私人 Artifact 的單一 HTML —— 沒有錯誤、畫面不是黑的、
 *    觸控後有在動、放進 sandbox iframe（localStorage 會丟例外）與「一開始 0×0 之後才給尺寸」也能跑，
 *    並用模擬觸控從進場打到首領開戰。
 * 讀狀態的鉤子只加在這支測試自己併出來的副本上，發布的檔案沒有。
 * 這只證明桌面 Chromium 模擬觸控可玩；手感、順暢度與好不好玩要由人在實機上判斷。 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {bundle} from '../scripts/build-dungeon.mjs';

const BASE = (process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const failures = [];
async function run(label, fn) {
  try { await fn(); console.log('PASS', label); }
  catch (err) { failures.push(label); console.error('FAIL', label, err.stack); }
}
const single = bundle();
const hooked = bundle({extra: ['scripts/dungeon-bots.mjs'],
  patchMain: s => { s = "import {makePlayer} from '../../scripts/dungeon-bots.mjs';\n" + s; const a = 'R.reset(); acc = 0; freeze = 0;'; assert.ok(s.includes(a)); return s.replace(a, a + ' window.__S = S;') + "\nconst __pl = makePlayer('reader', {seed: 11});\nwindow.__drive = () => { const i = __pl(S); return {x: i.x, y: i.y, cast: i.cast || {}, stage: S.stage, t: S.t, hp: S.p.hp, dead: !$('dead').hidden}; };\n"; }});
const frame = attrs => '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#333}iframe{border:0;display:block}</style><iframe id="f" sandbox="allow-scripts" ' + attrs + ' src="/single.html"></iframe>';
const pages = {'/single.html': single, '/hooked.html': hooked, '/frame.html': frame('style="width:390px;height:700px"'), '/frame0.html': frame('style="width:0;height:0"')};
const srv = createServer((q, r) => { const body = pages[q.url.split('?')[0]]; r.writeHead(body ? 200 : 404, {'content-type': 'text/html; charset=utf-8'}); r.end(body || ''); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const LOCAL = 'http://127.0.0.1:' + srv.address().port;
// 畫面上夠亮的像素比例（取樣），黑屏時是 0
const lit = f => f.evaluate(() => { const c = document.getElementById('game'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, m = 0, h = 0; for (let i = 0; i < d.length; i += 4 * 97) { m++; h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; if (d[i] + d[i + 1] + d[i + 2] > 90) n++; } return {frac: n / m, hash: h, w: c.width, h: c.height}; });
const healthy = async (f, label) => {
  assert.equal(await f.evaluate(() => document.documentElement.dataset.booted), '1', label + '：程式有跑起來');
  assert.equal(await f.evaluate(() => document.getElementById('fatal').hidden), true, label + '：沒有顯示啟動錯誤');
  const a = await lit(f); assert.ok(a.w > 100 && a.h > 100 && a.frac > 0.12, label + '：畫面不是黑的 ' + JSON.stringify(a));
  return a;
};

const browser = await chromium.launch({headless: true});
try {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
  const page = await ctx.newPage(), errors = [], requests = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => requests.push(r.url()));
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts = []) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts});
  const hidden = id => page.locator('#' + id).evaluate(el => el.hidden);

  await run('發布包的頁面：有標示、不被索引、只載入自己資料夾的檔案', async () => {
    await page.goto(BASE + '/game/dungeon/index.html'); await page.waitForTimeout(500);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex');
    assert.match(await page.title(), /^原型｜/); assert.equal(await page.locator('#tag').textContent(), '原型');
    await healthy(page, '發布包');
    assert.deepEqual(requests.filter(u => !u.startsWith(BASE + '/game/dungeon/')), []);
  });

  await run('單一 HTML：打開就看得到場景，沒有錯誤，沒有對外連線', async () => {
    requests.length = 0;
    await page.goto(LOCAL + '/single.html'); await page.waitForTimeout(600);
    await healthy(page, '單一 HTML');
    assert.equal(await hidden('start'), false, '第一次觸碰前有「按住拖曳」提示');
    assert.equal(await page.locator('#skControl').evaluate(b => b.classList.contains('lock')), true, '控制一開始還沒學會');
    assert.deepEqual(requests.filter(u => u !== LOCAL + '/single.html'), [], '單一 HTML 不載入任何其他檔案');
  });

  await run('單一 HTML：觸控後開始，畫面在動，技能鍵有反應', async () => {
    const before = await lit(page);
    await touch('touchStart', [{x: 110, y: 640, id: 0}]); await touch('touchMove', [{x: 110, y: 600, id: 0}]);
    await page.waitForTimeout(700);
    assert.equal(await hidden('start'), true, '提示在第一次觸碰後消失');
    assert.notEqual((await lit(page)).hash, before.hash, '畫面有變化');
    await touch('touchEnd'); await page.locator('#skShield').tap(); await page.waitForTimeout(120);
    assert.equal(await page.locator('#skShield').evaluate(b => b.classList.contains('off')), true, '保護施放後進入冷卻');
    assert.ok(Number(await page.locator('#skShield').evaluate(b => b.style.getPropertyValue('--cd'))) > 0.5);
  });

  await run('失去焦點自動暫停；靜音鍵可切換', async () => {
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    assert.equal(await hidden('pause'), false);
    await page.locator('#pause').tap(); assert.equal(await hidden('pause'), true);
    assert.equal(await page.locator('#mute').getAttribute('aria-pressed'), 'false');
    await page.locator('#mute').tap(); assert.equal(await page.locator('#mute').getAttribute('aria-pressed'), 'true');
    await page.locator('#mute').tap();
  });

  await run('320 與 390 px 都不捲動、不溢出', async () => {
    for (const width of [320, 390]) {
      await page.setViewportSize({width, height: 640}); await page.waitForTimeout(150);
      const m = await page.evaluate(() => ({sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, cw: document.getElementById('game').getBoundingClientRect().width, b: [...document.querySelectorAll('.sk')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width >= 44; })}));
      assert.ok(m.sw <= m.w && m.sh <= m.h && Math.round(m.cw) === m.w && m.b, width + ' px: ' + JSON.stringify(m));
    }
    await page.setViewportSize({width: 390, height: 844});
  });

  await run('sandbox iframe（沒有 localStorage）也能跑', async () => {
    await page.goto(LOCAL + '/frame.html'); await page.waitForTimeout(800);
    const f = page.frames().find(x => x.url().endsWith('/single.html'));
    assert.equal(await f.evaluate(() => { try { localStorage.getItem('x'); return 'ok'; } catch { return 'throws'; } }), 'throws', '這個外框裡 localStorage 真的會丟例外');
    await healthy(f, 'sandbox iframe');
  });

  await run('一開始 0×0、之後才給尺寸也能跑', async () => {
    await page.goto(LOCAL + '/frame0.html'); await page.waitForTimeout(700);
    const f = page.frames().find(x => x.url().endsWith('/single.html'));
    assert.equal(await f.evaluate(() => document.documentElement.dataset.booted), '1');
    await page.evaluate(() => { const el = document.getElementById('f'); el.style.width = '390px'; el.style.height = '700px'; });
    await page.waitForTimeout(700);
    const a = await healthy(f, '0×0 之後'); assert.ok(a.w >= 390, JSON.stringify(a));
  });

  await run('啟動失敗時畫面上有看得懂的錯誤文字', async () => {
    pages['/broken.html'] = single.replace('<script type="module">', '<script type="module">const __dup = 1; const __dup = 2;\n');
    const p2 = await ctx.newPage(); await p2.goto(LOCAL + '/broken.html'); await p2.waitForTimeout(400);
    assert.equal(await p2.locator('#fatal').evaluate(el => el.hidden), false);
    assert.match(await p2.locator('#fatal').textContent(), /沒有啟動成功[\s\S]*__dup/);
    await p2.close();
  });

  await run('沒有任何 console error 或 pageerror', async () => { assert.deepEqual(errors, []); });

  await run('單一 HTML（加讀狀態鉤子的測試副本）：模擬觸控從進場打到首領開戰', async () => {
    errors.length = 0;
    await page.goto(LOCAL + '/hooked.html'); await page.waitForTimeout(400);
    const btn = {}; for (const k of ['Power', 'Control', 'Shield']) { const b = await page.locator('#sk' + k).boundingBox(); btn[k.toLowerCase()] = {x: b.x + b.width / 2, y: b.y + b.height / 2}; }
    const J = {x: 110, y: 620, id: 0}; await touch('touchStart', [J]);
    const t0 = Date.now(), stages = new Set(); let o, tPrev = 0, advanced = false;
    while (Date.now() - t0 < 240000) {
      o = await page.evaluate(() => window.__drive()); stages.add(o.stage);
      if (o.t > tPrev + 0.5 && tPrev > 0) advanced = true; tPrev = tPrev || o.t;
      if (o.stage === 'boss') break;
      if (o.dead) { await touch('touchEnd'); await page.waitForTimeout(500); await page.locator('#retry').tap(); await page.waitForTimeout(150); await touch('touchStart', [J]); continue; }
      const taps = Object.keys(o.cast).filter(k => o.cast[k]);
      if (taps.length) { await touch('touchEnd'); await touch('touchStart', [J, ...taps.map((k, i) => ({x: btn[k].x, y: btn[k].y, id: 1 + i}))]); await touch('touchEnd'); await touch('touchStart', [J]); }
      await touch('touchMove', [{x: J.x + o.x * 44, y: J.y + o.y * 44, id: 0}]);
      await page.waitForTimeout(25);
    }
    await touch('touchEnd');
    assert.ok(advanced, '遊戲時間有前進');
    assert.equal(o.stage, 'boss', '走到首領開戰（經過 ' + [...stages].join(' → ') + '）');
    for (const st of ['w1', 'walk', 'w2', 'bossIntro']) assert.ok(stages.has(st), '經過 ' + st);
    await healthy(page, '首領戰'); assert.deepEqual(errors, []);
  });

  await run('測試副本：垮掉 → 掉寶三選一 → 強化版 → 結算，每個畫面都畫得出來', async () => {
    // 只在測試副本上把首領血量改成 1，快轉到後面的畫面；每件裝備各走一次強化版開場
    const kill = () => page.evaluate(() => { window.__S.boss.hp = 1; });
    const stage = () => page.evaluate(() => window.__S.stage);
    const until = async (want, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await stage(); if (s === want) return; if (s === 'dead') { await page.waitForTimeout(600); await page.locator('#retry').tap(); } if (s === 'boss' || s === 'boss2') await kill(); await page.waitForTimeout(100); } throw new Error('沒有到 ' + want + '，停在 ' + await stage()); };
    await kill(); await until('loot', 15000);
    await page.waitForTimeout(700);
    assert.equal(await hidden('loot'), false);
    const lines = await page.locator('#lootList .card em').allTextContents();
    assert.equal(lines.length, 3); for (const l of lines) assert.ok([...l].length <= 20 && l.length > 0, '裝備說明 ≤ 20 字：' + l);
    await healthy(page, '掉寶'); await page.waitForTimeout(800);
    await page.locator('#lootList .card').nth(1).tap();
    assert.equal(await hidden('loot'), true);
    for (const gear of ['coil', 'cap', 'boots']) {   // 強化版開場與每件裝備的外觀
      await page.evaluate(g => { window.__S.p.gear = g; }, gear); await page.waitForTimeout(900);
      await healthy(page, '強化版 ' + gear);
    }
    await until('boss2', 8000); await page.waitForTimeout(3500);   // 光束暖機結束
    await healthy(page, '強化版開打'); await kill(); await until('end', 15000);
    await page.waitForTimeout(2200);
    assert.equal(await hidden('end'), false, '結算畫面出現');
    assert.match(await page.locator('#endRows').innerText(), /第一次打倒[\s\S]*穩住波形/);
    await healthy(page, '結算'); assert.deepEqual(errors, []);
    await page.locator('#again').tap(); await page.waitForTimeout(400);
    assert.equal(await stage(), 'w1', '再玩一次回到進場'); assert.equal(await page.locator('#skControl').evaluate(b => b.classList.contains('lock')), true);
  });
  await ctx.close();
} finally { await browser.close(); srv.close(); }
if (failures.length) { console.error('FAILED:', failures.join('; ')); process.exit(1); }
console.log('PASS dungeon smoke');

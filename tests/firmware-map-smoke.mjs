/* Browser regression for the 電源韌體全圖 page (power-firmware-map.html):
 * every architecture x scenario x step renders without errors or empty text,
 * the play, time, feedback and practice sections respond, theme is shared with the other volumes,
 * the page is reachable from every volume, and narrow screens have no horizontal overflow.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173). */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const PAGE = BASE + '/power-firmware-map.html';
await fs.mkdir('tests/screenshots', {recursive: true});
const browser = await chromium.launch({headless: true});
const failures = [];
async function run(label, fn) {
  try { await fn(); console.log('PASS', label); }
  catch (err) { failures.push(label); console.error('FAIL', label, err.stack); }
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
let steps = 0;

async function walk(page) {
  const archs = page.locator('#archSeg button'), scens = page.locator('#scenGrid button');
  assert.equal(await archs.count(), 3);
  assert.equal(await scens.count(), 7);
  for (let a = 0; a < 3; a++) {
    await archs.nth(a).click();
    for (let s = 0; s < 7; s++) {
      await scens.nth(s).click();
      assert.equal(await scens.nth(s).getAttribute('aria-pressed'), 'true');
      const n = await page.evaluate(() => getSteps(state.arch, state.scen).length);
      assert.ok(n >= 2, 'each scenario has steps');
      for (let k = 0; k < n; k++) {
        const text = await page.locator('#stepCard').innerText();
        const where = `arch ${a} scenario ${s} step ${k}`;
        assert.ok(text.trim().length > 20, where + ' has an explanation');
        assert.ok(!/undefined|NaN|null/.test(await page.locator('#machine').innerText()), where + ' text');
        assert.equal(await page.evaluate(() => state.step), k, where);
        assert.equal(await fits(page), true, where + ' horizontal overflow');
        steps++;
        if (k < n - 1) await page.locator('#btnNext').click();
      }
    }
  }
}

try {
  const ctx = await browser.newContext({viewport: {width: 1280, height: 900}, reducedMotion: 'reduce'});
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error' && !/favicon/.test(msg.text())) errors.push(msg.text()); });
  await run('desktop: every architecture, scenario and step', async () => { await page.goto(PAGE); await walk(page); });
  await run('time lens, budget, feedback and practice respond', async () => {
    const changes = async (input, value, output) => {
      const before = await page.locator(output).innerText();
      await page.locator(input).fill(value);
      assert.notEqual(await page.locator(output).innerText(), before, input + ' updates ' + output);
    };
    await changes('#winRange', '900', '#winVal');
    await changes('#fastRange', '12', '#budgetRead');
    await changes('#fbLoad', '18', '#fbRead');
    await page.locator('#jobList button').last().click();
    assert.ok((await page.locator('#jobCard').innerText()).length > 20);
    await page.locator('#tray button').first().click();
    await page.locator('#bins button').first().click();
    assert.ok((await page.locator('#exFb').innerText()).trim());
  });
  await run('theme is shared with the other volumes', async () => {
    await page.locator('#themeBtn').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('ee.theme')), 'dark');
    await page.goto(BASE + '/index.html#home');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.goto(PAGE);
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.screenshot({path: 'tests/screenshots/firmware-map-dark.png'});
    await page.locator('#themeBtn').click();
    await page.screenshot({path: 'tests/screenshots/firmware-map-light.png'});
  });
  await run('reachable from the side menu of every volume', async () => {
    for (const f of ['index.html', 'middle.html', 'digital.html']) {
      await page.goto(BASE + '/' + f + '#home');
      await page.locator('#main-content h1').first().waitFor();
      assert.equal(await page.locator('.volume-panel[href="./power-firmware-map.html"]').count(), 1, f + ' home panel');
      await page.locator('#side-nav a[href="./power-firmware-map.html"]').click();
      await page.waitForURL(/power-firmware-map\.html$/);
    }
    await page.goto(BASE + '/advanced.html');
    assert.equal(await page.locator('.advanced-volume-nav a[href="./power-firmware-map.html"]').count(), 1);
    await page.goto(PAGE);
    for (const f of ['index', 'middle', 'advanced', 'digital']) assert.equal(await page.locator(`.volnav a[href="./${f}.html"]`).count(), 1);
  });
  assert.deepEqual(errors, [], 'no JavaScript errors');
  await ctx.close();
  for (const width of [390, 320]) {
    const phone = await browser.newContext({viewport: {width, height: 844}, reducedMotion: 'reduce'});
    const mobile = await phone.newPage();
    await run(width + ' px: page and entry pages fit', async () => {
      await mobile.goto(PAGE);
      if (width === 390) await walk(mobile); else assert.equal(await fits(mobile), true);
      await mobile.screenshot({path: `tests/screenshots/firmware-map-${width}.png`, fullPage: true});
      await mobile.goto(BASE + '/advanced.html');
      assert.equal(await fits(mobile), true, 'advanced page navigation');
    });
    await phone.close();
  }
} finally {
  await browser.close();
}
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('FIRMWARE MAP BROWSER PASS:', steps, 'steps checked');

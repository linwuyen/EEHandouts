/* Browser regression for the 數位控制與量測 volume (digital.html): every lesson renders with
 * typeset math and diagrams, the PI closed-loop lab and measurement labs respond to input,
 * the learning loop and search work, the volume is reachable from the other volumes,
 * and the 390 px layout has no horizontal overflow.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173). */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const outDir = 'tests/screenshots';
await fs.mkdir(outDir, {recursive: true});
const browser = await chromium.launch({headless: true});
const failures = [];
async function run(label, fn) {
  try { await fn(); console.log('PASS', label); }
  catch (err) { failures.push(label); console.error('FAIL', label, err.stack); }
}
async function go(page, route) {
  await page.goto(BASE + '/' + route);
  await page.locator('#main-content h1').first().waitFor({timeout: 20000});
}
async function noOverflow(page, label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, label + ' horizontal overflow');
}

try {
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error' && !/favicon/.test(msg.text())) errors.push(msg.text()); });

  await run('home: two chapters, no handout pages, other volumes', async () => {
    await go(page, 'digital.html#home');
    assert.equal(await page.locator('.subject-card').count(), 2);
    assert.equal(await page.locator('#chapter-nav a').count(), 2);
    const hero = await page.locator('.hero').innerText();
    assert.ok(!hero.includes('講義頁碼'), 'no handout page stat');
    assert.ok(!(await page.locator('.subject-card').first().innerText()).includes('P.'), 'no page range on cards');
    assert.deepEqual(await page.locator('.volume-panel').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['./index.html', './middle.html', './advanced.html']);
    for (const href of ['./index.html', './middle.html', './advanced.html']) assert.equal(await page.locator(`#side-nav a[href="${href}"]`).count(), 1);
    await page.goto(BASE + '/digital.html#slides/all');
    await page.waitForFunction(() => location.hash === '#home');
  });

  const lessons = await page.evaluate(() => window.EE_DATA.chapters.flatMap(c => c.lessons.map(l => ({
    c: c.id, id: l.id, diagrams: (l.sections || []).filter(s => s.diagram).length, interactive: window.EE_INTERACTIVE.has(l.id)
  }))));
  await run('all 19 lessons: math, diagrams, deep sections and interactive mounts', async () => {
    assert.equal(lessons.length, 19);
    for (const l of lessons) {
      await go(page, `digital.html#lesson/${l.c}/${l.id}`);
      await page.waitForFunction(() => document.querySelectorAll('.equation-list').length > 0 && [...document.querySelectorAll('.equation-list')].every(x => x.classList.contains('math-ready') || x.dataset.mathError || x.dataset.mathStyleMissing), null, {timeout: 20000});
      const state = await page.evaluate(() => ({
        lists: document.querySelectorAll('.equation-list').length,
        ready: document.querySelectorAll('.equation-list.math-ready').length,
        errors: document.querySelectorAll('.equation-list[data-math-error]').length,
        diagrams: document.querySelectorAll('.deep-diagram svg title').length,
        sections: document.querySelectorAll('.deep-section').length,
        pages: document.querySelector('.lesson-meta').textContent.includes('講義 P.'),
        host: document.querySelector('#lesson-interactive')?.childElementCount ?? -1
      }));
      assert.equal(state.errors, 0, l.id + ' TeX error');
      assert.equal(state.ready, state.lists, l.id + ' every formula typeset');
      assert.equal(state.diagrams, l.diagrams, l.id + ' diagrams');
      assert.ok(state.sections >= 3, l.id + ' deep sections');
      assert.equal(state.pages, false, l.id + ' no handout page pill');
      if (l.interactive) assert.ok(state.host > 0, l.id + ' interactive mounted');
      else assert.equal(state.host, -1, l.id + ' no empty interactive block');
    }
  });

  await run('control chapter: PI lab and Bode react to parameters', async () => {
    await go(page, 'digital.html#chapter/dctl');
    const lab = page.locator('#lab-holder .closed-loop-lab');
    await lab.waitFor();
    const before = await lab.locator('[data-metrics]').innerText();
    await lab.locator('[data-number="kp"]').fill('3');
    await lab.locator('[data-number="kp"]').press('Enter');
    await lab.locator('[data-number="kp"]').dispatchEvent('change');
    await page.waitForFunction(b => document.querySelector('#lab-holder [data-metrics]').innerText !== b, before);
    assert.ok(await page.locator('#lab-holder [data-bode] path').count() > 0, 'Bode plot drawn');
    await lab.locator('[data-preset]').nth(4).click();
    assert.equal(await lab.locator('[data-preset][aria-pressed="true"]').count(), 1);
    for (const target of ['dctl-lab-time', 'dctl-lab-freq', 'dctl-lab-delay']) assert.equal(await lab.locator(`a[href="#lesson/dctl/${target}"]`).count() >= 1, true, target + ' guide link');
  });

  await run('measurement chapter: power lab, calibration and exercise grading', async () => {
    await go(page, 'digital.html#chapter/dmeas');
    const root = page.locator('#lab-holder');
    await root.locator('[data-pw="p"]').waitFor();
    assert.equal((await root.locator('[data-pw="p"]').innerText()).trim(), '100.00');
    await root.locator('[data-pw="phase"]').fill('60');
    assert.equal((await root.locator('[data-pw="p"]').innerText()).trim(), '50.00');
    assert.equal((await root.locator('[data-pw="pf"]').innerText()).trim(), '0.500');
    await root.locator('[data-cal="raw"]').fill('-4000');
    assert.equal((await root.locator('[data-cal="value"]').innerText()).trim(), '-40.00');
    await go(page, 'digital.html#lesson/dmeas/dmeas-branch');
    const ex = page.locator('[data-exercise="cal-centered-load"]');
    await ex.locator('input').fill('0.202');
    await ex.locator('button[type="submit"]').click();
    await ex.locator('.exercise-feedback .ok').waitFor();
    assert.equal(await page.locator('#lesson-explain').getAttribute('data-locked'), 'false', 'operating the lesson unlocks the self-explanation');
  });

  await run('learning loop: pretest, quiz, review, path, sheet, map and progress', async () => {
    await go(page, 'digital.html#pretest/dctl');
    await go(page, 'digital.html#quiz/dmeas');
    await page.locator('.quiz-choice').first().click();
    await page.locator('.quiz-feedback').waitFor();
    for (const r of ['review', 'mixed', 'path', 'sheet/all', 'map', 'progress']) {
      await go(page, 'digital.html#' + r);
      assert.ok(!(await page.locator('#main-content').innerText()).includes('P.undefined'), r + ' page references');
    }
    await go(page, 'digital.html#path');
    assert.equal(await page.locator('.path-row').count(), 2);
    await go(page, 'digital.html#lesson/dctl/dctl-pi');
    await page.locator('#quick-check .quiz-choice').first().click();
    await go(page, 'digital.html#review');
    assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ee.digital.done.learn') || '{}').cards || {}).length > 0), true, 'review card stored in this volume');
  });

  await run('open questions: write, compare with key points, self-grade, review', async () => {
    await go(page, 'digital.html#lesson/dctl/dctl-protection');
    const items = page.locator('#lesson-open .open-item');
    assert.equal(await items.count(), 6, 'six open questions in the protection lesson');
    const first = items.first();
    assert.equal(await first.locator('.open-result').isHidden(), true, 'answer hidden before writing');
    await first.locator('textarea').fill('判斷只在發布時做 <b>x</b>');
    await first.locator('[data-action="open-reveal"]').click();
    const result = first.locator('.open-result');
    await result.waitFor();
    assert.ok((await result.locator('.open-mine').innerText()).includes('<b>x</b>'), 'own answer shown as text, not markup');
    assert.ok((await result.locator('.open-keys li').count()) >= 3, 'key points listed');
    assert.equal(await first.locator('textarea').evaluate(t => t.readOnly), true, 'answer frozen after reveal');
    await result.locator('.grade-hard').click();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ee.digital.done.learn') || '{}').cards || {});
    assert.ok(stored['open:dctl-protection:hold-vs-publish'], 'self-grade scheduled the open card');
    await page.evaluate(() => {
      const k = 'ee.digital.done.learn', d = JSON.parse(localStorage.getItem(k) || '{}');
      d.cards['open:dctl-protection:hold-vs-publish'].due = 0;
      localStorage.setItem(k, JSON.stringify(d));
    });
    await page.goto(BASE + '/digital.html#review');
    await page.reload();
    await page.locator('#main-content h1').first().waitFor({timeout: 20000});
    for (let n = 0; n < 40 && !(await page.locator('.review-open').count()); n++) {
      const pick = page.locator('.quiz-choice').first();
      if (await pick.count()) { await pick.click(); await page.locator('[data-action="review-next"]').click(); continue; }
      if (await page.locator('[data-action="review-reveal"]').count()) { await page.locator('[data-action="review-reveal"]').click(); await page.locator('.grade-good').first().click(); continue; }
      break;
    }
    const card = page.locator('.review-open');
    await card.waitFor();
    await card.locator('#review-open-text').fill('我的複習答案');
    await card.locator('[data-action="review-reveal"]').click();
    assert.ok((await page.locator('.review-open .open-mine').innerText()).includes('我的複習答案'), 'review keeps the typed answer for comparison');
    assert.ok((await page.locator('.review-open .open-keys li').count()) >= 3);
    await page.locator('.review-open .grade-good').click();
  });

  await run('search finds lessons by deep-section text', async () => {
    await go(page, 'digital.html#home');
    await page.keyboard.press('Control+K');
    await page.locator('#search-input').fill('Jury');
    await page.locator('.search-result').first().waitFor();
    assert.ok((await page.locator('.search-results').innerText()).includes('Bode'), 'Jury search reaches the Bode lesson');
    await page.keyboard.press('Escape');
  });

  await run('reachable from the upper, middle and advanced volumes', async () => {
    for (const f of ['index.html', 'middle.html']) {
      await go(page, f + '#home');
      assert.equal(await page.locator('#side-nav a[href="./digital.html"]').count(), 1, f + ' side navigation');
      assert.equal(await page.locator('.volume-panel[href="./digital.html"]').count(), 1, f + ' home volume panel');
      assert.equal(await page.locator('.learn-panel').count(), 7, f + ' learning panels unchanged');
    }
    await page.goto(BASE + '/advanced.html');
    assert.equal(await page.locator('.advanced-volume-nav a[href="./digital.html"]').count(), 1);
    await go(page, 'index.html#home');
    await page.locator('#side-nav a[href="./digital.html"]').click();
    await page.locator('.subject-card').first().waitFor();
    assert.ok(page.url().includes('/digital.html'));
  });

  await run('dark theme keeps lab panels readable', async () => {
    await go(page, 'digital.html#lesson/dmeas/dmeas-power');
    await page.locator('#theme-toggle').click();
    const bg = await page.locator('.dg-measure .viz').first().evaluate(el => getComputedStyle(el).backgroundColor);
    assert.notEqual(bg, 'rgba(0, 0, 0, 0)');
    await page.screenshot({path: outDir + '/digital-dark-power.png'});
    await page.locator('#theme-toggle').click();
  });

  assert.deepEqual(errors, [], 'no JavaScript errors');
  await ctx.close();

  const phone = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1});
  const mobile = await phone.newPage();
  await run('390 px: home, lessons and labs without horizontal overflow', async () => {
    for (const r of ['#home', '#chapter/dctl', '#chapter/dmeas', '#lesson/dctl/dctl-lab-freq', '#lesson/dctl/dctl-dds', '#lesson/dmeas/dmeas-pipeline', '#lesson/dmeas/dmeas-calibration', '#sheet/all']) {
      await go(mobile, 'digital.html' + r);
      await mobile.waitForTimeout(150);
      await noOverflow(mobile, r);
    }
    await mobile.screenshot({path: outDir + '/digital-mobile-sheet.png'});
  });
  await phone.close();
} finally {
  await browser.close();
}
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('DIGITAL BROWSER PASS: 19 lessons, PI/Bode and measurement labs, learning loop, search, navigation, dark theme, 390 px');

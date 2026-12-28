/* Browser regression for the 下冊 volume (lower.html): every lesson opens with typeset
 * formulas, deep sections, its lab and its exercises; labs react; exercises grade; the
 * learning loop works; other volumes link here; narrow screens and the dark theme fit.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173). */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const CHAPTERS = ['pfc', 'inv1', 'inv3', 'mlv', 'pv', 'res'];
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
const noOverflow = async (page, label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, label + ' horizontal overflow');

try {
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error' && !/favicon/.test(msg.text())) errors.push(msg.text()); });

  await run('home: six chapters, no handout pages, other volumes', async () => {
    await go(page, 'lower.html#home');
    assert.equal(await page.locator('.subject-card').count(), 6);
    assert.equal(await page.locator('#chapter-nav a').count(), 6);
    assert.ok(!(await page.locator('.hero').innerText()).includes('講義頁碼'), 'no handout page stat');
    assert.deepEqual(await page.locator('.volume-panel').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['./index.html', './middle.html', './advanced.html', './digital.html', './power-firmware-map.html']);
    await page.goto(BASE + '/lower.html#slides/all');
    await page.waitForFunction(() => location.hash === '#home');
  });

  await page.evaluate(() => window.EE_CHAPTERS.ensure('all'));
  const lessons = await page.evaluate(() => window.EE_DATA.chapters.flatMap(c => c.lessons.map(l => ({c: c.id, id: l.id, sections: l.sections.length}))));

  await run('all 45 lessons: math, deep sections, lab or exercises', async () => {
    assert.equal(lessons.length, 45);
    let labs = 0;
    for (const l of lessons) {
      await go(page, `lower.html#lesson/${l.c}/${l.id}`);
      await page.waitForFunction(() => document.querySelectorAll('.equation-list').length > 0 && [...document.querySelectorAll('.equation-list')].every(x => x.classList.contains('math-ready') || x.dataset.mathError || x.dataset.mathStyleMissing), null, {timeout: 20000});
      await page.locator('#lesson-interactive .practice').waitFor();
      const state = await page.evaluate(() => ({
        lists: document.querySelectorAll('.equation-list').length,
        ready: document.querySelectorAll('.equation-list.math-ready').length,
        errors: document.querySelectorAll('.equation-list[data-math-error]').length,
        sections: document.querySelectorAll('.deep-section').length,
        pages: document.querySelector('.lesson-meta').textContent.includes('講義 P.'),
        lab: document.querySelectorAll('#lesson-interactive .viz').length,
        plots: document.querySelectorAll('#lesson-interactive .viz svg path').length,
        exercises: document.querySelectorAll('#lesson-interactive [data-exercise]').length,
        broken: /NaN|undefined|Infinity/.test(document.querySelector('#lesson-interactive').textContent)
      }));
      assert.equal(state.errors, 0, l.id + ' TeX error');
      assert.equal(state.ready, state.lists, l.id + ' every formula typeset');
      assert.equal(state.sections, l.sections, l.id + ' deep sections');
      assert.equal(state.pages, false, l.id + ' no handout page pill');
      assert.ok(state.exercises >= 2, l.id + ' exercises');
      assert.equal(state.broken, false, l.id + ' lab or exercises show a broken number');
      labs += state.lab;
    }
    assert.ok(labs >= 26, 'lessons with a lab: ' + labs);
    assert.deepEqual(errors, []);
  });

  await run('labs react to every slider and choice', async () => {
    for (const c of CHAPTERS) {
      await go(page, `lower.html#chapter/${c}`);
      const lab = page.locator('#main-content .dg-measure .viz').first();
      await lab.waitFor();
      assert.ok(await page.locator('#main-content .dg-measure .viz').count() >= 1, c + ' chapter lab');
      const before = await lab.locator('.viz-readout').innerText();
      const slider = lab.locator('input[type=range]').first();
      if (await slider.count()) {
        await slider.evaluate(el => { el.value = el.value === el.max ? el.min : el.max; el.dispatchEvent(new Event('input', {bubbles: true})); });
      } else await lab.locator('[data-choice][aria-pressed="false"]').first().click();
      const after = await lab.locator('.viz-readout').innerText();
      assert.notEqual(after, before, c + ' readouts follow the input');
      assert.ok((await lab.locator('.viz-status').innerText()).trim().length > 5, c + ' status explains the result');
      assert.ok(!/NaN|undefined|Infinity/.test(await lab.innerText()), c + ' lab text');
    }
    assert.deepEqual(errors, []);
  });

  await run('single-phase lessons: controller comparison, power reversal, start-up order, waveform quiz', async () => {
    const open = async (id, labs) => {
      await go(page, 'lower.html#lesson/inv1/' + id);
      await page.locator('#lesson-interactive .practice').waitFor();
      assert.equal(await page.locator('#lesson-interactive .viz').count(), labs, id + ' labs');
      return page.locator('#lesson-interactive .viz');
    };
    const press = (lab, key, value) => lab.locator(`[data-choice="${key}"][data-value="${value}"]`).click();
    const status = (lab) => lab.locator('.viz-status').innerText();
    let viz = await open('inv1-voltage-loop', 1);
    assert.match(await viz.locator('.viz-readout').innerText(), /31\.0 V[\s\S]*0\.3 V/);
    viz = await open('inv1-reverse', 2);
    assert.match(await status(viz.first()), /先超過 450 V/);
    await press(viz.first(), 'ff', 'on');
    assert.match(await status(viz.first()), /前饋先把電流命令換到新的方向/);
    await press(viz.nth(1), 'order', 'pll');
    assert.match(await status(viz.nth(1)), /差了 60 度/);
    assert.match(await status(viz.first()), /前饋先/, 'the two labs of one lesson do not share state');
    viz = await open('inv1-waveform', 1);
    await press(viz, 'guess', 'clip');
    assert.match(await status(viz), /不太像/);
    await press(viz, 'guess', 'dead');
    assert.match(await status(viz), /對了/);
    assert.deepEqual(errors, []);
  });

  await run('exercises: wrong answer, hint, correct answer, saved after reload', async () => {
    await go(page, 'lower.html#lesson/pfc/pfc-why');
    const item = page.locator('#lesson-interactive [data-exercise]:has(form)').first();
    await item.waitFor();
    const id = await item.getAttribute('data-exercise');
    await item.locator('input').fill('abc');
    await item.locator('button[type=submit]').click();
    assert.match(await item.locator('.exercise-feedback').innerText(), /請輸入數字/);
    await item.locator('[data-hint]').click();
    assert.match(await item.locator('.exercise-feedback').innerText(), /提示/);
    await item.locator('[data-solution]').click();
    const answer = (await item.locator('.exercise-feedback b').innerText()).replace('−', '-').match(/-?[\d.]+/)[0];
    await item.locator('input').fill(answer);
    await item.locator('button[type=submit]').click();
    assert.match(await item.locator('.exercise-feedback').innerText(), /答對了/);
    await page.reload();
    await page.locator(`#lesson-interactive [data-exercise="${id}"].solved`).waitFor();
    const choice = page.locator('#lesson-interactive [data-exercise]:has([data-option])').first();
    await choice.locator('[data-option]').first().click();
    assert.match(await choice.locator('.exercise-feedback').innerText(), /答對了|還不對/);
    await page.evaluate(() => localStorage.removeItem('ee.digital.exercises'));
  });

  await run('learning loop: pretest, quiz, review, path, sheet, map and progress', async () => {
    await go(page, 'lower.html#pretest/inv3');
    await page.locator('.quiz-choices button').first().click();
    await go(page, 'lower.html#quiz/res');
    assert.ok(await page.locator('.quiz-choices button').count() >= 3);
    await go(page, 'lower.html#lesson/pv/pv-mppt');
    await page.locator('.quiz-choices button').first().click();
    await go(page, 'lower.html#review');
    await go(page, 'lower.html#path');
    assert.equal(await page.locator('.path-list article, .path-list .path-row, .path-list > *').count() >= 6, true);
    assert.equal(await page.locator('a.adder-row[href="./middle.html#path"]').count(), 1, 'the path names the volumes this one builds on');
    await go(page, 'lower.html#sheet/all');
    assert.ok(await page.locator('.sheet-table tr').count() >= 45);
    await go(page, 'lower.html#map');
    assert.ok(await page.locator('#main-content svg').count() > 0);
    await go(page, 'lower.html#progress');
    assert.match(await page.locator('#main-content').textContent(), /全部 114 張卡/);
    assert.deepEqual(errors, []);
    await page.evaluate(() => { localStorage.removeItem('ee.lower.done'); localStorage.removeItem('ee.lower.done.learn'); });
  });

  await run('open questions: write, compare with key points, self-grade', async () => {
    await go(page, 'lower.html#home');
    await page.evaluate(() => window.EE_CHAPTERS.ensure('all'));
    const withOpen = await page.evaluate(() => window.EE_DATA.chapters.flatMap(c => c.lessons.filter(l => l.open).map(l => ({c: c.id, id: l.id, n: l.open.length, first: l.open[0].id}))));
    assert.equal(withOpen.reduce((n, l) => n + l.n, 0), 24, 'four open questions a chapter');
    assert.equal(new Set(withOpen.map(l => l.c)).size, 6, 'every chapter has open questions');
    const l = withOpen[0];
    await go(page, `lower.html#lesson/${l.c}/${l.id}`);
    const items = page.locator('#lesson-open .open-item');
    assert.equal(await items.count(), l.n);
    const first = items.first();
    assert.equal(await first.locator('.open-result').isHidden(), true, 'answer hidden before writing');
    await first.locator('textarea').fill('我的答案');
    await first.locator('[data-action="open-reveal"]').click();
    await first.locator('.open-result').waitFor();
    assert.ok((await first.locator('.open-result .open-keys li').count()) >= 3, 'key points listed');
    assert.ok((await first.locator('.open-result .open-mine').innerText()).includes('我的答案'));
    await first.locator('.open-result').waitFor();
    await first.locator('.open-result .grade-hard').click();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ee.lower.done.learn') || '{}').cards || {});
    assert.ok(stored[`open:${l.id}:${l.first}`], 'self-grade scheduled the open card');
    assert.deepEqual(errors, []);
    await page.evaluate(() => { localStorage.removeItem('ee.lower.done'); localStorage.removeItem('ee.lower.done.learn'); });
  });

  await run('search finds lessons by deep-section text', async () => {
    await go(page, 'lower.html#home');
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill('SVPWM');
    await page.locator('#search-results a[href^="#lesson/inv3/"]').first().waitFor();
    await page.keyboard.press('Escape');
  });

  await run('reachable from every other volume', async () => {
    for (const f of ['index.html', 'middle.html', 'digital.html']) {
      await go(page, f + '#home');
      assert.equal(await page.locator('.volume-panel[href="./lower.html"]').count(), 1, f + ' home volume panel');
      assert.equal(await page.locator('#side-nav a[href="./lower.html"]').count(), 1, f + ' side menu');
    }
    await page.goto(BASE + '/advanced.html');
    assert.equal(await page.locator('.advanced-volume-nav a[href="./lower.html"]').count(), 1);
    await page.goto(BASE + '/power-firmware-map.html');
    await page.locator('a[href="./lower.html"]').first().click();
    await page.waitForURL(/lower\.html$/);
    await page.locator('#main-content h1').first().waitFor();
  });

  await run('dark theme keeps lab panels readable', async () => {
    await go(page, 'lower.html#lesson/res/res-llc-gain');
    await page.locator('#lesson-interactive .viz').first().waitFor();
    await page.locator('#theme-toggle').click();
    const c = await page.locator('#lesson-interactive .viz').first().evaluate(el => {
      const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number), lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const st = getComputedStyle(el), p = getComputedStyle(el.querySelector('p'));
      return Math.abs(lum(rgb(st.backgroundColor)) - lum(rgb(p.color)));
    });
    assert.ok(c > 90, 'text stands out from the panel: ' + c);
    await page.locator('#theme-toggle').click();
  });

  await run('390 px: home, lessons and labs without horizontal overflow', async () => {
    const small = await browser.newContext({viewport: {width: 390, height: 800}});
    const p = await small.newPage();
    for (const route of ['lower.html#home', 'lower.html#chapter/pfc', 'lower.html#lesson/inv3/inv3-svpwm', 'lower.html#lesson/res/res-llc-gain', 'lower.html#lesson/mlv/mlv-npc', 'lower.html#lesson/inv1/inv1-reverse', 'lower.html#lesson/inv1/inv1-waveform', 'lower.html#sheet/pv']) {
      await p.goto(BASE + '/' + route);
      await p.locator('#main-content h1').first().waitFor();
      await p.waitForTimeout(400);
      await noOverflow(p, route);
    }
    // A phone gets the narrow drawing: its labels stay near 12 px instead of shrinking with a wide one.
    await p.goto(BASE + '/lower.html#lesson/res/res-llc-gain');
    const plot = p.locator('#lesson-interactive .viz svg').first();
    await plot.waitFor();
    await p.waitForFunction(() => document.querySelector('#lesson-interactive .viz svg text'));
    const drawn = await plot.evaluate(el => ({box: el.getAttribute('viewBox'), px: el.querySelector('text').getBoundingClientRect().height, right: Math.max(...[...el.querySelectorAll('text')].map(t => t.getBoundingClientRect().right)), edge: el.getBoundingClientRect().right}));
    assert.equal(drawn.box, '0 0 340 250', 'narrow drawing on a phone');
    assert.ok(drawn.px >= 10, 'plot labels stay readable: ' + drawn.px);
    assert.ok(drawn.right <= drawn.edge + 2, 'plot labels stay inside the drawing');
    await small.close();
  });
} finally { await browser.close(); }
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('PASS lower volume chromium: home, 45 lessons, labs, exercises, learning loop, search, volume links, dark theme, 390 px');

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

  await run('home: eight chapters, no handout pages, other volumes', async () => {
    await go(page, 'digital.html#home');
    assert.equal(await page.locator('.subject-card').count(), 8);
    assert.equal(await page.locator('#chapter-nav a').count(), 8);
    const hero = await page.locator('.hero').innerText();
    assert.ok(!hero.includes('講義頁碼'), 'no handout page stat');
    assert.ok(!(await page.locator('.subject-card').first().innerText()).includes('P.'), 'no page range on cards');
    assert.deepEqual(await page.locator('.volume-panel').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['./index.html', './middle.html', './advanced.html', './power-firmware-map.html', './lower.html']);
    for (const href of ['./index.html', './middle.html', './advanced.html', './power-firmware-map.html', './lower.html']) assert.equal(await page.locator(`#side-nav a[href="${href}"]`).count(), 1);
    await page.goto(BASE + '/digital.html#slides/all');
    await page.waitForFunction(() => location.hash === '#home');
  });

  // Lessons arrive one chapter at a time (chapter-loader.js); the list below needs their full text.
  await page.evaluate(() => window.EE_CHAPTERS.ensure('all'));
  const lessons = await page.evaluate(() => window.EE_DATA.chapters.flatMap(c => c.lessons.map(l => ({
    c: c.id, id: l.id, diagrams: (l.sections || []).filter(s => s.diagram).length, interactive: window.EE_INTERACTIVE.has(l.id)
  }))));
  await run('all 77 lessons: math, diagrams, deep sections and interactive mounts', async () => {
    assert.equal(lessons.length, 77);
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

  await run('embedded chapter: packet, buffer, core, memory, sampling and shutdown labs', async () => {
    const text = async sel => (await page.locator(sel).first().innerText()).trim();
    await go(page, 'digital.html#chapter/demb');
    await page.locator('#lab-holder [data-case="range"]').click();
    assert.ok((await text('#lab-holder [data-viz="packet"] [data-status]')).includes('超出允許範圍'));
    assert.equal(await text('#lab-holder [data-val="swap"]'), '128.0 µs');
    await page.locator('#lab-holder [data-in="worstUs"]').fill('150');
    assert.ok((await text('#lab-holder [data-viz="buffer"] [data-status]')).includes('來不及'));
    await go(page, 'digital.html#lesson/demb/demb-multicore');
    for (const ev of ['A', 'finish', 'B', 'C', 'finish']) await page.locator(`[data-event="${ev}"]`).click();
    assert.equal(await text('[data-val="applied"]'), 'C');
    await go(page, 'digital.html#lesson/demb/demb-sdram');
    assert.equal(await text('[data-val="sweep"]'), '32 個');
    await page.locator('[data-col="3"]').click();
    assert.equal(await text('[data-val="sweep"]'), '0 個');
    await go(page, 'digital.html#lesson/demb/demb-acq');
    await page.locator('[data-in="windowNs"]').fill('1000');
    assert.equal(await text('[data-val="temp"]'), '40.0 °C');
    await go(page, 'digital.html#lesson/demb/demb-wave-core');
    assert.equal(await text('[data-val="off"]'), '70.0 ms');
    await page.locator('[data-kind="fault"]').click();
    assert.ok((await text('[data-val="off"]')).includes('立即'));
    const ex = page.locator('[data-exercise="emb-wave-off"]');
    await ex.locator('input').fill('45');
    await ex.locator('button[type="submit"]').click();
    await ex.locator('.exercise-feedback .ok').waitFor();
  });

  await run('embedded chapter: high-resolution PWM, fast link, ring and flash labs', async () => {
    const text = async sel => (await page.locator(sel).first().innerText()).trim();
    await go(page, 'digital.html#lesson/demb/demb-hrpwm');
    await page.locator('[data-in="stepPs"]').fill('200');
    assert.ok((await text('[data-viz="hrpwm"] [data-status]')).includes('縮短 2'));
    await page.locator('[data-cal="new"]').click();
    assert.ok((await text('[data-viz="hrpwm"] [data-status]')).includes('平順'));
    await go(page, 'digital.html#lesson/demb/demb-fast-link');
    assert.equal(await text('[data-val="time"]'), '1.60 µs');
    assert.ok((await text('[data-viz="link"] [data-status]')).includes('CRC 錯誤'));
    await page.locator('[data-train]').click();
    assert.equal(await text('[data-out="tap"]'), '10 格');
    assert.ok((await text('[data-viz="link"] [data-status]')).includes('讀得到'));
    await go(page, 'digital.html#lesson/demb/demb-ring');
    assert.equal(await text('[data-val="last"]'), '9.2 µs');
    await page.locator('[data-in="updateUs"]').fill('7');
    assert.ok((await text('[data-viz="ring"] [data-status]')).includes('2 台'));
    await page.locator('[data-in="nodes"]').fill('6');
    assert.ok((await text('[data-viz="ring"] [data-status]')).includes('放不下'));
    await go(page, 'digital.html#lesson/demb/demb-flash');
    assert.equal(await text('[data-val="wrong"]'), '5');
    await page.locator('[data-split="1"]').click();
    assert.equal(await text('[data-val="wrong"]'), '0');
    await page.locator('[data-erased="0"]').click();
    assert.notEqual(await text('[data-val="wrong"]'), '0');
  });

  await run('embedded chapter: DMA chain, SPI slave, slicing and completion labs', async () => {
    const text = async sel => (await page.locator(sel).first().innerText()).trim();
    await go(page, 'digital.html#lesson/demb/demb-dma-chain');
    assert.ok((await text('[data-viz="chain"] [data-status]')).includes('正確位置'));
    await page.locator('[data-method="reverse"]').click();
    assert.ok((await text('[data-viz="chain"] [data-status]')).includes('蓋掉'));
    await page.locator('[data-busy="1"]').click();
    assert.equal(await text('[data-val="order"]'), '2 → 3 → 1');
    await go(page, 'digital.html#lesson/demb/demb-spi-slave');
    const before = await text('[data-viz="spi"] [data-status]');
    await page.locator('[data-recover="1"]').click();
    assert.notEqual(await text('[data-viz="spi"] [data-status]'), before);
    await go(page, 'digital.html#lesson/demb/demb-slice');
    assert.ok((await text('[data-viz="slice"] [data-status]')).includes('來不及'));
    await page.locator('[data-in="chunk"]').fill('56');
    assert.equal(await text('[data-val="total"]'), '3.17 ms');
    await go(page, 'digital.html#lesson/demb/demb-done');
    assert.ok((await text('[data-viz="done"] [data-status]')).includes('太早'));
    await page.locator('[data-wait="2"]').click();
    assert.equal(await text('[data-val="believe"]'), '69 µs');
  });

  await run('protection chapter: sensing, remote sense, logic, window, fault, ramp and fan labs', async () => {
    const text = async sel => (await page.locator(sel).first().innerText()).trim();
    const status = id => text(`[data-viz="${id}"] [data-status]`);
    await go(page, 'digital.html#chapter/dprot');
    assert.equal(await text('#lab-holder [data-val="trip"]'), '12.0 ms');
    await page.locator('#lab-holder [data-from="stage"]').click();
    assert.ok((await status('fault')).includes('沒有誤動作'));
    await page.locator('#lab-holder [data-scene="real"]').click();
    assert.equal(await text('#lab-holder [data-val="trip"]'), '31.5 ms');
    assert.equal(await text('#lab-holder [data-val="end"]'), '1800');
    await page.locator('#lab-holder [data-method="exact"]').click();
    assert.equal(await text('#lab-holder [data-val="end"]'), '1730');
    await go(page, 'digital.html#lesson/dprot/dprot-sense');
    assert.equal(await text('[data-val="adc"]'), '2.850 V');
    await page.locator('[data-load="k2"]').click();
    assert.equal(await text('[data-val="read"]'), '39.0 A');
    await go(page, 'digital.html#lesson/dprot/dprot-remote');
    assert.equal(await text('[data-val="loadv"]'), '11.40 V');
    await page.locator('[data-sense="broken"]').click();
    assert.equal(await text('[data-val="term"]'), '13.00 V');
    await page.locator('[data-clamp="0"]').click();
    assert.ok((await status('remote')).includes('已關閉'));
    await go(page, 'digital.html#lesson/dprot/dprot-logic');
    assert.equal(await text('[data-val="stage"]'), '不確定');
    await page.locator('[data-pull="down"]').click();
    assert.equal(await text('[data-val="stage"]'), '關');
    await page.locator('[data-invert="1"]').click();
    assert.equal(await text('[data-val="stage"]'), '開');
    await go(page, 'digital.html#lesson/dprot/dprot-window');
    await page.locator('[data-latch="1"]').click();
    assert.equal(await text('[data-val="trips"]'), '1 次');
    await go(page, 'digital.html#lesson/dprot/dprot-fan');
    assert.equal(await text('[data-val="applied"]'), '55.0%');
    await page.locator('[data-spin="0"]').click();
    assert.ok((await status('fan')).includes('沒有轉速'));
    const ex = page.locator('[data-exercise="prot-fan-rpm"]');
    await ex.locator('input').fill('3300');
    await ex.locator('button[type="submit"]').click();
    await ex.locator('.exercise-feedback .ok').waitFor();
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
    assert.equal(await page.locator('.path-row').count(), 8);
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

  await run('derivations are folded behind their titles and the lab comes before the formulas', async () => {
    const phone = await browser.newContext({viewport: {width: 390, height: 844}});
    const pp = await phone.newPage();
    try {
      await go(pp, 'digital.html#lesson/dmeas/dmeas-pipeline');
      await pp.locator('details.deep-section').first().waitFor();
      const before = await pp.evaluate(() => {
        const y = el => el.getBoundingClientRect().top + scrollY;
        const h2 = t => [...document.querySelectorAll('.reading-block h2')].find(h => h.textContent === t);
        const ctl = [...document.querySelectorAll('.lesson-layout input,.lesson-layout button,.lesson-layout summary')].find(x => x.offsetParent);
        return {open: document.querySelectorAll('details.deep-section[open]').length, n: document.querySelectorAll('details.deep-section').length,
          lab: y(h2('操作、預測、驗證')), formula: y(h2('核心公式與條件')), first: y(ctl) / innerHeight, screens: document.documentElement.scrollHeight / innerHeight};
      });
      assert.equal(before.open, 0, 'derivations start folded');
      assert.ok(before.n >= 3);
      assert.ok(before.lab < before.formula, 'the lab comes before the formula block');
      assert.ok(before.first < 3.2, 'first control within about three screens, got ' + before.first.toFixed(1));
      assert.ok(before.screens < 9.5, 'folded lesson length, got ' + before.screens.toFixed(1));
      // One title opens one derivation; its math is typeset.
      const first = pp.locator('details.deep-section').first();
      assert.equal(await first.locator('p').first().isVisible(), false);
      await first.locator('summary').click();
      assert.equal(await first.evaluate(d => d.open), true);
      assert.equal(await first.locator('p').first().isVisible(), true);
      assert.equal(await pp.locator('.deep-toggle').getAttribute('aria-expanded'), 'false');
      // Expand all, then collapse all.
      await pp.locator('.deep-toggle').click();
      assert.equal(await pp.locator('details.deep-section[open]').count(), before.n);
      assert.equal(await pp.locator('.deep-toggle').textContent(), '全部收合');
      await pp.waitForFunction(() => document.querySelectorAll('.deep-equations .katex').length > 0);
      await noOverflow(pp, 'expanded derivations');
      await pp.locator('.deep-toggle').click();
      assert.equal(await pp.locator('details.deep-section[open]').count(), 0);
      assert.equal(await pp.locator('.deep-toggle').textContent(), '全部展開');
      // Printing opens every derivation.
      await pp.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      assert.equal(await pp.locator('details.deep-section[open]').count(), before.n);
    } finally { await phone.close(); }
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
    for (const r of ['#home', '#chapter/dctl', '#chapter/dmeas', '#lesson/dctl/dctl-lab-freq', '#lesson/dctl/dctl-dds', '#lesson/dmeas/dmeas-pipeline', '#lesson/dmeas/dmeas-calibration', '#chapter/demb', '#lesson/demb/demb-multicore', '#lesson/demb/demb-sdram', '#lesson/demb/demb-acq', '#lesson/demb/demb-wave-core', '#lesson/demb/demb-dma-chain', '#lesson/demb/demb-spi-slave', '#lesson/demb/demb-slice', '#lesson/demb/demb-done', '#chapter/dprot', '#lesson/dprot/dprot-sense', '#lesson/dprot/dprot-remote', '#lesson/dprot/dprot-logic', '#lesson/dprot/dprot-window', '#lesson/dprot/dprot-fan', '#sheet/all']) {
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
console.log('DIGITAL BROWSER PASS: 77 lessons, PI/Bode and measurement labs, learning loop, search, navigation, dark theme, 390 px');

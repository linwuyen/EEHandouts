/* Browser regression: two tabs keep each other's progress, choices are shuffled but
 * graded correctly, failed saves are visible, and backup/restore works end to end. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';
const BASE=process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:4173';
await fs.mkdir('tests/screenshots',{recursive:true});
const browser=await chromium.launch({headless:true}),errors=[];
async function context(options){
  const ctx=await browser.newContext(options);
  ctx.on('page',p=>p.on('pageerror',err=>errors.push(err.message)));
  return ctx;
}
async function go(page,route){await page.goto(BASE+'/'+route);await page.locator('#main-content h1').first().waitFor()}
const stored=(page,key)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
try{
  const ctx=await context(),a=await ctx.newPage(),b=await ctx.newPage();
  await go(a,'index.html#lesson/ac/power');await go(b,'index.html#lesson/ac/rms');
  await a.locator('[data-action="complete"]').click();
  await b.waitForFunction(()=>document.querySelector('#side-progress-count').textContent.startsWith('1 '));
  await b.locator('[data-action="complete"]').click();
  assert.deepEqual(await stored(a,'ee.done'),['power','rms']);
  assert.deepEqual(Object.keys((await stored(a,'ee.done.learn')).cards).filter(k=>k.startsWith('quiz:')).sort(),['quiz:power','quiz:rms']);
  await a.waitForFunction(()=>document.querySelector('#side-progress-count').textContent.startsWith('2 '));
  // Un-marking in one tab updates the open lesson in the other.
  const c=await ctx.newPage();await go(c,'index.html#lesson/ac/rms');await c.locator('[data-action="complete"]').click();
  await b.waitForFunction(()=>document.querySelector('[data-action="complete"]').textContent.includes('標記這節已完成'));
  assert.deepEqual(await stored(b,'ee.done'),['power']);await c.close();
  console.log('PASS two tabs keep both records');

  // The displayed letter order varies between questions, and grading follows the content.
  const orders=new Set();
  await go(a,'index.html#quiz/ac');
  for(let i=0;i<6;i++){
    const correct=await a.evaluate(i=>EE_DATA.chapters[0].lessons[i].quiz.correct,i);
    const shown=await a.locator('.quiz-choice').evaluateAll(x=>x.map(n=>n.dataset.index));orders.add(shown.join());
    assert.deepEqual(await a.locator('.choice-letter').allTextContents(),['A','B','C']);
    await a.locator('.quiz-choice[data-index="'+correct+'"]').click();
    assert.deepEqual(await a.locator('.quiz-choice').evaluateAll(x=>x.map(n=>n.dataset.index)),shown,'order is stable after answering');
    assert.equal(await a.locator('.quiz-choice.correct').getAttribute('data-index'),String(correct));
    await a.locator('[data-action="quiz-next"]').click();
  }
  assert.match(await a.locator('.quiz-result .score').innerText(),/6 \/ 6/);
  const spread=await a.evaluate(()=>new Set(Array.from({length:40},(_,i)=>EE_LEARN.choiceOrder('quiz:x',3,i).join())).size);
  assert.equal(spread,6);
  console.log('PASS shuffled choices are graded by content ('+orders.size+' orders seen)');

  await go(a,'index.html#progress');
  assert.equal(await a.locator('#backup-link').getAttribute('href'),'./backup.html');
  await a.locator('#main-content a[href="./backup.html"]').click();
  await a.locator('#backup-current li').first().waitFor();
  const waiting=a.waitForEvent('download');await a.locator('#backup-export').click();
  const download=await waiting;assert.match(download.suggestedFilename(),/^eehandouts-backup-\d{4}-\d\d-\d\d\.json$/);
  const file=await fs.readFile(await download.path());
  await a.screenshot({path:'tests/screenshots/backup.png',fullPage:true});

  const other=await context({viewport:{width:390,height:844}}),d=await other.newPage(),open=await other.newPage();
  await go(open,'index.html#lesson/magnetics/ampere');await open.locator('[data-action="complete"]').click();
  await go(d,'backup.html');
  await d.setInputFiles('#backup-file',{name:'x.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await d.locator('#backup-status',{hasText:'不是 EE Handouts'}).waitFor();assert.equal(await d.locator('#backup-preview').isVisible(),false);
  await d.setInputFiles('#backup-file',{name:'b.json',mimeType:'application/json',buffer:file});
  await d.locator('#backup-apply').waitFor();
  assert.deepEqual(await stored(d,'ee.done'),['ampere'],'preview writes nothing');
  await d.locator('#backup-apply').click();await d.locator('#backup-status',{hasText:'還原完成'}).waitFor();
  assert.deepEqual(await stored(d,'ee.done'),['ampere','power']);
  await open.waitForFunction(()=>document.querySelector('#side-progress-count').textContent.startsWith('2 '));
  assert.equal(await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow at 390px');
  await d.screenshot({path:'tests/screenshots/backup-mobile.png',fullPage:true});
  console.log('PASS backup, preview, merge restore, live update');

  // Full storage: visible warning, progress kept in the open page.
  await open.evaluate(()=>{window.__setItem=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}});
  await open.evaluate(()=>{location.hash='#lesson/ac/rms'});await open.locator('h1',{hasText:'RMS'}).waitFor();
  await open.locator('[data-action="complete"]').click();
  await open.locator('#save-warning').waitFor();
  assert.match(await open.locator('#side-progress-count').innerText(),/^3 /);
  // Another tab saves meanwhile; once storage recovers, both changes survive.
  const later=await other.newPage();await go(later,'index.html#lesson/magnetics/ampere');
  await later.locator('[data-action="complete"]').click();
  await later.evaluate(()=>{location.hash='#lesson/'+EE_DATA.chapters[1].id+'/'+EE_DATA.chapters[1].lessons[1].id});
  const extra=await later.evaluate(()=>EE_DATA.chapters[1].lessons[1].id);
  await later.waitForFunction(()=>document.querySelector('h1').textContent===EE_DATA.chapters[1].lessons[1].title);
  await later.locator('[data-action="complete"]').click();
  await open.evaluate(()=>{Storage.prototype.setItem=window.__setItem;location.hash='#lesson/ac/'+EE_DATA.chapters[0].lessons[2].id});
  await open.waitForFunction(()=>document.querySelector('h1').textContent===EE_DATA.chapters[0].lessons[2].title);
  const third=await open.evaluate(()=>EE_DATA.chapters[0].lessons[2].id);
  await open.locator('[data-action="complete"]').click();
  assert.deepEqual((await stored(open,'ee.done')).sort(),['power','rms',extra,third].sort());
  assert.equal(await open.locator('#save-warning').count(),0,'warning clears after a successful save');
  console.log('PASS failed save is visible and recovers without losing either tab');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}

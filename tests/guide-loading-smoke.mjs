/* Browser regression for chapter-at-a-time page guides (guide-loader.js).
 * A page fetches only the chapters it shows; review counts are right before any chapter
 * arrives; a failed fetch can be retried; a checkout without guides/ still works.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173).
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const BASE=process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const failures=[];
async function run(label,fn){
  try{await fn();console.log('PASS',label)}
  catch(err){failures.push(label);console.error('FAIL',label,err.stack)}
}
/* A fresh page that records which guide files it fetched. */
async function open(ctx,route){
  const page=await ctx.newPage(),fetched=[],errors=[];
  page.on('request',r=>{const m=r.url().match(/\/(guides\/[^/?]+|(?:upper|middle)-page-guides)\.js/);if(m)fetched.push(m[1])});
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(BASE+'/'+route);
  await page.locator('#main-content h1').first().waitFor({timeout:20000});
  return {page,fetched,errors};
}
const loadedPages=(page,name)=>page.evaluate(n=>Object.keys(window[n]||{}).length,name);

try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900}});

  await run('上冊首頁與知識地圖只下載索引',async()=>{
    const {page,fetched,errors}=await open(ctx,'index.html#home');
    assert.deepEqual(fetched,['guides/upper-index']);
    assert.equal(await loadedPages(page,'EE_UPPER_PAGE_GUIDES'),0);
    await page.goto(BASE+'/index.html#map');
    await page.locator('#main-content h1').first().waitFor();
    assert.deepEqual(fetched,['guides/upper-index'],'the knowledge map needs no guide text');
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('逐頁導讀只下載該章，換章才下載下一章',async()=>{
    const {page,fetched,errors}=await open(ctx,'index.html#slide/3');
    await page.locator('[data-guide-page="3"] h2').waitFor();
    assert.deepEqual(fetched,['guides/upper-index','guides/upper-ac']);
    assert.equal(await loadedPages(page,'EE_UPPER_PAGE_GUIDES'),9);
    assert.ok(await page.locator('[data-guide-page="3"] .guide-check summary').textContent());
    assert.equal(await page.locator('.rate-block[data-rate-card="check:3"]').count(),1,'the page still offers its self-rating block');
    await page.evaluate(()=>{location.hash='#slide/5'});
    await page.locator('[data-guide-page="5"] h2').waitFor();
    assert.equal(fetched.length,2,'same chapter: nothing more to fetch');
    await page.evaluate(()=>{location.hash='#slide/30'});
    await page.locator('[data-guide-page="30"] h2').waitFor();
    assert.deepEqual(fetched.slice(2),['guides/upper-devices']);
    await page.evaluate(()=>{location.hash='#sheet/rect1'});
    await page.locator('.sheet-table').first().waitFor();
    assert.deepEqual(fetched.slice(3),['guides/upper-rect1']);
    assert.ok((await page.locator('.sheet-table td ul li').count())>10,'the cheat sheet lists conditions from the guides');
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('到期數在導讀下載前就正確，複習時補上卡片文字',async()=>{
    const seeded=await ctx.newPage();
    await seeded.goto(BASE+'/index.html#home');
    await seeded.evaluate(()=>localStorage.setItem('ee.done.learn',JSON.stringify({cards:{
      'check:30':{stage:1,due:1,reps:1,lapses:0,last:1,lastGrade:'good',introduced:1},
      'pitfall:70':{stage:2,due:2,reps:2,lapses:0,last:1,lastGrade:'good',introduced:1}
    },meta:{},notes:{},pretest:{}})));
    await seeded.close();
    const {page,fetched,errors}=await open(ctx,'index.html#home');
    assert.equal(await page.locator('#learn-nav [data-nav="review"] .nav-badge').textContent(),'2');
    assert.deepEqual(fetched,['guides/upper-index'],'counting due cards needs no chapter file');
    await page.evaluate(()=>{location.hash='#review'});
    await page.locator('.review-card .quiz-prompt').waitFor();
    assert.equal(fetched.length,8,'review may quote any chapter: '+fetched.join(','));
    assert.equal(await loadedPages(page,'EE_UPPER_PAGE_GUIDES'),104);
    const want=await page.evaluate(()=>window.EE_UPPER_PAGE_GUIDES[30].check.q);
    assert.equal((await page.locator('.review-card .quiz-prompt').textContent()).trim(),want,'the oldest due card shows its real question');
    assert.equal(await page.locator('#learn-nav [data-nav="review"] .nav-badge').textContent(),'2');
    await page.evaluate(()=>{location.hash='#progress'});
    await page.locator('#main-content h1').first().waitFor();
    assert.match(await page.locator('#main-content').textContent(),/全部 553 張卡/);
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>localStorage.removeItem('ee.done.learn'));
    await page.close();
  });

  await run('搜尋會補齊全部導讀再比對',async()=>{
    const {page,fetched,errors}=await open(ctx,'index.html#home');
    const phrase=await page.evaluate(async()=>{await window.EE_GUIDES.ensure({page:106});return window.EE_UPPER_PAGE_GUIDES[106].check.q.slice(0,12)});
    await page.reload();
    await page.locator('#main-content h1').first().waitFor();
    fetched.length=0;
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill(phrase);
    await page.locator('#search-results a[href="#slide/106"]').waitFor();
    assert.equal(fetched.filter(f=>/^guides\/upper-(?!index)/.test(f)).length,7);
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('搜尋：導讀還在下載時標示結果不完整，Enter 等載完才跳轉',async()=>{
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    let hold=false;const waiting=[];
    await page.route(/\/guides\/upper-(?!index)[^/]+\.js/,r=>hold?waiting.push(r):r.continue());
    await page.goto(BASE+'/index.html#home');
    await page.locator('#main-content h1').first().waitFor();
    const phrase=await page.evaluate(async()=>{await window.EE_GUIDES.ensure({page:106});return window.EE_UPPER_PAGE_GUIDES[106].check.q.slice(0,12)});
    await page.reload();
    await page.locator('#main-content h1').first().waitFor();
    hold=true;
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill(phrase);
    const note=page.locator('#search-results .search-note[role="status"]');
    await note.waitFor();
    assert.match(await note.textContent(),/正在載入其餘章節/);
    assert.equal(await page.locator('#search-results .search-result').count(),0,'the phrase is only in a chapter that has not arrived');
    assert.doesNotMatch(await page.locator('#search-results').textContent(),/沒有找到結果/,'a partial list is not reported as no match');
    await page.locator('#search-input').press('Enter');
    assert.equal(await page.locator('#search-overlay').isHidden(),false,'Enter waits for the full list');
    assert.equal(await page.evaluate(()=>location.hash),'#home');
    hold=false;for(const r of waiting)await r.continue();
    await page.waitForFunction(()=>location.hash==='#slide/106');
    assert.equal(await page.locator('#search-overlay').isHidden(),true);
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('搜尋：導讀下載失敗會說明並可重試',async()=>{
    const page=await ctx.newPage();
    let block=true;
    await page.route(/\/guides\/upper-(?!index)[^/]+\.js/,r=>block?r.abort():r.continue());
    await page.goto(BASE+'/index.html#home');
    await page.locator('#main-content h1').first().waitFor();
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill('PWM');
    const alert=page.locator('#search-results .search-note[role="alert"]');
    await alert.waitFor();
    assert.match(await alert.textContent(),/沒有載入成功/);
    assert.ok(await page.locator('#search-results .search-result').count()>0,'what did load can still be searched');
    const before=await page.locator('#search-results .search-result').count();
    block=false;
    await page.locator('button[data-action="retry-search-guides"]').click();
    await page.waitForFunction(()=>!document.querySelector('#search-results .search-note'));
    assert.ok(await page.locator('#search-results .search-result').count()>=before);
    assert.equal(await page.evaluate(()=>window.EE_GUIDES.ready('all')),true);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'search-input','focus returns to the search box');
    await page.close();
  });

  await run('下載失敗會說明並可重試',async()=>{
    const page=await ctx.newPage();
    let block=true;
    await page.route('**/guides/upper-ac.js',r=>block?r.abort():r.continue());
    await page.goto(BASE+'/index.html#slide/3');
    await page.locator('#main-content [role="alert"]').waitFor();
    assert.match(await page.locator('#main-content [role="alert"]').textContent(),/導讀沒有載入成功/);
    assert.equal(await page.locator('#learn-nav a').count(),7,'the rest of the page keeps working');
    block=false;
    await page.locator('button[data-action="retry-guides"]').click();
    await page.locator('[data-guide-page="3"] h2').waitFor();
    await page.close();
  });

  await run('中冊同樣分章；R2 讀圖頁不需要導讀檔',async()=>{
    const {page,fetched,errors}=await open(ctx,'middle.html#slide/2');
    await page.locator('[data-guide-page="2"] h2').waitFor();
    assert.deepEqual(fetched,['guides/middle-index','guides/middle-mid-basics']);
    await page.evaluate(()=>{location.hash='#slide/60'});
    await page.locator('[data-guide-page="60"]').waitFor();
    assert.equal(fetched.length,2);
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('沒有 guides/ 的原始碼目錄：改在背景載入整份導讀',async()=>{
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/guides/**',r=>r.abort());
    await page.route('**/upper-page-guides.js',r=>r.fulfill({contentType:'text/javascript; charset=utf-8',body:readFileSync('upper-page-guides.js','utf8')}));
    await page.goto(BASE+'/index.html#slide/3');
    await page.locator('[data-guide-page="3"] h2').waitFor();
    assert.equal(await loadedPages(page,'EE_UPPER_PAGE_GUIDES'),104);
    await page.evaluate(()=>{location.hash='#progress'});
    await page.locator('#main-content h1').first().waitFor();
    assert.match(await page.locator('#main-content').textContent(),/全部 553 張卡/);
    assert.deepEqual(errors,[]);
    await page.close();
  });
}finally{await browser.close()}
if(failures.length){console.error('FAILED:',failures.join(' | '));process.exit(1)}
console.log('PASS guide loading chromium: index only on home, per-chapter fetch, due counts, search, partial search, search retry, retry, middle, fallback');

/* Browser regression for chapter-at-a-time lessons on the digital volume (chapter-loader.js).
 * A page fetches only the chapter it shows; review counts are right before any chapter
 * arrives; a failed fetch can be retried; a checkout without chapters/ still works.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173).
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const BASE=process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:4173';
const SOURCES=['digital-control-data','digital-measure-data','digital-embedded-data','digital-protect-data','digital-loop-data','digital-sync-data','digital-sequence-data','digital-firmware-data'];
const browser=await chromium.launch({headless:true});
const failures=[];
async function run(label,fn){
  try{await fn();console.log('PASS',label)}
  catch(err){failures.push(label);console.error('FAIL',label,err.stack)}
}
/* A fresh page that records which lesson files it fetched. */
async function open(ctx,route){
  const page=await ctx.newPage(),fetched=[],errors=[];
  page.on('request',r=>{const m=r.url().match(/\/(chapters\/[^/?]+|digital-[a-z]+-data)\.js/);if(m)fetched.push(m[1])});
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(BASE+'/'+route);
  await page.locator('#main-content h1').first().waitFor({timeout:20000});
  return {page,fetched,errors};
}
const hop=async(page,hash,selector)=>{await page.evaluate(h=>{location.hash=h},hash);await page.locator(selector).first().waitFor()};
const filled=page=>page.evaluate(()=>window.EE_DATA.chapters.filter(c=>c.lessons.every(l=>Array.isArray(l.sections))).map(c=>c.id));

try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900}});

  await run('首頁、學習路徑與知識地圖只下載索引',async()=>{
    const {page,fetched,errors}=await open(ctx,'digital.html#home');
    assert.deepEqual(fetched,['chapters/digital-index']);
    assert.equal(await page.locator('.subject-card').count(),8);
    assert.equal(await page.locator('#chapter-nav a').count(),8);
    await hop(page,'#path','#main-content h1');
    await hop(page,'#map','#main-content h1');
    assert.ok(await page.locator('#main-content svg').count()>0,'the map draws from lesson titles alone');
    assert.deepEqual(fetched,['chapters/digital-index'],'titles are enough for the path and the map');
    assert.deepEqual(await filled(page),[]);
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('只下載正在讀的那一章，換章才下載下一章',async()=>{
    const {page,fetched,errors}=await open(ctx,'digital.html#lesson/dmeas/dmeas-power');
    await page.locator('.deep-section').first().waitFor();
    assert.deepEqual(fetched,['chapters/digital-index','chapters/digital-dmeas']);
    assert.deepEqual(await filled(page),['dmeas']);
    await page.waitForFunction(()=>document.querySelectorAll('.equation-list.math-ready').length>0);
    await hop(page,'#lesson/dmeas/dmeas-calibration','.deep-section');
    await hop(page,'#chapter/dmeas','#main-content h1');
    await hop(page,'#quiz/dmeas','.quiz-prompt, .quiz-card, #main-content h1');
    assert.equal(fetched.length,2,'same chapter: nothing more to fetch');
    await hop(page,'#lesson/dprot/dprot-window','.deep-section');
    assert.deepEqual(fetched.slice(2),['chapters/digital-dprot']);
    await hop(page,'#sheet/dctl','.sheet-table');
    assert.deepEqual(fetched.slice(3),['chapters/digital-dctl']);
    assert.ok(await page.locator('.sheet-table tr').count()>10,'the cheat sheet lists the chapter formulas');
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('到期數在課文下載前就正確，複習時補上卡片文字',async()=>{
    const seeded=await ctx.newPage();
    await seeded.goto(BASE+'/digital.html#home');
    await seeded.locator('#main-content h1').first().waitFor();
    await seeded.evaluate(()=>localStorage.setItem('ee.digital.done.learn',JSON.stringify({cards:{
      'quiz:dprot-window':{stage:1,due:1,reps:1,lapses:0,last:1,lastGrade:'good',introduced:1},
      'trap:demb-ring':{stage:2,due:2,reps:2,lapses:0,last:1,lastGrade:'good',introduced:1}
    },meta:{},notes:{},pretest:{}})));
    await seeded.close();
    const {page,fetched,errors}=await open(ctx,'digital.html#home');
    assert.equal(await page.locator('#learn-nav [data-nav="review"] .nav-badge').textContent(),'2');
    assert.deepEqual(fetched,['chapters/digital-index'],'counting due cards needs no chapter file');
    await hop(page,'#review','.review-card .quiz-prompt');
    assert.equal(fetched.length,9,'review may quote any chapter: '+fetched.join(','));
    assert.deepEqual(await filled(page),['dctl','dmeas','demb','dprot','dloop','dsync','dseq','dfw']);
    const want=await page.evaluate(()=>window.EE_DATA.chapters[3].lessons.find(l=>l.id==='dprot-window').quiz.q);
    assert.equal((await page.locator('.review-card .quiz-prompt').textContent()).trim(),want,'the oldest due card shows its real question');
    assert.ok(await page.locator('.review-card .choice, .review-card [data-choice], .review-card button').count()>=3,'and its real choices');
    await hop(page,'#progress','#main-content h1');
    assert.match(await page.locator('#main-content').textContent(),/全部 183 張卡/);
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>localStorage.removeItem('ee.digital.done.learn'));
    await page.close();
  });

  await run('搜尋會補齊全部章節再比對；下載中標示不完整，Enter 等載完才跳轉',async()=>{
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    let hold=false;const waiting=[];
    await page.route(/\/chapters\/digital-(?!index)[^/]+\.js/,r=>hold?waiting.push(r):r.continue());
    await page.goto(BASE+'/digital.html#home');
    await page.locator('#main-content h1').first().waitFor();
    const phrase=await page.evaluate(async()=>{await window.EE_CHAPTERS.ensure({chapter:'dprot'});return window.EE_DATA.chapters[3].lessons.find(l=>l.id==='dprot-fan').sections[1].paras[0].slice(4,18)});
    await page.reload();
    await page.locator('#main-content h1').first().waitFor();
    hold=true;
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill(phrase);
    const note=page.locator('#search-results .search-note[role="status"]');
    await note.waitFor();
    assert.match(await note.textContent(),/正在載入其餘章節的課程內容/);
    assert.doesNotMatch(await page.locator('#search-results').textContent(),/沒有找到結果/,'a partial list is not reported as no match');
    await page.locator('#search-input').press('Enter');
    assert.equal(await page.locator('#search-overlay').isHidden(),false,'Enter waits for the full list');
    assert.equal(await page.evaluate(()=>location.hash),'#home');
    hold=false;for(const r of waiting)await r.continue();
    await page.waitForFunction(()=>location.hash==='#lesson/dprot/dprot-fan');
    assert.equal(await page.locator('#search-overlay').isHidden(),true);
    assert.equal(await page.evaluate(()=>window.EE_CHAPTERS.ready('all')),true);
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('搜尋：下載失敗會說明並可重試',async()=>{
    const page=await ctx.newPage();
    let block=true;
    await page.route(/\/chapters\/digital-(?!index)[^/]+\.js/,r=>block?r.abort():r.continue());
    await page.goto(BASE+'/digital.html#home');
    await page.locator('#main-content h1').first().waitFor();
    await page.locator('#search-trigger').click();
    await page.locator('#search-input').fill('PWM');
    const alert=page.locator('#search-results .search-note[role="alert"]');
    await alert.waitFor();
    assert.match(await alert.textContent(),/部分課程內容沒有載入成功/);
    const before=await page.locator('#search-results .search-result').count();
    assert.ok(before>0,'titles can still be searched');
    block=false;
    await page.locator('button[data-action="retry-search-guides"]').click();
    await page.waitForFunction(()=>!document.querySelector('#search-results .search-note'));
    assert.ok(await page.locator('#search-results .search-result').count()>=before);
    assert.equal(await page.evaluate(()=>window.EE_CHAPTERS.ready('all')),true);
    await page.close();
  });

  await run('章節下載失敗會說明並可重試',async()=>{
    const page=await ctx.newPage();
    let block=true;
    await page.route('**/chapters/digital-demb.js',r=>block?r.abort():r.continue());
    await page.goto(BASE+'/digital.html#lesson/demb/demb-ring');
    await page.locator('#main-content [role="alert"]').waitFor();
    assert.match(await page.locator('#main-content [role="alert"]').textContent(),/課程內容沒有載入成功/);
    assert.equal(await page.locator('#chapter-nav a').count(),8,'the rest of the page keeps working');
    block=false;
    await page.locator('button[data-action="retry-guides"]').click();
    await page.locator('.deep-section').first().waitFor();
    assert.ok((await page.locator('#lesson-interactive').count())===1,'the lesson mounts its interactive block after the retry');
    await page.close();
  });

  await run('下冊同樣分章：首頁只有索引，課節只下載該章',async()=>{
    const {page,fetched,errors}=await open(ctx,'lower.html#home');
    assert.deepEqual(fetched,['chapters/lower-index']);
    assert.equal(await page.locator('.subject-card').count(),6);
    await hop(page,'#lesson/inv3/inv3-svpwm','.deep-section');
    assert.deepEqual(fetched,['chapters/lower-index','chapters/lower-inv3']);
    await page.locator('#lesson-interactive .practice').waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
  });

  await run('上冊與中冊不受影響：不載入分章載入器的資料',async()=>{
    for(const f of ['index.html','middle.html']){
      const {page,fetched,errors}=await open(ctx,f+'#home');
      assert.deepEqual(fetched,[],f);
      assert.equal(await page.evaluate(()=>typeof window.EE_CHAPTERS),'undefined',f);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  });

  await run('沒有 chapters/ 的原始碼目錄：改為先載入四個原始檔',async()=>{
    const page=await ctx.newPage(),errors=[],fetched=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{const m=r.url().match(/\/(digital-[a-z]+-data)\.js/);if(m)fetched.push(m[1])});
    await page.route('**/chapters/**',r=>r.abort());
    for(const f of SOURCES)await page.route('**/'+f+'.js',r=>r.fulfill({contentType:'text/javascript; charset=utf-8',body:readFileSync(f+'.js','utf8')}));
    await page.goto(BASE+'/digital.html#lesson/demb/demb-ring');
    await page.locator('.deep-section').first().waitFor({timeout:20000});
    assert.deepEqual(fetched,SOURCES,'source files load in order');
    assert.equal(await page.evaluate(()=>window.EE_CHAPTERS.chunked),false);
    assert.equal(await page.locator('#chapter-nav a').count(),8);
    await hop(page,'#progress','#main-content h1');
    assert.match(await page.locator('#main-content').textContent(),/全部 183 張卡/);
    assert.deepEqual(errors,[]);
    await page.close();
  });
}finally{await browser.close()}
if(failures.length){console.error('FAILED:',failures.join(' | '));process.exit(1)}
console.log('PASS chapter loading chromium: index only on home, per-chapter fetch, due counts, partial search, search retry, retry, other volumes, fallback');

/* Browser regression for the learning loop: next step, pretest, self-explanation,
 * spaced review, page-guide self-rating, interleaved quiz, cheat sheet and mobile layout.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

const BASE=process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:4173';
const outDir='tests/screenshots';
await fs.mkdir(outDir,{recursive:true});
const browser=await chromium.launch({headless:true});
const failures=[];
async function run(label,fn){
  try{await fn();console.log('PASS',label)}
  catch(err){failures.push(label);console.error('FAIL',label,err.stack)}
}
async function go(page,route){
  await page.goto(BASE+'/'+route);
  await page.locator('#main-content h1').first().waitFor({timeout:20000});
}
async function noOverflow(page,label){
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,label+' horizontal overflow');
}

try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));

  await run('首頁「下一步」從第一章前測開始，並有四個學習入口',async()=>{
    await go(page,'index.html#home');
    assert.equal(await page.locator('#next-step').getAttribute('href'),'#pretest/ac');
    assert.equal(await page.locator('.learn-panel').count(),7);
    assert.equal(await page.locator('#learn-nav a').count(),7);
    assert.match(await page.locator('#side-mastery').textContent(),/整體掌握 0%/);
    await page.screenshot({path:outDir+'/learning-home.png'});
  });

  await run('前測不計分、完成後記錄並把下一步帶到第一節',async()=>{
    await go(page,'index.html#pretest/ac');
    for(let i=0;i<3;i++){
      await page.locator('[data-action="pre-answer"]').first().click();
      await page.locator('[data-action="pre-next"]').click();
    }
    await page.locator('.quiz-result h2',{hasText:'前測完成'}).waitFor();
    assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('ee.done.learn')).cards).length),0,'pretest must not schedule cards');
    assert.equal(await page.locator('#next-step').getAttribute('href'),'#lesson/ac/power');
  });

  await run('一句話解釋在預測／探索後才開放，儲存後重新整理仍在',async()=>{
    await go(page,'index.html#lesson/ac/power');
    assert.equal(await page.locator('#lesson-explain').getAttribute('data-locked'),'true');
    // This chapter is scenario-first: the lab is open from the start, and the first change unlocks the box.
    await page.locator('#lesson-interactive [data-knob="i"]').evaluate(el=>{el.value='-2';el.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.waitForFunction(()=>document.querySelector('#lesson-explain').dataset.locked==='false');
    await page.fill('#explain-text','因為被動符號約定下 p<0 代表送出能量，所以負功率不是儀表錯誤。');
    await page.locator('[data-action="save-explain"]').click();
    await page.reload();
    await page.locator('#lesson-explain').waitFor();
    assert.match(await page.locator('#explain-text').inputValue(),/被動符號約定/);
  });

  await run('標記完成把本節卡片排入今日複習，側欄顯示數量',async()=>{
    await go(page,'index.html#lesson/ac/power');
    await page.locator('[data-action="complete"]').click();
    const badge=Number(await page.locator('#learn-nav .nav-badge').textContent());
    assert.ok(badge>=2,'quiz + trap cards at least, got '+badge);
    assert.equal(await page.locator('#next-step').getAttribute('href'),'#lesson/ac/rms','a few new cards do not interrupt reading');
  });

  await run('今日複習：自評卡揭曉後三段自評，選擇題自動判分',async()=>{
    await go(page,'index.html#review');
    const before=Number(await page.locator('.review-stats strong').nth(1).textContent());
    for(let i=0;i<before;i++){
      if(await page.locator('[data-action="review-pick"]').count()){
        await page.locator('[data-action="review-pick"]').first().click();
        await page.locator('[data-action="review-next"]').click();
      }else{
        await page.keyboard.press('Space');
        await page.locator('.review-answer').waitFor();
        await page.keyboard.press('3');
      }
    }
    await page.locator('.review-empty h2',{hasText:'今天的複習完成了'}).waitFor();
    const recs=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('ee.done.learn')).cards));
    assert.ok(recs.every(r=>r.reps>=1&&r.due>Date.now()),'every rated card has a future due time');
    await page.screenshot({path:outDir+'/learning-review-done.png'});
  });

  await run('逐頁導讀「想過再揭曉」可自評並排程',async()=>{
    await go(page,'index.html#slide/3');
    await page.locator('.guide-check summary').click();
    await page.locator('[data-rate-card="check:3"] [data-grade="hard"]').click();
    await page.locator('[data-rate-card="check:3"] small',{hasText:'上次自評：模糊'}).waitFor();
    const rec=await page.evaluate(()=>JSON.parse(localStorage.getItem('ee.done.learn')).cards['check:3']);
    assert.equal(rec.stage,1);
    assert.ok(Math.abs(rec.due-rec.last-86400000)<5,'hard on a new card → 1 day');
  });

  await run('跨章混合測驗：10 題、相鄰題目來自不同章節',async()=>{
    await go(page,'index.html#mixed');
    const chapters=[];
    for(let i=0;i<10;i++){
      await page.locator('[data-action="mixed-answer"]').first().click();
      chapters.push((await page.locator('.quiz-card .pill').first().textContent()).split(' · ')[0]);
      await page.locator('[data-action="mixed-next"]').click();
    }
    await page.locator('.quiz-result h2',{hasText:'混合測驗完成'}).waitFor();
    for(let i=1;i<chapters.length;i++)assert.notEqual(chapters[i],chapters[i-1],'adjacent questions share a chapter: '+chapters.join(','));
  });

  await run('章末評量完成後步驟列顯示最佳分數',async()=>{
    await go(page,'index.html#quiz/ac');
    for(let i=0;i<6;i++){
      await page.locator('[data-action="quiz-answer"]').first().click();
      await page.locator('[data-action="quiz-next"]').click();
    }
    await go(page,'index.html#chapter/ac');
    assert.match(await page.locator('.step-chip').nth(3).textContent(),/最佳 \d\/6/);
    assert.match(await page.locator('.step-chip').nth(0).textContent(),/\d\/3/);
    assert.match(await page.locator('.step-chip').nth(2).textContent(),/1\/6 則/);
  });

  await run('條件速查卡：每節一列，並帶入我的解釋',async()=>{
    await go(page,'index.html#sheet/all');
    assert.equal(await page.locator('.sheet-table tbody tr').count(),38);
    assert.match(await page.locator('.sheet-note').first().textContent(),/被動符號約定/);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.sidebar').isVisible(),false,'print hides navigation');
    await page.emulateMedia({media:'screen'});
  });

  await run('中冊：獨立儲存、R2 逐頁讀圖可自評',async()=>{
    await go(page,'middle.html#slide/60');
    await page.locator('[data-rate-card="reading:60"] [data-grade="good"]').click();
    const mid=await page.evaluate(()=>JSON.parse(localStorage.getItem('ee.middle.done.learn')).cards['reading:60']);
    assert.equal(mid.stage,1);
    await go(page,'middle.html#path');
    assert.equal(await page.locator('.path-row').count(),7);
    assert.ok(await page.locator('a[href="workbench/buck-assessment.html"]').count()>=1);
    await go(page,'middle.html#sheet/mid-boost');
    assert.equal(await page.locator('.sheet-table tbody tr').count(),6);
  });

  await run('上冊與中冊的開放題：寫下答案、對照要點、自評後排入複習',async()=>{
    for(const [file,key] of [['index.html','ee.done.learn'],['middle.html','ee.middle.done.learn']]){
      await go(page,file+'#home');
      const before=await page.evaluate(k=>localStorage.getItem(k),key);
      const l=await page.evaluate(()=>{for(const c of window.EE_DATA.chapters)for(const x of c.lessons)if(x.open)return {c:c.id,id:x.id,n:x.open.length,first:x.open[0].id};return null});
      assert.ok(l,file+' has open questions');
      assert.equal(await page.evaluate(()=>window.EE_DATA.chapters.reduce((n,c)=>n+c.lessons.reduce((m,x)=>m+(x.open?x.open.length:0),0),0)),28,file+' open question count');
      await go(page,`${file}#lesson/${l.c}/${l.id}`);
      const items=page.locator('#lesson-open .open-item');
      assert.equal(await items.count(),l.n,file+' lesson shows its open questions');
      const first=items.first();
      assert.equal(await first.locator('.open-result').isHidden(),true,'answer hidden before writing');
      await first.locator('textarea').fill('我的答案');
      await first.locator('[data-action="open-reveal"]').click();
      await first.locator('.open-result').waitFor();
      assert.ok((await first.locator('.open-result .open-keys li').count())>=3,'key points listed');
      await first.locator('.open-result .grade-hard').click();
      const stored=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}').cards||{},key);
      assert.ok(stored[`open:${l.id}:${l.first}`],file+' self-grade scheduled the open card');
      await noOverflow(page,file+' open questions');
      // Leave the stored progress as the following cases expect it.
      await page.evaluate(([k,v])=>{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)},[key,before]);
    }
    assert.deepEqual(errors,[]);
  });

  await run('先動手再讀：情境題在第一個畫面，猜完直接做實驗，解釋在後面',async()=>{
    const phone=await browser.newContext({viewport:{width:390,height:844}});
    const pp=await phone.newPage();const perr=[];pp.on('pageerror',err=>perr.push(err.message));
    try{
      // Every scenario-first lesson has a lab to verify with, and the chapter list shows its question.
      await go(pp,'index.html#chapter/ac');
      const hooked=await pp.evaluate(()=>window.EE_DATA.chapters.flatMap(c=>c.lessons.filter(l=>l.hook).map(l=>({c:c.id,id:l.id,teaser:l.hook.teaser,lab:!!window.EE_INTERACTIVE.catalog[l.id]}))));
      assert.equal(hooked.length,38);assert.ok(hooked.every(h=>h.lab),'each scenario-first lesson has a lab');
      assert.match(await pp.locator('.lesson-row').first().textContent(),new RegExp(hooked[0].teaser.slice(0,8)));
      await go(pp,'index.html#lesson/ac/rms');
      const pos=await pp.evaluate(()=>{const y=s=>document.querySelector(s).getBoundingClientRect().top+scrollY;
        const why=[...document.querySelectorAll('.reading-block h2')].find(h=>h.textContent==='原來是這樣');
        return {choice:y('#lesson-hook .quiz-choice'),lastChoice:[...document.querySelectorAll('#lesson-hook .quiz-choice')].pop().getBoundingClientRect().bottom+scrollY,lab:y('#lesson-interactive'),why:why.getBoundingClientRect().top+scrollY,vh:innerHeight,old:[...document.querySelectorAll('h2')].some(h=>h.textContent==='先理解物理現象')}});
      assert.ok(pos.lastChoice<pos.vh,'all three choices are on the first screen');
      assert.ok(pos.choice<pos.lab&&pos.lab<pos.why,'order is question, lab, explanation');
      assert.equal(pos.old,false);
      // The answer-first lead is not shown above the question.
      const lead=await pp.evaluate(()=>window.EE_DATA.chapters[0].lessons.find(l=>l.id==='rms').lead);
      assert.ok(!(await pp.locator('.lesson-header').textContent()).includes(lead));
      // The lab is usable straight away: chart shown, no prediction gate, explanation box unlocked.
      assert.equal(await pp.locator('#lesson-interactive').getAttribute('data-learning-state'),'OPEN');
      assert.equal(await pp.locator('#lesson-interactive .interactive-chart-placeholder').count(),0);
      assert.equal(await pp.locator('#lesson-interactive .interactive-prediction').isHidden(),true);
      assert.equal(await pp.locator('#lesson-explain').getAttribute('data-locked'),'true','the explanation box waits until the learner has tried something');
      // Guess, then the answer and what to try appear; a second tap changes nothing.
      assert.equal(await pp.locator('.hook-after').count(),0);
      await pp.locator('#lesson-hook .quiz-choice').first().click();
      await pp.locator('.hook-after').waitFor();
      assert.match(await pp.locator('.hook-try').textContent(),/動手驗證/);
      assert.equal(await pp.locator('#lesson-hook .quiz-choice:disabled').count(),3);
      assert.equal(await pp.locator('#lesson-hook .quiz-choice.correct').count(),1);
      // The lab was not rebuilt by the guess, and still responds.
      const rmsBefore=await pp.locator('#lesson-interactive .interactive-metric strong').first().textContent();
      await pp.locator('#lesson-interactive [data-knob="vp"]').evaluate(el=>{el.value='160';el.dispatchEvent(new Event('input',{bubbles:true}))});
      const rmsAfter=await pp.locator('#lesson-interactive .interactive-metric strong').first().textContent();
      assert.notEqual(rmsBefore,rmsAfter);assert.match(rmsAfter,/113\.1/);
      assert.equal(await pp.locator('#lesson-interactive').getAttribute('data-learning-state'),'EXPLORING');
      await pp.waitForFunction(()=>document.querySelector('#lesson-explain').dataset.locked==='false');
      await pp.locator('#lesson-interactive .interactive-reset').click();
      assert.equal(await pp.locator('#lesson-interactive').getAttribute('data-learning-state'),'OPEN');
      assert.equal(await pp.locator('#lesson-interactive .interactive-chart-placeholder').count(),0);
      // The next lesson's question closes the page and leads on.
      const next=pp.locator('.hook-next');
      assert.match(await next.textContent(),new RegExp(hooked[2].teaser.slice(0,8)));
      await noOverflow(pp,'scenario-first lesson');
      await next.click();
      await pp.waitForFunction(t=>location.hash==='#lesson/ac/pqs'&&document.querySelector('.lesson-lead').textContent===t,hooked[2].teaser);
      assert.equal(await pp.locator('.hook-after').count(),0,'a new lesson starts unanswered');
      // The teaser chain crosses chapters and stops at the last lesson of the volume.
      const open=async h=>{await go(pp,'index.html#lesson/'+h.c+'/'+h.id);
        await pp.waitForFunction(t=>document.querySelector('.lesson-lead')?.textContent===t,h.teaser)};
      await open(hooked[5]);assert.equal(hooked[5].id,'thd');
      assert.ok((await pp.locator('.hook-next').textContent()).includes(hooked[6].teaser));
      await open(hooked[37]);assert.equal(hooked[37].id,'adc');
      assert.equal(await pp.locator('.hook-next').count(),0);
      // Every scenario-first lesson of the volume: the three choices fit on the first phone screen.
      for(const h of hooked){
        await open(h);
        const fit=await pp.evaluate(()=>({bottom:[...document.querySelectorAll('#lesson-hook .quiz-choice')].pop().getBoundingClientRect().bottom+scrollY,vh:innerHeight,state:document.querySelector('#lesson-interactive').dataset.learningState}));
        assert.ok(fit.bottom<fit.vh,h.id+' choices end at '+Math.round(fit.bottom)+' px, past the first screen');
        assert.equal(fit.state,'OPEN',h.id+' lab opens unlocked');
        await noOverflow(pp,h.id);
      }
      // The middle volume is scenario-first too: same checks for each of its lessons.
      await go(pp,'middle.html#home');
      const mid=await pp.evaluate(()=>window.EE_DATA.chapters.flatMap(c=>c.lessons.map(l=>({c:c.id,id:l.id,teaser:l.hook&&l.hook.teaser,lab:!!window.EE_INTERACTIVE.catalog[l.id]}))));
      assert.equal(mid.length,34);assert.ok(mid.every(h=>h.teaser&&h.lab),'every middle lesson has a scenario question and a lab');
      for(const h of mid){
        await go(pp,'middle.html#lesson/'+h.c+'/'+h.id);
        await pp.waitForFunction(t=>document.querySelector('.lesson-lead')?.textContent===t,h.teaser);
        const fit=await pp.evaluate(()=>({bottom:[...document.querySelectorAll('#lesson-hook .quiz-choice')].pop().getBoundingClientRect().bottom+scrollY,vh:innerHeight,state:document.querySelector('#lesson-interactive').dataset.learningState}));
        assert.ok(fit.bottom<fit.vh,h.id+' choices end at '+Math.round(fit.bottom)+' px, past the first screen');
        assert.equal(fit.state,'OPEN',h.id+' lab opens unlocked');
        await noOverflow(pp,h.id);
      }
      // The digital and lower volumes load a chapter at a time: the teaser comes from the chapter stub, the card from the loaded chapter.
      for(const [vol,count] of [['digital',78],['lower',45]]){
        await go(pp,vol+'.html#home');
        const ls=await pp.evaluate(()=>window.EE_DATA.chapters.flatMap(c=>c.lessons.map(l=>({c:c.id,id:l.id,teaser:l.hook&&l.hook.teaser}))));
        assert.equal(ls.length,count);assert.ok(ls.every(h=>h.teaser),'every '+vol+' lesson stub carries its teaser');
        for(const h of ls){
          await go(pp,vol+'.html#lesson/'+h.c+'/'+h.id);
          await pp.waitForFunction(t=>document.querySelector('.lesson-lead')?.textContent===t&&document.querySelectorAll('#lesson-hook .quiz-choice').length===3,h.teaser);
          const fit=await pp.evaluate(()=>({bottom:[...document.querySelectorAll('#lesson-hook .quiz-choice')].pop().getBoundingClientRect().bottom+scrollY,vh:innerHeight,
            lab:!!document.querySelector('#lesson-interactive'),note:document.querySelector('.hook-note').textContent}));
          assert.ok(fit.bottom<fit.vh,h.id+' choices end at '+Math.round(fit.bottom)+' px, past the first screen');
          assert.equal(fit.note,fit.lab?'不計分。猜完再往下做實驗。':'不計分。猜完再往下讀。',h.id+' note matches whether the lesson has a lab');
          await noOverflow(pp,h.id);
        }
      }
      // A lesson without a lab points into the reading instead of a lab.
      await go(pp,'digital.html#lesson/dctl/dctl-timing');
      await pp.locator('#lesson-hook .quiz-choice').first().click();
      assert.equal(await pp.locator('.hook-try strong').textContent(),'接著看：');
      assert.equal(await pp.locator('#lesson-interactive').count(),0);
      assert.deepEqual(perr,[]);
    }finally{await phone.close()}
  });

  await run('故事線：首頁站別、章節站卡、每章最後一節的完成卡',async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    const sp=await ctx.newPage();const serr=[];sp.on('pageerror',e=>serr.push(e.message));
    try{
      for(const [page,count,lastChapter,lastLesson,nextVolume] of [['index.html',7,'analog','analog-control','./middle.html'],['middle.html',7,null,null,'./lower.html'],['lower.html',6,null,null,'./digital.html'],['digital.html',8,null,null,null]]){
        await go(sp,page+'#home');
        await sp.locator('#storyline').waitFor();
        assert.equal(await sp.locator('#storyline .story-row').count(),count,page+' stations');
        // Nothing read yet: the first station is the current one and shows its problem.
        assert.equal(await sp.locator('#storyline .story-row.now').count(),1);
        assert.ok((await sp.locator('#storyline .story-row').first().getAttribute('class')).includes('now'));
        assert.ok((await sp.locator('#storyline .story-row.now em').textContent()).includes('你在這裡'));
        await noOverflow(sp,page+' storyline');
        const info=await sp.evaluate(()=>{const cs=window.EE_DATA.chapters;const c=cs[0],last=cs[cs.length-1];return {c0:c.id,l0:c.lessons[0].id,end0:c.lessons[c.lessons.length-1].id,c1:cs[1].id,cl:last.id,ll:last.lessons[last.lessons.length-1].id}});
        // Chapter page: the station card.
        await go(sp,page+'#chapter/'+info.c0);
        await sp.locator('.story-card').waitFor();
        assert.ok((await sp.locator('.story-card .story-kicker').textContent()).includes('第 1 站，共 '+count+' 站'));
        // A lesson in the middle of a chapter has no end card; the chapter's last lesson has one that leads to the next chapter.
        await go(sp,page+'#lesson/'+info.c0+'/'+info.l0);
        await sp.locator('.lesson-bottom').waitFor();
        assert.equal(await sp.locator('.story-end').count(),0);
        await go(sp,page+'#lesson/'+info.c0+'/'+info.end0);
        await sp.waitForFunction(i=>location.hash.endsWith(i)&&document.querySelector('.story-end'),info.end0);
        assert.equal(await sp.locator('.story-end .story-next').getAttribute('href'),'#chapter/'+info.c1);
        await noOverflow(sp,page+' station end');
        // The volume's last lesson closes the volume and points at the next one, if any.
        await go(sp,page+'#lesson/'+info.cl+'/'+info.ll);
        await sp.waitForFunction(i=>location.hash.endsWith(i)&&document.querySelector('.story-end .story-done'),info.ll);
        assert.equal(await sp.locator('.story-end .story-next').count(),0);
        const link=sp.locator('.story-end .story-done a');
        if(nextVolume)assert.equal(await link.getAttribute('href'),nextVolume);else assert.equal(await link.count(),0);
      }
      // Finishing a chapter moves "你在這裡" to the next station.
      await go(sp,'index.html#home');
      const first=await sp.evaluate(()=>window.EE_DATA.chapters[0].lessons.map(l=>l.id));
      for(const id of first){await go(sp,'index.html#lesson/ac/'+id);await sp.waitForFunction(i=>location.hash.endsWith(i)&&document.querySelector('[data-action="complete"]'),id);await sp.locator('[data-action="complete"]').click()}
      await go(sp,'index.html#home');
      await sp.locator('#storyline .story-row.done').first().waitFor();
      assert.equal(await sp.locator('#storyline .story-row.done').count(),1);
      assert.ok((await sp.locator('#storyline .story-row').nth(1).getAttribute('class')).includes('now'));
      assert.deepEqual(serr,[]);
    }finally{await ctx.close()}
  });

  await run('手機 390px：路徑、複習、速查卡、混合測驗不橫向溢位',async()=>{
    const m=await browser.newPage({viewport:{width:390,height:844}});
    for(const r of ['index.html#path','index.html#review','index.html#sheet/all','index.html#mixed','index.html#chapter/ac','middle.html#path']){
      await go(m,r);await noOverflow(m,r);
    }
    await m.screenshot({path:outDir+'/learning-mobile.png',fullPage:true});
    await m.close();
  });

  await run('損壞的本機紀錄不會讓網站停止',async()=>{
    await page.evaluate(()=>localStorage.setItem('ee.done.learn','{not json'));
    await go(page,'index.html#review');
    assert.match(await page.locator('#main-content h1').textContent(),/今日複習/);
  });

  assert.deepEqual(errors,[],'page errors: '+errors.join(' | '));
}finally{
  await browser.close();
}
if(failures.length){console.error('learning-smoke failures:',failures);process.exit(1)}
console.log('learning-smoke: all checks passed');

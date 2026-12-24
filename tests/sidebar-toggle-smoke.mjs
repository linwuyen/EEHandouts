/* Browser regression for the sidebar button and the text scale.
 * Wide screens: the top-bar button hides the sidebar and the choice survives a reload.
 * Narrow screens: the same button still opens the drawer, whatever was chosen on a wide one.
 * The top bar stays on one line, inside the window, at every width.
 * Run against a local static server (PLAYWRIGHT_BASE_URL, default http://127.0.0.1:4173).
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const BASE=process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const failures=[];
async function run(label,fn){
  try{await fn();console.log('PASS',label)}
  catch(err){failures.push(label);console.error('FAIL',label,err.stack)}
}
async function open(ctx,route){
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(BASE+'/'+route);
  await page.locator('#main-content h1').first().waitFor({timeout:20000});
  return {page,errors};
}
const state=page=>page.evaluate(()=>{
  const b=document.querySelector('#menu-toggle'),s=document.querySelector('#sidebar').getBoundingClientRect();
  return {expanded:b.getAttribute('aria-expanded'),label:b.getAttribute('aria-label'),
    sidebarOnScreen:s.width>0&&s.right>0&&s.left<innerWidth,
    workspaceLeft:Math.round(document.querySelector('.workspace').getBoundingClientRect().left),
    stored:localStorage.getItem('ee.sidebar')};
});
/* Every visible top-bar control sits inside the bar, on one line, without covering its neighbour. */
const topbarProblems=page=>page.evaluate(()=>{
  const bar=document.querySelector('.topbar').getBoundingClientRect(),out=[];
  const boxes=[...document.querySelectorAll('.top-left>*,.top-actions>*')].filter(e=>e.getClientRects().length)
    .map(e=>({name:e.id||e.className||e.tagName,r:e.getBoundingClientRect()}));
  boxes.forEach((b,i)=>{
    if(b.r.right>bar.right+1||b.r.left<bar.left-1)out.push(b.name+' outside bar');
    if(b.r.height>52)out.push(b.name+' wrapped');
    if(i&&b.r.width&&boxes[i-1].r.width&&b.r.left<boxes[i-1].r.right-1)out.push(b.name+' overlaps '+boxes[i-1].name);
  });
  const spill=document.documentElement.scrollWidth-innerWidth;
  if(spill>0)out.push('page scrolls sideways by '+spill+'px');
  return out;
});

try{
  await run('wide: button hides the sidebar, reload keeps it hidden, button brings it back',async()=>{
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});
    const {page,errors}=await open(ctx,'index.html#home');
    let s=await state(page);
    assert.equal(await page.locator('#menu-toggle').isVisible(),true,'button shows on a wide screen');
    assert.deepEqual([s.expanded,s.label,s.sidebarOnScreen],['true','收起側欄',true]);
    assert.ok(s.workspaceLeft>200,'content starts to the right of the sidebar');

    await page.locator('#menu-toggle').click();
    s=await state(page);
    assert.deepEqual([s.expanded,s.label,s.sidebarOnScreen,s.workspaceLeft,s.stored],['false','展開側欄',false,0,'hidden']);

    await page.reload();
    await page.locator('#main-content h1').first().waitFor();
    s=await state(page);
    assert.deepEqual([s.expanded,s.sidebarOnScreen,s.workspaceLeft],['false',false,0],'hidden after reload');

    await page.goto(BASE+'/middle.html#home');
    await page.locator('#main-content h1').first().waitFor();
    assert.equal((await state(page)).sidebarOnScreen,false,'the choice carries to the other volumes');

    await page.locator('#menu-toggle').click();
    s=await state(page);
    assert.deepEqual([s.expanded,s.label,s.sidebarOnScreen,s.stored],['true','收起側欄',true,'shown']);
    assert.deepEqual(errors,[]);
    await ctx.close();
  });

  await run('narrow: a sidebar hidden on a wide screen still opens as a drawer',async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>{try{localStorage.setItem('ee.sidebar','hidden')}catch(err){}});
    const {page,errors}=await open(ctx,'index.html#home');
    let s=await state(page);
    assert.deepEqual([s.expanded,s.label,s.sidebarOnScreen],['false','開啟章節目錄',false]);
    await page.locator('#menu-toggle').click();
    await page.waitForFunction(()=>document.querySelector('#sidebar').getBoundingClientRect().left>=0);
    s=await state(page);
    assert.deepEqual([s.expanded,s.sidebarOnScreen,s.stored],['true',true,'hidden'],'drawer opens; the wide-screen choice is untouched');
    await page.keyboard.press('Escape');
    assert.equal((await state(page)).expanded,'false');
    assert.deepEqual(errors,[]);
    await ctx.close();
  });

  await run('resizing from wide to narrow and back keeps button and sidebar in step',async()=>{
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});
    const {page}=await open(ctx,'index.html#home');
    await page.locator('#menu-toggle').click();
    await page.setViewportSize({width:700,height:900});
    await page.waitForFunction(()=>document.querySelector('#menu-toggle').getAttribute('aria-label')==='開啟章節目錄');
    assert.equal((await state(page)).expanded,'false');
    await page.setViewportSize({width:1440,height:900});
    await page.waitForFunction(()=>document.querySelector('#menu-toggle').getAttribute('aria-label')==='展開側欄');
    const s=await state(page);
    assert.deepEqual([s.expanded,s.sidebarOnScreen],['false',false]);
    await ctx.close();
  });

  await run('top bar stays on one line at every width, sidebar shown or hidden',async()=>{
    for(const route of ['index.html#lesson/ac/power','middle.html#home','digital.html#home']){
      for(const hidden of [false,true]){
        const ctx=await browser.newContext({viewport:{width:1440,height:700}});
        await ctx.addInitScript(h=>{try{localStorage.setItem('ee.sidebar',h?'hidden':'shown')}catch(err){}},hidden);
        const {page}=await open(ctx,route);
        for(const width of [320,390,620,880,900,1024,1120,1280,1366,1440,1600,1660,1720,1920,2000]){
          await page.setViewportSize({width,height:700});
          assert.deepEqual(await topbarProblems(page),[],route+' at '+width+'px, sidebar '+(hidden?'hidden':'shown'));
        }
        await ctx.close();
      }
    }
  });

  await run('text is larger: body copy and the smallest labels',async()=>{
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});
    const {page}=await open(ctx,'index.html#lesson/ac/power');
    const sizes=await page.evaluate(()=>{
      const px=sel=>parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
      return {scale:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')),
        body:px('body'),paragraph:px('.reading-block p'),sidebar:px('.side-home'),button:px('.btn')};
    });
    assert.ok(sizes.scale>1,'the page declares a text scale above 1');
    assert.ok(Math.abs(sizes.body-15*sizes.scale)<0.01,'body text follows the scale');
    assert.ok(sizes.paragraph>=16.5,'lesson paragraphs are at least 16.5px, got '+sizes.paragraph);
    assert.ok(sizes.button>=13.5,'buttons are at least 13.5px, got '+sizes.button);
    assert.ok(sizes.sidebar>=15,'sidebar entries are at least 15px, got '+sizes.sidebar);
    await ctx.close();
  });
}finally{await browser.close()}
if(failures.length){console.error('FAILED:',failures.join(' | '));process.exit(1)}
console.log('PASS sidebar toggle chromium: hide and restore, persistence, drawer on narrow screens, one-line top bar, larger text');

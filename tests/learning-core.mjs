/* Node regression for learning-core.js: scheduler ladder, queue limits, interleaving
 * and card extraction from the committed course data (no browser). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// package.json is "type": "module", so the browser UMD file registers on globalThis.
await import('../learning-core.js');
const L=globalThis.EE_LEARN;
const DAY=L.DAY_MS, T0=Date.UTC(2026,11,6,1,0,0);

// Same ladder as the workbench formal assessments.
const wb=readFileSync('workbench/assets/learning/learning-assessment.js','utf8');
assert.match(wb,/RETENTION_INTERVALS_MS = \[DAY_MS, 7 \* DAY_MS, 30 \* DAY_MS, 90 \* DAY_MS\]/,'workbench ladder changed: keep learning-core in sync');
assert.deepEqual(L.RETENTION_INTERVALS_MS,[DAY,7*DAY,30*DAY,90*DAY]);

// good climbs 1→4 with 1/7/30/90-day waits and stays at 90 days.
let r=null;
[[1,DAY],[2,7*DAY],[3,30*DAY],[4,90*DAY],[4,90*DAY]].forEach(([stage,wait],i)=>{
  const now=T0+i*1000;r=L.schedule(r,'good',now);
  assert.equal(r.stage,stage);assert.equal(r.due-now,wait);
});
assert.equal(r.reps,5);assert.equal(r.lapses,0);
// again resets to relearning in 10 minutes and counts a lapse only after learning.
const lapsed=L.schedule(r,'again',T0);
assert.equal(lapsed.stage,0);assert.equal(lapsed.due-T0,10*60*1000);assert.equal(lapsed.lapses,1);
assert.equal(L.schedule(null,'again',T0).lapses,0,'first miss is not a lapse');
// hard steps down one stage but never below the 1-day interval.
assert.equal(L.schedule({stage:3},'hard',T0).stage,2);
assert.equal(L.schedule(null,'hard',T0).stage,1);
assert.equal(L.schedule(null,'hard',T0).due-T0,DAY);
assert.throws(()=>L.schedule(null,'easy',T0));
// schedule is pure.
const frozen=Object.freeze({stage:2,reps:3,lapses:0,introduced:T0});
L.schedule(frozen,'good',T0);

// Mastery counts unseen cards as zero; "mastered" means stage ≥ 3.
assert.equal(L.mastery(['a','b'],{a:{stage:4}}),0.5);
assert.equal(L.masteredCount(['a','b','c'],{a:{stage:3},b:{stage:2},c:{stage:4}}),2);
assert.equal(L.mastery([],{}),0);

// Queue: due reviews oldest first; new cards limited per day, counting today's new ratings.
const cards=Array.from({length:30},(_,i)=>({id:'c'+i}));
const records={};
cards.forEach((c,i)=>{records[c.id]={stage:0,reps:0,introduced:T0+i}});
records.c0={stage:2,reps:2,due:T0-5};records.c1={stage:1,reps:1,due:T0-50};records.c2={stage:1,reps:1,due:T0+DAY};
let q=L.queue(cards,records,{},T0);
assert.deepEqual(q.due.map(c=>c.id),['c1','c0']);
assert.equal(q.fresh.length,L.NEW_PER_DAY);assert.equal(q.freshWaiting,27-L.NEW_PER_DAY);
q=L.queue(cards,records,{newDay:L.dayKey(T0),newCount:15},T0);
assert.equal(q.fresh.length,L.NEW_PER_DAY-15);
q=L.queue(cards,records,{newDay:'1999-1-1',newCount:15},T0);
assert.equal(q.fresh.length,L.NEW_PER_DAY,'yesterday\'s count does not carry over');

// Store: persistence, introduce is idempotent, corrupted storage starts empty, notes are trimmed.
const mem={};const storage={getItem:k=>k in mem?mem[k]:null,setItem:(k,v)=>{mem[k]=String(v)}};
const s=L.createStore(storage,'k');
assert.equal(s.introduce(['x','y'],T0),2);assert.equal(s.introduce(['x'],T0),0);
s.rate('x','good',T0);
assert.equal(L.createStore(storage,'k').records().x.stage,1,'persisted');
assert.equal(JSON.parse(mem.k).meta.newCount,1);
s.note('les','  因為……所以……  ',T0);assert.equal(s.data.notes.les.text,'因為……所以……');
s.note('les','',T0);assert.equal(s.data.notes.les,undefined);
assert.equal(JSON.parse(mem.k).meta.log[L.dayKey(T0)],1,'activity log counts ratings per day');
const log={};[0,1,2,4].forEach(k=>{log[L.dayKey(T0-k*DAY)]=3});
assert.equal(L.streak(log,T0),3,'streak counts back from today until a gap');
assert.equal(L.streak({[L.dayKey(T0-DAY)]:1},T0),1,'an empty today does not break yesterday\'s streak');
assert.equal(L.streak({},T0),0);
mem.bad='{oops';assert.deepEqual(L.createStore(storage,'bad').records(),{});
mem.arr='{"cards":[1,2]}';assert.deepEqual(L.createStore(storage,'arr').records(),{});

// Interleaving: no two adjacent items from the same group while groups remain.
const items=[];['A','B','C','D'].forEach(g=>{for(let i=0;i<5;i++)items.push({g,i})});
const mix=L.interleave(items,x=>x.g,10,42);
assert.equal(mix.length,10);
for(let i=1;i<mix.length;i++)assert.notEqual(mix[i].g,mix[i-1].g);
assert.deepEqual(L.interleave(items,x=>x.g,10,42),mix,'deterministic for a seed');

// Card extraction from the real course data.
function load(files,extra){
  const ctx={window:{},location:{search:extra||''},URLSearchParams};
  files.forEach(f=>runInNewContext(readFileSync(f,'utf8'),ctx));
  return ctx.window;
}
const up=load(['data.js','upper-page-guides.js']);
const upperCards=L.buildCards(up.EE_DATA,up.EE_UPPER_PAGE_GUIDES,{});
const kinds=k=>upperCards.filter(c=>c.kind===k).length;
assert.equal(kinds('quiz'),38);assert.equal(kinds('trap'),38);
assert.equal(kinds('check'),104);assert.equal(kinds('pitfall'),104);
assert.ok(kinds('formula')>=250,'formula cards: '+kinds('formula'));
assert.equal(new Set(upperCards.map(c=>c.id)).size,upperCards.length,'unique card ids');
const lessonIds=new Set(up.EE_DATA.chapters.flatMap(c=>c.lessons.map(l=>l.id)));
upperCards.forEach(c=>{
  assert.ok(c.front&&c.back,'card text: '+c.id);
  assert.ok(c.chapter,'chapter for '+c.id);
  if(c.lesson)assert.ok(lessonIds.has(c.lesson),'lesson exists: '+c.id);
  if(c.kind==='quiz')assert.ok(c.correct>=0&&c.correct<c.choices.length);
});
// Every upper lesson has at least its quiz and trap card.
lessonIds.forEach(id=>assert.ok(upperCards.filter(c=>c.lesson===id).length>=2,id));

const mid=load(['middle-data.js','middle-slide-text.js','middle-page-guides.js','middle-r2-power.js','middle-r2-control.js','middle-r2-flyback.js','middle-edition.js']);
const sections=mid.EE_DATA.readingSections;
const midCards=L.buildCards(mid.EE_DATA,mid.EE_PAGE_GUIDES,{
  readings:mid.EE_DATA.readings,
  sectionForPage:p=>{const s=sections.find(x=>x[0]<=p&&p<=x[1]);return s?'sec-'+s[0]:null}
});
assert.equal(midCards.filter(c=>c.kind==='quiz').length,34);
assert.equal(midCards.filter(c=>c.kind==='check').length,50);
const readingCards=midCards.filter(c=>c.kind==='reading');
assert.equal(readingCards.length,Object.keys(mid.EE_DATA.readings).length);
assert.ok(readingCards.every(c=>/^sec-\d+$/.test(c.chapter)),'every R2 reading card belongs to a section');

const dig=load(['digital-data.js','digital-control-data.js','digital-measure-data.js']);
const digCards=L.buildCards(dig.EE_DATA,{},{});
const openCards=digCards.filter(c=>c.kind==='open');
assert.equal(openCards.length,13,'digital open-question cards');
assert.equal(L.KIND_LABELS.open,'開放題');
assert.equal(new Set(digCards.map(c=>c.id)).size,digCards.length,'unique digital card ids');
openCards.forEach(c=>{
  assert.ok(/^open:[a-z-]+:[a-z0-9-]+$/.test(c.id),c.id);
  assert.ok(c.front&&c.back&&c.lesson&&c.chapter&&c.keys.length>=3,'open card fields: '+c.id);
});
// Malformed items are skipped instead of producing empty cards.
assert.equal(L.buildCards({chapters:[{id:'x',lessons:[{id:'y',open:[{id:'a',q:'',a:'b'},null,{q:'q',a:'a'}]}]}]},{},{}).filter(c=>c.kind==='open').length,0);

console.log('PASS learning core:',JSON.stringify({upper:upperCards.length,middle:midCards.length,readings:readingCards.length,digitalOpen:openCards.length}));

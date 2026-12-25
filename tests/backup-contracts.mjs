/* Node regression: multi-tab safe store, record merging, choice order and backup planning. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
await import('../learning-core.js');
await import('../backup.js');
const L=globalThis.EE_LEARN,B=globalThis.EE_BACKUP,T0=Date.UTC(2026,11,6,1,0,0);
function memory(init={}){
  const m=new Map(Object.entries(init));
  return {m,fail:null,get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.has(k)?m.get(k):null,
    setItem(k,v){if(this.fail&&this.fail(k))throw new Error('quota');m.set(k,String(v))},removeItem:k=>m.delete(k)};
}
const json=(s,k)=>JSON.parse(s.getItem(k));

// Two stores = two tabs opened before either one saved.
{
  const s=memory(),a=L.createStore(s,'k'),b=L.createStore(s,'k');
  a.rate('a','good',T0);b.rate('b','again',T0+1);a.note('n','因為',T0+2);b.setPretest('c',2,3,T0+3);
  b.update(d=>{d.meta.quiz={ac:{score:1,total:2,best:1,at:T0}}});a.introduce(['d'],T0+4);
  const d=json(s,'k');
  assert.deepEqual(Object.keys(d.cards).sort(),['a','b','d']);
  assert.equal(d.notes.n.text,'因為');assert.equal(d.pretest.c.score,2);assert.equal(d.meta.quiz.ac.best,1);
  assert.equal(d.meta.newCount,2,'daily new-card count includes both tabs');
  b.note('n','',T0+5);assert.equal(json(s,'k').notes.n,undefined,'a cleared note stays cleared');
  s.removeItem('k');a.reload();assert.deepEqual(a.records(),{},'cleared storage is not resurrected');
}
// A failed write is reported, kept in memory, and merged once storage works again.
{
  const s=memory(),seen=[],a=L.createStore(s,'k',ok=>seen.push(ok)),b=L.createStore(s,'k');
  s.fail=()=>true;a.rate('a','good',T0);s.fail=null;
  b.rate('b','good',T0+1);a.rate('c','good',T0+2);
  assert.deepEqual(seen,[false,true]);
  assert.deepEqual(Object.keys(json(s,'k').cards).sort(),['a','b','c']);
}
// A note cleared while storage is full stays cleared, unless another tab wrote a newer one.
{
  const s=memory(),a=L.createStore(s,'k'),b=L.createStore(s,'k');
  a.note('x','old',T0);a.note('y','old',T0);
  s.fail=()=>true;a.note('x','',T0+1);a.note('y','',T0+1);s.fail=null;
  b.note('y','newer',T0+2);a.rate('c','good',T0+3);
  assert.deepEqual(json(s,'k').notes,{y:{text:'newer',at:T0+2}});assert.ok(json(s,'k').cards.c);
}
// An unreadable record is set aside before it is replaced.
{
  const s=memory({k:'{oops'}),a=L.createStore(s,'k');a.rate('a','good',T0);
  assert.equal(s.getItem('k.corrupt'),'{oops');assert.ok(json(s,'k').cards.a);
}
// Merge: newest rating/note wins in either order, best score survives, junk is normalised.
{
  const x={cards:{q:{stage:3,reps:3,due:9,last:100,lastGrade:'good'}},notes:{n:{text:'old',at:1}},meta:{quiz:{c:{score:5,total:6,best:5,at:1}},log:{'2026-12-1':4},newDay:'2026-12-1',newCount:4}};
  const y={cards:{q:{stage:0,reps:4,due:5,last:200,lastGrade:'again'}},notes:{n:{text:'new',at:2}},meta:{quiz:{c:{score:2,total:6,best:2,at:2}},log:{'2026-12-1':2,'2026-12-2':1},newDay:'2026-12-2',newCount:1}};
  for(const m of [L.mergeLearn(x,y),L.mergeLearn(y,x)]){
    assert.equal(m.cards.q.stage,0);assert.equal(m.notes.n.text,'new');
    assert.equal(m.meta.quiz.c.score,2);assert.equal(m.meta.quiz.c.best,5);
    assert.deepEqual(m.meta.log,{'2026-12-1':4,'2026-12-2':1});assert.equal(m.meta.newDay,'2026-12-2');assert.equal(m.meta.newCount,1);
  }
  const html='<img src=x onerror=alert(1)>';
  const bad=L.mergeLearn({},JSON.parse(JSON.stringify({cards:{q:{stage:html,reps:html,lapses:html,due:html,lastGrade:html},z:3},pretest:{c:{score:html,total:html}},meta:{quiz:{c:{score:html,best:html}},log:{[html]:1,'2026-1-1':html},newDay:html}})));
  assert.equal(JSON.stringify(bad).includes('<img'),false,'imported numbers cannot carry markup');
  assert.deepEqual(Object.keys(bad.cards),['q']);
}
// Choice order: a stable permutation whose first place is evenly spread.
{
  assert.deepEqual(L.choiceOrder('quiz:x',3,7),L.choiceOrder('quiz:x',3,7));
  const first=[0,0,0];
  for(let i=0;i<3000;i++){const o=L.choiceOrder('quiz:x',3,i);assert.deepEqual([...o].sort(),[0,1,2]);first[o.indexOf(1)]++}
  assert.ok(first.every(n=>n>850&&n<1150),'positions of one choice: '+first);
}
// Backup: round trip, merge, workbench protection, bad files, rollback.
{
  const v5='{"schema":"circuit-learning-state","version":5}';
  const s=memory({'ee.done':'["power"]','ee.middle.done':'["m"]','ee.digital.exercises':'{"e":true}','circuit-learning-state-v5':v5,'ee.theme':'dark','other-site':'x'});
  L.createStore(s,'ee.done.learn').rate('quiz:power','good',T0);
  const text=JSON.stringify(B.create(s,T0)),values=B.read(text);
  assert.deepEqual(Object.keys(values).sort(),['circuit-learning-state-v5','ee.digital.exercises','ee.done','ee.done.learn','ee.middle.done']);
  const fresh=memory();B.apply(B.plan(values,fresh),fresh);
  assert.deepEqual(json(fresh,'ee.done'),['power']);assert.equal(json(fresh,'ee.done.learn').cards['quiz:power'].stage,1);
  assert.equal(fresh.getItem('circuit-learning-state-v5'),v5);
  assert.ok(B.plan(values,fresh).every(r=>r.write===null),'restoring twice changes nothing');
  const used=memory({'ee.done':'["rms"]','circuit-learning-state-v5':'{"version":6}'});B.apply(B.plan(values,used),used);
  assert.deepEqual(json(used,'ee.done'),['rms','power']);assert.equal(used.getItem('circuit-learning-state-v5'),'{"version":6}');
  const broken=memory({'ee.done':'{oops'});B.apply(B.plan(values,broken),broken);
  assert.equal(broken.getItem('ee.done.corrupt'),'{oops');assert.deepEqual(json(broken,'ee.done'),['power']);
  const full=memory({'ee.done':'["rms"]'});full.fail=k=>k==='ee.digital.exercises';
  assert.throws(()=>B.apply(B.plan(values,full),full),/quota/);
  assert.deepEqual([...full.m],[['ee.done','["rms"]']],'failed restore leaves storage as it was');
  assert.ok(B.read(JSON.stringify({format:'eehandouts-raw-storage-backup-v1',values:{}})));
  for(const t of ['nope','[]','{}','{"format":"x","values":{}}'])assert.throws(()=>B.read(t),/不是/);
  assert.throws(()=>B.read(JSON.stringify({format:B.FORMAT,version:2,values:{}})),/版本/);
  const junk=B.plan({'ee.done':'{"a":1}','ee.done.learn':'[]','ee.middle.done':5,'__x':'1'},memory());
  assert.equal(junk.length,3);assert.ok(junk.every(r=>r.write===null));
}
// Every storage key declared by a volume or trainer is part of the backup.
for(const [file,re] of [['middle-data.js',/progressKey"?: "([^"]+)"/],['digital-data.js',/progressKey: '([^']+)'/],['lower-data.js',/progressKey: '([^']+)'/],['digital/shared/practice.js',/STORE_KEY = '([^']+)'/],
  ['workbench/assets/learning/learning-evidence.js',/const KEY = "([^"]+)"/],['workbench/assets/learning/core-flow-v1.js',/STORAGE_KEY = "([^"]+)"/],['workbench/12_opamp_slew_rate/assets/opamp-dc-trainer.js',/STORAGE_KEY="([^"]+)"/]]){
  const key=readFileSync(file,'utf8').match(re)[1];assert.ok(B.describe(key),key+' is backed up');
}
console.log('PASS multi-tab store, merge, choice order and backup contracts');

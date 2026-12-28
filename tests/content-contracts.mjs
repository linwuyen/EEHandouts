/* Static course fixture and README count contract; no test-derived expectations. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
function load(file,key){
  const root={};runInNewContext(readFileSync(file,'utf8'),{window:root});
  assert.ok(root[key],file+' did not initialize '+key);
  return root[key];
}
const upper=load('data.js','EE_DATA'),middle=load('middle-data.js','EE_DATA');
const equations=load('formula-math.js','EE_MATH');
const guides=load('middle-page-guides.js','EE_PAGE_GUIDES');
assert.equal(Object.keys(guides).length,50,'Middle P.2–51 original deep guides');
const upperGuides=load('upper-page-guides.js','EE_UPPER_PAGE_GUIDES');
assert.equal(Object.keys(upperGuides).length,104,'Upper P3-106 guides');
const middleSlides=load('middle-slide-text.js','EE_SOURCE_TEXT');
assert.equal(upper.chapters.length,7,'upper chapters');
assert.equal(middle.chapters.length,7,'middle chapters');
assert.equal(upper.chapters.reduce((n,c)=>n+c.lessons.length,0),38,'upper lessons');
assert.equal(middle.chapters.reduce((n,c)=>n+c.lessons.length,0),34,'middle lessons');
assert.equal(Object.keys(middleSlides).length,52,'middle slide-page text count');
const lessonCount=Object.keys(equations).length;
const equationCount=Object.values(equations).reduce((n,group)=>n+group.length,0);
assert.equal(lessonCount,71,'typed-math lesson count');
assert.equal(equationCount,120,'reviewed actual equation count');
const readme=readFileSync('README.md','utf8');
assert.ok(readme.includes(lessonCount+' 節、'+equationCount+' 條公式'),
  'README equation counts must match the committed model data');
console.log('PASS course content contract:',JSON.stringify({upper:38,middle:34,typedMath:lessonCount,equations:equationCount}));

// Read the same data files, in the order shipped in the middle-volume entry point.
const entry = readFileSync('middle.html','utf8');
const middleScripts = [...entry.matchAll(/src="\.\/(middle-[^"]+\.js)"/g)].map(match=>match[1]);
function edition(search){
  const context={window:{},location:{search},URLSearchParams};
  for(const file of middleScripts.filter(name=>name!=='middle-labs.js')){
    runInNewContext(readFileSync(file,'utf8'),context);
  }
  return context.window;
}
const r2=edition('').EE_DATA, legacy=edition('?edition=52').EE_DATA;
assert.equal(legacy.pageCount,52);
assert.equal(r2.pageCount,169);
assert.equal(r2.slideTitles[169],legacy.slideTitles[52]);
assert.equal(Object.keys(r2.readings).length,117);
for(let p=52;p<=168;p++){
  const note=r2.readings[p];
  assert.ok(note && note.title && note.paragraphs.length>=1 && note.paragraphs.every(Boolean),'R2 missing reading P.'+p);
  assert.equal(note.title,r2.slideTitles[p]);
}
assert.match(r2.readings[56].paragraphs.join(' '),/D2/);
assert.match(r2.readings[104].paragraphs.join(' '),/0.85/);
assert.match(r2.readings[105].paragraphs.join(' '),/22.93/);

// Choice wording must not give the answer away: a correct choice that is clearly the
// longest is a cue learners can use without knowing the topic.
{
  // Volumes that list chapterSources (digital, lower) are read the way the page reads them: config first, then each chapter file.
  const chaptered=config=>{
    const root={};
    runInNewContext(readFileSync(config,'utf8'),{window:root});
    for(const f of Array.from(root.EE_DATA.chapterSources))runInNewContext(readFileSync(f,'utf8'),{window:root});
    return root.EE_DATA;
  };
  for(const [name,course] of [['upper',upper],['middle',middle],['digital',chaptered('digital-data.js')],['lower',chaptered('lower-data.js')]]){
    const longest=[];let total=0;
    for(const {id,quiz} of course.chapters.flatMap(c=>c.lessons)){
      total++;
      assert.equal(new Set(quiz.choices).size,quiz.choices.length,id+' choices are distinct');
      assert.ok(Number.isInteger(quiz.correct)&&quiz.choices[quiz.correct],id+' has a correct choice');
      const lengths=quiz.choices.map(c=>c.length),lead=lengths[quiz.correct]-Math.max(...lengths.filter((_,i)=>i!==quiz.correct));
      if(lead>0)longest.push(id);
      assert.ok(lead<=6,id+' correct choice stands out by '+lead+' characters');
    }
    assert.ok(longest.length<=total/3,name+' correct choice is the longest too often: '+longest.join(', '));
  }
  console.log('PASS choice wording does not single out the answer');
  // Open questions in the upper and middle volumes: four a chapter, in the format every volume uses.
  const {checkOpen}=await import('./helpers/chapter-contract.mjs');
  for(const [name,course] of [['upper',upper],['middle',middle]]){
    let total=0;
    for(const c of course.chapters){
      let n=0;
      for(const l of c.lessons)if(l.open!==undefined){n+=checkOpen(l);assert.ok(l.open.length<=2,l.id+' has at most two open questions')}
      assert.equal(n,4,name+' '+c.id+' has four open questions');
      total+=n;
    }
    assert.equal(total,28,name+' open question count (update README when it changes)');
  }
  assert.ok(readme.includes('上冊與中冊每章 4 題，各 28 題'),'README documents the upper and middle open questions');
  // Scenario-first lessons: a lesson with `hook` opens with a situation and a guess before the lab.
  // A chapter is either fully converted or not at all, so the "next question" chain has no gaps.
  const HOOK_FIELDS=['teaser','scene','ask','choices','correct','after','try'];
  let hooks=0;
  const volumes=[['upper',upper],['middle',middle],['digital',chaptered('digital-data.js')],['lower',chaptered('lower-data.js')]];
  for(const [name,course] of volumes){
    for(const c of course.chapters){
      const withHook=c.lessons.filter(l=>l.hook!==undefined);
      assert.ok(withHook.length===0||withHook.length===c.lessons.length,name+' '+c.id+' is partly converted to scenario-first lessons');
      for(const l of withHook){
        const h=l.hook;hooks++;
        assert.deepEqual(Object.keys(h),HOOK_FIELDS,l.id+' hook fields');
        for(const k of ['teaser','scene','ask','after','try'])assert.ok(typeof h[k]==='string'&&h[k].trim().length>=8,l.id+' hook.'+k);
        assert.ok(/[？?]$/.test(h.teaser)&&/[？?]$/.test(h.ask),l.id+' hook teaser and ask are questions');
        assert.ok(h.teaser.length<=34,l.id+' hook teaser fits two lines on a phone');
        assert.ok(h.scene.length<=110,l.id+' hook scene stays short enough to keep the choices on the first screen');
        assert.ok(Array.isArray(h.choices)&&h.choices.length===3&&new Set(h.choices).size===3,l.id+' hook has three distinct choices');
        assert.ok(Number.isInteger(h.correct)&&h.correct>=0&&h.correct<3,l.id+' hook correct index');
        assert.ok(!/講義|投影片|P\.\s*\d/.test(JSON.stringify(h)),l.id+' hook does not refer to the handout');
      }
    }
  }
  assert.equal(hooks,194,'scenario-first lesson count (update README when it changes)');
  for(const [name,course] of volumes)assert.ok(course.chapters.every(c=>c.lessons.every(l=>l.hook)),'every '+name+'-volume lesson is scenario-first');
  assert.ok(readme.includes('先動手再讀'),'README documents the scenario-first lessons');
  // Storyline: every chapter of every volume is one station with a problem and a result, and nothing else is listed.
  const sandbox={};runInNewContext(readFileSync('storyline.js','utf8'),{window:sandbox});
  const story={EE_STORY:JSON.parse(JSON.stringify(sandbox.EE_STORY))}; // plain objects of this realm, so deepEqual compares values
  let stations=0;
  for(const [name,course] of volumes){
    const s=story.EE_STORY[name];
    assert.ok(s&&s.title&&s.goal&&s.done,name+' storyline has title, goal and ending');
    assert.equal(Object.keys(s.chapters).join(','),Array.from(course.chapters,c=>c.id).join(','),name+' storyline lists exactly the chapters, in order');
    for(const [id,st] of Object.entries(s.chapters)){
      stations++;
      assert.deepEqual(Object.keys(st),['problem','build'],id+' station fields');
      for(const k of ['problem','build'])assert.ok(st[k].length>=8&&st[k].length<=40&&/[。？]$/.test(st[k]),id+' station '+k+' is one short sentence');
    }
    assert.ok(s.next===null||(/^\.\/[a-z]+\.html$/.test(s.next.href)&&s.next.label),name+' storyline next volume');
  }
  assert.equal(stations,28,'storyline station count (update README when it changes)');
  assert.ok(readme.includes('故事線'),'README documents the storyline');
  console.log('PASS upper and middle open questions: 28 each; scenario-first lessons in four volumes: '+hooks);
}

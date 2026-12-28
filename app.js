(function () {
  'use strict';
  function start(){
  var D=window.EE_DATA;
  var noPages=!!(D&&D.noPages);
  var pageCount=noPages?0:Number(D&&D.pageCount)||107;
  var progressKey=D&&D.progressKey||'ee.done';
  var sourceText=window.EE_SOURCE_TEXT||{};
  var main=document.getElementById('main-content');
  if(!D||!D.chapters||!window.EE_LABS){main.textContent='課程資料未能載入。請重新整理頁面。';return}
  var flat=[],byId={};
  D.chapters.forEach(function(c){byId[c.id]=c;c.lessons.forEach(function(l){flat.push({chapter:c,lesson:l})})});
  var theme='light';
  try{theme=localStorage.getItem('ee.theme')||'light'}catch(e){}
  // Other tabs share this key: re-read it before every change so none is overwritten.
  // `pendingDone` holds changes whose write failed; they are re-applied on top of fresh data.
  var completed=new Set(),pendingDone=new Map();
  function syncCompleted(){
    var raw,list=[];
    try{raw=localStorage.getItem(progressKey)}catch(err){return}
    try{list=JSON.parse(raw||'[]')}catch(err){list=null}
    if(!Array.isArray(list)){list=[];try{localStorage.setItem(progressKey+'.corrupt',raw)}catch(err){}}
    completed.clear();
    list.forEach(function(id){if(flat.some(function(x){return x.lesson.id===id}))completed.add(id)});
    pendingDone.forEach(function(on,id){if(on)completed.add(id);else completed.delete(id)});
  }
  syncCompleted();
  function setCompleted(id,on){
    pendingDone.set(id,on);syncCompleted();
    if(on)completed.add(id);else completed.delete(id);
    try{localStorage.setItem(progressKey,JSON.stringify(Array.from(completed)));pendingDone.clear()}catch(err){}
    showSaveState();
  }
  var learnUnsaved=false;
  function showSaveState(){
    var box=document.getElementById('save-warning'),failed=pendingDone.size>0||learnUnsaved;
    if(!failed){if(box)box.remove();return}
    if(box)return;
    box=document.createElement('div');box.id='save-warning';box.className='save-warning';box.setAttribute('role','alert');
    box.textContent='學習紀錄無法寫入這個瀏覽器（空間不足或隱私模式）。關閉或重新整理頁面後，剛才的紀錄可能遺失。';
    main.insertAdjacentElement('beforebegin',box);
  }
  var state={quiz:null,quickAnswer:{},hookAnswer:{},searchItems:[],searchIndex:0,lastFocus:null};
  document.documentElement.dataset.theme=theme;
  var icons={wave:'∿',magnet:'⊗',pulse:'▥',chip:'▦',rectifier:'⇄',triphase:'△',signal:'⌁'};
  function $ (sel,root){return (root||document).querySelector(sel)}
  var LV=null,VV=null;
  // Page guides arrive one chapter at a time (guide-loader.js); absent on volumes without handout pages.
  var GL=window.EE_GUIDES||null;
  // Lessons arrive one chapter at a time on volumes that list chapterSources (chapter-loader.js).
  var CL=window.EE_CHAPTERS&&window.EE_CHAPTERS.chunked?window.EE_CHAPTERS:null;
  function newSalt(){return Math.floor(Math.random()*4294967296)}
  var pageSalt=newSalt();
  // Choices are shown shuffled; data-index stays the original index, so grading is unaffected.
  function choiceButtons(id,item,picked,action,salt){
    var order=window.EE_LEARN?window.EE_LEARN.choiceOrder(id,item.choices.length,salt):item.choices.map(function(_,i){return i});
    return order.map(function(i,pos){
      var cls=picked===null?'':(i===item.correct?'correct':i===picked?'wrong':'');
      return '<button type="button" class="quiz-choice '+cls+'" data-action="'+action+'" data-index="'+i+'" '+(picked===null?'':'disabled')+'><span class="choice-letter">'+String.fromCharCode(65+pos)+'</span>'+e(item.choices[i])+'</button>';
    }).join('');
  }
  function toast(msg){var t=$('#toast');if(!t)return;t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(function(){t.classList.remove('show')},2200)}
  function refreshChrome(){updateSidebar(route());updateLearnChrome()}
  function initLearning(){
    if(!window.EE_LEARN||!window.EE_LEARN_VIEWS)return;
    var storage=null;try{storage=window.localStorage}catch(err){storage=null}
    LV=window.EE_LEARN_VIEWS.create({
      D:D,e:e,flat:flat,storage:storage,progressKey:progressKey,
      guides:GL?GL.guides:D.volume==='middle'?window.EE_PAGE_GUIDES:window.EE_UPPER_PAGE_GUIDES,cardGuides:GL?GL.cardGuides:null,
      chapterForPage:chapterForPage,readingSection:readingSection,chapterDone:chapterDone,completed:completed,
      lessonPath:lessonPath,chapterPath:chapterPath,toast:toast,refreshChrome:refreshChrome,choiceButtons:choiceButtons,newSalt:newSalt,
      onSave:function(ok){learnUnsaved=!ok;showSaveState()},
      currentLessonId:function(){var d=current();return d.l?d.l.id:null}
    });
    if(window.EE_VISUAL_VIEWS){
      VV=window.EE_VISUAL_VIEWS.create({D:D,e:e,LV:LV,flat:flat,completed:completed,lessonPath:lessonPath,chapterPath:chapterPath});
      VV.bindTips(main);
    }
  }
  function updateLearnChrome(){
    if(!LV)return;
    var nav=$('#learn-nav');
    if(!nav){
      nav=document.createElement('div');nav.id='learn-nav';nav.className='learn-nav';
      var home=$('#side-nav .side-home');if(home)home.insertAdjacentElement('afterend',nav);
    }
    var r=route(),due=LV.dueCount();
    function item(hash,type,emblem,label,badge){return '<a href="'+hash+'" class="side-home side-learn'+(r.type===type?' active':'')+'" data-nav="'+type+'"><span class="nav-emblem">'+emblem+'</span>'+label+(badge?'<span class="nav-badge">'+badge+'</span>':'')+' <span class="nav-chevron">›</span></a>'}
    nav.innerHTML=item('#path','path','⇢','學習路徑')+item('#review','review','↻','今日複習',due||'')+item('#mixed','mixed','⤨','跨章混合測驗')+item('#sheet/all','sheet','▦','公式條件速查卡')+(VV?item('#map','map','◎','知識地圖')+item('#progress','progress','▤','學習儀表板')+item('#visual/buck','visual','⚡','電路動畫與推導'):'');
    var mastery=$('#side-mastery');
    if(!mastery){mastery=document.createElement('small');mastery.id='side-mastery';var count=$('#side-progress-count');if(count)count.insertAdjacentElement('afterend',mastery)}
    mastery.textContent='整體掌握 '+LV.pctText(LV.overallMastery())+'（依間隔複習）';
    if(!$('#backup-link')){var bk=document.createElement('a');bk.id='backup-link';bk.className='backup-link';bk.href='./backup.html';bk.textContent='備份與還原紀錄';mastery.insertAdjacentElement('afterend',bk)}
    var next=$('#next-step');
    if(!next){next=document.createElement('a');next.id='next-step';next.className='btn btn-primary next-step';var actions=$('.top-actions');if(actions)actions.insertBefore(next,actions.firstChild)}
    var ns=LV.nextStep();next.href=ns.url;next.textContent='下一步 →';next.title=ns.label;next.setAttribute('aria-label','下一步：'+ns.label);
  }
  var e=window.EE_ESC;

  // Math notation comes from authored TeX, not fragile regex conversions of prose.
  // Original source text stays available for search and if the external renderer is unavailable.
  function formulaMarkup(lesson){
    var items=window.EE_MATH && window.EE_MATH[lesson.id];
    if(!Array.isArray(items)||items.length===0){
      return '<div class="formula-text formula-plain">'+e(lesson.formula)+'</div>';
    }
    return '<div class="equation-list" data-lesson-math="'+e(lesson.id)+'">'+
      items.map(function(item){
        return '<div class="equation-row"><div class="equation-label">'+e(item.label)+'</div>'+
          '<div class="equation-math" data-tex="'+e(item.tex)+'"></div></div>';
      }).join('')+
      '<div class="equation-original"><span>無法載入數學排版，顯示文字版本：</span><div>'+e(lesson.formula)+'</div></div></div>';
  }
  // Optional long-form derivations (volumes without handout pages). Text is escaped;
  // diagrams come from trusted code (window.EE_DIAGRAMS), never from lesson strings.
  function hasInteractive(l){var I=window.EE_INTERACTIVE;return !!I&&(typeof I.has!=='function'||I.has(l.id))}
  function sectionText(l){
    return (l.sections||[]).map(function(s){
      return [s.title].concat(s.paras||[],s.after||[],(s.tex||[]).map(function(t){return t.label+' '+(t.plain||'')}),
        s.table?[].concat(s.table.head||[],[].concat.apply([],s.table.rows||[])):[],s.detail?[s.detail.q,s.detail.a]:[]).join(' ');
    });
  }
  function deepSections(l){
    if(!Array.isArray(l.sections)||!l.sections.length)return '';
    // Each derivation is folded behind its title so the page reads as an outline first.
    return '<article class="reading-block deep-block"><div class="deep-head"><h2>深入推導</h2><button type="button" class="btn btn-muted deep-toggle" data-action="deep-toggle-all" aria-expanded="false">全部展開</button></div><p class="deep-hint muted">共 '+l.sections.length+' 段，點標題展開想看的那一段。</p>'+l.sections.map(function(s,i){
      var paras=function(list){return (list||[]).map(function(p){return '<p>'+e(p)+'</p>'}).join('')};
      var fig='';
      var dg=s.diagram&&window.EE_DIAGRAMS&&window.EE_DIAGRAMS[s.diagram];
      if(dg)fig='<figure class="deep-diagram"><div class="deep-diagram-scroll" tabindex="0" aria-label="'+e(dg.title)+'，可水平捲動">'+dg.svg(l.id+'-'+i)+'</div><figcaption>'+e(dg.description)+'</figcaption></figure>';
      var tex=Array.isArray(s.tex)&&s.tex.length?'<div class="equation-list deep-equations" data-lesson-math="'+e(l.id)+'-'+i+'">'+s.tex.map(function(t){
        return '<div class="equation-row"><div class="equation-label">'+e(t.label)+'</div><div class="equation-math" data-tex="'+e(t.tex)+'"></div></div>';
      }).join('')+'<div class="equation-original"><span>無法載入數學排版，顯示文字版本：</span><div>'+s.tex.map(function(t){return e(t.label+'：'+(t.plain||t.tex))}).join('<br>')+'</div></div></div>':'';
      var table=s.table?'<div class="deep-table-wrap" tabindex="0"><table class="deep-table"><thead><tr>'+(s.table.head||[]).map(function(h){return '<th scope="col">'+e(h)+'</th>'}).join('')+'</tr></thead><tbody>'+(s.table.rows||[]).map(function(r){return '<tr>'+r.map(function(x){return '<td>'+e(x)+'</td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div>':'';
      var code=(s.code||[]).map(function(c){return '<figure class="deep-code"><figcaption>'+e(c.label)+(c.file?' <a href="'+e(c.file)+'" download>下載完整檔案</a>':'')+'</figcaption><pre tabindex="0" aria-label="'+e(c.label)+'，可捲動"><code>'+e(c.text)+'</code></pre></figure>'}).join('');
      var detail=s.detail?'<details class="deep-detail"><summary>'+e(s.detail.q)+'</summary><p>'+e(s.detail.a)+'</p></details>':'';
      return '<details class="deep-section" id="'+e(l.id)+'-s'+(i+1)+'"><summary><h3><span class="deep-n">'+String(i+1).padStart(2,'0')+'</span>'+e(s.title)+'</h3></summary>'+paras(s.paras)+fig+tex+code+table+paras(s.after)+detail+'</details>';
    }).join('')+'</article>';
  }
  function typesetFormulas(){
    if(!window.katex)return;
    main.querySelectorAll('.equation-list:not(.math-ready)').forEach(function(list){
      try{
        list.querySelectorAll('[data-tex]').forEach(function(el){
          window.katex.render(el.dataset.tex,el,{
            displayMode:true,throwOnError:true,trust:false,strict:'warn'
          });
        });
        // A loaded JS API does not guarantee its stylesheet loaded. Without
        // the KaTeX CSS the MathML and HTML layers overlap, so do not hide the
        // human-readable text until the CSS proves it is active.
        var mathML=list.querySelector('.katex .katex-mathml');
        var style=mathML&&window.getComputedStyle(mathML);
        if(!style || style.position!=='absolute' || style.overflow!=='hidden'){
          list.dataset.mathStyleMissing='true';
          return;
        }
        delete list.dataset.mathStyleMissing;
        delete list.dataset.mathError;
        list.classList.add('math-ready');
      }catch(err){
        // Preserve the readable original text rather than showing raw TeX or a broken expression.
        list.dataset.mathError='true';
        console.warn('Math typesetting failed for '+list.dataset.lessonMath,err);
      }
    });
  }

  function chapterPath(c){return '#chapter/'+c.id}
  function lessonPath(c,l){return '#lesson/'+c.id+'/'+l.id}
  function pct(a,b){return b?Math.round(100*a/b):0}
  function chapterDone(c){return c.lessons.filter(function(l){return completed.has(l.id)}).length}
  function route(){var fragment=location.hash.slice(1),decoded;try{decoded=decodeURIComponent(fragment)}catch(err){decoded='home'}var parts=decoded.replace(/^\/+/, '').split('/');return {type:parts[0]||'home',id:parts[1]||'',sub:parts[2]||''}}
  function current(){var r=route(),c=byId[r.id],l=c&&c.lessons.find(function(x){return x.id===r.sub});return {r:r,c:c,l:l}}
  function pill(s){return '<span class="pill">'+e(s)+'</span>'}
  function buttonLink(url,label,active){return '<a class="btn '+(active?'btn-primary':'btn-muted')+'" href="'+e(url)+'">'+e(label)+'</a>'}
  function updateSidebar(r){
    $('#chapter-nav').innerHTML=D.chapters.map(function(c){var n=chapterDone(c);return '<a href="'+chapterPath(c)+'" class="side-chapter '+(r.id===c.id?'active ':'')+(n===c.lessons.length?'complete':'')+'" style="--c:'+c.accent+'"><span class="chapter-number">'+c.number+'</span><span class="chapter-name">'+e(c.short)+'</span><span class="chapter-state"></span></a>'}).join('');
    $('.side-home').classList.toggle('active',r.type==='home');
    var sideIndex=$('.side-index');if(sideIndex)sideIndex.classList.toggle('active',r.type==='slides'&&r.id==='all'||r.type==='slide');
    $('#side-percent').textContent=pct(completed.size,flat.length)+'%';
    $('#side-progress-count').textContent=completed.size+' / '+flat.length+' 節完成';
    $('#side-progress-fill').style.width=pct(completed.size,flat.length)+'%';
  }
  function updateBreadcrumb(r,c,l){
    var html='<a href="#home">學習總覽</a>';
    if(c){html+='<span class="crumb-sep">/</span><a href="'+chapterPath(c)+'">'+e(c.short)+'</a>'}
    if(l)html+='<span class="crumb-sep">/</span><strong>'+e(l.title)+'</strong>';
    if(c&&r.type==='slides')html+='<span class="crumb-sep">/</span><strong>講義索引</strong>';
    if(c&&r.type==='quiz')html+='<span class="crumb-sep">/</span><strong>小測驗</strong>';
    var learnCrumb={review:'今日複習',mixed:'跨章混合測驗',path:'學習路徑',pretest:'前測',sheet:'公式條件速查卡',map:'知識地圖',progress:'學習儀表板',visual:'電路動畫與推導'}[r.type];
    if(learnCrumb)html+='<span class="crumb-sep">/</span><strong>'+learnCrumb+'</strong>';
    if(r.type==='slides'&&r.id==='all')html+='<span class="crumb-sep">/</span><strong>全 '+pageCount+' 頁索引</strong>';
    if(r.type==='slide')html+='<span class="crumb-sep">/</span><a href="#slides/all">全講義索引</a><span class="crumb-sep">/</span><strong>第 '+Number(r.id)+' 頁</strong>';
    $('#breadcrumb').innerHTML=html;
  }
  function readingSection(p){
    return (D.readingSections||[]).find(function(section){return section[0]<=p && p<=section[1]});
  }
  function readingLinks(){
    if(!D.readingSections)return '';
    return '<section class="reading-block"><h2>R2 逐頁導讀</h2><div class="slide-card-links">'+D.readingSections.map(function(section){
      return '<a href="#slide/'+section[0]+'">P.'+section[0]+'–'+section[1]+'　'+e(section[2])+'</a>';
    }).join('')+'</div></section>';
  }
  function updateEditionLink(r){
    var link=$('#middle-edition-link');
    if(!link)return;
    var legacy=D.edition==='52',page=Number(r.id),hash=location.hash;
    if(r.type==='slide'){
      if(page===pageCount)hash='#slide/'+(legacy?169:52);
      else if(page>51)hash='#slides/all';
    }
    link.href=(legacy?'?edition=R2':'?edition=52')+hash;
    link.textContent=legacy?'切換至 R2（169 頁）':'切換至 52 頁版';
  }
  // Volumes of the site, shown on every home page except the current one.
  var VOLUMES=[['index.html','Ⅰ','上冊 · 基礎 107 頁','交流、磁性、半導體、整流、OP 與 ADC','upper'],['middle.html','Ⅱ','中冊 · DC-DC R2','Buck、Boost、Flyback、Forward、橋式與磁芯','middle'],['advanced.html','Ⅲ','進階電力電子實驗室','PFC、LLC、PSFB、Bode 補償與 ePWM／ADC 時序','advanced'],['digital.html','Ⅳ','數位控制與量測','取樣時間、離散 PI、Bode、量測鏈、通訊與上電','digital'],['power-firmware-map.html','Ⅴ','電源韌體全圖','開機、穩態、限流、保護：每一刻誰在做什麼','map'],['lower.html','Ⅵ','下冊 · PFC、變流器與諧振','功因修正、SVPWM 與 dq 控制、多階、太陽能、相移全橋與 LLC','lower']];
  function volumeLinks(){
    var cur=D.volume||'upper';
    return '<div class="section-title"><h2>其他分冊</h2></div><div class="volume-panels">'+VOLUMES.filter(function(v){return v[4]!==cur}).map(function(v){
      return '<a class="panel volume-panel" href="./'+v[0]+'"><strong>'+v[1]+'　'+e(v[2])+'</strong><span>'+e(v[3])+'</span></a>';
    }).join('')+'</div>';
  }
  // 故事線：四冊是同一台電源的四段工程，每章一站（storyline.js）。找不到這一冊的故事就不顯示。
  var STORY=(function(){var S=window.EE_STORY||{};for(var k in S){if(S[k].chapters&&S[k].chapters[D.chapters[0].id])return S[k]}return null})();
  function station(c){return STORY&&STORY.chapters[c.id]||null}
  function stationIndex(c){return D.chapters.indexOf(c)}
  function storyStrip(){
    if(!STORY)return '';
    var cur=D.chapters.find(function(c){return chapterDone(c)<c.lessons.length})||null;
    var rows=D.chapters.map(function(c,i){var s=station(c);if(!s)return '';var done=chapterDone(c)===c.lessons.length,now=c===cur;
      return '<li class="story-row'+(done?' done':'')+(now?' now':'')+'"><a href="'+chapterPath(c)+'"><span class="story-n">'+(done?'✓':i+1)+'</span><span class="story-text"><strong>'+e(c.short)+(now?'<em>你在這裡</em>':'')+'</strong><span>'+e(now?s.problem:s.build)+'</span></span></a></li>'}).join('');
    var end=cur?'':'<p class="story-done"><strong>這一段完成。</strong>'+e(STORY.done)+(STORY.next?' <a class="text-link" href="'+e(STORY.next.href)+'">'+e(STORY.next.label)+' →</a>':'')+'</p>';
    return '<section class="panel story-panel" id="storyline"><div class="story-kicker">故事線</div><h2>'+e(STORY.title)+'</h2><p class="story-goal">'+e(STORY.goal)+'</p><ol class="story-list">'+rows+'</ol>'+end+'</section>';
  }
  function stationCard(c){
    var s=station(c);if(!s)return '';var i=stationIndex(c);
    return '<section class="panel story-card"><div class="story-kicker">故事線 · 第 '+(i+1)+' 站，共 '+D.chapters.length+' 站</div><p class="story-problem"><span>走到這裡的問題</span>'+e(s.problem)+'</p><p class="story-build"><span>這一站做完，你會</span>'+e(s.build)+'</p></section>';
  }
  // 每章最後一節的結尾：這一站做完了什麼，下一站要面對什麼。
  function stationEnd(c,l){
    var s=station(c);if(!s||c.lessons[c.lessons.length-1]!==l)return '';
    var nc=D.chapters[stationIndex(c)+1],ns=nc&&station(nc);
    var tail=ns?'<a class="story-next" href="'+chapterPath(nc)+'"><span>下一站：'+e(nc.short)+'</span><strong>'+e(ns.problem)+'</strong></a>':
      '<p class="story-done">'+e(STORY.done)+(STORY.next?' <a class="text-link" href="'+e(STORY.next.href)+'">'+e(STORY.next.label)+' →</a>':'')+'</p>';
    return '<section class="panel story-end"><div class="story-kicker">故事線 · 第 '+(stationIndex(c)+1)+' 站完成</div><p class="story-build"><span>你現在會</span>'+e(s.build)+'</p>'+tail+'</section>';
  }
  function home(){
    var next=flat.find(function(x){return !completed.has(x.lesson.id)})||flat[0];
    var primaryLink=D.edition==='R2'?'#slides/all':lessonPath(next.chapter,next.lesson);
    var primaryLabel=D.edition==='R2'?'依原講義頁碼閱讀':'接著學習';
    var cards=D.chapters.map(function(c){
      var n=chapterDone(c),p=pct(n,c.lessons.length);
      return '<a class="subject-card" href="'+chapterPath(c)+'" style="--c:'+c.accent+'"><div class="card-top"><span class="subject-icon">'+icons[c.icon]+'</span><span class="card-index">CH '+c.number+'</span></div><h3>'+e(c.title)+'</h3><p>'+e(c.subtitle)+'</p><div class="card-bottom"><span>'+(noPages?'':'P.'+c.range[0]+'–'+c.range[1]+'　·　')+c.lessons.length+' 節　·　完成 '+n+(LV?'　·　掌握 '+LV.pctText(LV.chapterMastery(c.id)):'')+'</span><span class="card-arrow">↗</span></div><div class="mini-track"><span style="width:'+p+'%"></span></div></a>';
    }).join('');
    return '<section class="hero"><div class="hero-decoration"></div><div class="hero-copy"><div class="hero-kicker">'+e(D.heroKicker||'POWER ELECTRONICS · LEARNING HUB')+'</div><h1>'+(D.heroTitle?e(D.heroTitle):'把電力電子，<br>學成真正能用的知識。')+'</h1><p>'+e(D.heroDescription||'從物理、磁性元件、功率開關，到 PFC、整流與 MCU 量測。想看哪一章就看哪一章。')+'</p><a class="hero-cta" href="'+primaryLink+'">'+primaryLabel+' →</a><div class="hero-stats"><div class="hero-stat"><strong>'+String(D.chapters.length).padStart(2,'0')+'</strong><span>大主題</span></div><div class="hero-stat"><strong>'+flat.length+'</strong><span>觀念小節</span></div>'+(noPages?'':'<div class="hero-stat"><strong>'+pageCount+'</strong><span>講義頁碼</span></div>')+'<div class="hero-stat"><strong>'+pct(completed.size,flat.length)+'%</strong><span>完成進度</span></div>'+(LV?'<div class="hero-stat"><strong>'+LV.dueCount()+'</strong><span>今日複習</span></div>':'')+'</div></div></section>'+
      (LV?'<div class="learn-panels"><a class="panel learn-panel" href="#path"><strong>⇢ 學習路徑</strong><span>前測 → 導讀 → 實驗＋解釋 → 評量 → 複習</span></a><a class="panel learn-panel" href="#review"><strong>↻ 今日複習 '+LV.dueCount()+' 張</strong><span>1／7／30／90 天間隔，答錯 10 分鐘後重來</span></a><a class="panel learn-panel" href="#mixed"><strong>⤨ 跨章混合測驗</strong><span>打散章節，練「該用哪個模型」</span></a><a class="panel learn-panel" href="#sheet/all"><strong>▦ 公式條件速查卡</strong><span>公式、適用條件、失效徵兆一頁看完，可列印</span></a>'+(VV?'<a class="panel learn-panel" href="#map"><strong>◎ 知識地圖</strong><span>章節與先修關係，顏色＝掌握度</span></a><a class="panel learn-panel" href="#progress"><strong>▤ 學習儀表板</strong><span>每日複習、到期預測、各章階段分布</span></a><a class="panel learn-panel" href="#visual/buck"><strong>⚡ 電路動畫與推導</strong><span>看電流走哪條路，再一步步推出轉換比</span></a>':'')+'</div>':'')+
      readingLinks()+storyStrip()+'<div class="section-title"><h2>選一個你想學的主題</h2>'+(noPages?'':'<a class="text-link" href="#slides/all">或瀏覽原講義 '+pageCount+' 頁 →</a>')+'</div><div class="subject-grid">'+cards+'</div>'+volumeLinks()+
      '<div class="secondary-panels"><div class="panel continue-panel"><span class="continue-orb">↗</span><div><h3>接著學：'+e(next.chapter.short)+'</h3><p>'+e(next.lesson.title)+'</p><a class="text-link" href="'+lessonPath(next.chapter,next.lesson)+'">開啟這一節 →</a></div></div><div class="panel tip-panel"><h3>閱讀方式</h3><p>先看物理現象，再看公式與工程條件。每章有實驗與小測驗，學習記錄保存在這台裝置的瀏覽器。</p></div></div>';
  }
  function chapter(c){
    var n=chapterDone(c);
    var goals=c.goals.map(function(g){return '<div class="objective"><span>✓</span>'+e(g)+'</div>'}).join('');
    var list=c.lessons.map(function(l,i){var read=completed.has(l.id);return '<a href="'+lessonPath(c,l)+'" class="lesson-row '+(read?'done':'')+'"><span class="lesson-n">'+(read?'✓':String(i+1).padStart(2,'0'))+'</span><div><h3>'+e(l.title)+'</h3><p>'+e(l.hook?l.hook.teaser:l.lead)+(noPages?'':' · P.'+e(l.pages))+'</p></div><span class="lesson-state">'+(read?'已完成':'閱讀')+(LV?' · 掌握 '+LV.pctText(LV.lessonMastery(l.id)):'')+'</span><span class="row-arrow">›</span></a>'}).join('');
    var first=c.lessons.find(function(l){return !completed.has(l.id)})||c.lessons[0];
    return '<div style="--c:'+c.accent+'"><section class="chapter-hero"><div class="chapter-heading"><span class="chapter-badge">'+icons[c.icon]+'</span><div><span class="chapter-number-label">CHAPTER '+c.number+(noPages?'':' · P.'+c.range[0]+'–'+c.range[1])+'</span><h1>'+e(c.title)+'</h1><p>'+e(c.subtitle)+'</p></div></div><div class="chapter-meta">'+pill(c.lessons.length+' 個學習小節')+pill('約 '+c.minutes+' 分鐘')+pill('已學 '+n+'/'+c.lessons.length)+'</div><div class="chapter-actions">'+buttonLink(lessonPath(c,first),'開始／繼續學習 →',true)+(noPages?'':buttonLink('#slides/'+c.id,'講義頁碼索引'))+buttonLink('#quiz/'+c.id,'章末測驗')+(LV?buttonLink('#pretest/'+c.id,'前測')+buttonLink('#sheet/'+c.id,'條件速查卡'):'')+'</div>'+(LV?LV.stepBar(c):'')+stationCard(c)+'<div class="mini-track" style="margin-top:22px"><span style="width:'+pct(n,c.lessons.length)+'%;background:var(--c)"></span></div></section><div class="objectives">'+goals+'</div><div class="subhead"><h2>本章學習路線</h2><span class="muted">自由選讀 · '+c.lessons.length+' 節</span></div><div class="lesson-list">'+list+'</div><div class="subhead"><h2>互動工程小實驗</h2><span class="muted">即時計算 · 可調參數</span></div><div id="lab-holder"></div></div>';
  }
  function quick(l){
    var selected=state.quickAnswer[l.id];
    var buttons=choiceButtons('quiz:'+l.id,l.quiz,selected===undefined?null:selected,'quick',pageSalt);
    return '<div class="quiz-prompt">'+e(l.quiz.q)+'</div><div class="quiz-choices">'+buttons+'</div>'+(selected===undefined?'':'<div class="quiz-feedback"><strong>'+(selected===l.quiz.correct?'答對了':'再確認一次')+'</strong><div>'+e(l.quiz.reason)+'</div>'+(LV?'<small class="muted">已排入今日複習'+(selected===l.quiz.correct?'，下次 1 天後':'，10 分鐘後再出現')+'。</small>':'')+'</div>');
  }
  // 先動手再讀：有 hook 的課節以情境題開場，接著是實驗，解釋放在後面。
  // 情境題不計分、不儲存，只留在這個畫面。
  function hookCard(l){
    var h=l.hook,picked=state.hookAnswer[l.id];
    var done=picked!==undefined,lab=hasInteractive(l); // a few lessons have no lab: the pointer then leads into the reading
    return '<p class="hook-kicker">先猜猜看</p><p class="hook-scene">'+e(h.scene)+'</p><p class="hook-ask">'+e(h.ask)+'</p>'+
      '<div class="quiz-choices">'+choiceButtons('hook:'+l.id,h,done?picked:null,'hook-pick',pageSalt)+'</div>'+
      (done?'<div class="hook-after" role="status"><strong>'+(picked===h.correct?'猜對了。':'很多人都這樣猜。')+'</strong><p>'+e(h.after)+'</p><p class="hook-try"><strong>'+(lab?'動手驗證：':'接著看：')+'</strong>'+e(h.try)+'</p></div>':
            '<p class="hook-note muted">'+(lab?'不計分。猜完再往下做實驗。':'不計分。猜完再往下讀。')+'</p>');
  }
  function lesson(c,l){
    var idx=flat.findIndex(function(x){return x.lesson.id===l.id}),prev=flat[idx-1],next=flat[idx+1];
    var hooked=!!l.hook;
    var labBlock=(VV?VV.lessonEmbed(l.id):'')+(hasInteractive(l)?'<section class="reading-block"><h2>'+(hooked?'動手驗證':'操作、預測、驗證')+'</h2><p class="interactive-intro">'+e(hooked?'照上面的提示動手調參數；數值和波形用同一份計算結果。模型是教學近似，不可視為實機量測。':(D.interactiveIntro||'先做預測，再改變參數觀察即時模型；波形與開關區間使用同一份計算結果。模型是教學近似，不可視為實機量測。'))+'</p><div id="lesson-interactive" class="interactive-lesson"></div></section>':'');
    var teaser=hooked&&next&&next.lesson.hook?'<a class="hook-next" href="'+lessonPath(next.chapter,next.lesson)+'"><span>下一節要解開的問題</span><strong>'+e(next.lesson.hook.teaser)+'</strong></a>':'';
    return '<div class="lesson-layout'+(hooked?' lesson-hooked':'')+'" style="--c:'+c.accent+'"><a class="back-link" href="'+chapterPath(c)+'">← 返回 '+e(c.short)+'</a><header class="lesson-header"><div class="eyebrow">CH '+c.number+' · '+e(c.short)+'</div><h1>'+e(l.title)+'</h1><p class="lesson-lead">'+e(hooked?l.hook.teaser:l.lead)+'</p><div class="lesson-meta">'+(noPages?'':pill('講義 P.'+l.pages))+pill(hooked?'先動手再讀':'白話導讀')+(LV?pill('掌握 '+LV.pctText(LV.lessonMastery(l.id))):'')+'</div></header>'+
      (hooked?'<section class="reading-block hook-block" id="lesson-hook">'+hookCard(l)+'</section>'+labBlock:'')+
      '<article class="reading-block"><h2>'+(hooked?'原來是這樣':'先理解物理現象')+'</h2>'+(hooked?'<p class="hook-answer">'+e(l.lead)+'</p>':'')+l.explain.map(function(p){return '<p>'+e(p)+'</p>'}).join('')+'</article>'+(hooked?'':labBlock)+
      '<article class="reading-block"><h2>核心公式與條件</h2><div class="formula-panel"><div class="formula-icon">ƒ</div><div><strong>KEY RELATION</strong>'+formulaMarkup(l)+'</div></div><h3>帶入數字看看</h3><div class="example">'+e(l.example)+'</div></article>'+deepSections(l)+
      '<article class="reading-block"><h2>工程現場要注意</h2><div class="point-list">'+l.points.map(function(p){return '<div class="point-item"><span class="point-dot"></span><span>'+e(p)+'</span></div>'}).join('')+'</div><div class="warning-note"><strong>!</strong><div><strong>常見誤解</strong><div>'+e(l.trap)+'</div></div></div></article>'+
      (LV?LV.explainSection(l)+LV.openSection(l):'')+
      (l.id==='mid-buck-pwm'?'<section class="reading-block" id="buck-workbench-entry"><h2>把這一節放進同一台電路驗證</h2><p>本站 Buck 連續實驗：先預測、操作、觀察、說明原因，再換條件驗證。每次從零初值重跑 16 ms；實驗證據與教材已讀分開保存，不代表實機通過。</p><a class="btn btn-primary" href="workbench/index.html?from=mid-buck-pwm#experiment-energy">進入 Buck 連續實驗 →</a></section>':'')+
      (l.id==='op'?'<section class="reading-block" id="opamp-workbench-entry"><h2>延伸操作：OP 階躍與正弦實驗</h2><p>觀察正負方向 slew、頻寬與 settling。使用來源原始教學模型；不自動套用本頁參數、不保存輸入，也不授予正式評量或實機通過。</p><a class="btn btn-primary" href="workbench/opamp-step.html">開啟階躍實驗 →</a> <a class="btn" href="workbench/opamp-sine.html">開啟正弦實驗 →</a> <a class="btn" id="opamp-course-entry" href="workbench/opamp-course.html">六課觀念 →</a></section>':'')+
      (l.id==='adc'?'<section class="reading-block" id="adc-workbench-entry"><h2>延伸操作：ADC 訊號鏈計算器</h2><p>在本站比較電流正負方向、Offset、分壓功耗、ADC code 與 C scaling 參數。計算器預設 Gain=8.2、Offset=1.65 V，與本頁範例不同；不自動傳參，也不標記完成。這不是 ADCRESULT 時序或實機驗證。</p><a class="btn btn-primary" href="workbench/adc.html">開啟 ADC 訊號鏈計算器 →</a></section>':'')+
      '<section class="reading-block"><h2>30 秒觀念確認</h2><div id="quick-check">'+quick(l)+'</div></section>'+
      stationEnd(c,l)+teaser+'<div class="lesson-bottom"><button type="button" class="btn '+(completed.has(l.id)?'btn-muted':'btn-primary')+'" data-action="complete">'+(completed.has(l.id)?'✓ 已標記完成':'✓ 標記這節已完成')+'</button><div class="lesson-pager">'+(prev?buttonLink(lessonPath(prev.chapter,prev.lesson),'← 上一節'):'')+(next?buttonLink(lessonPath(next.chapter,next.lesson),'下一節 →',true):buttonLink('#home','返回總覽 →',true))+'</div></div>'+(LV?'<p class="lesson-next-hint muted">標記完成後，這節的測驗、誤解與逐頁卡片會排進<a href="#review">今日複習</a>。</p>':'')+'</div>';
  }
  // Page references may contain multiple ranges, e.g. "31–35、41–46".
  function pageNumbers(spec){
    var pages=new Set(),pattern=/(\d+)\s*[–—-]\s*(\d+)|(\d+)/g,match;
    while((match=pattern.exec(spec||''))!==null){
      if(match[3]){pages.add(Number(match[3]));continue}
      var start=Number(match[1]),end=Number(match[2]);
      for(var p=start;p<=Math.min(end,pageCount);p++)pages.add(p);
    }
    return pages;
  }
  function related(c,p){
    if(!c)return [];
    return c.lessons.filter(function(l){return pageNumbers(l.pages).has(p)});
  }
  function chapterForPage(p){return D.chapters.find(function(c){return c.range[0]<=p&&p<=c.range[1]})||null}
  function slideCards(start,end){
    var cards=[];
    for(var p=start;p<=end;p++){
      var c=chapterForPage(p),matches=related(c,p),text=sourceText[p]||'',preview=!text.trim()?'請載入自己的講義 PDF 查看原文':/^\d+\s*$/.test(text.trim())?'本頁以圖片／公式為主，請載入原始 PDF':text.trim().replace(/\s+/g,' ').slice(0,110);
      var links=matches.map(function(l){return '<a href="'+lessonPath(c,l)+'" class="slide-lesson-link">'+e(l.title)+' →</a>'}).join('');
      cards.push('<article class="slide-card" id="slide-p'+p+'"><span class="slide-pageno">P.'+p+'</span><div><a class="slide-title-link" href="#slide/'+p+'"><h3>'+e(D.slideTitles[p]||('第 '+p+' 頁'))+'</h3></a><p>'+(c?e(c.short):readingSection(p)?e(readingSection(p)[2]):'原講義資訊頁')+(preview?' · '+e(preview):'')+'</p><div class="slide-card-links"><a href="#slide/'+p+'">'+e(D.pageTextLink||'查看原始文字與 PDF 對照')+' →</a>'+links+'</div></div></article>');
    }
    return cards;
  }
  function slides(c){
    var all=!c,start=all?1:c.range[0],end=all?pageCount:c.range[1],cards=slideCards(start,end),title=all?'完整原講義 '+pageCount+' 頁索引':c.title+' · 頁碼索引';
    return '<div style="--c:'+(c?c.accent:'#4899EF')+'"><a class="back-link" href="'+(c?chapterPath(c):'#home')+'">← 返回'+(c?' '+e(c.title):'總覽')+'</a><header class="page-header"><div class="eyebrow">ORIGINAL LECTURE INDEX</div><h1>'+e(title)+'</h1><p>共 '+cards.length+' 頁。'+e(D.pageTextIntro||'點擊任一頁即可查看原講義抽取文字，並可在本機載入原始 PDF，對照圖片與電路圖。')+'</p></header><div class="content-note">'+e(D.indexNote||'原講義共 107 頁：第 1–2 頁為封面／課表，第 3–106 頁為教材，第 107 頁為結尾。文字來自 PPTX 擷取，公式圖與電路圖請以原始 PDF 視覺內容為準。')+'</div>'+(all?readingLinks():'')+'<div class="slides-toolbar"><strong>'+cards.length+' 頁完整標題索引</strong>'+(c?buttonLink('#quiz/'+c.id,'章末測驗 →'):buttonLink('#home','返回主題首頁'))+'</div><div class="slide-grid">'+cards.join('')+'</div></div>';
  }

  function pageGuideData(p){return D.volume==='middle'?(window.EE_PAGE_GUIDES&&window.EE_PAGE_GUIDES[p]||null):(window.EE_UPPER_PAGE_GUIDES&&window.EE_UPPER_PAGE_GUIDES[p]||null);}
  function pageGuide(p){
    var note=D.readings&&D.readings[p];
    var pdf='<div id="source-pdf-holder"></div>';
    if(note)return '<section class="reading-block page-guide" data-guide-page="'+p+'"><h2>讀圖與推導</h2>'+
      note.paragraphs.map(function(paragraph,i){return '<p>'+e(paragraph)+'</p>'+(i===0?pdf:'');}).join('')+
      (LV&&LV.byId['reading:'+p]?LV.rateBlock('reading:'+p,'闔上這頁，你能用自己的話說明「'+note.title+'」嗎？'):'')+'</section>';
    var g=pageGuideData(p);if(!g)return pdf;
    var linked=flat.find(function(x){return x.lesson.id===g.lesson;});
    var phases=g.phases?'<div class="guide-phase-bar" aria-hidden="true">'+g.phases.map(function(x,i){
      return '<span class="guide-phase-'+i+'" style="width:'+Math.min(100,Math.max(0,Number(x.pct)))+'%"></span>';
    }).join('')+'</div><p class="guide-phases">'+g.phases.map(function(x){return e(x.name)+' '+Number(x.pct.toFixed(2))+'%';}).join(' · ')+'</p>':'';
    return '<section class="page-guide" data-guide-page="'+p+'" aria-labelledby="guide-title-'+p+'">'+
      '<header class="guide-intro"><small>'+(D.volume==='middle'?'中冊':'上冊')+'第 '+p+' 頁 · STEP BY STEP</small><h2 id="guide-title-'+p+'">'+e(g.title)+'</h2>'+
      '<p><strong>先想：</strong>'+e(g.question)+'</p><p class="guide-takeaway"><strong>一句話記住：</strong>'+e(g.takeaway)+'</p>'+
      '<p class="guide-source">以下為本站導讀，可對照自己的講義 PDF 閱讀。</p></header>'+pdf+
      '<section class="guide-section"><h3>① 用白話想像物理現象</h3>'+g.intuition.map(function(x){return '<p>'+e(x)+'</p>';}).join('')+'</section>'+
      '<section class="guide-section"><h3>② 追蹤訊號與能量流</h3><ol class="guide-steps">'+g.steps.map(function(x){
        return '<li><strong>'+e(x.title)+'</strong><p>'+e(x.detail)+'</p></li>';
      }).join('')+'</ol>'+phases+'</section>'+
      '<section class="guide-section"><h3>③ 公式一步一步來</h3><div class="guide-equations">'+g.equations.map(function(x){
        return '<div class="guide-equation"><h4>'+e(x.label)+'</h4>'+
          '<div class="guide-math" data-guide-tex="'+e(x.tex)+'"></div><div class="guide-math-fallback">'+e(x.plain)+'</div>'+
          '<p>'+e(x.why)+'</p></div>';
      }).join('')+'</div></section>'+
      '<section class="guide-section"><h3>④ 帶數字算一次</h3><p class="guide-given">'+e(g.worked.given)+'</p>'+
        '<ol class="guide-worked">'+g.worked.steps.map(function(x){return '<li>'+e(x)+'</li>';}).join('')+'</ol>'+
        '<p class="guide-result"><strong>算完應該理解：</strong>'+e(g.worked.result)+'</p></section>'+
      '<section class="guide-section"><h3>⑤ 適用條件與常見誤解</h3><ul class="guide-assumptions">'+
        g.assumptions.map(function(x){return '<li>'+e(x)+'</li>';}).join('')+'</ul>'+
        '<p class="guide-pitfall"><strong>容易搞錯：</strong>'+e(g.pitfall)+'</p></section>'+
      '<section class="guide-section"><h3>⑥ 想過再揭曉</h3><details class="guide-check"><summary>'+e(g.check.q)+'</summary>'+
        '<p>'+e(g.check.a)+'</p></details>'+(LV&&LV.byId['check:'+p]?LV.rateBlock('check:'+p,'揭曉後自評：你剛才答得出來嗎？'):'')+'<p>'+e(g.tryIt)+'</p>'+
        (linked?'<a class="guide-link" href="'+lessonPath(linked.chapter,linked.lesson)+'">前往對應的互動課節：'+e(linked.lesson.title)+' →</a>':'')+
      '</section></section>';
  }
  function typesetPageGuide(){
    if(!window.katex)return;
    main.querySelectorAll('.guide-equation').forEach(function(row){
      var target=row.querySelector('[data-guide-tex]');
      try{
        window.katex.render(target.dataset.guideTex,target,{displayMode:true,throwOnError:true,trust:false,strict:'warn'});
        var ml=target.querySelector('.katex .katex-mathml'),s=ml&&window.getComputedStyle(ml);
        if(s&&s.position==='absolute'&&s.overflow==='hidden')row.classList.add('guide-ready');
      }catch(err){target.textContent='';console.warn('Guide math unavailable',err);}
    });
  }
  function guideSearchText(p){
    var note=D.readings&&D.readings[p];
    if(note)return note.paragraphs.join(' ');
    var g=pageGuideData(p);if(!g)return '';
    return [g.title,g.question,g.takeaway,g.pitfall,g.tryIt,g.check.q,g.check.a,
      g.worked.given,g.worked.result].concat(g.intuition,g.steps.map(function(x){return x.title+' '+x.detail;}),
      g.equations.map(function(x){return x.label+' '+x.plain+' '+x.why;}),g.worked.steps,g.assumptions).join(' ');
  }
  function sourcePage(p){
    var c=chapterForPage(p),matches=related(c,p);
    var links=matches.map(function(l){return buttonLink(lessonPath(c,l),'學習：'+l.title)}).join('');
    var text=sourceText[p]||'';
    var hasOnlyPageNumber=/^\d+\s*$/.test(text.trim());
    var transcript=!text.trim()?
      '<div class="content-note">本站不收錄講義原文。請載入你自己持有的講義 PDF，在本機查看這一頁的完整內容。</div>':
      hasOnlyPageNumber?
      '<div class="content-note">本頁的可抽取文字只有頁碼或完全空白，表示主要資訊位於圖片／公式中。請載入原始 PDF 查看完整內容。</div>':
      '<pre class="slide-transcript">'+e(text)+'</pre>';
    return '<div class="lesson-layout" style="--c:'+(c?c.accent:'#4899EF')+'">'+
      '<a class="back-link" href="#slides/all">← 返回完整講義索引</a>'+
      '<header class="lesson-header"><div class="eyebrow">ORIGINAL SLIDE / '+p+' OF '+pageCount+'</div>'+
      '<h1>第 '+p+' 頁｜'+e(D.slideTitles[p])+'</h1>'+
      '<p class="lesson-lead">'+(c?'對應主題：'+e(c.title):readingSection(p)?e(readingSection(p)[2]):'封面、課程資訊或結語')+'</p>'+
      '<div class="chapter-actions">'+links+'</div></header>'+
      pageGuide(p)+
      (D.readings&&D.readings[p]?'':'<section class="reading-block"><h2>'+e(D.pageTextTitle||'原講義抽取文字')+'</h2>'+
      '<p class="muted">'+e(D.pageTextNote||'文字由原始 PPTX 擷取，可能缺漏圖片形式的公式與電路圖；原講義 PDF 才是圖形內容的依據。')+'</p>'+
      transcript+'</section>')+
      '<div class="lesson-bottom"><div class="lesson-pager">'+
      (p>1?buttonLink('#slide/'+(p-1),'← 上一頁'):'')+
      (p<pageCount?buttonLink('#slide/'+(p+1),'下一頁 →',true):'')+
      '</div>'+buttonLink('#slides/all',pageCount+' 頁完整索引')+'</div></div>';
  }
  function initQuiz(c){state.quiz={chapter:c.id,index:0,score:0,answer:null,done:false,salt:newSalt()}}
  function quiz(c){
    if(!state.quiz||state.quiz.chapter!==c.id)initQuiz(c);
    var q=state.quiz,n=c.lessons.length;
    if(q.done)return '<div class="quiz-shell"><a class="back-link" href="'+chapterPath(c)+'">← 返回本章</a><div class="panel quiz-result"><div class="eyebrow" style="justify-content:center">QUIZ COMPLETE</div><div class="score">'+q.score+' / '+n+'</div><h2>章末測驗完成</h2><p class="muted">測驗可以重複練習，不代表實機驗證。</p><button class="btn btn-primary" data-action="restart">重新作答</button></div></div>';
    var item=c.lessons[q.index].quiz;
    var choices=choiceButtons('quiz:'+c.lessons[q.index].id,item,q.answer,'quiz-answer',q.salt);
    return '<div class="quiz-shell" style="--c:'+c.accent+'"><a class="back-link" href="'+chapterPath(c)+'">← 返回 '+e(c.title)+'</a><div class="page-header"><div class="eyebrow">KNOWLEDGE CHECK</div><h1>'+e(c.short)+' · 章末測驗</h1><p>每節一題，選完會顯示正確答案與原因。</p></div><div class="quiz-meter"><span>第 '+(q.index+1)+' / '+n+' 題</span><span>目前答對 '+q.score+' 題</span></div><div class="quiz-progress"><div class="progress-track"><div class="progress-fill" style="width:'+pct(q.index,n)+'%"></div></div></div><div class="panel quiz-card"><span class="pill">第 '+(q.index+1)+' 題</span><div class="quiz-prompt">'+e(item.q)+'</div><div class="quiz-choices">'+choices+'</div>'+(q.answer===null?'':'<div class="quiz-feedback">'+e(item.reason)+'</div><div style="margin-top:18px;text-align:right"><button class="btn btn-primary" data-action="quiz-next">'+(q.index===n-1?'查看結果':'下一題 →')+'</button></div>')+'</div></div>';
  }
  // Narrow screens: the sidebar is a drawer over the page. Wide screens: the same button hides it, and the choice is kept.
  var drawer=window.matchMedia('(max-width:880px)'),sideHidden=false;
  try{sideHidden=localStorage.getItem('ee.sidebar')==='hidden'}catch(err){}
  function syncMenu(){
    var b=$('#menu-toggle'),open=drawer.matches?document.body.classList.contains('menu-open'):!sideHidden;
    var label=drawer.matches?'開啟章節目錄':open?'收起側欄':'展開側欄';
    document.body.classList.toggle('sidebar-hidden',sideHidden);
    b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',label);b.title=label;
  }
  function closeMenu(){document.body.classList.remove('menu-open');$('#sidebar-scrim').hidden=true;syncMenu()}
  // Which chapters of page guides a route shows. Review cards and the dashboard quote any chapter.
  function guideNeed(r,c,pg,isSource,sheetAll){
    if(!GL)return null;
    if(sheetAll||LV&&r.type==='review'||VV&&r.type==='progress')return 'all';
    if(LV&&r.type==='sheet'&&c)return {chapter:c.id};
    return isSource?{page:pg}:null;
  }
  // Which chapters a route reads in full. Home, the path and the map need only titles.
  function chapterNeed(r,c,sheetAll){
    if(!CL)return null;
    if(sheetAll||LV&&['review','mixed'].includes(r.type)||VV&&r.type==='progress')return 'all';
    return c&&['chapter','lesson','quiz','pretest','sheet'].includes(r.type)?{chapter:c.id}:null;
  }
  function waitFor(loader,need,keepScroll,what){
    var hash=location.hash;
    main.innerHTML='<section class="loading-card" role="status"><span class="loading-ornament">∿</span><p>載入'+what+'中…</p></section>';
    updateLearnChrome();closeMenu();
    loader.ensure(need).then(function(){if(location.hash===hash)render(keepScroll)},function(){
      if(location.hash===hash)main.innerHTML='<section class="loading-card" role="alert"><p><strong>'+what+'沒有載入成功。</strong>請確認網路連線後再試一次。</p><button class="btn btn-primary" type="button" data-action="retry-guides">重新載入</button></section>';
    });
  }
  function render(keepScroll){
    var data=current(),r=data.r,c=data.c,l=data.l,pg=Number(r.id);
    var isSource=r.type==='slide'&&/^\d+$/.test(r.id)&&pg>=1&&pg<=pageCount;
    var allSlides=r.type==='slides'&&r.id==='all';
    var learnRoute=LV&&['review','mixed','path'].includes(r.type)||VV&&(['map','progress'].includes(r.type)||r.type==='visual'&&VV.hasVisual(r.id));
    var sheetAll=LV&&r.type==='sheet'&&r.id==='all';
    var known=['home','chapter','lesson','quiz'].concat(noPages?[]:['slides','slide']).concat(LV?['review','mixed','path','pretest','sheet']:[]).concat(VV?['map','progress','visual']:[]);
    if(!known.includes(r.type)||(r.type!=='home'&&!learnRoute&&!sheetAll&&!c&&!allSlides&&!isSource)||(r.type==='lesson'&&!l)){
      location.hash='#home';return;
    }
    updateSidebar(r);updateBreadcrumb(r,c,l);updateEditionLink(r);
    var need=guideNeed(r,c,pg,isSource,sheetAll);
    if(need&&!GL.ready(need)){waitFor(GL,need,keepScroll,'導讀');return}
    var chapterNeeded=chapterNeed(r,c,sheetAll);
    if(chapterNeeded&&!CL.ready(chapterNeeded)){waitFor(CL,chapterNeeded,keepScroll,'課程內容');return}
    if(r.type==='home')main.innerHTML=home();
    else if(r.type==='chapter'){main.innerHTML=chapter(c);window.EE_LABS.mount(c.lab,$('#lab-holder'))}
    else if(r.type==='lesson'){main.innerHTML=lesson(c,l);if(window.EE_INTERACTIVE&&$('#lesson-interactive'))window.EE_INTERACTIVE.mount(c,l,$('#lesson-interactive'),{explore:!!l.hook})}
    else if(r.type==='slides')main.innerHTML=slides(c);
    else if(r.type==='slide'){main.innerHTML=sourcePage(pg);if(window.EE_SOURCE_PDF)window.EE_SOURCE_PDF.mount($('#source-pdf-holder'),pg)}
    else if(r.type==='quiz')main.innerHTML=quiz(c);
    else if(r.type==='review')main.innerHTML=LV.review();
    else if(r.type==='mixed')main.innerHTML=LV.mixed();
    else if(r.type==='path')main.innerHTML=LV.path();
    else if(r.type==='pretest')main.innerHTML=LV.pretest(c);
    else if(r.type==='sheet')main.innerHTML=LV.sheet(sheetAll?null:c);
    else if(r.type==='map'){main.innerHTML=VV.map();VV.bindMap(main)}
    else if(r.type==='progress')main.innerHTML=VV.progress();
    else if(r.type==='visual'){main.innerHTML=VV.visualPage(r.id);VV.mountVisual(r.id)}
    if(VV&&r.type==='lesson')VV.mountLesson(l.id);
    if(LV&&r.type==='lesson')LV.watchExplain($('#lesson-interactive'));
    if(LV)LV.typeset(main);
    var learnTitles={review:'今日複習',mixed:'跨章混合測驗',path:'學習路徑',pretest:'前測',sheet:'公式條件速查卡',map:'知識地圖',progress:'學習儀表板',visual:'電路動畫與推導'};
    updateLearnChrome();
    document.title=(learnTitles[r.type]?learnTitles[r.type]+(c?'｜'+c.short:''):r.type==='home'?'總覽':isSource?'第 '+pg+' 頁原講義':l?l.title:allSlides?pageCount+' 頁講義索引':c.title)+'｜EE Handouts';
    if(r.type==='lesson')typesetFormulas();
    if(r.type==='slide')typesetPageGuide();
    closeMenu();
    if(!keepScroll)window.scrollTo(0,0);
  }
  var searchOverlay=$('#search-overlay'),searchInput=$('#search-input');
  function searchItems(q){
    var s=q.trim().toLowerCase().replace(/^頁碼\s*/,'').replace(/^第\s*(\d+)\s*頁$/,'$1'),items=[];
    D.chapters.forEach(function(c){
      items.push({type:'chapter',title:c.title,subtitle:'主題'+(noPages?'':' · P.'+c.range[0]+'–'+c.range[1]),url:chapterPath(c),text:c.title+' '+c.short+' '+c.subtitle});
      c.lessons.forEach(function(l){var full=[l.title,l.lead,l.formula,l.example,l.trap].concat(l.hook?[l.hook.scene,l.hook.ask,l.hook.teaser]:[],l.explain||[],l.points||[],[l.quiz?.q||'',(l.quiz?.choices||[]).join(' '),l.quiz?.reason||''],(l.open||[]).map(function(o){return o.q}),sectionText(l)).join(' ');items.push({type:'lesson',title:l.title,subtitle:c.short+(noPages?'':' · P.'+l.pages),url:lessonPath(c,l),text:full})});
    });
    for(var p=1;p<=pageCount;p++){
      var c=chapterForPage(p),raw=(sourceText[p]||'');
      items.push({type:'slide',title:'P.'+p+' '+D.slideTitles[p],subtitle:(c?c.short:readingSection(p)?readingSection(p)[2]:'原講義資訊頁')+' · 原講義第 '+p+' 頁',url:'#slide/'+p,text:'P.'+p+' 第'+p+'頁 '+D.slideTitles[p]+' '+raw+' '+guideSearchText(p)});
    }
    if(!s)return items.filter(function(x){return x.type==='chapter'});
    return items.filter(function(x){return (x.text+' '+x.subtitle).toLowerCase().includes(s)}).sort(function(a,b){function score(x){return (x.title.toLowerCase().startsWith(s)?3:0)+(x.title.toLowerCase().includes(s)?2:0)+(x.type==='lesson'?1:0)}return score(b)-score(a)}).slice(0,35);
  }
  function drawSearch(){
    var items=state.searchItems,note='';
    var rest=CL?'課程內容':'逐頁導讀';
    if(state.searchGuides==='loading')note='<div class="result-group search-note" role="status">正在載入其餘章節的'+rest+'，結果還不完整…</div>';
    else if(state.searchGuides==='failed')note='<div class="search-empty search-note" role="alert">部分'+rest+'沒有載入成功，結果可能不完整。請確認網路後再試一次。<br><button type="button" class="btn" data-action="retry-search-guides">重新載入</button></div>';
    $('#search-results').innerHTML=note+(items.length?'<div class="result-group">'+(searchInput.value?'搜尋結果':'選擇主題')+' · '+items.length+' 筆</div>'+items.map(function(x,i){return '<a href="'+e(x.url)+'" class="search-result '+(i===state.searchIndex?'selected':'')+'"><span>'+(x.type==='chapter'?'◈':x.type==='lesson'?'↗':'#')+'</span><div><strong>'+e(x.title)+'</strong><small>'+e(x.subtitle)+'</small></div></a>'}).join(''):note?'':'<div class="search-empty">沒有找到結果。試試「電感」「THD」「PWM」「25」「ADC」。</div>');
  }
  function refreshSearch(){state.searchItems=searchItems(searchInput.value);state.searchIndex=0;drawSearch()}
  function openSearch(){
    state.lastFocus=document.activeElement;searchOverlay.hidden=false;searchInput.value='';refreshSearch();searchInput.focus();
    loadSearchGuides();
  }
  // Search covers every page guide and every lesson. Until the rest arrive the list is partial: say so, and hold Enter
  // (state.searchGo) so it acts on the complete list. A failed download is shown with a way to retry.
  function loadSearchGuides(){
    if((!GL||GL.ready('all'))&&(!CL||CL.ready('all'))){state.searchGuides='';return}
    state.searchGuides='loading';state.searchGo=false;drawSearch();
    Promise.all([GL?GL.ensure('all'):null,CL?CL.ensure('all'):null]).then(function(){
      state.searchGuides='';
      if(searchOverlay.hidden)return;
      var go=state.searchGo;state.searchGo=false;refreshSearch();
      if(go&&state.searchItems.length){location.hash=state.searchItems[0].url;closeSearch()}
    },function(){state.searchGuides='failed';state.searchGo=false;if(!searchOverlay.hidden)drawSearch()});
  }
  function closeSearch(){searchOverlay.hidden=true;if(state.lastFocus&&state.lastFocus.focus)state.lastFocus.focus()}
  function trapSearchTab(ev){
    if(searchOverlay.hidden||ev.key!=='Tab')return;
    var nodes=Array.from(searchOverlay.querySelectorAll('input:not([disabled]),button:not([disabled]),a[href]')).filter(function(n){return n.getClientRects().length>0});
    if(!nodes.length)return;
    var first=nodes[0],last=nodes[nodes.length-1];
    if(ev.shiftKey&&(document.activeElement===first||!searchOverlay.contains(document.activeElement))){ev.preventDefault();last.focus()}
    else if(!ev.shiftKey&&(document.activeElement===last||!searchOverlay.contains(document.activeElement))){ev.preventDefault();first.focus()}
  }
  // Folded derivations: printing shows all of them; the expand-all button follows manual toggles.
  window.addEventListener('beforeprint',function(){document.querySelectorAll('details.deep-section').forEach(function(d){d.open=true})});
  document.addEventListener('toggle',function(ev){
    if(!ev.target.matches||!ev.target.matches('details.deep-section'))return;
    var btn=document.querySelector('.deep-toggle'),all=Array.from(document.querySelectorAll('details.deep-section'));
    if(!btn)return;var every=all.every(function(d){return d.open});
    btn.setAttribute('aria-expanded',String(every));btn.textContent=every?'全部收合':'全部展開';
  },true);
  $('#search-trigger').addEventListener('click',openSearch);
  $('#search-close').addEventListener('click',closeSearch);
  $('#search-backdrop').addEventListener('click',closeSearch);
  searchInput.addEventListener('input',function(){state.searchGo=false;refreshSearch()});
  searchInput.addEventListener('keydown',function(ev){
    if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){ev.preventDefault();if(state.searchItems.length){state.searchIndex=(state.searchIndex+(ev.key==='ArrowDown'?1:-1)+state.searchItems.length)%state.searchItems.length;drawSearch();var targets=$('.search-result.selected');if(targets)targets.scrollIntoView({block:'nearest'})}}
    if(ev.key==='Enter'&&state.searchGuides==='loading'){ev.preventDefault();state.searchGo=true;return}
    if(ev.key==='Enter'&&state.searchItems.length){ev.preventDefault();location.hash=state.searchItems[state.searchIndex].url;closeSearch()}
  });
  $('#search-results').addEventListener('click',function(ev){
    if(ev.target.closest('[data-action="retry-search-guides"]')){loadSearchGuides();searchInput.focus();return}
    if(ev.target.closest('a'))closeSearch();
  });
  $('#menu-toggle').addEventListener('click',function(){
    if(drawer.matches){var opened=document.body.classList.toggle('menu-open');$('#sidebar-scrim').hidden=!opened}
    else{sideHidden=!sideHidden;try{localStorage.setItem('ee.sidebar',sideHidden?'hidden':'shown')}catch(err){}}
    syncMenu();
  });
  drawer.addEventListener('change',closeMenu);
  $('#sidebar-scrim').addEventListener('click',closeMenu);
  $('#theme-toggle').addEventListener('click',function(){theme=theme==='light'?'dark':'light';document.documentElement.dataset.theme=theme;try{localStorage.setItem('ee.theme',theme)}catch(ev){}});
  document.addEventListener('keydown',function(ev){trapSearchTab(ev);if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();openSearch()}else if(ev.key==='Escape'){if(!searchOverlay.hidden)closeSearch();else closeMenu()}});
  main.addEventListener('click',function(ev){
    var b=ev.target.closest('button[data-action]');if(!b)return;
    var d=current(),c=d.c,l=d.l,act=b.dataset.action;
    if(act==='retry-guides'){render();return}
    if(LV&&LV.onClick(b,c,l,rerenderLearn))return;
    if(act==='complete'&&l){
      var marking=!completed.has(l.id);setCompleted(l.id,marking);
      if(marking){if(LV){var added=LV.introduceLesson(l.id);toast(added?'已加入 '+added+' 張複習卡':'這節的卡片已在複習中')}}
      refreshChrome();updateCompleteButton(b,l);
    }
    if(act==='deep-toggle-all'){var all=Array.from(document.querySelectorAll('details.deep-section')),openAll=b.getAttribute('aria-expanded')!=='true';all.forEach(function(d){d.open=openAll});b.setAttribute('aria-expanded',String(openAll));b.textContent=openAll?'全部收合':'全部展開';return}
      if(act==='hook-pick'&&l&&l.hook&&state.hookAnswer[l.id]===undefined){state.hookAnswer[l.id]=Number(b.dataset.index);$('#lesson-hook').innerHTML=hookCard(l);return}
    if(act==='quick'&&l&&state.quickAnswer[l.id]===undefined){state.quickAnswer[l.id]=Number(b.dataset.index);if(LV){LV.store.introduce(['quiz:'+l.id],Date.now());LV.rateQuiz(l.id,state.quickAnswer[l.id]===l.quiz.correct);refreshChrome()}$('#quick-check').innerHTML=quick(l)}
    if(act==='quiz-answer'&&c&&state.quiz&&state.quiz.answer===null){var answer=Number(b.dataset.index);state.quiz.answer=answer;if(answer===c.lessons[state.quiz.index].quiz.correct)state.quiz.score++;if(LV){var ql=c.lessons[state.quiz.index];LV.store.introduce(['quiz:'+ql.id],Date.now());LV.rateQuiz(ql.id,answer===ql.quiz.correct)}main.innerHTML=quiz(c)}
    if(act==='quiz-next'&&c&&state.quiz){state.quiz.index++;state.quiz.answer=null;if(state.quiz.index>=c.lessons.length){state.quiz.done=true;if(LV){LV.quizRecord(c.id,state.quiz.score,c.lessons.length);refreshChrome()}}main.innerHTML=quiz(c);window.scrollTo(0,0)}
    if(act==='restart'&&c){initQuiz(c);main.innerHTML=quiz(c)}
  });
  var katexCSS=document.querySelector('link[href*="katex.min.css"]');
  if(katexCSS)katexCSS.addEventListener('load',function(){
    if(current().r.type==='lesson')typesetFormulas();
  });
  window.addEventListener('load',function(){
    if(current().r.type==='lesson')typesetFormulas();
  });
  function rerenderLearn(){
    var d=current();
    if(['review','mixed','pretest','path','sheet'].includes(d.r.type))render(true);
  }
  document.addEventListener('keydown',function(ev){
    if(!LV||!searchOverlay.hidden)return;
    var action=LV.onKey(ev,route().type);
    if(action)LV.keyAction(action,rerenderLearn);
  });
  function updateCompleteButton(b,l){
    var on=completed.has(l.id);b.textContent=on?'✓ 已標記完成':'✓ 標記這節已完成';
    b.classList.toggle('btn-primary',!on);b.classList.toggle('btn-muted',on);
  }
  window.addEventListener('hashchange',function(){render()});
  // Another tab, or a restored backup, changed this volume's record.
  window.addEventListener('storage',function(ev){
    if(ev.key!==null&&ev.key!==progressKey&&ev.key!==progressKey+'.learn')return;
    syncCompleted();if(LV)LV.store.reload();
    var d=current(),b=$('button[data-action="complete"]',main);
    // Pages with inputs or running models keep their state; only summaries redraw.
    if(['home','path','review','map','progress'].includes(d.r.type))render(true);
    else{refreshChrome();if(b&&d.l)updateCompleteButton(b,d.l)}
  });
  initLearning();
  // A chapter of guides arrived: fill in its review cards and refresh the counts that depend on them.
  if(GL)GL.onLoad(function(){
    if(!LV)return;
    LV.hydrate();
    // Without the index the cards themselves were missing until now, so summaries drawn earlier are stale.
    if(!GL.chunked&&['home','path','map'].includes(route().type))render(true);else refreshChrome();
  });
  // A chapter of lessons arrived: its review cards get their text.
  if(CL)CL.onLoad(function(){if(LV)LV.hydrate();refreshChrome()});
  render();
}
  // A volume whose lessons load by chapter (chapter-loader.js) starts from its index. Without the
  // index, the chapter source files are loaded first.
  var boot=window.EE_CHAPTERS;
  if(boot&&!boot.ready('boot'))boot.ensure('boot').then(start,function(){document.getElementById('main-content').textContent='課程資料未能載入。請重新整理頁面。'});
  else start();
})();

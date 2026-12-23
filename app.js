/* Advanced Investment revision app — offline, no account */
(function(){
"use strict";
var C=window.CONTENT, ITEMS=C.items, TOPICS=C.topics;
var BY={}; ITEMS.forEach(function(it){BY[it.id]=it;});
var T={}; TOPICS.forEach(function(t){T[t.id]=t;});
var EXAM=new Date(C.meta.exam).getTime();
var KEY="aiRev.v2";
var MIN_PER_ITEM=1.25;

/* ---------- store ---------- */
var S={items:{},log:[],sessions:0};
function load(){try{var r=localStorage.getItem(KEY);if(r){var o=JSON.parse(r);S.items=o.items||{};S.log=o.log||[];S.sessions=o.sessions||0;}}catch(e){}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S));}catch(e){toast("مش قادر أحفظ التقدم على الجهاز");}}
load();

function st(id){return S.items[id]||null;}
function mins(now){return Math.max(0,Math.round((EXAM-now)/60000));}
function hoursLeft(now){return mins(now)/60;}

/* ---------- scheduling (FSRS-lite, capped at the exam) ---------- */
function rate(id,good,rating){ /* rating 0=again 1=hard 2=good 3=easy */
  var s=st(id)||{s:0,d:2.5,reps:0,lapses:0,due:0};
  s.reps++; if(!good) s.lapses++;
  s.d=Math.min(5,Math.max(1,s.d+(good?(rating===3?-0.2:-0.05):0.35)));
  var base=[6,18,60,180][rating];
  var mult=[1,1.5,2.4,3.6][rating];
  s.s=s.s<=0?base:Math.max(base,Math.round(s.s*mult));
  s.due=Date.now()+s.s*60000;
  s.last=rating; s.lastGood=!!good; s.ts=Date.now();
  if(s.due>EXAM-15*60000) s.due=EXAM-15*60000;   /* never schedule past the exam */
  S.items[id]=s; save();
}
function isDue(id,now){var s=st(id);return s&&s.due<=now;}
function isNew(id){return !st(id);}
function isKnown(id){var s=st(id);return s&&s.reps>=2&&s.lastGood&&s.last>=2;}

/* ---------- topic helpers ---------- */
function topicItems(tid){return ITEMS.filter(function(i){return i.t===tid;});}
function topicStat(tid){var a=topicItems(tid),seen=0,known=0;
  a.forEach(function(i){var s=st(i.id);if(s){seen++;if(isKnown(i.id))known++;}});
  return {n:a.length,seen:seen,known:known,mastery:a.length?Math.round(known/a.length*100):0,cover:a.length?Math.round(seen/a.length*100):0};}

/* ---------- plan ---------- */
function buildPlan(now){
  var plan=[]; var hLeft=hoursLeft(now);
  var due=ITEMS.filter(function(i){return isDue(i.id,now);}).map(function(i){return i.id;});
  if(due.length) plan.push({k:"review",n:due.length,ids:due.slice(0,30),
    title:"استرجاع مستحق",desc:due.length+" سؤال مستحق من اللي درسته",min:Math.round(Math.min(due.length,30)*MIN_PER_ITEM)});
  /* weakest topic with unseen items, else weakest by mastery */
  var ranked=TOPICS.map(function(t){return {t:t,s:topicStat(t.id)};})
    .sort(function(a,b){var A=a.s,B=b.s;
      if((A.seen===0)!==(B.seen===0)) return A.seen===0?-1:1;
      return A.mastery-B.mastery;});
  var weak=ranked[0];
  if(weak){
    var pool, title, desc;
    if(hLeft<7){ /* time is short: fix weak spots only, no new material */
      pool=topicItems(weak.t.id).filter(function(i){return st(i.id)&&!isKnown(i.id);});
      if(!pool.length) pool=topicItems(weak.t.id).filter(function(i){return !st(i.id);});
      title="إصلاح أضعف موضوع: "+weak.t.ar; desc="وقت قصير — أسئلة غلطت فيها أو مش ثابتة";
    } else {
      pool=topicItems(weak.t.id).filter(function(i){return !st(i.id);});
      if(!pool.length) pool=topicItems(weak.t.id).filter(function(i){return !isKnown(i.id);});
      title="تعلّم: "+weak.t.ar; desc=weak.s.seen===0?"موضوع لسه ما بدأته":("إتقانك فيه "+weak.s.mastery+"% — أضعف موضوع عندك");
    }
    var lim=hLeft<7?6:10;
    if(pool.length) plan.push({k:"topic",tid:weak.t.id,ids:pool.slice(0,lim).map(function(i){return i.id;}),
      title:title,desc:desc,min:Math.round(lim*MIN_PER_ITEM)});
  }
  /* interleaved mixed drill */
  var mix=ITEMS.filter(function(i){return st(i.id)&&!isDue(i.id,now);}).slice(0,400);
  mix=shuffle(mix).slice(0,12).map(function(i){return i.id;});
  if(mix.length) plan.push({k:"mix",ids:mix,title:"تدريب مختلط",desc:"أسئلة من مواضيع مختلفة بالتبادل (interleaving)",min:Math.round(mix.length*MIN_PER_ITEM)});
  /* mini mock */
  var mock=shuffle(ITEMS.slice()).slice(0,15).map(function(i){return i.id;});
  plan.push({k:"mock",ids:mock,title:"امتحان مصغر",desc:"١٥ سؤال بدون مساعدة، زي الورقة",min:Math.round(15*MIN_PER_ITEM)});
  return plan;
}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}

/* ---------- ui helpers ---------- */
var view=document.getElementById("view");
function el(h){var d=document.createElement("div");d.innerHTML=h.trim();return d.firstElementChild;}
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
var toastT;
function toast(m){var t=document.getElementById("toast");t.textContent=m;t.classList.add("on");
  clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove("on");},2200);}
function tick(){
  var m=mins(Date.now()),h=Math.floor(m/60),d=Math.floor(h/24);
  var s=d>0?("باقي "+d+" يوم و "+Math.round(h%24)+" ساعة"):("باقي "+h+" ساعة و "+(m%60)+" دقيقة");
  var c=document.getElementById("countdown");c.textContent=s;
  c.className="pill"+(m<18*60?" hot":"");
}
setInterval(tick,30000); tick();

/* ---------- router ---------- */
var tab="today";
document.querySelectorAll("nav.tabs button").forEach(function(b){
  b.onclick=function(){tab=b.dataset.tab;render();};
});
function render(){
  document.querySelectorAll("nav.tabs button").forEach(function(b){b.classList.toggle("on",b.dataset.tab===tab);});
  if(tab==="today") return renderToday();
  if(tab==="learn") return renderLearn();
  if(tab==="drill") return renderDrillHome();
  if(tab==="progress") return renderProgress();
}
window.go=function(t){tab=t;if(location.hash!=="#"+t)history.replaceState(null,"","#"+t);render();window.scrollTo(0,0);};

/* ---------- today ---------- */
function renderToday(){
  var now=Date.now(), h=hoursLeft(now);
  var total=ITEMS.length, seen=0,known=0;
  ITEMS.forEach(function(i){if(st(i.id)){seen++;if(isKnown(i.id))known++;}});
  var due=ITEMS.filter(function(i){return isDue(i.id,now);}).length;
  var plan=buildPlan(now);
  var studyHours=Math.max(0,Math.min(h-8,14)); /* assume sleep, cap */
  var pct=Math.round(known/total*100);
  view.innerHTML="";
  view.appendChild(el(
    '<div class="card">'+
    '<div class="dim small">Advanced Investment — الامتحان الخميس ٢٤ ديسمبر ١٢:٠٠</div>'+
    '<div class="big">'+ (due? ("<span class=\'mono\' style=\'font-size:26px\'>"+due+"</span> سؤال مستحق") : ("<span class=\'mono\' style=\'font-size:26px\'>"+known+"</span> من <span class=\'mono\' style=\'font-size:26px\'>"+total+"</span> بتعرفهم")) +'</div>'+
    '<div class="bar '+(pct>60?"ok":"")+'"><i style="width:'+pct+'%"></i></div>'+
    '<div class="small dim">بتعرف '+known+' من '+total+' سؤال ('+pct+'%) · شفت '+seen+' · '+
      (h>1?("متبقي "+Math.round(h)+" ساعة، منها حوالي "+Math.round(studyHours)+" للدراسة"):"الامتحان قرب جدًا")+'</div>'+
    '</div>'));
  var first=plan[0];
  if(first){
    var b=el('<div class="card"><h2>ابدأ بده</h2><p class="dim small">'+esc(first.desc)+'</p>'+
      '<button class="btn primary" id="go">'+esc(first.title)+' · '+first.min+' دقيقة</button></div>');
    b.querySelector("#go").onclick=function(){startSession(first.ids,first.k,first.title);};
    view.appendChild(b);
  }
  var list=el('<div class="card"><h2>خطة الجلسات</h2><div id="pl"></div></div>');
  var pl=list.querySelector("#pl");
  plan.forEach(function(p,ix){
    var row=el('<div class="topic"><div class="ic">'+(ix+1)+'</div><div class="t"><b>'+esc(p.title)+'</b>'+
      '<span>'+esc(p.desc)+' · '+p.min+' دقيقة</span></div><span class="tag">'+p.ids.length+'</span></div>');
    row.onclick=function(){startSession(p.ids,p.k,p.title);};
    pl.appendChild(row);
  });
  view.appendChild(list);
  var tip=el('<div class="card tight"><div class="dim small">قاعدة اليوم: استرجاع مش قراءة. '+
    'جاوب قبل ما تبص على الحل، واللي تغلط فيه هيرجع لك تاني بعد شوية. '+
    'ضيف التطبيق للشاشة الرئيسية (Add to Home Screen) عشان يشتغل من غير نت.</div></div>');
  view.appendChild(tip);
}

/* ---------- learn ---------- */
function renderLearn(){
  view.innerHTML="";
  view.appendChild(el('<div class="card tight"><h2>المواضيع</h2><div class="dim small">English term أولًا، الشرح تحته، وبعدها مثال محلول. كل موضوع فيه تدريب.</div></div>'));
  TOPICS.forEach(function(t){
    var s=topicStat(t.id);
    var d=el('<div class="topic"><div class="ic">'+topicIcon(t.id)+'</div><div class="t"><b>'+esc(t.ar)+'</b>'+
      '<span class="en" style="font-size:12px;color:#97a1b3">'+esc(t.en)+'</span>'+
      '<div class="bar '+(s.mastery>60?"ok":"")+'" style="margin-top:6px"><i style="width:'+s.mastery+'%"></i></div>'+
      '<span>'+s.mastery+'% إتقان · '+s.n+' سؤال</span></div><span class="tag">›</span></div>');
    d.onclick=function(){renderTopic(t.id);};
    view.appendChild(d);
  });
}
function topicIcon(id){return {port:"Σ",chart:"🕯",sr:"⇅",fib:"φ",ind:"∿",opt:"⇄",fut:"⇢",swap:"⇋",theory:"؟"}[id]||"•";}
function renderTopic(tid){
  var t=T[tid], s=topicStat(tid);
  view.innerHTML="";
  var head=el('<div class="card"><div class="dim small en">'+esc(t.en)+'</div><h2>'+esc(t.ar)+'</h2>'+
    '<p class="small">'+esc(t.blurb||"")+'</p>'+
    '<button class="btn primary" id="d">درّب على الموضوع · '+s.n+' سؤال</button></div>');
  head.querySelector("#d").onclick=function(){startSession(shuffle(topicItems(tid).slice()).map(function(i){return i.id;}),"topic",t.ar);};
  view.appendChild(head);
  if(t.gallery&&t.gallery.length){
    var gal='<div class="card"><h2>بطاقة الأشكال</h2><div class="dim small">الشكل هو اللي بيقول الاسم، والترند اللي قبله هو اللي بيقول الإشارة.</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">';
    t.gallery.forEach(function(g){ gal+='<div style="border:1px solid var(--line);border-radius:12px;padding:6px;background:#0f1420">'+g.svg+
      '<div class="small" style="text-align:center"><b class="en" style="display:block;font-size:11px">'+esc(g.en)+'</b>'+esc(g.ar)+'</div></div>'; });
    gal+='</div></div>';
    view.appendChild(el(gal));
  }
  view.appendChild(el('<div class="card"><h2>المعادلات</h2><div id="fs"></div></div>'));
  var fs=view.querySelector("#fs");
  (t.formulas||[]).forEach(function(f){
    var h='<div class="formula"><div class="en">'+esc(f.en)+'</div><div>'+esc(f.ar)+'</div>';
    if(f.comps&&f.comps.length){h+='<ul style="padding:0">'+f.comps.map(function(c){return '<li><div class="sym mono">'+esc(c[0])+'</div><div class="desc">'+esc(c[1])+'</div></li>';}).join("")+'</ul>';}
    if(f.ex&&f.ex.steps&&f.ex.steps.length){
      h+='<div style="margin-top:8px" class="small dim">مثال: '+esc(f.ex.q||"")+'</div><ul class="steps">'+
        f.ex.steps.map(function(st){return '<li><span class="lab">'+esc(st[0])+'</span><span class="mono">'+esc(st[1])+' = '+esc(st[2])+'</span></li>';}).join("")+'</ul>';
    }
    h+='</div>'; fs.appendChild(el(h));
  });
  view.appendChild(el('<div class="card"><h2>قواعد تحفظها</h2>'+
    (t.rules||[]).map(function(r){return '<div class="rule"><div class="e">'+esc(r[0])+'</div><div class="a">'+esc(r[1])+'</div></div>';}).join("")+
    '</div>'));
  view.appendChild(el('<div class="card"><h2>أخطاء بتتكرر</h2>'+
    (t.traps||[]).map(function(x){return '<div class="warnbox" style="margin:8px 0"><b>'+esc(x[0])+'</b><br>'+esc(x[1])+'</div>';}).join("")+
    '</div>'));
  var back=el('<button class="btn ghost">‹ كل المواضيع</button>'); back.onclick=function(){renderLearn();};
  view.appendChild(back); window.scrollTo(0,0);
}

/* ---------- drill ---------- */
function renderDrillHome(){
  var now=Date.now();
  var due=ITEMS.filter(function(i){return isDue(i.id,now);}).map(function(i){return i.id;});
  var news=ITEMS.filter(function(i){return !st(i.id);}).map(function(i){return i.id;});
  view.innerHTML="";
  view.appendChild(el('<div class="card"><h2>درّب</h2><p class="dim small">الأسئلة بتيجي بالتبادل من كل المواضيع. جاوب، شوف الحل خطوة بخطوة، وقيّم نفسك — التقييم هو اللي بيحدد إمتى السؤال يرجع لك.</p></div>'));
  var c1=el('<div class="card"><b>اللي مستحق دلوقتي</b><p class="dim small">'+due.length+' سؤال</p><button class="btn primary" '+(due.length?"":"disabled")+'>ابدأ الاسترجاع</button></div>');
  c1.querySelector("button").onclick=function(){startSession(due.slice(0,40),"review","استرجاع مستحق");};
  view.appendChild(c1);
  var c2=el('<div class="card"><b>أسئلة جديدة</b><p class="dim small">'+news.length+' سؤال لسه ما شفته</p><button class="btn" '+(news.length?"":"disabled")+'>ابدأ ١٢ سؤال جديد</button></div>');
  c2.querySelector("button").onclick=function(){startSession(shuffle(news).slice(0,12),"new","أسئلة جديدة");};
  view.appendChild(c2);
  var c3=el('<div class="card"><b>امتحان مصغر</b><p class="dim small">١٥ سؤال مختلط بدون مساعدة</p><button class="btn">ابدأ</button></div>');
  c3.querySelector("button").onclick=function(){startSession(shuffle(ITEMS.slice()).slice(0,15).map(function(i){return i.id;}),"mock","امتحان مصغر");};
  view.appendChild(c3);
}

var SES=null;
function startSession(ids,mode,title){
  if(!ids||!ids.length){toast("مفيش أسئلة في الاختيار ده");return;}
  SES={ids:ids.slice(),i:0,ok:0,bad:0,wrong:[],mode:mode,title:title,start:Date.now(),answered:false};
  renderQuestion();
}
function renderQuestion(){
  if(!SES) return renderDrillHome();
  if(SES.i>=SES.ids.length) return renderSummary();
  var it=BY[SES.ids[SES.i]];
  SES.answered=false;
  var pct=Math.round(SES.i/SES.ids.length*100);
  view.innerHTML="";
  view.appendChild(el('<div class="card tight"><div class="row" style="align-items:center">'+
    '<span class="dim small">'+esc(SES.title)+'</span><span class="dim small" style="text-align:left">'+(SES.i+1)+' / '+SES.ids.length+'</span></div>'+
    '<div class="bar"><i style="width:'+pct+'%"></i></div></div>'));
  var card=el('<div class="card"><div class="small dim" style="margin-bottom:6px">'+
    '<span class="tag">'+esc((T[it.t]||{}).ar||"")+'</span> <span class="dim">'+esc(it.src||"")+'</span></div>'+
    '<div class="qtext">'+esc(it.q)+'</div>'+(it.img||'')+'<div id="opts" style="margin-top:10px"></div><div id="fb"></div></div>');
  var opts=card.querySelector("#opts");
  it.opts.forEach(function(o,ix){
    var b=document.createElement("button"); b.className="opt";
    var lab=/^[-−0-9]/.test(o)?('<span class="num">'+esc(o)+'</span>'):esc(o);
    b.innerHTML='<span class="k">'+"أبجد"[ix]+'</span>'+lab;
    b.onclick=function(){answer(ix);};
    opts.appendChild(b);
  });
  view.appendChild(card);
  window.scrollTo(0,0);
}
function answer(ix){
  if(SES.answered) return;
  SES.answered=true;
  var it=BY[SES.ids[SES.i]];
  var good=ix===it.a;
  if(good) SES.ok++; else {SES.bad++;SES.wrong.push(it.id);}
  rate(it.id,good,good?2:0);
  if(!good){S.log.unshift({id:it.id,q:it.q,why:it.why,ts:Date.now(),t:it.t});S.log=S.log.slice(0,60);save();}
  var btns=view.querySelectorAll("#opts .opt");
  btns.forEach(function(b,k){ b.disabled=true;
    if(k===it.a) b.classList.add("ok");
    if(k===ix&&!good) b.classList.add("bad");
  });
  var fb=view.querySelector("#fb");
  var steps=(it.steps||[]).map(function(s){
    return '<li><span class="lab">'+esc(s[0])+'</span><span class="mono">'+esc(s[1])+(s[2]?(' = '+esc(s[2])):'')+'</span></li>';}).join("");
  fb.innerHTML='<div class="fb '+(good?"ok":"bad")+'">'+
    '<b>'+(good?"صح ✓":"الإجابة الصح: "+('<span class=\'num\'>'+esc(it.opts[it.a])+'</span>'))+'</b>'+
    (it.why?'<p class="small">'+esc(it.why)+'</p>':'')+
    (steps?'<ul class="steps">'+steps+'</ul>':'')+
    '<div class="small dim" style="margin-top:8px">قيّم نفسك: ده اللي بيحدد امتى السؤال يرجع</div>'+
    '<div class="grid2" style="margin-top:8px">'+
      '<button class="btn" data-r="0">نسيتها</button>'+
      '<button class="btn" data-r="1">بالعافية</button>'+
      '<button class="btn" data-r="2">تمام</button>'+
      '<button class="btn primary" data-r="3">سهل</button>'+
    '</div></div>';
  fb.querySelectorAll("[data-r]").forEach(function(b){
    b.onclick=function(){ rate(it.id,good,parseInt(b.dataset.r,10)); next(); };
  });
}
function next(){ SES.i++; renderQuestion(); }
function renderSummary(){
  var acc=SES.ids.length?Math.round(SES.ok/SES.ids.length*100):0;
  var minsUsed=Math.max(1,Math.round((Date.now()-SES.start)/60000));
  S.sessions++; save();
  view.innerHTML="";
  var byTopic={};
  SES.wrong.forEach(function(id){var t=BY[id].t;byTopic[t]=(byTopic[t]||0)+1;});
  var weak=Object.keys(byTopic).sort(function(a,b){return byTopic[b]-byTopic[a];})
    .map(function(t){return '<span class="tag bad">'+esc((T[t]||{}).ar||t)+' · '+byTopic[t]+'</span>';}).join(" ");
  view.appendChild(el('<div class="card"><h2>خلصت الجلسة</h2>'+
    '<div class="big">'+acc+'%</div><p class="dim small">'+SES.ok+' صح من '+SES.ids.length+' · '+minsUsed+' دقيقة</p>'+
    (weak?'<div style="margin-top:8px">أضعف حاجة دلوقتي: '+weak+'</div>':'')+'</div>'));
  var b1=el('<button class="btn primary">'+ (SES.wrong.length? "كرر اللي غلطت فيه ("+SES.wrong.length+")" : "جلسة تانية") +'</button>');
  b1.onclick=function(){
    if(SES.wrong.length) startSession(SES.wrong.slice(),"review","اللي غلطت فيه");
    else startSession(shuffle(ITEMS.slice()).slice(0,12).map(function(i){return i.id;}),"mix","تدريب مختلط");
  };
  view.appendChild(b1);
  var b2=el('<button class="btn ghost" style="margin-top:8px">رجوع لليوم</button>');
  b2.onclick=function(){SES=null;go("today");};
  view.appendChild(b2);
  window.scrollTo(0,0);
}

/* ---------- progress ---------- */
function renderProgress(){
  var total=ITEMS.length,seen=0,known=0;
  ITEMS.forEach(function(i){if(st(i.id)){seen++;if(isKnown(i.id))known++;}});
  view.innerHTML="";
  view.appendChild(el('<div class="card"><h2>تقدّمي</h2>'+
    '<div class="grid2"><div><div class="big">'+known+'</div><div class="small dim">سؤال بتعرفه</div></div>'+
    '<div><div class="big">'+seen+'</div><div class="small dim">سؤال شفته</div></div></div>'+
    '<p class="small dim" style="margin-top:8px">«بتعرفه» = جاوبته صح مرتين على الأقل، مش إنك فتحت البطاقة. '+
    'الرقم ده بيقل لو نسيت ورجع غلط.</p></div>'));
  var rows=TOPICS.map(function(t){var s=topicStat(t.id);return {t:t,s:s};})
    .sort(function(a,b){return b.s.mastery-a.s.mastery;});
  var card=el('<div class="card"><h2>موضوع ورا موضوع</h2><div id="l"></div></div>');
  rows.forEach(function(r){
    card.querySelector("#l").appendChild(el('<div style="margin:10px 0">'+
      '<div class="row" style="justify-content:space-between"><b>'+esc(r.t.ar)+'</b><span class="dim small">'+r.s.known+'/'+r.s.n+' · '+r.s.mastery+'%</span></div>'+
      '<div class="bar '+(r.s.mastery>60?"ok":"")+'"><i style="width:'+r.s.mastery+'%"></i></div></div>'));
  });
  view.appendChild(card);
  if(S.log.length){
    var lg=el('<div class="card"><h2>سجل الأخطاء</h2><div id="g"></div></div>');
    S.log.slice(0,15).forEach(function(x){
      lg.querySelector("#g").appendChild(el('<div style="padding:8px 0;border-bottom:1px dashed #1e2431">'+
        '<div class="small">'+esc(x.q)+'</div><div class="small dim">'+esc(x.why||"")+'</div></div>'));
    });
    view.appendChild(lg);
  }
  var rs=el('<button class="btn ghost">تصفير التقدم</button>');
  rs.onclick=function(){ if(confirm("متأكد؟ كل التقدم هيتشال.")){ S={items:{},log:[],sessions:0}; save(); renderProgress(); } };
  view.appendChild(rs);
}

/* ---------- boot ---------- */
var h0=(location.hash||"").replace("#","");
if(["today","learn","drill","progress"].indexOf(h0)>=0) tab=h0;
render();
if("serviceWorker" in navigator){ navigator.serviceWorker.register("sw.js").catch(function(){}); }
document.addEventListener("visibilitychange",function(){ if(!document.hidden) tick(); });
})();

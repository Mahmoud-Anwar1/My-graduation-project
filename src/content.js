// content.js — v1.4
// هذا الملف يشتغل داخل Gmail وOutlook مباشرة
// يضيف العلامات على الإيميلات ولوحة الأدوات AI

// نشوف احنا في Gmail ولا Outlook من عنوان الموقع
var isGmail   = location.hostname.includes('mail.google.com');
var isOutlook = location.hostname.includes('outlook');
var platform  = isGmail ? 'gmail' : isOutlook ? 'outlook' : null;

console.log('[AI Email Assistant] Loaded on:', platform, location.href);

// دوال مساعدة للبحث في الصفحة، لو فيه خطأ ما يوقف الكود
function q(sel, root)  { try { return (root||document).querySelector(sel);                } catch(e){ return null; } }
function qa(sel, root) { try { return Array.from((root||document).querySelectorAll(sel)); } catch(e){ return []; }  }
function sleep(ms)     { return new Promise(function(r){ setTimeout(r,ms); }); }

// بيانات التصنيفات: الأيقونة والاسم بالعربي والإنجليزي واللون
var categories = {
  'finance':   { icon: '💰', ar: 'مالي',    en: 'Finance',  color: '#f39c12' },
  'security':  { icon: '🔐', ar: 'أمان',    en: 'Security', color: '#e74c3c' },
  'promotion': { icon: '🏷️', ar: 'عروض',    en: 'Promo',    color: '#9b59b6' },
  'social':    { icon: '💬', ar: 'تواصل',   en: 'Social',   color: '#3498db' },
  'work':      { icon: '💼', ar: 'عمل',     en: 'Work',     color: '#2c3e50' },
  'personal':  { icon: '👤', ar: 'شخصي',    en: 'Personal', color: '#27ae60' },
  'gaming':    { icon: '🎮', ar: 'ألعاب',   en: 'Gaming',   color: '#8e44ad' },
  'updates':   { icon: '📢', ar: 'تحديثات', en: 'Updates',  color: '#7f8c8d' },
  'other':     { icon: '📧', ar: 'أخرى',    en: 'Other',    color: '#95a5a6' }
};

// أيقونة الأولوية لكل مستوى
var priorities = { high:'🔴', medium:'🟡', low:'🟢' };

// كل النصوص اللي تظهر في اللوحة
var T = {
  ar: { panelTitle:'مساعد البريد الذكي', summarizeBtn:'📝 تلخيص', repliesBtn:'💬 ردود مقترحة',
        spamBtn:'🚫 فحص السبام', loading:'⏳ جاري المعالجة...', summaryTitle:'📝 الملخص',
        pointsTitle:'النقاط الرئيسية', repliesTitle:'💬 ردود مقترحة', useBtn:'استخدم',
        spamTitle:'🚫 فحص السبام', spamYes:'⚠️ محتمل سبام أو تصيد!', spamNo:'✅ يبدو شرعياً',
        confidence:'مستوى الثقة', risk:'درجة الخطر',
        noKey:'❌ لم يتم إدخال مفتاح API — افتح الإضافة وأضف مفتاحك.',
        error:'❌ حدث خطأ، حاول مرة أخرى.', closeBtn:'✕ إغلاق' },
  en: { panelTitle:'AI Email Assistant', summarizeBtn:'📝 Summarize', repliesBtn:'💬 Quick Replies',
        spamBtn:'🚫 Spam Check', loading:'⏳ Processing...', summaryTitle:'📝 Summary',
        pointsTitle:'Key Points', repliesTitle:'💬 Suggested Replies', useBtn:'Use',
        spamTitle:'🚫 Spam Check', spamYes:'⚠️ Likely Spam / Phishing!', spamNo:'✅ Looks Legitimate',
        confidence:'Confidence', risk:'Risk Level',
        noKey:'❌ No API key set — open the extension and add your key.',
        error:'❌ An error occurred. Please try again.', closeBtn:'✕ Close' }
};

// متغيرات عامة
var cache    = {};     // نحفظ هنا نتائج التصنيف عشان ما نستدعي الـ API مرتين
var scanning = false;  // عشان ما يشتغل scan وهو ثاني واحد شغال
var language = 'ar';
var lastUrl  = '';     // نتتبع الـ URL عشان نعرف لما المستخدم فتح إيميل جديد

// نجيب اللغة المحفوظة
chrome.storage.sync.get(['language'], function(d){ if(d.language) language=d.language; });

// نجيب الـ cache المحفوظ ولو كبر كثير نقلصه
chrome.storage.local.get(['emailCache'], function(d){
  if(!d.emailCache) return;
  cache = d.emailCache;
  var keys = Object.keys(cache);
  if(keys.length > 500){
    var nc = {};
    keys.slice(-300).forEach(function(k){ nc[k]=cache[k]; });
    cache = nc;
  }
});

function saveCache(){ chrome.storage.local.set({emailCache:cache}); }

// نقطة البداية، ننتظر الصفحة تتحمل
function init(){
  console.log('[AI Email Assistant] init() called');
  startMutationObserver();   // يراقب تغييرات الصفحة
  startInboxScanner();       // يفحص قائمة الإيميلات
  startPanelWatcher();       // يراقب لما تفتح إيميل
  startContinuousScanner();  // يكمل تحليل الباقين كل 4 ثوانٍ
}
// Outlook يحتاج وقت أطول عشان يتحمل
setTimeout(init, isOutlook ? 4000 : 2000);

// startContinuousScanner: يضمن إن كل الإيميلات تتحلل حتى لو ما صار تغيير بالصفحة
function startContinuousScanner(){
  setInterval(function(){
    if(!scanning) startInboxScanner();
    reapplyBadges();
  }, 4000);
}

// دوال Gmail

// نجيب كل صفوف الإيميلات في Gmail
function getGmailRows(){
  return qa('tr').filter(function(tr){ return !!(q('.yW',tr)||q('.bog',tr)); });
}

// نبني مفتاح فريد من المرسل والعنوان نحفظه في الـ cache
function getGmailKey(row){
  var sub=q('.bog,.bqe',row); var snd=q('.yW span[email],.yP',row);
  var s=sub?sub.innerText.trim():''; if(!s) return null;
  return (snd?snd.innerText.trim():'')+'\u00b7'+s;
}

// نستخرج المرسل والعنوان من الصف نرسلهم للـ API
function getGmailRowContent(row){
  var sub=q('.bog,.bqe',row); var snd=q('.yW span[email],.yP',row);
  return 'From:'+(snd?(snd.getAttribute('email')||snd.innerText):'')+
         '\nSubject:'+(sub?sub.innerText:'');
}

// نضيف العلامة داخل خلية العنوان
function injectGmailBadge(row,badge){
  var cell=q('.xT,.a4W,.bog',row); if(cell) cell.insertBefore(badge,cell.firstChild);
}

// نجمع محتوى الإيميل المفتوح في Gmail
function getGmailOpenContent(){
  var sub=q('.hP'); var snd=q('.gD[email],.go .gD');
  var body=q('.a3s.aiL,.ii.gt .a3s,.a3s');
  var txt=body?body.innerText.trim():'';
  if(txt.length>2500) txt=txt.substring(0,2500)+'...'; // نحد الحجم عشان الـ API ما يتعب
  return 'Subject:'+(sub?sub.innerText.trim():'')+'\nFrom:'+(snd?(snd.getAttribute('email')||snd.innerText.trim()):'')+'\n\n'+txt;
}

// نحاول نضيف لوحة AI فوق الإيميل المفتوح في Gmail
function tryInjectGmailPanel(){
  if(q('.ai-action-bar')) return; // اللوحة موجودة
  var sub=q('.hP'); var check=q('.a3s.aiL,.ii.gt');
  if(!sub||!check) return; // الإيميل مو مفتوح بعد
  var cont=sub.closest('.ha')||sub.closest('.nH')||sub.parentNode;
  if(!cont) return;
  cont.parentNode.insertBefore(buildPanel(),cont);
}

// نفتح مربع الرد في Gmail ونحط فيه النص المختار
function openGmailReply(text){
  // نحاول نلقى زر الرد بعدة طرق
  var btn = q('[data-tooltip="Reply"]') ||
            q('[data-tooltip="رد"]') ||
            q('[aria-label="Reply"]') ||
            q('[aria-label="رد"]');
  if(btn) btn.click();

  // ننتظر أطول عشان Gmail يفتح مربع الرد
  setTimeout(function(){
    var box = q('[contenteditable="true"][g_editable="true"]') ||
              q('.Am.Al.editable') ||
              q('[contenteditable="true"].editable') ||
              q('div[contenteditable="true"]');

    if(box){
      box.focus();
      // نحط النص مباشرة بدون ما نحذف محتوى الرد الحالي
      box.innerHTML = text;
      // نخبر Gmail إن في تغيير
      box.dispatchEvent(new InputEvent('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, 1200);
}

// دوال Outlook

// نجيب صفوف الإيميلات في Outlook
// نستخدم role="option" وmira-label لأنهم ثابتين وما يتغيرون مع التحديثات
function getOutlookRows(){
  var rows = qa('[role="option"]').filter(function(el){
    return el.offsetHeight > 30 &&
           (el.getAttribute('aria-label') || el.textContent.trim().length > 10);
  });
  if(rows.length === 0){
    rows = qa('[role="listitem"]').filter(function(el){
      return el.offsetHeight > 30 && el.getAttribute('aria-label');
    });
  }
  if(rows.length === 0){
    rows = qa('[data-convid],[data-itemid]');
  }
  console.log('[AI Email Assistant] Outlook rows found:', rows.length);
  return rows;
}

// نبني مفتاح cache من aria-label في Outlook
function getOutlookKey(row){
  var label = row.getAttribute('aria-label') ||
              row.getAttribute('data-convid') ||
              row.getAttribute('data-itemid') ||
              row.textContent.trim().substring(0,80);
  return label ? 'ol|'+label.substring(0,100) : null;
}

// نستخرج معلومات الإيميل من Outlook
function getOutlookRowContent(row){
  var label = row.getAttribute('aria-label') || '';
  if(label) return 'Email: '+label;
  var allText = row.innerText.trim().split('\n').filter(function(l){return l.trim();});
  return 'Email info: '+allText.slice(0,3).join(' | ');
}

// نضيف العلامة داخل صف Outlook
function injectOutlookBadge(row, badge){
  var cs = getComputedStyle(row);
  if(cs.position === 'static') row.style.position = 'relative';
  var inner = row.firstElementChild || row;
  inner.insertBefore(badge, inner.firstChild);
}

// نجمع محتوى الإيميل المفتوح في Outlook
// نستخدم role="document" لأنه ثابت في كل نسخ Outlook
function getOutlookOpenContent(){
  var sub = q('[data-testid="message-subject"]') || q('[aria-label][role="heading"]') || q('h1') || null;
  var snd = q('[data-testid="senderName"]') || q('[class*="PersonaLabel"]') || null;
  var body = q('[role="document"]');
  var txt = body ? body.innerText.trim() : '';
  if(txt.length>2500) txt=txt.substring(0,2500)+'...';
  console.log('[AI Email Assistant] Outlook open email:',
    'subject=', sub?sub.innerText.trim():'NOT FOUND',
    'body=', body?'FOUND':'NOT FOUND');
  return 'Subject:'+(sub?sub.innerText.trim():'')+
         '\nFrom:'+(snd?(snd.getAttribute('title')||snd.innerText.trim()):'')+
         '\n\n'+txt;
}

// نحاول نضيف لوحة AI في الإيميل المفتوح في Outlook
// نطلع 4 مستويات فوق role="document" عشان نلقى مكان مناسب
function tryInjectOutlookPanel(){
  if(q('.ai-action-bar')) return;
  var doc = q('[role="document"]');
  if(!doc){ console.log('[AI Email Assistant] Outlook: no [role="document"] found yet'); return; }
  console.log('[AI Email Assistant] Outlook: injecting panel...');
  var panel = buildPanel();
  var anchor = doc;
  var parent = doc.parentNode;
  for(var i=0; i<4; i++){
    if(parent && parent !== document.body && parent.tagName !== 'BODY'){
      anchor = parent; parent = parent.parentNode;
    } else break;
  }
  if(anchor && anchor.parentNode){
    anchor.parentNode.insertBefore(panel, anchor);
    console.log('[AI Email Assistant] Outlook: panel injected!');
    return;
  }
  if(doc.parentNode){ doc.parentNode.insertBefore(panel, doc); }
}

// نفتح مربع الرد في Outlook ونحط النص فيه
// لو execCommand ما شتغل نحاول بطريقة ثانية
function openOutlookReply(text){
  var btn = q('[data-testid="reply-button"]') || q('[aria-label="Reply"]') ||
            q('[aria-label="رد"]') || q('[title="Reply"]') || q('[title="رد"]');
  if(btn) btn.click();
  setTimeout(function(){
    var box = q('[contenteditable="true"][role="textbox"]') ||
              q('[contenteditable="true"][aria-multiline="true"]') ||
              q('[contenteditable="true"]');
    if(box){
      box.focus();
      try {
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, text);
      } catch(e){
        box.innerText = text;
        box.dispatchEvent(new InputEvent('input',{bubbles:true}));
      }
    } else {
      // لو ما لقينا مربع الرد نحط النص في الـ clipboard
      navigator.clipboard.writeText(text).then(function(){
        alert('تم نسخ الرد! الصق في مربع الرد (Ctrl+V)');
      }).catch(function(){});
    }
  }, 900);
}

// Scanner: يفحص قائمة الإيميلات

// يمر على الإيميلات ويحلل اللي ما تحلل بعد
// يحلل 8 إيميلات كحد أقصى في كل دورة عشان ما يستهلك الـ API
async function startInboxScanner(){
  if(scanning) return;
  scanning = true;

  var rows = isGmail ? getGmailRows() : getOutlookRows();
  console.log('[AI Email Assistant] Scanning', rows.length, 'rows on', platform);

  var count = 0;
  for(var i=0; i<rows.length; i++){
    var row = rows[i];
    if(q('.ai-badge',row)) continue; // هذا سبق تحليله

    var key = isGmail ? getGmailKey(row) : getOutlookKey(row);
    if(!key) continue;

    // لو موجود في الـ cache نستخدم النتيجة المحفوظة بدون ما نكلم الـ API
    if(cache[key]){ addBadge(row,cache[key]); continue; }
    if(count>=8) break;
    count++;

    var content = isGmail ? getGmailRowContent(row) : getOutlookRowContent(row);

    var loading = document.createElement('span');
    loading.className='ai-loading'; loading.textContent='⏳';
    loading.style.cssText='margin:0 4px;font-size:12px;vertical-align:middle;';
    row.appendChild(loading);

    try{
      var resp = await chrome.runtime.sendMessage({type:'ANALYZE_EMAIL',content:content});
      loading.remove();
      if(resp&&resp.success&&resp.data){
        cache[key]=resp.data;
        saveCache();
        addBadge(row,resp.data);
      }
    } catch(e){ loading.remove(); }

    await sleep(800); // ننتظر قليل بين كل طلب
  }
  scanning = false;
}

// نضيف علامة ملونة على الصف تعرض الفئة والأولوية
function addBadge(row,data){
  if(q('.ai-badge',row)) return;
  if(!data||!data.category) return;
  var cat=categories[data.category]||categories['other'];
  var pri=priorities[data.priority]||'🟡';
  var badge=document.createElement('span');
  badge.className='ai-badge';
  badge.setAttribute('data-category',data.category);
  badge.setAttribute('data-priority',data.priority);
  badge.style.cssText=
    'display:inline-flex;align-items:center;gap:4px;padding:2px 7px;margin:0 4px;'+
    'border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap;'+
    'background:'+cat.color+'22;border:1px solid '+cat.color+';color:'+cat.color+';'+
    'vertical-align:middle;flex-shrink:0;line-height:1.4;';
  badge.innerHTML=cat.icon+' '+(language==='ar'?cat.ar:cat.en)+' '+pri;
  if(isGmail) injectGmailBadge(row,badge);
  else        injectOutlookBadge(row,badge);
}

// Gmail أحياناً يمسح العلامات لما يعيد رسم الصفحة
// هذي الدالة تعيدها من الـ cache بدون ما تكلم الـ API مرة ثانية
function reapplyBadges(){
  var rows = isGmail ? getGmailRows() : getOutlookRows();
  rows.forEach(function(row){
    if(q('.ai-badge',row)) return;
    var key = isGmail ? getGmailKey(row) : getOutlookKey(row);
    if(key&&cache[key]) addBadge(row,cache[key]);
  });
}

// نحدث نص العلامات لما المستخدم يغير اللغة
function updateBadgesLanguage(){
  qa('.ai-badge').forEach(function(b){
    var cat=categories[b.getAttribute('data-category')]||categories['other'];
    var pri=priorities[b.getAttribute('data-priority')]||'🟡';
    b.innerHTML=cat.icon+' '+(language==='ar'?cat.ar:cat.en)+' '+pri;
  });
}

// Panel Watcher: يراقب لما تفتح إيميل

// كل 1.5 ثانية نشوف اذا في إيميل مفتوح ونضيف اللوحة
function startPanelWatcher(){
  setInterval(function(){
    var url=location.href;
    if(url!==lastUrl){
      lastUrl=url;
      var old=q('.ai-action-bar'); if(old) old.remove(); // نمسح اللوحة القديمة
    }
    if(isGmail) tryInjectGmailPanel();
    else        tryInjectOutlookPanel();
  },1500);
}

// MutationObserver: يراقب تغييرات الصفحة

// يشتغل لما تتغير الصفحة، الـ debounce يمنعه يشتغل مئات المرات
function startMutationObserver(){
  var timer=null;
  new MutationObserver(function(muts){
    var hasNodes=muts.some(function(m){return m.addedNodes.length>0;});
    if(!hasNodes) return;
    clearTimeout(timer);
    timer=setTimeout(function(){
      reapplyBadges();
      if(!scanning) startInboxScanner();
      if(isGmail) tryInjectGmailPanel();
      else        tryInjectOutlookPanel();
    },500);
  }).observe(document.body,{childList:true,subtree:true});
}

// بناء لوحة الأدوات AI

// نبني اللوحة اللي تظهر فوق الإيميل المفتوح
function buildPanel(){
  var t=T[language]||T['ar'];
  var bar=document.createElement('div');
  bar.className='ai-action-bar';

  var hdr=document.createElement('div');
  hdr.className='ai-bar-header';
  hdr.textContent='🤖 '+t.panelTitle+' '+(isOutlook?'📨':'📧');
  bar.appendChild(hdr);

  var btnRow=document.createElement('div');
  btnRow.className='ai-bar-buttons';
  var pairs=[['ai-btn-summarize',t.summarizeBtn],['ai-btn-replies',t.repliesBtn],['ai-btn-spam',t.spamBtn]];
  pairs.forEach(function(p){
    var btn=document.createElement('button');
    btn.className='ai-action-btn '+p[0]; btn.textContent=p[1];
    btnRow.appendChild(btn);
  });
  bar.appendChild(btnRow);

  var area=document.createElement('div');
  area.className='ai-result-area';
  bar.appendChild(area);

  bar.querySelector('.ai-btn-summarize').addEventListener('click',function(){handleSummarize(area);});
  bar.querySelector('.ai-btn-replies').addEventListener('click',  function(){handleReplies(area);});
  bar.querySelector('.ai-btn-spam').addEventListener('click',     function(){handleSpamCheck(area);});

  area.addEventListener('click',function(e){
    if(e.target.classList.contains('ai-close-btn')){area.innerHTML='';area.classList.remove('visible');}
    if(e.target.classList.contains('ai-use-reply-btn')){
      if(isGmail) openGmailReply(e.target.dataset.reply);
      else        openOutlookReply(e.target.dataset.reply);
    }
  });
  return bar;
}

// معالجات الأزرار

// نجيب محتوى الإيميل ونرسله للـ background عشان يلخصه
async function handleSummarize(a){
  var t=T[language]||T['ar']; showLoading(a,t.loading);
  try{
    var c=isGmail?getGmailOpenContent():getOutlookOpenContent();
    var r=await chrome.runtime.sendMessage({type:'SUMMARIZE_EMAIL',content:c});
    if(r&&r.success) renderSummary(a,r.data,t);
    else if(r&&r.error==='no_key') showError(a,t.noKey,t);
    else showError(a,t.error,t);
  }catch(e){showError(a,T[language].error,T[language]);}
}

// نجيب محتوى الإيميل ونرسله للـ background عشان يقترح ردود
async function handleReplies(a){
  var t=T[language]||T['ar']; showLoading(a,t.loading);
  try{
    var c=isGmail?getGmailOpenContent():getOutlookOpenContent();
    var r=await chrome.runtime.sendMessage({type:'GET_REPLIES',content:c});
    if(r&&r.success) renderReplies(a,r.data,t);
    else if(r&&r.error==='no_key') showError(a,t.noKey,t);
    else showError(a,t.error,t);
  }catch(e){showError(a,T[language].error,T[language]);}
}

// نجيب محتوى الإيميل ونرسله للـ background عشان يفحص السبام
async function handleSpamCheck(a){
  var t=T[language]||T['ar']; showLoading(a,t.loading);
  try{
    var c=isGmail?getGmailOpenContent():getOutlookOpenContent();
    var r=await chrome.runtime.sendMessage({type:'CHECK_SPAM',content:c});
    if(r&&r.success) renderSpam(a,r.data,t);
    else if(r&&r.error==='no_key') showError(a,t.noKey,t);
    else showError(a,t.error,t);
  }catch(e){showError(a,T[language].error,T[language]);}
}

// دوال عرض النتائج

function showLoading(a,msg){a.innerHTML='<div class="ai-panel-loading">'+msg+'</div>';a.classList.add('visible');}

function showError(a,msg,t){a.innerHTML='<div class="ai-panel-error">'+msg+'</div><button class="ai-close-btn">'+t.closeBtn+'</button>';a.classList.add('visible');}

// بطاقة زرقاء للملخص
function renderSummary(a,data,t){
  var pts=(data.keyPoints&&data.keyPoints.length)?
    '<div class="ai-points-title">'+t.pointsTitle+'</div><ul class="ai-points">'+
    data.keyPoints.map(function(p){return '<li>'+p+'</li>';}).join('')+'</ul>':'';
  a.innerHTML='<div class="ai-result-card ai-card-summary"><div class="ai-card-title">'+t.summaryTitle+'</div>'+
    '<div class="ai-summary-text">'+(data.summary||'')+'</div>'+pts+'</div>'+
    '<button class="ai-close-btn">'+t.closeBtn+'</button>';
  a.classList.add('visible');
}

// بطاقة خضراء للردود مع زر استخدم لكل رد
function renderReplies(a,data,t){
  var html=(data.replies||[]).map(function(r){
    var s=r.replace(/"/g,'&quot;').replace(/</g,'&lt;');
    return '<div class="ai-reply-item"><span class="ai-reply-text">'+s+'</span>'+
           '<button class="ai-use-reply-btn" data-reply="'+s+'">'+t.useBtn+'</button></div>';
  }).join('');
  a.innerHTML='<div class="ai-result-card ai-card-replies"><div class="ai-card-title">'+t.repliesTitle+'</div>'+
    '<div class="ai-replies-list">'+html+'</div></div>'+
    '<button class="ai-close-btn">'+t.closeBtn+'</button>';
  a.classList.add('visible');
}

// بطاقة حمراء لو سبام، خضراء لو سليم
function renderSpam(a,data,t){
  var yes=data.isSpam===true;
  a.innerHTML='<div class="ai-result-card '+(yes?'ai-card-spam-yes':'ai-card-spam-no')+'">'+
    '<div class="ai-card-title">'+t.spamTitle+'</div>'+
    '<div class="ai-spam-verdict">'+(yes?t.spamYes:t.spamNo)+'</div>'+
    '<div class="ai-spam-meta"><span>'+t.confidence+': <strong>'+(data.confidence||'medium')+'</strong></span>'+
    '<span>'+t.risk+': <strong>'+(data.riskLevel||'low')+'</strong></span></div>'+
    (data.reason?'<div class="ai-spam-reason">'+data.reason+'</div>':'')+
    '</div><button class="ai-close-btn">'+t.closeBtn+'</button>';
  a.classList.add('visible');
}

// رسائل من popup.js

chrome.runtime.onMessage.addListener(function(msg){
  if(msg.type==='CHANGE_LANGUAGE'){
    language=msg.language; updateBadgesLanguage();
    var bar=q('.ai-action-bar'); if(bar) bar.remove();
  }
  if(msg.type==='UPDATE_FEATURES'){
    var bar=q('.ai-action-bar'); if(bar) bar.remove();
  }
});

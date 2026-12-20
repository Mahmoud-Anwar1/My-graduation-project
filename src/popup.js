// popup.js
// هذا الكود يشغل النافذة الصغيرة اللي تطلع لما تضغط على أيقونة الإضافة
// فيها: حفظ المفتاح، تغيير اللغة، تشغيل وإيقاف الميزات

// النصوص بالعربي والإنجليزي، لما تتغير اللغة نسحب من هنا
var texts = {
  ar: {
    title: 'مساعد البريد الذكي',
    apiTitle: '⚙️ إعدادات API',
    apiLabel: 'مفتاح OpenAI:',
    apiPlaceholder: 'sk-...',
    saveBtn: '💾 حفظ المفتاح',
    featTitle: '✨ الميزات',
    catTitle: '📋 التصنيفات',
    saved: '✅ تم الحفظ بنجاح!',
    error: '❌ الرجاء إدخال المفتاح',
    f1name: 'تصنيف الإيميلات', f1desc: 'علامات ملونة تلقائية',
    f2name: 'تلخيص الإيميل',   f2desc: 'ملخص سريع بضغطة زر',
    f3name: 'ردود مقترحة',     f3desc: '3 ردود جاهزة وسريعة',
    f4name: 'فحص السبام',      f4desc: 'كشف التصيد والرسائل المشبوهة',
    c1:'مالي', c2:'أمان', c3:'عروض', c4:'تواصل', c5:'عمل',
    c6:'شخصي', c7:'ألعاب', c8:'تحديثات', c9:'أخرى'
  },
  en: {
    title: 'AI Email Assistant',
    apiTitle: '⚙️ API Settings',
    apiLabel: 'OpenAI Key:',
    apiPlaceholder: 'sk-...',
    saveBtn: '💾 Save Key',
    featTitle: '✨ Features',
    catTitle: '📋 Categories',
    saved: '✅ Saved successfully!',
    error: '❌ Please enter the key',
    f1name: 'Email Classification', f1desc: 'Auto colour badges on inbox',
    f2name: 'Email Summarization',  f2desc: 'One-click quick summary',
    f3name: 'Reply Suggestions',    f3desc: '3 ready-to-use replies',
    f4name: 'Spam Check',           f4desc: 'Detect phishing & suspicious mail',
    c1:'Finance', c2:'Security', c3:'Promos', c4:'Social', c5:'Work',
    c6:'Personal', c7:'Gaming', c8:'Updates', c9:'Other'
  }
};

var currentLang = 'ar';

// لما تفتح النافذة نحمل الإعدادات ونربط الأزرار
document.addEventListener('DOMContentLoaded', function() {
  loadSettings();
  setupButtons();
});

// نجيب الإعدادات المحفوظة ونحطها في الواجهة
function loadSettings() {
  chrome.storage.sync.local.get(['apiKey', 'language', 'features'], function(data) {

    if (data.apiKey) {
      document.getElementById('apiKey').value = data.apiKey;
    }

    if (data.language) {
      currentLang = data.language;
    }

    // نشغل أو نوقف كل ميزة حسب اللي حفظه المستخدم
    if (data.features) {
      var f = data.features;
      if (f.classify  !== undefined) document.getElementById('feat-classify').checked  = f.classify;
      if (f.summarize !== undefined) document.getElementById('feat-summarize').checked = f.summarize;
      if (f.replies   !== undefined) document.getElementById('feat-replies').checked   = f.replies;
      if (f.spam      !== undefined) document.getElementById('feat-spam').checked      = f.spam;
    }

    updateLanguage();
  });
}

// نربط كل زر بوظيفته
function setupButtons() {

  document.getElementById('saveBtn').onclick = saveApiKey;

  // زر العين يخلي المفتاح يظهر أو يختفي
  document.getElementById('toggleKey').onclick = function() {
    var inp = document.getElementById('apiKey');
    inp.type = (inp.type === 'password') ? 'text' : 'password';
  };

  document.getElementById('btnArabic').onclick  = function() { setLanguage('ar'); };
  document.getElementById('btnEnglish').onclick = function() { setLanguage('en'); };

  // لما المستخدم يغير أي مفتاح ميزة نحفظ التغيير فوراً
  ['feat-classify','feat-summarize','feat-replies','feat-spam'].forEach(function(id) {
    document.getElementById(id).onchange = saveFeatures;
  });
}

// نتأكد المفتاح مو فاضي ونحفظه
function saveApiKey() {
  var key = document.getElementById('apiKey').value.trim();

  if (!key) {
    showStatus(texts[currentLang].error, '#e74c3c');
    return;
  }

  chrome.storage.sync.local.set({ apiKey: key }, function() {
    showStatus(texts[currentLang].saved, '#27ae60');
  });
}

// نحفظ حالة الميزات الأربع ونرسلها لـ content.js عشان تطبق التغيير بدون ريلود
function saveFeatures() {
  var features = {
    classify:  document.getElementById('feat-classify').checked,
    summarize: document.getElementById('feat-summarize').checked,
    replies:   document.getElementById('feat-replies').checked,
    spam:      document.getElementById('feat-spam').checked
  };

  chrome.storage.sync.set({ features: features });

  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
    if (tabs[0]) {
      chrome.tabs.sendMessage(tabs[0].id, { type: 'UPDATE_FEATURES', features: features });
    }
  });
}

// نغير اللغة ونحفظها ونرسل رسالة لـ content.js يغير العلامات
function setLanguage(lang) {
  currentLang = lang;
  chrome.storage.sync.set({ language: lang });
  updateLanguage();

  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
    if (tabs[0]) {
      chrome.tabs.sendMessage(tabs[0].id, { type: 'CHANGE_LANGUAGE', language: lang });
    }
  });
}

// نحدث كل النصوص في الواجهة حسب اللغة الحالية
function updateLanguage() {
  var t = texts[currentLang];
  var isAr = (currentLang === 'ar');

  // نغير اتجاه الصفحة عربي أو إنجليزي
  document.body.style.direction = isAr ? 'rtl' : 'ltr';

  document.getElementById('title').textContent     = t.title;
  document.getElementById('apiTitle').textContent  = t.apiTitle;
  document.getElementById('apiLabel').textContent  = t.apiLabel;
  document.getElementById('apiKey').placeholder    = t.apiPlaceholder;
  document.getElementById('saveBtn').textContent   = t.saveBtn;
  document.getElementById('featTitle').textContent = t.featTitle;
  document.getElementById('catTitle').textContent  = t.catTitle;

  setTextById('f1name', t.f1name); setTextById('f1desc', t.f1desc);
  setTextById('f2name', t.f2name); setTextById('f2desc', t.f2desc);
  setTextById('f3name', t.f3name); setTextById('f3desc', t.f3desc);
  setTextById('f4name', t.f4name); setTextById('f4desc', t.f4desc);

  for (var i = 1; i <= 9; i++) {
    setTextById('c' + i, t['c' + i]);
  }

  document.getElementById('btnArabic').classList.toggle('active',  isAr);
  document.getElementById('btnEnglish').classList.toggle('active', !isAr);
}

// دالة مساعدة تحط نص في عنصر HTML
function setTextById(id, text) {
  var el = document.getElementById(id);
  if (el) el.textContent = text;
}

// تعرض رسالة نجاح أو خطأ وتخفيها بعد 3 ثوانٍ
function showStatus(message, color) {
  var el = document.getElementById('status');
  el.textContent = message;
  el.style.color = color;
  setTimeout(function() { el.textContent = ''; }, 3000);
}

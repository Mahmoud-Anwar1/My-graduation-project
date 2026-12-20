// background.js
// هذا الملف يشتغل في الخلفية ما يشوفه المستخدم
// كل طلب يجي من content.js يمر من هنا ويروح لـ OpenAI

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  // نشوف ايش نوع الطلب ونحيله للدالة المناسبة
  if (message.type === 'ANALYZE_EMAIL')  { handleAnalyze(message.content, sendResponse); return true; }
  if (message.type === 'SUMMARIZE_EMAIL'){ handleSummarize(message.content, sendResponse); return true; }
  if (message.type === 'GET_REPLIES')    { handleGetReplies(message.content, sendResponse); return true; }
  if (message.type === 'CHECK_SPAM')     { handleCheckSpam(message.content, sendResponse); return true; }
  return false;
});

// هذي الدالة تتواصل مع OpenAI، كل الميزات تستخدمها
// لو ما في مفتاح ترمي خطأ، لو الـ API ما رد صح ترمي خطأ
async function callOpenAI(prompt, maxTokens) {
  var data = await chrome.storage.local.get(['apiKey']);
  var apiKey = data.apiKey;

  if (!apiKey) {
    throw new Error('no_key'); // المستخدم ما أدخل المفتاح
  }

  var response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey
    },
    body: JSON.stringify({
      model: 'gpt-3.5-turbo',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.3 // رقم منخفض عشان الردود تكون ثابتة وما تتغير كثير
    })
  });

  if (!response.ok) {
    throw new Error('api_error_' + response.status);
  }

  var json = await response.json();
  return json.choices[0].message.content;
}

// هذي تصنف الإيميل وتحدد فئته وأولويته
// تتحقق من القيم بـ whitelist عشان لو جاء شي غريب ما يكسر الكود
async function handleAnalyze(content, sendResponse) {
  try {
    var data = await chrome.storage.local.get(['apiKey']);
    if (!data.apiKey) {
      // لو ما في مفتاح نرجع قيمة افتراضية بدل ما نعطل كل شي
      sendResponse({ success: true, data: { category: 'other', priority: 'medium' } });
      return;
    }

    var text = await callOpenAI(
      'Classify this email.\n\n' + content +
      '\n\nCategories: finance, security, promotion, social, work, personal, gaming, updates, other' +
      '\nPriority: high, medium, low' +
      '\n\nJSON only: {"category":"...","priority":"..."}',
      40
    );

    var match = text.match(/\{[^}]+\}/);
    if (!match) {
      sendResponse({ success: true, data: { category: 'other', priority: 'medium' } });
      return;
    }

    var result = JSON.parse(match[0]);

    // لو جاء شي مو في القائمة نحطه other أو medium
    var validCats = ['finance', 'security', 'promotion', 'social', 'work', 'personal', 'gaming', 'updates', 'other'];
    var validPris = ['high', 'medium', 'low'];

    sendResponse({ success: true, data: {
      category: validCats.includes(result.category) ? result.category : 'other',
      priority: validPris.includes(result.priority) ? result.priority : 'medium'
    }});

  } catch(e) {
    sendResponse({ success: true, data: { category: 'other', priority: 'medium' } });
  }
}

// تلخيص الإيميل في 2-3 جمل وتطلع النقاط المهمة
async function handleSummarize(content, sendResponse) {
  try {
    var text = await callOpenAI(
      'Summarize this email in 2-3 clear sentences. Then extract 1-3 key action items if any exist.' +
      '\n\nEmail:\n' + content +
      '\n\nRespond in JSON only. No extra text.' +
      '\n{"summary":"...","keyPoints":["..."]}',
      250
    );

    var match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      sendResponse({ success: false, error: 'parse_error' });
      return;
    }

    var result = JSON.parse(match[0]);
    sendResponse({ success: true, data: result });

  } catch(e) {
    sendResponse({ success: false, error: e.message === 'no_key' ? 'no_key' : e.message });
  }
}

// تقترح 3 ردود قصيرة مناسبة للإيميل
async function handleGetReplies(content, sendResponse) {
  try {
    var text = await callOpenAI(
      'Suggest exactly 3 short, professional, context-aware reply options for this email.' +
      ' Keep each reply under 20 words. Make them sound natural and human.' +
      '\n\nEmail:\n' + content +
      '\n\nRespond in JSON only. No extra text.' +
      '\n{"replies":["...","...","..."]}',
      200
    );

    var match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      sendResponse({ success: false, error: 'parse_error' });
      return;
    }

    var result = JSON.parse(match[0]);
    if (!Array.isArray(result.replies)) {
      result.replies = [];
    }

    sendResponse({ success: true, data: result });

  } catch(e) {
    sendResponse({ success: false, error: e.message === 'no_key' ? 'no_key' : e.message });
  }
}

// تشوف اذا الإيميل سبام أو تصيد
// تفحص: روابط مشبوهة، لغة تخويف، طلب معلومات، انتحال هوية
async function handleCheckSpam(content, sendResponse) {
  try {
    var text = await callOpenAI(
      'Analyze if this email is spam or phishing. Be conservative — only mark as spam if there are CLEAR signs like: fake sender domain, requests for passwords or money, suspicious links, or prize scams. Newsletters, promotions, university emails, and normal business emails are NOT spam.' +
      '\n\nEmail:\n' + content +
      '\n\nRespond in JSON only. No extra text.' +
      '\n{"isSpam":false,"confidence":"high","reason":"...","riskLevel":"none"}' +
      '\nconfidence: high/medium/low. riskLevel: high/medium/low/none.',
      180
    );

    var match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      sendResponse({ success: false, error: 'parse_error' });
      return;
    }

    var result = JSON.parse(match[0]);
    sendResponse({ success: true, data: result });

  } catch(e) {
    sendResponse({ success: false, error: e.message === 'no_key' ? 'no_key' : e.message });
  }
}

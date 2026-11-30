// Neer Seva - voice-first flood & cyclone relief helpline (zero-dependency Node server)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || ''; // optional
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MERGE_WINDOW_MS = 30 * 60 * 1000;

// ---------- Lexicons (Tamil, Telugu, Malayalam, Hindi, English) ----------
const NEEDS = {
  boat: ['boat', 'rescue', 'படகு', 'மீட்பு', 'పడవ', 'రక్షించ', 'ബോട്ട്', 'രക്ഷ', 'नाव', 'बचाओ', 'बचाव'],
  medicine: ['medicine', 'tablet', 'doctor', 'ambulance', 'insulin', 'மருந்து', 'மாத்திரை', 'மருத்துவ', 'మందు', 'మాత్ర', 'వైద్య', 'മരുന്ന്', 'ഡോക്ടർ', 'दवा', 'डॉक्टर'],
  food: ['food', 'hungry', 'milk', 'biscuit', 'உணவு', 'சாப்பாடு', 'பசி', 'ఆహారం', 'అన్నం', 'ఆకలి', 'ഭക്ഷണം', 'വിശപ്പ്', 'खाना', 'भोजन', 'भूख'],
  water: ['drinking water', 'water bottle', 'குடிநீர்', 'తాగునీరు', 'తాగు నీరు', 'കുടിവെള്ളം', 'पीने का पानी'],
  shelter: ['shelter', 'camp', 'roof', 'முகாம்', 'தங்க', 'ఆశ్రయ', 'శిబిరం', 'ക്യാമ്പ്', 'അഭയ', 'आश्रय', 'कैंप']
};
const CRITICAL = ['rising', 'stuck', 'trapped', 'drown', 'baby', 'infant', 'pregnant', 'elderly', 'grandmother', 'grandfather', 'heart', 'unconscious', 'chest',
  'சிக்கி', 'உயர', 'குழந்தை', 'கர்ப்ப', 'முதியவர்', 'பாட்டி', 'చిక్కుకు', 'ముంచ', 'పెరుగు', 'గర్భిణి', 'పిల్ల', 'వృద్ధ',
  'കുടുങ്ങ', 'ഉയരു', 'കുഞ്ഞ്', 'ഗർഭ', 'വയോ', 'फंस', 'बढ़', 'बच्च', 'गर्भवती', 'बुज़ुर्ग'];
const LANDMARKS = [
  { name: 'Velachery', lat: 12.9815, lon: 80.218, a: ['velachery', 'வேளச்சேரி', 'వేళచ్చేరి', 'വേളച്ചേരി', 'वेलाचेरी'] },
  { name: 'Tambaram', lat: 12.9249, lon: 80.1, a: ['tambaram', 'தாம்பரம்'] },
  { name: 'Adyar', lat: 13.0012, lon: 80.2565, a: ['adyar', 'அடையாறு'] },
  { name: 'Mylapore', lat: 13.0368, lon: 80.2676, a: ['mylapore', 'மயிலாப்பூர்'] },
  { name: 'Cuddalore', lat: 11.748, lon: 79.7714, a: ['cuddalore', 'கடலூர்', 'కడలూరు', 'കടലൂർ', 'कुड्डालोर'] },
  { name: 'Nagapattinam', lat: 10.7672, lon: 79.8449, a: ['nagapattinam', 'நாகப்பட்டினம்'] },
  { name: 'Kochi', lat: 9.9312, lon: 76.2673, a: ['kochi', 'cochin', 'கொச்சி', 'కొచ్చి', 'കൊച്ചി', 'कोच्चि'] },
  { name: 'Alappuzha', lat: 9.4981, lon: 76.3388, a: ['alappuzha', 'alleppey', 'ആലപ്പുഴ'] },
  { name: 'Vijayawada', lat: 16.5062, lon: 80.648, a: ['vijayawada', 'విజయవాడ'] },
  { name: 'Guntur', lat: 16.3067, lon: 80.4365, a: ['guntur', 'గుంటూరు'] }
];
const WORD_NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const URG_RANK = { medium: 0, high: 1, critical: 2 };

// ---------- Language helpers ----------
function detectLang(text, hint) {
  if (/[஀-௿]/.test(text)) return 'ta';
  if (/[ఀ-౿]/.test(text)) return 'te';
  if (/[ഀ-ൿ]/.test(text)) return 'ml';
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  return hint || 'en';
}
const NEED_LABEL = {
  en: { boat: 'rescue boat', medicine: 'medicine', food: 'food', water: 'drinking water', shelter: 'shelter' },
  ta: { boat: 'மீட்புப் படகு', medicine: 'மருந்து', food: 'உணவு', water: 'குடிநீர்', shelter: 'தங்குமிடம்' },
  te: { boat: 'రెస్క్యూ పడవ', medicine: 'మందులు', food: 'ఆహారం', water: 'తాగునీరు', shelter: 'ఆశ్రయం' },
  ml: { boat: 'രക്ഷാ ബോട്ട്', medicine: 'മരുന്ന്', food: 'ഭക്ഷണം', water: 'കുടിവെള്ളം', shelter: 'അഭയം' },
  hi: { boat: 'बचाव नाव', medicine: 'दवा', food: 'खाना', water: 'पीने का पानी', shelter: 'आश्रय' }
};
const MSG = {
  en: {
    confirm: (p, l, n) => `Understood. ${p} ${p === 1 ? 'person' : 'people'}, near ${l}${n ? ', ' + n : ''}. Is that correct?`,
    askLoc: 'Which area or landmark are you near?',
    again: 'Sorry, I could not hear that clearly. Please say it again, a little closer to the phone.',
    done: 'Your request is registered. Help is being arranged. Stay on the upper floor and keep your phone charged.',
    retry: 'Okay. Please tell me again what you need and where you are.'
  },
  ta: {
    confirm: (p, l, n) => `புரிந்தது. ${l} அருகே ${p} பேர்${n ? ', ' + n : ''}. சரியா?`,
    askLoc: 'நீங்கள் எந்தப் பகுதியில் அல்லது எந்த அடையாளத்தின் அருகில் இருக்கிறீர்கள்?',
    again: 'மன்னிக்கவும், தெளிவாகக் கேட்கவில்லை. தொலைபேசியை அருகில் வைத்து மீண்டும் சொல்லுங்கள்.',
    done: 'உங்கள் கோரிக்கை பதிவு செய்யப்பட்டது. உதவி ஏற்பாடு செய்யப்படுகிறது. மேல் தளத்தில் இருங்கள், போனை சார்ஜில் வைத்திருங்கள்.',
    retry: 'சரி. உங்களுக்கு என்ன தேவை, எங்கே இருக்கிறீர்கள் என்று மீண்டும் சொல்லுங்கள்.'
  },
  te: {
    confirm: (p, l, n) => `అర్థమైంది. ${l} దగ్గర ${p} మంది${n ? ', ' + n : ''}. సరైనదేనా?`,
    askLoc: 'మీరు ఏ ప్రాంతం లేదా ఏ గుర్తు దగ్గర ఉన్నారు?',
    again: 'క్షమించండి, స్పష్టంగా వినిపించలేదు. ఫోన్ దగ్గరగా పెట్టి మళ్లీ చెప్పండి.',
    done: 'మీ అభ్యర్థన నమోదైంది. సహాయం ఏర్పాటు చేస్తున్నాం. పై అంతస్తులో ఉండండి, ఫోన్ ఛార్జ్ చేసుకోండి.',
    retry: 'సరే. మీకు ఏం కావాలో, ఎక్కడ ఉన్నారో మళ్లీ చెప్పండి.'
  },
  ml: {
    confirm: (p, l, n) => `മനസ്സിലായി. ${l} അടുത്ത് ${p} പേർ${n ? ', ' + n : ''}. ശരിയാണോ?`,
    askLoc: 'നിങ്ങൾ ഏത് പ്രദേശത്താണ്, അല്ലെങ്കിൽ ഏത് അടയാളത്തിന് അടുത്താണ്?',
    again: 'ക്ഷമിക്കണം, വ്യക്തമായി കേട്ടില്ല. ഫോൺ അടുത്തു പിടിച്ച് ഒന്നുകൂടി പറയൂ.',
    done: 'നിങ്ങളുടെ അഭ്യർത്ഥന രേഖപ്പെടുത്തി. സഹായം ഒരുക്കുന്നു. മുകളിലത്തെ നിലയിൽ നിൽക്കൂ, ഫോൺ ചാർജിൽ വയ്ക്കൂ.',
    retry: 'ശരി. എന്താണ് വേണ്ടതെന്നും എവിടെയാണെന്നും ഒന്നുകൂടി പറയൂ.'
  },
  hi: {
    confirm: (p, l, n) => `समझ गया। ${l} के पास ${p} लोग${n ? ', ' + n : ''}। क्या यह सही है?`,
    askLoc: 'आप किस इलाके या किस निशान के पास हैं?',
    again: 'माफ़ कीजिए, साफ़ सुनाई नहीं दिया। फ़ोन पास रखकर फिर से बोलिए।',
    done: 'आपकी मदद का अनुरोध दर्ज हो गया है। सहायता भेजी जा रही है। ऊपरी मंज़िल पर रहिए और फ़ोन चार्ज रखिए।',
    retry: 'ठीक है। कृपया फिर से बताइए कि आपको क्या चाहिए और आप कहाँ हैं।'
  }
};

// ---------- Parsing: rules first, optional LLM when key is set ----------
function parseRules(text, hintLang) {
  const t = text.toLowerCase();
  const lang = detectLang(text, hintLang);
  const needs = Object.keys(NEEDS).filter(k => NEEDS[k].some(w => t.includes(w.toLowerCase())));
  const hits = CRITICAL.filter(w => t.includes(w)).length;
  let urgency = hits >= 2 || needs.includes('boat') ? 'critical' : hits >= 1 || needs.includes('medicine') ? 'high' : 'medium';
  if (/^\W*(help|உதவி|సహాయం|സഹായം|मदद)\W*$/i.test(text.trim())) urgency = 'critical';
  let people = null;
  const digit = t.match(/\b(\d{1,2})\b/);
  if (digit) people = parseInt(digit[1], 10);
  else for (const w of Object.keys(WORD_NUMS)) if (new RegExp('\\b' + w + '\\b').test(t)) { people = WORD_NUMS[w]; break; }
  let loc = null, lat = null, lon = null;
  for (const lm of LANDMARKS) {
    if (lm.a.some(a => t.includes(a.toLowerCase()))) { loc = lm.name; lat = lm.lat; lon = lm.lon; break; }
  }
  if (!loc) {
    const m = text.match(/\b(?:near|at|in|opposite|behind)\s+([A-Za-z][A-Za-z ]{2,28}?)(?=[,.]|\s+(?:and|water|please|we|help|is|are)\b|$)/i);
    if (m) loc = m[1].trim().replace(/\b\w/g, c => c.toUpperCase());
  }
  return { lang, location: loc, lat, lon, people, urgency, needs, transcript: text.trim() };
}

async function parseWithLLM(text, hintLang) {
  const base = parseRules(text, hintLang);
  if (!OPENAI_API_KEY) return base;
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OPENAI_API_KEY },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Extract a flood emergency report from the caller text (Tamil, Telugu, Malayalam, Hindi, English or mixed). Reply as JSON: {"location": string|null, "people": number|null, "urgency": "critical"|"high"|"medium", "needs": subset of ["boat","medicine","food","water","shelter"]}. Location must be a place name in English letters.' },
          { role: 'user', content: text }
        ]
      })
    });
    const j = await r.json();
    const o = JSON.parse(j.choices[0].message.content);
    return {
      ...base,
      location: o.location || base.location,
      people: o.people || base.people,
      urgency: URG_RANK[o.urgency] !== undefined ? o.urgency : base.urgency,
      needs: Array.isArray(o.needs) && o.needs.length ? o.needs : base.needs
    };
  } catch (e) {
    return base; // fall back to rules if the API fails
  }
}

// ---------- Report store (in memory) ----------
const reports = [];
let nextId = 1;

function saveReport(d) {
  const now = Date.now();
  const key = (d.location || 'unknown').toLowerCase();
  const dup = reports.find(r => r.location.toLowerCase() === key && r.status !== 'resolved' && now - r.updatedAt < MERGE_WINDOW_MS);
  if (dup) {
    dup.count += 1;
    dup.people = Math.max(dup.people, d.people || 1);
    dup.needs = Array.from(new Set(dup.needs.concat(d.needs || [])));
    if (URG_RANK[d.urgency] > URG_RANK[dup.urgency]) dup.urgency = d.urgency;
    dup.updatedAt = now;
    return dup;
  }
  const r = {
    id: 'NS-' + String(nextId++).padStart(4, '0'),
    location: d.location || 'Unknown',
    lat: d.lat || null, lon: d.lon || null,
    people: d.people || 1,
    urgency: d.urgency || 'medium',
    needs: d.needs || [],
    lang: d.lang || 'en',
    transcript: d.transcript || '',
    status: 'new', count: 1, createdAt: now, updatedAt: now
  };
  reports.push(r);
  return r;
}

function seed() {
  const s = [
    'வேளச்சேரி பக்கத்தில் பாட்டி மாடியில் சிக்கிக்கொண்டார், தண்ணீர் உயருது, 3 பேர், படகு வேணும்',
    'Cuddalore lo 4 mandi illu munigipoyindi, pillalu unnaru, aahaaram kavali',
    'കൊച്ചിയിൽ 5 പേർ, മരുന്ന് വേണം, വീട്ടിൽ വെള്ളം കയറി',
    'Tambaram mein 2 log phanse hain, peene ka pani chahiye',
    'Water rising near Adyar, 6 people stuck, need a boat please',
    'Nagapattinam camp needed for 8 people, elderly with us'
  ];
  s.forEach(txt => { const p = parseRules(txt); saveReport(p); });
  reports[reports.length - 1].status = 'dispatched';
}
seed();

function ranked() {
  return reports.slice().sort((a, b) => URG_RANK[b.urgency] - URG_RANK[a.urgency] || a.createdAt - b.createdAt);
}

// ---------- HTTP ----------
function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise(resolve => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (e) { resolve({}); } });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/health') return send(res, 200, { ok: true, llm: !!OPENAI_API_KEY });

    if (p === '/api/parse' && req.method === 'POST') {
      const { text = '', lang } = await readBody(req);
      if (!text.trim()) return send(res, 400, { error: 'empty' });
      const d = await parseWithLLM(text, lang);
      const m = MSG[d.lang] || MSG.en;
      const needsText = d.needs.map(n => (NEED_LABEL[d.lang] || NEED_LABEL.en)[n]).join(', ');
      d.missing = d.location ? [] : ['location'];
      d.speak = d.location ? m.confirm(d.people || 1, d.location, needsText) : m.askLoc;
      d.messages = m;
      return send(res, 200, d);
    }
    if (p === '/api/reports' && req.method === 'GET') return send(res, 200, ranked());
    if (p === '/api/reports' && req.method === 'POST') {
      const d = await readBody(req);
      const r = saveReport(d);
      return send(res, 200, { report: r, speak: (MSG[r.lang] || MSG.en).done });
    }
    const m = p.match(/^\/api\/reports\/(NS-\d+)$/);
    if (m) {
      const r = reports.find(x => x.id === m[1]);
      if (!r) return send(res, 404, { error: 'not found' });
      if (req.method === 'PATCH') {
        const { status } = await readBody(req);
        if (['new', 'dispatched', 'resolved'].includes(status)) { r.status = status; r.updatedAt = Date.now(); }
      }
      return send(res, 200, r);
    }

    // static files
    let f = p === '/' ? '/index.html' : p;
    const full = path.normalize(path.join(PUBLIC_DIR, f));
    if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, fs.readFileSync(full), MIME[path.extname(full)] || 'application/octet-stream');
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, '0.0.0.0', () => console.log('Neer Seva running on port ' + PORT + (OPENAI_API_KEY ? ' (LLM on)' : ' (rule-based mode, no keys needed)')));

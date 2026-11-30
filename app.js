// Neer Seva front-end: caller voice flow + responder dashboard
const $ = id => document.getElementById(id);
const LANG_CODE = { ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', hi: 'hi-IN', en: 'en-IN' };
const YES = ['yes', 'yeah', 'correct', 'right', 'ok', 'okay', 'ஆம்', 'சரி', 'అవును', 'సరే', 'అంతే', 'അതെ', 'ശരി', 'हाँ', 'हां', 'सही', 'ठीक'];
const NO = ['no', 'wrong', 'not', 'இல்லை', 'தவறு', 'కాదు', 'లేదు', 'അല്ല', 'തെറ്റ്', 'नहीं', 'गलत'];
const NEEDS = ['boat', 'medicine', 'food', 'water', 'shelter'];
const NEED_NAME = { boat: 'Rescue boat', medicine: 'Medicine', food: 'Food', water: 'Drinking water', shelter: 'Shelter' };
const PLACES = ['Velachery', 'Tambaram', 'Adyar', 'Mylapore', 'Cuddalore', 'Nagapattinam', 'Kochi', 'Alappuzha', 'Vijayawada', 'Guntur'];
const EXAMPLES = [
  'Amma is stuck upstairs, water is rising, near Velachery',
  'கடலூர்ல 4 பேர் மாடியில இருக்கோம், படகு வேணும்',
  'కొచ్చిలో 3 మంది ఉన్నారు, తాగునీరు కావాలి',
  'Tambaram mein 5 log phanse hain, dawa chahiye'
];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let stage = 'idle'; // idle -> followup / confirm -> saved
let draftText = '';
let draft = null;
let failures = 0;
let rec = null;
let listening = false;
const tapNeeds = new Set();
const lang = () => $('lang').value;

// ---------- small helpers ----------
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3500);
}
function setStep(n) { // 1 speak, 2 check, 3 sent
  Array.from($('steps').children).forEach((li, i) => { li.className = i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''; li.querySelector('.n').textContent = i + 1 < n ? '✓' : i + 1; });
}
function say(text, l) {
  $('say').textContent = text;
  try {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANG_CODE[l || lang()] || 'en-IN';
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch (e) { /* spoken output is optional, the text is always shown */ }
}
async function api(path, method, body) {
  const r = await fetch(path, { method: method || 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error('Server error ' + r.status);
  return r.json();
}
const hasWord = (text, list) => list.some(w => text.toLowerCase().includes(w));

// ---------- caller flow ----------
async function handle(text) {
  text = text.trim();
  if (!text) return noHear();
  $('heard').textContent = text;
  failures = 0;
  if (stage === 'confirm') {
    if (hasWord(text, NO)) { stage = 'idle'; draftText = ''; $('draftBox').classList.add('hide'); setStep(1); return say(draft && draft.messages ? draft.messages.retry : 'Okay, please tell me again.', draft && draft.lang); }
    if (hasWord(text, YES)) return save();
  }
  draftText = (draftText + ' ' + text).trim();
  let d;
  try { d = await api('/api/parse', 'POST', { text: draftText, lang: lang() }); }
  catch (e) { return toast('Could not reach the server. Check your connection and try again.'); }
  draft = d;
  if (d.missing && d.missing.length) { stage = 'followup'; showDraft(false); return say(d.speak, d.lang); }
  stage = 'confirm';
  showDraft(true);
  setStep(2);
  say(d.speak, d.lang);
}

function showDraft(complete) {
  const d = draft;
  $('draftBox').classList.remove('hide');
  $('draft').innerHTML =
    '<div class="f"><span>Place</span><b>' + esc(d.location || 'Not heard yet') + '</b></div>' +
    '<div class="f"><span>People</span><b>' + (d.people || 1) + '</b></div>' +
    '<div class="f"><span>Urgency</span><b><span class="badge ' + d.urgency + '">' + d.urgency + '</span></b></div>' +
    '<div class="f"><span>Needs</span><b>' + (d.needs.length ? d.needs.map(n => NEED_NAME[n]).join(', ') : 'Not stated') + '</b></div>';
  $('yes').style.display = complete ? '' : 'none';
}

function queueOffline(d) {
  const q = JSON.parse(localStorage.getItem('nsQueue') || '[]'); q.push(d);
  localStorage.setItem('nsQueue', JSON.stringify(q));
}
async function flushQueue() {
  const q = JSON.parse(localStorage.getItem('nsQueue') || '[]');
  if (!q.length) return;
  const left = [];
  for (const d of q) { try { const r = await api('/api/reports', 'POST', d); localStorage.setItem('nsId', r.report.id); } catch (e) { left.push(d); } }
  localStorage.setItem('nsQueue', JSON.stringify(left));
  if (left.length < q.length) { toast('Your saved request has been sent.'); $('myId').textContent = 'Request ID: ' + localStorage.getItem('nsId'); }
}

async function save() {
  $('draftBox').classList.add('hide');
  const d = draft; stage = 'idle'; draftText = '';
  try {
    const r = await api('/api/reports', 'POST', d);
    localStorage.setItem('nsId', r.report.id);
    $('myId').textContent = 'Request ID: ' + r.report.id;
    setStep(4);
    say(r.speak, r.report.lang);
    loadDash();
  } catch (e) {
    queueOffline(d);
    setStep(3);
    say('No connection. Your request is saved on this phone and will be sent as soon as you are back online.', 'en');
  }
}

function noHear() {
  failures++;
  const m = { ta: 'மன்னிக்கவும், தெளிவாகக் கேட்கவில்லை. தொலைபேசியை அருகில் வைத்து மீண்டும் சொல்லுங்கள்.', te: 'క్షమించండి, స్పష్టంగా వినిపించలేదు. ఫోన్ దగ్గరగా పెట్టి మళ్లీ చెప్పండి.', ml: 'ക്ഷമിക്കണം, വ്യക്തമായി കേട്ടില്ല. ഫോൺ അടുത്തു പിടിച്ച് ഒന്നുകൂടി പറയൂ.', hi: 'माफ़ कीजिए, साफ़ सुनाई नहीं दिया। फ़ोन पास रखकर फिर से बोलिए।', en: 'Sorry, I could not hear that clearly. Please say it again, a little closer to the phone.' };
  say(m[lang()]);
  if (failures >= 2) $('tapBox').classList.remove('hide'); // fallback: tap instead
}

function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { say('This browser cannot listen. Open Neer Seva in Chrome, or tap and type below.'); $('tapBox').classList.remove('hide'); return; }
  if (listening) { rec.stop(); return; }
  try { speechSynthesis.cancel(); } catch (e) {}
  rec = new SR();
  rec.lang = LANG_CODE[lang()];
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = '', blocked = false;
  rec.onstart = () => { listening = true; $('mic').classList.add('live'); $('wave').classList.add('on'); $('micLbl').textContent = 'Listening. Tap to stop.'; };
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' '; else interim += e.results[i][0].transcript;
    }
    $('heard').textContent = (finalText + interim).trim();
  };
  rec.onerror = ev => {
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { blocked = true; toast('Microphone is blocked. Allow the microphone for this site, then tap again.'); $('tapBox').classList.remove('hide'); }
  };
  rec.onend = () => {
    listening = false; $('mic').classList.remove('live'); $('wave').classList.remove('on'); $('micLbl').textContent = 'Tap and speak';
    if (blocked) return;
    finalText.trim() ? handle(finalText) : noHear();
  };
  rec.start();
}

// ---------- responder dashboard ----------
const ago = ts => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? 'just now' : m + ' min ago'; };

async function loadDash() {
  let list;
  try { list = await api('/api/reports'); setNet(true); } catch (e) { setNet(false); return; }
  const open = list.filter(r => r.status !== 'resolved');
  $('stats').innerHTML =
    '<div class="crit"><b>' + open.filter(r => r.urgency === 'critical').length + '</b><span>Critical now</span></div>' +
    '<div><b>' + open.length + '</b><span>Open requests</span></div>' +
    '<div><b>' + open.reduce((s, r) => s + r.people, 0) + '</b><span>People waiting</span></div>';
  $('list').innerHTML = list.length ? list.map(r =>
    '<article class="item ' + r.urgency + (r.status === 'resolved' ? ' resolved' : '') + '">' +
    '<div class="top"><h4>' + esc(r.location) + '</h4><span class="mute">' + r.id + ' · ' + ago(r.createdAt) + '</span></div>' +
    '<div class="meta"><span class="badge ' + r.urgency + '">' + r.urgency + '</span><span class="tag">' + r.people + ' people</span>' +
    (r.count > 1 ? '<span class="tag">' + r.count + ' reports merged</span>' : '') + '<span class="tag">' + esc(r.status) + '</span></div>' +
    '<div class="meta">' + (r.needs.length ? r.needs.map(n => '<span class="tag">' + NEED_NAME[n] + '</span>').join('') : '<span class="mute">Needs not stated</span>') + '</div>' +
    '<div class="quote">“' + esc(r.transcript) + '”</div>' +
    '<div class="row"><button class="btn sm" data-id="' + r.id + '" data-st="dispatched">Mark dispatched</button><button class="btn sm" data-id="' + r.id + '" data-st="resolved">Mark resolved</button></div></article>'
  ).join('') : '<div class="empty">No requests yet. When someone speaks a request, it appears here.</div>';
  drawMap(open);
}

function drawMap(open) {
  const x = lon => ((lon - 73) / 9.5) * 280 + 10, y = lat => 370 - ((lat - 8) / 10.5) * 360;
  const coast = [[18.5, 73.2], [17.8, 73.2], [15.5, 73.8], [13, 74.7], [11, 75.8], [9.6, 76.3], [8.4, 77.0], [8.08, 77.55], [8.4, 78.1], [9.3, 79.0], [10.3, 79.85], [11.4, 79.85], [12.6, 80.25], [14, 80.2], [15.5, 80.1], [16.4, 81.0], [17.7, 82.4], [18.5, 82.4]];
  const col = { critical: '#D8432F', high: '#B9650C', medium: '#1B7F68' };
  $('map').innerHTML =
    '<rect width="300" height="380" fill="#BFD9E8"/>' +
    '<polygon points="' + coast.map(p => x(p[1]) + ',' + y(p[0])).join(' ') + '" fill="#D3E5D6" stroke="#9DBBB1" stroke-width="1.5"/>' +
    '<text x="18" y="300" font-size="10" fill="#4C7088" font-style="italic">Arabian Sea</text><text x="205" y="330" font-size="10" fill="#4C7088" font-style="italic">Bay of Bengal</text>' +
    (() => {
      const placed = []; // skip a label when it would sit on top of an earlier one
      return open.filter(r => r.lat).map(r => {
        const cx = x(r.lon), cy = y(r.lat), rad = 6 + Math.min(r.count, 4) * 2;
        const clash = placed.some(p => Math.abs(p[0] - cx) < 60 && Math.abs(p[1] - cy) < 14);
        placed.push([cx, cy]);
        return '<circle cx="' + cx + '" cy="' + cy + '" r="' + (rad + 5) + '" fill="' + col[r.urgency] + '" opacity=".22"/><circle cx="' + cx + '" cy="' + cy + '" r="' + rad + '" fill="' + col[r.urgency] + '" stroke="#fff" stroke-width="2"/>' +
          (clash ? '' : '<text x="' + (cx + rad + 4) + '" y="' + (cy + 4) + '" font-size="10.5" font-weight="700" fill="#14243F" paint-order="stroke" stroke="#D3E5D6" stroke-width="3">' + esc(r.location) + '</text>');
      }).join('');
    })();
}

function setNet(on) { $('net').textContent = on ? 'online' : 'offline'; $('netPill').classList.toggle('off', !on); }
async function setStatus(id, st) { try { await api('/api/reports/' + id, 'PATCH', { status: st }); loadDash(); } catch (e) { toast('Could not update. Try again.'); } }

async function checkStatus() {
  const id = localStorage.getItem('nsId');
  if (!id) return say('You have not sent a request yet. Tap the ring first.');
  try {
    const r = await api('/api/reports/' + id);
    const text = { new: 'Your request is received. A volunteer will be assigned soon.', dispatched: 'Help is on the way to you. Please stay safe on the upper floor.', resolved: 'Your request is marked as resolved. Stay safe.' };
    say(text[r.status] || 'Status unknown.', 'en');
  } catch (e) { toast('Could not check right now. Try again in a moment.'); }
}

// ---------- wiring ----------
function chooseLang(l) { $('lang').value = l; document.querySelectorAll('#langPills .pill').forEach(p => p.setAttribute('aria-pressed', String(p.dataset.l === l))); }
$('langPills').onclick = e => { const b = e.target.closest('.pill'); if (b) chooseLang(b.dataset.l); };
chooseLang('ta');
$('mic').onclick = startMic;
$('yes').onclick = save;
$('no').onclick = () => { stage = 'idle'; draftText = ''; $('draftBox').classList.add('hide'); setStep(1); say('Okay. Please tell me again what you need and where you are.'); };
$('typedSend').onclick = () => { const v = $('typed').value; $('typed').value = ''; handle(v); };
$('typed').addEventListener('keydown', e => { if (e.key === 'Enter') $('typedSend').click(); });
$('statusBtn').onclick = checkStatus;
function showTab(dash) {
  $('dash').classList.toggle('hide', !dash); $('caller').classList.toggle('hide', dash);
  $('tabDash').classList.toggle('on', dash); $('tabCaller').classList.toggle('on', !dash);
  if (dash) loadDash();
}
$('tabCaller').onclick = () => showTab(false);
$('tabDash').onclick = () => showTab(true);
$('list').onclick = e => { const b = e.target.closest('button[data-id]'); if (b) setStatus(b.dataset.id, b.dataset.st); };
$('tapLoc').innerHTML = '<option value="">Choose your area</option>' + PLACES.map(p => '<option>' + p + '</option>').join('');
$('tapNeeds').innerHTML = NEEDS.map(n => '<button class="chip" aria-pressed="false" data-n="' + n + '">' + NEED_NAME[n] + '</button>').join('');
$('tapNeeds').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; const n = c.dataset.n; tapNeeds.has(n) ? tapNeeds.delete(n) : tapNeeds.add(n); c.setAttribute('aria-pressed', String(tapNeeds.has(n))); };
$('tapSend').onclick = () => {
  const loc = $('tapLoc').value;
  if (!loc) return toast('Choose your area first.');
  const words = { boat: 'rescue boat', medicine: 'medicine', food: 'food', water: 'drinking water', shelter: 'shelter' };
  $('tapBox').classList.add('hide'); failures = 0;
  handle('Help, stuck near ' + loc + ' ' + Array.from(tapNeeds).map(n => words[n]).join(' '));
};
$('examples').innerHTML = EXAMPLES.map((t, i) => '<button class="chip" data-i="' + i + '">' + esc(t) + '</button>').join('');
$('examples').onclick = e => { const c = e.target.closest('.chip'); if (c) handle(EXAMPLES[c.dataset.i]); };
$('myId').textContent = localStorage.getItem('nsId') ? 'Request ID: ' + localStorage.getItem('nsId') : '';
window.addEventListener('offline', () => setNet(false));
window.addEventListener('online', () => { setNet(true); flushQueue(); });
setInterval(() => { if (!$('dash').classList.contains('hide')) loadDash(); flushQueue(); }, 4000);
setStep(1);

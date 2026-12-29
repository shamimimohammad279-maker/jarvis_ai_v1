const $ = id => document.getElementById(id);
const BASES = {openai:'https://api.openai.com/v1', anthropic:'https://api.anthropic.com/v1',
  gemini:'https://generativelanguage.googleapis.com/v1beta/openai', openrouter:'https://openrouter.ai/api/v1',
  groq:'https://api.groq.com/openai/v1', custom:''};
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let cfg = load('jarvis.cfg', {provider:'openai', base:BASES.openai, key:'', model:'', about:'', speak:true, hands:false});
let chats = load('jarvis.chats', null) || [{id:1, title:'', messages:load('jarvis.chat', [])}];
let cur = chats[0], chat = cur.messages;
let busy = null, rec = null;

function add(role, text) {
  const d = document.createElement('div');
  d.className = 'msg ' + role;
  render(d, text);
  $('log').querySelector('.empty')?.remove();
  $('log').append(d);
  $('log').scrollTop = $('log').scrollHeight;
  return d;
}
function state(name, text) { $('orb').className = name; $('status').textContent = text; }
const idle = () => state('', 'برای صحبت دکمه گرد را بزن');
const save = () => store('jarvis.chats', chats);
const drawer = open => document.body.classList.toggle('open', open);
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
function button(text, fn, cls) { const b = el('button', text, cls); b.type = 'button'; b.onclick = fn; return b; }
function copy(b, text) { navigator.clipboard.writeText(text).then(() => { const old = b.textContent; b.textContent = 'کپی شد'; setTimeout(() => b.textContent = old, 1200); }); }

// مارک‌داون ساده و امن: متن فقط به صورت textContent وارد می‌شود
function inline(node, text) {
  for (const part of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
    if (/^`.+`$/.test(part)) node.append(el('code', part.slice(1, -1)));
    else if (/^\*\*.+\*\*$/.test(part)) node.append(el('strong', part.slice(2, -2)));
    else node.append(part);
  }
}
function render(d, text) {
  d.textContent = '';
  text.split(/^```/m).forEach((block, i) => {
    if (i % 2) {
      const code = block.replace(/^.*\n/, '');
      const box = el('div', '', 'code'), pre = el('pre', code);
      pre.dir = 'ltr';
      const b = button('کپی کد', () => copy(b, code));
      box.append(b, pre);
      return d.append(box);
    }
    for (const line of block.trim().split('\n')) {
      const h = line.match(/^#{1,6} (.*)/), li = line.match(/^\s*[-*] (.*)/);
      const p = el('div', '', h ? 'head' : li ? 'item' : 'line');
      p.dir = 'auto';
      inline(p, h ? h[1] : li ? '• ' + li[1] : line);
      d.append(p);
    }
  });
}
function actions(i) {
  const m = chat[i], row = el('div', '', 'tools ' + m.role);
  const c = button('کپی', () => copy(c, m.content));
  row.append(c);
  if (m.role === 'user') row.append(button('ویرایش', () => {
    if (busy || !confirm('این پیام و پیام‌های بعدش برداشته شود؟')) return;
    chat.splice(i); save(); show(); $('input').value = m.content; $('input').focus();
  }));
  else if (i === chat.length - 1) row.append(button('پاسخ دوباره', () => {
    if (busy || !cfg.key || !cfg.model) return;
    const [q] = chat.splice(i - 1); show(); send(q.content);
  }));
  return row;
}
function show() {
  $('log').textContent = '';
  chat.forEach((m, i) => { add(m.role, m.content); $('log').append(actions(i)); });
  if (!chat.length) {
    const box = el('div', '', 'empty');
    box.append(el('h2', 'امروز چه کمکی از من برمی‌آید؟'));
    for (const q of ['برای امروزم برنامه بچین', 'یک مفهوم را ساده توضیح بده', 'در نوشتن یک پیام کمکم کن', 'برای یک پروژه ایده بده'])
      box.append(button(q, () => send(q)));
    $('log').append(box);
  }
  $('log').scrollTop = $('log').scrollHeight;
  drawList();
}
function drawList() {
  const term = $('search').value.trim();
  $('list').replaceChildren(...chats.filter(c => c.messages.length && c.title.includes(term)).map(c => {
    const row = el('div', '', c === cur ? 'chat on' : 'chat');
    row.append(button(c.title, () => { if (busy) return; cur = c; chat = c.messages; show(); drawer(false); }, 'title'),
      button('✎', () => { const t = prompt('نام گفتگو', c.title); if (t?.trim()) { c.title = t.trim(); save(); drawList(); } }),
      button('✕', () => {
        if (busy || !confirm('این گفتگو حذف شود؟')) return;
        chats = chats.filter(x => x !== c);
        if (c === cur) { cur = chats[0] || {id:Date.now(), title:'', messages:[]}; if (!chats.length) chats = [cur]; chat = cur.messages; }
        save(); show();
      }));
    return row;
  }));
}

function headers(c) {
  return c.provider === 'anthropic'
    ? {'content-type':'application/json', 'x-api-key':c.key, 'anthropic-version':'2023-06-01', 'anthropic-dangerous-direct-browser-access':'true'}
    : {'content-type':'application/json', authorization:'Bearer ' + c.key};
}
const system = () => `تو «جارویس» هستی، دستیار شخصی مودب، دقیق و کمی شوخ. به زبان کاربر و کوتاه پاسخ بده، مگر جزئیات بخواهد. به اینترنت و دستگاه کاربر دسترسی نداری و وانمود نکن که داری.
اکنون: ${new Date().toLocaleString('fa-IR')}
${cfg.about ? 'درباره کاربر: ' + cfg.about : ''}`;

async function failText(res) {
  const t = await res.text();
  let m = t;
  try { const j = JSON.parse(t); m = (j.error || j[0]?.error)?.message || t; } catch {}
  return `خطای ${res.status}: ${m.slice(0, 300)}`;
}

async function ask(onText, signal) {
  const anth = cfg.provider === 'anthropic';
  const messages = chat.slice(-20);
  while (messages[0]?.role === 'assistant') messages.shift();
  const body = anth
    ? {model:cfg.model, max_tokens:4096, system:system(), messages, stream:true}
    : {model:cfg.model, messages:[{role:'system', content:system()}, ...messages], stream:true};
  const res = await fetch(cfg.base + (anth ? '/messages' : '/chat/completions'),
    {method:'POST', headers:headers(cfg), body:JSON.stringify(body), signal});
  if (!res.ok) throw new Error(await failText(res));
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', out = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    buf += dec.decode(value, {stream:true});
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let j;
      try { j = JSON.parse(line.slice(5)); } catch { continue; }
      if (j.error) throw new Error(j.error.message);
      const piece = anth ? j.delta?.text : j.choices?.[0]?.delta?.content;
      if (piece) { out += piece; onText(out); }
    }
  }
  if (!out) throw new Error('پاسخی دریافت نشد. نام مدل و آدرس را بررسی کن.');
  return out;
}

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  if (!cfg.key || !cfg.model) { openSettings('اول کلید API و نام مدل را وارد کن.'); return; }
  $('input').value = '';
  add('user', text);
  chat.push({role:'user', content:text});
  const bubble = add('assistant', '…');
  busy = new AbortController();
  $('sendBtn').textContent = 'توقف';
  state('thinking', 'در حال فکر کردن');
  try {
    const answer = await ask(t => { render(bubble, t); $('log').scrollTop = $('log').scrollHeight; }, busy.signal);
    chat.push({role:'assistant', content:answer});
    if (!cur.title) cur.title = text.slice(0, 40);
    chats = [cur, ...chats.filter(c => c !== cur)];
    save(); show();
    idle();
    if (cfg.speak) say(answer); else if (cfg.hands) listen();
  } catch (e) {
    chat.pop();
    bubble.remove();
    $('input').value = text;
    if (e.name !== 'AbortError') add('error', e instanceof TypeError ? 'اتصال برقرار نشد. اینترنت، آدرس پایه یا محدودیت CORS سرویس را بررسی کن.' : e.message);
    idle();
  }
  busy = null;
  $('sendBtn').textContent = 'ارسال';
}

function say(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*#`_>]/g, ''));
  u.lang = /[\u0600-\u06FF]/.test(text) ? 'fa-IR' : 'en-US';
  const v = speechSynthesis.getVoices().find(v => v.lang.startsWith(u.lang.slice(0, 2)));
  if (v) u.voice = v;
  u.onstart = () => state('speaking', 'برای قطع صدا لمس کن');
  u.onend = () => { idle(); if (cfg.hands) listen(); };
  u.onerror = idle;
  speechSynthesis.speak(u);
}

function listen() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return state('', 'این مرورگر تشخیص گفتار ندارد؛ بنویس');
  rec = new SR();
  rec.lang = 'fa-IR';
  rec.onresult = e => send(e.results[0][0].transcript);
  rec.onerror = e => state('', e.error === 'not-allowed' ? 'اجازه میکروفون داده نشده' : 'صدایی نشنیدم؛ دوباره لمس کن');
  rec.onend = () => { rec = null; if ($('orb').className === 'listening') idle(); };
  state('listening', 'گوش می‌دهم');
  rec.start();
}

$('orb').onclick = () => {
  if (window.speechSynthesis?.speaking) { speechSynthesis.cancel(); return idle(); }
  if (rec) return rec.abort();
  if (!busy) listen();
};
$('composer').onsubmit = e => { e.preventDefault(); busy ? busy.abort() : send($('input').value); };
$('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); send($('input').value); } };
$('clearBtn').onclick = () => {
  if (busy) return;
  if (chat.length) { cur = {id:Date.now(), title:'', messages:[]}; chats.unshift(cur); chat = cur.messages; }
  show(); drawer(false);
};
$('menuBtn').onclick = () => drawer(true);
$('shade').onclick = () => drawer(false);
$('search').oninput = () => drawList();

const form = () => ({provider:$('provider').value, base:$('base').value.trim().replace(/\/+$/, ''), key:$('key').value.trim(),
  model:$('model').value.trim(), about:$('about').value.trim(), speak:$('speak').checked, hands:$('hands').checked});
function openSettings(msg = '') {
  for (const k of ['provider','base','key','model','about']) $(k).value = cfg[k];
  $('speak').checked = cfg.speak; $('hands').checked = cfg.hands;
  $('setMsg').textContent = msg;
  $('settings').showModal();
}
$('settingsBtn').onclick = () => openSettings();
$('provider').onchange = () => { $('base').value = BASES[$('provider').value]; $('key').value = $('model').value = ''; $('models').textContent = ''; };
$('loadModels').onclick = async () => {
  const c = form();
  $('setMsg').textContent = 'در حال دریافت';
  try {
    const res = await fetch(c.base + '/models', {headers:headers(c)});
    if (!res.ok) throw new Error(await failText(res));
    const list = (await res.json()).data.map(m => m.id.replace(/^models\//, ''));
    $('models').replaceChildren(...list.map(id => new Option(id, id)));
    $('model').value = '';
    $('setMsg').textContent = `${list.length} مدل دریافت شد. روی «نام مدل» بزن و یکی را انتخاب کن.`;
  } catch (e) { $('setMsg').textContent = e.message; }
};
$('saveBtn').onclick = () => { cfg = form(); store('jarvis.cfg', cfg); $('settings').close(); };
$('forgetBtn').onclick = () => { cfg.key = $('key').value = ''; store('jarvis.cfg', cfg); $('setMsg').textContent = 'کلید حذف شد.'; };

let installEvent;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('installBtn').hidden = false; });
$('installBtn').onclick = () => { installEvent.prompt(); $('installBtn').hidden = true; };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

show();
if (!cfg.key) openSettings('برای شروع، کلید API خودت را وارد کن.');

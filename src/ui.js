// Общие помощники и состояние
const qt = window.quickterm;
if (qt.platform === 'win32') document.documentElement.classList.add('frameless');
// Главный модификатор горячих клавиш: Cmd на macOS, Ctrl на остальных
const MOD = (e) => (qt.platform === 'darwin' ? e.metaKey : e.ctrlKey);
const $ = (s) => document.querySelector(s);
function el(tag, cls, text) {
  return Object.assign(document.createElement(tag), { className: cls || '', textContent: text ?? '' });
}
function button(text, fn, cls, title, icon) {
  const b = el('button', cls, text);
  b.type = 'button';
  b.title = title || '';
  if (icon) { b.prepend(ic(icon)); if (!text) b.classList.add('ico'); }
  b.onclick = (e) => { e.stopPropagation(); run(() => fn(e)); };
  return b;
}
const state = { hosts: [], keys: [], snippets: [], rules: [], view: 'vault', page: 'hosts', group: null };
const status = (t) => ($('#status').textContent = t);
const fail = (e) => status('Ошибка: ' + e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
async function run(fn) { try { return await fn(); } catch (e) { fail(e); } }

async function reload() {
  [state.hosts, state.keys, state.snippets, state.rules] =
    await Promise.all([qt.hosts(), qt.keys(), qt.snippets(), qt.rules()]);
  $('#tunCount').textContent = 'туннели: ' + state.rules.filter((r) => r.active).length;
}

// Поле формы: {name, label, value, type, options:[[значение, подпись]], required}
function field(f) {
  const wrap = el('label', 'field');
  const input = el(f.options ? 'select' : 'input');
  input.name = f.name;
  if (f.options) input.append(...f.options.map(([v, t]) => new Option(t, v)));
  else input.type = f.type || 'text';
  input.value = f.value ?? '';
  input.required = !!f.required;
  input.placeholder = f.hint || '';
  wrap.append(el('span', '', f.label), input);
  return wrap;
}
const values = (form) => Object.fromEntries(new FormData(form));

// Свой диалог: window.prompt в Electron не работает
function ask(title, fields) {
  const d = $('#ask');
  d.querySelector('h3').textContent = title;
  d.querySelector('.fields').replaceChildren(...fields.map(field));
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close',
    () => ok(d.returnValue === 'ok' ? values(d.querySelector('form')) : null), { once: true }));
}

// Плашка сверху: info / ok / err / busy. Возвращает управление: update(o) меняет содержимое, close() убирает
function toast(o = {}) {
  const box = el('div', 'toast'), ico = el('span', 'tico'), body = el('div', 'tbody'), ttl = el('b'), txt = el('span'), acts = el('div', 'tacts'), bar = el('i', 'tbar');
  body.append(ttl, txt);
  box.append(ico, body, acts, bar);
  $('#toasts').append(box);
  let timer = 0, gone = false;
  const api = {
    update(n) {
      if (gone) return api;
      o = { ...o, ...n };
      box.dataset.kind = o.kind || 'info';
      ico.replaceChildren(o.kind === 'busy' ? el('span', 'spin') : ic({ ok: 'check', err: 'x', info: 'refresh' }[o.kind || 'info'] || 'check'));
      ttl.textContent = o.title || '';
      txt.textContent = o.text || '';
      txt.hidden = !o.text;
      acts.replaceChildren(...(o.actions || []).map(([t, fn, cls]) => button(t, () => fn(api), cls)));
      acts.hidden = !o.actions?.length;
      bar.hidden = o.progress == null;
      bar.style.width = (o.progress || 0) + '%';
      clearTimeout(timer);
      box.style.setProperty('--life', (o.timeout || 0) + 'ms');
      box.classList.toggle('timed', !!o.timeout);
      if (o.timeout) timer = setTimeout(api.close, o.timeout);
      return api;
    },
    close() {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      box.classList.add('out');
      setTimeout(() => box.remove(), 350);
    },
  };
  requestAnimationFrame(() => box.classList.add('in'));
  return api.update({ kind: 'info', ...o });
}

// Окна-вопросы от главного процесса (подтверждение синхронизации, отпечаток сервера и т.д.)
const dlgQueue = [];
let dlgBusy = false;
function nextDialog() {
  if (dlgBusy || !dlgQueue.length) return;
  dlgBusy = true;
  const [id, o] = dlgQueue.shift();
  const d = $('#msg');
  d.dataset.kind = o.kind || 'question';
  d.querySelector('.mico').textContent = { danger: '!', warning: '!', question: '?' }[o.kind] || '?';
  d.querySelector('h3').textContent = o.message || '';
  const det = d.querySelector('.mdet');
  det.textContent = o.detail || '';
  det.hidden = !o.detail;
  let answer = o.cancelId ?? 0;
  const row = d.querySelector('.mbtn');
  row.replaceChildren(...o.buttons.map((t, n) => {
    const b = button(t, () => { answer = n; d.close(); }, n === o.cancelId ? '' : (o.kind === 'danger' ? 'danger' : 'primary'));
    return b;
  }));
  d.addEventListener('close', () => { qt.dialogAnswer(id, answer); dlgBusy = false; nextDialog(); }, { once: true });
  d.showModal();
}
qt.onDialog((id, o) => { dlgQueue.push([id, o]); nextDialog(); });

// Кнопки окна (Windows, окно без системной рамки)
if (qt.platform === 'win32') {
  $('#wc').hidden = false;
  $('#wMin').onclick = () => qt.winMin();
  $('#wMax').onclick = () => qt.winMax();
  $('#wClose').onclick = () => qt.winClose();
  const mark = (v) => document.documentElement.classList.toggle('maxed', !!v);
  qt.onMaximized(mark);
  qt.winState().then(mark);
}

function menu(e, items) {
  e.preventDefault();
  e.stopPropagation();
  const m = $('#menu');
  m.replaceChildren(...items.map(([t, fn]) => button(t, () => { m.hidden = true; return fn(); })));
  m.hidden = false;
  m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + 'px';
}
window.addEventListener('click', () => ($('#menu').hidden = true));

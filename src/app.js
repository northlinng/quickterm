const qt = window.qt;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
const tabs = new Map();
const paths = { local: '', remote: '' };
let hosts = [], active = null, view = 'term', editing = null;
const status = (t) => ($('#status').textContent = t);
const fail = (e) => status('Ошибка: ' + e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));

async function refresh() { hosts = await qt.hosts(); drawHosts(); }

function drawHosts() {
  const q = $('#search').value.toLowerCase();
  const box = $('#hosts');
  box.replaceChildren();
  const groups = {};
  hosts.filter((h) => `${h.name} ${h.host}`.toLowerCase().includes(q))
    .forEach((h) => (groups[h.group || 'Без группы'] ||= []).push(h));
  for (const [g, list] of Object.entries(groups)) {
    box.append(el('div', 'group', g));
    for (const h of list) {
      const row = el('div', 'host'), info = el('div'), edit = el('i', '', '✎');
      info.append(el('span', '', h.name), el('small', '', `${h.user}@${h.host}`));
      row.append(info, edit);
      row.onclick = () => connect(h);
      edit.onclick = (e) => { e.stopPropagation(); openForm(h); };
      box.append(row);
    }
  }
}

async function connect(h) {
  const sid = crypto.randomUUID();
  const node = el('div', 'term'), btn = el('button', 'tab', h.name + '  ×');
  const term = new Terminal({ fontFamily: 'Cascadia Mono, Consolas, monospace', fontSize: 14,
    cursorBlink: true, theme: { background: '#14121b', cursor: '#ffb454' } });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  $('#terms').append(node);
  $('#tabs').append(btn);
  tabs.set(sid, { node, btn, term, fit });
  btn.onclick = (e) => {
    if (e.offsetX > btn.offsetWidth - 26) closeTab(sid); else select(sid);
  };
  select(sid);
  term.open(node);
  fit.fit();
  term.onData((d) => qt.input(sid, d));
  term.onResize((s) => qt.resize(sid, s));
  // Ctrl+Shift+C копирует выделенное, вставка: Ctrl+Shift+V
  term.attachCustomKeyEventHandler((e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') {
      if (e.type === 'keydown') navigator.clipboard.writeText(term.getSelection());
      e.preventDefault();
      return false;
    }
    return true;
  });
  status(`Подключаюсь к ${h.host}…`);
  try {
    await qt.open(sid, h.id, { cols: term.cols, rows: term.rows });
    status(`Подключено: ${h.user}@${h.host}`);
  } catch (e) { fail(e); term.writeln('\r\nНе удалось подключиться'); }
}

function closeTab(sid) {
  const t = tabs.get(sid);
  qt.close(sid);
  t.term.dispose(); t.node.remove(); t.btn.remove(); tabs.delete(sid);
  if (active === sid) { active = null; const next = [...tabs.keys()].pop(); if (next) select(next); else show('term'); }
  $('#empty').hidden = tabs.size > 0;
}

function select(sid) {
  if (active !== sid) paths.remote = '';
  active = sid;
  $('#empty').hidden = true;
  for (const [id, t] of tabs) { t.node.hidden = id !== sid; t.btn.classList.toggle('on', id === sid); }
  show(view);
}

function show(v) {
  view = v;
  $('#terms').hidden = v !== 'term';
  $('#sftp').hidden = v !== 'sftp';
  $('#vTerm').classList.toggle('on', v === 'term');
  $('#vSftp').classList.toggle('on', v === 'sftp');
  if (v === 'sftp') { list('local'); list('remote'); }
  else { const t = tabs.get(active); if (t?.term.element) { t.fit.fit(); t.term.focus(); } }
}

const size = (n) => n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : (n / 1048576).toFixed(1) + ' МБ';

async function list(side, dir = paths[side]) {
  const pane = $('#' + side), ul = pane.querySelector('ul');
  if (side === 'remote' && !active) { ul.replaceChildren(); return; }
  try {
    const r = side === 'local' ? await qt.local(dir) : await qt.remote(active, dir);
    paths[side] = r.cwd;
    pane.querySelector('.path').textContent = r.cwd;
    ul.replaceChildren(...[{ name: '..', dir: true }, ...r.items].map((f) => {
      const li = el('li');
      li.append(el('span', '', (f.dir ? '📁 ' : '📄 ') + f.name), el('span', '', f.dir ? '' : size(f.size)));
      li.ondblclick = () => f.dir ? list(side, r.cwd + '/' + f.name) : copy(side, f.name);
      li.draggable = !f.dir;
      li.ondragstart = (e) => e.dataTransfer.setData('text/plain', JSON.stringify({ side, name: f.name }));
      return li;
    }));
  } catch (e) { fail(e); }
}

async function copy(from, name) {
  if (!active) return status('Сначала подключись к серверу');
  status(`Копирую ${name}…`);
  try {
    await qt.copy(active, from === 'local' ? 'up' : 'down', paths.local, paths.remote, name);
    status('Готово: ' + name);
    list(from === 'local' ? 'remote' : 'local');
  } catch (e) { fail(e); }
}

for (const side of ['local', 'remote']) {
  $('#' + side).ondragover = (e) => e.preventDefault();
  $('#' + side).ondrop = (e) => {
    e.preventDefault();
    try { const d = JSON.parse(e.dataTransfer.getData('text/plain')); if (d.side !== side) copy(d.side, d.name); } catch {}
  };
}

function openForm(h) {
  editing = h || null;
  const f = $('#dlg form');
  f.reset();
  if (h) for (const k of ['name', 'group', 'host', 'port', 'user', 'keyPath']) f.elements[k].value = h[k] || '';
  $('#del').hidden = !h;
  $('#dlg').returnValue = '';
  $('#dlg').showModal();
}

$('#dlg').onclose = async () => {
  const v = $('#dlg').returnValue;
  try {
    if (v === 'ok') await qt.saveHost({ ...editing, ...Object.fromEntries(new FormData($('#dlg form'))) });
    if (v === 'del') await qt.removeHost(editing.id);
    await refresh();
  } catch (e) { fail(e); }
};

$('#add').onclick = () => openForm();
$('#pick').onclick = async () => { const p = await qt.pickKey(); if (p) $('#dlg form').elements.keyPath.value = p; };
$('#search').oninput = drawHosts;
$('#vTerm').onclick = () => show('term');
$('#vSftp').onclick = () => show('sftp');
window.onresize = () => { if (view === 'term') show('term'); };
qt.onData((sid, d) => tabs.get(sid)?.term.write(d));
qt.onClosed((sid) => tabs.get(sid)?.term.writeln('\r\n[соединение закрыто]'));
refresh();

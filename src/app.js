const qt = window.qt;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
const tabs = new Map();
const paths = { local: '', remote: '' };
let hosts = [], active = null, view = 'vault', editing = null, split = false, cast = false, group = null;
const status = (t) => ($('#status').textContent = t);
const fail = (e) => status('Ошибка: ' + e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));

async function refresh() { hosts = await qt.hosts(); drawHosts(); }

const COLORS = ['#e8622c', '#3f7fd6', '#c2255c', '#d99a1c', '#2f9e74', '#7a5fd0'];
const color = (t) => COLORS[[...t].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

function card(title, sub, icon, onclick) {
  const c = el('div', 'card'), i = el('b', '', icon), info = el('div');
  i.style.background = color(title);
  info.append(el('span', '', title), el('small', '', sub));
  c.append(i, info);
  c.onclick = onclick;
  return c;
}
function action(c, text, fn) {
  const a = el('i', '', text);
  a.onclick = (e) => { e.stopPropagation(); fn(); };
  c.append(a);
  return c;
}

function drawHosts() {
  const q = $('#search').value.toLowerCase();
  const groups = {};
  hosts.forEach((h) => (groups[h.group || 'Без группы'] ||= []).push(h));
  if (!groups[group]) group = null;
  $('#groups').replaceChildren(...Object.entries(groups).map(([g, l]) => {
    const c = card(g, 'Хостов: ' + l.length, '▦', () => { group = group === g ? null : g; drawHosts(); });
    c.classList.toggle('on', group === g);
    return c;
  }));
  const shown = hosts.filter((h) => (!group || (h.group || 'Без группы') === group)
    && `${h.name} ${h.user}@${h.host}`.toLowerCase().includes(q));
  $('#hosts').replaceChildren(...shown.map((h) =>
    action(card(h.name, `ssh, ${h.user}@${h.host}`, h.name[0].toUpperCase(), () => connect(h)), '✎', () => openForm(h))));
  if (!shown.length) $('#hosts').append(el('p', 'hint', 'Пусто. Добавь первый хост.'));
}

async function drawSnips() {
  const list = await qt.snippets();
  $('#snips').replaceChildren(...list.map((s, i) => action(card(s.title, s.cmd, '{}', () => {
    if (!active) return status('Сначала подключись к серверу');
    send(active, s.cmd);
    show('term');
  }), '×', async () => { await qt.saveSnippets(list.filter((_, j) => j !== i)); drawSnips(); })));
}

async function drawKnown() {
  const known = await qt.known();
  $('#known').replaceChildren(...Object.entries(known).map(([id, fp]) =>
    action(card(id, fp, '◉'), '×', async () => { await qt.forget(id); drawKnown(); })));
}

function send(sid, data) {
  for (const id of split && cast ? tabs.keys() : [sid]) qt.input(id, data);
}

async function connect(h) {
  const sid = crypto.randomUUID();
  const node = el('div', 'term'), btn = el('button', 'tab', '● ' + h.name), x = el('i', '', '×');
  const screen = el('div', 'screen');
  node.append(el('div', 'title', h.name), screen);
  node.onmousedown = () => { if (split && active !== sid) select(sid); };
  btn.append(x);
  const term = new Terminal({ fontFamily: 'Cascadia Mono, Consolas, monospace', fontSize: 14,
    cursorBlink: true, theme: { background: '#141927', foreground: '#dbe7f5', cursor: '#bfe3ff' } });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  $('#terms').append(node);
  $('#tabs').append(btn);
  tabs.set(sid, { node, btn, term, fit });
  btn.onclick = () => select(sid);
  x.onclick = (e) => { e.stopPropagation(); closeTab(sid); };
  select(sid);
  term.open(screen);
  layout();
  term.onData((d) => send(sid, d));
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
  if (active === sid) { active = [...tabs.keys()].pop() || null; paths.remote = ''; }
  show(active ? view : 'vault');
}

function select(sid) {
  if (active !== sid) paths.remote = '';
  active = sid;
  show(view === 'sftp' ? 'sftp' : 'term');
}

function layout() {
  for (const [id, t] of tabs) {
    t.node.hidden = !split && id !== active;
    t.node.classList.toggle('focus', id === active);
    t.btn.classList.toggle('on', view !== 'vault' && id === active);
  }
  if (view !== 'term') return;
  for (const t of tabs.values()) if (!t.node.hidden && t.term.element) t.fit.fit();
  tabs.get(active)?.term.focus();
}

function show(v) {
  view = v;
  $('#vault').hidden = v !== 'vault';
  $('#terms').hidden = v !== 'term';
  $('#sftp').hidden = v !== 'sftp';
  $('#vHosts').classList.toggle('on', v === 'vault');
  $('#vSftp').classList.toggle('on', v === 'sftp');
  $('#terms').classList.toggle('split', split);
  $('#terms').classList.toggle('cast', split && cast);
  $('#split').classList.toggle('on', split);
  $('#cast').classList.toggle('on', split && cast);
  $('#split').hidden = tabs.size < 2;
  $('#cast').hidden = tabs.size < 2 || !split;
  if (tabs.size < 2) split = cast = false;
  layout();
  if (v === 'sftp') { list('local'); list('remote'); }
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
$('#vHosts').onclick = $('#plus').onclick = () => show('vault');
$('#vSftp').onclick = () => show('sftp');
$('#split').onclick = () => { split = !split; show('term'); };
$('#cast').onclick = () => { cast = !cast; show('term'); };
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.altKey && e.code === 'KeyB' && split) { e.preventDefault(); cast = !cast; show('term'); }
}, true);
document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b));
  for (const p of ['hosts', 'snips', 'known']) $(`#${p}Page`).hidden = p !== b.dataset.page;
  ({ hosts: refresh, snips: drawSnips, known: drawKnown })[b.dataset.page]();
}));
$('#snipForm').onsubmit = async (e) => {
  e.preventDefault();
  await qt.saveSnippets([...(await qt.snippets()), Object.fromEntries(new FormData(e.target))]);
  e.target.reset();
  drawSnips();
};
window.onresize = layout;

// Пиксельный логотип: буквы 5×5 рисуются квадратами
const FONT = { Q: '01110 10001 10101 10010 01101', U: '10001 10001 10001 10001 01110', I: '111 010 010 010 111',
  C: '01111 10000 10000 10000 01111', K: '10001 10010 11100 10010 10001', T: '11111 00100 00100 00100 00100',
  E: '11111 10000 11110 10000 11111', R: '11110 10001 11110 10010 10001', M: '10001 11011 10101 10001 10001' };
let x = 0, d = '';
for (const ch of 'QUICKTERM') {
  const rows = FONT[ch].split(' ');
  rows.forEach((r, y) => [...r].forEach((bit, i) => { if (bit === '1') d += `M${x + i} ${y}h1v1h-1z`; }));
  x += rows[0].length + 1;
}
$('#logo').innerHTML = `<svg viewBox="0 0 ${x} 6" height="18" shape-rendering="crispEdges"><path transform="translate(0 1)" fill="#3b5f86" d="${d}"/><path fill="#bfe3ff" d="${d}"/></svg>`;
show('vault');
qt.onData((sid, d) => tabs.get(sid)?.term.write(d));
qt.onClosed((sid) => tabs.get(sid)?.term.writeln('\r\n[соединение закрыто]'));
refresh();

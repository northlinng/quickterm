// Двухпанельный файловый менеджер. Левая панель: этот компьютер, правая: сервер
const panes = { local: { dir: '', title: 'Этот компьютер' }, remote: { dir: '', hostId: '', title: 'Сервер' } };
const fmt = (n) => n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : (n / 1048576).toFixed(1) + ' МБ';

for (const [side, p] of Object.entries(panes)) {
  const node = el('div', 'pane'), head = el('div', 'head'), tools = el('div', 'tools');
  p.path = el('input', 'path');
  p.list = el('ul');
  head.append(el('b', '', p.title), el('span', 'grow'));
  if (side === 'remote') {
    p.select = el('select');
    p.select.onchange = () => { p.hostId = p.select.value; p.dir = ''; listDir(side); };
    head.append(p.select);
  }
  tools.append(
    button('', () => listDir(side, p.parent), '', 'Выше', 'up'),
    p.path,
    button('', () => listDir(side), '', 'Обновить', 'refresh'),
    button('Папка', () => makeDir(side), '', '', 'folderPlus'),
    button('Переименовать', () => renameItem(side), '', '', 'pencil'),
    button('Удалить', () => removeItem(side), 'danger', '', 'trash'));
  head.append(button(side === 'local' ? 'Загрузить' : 'Скачать', () => copyItem(side), 'primary', '', side === 'local' ? 'upload' : 'download'));
  p.path.onkeydown = (e) => { if (e.key === 'Enter') listDir(side, p.path.value); };
  node.append(head, tools, p.list);
  node.ondragover = (e) => e.preventDefault();
  node.ondrop = (e) => {
    e.preventDefault();
    const from = e.dataTransfer.getData('text/plain');
    if (from in panes && from !== side) run(() => copyItem(from));
  };
  $('#sftp').append(node);
}

const hostOf = (side) => (side === 'remote' ? panes.remote.hostId : '');

async function listDir(side, dir = panes[side].dir) {
  const p = panes[side];
  p.selected = null;
  p.list.replaceChildren();
  if (side === 'remote' && !p.hostId) return p.list.append(el('li', 'hint', 'Выбери сервер в списке сверху'));
  const hostId = hostOf(side);
  await run(async () => {
    const r = await qt.list(hostId, dir);
    if (hostId !== hostOf(side)) return;
    p.dir = p.path.value = r.cwd;
    p.parent = r.parent;
    p.list.replaceChildren(...r.items.map((f) => {
      const li = el('li', f.dir ? 'dir' : '');
      li.append(el('span', '', (f.dir ? '▸ ' : '  ') + f.name), el('span', '', f.dir ? '' : fmt(f.size)));
      const pick = () => {
        p.selected = f;
        p.list.querySelectorAll('li').forEach((x) => x.classList.toggle('on', x === li));
      };
      li.onclick = pick;
      li.ondblclick = () => run(() => (f.dir ? listDir(side, p.dir + '/' + f.name) : copyItem(side)));
      li.draggable = true;
      li.ondragstart = (e) => { pick(); e.dataTransfer.setData('text/plain', side); };
      li.oncontextmenu = (e) => {
        pick();
        menu(e, [[side === 'local' ? 'Загрузить' : 'Скачать', () => copyItem(side)],
          ['Переименовать', () => renameItem(side)], ['Удалить', () => removeItem(side)]]);
      };
      return li;
    }));
  });
}

function selected(side) {
  const f = panes[side].selected;
  if (!f) status('Сначала выбери файл или папку');
  return f;
}
async function makeDir(side) {
  if (side === 'remote' && !panes.remote.hostId) return status('Сначала выбери сервер');
  const v = await ask('Новая папка', [{ name: 'name', label: 'Название', required: true }]);
  if (!v) return;
  await qt.mkdir(hostOf(side), panes[side].dir, v.name);
  await listDir(side);
}
async function renameItem(side) {
  const f = selected(side);
  if (!f) return;
  const v = await ask('Переименовать', [{ name: 'name', label: 'Новое имя', value: f.name, required: true }]);
  if (!v || v.name === f.name) return;
  await qt.rename(hostOf(side), panes[side].dir, f.name, v.name);
  await listDir(side);
}
async function removeItem(side) {
  const f = selected(side);
  if (!f) return;
  await qt.remove(hostOf(side), panes[side].dir, f.name, f.dir);
  await listDir(side);
}
async function copyItem(from) {
  const f = selected(from), { hostId, dir } = panes.remote;
  if (!f) return;
  if (!hostId) return status('Сначала выбери сервер');
  status(`Копирую ${f.name}…`);
  await qt.copy(hostId, from === 'local', panes.local.dir, dir, f.name);
  status('Готово: ' + f.name);
  await listDir(from === 'local' ? 'remote' : 'local');
}

function fillServers() {
  const p = panes.remote;
  p.select.replaceChildren(new Option('выбери сервер', ''), ...state.hosts.map((h) => new Option(h.name, h.id)));
  if (!state.hosts.some((h) => h.id === p.hostId)) p.hostId = '';
  p.select.value = p.hostId;
}
function openSftp(hostId) {
  const p = panes.remote;
  if (hostId && hostId !== p.hostId) { p.hostId = hostId; p.dir = ''; }
  showView('sftp');
}

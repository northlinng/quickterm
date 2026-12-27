// Двухпанельный файловый менеджер. Левая панель: этот компьютер, правая: сервер
const panes = {
  local: { dir: '', title: 'Этот компьютер', sub: 'локальные файлы', icon: 'laptop', items: [], sort: { key: 'name', dir: 1 } },
  remote: { dir: '', hostId: '', title: 'Сервер', sub: 'выбери сервер', icon: 'server', items: [], sort: { key: 'name', dir: 1 } },
};
let dragFrom = null;

const fmt = (n) => {
  if (n < 1024) return n + ' Б';
  const u = ['КБ', 'МБ', 'ГБ', 'ТБ'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return n.toFixed(n < 10 ? 1 : 0).replace('.', ',') + ' ' + u[i];
};
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms), hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
  const same = d.getFullYear() === new Date().getFullYear();
  return same ? `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hh}:${mm}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// Тип файла определяет значок и цвет плитки
const KINDS = [
  ['code', 'code', '#7cc4ff', 'js mjs cjs ts tsx jsx py rb go rs c h cpp hpp cs java kt php sh bash zsh fish lua sql html htm css scss vue svelte'],
  ['cfg', 'cog', '#8fd6a4', 'json yml yaml toml xml ini conf cfg env service rules lock'],
  ['text', 'fileText', '#a9b6cf', 'txt md rst log csv tsv rtf pdf doc docx odt'],
  ['img', 'image', '#ff9ed8', 'png jpg jpeg gif webp svg ico bmp avif heic'],
  ['arc', 'archive', '#f2cd72', 'zip tar gz tgz bz2 xz zst 7z rar deb rpm iso img'],
  ['audio', 'music', '#c3a6ff', 'mp3 wav flac ogg m4a opus'],
  ['video', 'film', '#ff9a76', 'mp4 mkv avi mov webm'],
];
const EXT = {};
for (const [, icon, color, list] of KINDS) for (const e of list.split(' ')) EXT[e] = { icon, color };
function kindOf(f) {
  if (f.dir) return { icon: 'folder', color: 'var(--accent)' };
  const m = f.name.toLowerCase().match(/\.([a-z0-9]+)$/);
  if (m && EXT[m[1]]) return EXT[m[1]];
  if (f.name.startsWith('.')) return { icon: 'cog', color: '#8fd6a4' };
  return { icon: 'file', color: 'var(--dim)' };
}

// Путь как цепочка кликабельных частей: «/», «home», «user» либо «C:\», «Users»
function crumbs(p) {
  const win = /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\');
  const parts = p.split(/[\\/]/).filter(Boolean);
  const out = [];
  if (win) {
    let acc = parts[0] + '\\';
    out.push({ name: parts[0], path: acc });
    for (const s of parts.slice(1)) { acc = acc.replace(/\\?$/, '\\') + s; out.push({ name: s, path: acc }); }
  } else {
    out.push({ name: '/', path: '/' });
    let acc = '';
    for (const s of parts) { acc += '/' + s; out.push({ name: s, path: acc }); }
  }
  return out;
}

const hostOf = (side) => (side === 'remote' ? panes.remote.hostId : '');
const joinPath = (p, name) => p.dir + (/[\\/]$/.test(p.dir) ? '' : (p.dir.includes('\\') && !p.dir.includes('/') ? '\\' : '/')) + name;

let nativeDrag = false;
// Принимаем перетаскивание с другой панели и файлы из проводника (последние только на панель сервера)
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const acceptsDrop = (e, side) => (dragFrom && dragFrom !== side) || (!dragFrom && side === 'remote' && hasFiles(e));
function dropOn(e, side, intoDir) {
  e.preventDefault();
  e.stopPropagation();
  document.querySelectorAll('.fm.drop, .fl li.dropdir').forEach((x) => x.classList.remove('drop', 'dropdir'));
  const from = dragFrom;
  dragFrom = null; nativeDrag = false;
  if (from && from !== side) return run(() => copyItem(from, intoDir));
  if (side === 'remote' && e.dataTransfer.files.length) return run(() => uploadPaths(qt.pathsOf(e.dataTransfer.files), intoDir || panes.remote.dir));
}
async function uploadPaths(paths, dir) {
  const { hostId } = panes.remote;
  if (!hostId) return status('Сначала выбери сервер');
  if (!paths.length) return;
  const label = paths.length === 1 ? paths[0].split(/[\\/]/).pop() : `${paths.length} шт.`;
  const t = toast({ kind: 'busy', title: `Загружаю «${label}»`, text: 'на сервер' });
  try {
    const n = await qt.upload(hostId, paths, dir);
    t.update({ kind: 'ok', title: n ? 'Загружено' : 'Ничего не загружено', text: label, timeout: 2500 });
  } catch (e) { t.update({ kind: 'err', title: 'Не получилось загрузить', text: cleanErr(e), timeout: 7000 }); return; }
  await listDir('remote');
}
// Файл с сервера тянут в проводник: пока он скачивается, показываем плашку
let dragToast = null;
qt.onDragState((name, st, msg) => {
  if (st === 'wait') dragToast = toast({ kind: 'busy', title: `Готовлю «${name}» для перетаскивания` });
  else if (st === 'ready') { dragToast?.update({ kind: 'ok', title: 'Файл готов', text: `Возьми «${name}» ещё раз и перетащи`, timeout: 3500 }); dragToast = null; }
  else { (dragToast || toast()).update({ kind: 'err', title: 'Не получилось подготовить файл', text: msg, timeout: 6000 }); dragToast = null; }
});
window.addEventListener('mousedown', () => { if (nativeDrag) { dragFrom = null; nativeDrag = false; } }, true);

for (const [side, p] of Object.entries(panes)) {
  const node = el('section', 'fm'), head = el('div', 'fm-head'), bar = el('div', 'fm-bar');
  const chip = el('b', 'fm-chip'), ttl = el('div', 'fm-ttl');
  chip.append(ic(p.icon));
  p.subEl = el('small', '', p.sub);
  ttl.append(el('b', '', p.title), p.subEl);
  head.append(chip, ttl, el('span', 'grow'));
  if (side === 'remote') {
    p.select = el('select', 'fm-sel');
    p.select.onchange = () => { p.hostId = p.select.value; p.dir = ''; syncRemoteHead(); listDir(side); };
    head.append(p.select);
  }
  head.append(button(side === 'local' ? 'Загрузить на сервер' : 'Скачать на компьютер', () => run(() => copyItem(side)), 'primary fm-xfer', '',
    side === 'local' ? 'arrowRight' : 'arrowLeft'));

  p.crumbs = el('div', 'fm-crumbs');
  p.input = el('input', 'fm-path');
  p.input.hidden = true;
  p.input.spellcheck = false;
  p.input.onkeydown = (e) => {
    if (e.key === 'Enter') { p.input.hidden = true; p.crumbs.hidden = false; run(() => listDir(side, p.input.value)); }
    if (e.key === 'Escape') { p.input.hidden = true; p.crumbs.hidden = false; }
  };
  p.input.onblur = () => { p.input.hidden = true; p.crumbs.hidden = false; };
  p.crumbs.ondblclick = p.crumbs.onclick = (e) => {
    if (e.target.closest('.cr')) return;
    p.crumbs.hidden = true; p.input.hidden = false; p.input.value = p.dir; p.input.focus(); p.input.select();
  };
  p.btnUp = button('', () => run(() => listDir(side, p.parent)), '', 'На уровень выше', 'up');
  p.btnRen = button('', () => run(() => renameItem(side)), '', 'Переименовать (F2)', 'pencil');
  p.btnDel = button('', () => run(() => removeItem(side)), 'danger', 'Удалить (Delete)', 'trash');
  bar.append(p.btnUp, p.crumbs, p.input,
    button('', () => run(() => listDir(side)), '', 'Обновить', 'refresh'),
    button('', () => run(() => makeDir(side)), '', 'Новая папка', 'folderPlus'), p.btnRen, p.btnDel);

  const cols = el('div', 'fm-cols');
  for (const [key, label] of [['name', 'Имя'], ['size', 'Размер'], ['mtime', 'Изменён']]) {
    const b = button(label, () => {
      p.sort = { key, dir: p.sort.key === key ? -p.sort.dir : 1 };
      draw(side);
    }, 'colb');
    b.dataset.key = key;
    cols.append(b);
  }
  p.cols = cols;
  p.list = el('ul', 'fl');
  p.list.tabIndex = 0;
  p.list.onkeydown = (e) => keyNav(side, e);
  p.foot = el('div', 'fm-foot');
  node.append(head, bar, cols, p.list, p.foot);
  node.dataset.drop = side === 'local' ? 'Отпусти, чтобы скачать сюда' : 'Отпусти, чтобы загрузить на сервер';
  node.ondragover = (e) => { if (acceptsDrop(e, side)) { e.preventDefault(); node.classList.add('drop'); } };
  node.ondragleave = (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop'); };
  node.ondrop = (e) => dropOn(e, side, null);
  p.node = node;
  $('#sftp').append(node);
  updateButtons(side);
}

function syncRemoteHead() {
  const p = panes.remote, h = state.hosts.find((x) => x.id === p.hostId);
  p.subEl.textContent = h ? `${h.user}@${h.host}` : 'выбери сервер';
  p.node.classList.toggle('idle', !h);
}
function updateButtons(side) {
  const p = panes[side];
  p.btnRen.disabled = p.btnDel.disabled = !p.selected;
  p.btnUp.disabled = !p.dir || p.parent === p.dir;
}
function setSelected(side, f) {
  const p = panes[side];
  p.selected = f;
  p.list.querySelectorAll('li').forEach((x) => x.classList.toggle('on', !!f && x.dataset.name === f.name));
  updateButtons(side);
}

function sortedItems(p) {
  const { key, dir } = p.sort;
  const cmp = key === 'name' ? (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) : (a, b) => (a[key] || 0) - (b[key] || 0);
  return [...p.items].sort((a, b) => (b.dir - a.dir) || cmp(a, b) * dir);
}

// Перерисовка панели из уже загруженного списка
function draw(side, fresh) {
  const p = panes[side];
  if (side === 'remote' && !p.hostId) { p.dir = ''; p.parent = ''; p.selected = null; }
  p.cols.querySelectorAll('.colb').forEach((b) => {
    const on = b.dataset.key === p.sort.key;
    b.classList.toggle('on', on);
    b.dataset.arrow = on ? (p.sort.dir > 0 ? '↑' : '↓') : '';
  });
  p.crumbs.replaceChildren();
  if (p.dir) {
    crumbs(p.dir).forEach((c, i, all) => {
      if (i) p.crumbs.append(ic('chevron'));
      const b = button(c.name, () => run(() => listDir(side, c.path)), 'cr' + (i === all.length - 1 ? ' last' : ''));
      p.crumbs.append(b);
    });
    p.crumbs.lastChild?.scrollIntoView?.({ inline: 'end', block: 'nearest' });
  }
  p.list.classList.toggle('fresh', !!fresh);
  if (side === 'remote' && !p.hostId) {
    const box = el('li', 'fm-empty');
    box.append(el('i', '', ''), el('b', '', 'Выбери сервер'), el('span', '', 'Файлы появятся здесь. Можно перетаскивать их между панелями.'));
    box.firstChild.append(ic('server'));
    const chips = el('div', 'fm-chips');
    chips.append(...state.hosts.slice(0, 6).map((h) => button(h.name, () => { p.hostId = h.id; p.select.value = h.id; syncRemoteHead(); run(() => listDir('remote', '')); }, 'chip')));
    box.append(chips);
    p.list.replaceChildren(box);
    p.foot.textContent = '';
    updateButtons(side);
    return;
  }
  const items = sortedItems(p);
  if (!items.length) {
    const box = el('li', 'fm-empty');
    box.append(el('i', '', ''), el('b', '', 'Папка пуста'), el('span', '', 'Перетащи сюда файлы с другой панели'));
    box.firstChild.append(ic('folder'));
    p.list.replaceChildren(box);
  } else {
    p.list.replaceChildren(...items.map((f, n) => {
      const li = el('li', f.dir ? 'dir' : ''), k = kindOf(f), tile = el('b', 'fi-ico');
      li.dataset.name = f.name;
      li.style.setProperty('--i', Math.min(n, 24));
      tile.style.setProperty('--k', k.color);
      tile.append(ic(k.icon));
      const name = el('div', 'fi-name');
      name.append(tile, el('span', '', f.name));
      name.title = f.name;
      li.append(name, el('div', 'fi-size', f.dir ? '' : fmt(f.size)), el('div', 'fi-date', fmtDate(f.mtime)));
      if (p.selected?.name === f.name) li.classList.add('on');
      li.onclick = () => { setSelected(side, f); p.list.focus({ preventScroll: true }); };
      li.ondblclick = () => run(() => (f.dir ? listDir(side, joinPath(p, f.name)) : openFile(side, f)));
      li.draggable = true;
      li.onmousedown = (e) => { if (side === 'remote' && e.button === 0 && !f.dir) qt.prefetch(p.hostId, p.dir, f.name, f.size); };
      li.ondragstart = (e) => {
        setSelected(side, f); dragFrom = side;
        if (side === 'remote') { e.preventDefault(); nativeDrag = true; qt.dragOut(p.hostId, p.dir, f.name); return; } // системное перетаскивание в проводник
        e.dataTransfer.setData('text/plain', side); e.dataTransfer.effectAllowed = 'copy';
      };
      li.ondragend = () => { dragFrom = null; document.querySelectorAll('.fm.drop, .fl li.dropdir').forEach((x) => x.classList.remove('drop', 'dropdir')); };
      if (f.dir) { // папку можно выбрать целью: бросил на неё, и файлы легли внутрь
        li.ondragover = (e) => { if (acceptsDrop(e, side)) { e.preventDefault(); e.stopPropagation(); li.classList.add('dropdir'); } };
        li.ondragleave = () => li.classList.remove('dropdir');
        li.ondrop = (e) => dropOn(e, side, joinPath(p, f.name));
      }
      li.oncontextmenu = (e) => {
        setSelected(side, f);
        menu(e, [...(f.dir ? [] : [['Редактировать', () => run(() => editItem(side, f))]]),
          [side === 'local' ? 'Загрузить на сервер' : 'Скачать на компьютер', () => run(() => copyItem(side))],
          ['Переименовать', () => run(() => renameItem(side))], ['Удалить', () => run(() => removeItem(side))]]);
      };
      return li;
    }));
  }
  const dirs = p.items.filter((f) => f.dir).length, files = p.items.length - dirs;
  const total = p.items.reduce((s, f) => s + (f.dir ? 0 : f.size), 0);
  p.foot.replaceChildren(el('span', '', `${dirs} ${dirs % 10 === 1 && dirs !== 11 ? 'папка' : (dirs % 10 >= 2 && dirs % 10 <= 4 && (dirs < 12 || dirs > 14)) ? 'папки' : 'папок'} · ${files} ${files % 10 === 1 && files !== 11 ? 'файл' : (files % 10 >= 2 && files % 10 <= 4 && (files < 12 || files > 14)) ? 'файла' : 'файлов'}`),
    el('span', '', fmt(total)));
  updateButtons(side);
}

async function listDir(side, dir = panes[side].dir) {
  const p = panes[side];
  p.selected = null;
  if (side === 'remote' && !p.hostId) { p.items = []; return draw(side); }
  const hostId = hostOf(side);
  p.list.classList.add('loading');
  try {
    const r = await qt.list(hostId, dir);
    if (hostId !== hostOf(side)) return;
    p.dir = r.cwd;
    p.parent = r.parent;
    p.items = r.items;
    draw(side, true);
  } finally { p.list.classList.remove('loading'); }
}

function keyNav(side, e) {
  const p = panes[side], items = sortedItems(p);
  const at = items.findIndex((f) => f.name === p.selected?.name);
  const go = (n) => {
    const f = items[Math.max(0, Math.min(items.length - 1, n))];
    if (!f) return;
    setSelected(side, f);
    p.list.querySelector(`li[data-name="${CSS.escape(f.name)}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const act = { ArrowDown: () => go(at + 1), ArrowUp: () => go(at < 0 ? 0 : at - 1), Home: () => go(0), End: () => go(items.length - 1),
    Enter: () => p.selected && run(() => (p.selected.dir ? listDir(side, joinPath(p, p.selected.name)) : openFile(side, p.selected))),
    F4: () => p.selected && !p.selected.dir && run(() => editItem(side, p.selected)),
    Backspace: () => run(() => listDir(side, p.parent)), F2: () => run(() => renameItem(side)), Delete: () => run(() => removeItem(side)) }[e.key];
  if (act) { e.preventDefault(); act(); }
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
// Двойной щелчок: понятный текст открываем в редакторе, всё остальное копируем на другую сторону
async function openFile(side, f) { return looksEditable(f) ? editItem(side, f) : copyItem(side); }
function editItem(side, f) {
  const p = panes[side];
  return editFile(hostOf(side), p.dir, f.name, side === 'remote' ? `${panes.remote.subEl.textContent}:${p.dir}` : p.dir);
}
async function copyItem(from, intoDir) {
  const f = selected(from), { hostId } = panes.remote, dir = from === 'local' ? (intoDir || panes.remote.dir) : panes.remote.dir;
  const localDir = from === 'remote' ? (intoDir || panes.local.dir) : panes.local.dir;
  if (!f) return;
  if (!hostId) return status('Сначала выбери сервер');
  const t = toast({ kind: 'busy', title: 'Копирую «' + f.name + '»', text: from === 'local' ? 'на сервер' : 'на этот компьютер' });
  try {
    await qt.copy(hostId, from === 'local', localDir, dir, f.name);
  } catch (e) {
    t.update({ kind: 'err', title: 'Не получилось скопировать', text: cleanErr(e), timeout: 7000 });
    return;
  }
  t.update({ kind: 'ok', title: 'Готово', text: f.name, timeout: 2500 });
  status('Готово: ' + f.name);
  await listDir(from === 'local' ? 'remote' : 'local');
}

function fillServers() {
  const p = panes.remote;
  p.select.replaceChildren(new Option('выбери сервер', ''), ...state.hosts.map((h) => new Option(h.name, h.id)));
  if (!state.hosts.some((h) => h.id === p.hostId)) p.hostId = '';
  p.select.value = p.hostId;
  syncRemoteHead();
  if (!p.hostId) draw('remote');
}
function openSftp(hostId) {
  const p = panes.remote;
  if (hostId && hostId !== p.hostId) { p.hostId = hostId; p.dir = ''; }
  showView('sftp');
}

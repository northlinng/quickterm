// Разделы, инспектор, палитра команд
const COLORS = [['', 'авто, по системе сервера'], ['#e8722c', 'оранжевый'], ['#c2457a', 'малиновый'], ['#d9a21c', 'жёлтый'], ['#2f9e74', 'зелёный'], ['#8a6ee0', 'фиолетовый']];
const groupOf = (h) => h.group || 'Без группы';

function showView(v) {
  state.view = v;
  for (const id of ['vault', 'terms', 'sftp']) $('#' + id).hidden = id !== (v === 'term' ? 'terms' : v);
  $('#nav').hidden = v !== 'vault';
  document.documentElement.classList.toggle('in-vault', v === 'vault');
  if (v !== 'vault') closeInspector();
  $('#vHosts').classList.toggle('on', v === 'vault');
  $('#vSftp').classList.toggle('on', v === 'sftp');
  layout();
  if (v === 'sftp') { fillServers(); run(() => listDir('local')); run(() => listDir('remote')); }
}

const TITLES = { hosts: 'Хосты', keys: 'Ключи', rules: 'Проброс портов', snips: 'Сниппеты', known: 'Известные хосты', settings: 'Настройки' };
async function showPage(page = state.page) {
  const changed = state.page !== page || !$('#page').dataset.shown;
  state.page = page;
  $('#pageTitle').textContent = TITLES[page];
  await run(reload);
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.page === page));
  $('#search').hidden = page !== 'hosts';
  $('#add').hidden = page === 'known' || page === 'settings';
  await run(PAGES[page]);
  $('#page').dataset.shown = '1';
  if (changed) enter($('#page'));
}
// Анимация появления только при смене раздела, а не при каждой перерисовке (поиск, правки)
function enter(box) {
  box.classList.remove('enter');
  void box.offsetWidth;
  box.classList.add('enter');
  clearTimeout(enter.t);
  enter.t = setTimeout(() => box.classList.remove('enter'), 900);
}

const OS_NAMES = { ubuntu: 'Ubuntu', debian: 'Debian', arch: 'Arch Linux', fedora: 'Fedora', centos: 'CentOS', alpine: 'Alpine', rhel: 'RHEL', rocky: 'Rocky Linux',
  almalinux: 'AlmaLinux', opensuse: 'openSUSE', 'opensuse-leap': 'openSUSE', 'opensuse-tumbleweed': 'openSUSE', sles: 'SLES', kali: 'Kali', raspbian: 'Raspbian', linuxmint: 'Linux Mint',
  macos: 'macOS', darwin: 'macOS', freebsd: 'FreeBSD', openbsd: 'OpenBSD', windows: 'Windows', linux: 'Linux', nixos: 'NixOS', gentoo: 'Gentoo', amzn: 'Amazon Linux', openwrt: 'OpenWrt' };

// Фирменные цвета систем. Свой цвет хоста важнее; «снежный» из старых версий считаем «авто»
const OS_COLORS = { ubuntu: '#e95420', debian: '#d70a53', arch: '#1793d1', fedora: '#51a2da', centos: '#a14f8c', alpine: '#3d8fc6', rhel: '#ee0000', rocky: '#10b981',
  almalinux: '#4aa3df', opensuse: '#73ba25', 'opensuse-leap': '#73ba25', 'opensuse-tumbleweed': '#73ba25', sles: '#73ba25', kali: '#557c94', raspbian: '#c51a4a',
  linuxmint: '#87cf3e', macos: '#c8cdd3', darwin: '#c8cdd3', freebsd: '#ab2b28', openbsd: '#f2ca30', windows: '#0a8fe8', linux: '#fcc624', nixos: '#7ebae4',
  gentoo: '#9c8fd6', amzn: '#ff9900', openwrt: '#00b5e2' };
const hostColor = (h) => (h.color && h.color !== '#9ebefc' ? h.color : OS_COLORS[h.os] || '#9ebefc');

// opts.foot: нижняя строка карточки (подпись, на наведении заменяется кнопками). Без неё кнопки стоят справа в строке
// opts.panel: панель из кнопок, которая появляется внизу карточки при наведении. Без неё кнопки стоят справа в строке
function card(title, sub, color, icon, actions = [], opts = {}) {
  const c = el('div', 'card'), i = el('b', 'icon', ICONS[icon] || opts.osIcon ? '' : icon), info = el('div', 'info'), acts = el('div', 'acts');
  if (opts.osIcon) { i.append(opts.osIcon); i.classList.add('os'); } else if (ICONS[icon]) i.append(ic(icon));
  i.style.setProperty('--c', color || '#9ebefc');
  c.style.setProperty('--c', color || '#9ebefc');
  info.append(el('span', '', title), el('small', '', sub));
  if (opts.panel) {
    c.classList.add('panel');
    acts.append(...actions.map(([t, fn, cls, icon]) => button(t, fn, cls, '', icon)));
    c.append(i, info, acts);
  } else {
    acts.append(...actions.map(([t, fn, cls, icon]) => (icon ? button('', fn, cls, t, icon) : button(t, fn, cls))));
    c.append(i, info, acts);
  }
  return c;
}
const section = (title, cards, empty) => {
  const grid = el('div', 'grid');
  cards.forEach((c, n) => c.style.setProperty('--i', Math.min(n, 14)));
  grid.append(...cards);
  if (!cards.length) grid.append(el('p', 'hint', empty));
  return title ? [el('h2', '', title), grid] : [grid];
};

const PAGES = {
  settings: renderSettings,
  hosts() {
    const q = $('#search').value.toLowerCase();
    const groups = {};
    state.hosts.forEach((h) => (groups[groupOf(h)] ||= []).push(h));
    if (!groups[state.group]) state.group = null;
    const groupCards = Object.entries(groups).map(([g, list]) => {
      const c = card(g, 'Хостов: ' + list.length, '#9ebefc', 'grid');
      c.classList.toggle('on', state.group === g);
      c.onclick = () => { state.group = state.group === g ? null : g; PAGES.hosts(); state.group ? inspectGroup(g) : closeInspector(); };
      return c;
    });
    const hostCards = state.hosts
      .filter((h) => (!state.group || groupOf(h) === state.group)
        && `${h.name} ${h.user}@${h.host} ${h.tags || ''}`.toLowerCase().includes(q))
      .map((h) => {
        const oi = h.os && osIcon(h.os);
        const c = card(h.name, `${h.user}@${h.host}${h.port && +h.port !== 22 ? ':' + h.port : ''}`, hostColor(h), h.name[0].toUpperCase(),
          [['SFTP', () => openSftp(h.id), '', 'folder'], ['Редактировать', () => inspectHost(h), '', 'pencil']], { panel: true, osIcon: oi || null });
        c.onclick = () => run(() => openSession(h));
        c.oncontextmenu = (e) => menu(e, [['Подключиться', () => openSession(h)], ['SFTP', () => openSftp(h.id)],
          ['Настройки', () => inspectHost(h)], ['Дублировать', () => duplicate(h)], ['Удалить', () => removeHost(h)]]);
        return c;
      });
    $('#page').replaceChildren(...section('Группы', groupCards, 'Группы появятся, как только добавишь хосты.'),
      ...section('Хосты', hostCards, 'Здесь пока пусто. Нажми «Добавить», и начнём ✨'));
  },
  keys() {
    const cards = state.keys.map((k) => card(k.name, k.type, '#8a6ee0', 'key', [
      ['Копировать .pub', async () => { await qt.clipWrite(k.pub); status('Публичный ключ скопирован'); }, '', 'copy'],
      ['Удалить', async () => {
        const used = state.hosts.filter((h) => h.keyId === k.id).length;
        if (await ask(`Удалить ключ «${k.name}»? Хостов с ним: ${used}`, [])) { await qt.removeKey(k.id); await showPage(); }
      }, 'danger', 'trash'],
    ]));
    $('#page').replaceChildren(...section('', cards, 'Нажми «Добавить»: создай новый ed25519 или импортируй свой ключ.'),
      el('p', 'hint', 'Чтобы вход по ключу заработал, добавь .pub на сервер в ~/.ssh/authorized_keys.'));
  },
  rules() {
    const cards = state.rules.map((r) => {
      const host = state.hosts.find((h) => h.id === r.hostId)?.name || 'хост удалён';
      const arrow = r.type === 'local' ? `ПК :${r.srcPort} → ${r.dstHost}:${r.dstPort}` : `сервер :${r.srcPort} → ${r.dstHost}:${r.dstPort}`;
      const c = card(r.name, `${r.type === 'local' ? 'Local' : 'Remote'} · ${host} · ${arrow}`, r.active ? '#2f9e74' : '#5b6478', 'tunnel', [
        [r.active ? 'Стоп' : 'Старт', async () => {
          status(r.active ? 'Останавливаю…' : 'Запускаю туннель…');
          await (r.active ? qt.stopTunnel(r.id) : qt.startTunnel(r.id));
          status('Готово'); await showPage();
        }, r.active ? '' : 'primary', r.active ? 'stop' : 'play'],
        ['Изменить', () => editRule(r), '', 'pencil'],
        ['Удалить', async () => { if (await ask(`Удалить правило «${r.name}»?`, [])) { await qt.removeRule(r.id); await showPage(); } }, 'danger', 'trash'],
      ]);
      c.classList.toggle('live', r.active);
      return c;
    });
    $('#page').replaceChildren(...section('', cards, 'Туннелей пока нет. Они пригодятся, чтобы достучаться до базы или веб-панели на сервере.'));
  },
  snips() {
    const cards = state.snippets.map((s, i) => card(s.title, s.cmd, '#d9a21c', 'code', [
      ['Вставить', () => runSnippet(s.cmd, false), '', 'copy'], ['Выполнить', () => runSnippet(s.cmd, true), 'primary', 'play'],
      ['Изменить', () => editSnippet(i), '', 'pencil'],
      ['Удалить', async () => { await qt.saveSnippets(state.snippets.filter((_, j) => j !== i)); await showPage(); }, 'danger', 'trash'],
    ]));
    $('#page').replaceChildren(...section('', cards, 'Сохрани команды, которые набираешь чаще всего.'));
  },
  async known() {
    const cards = Object.entries(await qt.known()).map(([id, fp]) => card(id, fp, '#2f9e74', 'shield',
      [['Забыть', async () => { await qt.forget(id); await showPage(); }, 'danger', 'trash']]));
    $('#page').replaceChildren(...section('', cards, 'Появятся после первого подключения.'));
  },
};

async function editSnippet(i) {
  const s = state.snippets[i] || {};
  const v = await ask('Сниппет', [{ name: 'title', label: 'Название', value: s.title, required: true },
    { name: 'cmd', label: 'Команда', value: s.cmd, required: true }]);
  if (!v) return;
  const list = [...state.snippets];
  list[i ?? list.length] = v;
  await qt.saveSnippets(list);
  await showPage();
}
async function editRule(r = {}) {
  if (!state.hosts.length) return status('Сначала добавь хост');
  const v = await ask('Туннель', [
    { name: 'name', label: 'Название', value: r.name, required: true },
    { name: 'hostId', label: 'Через хост', value: r.hostId || state.hosts[0].id, options: state.hosts.map((h) => [h.id, h.name]) },
    { name: 'type', label: 'Тип', value: r.type || 'local', options: [['local', 'Local: порт на ПК → сервер'], ['remote', 'Remote: порт на сервере → ПК']] },
    { name: 'srcPort', label: 'Слушать порт', type: 'number', value: r.srcPort, required: true },
    { name: 'dstHost', label: 'Куда (адрес)', value: r.dstHost || '127.0.0.1', required: true },
    { name: 'dstPort', label: 'Куда (порт)', type: 'number', value: r.dstPort, required: true },
  ]);
  if (!v) return;
  await qt.saveRule({ id: r.id, ...v });
  await showPage();
}
async function addKey() {
  const v = await ask('Новый ключ', [
    { name: 'how', label: 'Действие', value: 'gen', options: [['gen', 'Создать ed25519'], ['import', 'Импортировать файл']] },
    { name: 'name', label: 'Название (для нового)', value: 'quickterm' },
    { name: 'passphrase', label: 'Пароль ключа (для импорта, если есть)', type: 'password' }]);
  if (!v) return;
  await (v.how === 'gen' ? qt.generateKey(v.name || 'quickterm') : qt.importKey(v.passphrase));
  await showPage();
}

// --- Инспектор ---
function closeInspector() { $('#inspector').classList.remove('open'); }
function inspector(title, ...nodes) {
  const i = $('#inspector'), head = el('div', 'row');
  head.append(el('h3', '', title), el('span', 'grow'), button('', closeInspector, 'ghost', 'Закрыть', 'x'));
  i.replaceChildren(head, ...nodes);
  i.classList.add('open');
}
function inspectHost(h = {}) {
  const form = el('form');
  form.append(...[
    { name: 'name', label: 'Название', value: h.name, required: true },
    { name: 'host', label: 'IP или домен', value: h.host, required: true },
    { name: 'port', label: 'Порт', type: 'number', value: h.port || 22 },
    { name: 'user', label: 'Логин', value: h.user || 'root', required: true },
    { name: 'password', label: 'Пароль', type: 'password', hint: h.hasSecret ? 'сохранён, впиши чтобы сменить' : '' },
    { name: 'keyId', label: 'Ключ из связки', value: h.keyId, options: [['', 'без ключа (пароль)'], ...state.keys.map((k) => [k.id, k.name])] },
    { name: 'startSnippet', label: 'Стартовый сниппет', value: h.startSnippet, options: [['', 'нет'], ...state.snippets.map((s) => [s.title, s.title])] },
    { name: 'color', label: 'Цвет карточки', value: h.color === '#9ebefc' ? '' : h.color || '', options: COLORS },
    { name: 'group', label: 'Группа', value: h.group },
    { name: 'tags', label: 'Теги через запятую', value: h.tags },
  ].map(field));
  const saveBtn = el('button', 'primary big', 'Сохранить');
  saveBtn.type = 'submit';
  saveBtn.prepend(ic('save'));
  const acts = el('div', 'iacts');
  acts.append(saveBtn);
  if (h.id) {
    const two = el('div', 'two');
    two.append(button('Подключиться', () => openSession(h), 'soft', '', 'terminal'), button('Удалить', () => removeHost(h), 'danger', '', 'trash'));
    acts.append(two);
  }
  form.append(acts);
  form.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      await qt.saveHost({ ...h, ...values(form) });
      closeInspector();
      await showPage('hosts');
      status('Сохранено');
    });
  };
  inspector(h.id ? h.name : 'Новый хост', form);
}
function inspectGroup(g) {
  const list = state.hosts.filter((h) => groupOf(h) === g);
  inspector(g, el('p', 'hint', 'Хостов: ' + list.length),
    button('Переименовать группу', async () => {
      const v = await ask('Переименовать группу', [{ name: 'name', label: 'Название', value: g, required: true }]);
      if (!v) return;
      for (const h of list) await qt.saveHost({ ...h, group: v.name });
      state.group = v.name;
      closeInspector();
      await showPage();
    }, '', '', 'pencil'),
    button('Подключиться ко всем', async () => { split = true; await Promise.all(list.map(openSession)); }, 'primary', '', 'terminal'));
}
async function duplicate(h) {
  const { id, hasSecret, ...copy } = h;
  await qt.saveHost({ ...copy, name: h.name + ' (копия)' });
  await showPage();
  if (hasSecret) status('Копия создана. Пароль впиши заново');
}
async function removeHost(h) {
  if (!(await ask(`Удалить хост «${h.name}»?`, []))) return;
  await qt.removeHost(h.id);
  closeInspector();
  await showPage();
}

// --- Палитра команд ---
let found = [], cursor = 0;
function commands() {
  return [
    ...[...tabs].map(([id, t]) => ['Вкладка', t.host.name, () => selectSession(id)]),
    ...state.hosts.map((h) => ['SSH', `${h.name} ${h.user}@${h.host}`, () => openSession(h)]),
    ...state.hosts.map((h) => ['SFTP', h.name, () => openSftp(h.id)]),
    ...state.snippets.map((s) => ['Сниппет', `${s.title}: ${s.cmd}`, () => runSnippet(s.cmd, false)]),
    ...[...document.querySelectorAll('#nav button')].map((b) => ['Раздел', b.textContent, () => { showView('vault'); return showPage(b.dataset.page); }]),
  ];
}
function drawPalette() {
  const q = $('#palInput').value.toLowerCase();
  found = commands().filter(([k, t]) => `${k} ${t}`.toLowerCase().includes(q)).slice(0, 12);
  cursor = Math.max(0, Math.min(cursor, found.length - 1));
  $('#palList').replaceChildren(...found.map(([kind, text], i) => {
    const b = button('', () => choose(i), i === cursor ? 'on' : '');
    b.append(el('small', '', kind), el('span', '', text));
    return b;
  }));
}
function choose(i) {
  const item = found[i];
  $('#pal').close();
  if (item) run(item[2]);
}
function openPalette() {
  if (document.querySelector('dialog[open]')) return;
  $('#palInput').value = '';
  cursor = 0;
  drawPalette();
  $('#pal').showModal();
}
$('#palInput').oninput = () => { cursor = 0; drawPalette(); };
$('#palInput').onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cursor += e.key === 'ArrowDown' ? 1 : -1; drawPalette(); }
  if (e.key === 'Enter') { e.preventDefault(); choose(cursor); }
};

// --- Кнопки ---
$('#vHosts').onclick = () => { showView('vault'); showPage('hosts'); };
$('#plus').onclick = (e) => run(async () => {
  const list = await qt.localShells();
  menu(e, [...list.map(([p, n]) => ['Локальный терминал: ' + n, () => openLocal(p, n)]), ['SSH-подключение…', openPalette]]);
});
$('#palBtn').onclick = openPalette;
$('#vSftp').onclick = () => openSftp();
$('#split').onclick = () => { split = !split; if (!split) cast = false; showView('term'); };
$('#cast').onclick = toggleCast;
$('#drawerClose').onclick = () => { $('#drawer').classList.remove('open'); layout(); };
$('#search').oninput = () => PAGES.hosts();
$('#add').onclick = () => run(() => ({ hosts: () => inspectHost(), keys: addKey, rules: () => editRule(), snips: () => editSnippet() })[state.page]());
document.querySelectorAll('#nav button[data-page]').forEach((b) => (b.onclick = () => { closeInspector(); showPage(b.dataset.page); }));
// Свёрнутая панель показывает только иконки, подписи уходят в подсказки
document.querySelectorAll('#nav button').forEach((b) => (b.dataset.label = b.textContent.trim()));
const syncNavToggle = () => {
  const min = !!prefs.navCollapsed, b = $('#navToggle');
  b.title = min ? 'Развернуть панель (Ctrl+B)' : 'Свернуть панель (Ctrl+B)';
  document.querySelectorAll('#nav button[data-page]').forEach((x) => (x.title = min ? x.dataset.label : ''));
};
const toggleNav = () => { setPref('navCollapsed', !prefs.navCollapsed); syncNavToggle(); };
$('#navToggle').onclick = toggleNav;
window.addEventListener('keydown', (e) => {
  if (MOD(e) && !e.altKey && !e.shiftKey && e.code === 'KeyB' && state.view === 'vault') { e.preventDefault(); toggleNav(); }
  if (MOD(e) && !e.altKey && !e.shiftKey && e.code === prefs.paletteKey) { e.preventDefault(); openPalette(); }
  if (MOD(e) && e.altKey && e.code === 'KeyB') { e.preventDefault(); toggleCast(); }
  if (MOD(e) && e.shiftKey && !e.altKey && e.code === 'KeyA' && active) { e.preventDefault(); toggleAutoQT(active); }
  if (e.key === 'Escape') { $('#menu').hidden = true; closeInspector(); }
}, true);
new ResizeObserver(() => layout()).observe($('#panes'));

qt.onData((sid, d) => tabs.get(sid)?.term.write(d));
qt.onClosed((sid) => {
  const t = tabs.get(sid);
  if (!t) return;
  t.online = false;
  t.term.writeln('\r\n[соединение закрыто]');
  layout();
});
qt.onHosts(() => run(async () => { await reload(); if (state.view === 'vault' && state.page === 'hosts') PAGES.hosts(); }));
qt.onTunnel(() => run(async () => { await reload(); if (state.view === 'vault' && state.page === 'rules') PAGES.rules(); }));
matchMedia('(prefers-color-scheme: dark)').onchange = () => prefs.theme === 'system' && applyPrefs();
applyPrefs();
syncNavToggle();
showView('vault');
showPage('hosts');
// Тихая проверка обновлений после запуска
// Установленная сборка обновляется в фоне сама; для остальных (Portable, deb, из исходников) только плашка с новой версией
qt.autoUpdate(!!prefs.autoCheck).then((bg) => { if (!bg) setTimeout(() => { if (prefs.autoCheck) checkUpdates(true); }, 4000); }).catch(() => {});
// В декабре и начале января один раз предлагаем новогодний скин
setTimeout(() => {
  const y = String(new Date().getFullYear());
  if (!isNewYearSeason() || prefs.skin === 'newyear' || prefs.seasonAsked === y) return;
  setPref('seasonAsked', y);
  toast({ kind: 'info', title: 'Скоро Новый год', text: 'Включить новогодний скин: гирлянда, снег и шапка на логотипе?', timeout: 0,
    actions: [['Включить', (b) => { prefs.scheme = SKINS.newyear.scheme; setPref('skin', 'newyear'); b.close(); }, 'primary'], ['Не надо', (b) => b.close()]] });
}, 6500);

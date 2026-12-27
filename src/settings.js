// Настройки: хранятся в localStorage окна, применяются сразу
// Версия берётся из package.json через main, чтобы не забывать обновлять её руками
let VERSION = '';
qt.version().then((v) => (VERSION = v)).catch(() => {});
const REPO_URL = 'https://github.com/northlinng/quickterm';
const mk = (bg, fg, cur, sel, c) => ({ theme: { background: bg, foreground: fg, cursor: cur, selectionBackground: sel,
  black: c[0], red: c[1], green: c[2], yellow: c[3], blue: c[4], magenta: c[5], cyan: c[6], white: c[7],
  brightBlack: c[8], brightRed: c[9], brightGreen: c[10], brightYellow: c[11], brightBlue: c[12], brightMagenta: c[13], brightCyan: c[14], brightWhite: c[15] } });
const SCHEMES = {
  'Northling Midnight': mk('#10141f', '#dde6f7', '#9ebefc', '#2d3f66', ['#1a2132', '#ff7b8a', '#8fd6a4', '#f0cf85', '#7cc4ff', '#c3a6ff', '#9ae3e6', '#dbe7f5', '#3b4660', '#ff9aa6', '#a9e8bc', '#f6dc9e', '#a5d8ff', '#d6c2ff', '#b8f0f2', '#ffffff']),
  Dracula: mk('#282a36', '#f8f8f2', '#f8f8f2', '#44475a', ['#21222c', '#ff5555', '#50fa7b', '#f1fa8c', '#bd93f9', '#ff79c6', '#8be9fd', '#f8f8f2', '#6272a4', '#ff6e6e', '#69ff94', '#ffffa5', '#d6acff', '#ff92df', '#a4ffff', '#ffffff']),
  'Catppuccin Mocha': mk('#1e1e2e', '#cdd6f4', '#f5e0dc', '#45475a', ['#45475a', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5', '#bac2de', '#585b70', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5', '#a6adc8']),
  Nord: mk('#2e3440', '#d8dee9', '#d8dee9', '#434c5e', ['#3b4252', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#88c0d0', '#e5e9f0', '#4c566a', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#8fbcbb', '#eceff4']),
  'Gruvbox Dark': mk('#282828', '#ebdbb2', '#ebdbb2', '#504945', ['#282828', '#cc241d', '#98971a', '#d79921', '#458588', '#b16286', '#689d6a', '#a89984', '#928374', '#fb4934', '#b8bb26', '#fabd2f', '#83a598', '#d3869b', '#8ec07c', '#ebdbb2']),
  'Tokyo Night': mk('#1a1b26', '#c0caf5', '#c0caf5', '#33467c', ['#15161e', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#a9b1d6', '#414868', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#c0caf5']),
  'One Light': mk('#fafafa', '#383a42', '#526fff', '#d7dae0', ['#383a42', '#e45649', '#50a14f', '#c18401', '#0184bc', '#a626a4', '#0997b3', '#fafafa', '#4f525e', '#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2', '#ffffff']),
};
// Схемы терминала под скины
Object.assign(SCHEMES, {
  'Закат': mk('#1a0f14', '#ffeee6', '#ffab76', '#4a2733', ['#2c1822', '#ff6b6b', '#b5e48c', '#ffd166', '#8ab4ff', '#f28cb1', '#7fdbca', '#f3dcd2', '#5a3a46', '#ff8e8e', '#c9f0a4', '#ffe08f', '#a9c8ff', '#ffa8c8', '#9ff0e0', '#fff3ee']),
  'Мята': mk('#0c1715', '#dff5ee', '#5eead4', '#1f4a43', ['#152825', '#ff7a85', '#7ee0a6', '#f2d27a', '#6ab8ff', '#c2a2ff', '#5eead4', '#cde9e2', '#2b4a45', '#ff9aa3', '#9ff0bf', '#f8e29b', '#90cdff', '#d6c0ff', '#8ff5e4', '#f2fffb']),
  'Неон': mk('#0d0a1a', '#e8e0ff', '#ff2bd6', '#3a1f66', ['#1c1336', '#ff4d6d', '#5cff9d', '#ffe66d', '#4d9bff', '#ff4fd8', '#37e8ff', '#e8e0ff', '#3b2d66', '#ff7a93', '#8affb8', '#fff08f', '#7db4ff', '#ff7fe6', '#7af0ff', '#ffffff']),
  'Лаванда': mk('#15121f', '#e6defa', '#b79cff', '#3c3166', ['#221b38', '#ff8ba0', '#9be2b0', '#f2d9a0', '#8db3ff', '#c9a5ff', '#8ee6e6', '#d9d0f0', '#3f3560', '#ffa5b6', '#b4f0c4', '#f8e6bd', '#a9c6ff', '#dcc0ff', '#aef0f0', '#f5f1ff']),
  'Сакура': mk('#fff7f9', '#4a3340', '#d6456f', '#f6d3de', ['#4a3340', '#d6456f', '#3f9e6b', '#b9852a', '#3a7bd5', '#a94fc7', '#2a9aa3', '#fff7f9', '#8a6c79', '#e8648a', '#52b883', '#d1a043', '#5a95e6', '#c070da', '#3fb3bd', '#ffffff']),
  'Новый год': mk('#0b1a22', '#eaf6ff', '#ff8a80', '#24475a', ['#13303d', '#ff6b6b', '#6ee7a0', '#ffd27a', '#7cc4ff', '#ff9ed8', '#8ee8f0', '#dcecf5', '#2f5568', '#ff8a8a', '#92f2bb', '#ffe29f', '#a2d6ff', '#ffb8e4', '#b0f2f7', '#ffffff']),
  'Хэллоуин': mk('#140b1a', '#f1e3d3', '#ff8a1f', '#4a2a5c', ['#26152f', '#ff5c5c', '#9ee06a', '#ffb347', '#9b8cff', '#d98cff', '#6fd9c8', '#e8d9c8', '#4a3358', '#ff7d7d', '#b5ee89', '#ffc978', '#b6aaff', '#e6adff', '#93e8da', '#fff4e6']),
});
const FONTS = {
  'JetBrains Mono': '"JetBrains Mono"', 'Fira Code': '"Fira Code"', 'Cascadia Code': '"Cascadia Code"', Hack: 'Hack', 'Geist Mono': '"Geist Mono"',
  'Системный моноширинный': 'ui-monospace, "Cascadia Mono", Consolas, Menlo',
};
const DEFAULTS = { theme: 'dark', radius: 20, blur: 14, panelAlpha: 72, skin: 'north', seasonAsked: '', scheme: 'Northling Midnight', font: 'JetBrains Mono',
  fontSize: 14, lineHeight: 1.2, cursor: 'block', blink: true, copyOnSelect: true, rightPaste: false, animations: true, autoCheck: true, navCollapsed: false, paletteKey: 'KeyK', syncServer: '', aqKnow: false, lang: 'auto', metrics: false, errMarks: true };
const prefs = { ...DEFAULTS };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('qt-prefs') || '{}')); } catch {}
if (!SCHEMES[prefs.scheme]) prefs.scheme = DEFAULTS.scheme;
if (!SKINS[prefs.skin]) prefs.skin = DEFAULTS.skin;
if (!FONTS[prefs.font]) prefs.font = DEFAULTS.font;

// Nerd Font с символами идёт запасным шрифтом: иконки и стрелки powerline в zsh (powerlevel10k, starship) рисуются без «квадратиков»
const NERD = '"Symbols Nerd Font Mono"';
const fontStack = () => `${FONTS[prefs.font]}, ${NERD}, monospace`;
function termOptions() {
  return { fontFamily: fontStack(), fontSize: +prefs.fontSize, lineHeight: +prefs.lineHeight, cursorStyle: prefs.cursor,
    cursorBlink: !!prefs.blink, theme: SCHEMES[prefs.scheme].theme,
    allowProposedApi: true, scrollback: 10000, drawBoldTextInBrightColors: false, macOptionIsMeta: true };
}
let previewTerm = null;
function applyPrefs() {
  const root = document.documentElement;
  const skin = SKINS[prefs.skin];
  const dark = skin.mode ? skin.mode === 'dark' : prefs.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : prefs.theme === 'dark';
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.skin = prefs.skin;
  for (const k of SKIN_VARS) skin.vars ? root.style.setProperty('--' + k, skin.vars[k]) : root.style.removeProperty('--' + k);
  if (prefs.skin === 'newyear' && prefs.animations) SNOW.start(); else SNOW.stop();
  root.dataset.anim = prefs.animations ? 'on' : 'off';
  root.classList.toggle('nav-min', !!prefs.navCollapsed);
  root.style.setProperty('--r', prefs.radius + 'px');
  root.style.setProperty('--blur', prefs.blur + 'px');
  root.style.setProperty('--glassp', prefs.panelAlpha + '%');
  root.style.setProperty('--glassp2', Math.min(100, +prefs.panelAlpha + 22) + '%');
  root.style.setProperty('--term-bg', SCHEMES[prefs.scheme].theme.background);
  $('#palKey').textContent = 'Ctrl ' + prefs.paletteKey.slice(3);
  const live = [...tabs.values()].map((t) => t.term).concat(previewTerm || []);
  const apply = () => { for (const t of live) Object.assign(t.options, termOptions()); layout(); };
  apply();
  // Шрифт мог ещё не загрузиться: после загрузки заставляем xterm замерить символы заново
  document.fonts.load(`${prefs.fontSize}px ${FONTS[prefs.font].split(',')[0]}`).then(() => {
    for (const t of live) { t.options.fontFamily = 'monospace'; t.options.fontFamily = fontStack(); }
    layout();
  }).catch(() => {});
}
function setPref(key, value) {
  prefs[key] = value;
  try { localStorage.setItem('qt-prefs', JSON.stringify(prefs)); } catch {}
  applyPrefs();
  if (key === 'autoCheck') qt.autoUpdate(!!value).catch(() => {});
  if (key === 'lang') setTimeout(() => location.reload(), 120); // язык применяется при загрузке окна
}

// --- Построение страницы ---
function srow(label, control, hint) {
  const r = el('label', 'srow'), l = el('div');
  l.append(el('span', '', label));
  if (hint) l.append(el('small', '', hint));
  r.append(l, control);
  return r;
}
function sel(key, options) {
  const s = el('select');
  s.append(...options.map((o) => (Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o))));
  s.value = prefs[key];
  s.onchange = () => setPref(key, s.value);
  return s;
}
function rng(key, min, max, step, fmt) {
  const w = el('div', 'rng'), i = el('input'), v = el('b', '', fmt(prefs[key]));
  Object.assign(i, { type: 'range', min, max, step, value: prefs[key] });
  i.oninput = () => { v.textContent = fmt(i.value); setPref(key, +i.value); };
  w.append(i, v);
  return w;
}
function chk(key) {
  const i = el('input');
  i.type = 'checkbox';
  i.checked = !!prefs[key];
  i.onchange = () => setPref(key, i.checked);
  return i;
}

// Выбор скина: карточки с образцом палитры. Заодно подбирается цветовая схема терминала
function skinPicker() {
  const grid = el('div', 'skins');
  const card = ([key, s]) => {
    const c = el('button', 'skin' + (key === prefs.skin ? ' on' : ''));
    c.type = 'button';
    const sw = el('span', 'sw');
    sw.style.background = `linear-gradient(135deg,${s.sw[0]} 0 55%,${s.sw[2]} 55% 100%)`;
    sw.append(el('i'), el('i'), el('i'));
    sw.style.setProperty('--a', s.sw[1]);
    c.append(sw, el('b', '', s.name), el('small', '', s.note));
    if (s.season) c.append(el('em', '', 'сезонный'));
    c.onclick = () => { prefs.scheme = s.scheme; setPref('skin', key); renderSettings(); };
    return c;
  };
  const entries = Object.entries(SKINS);
  grid.append(...entries.filter(([, s]) => !s.season).map(card));
  const sea = el('div', 'skins seasonal');
  sea.append(...entries.filter(([, s]) => s.season).map(card));
  const w = el('div', 'skinbox');
  w.append(grid, el('h4', '', 'Сезонные'), sea);
  return w;
}
function sAppearance(b) {
  const themeSel = sel('theme', [['dark', 'Тёмная'], ['light', 'Светлая'], ['system', 'Системная']]);
  themeSel.disabled = prefs.skin !== 'north';
  b.append(
    skinPicker(),
    srow('Тема интерфейса', themeSel, prefs.skin === 'north' ? '' : 'У выбранного скина свой режим, тема переключается только у «Севера»'),
    srow('Скругление карточек', rng('radius', 4, 24, 1, (v) => v + ' px')),
    srow('Размытие панелей', rng('blur', 0, 30, 1, (v) => v + ' px'), 'Шапка, инспектор, шторка сниппетов'),
    srow('Прозрачность панелей', rng('panelAlpha', 40, 100, 1, (v) => v + '%')));
}
function sTerminal(b) {
  const box = el('div', 'preview');
  b.append(box,
    srow('Цветовая схема', sel('scheme', Object.keys(SCHEMES))),
    srow('Шрифт', sel('font', Object.keys(FONTS)), 'Лигатуры пока не поддерживаются: терминал рисует символы по одному'),
    srow('Размер шрифта', rng('fontSize', 12, 20, 1, (v) => v + ' px')),
    srow('Межстрочный интервал', rng('lineHeight', 1, 1.6, .05, (v) => (+v).toFixed(2))),
    srow('Курсор', sel('cursor', [['block', 'Блок'], ['underline', 'Подчёркивание'], ['bar', 'Вертикальная черта']])),
    srow('Мигание курсора', chk('blink')));
}
function sBehavior(b) {
  b.append(
    srow('Копировать при выделении', chk('copyOnSelect'), 'Выделенный текст сразу попадает в буфер. Ctrl+Shift+C тоже работает'),
    srow('Анимации', chk('animations'), 'Плавные переходы, появление карточек и анимация подключения'),
    srow('Скачивать обновления в фоне', chk('autoCheck'), 'Новая версия качается сама и ставится при закрытии QuickTerm. Плашка предложит перезапустить сразу'),
    srow('Язык', sel('lang', [['auto', 'Авто / Auto'], ['ru', 'Русский'], ['en', 'English']]), 'Язык интерфейса и подсказок AutoQT. Окно перезагрузится'),
    srow('AutoQT: не предупреждать об опасных командах', chk('aqKnow'), 'Включается и кнопкой «Я знаю, что делаю» в подсказке AutoQT. Совсем разрушительные команды всё равно не собираются'),
    srow('Метрики сервера под терминалом', chk('metrics'), 'Процессор, память, диск и сеть в строке снизу. Включается и кнопкой с графиком на панели терминала'),
    srow('Красная черта у ошибок в терминале', chk('errMarks'), 'Узнанная ошибка получает красную метку слева, по клику появляется подсказка с исправлением'),
    srow('Вставка правым кликом', chk('rightPaste'), 'Правый клик в терминале вставляет текст из буфера'),
    srow('Горячая клавиша палитры', sel('paletteKey', [['KeyK', 'Ctrl+K'], ['KeyP', 'Ctrl+P']]), 'Ctrl+K в bash и zsh стирает остаток строки, поэтому можно взять Ctrl+P'));
}
// div, а не label: клик по подписи не должен нажимать кнопку внутри
function drow(label, control, hint) {
  const r = el('div', 'srow'), l = el('div');
  l.append(el('span', '', label));
  if (hint) l.append(el('small', '', hint));
  r.append(l, control);
  return r;
}
function sSync(b) {
  const out = el('div', 'syncout'), phraseIn = el('input');
  phraseIn.placeholder = 'восемь слов через пробел или дефис';
  phraseIn.autocomplete = 'off';
  phraseIn.spellcheck = false;
  const server = el('input');
  server.placeholder = 'https://ntfy.sh';
  server.value = prefs.syncServer || '';
  server.onchange = () => setPref('syncServer', server.value.trim());

  const sendBtn = button('Отправить', async () => {
    out.replaceChildren();
    status('Отправляю…');
    const r = await qt.syncSend(prefs.syncServer);
    if (!r) return status('Отменено');
    const box = el('div', 'phrasebox');
    box.append(el('code', 'phrase', r.phrase), button('Копировать', async () => { await qt.clipWrite(r.phrase); status('Фраза скопирована'); }, '', '', 'copy'));
    out.append(el('h2', '', 'Твоя фраза'), box,
      el('p', 'hint', 'Введи её на другом устройстве в этом же разделе. Фраза одноразовая: не пересылай её открыто и не используй повторно. Данные лежат на сервере несколько часов.'));
    if (r.keyFileHosts) out.append(el('p', 'hint', `Хостов с ключом из файла: ${r.keyFileHosts}. Путь к файлу на другом устройстве не сработает, укажи им ключ из связки.`));
    status('Готово, фраза создана');
  }, 'primary', '', 'send');

  const getBtn = button('Получить', async () => {
    status('Ищу данные…');
    const r = await qt.syncReceive(phraseIn.value, prefs.syncServer);
    if (!r) return status('Отменено');
    phraseIn.value = '';
    await reload();
    status(`Синхронизировано. Хостов: +${r.hosts.added}, обновлено ${r.hosts.updated}. Ключей: +${r.keys.added}`);
  }, 'primary', '', 'download');
  const getRow = el('div', 'row');
  getRow.append(phraseIn, getBtn);
  phraseIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); getBtn.click(); } };

  b.append(
    drow('Отправить на другое устройство', sendBtn, 'Хосты, ключи, сниппеты и туннели. Появится фраза из 8 слов'),
    out,
    drow('Получить с другого устройства', getRow, 'Введи фразу с первого устройства. Перед применением покажем, что изменится'),
    drow('Сервер синхронизации', server, 'По умолчанию бесплатный ntfy.sh. Можно указать свой ntfy-сервер. Данные на нём всегда зашифрованы'));
}
// Проверка обновлений: плашка сверху. Нет новой версии, и она сама уходит; есть, и предлагает обновиться
let updBox = null;
const cleanErr = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
async function checkUpdates(silent) {
  const t = silent ? null : toast({ kind: 'busy', title: 'Проверяю обновления…' });
  let r;
  try { r = await qt.checkUpdate(); } catch (e) {
    if (!silent) t.update({ kind: 'err', title: 'Не удалось проверить', text: cleanErr(e), timeout: 6000 });
    return;
  }
  if (r.state !== 'available') { t?.update({ kind: 'ok', title: 'У тебя последняя версия', text: 'QuickTerm ' + r.current, timeout: 3500 }); return; }
  updBox = t || toast();
  updBox.update({ kind: 'info', title: 'Доступна версия ' + r.version, text: `Сейчас стоит ${r.current}.`, timeout: 0,
    actions: [['Обновить', () => doUpdate(r), 'primary'], ['Позже', (b) => b.close()]] });
}
function doUpdate(r) {
  if (!r.canInstall) { qt.openUrl(r.url); updBox.close(); return; }
  updBox.update({ kind: 'busy', title: 'Скачиваю версию ' + r.version, text: '', progress: 0, actions: [] });
  qt.installUpdate().catch((e) => updBox.update({ kind: 'err', title: 'Не получилось обновить', text: cleanErr(e), progress: null, timeout: 0,
    actions: [['Открыть релиз', () => qt.openUrl(r.url)], ['Закрыть', (b) => b.close()]] }));
}
let readyShown = '';
qt.onUpdate((k, v) => {
  if (k === 'progress' && updBox) updBox.update({ progress: v, text: v + '%' });
  if (k !== 'ready') return;
  if (updBox) { // обновление запустили вручную из плашки
    updBox.update({ kind: 'ok', title: 'Обновление готово', text: 'Осталось перезапустить QuickTerm', progress: null,
      actions: [['Перезапустить', () => qt.restartUpdate(), 'primary'], ['Потом', (b) => b.close()]] });
    return;
  }
  // фоновое обновление: один раз на версию, без навязчивости, само поставится при закрытии
  if (readyShown === v) return;
  readyShown = v;
  updBox = toast({ kind: 'ok', title: 'Обновление готово', text: 'Установится при закрытии QuickTerm', timeout: 0,
    actions: [['Перезапустить', () => qt.restartUpdate(), 'primary'], ['Потом', (b) => { b.close(); updBox = null; }]] });
});
function sAbout(b) {
  const c = el('div', 'about'), logo = el('div', 'big'), acts = el('div', 'row');
  // Знак живой (клик меняет «лицо»), а слово quickterm берём из картинки логотипа, обрезав знак слева
  const word = el('div', 'wm');
  word.innerHTML = '<img class="for-light" src="logo-light.png" alt="quickterm"><img class="for-dark" src="logo-dark.png" alt="quickterm">';
  logo.append(MASCOT.build(), word);
  acts.append(
    button('GitHub', () => qt.openUrl(REPO_URL), 'primary', '', 'link'),
    button('Проверить обновления', () => checkUpdates(false), '', '', 'refresh'),
    button('Что нового', () => showNews(true), '', '', 'sparkles'),
    button('Скопировать инфо для баг-репорта', async () => {
      await qt.clipWrite(await qt.sysInfo());
      status('Системная информация скопирована');
    }, '', '', 'bug'));
  const free = el('p', '');
  free.append(el('span', 'free', 'Открытый исходный код. Бесплатно навсегда. '),
    document.createTextNode('Никаких подписок, пробных периодов и платных функций: мы не возьмём с вас ни цента, пользуйтесь на здоровье.'));
  c.append(logo, el('div', 'meta', 'версия ' + VERSION + ' · лицензия MIT'),
    el('p', '', 'Опенсорсный SSH и SFTP клиент: терминал с вкладками и сплитом, файловый менеджер, ключи и проброс портов.'),
    free, el('div', 'meta', 'разработчик: northling'), acts);
  b.append(c);
}

function renderSettings() {
  previewTerm?.dispose();
  previewTerm = null;
  state.sTab ||= 'appearance';
  const bar = el('div', 'stabs'), body = el('div', 'sbody');
  bar.append(...[['appearance', 'Внешний вид'], ['terminal', 'Терминал'], ['behavior', 'Поведение'], ['sync', 'Синхронизация'], ['data', 'Импорт и экспорт'], ['about', 'О программе']]
    .map(([k, t]) => button(t, () => { state.sTab = k; renderSettings(); }, k === state.sTab ? 'on' : '')));
  ({ appearance: sAppearance, terminal: sTerminal, behavior: sBehavior, sync: sSync, data: sData, about: sAbout })[state.sTab](body);
  $('#page').replaceChildren(bar, body);
  const box = body.querySelector('.preview');
  if (!box) return;
  previewTerm = new Terminal({ ...termOptions(), rows: 10, cols: 62, disableStdin: true, cursorInactiveStyle: prefs.cursor });
  previewTerm.open(box);
  const A = (c, t) => `\x1b[${c}m${t}\x1b[0m`, P = `${A('1;32', 'northling@vps')}:${A('1;34', '~')}$ `;
  previewTerm.write([P + 'ls --color', `${A('1;34', 'backups')}  ${A('1;34', 'sites')}  ${A(33, 'nscan.sh')}  ${A(31, 'error.log')}`,
    P + 'git status', `On branch ${A(36, 'main')}`, `  ${A(32, 'modified:')}   src/app.js`, `  ${A(31, 'deleted:')}    old.txt`,
    P + 'echo "Привет, мир"', 'Привет, мир', P].join('\r\n'));
}

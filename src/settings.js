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
const FONTS = {
  'JetBrains Mono': '"JetBrains Mono"', 'Fira Code': '"Fira Code"', 'Cascadia Code': '"Cascadia Code"', Hack: 'Hack', 'Geist Mono': '"Geist Mono"',
  'Системный моноширинный': 'ui-monospace, "Cascadia Mono", Consolas, Menlo',
};
const DEFAULTS = { theme: 'dark', radius: 20, blur: 14, panelAlpha: 72, scheme: 'Northling Midnight', font: 'JetBrains Mono',
  fontSize: 14, lineHeight: 1.2, cursor: 'block', blink: true, copyOnSelect: true, rightPaste: false, animations: true, navCollapsed: false, paletteKey: 'KeyK', syncServer: '' };
const prefs = { ...DEFAULTS };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('qt-prefs') || '{}')); } catch {}
if (!SCHEMES[prefs.scheme]) prefs.scheme = DEFAULTS.scheme;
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
  const dark = prefs.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : prefs.theme === 'dark';
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.anim = prefs.animations ? 'on' : 'off';
  root.classList.toggle('nav-min', !!prefs.navCollapsed);
  qt.titlebar(dark).catch(() => {});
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

function sAppearance(b) {
  b.append(
    srow('Тема интерфейса', sel('theme', [['dark', 'Тёмная'], ['light', 'Светлая'], ['system', 'Системная']])),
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
function sAbout(b) {
  const c = el('div', 'about'), logo = el('div', 'big'), acts = el('div', 'row');
  // Знак живой (клик меняет «лицо»), а слово quickterm берём из картинки логотипа, обрезав знак слева
  const word = el('div', 'wm');
  word.innerHTML = '<img class="for-light" src="logo-light.png" alt="quickterm"><img class="for-dark" src="logo-dark.png" alt="quickterm">';
  logo.append(MASCOT.build(), word);
  acts.append(
    button('GitHub', () => qt.openUrl(REPO_URL), 'primary', '', 'link'),
    button('Проверить обновления', async () => {
      status('Проверяю обновления…');
      const r = await qt.checkUpdate();
      if (!r) status('Релизов на GitHub пока нет');
      else if (r.tag.replace(/^v/, '') === VERSION) status('У тебя последняя версия');
      else { status('Доступна версия ' + r.tag); await qt.openUrl(r.url); }
    }, '', '', 'refresh'),
    button('Скопировать инфо для баг-репорта', async () => {
      await qt.clipWrite(await qt.sysInfo());
      status('Системная информация скопирована');
    }, '', '', 'bug'));
  const free = el('p', '');
  free.append(el('span', 'free', 'Открытый исходный код. Бесплатно навсегда. '),
    document.createTextNode('Никаких подписок, пробных периодов и платных функций: мы не возьмём с вас ни цента, пользуйтесь на здоровье.'));
  c.append(logo, el('div', 'meta', 'версия ' + VERSION + ' · лицензия MIT'),
    el('p', '', 'Опенсорсный SSH и SFTP клиент: терминал с вкладками и сплитом, файловый менеджер, ключи и проброс портов.'),
    free, el('div', 'meta', 'разработчик: northlinng'), acts);
  b.append(c);
}

function renderSettings() {
  previewTerm?.dispose();
  previewTerm = null;
  state.sTab ||= 'appearance';
  const bar = el('div', 'stabs'), body = el('div', 'sbody');
  bar.append(...[['appearance', 'Внешний вид'], ['terminal', 'Терминал'], ['behavior', 'Поведение'], ['sync', 'Синхронизация'], ['about', 'О программе']]
    .map(([k, t]) => button(t, () => { state.sTab = k; renderSettings(); }, k === state.sTab ? 'on' : '')));
  ({ appearance: sAppearance, terminal: sTerminal, behavior: sBehavior, sync: sSync, about: sAbout })[state.sTab](body);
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

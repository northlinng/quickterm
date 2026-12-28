// Вкладки и панели терминала
const tabs = new Map();
let active = null, split = false, cast = false, direction = 'row';

function send(sid, data) {
  for (const id of cast ? tabs.keys() : [sid]) qt.input(id, data);
}
function runSnippet(cmd, execute) {
  if (!active) return status('Сначала подключись к серверу');
  send(active, execute ? cmd + '\r' : cmd);
  showView('term');
}
async function copySelection(term) {
  if (term.getSelection()) await qt.clipWrite(term.getSelection());
}

// Юникод 11 (ширина эмодзи и CJK) и Canvas-рендер: он рисует линии рамок и символы powerline сам, сплошными, без шрифта.
// WebGL не берём: при масштабе экрана выше 100% (обычное дело на Windows) он в проверках рисовал почти пустой экран, а Canvas везде работает
function enhance(term) {
  try { term.loadAddon(new Unicode11Addon.Unicode11Addon()); term.unicode.activeVersion = '11'; } catch {}
  try { term.loadAddon(new CanvasAddon.CanvasAddon()); } catch {}
}

async function openSession(h) {
  const sid = crypto.randomUUID();
  const node = el('div', 'term'), screen = el('div', 'screen'), bar = el('div', 'toolbar'), tmain = el('div', 'tmain');
  const btn = el('button', 'tab'), dot = el('span', 'dot');
  const term = new Terminal(termOptions());
  const fit = new FitAddon.FitAddon();
  const t = { node, btn, dot, term, fit, host: h };
  term.loadAddon(fit);
  dot.style.background = h.color || '';
  btn.append(dot, el('span', '', h.name), button('', () => closeSession(sid), 'x', 'Закрыть', 'x'));
  btn.onclick = () => selectSession(sid);
  btn.oncontextmenu = (e) => menu(e, [
    ['Дублировать', () => openSession(h)], ['Переподключить', () => reconnect(sid)],
    ...(h.local ? [] : [['Открыть SFTP', () => openSftp(h.id)]]), ['Закрыть', () => closeSession(sid)],
    ['Закрыть остальные', () => [...tabs.keys()].filter((id) => id !== sid).forEach(closeSession)],
  ]);
  const aqOff = h.local && /cmd\.exe$/i.test(h.shell);
  const aqBtn = aqOff ? null : button('AutoQT', () => toggleAutoQT(sid), 'aqbtn', 'AutoQT: опишите задачу словами, получите команду (Ctrl+Shift+A)', 'autoqt');
  t.aqBtn = aqBtn;
  t.aiBtn = button('ИИ', () => aiToggle(sid), 'aqbtn', 'ИИ-агент: сам выполняет команды в этом терминале');
  bar.append(el('span', 'title', h.name), el('span', 'grow'), ...(aqBtn ? [aqBtn] : []), t.aiBtn,
    button('', () => splitWith(h, 'row'), '', 'Разделить вертикально', 'columns'),
    button('', () => splitWith(h, 'column'), '', 'Разделить горизонтально', 'rows'),
    ...(h.local ? [] : [button('SFTP', () => openSftp(h.id), '', 'Файлы этого сервера', 'folder')]),
    button('', () => reconnect(sid), '', 'Переподключить', 'refresh'),
    button('Очистить', () => term.clear(), '', 'Очистить экран', 'eraser'),
    button('', () => toggleDrawer(sid), '', 'Сниппеты', 'code'),
    button('', () => closeSession(sid), '', 'Закрыть панель', 'x'));
  tmain.append(screen);
  t.tmain = tmain;
  node.append(bar, tmain);
  if (!h.local) { addToolbarExtras(sid, t, bar); mountMetrics(sid, t); }
  if (!h.local) t.veil = veil(node, h);
  node.oncontextmenu = (e) => { if (!prefs.rightPaste) return; e.preventDefault(); run(async () => term.paste(await qt.clipRead())); };
  node.onmousedown = () => { if (active !== sid) { active = sid; layout(); } };
  $('#panes').append(node);
  $('#tabs').append(btn);
  tabs.set(sid, t);
  active = sid;
  showView('term');
  await document.fonts.load(`${prefs.fontSize}px ${NERD}`).catch(() => {});
  term.open(screen);
  enhance(term);
  // Размер терминала пересчитывается при любом изменении области: окно, фулскрин, сплит, сворачивание панели
  let raf = 0;
  t.ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { if (!node.hidden && term.element && screen.clientHeight) { try { fit.fit(); } catch {} } });
  });
  t.ro.observe(screen);
  if (!h.local) mountExplain(sid, t);
  layout();
  term.onData((d) => send(sid, d));
  term.onResize((s) => qt.resize(sid, s));
  term.onSelectionChange(() => { if (prefs.copyOnSelect) run(() => copySelection(term)); });
  term.attachCustomKeyEventHandler((e) => {
    const combo = MOD(e) && (qt.platform === 'darwin' || e.shiftKey) && (e.code === 'KeyC' || e.code === 'KeyV');
    const global = MOD(e) && (e.code === prefs.paletteKey || (e.altKey && e.code === 'KeyB') || (e.shiftKey && e.code === 'KeyA'));
    if (global) return false;
    if (!combo) return true;
    e.preventDefault();
    if (e.type === 'keydown') run(async () => (e.code === 'KeyC' ? copySelection(term) : term.paste(await qt.clipRead())));
    return false;
  });
  await start(sid);
}

async function start(sid) {
  const t = tabs.get(sid), h = t.host;
  status(h.local ? `Запускаю ${h.name}…` : `Подключаюсь к ${h.host}…`);
  try {
    const size = { cols: t.term.cols, rows: t.term.rows };
    t.mbarOn = false;
    await (h.local ? qt.openLocal(sid, h.shell, size) : qt.open(sid, h.id, size));
    if (!tabs.has(sid)) return;
    t.online = true;
    t.veil?.done();
    status(h.local ? `Локальный терминал: ${h.name}` : `Подключено: ${h.user}@${h.host}`);
    const snip = state.snippets.find((s) => s.title === h.startSnippet);
    if (snip) qt.input(sid, snip.cmd + '\r');
    if (!h.local && prefs.metrics) setMetrics(sid, true);
    layout();
    ping();
  } catch (e) {
    const msg = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    fail(e);
    t.term.writeln('\r\nНе удалось подключиться: ' + msg);
    if (t.veil) t.veil.fail(msg, () => reconnect(sid), () => closeSession(sid));
  }
}

// Экран подключения поверх терминала: анимированный ">_<", на успехе растворяется, на ошибке показывает причину
function veil(node, h) {
  const v = el('div', 'veil'), mk = el('div', 'mk'), msg = el('div', 'vmsg'), sub = el('small', '', `${h.user}@${h.host}${h.port && +h.port !== 22 ? ':' + h.port : ''}`), act = el('div', 'row');
  mk.innerHTML = '<b>&gt;</b><i>_</i><b>&lt;</b>';
  msg.textContent = 'Подключаюсь…';
  v.append(mk, msg, sub, el('div', 'vbar'), act);
  node.append(v);
  return {
    done() { v.classList.add('ok'); msg.textContent = 'Готово'; setTimeout(() => v.remove(), 650); },
    fail(text, retry, close) {
      v.classList.add('err');
      msg.textContent = 'Не удалось подключиться';
      sub.textContent = text;
      act.replaceChildren(button('Повторить', retry, 'primary', '', 'refresh'), button('Закрыть', close, '', '', 'x'));
    },
  };
}

async function reconnect(sid) {
  const h = tabs.get(sid).host;
  closeSession(sid);
  await openSession(h);
}

function openLocal(shellPath, name) {
  return openSession({ id: 'local-' + shellPath, local: true, shell: shellPath, name, host: 'localhost', user: '' });
}

function splitWith(h, dir) {
  direction = dir;
  split = true;
  return openSession(h);
}

function closeSession(sid) {
  const t = tabs.get(sid);
  if (!t) return;
  qt.close(sid);
  aiViews.delete(sid);
  t.ro?.disconnect(); clearInterval(t.aqTimer); t.term.dispose(); t.node.remove(); t.btn.remove(); tabs.delete(sid);
  if (active === sid) active = [...tabs.keys()].pop() || null;
  if (tabs.size < 2) split = cast = false;
  if (!tabs.size) $('#drawer').classList.remove('open');
  showView(active || state.view !== 'term' ? state.view : 'vault');
}

function selectSession(sid) { active = sid; showView('term'); }

function toggleDrawer(sid) {
  active = sid;
  const d = $('#drawer');
  d.classList.toggle('open');
  $('#drawerList').replaceChildren(...state.snippets.map((s) => {
    const row = el('div', 'snip'), acts = el('div', 'row');
    acts.append(button('Вставить', () => runSnippet(s.cmd, false), '', '', 'copy'), button('Выполнить', () => runSnippet(s.cmd, true), 'primary', '', 'play'));
    row.append(el('b', '', s.title), el('code', '', s.cmd), acts);
    return row;
  }));
  if (!state.snippets.length) $('#drawerList').append(el('p', 'hint', 'Добавь сниппеты в разделе «Сниппеты».'));
  layout();
}

function layout() {
  const panes = $('#panes');
  panes.className = split ? 'split dir-' + direction : '';
  panes.classList.toggle('cast', cast);
  for (const [id, t] of tabs) {
    t.node.hidden = !split && id !== active;
    t.node.classList.toggle('focus', id === active);
    t.btn.classList.toggle('on', state.view === 'term' && id === active);
    t.dot.classList.toggle('online', !!t.online);
  }
  $('#split').hidden = tabs.size < 2;
  $('#cast').hidden = tabs.size < 2;
  $('#split').classList.toggle('on', split);
  $('#cast').classList.toggle('on', cast);
  $('#proto').textContent = active ? (tabs.get(active).host.local ? `локальный · ${tabs.get(active).host.name}` : `SSH-2 · ${tabs.get(active).host.host}`) : 'нет сессии';
  tabs.get(active)?.btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (state.view !== 'term') return;
  for (const t of tabs.values()) if (!t.node.hidden && t.term.element) t.fit.fit();
  tabs.get(active)?.term.focus();
}

// Ввод «всем» имеет смысл, только когда терминалы видно, поэтому включает сплит
function toggleCast() {
  if (tabs.size < 2) return;
  cast = !cast;
  if (cast) split = true;
  showView('term');
}

async function ping() {
  const ms = active && tabs.get(active)?.online ? await qt.ping(active) : null;
  $('#ping').textContent = ms == null ? 'пинг: нет' : `пинг: ${ms} мс`;
}
setInterval(() => run(ping), 5000);

// Колесо мыши над вкладками листает их по горизонтали
$('#tabs').addEventListener('wheel', (e) => { if (e.deltaY) { e.preventDefault(); e.currentTarget.scrollLeft += e.deltaY; } }, { passive: false });

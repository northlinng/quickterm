// Импорт и экспорт: вкладка «Данные» в настройках и окно предпросмотра найденных хостов.
const IMPORT_SOURCES = [
  ['termius', 'Termius', 'CSV-шаблон и ключи'],
  ['sshconfig', 'OpenSSH', '~/.ssh/config'],
  ['putty', 'PuTTY', 'Сохранённые сессии'],
  ['winscp', 'WinSCP', 'WinSCP.ini'],
  ['filezilla', 'FileZilla', 'sitemanager.xml, только SFTP'],
  ['moba', 'MobaXterm', 'MobaXterm.ini'],
];

function sData(b) {
  const exp = el('div', 'dbox'), imp = el('div', 'dbox'), grid = el('div', 'srcgrid');
  exp.append(el('h4', '', 'Экспорт'),
    el('p', 'hint', 'Хосты, ключи, сниппеты и туннели одним файлом. Без пароля пароли и приватные ключи в файл не попадают. С паролем всё шифруется (AES-256-GCM), и файл можно переносить между компьютерами.'),
    button('Экспортировать…', exportConfig, 'primary', '', 'upload'));
  for (const [kind, name, note] of IMPORT_SOURCES) {
    const c = el('button', 'srccard');
    c.append(el('b', '', name), el('small', '', note));
    c.onclick = () => run(() => importFrom(kind, name));
    grid.append(c);
  }
  imp.append(el('h4', '', 'Импорт'),
    el('p', 'hint', 'Из других программ переносятся адреса, порты, пользователи и пути к ключам. Пароли другие программы хранят по-своему, поэтому их придётся ввести заново.'),
    grid, button('Ключи из файлов…', () => run(() => handleDropped(null)), '', 'Выбери приватные ключи (id_ed25519, .pem). Их можно просто перетащить в окно QuickTerm', 'key'), button('Из файла…', () => run(importFromFile), '', 'Файл QuickTerm, ssh_config, .reg PuTTY, sitemanager.xml, CSV', 'download'));
  b.append(exp, imp);
}

async function exportConfig() {
  const v = await ask('Экспорт настроек', [
    { name: 'mode', label: 'Как сохранить', value: 'secure', options: [['secure', 'С шифрованием (пароли и ключи внутри)'], ['plain', 'Без паролей и приватных ключей']] },
    { name: 'pw', label: 'Пароль для файла (от 6 символов, нужен при шифровании)', type: 'password' },
  ]);
  if (!v) return;
  const secure = v.mode === 'secure';
  if (secure && (v.pw || '').length < 6) return status('Для шифрования нужен пароль от 6 символов');
  const r = await run(() => qt.exportConfig(secure ? v.pw : ''));
  if (!r) return;
  const hostCount = r.counts?.hosts ?? 0;
  toast({ kind: 'ok', title: 'Экспорт готов', text: `Хостов: ${hostCount}. ` + (r.encrypted ? 'Файл зашифрован.' : 'Пароли и приватные ключи не сохранены.'), timeout: 6000 });
}

async function importFrom(kind, name) {
  if (kind === 'termius') return termiusHelp();
  const r = await qt.scanSource(kind);
  if (r?.missing) {
    toast({ kind: 'info', title: `${name}: настройки не найдены`, text: 'Если файл лежит в другом месте, выбери его вручную.', timeout: 9000,
      actions: [['Выбрать файл…', (t) => { t.close(); run(importFromFile); }, 'primary']] });
    return;
  }
  await previewImport(r?.hosts || [], name);
}

async function importFromFile() {
  let r = await qt.openConfig();
  while (r?.needPassword) {
    const v = await ask('Файл зашифрован', [{ name: 'pw', label: 'Пароль от файла', type: 'password', required: true }]);
    if (!v) return;
    try { r = await qt.openConfigPath(r.path, v.pw); } catch (e) { fail(e); return; }
  }
  if (!r) return;
  if (r.kind === 'quickterm') { await reload(); return; }
  await previewImport(r.hosts || [], 'файл');
}

// Окно со списком найденного: дубликаты по user@host:port не отмечены
function previewImport(list, from) {
  if (!list.length) { toast({ kind: 'info', title: 'Ничего не нашлось', text: 'В файле нет SSH-хостов, которые можно импортировать.', timeout: 6000 }); return; }
  return new Promise((done) => {
    const d = el('dialog', 'imp'), rows = [];
    const head = el('div', 'imphead'), listBox = el('div', 'implist'), foot = el('div', 'row end');
    const count = el('span', 'grow impcount');
    const upd = () => { const n = rows.filter((r) => r.cb.checked).length; count.textContent = `Выбрано: ${n} из ${list.length}`; add.disabled = !n; };
    const all = el('input'); all.type = 'checkbox';
    all.onchange = () => { rows.forEach((r) => (r.cb.checked = all.checked)); upd(); };
    head.append(el('h3', '', `Импорт: ${from}`), el('label', 'impall'));
    head.lastChild.append(all, document.createTextNode(' Выбрать всё'));
    list.forEach((h) => {
      const row = el('label', 'improw'), cb = el('input');
      cb.type = 'checkbox'; cb.checked = !h.dup;
      cb.onchange = upd;
      const info = el('div');
      info.append(el('b', '', h.name || h.host), el('small', '', `${h.user ? h.user + '@' : ''}${h.host}${+h.port && +h.port !== 22 ? ':' + h.port : ''}${h.group ? ' · ' + h.group : ''}`));
      row.append(cb, info);
      if (h.dup) row.append(el('em', 'badge', 'уже есть'));
      listBox.append(row);
      rows.push({ cb, h });
    });
    const cancel = button('Отмена', () => d.close(), '');
    const add = button('Добавить', async () => {
      const picked = rows.filter((r) => r.cb.checked).map((r) => r.h);
      d.close();
      const n = await run(() => qt.addHosts(picked));
      if (n == null) return;
      await reload();
      if (state.view === 'vault' && state.page === 'hosts') PAGES.hosts();
      toast({ kind: 'ok', title: 'Хосты добавлены', text: `Новых записей: ${n}. Пароли введи при первом подключении.`, timeout: 7000 });
    }, 'primary', '', 'plus');
    foot.append(count, cancel, add);
    d.append(head, listBox, foot);
    d.onclose = () => { d.remove(); done(); };
    document.body.append(d);
    all.checked = rows.every((r) => r.cb.checked);
    upd();
    d.showModal();
  });
}

// В самом Termius выгрузки нет: хосты переносят через CSV-шаблон или ~/.ssh, ключи лежат файлами
function termiusHelp() {
  return new Promise((done) => {
    const d = el('dialog', 'imp tm'), body = el('div', 'tmbody'), foot = el('div', 'row end');
    const para = (lead, text) => { const p = el('p'); p.append(el('b', '', lead), ' ' + text); return p; };
    body.append(el('h3', '', 'Перенос из Termius'),
      el('p', '', 'У Termius нет кнопки «экспорт», поэтому есть два пути.'),
      para('Хосты.', 'Заполни CSV по шаблону Termius (Hosts, New Host, Import, CSV, Download template) или возьми ~/.ssh/config, если хосты были там. Колонки Label, Hostname/IP, Port, Username и Groups я понимаю.'),
      para('Ключи.', 'Сохрани приватные ключи из Keychain файлами и просто перетащи их в окно QuickTerm. Ключи с паролем спрошу сразу.'));
    foot.append(button('Закрыть', () => d.close()), el('span', 'grow'),
      button('Ключи…', () => { d.close(); run(() => handleDropped(null)); }, '', '', 'key'),
      button('CSV или ssh_config…', () => { d.close(); run(importFromFile); }, 'primary', '', 'download'));
    d.append(body, foot);
    d.onclose = () => { d.remove(); done(); };
    document.body.append(d);
    d.showModal();
  });
}

// Файлы, брошенные на окно или выбранные кнопкой: ключи уходят в связку, списки хостов на предпросмотр
async function handleDropped(paths) {
  let r = await qt.dropFiles(paths);
  if (!r) return;
  let keys = r.keys, hosts = r.hosts || [], skipped = r.skipped;
  for (const f of r.need || []) {
    const v = await ask('Ключ с паролем', [{ name: 'pw', label: `Пароль ключа ${f.name}`, type: 'password', required: true }]);
    if (!v) { skipped++; continue; }
    const r2 = await qt.dropFiles([f.path], v.pw);
    keys += r2.keys; skipped += r2.skipped + (r2.need || []).length;
  }
  if (keys) {
    await reload();
    if (state.page === 'keys') await showPage();
    toast({ kind: 'ok', title: 'Ключи добавлены', text: `Новых ключей: ${keys}`, timeout: 6000 });
  }
  if (r.applied) await reload();
  if (hosts.length) await previewImport(hosts, 'файл');
  else if (!keys && !r.applied) toast({ kind: 'info', title: 'Ничего не импортировано', text: skipped ? 'Эти файлы не похожи на ключи или списки хостов.' : 'Файлы не выбраны.', timeout: 6000 });
}

// Перетаскивание на любое место окна, кроме панелей SFTP (они забирают файлы себе)
document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (e.defaultPrevented || !e.dataTransfer?.files?.length) return;
  e.preventDefault();
  const paths = qt.pathsOf(e.dataTransfer.files).filter(Boolean);
  if (paths.length) run(() => handleDropped(paths));
});

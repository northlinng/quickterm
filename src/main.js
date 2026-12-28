const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell, clipboard, net: enet } = require('electron');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { Client, utils } = require('ssh2');
const sync = require('./sync');
const importer = require('./import');
const cfgio = require('./config-io');
const metricsLib = require('./metrics');
const { setupAI } = require('./ai/ipc');
let pty = null;
try { pty = require('node-pty'); } catch {}
const REPO = 'https://github.com/northlinng/quickterm';

let win;
const sessions = new Map(); // вкладки терминала
const files = new Map();    // SFTP, по id хоста
const tunnels = new Map();  // активные туннели, по id правила
const file = (n) => path.join(app.getPath('userData'), n);
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return d; } };
const save = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v, null, 2));
const call = (obj, method, ...args) =>
  new Promise((ok, no) => obj[method](...args, (e, r) => (e ? no(e) : ok(r))));
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
const handle = (ch, fn) => ipcMain.handle(ch, (_, ...a) => fn(...a));

function encrypt(text) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error(process.platform === 'linux'
    ? 'Шифрование недоступно: на Linux нужна связка ключей (gnome-keyring или KWallet). Секрет не сохранён'
    : 'Шифрование недоступно, секрет не сохранён');
  return safeStorage.encryptString(text).toString('base64');
}
const decrypt = (s) => (s ? safeStorage.decryptString(Buffer.from(s, 'base64')) : undefined);
const upsert = (name, rec) => {
  const all = load(name, []);
  rec.id = rec.id || crypto.randomUUID();
  save(name, all.some((x) => x.id === rec.id) ? all.map((x) => (x.id === rec.id ? rec : x)) : [...all, rec]);
  return rec.id;
};
const drop = (name, id) => save(name, load(name, []).filter((x) => x.id !== id));

// --- Данные. Секреты не покидают главный процесс ---
handle('hosts:list', () => load('hosts.json', []).map(({ secret, ...h }) => ({ ...h, hasSecret: !!secret })));
handle('hosts:save', ({ password, hasSecret, ...h }) => {
  const old = load('hosts.json', []).find((x) => x.id === h.id);
  const secret = password ? encrypt(password) : old?.secret;
  return upsert('hosts.json', { ...h, os: h.os || old?.os, secret });
});
handle('hosts:remove', (id) => drop('hosts.json', id));

handle('keys:list', () => load('keys.json', []).map(({ id, name, type, pub }) => ({ id, name, type, pub })));
handle('keys:generate', (name) => {
  const k = utils.generateKeyPairSync('ed25519', { comment: name });
  return upsert('keys.json', { name, type: 'ssh-ed25519', pub: k.public, private: encrypt(k.private) });
});
function addKeyText(name, text, passphrase) {
  const parsed = utils.parseKey(text, passphrase || undefined);
  if (parsed instanceof Error) throw parsed;
  const k = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!k.isPrivateKey()) throw new Error('Это не приватный ключ');
  return upsert('keys.json', {
    name, type: k.type,
    pub: `${k.type} ${k.getPublicSSH().toString('base64')}`,
    private: encrypt(text), passphrase: passphrase ? encrypt(passphrase) : undefined,
  });
}
handle('keys:import', async (passphrase) => {
  const [p] = (await dialog.showOpenDialog(win, { properties: ['openFile', 'showHiddenFiles'] })).filePaths;
  if (!p) return null;
  return addKeyText(path.basename(p), fs.readFileSync(p, 'utf8'), passphrase);
});
handle('keys:remove', (id) => drop('keys.json', id));

handle('snip:list', () => load('snippets.json', []));
handle('snip:save', (list) => save('snippets.json', list));
handle('rules:list', () => load('tunnels.json', []).map((r) => ({ ...r, active: tunnels.has(r.id) })));
handle('rules:save', (r) => { stopTunnel(r.id); return upsert('tunnels.json', r); });
handle('rules:remove', (id) => { stopTunnel(id); drop('tunnels.json', id); });
handle('known:list', () => load('known.json', {}));
handle('known:remove', (id) => { const k = load('known.json', {}); delete k[id]; save('known.json', k); });
handle('clip:read', () => clipboard.readText());
handle('clip:write', (t) => clipboard.writeText(t));

// --- Синхронизация по фразе (протокол: docs/SYNC.md) ---
const STORES = { hosts: 'hosts.json', keys: 'keys.json', snippets: 'snippets.json', rules: 'tunnels.json', known: 'known.json' };
const loadStore = () => ({ hosts: load(STORES.hosts, []), keys: load(STORES.keys, []), snippets: load(STORES.snippets, []), rules: load(STORES.rules, []), known: load(STORES.known, {}) });
const saveStore = (s) => { for (const [k, f] of Object.entries(STORES)) save(f, s[k]); };
// Все окна-вопросы рисует само приложение (renderer), системных диалогов Windows тут нет
let dlgId = 0;
const dlgWait = new Map();
const uiDialog = (o) => new Promise((ok) => { const id = ++dlgId; dlgWait.set(id, ok); win.webContents.send('ui:dialog', id, o); });
ipcMain.on('ui:dialog:answer', (_, id, n) => { dlgWait.get(id)?.(n); dlgWait.delete(id); });
const confirmSync = async (message, detail, yes) =>
  (await uiDialog({ kind: 'question', message, detail, buttons: ['Отмена', yes], cancelId: 0 })) === 1;

handle('sync:send', async (server) => {
  const transport = sync.ntfy(server || undefined);
  const { bundle, counts, keyFileHosts } = sync.exportBundle(loadStore(), decrypt);
  const detail = `Хостов: ${counts.hosts}, ключей: ${counts.keys}, сниппетов: ${counts.snippets}, правил: ${counts.rules}.\n\n` +
    'Пароли и приватные ключи уйдут на сервер синхронизации в зашифрованном виде. Расшифровать их сможет только тот, кто знает фразу.';
  if (!(await confirmSync('Отправить данные для синхронизации?', detail, 'Отправить'))) return null;
  const { phrase } = await sync.send(bundle, transport);
  return { phrase, counts, keyFileHosts };
});
// Показывает, что изменится, и применяет пакет после согласия. Нужен и синхронизации, и импорту файла настроек
async function confirmAndApply(bundle, head = 'Принять данные синхронизации?') {
  const local = loadStore();
  const { store, report } = sync.applyBundle(bundle, local, encrypt);
  const line = (n, r) => `${n}: новых ${r.added}, обновится ${r.updated}`;
  const detail = [line('Хосты', report.hosts), line('Ключи', report.keys), line('Сниппеты', report.snippets), line('Правила', report.rules),
    `Известные хосты: новых ${report.known.added}${report.known.conflicts ? `, с другим отпечатком (останутся ваши): ${report.known.conflicts}` : ''}`,
    '\nЗаписи с тем же id будут заменены присланными. Ничего не удаляется.'].join('\n');
  if (!(await confirmSync(head, detail, 'Принять'))) return null;
  saveStore(store);
  return report;
}
handle('sync:receive', async (phrase, server) => {
  const transport = sync.ntfy(server || undefined);
  return confirmAndApply(await sync.receive(phrase, transport));
});

// --- Файл настроек и импорт из других программ ---
handle('cfg:export', async (password) => {
  const { text, counts } = cfgio.exportFile(loadStore(), decrypt, password || '');
  const r = await dialog.showSaveDialog(win, { defaultPath: 'quickterm-config.json', filters: [{ name: 'QuickTerm', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, text, { mode: 0o600 });
  return { path: r.filePath, counts, encrypted: !!password };
});
const readText = (p) => importer.decodeText(fs.readFileSync(p));
const withDups = (found) => importer.markDuplicates(found, load('hosts.json', []));
// Где искать настройки других программ. Для PuTTY на Windows данные лежат в реестре, их выгружает системная reg.exe
async function readSource(kind) {
  const home = os.homedir(), appdata = process.env.APPDATA || '';
  const first = (...list) => list.filter(Boolean).find((p) => fs.existsSync(p));
  if (kind === 'sshconfig') { const p = first(path.join(home, '.ssh', 'config')); return p && importer.parseSshConfig(readText(p), home); }
  if (kind === 'putty') {
    if (process.platform === 'win32') {
      const tmp = path.join(os.tmpdir(), 'qt-putty-' + crypto.randomUUID() + '.reg');
      try {
        await new Promise((ok, no) => require('child_process').execFile('reg', ['export', 'HKCU\\Software\\SimonTatham\\PuTTY\\Sessions', tmp, '/y'], { windowsHide: true }, (e) => (e ? no(e) : ok())));
        return importer.parsePutty(readText(tmp));
      } catch { return null; } finally { fs.rmSync(tmp, { force: true }); }
    }
    const dir = first(path.join(home, '.putty', 'sessions'));
    return dir && fs.readdirSync(dir).flatMap((n) => importer.parsePuttyFile(n, readText(path.join(dir, n))));
  }
  if (kind === 'winscp') { const p = first(appdata && path.join(appdata, 'WinSCP.ini'), path.join(home, '.config', 'winscp', 'WinSCP.ini')); return p && importer.parseWinScp(readText(p)); }
  if (kind === 'filezilla') {
    const p = first(appdata && path.join(appdata, 'FileZilla', 'sitemanager.xml'), path.join(home, '.config', 'filezilla', 'sitemanager.xml'), path.join(home, 'Library', 'Application Support', 'FileZilla', 'sitemanager.xml'));
    return p && importer.parseFileZilla(readText(p));
  }
  if (kind === 'moba') { const p = first(appdata && path.join(appdata, 'MobaXterm', 'MobaXterm.ini'), path.join(home, 'Documents', 'MobaXterm', 'MobaXterm.ini')); return p && importer.parseMoba(readText(p)); }
  throw new Error('Неизвестный источник');
}
handle('cfg:scan', async (kind) => {
  const found = await readSource(kind);
  return found ? { hosts: withDups(found) } : { missing: true };
});
// Файл на выбор: сам определит формат. Для файла QuickTerm без пароля вернёт needPassword
async function openAny(p, password) {
  const text = readText(p), kind = importer.detect(text, p);
  if (!kind) throw new Error('Не удалось определить формат файла');
  if (kind === 'quickterm') {
    let bundle;
    try { bundle = cfgio.importFile(text, password); } catch (e) { if (e.code === 'NEED_PASSWORD') return { kind, path: p, needPassword: true }; throw e; }
    const r = await confirmAndApply(bundle, 'Загрузить настройки из файла?');
    return { kind, report: r };
  }
  return { kind, hosts: withDups(importer.parseAny(kind, text, os.homedir())) };
}
handle('cfg:open', async () => {
  const [p] = (await dialog.showOpenDialog(win, { properties: ['openFile', 'showHiddenFiles'] })).filePaths;
  return p ? openAny(p) : null;
});
handle('cfg:open-path', (p, password) => openAny(p, password));

// Файлы, брошенные на окно (или выбранные кнопкой): приватные ключи сразу в связку, списки хостов уходят на предпросмотр
handle('drop:files', async (paths, passphrase) => {
  if (!paths) paths = (await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections', 'showHiddenFiles'] })).filePaths;
  const out = { keys: 0, need: [], hosts: [], skipped: 0, applied: false };
  for (const p of (paths || []).slice(0, 30)) {
    try {
      if (fs.statSync(p).size > 2 * 1024 * 1024) { out.skipped++; continue; }
      const text = readText(p);
      if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(text)) {
        try { addKeyText(path.basename(p), text, passphrase); out.keys++; } catch (e) {
          if (/passphrase|encrypted/i.test(e.message)) out.need.push({ path: p, name: path.basename(p) }); else out.skipped++;
        }
        continue;
      }
      const r = await openAny(p);
      if (r.kind === 'quickterm') out.applied = true;
      else out.hosts.push(...(r.hosts || []));
    } catch { out.skipped++; }
  }
  return out;
});
handle('cfg:add', (list) => {
  let n = 0;
  for (const h of list) {
    if (!h || typeof h.host !== 'string' || !h.host) continue;
    upsert('hosts.json', { name: String(h.name || h.host), host: h.host, port: Number(h.port) || 22, user: String(h.user || ''), ...(h.keyPath ? { keyPath: String(h.keyPath) } : {}),
      ...(h.group ? { group: String(h.group) } : {}), ...(h.tags ? { tags: String(h.tags) } : {}) });
    n++;
  }
  return n;
});

// --- Подключение ---
function verify(h, key, accept) {
  const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64');
  const known = load('known.json', {});
  const id = `${h.host}:${h.port || 22}`;
  if (known[id] === fp) return accept(true);
  uiDialog({
    kind: known[id] ? 'danger' : 'warning', buttons: ['Отмена', 'Доверять'], cancelId: 0,
    message: known[id] ? 'ВНИМАНИЕ: ключ сервера изменился!' : 'Новый сервер',
    detail: `${id}\n${fp}`,
  }).then((response) => {
    if (response === 1) save('known.json', { ...load('known.json', {}), [id]: fp });
    accept(response === 1);
  });
}

function connect(hostId) {
  return new Promise((ok, no) => {
    const h = load('hosts.json', []).find((x) => x.id === hostId);
    if (!h) return no(new Error('Хост не найден'));
    const conn = new Client();
    try {
      const cfg = {
        host: h.host, port: Number(h.port) || 22, username: h.user,
        readyTimeout: 60000, keepaliveInterval: 15000,
        hostVerifier: (key, accept) => verify(h, key, accept),
      };
      if (h.keyId) {
        const k = load('keys.json', []).find((x) => x.id === h.keyId);
        if (!k) throw new Error('Ключ хоста удалён из связки');
        cfg.privateKey = decrypt(k.private);
        cfg.passphrase = decrypt(k.passphrase);
      } else if (h.keyPath) {
        cfg.privateKey = fs.readFileSync(h.keyPath);
        cfg.passphrase = decrypt(h.secret);
      } else cfg.password = decrypt(h.secret);
      conn.on('ready', () => ok(conn));
      conn.on('error', no);
      conn.on('close', () => no(new Error('Соединение закрыто')));
      conn.connect(cfg);
    } catch (e) { no(e); }
  });
}

// --- Определение ОС сервера (для иконки на карточке) ---
function parseOS(out) {
  const id = /^ID=("?)([\w.-]+)\1\s*$/m.exec(out)?.[2]?.toLowerCase();
  if (id) return id;
  if (/microsoft windows|is not recognized|cannot find the path|не является внутренней/i.test(out)) return 'windows';
  const u = /^(Darwin|FreeBSD|OpenBSD|NetBSD|Linux)\s*$/m.exec(out)?.[1]?.toLowerCase();
  return u === 'darwin' ? 'macos' : u || null;
}
// Отдельный канал exec: терминал пользователя не затрагивается. Любая ошибка молча игнорируется
function detectOS(conn, hostId) {
  conn.exec('uname -s 2>/dev/null; cat /etc/os-release 2>/dev/null; ver 2>/dev/null', (e, ch) => {
    if (e) return;
    let out = '';
    const stop = setTimeout(() => ch.close(), 5000);
    ch.on('data', (d) => { if (out.length < 8192) out += d; });
    ch.stderr.on('data', (d) => { if (out.length < 8192) out += d; });
    ch.on('close', () => {
      clearTimeout(stop);
      const os = parseOS(out);
      const all = load('hosts.json', []), h = all.find((x) => x.id === hostId);
      if (!os || !h || h.os === os) return;
      save('hosts.json', all.map((x) => (x.id === hostId ? { ...x, os } : x)));
      send('hosts:changed');
    });
  });
}

// --- Терминал ---
// Вывод сессии идёт в окно; пока работает ИИ-агент, сначала через него
const output = (sid, d) => { const tap = sessions.get(sid)?.tap; if (tap) tap.data(d); else send('ssh:data', sid, d); };
const ai = setupAI({ ipcMain, send, load, save, encrypt, decrypt, sessions, fetch: (...a) => enet.fetch(...a) });
const pending = new Set();
handle('ssh:open', async (sid, hostId, size) => {
  pending.add(sid);
  const conn = await connect(hostId);
  if (!pending.delete(sid)) return conn.end(); // вкладку закрыли, пока подключались
  const stream = await call(conn, 'shell', { term: 'xterm-256color', ...size });
  sessions.set(sid, { conn, stream, hostId });
  detectOS(conn, hostId);
  stream.on('data', (d) => output(sid, d));
  stream.stderr.on('data', (d) => output(sid, d));
  stream.on('close', () => conn.end());
  conn.on('close', () => { ai.close(sid); sessions.delete(sid); { const g = gauges.get(sid); if (g) { clearInterval(g.timer); gauges.delete(sid); } } send('ssh:closed', sid); });
});
ipcMain.on('ssh:input', (_, sid, d) => { const s = sessions.get(sid); (s?.pty || s?.stream)?.write(d); });
ipcMain.on('ssh:resize', (_, sid, z) => {
  const s = sessions.get(sid);
  if (s?.pty) { try { s.pty.resize(z.cols, z.rows); } catch {} } else s?.stream.setWindow(z.rows, z.cols, 0, 0);
});
ipcMain.on('ssh:close', (_, sid) => {
  pending.delete(sid);
  { const g = gauges.get(sid); if (g) { clearInterval(g.timer); gauges.delete(sid); } }
  const s = sessions.get(sid);
  if (s?.pty) s.pty.kill(); else s?.conn.end();
});

// --- Локальный терминал (нужен node-pty) ---
const shells = () => (process.platform === 'win32'
  ? [['powershell.exe', 'PowerShell'], ['cmd.exe', 'Командная строка']]
  : [[process.env.SHELL || '/bin/bash', 'Shell']]);
handle('local:shells', shells);
handle('local:open', (sid, shellPath, size) => {
  if (!pty) throw new Error('Локальный терминал недоступен: модуль node-pty не собран. Выполни: npm run rebuild-pty');
  if (!shells().some(([p]) => p === shellPath)) throw new Error('Неизвестная оболочка');
  const p = pty.spawn(shellPath, [], { name: 'xterm-256color', cols: size.cols || 80, rows: size.rows || 24, cwd: os.homedir(), env: process.env });
  sessions.set(sid, { pty: p, shellPath });
  p.onData((d) => output(sid, d));
  p.onExit(() => { ai.close(sid); sessions.delete(sid); send('ssh:closed', sid); });
});

// --- О программе ---
handle('app:open-url', (url) => {
  const keyPage = Object.values(require('./ai/providers').PROVIDERS).some((x) => x.keyUrl === url);
  if (!keyPage && url !== REPO && !url.startsWith(REPO + '/')) throw new Error('Ссылка не разрешена');
  return shell.openExternal(url);
});
// Обновления: версию узнаём из GitHub, а скачивает и ставит electron-updater (нужен latest.yml в релизе)
const { newer, pretty, canSelfUpdate: selfUpdatable } = require('./update');
const canSelfUpdate = () => selfUpdatable({ platform: process.platform, packaged: app.isPackaged, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, appImage: !!process.env.APPIMAGE });
let updater, downloaded = null, bgTimer = null;
function getUpdater() {
  if (updater !== undefined) return updater;
  try {
    updater = require('electron-updater').autoUpdater;
    // Резервный путь, когда подмена app.asar невозможна (сменился Electron, AppImage, macOS): всё равно без окна установщика
    updater.autoDownload = true;
    // Буквенные фиксы: для semver «0.4.4-a» старее «0.4.4», поэтому что новее, решаем сами
    updater.allowPrerelease = false;
    updater.allowDowngrade = true;
    const supported = updater.isUpdateSupported;
    updater.isUpdateSupported = async (i) => newer(i.version, app.getVersion()) && supported(i);
    updater.autoInstallOnAppQuit = true;
    updater.on('download-progress', (p) => win?.webContents.send('update:event', 'progress', Math.round(p.percent)));
    updater.on('update-downloaded', (i) => { downloaded = i.version; win?.webContents.send('update:event', 'ready', pretty(i.version)); });
  } catch { updater = null; }
  return updater;
}

// --- Обновление «на месте»: качаем только app.asar и подменяем его после выхода (src/patch-update.js) ---
const patch = require('./patch-update');
const updDir = () => path.join(app.getPath('userData'), 'updates');
const asarPath = () => path.join(process.resourcesPath, 'app.asar');
const patchEnv = () => ({
  current: app.getVersion(), electron: process.versions.electron, unpacked: patch.treeHash(asarPath() + '.unpacked'),
  canPatch: patch.canPatchHere({ platform: process.platform, packaged: app.isPackaged, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, asarPath: asarPath() }),
});
let staged = null, applying = false, staging = null;
function stagedPatch() { return staged || (staged = app.isPackaged ? patch.readStaged(updDir(), app.getVersion()) : null); }
// Скачивает и проверяет новый app.asar. true, если подмена подготовлена; false, если нужен обычный путь
function stagePatch() {
  if (stagedPatch()) return Promise.resolve(true);
  return (staging ||= (async () => {
    let m = null;
    try { m = await patch.fetchManifest(); } catch { return false; }
    if (!m || patch.decide(m, patchEnv()) !== 'patch') return false;
    const file = await patch.download(m, updDir(), (p) => win?.webContents.send('update:event', 'progress', p));
    staged = { version: m.version, file, sha512: m.sha512 };
    patch.writeStaged(updDir(), staged);
    win?.webContents.send('update:event', 'ready', pretty(m.version));
    return true;
  })().finally(() => { staging = null; }));
}
function applyPatch(relaunch) {
  const s = stagedPatch();
  if (!s || applying) return false;
  applying = true;
  try {
    const helper = path.join(updDir(), 'apply-update.js');
    fs.writeFileSync(helper, fs.readFileSync(path.join(__dirname, 'apply-update.js')));
    require('child_process').spawn(process.execPath, [helper, String(process.pid), s.file, asarPath(), s.sha512, process.execPath, relaunch ? '1' : '0', path.join(updDir(), 'update.log')],
      { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
    return true;
  } catch { applying = false; return false; }
}
app.on('will-quit', () => { applyPatch(false); });
handle('app:update', async () => {
  const r = await fetch('https://api.github.com/repos/northlinng/quickterm/releases/latest', { headers: { 'User-Agent': 'QuickTerm' } });
  const current = app.getVersion();
  if (r.status === 404) return { state: 'latest', version: pretty(current), current: pretty(current) };
  if (!r.ok) throw new Error('GitHub ответил ' + r.status);
  const j = await r.json();
  const version = String(j.tag_name).replace(/^v/i, '');
  const available = newer(version, current);
  return { state: available ? 'available' : 'latest', version: pretty(version), current: pretty(current), url: j.html_url, canInstall: available && canSelfUpdate() };
});
handle('update:install', async () => {
  const u = canSelfUpdate() && getUpdater();
  if (!u) throw new Error('В этой сборке автообновление недоступно, скачай новую версию со страницы релиза');
  if (downloaded) { win?.webContents.send('update:event', 'ready', pretty(downloaded)); return; }
  if (await stagePatch()) return;
  await u.checkForUpdates(); // autoDownload: загрузка стартует сама, прогресс и «готово» приходят событиями
});
// Фоновые обновления: первая проверка вскоре после запуска, дальше раз в несколько часов
handle('update:auto', (on) => {
  clearInterval(bgTimer); bgTimer = null;
  const u = canSelfUpdate() && getUpdater();
  if (!u) return false;
  if (on) {
    const check = async () => {
      if (downloaded || stagedPatch()) return;
      try { if (await stagePatch()) return; } catch {}
      u.checkForUpdates().catch(() => {});
    };
    setTimeout(check, 15000);
    bgTimer = setInterval(check, 3 * 3600 * 1000);
  }
  return true;
});
handle('update:restart', () => {
  if (stagedPatch() && applyPatch(true)) return app.quit();
  getUpdater()?.quitAndInstall(true, true); // тихо: без окна установщика
});
handle('app:info', () => [`QuickTerm ${pretty(app.getVersion())}`, `Electron ${process.versions.electron}`, `Chromium ${process.versions.chrome}`,
  `Node ${process.versions.node}`, `ОС ${os.type()} ${os.release()} ${os.arch()}`, `node-pty: ${pty ? 'есть' : 'нет'}`].join('\n'));
app.on('before-quit', () => { for (const s of sessions.values()) { try { s.pty?.kill(); } catch {} } });
handle('ssh:ping', (sid) => new Promise((ok) => {
  const s = sessions.get(sid);
  if (!s?.conn) return ok(null);
  const start = Date.now();
  s.conn.exec('true', (e, ch) => {
    if (e) return ok(null);
    ch.on('close', () => ok(Date.now() - start));
    ch.resume();
  });
}));

// --- Туннели. Локальный порт слушается только на 127.0.0.1 ---
function stopTunnel(id) {
  const t = tunnels.get(id);
  if (!t) return;
  tunnels.delete(id);
  t.server?.close();
  t.sockets.forEach((s) => s.destroy());
  t.conn?.end();
  send('tunnel:state', id, false);
}
function pipe(a, b) {
  a.on('error', () => b.destroy());
  b.on('error', () => a.destroy());
  a.pipe(b).pipe(a);
}
handle('tunnel:stop', stopTunnel);
handle('tunnel:start', async (id) => {
  const r = load('tunnels.json', []).find((x) => x.id === id);
  if (!r || tunnels.has(id)) return;
  const t = { sockets: new Set() };
  tunnels.set(id, t);
  const track = (s) => { t.sockets.add(s); s.on('close', () => t.sockets.delete(s)); };
  try {
    t.conn = await connect(r.hostId);
    if (tunnels.get(id) !== t) return t.conn.end();
    t.conn.on('close', () => stopTunnel(id));
    if (r.type === 'local') {
      t.server = net.createServer((sock) => {
        track(sock);
        sock.on('error', () => {});
        t.conn.forwardOut('127.0.0.1', sock.remotePort || 0, r.dstHost, Number(r.dstPort),
          (e, stream) => (e ? sock.destroy() : pipe(sock, stream)));
      });
      await new Promise((ok, no) => { t.server.once('error', no); t.server.listen(Number(r.srcPort), '127.0.0.1', ok); });
    } else {
      t.conn.on('tcp connection', (_, accept) => {
        const stream = accept();
        const sock = net.connect(Number(r.dstPort), r.dstHost);
        track(sock);
        pipe(stream, sock);
      });
      await call(t.conn, 'forwardIn', '127.0.0.1', Number(r.srcPort));
    }
    send('tunnel:state', id, true);
  } catch (e) { stopTunnel(id); throw e; }
});

// --- Файлы ---
async function sftp(hostId) {
  if (!files.has(hostId)) {
    const p = connect(hostId).then(async (conn) => {
      conn.on('close', () => files.delete(hostId));
      return call(conn, 'sftp');
    });
    p.catch(() => files.delete(hostId));
    files.set(hostId, p);
  }
  return files.get(hostId);
}
const sorted = (a) => a.sort((x, y) => y.dir - x.dir || x.name.localeCompare(y.name));
const safe = (name) => {
  if (!name || name === '.' || name === '..' || /[\/\\]/.test(name)) throw new Error('Недопустимое имя: ' + name);
  return name;
};
const join = (hostId, dir, name) => (hostId ? path.posix.join(dir, safe(name)) : path.join(dir, safe(name)));
const ask = async (message) => (await uiDialog({ kind: 'question', buttons: ['Отмена', 'Да'], cancelId: 0, message })) === 1;

handle('fs:list', async (hostId, dir) => {
  if (!hostId) {
    const cwd = path.resolve(dir || os.homedir());
    const items = fs.readdirSync(cwd, { withFileTypes: true }).map((d) => {
      let size = 0, mtime = 0;
      try { const st = fs.statSync(path.join(cwd, d.name)); size = st.size; mtime = st.mtimeMs; } catch {}
      return { name: d.name, dir: d.isDirectory(), size, mtime };
    });
    return { cwd, parent: path.dirname(cwd), items: sorted(items) };
  }
  const s = await sftp(hostId);
  const cwd = await call(s, 'realpath', dir || '.');
  const list = await call(s, 'readdir', cwd);
  return { cwd, parent: path.posix.dirname(cwd), items: sorted(list.map((f) =>
    ({ name: f.filename, dir: f.attrs.isDirectory(), size: f.attrs.size, mtime: (f.attrs.mtime || 0) * 1000 }))) };
});
handle('fs:mkdir', async (hostId, dir, name) => {
  const p = join(hostId, dir, name);
  if (hostId) await call(await sftp(hostId), 'mkdir', p); else fs.mkdirSync(p);
});
handle('fs:rename', async (hostId, dir, from, to) => {
  const a = join(hostId, dir, from), b = join(hostId, dir, to);
  if (hostId) return call(await sftp(hostId), 'rename', a, b);
  if (fs.existsSync(b)) throw new Error('Такое имя уже есть');
  fs.renameSync(a, b);
});
handle('fs:remove', async (hostId, dir, name, isDir) => {
  const p = join(hostId, dir, name);
  const note = hostId ? 'Удалить с сервера безвозвратно' : 'Переместить в корзину';
  if (!(await ask(`${note}: «${name}»?`))) return;
  if (!hostId) return shell.trashItem(p);
  await call(await sftp(hostId), isDir ? 'rmdir' : 'unlink', p); // папка должна быть пустой
});

// Копирует файл или папку целиком
async function transfer(s, up, local, remote) {
  if (up) {
    if (fs.lstatSync(local).isDirectory()) {
      await call(s, 'mkdir', remote).catch(async (e) => { await call(s, 'stat', remote).catch(() => { throw e; }); });
      for (const n of fs.readdirSync(local)) await transfer(s, up, path.join(local, n), path.posix.join(remote, n));
    } else if (fs.lstatSync(local).isFile()) await call(s, 'fastPut', local, remote);
  } else {
    const st = await call(s, 'lstat', remote);
    if (st.isDirectory()) {
      fs.mkdirSync(local, { recursive: true });
      for (const f of await call(s, 'readdir', remote))
        await transfer(s, up, path.join(local, safe(f.filename)), path.posix.join(remote, f.filename));
    } else if (st.isFile()) await call(s, 'fastGet', remote, local);
  }
}
handle('fs:copy', async (hostId, up, localDir, remoteDir, name) => {
  const s = await sftp(hostId);
  const l = path.join(localDir, safe(name));
  const r = path.posix.join(remoteDir, name);
  const exists = up ? await call(s, 'stat', r).then(() => true, () => false) : fs.existsSync(l);
  if (exists && !(await ask(`«${name}» уже есть. Заменить?`))) return;
  await transfer(s, up, l, r);
});

// --- Редактор файлов, перетаскивание из/в проводник ---
const TEXT_LIMIT = 2 * 1024 * 1024;
handle('fs:read', async (hostId, dir, name) => {
  const p = join(hostId, dir, name);
  let buf, mtime;
  if (hostId) {
    const s = await sftp(hostId), st = await call(s, 'stat', p);
    if (st.size > TEXT_LIMIT) throw new Error('Файл больше 2 МБ, в редакторе его не открыть');
    buf = await call(s, 'readFile', p);
    mtime = (st.mtime || 0) * 1000;
  } else {
    const st = fs.statSync(p);
    if (st.size > TEXT_LIMIT) throw new Error('Файл больше 2 МБ, в редакторе его не открыть');
    buf = fs.readFileSync(p);
    mtime = st.mtimeMs;
  }
  if (buf.subarray(0, 8000).includes(0)) throw new Error('Это не текстовый файл, открыть его в редакторе нельзя');
  let text = buf.toString('utf8');
  if (text.includes('\uFFFD') && !buf.includes(Buffer.from('\uFFFD'))) throw new Error('Файл не в кодировке UTF-8, редактор открывает только UTF-8');
  const bom = text.charCodeAt(0) === 0xfeff;
  if (bom) text = text.slice(1);
  const crlf = (text.match(/\r\n/g) || []).length, lf = (text.match(/(?<!\r)\n/g) || []).length;
  return { text: text.replace(/\r\n/g, '\n'), bom, eol: crlf > lf ? 'crlf' : 'lf', mtime };
});
handle('fs:write', async (hostId, dir, name, text, opts) => {
  const p = join(hostId, dir, name);
  const data = Buffer.from((opts.bom ? '\uFEFF' : '') + (opts.eol === 'crlf' ? text.replace(/\n/g, '\r\n') : text), 'utf8');
  if (hostId) {
    const s = await sftp(hostId);
    const st = await call(s, 'stat', p).catch(() => null);
    if (st && opts.mtime && Math.abs(st.mtime * 1000 - opts.mtime) > 1500 && !(await ask(`«${name}» изменился на сервере с момента открытия. Перезаписать?`))) return null;
    await call(s, 'writeFile', p, data, { flag: 'w' });
    return ((await call(s, 'stat', p)).mtime || 0) * 1000;
  }
  const st = fs.existsSync(p) ? fs.statSync(p) : null;
  if (st && opts.mtime && Math.abs(st.mtimeMs - opts.mtime) > 1500 && !(await ask(`«${name}» изменился на диске с момента открытия. Перезаписать?`))) return null;
  fs.writeFileSync(p, data);
  return fs.statSync(p).mtimeMs;
});
// Файлы, брошенные из проводника на панель сервера
handle('fs:upload', async (hostId, paths, remoteDir) => {
  const s = await sftp(hostId);
  let n = 0;
  for (const local of paths) {
    const name = path.basename(local), r = path.posix.join(remoteDir, safe(name));
    if (!fs.existsSync(local)) continue;
    if (await call(s, 'stat', r).then(() => true, () => false) && !(await ask(`«${name}» уже есть. Заменить?`))) continue;
    await transfer(s, true, local, r);
    n++;
  }
  return n;
});
// Перетаскивание с сервера в проводник: файл сначала скачивается во временную папку, затем начинается системное перетаскивание
const dragTmp = path.join(os.tmpdir(), 'quickterm-drag');
const dragJobs = new Map();
function prepareDrag(hostId, dir, name) {
  const key = [hostId, dir, name].join('\0');
  if (!dragJobs.has(key)) {
    const job = { ready: false };
    job.p = (async () => {
      const out = path.join(dragTmp, crypto.randomUUID());
      fs.mkdirSync(out, { recursive: true });
      const dest = path.join(out, safe(name));
      await transfer(await sftp(hostId), false, dest, path.posix.join(dir, name));
      job.ready = true;
      return dest;
    })();
    dragJobs.set(key, job);
    job.p.catch(() => dragJobs.delete(key));
    setTimeout(() => dragJobs.delete(key), 120000);
  }
  return dragJobs.get(key);
}
ipcMain.on('fs:prefetch', (_, hostId, dir, name, size) => { if (hostId && size <= 32 * 1048576) prepareDrag(hostId, dir, name).p.catch(() => {}); });
ipcMain.on('fs:dragout', async (e, hostId, dir, name) => {
  try {
    const job = prepareDrag(hostId, dir, name), waited = !job.ready;
    if (waited) send('fs:dragstate', name, 'wait');
    const file = await job.p;
    if (waited) send('fs:dragstate', name, 'ready'); // кнопка мыши к этому времени обычно уже отпущена: просим повторить
    e.sender.startDrag({ file, icon: path.join(__dirname, 'icon.png') });
  } catch (err) { send('fs:dragstate', name, 'fail', String(err.message || err)); }
});
app.on('quit', () => { try { fs.rmSync(dragTmp, { recursive: true, force: true }); } catch {} });

// --- Показатели сервера: отдельный канал ssh, терминал не трогаем ---
const gauges = new Map(); // sid -> {timer, busy, prev}
function pollMetrics(sid) {
  const g = gauges.get(sid), s = sessions.get(sid);
  if (!g || !s?.conn || g.busy) return;
  g.busy = true;
  const done = () => { g.busy = false; };
  s.conn.exec(metricsLib.COMMAND, (e, ch) => {
    if (e) return done();
    let out = '';
    const stop = setTimeout(() => ch.close(), 6000);
    ch.on('data', (d) => { if (out.length < 16384) out += d; });
    ch.stderr.on('data', () => {});
    ch.on('close', () => {
      clearTimeout(stop); done();
      const m = metricsLib.parse(out, g.prev);
      if (!m) return;
      g.prev = m;
      send('metrics:data', sid, m);
    });
  });
}
handle('metrics:set', (sid, on) => {
  const g = gauges.get(sid);
  if (!on) { if (g) { clearInterval(g.timer); gauges.delete(sid); } return; }
  if (g) return;
  gauges.set(sid, { timer: setInterval(() => pollMetrics(sid), 3000), busy: false, prev: null });
  pollMetrics(sid);
});

// --- Ченджлог внутри приложения ---
handle('app:changelog', (lang) => {
  const dir = app.getAppPath();
  for (const f of lang === 'ru' ? ['CHANGELOG.ru.md', 'CHANGELOG.md'] : ['CHANGELOG.md']) {
    try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch {}
  }
  return '';
});

// Без этого Chromium отключает WebGL на «чёрном списке» видеокарт, и терминал откатывается на медленный DOM
app.commandLine.appendSwitch('ignore-gpu-blocklist');
handle('app:version', () => pretty(app.getVersion()));
handle('win:min', () => win.minimize());
handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
handle('win:close', () => win.close());
handle('win:state', () => win.isMaximized());

// После обновления убираем остатки; если прошлый раз скачали, но не применили, напоминаем плашкой
function tidyUpdates() {
  if (!app.isPackaged) return;
  const s = stagedPatch();
  if (s) { win.webContents.once('did-finish-load', () => win.webContents.send('update:event', 'ready', pretty(s.version))); return; }
  try {
    for (const f of fs.readdirSync(updDir())) if (/^(app\.asar\.new|staged\.json)/.test(f)) fs.rmSync(path.join(updDir(), f), { force: true });
  } catch {}
}
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 560, backgroundColor: '#0b0e16', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    // Окно без системной рамки: и заголовок, и кнопки окна, и диалоги рисует само приложение
    ...(process.platform === 'win32' ? { frame: false } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  if (process.platform !== 'darwin') win.removeMenu(); // на macOS меню нужно для Cmd+C/V/Q
  const st = () => win.webContents.send('win:maximized', win.isMaximized());
  win.on('maximize', st); win.on('unmaximize', st);
  win.loadFile(path.join(__dirname, 'index.html'));
  tidyUpdates();
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());

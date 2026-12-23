const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { Client, utils } = require('ssh2');
const sync = require('./sync');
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
handle('keys:import', async (passphrase) => {
  const [p] = (await dialog.showOpenDialog(win, { properties: ['openFile', 'showHiddenFiles'] })).filePaths;
  if (!p) return null;
  const text = fs.readFileSync(p, 'utf8');
  const parsed = utils.parseKey(text, passphrase || undefined);
  if (parsed instanceof Error) throw parsed;
  const k = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!k.isPrivateKey()) throw new Error('Это не приватный ключ');
  return upsert('keys.json', {
    name: path.basename(p), type: k.type,
    pub: `${k.type} ${k.getPublicSSH().toString('base64')}`,
    private: encrypt(text), passphrase: passphrase ? encrypt(passphrase) : undefined,
  });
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
handle('sync:receive', async (phrase, server) => {
  const transport = sync.ntfy(server || undefined);
  const bundle = await sync.receive(phrase, transport);
  const local = loadStore();
  const { store, report } = sync.applyBundle(bundle, local, encrypt);
  const line = (n, r) => `${n}: новых ${r.added}, обновится ${r.updated}`;
  const detail = [line('Хосты', report.hosts), line('Ключи', report.keys), line('Сниппеты', report.snippets), line('Правила', report.rules),
    `Известные хосты: новых ${report.known.added}${report.known.conflicts ? `, с другим отпечатком (останутся ваши): ${report.known.conflicts}` : ''}`,
    '\nЗаписи с тем же id будут заменены присланными. Ничего не удаляется.'].join('\n');
  if (!(await confirmSync('Принять данные синхронизации?', detail, 'Принять'))) return null;
  saveStore(store);
  return report;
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
const pending = new Set();
handle('ssh:open', async (sid, hostId, size) => {
  pending.add(sid);
  const conn = await connect(hostId);
  if (!pending.delete(sid)) return conn.end(); // вкладку закрыли, пока подключались
  const stream = await call(conn, 'shell', { term: 'xterm-256color', ...size });
  sessions.set(sid, { conn, stream });
  detectOS(conn, hostId);
  stream.on('data', (d) => send('ssh:data', sid, d));
  stream.stderr.on('data', (d) => send('ssh:data', sid, d));
  stream.on('close', () => conn.end());
  conn.on('close', () => { sessions.delete(sid); send('ssh:closed', sid); });
});
ipcMain.on('ssh:input', (_, sid, d) => { const s = sessions.get(sid); (s?.pty || s?.stream)?.write(d); });
ipcMain.on('ssh:resize', (_, sid, z) => {
  const s = sessions.get(sid);
  if (s?.pty) { try { s.pty.resize(z.cols, z.rows); } catch {} } else s?.stream.setWindow(z.rows, z.cols, 0, 0);
});
ipcMain.on('ssh:close', (_, sid) => {
  pending.delete(sid);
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
  sessions.set(sid, { pty: p });
  p.onData((d) => send('ssh:data', sid, d));
  p.onExit(() => { sessions.delete(sid); send('ssh:closed', sid); });
});

// --- О программе ---
handle('app:open-url', (url) => {
  if (url !== REPO && !url.startsWith(REPO + '/')) throw new Error('Ссылка не разрешена');
  return shell.openExternal(url);
});
// Обновления: версию узнаём из GitHub, а скачивает и ставит electron-updater (нужен latest.yml в релизе)
const { newer, canSelfUpdate: selfUpdatable } = require('./update');
const canSelfUpdate = () => selfUpdatable({ platform: process.platform, packaged: app.isPackaged, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, appImage: !!process.env.APPIMAGE });
let updater, downloaded = null, bgTimer = null;
function getUpdater() {
  if (updater !== undefined) return updater;
  try {
    updater = require('electron-updater').autoUpdater;
    // Новая версия качается в фоне сама и ставится при закрытии приложения; окно только предлагает перезапуститься сразу
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('download-progress', (p) => win?.webContents.send('update:event', 'progress', Math.round(p.percent)));
    updater.on('update-downloaded', (i) => { downloaded = i.version; win?.webContents.send('update:event', 'ready', i.version); });
  } catch { updater = null; }
  return updater;
}
handle('app:update', async () => {
  const r = await fetch('https://api.github.com/repos/northlinng/quickterm/releases/latest', { headers: { 'User-Agent': 'QuickTerm' } });
  const current = app.getVersion();
  if (r.status === 404) return { state: 'latest', version: current, current };
  if (!r.ok) throw new Error('GitHub ответил ' + r.status);
  const j = await r.json();
  const version = String(j.tag_name).replace(/^v/i, '');
  const available = newer(version, current);
  return { state: available ? 'available' : 'latest', version, current, url: j.html_url, canInstall: available && canSelfUpdate() };
});
handle('update:install', async () => {
  const u = canSelfUpdate() && getUpdater();
  if (!u) throw new Error('В этой сборке автообновление недоступно, скачай новую версию со страницы релиза');
  if (downloaded) { win?.webContents.send('update:event', 'ready', downloaded); return; }
  await u.checkForUpdates(); // autoDownload: загрузка стартует сама, прогресс и «готово» приходят событиями
});
// Фоновые обновления: первая проверка вскоре после запуска, дальше раз в несколько часов
handle('update:auto', (on) => {
  clearInterval(bgTimer); bgTimer = null;
  const u = canSelfUpdate() && getUpdater();
  if (!u) return false;
  if (on) {
    const check = () => { if (!downloaded) u.checkForUpdates().catch(() => {}); };
    setTimeout(check, 15000);
    bgTimer = setInterval(check, 3 * 3600 * 1000);
  }
  return true;
});
handle('update:restart', () => { getUpdater()?.quitAndInstall(false, true); });
handle('app:info', () => [`QuickTerm ${app.getVersion()}`, `Electron ${process.versions.electron}`, `Chromium ${process.versions.chrome}`,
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

// Без этого Chromium отключает WebGL на «чёрном списке» видеокарт, и терминал откатывается на медленный DOM
app.commandLine.appendSwitch('ignore-gpu-blocklist');
handle('app:version', () => app.getVersion());
handle('win:min', () => win.minimize());
handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
handle('win:close', () => win.close());
handle('win:state', () => win.isMaximized());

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
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());

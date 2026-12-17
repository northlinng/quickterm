const { app, BrowserWindow, ipcMain, safeStorage, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('ssh2');

let win;
const sessions = new Map();
const file = (n) => path.join(app.getPath('userData'), n);
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return d; } };
const save = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v, null, 2));
const call = (obj, method, ...args) =>
  new Promise((ok, no) => obj[method](...args, (e, r) => (e ? no(e) : ok(r))));
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

// Секрет не покидает главный процесс: в окно уходит только флаг hasSecret.
ipcMain.handle('hosts:list', () =>
  load('hosts.json', []).map(({ secret, ...h }) => ({ ...h, hasSecret: !!secret })));

ipcMain.handle('hosts:save', (_, h) => {
  const all = load('hosts.json', []);
  const old = all.find((x) => x.id === h.id);
  const { password, hasSecret, ...rec } = h;
  rec.id = rec.id || crypto.randomUUID();
  if (password) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Шифрование недоступно, пароль не сохранён');
    rec.secret = safeStorage.encryptString(password).toString('base64');
  } else if (old) rec.secret = old.secret;
  save('hosts.json', old ? all.map((x) => (x.id === rec.id ? rec : x)) : [...all, rec]);
});

ipcMain.handle('hosts:remove', (_, id) =>
  save('hosts.json', load('hosts.json', []).filter((h) => h.id !== id)));

ipcMain.handle('snip:list', () => load('snippets.json', []));
ipcMain.handle('snip:save', (_, list) => save('snippets.json', list));
ipcMain.handle('known:list', () => load('known.json', {}));
ipcMain.handle('known:remove', (_, id) => {
  const k = load('known.json', {});
  delete k[id];
  save('known.json', k);
});

ipcMain.handle('key:pick', async () =>
  (await dialog.showOpenDialog(win, { properties: ['openFile'] })).filePaths[0] || '');

ipcMain.handle('ssh:open', (_, sid, hostId, size) => new Promise((ok, no) => {
  const h = load('hosts.json', []).find((x) => x.id === hostId);
  if (!h) return no(new Error('Сервер не найден'));
  const secret = h.secret ? safeStorage.decryptString(Buffer.from(h.secret, 'base64')) : undefined;
  const conn = new Client();
  const cfg = {
    host: h.host, port: Number(h.port) || 22, username: h.user,
    readyTimeout: 60000, keepaliveInterval: 15000,
    hostVerifier: (key, accept) => {
      const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64');
      const known = load('known.json', {});
      const id = `${h.host}:${h.port || 22}`;
      if (known[id] === fp) return accept(true);
      dialog.showMessageBox(win, {
        type: 'warning', buttons: ['Отмена', 'Доверять'], defaultId: 0, cancelId: 0,
        message: known[id] ? 'ВНИМАНИЕ: ключ сервера изменился!' : 'Новый сервер',
        detail: `${id}\n${fp}`,
      }).then(({ response }) => {
        if (response === 1) save('known.json', { ...known, [id]: fp });
        accept(response === 1);
      });
    },
  };
  try {
    if (h.keyPath) { cfg.privateKey = fs.readFileSync(h.keyPath); cfg.passphrase = secret; }
    else cfg.password = secret;
  } catch (e) { return no(e); }
  conn.on('ready', () => {
    conn.shell({ term: 'xterm-256color', ...size }, (e, shell) => {
      if (e) { conn.end(); return no(e); }
      sessions.set(sid, { conn, shell });
      shell.on('data', (d) => send('ssh:data', sid, d));
      shell.stderr.on('data', (d) => send('ssh:data', sid, d));
      shell.on('close', () => conn.end());
      ok();
    });
  });
  conn.on('error', no);
  conn.on('close', () => { sessions.delete(sid); send('ssh:closed', sid); });
  try { conn.connect(cfg); } catch (e) { no(e); }
}));

ipcMain.on('ssh:input', (_, sid, d) => sessions.get(sid)?.shell.write(d));
ipcMain.on('ssh:resize', (_, sid, s) => sessions.get(sid)?.shell.setWindow(s.rows, s.cols, 0, 0));
ipcMain.on('ssh:close', (_, sid) => sessions.get(sid)?.conn.end());

async function sftp(sid) {
  const s = sessions.get(sid);
  if (!s) throw new Error('Нет подключения');
  s.sftp = s.sftp || (await call(s.conn, 'sftp'));
  return s.sftp;
}
const sorted = (a) => a.sort((x, y) => y.dir - x.dir || x.name.localeCompare(y.name));

ipcMain.handle('fs:local', (_, dir) => {
  const cwd = path.resolve(dir || os.homedir());
  const items = fs.readdirSync(cwd, { withFileTypes: true }).map((d) => {
    let size = 0;
    try { size = fs.statSync(path.join(cwd, d.name)).size; } catch {}
    return { name: d.name, dir: d.isDirectory(), size };
  });
  return { cwd, items: sorted(items) };
});

ipcMain.handle('fs:remote', async (_, sid, dir) => {
  const s = await sftp(sid);
  const cwd = await call(s, 'realpath', dir || '.');
  const list = await call(s, 'readdir', cwd);
  return { cwd, items: sorted(list.map((f) =>
    ({ name: f.filename, dir: f.attrs.isDirectory(), size: f.attrs.size }))) };
});

ipcMain.handle('fs:copy', async (_, sid, way, localDir, remoteDir, name) => {
  if (name !== path.basename(name) || name === '..') throw new Error('Недопустимое имя файла');
  const s = await sftp(sid);
  const l = path.join(localDir, name);
  const r = path.posix.join(remoteDir, name);
  const exists = way === 'up'
    ? await call(s, 'stat', r).then(() => true, () => false)
    : fs.existsSync(l);
  if (exists) {
    const { response } = await dialog.showMessageBox(win, {
      buttons: ['Отмена', 'Заменить'], cancelId: 0, message: `«${name}» уже есть. Заменить?` });
    if (response !== 1) return;
  }
  await (way === 'up' ? call(s, 'fastPut', l, r) : call(s, 'fastGet', r, l));
});

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1200, height: 760, backgroundColor: '#10141f', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());

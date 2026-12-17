const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { Client, utils } = require('ssh2');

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
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Шифрование недоступно, секрет не сохранён');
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
  return upsert('hosts.json', { ...h, secret });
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

// --- Подключение ---
function verify(h, key, accept) {
  const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64');
  const known = load('known.json', {});
  const id = `${h.host}:${h.port || 22}`;
  if (known[id] === fp) return accept(true);
  dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Отмена', 'Доверять'], defaultId: 0, cancelId: 0,
    message: known[id] ? 'ВНИМАНИЕ: ключ сервера изменился!' : 'Новый сервер',
    detail: `${id}\n${fp}`,
  }).then(({ response }) => {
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

// --- Терминал ---
const pending = new Set();
handle('ssh:open', async (sid, hostId, size) => {
  pending.add(sid);
  const conn = await connect(hostId);
  if (!pending.delete(sid)) return conn.end(); // вкладку закрыли, пока подключались
  const stream = await call(conn, 'shell', { term: 'xterm-256color', ...size });
  sessions.set(sid, { conn, stream });
  stream.on('data', (d) => send('ssh:data', sid, d));
  stream.stderr.on('data', (d) => send('ssh:data', sid, d));
  stream.on('close', () => conn.end());
  conn.on('close', () => { sessions.delete(sid); send('ssh:closed', sid); });
});
ipcMain.on('ssh:input', (_, sid, d) => sessions.get(sid)?.stream.write(d));
ipcMain.on('ssh:resize', (_, sid, s) => sessions.get(sid)?.stream.setWindow(s.rows, s.cols, 0, 0));
ipcMain.on('ssh:close', (_, sid) => { pending.delete(sid); sessions.get(sid)?.conn.end(); });
handle('ssh:ping', (sid) => new Promise((ok) => {
  const s = sessions.get(sid);
  if (!s) return ok(null);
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
const ask = async (message) => (await dialog.showMessageBox(win, {
  type: 'question', buttons: ['Отмена', 'Да'], defaultId: 0, cancelId: 0, message })).response === 1;

handle('fs:list', async (hostId, dir) => {
  if (!hostId) {
    const cwd = path.resolve(dir || os.homedir());
    const items = fs.readdirSync(cwd, { withFileTypes: true }).map((d) => {
      let size = 0;
      try { size = fs.statSync(path.join(cwd, d.name)).size; } catch {}
      return { name: d.name, dir: d.isDirectory(), size };
    });
    return { cwd, parent: path.dirname(cwd), items: sorted(items) };
  }
  const s = await sftp(hostId);
  const cwd = await call(s, 'realpath', dir || '.');
  const list = await call(s, 'readdir', cwd);
  return { cwd, parent: path.posix.dirname(cwd), items: sorted(list.map((f) =>
    ({ name: f.filename, dir: f.attrs.isDirectory(), size: f.attrs.size }))) };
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

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 560, backgroundColor: '#0b0e16', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => app.quit());

'use strict';
// Обновление «на месте»: вместо установщика качаем только app.asar (код приложения) и подменяем его после выхода.
// Работает для установленной версии на Windows. Если сменилась версия Electron или нативные файлы, подмена не годится,
// и main.js откатывается на electron-updater (тихая установка без окна установщика).
// Модуль не зависит от Electron: всё, что ему нужно, приходит параметрами, поэтому его можно тестировать в чистом Node.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { newer } = require('./update');

const MANIFEST_URL = 'https://github.com/northlinng/quickterm/releases/latest/download/QuickTerm-app-update.json';
const ASSET_BASE = 'https://github.com/northlinng/quickterm/releases/download/';

function parseManifest(j) {
  if (!j || typeof j !== 'object') throw new Error('Пустой манифест обновления');
  const ok = j.schema === 1 && /^\d+\.\d+\.\d+/.test(String(j.version)) && /^QuickTerm-app-[\w.-]+\.asar\.gz$/.test(String(j.asar))
    && /^[0-9a-f]{128}$/.test(String(j.sha512)) && Number.isSafeInteger(j.size) && j.size > 0 && typeof j.electron === 'string';
  if (!ok) throw new Error('Манифест обновления повреждён');
  return { schema: 1, version: String(j.version), electron: j.electron, asar: j.asar, sha512: j.sha512, size: j.size, unpacked: j.unpacked ?? null };
}

// Хэш списка файлов в папке (имя и размер). Нужен, чтобы заметить смену нативных модулей рядом с app.asar
function treeHash(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const rows = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r); else rows.push(r + ':' + fs.statSync(path.join(d, e.name)).size);
    }
  };
  walk(dir, '');
  return rows.length ? crypto.createHash('sha256').update(rows.join('\n')).digest('hex') : null;
}

// 'patch': хватит заменить app.asar; 'full': нужна полная установка; 'none': обновляться не надо
function decide(m, env) {
  if (!newer(m.version, env.current)) return 'none';
  const sameShell = m.electron === env.electron && (m.unpacked ?? null) === (env.unpacked ?? null);
  return env.canPatch && sameShell ? 'patch' : 'full';
}

// Можно ли подменять app.asar: Windows, установленная копия (не portable), файл и его папка доступны для записи
function canPatchHere({ platform, packaged, portable, asarPath }) {
  if (platform !== 'win32' || !packaged || portable || !asarPath) return false;
  try {
    fs.accessSync(asarPath, fs.constants.W_OK);
    fs.accessSync(path.dirname(asarPath), fs.constants.W_OK);
    return true;
  } catch { return false; }
}

async function fetchManifest(fetchImpl = fetch) {
  const r = await fetchImpl(MANIFEST_URL, { headers: { 'User-Agent': 'QuickTerm' }, redirect: 'follow' });
  if (r.status === 404) return null; // в релизе нет манифеста: старый формат
  if (!r.ok) throw new Error('GitHub ответил ' + r.status);
  return parseManifest(await r.json());
}

// Скачивает app.asar.gz, распаковывает на лету, проверяет sha512. Возвращает путь к готовому файлу
async function download(m, destDir, onProgress, fetchImpl = fetch) {
  fs.mkdirSync(destDir, { recursive: true });
  const out = path.join(destDir, 'app.asar.new'), part = out + '.part';
  const r = await fetchImpl(`${ASSET_BASE}v${m.version}/${m.asar}`, { headers: { 'User-Agent': 'QuickTerm' }, redirect: 'follow' });
  if (!r.ok || !r.body) throw new Error('Не удалось скачать обновление: ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  let got = 0, last = -1;
  const hash = crypto.createHash('sha512');
  const src = Readable.fromWeb(r.body);
  src.on('data', (c) => {
    got += c.length;
    const p = total ? Math.min(99, Math.floor((got / total) * 100)) : 0;
    if (p !== last) { last = p; onProgress?.(p); }
  });
  const gun = zlib.createGunzip();
  gun.on('data', (c) => hash.update(c));
  try {
    await pipeline(src, gun, fs.createWriteStream(part));
    if (hash.digest('hex') !== m.sha512) throw new Error('Контрольная сумма обновления не совпала, файл отброшен');
    if (fs.statSync(part).size !== m.size) throw new Error('Размер обновления не совпал, файл отброшен');
    fs.renameSync(part, out);
  } catch (e) { try { fs.rmSync(part, { force: true }); } catch {} throw e; }
  onProgress?.(100);
  return out;
}

const stagedFile = (dir) => path.join(dir, 'staged.json');
function readStaged(dir, current) {
  try {
    const s = JSON.parse(fs.readFileSync(stagedFile(dir), 'utf8'));
    if (!newer(s.version, current) || !fs.existsSync(s.file)) return null;
    return s;
  } catch { return null; }
}
const writeStaged = (dir, s) => fs.writeFileSync(stagedFile(dir), JSON.stringify(s));
const clearStaged = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };

module.exports = { MANIFEST_URL, parseManifest, treeHash, decide, canPatchHere, fetchManifest, download, readStaged, writeStaged, clearStaged };

'use strict';
// Запускается отдельным процессом (exe приложения в режиме Node) уже после выхода QuickTerm и заменяет app.asar.
// Без Electron и без зависимостей: только Node. Аргументы: pid, новый файл, целевой app.asar, sha512, exe, relaunch(0|1), лог
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const [pid, src, dst, sha, exe, relaunch, logFile] = process.argv.slice(2);
const log = (m) => { try { fs.appendFileSync(logFile, new Date().toISOString() + ' ' + m + '\n'); } catch {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (p) => { try { process.kill(+p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const hashOf = (f) => crypto.createHash('sha512').update(fs.readFileSync(f)).digest('hex');

(async () => {
  for (let i = 0; i < 150 && alive(pid); i++) await sleep(200); // ждём выхода приложения до 30 с
  const old = dst + '.old';
  let swapped = false;
  try {
    if (hashOf(src) !== sha) throw new Error('hash mismatch before swap');
    let err;
    for (let i = 0; i < 40; i++) { // Windows может ещё секунду держать файл (антивирус, индексатор)
      try { fs.rmSync(old, { force: true }); fs.renameSync(dst, old); err = null; break; } catch (e) { err = e; await sleep(250); }
    }
    if (err) throw err;
    swapped = true;
    fs.copyFileSync(src, dst);
    if (hashOf(dst) !== sha) throw new Error('hash mismatch after copy');
    fs.rmSync(old, { force: true });
    fs.rmSync(src, { force: true });
    log('updated');
  } catch (e) {
    log('failed: ' + e.message);
    if (swapped) { try { fs.rmSync(dst, { force: true }); fs.renameSync(old, dst); log('rolled back'); } catch (e2) { log('rollback failed: ' + e2.message); } }
  }
  if (relaunch === '1') {
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    spawn(exe, [], { detached: true, stdio: 'ignore', env }).unref();
  }
  process.exit(0);
})();

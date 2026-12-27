'use strict';
// Файл настроек QuickTerm: экспорт и импорт хостов, ключей, сниппетов и туннелей.
// Без пароля секреты в файл не попадают. С паролем всё шифруется (scrypt + AES-256-GCM, тот же формат пакета, что у синхронизации).
const crypto = require('crypto');
const sync = require('./sync');

const FORMAT = 'quickterm-config';
const kdf = (password, salt) => crypto.scryptSync(String(password), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });

function exportFile(store, decrypt, password) {
  const { bundle, counts } = sync.exportBundle(store, decrypt);
  if (!password) {
    // Открытый файл: ни паролей, ни приватных ключей, поэтому и ссылки хостов на ключи из связки не нужны
    bundle.keys = [];
    bundle.hosts = bundle.hosts.map(({ password: _p, keyId: _k, ...h }) => h);
    return { text: JSON.stringify({ format: FORMAT, v: 1, encrypted: false, bundle }, null, 2), counts: { ...counts, keys: 0 } };
  }
  const salt = crypto.randomBytes(16);
  const blob = sync.seal(kdf(password, salt), bundle);
  return { text: JSON.stringify({ format: FORMAT, v: 1, encrypted: true, kdf: 'scrypt', salt: salt.toString('base64'), data: blob.toString('base64') }, null, 2), counts };
}

// Возвращает bundle. Если файл зашифрован, а пароля нет, бросает ошибку с кодом NEED_PASSWORD
function importFile(text, password) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('Это не файл настроек QuickTerm'); }
  if (!j || j.format !== FORMAT || j.v !== 1) throw new Error('Это не файл настроек QuickTerm или он от другой версии');
  if (!j.encrypted) return j.bundle;
  if (!password) { const e = new Error('Файл зашифрован, нужен пароль'); e.code = 'NEED_PASSWORD'; throw e; }
  try { return sync.open(kdf(password, Buffer.from(j.salt, 'base64')), Buffer.from(j.data, 'base64')); } catch { throw new Error('Неверный пароль или файл повреждён'); }
}

module.exports = { FORMAT, exportFile, importFile };

// Сравнение версий вида 0.3.4 / v1.2.0-beta.1 без внешних зависимостей
function parse(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
const FIX = /^[a-z]$/;
// 0.4.4-a внутри (так требует semver), 0.4.4a на экране
const pretty = (v) => String(v).replace(/-([a-z])$/, '$1');
// true, если версия a новее версии b
function newer(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i];
  if (x.pre === y.pre) return false;
  // одна буква это фикс поверх версии: 0.4.4 < 0.4.4a < 0.4.4b
  const fx = FIX.test(x.pre), fy = FIX.test(y.pre);
  if (fx && fy) return x.pre > y.pre;
  if (fx) return true;       // фикс новее и релиза, и предрелиза
  if (fy) return false;
  if (!x.pre) return true;   // релиз новее предрелиза
  if (!y.pre) return false;
  return x.pre > y.pre;
}
// Где приложение умеет обновлять себя само: установщик Windows, AppImage на Linux, приложение macOS.
// Portable, deb и запуск из исходников обновляются вручную
function canSelfUpdate({ platform, packaged, portable, appImage }) {
  if (!packaged) return false;
  if (platform === 'win32') return !portable;
  if (platform === 'linux') return !!appImage;
  return platform === 'darwin';
}
module.exports = { parse, pretty, newer, canSelfUpdate };

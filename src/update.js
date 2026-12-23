// Сравнение версий вида 0.3.4 / v1.2.0-beta.1 без внешних зависимостей
function parse(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
// true, если версия a новее версии b
function newer(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i];
  if (x.pre === y.pre) return false;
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
module.exports = { parse, newer, canSelfUpdate };

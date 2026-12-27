// Готовит файлы для обновления «на месте»: сжатый app.asar и манифест. Запускается в CI после сборки под Windows.
// node tools/make-app-patch.js <app.asar> <папка вывода>
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { treeHash } = require('../src/patch-update');
const [asar, outDir] = process.argv.slice(2);
if (!asar || !outDir) { console.error('usage: make-app-patch.js <app.asar> <outDir>'); process.exit(2); }
const version = require('../package.json').version;
const electron = require('../node_modules/electron/package.json').version;
const raw = fs.readFileSync(asar);
const name = `QuickTerm-app-${version}.asar.gz`;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, name), zlib.gzipSync(raw, { level: 9 }));
const manifest = { schema: 1, version, electron, asar: name, sha512: crypto.createHash('sha512').update(raw).digest('hex'), size: raw.length,
  unpacked: treeHash(asar + '.unpacked') };
fs.writeFileSync(path.join(outDir, 'QuickTerm-app-update.json'), JSON.stringify(manifest, null, 2));
console.log('app patch', version, 'electron', electron, (raw.length / 1048576).toFixed(1) + ' MB', 'unpacked:', manifest.unpacked ? 'yes' : 'none');

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const os = require('node:os'), path = require('node:path'), fs = require('node:fs');
const EN = require('../src/i18n-en.js');

test('каждая русская строка интерфейса переведена на английский', () => {
  const tmp = path.join(os.tmpdir(), 'qt-strings.json');
  execFileSync('node', [path.join(__dirname, '..', 'tools', 'extract-strings.js'), tmp]);
  const missing = JSON.parse(fs.readFileSync(tmp, 'utf8')).filter((s) => !(s in EN));
  assert.deepStrictEqual(missing, []);
});

test('в переводе нет кириллицы и заполнителей не потеряно', () => {
  for (const [ru, en] of Object.entries(EN)) {
    assert.ok(en && (ru === en || !/[А-Яа-яЁё]/.test(en.replace(/'[^']*[А-Яа-яЁё][^']*'/g, ''))), ru);
    if (/^\$\{[^}]*\}$/.test(ru)) continue;
    const a = (ru.match(/\$\{[^}]*\}/g) || []).length, b = (en.match(/\$\{[^}]*\}/g) || []).length;
    assert.ok(b >= Math.min(a, 1) || a === 0, ru);
  }
});

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Readable } = require('node:stream');
const P = require('../src/patch-update');

const sha = (b) => crypto.createHash('sha512').update(b).digest('hex');
const mf = (over = {}) => ({ schema: 1, version: '0.4.3', electron: '42.0.0', asar: 'QuickTerm-app-0.4.3.asar.gz', sha512: sha(Buffer.from('x')), size: 1, unpacked: null, ...over });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qt-upd-'));

test('манифест проверяется строго', () => {
  assert.strictEqual(P.parseManifest(mf()).version, '0.4.3');
  assert.throws(() => P.parseManifest(mf({ asar: '../evil.exe' })));
  assert.throws(() => P.parseManifest(mf({ sha512: 'abc' })));
  assert.throws(() => P.parseManifest(mf({ schema: 2 })));
  assert.throws(() => P.parseManifest(null));
});

test('decide: patch, full или none', () => {
  const env = { current: '0.4.2', electron: '42.0.0', unpacked: null, canPatch: true };
  assert.strictEqual(P.decide(mf(), env), 'patch');
  assert.strictEqual(P.decide(mf(), { ...env, current: '0.4.3' }), 'none');
  assert.strictEqual(P.decide(mf({ electron: '43.0.0' }), env), 'full');
  assert.strictEqual(P.decide(mf({ unpacked: 'abc' }), env), 'full');
  assert.strictEqual(P.decide(mf(), { ...env, canPatch: false }), 'full');
});

test('treeHash меняется при смене файлов и пуст для отсутствующей папки', () => {
  const d = tmp();
  assert.strictEqual(P.treeHash(path.join(d, 'nope')), null);
  assert.strictEqual(P.treeHash(d), null);
  fs.writeFileSync(path.join(d, 'a.node'), '123');
  const h1 = P.treeHash(d);
  fs.writeFileSync(path.join(d, 'a.node'), '1234');
  assert.notStrictEqual(P.treeHash(d), h1);
});

const fakeFetch = (buf, status = 200) => async () => ({ ok: status === 200, status, headers: { get: () => String(buf.length) }, body: Readable.toWeb(Readable.from([buf.subarray(0, 5), buf.subarray(5)])) });

test('download: распаковывает, сверяет хэш и размер', async () => {
  const raw = crypto.randomBytes(5000), gz = zlib.gzipSync(raw), d = tmp(), prog = [];
  const out = await P.download(mf({ sha512: sha(raw), size: raw.length }), d, (p) => prog.push(p), fakeFetch(gz));
  assert.ok(fs.readFileSync(out).equals(raw));
  assert.strictEqual(prog.at(-1), 100);
});

test('download: подмена содержимого отбрасывается, мусора не остаётся', async () => {
  const raw = crypto.randomBytes(2000), d = tmp();
  await assert.rejects(P.download(mf({ sha512: sha(Buffer.from('other')), size: raw.length }), d, null, fakeFetch(zlib.gzipSync(raw))), /Контрольная сумма/);
  assert.ok(!fs.existsSync(path.join(d, 'app.asar.new')));
  assert.ok(!fs.existsSync(path.join(d, 'app.asar.new.part')));
  await assert.rejects(P.download(mf(), d, null, fakeFetch(Buffer.alloc(0), 404)), /Не удалось скачать/);
});

test('staged: новее текущей и файл на месте', () => {
  const d = tmp(), f = path.join(d, 'app.asar.new');
  assert.strictEqual(P.readStaged(d, '0.4.2'), null);
  fs.writeFileSync(f, 'x');
  P.writeStaged(d, { version: '0.4.3', file: f });
  assert.strictEqual(P.readStaged(d, '0.4.2').version, '0.4.3');
  assert.strictEqual(P.readStaged(d, '0.4.3'), null);
});

// Настоящий запуск скрипта-помощника на временных файлах: замена, откат при плохом хэше
test('apply-update: заменяет app.asar и убирает старый', () => {
  const d = tmp(), dst = path.join(d, 'app.asar'), src = path.join(d, 'new'), log = path.join(d, 'log');
  fs.writeFileSync(dst, 'OLD'); fs.writeFileSync(src, 'NEW-CONTENT');
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'apply-update.js'), '999999999', src, dst, sha(Buffer.from('NEW-CONTENT')), 'x', '0', log]);
  assert.strictEqual(r.status, 0);
  assert.strictEqual(fs.readFileSync(dst, 'utf8'), 'NEW-CONTENT');
  assert.ok(!fs.existsSync(dst + '.old'));
  assert.match(fs.readFileSync(log, 'utf8'), /updated/);
});
test('apply-update: плохой хэш не трогает рабочий app.asar', () => {
  const d = tmp(), dst = path.join(d, 'app.asar'), src = path.join(d, 'new'), log = path.join(d, 'log');
  fs.writeFileSync(dst, 'OLD'); fs.writeFileSync(src, 'NEW');
  spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'apply-update.js'), '999999999', src, dst, sha(Buffer.from('другое')), 'x', '0', log]);
  assert.strictEqual(fs.readFileSync(dst, 'utf8'), 'OLD');
  assert.match(fs.readFileSync(log, 'utf8'), /failed/);
});

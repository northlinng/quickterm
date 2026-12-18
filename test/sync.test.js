'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const sync = require('../src/sync');

// Тест-векторы из docs/SYNC.md (посчитаны независимой реализацией на Python)
const VEC = {
  entropy: Buffer.from([...Array(11).keys()]),
  phrase: 'abandon-amount-liar-amount-expire-adjust-cage-candy',
  topic: 'qtsync-866a13b3ba81c2591d409932000e001f',
  key: '588641d059286a517675fcb89b190aab2c30150d29351331f3ed2b07e75411f0',
};

test('список слов совпадает с BIP-39 English', () => {
  const raw = fs.readFileSync(path.join(__dirname, '../src/sync/wordlist-en.txt'));
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), '2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda');
  assert.equal(sync.WORDS.length, 2048);
});

test('вектор: энтропия → слова → адрес и ключ', () => {
  assert.equal(sync.entropyToWords(VEC.entropy).join('-'), VEC.phrase);
  const d = sync.derive(VEC.entropy);
  assert.equal(d.topic, VEC.topic);
  assert.equal(d.key.toString('hex'), VEC.key);
});

test('слова ↔ энтропия, случайные', () => {
  for (let i = 0; i < 200; i++) {
    const e = sync.newEntropy();
    assert.deepEqual(sync.wordsToEntropy(sync.entropyToWords(e)), e);
  }
});

test('разбор фразы: пробелы, регистр, префиксы из 4 букв', () => {
  assert.deepEqual(sync.parsePhrase(VEC.phrase).entropy, VEC.entropy);
  assert.deepEqual(sync.parsePhrase('  Abandon amount, LIAR amount expire adjust cage candy ').entropy, VEC.entropy);
  assert.deepEqual(sync.parsePhrase('aban-amou-liar-amou-expi-adju-cage-cand').entropy, VEC.entropy);
  assert.throws(() => sync.parsePhrase('abandon amount'), /8 слов/);
  assert.throws(() => sync.parsePhrase('abandon amount liar amount expire adjust cage candyy'), /нет в списке/);
  assert.throws(() => sync.parsePhrase('abandon amount liar amount expire adjust cage cag'), /нет в списке/); // короче 4 букв и не целое слово
});

test('шифрование: круг, подмена, чужой ключ', () => {
  const key = sync.derive(VEC.entropy).key;
  const obj = { a: 1, b: 'привет' };
  const blob = sync.seal(key, obj);
  assert.deepEqual(sync.open(key, blob), obj);
  const bad = Buffer.from(blob); bad[20] ^= 1;
  assert.throws(() => sync.open(key, bad), /Не удалось расшифровать/);
  assert.throws(() => sync.open(sync.derive(sync.newEntropy()).key, blob), /Не удалось расшифровать/);
  assert.throws(() => sync.open(key, Buffer.from([2, ...blob.subarray(1)])), /формат/);
});

test('сообщения: размер, порядок, выбор свежей полной передачи', () => {
  const blob = crypto.randomBytes(20000);
  const msgs = sync.toMessages(blob, 'aaaaaaaa');
  assert.ok(msgs.length > 1);
  for (const m of msgs) assert.ok(Buffer.byteLength(m) < 4096);
  const shuffled = [...msgs].reverse().map((message, i) => ({ id: String(i), time: 100, message }));
  assert.deepEqual(sync.fromMessages(shuffled), blob);

  // более свежая, но неполная передача игнорируется; более свежая полная побеждает
  const other = crypto.randomBytes(5000);
  const partial = sync.toMessages(crypto.randomBytes(9000), 'bbbbbbbb').slice(1).map((message) => ({ time: 300, message }));
  const newer = sync.toMessages(other, 'cccccccc').map((message) => ({ time: 200, message }));
  const old = msgs.map((message) => ({ time: 100, message }));
  assert.deepEqual(sync.fromMessages([...old, ...partial, ...newer]), other);
  assert.equal(sync.fromMessages([{ message: 'мусор' }, { message: 'qt1:zzzzzzzz:1/1:abc' }]), null);
});

test('круг через память: отправил, получил', async () => {
  const tr = sync.memoryTransport();
  const bundle = { v: 1, hello: 'мир', big: 'x'.repeat(10000) };
  const { phrase } = await sync.send(bundle, tr);
  assert.equal(phrase.split('-').length, 8);
  assert.deepEqual(await sync.receive(phrase, tr, { tries: 1 }), bundle);
  // другая фраза ничего не находит
  await assert.rejects(sync.receive(sync.entropyToWords(sync.newEntropy()).join(' '), tr, { tries: 1 }), /ничего не нашлось/);
  // видны только зашифрованные данные
  const stored = JSON.stringify([...tr.topics.values()]);
  assert.ok(!stored.includes('мир') && !stored.includes('hello'));
});

// Мини-сервер, повторяющий нужные методы ntfy
function fakeNtfy() {
  const topics = new Map();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const [, topic, tail] = u.pathname.split('/');
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        if (Buffer.byteLength(body) > 4096) { res.statusCode = 400; return res.end('{}'); }
        const list = topics.get(topic) || [];
        list.push({ id: crypto.randomBytes(6).toString('hex'), time: Math.floor(Date.now() / 1000), event: 'message', topic, message: body });
        topics.set(topic, list);
        res.end('{}');
      });
    } else if (req.method === 'GET' && tail === 'json' && u.searchParams.get('poll') === '1') {
      const lines = [{ id: 'o', time: 1, event: 'open', topic }, ...(topics.get(topic) || [])];
      res.end(lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    } else { res.statusCode = 404; res.end(); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

test('транспорт ntfy: круг через HTTP', async () => {
  const { server, url } = await fakeNtfy();
  try {
    const tr = sync.ntfy(url + '/');
    const bundle = { v: 1, data: crypto.randomBytes(9000).toString('base64') };
    const { phrase } = await sync.send(bundle, tr);
    assert.deepEqual(await sync.receive(phrase, tr, { tries: 1 }), bundle);
    await assert.rejects(sync.receive(sync.entropyToWords(sync.newEntropy()).join(' '), tr, { tries: 2, delayMs: 5 }), /ничего не нашлось/);
  } finally { server.close(); }
});

test('транспорт ntfy: ошибки сервера и адрес', async () => {
  assert.throws(() => sync.ntfy('ftp://x'), /https/);
  const tr = sync.ntfy('https://example.invalid', async () => ({ ok: false, status: 429 }));
  await assert.rejects(tr.put('t', ['m']), /лимит/);
  const tr2 = sync.ntfy('https://example.invalid', async () => ({ ok: false, status: 500 }));
  await assert.rejects(tr2.get('t'), /500/);
});

// --- Хранилище ---
const enc = (s) => 'enc:' + s;
const dec = (s) => { assert.ok(s.startsWith('enc:')); return s.slice(4); };
const store = () => ({
  hosts: [
    { id: 'h1', name: 'vps', host: '1.2.3.4', port: 22, user: 'root', secret: enc('pw1'), color: '#fff', group: 'Prod' },
    { id: 'h2', name: 'key', host: '5.6.7.8', user: 'me', keyId: 'k1' },
    { id: 'h3', name: 'file', host: '9.9.9.9', user: 'me', keyPath: 'C:\\keys\\id', secret: enc('phrase') },
  ],
  keys: [{ id: 'k1', name: 'main', type: 'ssh-ed25519', pub: 'ssh-ed25519 AAA', private: enc('PRIV'), passphrase: enc('pp') }],
  snippets: [{ title: 'up', cmd: 'apt update' }],
  rules: [{ id: 'r1', name: 'db', hostId: 'h1', type: 'local', srcPort: 1, dstHost: '127.0.0.1', dstPort: 2, active: true }],
  known: { '1.2.3.4:22': 'SHA256:aaa' },
});

test('пакет: экспорт не содержит чужих полей и локальных путей', () => {
  const { bundle, counts, keyFileHosts } = sync.exportBundle(store(), dec);
  assert.equal(bundle.hosts[0].password, 'pw1');
  assert.ok(!('secret' in bundle.hosts[0]));
  assert.ok(!('keyPath' in bundle.hosts[2]) && !('password' in bundle.hosts[2]));
  assert.equal(keyFileHosts, 1);
  assert.equal(bundle.keys[0].private, 'PRIV');
  assert.equal(bundle.keys[0].passphrase, 'pp');
  assert.ok(!('active' in bundle.rules[0]));
  assert.deepEqual(counts, { hosts: 3, keys: 1, snippets: 1, rules: 1, known: 1 });
});

test('пакет: полный круг на пустое устройство', () => {
  const { bundle } = sync.exportBundle(store(), dec);
  const empty = { hosts: [], keys: [], snippets: [], rules: [], known: {} };
  const { store: out, report } = sync.applyBundle(JSON.parse(JSON.stringify(bundle)), empty, enc);
  assert.equal(out.hosts[0].secret, 'enc:pw1');
  assert.equal(out.keys[0].private, 'enc:PRIV');
  assert.equal(out.keys[0].passphrase, 'enc:pp');
  assert.deepEqual(out.known, { '1.2.3.4:22': 'SHA256:aaa' });
  assert.equal(report.hosts.added, 3);
  assert.equal(report.known.added, 1);
});

test('слияние: по id, пришедшее побеждает, удалений нет, локальный отпечаток сохраняется', () => {
  const { bundle } = sync.exportBundle(store(), dec);
  bundle.hosts[0].name = 'vps-new';
  bundle.hosts[1].password = undefined;
  bundle.known['1.2.3.4:22'] = 'SHA256:CHANGED';
  bundle.known['new:22'] = 'SHA256:bbb';
  const local = {
    hosts: [
      { id: 'h1', name: 'old', host: '1.2.3.4', user: 'root' },
      { id: 'h2', name: 'key', host: '5.6.7.8', user: 'me', secret: enc('keep') },
      { id: 'h3', name: 'file', host: '9.9.9.9', user: 'me', keyPath: 'D:\\id' },
      { id: 'h9', name: 'only-local', host: 'l', user: 'u' },
    ],
    keys: [], snippets: [{ title: 'up', cmd: 'old' }, { title: 'zz', cmd: 'z' }], rules: [], known: { '1.2.3.4:22': 'SHA256:aaa-local' },
  };
  const { store: out, report } = sync.applyBundle(bundle, local, enc);
  assert.equal(out.hosts.length, 4);
  assert.equal(out.hosts[0].name, 'vps-new');
  assert.equal(out.hosts[1].secret, 'enc:keep');       // нет пароля в пакете: локальный не теряем
  assert.equal(out.hosts[2].keyPath, 'D:\\id');        // локальный путь к ключу сохраняется
  assert.equal(out.hosts[3].name, 'only-local');
  assert.deepEqual(out.snippets, [{ title: 'up', cmd: 'apt update' }, { title: 'zz', cmd: 'z' }]);
  assert.equal(out.known['1.2.3.4:22'], 'SHA256:aaa-local');
  assert.equal(out.known['new:22'], 'SHA256:bbb');
  assert.deepEqual(report.known, { added: 1, conflicts: 1 });
});

test('пакет: чужие поля не попадают в хранилище, битый пакет отклоняется', () => {
  const evil = {
    v: 1, snippets: [], rules: [], known: {},
    hosts: [{ id: 'x', name: 'n', host: 'h', secret: 'RAW', keyPath: '/etc/passwd', __proto__: { polluted: 1 }, extra: 1 }],
    keys: [{ id: 'k', private: 'P', secret: 'RAW', extra: 1 }],
  };
  const { store: out } = sync.applyBundle(evil, { hosts: [], keys: [], snippets: [], rules: [], known: {} }, enc);
  assert.deepEqual(Object.keys(out.hosts[0]).sort(), ['host', 'id', 'name']);
  assert.deepEqual(Object.keys(out.keys[0]).sort(), ['id', 'private']);
  assert.equal({}.polluted, undefined);
  const empty = { hosts: [], keys: [], snippets: [], rules: [], known: {} };
  assert.throws(() => sync.applyBundle({ v: 2 }, empty, enc), /другой версии/);
  assert.throws(() => sync.applyBundle({ v: 1, hosts: 'x', keys: [], snippets: [], rules: [], known: {} }, empty, enc), /повреждён/);
  assert.throws(() => sync.applyBundle({ v: 1, hosts: [{ id: 1 }], keys: [], snippets: [], rules: [], known: {} }, empty, enc), /повреждён/);
});

test('фикстура для iOS расшифровывается этим же кодом', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, '../ios/QuickTermTests/fixture.json'), 'utf8'));
  const { topic, key } = sync.derive(sync.parsePhrase(fx.phrase).entropy);
  assert.equal(topic, fx.topic);
  const events = fx.messages.map((message) => ({ time: 1, message }));
  assert.deepEqual(sync.open(key, sync.fromMessages(events)), fx.bundle);
  assert.ok(fx.messages.length > 1);
});

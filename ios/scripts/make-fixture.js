// Делает фикстуру для iOS-тестов совместимости: пакет, зашифрованный Node-реализацией (src/sync).
// Запуск: node ios/scripts/make-fixture.js
'use strict';
const fs = require('fs');
const path = require('path');
const sync = require('../../src/sync');

const bundle = {
  v: 1, created: 1766000000000,
  hosts: [
    { id: 'h1', name: 'vps', host: '203.0.113.7', port: '22', user: 'root', password: 'pa$$word-ü', color: '#e8722c', group: 'Prod', tags: 'web,db' },
    { id: 'h2', name: 'бэкап', host: 'backup.example.org', port: 2222, user: 'me', keyId: 'k1', startSnippet: 'up' },
    { id: 'h3', name: 'пустой порт', host: '198.51.100.9', port: '', user: 'x' },
  ],
  keys: [{ id: 'k1', name: 'main', type: 'ssh-ed25519', pub: 'ssh-ed25519 AAAAFAKE', private: '-----BEGIN FAKE KEY-----\nabc\n-----END FAKE KEY-----\n', passphrase: 'pp' }],
  snippets: [{ title: 'up', cmd: 'apt update && apt -y upgrade' }, { title: 'long', cmd: 'echo ' + 'x'.repeat(7000) }],
  rules: [{ id: 'r1', name: 'db', hostId: 'h1', type: 'local', srcPort: '5432', dstHost: '127.0.0.1', dstPort: 5432 }],
  known: { '203.0.113.7:22': 'SHA256:FAKEFINGERPRINT' },
};

const entropy = Buffer.from('0102030405060708090a0b', 'hex');
const { topic, key } = sync.derive(entropy);
const messages = sync.toMessages(sync.seal(key, bundle), '0a1b2c3d');
const out = { phrase: sync.entropyToWords(entropy).join('-'), topic, messages, bundle };
fs.writeFileSync(path.join(__dirname, '../QuickTermTests/fixture.json'), JSON.stringify(out, null, 1) + '\n');
console.log(out.phrase, topic, messages.length + ' сообщений');

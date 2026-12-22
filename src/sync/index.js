'use strict';
// Синхронизация хранилища между устройствами по фразе из 8 слов. Спецификация: docs/SYNC.md
// Модуль не зависит от Electron, поэтому его можно тестировать в чистом Node.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const WORDS = fs.readFileSync(path.join(__dirname, 'wordlist-en.txt'), 'utf8').trim().split(/\r?\n/).map(w => w.trim());
const WORD_INDEX = new Map(WORDS.map((w, i) => [w, i]));
const PHRASE_WORDS = 8;                         // 8 * 11 бит = 88 бит энтропии
const ENTROPY_BYTES = 11;
const SALT = Buffer.from('quickterm-sync-v1');
const AAD = Buffer.from('quickterm-sync-v1');
const CHUNK = 3000;                             // символов base64url в одном сообщении (лимит ntfy: 4096 байт)
const MAX_CHUNKS = 400;                         // около 1.2 МБ, больше не принимаем
const DEFAULT_SERVER = 'https://ntfy.sh';

// --- Фраза ---
const newEntropy = () => crypto.randomBytes(ENTROPY_BYTES);

function entropyToWords(entropy) {
  if (entropy.length !== ENTROPY_BYTES) throw new Error('Неверная длина энтропии');
  const n = BigInt('0x' + entropy.toString('hex'));
  return Array.from({ length: PHRASE_WORDS }, (_, i) => WORDS[Number((n >> BigInt(11 * (PHRASE_WORDS - 1 - i))) & 2047n)]);
}

function wordsToEntropy(words) {
  let n = 0n;
  for (const w of words) n = (n << 11n) | BigInt(WORD_INDEX.get(w));
  return Buffer.from(n.toString(16).padStart(ENTROPY_BYTES * 2, '0'), 'hex');
}

// Принимает слова через пробел, дефис или запятую. Достаточно первых 4 букв слова
function parsePhrase(text) {
  const parts = String(text || '').toLowerCase().split(/[\s,.;:_-]+/).filter(Boolean);
  if (parts.length !== PHRASE_WORDS) throw new Error(`Во фразе должно быть ${PHRASE_WORDS} слов, а у тебя ${parts.length}`);
  const words = parts.map((p) => {
    if (WORD_INDEX.has(p)) return p;
    const hit = p.length >= 4 ? WORDS.filter((w) => w.startsWith(p)) : [];
    if (hit.length !== 1) throw new Error(`Слова «${p}» нет в списке, проверь опечатку`);
    return hit[0];
  });
  return { words, entropy: wordsToEntropy(words) };
}

const hkdf = (entropy, info, len) => Buffer.from(crypto.hkdfSync('sha256', entropy, SALT, info, len));

function derive(entropy) {
  return { topic: 'qtsync-' + hkdf(entropy, 'id', 16).toString('hex'), key: hkdf(entropy, 'key', 32) };
}

// --- Шифрование: 0x01 | nonce(12) | шифртекст | тег(16) ---
function seal(key, obj) {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce);
  c.setAAD(AAD);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([Buffer.from([1]), nonce, ct, c.getAuthTag()]);
}

function open(key, blob) {
  if (blob.length < 1 + 12 + 16 || blob[0] !== 1) throw new Error('Неизвестный формат данных');
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, blob.subarray(1, 13));
    d.setAAD(AAD);
    d.setAuthTag(blob.subarray(blob.length - 16));
    return JSON.parse(Buffer.concat([d.update(blob.subarray(13, blob.length - 16)), d.final()]).toString('utf8'));
  } catch { throw new Error('Не удалось расшифровать: данные повреждены или фраза не та'); }
}

// --- Сообщения: qt1:<передача>:<номер>/<всего>:<кусок base64url> ---
function toMessages(blob, xfer = crypto.randomBytes(4).toString('hex')) {
  const b64 = blob.toString('base64url');
  const parts = b64.match(new RegExp(`.{1,${CHUNK}}`, 'g'));
  if (parts.length > MAX_CHUNKS) throw new Error('Данных слишком много для синхронизации');
  return parts.map((p, i) => `qt1:${xfer}:${i + 1}/${parts.length}:${p}`);
}

// Из кэша топика собирает самую свежую полную передачу. Лишние и битые сообщения пропускает
function fromMessages(events) {
  const groups = new Map();
  for (const e of events) {
    const m = /^qt1:([0-9a-f]{8}):(\d+)\/(\d+):([A-Za-z0-9_-]+)$/.exec(e.message || '');
    if (!m) continue;
    const [, xfer, i, n, data] = m;
    if (+n < 1 || +n > MAX_CHUNKS || +i < 1 || +i > +n) continue;
    const g = groups.get(xfer) || { n: +n, parts: new Map(), time: 0 };
    if (g.n !== +n) continue;
    g.parts.set(+i, data);
    g.time = Math.max(g.time, e.time || 0);
    groups.set(xfer, g);
  }
  const done = [...groups.values()].filter((g) => g.parts.size === g.n).sort((a, b) => b.time - a.time);
  if (!done.length) return null;
  return Buffer.from([...Array(done[0].n).keys()].map((k) => done[0].parts.get(k + 1)).join(''), 'base64url');
}

// --- Транспорт: ntfy (бесплатный, без аккаунта; адрес можно заменить на свой сервер) ---
function ntfy(server = DEFAULT_SERVER, fetchImpl = fetch) {
  const base = String(server || DEFAULT_SERVER).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/]+/.test(base)) throw new Error('Адрес сервера должен начинаться с https://');
  const check = (r) => {
    if (r.status === 429) throw new Error('Сервер просит подождать (лимит запросов). Попробуй через минуту');
    if (!r.ok) throw new Error(`Сервер ответил ${r.status}`);
    return r;
  };
  return {
    async put(topic, messages) {
      for (const body of messages) {
        check(await fetchImpl(`${base}/${topic}`, { method: 'POST', body, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
      }
    },
    async get(topic) {
      const text = await check(await fetchImpl(`${base}/${topic}/json?poll=1&since=all`)).text();
      return text.split('\n').filter(Boolean).flatMap((line) => {
        try { const e = JSON.parse(line); return e.event === 'message' ? [{ id: e.id, time: e.time, message: e.message }] : []; } catch { return []; }
      });
    },
  };
}

// Транспорт в памяти: для тестов
function memoryTransport() {
  const topics = new Map();
  return {
    topics,
    async put(topic, messages) {
      const list = topics.get(topic) || [];
      for (const message of messages) list.push({ id: String(list.length), time: Math.floor(Date.now() / 1000), message });
      topics.set(topic, list);
    },
    async get(topic) { return topics.get(topic) || []; },
  };
}

// --- Верхний уровень ---
async function send(bundle, transport) {
  const entropy = newEntropy();
  const { topic, key } = derive(entropy);
  await transport.put(topic, toMessages(seal(key, bundle)));
  return { phrase: entropyToWords(entropy).join('-') };
}

async function receive(phrase, transport, { tries = 3, delayMs = 2000 } = {}) {
  const { key, topic } = derive(parsePhrase(phrase).entropy);
  for (let t = 0; t < tries; t++) {
    const blob = fromMessages(await transport.get(topic));
    if (blob) return open(key, blob);
    if (t < tries - 1) await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error('По этой фразе ничего не нашлось. Проверь слова, нажато ли «Отправить» на первом устройстве и не прошло ли больше пары часов');
}

// --- Хранилище <-> пакет ---
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
const HOST_FIELDS = ['id', 'name', 'host', 'port', 'user', 'keyId', 'startSnippet', 'os', 'color', 'group', 'tags'];
const KEY_FIELDS = ['id', 'name', 'type', 'pub'];
const RULE_FIELDS = ['id', 'name', 'hostId', 'type', 'srcPort', 'dstHost', 'dstPort'];

// decrypt: расшифровка секрета локальным хранилищем (DPAPI). Секреты уходят только внутри зашифрованного пакета
function exportBundle(store, decrypt) {
  let keyFileHosts = 0;
  const hosts = store.hosts.map((h) => {
    const out = pick(h, HOST_FIELDS);
    if (h.keyPath) keyFileHosts++;               // путь к файлу ключа на другом устройстве не работает
    else if (h.secret) out.password = decrypt(h.secret);
    return out;
  });
  const keys = store.keys.map((k) => ({ ...pick(k, KEY_FIELDS), private: decrypt(k.private), passphrase: k.passphrase ? decrypt(k.passphrase) : undefined }));
  return {
    bundle: {
      v: 1, created: Date.now(), hosts, keys,
      snippets: store.snippets.map((s) => pick(s, ['title', 'cmd'])),
      rules: store.rules.map((r) => pick(r, RULE_FIELDS)),
      known: { ...store.known },
    },
    counts: { hosts: hosts.length, keys: keys.length, snippets: store.snippets.length, rules: store.rules.length, known: Object.keys(store.known).length },
    keyFileHosts,
  };
}

const isStr = (v) => typeof v === 'string';
function checkBundle(b) {
  if (!b || b.v !== 1) throw new Error('Пакет от другой версии QuickTerm, обнови приложение');
  for (const k of ['hosts', 'keys', 'snippets', 'rules']) if (!Array.isArray(b[k])) throw new Error('Пакет повреждён');
  if (!b.known || typeof b.known !== 'object' || Array.isArray(b.known)) throw new Error('Пакет повреждён');
  for (const h of b.hosts) if (!isStr(h.id) || !isStr(h.name) || !isStr(h.host)) throw new Error('Пакет повреждён: хост');
  for (const k of b.keys) if (!isStr(k.id) || !isStr(k.private)) throw new Error('Пакет повреждён: ключ');
}

const mergeBy = (local, incoming, same, fix) => {
  const out = [...local];
  let added = 0, updated = 0;
  for (const raw of incoming) {
    const i = out.findIndex((x) => same(x, raw));
    const item = fix(raw, out[i]);
    if (i >= 0) { out[i] = item; updated++; } else { out.push(item); added++; }
  }
  return { list: out, added, updated };
};

// encrypt: шифрование секрета локальным хранилищем. Совпавшие по id записи заменяются, удалений нет.
// Известные хосты: при расхождении отпечатка остаётся локальный (его меняет только человек в диалоге)
function applyBundle(bundle, local, encrypt) {
  checkBundle(bundle);
  const hosts = mergeBy(local.hosts, bundle.hosts, (a, b) => a.id === b.id, ({ password, ...h }, old) => {
    const rec = pick(h, HOST_FIELDS);
    const secret = isStr(password) && password ? encrypt(password) : old?.secret;
    return { ...rec, ...(secret ? { secret } : {}), ...(old?.keyPath && !rec.keyId ? { keyPath: old.keyPath } : {}) };
  });
  const keys = mergeBy(local.keys, bundle.keys, (a, b) => a.id === b.id, (k) => ({
    ...pick(k, KEY_FIELDS), private: encrypt(k.private), ...(isStr(k.passphrase) && k.passphrase ? { passphrase: encrypt(k.passphrase) } : {}),
  }));
  const snippets = mergeBy(local.snippets, bundle.snippets.filter((s) => isStr(s.title) && isStr(s.cmd)), (a, b) => a.title === b.title, (s) => pick(s, ['title', 'cmd']));
  const rules = mergeBy(local.rules, bundle.rules, (a, b) => a.id === b.id, (r) => pick(r, RULE_FIELDS));
  const known = { ...local.known };
  let knownAdded = 0, knownConflicts = 0;
  for (const [id, fp] of Object.entries(bundle.known)) {
    if (!isStr(fp)) continue;
    if (!(id in known)) { known[id] = fp; knownAdded++; } else if (known[id] !== fp) knownConflicts++;
  }
  return {
    store: { hosts: hosts.list, keys: keys.list, snippets: snippets.list, rules: rules.list, known },
    report: {
      hosts: { added: hosts.added, updated: hosts.updated }, keys: { added: keys.added, updated: keys.updated },
      snippets: { added: snippets.added, updated: snippets.updated }, rules: { added: rules.added, updated: rules.updated },
      known: { added: knownAdded, conflicts: knownConflicts },
    },
  };
}

module.exports = {
  WORDS, PHRASE_WORDS, DEFAULT_SERVER, newEntropy, entropyToWords, wordsToEntropy, parsePhrase, derive,
  seal, open, toMessages, fromMessages, ntfy, memoryTransport, send, receive, exportBundle, applyBundle,
};

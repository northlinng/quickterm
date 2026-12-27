'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/metrics');

const out = (cpu, rx, tx) => `L
cpu  ${cpu.join(' ')} 0 0 0 0
MemTotal:       16384000 kB
MemAvailable:    4096000 kB
SwapTotal:       2048000 kB
SwapFree:        2048000 kB
0.52 0.40 0.31 2/345 12345
93784.55
/dev/sda1 100000000 63000000 37000000 63% /
NET ${rx} ${tx}`;

test('первый опрос: процессора и сети ещё нет, остальное есть', () => {
  const r = M.parse(out([100, 0, 50, 800, 50], 1000, 500), null, 10_000);
  assert.equal(r.cpu, null);
  assert.equal(r.net, null);
  assert.equal(r.mem.pct, 75);
  assert.equal(r.mem.total, 16384000 * 1024);
  assert.deepEqual(r.load, [0.52, 0.4, 0.31]);
  assert.equal(r.uptime, 93784);
  assert.equal(r.disk.pct, 63);
  assert.equal(r.swap.used, 0);
});

test('второй опрос: проценты процессора и скорость сети по разнице', () => {
  const a = M.parse(out([100, 0, 50, 800, 50], 1000, 500), null, 10_000);
  const b = M.parse(out([200, 0, 100, 850, 50], 3048, 1524), a, 12_000);
  // всего +200 тиков, из них простоя +50: нагрузка 150/200 = 75%
  assert.equal(b.cpu, 75);
  assert.equal(Math.round(b.net.rx), 1024);
  assert.equal(Math.round(b.net.tx), 512);
});

test('не-Linux: только нагрузка и диск', () => {
  const r = M.parse(`O
 12:01  up 3 days, 2:11, 2 users, load averages: 1.20 1.10 0.95
/dev/disk1s1 244000000 120000000 100000000 55% /`);
  assert.deepEqual(r.load, [1.2, 1.1, 0.95]);
  assert.equal(r.disk.pct, 55);
  assert.equal(r.cpu, null);
});

test('мусор и пустой вывод не ломают разбор', () => {
  assert.equal(M.parse(''), null);
  assert.equal(M.parse('bash: sh: command not found'), null);
});

test('команда не содержит ничего, что может испортить оболочку пользователя', () => {
  assert.match(M.COMMAND, /^sh -c '/);
  assert.ok(!/[\r\n]/.test(M.COMMAND));
});

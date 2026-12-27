const test = require('node:test');
const assert = require('node:assert');
const AQ = require('../src/autoqt/index.js');

test('каждое правило узнаёт свои примеры', () => {
  const bad = [];
  for (const r of AQ.ERROR_RULES) {
    assert.ok(r.ex && r.ex.length, 'у правила ' + r.id + ' нет примеров');
    for (const ex of r.ex) for (const lang of ['ru', 'en']) {
      const res = AQ.explainError(ex, { os: 'ubuntu', lang });
      if (!res.ok || !res.items.some((i) => i.id === r.id)) bad.push(`${r.id} <- ${ex.slice(0, 50)}`);
    }
  }
  assert.deepStrictEqual([...new Set(bad)], []);
});

test('обычный вывод команд ошибкой не считается', () => {
  for (const ok of ['total 48\ndrwxr-xr-x 2 root root 4096 Dec 1 10:00 src\n-rw-r--r-- 1 root root 12 a.txt', 'Hello world', 'Filesystem Size Used Avail Use%\n/dev/vda 50G 12G 36G 25% /']) {
    assert.strictEqual(AQ.explainError(ok, { lang: 'en' }).ok, false, ok);
  }
});

test('порт берётся из текста, команды подставляют его', () => {
  const r = AQ.explainError('nginx: [emerg] bind() to 0.0.0.0:8081 failed (98: Address already in use)', { lang: 'ru' });
  assert.strictEqual(r.items[0].id, 'port-in-use');
  assert.match(r.items[0].why, /8081/);
  assert.deepStrictEqual(r.items[0].fixes.map((f) => f.cmd), ["sudo ss -ltnp 'sport = :8081'", 'sudo fuser -k 8081/tcp']);
  assert.strictEqual(r.items[0].fixes[1].risk, 1);
  const n = AQ.explainError('Error: listen EADDRINUSE: address already in use :::3000', { lang: 'en' });
  assert.match(n.items[0].fixes[0].cmd, /:3000'/);
});

test('command not found: пакет по ОС и по словарю', () => {
  const deb = AQ.explainError('bash: ifconfig: command not found', { os: 'debian', lang: 'en' });
  assert.strictEqual(deb.items[0].fixes[0].cmd, 'sudo apt install net-tools');
  const fed = AQ.explainError('bash: htop: command not found', { os: 'fedora', lang: 'en' });
  assert.strictEqual(fed.items[0].fixes[0].cmd, 'sudo dnf install htop');
  const z = AQ.explainError('zsh: command not found: docker', { os: 'ubuntu', lang: 'ru' });
  assert.match(z.items[0].fixes[0].cmd, /docker\.io/);
});

test('внешние значения в командах экранируются', () => {
  const r = AQ.explainError("cat: 'my file; rm -rf ~': No such file or directory", { lang: 'en' });
  const cmds = r.items[0].fixes.map((f) => f.cmd).join('\n');
  assert.ok(!/ rm -rf ~[^']/.test(cmds.replace(/'[^']*'/g, '')), cmds); // опасный текст остаётся внутри кавычек
});

test('ssh-keygen берётся из подсказки самого ssh', () => {
  const t = 'Offending ECDSA key in /home/u/.ssh/known_hosts:3\n  remove with:\n  ssh-keygen -f "/home/u/.ssh/known_hosts" -R "srv.example"\nHost key verification failed.';
  const r = AQ.explainError(t, { lang: 'en' });
  assert.strictEqual(r.items[0].id, 'host-key');
  assert.strictEqual(r.items[0].fixes[0].cmd, 'ssh-keygen -f /home/u/.ssh/known_hosts -R srv.example');
});

test('nginx: показывает место ошибки', () => {
  const r = AQ.explainError('nginx: [emerg] unknown directive "servr" in /etc/nginx/sites-enabled/app:12', { lang: 'en' });
  assert.strictEqual(r.items[0].fixes[0].cmd, "sed -n '9,15p' /etc/nginx/sites-enabled/app");
});

test('ANSI-цвета и пустой ввод', () => {
  const r = AQ.explainError('\x1b[31mError:\x1b[0m connect ECONNREFUSED 127.0.0.1:5432', { lang: 'en' });
  assert.strictEqual(r.items[0].id, 'refused');
  assert.strictEqual(AQ.explainError('   ', { lang: 'en' }).ok, false);
});

test('общие правила идут после точных', () => {
  const r = AQ.explainError("mkdir: cannot create directory '/var/www/a': Permission denied\nError: ENOSPC no space left on device", { lang: 'en' });
  assert.strictEqual(r.items.at(-1).id, 'perm-denied');
});

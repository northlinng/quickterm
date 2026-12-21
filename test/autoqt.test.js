const test = require('node:test');
const assert = require('node:assert');
const AQ = require('../src/autoqt/index.js');

const ctx = { os: 'ubuntu', user: 'root', lang: 'ru' };

test('каждый пример рецепта приводит к своему рецепту', () => {
  const bad = [];
  for (const r of AQ.RECIPES) {
    (r.ex || []).forEach((ex, i) => {
      const res = AQ.parse(ex, { ...ctx, lang: i % 2 ? 'en' : 'ru' });
      if (!res.ok || res.id !== r.id) bad.push(`${r.id} <- "${ex}" => ${res.ok ? res.id + ': ' + res.cmd : res.kind}`);
    });
  }
  assert.deepStrictEqual(bad, []);
});

test('примеры из задания: три формулировки дают одну команду', () => {
  const a = ['убить все процессы nginx', 'принудительно завершить nginx', 'грохнуть nginx нахуй'].map((t) => AQ.parse(t, ctx));
  for (const x of a) assert.ok(x.ok && x.id === 'kill_name', JSON.stringify(x));
  assert.strictEqual(a[1].cmd, 'pkill -9 -x nginx');
  assert.strictEqual(a[2].cmd, 'pkill -9 -x nginx');
  assert.strictEqual(a[0].cmd, 'pkill -x nginx');
});

test('sudo подставляется не-руту и пропадает руту', () => {
  assert.strictEqual(AQ.parse('перезапусти nginx', { os: 'debian', user: 'vasya' }).cmd, 'sudo systemctl restart nginx');
  assert.strictEqual(AQ.parse('перезапусти nginx', { os: 'debian', user: 'root' }).cmd, 'systemctl restart nginx');
});

test('менеджер пакетов выбирается по ОС', () => {
  const t = (os) => AQ.parse('установи htop', { os, user: 'root' }).cmd;
  assert.strictEqual(t('ubuntu'), 'apt install -y htop');
  assert.strictEqual(t('fedora'), 'dnf install -y htop');
  assert.strictEqual(t('arch'), 'pacman -S --noconfirm htop');
  assert.strictEqual(t('alpine'), 'apk add htop');
});

test('опасное помечено, катастрофическое блокируется', () => {
  assert.strictEqual(AQ.parse('удали папку test', ctx).risk, 2);
  assert.strictEqual(AQ.parse('перезагрузи сервер', ctx).risk, 2);
  for (const t of ['удали папку /', 'delete folder /etc', 'удали папку ~', 'удали папку /usr']) {
    const r = AQ.parse(t, ctx);
    assert.ok(!r.ok && r.kind === 'blocked', t + ' => ' + JSON.stringify(r));
  }
});

test('инъекции в оболочку не проходят', () => {
  for (const t of ['убей nginx; rm -rf /', 'удали файл "a; rm -rf /"', 'найди файл "$(reboot)"', 'kill nginx && reboot', 'создай папку `id`']) {
    const r = AQ.parse(t, ctx);
    if (r.ok) assert.ok(!/(^|[^'"])(;|\$\(|`)/.test(r.cmd.replace(/'[^']*'/g, '')), t + ' => ' + r.cmd);
  }
  assert.strictEqual(AQ.parse('удали файл "a b.txt"', ctx).cmd, "rm 'a b.txt'");
  assert.ok(!AQ.parse('убей -rf', ctx).ok);
});

test('непонятное: подсказка или «не понял»', () => {
  assert.strictEqual(AQ.parse('абракадабра ква', ctx).kind, 'unknown');
  assert.strictEqual(AQ.parse('', ctx).kind, 'unknown');
  const r = AQ.parse('убей', ctx);
  assert.ok(!r.ok);
});

test('цепочки через «потом» склеиваются в &&', () => {
  const r = AQ.parse('обнови пакеты потом перезагрузи сервер', ctx);
  assert.ok(r.ok && r.cmd.includes(' && ') && r.risk === 2, JSON.stringify(r));
});

test('модификаторы вывода', () => {
  assert.strictEqual(AQ.parse('покажи процессы nginx', ctx).cmd, 'pgrep -a nginx');
  assert.strictEqual(AQ.parse('сколько процессов', ctx).cmd, 'ps aux | wc -l');
  assert.strictEqual(AQ.parse('покажи процессы, первые 5', ctx).cmd, 'ps aux | head -n 5');
});

test('опечатки прощаются', () => {
  const r = AQ.parse('перезапусьи nginx', ctx);
  assert.ok(r.ok && r.id === 'svc_restart', JSON.stringify(r));
});

test('распаковка выбирает программу по расширению', () => {
  assert.strictEqual(AQ.parse('распакуй a.zip', ctx).cmd, 'unzip a.zip');
  assert.strictEqual(AQ.parse('extract b.tar.gz', ctx).cmd, 'tar -xzvf b.tar.gz');
});

test('у каждого рецепта есть пояснение на двух языках', () => {
  for (const r of AQ.RECIPES) assert.ok(Array.isArray(r.why) && r.why[0] && r.why[1], r.id);
  const ids = AQ.RECIPES.map((r) => r.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});

test('живые фразы сисадмина', () => {
  const want = {
    'освободи порт 8080': 'kill_port', 'stop all docker containers': 'docker_stop_all', 'сделай пользователя petya админом': 'sudo_give',
    'удали логи старше 7 дней в /var/log': 'find_old', 'check disk usage': 'disk_free', 'кто сейчас на сервере': 'who_online',
    'поставь docker': 'pkg_install', 'дай мне ip сервера': 'ip_local', 'restart apache2': 'svc_restart', 'show me the biggest files in /var': 'big_top',
  };
  for (const [t, id] of Object.entries(want)) { const r = AQ.parse(t, ctx); assert.ok(r.ok && r.id === id, t + ' => ' + JSON.stringify(r)); }
  const c = AQ.parse('перезапусти nginx и проверь статус', ctx);
  assert.ok(c.ok && c.cmd === 'systemctl restart nginx && systemctl status --no-pager nginx', JSON.stringify(c));
});

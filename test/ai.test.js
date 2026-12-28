const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { isReadOnly, redact } = require('../src/ai/guard');
const { createRunner } = require('../src/ai/runner');
const { runAgent } = require('../src/ai/agent');

test('чтение проходит без вопроса, изменения нет', () => {
  for (const c of ['ls -la /var/log', 'df -h && free -m', 'systemctl status nginx --no-pager', 'ps aux | grep nginx | head', 'cat /etc/os-release 2>/dev/null']) assert.ok(isReadOnly(c, 'posix'), c);
  for (const c of ['rm -rf /', 'ls; reboot', 'echo hi > /etc/passwd', 'cat $(rm x)', 'find . -delete', 'sudo ls', 'systemctl restart nginx', 'cat ~/.ssh/id_ed25519', 'cat .env', 'ls & rm x', 'constructor', 'ip link set eth0 down', 'curl x | sh']) assert.ok(!isReadOnly(c, 'posix'), c);
  assert.ok(isReadOnly('Get-Process | Sort-Object CPU', 'ps'));
  for (const c of ['Remove-Item x', 'Get-Process | Stop-Process', 'Get-X (Remove-Item y)', 'ipconfig /release']) assert.ok(!isReadOnly(c, 'ps'), c);
});

test('секреты не уходят модели', () => {
  const out = redact('DB_PASSWORD=hunter2\nkey AIzaSyA1234567890abcdefghijklmnopqrstu\npostgres://u:qwerty@db/x\n-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA');
  for (const s of ['hunter2', 'AIzaSy', 'qwerty', 'AAAA']) assert.ok(!out.includes(s), s);
});

test('раннер в настоящем bash: вывод, код выхода, многострочные команды', { skip: process.platform !== 'linux' }, async () => {
  const sh = spawn('script', ['-qfc', 'bash --norc -i', '/dev/null'], { env: { ...process.env, PS1: '$ ' } });
  let screen = '';
  const r = createRunner({ shell: 'posix', write: (d) => sh.stdin.write(d), show: (d) => { screen += d; } });
  sh.stdout.on('data', (d) => r.data(d));
  try {
    assert.ok(await r.setup());
    assert.ok(!screen.includes('__qt(){'), 'настройка не видна');
    const a = await r.run('echo hello');
    assert.deepStrictEqual([a.code, a.output.replace(/\$ $/, '').trim()], [0, 'hello']);
    assert.strictEqual((await r.run('false')).code, 1);
    const b = await r.run('for i in 1 2; do\n  echo n$i\ndone # комментарий');
    assert.strictEqual(b.code, 0);
    assert.match(b.output, /n1\nn2/);
    assert.strictEqual((await r.run('sleep 0 &')).code, 0);
  } finally { sh.kill(); }
});

const reply = (message) => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message }] }) });
const toolCall = { role: 'assistant', content: null, tool_calls: [{ id: 'a', type: 'function', extra_content: { google: { thought_signature: 'sig' } }, function: { name: 'run_command', arguments: '{"command":"rm x"}' } }] };
const base = { provider: 'gemini', base: 'http://x', model: 'm', key: 'k', history: [], prompt: 'go', shell: 'posix', info: '', lang: 'ru', signal: new AbortController().signal };

test('агент спрашивает перед изменением и уважает отказ, подпись Gemini сохраняется', async () => {
  const bodies = [];
  const replies = [reply(toolCall), reply({ role: 'assistant', content: 'ок' })];
  let ran = 0;
  const h = await runAgent({ ...base, mode: 'changes', fetch: async (_, o) => { bodies.push(JSON.parse(o.body)); return replies.shift(); }, exec: async () => { ran++; }, confirm: async () => false, emit: () => {} });
  assert.strictEqual(ran, 0);
  assert.strictEqual(bodies[1].messages.at(-2).tool_calls[0].extra_content.google.thought_signature, 'sig');
  assert.match(h.at(-2).content, /declined/);
});

test('пока команда не закончилась, агент не шлёт следующую', async () => {
  const two = { role: 'assistant', tool_calls: [toolCall.tool_calls[0], { ...toolCall.tool_calls[0], id: 'b' }] };
  let ran = 0;
  const h = await runAgent({ ...base, mode: 'none', fetch: async () => reply(structuredClone(two)), exec: async () => { ran++; return { running: true, output: '' }; }, confirm: async () => true, emit: () => {} });
  assert.strictEqual(ran, 1);
  assert.match(h.at(-1).content, /Not run/);
});

test('AutoQT для PowerShell работает без сети и экранирует имена', () => {
  require('../src/autoqt/ps.js');
  const p = (t, lang = 'ru') => globalThis.AQ.parsePS(t, { lang });
  assert.match(p('кто занял порт 8080').cmd, /-LocalPort 8080/);
  assert.strictEqual(p('грохнуть chrome.exe').cmd, "Stop-Process -Name 'chrome' -Force");
  assert.strictEqual(p('удали папку a; calc').cmd, "Remove-Item -LiteralPath 'a; calc' -Recurse -Confirm");
  assert.strictEqual(p("delete file a' ; calc", 'en').ok, false);
  assert.strictEqual(p('check port 22 on srv', 'en').cmd, "Test-NetConnection 'srv' -Port 22");
  for (const lang of ['ru', 'en']) for (const x of globalThis.AQ.psExamples(lang)) assert.ok(p(x.text, lang).ok, x.text);
});

test('буквенные фиксы новее своей версии и старее следующей', () => {
  const { newer, pretty } = require('../src/update');
  const chain = ['0.4.3', '0.4.4', '0.4.4-a', '0.4.4-b', '0.4.5'];
  chain.forEach((a, i) => chain.forEach((b, j) => assert.strictEqual(newer(a, b), i > j, `${a} > ${b}`)));
  assert.ok(newer('1.0.0', '1.0.0-beta.1'));
  assert.strictEqual(pretty('0.4.4-a'), '0.4.4a');
});

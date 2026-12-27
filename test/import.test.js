'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../src/import');
const C = require('../src/config-io');
const sync = require('../src/sync');

test('ssh_config: алиасы, Host *, IdentityFile с ~, шаблоны пропускаются', () => {
  const cfg = `
# comment
Host *
  User deploy
  ServerAliveInterval 30
Host web prod
  HostName 10.0.0.5
  Port 2222
  IdentityFile ~/.ssh/id_ed25519
Host *.internal !bad
  User nope
Host db fallback
  User root
Host bare
`;
  const r = I.parseSshConfig(cfg, '/home/me');
  const by = Object.fromEntries(r.map((h) => [h.name, h]));
  assert.deepEqual(Object.keys(by).sort(), ['bare', 'db', 'fallback', 'prod', 'web']);
  assert.equal(by.web.host, '10.0.0.5');
  assert.equal(by.web.port, 2222);
  assert.equal(by.web.user, 'deploy');
  assert.match(by.web.keyPath.replace(/\\/g, '/'), /^\/home\/me\/\.ssh\/id_ed25519$/);
  assert.equal(by.db.user, 'root');
  assert.equal(by.bare.host, 'bare');
  assert.equal(by.bare.port, 22);
});

test('PuTTY .reg: UTF-16, только ssh, имя декодируется, user@host', () => {
  const reg = `Windows Registry Editor Version 5.00\r
\r
[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\My%20Server]\r
"HostName"="root@example.com"\r
"Protocol"="ssh"\r
"PortNumber"=dword:000008ae\r
"PublicKeyFile"="C:\\\\keys\\\\a.ppk"\r
\r
[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Default%20Settings]\r
"HostName"=""\r
\r
[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\serial]\r
"Protocol"="serial"\r
"HostName"="COM1"\r
`;
  const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(reg, 'utf16le')]);
  const text = I.decodeText(buf);
  assert.equal(I.detect(text), 'putty');
  const r = I.parsePutty(text);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].name, r[0].host, r[0].user, r[0].port, r[0].keyPath], ['My Server', 'example.com', 'root', 2222, 'C:\\keys\\a.ppk']);
});

test('PuTTY на Linux: файл сессии', () => {
  const r = I.parsePuttyFile('home%20box', 'HostName=192.168.1.2\nPortNumber=22\nUserName=pi\nProtocol=ssh\n');
  assert.deepEqual([r[0].name, r[0].host, r[0].user], ['home box', '192.168.1.2', 'pi']);
});

test('WinSCP.ini: папки, протокол, пропуск FTP', () => {
  const ini = `[Configuration]\nFoo=1\n[Sessions\\Work%2FWeb%20One]\nHostName=h1\nUserName=u1\nPortNumber=2200\nFSProtocol=2\n[Sessions\\ftp]\nHostName=f\nFSProtocol=5\n[Sessions\\Default%20Settings]\nHostName=x\n`;
  const r = I.parseWinScp(ini);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].name, r[0].group, r[0].host, r[0].port], ['Web One', 'Work', 'h1', 2200]);
});

test('FileZilla: папки и только SFTP', () => {
  const xml = `<FileZilla3><Servers><Folder expanded="1">Клиенты<Server><Host>a.example</Host><Port>22</Port><Protocol>1</Protocol><User>bob</User><Name>Alpha &amp; Co</Name></Server>
<Server><Host>ftp.example</Host><Port>21</Port><Protocol>0</Protocol><User>x</User><Name>ftp</Name></Server></Folder>
<Server><Host>b.example</Host><Port>2200</Port><Protocol>1</Protocol><User>amy</User><Name>Beta</Name></Server></Servers></FileZilla3>`;
  assert.equal(I.detect(xml), 'filezilla');
  const r = I.parseFileZilla(xml);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].name, r[0].group, r[0].user], ['Alpha & Co', 'Клиенты', 'bob']);
  assert.deepEqual([r[1].name, r[1].group, r[1].port], ['Beta', 'FileZilla', 2200]);
});

test('MobaXterm: SSH и SFTP, группы', () => {
  const ini = `[Bookmarks]\nSubRep=\nImgNum=42\n[Bookmarks_1]\nSubRep=Prod\\EU\nImgNum=41\nweb=#109#0%1.2.3.4%2222%root%%-1%-1%\nrdp=#91#4%5.6.7.8%3389%x%\nfiles=#140#0%9.9.9.9%22%dev%\n`;
  const r = I.parseMoba(ini);
  assert.deepEqual(r.map((h) => [h.name, h.host, h.port, h.user, h.group]),
    [['web', '1.2.3.4', 2222, 'root', 'Prod / EU'], ['files', '9.9.9.9', 22, 'dev', 'Prod / EU']]);
});

test('CSV: разделители, кавычки, русские заголовки', () => {
  const r = I.parseCsv('Имя;Хост;Порт;Логин;Группа\n"Сервер; 1";10.1.1.1;2022;root;Дом\nbad;;;;\n');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].name, r[0].host, r[0].port, r[0].user, r[0].group], ['Сервер; 1', '10.1.1.1', 2022, 'root', 'Дом']);
  assert.equal(I.detect('name,hostname,user\na,b,c\n'), 'csv');
  assert.equal(I.detect('просто текст'), null);
});

test('дубликаты помечаются по user@host:port', () => {
  const found = [{ host: 'A.com', user: 'root', port: 22 }, { host: 'a.com', user: 'root', port: 22 }, { host: 'a.com', user: 'root', port: 2222 }];
  const r = I.markDuplicates(found, [{ host: 'a.com', user: 'root', port: 22 }]);
  assert.deepEqual(r.map((x) => x.dup), [true, true, false]);
});

const store = () => ({
  hosts: [{ id: 'h1', name: 'web', host: 'w.example', port: 22, user: 'root', secret: 'ENC(pw)', keyId: 'k1' }],
  keys: [{ id: 'k1', name: 'main', type: 'ssh-ed25519', pub: 'ssh-ed25519 AAAA', private: 'ENC(priv)' }],
  snippets: [{ title: 'up', cmd: 'uptime' }], rules: [], known: { 'w.example:22': 'SHA256:x' },
});
const dec = (s) => s.replace(/^ENC\((.*)\)$/, '$1');

test('файл настроек без пароля: секретов нет ни в каком виде', () => {
  const { text } = C.exportFile(store(), dec, '');
  assert.ok(!/pw|priv|AAAA/.test(text.replace('ssh-ed25519', '')));
  const b = C.importFile(text);
  assert.equal(b.hosts[0].host, 'w.example');
  assert.equal(b.keys.length, 0);
  assert.ok(!('password' in b.hosts[0]) && !('keyId' in b.hosts[0]));
});

test('файл настроек с паролем: шифруется, расшифровывается только верным паролем', () => {
  const { text } = C.exportFile(store(), dec, 'correct horse');
  assert.ok(!/w\.example|priv/.test(text));
  assert.throws(() => C.importFile(text), (e) => e.code === 'NEED_PASSWORD');
  assert.throws(() => C.importFile(text, 'wrong'), /Неверный пароль/);
  const b = C.importFile(text, 'correct horse');
  assert.equal(b.hosts[0].password, 'pw');
  assert.equal(b.keys[0].private, 'priv');
  // и пакет пригоден для обычного слияния
  const { store: merged, report } = sync.applyBundle(b, { hosts: [], keys: [], snippets: [], rules: [], known: {} }, (s) => 'ENC(' + s + ')');
  assert.equal(report.hosts.added, 1);
  assert.equal(merged.hosts[0].secret, 'ENC(pw)');
});

test('чужой JSON не принимается', () => {
  assert.throws(() => C.importFile('{"a":1}'), /не файл настроек/);
  assert.throws(() => C.importFile('мусор'), /не файл настроек/);
});

test('CSV в формате шаблона Termius', () => {
  const csv = 'Groups,Label,Tags,Hostname/IP,Protocol,Port,Username,Password\nProd,web1,a;b,10.0.0.5,ssh,2200,deploy,\n';
  const [h] = I.parseAny("csv", csv, "/home/x");
  assert.equal(h.host, '10.0.0.5'); assert.equal(h.port, 2200); assert.equal(h.user, 'deploy'); assert.equal(h.name, 'web1'); assert.equal(h.group, 'Prod');
});

'use strict';
// Импорт хостов из других программ. Всё здесь чистые функции без Electron: на вход текст файла, на выходе список
// {name, host, port, user, keyPath?, group?}. Пароли не переносим: у каждой программы свой способ их хранить.
const path = require('path');

const num = (v, d = 22) => { const n = parseInt(v, 10); return n > 0 && n < 65536 ? n : d; };
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const clean = (h) => {
  const out = { name: String(h.name || h.host).trim(), host: String(h.host || '').trim(), port: num(h.port), user: String(h.user || '').trim() };
  if (h.keyPath) out.keyPath = h.keyPath;
  if (h.group) out.group = h.group;
  if (h.tags) out.tags = h.tags;
  return out.host ? out : null;
};
const finish = (list) => list.map(clean).filter(Boolean);

// Текст файла из байтов: UTF-16 (так экспортирует реестр Windows) или UTF-8
function decodeText(buf) {
  if (typeof buf === 'string') return buf;
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

// --- OpenSSH: ~/.ssh/config ---
function parseSshConfig(text, home = '') {
  const blocks = []; // {pats:[], opts:{}}
  let cur = { pats: ['*'], opts: {} };
  blocks.push(cur);
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/^\s+/, '');
    if (!line || line[0] === '#') continue;
    const m = line.match(/^(\w+)(?:\s*=\s*|\s+)(.*?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].replace(/^"(.*)"$/, '$1');
    if (key === 'host') { cur = { pats: val.split(/\s+/).filter(Boolean), opts: {} }; blocks.push(cur); }
    else if (key === 'match') { cur = { pats: [], opts: {} }; blocks.push(cur); }
    else if (!(key in cur.opts)) cur.opts[key] = val;
  }
  const defaults = blocks.filter((b) => b.pats.length === 1 && b.pats[0] === '*').reduce((a, b) => ({ ...b.opts, ...a }), {});
  const expand = (p) => (p && /^~[\\/]/.test(p) && home ? path.join(home, p.slice(2)) : p);
  const out = [];
  for (const b of blocks) {
    for (const alias of b.pats) {
      if (/[*?!]/.test(alias)) continue;
      const o = { ...defaults, ...b.opts };
      out.push({ name: alias, host: o.hostname || alias, port: o.port, user: o.user, keyPath: expand(o.identityfile) });
    }
  }
  return finish(out);
}

// --- PuTTY: .reg-экспорт из реестра или файл сессии на Linux ---
function parseRegSections(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    const h = s.match(/^\[(.+)\]$/);
    if (h) { cur = { key: h[1], v: {} }; out.push(cur); continue; }
    const kv = cur && s.match(/^"((?:[^"\\]|\\.)*)"=(?:"((?:[^"\\]|\\.)*)"|dword:([0-9a-fA-F]{8}))/);
    if (kv) cur.v[kv[1]] = kv[3] !== undefined ? parseInt(kv[3], 16) : kv[2].replace(/\\\\/g, '\\').replace(/\\"/g, '"');
  }
  return out;
}
function puttyHost(name, v) {
  if (String(v.Protocol || 'ssh').toLowerCase() !== 'ssh') return null;
  let host = v.HostName || '', user = v.UserName || '';
  const at = host.lastIndexOf('@');
  if (at > 0) { if (!user) user = host.slice(0, at); host = host.slice(at + 1); }
  return { name: dec(name), host, port: v.PortNumber, user, keyPath: v.PublicKeyFile || undefined, group: 'PuTTY' };
}
function parsePutty(text) {
  const out = [];
  for (const s of parseRegSections(text)) {
    const m = s.key.match(/\\PuTTY\\Sessions\\([^\\]+)$/i);
    if (!m || /^Default(%20| )Settings$/i.test(m[1])) continue;
    const h = puttyHost(m[1], s.v);
    if (h) out.push(h);
  }
  return finish(out);
}
function parsePuttyFile(name, text) {
  const v = {};
  for (const l of String(text).split(/\r?\n/)) { const m = l.match(/^([^=]+)=(.*)$/); if (m) v[m[1]] = /^\d+$/.test(m[2]) && /Port/.test(m[1]) ? +m[2] : m[2]; }
  return finish([puttyHost(name, v)].filter(Boolean));
}

// --- WinSCP: WinSCP.ini ---
function parseWinScp(text) {
  const out = [];
  let cur = null;
  const push = () => {
    if (!cur || !cur.v.HostName) return;
    const proto = cur.v.FSProtocol;
    if (proto !== undefined && ![0, 1, 2].includes(+proto)) return; // FTP, WebDAV, S3 нам не подходят
    const full = dec(cur.name), i = full.lastIndexOf('/');
    out.push({ name: i >= 0 ? full.slice(i + 1) : full, host: cur.v.HostName, port: cur.v.PortNumber, user: cur.v.UserName, keyPath: cur.v.PublicKeyFile, group: i >= 0 ? full.slice(0, i) : 'WinSCP' });
  };
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    const h = s.match(/^\[Sessions\\(.+)\]$/i);
    if (h) { push(); cur = { name: h[1], v: {} }; continue; }
    if (s.startsWith('[')) { push(); cur = null; continue; }
    const kv = cur && s.match(/^([^=]+)=(.*)$/);
    if (kv) cur.v[kv[1]] = kv[2];
  }
  push();
  return finish(out.filter((x) => !/^Default(%20| )Settings$/i.test(x.name)));
}

// --- FileZilla: sitemanager.xml (только SFTP, Protocol=1) ---
const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function parseFileZilla(xml) {
  const out = [], folders = [];
  let srv = null;
  const rx = /<(\/?)(Folder|Server)\b[^>]*>|<(Host|Port|Protocol|User|Name|Keyfile)\b([^>]*)>([^<]*)<\/\3>/g;
  let m;
  while ((m = rx.exec(xml))) {
    if (m[2] === 'Folder') {
      if (m[1]) folders.pop();
      else { const t = /^([^<]*)/.exec(xml.slice(rx.lastIndex))[1]; folders.push(xmlText(t.trim())); }
    } else if (m[2] === 'Server') {
      if (!m[1]) srv = {};
      else { if (srv && srv.Protocol === '1') out.push({ name: srv.Name || srv.Host, host: srv.Host, port: srv.Port, user: srv.User, keyPath: srv.Keyfile, group: folders.filter(Boolean).join(' / ') || 'FileZilla' }); srv = null; }
    } else if (srv && m[3]) {
      const val = /encoding="base64"/.test(m[4]) ? Buffer.from(m[5], 'base64').toString('utf8') : xmlText(m[5]);
      srv[m[3]] = val;
    }
  }
  return finish(out);
}

// --- MobaXterm: MobaXterm.ini или .mxtsessions. Значение вида #109#0%host%port%user%... (109 = SSH, 140 = SFTP) ---
function parseMoba(text) {
  const out = [];
  let group = '';
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (/^\[Bookmarks/i.test(s)) { group = ''; continue; }
    if (s.startsWith('[')) { group = null; continue; }
    if (group === null) continue;
    const sub = s.match(/^SubRep=(.*)$/i);
    if (sub) { group = sub[1].replace(/\\/g, ' / '); continue; }
    const kv = s.match(/^([^=]+)=#(\d+)#(.*)$/);
    if (!kv || !['109', '140'].includes(kv[2])) continue;
    const f = kv[3].split('%');
    if (f[1]) out.push({ name: kv[1].trim(), host: f[1], port: f[2], user: f[3], group: group || 'MobaXterm' });
  }
  return finish(out);
}

// --- CSV с колонками host/user/port/name/group (разделитель , ; или табуляция) ---
function parseCsvRows(text) {
  const t = String(text).replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0];
  const d = [',', ';', '\t'].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const COLS = { name: /^(name|title|label|alias|session|имя|название)$/, host: /^(host|hostname|hostname\/ip|hostname or ip|address|ip address|ip|server|addr|хост|адрес)$/, port: /^(port|порт)$/,
  user: /^(user|username|login|логин|пользователь)$/, group: /^(groups?|folder|группа|папка)$/, tags: /^(tags?|теги?)$/ };
function parseCsv(text) {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const idx = {};
  rows[0].forEach((h, i) => { const k = Object.keys(COLS).find((c) => COLS[c].test(h.trim().toLowerCase())); if (k && !(k in idx)) idx[k] = i; });
  if (!('host' in idx)) return [];
  return finish(rows.slice(1).map((r) => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, (r[i] || '').trim()]))));
}

// Определяет формат по содержимому
function detect(text, fileName = '') {
  const t = String(text), n = fileName.toLowerCase();
  if (/^\s*\{[\s\S]*"format"\s*:\s*"quickterm-config"/.test(t)) return 'quickterm';
  if (/SimonTatham\\PuTTY\\Sessions/i.test(t)) return 'putty';
  if (/^\[Sessions\\/im.test(t)) return 'winscp';
  if (/<FileZilla3/i.test(t) || /<Servers>/i.test(t)) return 'filezilla';
  if (/^\[Bookmarks/im.test(t) || n.endsWith('.mxtsessions')) return 'moba';
  if (/^\s*Host\s+\S+/im.test(t) && !/,/.test(t.split(/\r?\n/, 1)[0])) return 'sshconfig';
  if (parseCsvRows(t)[0]?.some((h) => COLS.host.test(h.trim().toLowerCase()))) return 'csv';
  return null;
}
const PARSERS = { sshconfig: parseSshConfig, putty: parsePutty, winscp: parseWinScp, filezilla: parseFileZilla, moba: parseMoba, csv: parseCsv };
function parseAny(kind, text, home) {
  if (!PARSERS[kind]) throw new Error('Неизвестный формат файла');
  return PARSERS[kind](text, home);
}

// Помечает уже существующие хосты (по user@host:port), чтобы не плодить дубли
const sig = (h) => `${(h.user || '').toLowerCase()}@${String(h.host).toLowerCase()}:${h.port || 22}`;
function markDuplicates(found, existing) {
  const have = new Set(existing.map(sig));
  const seen = new Set();
  return found.map((h) => { const s = sig(h), dup = have.has(s) || seen.has(s); seen.add(s); return { ...h, dup }; });
}

module.exports = { decodeText, parseSshConfig, parsePutty, parsePuttyFile, parseWinScp, parseFileZilla, parseMoba, parseCsv, detect, parseAny, markDuplicates, sig };

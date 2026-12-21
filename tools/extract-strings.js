// Достаёт из исходников все строки с кириллицей: основа для словаря перевода (src/i18n-en.js)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src');
const out = new Map();
const add = (s, f) => { s = s.trim(); if (/[А-Яа-яЁё]/.test(s) && s.length) { if (!out.has(s)) out.set(s, new Set()); out.get(s).add(f); } };
for (const f of fs.readdirSync(dir)) {
  if (!/\.(js|html)$/.test(f) || /^(i18n|autoqt)/.test(f)) continue;
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  if (f.endsWith('.html')) {
    for (const m of src.matchAll(/>([^<>]*[А-Яа-яЁё][^<>]*)</g)) add(m[1].replace(/\s+/g, ' '), f);
    for (const m of src.matchAll(/(?:title|placeholder|aria-label|alt)="([^"]*[А-Яа-яЁё][^"]*)"/g)) add(m[1], f);
    continue;
  }
  for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) add((m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'").replace(/\\n/g, '\n'), f);
}
const list = [...out.keys()].sort();
fs.writeFileSync(process.argv[2] || '/tmp/strings.json', JSON.stringify(list, null, 1));
console.log(list.length, 'строк');

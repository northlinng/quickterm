// Перевод интерфейса. Тексты в исходниках русские; при языке English каждая строка на экране заменяется по словарю i18n-en.js.
// Подмена идёт по DOM (текст, title, placeholder, aria-label), поэтому работает и для плашек, диалогов и всего, что рисуется позже.
function curLang() {
  let l = 'auto';
  try { l = JSON.parse(localStorage.getItem('qt-prefs') || '{}').lang || 'auto'; } catch {}
  if (l === 'ru' || l === 'en') return l;
  return /^(ru|uk|be|kk)/i.test(navigator.language || '') ? 'ru' : 'en';
}
const LANG = curLang();
document.documentElement.lang = LANG;

const T = (() => {
  if (LANG !== 'en' || typeof I18N_EN === 'undefined') return (s) => s;
  const exact = new Map(), rules = [], prefixes = [];
  const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  for (const [ru, en] of Object.entries(I18N_EN)) {
    const ph = [...ru.matchAll(/\$\{([^}]*)\}/g)];
    if (!ph.length) { exact.set(ru, en); if (ru.length >= 4) prefixes.push([ru, en]); continue; }
    if (/[?:]|\bnull\b/.test(ph.map((m) => m[1]).join('')) && /\?/.test(ph.map((m) => m[1]).join(''))) continue; // выражения с условиями разбирает таблица ниже
    const names = ph.map((m) => m[1]);
    const rx = new RegExp('^' + ru.split(/\$\{[^}]*\}/).map(esc).join('(.+?)') + '$');
    rules.push([rx, (m) => en.replace(/\$\{([^}]*)\}/g, (_, e) => { const i = names.indexOf(e); return i < 0 ? '' : m[i + 1]; })]);
  }
  rules.push([/^(\d+) (?:папка|папки|папок) · (\d+) (?:файл|файла|файлов)$/, (m) => `${m[1]} ${m[1] === '1' ? 'folder' : 'folders'} · ${m[2]} ${m[2] === '1' ? 'file' : 'files'}`]);
  rules.push([/^Известные хосты: новых (\d+)(?:, с другим отпечатком \(останутся ваши\): (\d+))?$/, (m) => `Known hosts: ${m[1]} new` + (m[2] ? `, with a different fingerprint (yours are kept): ${m[2]}` : '')]);
  rules.push([/^(.*) · лицензия MIT$/, (m) => `${m[1]} · MIT license`]);
  rules.push([/^node-pty: (есть|нет)$/, (m) => `node-pty: ${m[1] === 'есть' ? 'yes' : 'no'}`]);
  prefixes.sort((a, b) => b[0].length - a[0].length);
  const HAS = /[А-Яа-яЁё]/;
  const tr = (s) => {
    if (!HAS.test(s)) return s;
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0], core = s.trim();
    if (!core) return s;
    let out = exact.get(core);
    if (out == null) for (const [rx, f] of rules) { const m = core.match(rx); if (m) { out = f(m); break; } }
    if (out == null) {
      for (const [k, v] of prefixes) {
        if (core.startsWith(k) && !/[A-Za-zА-Яа-я]/.test(core[k.length] || ' ')) { out = v + (/[\s:]$/.test(k) ? '' : '') + tr(core.slice(k.length)); break; }
      }
    }
    return out == null ? s : lead + out + tail;
  };
  return tr;
})();

if (LANG === 'en') {
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  const skip = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return !e || e.closest('.xterm,.aq,script,style,textarea,[data-noi18n]'); };
  const walk = (root) => {
    if (root.nodeType === 3) { if (!skip(root)) { const v = T(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; } return; }
    if (root.nodeType !== 1 || skip(root)) return;
    for (const a of ATTRS) if (root.hasAttribute(a)) { const v = T(root.getAttribute(a)); if (v !== root.getAttribute(a)) root.setAttribute(a, v); }
    for (const c of root.childNodes) walk(c);
  };
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') walk(m.target);
      else if (m.type === 'attributes') walk(m.target);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  document.addEventListener('DOMContentLoaded', () => walk(document.body));
  window.addEventListener('load', () => walk(document.body));
}

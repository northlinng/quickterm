// Ченджлог внутри приложения: «Что нового» после обновления и по кнопке в «О программе».
const md = (text) => {
  const frag = document.createDocumentFragment();
  const inline = (s, parent) => {
    const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.append(s.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('**')) parent.append(el('b', '', tok.slice(2, -2)));
      else if (tok.startsWith('`')) parent.append(el('code', '', tok.slice(1, -1)));
      else {
        const [, label, url] = /\[([^\]]+)\]\(([^)]+)\)/.exec(tok);
        const a = el('a', '', label);
        a.href = '#';
        a.onclick = (e) => { e.preventDefault(); if (/^https:\/\//.test(url)) qt.openUrl(url); };
        parent.append(a);
      }
      last = m.index + tok.length;
    }
    if (last < s.length) parent.append(s.slice(last));
  };
  let ul = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (li) { if (!ul) { ul = el('ul'); frag.append(ul); } const n = el('li'); inline(li[1], n); ul.append(n); continue; }
    ul = null;
    if (!line.trim()) continue;
    const h = /^#{3,}\s+(.*)$/.exec(line);
    if (h) { frag.append(el('h5', '', h[1])); continue; }
    const p = el('p'); inline(line, p); frag.append(p);
  }
  return frag;
};

// Делит файл на разделы «## 0.4.3 — Название»
function parseChangelog(text) {
  const out = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^##\s+v?(\d+\.\d+\.\d+[a-z]?)\s*(?:[—–-]\s*(.*))?$/.exec(line);
    if (m) { cur = { version: m[1], title: (m[2] || '').trim(), body: [] }; out.push(cur); } else if (cur) cur.body.push(line);
  }
  return out.map((s) => ({ ...s, body: s.body.join('\n').trim() }));
}

async function showNews(manual) {
  let text = '';
  try { text = await qt.changelog(LANG); } catch {}
  const list = parseChangelog(text || '');
  if (!list.length) { if (manual) status('Список изменений недоступен'); return; }
  const d = el('dialog', 'news'), head = el('div', 'newshead'), body = el('div', 'newsbody'), foot = el('div', 'row end');
  const cur = VERSION || list[0].version;
  head.append(el('h3', '', 'Что нового'), el('small', '', 'QuickTerm ' + cur));
  const shown = manual ? list.slice(0, 8) : list.filter((s) => s.version === cur).concat(list.filter((s) => s.version !== cur)).slice(0, 1);
  shown.forEach((s, i) => {
    const sec = el('section', 'newssec');
    const h = el('h4');
    h.append(el('span', 'ver', s.version), s.title ? el('span', 't', s.title) : '');
    sec.append(h, md(s.body));
    if (manual && i > 0) { sec.classList.add('old'); }
    body.append(sec);
  });
  foot.append(button('GitHub', () => qt.openUrl(REPO_URL + '/releases'), '', '', 'link'), el('span', 'grow'), button('Понятно', () => d.close(), 'primary'));
  d.append(head, body, foot);
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

// После обновления показываем список изменений один раз. На первой установке молчим
async function newsOnStart() {
  let v = '';
  try { v = await qt.version(); VERSION = v; } catch { return; }
  let seen = null;
  try { seen = localStorage.getItem('qt-seen'); localStorage.setItem('qt-seen', v); } catch { return; }
  if (seen && seen !== v) setTimeout(() => showNews(false), 1200);
}
newsOnStart();

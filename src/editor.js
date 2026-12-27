// Простой редактор файлов для SFTP: открывается и для файлов сервера, и для локальных
// Файлы, которые разумно открывать двойным щелчком: код, конфиги, текст, файлы без расширения и «скрытые» (.bashrc, .env)
const NOT_TEXT = /\.(pdf|docx?|odt|rtf)$/i;
function looksEditable(f) {
  if (f.dir || f.size > 2 * 1024 * 1024 || NOT_TEXT.test(f.name)) return false;
  if (!/\.[a-z0-9]+$/i.test(f.name) || f.name.startsWith('.')) return true;
  return ['code', 'cog', 'fileText'].includes(kindOf(f).icon);
}

let edBox = null;
function buildEditor() {
  const d = el('dialog', 'editor');
  const head = el('div', 'ed-head'), name = el('b', 'ed-name'), where = el('small', 'ed-where'), dirty = el('span', 'ed-dirty', 'не сохранено');
  const find = el('div', 'ed-find'), findIn = el('input'), findInfo = el('small', 'ed-fi');
  findIn.placeholder = 'Найти в файле';
  findIn.spellcheck = false;
  find.hidden = true;
  find.append(findIn, findInfo, button('', () => closeFind(), '', 'Закрыть поиск', 'x'));
  const save = button('Сохранить', () => doSave(), 'primary', 'Сохранить (Ctrl+S)', 'save');
  head.append(el('div', 'ed-title'), el('span', 'grow'), dirty, find, save, button('', () => tryClose(), '', 'Закрыть (Esc)', 'x'));
  head.firstChild.append(name, where);
  const body = el('div', 'ed-body'), gut = el('pre', 'ed-gut'), ta = el('textarea', 'ed-text');
  ta.spellcheck = false;
  ta.wrap = 'off';
  ta.setAttribute('autocapitalize', 'off');
  body.append(gut, ta);
  const foot = el('div', 'ed-foot'), pos = el('span'), meta = el('span');
  foot.append(pos, el('span', 'grow'), meta);
  d.append(head, body, foot);
  document.body.append(d);

  const st = { host: '', dir: '', name: '', saved: '', info: null, busy: false };
  const lines = () => ta.value.split('\n').length;
  const drawGut = () => { const n = lines(); gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); gut.style.width = Math.max(3, String(n).length + 1) + 'ch'; };
  const drawPos = () => {
    const before = ta.value.slice(0, ta.selectionStart), ln = before.split('\n');
    { const row = ln.length, col = ln.at(-1).length + 1; pos.textContent = `Строка ${row}, столбец ${col}`; }
    { const n = lines(), eol = st.info?.eol === 'crlf' ? 'CRLF' : 'LF'; meta.textContent = `${n} стр. · ${eol} · UTF-8`; }
  };
  const mark = () => { dirty.hidden = ta.value === st.saved; d.classList.toggle('dirty', !dirty.hidden); };
  ta.oninput = () => { drawGut(); drawPos(); mark(); };
  ta.onscroll = () => { gut.scrollTop = ta.scrollTop; };
  ta.onkeyup = ta.onclick = drawPos;
  async function doSave() {
    if (st.busy) return;
    st.busy = true;
    try {
      const r = await qt.writeFile(st.host, st.dir, st.name, ta.value, { eol: st.info.eol, bom: st.info.bom, mtime: st.info.mtime });
      if (r == null) return status('Не сохранено');
      st.info.mtime = r; st.saved = ta.value; mark();
      status('Сохранено: ' + st.name);
      d.classList.add('saved'); setTimeout(() => d.classList.remove('saved'), 700);
    } catch (e) { toast({ kind: 'err', title: 'Не удалось сохранить', text: cleanErr(e), timeout: 7000 }); } finally { st.busy = false; }
  }
  async function tryClose() {
    if (ta.value !== st.saved && !(await ask('Закрыть без сохранения?', []))) return;
    d.close();
  }
  // Поиск: Enter следующее, Shift+Enter предыдущее
  let last = -1;
  function findNext(back) {
    const q = findIn.value;
    if (!q) { findInfo.textContent = ''; return; }
    const hay = ta.value.toLowerCase(), needle = q.toLowerCase();
    let i = back ? hay.lastIndexOf(needle, Math.max(0, ta.selectionStart - 1)) : hay.indexOf(needle, ta.selectionEnd);
    if (i < 0) i = back ? hay.lastIndexOf(needle) : hay.indexOf(needle);
    if (i < 0) { findInfo.textContent = 'нет совпадений'; return; }
    const total = hay.split(needle).length - 1;
    findInfo.textContent = total + ' совп.';
    ta.focus();
    ta.setSelectionRange(i, i + q.length);
    const line = ta.value.slice(0, i).split('\n').length - 1, lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    ta.scrollTop = Math.max(0, line * lh - ta.clientHeight / 2);
    findIn.focus();
    drawPos();
  }
  function openFind() { find.hidden = false; const s = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (s && !s.includes('\n')) findIn.value = s; findIn.focus(); findIn.select(); }
  function closeFind() { find.hidden = true; ta.focus(); }
  findIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } };
  findIn.oninput = () => { ta.setSelectionRange(ta.selectionStart, ta.selectionStart); findNext(false); };
  d.addEventListener('keydown', (e) => {
    if (MOD(e) && e.code === 'KeyS') { e.preventDefault(); doSave(); }
    else if (MOD(e) && e.code === 'KeyF') { e.preventDefault(); openFind(); }
    else if (e.key === 'F3') { e.preventDefault(); if (find.hidden) openFind(); else findNext(e.shiftKey); }
    else if (e.key === 'Tab' && e.target === ta && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); }
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); if (!find.hidden && document.activeElement === findIn) return; tryClose(); });
  d.addEventListener('close', () => { ta.value = ''; gut.textContent = ''; });
  return {
    async open(host, dir, nm, title) {
      const info = await qt.readFile(host, dir, nm);
      Object.assign(st, { host, dir, name: nm, saved: info.text, info });
      name.textContent = nm;
      where.textContent = title;
      ta.value = info.text;
      find.hidden = true; findInfo.textContent = '';
      drawGut(); mark(); d.showModal();
      ta.setSelectionRange(0, 0); ta.scrollTop = 0; ta.focus(); drawPos();
    },
  };
}
async function editFile(host, dir, name, title) {
  edBox ||= buildEditor();
  try { await edBox.open(host, dir, name, title); } catch (e) { toast({ kind: 'err', title: 'Не открыть в редакторе', text: cleanErr(e), timeout: 6500 }); }
}

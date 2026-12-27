// Разбор ошибок в терминале. Узнанная ошибка получает красную черту слева от строки (в окне QuickTerm,
// не в терминале). Клик по черте или кнопка «Починить» на выделенной строке открывает мини-окно:
// что случилось и как чинить, с кнопкой автоисправления. Работает офлайн на движке AutoQT.

function termTail(term, max = 40) {
  const b = term.buffer.active, out = [];
  for (let y = b.baseY + term.rows - 1; y >= 0 && out.length < max; y--) {
    const l = b.getLine(y)?.translateToString(true).trimEnd();
    if (l) out.unshift(l);
  }
  return out.join('\n');
}

function explainCtx(t) { return { os: t.host.os || '', lang: aqLang() }; }

function mountExplain(sid, t) {
  const gut = el('div', 'egut'), mini = el('div', 'xmini'), float = el('button', 'xfloat');
  for (const n of [gut, mini, float]) n.dataset.noi18n = '1';
  mini.hidden = true; float.hidden = true;
  float.append(ic('bug'), el('span', '', aqS('Починить', 'Fix')));
  t.tmain.insertBefore(gut, t.tmain.firstChild);
  t.node.append(mini, float);
  const cache = new Map(); // текст строки -> узнана ли ошибка
  const known = (line) => {
    if (line.length < 8 || line.length > 400) return false;
    if (!cache.has(line)) { cache.set(line, AQ.explainError(line, explainCtx(t)).ok); if (cache.size > 800) cache.delete(cache.keys().next().value); }
    return cache.get(line);
  };
  const closeMini = () => { mini.hidden = true; };

  // --- красные черты ---
  let timer = 0;
  const draw = () => {
    timer = 0;
    if (prefs.errMarks === false) { gut.replaceChildren(); gut.classList.remove('on'); return; }
    const xs = t.term.element?.querySelector('.xterm-screen');
    if (!xs) return;
    const b = t.term.buffer.active, rows = t.term.rows, cell = xs.clientHeight / rows;
    const off = xs.getBoundingClientRect().top - gut.getBoundingClientRect().top;
    const ticks = [];
    for (let r = 0; r < rows; r++) {
      const line = b.getLine(b.viewportY + r)?.translateToString(true).trim();
      if (line && known(line)) {
        const m = el('button', 'etick');
        m.style.top = (off + r * cell + 1) + 'px';
        m.style.height = Math.max(8, cell - 2) + 'px';
        m.title = aqS('Починить: ' + line.slice(0, 60), 'Fix: ' + line.slice(0, 60));
        m.onclick = () => open(b.viewportY + r, off + (r + 1) * cell + 4);
        ticks.push(m);
      }
    }
    gut.replaceChildren(...ticks);
    gut.classList.toggle('on', ticks.length > 0);
  };
  const soon = () => { if (!timer) timer = setTimeout(draw, 120); };
  t.term.onWriteParsed(soon);
  t.term.onScroll(soon);
  t.term.onResize(soon);
  t.drawErrMarks = draw;

  // --- мини-окно ---
  const show = (text, y) => {
    const r = AQ.explainError(text, explainCtx(t));
    if (!r.ok) { status(aqS('Эту ошибку я пока не знаю', 'I do not recognise this error yet')); return; }
    const it = r.items[0], mi = Math.max(0, it.fixes.findIndex((f) => f.risk === 1)), main = it.fixes[mi], rest = it.fixes.filter((_, i) => i !== mi);
    const head = el('div', 'xm-head');
    head.append(el('b', '', it.title), el('span', 'grow'), button('', closeMini, 'ico', aqS('Закрыть', 'Close'), 'x'));
    const kids = [head, el('p', 'xm-why', it.why)];
    const fixRow = (f, primary) => {
      const row = el('div', 'xm-fix');
      row.append(el('code', '', f.cmd));
      const acts = el('div', 'xm-acts');
      if (f.risk >= 1) acts.append(el('span', 'xm-risk', f.risk >= 2 ? aqS('Опасная команда', 'Dangerous command') : aqS('Меняет систему', 'Changes the system')));
      acts.append(el('span', 'grow'),
        button(aqS('Вставить', 'Insert'), () => { aqInsert(sid, f.cmd, false); closeMini(); }, '', aqS('Вставить в строку, Enter нажмёшь сам', 'Paste into the prompt; you press Enter')));
      if (f.risk <= 1) acts.append(button(primary ? aqS('Исправить', 'Fix it') : aqS('Выполнить', 'Run'), () => { send(sid, f.cmd + '\r'); closeMini(); t.term.focus(); }, 'primary', f.label, 'play'));
      row.append(acts);
      return row;
    };
    if (main) kids.push(el('div', 'xm-label', main.label), fixRow(main, true));
    if (rest.length || r.items.length > 1) {
      const more = el('details', 'xm-more');
      more.append(el('summary', '', aqS('Другие варианты', 'Other options')));
      for (const f of rest) more.append(el('div', 'xm-label', f.label), fixRow(f, false));
      for (const o of r.items.slice(1)) { more.append(el('div', 'xm-label xm-alt', o.title)); for (const f of o.fixes.slice(0, 2)) more.append(el('div', 'xm-label', f.label), fixRow(f, false)); }
      kids.push(more);
    }
    mini.replaceChildren(...kids);
    mini.hidden = false;
    const maxTop = Math.max(8, t.node.clientHeight - mini.offsetHeight - 8);
    mini.style.top = Math.max(40, Math.min(y + (t.tmain.offsetTop || 0), maxTop)) + 'px';
  };
  const open = (absLine, y) => {
    const b = t.term.buffer.active, lines = [];
    for (let i = 0; i < 3; i++) { const l = b.getLine(absLine + i)?.translateToString(true).trim(); if (l) lines.push(l); }
    const first = lines[0] || '';
    const ctx = lines.join('\n');
    show(AQ.explainError(ctx, explainCtx(t)).ok ? ctx : first, y);
  };

  // --- кнопка «Починить» на выделении ---
  let mx = 0, my = 0;
  t.node.addEventListener('mouseup', (e) => { const r = t.node.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; setTimeout(check, 30); });
  const check = () => {
    const sel = t.term.getSelection().trim();
    if (!sel || sel.length < 6 || !AQ.explainError(sel, explainCtx(t)).ok) { float.hidden = true; return; }
    float.style.left = Math.max(8, Math.min(mx, t.node.clientWidth - 110)) + 'px';
    float.style.top = Math.max(40, my + 14) + 'px';
    float.hidden = false;
  };
  float.onmousedown = (e) => e.preventDefault(); // не снимать выделение
  float.onclick = () => { const sel = t.term.getSelection().trim(); float.hidden = true; show(sel, my - (t.tmain.offsetTop || 0) + 10); };
  t.term.onSelectionChange(() => { if (!t.term.getSelection()) float.hidden = true; });
  t.term.onData(() => { float.hidden = true; closeMini(); });
  t.node.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mini.hidden) { closeMini(); e.stopPropagation(); } }, true);
  document.addEventListener('mousedown', (e) => { if (!mini.hidden && !mini.contains(e.target) && !e.target.closest('.etick')) closeMini(); });
}

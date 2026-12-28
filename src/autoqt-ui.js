// AutoQT: строка запроса под терминалом. Движок лежит в src/autoqt/, здесь только интерфейс.
const aqLang = () => LANG;
const aqS = (ru, en) => (aqLang() === 'ru' ? ru : en);

const isPS = (t) => !!t.host.local && /powershell|pwsh/i.test(t.host.shell);

function aqInsert(sid, cmd, replace) {
  const t = tabs.get(sid);
  if (!t) return;
  if (replace && t.aqTyped) send(sid, isPS(t) ? '\x1b' : '\x15'); // Ctrl+U (в PowerShell Esc): стереть напечатанное раньше
  send(sid, cmd);
  t.aqTyped = true;
  t.term.focus();
}

function toggleAutoQT(sid) {
  const t = tabs.get(sid);
  if (!t || !t.aqBtn) return;
  if (t.aq) {
    const open = t.aq.hidden;
    t.aq.hidden = !open;
    t.aqBtn && t.aqBtn.classList.toggle('on', open);
    if (open) { t.aqInput.focus(); t.aqInput.select(); } else t.term.focus();
    return;
  }
  const box = el('div', 'aq'), row = el('div', 'aq-row'), res = el('div', 'aq-res');
  const input = el('input', 'aq-in');
  input.spellcheck = false;
  input.autocomplete = 'off';
  const go = button('', () => ask(), 'ico aq-go', aqS('Сформировать команду (Enter)', 'Build the command (Enter)'), 'up');
  const close = button('', () => toggleAutoQT(sid), 'ico', aqS('Закрыть (Esc)', 'Close (Esc)'), 'x');
  const mark = ic('autoqt');
  mark.classList.add('aq-mark');
  row.append(mark, input, go, close);
  box.append(row, res);
  t.node.insertBefore(box, t.mbar || null);
  t.aq = box; t.aqInput = input; t.aqRes = res; t.aqHist = []; t.aqPos = 0;
  t.aqBtn && t.aqBtn.classList.add('on');

  // подсказки-примеры в строке меняются сами: так человек видит, как можно писать
  const examples = () => (isPS(t) ? AQ.psExamples : AQ.examples)(aqLang());
  const ex = examples().map((x) => x.text);
  let n = Math.floor(Math.random() * ex.length);
  const rotate = () => { if (!box.hidden && !input.value) input.placeholder = ex[n++ % ex.length] + '…'; };
  rotate();
  t.aqTimer = setInterval(rotate, 3500);

  const ctx = () => ({ os: t.host.os || '', user: t.host.user || '', lang: aqLang() });
  const note = (cls, ...kids) => { res.replaceChildren(); const d = el('div', 'aq-card ' + cls); d.append(...kids); res.append(d); return d; };
  const chip = (text, fn) => { const b = el('button', 'aq-chip', text); b.onclick = fn; return b; };
  const useText = (text, run) => { input.value = text; input.focus(); if (run) ask(); };

  function showCmd(r, inserted) {
    const code = el('code', 'aq-cmd', r.cmd);
    const lines = [code, el('div', 'aq-why', r.why)];
    if (r.risk === 1) lines.push(el('div', 'aq-tag', aqS('Меняет систему', 'Changes the system')));
    if (!r.osKnown && /^(sudo )?(apt|ufw)\b/.test(r.cmd)) lines.push(el('div', 'aq-tag', aqS('ОС сервера не определена: использованы команды Debian/Ubuntu', 'Server OS unknown: using Debian/Ubuntu commands')));
    const parts = isPS(t) ? [] : AQ.explain(r.cmd, aqLang());
    if (parts.length) {
      const det = el('details', 'aq-parts'), sum = el('summary', '', aqS('Что это значит', 'What this means'));
      det.append(sum, ...parts.map(([seg, d]) => { const p = el('div', 'aq-part'); p.append(el('code', '', seg), el('span', '', d)); return p; }));
      lines.push(det);
    }
    const acts = el('div', 'aq-acts');
    if (inserted) {
      acts.append(el('span', 'aq-hint', aqS('Команда в терминале. Enter — выполнить.', 'The command is in the terminal. Press Enter to run it.')));
      acts.append(button(aqS('Выполнить', 'Run'), () => { send(sid, '\r'); t.aqTyped = false; t.term.focus(); }, 'aq-run', '', 'play'));
    }
    if (r.alts && r.alts.length) { const a = el('div', 'aq-alts'); a.append(el('span', '', aqS('Или:', 'Or:')), ...r.alts.map((c) => chip(c, () => { aqInsert(sid, c, true); showCmd({ ...r, cmd: c, alts: [] }, true); }))); lines.push(a); }
    return note(r.risk >= 2 ? 'warn' : 'ok', ...lines, acts);
  }

  function showHelp() {
    const names = { proc: ['Процессы', 'Processes'], svc: ['Службы', 'Services'], pkg: ['Пакеты', 'Packages'], file: ['Файлы', 'Files'], sys: ['Система', 'System'], net: ['Сеть', 'Network'], user: ['Пользователи', 'Users'], fw: ['Фаервол', 'Firewall'], docker: ['Docker', 'Docker'], git: ['Git', 'Git'], web: ['Веб и сертификаты', 'Web and certificates'], sec: ['Безопасность', 'Security'], db: ['Базы данных', 'Databases'] };
    const by = {};
    for (const x of examples()) (by[x.cat] = by[x.cat] || []).push(x.text);
    const kids = [el('b', '', aqS('Опишите задачу словами, например:', 'Describe the task in plain words, for example:'))];
    for (const [cat, list] of Object.entries(by)) {
      const row = el('div', 'aq-alts');
      row.append(el('span', '', (names[cat] || [cat, cat])[aqLang() === 'ru' ? 0 : 1] + ':'), ...list.sort(() => Math.random() - 0.5).slice(0, 3).map((t) => chip(t, () => useText(t, true))));
      kids.push(row);
    }
    note('ask', ...kids);
  }

  function ask() {
    const text = input.value.trim();
    if (!text) return;
    if (t.aqHist[t.aqHist.length - 1] !== text) t.aqHist.push(text);
    t.aqPos = t.aqHist.length;
    if (/^(помощь|помоги|справка|что\s+(ты\s+)?умеешь|help|\?|what\s+can\s+you\s+do)$/i.test(text)) return void showHelp();
    const r = (isPS(t) ? AQ.parsePS : AQ.parse)(text, ctx());
    if (r.ok) {
      if (r.risk >= 2 && !prefs.aqKnow) {
        const card = showCmd(r, false);
        const w = el('div', 'aq-warn');
        w.append(el('b', '', aqS('Осторожно. ', 'Careful. ')), el('span', '', r.warn || aqS('Команда может навредить.', 'This command can do damage.')));
        card.prepend(w);
        const acts = card.querySelector('.aq-acts') || card.appendChild(el('div', 'aq-acts'));
        acts.append(
          button(aqS('Вставить всё равно', 'Insert anyway'), () => { aqInsert(sid, r.cmd, true); showCmd(r, true); }, 'aq-danger'),
          button(aqS('Я знаю, что делаю', 'I know what I am doing'), () => {
            setPref('aqKnow', true);
            aqInsert(sid, r.cmd, true);
            showCmd(r, true);
            toast({ kind: 'info', title: aqS('Предупреждения выключены', 'Warnings are off'), text: aqS('Вернуть их можно в настройках: «Поведение».', 'You can turn them back on in Settings, Behavior.'), timeout: 5000 });
          }, 'aq-know'),
          button(aqS('Отмена', 'Cancel'), () => { res.replaceChildren(); input.focus(); }));
        return;
      }
      aqInsert(sid, r.cmd, true);
      showCmd(r, true);
      return;
    }
    if (r.kind === 'blocked') return void note('bad', el('b', '', r.msg));
    if (r.kind === 'slot') {
      const kids = [el('b', '', r.msg)];
      if (r.example) { const p = el('div', 'aq-alts'); p.append(el('span', '', aqS('Например:', 'For example:')), chip(r.example, () => useText(r.example, false))); kids.push(p); }
      return void note('ask', ...kids);
    }
    if (r.kind === 'suggest') {
      const p = el('div', 'aq-alts');
      p.append(...r.suggestions.map((s) => chip(s.text, () => useText(s.text, true))));
      return void note('ask', el('b', '', r.msg), p);
    }
    note('ask', el('b', '', r.msg));
  }

  input.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); ask(); }
    else if (e.key === 'Escape') { e.preventDefault(); toggleAutoQT(sid); }
    else if (e.key === 'ArrowUp' && t.aqHist.length) { e.preventDefault(); t.aqPos = Math.max(0, t.aqPos - 1); input.value = t.aqHist[t.aqPos]; }
    else if (e.key === 'ArrowDown' && t.aqHist.length) { e.preventDefault(); t.aqPos = Math.min(t.aqHist.length, t.aqPos + 1); input.value = t.aqHist[t.aqPos] || ''; }
  };
  input.focus();
}

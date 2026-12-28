// Панель ИИ-агента справа от терминала. Агент живёт в src/ai/, здесь только чат.
const aiViews = new Map(); // sid -> панель

function aiMount(sid) {
  const t = tabs.get(sid);
  const box = el('aside', 'qai'), head = el('div', 'qai-head'), setup = el('div', 'qai-setup'), log = el('div', 'qai-log'), foot = el('div', 'qai-foot');
  const input = el('textarea', 'qai-in');
  input.rows = 2;
  input.placeholder = 'Что сделать? Enter — отправить';
  const send = button('', () => ask(), 'ico qai-go', 'Отправить', 'up');
  const halt = button('Стоп', () => qt.aiStop(sid), 'qai-stop', '', 'x');
  const mode = el('select', 'qai-mode');
  mode.append(new Option('Спрашивать всё', 'all'), new Option('Спрашивать изменения', 'changes'), new Option('Без вопросов', 'none'));
  const gear = button('', () => { setup.hidden = !setup.hidden; }, 'ico', 'Провайдер, модель и ключ', 'sliders');
  const wipe = button('', () => { qt.aiReset(sid); log.replaceChildren(); }, 'ico', 'Новый разговор', 'eraser');
  const close = button('', () => aiToggle(sid), 'ico', 'Закрыть', 'x');
  const who = el('b', 'qai-who');
  who.dataset.noi18n = '';
  head.append(who, el('span', 'grow'), gear, wipe, close);
  foot.append(mode, halt, input, send);
  box.append(head, setup, log, foot);
  t.tmain.append(box);
  const v = { box, log, input, cards: new Map(), busy: false };
  aiViews.set(sid, v);

  let config = null;
  const busy = (on) => { v.busy = on; halt.hidden = !on; send.hidden = on; };
  busy(false);
  const say = (cls, text, raw) => {
    const d = el('div', 'qai-msg ' + cls, text);
    if (raw) d.dataset.noi18n = '';
    log.append(d);
    log.scrollTop = log.scrollHeight;
    return d;
  };

  async function load(c) {
    config = c || (await qt.aiConfig());
    const p = config.list.find((x) => x.id === config.provider);
    who.textContent = `${p.name} · ${p.model || '?'}`;
    mode.value = config.mode;
    const ready = (p.hasKey || p.noKey) && p.model && p.base;
    setup.hidden = !!ready;
    build(p);
  }
  function build(p) {
    const prov = el('select');
    prov.append(...config.list.map((x) => new Option(x.name, x.id)));
    prov.value = p.id;
    prov.dataset.noi18n = '';
    prov.onchange = () => run(async () => load(await qt.aiSave({ provider: prov.value })));
    const base = el('input'), key = el('input'), model = el('input'), list = el('datalist');
    base.value = p.base;
    base.placeholder = 'https://…/v1';
    key.type = 'password';
    key.placeholder = p.hasKey ? 'Ключ сохранён, оставьте пустым' : p.noKey ? 'Ключ не обязателен' : 'Ключ API';
    model.value = p.model;
    model.placeholder = 'Модель';
    list.id = 'qai-models-' + sid;
    model.setAttribute('list', list.id);
    const save = async () => {
      const req = { provider: p.id, model: model.value };
      if (p.editBase) req.base = base.value;
      if (key.value) req.key = key.value;
      await load(await qt.aiSave(req));
    };
    const fill = button('Список моделей', async () => {
      await save();
      const found = await qt.aiModels(p.id);
      const dl = box.querySelector('datalist');
      dl.replaceChildren(...found.map((m) => new Option(m, m)));
      say('note', 'Модели загружены, выберите в поле «Модель»');
      setup.hidden = false;
    }, '', '', 'refresh');
    const rows = el('div', 'qai-acts');
    rows.append(button('Сохранить', save, 'primary', '', 'check'), fill);
    if (p.keyUrl) rows.append(button('Где взять ключ', () => qt.openUrl(p.keyUrl), '', '', 'key'));
    const hint = el('small', '', p.id === 'gemini' ? 'У Gemini есть бесплатный тариф: ключ создаётся в Google AI Studio за минуту.' : '');
    const warn = el('small', '', 'Вывод команд уходит выбранному провайдеру. Пароли и ключи скрываются по шаблонам, но не все.');
    setup.replaceChildren(prov, ...(p.editBase ? [base] : []), key, model, list, rows, hint, warn);
  }

  mode.onchange = () => run(async () => {
    config = await qt.aiSave({ provider: config.provider, mode: mode.value });
    if (mode.value === 'none') say('note warn', 'Режим без вопросов: ИИ выполнит любую команду сам, в том числе разрушительную. Текст на сервере может его обмануть.');
  });

  async function ask() {
    const text = input.value.trim();
    if (!text || v.busy) return;
    input.value = '';
    say('me', text, true);
    busy(true);
    try { await qt.aiAsk(sid, text, LANG); } catch (e) { say('err', e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); busy(false); }
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); }
    else if (e.key === 'Escape') aiToggle(sid);
  };

  v.event = (ev) => {
    if (ev.type === 'text') say('bot', ev.text, true);
    else if (ev.type === 'cmd') {
      const card = say('cmd', ''), code = el('code', '', ev.command), why = el('small', '', ev.why), st = el('span', 'qai-state', ev.ask ? 'Ждёт разрешения' : 'Выполняется');
      code.dataset.noi18n = why.dataset.noi18n = '';
      card.append(code, why, st);
      if (ev.ask) {
        const acts = el('div', 'qai-acts');
        const answer = (yes) => { acts.remove(); st.textContent = yes ? 'Выполняется' : 'Пропущено'; qt.aiAnswer(sid, ev.id, yes); };
        acts.append(button('Выполнить', () => answer(true), 'primary', '', 'play'), button('Пропустить', () => answer(false)));
        card.append(acts);
      }
      v.cards.set(ev.id, card);
      log.scrollTop = log.scrollHeight;
    } else if (ev.type === 'result') {
      const card = v.cards.get(ev.id);
      if (!card) return;
      card.classList.add(ev.state);
      card.querySelector('.qai-state').textContent = { ok: 'Готово', failed: 'Ошибка', skipped: 'Пропущено', stopped: 'Остановлено', running: 'Ещё выполняется' }[ev.state];
    } else if (ev.type === 'note') {
      say('note', { input: 'Команда ждёт ввода: ответьте прямо в терминале', busy: 'Терминал занят этой командой. Напишите «дальше», когда она закончится', steps: 'Слишком много шагов. Напишите «дальше», чтобы продолжить' }[ev.text]);
    } else if (ev.type === 'error') {
      if (ev.text === 'limit') { say('err', 'Провайдер отказал по лимиту. Подождите или выберите другую модель'); say('err', ev.detail, true); } else say('err', ev.text);
    } else if (ev.type === 'done') {
      busy(false);
      for (const a of log.querySelectorAll('.cmd .qai-acts')) a.remove();
    }
  };
  run(() => load());
}

function aiToggle(sid) {
  const v = aiViews.get(sid);
  if (!v) aiMount(sid);
  else v.box.hidden = !v.box.hidden;
  const open = !aiViews.get(sid).box.hidden;
  tabs.get(sid).aiBtn?.classList.toggle('on', open);
  if (open) aiViews.get(sid).input.focus(); else tabs.get(sid).term.focus();
}
qt.onAi((sid, ev) => aiViews.get(sid)?.event(ev));

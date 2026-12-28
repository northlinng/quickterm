// Связка агента с окном и сессиями. Ключи API живут только в главном процессе, зашифрованные.
const { PROVIDERS, models } = require('./providers');
const { createRunner } = require('./runner');
const { runAgent, MODES } = require('./agent');

function setupAI({ ipcMain, send, load, save, encrypt, decrypt, sessions, fetch }) {
  const chats = new Map(); // по id вкладки: история, задача, раннер
  const cfg = () => ({ provider: 'gemini', mode: 'changes', keys: {}, models: {}, bases: {}, ...load('ai.json', {}) });
  const settings = (c, p) => ({ provider: p, base: (PROVIDERS[p].editBase && c.bases[p]) || PROVIDERS[p].base, model: c.models[p] || PROVIDERS[p].model, key: decrypt(c.keys[p]) });
  const view = () => {
    const c = cfg();
    return { provider: c.provider, mode: c.mode, list: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, model: c.models[id] || p.model, base: c.bases[id] || p.base, editBase: !!p.editBase, noKey: !!p.noKey, keyUrl: p.keyUrl || '', hasKey: !!c.keys[id] })) };
  };
  ipcMain.handle('ai:config', view);
  ipcMain.handle('ai:save', (_, { provider, mode, key, model, base }) => {
    const c = cfg();
    if (!Object.hasOwn(PROVIDERS, provider)) throw new Error('Неизвестный провайдер');
    c.provider = provider;
    if (MODES.includes(mode)) c.mode = mode;
    if (model !== undefined) c.models[provider] = String(model).trim();
    if (base !== undefined && PROVIDERS[provider].editBase) {
      const url = String(base).trim().replace(/\/+$/, '');
      if (url && !/^https?:\/\//i.test(url)) throw new Error('Адрес должен начинаться с http:// или https://');
      if (url !== (c.bases[provider] || PROVIDERS[provider].base)) delete c.keys[provider]; // ключ не должен уехать на чужой адрес
      c.bases[provider] = url;
    }
    if (key !== undefined) { if (key.trim()) c.keys[provider] = encrypt(key.trim()); else delete c.keys[provider]; }
    save('ai.json', c);
    return view();
  });
  ipcMain.handle('ai:models', (_, p) => models({ ...settings(cfg(), p), fetch }));

  const stop = (sid) => chats.get(sid)?.abort?.abort();
  ipcMain.on('ai:stop', (_, sid) => stop(sid));
  ipcMain.on('ai:answer', (_, sid, id, yes) => chats.get(sid)?.waiting?.(id, !!yes));
  ipcMain.on('ai:reset', (_, sid) => { stop(sid); const c = chats.get(sid); if (c) c.history = []; });

  ipcMain.handle('ai:ask', async (_, sid, prompt, lang) => {
    const s = sessions.get(sid);
    const emit = (ev) => send('ai:event', sid, ev);
    if (!s) throw new Error('Терминал не подключён');
    const host = s.hostId ? load('hosts.json', []).find((h) => h.id === s.hostId) : null;
    const local = s.shellPath || '';
    if (/cmd\.exe$/i.test(local) || host?.os === 'windows') throw new Error('ИИ-агент умеет PowerShell и bash/zsh, а здесь другая оболочка');
    const shell = /powershell|pwsh/i.test(local) ? 'ps' : 'posix';
    const chat = chats.get(sid) || { history: [] };
    chats.set(sid, chat);
    if (chat.abort) throw new Error('Агент ещё работает');
    const set = settings(cfg(), cfg().provider);
    if (!set.key && !PROVIDERS[set.provider].noKey) throw new Error('Нужен ключ API');
    if (!set.base || !set.model) throw new Error('Укажите адрес и модель');
    if (chat.provider !== set.provider) { chat.provider = set.provider; chat.history = []; }
    const abort = (chat.abort = new AbortController());
    let runner = null;
    const terminal = async (cmd) => {
      if (!runner) {
        runner = createRunner({ shell, write: (d) => (s.pty || s.stream).write(d), show: (d) => d && send('ssh:data', sid, d) });
        s.tap = runner;
        if (!(await runner.setup(abort.signal))) throw new Error('Терминал не в приглашении командной строки. Выйдите из программы и повторите');
      }
      return runner.run(cmd, { signal: abort.signal, onAsk: () => emit({ type: 'note', text: 'input' }) });
    };
    try {
      chat.history = await runAgent({
        ...set, fetch, history: chat.history, prompt: String(prompt), mode: cfg().mode, shell, lang, emit, signal: abort.signal, exec: terminal,
        info: host ? `Remote server over SSH, OS: ${host.os || 'unknown'}, user: ${host.user}.` : `Local machine, platform: ${process.platform}.`,
        confirm: (id, signal) => new Promise((ok) => {
          const end = (yes) => { chat.waiting = null; signal.removeEventListener('abort', no); ok(yes); };
          const no = () => end(false);
          chat.waiting = (got, yes) => got === id && end(yes);
          signal.addEventListener('abort', no, { once: true });
        }),
      });
    } catch (e) {
      if (!abort.signal.aborted) emit({ type: 'error', text: e.status === 429 ? 'limit' : e.message, detail: e.status === 429 ? e.message : '' });
    } finally {
      runner?.close();
      delete s.tap;
      chat.abort = null;
      emit({ type: 'done' });
    }
  });
  return { close: (sid) => { stop(sid); chats.delete(sid); } };
}
module.exports = { setupAI };

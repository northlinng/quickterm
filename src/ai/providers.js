// Провайдеры ИИ. Все, кроме Anthropic, говорят на OpenAI-совместимом API, поэтому адаптеров всего два.
const PROVIDERS = {
  gemini: { name: 'Google Gemini (AI Studio)', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', keyUrl: 'https://aistudio.google.com/apikey' },
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', keyUrl: 'https://console.groq.com/keys' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openrouter/free', keyUrl: 'https://openrouter.ai/keys' },
  anthropic: { name: 'Claude (Anthropic)', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-6', keyUrl: 'https://console.anthropic.com/settings/keys', anthropic: true },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: '', keyUrl: 'https://platform.openai.com/api-keys' },
  ollama: { name: 'Ollama', base: 'http://127.0.0.1:11434/v1', model: '', noKey: true, editBase: true },
  custom: { name: 'OpenAI-compatible', base: '', model: '', noKey: true, editBase: true },
};
const TOOL = {
  name: 'run_command',
  description: 'Run one command in the terminal the user is looking at and get its output and exit code.',
  schema: { type: 'object', properties: { command: { type: 'string', description: 'The exact shell command' }, why: { type: 'string', description: 'One short sentence: what it does, in the language of the user' } }, required: ['command'] },
};

const headers = (p, key) => (p.anthropic
  ? { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }
  : { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) });

async function request(fetchFn, url, opts) {
  const r = await fetchFn(url, opts);
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch {}
  if (r.ok && body) return body;
  const err = (Array.isArray(body) ? body[0] : body)?.error;
  const e = new Error(String(err?.message || text || 'HTTP ' + r.status).slice(0, 300));
  e.status = r.status;
  throw e;
}

// Один ход модели. Возвращает сообщение для истории (как прислал провайдер: Gemini хранит в нём подписи рассуждений), текст и вызовы
async function chat({ provider, base, key, model, system, messages, fetch: fetchFn, signal }) {
  const p = PROVIDERS[provider];
  if (p.anthropic) {
    const b = await request(fetchFn, base + '/messages', {
      method: 'POST', signal, headers: headers(p, key),
      body: JSON.stringify({ model, max_tokens: 4096, system, messages, tools: [{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.schema }] }),
    });
    const content = b.content || [];
    return {
      message: { role: 'assistant', content },
      text: content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'),
      calls: content.filter((c) => c.type === 'tool_use').map((c) => ({ id: c.id, name: c.name, args: c.input || {} })),
    };
  }
  const b = await request(fetchFn, base + '/chat/completions', {
    method: 'POST', signal, headers: headers(p, key),
    body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...messages], tools: [{ type: 'function', function: { name: TOOL.name, description: TOOL.description, parameters: TOOL.schema } }] }),
  });
  const m = b.choices?.[0]?.message;
  if (!m) throw new Error('Empty response');
  const calls = (m.tool_calls || []).map((c, i) => {
    let args = {};
    try { args = JSON.parse(c.function.arguments || '{}'); } catch {}
    return { id: c.id || 'call_' + i, name: c.function.name, args };
  });
  if (m.tool_calls) m.tool_calls.forEach((c, i) => { c.id = calls[i].id; });
  return { message: m, text: typeof m.content === 'string' ? m.content : '', calls };
}

const results = (provider, list) => (PROVIDERS[provider].anthropic
  ? [{ role: 'user', content: list.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.output })) }]
  : list.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.output })));

async function models({ provider, base, key, fetch: fetchFn }) {
  const p = PROVIDERS[provider];
  const b = await request(fetchFn, base + '/models', { headers: headers(p, key) });
  return (b.data || []).map((m) => String(m.id).replace(/^models\//, '')).sort();
}
module.exports = { PROVIDERS, chat, results, models };

// Выполняет команду прямо в видимом терминале и узнаёт, что она напечатала и чем закончилась.
// Конец команды отмечается невидимой OSC-последовательностью, которую печатает функция __qt.
const { StringDecoder } = require('string_decoder');
const MARK = /\x1b\]7770;(\d+);(\d+)\x07/g;
const ASKS = /(password[^\n]*:|пароль[^\n]*:|passphrase[^\n]*:|\[y\/n\]|\(yes\/no[^)]*\)\??)\s*$/i;
const strip = (s) => s.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[=>()][0-9A-Za-z]?/g, '').replace(/\r\n/g, '\n').replace(/[^\n]*\r(?!\n)/g, '').replace(/[\x00-\x08\x0b-\x1f]/g, '');
const clip = (s, n = 6000) => (s.length <= n ? s : s.slice(0, n / 3) + '\n[... cut ...]\n' + s.slice(-2 * n / 3));

const SETUP = {
  posix: " __qt(){ printf '\\033]7770;%s;%d\\007' \"$1\" \"$?\"; }; __qt 0",
  ps: 'function global:__qt($i){ Write-Host -NoNewline "$([char]27)]7770;$i;$([int](-not $global:__qtok))$([char]7)" }; $global:__qtok=$true; __qt 0',
};
function wrap(cmd, id, shell) {
  const c = cmd.replace(/\r/g, '').replace(/[\s;]+$/, '');
  const block = /[\n#\\]|(^|[^&])&$/.test(c);
  if (shell === 'ps') return (block ? '. {\n' + c + '\n}' : c) + `; $global:__qtok=$?; __qt ${id}`;
  return (block ? '{\n' + c + '\n}' : c) + `; __qt ${id}`;
}

function createRunner({ write, show, shell, idleMs = 90000, askMs = 300000, maxMs = 600000, setupMs = 5000 }) {
  const dec = new StringDecoder('utf8');
  let job = null, next = 1;

  const finish = (result) => {
    if (!job) return;
    const j = job;
    job = null;
    clearTimeout(j.idle);
    clearTimeout(j.max);
    j.done(result);
  };
  const arm = (ms) => {
    clearTimeout(job.idle);
    job.idle = setTimeout(() => finish({ running: true, output: strip(job.buf) }), ms);
  };

  // Всё, что приходит из терминала. Во время настройки вывод придерживается, чтобы не мусорить на экране
  function data(chunk) {
    const text = typeof chunk === 'string' ? chunk : dec.write(chunk);
    if (!job) return show(text);
    job.buf += text;
    if (!job.mute) show(text);
    MARK.lastIndex = 0;
    let m;
    while ((m = MARK.exec(job.buf))) {
      if (+m[1] !== job.id) continue;
      const out = job.buf.slice(0, m.index);
      if (job.mute) show('\r\x1b[2K' + job.buf.slice(m.index));
      return finish({ code: +m[2], output: strip(out) });
    }
    if (job.buf.length > 400000) job.buf = job.buf.slice(-200000);
    if (job.mute) return;
    const asks = ASKS.test(strip(job.buf.slice(-300)));
    if (asks && !job.asked) job.onAsk?.();
    job.asked = asks;
    arm(asks ? askMs : idleMs);
  }

  function start(id, line, { mute, onAsk, signal, idle, max }) {
    return new Promise((done) => {
      const stop = () => { write('\x03'); finish({ aborted: true, output: strip(job?.buf || '') }); };
      const mine = { id, buf: '', mute, onAsk };
      mine.done = (r) => {
        signal?.removeEventListener('abort', stop);
        if (mute && r.code === undefined) show(mine.buf); // настройка не удалась: показываем всё, что придержали
        done(r);
      };
      job = mine;
      job.max = setTimeout(() => finish({ running: true, output: strip(mine.buf) }), max);
      arm(idle);
      signal?.addEventListener('abort', stop, { once: true });
      write(line.replace(/\n/g, '\r') + '\r');
    });
  }

  return {
    data,
    close: () => finish({ aborted: true, output: '' }),
    async setup(signal) {
      const r = await start(0, SETUP[shell], { mute: true, signal, idle: setupMs, max: setupMs });
      return r.code !== undefined;
    },
    async run(cmd, { signal, onAsk } = {}) {
      const id = next++;
      const r = await start(id, wrap(cmd, id, shell), { signal, onAsk, idle: idleMs, max: maxMs });
      // первые строки вывода — это эхо самой команды
      const echo = wrap(cmd, id, shell).split('\n').length;
      return { ...r, output: clip(r.output.split('\n').slice(echo).join('\n').trim()) };
    },
  };
}
module.exports = { createRunner, wrap, strip, clip };

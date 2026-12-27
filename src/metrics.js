'use strict';
// Показатели сервера для строки под терминалом. Команда выполняется отдельным каналом ssh (терминал пользователя не трогаем),
// вывод разбирает parse(). Модуль без Electron, поэтому тестируется в чистом Node.
// Linux читает /proc, на остальных системах (macOS, BSD) доступны только нагрузка и диск.
const SCRIPT = [
  'if [ -r /proc/stat ]; then',
  'echo L; head -n1 /proc/stat; grep -E "^(MemTotal|MemAvailable|SwapTotal|SwapFree):" /proc/meminfo;',
  'cat /proc/loadavg; cut -d" " -f1 /proc/uptime; df -Pk / | tail -n1;',
  'awk \'NR>2 && $1!="lo:" {gsub(":"," "); rx+=$2; tx+=$10} END {print "NET " rx+0 " " tx+0}\' /proc/net/dev;',
  'else echo O; uptime; df -Pk / | tail -n1; fi',
].join(' ');
const shq = (s) => "'" + s.replace(/'/g, "'\\''") + "'";
const COMMAND = 'sh -c ' + shq(SCRIPT);

// prev: значения прошлого опроса (из поля raw), по ним считаются проценты процессора и скорость сети
function parse(out, prev, now = Date.now()) {
  const lines = String(out).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const r = { cpu: null, mem: null, swap: null, load: null, uptime: null, disk: null, net: null, raw: { t: now } };
  const disk = (l) => {
    const f = l.split(/\s+/);
    if (f.length < 6) return null;
    const total = +f[1] * 1024, used = +f[2] * 1024;
    const pct = parseInt(f[4], 10); // так же, как показывает df: с учётом зарезервированного места
    return total > 0 ? { used, total, pct: Number.isFinite(pct) ? pct : Math.round((used / total) * 100) } : null;
  };
  if (lines[0] === 'L') {
    const kv = {};
    for (const l of lines) {
      let m;
      if ((m = /^cpu\s+(.+)$/.exec(l))) {
        const t = m[1].split(/\s+/).map(Number);
        const total = t.slice(0, 8).reduce((a, b) => a + (b || 0), 0), idle = (t[3] || 0) + (t[4] || 0);
        r.raw.cpu = { total, idle };
        if (prev?.raw?.cpu && total > prev.raw.cpu.total) {
          const dt = total - prev.raw.cpu.total, di = idle - prev.raw.cpu.idle;
          r.cpu = Math.max(0, Math.min(100, Math.round(((dt - di) / dt) * 100)));
        }
      } else if ((m = /^(MemTotal|MemAvailable|SwapTotal|SwapFree):\s+(\d+)/.exec(l))) kv[m[1]] = +m[2] * 1024;
      else if ((m = /^(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+\d+\/\d+/.exec(l))) r.load = [+m[1], +m[2], +m[3]];
      else if ((m = /^(\d+(?:\.\d+)?)$/.exec(l))) r.uptime = Math.floor(+m[1]);
      else if (/^\S+\s+\d+\s+\d+\s+\d+\s+\d+%\s+\//.test(l)) r.disk = disk(l);
      else if ((m = /^NET (\d+) (\d+)$/.exec(l))) {
        r.raw.rx = +m[1]; r.raw.tx = +m[2];
        if (prev?.raw?.rx != null && now > prev.raw.t) {
          const s = (now - prev.raw.t) / 1000;
          r.net = { rx: Math.max(0, (r.raw.rx - prev.raw.rx) / s), tx: Math.max(0, (r.raw.tx - prev.raw.tx) / s) };
        }
      }
    }
    if (kv.MemTotal) r.mem = { total: kv.MemTotal, used: kv.MemTotal - (kv.MemAvailable ?? 0), pct: Math.round(((kv.MemTotal - (kv.MemAvailable ?? 0)) / kv.MemTotal) * 100) };
    if (kv.SwapTotal) r.swap = { total: kv.SwapTotal, used: kv.SwapTotal - (kv.SwapFree ?? 0) };
    return r;
  }
  if (lines[0] === 'O') {
    for (const l of lines.slice(1)) {
      const m = /load averages?:\s*([\d.,]+)[,\s]+([\d.,]+)[,\s]+([\d.,]+)/i.exec(l);
      if (m) r.load = [m[1], m[2], m[3]].map((x) => +x.replace(',', '.'));
      else if (/\d+%\s+\//.test(l)) r.disk = disk(l);
    }
    return r;
  }
  return null;
}

module.exports = { COMMAND, SCRIPT, parse };

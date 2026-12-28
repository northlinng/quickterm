// Что ИИ может запускать без вопроса и что нельзя отправлять в облако.
// Белый список: всё, что не опознано как чтение, считается изменяющим и требует подтверждения.
const SECRET_PATH = /shadow|id_rsa|id_ed25519|id_ecdsa|\.env\b|\.pem\b|\.key\b|credential|secret|token|passw|\.ssh\/|_history|\/environ/i;

const any = () => true;
const sub = (list) => (args) => list.test(args[0] || '');
const without = (rx) => (args) => !args.some((a) => rx.test(a));
const POSIX = {
  ls: any, pwd: any, cat: any, head: any, tail: without(/^(-f|--follow)/), grep: any, wc: any, stat: any, file: any, du: any, df: any, free: any, uptime: any, uname: any,
  whoami: any, id: any, who: any, w: any, last: any, ps: any, pgrep: any, ss: without(/^(-K|--kill)/), netstat: any, lsof: any, lsblk: any, lscpu: any, lsusb: any, lspci: any,
  which: any, whereis: any, type: any, echo: any, dig: any, nslookup: any, host: any, readlink: any, realpath: any, basename: any, dirname: any, cut: any, tr: any,
  date: without(/^(-s|--set)/), hostname: (a) => !a.length || /^-[fiIsd]$/.test(a[0]), sort: without(/^(-o|--output)/), uniq: (a) => a.filter((x) => !x.startsWith('-')).length < 2,
  find: without(/^-(delete|exec|execdir|ok|okdir|fls|fprint)/), journalctl: without(/^--(vacuum|rotate|flush)/), dmesg: without(/^(-C|-c|--clear|--read-clear)/),
  ip: without(/^(add|del|delete|set|flush|replace|change|exec)$/),
  systemctl: sub(/^(status|is-active|is-enabled|is-failed|list-units|list-unit-files|list-timers|show|cat)$/),
  docker: sub(/^(ps|images|logs|inspect|info|version)$/), git: (a) => /^(status|log|diff|show)$/.test(a[0] || '') && without(/^--output/)(a),
  apt: sub(/^(list|show|search|policy)$/), dpkg: sub(/^(-l|-L|-s|--list|--status)$/), nginx: sub(/^-(t|v|V)$/),
};
const PS_SAFE = /^(get-[a-z]+|select-object|select-string|sort-object|measure-object|format-table|format-list|test-connection|test-netconnection|test-path|resolve-dnsname|dir|ls|cat|type|pwd|whoami|hostname|ipconfig|netstat|ping|systeminfo|tasklist)$/i;

function isReadOnly(cmd, shell) {
  if (SECRET_PATH.test(cmd)) return false;
  const s = String(cmd).replace(/\d?>\s*\/dev\/null|2>&1/g, ' ');
  if (/[>`\n]|\$\(|<\(|<<|\{/.test(s)) return false;
  if (shell === 'ps' && (/[(@]/.test(s) || /\/(release|renew|flushdns|registerdns)/i.test(s))) return false;
  return s.split(/&&|\|\||[;|&]/).every((part) => {
    const words = part.trim().split(/\s+/).map((w) => w.replace(/["'\\]/g, ''));
    if (!words[0]) return true;
    if (shell === 'ps') return PS_SAFE.test(words[0]) && !/^get-(credential|secret)/i.test(words[0]);
    return Object.hasOwn(POSIX, words[0]) && POSIX[words[0]](words.slice(1));
  });
}

// Вычищает из вывода то, что похоже на секреты. Ловит не всё, об этом сказано в интерфейсе
function redact(text) {
  return String(text)
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[private key hidden]')
    .replace(/\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16}|gsk_[A-Za-z0-9]{20,}|xox[abp]-[\w-]{10,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,})/g, '[secret hidden]')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)["']?\s*[=:]\s*)("[^"\n]*"|'[^'\n]*'|[^\s"']+)/gi, '$1[hidden]')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:)[^/\s@]+@/gi, '$1[hidden]@')
    .replace(/^([\w.-]+:)\$[0-9a-z]+\$[^:\n]+/gm, '$1[hash hidden]');
}
module.exports = { isReadOnly, redact };

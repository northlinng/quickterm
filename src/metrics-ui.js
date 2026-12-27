// Строка метрик сервера под терминалом: CPU, память, диск, нагрузка, сеть, аптайм.
// Данные приходят из main раз в 3 секунды отдельным каналом ssh, терминал не трогают.
const MHIST = 60;
const fmtB = (n) => {
  if (n == null || !Number.isFinite(n)) return '—';
  const u = LANG === 'ru' ? ['\u0411', '\u041a\u0411', '\u041c\u0411', '\u0413\u0411', '\u0422\u0411'] : ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)) + ' ' + u[i];
};
const fmtUp = (s) => {
  if (s == null) return '—';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  const u = LANG === 'ru' ? ['\u0434', '\u0447', '\u043c\u0438\u043d'] /* д ч мин */ : ['d', 'h', 'min'];
  return d ? `${d} ${u[0]} ${h} ${u[1]}` : h ? `${h} ${u[1]} ${m} ${u[2]}` : `${m} ${u[2]}`;
};
const netText = (n) => { const rx = fmtB(n.rx), tx = fmtB(n.tx), s = LANG === 'ru' ? '\u0441' : 's'; return `↓${rx}/${s} ↑${tx}/${s}`; };
const ofTotal = (a, b) => { const used = fmtB(a), total = fmtB(b); return `${used} / ${total}`; };
const level = (v, warn, bad) => (v == null ? '' : v >= bad ? 'bad' : v >= warn ? 'warn' : '');

function spark(vals, max) {
  const w = 36, h = 12, n = MHIST, ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('class', 'spark');
  if (vals.length > 1) {
    const pts = vals.map((v, i) => `${(((i + n - vals.length) / (n - 1)) * w).toFixed(1)},${(h - 1 - (Math.min(v ?? 0, max) / max) * (h - 2)).toFixed(1)}`);
    const l = document.createElementNS(ns, 'polyline');
    l.setAttribute('points', pts.join(' '));
    l.setAttribute('class', 'sp-line');
    svg.append(l);
  }
  return svg;
}

function mountMetrics(sid, t) {
  const bar = el('div', 'mbar');
  bar.hidden = true;
  t.mbar = bar;
  t.mhist = { cpu: [], mem: [] };
  t.node.append(bar);
}

// Тонкая одна строка: CPU и RAM с микрографиком, остальное просто цифрами
function drawMetrics(t) {
  const m = t.mlast;
  if (!m) { t.mbar.replaceChildren(el('span', 'mwait', 'Собираю данные…')); return; }
  const item = (label, val, lv, tip, graph) => {
    const p = el('span', 'mi ' + (lv || ''));
    p.title = tip || '';
    p.append(el('small', '', label), el('b', '', val));
    if (graph) p.append(graph);
    return p;
  };
  const out = [];
  if (m.cpu != null) out.push(item('CPU', m.cpu + '%', level(m.cpu, 70, 90), 'Загрузка процессора', spark(t.mhist.cpu, 100)));
  if (m.mem) out.push(item('RAM', m.mem.pct + '%', level(m.mem.pct, 80, 92), ofTotal(m.mem.used, m.mem.total), spark(t.mhist.mem, 100)));
  if (m.disk) out.push(item('/', m.disk.pct + '%', level(m.disk.pct, 85, 95), ofTotal(m.disk.used, m.disk.total)));
  if (m.load) out.push(item('load', m.load[0].toFixed(2), '', 'Нагрузка за 1, 5 и 15 минут: ' + m.load.map((x) => x.toFixed(2)).join(' ')));
  if (m.net) out.push(item('net', netText(m.net), '', 'Скорость по всем интерфейсам'));
  if (m.uptime != null) out.push(item('up', fmtUp(m.uptime), '', ''));
  out.push(el('span', 'grow'), button('', () => setMetrics(sidOf(t), false), 'mx', 'Скрыть метрики', 'x'));
  t.mbar.replaceChildren(...out);
}

const sidOf = (t) => [...tabs].find(([, v]) => v === t)?.[0];

function setMetrics(sid, on) {
  const t = tabs.get(sid);
  if (!t || t.host.local || !t.mbar) return;
  t.mbarOn = on;
  t.mbar.hidden = !on;
  t.mBtn?.classList.toggle('on', on);
  if (on) { t.mlast = null; t.mhist = { cpu: [], mem: [] }; drawMetrics(t); }
  qt.metricsSet(sid, on).catch(() => {});
  setTimeout(() => { try { t.fit.fit(); } catch {} }, 30);
}

function addToolbarExtras(sid, t, bar) {
  t.mBtn = button('', () => { const on = !t.mbarOn; setPref('metrics', on); setMetrics(sid, on); }, '', 'Метрики сервера: процессор, память, диск, сеть', 'activity');
  bar.insertBefore(t.mBtn, bar.querySelector('.grow').nextSibling);
}

qt.onMetrics((sid, m) => {
  const t = tabs.get(sid);
  if (!t || !t.mbarOn || !m) return;
  t.mlast = m;
  const push = (a, v) => { a.push(v ?? 0); if (a.length > MHIST) a.shift(); };
  push(t.mhist.cpu, m.cpu); push(t.mhist.mem, m.mem?.pct);
  drawMetrics(t);
});

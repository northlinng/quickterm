// AutoQT: движок. Фраза -> понятия -> рецепт со слотами -> готовая команда.
// Нейросетей нет: всё построено на лексиконе, правилах и оценке совпадения, поэтому результат всегда объясним и предсказуем.
(function (g) {
  const AQ = (g.AQ = g.AQ || {});
  const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е');
  const isCyr = (s) => /[а-я]/.test(s);

  // ---------- сопоставление слов с понятиями ----------
  const entries = [];
  for (const L of AQ.LEX) {
    for (const lang of ['ru', 'en']) {
      for (let w of (L[lang] || '').split(/\s+/).filter(Boolean)) {
        const exact = w.endsWith('=');
        if (exact) w = w.slice(0, -1);
        entries.push({ c: L.concept, w: norm(w), exact, lang, soft: !!L.soft });
      }
    }
  }
  const SOFT = new Set(AQ.LEX.filter((l) => l.soft).map((l) => l.concept));

  function enForm(t, w) {
    if (t === w || t === w + 's' || t === w + 'es' || t === w + 'ed' || t === w + 'd' || t === w + 'ing') return true;
    if (w.endsWith('e') && t === w.slice(0, -1) + 'ing') return true;
    const last = w.slice(-1);
    return t === w + last + 'ed' || t === w + last + 'ing';
  }
  // расстояние Дамерау-Левенштейна, не больше 1 (опечатка)
  function oneOff(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) {
      if (a.slice(i + 1) === b.slice(i + 1)) return true; // замена
      return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // перестановка
    }
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    return s.slice(i) === l.slice(i + 1); // пропуск или лишняя буква
  }

  const cache = new Map();
  function conceptsOf(tok) {
    if (cache.has(tok)) return cache.get(tok);
    let best = 0, out = new Set();
    const cyr = isCyr(tok);
    for (const e of entries) {
      if (cyr !== isCyr(e.w) || !e.w) continue;
      const ok = e.exact ? tok === e.w : cyr ? tok.startsWith(e.w) : enForm(tok, e.w);
      if (!ok) continue;
      if (e.w.length > best) { best = e.w.length; out = new Set([e.c]); } else if (e.w.length === best) out.add(e.c);
    }
    if (!out.size && tok.length >= 5 && /^[a-zа-я]+$/.test(tok)) {
      for (const e of entries) {
        if (e.exact || e.w.length < 5 || cyr !== isCyr(e.w)) continue;
        if (cyr ? oneOff(tok.slice(0, e.w.length), e.w) || oneOff(tok.slice(0, e.w.length + 1), e.w) : oneOff(tok, e.w) || oneOff(tok.replace(/(s|es|ed|ing)$/, ''), e.w)) out.add(e.c);
      }
    }
    cache.set(tok, out);
    return out;
  }

  // ---------- разбор фразы на токены ----------
  const UNIT = { к: 'k', k: 'k', м: 'M', m: 'M', г: 'G', g: 'G' };
  AQ.ALIAS = AQ.ALIAS || {};
  function pre(text) {
    const o = { quoted: [], size: null, age: null, mods: {} };
    let s = text.replace(/"([^"]+)"|'([^']+)'|«([^»]+)»|“([^”]+)”/g, (_, a, b, c, d) => { o.quoted.push(a || b || c || d); return ` \u0001${o.quoted.length - 1}\u0001 `; });
    const low = norm(s);
    let m = low.match(/(\d+(?:[.,]\d+)?)\s*(килобайт[a-zа-я]*|кб|kb|k|мегабайт[a-zа-я]*|мб|mb|m|гигабайт[a-zа-я]*|гб|gb|g)(?![a-zа-я])/);
    if (m) { o.size = '+' + m[1].replace(',', '.').replace(/\.0+$/, '') + UNIT[norm(m[2])[0]]; s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length); }
    m = norm(s).match(/(\d+)\s*(дн[a-zа-я]*|день|сут[a-zа-я]*|day[a-zа-я]*|недел[a-zа-я]*|week[a-zа-я]*|месяц[a-zа-я]*|month[a-zа-я]*|час[a-zа-я]*|hour[a-zа-я]*|минут[a-zа-я]*|мин(?![a-zа-я])|min[a-zа-я]*)/);
    if (m) {
      const u = m[2][0], n = +m[1];
      o.age = /^(дн|ден|сут|day)/.test(m[2]) ? { d: n } : /^(нед|wee)/.test(m[2]) ? { d: n * 7 } : /^(мес|mon)/.test(m[2]) ? { d: n * 30 } : /^(час|hou)/.test(m[2]) ? { m: n * 60 } : { m: n };
      void u;
      s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
    }
    // модификаторы вывода со значениями
    const ls = norm(s);
    const rxs = [
      ['grep', /(?:содержащ[a-zа-я]*|где\s+есть|со\s+словом|с\s+текстом|containing|matching|with\s+the\s+word|that\s+contain[a-zа-я]*)\s+(\S+)/],
      ['save', /(?:в|into|to)\s+(?:файл|file)\s+(\S+)/],
      ['head', /(?:перв[a-zа-я]*|топ|top|first)\s+(\d+)/],
      ['tail', /(?:последн[a-zа-я]*|last|latest)\s+(\d+)/],
    ];
    o.cut = [];
    for (const [k, rx] of rxs) {
      const mm = ls.match(rx);
      if (mm) { o.mods[k] = mm[1].replace(/[.,!?;]+$/, ''); o.cut.push([mm.index, mm.index + mm[0].length]); }
    }
    o.text = s;
    o.low = ls;
    return o;
  }

  function tokenize(text, pr, cut) {
    let s = pr.text;
    if (cut && pr.cut.length) {
      // вырезаем уже учтённые как модификаторы куски (по позициям в нормализованной копии, длины совпадают)
      const arr = [...s];
      for (const [a, b] of pr.cut) for (let i = a; i < b; i++) arr[i] = ' ';
      s = arr.join('');
    }
    const out = [];
    s.split(/\s+/).filter(Boolean).forEach((raw, i) => {
      const qm = raw.match(/^\u0001(\d+)\u0001$/);
      if (qm) { out.push({ i, raw: pr.quoted[+qm[1]], low: norm(pr.quoted[+qm[1]]), quoted: true, c: new Set(), used: false }); return; }
      let r = raw.replace(/^[("'«\[]+/, '').replace(/[)"'»\]!?;,]+$/, '');
      if (/[a-zа-я0-9]\.$/i.test(r)) r = r.slice(0, -1);
      if (!r) return;
      const low = norm(r);
      const t = { i, raw: r, low, c: new Set(), used: false, stop: AQ.STOP.has(low) };
      if (!t.stop && !/[\/~@]/.test(r) && !/^\d+$/.test(r) && !/^https?:/.test(r)) t.c = conceptsOf(low);
      out.push(t);
    });
    return out;
  }

  // ---------- слоты ----------
  const NAMELIKE = /^[a-z0-9.*][\w.@:+*?-]*$/i;
  const GENERIC = /^(container|containers|контейнер[а-я]*|service|services|сервис[а-я]*|служб[а-я]*)$/;
  const nameable = (t) => !t.used && !t.stop && !GENERIC.test(t.low) && (t.quoted || AQ.ALIAS[t.low] || (NAMELIKE.test(t.raw) && !/^\d+$/.test(t.raw) && (t.c.size === 0 || [...t.c].some((c) => NAMEABLE.has(c)))));
  const NAMEABLE = new Set(['docker', 'ssh', 'git', 'nginx', 'cron', 'cert', 'mem', 'dns', 'hostname']);
  const pathLike = (t) => !t.used && !t.stop && (t.quoted || AQ.ALIAS[t.low] || /[\/~]/.test(t.raw) || /^\.{1,2}$/.test(t.raw) || (NAMELIKE.test(t.raw) && !/^\d+$/.test(t.raw) && t.c.size === 0));
  const NOUNS = new Set('service proc pkg file files dir docker image compose user group server sys os port site disk big hog f2b tmux kernel uptime hostname cpu mem everything now here home'.split(' '));
  const TOOLS = new Set('f2b tmux tree hash backup db mount umount timer inode merge init stash sync'.split(' '));
  const hasC = (t, c) => t.c.has(c);

  function pick(tokens, pred, after, loose) {
    let list = tokens.filter(pred);
    if (!list.length && loose) list = tokens.filter((t) => !t.used && !t.stop && !t.quoted && /^[a-z][\w.-]*$/i.test(t.raw) && ![...t.c].some((c) => loose.has(c) || NOUNS.has(c)));
    if (!list.length) return null;
    if (after) {
      const p = tokens.find((t) => hasC(t, after));
      if (p) {
        const next = list.find((t) => t.i > p.i);
        if (next) return next;
      }
    }
    return list[0];
  }

  function extractSlot(spec, tokens, prep, vocab) {
    const take = (t) => { t.used = true; return AQ.ALIAS[t.low] || t.raw; };
    const bad = (v) => typeof v === 'string' && v.startsWith('-');
    let v = null;
    switch (spec.t) {
      case 'name': { const t = pick(tokens, nameable, spec.after, vocab); if (t && !bad(t.raw)) v = take(t); break; }
      case 'names': { const ok = (t) => !t.used && !t.stop && (t.quoted || AQ.ALIAS[t.low] || (/^[a-z][\w.+-]*$/i.test(t.raw) && !GENERIC.test(t.low) && ([...t.c].some((c) => NAMEABLE.has(c)) || ![...t.c].some((c) => vocab.has(c) || NOUNS.has(c) || SOFT.has(c))))); let l = tokens.filter(ok).filter((t) => !bad(t.raw)); if (l.length) v = l.map(take).join(' '); break; }
      case 'path': {
        const here = tokens.find((t) => !t.used && hasC(t, 'here')), home = tokens.find((t) => !t.used && hasC(t, 'home'));
        const strict = (t) => pathLike(t) && /[\/.~]/.test(t.raw) && !/^\d+(\.\d+)*$/.test(t.raw);
        const t = pick(tokens, spec.strict ? strict : pathLike, spec.after, spec.strict ? null : vocab);
        if (t && !bad(t.raw)) v = take(t); else if (home) { v = '~'; home.used = true; } else if (here) { v = '.'; here.used = true; }
        break;
      }
      case 'text': {
        const t = tokens.find((x) => !x.used && x.quoted) || pick(tokens, (x) => !x.used && !x.stop && !x.quoted && /^[^\s]+$/.test(x.raw) && NAMELIKE.test(x.raw) && !/^\d+$/.test(x.raw), 'text');
        if (t) v = take(t);
        break;
      }
      case 'num': { const t = pick(tokens, (x) => !x.used && /^\d+$/.test(x.raw), spec.after); if (t) v = take(t); break; }
      case 'port': {
        const t = pick(tokens, (x) => !x.used && (/^\d{1,5}$/.test(x.raw) || /^:\d{1,5}$/.test(x.raw) || /^\d{1,5}\/(tcp|udp)$/.test(x.raw)) && parseInt(x.raw.replace(/\D.*$/, '').replace(/^:/, ''), 10) <= 65535, 'port');
        if (t) { v = (t.raw.match(/\d+/) || [''])[0]; t.used = true; }
        break;
      }
      case 'mode': { const t = tokens.find((x) => !x.used && /^[0-7]{3,4}$/.test(x.raw)); if (t) v = take(t); break; }
      case 'host': {
        const t = tokens.find((x) => !x.used && (/^https?:\/\//.test(x.raw) || /^[\w.-]+@[\w.-]+$/.test(x.raw) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(x.raw) || /^\d{1,3}(\.\d{1,3}){3}$/.test(x.raw)));
        if (t) v = take(t); else { const n = pick(tokens, nameable, spec.after); if (n && /[\w]/.test(n.raw) && !bad(n.raw) && spec.loose) v = take(n); }
        break;
      }
      case 'url': { const t = tokens.find((x) => !x.used && /^(https?|ftp|git):\/\/|^git@/.test(x.raw)) || tokens.find((x) => !x.used && /^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*$/i.test(x.raw)); if (t) v = take(t); break; }
      case 'size': if (prep.size) v = prep.size; break;
      case 'sizeplain': if (prep.size) v = prep.size.slice(1); break;
      case 'days': if (prep.age && prep.age.d != null) v = String(prep.age.d); break;
      case 'mins': if (prep.age) v = String(prep.age.m != null ? prep.age.m : prep.age.d * 1440); break;
    }
    if (v == null && spec.def != null) return { v: spec.def, def: true };
    if (v != null && spec.lower) v = v.toLowerCase();
    return v == null ? null : { v };
  }

  // экранирование значений для оболочки: безопасное остаётся как есть, остальное в одинарных кавычках
  const SAFE = /^[A-Za-z0-9_@%+=:,./~-]+$/;
  const quote = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
  const esc = (v, glob) => (SAFE.test(v) || (glob && /^[A-Za-z0-9_@%+=:,./~*?-]+$/.test(v)) ? v : quote(v));

  // ---------- семейство дистрибутива ----------
  const FAM = [
    ['apt', 'ubuntu debian linuxmint mint pop raspbian kali elementary zorin neon'],
    ['dnf', 'fedora rhel centos rocky almalinux alma ol amzn nobara'],
    ['pacman', 'arch manjaro endeavouros garuda cachyos artix'],
    ['apk', 'alpine postmarketos'],
    ['zypper', 'opensuse suse sles opensuse-leap opensuse-tumbleweed'],
  ];
  function family(os) {
    const o = norm(os || '');
    for (const [f, list] of FAM) if (list.split(' ').some((x) => o === x || o.startsWith(x + '-'))) return f;
    return 'apt';
  }

  const pickL = (arr, lang) => (Array.isArray(arr) ? arr[lang === 'en' ? 1 : 0] : arr) || '';
  const fill = (tpl, vals) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vals[k] != null ? vals[k] : ''));

  // ---------- оценка рецепта ----------
  function evaluate(r, base, strip, pr, ctx) {
    const tokens = (r.mods ? strip : base).map((t) => ({ ...t, used: false, c: t.c }));
    const vocab0 = new Set([...(r.cues || []).flat().filter((x) => x[0] !== '$'), ...(r.boost || [])]);
    const cset = new Set();
    for (const t of tokens) for (const c of t.c) cset.add(c);
    if (r.mods) for (const [k, v] of Object.entries(pr.mods)) void k, void v;
    // группы сигналов: каждая группа удовлетворяется одним из понятий, один токен расходуется на группу
    let matched = 0, toolBonus = 0;
    const groups = r.cues || [];
    const need = groups.filter((x) => !(typeof x === 'string' && x[0] === '$'));
    const pending = [];
    for (const gr of groups) {
      if (typeof gr === 'string' && gr[0] === '$') { pending.push(gr.slice(1)); continue; }
      const alts = Array.isArray(gr) ? gr : [gr];
      const tok = tokens.find((t) => !t.used && alts.some((a) => t.c.has(a)));
      if (tok) { tok.used = true; matched++; if ([...tok.c].some((c) => TOOLS.has(c))) toolBonus += 2; }
    }
    const rxM = (r.rx || []).map((x) => pr.low.match(x)).find(Boolean);
    const rxHit = !!rxM;
    const rxWords = rxM ? rxM[0] : '';
    const full = (need.length > 0 && matched === need.length) || rxHit;
    // слоты
    const vals = {}, raw = {};
    let filled = 0, missing = null;
    for (const sp of r.slots || []) {
      const x = extractSlot(sp, tokens, pr, vocab0);
      if (x) { raw[sp.n] = x.v; if (!x.def) filled++; } else if (sp.req !== false && !missing) missing = sp;
    }
    for (const p of pending) if (!raw[p]) return { full: false, matched, groups: need.length, score: -1 };
    const vocab = new Set([...(r.cues || []).flat().filter((x) => x[0] !== '$'), ...(r.boost || []), ...(r.v ? r.v.map((y) => y[0]).filter((y) => typeof y === 'string') : [])]);
    let boost = 0, unused = 0;
    for (const t of tokens) {
      if (!t.c.size) continue;
      const inVocab = [...t.c].some((c) => vocab.has(c));
      const soft = [...t.c].every((c) => SOFT.has(c) || /^m_/.test(c));
      if (inVocab && (r.boost || []).some((b) => t.c.has(b))) boost++;
      else if (!inVocab && !soft && !t.used && !(rxWords && rxWords.includes(t.low))) unused++;
      else if (!inVocab && /^m_/.test([...t.c][0]) && !r.mods) unused += 0.2;
    }
    const leftover = tokens.filter((t) => nameable(t) && !t.used).length;
    let score = full ? 3 * (rxHit ? Math.max(need.length, 1) : matched) + boost + 1.2 * filled - 1.5 * unused - 0.35 * leftover : 0;
    if (rxHit) score += 5;
    if (full) score += toolBonus;
    if (missing) score -= 2.2;
    return { full, matched, groups: need.length, score, raw, missing, filled, vocab: cset };
  }

  // ---------- сборка команды ----------
  function build(r, ev, pr, ctx, lang) {
    const fam = family(ctx.os);
    const has = (c) => ev.vocab.has(c);
    const raw = ev.raw;
    const sudo = ctx.user === 'root' ? '' : 'sudo ';
    const vals = { sudo };
    for (const sp of r.slots || []) if (raw[sp.n] != null && sp.glob && /^\.\w+$/.test(raw[sp.n])) raw[sp.n] = '*' + raw[sp.n];
    for (const sp of r.slots || []) if (raw[sp.n] != null) vals[sp.n] = sp.t === 'names' ? raw[sp.n].split(/\s+/).map((x) => esc(x)).join(' ') : ['num', 'port', 'mode', 'size', 'days', 'mins'].includes(sp.t) ? raw[sp.n] : esc(raw[sp.n], sp.glob);
    const c = { has, raw, fam, user: ctx.user, vals };
    let tpl = null, vrisk = null;
    if (r.v) for (const [cond, t, rk] of r.v) if (typeof cond === 'function' ? cond(c) : has(cond)) { tpl = t; vrisk = rk; break; }
    if (tpl == null) tpl = r.cmd;
    if (typeof tpl === 'function') tpl = tpl(c);
    if (tpl && typeof tpl === 'object') tpl = tpl[fam] || tpl._ || tpl.apt;
    let cmd = fill(tpl, vals).trim().replace(/ {2,}(?=[|&>]|$)/g, ' ');
    // модификаторы вывода
    const mods = [];
    if (r.mods) {
      const m = pr.mods;
      if (m.grep) mods.push(['grep', `grep -i ${esc(m.grep)}`]);
      if (ev.vocab.has('m_uniq')) mods.push(['uniq', 'sort -u']);
      else if (ev.vocab.has('m_sort')) mods.push(['sort', 'sort']);
      if (m.head) mods.push(['head', `head -n ${parseInt(m.head, 10)}`]);
      else if (m.tail) mods.push(['tail', `tail -n ${parseInt(m.tail, 10)}`]);
      if (ev.vocab.has('m_count') && r.count) mods.push(['count', 'wc -l']);
      for (const [, piece] of mods) cmd += ' | ' + piece;
      if (m.save) cmd += ' > ' + esc(m.save);
    }
    return { cmd, mods, risk: vrisk };
  }

  // опасные пути: AutoQT не соберёт удаление или перезапись этого вообще
  const PROTECTED = /^(\/|\/\*|~|~\/|\/etc|\/usr|\/bin|\/sbin|\/lib|\/lib64|\/boot|\/var|\/root|\/home|\/dev|\/proc|\/sys|\*|\.\.|\/opt|\/srv)\/?$/;

  const MSG = {
    unknown: ['Не понял вас. Попробуйте ещё раз.', "Sorry, I didn't get that. Try again."],
    mean: ['Возможно, вы имели в виду…', 'Did you mean…'],
    need: ['Уточните: ', 'Please specify: '],
    blocked: ['Это уничтожит систему. AutoQT такое не делает.', 'That would wreck the system. AutoQT will not build it.'],
  };

  function parseOne(text, ctx) {
    const lang = ctx.lang || 'ru';
    const pr = pre(text);
    const base = tokenize(text, pr, false);
    const strip = tokenize(text, pr, true);
    const hasSignal = base.some((t) => t.c.size);
    const results = [];
    for (const r of AQ.RECIPES) {
      const ev = evaluate(r, base, strip, pr, ctx);
      results.push({ r, ev });
    }
    const full = results.filter((x) => x.ev.full && x.ev.score > 0.5).sort((a, b) => b.ev.score - a.ev.score || b.ev.groups - a.ev.groups);
    if (full.length) {
      const top = full[0];
      const { r, ev } = top;
      if (ev.missing) {
        const sp = ev.missing;
        return { ok: false, kind: 'slot', id: r.id, ask: pickL(sp.ask, lang), example: pickL(r.ex && r.ex[0] ? [r.ex[0], r.ex[1] || r.ex[0]] : '', lang), msg: MSG.need[lang === 'en' ? 1 : 0] + pickL(sp.ask, lang) };
      }
      const { cmd, mods, risk: vr } = build(r, ev, pr, ctx, lang);
      const risk = vr != null ? vr : r.risk || 0;
      // защита от катастрофических путей
      if (r.guard || risk >= 2) {
        for (const sp of r.slots || []) if (sp.t === 'path' && ev.raw[sp.n] != null && PROTECTED.test(ev.raw[sp.n].trim())) return { ok: false, kind: 'blocked', msg: MSG.blocked[lang === 'en' ? 1 : 0] };
      }
      const alts = full.slice(1).filter((x) => x.ev.score >= ev.score - 1.5 && !x.ev.missing).map((x) => build(x.r, x.ev, pr, ctx, lang).cmd).filter((c, i, a) => c !== cmd && a.indexOf(c) === i).slice(0, 2);
      const why = fill(pickL(r.why, lang), ev.raw);
      return { ok: true, id: r.id, cat: r.cat, cmd, risk, why, slots: ev.raw, warn: risk >= 2 ? fill(pickL(r.warn, lang) || '', ev.raw) : '', alts, mods: mods.map((m) => m[0]), os: family(ctx.os), osKnown: !!ctx.os };
    }
    // ничего не подошло полностью: предлагаем похожее по частичному совпадению
    if (hasSignal) {
      const part = results.filter((x) => x.ev.matched > 0 && x.r.ex).sort((a, b) => b.ev.matched / b.ev.groups - a.ev.matched / a.ev.groups || b.ev.matched - a.ev.matched);
      const seen = new Set(), sug = [];
      for (const x of part) { const ex = pickL([x.r.ex[0], x.r.ex[1] || x.r.ex[0]], lang); if (!seen.has(x.r.id)) { seen.add(x.r.id); sug.push({ id: x.r.id, text: ex }); } if (sug.length >= 3) break; }
      if (sug.length) return { ok: false, kind: 'suggest', msg: MSG.mean[lang === 'en' ? 1 : 0], suggestions: sug };
    }
    return { ok: false, kind: 'unknown', msg: MSG.unknown[lang === 'en' ? 1 : 0] };
  }

  // фразы вида «обнови пакеты, потом перезагрузи» превращаются в цепочку через &&
  const JOIN = /\s+(?:и|and)\s+(?=(?:проверь|покажи|запусти|перезапусти|останови|включи|выключи|обнови|установи|удали|создай|check|show|start|restart|stop|enable|disable|update|install|delete|create)[a-zа-я]*\s)|\s*(?:[,;]\s*)?(?:а\s+потом|и\s+потом|потом|затем|после\s+этого|после\s+чего|и\s+затем|and\s+then|then|after\s+that|afterwards)\s+/i;
  function parse(text, ctx = {}) {
    const t = String(text || '').trim();
    if (!t) return { ok: false, kind: 'unknown', msg: MSG.unknown[ctx.lang === 'en' ? 1 : 0] };
    const parts = t.split(JOIN).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) return parseOne(t, ctx);
    const res = [];
    for (const p of parts) {
      let r = parseOne(p, ctx);
      const prev = res[res.length - 1];
      if (!r.ok && r.kind !== 'blocked' && prev && prev.ok && prev.slots && prev.slots.name) { const r2 = parseOne(p + ' ' + prev.slots.name, ctx); if (r2.ok) r = r2; }
      res.push(r);
    }
    const bad = res.find((x) => !x.ok);
    if (bad) return bad;
    return { ok: true, id: res.map((x) => x.id).join('+'), cat: res[0].cat, cmd: res.map((x) => x.cmd).join(' && '), risk: Math.max(...res.map((x) => x.risk)), why: res.map((x) => x.why).join(' → '), warn: res.map((x) => x.warn).filter(Boolean).join(' '), alts: [], mods: [], chain: res.length };
  }

  // разбор команды по кускам для кнопки «что это значит»
  function explain(cmd, lang) {
    const out = [];
    for (const seg of cmd.split(/\s*(?:&&|\|\||\|)\s*/)) {
      const ws = seg.replace(/^sudo\s+/, '').split(/\s+/);
      const d = AQ.DOCS && (AQ.DOCS[ws[0] + ' ' + ws[1]] || AQ.DOCS[ws[0]]);
      if (d) out.push([seg, d[lang === 'en' ? 1 : 0]]);
    }
    return out;
  }

  AQ._concepts = conceptsOf;
  AQ._debug = (text, ctx = {}) => { const pr = pre(text), base = tokenize(text, pr, false), strip = tokenize(text, pr, true); return AQ.RECIPES.map((r) => ({ id: r.id, ev: evaluate(r, base, strip, pr, ctx) })).filter((x) => x.ev.score > -1).sort((a, b) => b.ev.score - a.ev.score).slice(0, 4).map((x) => `${x.id}:${x.ev.score.toFixed(1)}${x.ev.missing ? ' miss ' + x.ev.missing.n : ''}`); };
  AQ.parse = parse;
  AQ.explain = explain;
  AQ.family = family;
  AQ.esc = esc;
  AQ.examples = (lang) => AQ.RECIPES.filter((r) => r.ex).map((r) => ({ id: r.id, cat: r.cat, text: pickL([r.ex[0], r.ex[1] || r.ex[0]], lang) }));
  if (typeof module !== 'undefined') module.exports = AQ;
})(typeof window !== 'undefined' ? window : globalThis);

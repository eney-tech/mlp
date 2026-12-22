/* Вулик · сортування таблиць за заголовком колонки (спільне для index.html, plan.html, dostup.html)
 * Версія: sort.js v1 · 22.12.2026 (Андрій: усі звіти й таблиці — за алфавітом або сумою колонки).
 *
 * Клік по заголовку: числа й дати — від більшого, текст — за алфавітом; другий клік — навпаки; третій — початковий порядок.
 * Рядки з рівнями (відступ, g1–g3, btg / btr / btt) сортуються всередині свого рівня, розгорнуті деталі йдуть разом зі своїм рядком;
 * заголовки розділів (Статор / Ротор / Двигун) лишаються на місці, «Разом» — завжди внизу. Порожні значення — в кінці.
 * Якщо показано не всі рядки («Показати всі N»), перед сортуванням список розкривається. Вибір живе до перезавантаження сторінки.
 * Не чіпає: заголовки з власною дією (onclick), таблиці-форми з полями вводу (крім табелю .tbt і залишків складу), .rtab, .k2t, .nosort.
 * Які таблиці — атрибут data-sel тегу script. */
(function () {
  'use strict';
  const SEL = (document.currentScript && document.currentScript.dataset.sel) || 'table';
  const ST = {}, SEEN = new WeakMap();
  const css = document.createElement('style');
  css.textContent = 'th.zts{cursor:pointer;user-select:none}th.zts:hover{color:#1A5FB4}th.zts:focus-visible{outline:2px solid #1A5FB4;outline-offset:-2px}' +
    'th.zts[aria-sort]{color:#1A5FB4}th.zts[aria-sort=ascending]::after{content:" ▲";font-size:.85em}th.zts[aria-sort=descending]::after{content:" ▼";font-size:.85em}';
  document.head.appendChild(css);

  const clean = s => String(s || '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\s+/g, ' ').trim();
  function text(c) {
    if (!c) return '';
    if (c.dataset.s !== undefined) return c.dataset.s;
    const f = c.querySelector('select,input:not([type=checkbox]):not([type=radio])');
    if (f) return clean(f.tagName === 'SELECT' ? (f.selectedOptions[0] || {}).textContent : f.value);
    let s = '';
    (function walk(n) { n.childNodes.forEach(x => { if (x.nodeType === 3) s += x.data; else if (x.nodeType === 1 && !x.classList.contains('info') && x.tagName !== 'BUTTON') { if (x.tagName === 'BR' || x.tagName === 'DIV') s += ' '; walk(x); } }); })(c);
    return clean(s).replace(/^[▸▾▲▼🚩⚠\s]+(?=\S)/u, '');
  }
  const EMPTY = /^(|[—–\-·✓]|без ціни|на ставці|немає|не вказано)$/i;
  const NUM = /^([+\-−–±]?)\s*[$₴]?\s*(\d{1,3}(?: \d{3})+|\d+)(?:,(\d+))?/;
  const UNIT = /^\s*(%|₴|грн|шт\.?|год|хв|с|дн\.?|днів|кг|г|мл|л|см|м|поз\.?|уп\.?|пов\.?|тис\.?)?\s*(?:\([^)]*\))?$/i;
  /** дата / час → число або null. Без року: місяць, що ще не настав, — торішній */
  function date(s) {
    const x = s.replace(/^(пн|вт|ср|чт|пт|сб|нд)\.?\s+/i, '');
    let m = /^(\d{1,2})\.(\d{2})(?:\.(\d{4}|\d{2}))?(?![\d,])(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(x);
    if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) {
      const n = new Date(); let y = m[3] ? +m[3] : n.getFullYear(); if (y < 100) y += 2000;
      if (!m[3] && +m[2] > n.getMonth() + 7) y--;
      return Date.UTC(y, m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x); if (m) return Date.UTC(+m[1], m[2] - 1, +m[3]);
    m = /^(\d{1,2}):(\d{2})$/.exec(x); return m ? +m[1] * 60 + +m[2] : null;
  }
  /** loose — колонка чисел (вирівняна праворуч): береться перше число («12 з 40», «100 / 5») */
  function num(s, loose) {
    const m = NUM.exec(s); if (!m) return null;
    const rest = s.slice(m[0].length); if (!loose && !UNIT.test(rest)) return null;
    let v = parseFloat(m[2].replace(/ /g, '') + (m[3] ? '.' + m[3] : ''));
    if (/^\s*хв/.test(rest)) v *= 60; else if (/^\s*год/.test(rest)) v *= 3600;   // «40 с», «2 хв» — разом
    return /[\-−–]/.test(m[1]) ? -v : v;
  }
  const cellAt = (tr, i) => { let k = 0; for (const c of tr.cells) { if (i < k + c.colSpan) return c; k += c.colSpan; } return null; };
  const isR = c => !!c && (/(^|\s)(r|v|num)(\s|$)/.test(c.className) || c.style.textAlign === 'right');

  function headRow(t) {
    if (t.tHead && t.tHead.rows.length) return t.tHead.rows[t.tHead.rows.length - 1];
    let h = null; for (const r of t.rows) { if (r.cells.length && [...r.cells].every(c => c.tagName === 'TH')) h = r; else break; } return h;
  }
  function bodyRows(t, h) {
    const rs = [...t.rows], out = []; let on = false;
    for (const r of rs) { if (r === h) { on = true; continue; } if (on && r.parentNode.tagName !== 'TFOOT' && r.parentNode.tagName !== 'THEAD') out.push(r); }
    return out;
  }
  const single = r => r.cells.length === 1 && r.cells[0].colSpan > 1;
  const isSec = r => single(r) && (r.cells[0].classList.contains('zgh') || r.classList.contains('r15g') || r.classList.contains('btg'));
  const isTot = r => r.classList.contains('tot') || /^(разом|усього|всього)(\s|:|$)/i.test(text(r.cells[0]));
  function depth(r) {
    const m = /(?:^|\s)g([123])(?:\s|$)/.exec(r.className); if (m) return +m[1];
    if (r.classList.contains('btr')) return 2; if (r.classList.contains('btt')) return 3;
    return parseFloat((r.cells[0] || {}).style ? r.cells[0].style.paddingLeft : '') || 0;
  }
  function eligible(t) {
    if (t.matches('.rtab,.k2t,.nosort') || t.querySelector('[rowspan]')) return null;
    const h = headRow(t); if (!h) return null;
    const rs = bodyRows(t, h); if (rs.length < 2 || new Set(rs.map(r => r.parentNode)).size > 1) return null;
    if (!t.matches('.tbt') && !t.querySelector('tr.btg') && t.querySelector('td select,td input:not([type=checkbox]):not([type=radio]),td textarea')) return null;
    return { h: h, rs: rs };
  }
  /** Рядки → розділи з деревом рівнів: [{ head, nodes: [{ r, d, kids }], pins }] */
  function tree(rs) {
    const secs = [{ head: null, top: [], nodes: [], pins: [] }]; let st = [];
    rs.forEach(r => {
      let s = secs[secs.length - 1];
      if (isSec(r)) { secs.push({ head: r, top: [], nodes: [], pins: [] }); st = []; return; }
      if (isTot(r)) { s.pins.push(r); st = []; return; }
      const det = single(r), d = det ? 1e6 : depth(r), n = { r: r, d: d, det: det, kids: [] };
      while (st.length && st[st.length - 1].d >= d) st.pop();
      if (det && !st.length) { (s.nodes.length ? s.pins : s.top).push(r); return; }
      (st.length ? st[st.length - 1].kids : s.nodes).push(n); if (!det) st.push(n);
    });
    return secs;
  }
  /** Значення колонки i для сусідніх рядків: числа / дати, якщо такі щонайменше 80 % непорожніх, інакше — текст */
  function keys(ns, i) {
    const cs = ns.map(n => cellAt(n.r, i)), ts = cs.map(text), full = ts.map(s => !EMPTY.test(s)), n = full.filter(Boolean).length;
    const loose = cs.some(isR), dv = ts.map((s, k) => full[k] ? date(s) : null), nv = ts.map((s, k) => full[k] ? num(s, loose) : null);
    const cnt = a => a.filter(x => x !== null).length, ok = a => n > 0 && cnt(a) >= n * .8;
    const v = ok(dv) ? dv : ok(nv) ? nv : null;
    return { num: !!v, v: v || ts.map((s, k) => full[k] ? s : null), n: n };
  }
  const COL = new Intl.Collator('uk', { numeric: true, sensitivity: 'base' });
  function order(ns, i, dir) {
    const fix = ns.filter(n => n.det), mv = ns.filter(n => !n.det), K = keys(mv, i), ix = mv.map((n, k) => k);
    ix.sort((a, b) => { const x = K.v[a], y = K.v[b]; if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0) || a - b;
      return (K.num ? x - y : COL.compare(x, y)) * dir || a - b; });
    return fix.concat(ix.map(k => mv[k]));
  }
  function flat(ns, i, dir, out) { (dir ? order(ns, i, dir) : ns).forEach(n => { out.push(n.r); flat(n.kids, i, dir, out); }); return out; }

  const label = th => text(th) || '#';
  function colOf(h, st) { let k = 0; const seen = {}; for (const c of h.cells) { const l = label(c); seen[l] = (seen[l] || 0) + 1; if (l === st.l && seen[l] === st.k) return { th: c, i: k }; k += c.colSpan; } return null; }
  function sigOf(t, h) {
    const box = t.closest('details[id],[id^=zfs_]'), s = location.search.replace(/[?&](dt|hl)=[^&]*/g, '').slice(0, 40) + '|' + (box ? box.id : '') + '|' + [...h.cells].slice(0, 4).map(label).join('¦');
    const same = [...document.querySelectorAll(SEL)].filter(x => { const y = SEEN.get(x); return y && y.sig0 === s; });
    return s + '|' + same.length;
  }
  /** «Показати всі N» — кнопка одразу після таблиці (до наступної таблиці) */
  function moreBtn(t) {
    const box = t.closest('details,.card') || t.parentNode, F = Node.DOCUMENT_POSITION_FOLLOWING;
    const next = [...box.querySelectorAll('table')].find(x => !t.contains(x) && (t.compareDocumentPosition(x) & F));
    return [...box.querySelectorAll('button')].find(b => /^Показати всі/.test(clean(b.textContent)) && (t.compareDocumentPosition(b) & F) && (!next || (b.compareDocumentPosition(next) & F))) || null;
  }
  function apply(t) {
    const m = SEEN.get(t); if (!m || !m.h.isConnected) return;
    const st = ST[m.sig], c = st && colOf(m.h, st), body = m.rs[0].parentNode;
    [...m.h.cells].forEach(th => th.removeAttribute('aria-sort'));
    if (c) c.th.setAttribute('aria-sort', st.dir > 0 ? 'ascending' : 'descending');
    const out = []; tree(m.rs).forEach(s => { if (s.head) out.push(s.head); out.push(...s.top); flat(s.nodes, c ? c.i : 0, c ? st.dir : 0, out); out.push(...s.pins); });
    const tail = m.rs.reduce((a, r) => a.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING ? r : a).nextSibling, f = document.createDocumentFragment();
    out.forEach(r => f.appendChild(r)); body.insertBefore(f, tail && tail.parentNode === body ? tail : null);
  }
  function scan() {
    document.querySelectorAll(SEL).forEach(t => {
      if (SEEN.has(t)) return;
      const e = eligible(t); if (!e) return;   // порожня чи ще не заповнена — перевіримо при наступній зміні
      const s0 = sigOf(t, e.h); SEEN.set(t, { h: e.h, rs: e.rs, sig: s0, sig0: s0.slice(0, s0.lastIndexOf('|')) });
      const m = SEEN.get(t); let k = 0;
      [...e.h.cells].forEach((th, j) => {
        const i = k; k += th.colSpan;
        if (th.onclick || th.colSpan > 1) return;
        if (!clean(th.textContent)) { if (j) return; th.textContent = 'Назва'; }   // перша колонка без назви; смуги й кнопки без назви не сортуємо
        th.classList.add('zts'); th.tabIndex = 0; if (!th.title) th.title = 'Сортувати';
      });
      if (ST[m.sig]) { if (moreBtn(t)) delete ST[m.sig]; else apply(t); }   // список знову згорнуто — початковий порядок
    });
  }
  function hit(th) {
    const t = th.closest('table'), m = SEEN.get(t); if (!m || th.parentNode !== m.h) return;
    const l = label(th); let k = 0, i = 0, at = 0; for (const c of m.h.cells) { if (label(c) === l) k++; if (c === th) { i = at; break; } at += c.colSpan; }
    const st = ST[m.sig], same = st && st.l === l && st.k === k;
    const ns = tree(m.rs).reduce((a, s) => a.concat(s.nodes), []), d0 = keys(ns.filter(n => !n.det), i).num ? -1 : 1;
    if (!same) ST[m.sig] = { l: l, k: k, dir: d0, d0: d0 }; else if (st.dir === st.d0) st.dir = -st.d0; else delete ST[m.sig];
    const b = ST[m.sig] && moreBtn(t); if (b) b.click(); else apply(t);
  }
  document.addEventListener('click', e => { const th = e.target.closest && e.target.closest('th.zts'); if (!th || e.target.closest('.info,button,a,select,input')) return; hit(th); });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('zts')) { e.preventDefault(); hit(e.target); } });
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();

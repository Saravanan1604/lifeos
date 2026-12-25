// ============================================================
//  dupes.js — build 755: the same payment saved twice
//  You typed "KFC 412", the bank calls it "DEVYANI INTL" a day later: one payment, two entries.
//  _dpLook(a, b) is the one place that decides, from the amount, the day, the two names, the
//  account and the bank's own payment number:
//    lv 2 = the same (same day and name, or same number) · lv 1 = maybe: the app asks · null = two payments
//  Used when you type, by quick add and voice, by every import, and for the entries you already have.
//  Nothing is deleted or left out unseen. Your answers are kept in STATE.dupeNames.
// ============================================================

// ── what we know about an entry ──
// The bank's own number for a payment: 12 digits (UPI, IMPS, UTR), or the long code of a NEFT / RTGS
function _dpRef(raw) {
  const s = String(raw || ''), m = s.match(/(?:upi|utr|rrn|imps|ref)[^\d]{0,16}(\d{12})(?!\d)/i) || s.match(/(?:^|\D)(\d{12})(?!\d)/) || (/neft|rtgs/i.test(s) && s.match(/\b((?=(?:[A-Z]*\d){8})[A-Z0-9]{14,22})\b/));
  return m ? m[1] : '';
}
const _dpDay = d => Date.UTC(+d.slice(0, 4), d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const _dpAt = (day, amt) => day * 1e7 + Math.round(amt);
// Entries by day + amount. `base` = an index that is ready already (the saved entries, while you check an import).
function _dpIndex(list, base) {
  const ix = { base, at: new Map(), amt: new Map(), meta: new Map() }, put = (m, k, t) => { const l = m.get(k); l ? l.push(t) : m.set(k, [t]); };
  list.forEach(t => {
    const amt = Money.amt(t), day = _dpDay(Money.day(t) || ''), inn = t.type === 'income'; if (!(amt > 0) || isNaN(day)) return;
    ix.meta.set(t, { amt, day, inn, made: Date.parse(t.createdAt) || 0 }); put(ix.at, _dpAt(day, amt), t); put(ix.amt, amt + (inn ? '+' : ''), t);
  });
  // Saved within the same second: they came from one file. Typed entries always have a time.
  let first = 0, prev = 0, one = [];
  const close = () => { one.forEach(([t, m]) => { m.batch = first; m.from = t.via || (/^rec_/.test(t.id || '') ? 'auto' : 'time' in t || (one.length < 2 && m.made) ? 'hand' : 'file'); }); one = []; };   // read before, by an older version: 'file'
  [...ix.meta].sort((a, b) => a[1].made - b[1].made).forEach(e => { if (!one.length || e[1].made - prev > 1500) { close(); first = e[1].made; } prev = e[1].made; one.push(e); }); close();
  return ix;
}
const _dpMeta = (ix, t) => ix.meta.get(t) || (ix.base && ix.base.meta.get(t));
function _dpNearBy(ix, t, fn) {   // entries around this day with (nearly) this amount
  const m = _dpMeta(ix, t); if (!m) return;
  for (let d = -5; d <= 5; d++) for (let a = Math.abs(d) < 2 ? -5 : -1; a <= (Math.abs(d) < 2 ? 5 : 1); a++) {
    const k = _dpAt(m.day + d, Math.round(m.amt) + a);
    for (let x = ix; x; x = x.base) (x.at.get(k) || []).forEach(o => { if (o !== t) fn(o); });
  }
}
// On how many other days was this amount paid (within `span` days), by the same name if you give one
function _dpDays(ix, t, u, span, key) {
  const m = _dpMeta(ix, t), n = _dpMeta(ix, u), days = new Set();
  for (let x = ix; x; x = x.base) (x.amt.get(m.amt + (m.inn ? '+' : '')) || []).forEach(o => { const q = x.meta.get(o); if (Math.abs(q.day - m.day) <= span && q.day !== m.day && q.day !== n.day && (!key || _dpKey(o, q) === key)) days.add(q.day); });
  return days.size;
}
const _dpKey = (t, m) => (m.key != null ? m.key : (m.key = _acKey(t.description || '')));

// ── two names: 3 the same · 2 alike (a shared word, or the same kind of shop) · 1 can't tell · 0 different (or you said so) ──
const _DP_PLAIN = new Set('store stores shop hotel mess medical medicals pharmacy agency agencies traders trading enterprises enterprise services service center centre super market supermarket mart food foods restaurant bakery sweets textiles mobiles station auto bill recharge fees school college hospital clinic house home general'.split(' '));
function _dpWord(x, y) {   // the same word, its beginning, or one letter wrong
  if (x === y) return true;
  const n = Math.min(x.length, y.length); if (n < 5) return false;
  if (x.startsWith(y) || y.startsWith(x)) return true;
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0, j = 0; while (i < n && x[i] === y[i]) i++; while (j < n - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return Math.max(x.length, y.length) - i - j <= 1;
}
const _dpKind = t => { const g = t.description ? autoCategory(t.description, t.type) : null, c = (g ? g.cat : t.category) || ''; return /^other/i.test(c) ? '' : c; };
const _dpNames = (x, y) => [x, y].sort().join('|');
function _dpName(a, b, x, y) {
  let kinds = null; const kind = () => kinds || (kinds = [_dpKind(a), _dpKind(b)]);
  if (x && y) {
    if (x === y) return 3;
    const said = (STATE.dupeNames || {})[_dpNames(x, y)]; if (said) return said === 'same' ? 3 : 0;
    const p = x.split(' '), q = y.split(' '), [s, l] = p.length <= q.length ? [p, q] : [q, p];
    if (s.every(w => l.some(v => _dpWord(w, v))) && (s.join('').length > 4 || (kind()[0] && kind()[0] === kind()[1]))) return 3;   // "KFC" in "KFC PERAMBUR"
    if (p.some(w => w.length > 3 && !_DP_PLAIN.has(w) && q.some(v => _dpWord(w, v)))) return 2;
  }
  const [c, e] = kind();
  return !c || !e ? 1 : c === e ? 2 : 0;
}

// ── the decision ──
const _dpPair = (a, b) => '#' + [a.id, b.id].sort().join(','), _dpOften = (x, amt) => '=' + x + '|' + amt;
function _dpLook(a, b, ix) {
  const A = _dpMeta(ix, a), B = _dpMeta(ix, b); if (!A || !B || A.inn !== B.inn) return null;
  const d = Math.abs(A.day - B.day), gap = Math.abs(A.amt - B.amt), same = gap < 0.005, amt = Math.max(A.amt, B.amt), said = STATE.dupeNames || {};
  if (d > 5 || (a.id && b.id && said[_dpPair(a, b)])) return null;   // you answered for these two
  const hand = m => m.from === 'hand' || m.from === 'bulk', typed = hand(A) && hand(B), res = (lv, n) => (lv ? { lv, n, d, gap, ref: false, fa: A.from, fb: B.from } : null);
  const list = A.batch === B.batch && A.from === B.from && A.from !== 'hand' && !(a._row && b._row && A.from === 'sms') && (A.batch || a._row);
  if (list) return null;   // one file lists a payment once
  if (a.ref && b.ref && same) {
    if (a.ref === b.ref) return { ...res(2, 3), ref: true };
    if (/^\d{12}$/.test(a.ref) && /^\d{12}$/.test(b.ref)) return null;   // two numbers = two payments
  }
  const x = _dpKey(a, A), n = _dpName(a, b, x, _dpKey(b, B));
  if (!A.made && !B.made && A.from === 'file' && B.from === 'file') return res(+(n === 3 && d === 0 && same), n);   // very old imports: maybe one file
  if (!same) {   // typed without the paise, or rounded
    if (hand(A) === hand(B)) return null;
    if (gap >= 1 || (A.amt % 1 && B.amt % 1)) return res(+(gap <= 5 && gap <= amt * 0.03 && n === 3 && d <= 1), n);
  }
  let o = -1; const other = () => (o < 0 ? (o = _dpDays(ix, a, b, 25)) : o), few = () => other() < 3, habit = () => !!said[_dpOften(x, A.amt)] || _dpDays(ix, a, b, 45, x) >= 3;
  const odd = () => (amt >= 1000 ? amt % 100 !== 0 : amt >= 100 && amt % 10 !== 0) && !other();   // ₹1,847, seen only here, says more than ₹50
  if (typed) {
    const min = Math.abs(A.made - B.made) / 6e4;
    if (n === 3) return res(d === 0 ? (min < 0.1 && a.time === b.time ? 2 : +(min < 10 || !habit())) : d === 1 ? +(amt >= 100 && !habit()) : +(d <= 3 && odd()), n);
    return res(d === 0 && n === 2 && amt >= 200 ? +few() : +((d === 0 || (d === 1 && n === 2 && amt >= 500)) && odd()), n);
  }
  if (A.from === B.from && A.from !== 'file' && d) return null;   // the same source always shows the same date
  const acct = (t, m) => (hand(m) && t.source === (STATE.settings || {}).defaultAccount ? '' : t.source || t._me || ''), mine = acct(a, A), yours = acct(b, B);   // the default account fills itself in: it proves nothing
  const clash = mine && yours ? mine !== yours : /^cash:/.test(mine || yours) && /^(pdf|csv|sms)$/.test(mine ? B.from : A.from);
  if (clash && (n < 2 || d > 1)) return null;
  const lv = n === 3 ? (d === 0 ? (same && !clash ? 2 : 1) : d === 1 ? 1 : d <= 3 ? +!habit() : +odd())
    : n === 2 ? (d <= 1 ? 1 : d <= 3 ? +few() : +(amt >= 500 && odd()))
    : n === 1 ? (d === 0 ? 1 : d === 1 ? +few() : +(d <= 3 && amt >= 100 && !other()))
    : +((d === 0 || (d === 1 && amt >= 500)) && odd());
  return res(lv, n);
}
// The best partner for each entry of `list`; every entry is used once (two teas need two teas)
function _dpPairs(list, ix, ok, apart) {
  const hits = [], ua = new Set(), ub = apart ? new Set() : ua;
  list.forEach(a => _dpNearBy(ix, a, b => { if (!ok(a, b)) return; const h = _dpLook(a, b, ix); if (h) hits.push({ a, b, ...h, s: h.lv * 1000 + (h.ref ? 500 : 0) + h.n * 20 - h.d * 15 - h.gap * 5 }); }));
  return hits.sort((x, y) => y.s - x.s).filter(h => !ua.has(h.a) && !ub.has(h.b) && ua.add(h.a) && ub.add(h.b));
}
let _dpSavedIx = null;   // the saved entries, ready to compare (built again when the list changes)
function _dpSaved() {
  const tx = STATE.transactions || [];
  if (!_dpSavedIx || _dpSavedIx.tx !== tx || _dpSavedIx.n !== tx.length || _dpSavedIx.top !== tx[0]) _dpSavedIx = { tx, n: tx.length, top: tx[0], ix: _dpIndex(tx) };
  return _dpSavedIx.ix;
}
// New entries (rows of an import, or the one you type) that may be in the list already → [{ a: new, b: saved, lv… }]
function dupeMatch(rows) {
  const at = new Map(rows.map((r, i) => [r, i]));
  return _dpPairs(rows, _dpIndex(rows, _dpSaved()), (r, t) => !at.has(t) || (r.via === 'sms' && at.get(t) < at.get(r)), true);
}
// Pairs that are both in your list
function dupesFound() {
  _dpSavedIx = null; const ix = _dpSaved(), tx = STATE.transactions || [], at = new Map(tx.map((t, i) => [t, i])), no = _dcIgnored();
  const many = {}; tx.forEach(t => { const k = _dcSame(t); many[k] = (many[k] || 0) + 1; });   // 3 or more exact copies have their own fix in Check my data
  return _dpPairs(tx, ix, (a, b) => at.get(a) < at.get(b) && !no.has('dup:' + [a.id, b.id].sort().join(',')) && many[_dcSame(a)] < 3 && many[_dcSame(b)] < 3);
}
// How many, for the Home notice and Check my data. Looked up again only when an entry or an answer changed.
let _dpMemo = null;
function dupesInfo() {
  const k = JSON.stringify([STATE.dupeNames, (STATE.settings || {}).dcIgnore]) + (STATE.transactions || []).map(t => [t.id, t.type, t.amount, t.date, t.description, t.category, t.source].join()).join();
  if (!_dpMemo || _dpMemo.k !== k) { const l = dupesFound(); _dpMemo = { k, n: l.length, sum: l.reduce((s, h) => s + Money.amt(h.a), 0), sure: l.some(h => h.lv === 2), key: l.length + ':' + l.map(h => _dpPair(h.a, h.b)).sort()[0] }; }
  return _dpMemo;
}
// What you said is remembered: for the two names, for this name and amount, and for these two entries
function dupeSay(a, b, same) {
  const m = STATE.dupeNames = STATE.dupeNames || {}, x = _acKey(a.description || ''), y = _acKey(b.description || '');
  if (x && y && x !== y) m[_dpNames(x, y)] = same ? 'same' : 'no';
  if (!same && x && x === y) m[_dpOften(x, Money.amt(a))] = 'no';
  if (!same && a.id && b.id) m[_dpPair(a, b)] = 'no';
}
const _dpLive = t => (STATE.transactions || []).find(x => x === t || (t.id && x.id === t.id));   // sync may have replaced the list meanwhile

// ── one of the two stays, and takes what it does not have from the other ──
const _DP_FIELDS = ['description', 'amount', 'date', 'time', 'category', 'icon', 'subcategory', 'tag', 'source', 'receipt', 'ref'];
function _dpFill(keep, from) {
  const o = {}; _DP_FIELDS.forEach(f => { if (!keep[f] && from[f] && f !== 'category' && f !== 'icon') o[f] = from[f]; });
  if (/^other|^$/i.test(keep.category || '') && !/^other|^$/i.test(from.category || '')) Object.assign(o, { category: from.category, icon: from.icon || catIcon(from.category) });
  return o;
}
const _dpBest = h => {   // which one to keep: typed by you, then the one with a category, then the one you had first (b)
  if (h.b._row) return 1;
  const score = (t, from) => (/hand|bulk/.test(from) ? 4 : 0) + (/^other|^$/i.test(t.category || '') ? 0 : 2) + (t.source ? 1 : 0);
  return score(h.a, h.fa) > score(h.b, h.fb) ? 0 : 1;
};
function _dpInto(saved, t, useNew) {   // a new entry that is in the list already: nothing is added
  const old = _dpLive(saved); if (!old) return;
  const cat = !/^other|^$/i.test(t.category || ''), won = Object.fromEntries(_DP_FIELDS.filter(f => t[f] && (cat || !/category|icon/.test(f))).map(f => [f, t[f]]));
  if (cat) won.icon = t.icon || catIcon(t.category);
  _editTxInAccount(old, () => Object.assign(old, useNew ? won : _dpFill(old, t)));
}
function _dpDrop(k, g) {   // two saved entries → one. Returns how to undo it.
  const keep = _dpLive(k), gone = _dpLive(g); if (!keep || !gone) return null;
  const was = { ...keep }, had = _reverseTxFromAccount(gone), rules = (STATE.recurring || []).filter(r => r.sourceTxId === gone.id), fill = _dpFill(keep, gone);
  if (!had) delete fill.source;
  STATE.transactions = STATE.transactions.filter(t => t !== gone); binPut([{ t: gone, linked: had }]); rules.forEach(r => { r.sourceTxId = keep.id; });
  if (gone.recurringId && !keep.recurringId) fill.recurringId = gone.recurringId;
  _editTxInAccount(keep, () => Object.assign(keep, fill));
  return () => {
    const now = _dpLive(keep); if (now) _editTxInAccount(now, () => { Object.keys(now).forEach(f => delete now[f]); Object.assign(now, was); });
    STATE.trash = STATE.trash.filter(x => x.t.id !== gone.id); STATE.transactions.unshift(gone); if (had) _applyTxToAccount(gone); rules.forEach(r => { r.sourceTxId = gone.id; });
  };
}

// ── the question: both entries side by side ──
const _dpD = (t, week) => new Date(Money.day(t) + 'T00:00:00').toLocaleDateString('en-IN', { ...(week ? { weekday: 'short' } : {}), day: 'numeric', month: 'short' });
const _DP_FROM = { hand: 'typed by you', bulk: 'typed by you', auto: 'repeating bill', pdf: 'from a PDF', csv: 'from a file', sms: 'from an SMS', screenshot: 'from a screenshot', file: 'from an import' };
let _dpS = null;   // { mode: 'new' | 'import' | 'saved', list: [{ items: [pair…], same, keep }], done }
function _dpGroup(pairs, preset, saved) {   // the same two names many times = one question
  const G = new Map();
  pairs.forEach((h, i) => {
    const x = _acKey(h.a.description || ''), y = _acKey(h.b.description || ''), k = h.n < 3 && x && y ? h.lv + (saved ? _dpNames(x, y) : x + '>' + y) : i, l = G.get(k); if (!l) return G.set(k, [h]);
    l.push(_acKey(l[0].a.description) === x ? h : { ...h, a: h.b, b: h.a, fa: h.fb, fb: h.fa });
  });
  return [...G.values()].map(items => ({ items, same: preset(items[0]), keep: _dpBest(items[0]) }));
}
function _dpOpen(mode, list, done) {
  dupeClose(); _dpS = { mode, list, done };
  const el = document.createElement('div'); el.id = 'dp-sheet'; el.onclick = e => { if (e.target === el) dupeClose(true); }; el.onkeydown = e => { if (e.key === 'Escape') dupeClose(true); }; document.body.appendChild(el);
  _dpDraw(); el.querySelector('.dp-box').focus({ preventScroll: true });   // also puts the phone's keyboard away
}
function dupeClose(byYou) { const el = document.getElementById('dp-sheet'); if (el) el.remove(); if (byYou && _dpS && _dpS.mode !== 'saved') toast('Nothing added yet', 'info'); _dpS = null; }
function _dpCard(x, i) {
  const h = x.items[0], more = x.items.slice(1), saved = _dpS.mode === 'saved', fixed = _dpS.mode === 'new' || h.b._row, N = t => t.description || t.category || 'No name';
  const why = [h.ref ? 'same bank number' : h.n < 3 ? 'other name' : 'same name', h.d ? `${h.d} day${h.d > 1 ? 's' : ''} apart` : 'same day', h.gap >= 0.005 ? 'amount a little different' : ''].filter(Boolean).join(' · ');
  const box = (t, k) => `<button type="button" class="dp-e${x.same ? (x.keep === k ? ' on' : ' off') : ''}" ${fixed ? 'disabled' : `onclick="_dpKeep(${i},${k})" aria-pressed="${!!x.same && x.keep === k}"`}>
      <em>${x.same ? (x.keep === k ? 'Keep' : saved ? 'Remove' : 'Leave out') : saved ? (k ? 'First' : 'Second') : k ? (h.b._row ? 'Also in this list' : 'In your list') : 'New'}</em>
      <b class="${h.n < 3 ? 'df' : ''}">${esc(N(t))}</b><span class="${h.d ? 'df' : ''}">${_dpD(t, true)}</span>${h.gap >= 0.005 ? `<span class="df">${fmt(Money.amt(t))}</span>` : ''}
      <small>${esc([t.category, t.source ? _sourceLabel(t.source).replace(/^\S+\s/, '') : ''].filter(Boolean).join(' · '))}</small><small>${_DP_FROM[k ? h.fb : h.fa] || ''}</small></button>`;
  return `<div class="dp-c" id="dp-c-${i}"><div class="dp-top"><b>${h.a.type === 'income' ? '+' : '−'}${fmt(Money.amt(h.a))}</b><span>${why}</span></div>
    <div class="dp-two">${box(h.b, 1)}${box(h.a, 0)}</div>
    ${more.length ? `<p class="dp-more">The same two names again: ${more.slice(0, 4).map(o => `${fmt(Money.amt(o.a))} on ${_dpD(o.a)}`).join(', ')}${more.length > 4 ? ` and ${more.length - 4} more` : ''}. Your answer counts for all ${x.items.length}.</p>` : ''}
    <div class="dp-ans"><button type="button" class="${x.same === true ? 'on' : ''}" onclick="_dpAnswer(${i},true)">Same: keep one</button><button type="button" class="${x.same === false ? 'on' : ''}" onclick="_dpAnswer(${i},false)">Both are real</button></div></div>`;
}
function _dpDraw() {
  const s = _dpS, el = document.getElementById('dp-sheet'), old = el.querySelector('.dp-list'), top = old ? old.scrollTop : 0, n = s.list.length;
  const sub = { new: 'You may have this one already.', import: `${n === 1 ? 'One entry looks' : n + ' entries look'} like something in your list. Check before saving.`, saved: 'Same amount, close dates. Tap the one you want to keep.' }[s.mode];
  el.innerHTML = `<div class="dp-box" role="dialog" aria-modal="true" aria-label="Same payment?" tabindex="-1"><div class="dp-hd"><span class="dp-ic"><i data-lucide="copy"></i></span><div><b>Same payment?</b><small>${sub}</small></div><button type="button" class="dp-x" onclick="dupeClose(true)" aria-label="Close"><i data-lucide="x"></i></button></div>
    <div class="dp-list">${n > 3 && s.mode === 'import' ? '<div class="dp-all"><button type="button" onclick="_dpAll(true)">All the same</button><button type="button" onclick="_dpAll(false)">All are new</button></div>' : ''}${s.list.map(_dpCard).join('')}</div>
    ${s.mode === 'new' ? '' : `<div class="dp-ft"><span>${_dpSum()}</span><button type="button" class="dp-go" onclick="_dpDone()" ${s.mode === 'saved' && !s.list.some(x => x.same) ? 'disabled' : ''}>${s.mode === 'import' ? 'Save' : `Remove ${_dpCount(true) || ''} ${_dpCount(true) === 1 ? 'copy' : 'copies'}`}</button></div>`}</div>`;
  el.querySelector('.dp-list').scrollTop = top; _lucideRefresh();
}
const _dpCount = same => _dpS.list.filter(x => x.same === same).reduce((n, x) => n + x.items.length, 0);
function _dpSum() {
  if (_dpS.mode === 'import') return `<b>${_dpCount(true)}</b> the same · <b>${_dpCount(false)}</b> new`;
  const sum = inc => _dpS.list.filter(x => x.same).reduce((n, x) => n + x.items.filter(h => (h.a.type === 'income') === inc).reduce((m, h) => m + Money.amt(x.keep ? h.a : h.b), 0), 0), out = sum(false), inn = sum(true);
  return [out && `<b>${fmt(out)}</b> less expense`, inn && `<b>${fmt(inn)}</b> less income`].filter(Boolean).join('<br/>') || `${_dpS.list.length} to check`;
}
function _dpKeep(i, k) { Object.assign(_dpS.list[i], { keep: k, same: true }); _dpDraw(); }
function _dpAll(v) { _dpS.list.forEach(x => { x.same = v; }); _dpDraw(); }
function _dpAnswer(i, same) {
  const s = _dpS, x = s.list[i]; x.same = same;
  if (s.mode === 'new') { dupeClose(); return s.done(x); }
  if (s.mode === 'saved' && !same) {   // both stay: the card goes
    x.items.forEach(h => dupeSay(h.a, h.b, false)); saveState(); s.list.splice(i, 1);
    toast('OK, both stay in your list', 'success');
    if (!s.list.length) { dupeClose(); return _dpShow(); }
  }
  _dpDraw();
}
function _dpDone() {
  const s = _dpS; if (s.mode === 'import') { dupeClose(); return s.done(s.list); }
  const undo = [], names = JSON.stringify(STATE.dupeNames || {}); let n = 0;
  s.list.filter(x => x.same).forEach(x => x.items.forEach(h => { const back = x.keep ? _dpDrop(h.b, h.a) : _dpDrop(h.a, h.b); if (!back) return; dupeSay(h.a, h.b, true); undo.push(back); n++; }));
  dupeClose(); if (!n) return;
  saveState(); if (typeof autoSyncGoals === 'function') autoSyncGoals(); _dpShow();
  showUndoSnack(`${n} ${n === 1 ? 'copy' : 'copies'} removed`, () => { undo.reverse().forEach(f => f()); STATE.dupeNames = JSON.parse(names); saveState(); _dpShow(); toast('Put back as before', 'success'); });
}
const _dpShow = () => navigate(currentPage || 'transactions', true);

// Entries that are in your list twice (Home notice, Check my data)
function openDupes() {
  const pairs = dupesFound().sort((x, y) => y.lv - x.lv || Money.day(y.a).localeCompare(Money.day(x.a)));
  if (!pairs.length) { toast('No entry is saved twice ✓', 'success'); return; }
  _dpOpen('saved', _dpGroup(pairs, h => (h.lv === 2 ? true : null), true));
}

// One new entry (typed, quick add, voice). Asks if it may be in the list already, and returns true then.
// isNew(old) = "Both are real": save it · isOld() = "Same": the entry in the list stays, nothing is added
function dupeAsk(t, isNew, isOld) {
  _dpSavedIx = null; const h = dupeMatch([t = { time: '', ...t, createdAt: new Date().toISOString() }])[0]; if (!h) return false;
  const x = _dpGroup([h], () => null)[0];
  _dpOpen('new', [x], r => {
    if (!r.same) return isNew(h.b);
    dupeSay(h.a, h.b, true); _dpInto(h.b, { ...t, amount: 0, date: '' }, r.keep === 0); saveState();   // your words, the bank's amount and day
    const k = _dpLive(h.b) || h.b; toast(`Kept one: ${k.description || k.category} ${fmt(Money.amt(k))} ✓`, 'success'); isOld();
  });
  return true;
}

// ── imports. Every row that may be in your list already has x = { h: the pair, same: true (left out) / false (new) / null (not answered), said: by you, keep } ──
const _dpState = (was, h) => (!h ? null : was && was.said && was.h.b === h.b ? { ...was, h } : { h, same: h.lv === 2 || null, said: false, keep: _dpBest(h) });
const _dpPick = x => x && _dpNames(_acKey(x.h.a.description), _acKey(x.h.b.description || ''));   // the same two names in other rows follow your answer
function _dpLine(x, on) {   // the line under the row. on(same) = the code of a button
  const h = x.h, o = h.b, txt = `<b>${esc(o.description || o.category)}</b>, ${h.gap >= 0.005 ? fmt(Money.amt(o)) + ', ' : ''}${_dpD(o)}${o._row ? ', in this list' : ''}`;
  const btn = (same, l) => `<button type="button" class="${same ? '' : 'no'}" onclick="${on(same)}">${l}</button>`;
  return x.same ? `<i data-lucide="copy-check"></i><span>${o._row ? 'Twice' : 'Already in your list'}: ${txt}</span>${btn(false, 'Add anyway')}`
    : x.same === false ? `<i data-lucide="check"></i><span>New. Not the same as ${txt}</span>${btn(true, 'Same')}`
    : `<i data-lucide="copy"></i><span>Same as ${txt}?</span>${btn(true, 'Same')}${btn(false, 'New')}`;
}
// Rows you did not answer yet are asked in one go before saving. Returns true if it asked.
function dupeAskRows(all, again) {
  const open = all.filter(x => x && x.same == null), by = new Map(open.map(x => [x.h, x])); if (!open.length) return false;
  _dpOpen('import', _dpGroup(open.map(x => x.h), h => h.d <= 1 && h.n > 0), list => { list.forEach(g => g.items.forEach(h => Object.assign(by.get(h), { same: g.same, said: true, keep: g.keep }))); again(); });
  return true;
}
// A row that is left out: the entry in the list learns the bank's number, so the next import knows it at once
function dupeKnown(x) { if (x.said) dupeSay(x.h.a, x.h.b, true); if (!x.h.b._row) _dpInto(x.h.b, x.h.a, x.said && x.keep === 0); }

// the rows of the SMS, CSV, PDF and bulk imports (drawn in finance.js)
const _impBox = (p, i) => document.getElementById(_IMP[p][0] + i);
const _impOut = (p, i) => { const b = _impBox(p, i); return !!(b && b._dup && b._dup.same); };   // left out: it is in the list
function _dpRow(p, i) {
  const r = _impRow(p, i);
  return { _row: true, i, type: _impEl(p, 'type', i).value, amount: parseFloat(_impEl(p, 'amount', i).value) || 0, date: (p === 'br' ? document.getElementById('bulk-date') : _impEl(p, 'date', i)).value || today(),
    description: _impEl(p, 'desc', i).value.trim(), category: _impEl(p, 'cat', i).value, via: _IMP[p][1], ref: r.ref || _dpRef(r.raw), _me: r.me || _impMe };
}
function _impDupes(p) {   // runs whenever a row changes
  const rows = _impRows(p), hit = new Map(dupeMatch(rows.filter(i => _impEl(p, 'type', i).value !== 'transfer').map(i => _dpRow(p, i))).map(h => [h.a.i, h]));
  rows.forEach(i => {
    const b = _impBox(p, i), el = _impEl(p, 'dup', i), x = b._dup = _dpState(b._dup, hit.get(i)), html = x ? _dpLine(x, same => `_impDup('${p}',${i},${same})`) : '';
    if (el._h !== html) { el._h = html; el.innerHTML = html; el.style.display = html ? '' : 'none'; _lucideRefresh(); }
    b.classList.toggle('dup-out', !!(x && x.same));
  });
}
function _impDup(p, i, same) {
  const X = j => _impBox(p, j)._dup, k = X(i).h.n < 3 && _dpPick(X(i)), rows = _impRows(p).filter(j => j === i || (k && X(j) && !X(j).said && _dpPick(X(j)) === k));
  rows.forEach(j => Object.assign(X(j), { same, said: true }));
  if (rows.length > 1) toast(`${rows.length - 1} more with the same two names changed too`, 'success');
  _impEl(p, 'amount', i).dispatchEvent(new Event('input'));   // new totals
}
const _impAsk = (p, again) => dupeAskRows(_impRows(p).map(i => _impBox(p, i)._dup), again);
let _impSame = 0;   // rows the last _impCollect() left out
const _impKnownText = () => (_impSame ? ` · ${_impSame} already in your list` : '');

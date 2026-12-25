// ============================================================
//  select.js — build 756: choose entries, swipe them, sort them, delete them
//  On every list of entries (rows inside .mm-rowwrap: Home, a category's page):
//    tap = edit · press and hold, or swipe right = select · swipe left = Category and Delete
//    With a mouse the same buttons show on the row you point at.
//  In select mode (.selmode on the page) a tap anywhere on a row ticks it, a tap on a day ticks
//  the day, and the bar at the bottom changes or deletes everything that is ticked.
//  Every change shows "Undo", which puts back exactly those entries with their account balances.
//  Deleted entries also stay in STATE.trash ("Recently deleted") for 30 days.
// ============================================================

// ── one change, one Undo ──
const _selShow = () => navigate(currentPage || 'transactions', true);   // draw the open page again
function _selSave() {
  saveState(); if (typeof autoSyncGoals === 'function') autoSyncGoals();
  _recSelectMode = false; _recSel = new Set(); _selShow(); _selPaint();
}
// Entries that have moved an account's balance (imported ones have not)
const _selLinked = () => new Set(Object.values(_ACCT).flatMap(K => (STATE[K.hist] || []).map(h => h.txId)).filter(Boolean));
// Runs change() and gives back how to undo it: only the entries and the remembered names it touched
function _selBack(change) {
  const linked = _selLinked(), was = new Map((STATE.transactions || []).map(t => [t.id, { ...t }])), rules = { ...STATE.categoryRules };
  change();
  const ids = (STATE.transactions || []).filter(t => JSON.stringify(t) !== JSON.stringify(was.get(t.id))).map(t => t.id);
  const now = STATE.categoryRules || {}, names = Object.keys({ ...rules, ...now }).filter(k => rules[k] !== now[k]), money = t => [t.type, t.amount, t.date, t.source || ''].join('|');
  return () => {
    ids.forEach(id => {
      const t = (STATE.transactions || []).find(x => x.id === id), old = was.get(id); if (!t || !old) return;
      const moved = money(t) !== money(old); if (moved) _reverseTxFromAccount(t);
      Object.keys(t).forEach(k => delete t[k]); Object.assign(t, old);
      if (moved && linked.has(id)) _applyTxToAccount(t);
    });
    names.forEach(k => { if (rules[k]) STATE.categoryRules[k] = rules[k]; else delete STATE.categoryRules[k]; }); _acReset();
  };
}
function _selDo(change, msg) {   // msg() = what to say, asked after the change
  const undo = _selBack(change); _selSave();
  showUndoSnack(msg(), () => { undo(); _selSave(); toast('Put back as before', 'success'); });
}
const _selN = (n, w = 'entries') => `${n} ${n === 1 ? (w === 'entries' ? 'entry' : w.replace(/s$/, '')) : w}`;
const _selTx = ids => { const has = new Set([].concat(ids)); return (STATE.transactions || []).filter(t => has.has(t.id)); };
const _selSum = list => list.reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * Money.amt(t), 0);
const _selMoney = n => (n < 0 ? '−' : '+') + fmt(Math.abs(n));

// ── delete, and get back ──
const _BIN_DAYS = 30;
const _binLive = () => (STATE.trash || []).filter(x => Date.now() - x.at < _BIN_DAYS * 864e5);
function binPut(list) {   // [{ t: the entry, linked: it had moved a balance, own: a transfer }]
  const has = new Set(list.map(x => 'bin_' + x.t.id)); STATE.trash = _binLive().filter(x => !has.has(x.id)).concat(list.map(x => ({ id: 'bin_' + x.t.id, at: Date.now(), ...x })));
}
function delEntries(ids) {   // entries and own transfers, one or many
  const has = new Set([].concat(ids)), tx = _selTx(ids), tf = (STATE.bankTransfers || []).filter(t => has.has(t.id)); if (!tx.length && !tf.length) return;
  const bin = [...tx.map(t => ({ t, linked: _reverseTxFromAccount(t) })), ...tf.map(t => ({ ...dropTransfer(t.id), own: true }))];
  STATE.transactions = (STATE.transactions || []).filter(t => !has.has(t.id)); binPut(bin); _selSave();
  showUndoSnack(bin.length > 1 ? `${bin.length} entries deleted` : tf.length ? 'Transfer deleted' : 'Entry deleted', () => binRestore(bin.map(x => 'bin_' + x.t.id)));
}
function binRestore(ids) {
  const has = new Set([].concat(ids)), back = (STATE.trash || []).filter(x => has.has(x.id));
  STATE.trash = (STATE.trash || []).filter(x => !has.has(x.id));
  back.forEach(({ t, own, linked }) => {
    const list = own ? 'bankTransfers' : 'transactions';
    if ((STATE[list] = STATE[list] || []).some(x => x.id === t.id)) return;   // back already, from your other phone
    STATE[list].push(t); if (linked) { if (own) _tfMove(t); else _applyTxToAccount(t); }
  });
  const old = document.getElementById('undo-snack'); if (old) old.classList.remove('show');   // its "Undo" is done
  _selSave(); toast(back.length > 1 ? `${back.length} entries are back in your list` : 'It is back in your list', 'success');
}
function openBin() {
  const list = _binLive().sort((a, b) => b.at - a.at), ago = x => { const d = Math.floor((Date.now() - x.at) / 864e5); return d ? `${d} day${d > 1 ? 's' : ''} ago` : 'today'; };
  _slSheet('trash-2', 'Recently deleted', list.length ? `Kept for ${_BIN_DAYS} days, then gone for good.` : 'Nothing here. What you delete stays here for 30 days.',
    list.map(x => `<div class="sl-row"><span class="sl-t"><b>${esc(x.own ? _tfTitle(x.t) : x.t.description || x.t.category || 'No name')}</b><small>${fmtDate(x.t.date)} · deleted ${ago(x)}</small></span><span class="sl-amt">${x.own ? fmt(x.t.amount) : _selMoney(_selSum([x.t]))}</span><button type="button" class="sl-b" onclick="dupeClose();binRestore('${escJs(x.id)}')">Restore</button></div>`).join(''),
    list.length ? `<button type="button" class="sl-b del" onclick="if(this.dataset.sure)binEmpty();else{this.dataset.sure=1;this.textContent='Sure? Tap again'}">Delete all now</button><span></span>${list.length > 1 ? `<button type="button" class="sl-b" onclick="dupeClose();binRestore(_binLive().map(x=>x.id))">Restore all</button>` : ''}` : '');
}
function binTidy() { const live = _binLive(); if (live.length < (STATE.trash || []).length) { STATE.trash = live; saveState(); } }   // once a day (logs2.js)
function binEmpty() { STATE.trash = []; saveState(); dupeClose(); _selShow(); toast('Deleted for good', 'info'); }

// ── a sheet from the bottom (phone) or a window (PC): the frame of the "Same payment?" question, so the phone's Back button closes it ──
function _slSheet(ic, title, sub, body, foot = '') {
  let el = document.querySelector('#dp-sheet.sl'); const top = el ? el.querySelector('.dp-list').scrollTop : 0;
  if (!el) {
    dupeClose(); el = document.createElement('div'); el.id = 'dp-sheet'; el.className = 'sl';
    el.onclick = e => { if (e.target === el) dupeClose(); }; el.onkeydown = e => { if (e.key === 'Escape') dupeClose(); }; document.body.appendChild(el);
  }
  el.innerHTML = `<div class="dp-box" role="dialog" aria-modal="true" aria-label="${title}" tabindex="-1"><div class="dp-hd"><span class="dp-ic"><i data-lucide="${ic}"></i></span><div><b>${title}</b><small>${sub}</small></div><button type="button" class="dp-x" onclick="dupeClose()" aria-label="Close"><i data-lucide="x"></i></button></div>
    <div class="dp-list">${body}</div>${foot ? `<div class="dp-ft">${foot}</div>` : ''}</div>`;
  el.querySelector('.dp-list').scrollTop = top; el.querySelector('.dp-box').focus({ preventScroll: true }); _lucideRefresh();
}

// ── Category: for one entry (tap on its icon, swipe) or for all that are ticked ──
let _qc = null;   // the open sheet: { ids, type, same }
const _qcSame = t => (t.description || '').trim().toLowerCase();
function _qcGrid(type, now, on) {
  return `<div class="qc-grid">${getAllCategories().filter(c => !c.type || c.type === 'both' || c.type === type).map(c => `<button type="button" class="qc-chip ${c.name === now ? 'on' : ''}" onclick="${on(escJs(c.name))}"><span class="qc-ic" style="background:${catColor(c.name)}">${catIconHtml(c.name)}</span><span class="qc-nm">${esc(c.name)}</span></button>`).join('')}</div>`;
}
function openQuickCat(ids) {
  const tx = _selTx(ids), inc = tx.filter(t => t.type === 'income').length; if (!tx.length) { toast('Own transfers have no category', 'info'); return; }
  _qc = { ids: tx.map(t => t.id), type: inc * 2 > tx.length ? 'income' : 'expense', same: true }; _qcDraw();
}
const _qcMine = () => _selTx(_qc.ids).filter(t => (t.type === 'income') === (_qc.type === 'income'));   // a spend never gets an income category
function _qcMore(mine) {   // other entries with the same names
  const names = new Set(mine.map(_qcSame).filter(Boolean)), has = new Set(mine.map(t => t.id));
  return (STATE.transactions || []).filter(t => !has.has(t.id) && (t.type === 'income') === (_qc.type === 'income') && names.has(_qcSame(t)));
}
function _qcDraw() {
  const all = _selTx(_qc.ids), mine = _qcMine(); if (!mine.length) { dupeClose(); return; }
  const one = mine.length === 1 ? mine[0] : null, more = _qcMore(mine).length, inc = all.filter(t => t.type === 'income').length, cat = mine.every(t => t.category === mine[0].category) ? mine[0].category || '' : '';
  const seg = (k, n, w) => `<button type="button" class="${_qc.type === k ? 'on' : ''}" onclick="_qc.type='${k}';_qcDraw()">${_selN(n, w)}</button>`;
  _slSheet('shapes', 'Category', one ? `${esc(one.description || 'No name')} · ${fmt(one.amount)}` : `For ${_selN(mine.length)} · ${_selMoney(_selSum(mine))}`,
    `${inc && inc < all.length ? `<div class="sl-seg">${seg('expense', all.length - inc, 'expenses')}${seg('income', inc, 'incomes')}</div>` : ''}
    ${more ? `<label class="qc-same"><input type="checkbox" ${_qc.same ? 'checked' : ''} onchange="_qc.same=this.checked"/><span>Also move the other <b>${more}</b> with the same name, and remember it for new ones</span></label>` : ''}
    ${_qcGrid(_qc.type, cat, c => `applyQuickCat('${c}')`)}
    ${one && all.length === 1 ? `<button type="button" class="sl-b sl-wide" onclick="dupeClose();openCategoryDetail('${escJs(cat || 'Other')}')">See all ${esc(cat || 'Other')} entries</button>` : ''}`);
}
function applyQuickCat(cat) {
  const mine = _qcMine(), { same, type } = _qc, icon = (getAllCategories().find(c => c.name === cat) || {}).icon || '💳'; let more = 0; dupeClose();
  _selDo(() => { mine.forEach(t => { t.category = cat; t.icon = icon; }); if (same) new Set(mine.map(_qcSame).filter(Boolean)).forEach(n => { more += applyCategoryToSameName(n, cat, null, false); }); },
    () => (mine.length + more > 1 ? `${mine.length + more} entries moved to ${cat}` : `Moved to ${cat}`));
  if (type === 'expense' && typeof _budgetAlertCheck === 'function') _budgetAlertCheck(cat);
}

// ── Account and Tag, for all that are ticked ──
let _slIds = [];   // the entries the open sheet is for
function openSelAccount(ids) {
  const tx = _selTx(ids); if (!tx.length) { toast('Tap a transfer to change its accounts', 'info'); return; } _slIds = tx.map(t => t.id);
  const linked = _selLinked(), loose = tx.filter(t => !linked.has(t.id)), same = tx.every(t => (t.source || '') === (tx[0].source || '')) ? tx[0].source || '' : null;
  const row = (ref, ic, l) => `<button type="button" class="sl-row${same === ref ? ' on' : ''}" onclick="applySelAccount('${escJs(ref)}')"><span class="sl-ic"><i data-lucide="${ic}"></i></span><span class="sl-t"><b>${esc(l)}</b></span>${same === ref ? '<i data-lucide="check"></i>' : ''}</button>`;
  _slSheet('wallet', 'Account', `For ${_selN(tx.length)} · ${_selMoney(_selSum(tx))}`,
    `${loose.length ? `<label class="qc-same"><input type="checkbox" id="sl-bal" ${loose.every(t => !t.via && 'time' in t) ? 'checked' : ''}/><span>Also change the balance of that account (${_selMoney(_selSum(loose))}). Leave this off if the balance is right already.</span></label>` : ''}
    ${_tfAccounts().map(a => row(a.ref, { bank: 'landmark', card: 'credit-card', cash: 'banknote' }[a.kind], a.label)).join('')}${row('', 'ban', 'No account')}`);
}
function applySelAccount(ref) {
  const box = document.getElementById('sl-bal'), bal = !!box && box.checked, linked = _selLinked(), n = _selN(_slIds.length); dupeClose();
  _selDo(() => _selTx(_slIds).forEach(t => { if (linked.has(t.id)) _editTxInAccount(t, () => { t.source = ref; }); else { t.source = ref; if (bal) _applyTxToAccount(t); } }), () => (ref ? `${n} moved to ${_tfName(ref)}` : `${n}: no account`));
}
function openSelTag(ids) {
  const tx = _selTx(ids); if (!tx.length) { toast('Own transfers have no tag', 'info'); return; } _slIds = tx.map(t => t.id);
  const used = [...new Set((STATE.transactions || []).filter(t => t.tag).sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(t => t.tag))].slice(0, 12);
  _slSheet('hash', 'Tag', `For ${_selN(tx.length)}. A tag adds up one trip or event, like “Goa trip”.`,
    `<form class="sl-form" onsubmit="event.preventDefault();applySelTag(this.t.value.trim())"><input name="t" class="form-input" maxlength="40" placeholder="Write a tag" aria-label="Tag"/><button class="dp-go">Save</button></form>
    ${used.length ? `<div class="sl-chips">${used.map(t => `<button type="button" onclick="applySelTag('${escJs(t)}')">#${esc(t)}</button>`).join('')}</div>` : ''}
    ${tx.some(t => t.tag) ? `<button type="button" class="sl-b sl-wide" onclick="applySelTag('')">Remove the tag</button>` : ''}`);
}
function applySelTag(tag) { dupeClose(); _selDo(() => _selTx(_slIds).forEach(t => { t.tag = tag; }), () => (tag ? `${_selN(_slIds.length)} tagged #${tag}` : 'Tag removed')); }

// ── select mode ──
const _selRows = () => [...document.querySelectorAll('#page-container .mm-rowwrap')];
const _selId = w => w.dataset.id || w.dataset.tf;
const _selDayRows = d => { const out = []; for (let e = d.nextElementSibling; e && e.classList.contains('mm-rowwrap'); e = e.nextElementSibling) out.push(e); return out; };
function recStartSelect(id) {
  if (_recSelectMode && !id) { recCancelSelect(); return; }
  _recSelectMode = true; _recSel = new Set(id ? [id] : []); _selPaint();
}
function recCancelSelect() { _recSelectMode = false; _recSel = new Set(); _selPaint(); }
function _selTick(ids) {   // all ticked already → untick them
  const all = ids.every(id => _recSel.has(id)); ids.forEach(id => (all ? _recSel.delete(id) : _recSel.add(id)));
  if (!_recSel.size) { recCancelSelect(); return; } _selPaint();
}
function recSelectAll() { _selTick(_selRows().map(_selId)); }
function _selPaint() {   // the ticks and the bar, without drawing the page again
  const root = document.querySelector('#page-container .mymoney-records, #page-container .catdet'), rows = _selRows(), shown = new Set(rows.map(_selId)); if (root) root.classList.toggle('selmode', _recSelectMode);
  _recSel.forEach(id => { if (!shown.has(id)) _recSel.delete(id); });   // other month, other filter: what you don't see is not changed
  rows.forEach(w => w.lastElementChild.classList.toggle('sel', _recSel.has(_selId(w))));
  document.querySelectorAll('#page-container .mm-list .mm-day').forEach(d => d.classList.toggle('sel', _recSelectMode && _selDayRows(d).every(w => _recSel.has(_selId(w)))));
  document.documentElement.classList.toggle('selecting', _recSelectMode);
  let b = document.getElementById('sel-bar'); if (!_recSelectMode) { if (b) b.remove(); return; }
  if (!b) {
    const act = (js, ic, l, c = '') => `<button type="button" class="sel-act ${c}" onclick="${js}([..._recSel])"><i data-lucide="${ic}"></i>${l}</button>`;
    b = document.createElement('div'); b.id = 'sel-bar'; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Selected entries');
    b.innerHTML = `<div class="sel-top"><button type="button" class="sel-x" onclick="recCancelSelect()" aria-label="Stop selecting"><i data-lucide="x"></i></button><div class="sel-n" aria-live="polite"><b></b><span></span></div><button type="button" class="sel-all" onclick="recSelectAll()"></button></div>
      <div class="sel-acts">${act('openQuickCat', 'shapes', 'Category')}${act('openSelAccount', 'wallet', 'Account')}${act('openSelTag', 'hash', 'Tag')}${act('delEntries', 'trash-2', 'Delete', 'del')}</div>`;
    document.body.appendChild(b); _lucideRefresh();
  }
  const n = _recSel.size, tx = _selTx([..._recSel]);
  b.querySelector('.sel-n b').textContent = n ? `${n} selected` : 'Tap the entries you want'; b.querySelector('.sel-n span').textContent = tx.length ? _selMoney(_selSum(tx)) : '';
  b.querySelector('.sel-all').textContent = n && n >= rows.length ? 'Select none' : 'Select all'; b.querySelectorAll('.sel-act').forEach(x => { x.disabled = !n; });
}

// ── fingers and mouse on a row ──
const _SW_BTN = 78, _SW_GO = 68;   // one button's width · how far right you slide to select
let _sw = null, _swOpen = null, _swEat = false;   // the finger that is down · the row that is slid open · ignore the click that ends a slide or a hold
function _swTo(w, x) { const r = w.lastElementChild; r.style.transition = ''; r.style.transform = x ? `translateX(${x}px)` : ''; _swOpen = x ? w : _swOpen === w ? null : _swOpen; }
function _swButtons(w) {   // made when a slide begins, so a long list stays light
  if (w.querySelector('.mm-sw')) return;
  const id = escJs(_selId(w)), own = !!w.dataset.tf;
  w.insertAdjacentHTML('afterbegin', `<div class="mm-sw"><span class="mm-sw-sel"><i data-lucide="check-circle-2"></i>Select</span>${own ? '' : `<button type="button" class="mm-act cat" onclick="_swTo(_swOpen,0);openQuickCat('${id}')"><i data-lucide="shapes"></i>Category</button>`}<button type="button" class="mm-act del" onclick="delEntries('${id}')"><i data-lucide="trash-2"></i>Delete</button></div>`);
  _lucideRefresh();
}
const _swWide = w => w.querySelectorAll('.mm-act').length * _SW_BTN;
const _swOwn = e => { if (e.cancelable) e.preventDefault(); };   // this slide is ours: otherwise the browser takes its end for a throw and swallows the next tap
function _swEnd(e) {
  const g = _sw; if (!g || (e && e.pointerId !== g.id)) return; _sw = null; clearTimeout(g.hold);
  if (g.side || g.held) { _swEat = true; setTimeout(() => { _swEat = false; }, 400); }
  if (!g.side) return;
  const up = e && e.type === 'pointerup'; g.w.removeEventListener('touchmove', _swOwn);
  if (up && g.to >= _SW_GO) { _swTo(g.w, 0); _rowTipDone(); recStartSelect(_selId(g.w)); }
  else if (up && g.to <= (g.base ? -_swWide(g.w) * .75 : -44)) { _swTo(g.w, -_swWide(g.w)); _rowTipDone(); }
  else _swTo(g.w, 0);
}
if (window.__IS_APP) {
  document.addEventListener('pointerdown', e => {
    _swEat = false; if (!e.isPrimary || e.button) return;
    if (_swOpen && !_swOpen.isConnected) _swOpen = null;   // the list was drawn again meanwhile
    const w = e.target.closest('.mm-rowwrap'), open = _swOpen;
    if (e.target.closest('.mm-act')) return;
    if (open && open !== w) { _swTo(open, 0); if (w) _swEat = true; return; }   // a tap next to an open row only closes it
    if (!w || e.target.closest('.mm-hov')) return;
    _sw = { w, id: e.pointerId, x: e.clientX, y: e.clientY, to: 0, base: open === w ? -_swWide(w) : 0, touch: e.pointerType !== 'mouse' };
    if (!open) _sw.hold = setTimeout(() => { const g = _sw; if (!g) return; g.held = true; _rowTipDone(); if (_recSelectMode) _selTick([_selId(g.w)]); else recStartSelect(_selId(g.w)); }, 450);
  });
  document.addEventListener('pointermove', e => {
    const g = _sw; if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.side) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      clearTimeout(g.hold); if (g.held) return;
      if (!g.touch || _recSelectMode || Math.abs(dx) < Math.abs(dy) * 1.2) { _sw = null; return; }
      g.side = true; g.x += Math.sign(dx) * 10; _swButtons(g.w); g.w.lastElementChild.style.transition = 'none'; g.w.addEventListener('touchmove', _swOwn, { passive: false });
    }
    const left = -_swWide(g.w), x = g.base + e.clientX - g.x;
    g.to = x < left ? left + (x - left) / 4 : Math.min(x, 110); g.w.lastElementChild.style.transform = `translateX(${g.to}px)`; g.w.classList.toggle('go', g.to >= _SW_GO); g.w.classList.toggle('to-r', g.to > 0);
  });
  document.addEventListener('pointerup', _swEnd); document.addEventListener('pointercancel', _swEnd);
  window.addEventListener('scroll', () => { if (_swOpen && !_sw) _swTo(_swOpen, 0); }, { passive: true });
  document.addEventListener('contextmenu', e => { if (_sw && _sw.touch) e.preventDefault(); });
  document.addEventListener('click', e => {
    const w = e.target.closest('.mm-rowwrap'), act = e.target.closest('.mm-act, .mm-hov');
    if (_swEat) { _swEat = false; e.stopPropagation(); e.preventDefault(); return; }
    if (act) return;
    if (_swOpen && _swOpen === w) { _swTo(w, 0); e.stopPropagation(); return; }
    const d = _recSelectMode && (w || e.target.closest('.mm-list .mm-day')); if (!d) return;
    e.stopPropagation(); e.preventDefault(); _selTick(w ? [_selId(w)] : _selDayRows(d).map(_selId));
  }, true);
  // PC: the buttons for the row under the mouse
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const w = e.target.closest && e.target.closest('.mm-rowwrap'), old = document.querySelector('.mm-hov'); if (old && w && w.contains(old)) return;
    if (old) old.remove(); if (!w || _recSelectMode) return;
    const id = escJs(_selId(w)), b = (js, ic, l, c = '') => `<button type="button" class="${c}" title="${l}" aria-label="${l}" onclick="event.stopPropagation();${js}('${id}')"><i data-lucide="${ic}"></i></button>`;
    w.lastElementChild.lastElementChild.insertAdjacentHTML('beforebegin', `<span class="mm-hov">${b('recStartSelect', 'check-circle-2', 'Select')}${w.dataset.tf ? '' : b('openQuickCat', 'shapes', 'Category')}${b('delEntries', 'trash-2', 'Delete', 'del')}</span>`); _lucideRefresh();
  });
}
// One line that tells what a row can do, until you have done it once
const _rowTip = () => { try { return window.__IS_APP && !document.documentElement.classList.contains('is-desk') && !localStorage.getItem('lifeos_rowtip'); } catch (_) { return false; } };
function _rowTipDone() { try { localStorage.setItem('lifeos_rowtip', '1'); } catch (_) {} const el = document.getElementById('row-tip'); if (el) el.style.visibility = 'hidden'; }   // its place stays until the next drawing: the row you just slid must not jump away

// ── "Fix categories": the entries in "Other", by name, with what the app thinks they are ──
let _fx = null;   // the open screen: groups { name, type, was, ids, sum, date, cat, on, hand }
const _fxWeak = t => !t.category || /^others?$/i.test(t.category);
const fixCount = () => (STATE.transactions || []).filter(_fxWeak).length;
function _fxFind() {
  const plain = new Set(getAllCategories().filter(c => c.isDefault).map(c => c.name)), own = _fx.own, G = new Map(), out = [];
  (STATE.transactions || []).forEach(t => {
    const name = (t.description || '').trim(), weak = _fxWeak(t), type = t.type === 'income' ? 'income' : 'expense';
    if (own.has(t.id) || (!weak && (!name || !plain.has(t.category)))) return;   // own transfers have their own screen · a category you made is never doubted
    const k = [type, weak ? '' : t.category, _acKey(name) || name.toLowerCase() || t.id].join('|'), g = G.get(k) || { name, type, was: weak ? '' : t.category, ids: [], sum: 0, date: '' };
    g.ids.push(t.id); g.sum += Money.amt(t); if ((t.date || '') >= g.date) { g.date = t.date || ''; g.name = name; } G.set(k, g);
  });
  G.forEach(g => {
    const a = g.name ? autoCategory(g.name, g.type) : null, cat = a && !/^others?$/i.test(a.cat) ? a.cat : ''; g.cat = cat; g.on = !g.was && !!cat;
    if (!g.was) { out.push(g); return; }
    const h = _acFind(_acWords(g.name), g.type, true);
    if (cat && cat !== g.was && (a.by === 'you' || (a.by === 'list' && h && !h.weak && !h.topic.cats.includes(g.was)))) out.push(g);   // it has a category, but the name clearly says another
  });
  return out.sort((a, b) => !!a.was - !!b.was || !a.cat - !b.cat || b.ids.length - a.ids.length || b.sum - a.sum);
}
function openFixCats() { _fx = { own: new Set(ownFound().flatMap(g => g.txs.map(t => t.id))), open: -1 }; _fx.list = _fxFind(); _fxDraw(); }
function _fxRow(g, i) {
  const n = g.ids.length, sub = [n > 1 ? `${n} entries` : g.date ? fmtDate(g.date) : '', (g.type === 'income' ? '+' : '−') + '\u2060' + fmt(g.sum), g.was ? `now&nbsp;${esc(g.was)}` : ''].filter(Boolean).join(' · ');
  return `<div class="fx-g${g.on ? ' on' : ''}"><div class="fx-r"><button type="button" class="fx-m" role="checkbox" aria-checked="${g.on}" onclick="${g.cat ? `_fx.list[${i}].on=!_fx.list[${i}].on;_fxDraw()` : `_fxOpen(${i})`}"><span class="fx-t">${g.on ? '<i data-lucide="check"></i>' : ''}</span><span class="sl-t"><b>${esc(g.name || 'No name')}</b><small>${sub}</small></span></button>
    <button type="button" class="fx-c${g.cat ? '' : ' no'}" aria-expanded="${_fx.open === i}" onclick="_fxOpen(${i})">${g.cat ? `<span class="qc-ic" style="background:${catColor(g.cat)}">${catIconHtml(g.cat)}</span><span>${esc(g.cat)}</span>` : '<span>Choose</span>'}<i data-lucide="chevron-down"></i></button></div>
    ${_fx.open === i ? _qcGrid(g.type, g.cat, c => `_fxSet(${i},'${c}')`) : ''}</div>`;
}
function _fxOpen(i) { _fx.open = _fx.open === i ? -1 : i; _fxDraw(); document.querySelectorAll('.fx-g')[i].scrollIntoView({ block: 'nearest' }); }
function _fxSet(i, cat) { const g = _fx.list[i]; Object.assign(g, { cat, on: cat !== g.was, hand: true }); _fx.open = -1; _fxDraw(); }
function _fxDraw() {
  const L = _fx.list, rows = was => L.map((g, i) => (!!g.was === was ? _fxRow(g, i) : '')).join(''), weak = L.filter(g => !g.was), odd = L.length - weak.length, left = weak.filter(g => !g.cat && g.name).length, n = L.filter(g => g.on).reduce((s, g) => s + g.ids.length, 0), other = fixCount(), own = _fx.own.size;
  const more = (js, ic, t, s) => `<button type="button" class="fx-ai" onclick="dupeClose();${js}()"><i data-lucide="${ic}"></i><span><b>${t}</b><small>${s}</small></span><i data-lucide="chevron-right"></i></button>`;
  _slSheet('wand-2', 'Fix categories', other ? `${other} in “Other”. The ticked ones move. Tap a category to change it.` : 'Nothing is in “Other” ✓',
    `${rows(false)}
    ${left ? more('openGeminiCategorize', 'sparkles', 'Ask Gemini or ChatGPT', `About ${_selN(left, 'names')} the app does not know`) : ''}
    ${own ? more('openOwnFix', 'arrow-left-right', 'Own transfers?', `${_selN(own)} between your own accounts, not spending`) : ''}
    ${odd ? `<div class="fx-h"><b>Do these look wrong?</b><small>The name says something else. Tick what should move.</small></div>${rows(true)}<button type="button" class="sl-b sl-wide" onclick="_fxKeep()">The others are right, don't show them again</button>` : ''}`,
    L.length ? `<span><b>${n}</b> ${n === 1 ? 'entry moves' : 'entries move'}</span><button type="button" class="dp-go" onclick="fixApply()" ${n ? '' : 'disabled'}>Move ${n === 1 ? 'it' : 'them'}</button>` : '');
}
function _fxKeep() {   // your answer is remembered like a category you picked
  _fx.list = _fx.list.filter(g => { if (!g.was || g.on) return true; setCategoryRule(g.name, g.was); return false; });
  saveState(); if (_fx.list.length) _fxDraw(); else dupeClose(); toast('OK, they stay as they are', 'success');
}
function fixApply() {
  const go = _fx.list.filter(g => g.on && g.cat), n = go.reduce((s, g) => s + g.ids.length, 0), icon = new Map(getAllCategories().map(c => [c.name, c.icon])); if (!n) return; dupeClose();
  _selDo(() => go.forEach(g => { _selTx(g.ids).forEach(t => { t.category = g.cat; t.icon = icon.get(g.cat) || t.icon; }); if (g.hand && g.name) setCategoryRule(g.name, g.cat); }), () => `${_selN(n)} sorted`);
}

// ============================================================
//  shotimport.js — build 748: add entries from payment-app screenshots
//  Works like "AI Fix categories": copy a ready request → open Gemini →
//  attach the Google Pay / PhonePe / bank-app screenshot(s) → paste the
//  answer back → review (type, category, account, duplicates) → add.
//  Free, no API key; nothing is saved until you tap Add.
// ============================================================
let _si = { rows: [] };
const _siE = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function openScanChooser() {
  openModal('Scan', `<div class="si-pick">
    <button onclick="closeModal();openShotImport()"><span class="p"><i data-lucide="image"></i></span><div><b>Payment screenshot</b><small>Google Pay, PhonePe, Paytm or bank app history — read by Gemini</small></div><i data-lucide="chevron-right"></i></button>
    <button onclick="closeModal();typeof openSmsParser==='function'&&openSmsParser()"><span class="c"><i data-lucide="message-square-text"></i></span><div><b>SMS text</b><small>Paste a bank SMS</small></div><i data-lucide="chevron-right"></i></button>
  </div>`);
  const b = document.getElementById('modal-body'); if (b) b.dataset.kind = 'aifix';
  if (typeof _lucideRefresh === 'function') _lucideRefresh();
}

function _siAccounts() {
  return [...(STATE.bankAccounts || []).filter(a => !a.inactive).map(a => ({ v: 'bank:' + a.id, l: a.bankName || 'Bank' })),
    ...(STATE.creditCards || []).map(c => ({ v: 'card:' + c.id, l: (c.bankName || 'Card') + ' card' })),
    ...(STATE.cashAccounts || []).map(c => ({ v: 'cash:' + c.id, l: c.name || 'Cash' }))];
}
function _siPrompt() {
  const cats = (typeof getAllCategories === 'function' ? getAllCategories() : []);
  const exp = cats.filter(c => c.type !== 'income').map(c => c.name), inc = cats.filter(c => c.type !== 'expense').map(c => c.name);
  const accs = _siAccounts().map(a => a.l);
  const t = new Date(), td = _ymdLocal(t);
  return `Read the payment history screenshot(s) I attached (Google Pay, PhonePe, Paytm or a bank app) and list every transaction.

Today is ${td} (${t.toLocaleDateString('en-IN', { weekday: 'long' })}), time now ${t.toTimeString().slice(0, 5)}. Turn "23 mins ago", "3 hours ago", "Yesterday", "2 November" etc. into a real date. Use the year shown in the screenshot's month header; if none, assume the most recent past date.

Rules:
- "Paid to", "Sent to", "Debited", a minus sign or an up-arrow = "expense".
- "Received from", "Credited", "Refund", "Cashback", a plus sign or a down-arrow = "income".
- Skip anything marked Failed, Pending, Declined or Cancelled. Skip month totals and section headers.
- "name" = the person or shop exactly as shown (no "Paid to").
- "category" = pick the best one from my list. Expense: ${exp.join(', ')}. Income: ${inc.join(', ')}. Use "Other" if unsure. Payments to a person's name with no shop → "Transfer" if that is in my list, otherwise "Other".
- "account" = the bank or card it was paid from if visible (logo or "Debited from"), matched to one of mine: ${accs.length ? accs.join(', ') : '(none)'}. Otherwise "".

Reply with ONLY a JSON array, no other text, like:
[{"date":"${td}","type":"expense","amount":560,"name":"AL BASHEER BIRIYANI","category":"Food","account":"ICICI"}]`;
}

function openShotImport() {
  const n = (STATE.transactions || []).length;
  openModal('Add from screenshot', `<div class="af si">
    <div class="af-hero"><b><i data-lucide="image-plus"></i></b><span>Add entries from a screenshot</span><small>Gemini reads your Google Pay / PhonePe history — free, about 1 minute. Nothing is added until you check and tap Add.</small></div>
    <div class="af-step"><span class="af-n">1</span><div><b>Copy the request</b><small>It has today's date, your categories and your accounts.</small>
      <div class="af-btns"><button class="p" onclick="navigator.clipboard.writeText(document.getElementById('si-prompt').value).then(()=>toast('Copied — now open Gemini','success')).catch(()=>toast('Open “See what will be sent” and copy it','info'))"><i data-lucide="copy"></i>Copy</button>
      <button onclick="window.open('https://gemini.google.com/app','_blank')"><i data-lucide="external-link"></i>Open Gemini</button></div>
      <details><summary>See what will be sent</summary><textarea id="si-prompt" readonly>${_siE(_siPrompt())}</textarea></details></div></div>
    <div class="af-step"><span class="af-n">2</span><div><b>In Gemini: attach the screenshot(s), paste, send</b><small>In Gemini tap the + (or image) button, choose one or more screenshots, then paste the request and send.</small></div></div>
    <div class="af-step"><span class="af-n">3</span><div><b>Paste Gemini's answer here</b><small>Copy its whole reply and paste it below.</small>
      <textarea id="si-answer" placeholder='[{"date":"2026-11-13","type":"expense","amount":30,"name":"GREEN BANANA", …}]'></textarea>
      <div class="af-btns"><button onclick="navigator.clipboard.readText().then(t=>{document.getElementById('si-answer').value=t;toast('Pasted','success')}).catch(()=>toast('Long-press the box and choose Paste','info'))"><i data-lucide="clipboard-paste"></i>Paste</button></div></div></div>
    <button class="af-go" onclick="shotImportRead()"><i data-lucide="scan-line"></i>Read entries</button>
  </div>`);
  const b = document.getElementById('modal-body'); if (b) b.dataset.kind = 'aifix';
  if (typeof _lucideRefresh === 'function') _lucideRefresh();
}

// Parse the AI answer: JSON array (code fences / extra text allowed), or simple lines
function _siParse(txt) {
  txt = String(txt || '').replace(/```(json)?/gi, '').trim();
  let arr = null;
  const a = txt.indexOf('['), z = txt.lastIndexOf(']');
  if (a >= 0 && z > a) { try { arr = JSON.parse(txt.slice(a, z + 1)); } catch (_) { try { arr = JSON.parse(txt.slice(a, z + 1).replace(/,\s*([\]}])/g, '$1').replace(/[“”]/g, '"')); } catch (_) {} } }
  if (!Array.isArray(arr)) { // fallback: "2026-11-13 | expense | 560 | Name | Food | ICICI"
    arr = txt.split('\n').map(l => l.split('|').map(s => s.trim())).filter(p => p.length >= 4 && /\d/.test(p[2]))
      .map(p => ({ date: p[0], type: p[1], amount: p[2], name: p[3], category: p[4], account: p[5] }));
  }
  const td = _ymdLocal(new Date());
  return arr.map(r => {
    const amt = Math.abs(parseFloat(String(r.amount ?? r.amt ?? '').replace(/[₹,\s]/g, '')) || 0);
    let d = String(r.date || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) d = td;
    const type = /inc|credit|receiv|refund|cash ?back/i.test(r.type || '') ? 'income' : 'expense';
    return { date: d, type, amount: amt, name: String(r.name || r.description || r.to || '').trim(), category: String(r.category || '').trim(), account: String(r.account || '').trim() };
  }).filter(r => r.amount > 0 && r.name);
}

function shotImportRead() {
  const txt = (document.getElementById('si-answer') || {}).value || '';
  const rows = _siParse(txt);
  if (!rows.length) { toast("Couldn't find any entries — paste Gemini's whole reply", 'error'); return; }
  const cats = typeof getAllCategories === 'function' ? getAllCategories() : [], accs = _siAccounts();
  const catOk = (n, type) => cats.find(c => c.name.toLowerCase() === (n || '').toLowerCase() && (c.type === 'both' || c.type === type || !c.type));
  _dpSavedIx = null;
  _si.rows = rows.map(r => {
    const g = autoCategory(r.name, r.type), said = catOk(r.category, r.type);
    const c = (g && g.by === 'you' && catOk(g.cat, r.type)) || (said && !/^other/i.test(said.name) ? said : null) || (g && catOk(g.cat, r.type));   // your own choice, then Gemini's, then the shop list
    const acc = accs.find(a => r.account && (a.l.toLowerCase().includes(r.account.toLowerCase()) || r.account.toLowerCase().includes(a.l.toLowerCase().replace(' card', ''))));
    const m = ownMove(r.name, r.type, { source: acc ? acc.v : '' });   // your own money moving (js/transfers.js)
    return { ...r, category: c ? c.name : (r.type === 'income' ? 'Other Income' : 'Other'), source: acc ? acc.v : '', on: true, ask: m, own: m && m.sure ? { ...m } : null };
  });
  _siReview();
}

function _siDupes() {   // rows that may be in your list already (js/dupes.js)
  const rows = _si.rows.filter(r => !r.own).map(r => ({ _row: true, r, via: 'screenshot', type: r.type, amount: r.amount, date: r.date, description: r.name, category: r.category, source: r.source })), hit = new Map(dupeMatch(rows).map(h => [h.a.r, h]));
  _si.rows.forEach(r => { const was = r.dup; r.dup = _dpState(was, hit.get(r)); if (r.dup && (!was || was.same !== r.dup.same)) r.on = !r.dup.same; else if (was && !r.dup && was.same) r.on = true; });
}
function _siSame(i, same) {   // the same two names in the other rows follow
  const k = _dpPick(_si.rows[i].dup);
  _si.rows.forEach((r, j) => { if (r.dup && (j === i || (k && !r.dup.said && r.dup.h.n < 3 && _dpPick(r.dup) === k))) { Object.assign(r.dup, { same, said: true }); r.on = !same; } });
  _siReview();
}
function _siReview() {
  _siDupes();
  const cats = typeof getAllCategories === 'function' ? getAllCategories() : [], accs = _siAccounts();
  const sel = _si.rows.filter(r => r.on), sum = inc => sel.filter(r => !r.own && (r.type === 'income') === inc).reduce((s, r) => s + r.amount, 0), out = sum(false), inn = sum(true);
  const dups = _si.rows.filter(r => r.dup && r.dup.same).length;
  const row = (r, i) => `<div class="si-r ${r.on ? '' : 'off'}">
    <label class="si-ck"><input type="checkbox" ${r.on ? 'checked' : ''} onchange="_si.rows[${i}].on=this.checked;${r.dup && r.dup.same ? `_siSame(${i},false)` : '_siReview()'}"><span></span></label>
    <div class="si-m">
      <div class="si-t"><b>${_siE(r.name)}</b><button class="si-amt ${r.own ? 'own' : r.type}" onclick="_siFlip(${i})" title="Tap to switch expense / income">${r.own ? '⇄ ' : r.type === 'income' ? '+' : '−'}${fmt(r.amount)}</button></div>
      <small>${new Date(r.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${r.own ? ' · own money, not counted' : ''}</small>
      ${r.ask && !r.own && !r.said ? `<div class="imp-own"><i data-lucide="arrow-left-right"></i><span>${r.ask.kind === 'card' ? 'Your card bill?' : 'Your own account?'}</span><button onclick="_siPick(${i},'own')">Yes, don't count</button></div>` : ''}
      ${r.dup ? `<div class="imp-own imp-dup">${_dpLine(r.dup, same => `_siSame(${i},${same})`)}</div>` : ''}
      <div class="si-sel">${r.own ? `<select aria-label="Other account" onchange="_siEnd(${i},this.value)">${_tfOptions(r.own[r.type === 'income' ? 'from' : 'to'], 'Other account')}<option value="no">Not a transfer</option></select>` : `<select onchange="_siPick(${i},this.value)">${cats.filter(c => c.type === 'both' || c.type === r.type || !c.type).map(c => `<option ${c.name === r.category ? 'selected' : ''}>${_siE(c.name)}</option>`).join('')}<option value="own">⇄ Own transfer</option></select>`}
        <select onchange="_si.rows[${i}].source=this.value;_siReview()"><option value="">No account</option>${accs.map(a => `<option value="${a.v}" ${a.v === r.source ? 'selected' : ''}>${_siE(a.l)}</option>`).join('')}</select></div>
    </div></div>`;
  openModal('Check before adding', `<div class="af si">
    <div class="si-sum"><div><small>Selected</small><b>${sel.length} of ${_si.rows.length}</b></div><div><small>Out</small><b class="exp">−${fmt(Math.round(out))}</b></div><div><small>In</small><b class="inc">+${fmt(Math.round(inn))}</b></div></div>
    ${dups ? `<p class="si-note"><i data-lucide="copy"></i>${dups} ${dups === 1 ? 'is' : 'are'} in your list already, so ${dups === 1 ? 'it is' : 'they are'} left unticked.</p>` : ''}
    <p class="si-note"><i data-lucide="info"></i>Tap an amount to switch expense / income.</p>
    <div class="si-list">${_si.rows.map(row).join('')}</div>
    <div class="af-btns si-foot"><button onclick="openShotImport()"><i data-lucide="arrow-left"></i>Back</button><button class="p" onclick="shotImportSave()" ${sel.length ? '' : 'disabled'}><i data-lucide="check"></i>Add ${sel.length} entr${sel.length === 1 ? 'y' : 'ies'}</button></div>
  </div>`);
  const b = document.getElementById('modal-body'); if (b) b.dataset.kind = 'aifix';
  if (typeof _lucideRefresh === 'function') _lucideRefresh();
}

function _siFlip(i) { const r = _si.rows[i]; if (r.own) { r.own = null; r.said = true; return _siReview(); } r.type = r.type === 'income' ? 'expense' : 'income'; r.picked = false; r.category = autoCatName(r.name, r.type); _siReview(); }
function _siPick(i, cat) {   // the same name in the other rows follows
  const r = _si.rows[i], key = _acKey(r.name);
  if (cat === 'own') {
    _si.rows.forEach(o => { if (o === r || (!o.said && key && _acKey(o.name) === key)) { const inn = o.type === 'income'; o.said = true; o.own = o.ask ? { ...o.ask } : { kind: 'own', from: inn ? '' : o.source, to: inn ? o.source : '' }; } });
    return _siReview();
  }
  r.category = cat; r.picked = true;
  _si.rows.forEach(o => { if (o !== r && !o.picked && o.type === r.type && key && _acKey(o.name) === key) o.category = cat; });
  _siReview();
}
function _siEnd(i, v) { const r = _si.rows[i]; r.said = true; if (v === 'no') r.own = null; else r.own[r.type === 'income' ? 'from' : 'to'] = v; _siReview(); }
function shotImportSave() {
  if (dupeAskRows(_si.rows.filter(r => r.on).map(r => r.dup), () => { _si.rows.forEach(r => { if (r.dup && r.dup.same) r.on = false; }); shotImportSave(); })) return;
  const sel = _si.rows.filter(r => r.on), known = _si.rows.filter(r => r.dup && r.dup.same && !r.on);
  known.forEach(r => dupeKnown(r.dup));
  STATE.transactions = STATE.transactions || [];
  const now = new Date().toISOString();
  sel.forEach(r => {
    if (r.own) {
      const inn = r.type === 'income', end = r.own[inn ? 'from' : 'to'], mine = r.source || r.own[inn ? 'to' : 'from'], me = mine === end ? '' : mine;
      if (r.said) ownLearn(r.name, end);
      return addTransfers([{ kind: r.own.kind, from: inn ? end : me, to: inn ? me : end, amount: Math.round(r.amount * 100) / 100, date: r.date, note: r.name, side: inn ? 'in' : 'out' }], !!r.source);
    }
    if (r.said && r.ask) ownLearn(r.name, 'no');
    const tx = { id: genId(), type: r.type, amount: Math.round(r.amount * 100) / 100, date: r.date, time: '', category: r.category,
      icon: typeof catIcon === 'function' ? catIcon(r.category) : '', description: r.name, subcategory: '', source: r.source || '', via: 'screenshot', createdAt: now };
    if (r.dup) dupeSay(r.dup.h.b, tx, false);
    STATE.transactions.unshift(tx);
    if (tx.source && typeof _applyTxToAccount === 'function') { try { _applyTxToAccount(tx); } catch (_) {} }
    if (r.picked && !/^other/i.test(r.category)) setCategoryRule(r.name, r.category);
  });
  saveState(); closeModal();
  toast(`${sel.length} entr${sel.length === 1 ? 'y' : 'ies'} added from screenshot${known.length ? ` · ${known.length} already in your list` : ''} ✓`, 'success');
  _si.rows = [];
  try { navigate(typeof currentPage !== 'undefined' && currentPage ? currentPage : 'transactions', true); } catch (_) {}
}

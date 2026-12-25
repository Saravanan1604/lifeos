// ============================================================
//  transfers.js — build 754: your own money moving is never an expense
//  ICICI → SBI, bank → cash, paying a credit card bill: nothing was spent
//  or earned, and the card's small purchases are already logged. These are
//  kept in STATE.bankTransfers, outside STATE.transactions, so no total,
//  budget or limit ever counts them.
//   ownMove(text, type, opt)   is this name / bank text an own transfer?
//                              → { kind, from, to, sure } or null
//   addTransfer / dropTransfer save one, take one out (balances follow)
//   the add screen's Transfer tab, the rows in the lists
//   ownFound() / openOwnFix()  old entries that were saved as an expense
//  An account is written as 'bank:ID', 'cash:ID' or 'card:ID' ('' = not in the app).
// ============================================================

// One bank, every way it is written: by hand, in statements, IFSC codes, UPI text
const _TF_BANKS = ['sbi|sbin|state bank of india|state bank', 'icici|icic', 'hdfc', 'axis|utib', 'kotak|kkbk|kotak mahindra', 'yes bank|yesb', 'federal|fdrl', 'indusind|indb', 'pnb|punb|punjab national', 'canara|cnrb',
  'paytm|pytm', 'iob|ioba|indian overseas', 'indian bank|idib', 'union bank|ubin|union bank of india', 'bob|barb|bank of baroda', 'kvb|kvbl|karur vysya', 'cub|ciub|city union', 'tmb|tmbl|tamilnad mercantile', 'idfc|idfb|idfc first',
  'idbi|ibkl', 'boi|bkid|bank of india', 'central bank|cbin', 'uco|ucba', 'south indian|sibl', 'rbl|ratn', 'au bank|aubl', 'bandhan|bdbl', 'dbs|dbss', 'citi|citibank', 'hsbc', 'amex|american express', 'india post|ippb|ipos'].map(b => b.split('|'));
// Words that do not say who or what it was for. If nothing else is left in "transfer to my SBI account", it is yours.
const _TF_FILL = new Set((`a an the my mine me i in on of for and is was has been your our dear customer user to from into by via through thru using with towards ac no number bank banks ltd limited savings saving current main primary
  transfer transfers transferred transferring trf tfr xfer tpt txn trans transaction move moved moving send sent sending shift shifted put deposit deposited add added fund funds money amount amt rupees rupee rs inr own self other another internal between
  upi neft imps rtgs ift inft ib inb mmt bil onl net netbanking online mobile dr cr debit debited credit credited received recd got paid pay paying payment payments pymt pmt done ok bill bills due dues full total part partial min minimum monthly month this last week today yesterday
  jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december
  la le irundhu irunthu lendhu lerndhu lirundhu ku kku ikku panten pannen maathinen maatinen mathinen anuppinen anupinen potten kattinen katten panam kasu se ko இருந்து லிருந்து க்கு கு என் பணம் மாற்றினேன் அனுப்பினேன் கட்டினேன்`).split(/\s+/));
const _TF_CARDW = /^(amazon|flipkart|swiggy|tata|neu|regalia|millennia|moneyback|coral|rubyx|sapphiro|platinum|gold|simplysave|simplyclick|ace|magnus|rupay|visa|master|mastercard|signature|titanium|credit|cards?|cc|creditcard|ccbill\w*|ccpay\w*|billdesk|billpay|autopay|auto|outstanding|statement|stmt|settle\w*|settlement|clear|cleared|repay\w*|cred|club|bbps|infinity|received|recd|recvd|thank|thanks|you|tad|mad|si)$/;

const _tfGroup = name => { const w = ' ' + name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' '; return _TF_BANKS.findIndex(b => b.some(x => w.includes(' ' + x + ' '))); };
let _tfMemo = null;
function _tfAccounts() {
  const src = [['bank', STATE.bankAccounts], ['card', STATE.creditCards], ['cash', STATE.cashAccounts]];
  const k = JSON.stringify(src.map(([, l]) => (l || []).map(a => [a.id, a.bankName, a.name, a.lastFour, a.inactive])));
  if (_tfMemo && _tfMemo.k === k) return _tfMemo.v;
  const v = [], words = new Map();
  src.forEach(([kind, list]) => (list || []).forEach(a => {
    const name = String((kind === 'cash' ? a.name : a.bankName || a.name) || (kind === 'cash' ? 'Cash' : 'Bank')), l4 = String(a.lastFour || '').replace(/\D/g, '');
    v.push({ ref: kind + ':' + a.id, kind, a, name, l4: l4.length > 2 ? l4 : '', g: kind === 'cash' ? -1 : _tfGroup(name) });
  }));
  v.forEach(x => { x.label = x.name + (x.kind === 'card' && !/card/i.test(x.name) ? ' card' : '') + (x.l4 && v.some(y => y !== x && y.kind === x.kind && y.name === x.name) ? ' ··' + x.l4 : ''); });
  _TF_BANKS.forEach((b, g) => b.forEach(w => words.set(w, { g })));
  v.forEach(x => { const w = x.name.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' '); if (w.length > 2 && !words.has(w) && !/^(my )?(bank|card|account)$/.test(w)) words.set(w, { a: x }); });
  const cash = v.find(x => x.kind === 'cash' && !x.a.inactive); if (cash) ['cash', 'wallet', 'purse'].forEach(w => words.has(w) || words.set(w, { a: cash }));
  v.words = words; _tfMemo = { k, v };
  return v;
}
const _tfAcc = ref => _tfAccounts().find(a => a.ref === ref);
const _tfName = ref => (_tfAcc(ref) || { label: 'another account' }).label;
const _tfRef = (t, end) => t[end] != null ? t[end] : t[end + 'Id'] ? 'bank:' + t[end + 'Id'] : '';   // transfers from before build 754 hold a bank id
function _tfTitle(t) {
  const f = _tfRef(t, 'from'), o = _tfRef(t, 'to');
  if (o.startsWith('card:')) return _tfName(o) + ' bill';
  return f || o ? `${f ? _tfName(f) : 'Another account'} → ${_tfName(o)}` : t.kind === 'card' ? 'Credit card bill' : 'Own transfer';
}

// Text → words, with the bank names and account numbers in it marked: { w, m: { g, a, num, role, card } }
function _tfTokens(text, A) {
  const s = text.toLowerCase().replace(/a\s?[\/\\]\s?c(?![a-z])/g, ' ac ').replace(/[a-z0-9._]+@[a-z0-9.]+/g, ' ')
    .replace(/(?:[x*•·●.]{2,}|(^|[^a-z0-9])x)[\s-]?(\d{3,18})(?!\d)/g, '$1 #$2 ').replace(/\b(ending|ends)\s*(?:in|with)?\s*(\d{3,4})(?!\d)/g, ' #$2 ')
    .replace(/\b(salary|savings?|current)\s+(acc(oun)?t|acc|ac)\b/g, ' ac ');
  const W = s.split(/[^\p{L}\p{M}\p{N}#]+/u).filter(Boolean).map(w => /^(acc|acct|accts|account|accounts)$/.test(w) ? 'ac' : w), T = [];
  const byNum = d => A.find(a => a.l4 && (d.length >= a.l4.length ? d.endsWith(a.l4) : a.l4.endsWith(d))) || null;
  for (let i = 0; i < W.length; i++) {
    const w = W[i], ifsc = w.match(/^([a-z]{4})0[a-z0-9]{6}$/); let hit = null, n = 4;
    if (w[0] === '#' || (/^\d{4,18}$/.test(w) && W[i - 1] === 'ac')) { const d = w.replace('#', ''); T.push({ w: '#', m: { num: d.slice(-4), a: byNum(d) } }); continue; }
    if (ifsc && A.words.has(ifsc[1])) { T.push({ w: ifsc[1], m: { ...A.words.get(ifsc[1]) } }); continue; }
    for (; n > 0 && !hit; n--) hit = i + n <= W.length && A.words.get(W.slice(i, i + n).join(' ')); n++;
    if (hit) { T.push({ w: W.slice(i, i + n).join(' '), m: { ...hit } }); i += n - 1; } else T.push({ w });
  }
  // "SBI ac XX1234" is one account; "ICICI bank credit card" is a card
  const skip = /^(bank|ac|no|number|ltd|limited|credit|cr|debit|cards?|cc)$/;
  T.forEach((t, i) => { if (!t.m || t.m.num) return; let j = i + 1; while (T[j] && !T[j].m && skip.test(T[j].w)) j++;
    t.m.card = T.slice(i + 1, j).some(x => /^(cards?|cc)$/.test(x.w)) && !T.slice(i + 1, j).some(x => x.w === 'debit');
    if (T[j] && T[j].m && T[j].m.num) { const x = T[j].m; t.m.num = x.num; if (x.a) t.m.a = x.a; else t.m.other = true; T.splice(j, 1); } });
  T.forEach((t, i) => { const m = t.m; if (!m) return;
    if (!m.a && m.g != null && !m.card) { const c = A.filter(a => a.kind === 'bank' && a.g === m.g); m.a = m.other ? c.find(a => !a.l4) || null : c[0] || null; }   // an SBI number that is not yours is someone else's SBI
    let p = i - 1; while (T[p] && /^(my|the|your|own|ac|bank|no|number|benef\w*)$/.test(T[p].w)) p--; let q = i + 1; while (T[q] && /^(bank|ac|is|has|been|was|ltd|limited)$/.test(T[q].w)) q++;
    const P = T[p] ? T[p].w : '', Q = T[q] ? T[q].w : '';
    m.role = /^debited$/.test(Q) ? 'src' : /^credited$/.test(Q) ? 'dst' : /^(to|into)$/.test(P) ? 'dst' : P === 'from' || /^(la|le|irundhu|irunthu|lendhu|lerndhu|lirundhu|se|இருந்து|லிருந்து)$/.test(Q) ? 'src' : /^(ku|kku|ikku|ko|க்கு|கு)$/.test(Q) ? 'dst' : /^(by|via|with|using|through|thru|in|on)$/.test(P) ? 'with' : ''; });
  return T;
}

const _tfKey = (text, num) => num ? '#' + num : _acKey(text);
// type: 'expense' = the money left, 'income' = it came in.
// opt.source = the account chosen for the entry, opt.me = whose statement it is, opt.sms = a bank SMS, opt.name = who was paid
function ownMove(text, type, opt = {}) {
  const raw = String(text || ''), A = _tfAccounts(); if (!raw.trim() || !A.length) return null;
  const out = type !== 'income', T = _tfTokens(raw, A), M = T.filter(t => t.m).map(t => t.m), j = ' ' + T.map(t => t.w).join(' ') + ' ';
  const left = T.filter(t => !t.m && !_TF_FILL.has(t.w) && !/^\d+$/.test(t.w)).map(t => t.w);
  const human = !opt.sms && !/@|\||\/.*\/|\d{7,}/.test(raw.replace(/a\s?[\/\\]\s?c(?![a-z])/gi, '').replace(/[x*•·●.]{2,}\d+/gi, ''));   // typed, not a bank's own line
  const banks = A.filter(a => a.kind === 'bank' && !a.a.inactive), cards = A.filter(a => a.kind === 'card'), cash = A.find(a => a.kind === 'cash' && !a.a.inactive);
  const src = M.find(m => m.role === 'src' && m.a), dst = M.find(m => m.role === 'dst' && m.a);
  let me = opt.me || (out ? src && src.a.ref : dst && dst.a.ref) || opt.source || '';
  const def = (STATE.settings || {}).defaultAccount || '';
  // The other end when the text names only one: the account you chose, your default one, or the only other bank
  const other = ref => [me, def].find(r => r && r !== ref && !r.startsWith('card:')) || (banks.filter(b => b.ref !== ref).length === 1 ? banks.find(b => b.ref !== ref).ref : '');
  const give = (kind, from, to, sure = true, num) => ({ kind, from: from || '', to: to || '', sure, key: _tfKey(raw, num) });
  const said = STATE.ownNames || {}, strange = M.find(m => m.num && !m.a), saw = [strange && '#' + strange.num, _acKey(opt.name || ''), _acKey(raw)].map(k => k && said[k]).find(Boolean);
  if (saw === 'no') return null;
  if (saw) { const a = _tfAcc(saw === me ? other(me) : saw), r = a ? a.ref : ''; return out ? give(a && a.kind === 'card' ? 'card' : 'own', other(r), r) : give('own', r, other(r)); }

  // 1. A credit card bill. Not: something bought with the card, its fees, a refund on it.
  const pays = /\b(bill\w*|bil|pay|paid|paying|payments?|pymt|pmt|dues?|auto ?pay|auto ?debit|outstanding|settle\w*|repay\w*|clear(ed)?|kattinen|katten)\b/.test(j);
  const thanks = / payments? (\S+ ){0,14}?(received|recd|recvd|credited) | (received|recd|recvd) (\S+ ){0,3}?payments? /.test(j) && / (thank|thanks|bbps|infinity|autopay|cardmember|cards?|cc) /.test(j);
  const cred = /cred[ .]?club|dreamplug|(^|\/)cred(\/|$)/i.test(raw) || (human && / cred /.test(j)), rest = left.filter(w => !_TF_CARDW.test(w));
  const isCard = / (credit ?cards?|cr card|cc|cc ?bill\w*|cc ?pay\w*) /.test(j) || M.some(m => m.card) || (human && pays && / cards? /.test(j) && !/ debit card/.test(j));
  const bought = / (pos|ecom|spent|purchase\w*|swiped?|cashback|refund\w*|reversal|fees?|charges?|[cis]?gst|interest|emi|loan|reward\w*|points?|annual|renewal|used) /.test(j)
    || (/ (by|via|with|using|thru|through|on|from) ((?!to |into |for |towards )\p{L}+ ){0,5}?(cards?|cc) /u.test(j) && !/ (received|recd|recvd|towards) /.test(j));
  const near = / (credit ?cards?|cr card|cc) (\S+ ){0,3}?(bill\w*|pay\w*|pymt|pmt|dues?|autopay|auto|outstanding|si|mad|tad) | (bill\w*|bil|pay\w*|pymt|pmt|dues?|autopay|onl) (\S+ ){0,4}?(credit ?cards?|cr card|cc) |ccbill|ccpay/.test(j);
  if (!bought && (thanks || cred || isCard) && (human ? !rest.length : thanks || cred || near)) {
    const m = M.find(x => x.card) || M.find(x => x.a && x.a.kind === 'card') || (!cred && M.find(x => x.role !== 'src' && x.g != null)), from = M.find(x => x !== m && x.a && x.a.kind !== 'card');
    const c = m ? (m.a && m.a.kind === 'card' ? m.a : cards.find(x => x.g === m.g && !(m.num && x.l4 && !x.l4.endsWith(m.num)))) : _tfAcc(me) && me.startsWith('card:') ? _tfAcc(me) : cards.length === 1 ? cards[0] : null;
    return give('card', out ? (from ? from.a.ref : other('')) : '', c && c.ref, (!!c || (!m && cards.length > 1)) && (pays || thanks || cred));
  }
  // 2. Bank → cash and back (only if you keep a cash account in the app)
  if (cash) {
    const L = left.filter(w => !/^(atm|withdraw\w*|withdrew|wdl|wd|drew|drawn|took|taken|cdm|machine)$/.test(w)), bank = M.find(m => m.a && m.a.kind === 'bank');
    const code = / (atm ?wdl|wdl atm|atw|nwd|eaw|cwdr|cash (wdl|withdrawal)|atm cash) /.test(j) || (opt.sms && / withdraw\w* .*atm | atm .*withdraw/.test(j));
    if (code || (human && !L.length && (/ (atm|withdraw\w*|withdrew) /.test(j) || / (wdl|wd|drew|drawn|took|taken) .*cash | cash .*(wdl|wd|drawn|taken) /.test(j)))) return / (fees?|charges?|gst) /.test(j) ? null : give('cash', bank ? bank.a.ref : other(cash.ref), cash.ref);
    if (/ cash dep\w* | deposit\w* .*cash | cdm /.test(j) && (!human || !L.length)) return give('cash', cash.ref, bank ? bank.a.ref : other(cash.ref));
  }
  // 3. Between your own accounts
  const self = / self (?!drive|care|help|study|service|employ|defen|love|stand|made|cook|checkout|ride|park|stor)| own (ac|bank) | my (own|other) (ac|bank) | internal transfer /.test(j);
  const moves = (human ? / (transfer\w*|trf|tfr|xfer|mov(e|ed|ing)|sen[dt]\w*|shift\w*|deposit\w*|fund|added?|ma+th?inen|anup+inen|மாற்றினேன்|அனுப்பினேன்) / : / (transfer\w*|trf|tfr|tpt|neft|imps|rtgs|upi|inft|ift|mmt|fund) /).test(j);
  const R = M.filter(m => !m.card && !(m.a && m.a.kind === 'card')), ends = (f, o) => { f = f && f.a ? f.a.ref : ''; o = o && o.a ? o.a.ref : ''; return f && f === o ? null : [f, o]; };
  if (human && !left.length) {
    if (R.length > 1) {
      let f = R.find(m => m.role === 'src'), o = R.find(m => m !== f && m.role === 'dst'); f = f || R.find(m => m !== o); o = o || R.find(m => m !== f);
      const e = ends(f, o); return e && give('own', e[0], e[1], R.some(m => m.a) && !R.some(m => m.num && !m.a), strange && strange.num);
    }
    if (R.length === 1 && R[0].role !== 'with') {
      const m = R[0], ref = m.a ? m.a.ref : '', to = m.role ? m.role === 'dst' : out, pay = / (paid|pay|payments?|received) /.test(j);
      if (moves || self || (m.num && (m.a || m.g != null || / ac /.test(j))) || m.role === (out ? 'dst' : 'src')) return give('own', to ? other(ref) : ref, to ? ref : other(ref), !!m.a && (moves || self || !pay || / (my|own|en|enoda) /.test(j)), m.a ? null : m.num);
      return null;
    }
  }
  if (self) { const m = R.find(x => x.a && x.a.ref !== me), h = me || (m && m.a.ref === def ? '' : def), r = m ? m.a.ref : other(h); return out ? give('own', h, r) : give('own', r, h); }
  if (src && dst && src.a !== dst.a && src.a.kind !== 'card' && dst.a.kind !== 'card') return give('own', src.a.ref, dst.a.ref);
  const m = R.find(x => x.num && x.a && x.a.ref !== me && (x.role === (out ? 'dst' : 'src') || (!x.role && moves && !opt.sms)));
  if (m) return out ? give('own', other(m.a.ref), m.a.ref) : give('own', m.a.ref, other(m.a.ref));
  // 4. Paid to your own name
  const mine = String((STATE.user && STATE.user.name) || '').toLowerCase().match(/\p{L}+/gu) || [], who = String(opt.name || _bankRowName(raw)).toLowerCase().match(/\p{L}+/gu) || [];
  const like = who.filter(w => !/^(mr|mrs|ms|shri|self)$/.test(w));
  const nm = like.join(' '), full = mine.join(' '), exact = nm.length > 6 && (full.startsWith(nm) || (like.filter(w => w[1]).length > 1 && like.every(w => !w[1] || mine.includes(w))));   // SBI cuts names after 8 letters: "ARUN PRA"
  if ((!human || like.length === left.length) && (exact || (like[0] || '').length > 6 && mine.length && like.every((w, i) => i ? w.length === 1 : mine[0].slice(0, 7) === w.slice(0, 7)))) {
    const b = R.find(x => x.a && x.a.kind === 'bank' && x.a.ref !== me), rest = banks.filter(x => x.ref !== me), r = b ? b.a.ref : me && rest.length === 1 ? rest[0].ref : '';
    return out ? give('own', other(r), r, !!b && exact) : give('own', r, other(r), !!b && exact);
  }
  return null;
}
// Whose statement is it? The account number (or the one bank name) above the first row
function _tfStatement(text) {
  const A = _tfAccounts(), head = String(text || '').split('\n').slice(0, 45).join('\n').toLowerCase(), at = head.search(/\n\s*(?:\d{1,4}\s+)?\d{1,2}[\/. -](?:\d{1,2}|[a-z]{3})[\/. -]\d{2,4}\s+\S.*\d\.\d{2}/), top = at > 0 ? head.slice(0, at) : head;
  for (const n of top.matchAll(/(?:a\/c|acc(?:oun)?t|card)[^\d\n]{0,30}?([\dx*•]{4,22})(?!\d)/g)) { const d = n[1].replace(/\D/g, '').slice(-4), a = A.find(x => x.l4 && d.length > 2 && (x.l4.endsWith(d) || d.endsWith(x.l4))); if (a) return a.ref; }
  const named = [...new Set(_tfTokens(top, A).filter(t => t.m && t.m.g != null).map(t => t.m.g))], own = A.filter(a => a.kind === 'bank' && named.includes(a.g));
  return named.length === 1 && own.length === 1 ? own[0].ref : '';
}
// What you decide is remembered: this name (or number) is mine: 'bank:ID' / 'own', or it is not: 'no'
function ownLearn(text, ref, name = text) {
  const T = _tfTokens(String(text || ''), _tfAccounts()), num = (T.find(t => t.m && t.m.num && !t.m.a) || { m: {} }).m.num, key = _tfKey(name, num);
  if (!key || /^(credit|debit|payment|received?|transaction|imported| )+$/i.test(key)) return;
  (STATE.ownNames = STATE.ownNames || {})[key] = ref || 'own';
  const a = num && _tfAcc(ref); if (a && !a.l4) a.a.lastFour = num;   // the app now knows this account's number
}

// ── saving ──
function _tfMove(t) {
  const F = _acctOf(_tfRef(t, 'from')), O = _acctOf(_tfRef(t, 'to')), line = note => ({ date: t.date, note, txId: t.id, createdAt: t.createdAt || new Date().toISOString(), ...(t._auto ? { _auto: t._auto } : {}) });
  if (F.acc) _acctAdd(F.kind, F.acc, F.kind === 'card' ? +t.amount : -t.amount, line('Transfer out → ' + _tfName(_tfRef(t, 'to'))));
  if (O.acc) _acctAdd(O.kind, O.acc, O.kind === 'card' ? -t.amount : +t.amount, line(O.kind === 'card' ? 'Bill paid from ' + _tfName(_tfRef(t, 'from')) : 'Transfer in ← ' + _tfName(_tfRef(t, 'from'))));
}
// linked = the balances move too. Imported ones only tell what happened, like imported entries.
function addTransfer(t, linked = true) {
  t = { id: genId(), note: '', createdAt: new Date().toISOString(), ...t };
  (STATE.bankTransfers = STATE.bankTransfers || []).push(t);
  if (linked) _tfMove(t);
  return t;
}
function dropTransfer(id) {
  const t = (STATE.bankTransfers || []).find(x => x.id === id); if (!t) return null;
  // Transfers saved before build 752 have no link to their two history lines: find them by day and amount
  if (t.fromId) [[t.fromId, 'Transfer out', -t.amount], [t.toId, 'Transfer in', t.amount]].forEach(([acc, word, by]) => {
    const all = (STATE.bankBalanceHistory || []).filter(h => h.accountId === acc && h.date === t.date && (h.note || '').startsWith(word));
    const h = !all.some(x => x.txId === id) && all.find(x => !x.txId && _acctSame(x.by != null ? x.by : x.balance - x.prevBalance, by)); if (h) h.txId = id;
  });
  const linked = _reverseTxFromAccount({ id });
  STATE.bankTransfers = STATE.bankTransfers.filter(x => x.id !== id);
  return { t, linked };
}
const _tfShow = () => { if (window.__IS_APP) navigate(currentPage || 'transactions', true); else if (currentPage === 'transactions') renderRecordsMyMoney(); else renderBankTracker(); };
function deleteTransfer(id) {
  const x = dropTransfer(id); if (!x) return;
  saveState(); _tfShow();
  showUndoSnack('Transfer deleted', () => { STATE.bankTransfers.push(x.t); if (x.linked) _tfMove(x.t); saveState(); _tfShow(); toast('Restored', 'success'); });
}
// Transfers from a statement or SMS. The other bank's statement shows the same money again: one stays.
const _tfDays = (a, b) => Math.abs(Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5));
// Is t (side: 'out' = seen leaving, 'in' = seen arriving) the same money as the saved transfer o? From the same side: only on the same day.
const _tfTwin = (o, t) => _acctSame(o.amount, t.amount) && _tfDays(o.date, t.date) <= (!o.side ? 3 : o.side === t.side ? 0 : o.side === 'both' ? 1 : 3) && ['from', 'to'].every(k => !t[k] || !_tfRef(o, k) || t[k] === _tfRef(o, k));
function addTransfers(list, linked = false) {
  const pool = (STATE.bankTransfers || []).slice(), n = { added: 0, known: 0 };
  list.forEach(t => {
    const twin = pool.filter(o => _tfTwin(o, t)).sort((a, b) => _tfDays(a.date, t.date) - _tfDays(b.date, t.date))[0];
    if (!twin) { addTransfer(t, linked); n.added++; return; }
    pool.splice(pool.indexOf(twin), 1); n.known++;
    ['from', 'to'].forEach(k => { if (t[k] && !_tfRef(twin, k)) twin[k] = t[k]; });
    if (twin.side && twin.side !== t.side) twin.side = 'both';
  });
  return n;
}
// A repeating "credit card bill" is posted as a transfer too. Returns true when it was one.
function postAsOwn(tx) {
  const m = ownMove(tx.description, tx.type, { source: tx.source }); if (!m || !m.sure) return false;
  addTransfer({ id: 'tf_' + tx.id, from: m.from, to: m.to, kind: m.kind, amount: +tx.amount, date: tx.date, time: tx.time || '', note: tx.description, ...(tx._auto ? { _auto: tx._auto } : {}) }, !!tx.source);
  return true;
}

// ── the add screen's Transfer tab ──
const _tfKind = t => String(t.to || '').startsWith('card:') ? 'card' : /^cash:/.test(t.from) || /^cash:/.test(t.to) ? 'cash' : 'own';
const _tfWord = t => `${fmt(t.amount)} · ${_tfTitle(t)}`;
function _tfOk(t) {
  if (!t.amount || t.amount <= 0) { toast('Enter a valid amount', 'error'); return false; }
  if (!t.from && !t.to) { toast('Choose the account', 'error'); return false; }
  if (t.from === t.to) { toast('Choose two different accounts', 'error'); return false; }
  return true;
}
// The account you use most: the chosen one, your default one, or the first bank (never a card, never `not`)
const _tfMain = (chosen, not) => [chosen, (STATE.settings || {}).defaultAccount, ..._tfAccounts().filter(a => a.kind === 'bank' && !a.a.inactive).map(a => a.ref)].find(r => r && r !== not && !r.startsWith('card:') && _tfAcc(r)) || '';
// o: { from, to, amount, note, date } for a new one, { id } to edit one
function openTransferModal(o = {}) {
  const t = o.id && (STATE.bankTransfers || []).find(x => x.id === o.id);
  if (!t && o.to && o.from == null) o.from = _tfMain('', o.to);
  if (!window.__IS_APP) return _tfForm(t || o, t);
  if (!t) return openTxPad('transfer', null, { ...(o.to || o.from ? { from: o.from || '', to: o.to || '' } : {}), expr: o.amount ? String(o.amount) : '', notes: o.note || '', ...(o.date ? { date: o.date } : {}), hand: true });
  openTxPad('transfer', null, { mode: 'edit', tfId: t.id, from: _tfRef(t, 'from'), to: _tfRef(t, 'to'), expr: String(t.amount), notes: t.note || '', date: t.date, time: t.time || _nowTime(), hand: true });
}
function openCardPay(id) { const c = (STATE.creditCards || []).find(x => x.id === id); openTransferModal({ to: 'card:' + id, amount: c && +c.outstanding > 0 ? Math.round(c.outstanding * 100) / 100 : '' }); }
// What was typed decides the two accounts; else your main account and the only other bank
function _padEnds() {
  const back = _pad.back || 'expense', m = ownMove(_pad.notes, back, { source: _pad.source }) || {}, A = _tfAccounts(), main = _tfMain(_pad.source);
  const only = ref => { const l = A.filter(a => a.kind === 'bank' && !a.a.inactive && a.ref !== ref); return l.length === 1 ? l[0].ref : ''; };
  if (m.from || m.to) return { from: m.from, to: m.to };
  return back === 'income' ? { from: only(main), to: main } : { from: main, to: only(main) };
}
// While you type: a name that is surely your own money moving opens the Transfer tab, other words close it again.
// Not sure = one line that asks. A tab you tapped yourself always stays.
function _padOwn() {
  const p = _pad, tf = p.type === 'transfer'; if (p.hand || !window.__IS_APP) return tf;
  const type = tf ? p.back : p.type, m = ownMove(p.notes, type, { source: p.source }), go = !!m && m.sure && p.mode === 'add';
  p.own = go ? null : m;
  if (go && !(tf && p.from === m.from && p.to === m.to)) { Object.assign(p, { type: 'transfer', back: type, from: m.from, to: m.to }); renderTxPad(true); }
  else if (tf && !go) { p.type = type; renderTxPad(true); }
  else { const el = document.getElementById('pad-own'); if (el) { el.innerHTML = _padAskHtml(); _lucideRefresh(); } }
  return go;
}
function _padAskHtml() {
  const m = _pad.own; if (!m) return '';
  return `<div class="px-ask"><i data-lucide="arrow-left-right"></i><span><b>${m.kind === 'card' ? 'Paying your card bill?' : 'Your own account?'}</b><small>Then it is ${m.sure ? 'a transfer, not real ' + (_pad.type === 'income' ? 'income' : 'spending') : 'not ' + (_pad.type === 'income' ? 'income' : 'an expense')}</small></span>
    <button type="button" onclick="padSetType('transfer')">Yes</button><button type="button" class="no" onclick="ownLearn(_pad.notes,'no');saveState();_pad.own=null;renderTxPad(true)">No</button></div>`;
}
function _padTfRows() {
  const end = (k, l, ic) => { const a = _tfAcc(_pad[k]), v = a && (a.kind === 'card' ? 'Due ' + fmt(+a.a.outstanding || 0) : fmt(+a.a.balance || 0));
    return `<button class="px-row px-end" onclick="padPickAccount('${k}')"><span class="px-ic"><i data-lucide="${ic}"></i></span><span class="px-l">${l}</span><span class="px-v">${a ? `<span>${esc(a.label)}<small>${v}</small></span>` : '<em>Not in the app</em>'}</span><i data-lucide="chevron-right" class="px-chev"></i></button>`; };
  return `<div class="px-ends"><div>${end('from', 'From', 'arrow-up-right')}${end('to', 'To', 'arrow-down-left')}</div>
    <button class="px-swap" onclick="[_pad.from,_pad.to]=[_pad.to,_pad.from];_pad.hand=true;renderTxPad(true)" aria-label="Swap the two accounts"><i data-lucide="arrow-up-down"></i></button></div>`;
}
const _padTfNote = () => `<div class="px-own" data-p="more"><i data-lucide="shield-check"></i><span>${_pad.to.startsWith('card:') ? 'Not counted as an expense: the things you bought with the card are already in your list.' : 'Your own money moving. Not counted as expense or income.'}</span></div>`;
function _padTfChips() {   // the card's full bill, in one tap
  const c = _tfAcc(_pad.to), due = c && c.kind === 'card' ? Math.round((+c.a.outstanding || 0) * 100) / 100 : 0;
  return due > 0 ? `<div class="px-chips" data-p="chips"><button type="button" onclick="padChipAmt(${due})">Full due ${fmt(due)}</button></div>` : '<div class="px-chips-sp" data-p="chips"></div>';
}
function _padTfRecent() {
  const seen = new Set(), L = (STATE.bankTransfers || []).slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).filter(t => { const k = _tfRef(t, 'from') + _tfRef(t, 'to'); return !seen.has(k) && seen.add(k); }).slice(0, 5);
  return L.length ? `<div class="px-rec"><span>Recent</span>${L.map(t => `<button type="button" onclick="Object.assign(_pad,{from:'${_tfRef(t, 'from')}',to:'${_tfRef(t, 'to')}',expr:'${+t.amount}',hand:true});renderTxPad()"><i style="background:var(--cx-pri)"></i>${esc(_tfWord(t))}</button>`).join('')}</div>` : '';
}
function padSetEnd(k, v) { const o = k === 'from' ? 'to' : 'from'; if (v && _pad[o] === v) _pad[o] = _pad[k]; _pad[k] = v; _pad.hand = true; closeModal(); renderTxPad(true); }
function _padSaveTransfer(amount) {
  const p = _pad, t = { from: p.from, to: p.to, amount, date: p.date, time: p.time, note: p.notes.trim() }; if (!_tfOk(t)) return;
  t.kind = _tfKind(t);
  const old = p.id && (STATE.transactions || []).find(x => x.id === p.id), back = p.back || 'expense', m = t.note && ownMove(t.note, back, { source: p.source });
  if (m && !m.sure) ownLearn(t.note, back === 'income' ? t.from : t.to);
  if (p.tfId) { const x = dropTransfer(p.tfId); addTransfer({ ...x.t, ...t, fromId: undefined, toId: undefined }, x.linked); }
  else if (old) ownConvert([old], t);
  else addTransfer(t);
  saveState(); padClose();
  if (typeof addXP === 'function' && p.mode === 'add') addXP(5, 'Transfer logged');
  toast(`${_tfWord(t)}: not counted as ${p.back === 'income' ? 'income' : 'an expense'} ✓`, 'success');
  _tfShow();
}
// Classic web: the same in a small form
function _tfForm(t, ex) {
  if (!_tfAccounts().length) { toast('Add your bank account first', 'warning'); return; }
  const ends = ex || t.from || t.to ? { from: _tfRef(t, 'from'), to: _tfRef(t, 'to') } : (() => { const was = _pad; _pad = { notes: '', source: '' }; const e = _padEnds(); _pad = was; return e; })();
  const sel = (id, v) => `<select id="${id}" class="form-input">${_tfOptions(v)}</select>`;
  openModal('⇄ Transfer Between Accounts', `
    <p style="font-size:13px;color:var(--text2);margin-bottom:14px">Bank to bank, cash, or a credit card bill. Not counted as expense or income.</p>
    <div class="form-group"><label class="form-label">From Account</label>${sel('tf-from', ends.from)}</div>
    <div class="form-group"><label class="form-label">To Account</label>${sel('tf-to', ends.to)}</div>
    <div class="form-group"><label class="form-label">Amount (₹)</label>
      <input type="number" id="tf-amount" class="form-input" placeholder="0.00" min="0.01" step="0.01" value="${+t.amount || ''}"/></div>
    <div class="form-group"><label class="form-label">Note (optional)</label>
      <input type="text" id="tf-note" class="form-input" placeholder="e.g. Salary transfer, emergency fund…" value="${esc(t.note || '')}"/></div>
    <div class="form-group"><label class="form-label">Date</label>
      <input type="date" id="tf-date" class="form-input" value="${t.date || today()}"/></div>
    <div class="modal-actions">
      <button class="btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn-primary" onclick="saveTransfer('${ex ? ex.id : ''}')" style="background:linear-gradient(135deg,#f59e0b,#d97706)">⇄ Save</button>
    </div>`);
}
function _tfOptions(v, none = 'Not in the app') {
  return _tfAccounts().map(a => `<option value="${a.ref}" ${a.ref === v ? 'selected' : ''}>${{ bank: '🏦', card: '💳', cash: '💵' }[a.kind]} ${esc(a.label)}</option>`).join('') + `<option value="" ${v ? '' : 'selected'}>${none}</option>`;
}
function saveTransfer(id) {
  const val = k => document.getElementById('tf-' + k)?.value || '', t = { from: val('from'), to: val('to'), amount: parseFloat(val('amount')), date: val('date') || today(), note: val('note').trim() };
  if (!_tfOk(t)) return;
  t.kind = _tfKind(t);
  if (id) { const x = dropTransfer(id); addTransfer({ ...x.t, ...t, fromId: undefined, toId: undefined }, x.linked); } else addTransfer(t);
  saveState(); closeModal();
  if (typeof addXP === 'function' && !id) addXP(5, 'Transfer logged');
  toast(`${_tfWord(t)}: not counted as an expense ✓`, 'success');
  _tfShow();
}
// Classic add form: "Own transfer: ICICI → SBI" with a tick, under the description
function _tfFormHint() {
  const box = document.getElementById('tx-own'), desc = document.getElementById('tx-desc'); if (!box || !desc) return;
  const type = document.getElementById('tx-type').value, m = ownMove(desc.value, type, { source: document.getElementById('tx-source')?.value }), was = box.querySelector('input');
  box._m = m; box.style.display = m ? '' : 'none';
  if (m) box.innerHTML = `<label style="display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,0.12);font-size:13px;cursor:pointer"><input type="checkbox" ${(was ? was.checked : m.sure) ? 'checked' : ''} style="width:18px;height:18px"/><span><b>${esc(_tfTitle(m))}</b><br/>My own money moving: don't count it as ${type === 'income' ? 'income' : 'an expense'}</span></label>`; else box.innerHTML = '';
}

// ── the rows in your list ──
function _tfRows() { return (STATE.bankTransfers || []).map(t => ({ ...t, type: 'transfer' })); }
function _tfSearch(list, sq) {   // sq = what _parseSmartQuery() made of the search box
  if (sq.type || sq.cats.length) return [];
  return list.filter(t => (sq.min == null || +t.amount >= sq.min) && (sq.max == null || +t.amount <= sq.max) && (!sq.text || sq.text.split(/\s+/).every(w => `${_tfTitle(t)} ${t.note || ''} own transfer`.toLowerCase().includes(w))));
}
function _tfRowHtml(t) {
  const f = _tfRef(t, 'from'), card = _tfRef(t, 'to').startsWith('card:') || t.kind === 'card', title = _tfTitle(t), note = t.note && t.note !== 'Transfer' && t.note.toLowerCase() !== title.toLowerCase() ? esc(t.note) : '';
  const sub = [card ? (f ? 'Paid from ' + esc(_tfName(f)) : 'Card bill') : 'Own transfer', 'not counted', note].filter(Boolean);
  return `<div class="mm-rowwrap" data-tf="${t.id}">
      <div class="mm-row-actions left"><button class="mm-act mm-act-del" onclick="event.stopPropagation();_recCloseSwipe();deleteTransfer('${t.id}')" aria-label="Delete"><i data-lucide="trash-2"></i></button></div>
      <div class="mm-row mm-own" onclick="if(_recOpenRow)_recCloseSwipe();else openTransferModal({id:'${t.id}'})">
        <div class="mm-ic" style="background:#64748B;--c:#64748B"><i data-lucide="${card ? 'credit-card' : 'arrow-left-right'}"></i></div>
        ${window.__IS_APP ? `<div class="mm-mid tl-mid"><p class="mm-cat">${esc(title)}</p><p class="tl-sub">${sub.join(' · ')}</p></div>` : `<div class="mm-mid"><p class="mm-cat">${esc(title)}</p><div class="mm-meta">${sub.map(s => `<span class="mm-note">${s}</span>`).join('')}</div></div>`}
        <div class="mm-amt own">${fmt(t.amount)}</div>
      </div></div>`;
}

// ── imports: the review's third type, "Transfer" (finance.js draws the rows, _imp…) ──
let _impMe = '', _impMoves = [];   // whose statement this is · the transfers of the last _impCollect()
const _impRow = (p, i) => ({ sr: _smsResults, cv: _csvResults, pf: _pdfResults }[p] || [])[i] || {};
const _impDir = (p, i) => _impEl(p, 'type', i).dataset.dir || 'expense';
function _impOwn(p, i) {   // what the row is, by the bank's own text (or by the name you typed)
  const r = _impRow(p, i), el = _impEl(p, 'desc', i), name = el ? el.value.trim() : r.description, type = el ? _impDir(p, i) : r.type;
  const same = r.raw && name === (r.shown || r.description), text = same ? r.raw : name;
  const m = ownMove(text, type, { me: r.me || _impMe, sms: p === 'sr' && same, name: same ? r.description : name });
  if (m && !m.sure && el) { const o = { from: m.from, to: m.to, amount: parseFloat(_impEl(p, 'amount', i).value), date: (_impEl(p, 'date', i) || {}).value || today(), side: type === 'income' ? 'in' : 'out' }, twin = (STATE.bankTransfers || []).find(x => _tfTwin(x, o)); if (twin) Object.assign(m, { sure: true, from: _tfRef(twin, 'from'), to: _tfRef(twin, 'to') }); }
  return m;
}
function _impOwnAll(p) {   // right after the list is drawn: own transfers get their type, both accounts and a clear name
  _dpSavedIx = null;
  _impRows(p).forEach(i => { const m = _impOwn(p, i), r = _impRow(p, i); if (!m) return; if (m.sure && r.raw) r.shown = _impEl(p, 'desc', i).value = _tfTitle(m); _impGuess(p, i); });
}
function _impOwnLine(p, i) {   // the line under a row
  const T = _impEl(p, 'type', i), m = _impEl(p, 'cat', i)._own, el = document.getElementById(`${p}-own-${i}`); if (!el) return;
  el.innerHTML = T.value === 'transfer' ? '<i data-lucide="shield-check"></i><span>Your own money: not counted</span>'
    : m && !T.dataset.hand ? `<i data-lucide="arrow-left-right"></i><span>${m.kind === 'card' ? 'Your card bill?' : 'Your own account?'}</span><button type="button" onclick="_impType('${p}',${i},'transfer')">Yes, don't count</button>` : '';
  el.style.display = el.innerHTML ? '' : 'none';
}
// You chose the type by hand: the same name in the other rows follows
function _impType(p, i, to) {
  const key = j => _acKey(_impEl(p, 'desc', j).value), T = _impEl(p, 'type', i); if (to) T.value = to;
  const v = T.value, tf = v === 'transfer' || _impEl(p, 'cat', i).dataset.tf, k = key(i);
  if (v !== 'transfer') T.dataset.dir = v;
  const rows = [i, ...(tf && k ? _impRows(p).filter(j => j !== i && !_impEl(p, 'type', j).dataset.hand && key(j) === k) : [])];
  rows.forEach(j => { const t = _impEl(p, 'type', j); t.value = v === 'transfer' ? v : _impDir(p, j); t.dataset.hand = '1'; _impGuess(p, j); });
  if (rows.length > 1) toast(`${rows.length - 1} more with the same name changed too`, 'success');
  _lucideRefresh();
}
const _impEnd = (p, i) => { const m = _impEl(p, 'cat', i)._own; return m ? (_impDir(p, i) === 'income' ? m.from : m.to) : ''; };
function _impMove(p, i, amount, date, note) {   // a row → a transfer, and what you chose is remembered
  const r = _impRow(p, i), sel = _impEl(p, 'cat', i), m = sel._own, inn = _impDir(p, i) === 'income', T = _impEl(p, 'type', i), end = sel.value;
  if (T.dataset.hand || sel.dataset.picked || (m && !m.sure)) ownLearn(r.raw || note, end, r.shown === note ? r.description : note);
  const me = r.me || _impMe || (m && (inn ? m.to : m.from)) || '', t = { from: inn ? end : me, to: inn ? me : end, amount, date, note, side: inn ? 'in' : 'out' };
  if (t.from === t.to) t[inn ? 'to' : 'from'] = '';
  t.kind = t.to.startsWith('card:') || (m && m.kind === 'card') ? 'card' : _tfKind(t);
  _impMoves.push(t);
}
function _impSaveMoves() {   // → " · 3 own transfers, not counted" for the message
  if (!_impMoves.length) return '';
  const n = addTransfers(_impMoves), all = _impMoves.length; _impMoves = [];
  return ` · ${all} own transfer${all > 1 ? 's' : ''}, not counted${n.known ? ` (${n.known} already there)` : ''}`;
}
function _impTotals(p) {
  const sum = { expense: 0, income: 0, transfer: 0 }; let n = 0, same = 0;
  _impDupes(p);
  _impRows(p).forEach(i => { if (_impOut(p, i)) { same++; return; } const a = parseFloat(_impEl(p, 'amount', i).value) || 0; if (p === 'br' && !a) return; sum[_impEl(p, 'type', i).value] += a; n++; });
  _impCount(p);
  if (!n && !same) return '';
  const part = (c, s) => `<span class="imp-sum" style="color:${c}">${s}</span>`;
  return [sum.expense && part('#ef4444', '💸 Expense: ' + fmt(sum.expense)), sum.income && part('#10b981', '💰 Income: ' + fmt(sum.income)), sum.transfer && part('var(--text2)', '⇄ Own money: ' + fmt(sum.transfer)), part('var(--text2)', `${n} transaction${n === 1 ? '' : 's'}`), same && part('var(--text2)', `${same} already in your list`)].filter(Boolean).join(' ');
}

// ── entries from before: own transfers and card bills that were saved as expense or income ──
let _ownMemo = null;   // name → answer, as long as your accounts and what you taught stay the same
function _ownCache() {
  _tfAccounts(); const k = JSON.stringify([_tfMemo.k, STATE.ownNames, (STATE.settings || {}).defaultAccount, (STATE.user || {}).name]);
  return (_ownMemo && _ownMemo.k === k ? _ownMemo : (_ownMemo = { k, v: new Map() })).v;
}
function ownFound() {
  const memo = _ownCache(), tx = (STATE.transactions || []).filter(t => Money.amt(t) > 0), out = [], used = new Set(), byAmt = new Map();
  const hit = new Map(); tx.forEach(t => { const name = t.description || t.category, k = name + '|' + t.type + '|' + (t.source || ''); if (!memo.has(k)) memo.set(k, ownMove(name, t.type, { source: t.source })); if (memo.get(k)) hit.set(t, memo.get(k)); });
  if (!hit.size) return out;
  tx.forEach(t => { if (t.type === 'income') { const a = Money.amt(t); byAmt.has(a) ? byAmt.get(a).push(t) : byAmt.set(a, [t]); } });
  hit.forEach((m, t) => { if (t.type === 'income') return;   // −5,000 from ICICI and +5,000 into SBI are one transfer
    const day = Money.day(t), near = (byAmt.get(Money.amt(t)) || []).filter(x => !used.has(x) && _tfDays(Money.day(x), day) <= 3).sort((a, b) => hit.has(b) - hit.has(a) || _tfDays(Money.day(a), day) - _tfDays(Money.day(b), day));
    const mate = near.find(x => hit.has(x)) || (m.sure && near.find(x => _tfDays(Money.day(x), day) <= 1 && !_acKey(x.description || '')));
    if (mate) { used.add(mate); const o = hit.get(mate) || {}, a = m.from || o.from || '', z = o.to || m.to || ''; out.push({ txs: [t, mate], m: { ...m, from: a, to: z, sure: m.sure || !!o.sure || (hit.has(mate) && !!a && !!z && a !== z) } }); } else out.push({ txs: [t], m }); });
  hit.forEach((m, t) => { if (t.type === 'income' && !used.has(t)) out.push({ txs: [t], m }); });
  return out;
}
// Old entries → one transfer. A balance moves only if the entry had moved one. Returns how to undo it.
function ownConvert(txs, t) {
  const had = txs.map(x => _reverseTxFromAccount(x)), linked = had.includes(true), first = txs[0], amount = +(t.amount || first.amount), date = t.date || Money.day(first);
  STATE.transactions = STATE.transactions.filter(x => !txs.includes(x));
  // The other half may be saved as a transfer already: then this one only goes
  const dir = txs.length > 1 ? '' : first.type === 'income' ? 'in' : 'out';
  const twin = dir && (STATE.bankTransfers || []).find(o => o.side !== dir && o.side !== 'both' && _tfTwin(o, { ...t, amount, date, side: dir }));
  const bare = twin && linked && !Object.values(_ACCT).some(K => (STATE[K.hist] || []).some(h => h.txId === twin.id));   // it has not moved the balances yet
  if (twin && twin.side) twin.side = 'both';
  if (bare) _tfMove(twin);
  const n = twin || addTransfer({ note: first.description || '', time: first.time || '', createdAt: first.createdAt, side: dir || 'both', ...t, id: 'tf_' + first.id, amount, date }, linked);
  return () => {
    if (twin) { if (twin.side) twin.side = dir === 'in' ? 'out' : 'in'; if (bare) _reverseTxFromAccount(twin); } else dropTransfer(n.id);
    txs.forEach((x, i) => { STATE.transactions.unshift(x); if (had[i]) _applyTxToAccount(x); });
  };
}
let _own = [];
function openOwnFix() {
  const G = new Map();
  ownFound().forEach(x => { const t = x.txs[0], k = [x.m.sure, x.m.kind, x.m.key, t.type, x.txs.length].join('|'); (G.get(k) || G.set(k, { m: x.m, items: [], name: t.description || t.category, inn: t.type === 'income' }).get(k)).items.push(x.txs); });
  _own = [...G.values()].map(g => ({ ...g, on: g.m.sure, end: g.inn ? g.m.from : g.m.to, sum: g.items.reduce((s, x) => s + Money.amt(x[0]), 0) })).sort((a, b) => b.m.sure - a.m.sure || b.sum - a.sum);
  if (!_own.length) { closeModal(); toast('No own transfers in your expenses ✓', 'success'); return; }
  const D = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const row = (g, i) => { const days = g.items.map(x => Money.day(x[0])).sort(), pair = g.items[0].length > 1, me = g.inn ? g.m.to : g.m.from;
    return `<div class="own-g" id="own-g-${i}"><label class="own-ck"><input type="checkbox" ${g.on ? 'checked' : ''} onchange="_own[${i}].on=this.checked;_ownSum()" aria-label="Move ${esc(g.name)}"><span></span></label>
      <div class="own-m"><b>${esc(g.name)}</b><small>${g.items.length > 1 ? g.items.length + ' times · ' : ''}${D(days[0])}${days.length > 1 && days[0] !== days[days.length - 1] ? ' to ' + D(days[days.length - 1]) : ''}${pair ? ' · went out and came in' : ''}</small></div>
      <b class="own-r ${g.inn ? 'inc' : 'exp'}">${g.inn ? '+' : '−'}${fmt(g.sum)}</b>
      <div class="own-to"><span>${g.inn ? 'From' : (me ? esc(_tfName(me)) + ' ' : '') + '→'}</span><select class="form-input" aria-label="Other account" onchange="_own[${i}].end=this.value">${_tfOptions(g.end, 'Other account')}</select><button type="button" onclick="ownNot(${i})">Not mine</button></div></div>`; };
  const sure = _own.filter(g => g.m.sure).length, list = (a, b) => _own.map((g, i) => i >= a && i < b ? row(g, i) : '').join('');
  openModal('Own transfers', `<div class="own">
    <p class="own-p">Money between your own accounts and card bills is not spending. Tick what is yours: it leaves your expenses and income, and is kept as a transfer.</p>
    ${sure ? `<p class="own-h">Found these</p>${list(0, sure)}` : ''}
    ${sure < _own.length ? `<p class="own-h">Not sure: are these yours?</p>${list(sure, _own.length)}` : ''}
    <div class="own-foot"><div id="own-sum"></div><button class="btn-primary" id="own-go" onclick="ownApply()">Move</button></div></div>`);
  _ownSum();
}
function _ownSum() {
  const on = _own.filter(g => g.on), n = on.reduce((s, g) => s + g.items.length, 0), v = inn => on.reduce((s, g) => s + g.items.reduce((a, x) => a + x.filter(t => (t.type === 'income') === inn).reduce((q, t) => q + Money.amt(t), 0), 0), 0), out = v(false), inc = v(true);
  document.getElementById('own-sum').innerHTML = n ? `${out ? `<b>${fmt(out)}</b> less expense` : ''}${out && inc ? '<br/>' : ''}${inc ? `<b>${fmt(inc)}</b> less income` : ''}` : 'Tick the ones that are yours';
  const b = document.getElementById('own-go'); b.disabled = !n; b.textContent = n ? `Move ${n}` : 'Move';
}
function ownNot(i) { const g = _own[i]; ownLearn(g.name, 'no'); g.on = false; g.items = []; saveState(); document.getElementById('own-g-' + i).remove(); _ownSum(); toast(`OK, "${g.name.slice(0, 30)}" stays as it is`, 'info'); }
function ownApply() {
  const undo = []; let n = 0;
  _own.filter(g => g.on).forEach(g => {
    const me = g.inn ? g.m.to : g.m.from; if (!g.m.sure || g.end !== (g.inn ? g.m.from : g.m.to)) ownLearn(g.name, g.end);
    g.items.slice().sort((a, b) => Money.day(a[0]).localeCompare(Money.day(b[0]))).forEach(txs => { const t = { from: g.inn ? g.end : me, to: g.inn ? me : g.end }; if (t.from === t.to) t[g.inn ? 'to' : 'from'] = ''; t.kind = g.m.kind === 'card' ? 'card' : _tfKind(t); undo.push(ownConvert(txs, t)); n++; });
  });
  if (!n) return;
  saveState(); closeModal(); if (typeof autoSyncGoals === 'function') autoSyncGoals();
  const show = () => navigate(currentPage || 'transactions', true); show();
  showUndoSnack(`${n} moved out of your expenses`, () => { undo.reverse().forEach(f => f()); saveState(); show(); toast('Put back as before', 'success'); });
}

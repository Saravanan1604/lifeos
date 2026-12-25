// ============================================================
//  tools/dupe-test.js — the same payment saved twice is found, even with another
//  name or date, and the app asks before it changes anything.
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/dupe-test.js      (needs Node + Playwright)
//  Why it exists (build 755): "KFC 412" typed by hand and "DEVYANI INTL 412" in the
//  bank's PDF a day later were counted twice, and the SMS import threw away
//  a second real ₹20 payment of the same day without a word.
//  All names and numbers here are made up.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = []; let n = 0;
const eq = (name, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${name}\n      got  ${String(g).slice(0, 300)}\n      want ${String(w).slice(0, 300)}`); };
const dmy = back => day(back).split('-').reverse().join('/');
const day = back => new Date(Date.now() + 5.5 * 3600e3 - back * 864e5).toISOString().slice(0, 10);

const ME = () => ({ user: { name: 'Arun Prakash', email: 't', id: 't', offline: true }, settings: { theme: 'light', defaultAccount: 'bank:b1' }, transactions: [], bankTransfers: [],
  bankAccounts: [{ id: 'b1', bankName: 'ICICI', lastFour: '4321', balance: 50000 }, { id: 'b2', bankName: 'SBI', lastFour: '8765', balance: 20000 }],
  creditCards: [{ id: 'c1', bankName: 'ICICI', lastFour: '1009', outstanding: 12000, limit: 100000 }], cashAccounts: [{ id: 'k1', name: 'Cash', balance: 1500 }] });
// An entry: from 'hand' (typed), 'pdf' / 'csv' / 'sms' (one file each, `file` = which), 'auto' (repeating bill), 'old' (imported by an older version)
let made = 0;
const E = (description, amount, back, from = 'hand', o = {}) => {
  made++; const at = Date.UTC(2026, 10, 1) + (o.file ? o.file * 864e5 : made * 36e5), { file, ...rest } = o;
  return { id: (from === 'auto' ? 'rec_' : 'e') + made, type: 'expense', amount, date: day(back), category: 'Other', description, icon: '💳', createdAt: new Date(at).toISOString(),
    ...(from === 'hand' || from === 'auto' ? { time: '10:00' } : from === 'old' ? {} : { via: from }), ...rest };
};

async function open(browser, state, kind = 'app') {
  const ctx = await browser.newContext(kind === 'app' ? { ...devices['Pixel 7'], timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' } : { viewport: { width: 1300, height: 900 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(40000);
  page.on('pageerror', e => fails.push('script error: ' + e.message.split('\n')[0]));
  page.on('dialog', d => d.accept());
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.goto(BASE);
  await page.evaluate(([s, kind]) => {
    localStorage.clear(); if (kind === 'app') localStorage.setItem('_isApp', '1'); else localStorage.setItem('lifeos_web_layout', 'classic');
    ['lifeos_tour3_done', 'lifeos_onboarded', 'lifeos_digest_' + new Date().toLocaleDateString('en-CA')].forEach(k => localStorage.setItem(k, '1'));
    localStorage.setItem('lifeos_v1', JSON.stringify(s));
  }, [{ ...ME(), ...state }, kind]);
  await page.reload(); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user && typeof openTxPad === 'function');
  await page.evaluate(() => {
    window.Chart = window.Chart || Object.assign(function () { this.destroy = this.update = this.resize = () => {}; this.data = { datasets: [] }; this.options = {}; }, { defaults: { font: {}, plugins: { legend: { labels: {} }, tooltip: {} } }, register() {}, getChart() {} });
    window.L = () => STATE.transactions.map(t => `${t.description} ${t.amount}`).sort();                 // what is in the list
    window.SUM = () => STATE.transactions.filter(t => t.type === 'expense').reduce((s, t) => s + +t.amount, 0);
    window.ASK = () => { const el = document.getElementById('dp-sheet'); return el ? el.querySelectorAll('.dp-c').length : 0; };   // how many questions are open
    window.day = n => new Date(Date.now() + 5.5 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
    // each import row: '-' nothing found, 'ask', 'known' = left out, 'new' = you said so
    window.ROWS = p => _impRows(p).map(i => { const x = document.getElementById(_IMP[p][0] + i)._dup; return !x ? '-' : x.same == null ? 'ask' : x.same ? 'known' : 'new'; });
    window.press = re => { const b = [...document.querySelectorAll('#dp-sheet button, #modal-overlay button, .dc-home')].find(x => re.test(x.innerText || x.getAttribute('aria-label')) && x.offsetParent && !x.disabled); if (!b) throw new Error('no button ' + re); b.click(); };
    window.type = (note, amount, more) => { openTxPad('expense'); const b = document.querySelector('#pad-note'); b.value = note; b.dispatchEvent(new Event('input')); _pad.expr = String(amount); Object.assign(_pad, more); padSave(); return ASK(); };
  });
  await page.waitForTimeout(500);
  return { page, ev: (f, a) => page.evaluate(f, a), close: () => ctx.close() };
}

// ── two entries → 2 the same, 1 ask, 0 two payments. [what, first, second, answer, other entries] ──
const REF = '512345678901', TEA = [3, 4, 5, 6].map(d => E('Tea', 20, d)), MILK = [1, 2, 3, 4, 5, 6].map(d => E('Milk', 30, d));
const PAIRS = [
  ['same name and day, typed + PDF', E('KFC', 412, 2), E('KFC PERAMBUR', 412, 2, 'pdf'), 2],
  ['one letter wrong', E('Kumaran Store', 318, 2), E('KUMARRAN STORES', 318, 2, 'pdf'), 2],
  ['the same file imported twice', E('KUMAR S', 60, 5, 'pdf', { file: 1 }), E('KUMAR S', 60, 5, 'pdf', { file: 3 }), 2],
  ['the same bank number, other name and date', E('Kumaran Stores', 250, 2, 'pdf', { ref: REF }), E('KMRN ST CHN', 250, 1, 'csv', { ref: REF }), 2],
  ['typed, then the SMS has the same number', E('Chicken', 250, 2, 'hand', { ref: REF }), E('RAVI', 250, 2, 'sms', { ref: REF }), 2],
  ['saved twice in the same second', E('Auto', 40, 2, 'hand', { createdAt: '2026-11-09T10:00:00.000Z' }), E('Auto', 40, 2, 'hand', { createdAt: '2026-11-09T10:00:01.000Z' }), 2],
  ['repeating bill + PDF', E('Netflix', 199, 3, 'auto'), E('NETFLIX COM', 199, 3, 'pdf'), 2],
  ['other name, same kind of shop', E('Petrol', 500, 2), E('INDIAN OIL', 500, 2, 'pdf'), 1],
  ['other name and other day', E('KFC', 412, 2), E('DEVYANI INTL', 412, 1, 'pdf'), 1],
  ['same name, next day', E('KFC', 412.5, 2), E('KFC', 412.5, 1, 'pdf'), 1],
  ['a person instead of the shop', E('Tea', 20, 2), E('KUMAR S', 20, 2, 'pdf'), 1],
  ['dress + Trends, a day apart', E('Dress', 1299, 2), E('TRENDS CHENNAI', 1299, 1, 'sms'), 1],
  ['rent + the owner, two days apart', E('Rent', 8000, 3), E('VELAVAN R', 8000, 1, 'pdf'), 1],
  ['salary, a day apart', E('Salary', 41250, 1, 'hand', { type: 'income' }), E('ABC SOLUTIONS', 41250, 2, 'csv', { type: 'income' }), 1],
  ['typed without the paise', E('Big Bazaar', 1847, 2), E('BIGBAZAAR', 1847.35, 1, 'pdf'), 1],
  ['typed as a round number', E('KFC', 410, 2), E('KFC', 412.5, 2, 'pdf'), 1],
  ['no name typed', E('', 412, 2, 'hand', { category: 'Food' }), E('KFC', 412, 2, 'pdf'), 1],
  ['imported, renamed, imported again', E('Auto', 60, 5, 'pdf', { file: 1 }), E('KUMAR S', 60, 5, 'pdf', { file: 3 }), 1],
  ['typed yesterday and again today', E('EB bill', 1240, 1), E('EB bill', 1240, 0), 1],
  ['typed twice on one day', E('KFC', 412, 2), E('KFC', 412, 2), 1],
  ['two names for one odd amount, both typed', E('Gift', 1347, 2), E('Trends', 1347, 2), 1],
  ['repeating bill + PDF two days later', E('Netflix', 199, 4, 'auto'), E('NETFLIX COM', 199, 2, 'pdf'), 1],
  ['imported by an older version', E('Swiggy', 263, 4), E('SWIGGY LIMITED', 263, 3, 'old', { file: 2 }), 1, [E('Zepto', 99, 4, 'old', { file: 2 })]],

  ['two teas on one day, a habit', E('Tea', 20, 2), E('Tea', 20, 2), 0, TEA],
  ['milk every day', E('Milk', 30, 1), E('Milk', 30, 0), 0, MILK.slice(1)],
  ['auto and tea', E('Auto', 50, 2), E('Tea', 50, 2), 0],
  ['lunch and dinner', E('Lunch', 120, 2), E('Dinner', 120, 2), 0],
  ['petrol and the pharmacy', E('Petrol', 500, 2), E('MEDPLUS PHARMACY', 500, 2, 'pdf'), 0],
  ['twice in one statement', E('KUMAR S', 20, 2, 'pdf', { file: 1 }), E('KUMAR S', 20, 2, 'pdf', { file: 1 }), 0],
  ['two bank numbers', E('KUMAR S', 20, 2, 'pdf', { ref: REF }), E('KUMAR S', 20, 2, 'sms', { ref: '512345678902' }), 0],
  ['paid and refunded', E('Amazon', 899, 2), E('AMAZON', 899, 2, 'pdf', { type: 'income' }), 0],
  ['rent of two months', E('Rent', 8000, 31), E('Rent', 8000, 1), 0],
  ['every week', E('Groceries', 750, 9), E('GROCERIES', 750, 2, 'pdf'), 0],
  ['paid in cash + a UPI payment', E('Vegetables', 100, 2, 'hand', { source: 'cash:k1' }), E('KUMAR S', 100, 2, 'pdf'), 0],
  ['other amounts', E('KFC', 412, 2), E('KFC', 398, 2), 0],
  ['small amounts two days apart', E('Tea', 20, 2), E('KUMAR S', 20, 0, 'pdf'), 0],
  ['the same PDF source, next day', E('KUMAR S', 60, 5, 'pdf', { file: 1 }), E('KUMAR S', 60, 4, 'pdf', { file: 3 }), 0],
];

const CASES = {
  async pairs(b) {
    const { ev, close } = await open(b);
    for (const [what, x, y, want, more = []] of PAIRS) for (const list of [[x, y], [y, x]]) eq(what + (list[0] === y ? ' (other way round)' : ''), await ev(([list, more]) => {
      STATE.transactions = JSON.parse(JSON.stringify([...list, ...more])); STATE.dupeNames = {}; const ids = list.map(t => t.id), h = dupesFound().filter(p => ids.includes(p.a.id) && ids.includes(p.b.id)); return h.length ? h[0].lv : 0; }, [list, more]), want);
    // two teas typed, three in the PDF: two are known, one is new
    eq('every entry is used once', await ev(l => { STATE.transactions = l; _dpSavedIx = null; return dupeMatch([1, 2, 3].map(() => ({ _row: true, via: 'pdf', type: 'expense', amount: 20, date: l[0].date, description: 'Tea', category: 'Food' }))).length; }, [E('Tea', 20, 2), E('Tea', 20, 2)]), 2);
    // what you answered counts for the two names, whatever the day
    eq('"Same" is remembered for the names', await ev(l => { STATE.transactions = l; STATE.dupeNames = {}; const was = dupesFound().map(h => h.lv); dupeSay(l[0], l[1], true); return [was, dupesFound().map(h => h.lv)]; }, [E('Tea', 20, 2), E('KUMAR S', 20, 2, 'pdf')]), [[1], [2]]);
    eq('"Both are real" is remembered for the names', await ev(l => { STATE.transactions = l; STATE.dupeNames = {}; dupeSay(l[0], l[1], false); return dupesFound().length; }, [E('Tea', 20, 2), E('KUMAR S', 20, 2, 'pdf', { file: 1 }), E('Tea', 20, 3), E('KUMAR S', 20, 3, 'pdf', { file: 1 })]), 0);
    eq('"Both are real" for one name counts for these two only', await ev(l => { STATE.transactions = l; STATE.dupeNames = {}; dupeSay(l[0], l[1], false); return dupesFound().length; }, [E('KFC', 412, 2), E('KFC', 412, 2, 'pdf'), E('KFC', 377, 5), E('KFC', 377, 5, 'csv')]), 1);
    await close();
  },

  // typed: the add screen, quick add, voice. The bank's PDF was imported before.
  async typing(b) {
    const have = () => ({ transactions: [E('DEVYANI INTL', 412, 1, 'pdf', { ref: REF })] }), first = l => [l[0].description, l[0].amount, l[0].date, l[0].category];
    let { page, ev, close } = await open(b, have());
    eq('KFC 412 next to DEVYANI INTL 412: asks first', await ev(() => [type('KFC', 412), STATE.transactions.length]), [1, 1]);
    eq('the question shows both', await ev(() => [...document.querySelectorAll('#dp-sheet .dp-e b')].map(x => x.innerText)), ['DEVYANI INTL', 'KFC']);
    eq('Android back closes only the question', await ev(async () => { history.back(); await new Promise(r => setTimeout(r, 400)); return [ASK(), !!document.getElementById('txpad'), STATE.transactions.length]; }), [0, true, 1]);
    await ev(() => { padSave(); press(/Same: keep one/); });
    eq('"Same": one entry, with your name, the bank\'s day and amount', await ev(() => { const t = STATE.transactions[0]; return [STATE.transactions.length, t.description, t.amount, t.date, t.ref, /food/i.test(t.category), !!document.getElementById('txpad')]; }), [1, 'KFC', 412, day(1), REF, true, false]);
    eq('the account you chose is used once', await ev(() => STATE.bankAccounts[0].balance), 49588);
    eq('the next one is not asked about', await ev(() => [type('KFC', 377), L()]), [0, ['KFC 377', 'KFC 412']]);
    await close(); ({ page, ev, close } = await open(b, have()));
    await ev(() => { type('KFC', 412); press(/Both are real/); });
    eq('"Both are real": two entries, never asked again', await ev(() => [L(), dupesFound().length, !!document.querySelector('.dc-home'), !!document.getElementById('txpad')]), [['DEVYANI INTL 412', 'KFC 412'], 0, false, false]);
    eq('something else is saved at once', await ev(() => [type('Petrol', 500), type('', 90), L().length]), [0, 0, 4]);
    eq('a repeating bill is saved at once', await ev(() => [type('Petrol', 500, { repeat: 'monthly' }), STATE.transactions.length, STATE.recurring.length]), [0, 5, 1]);
    eq('quick add asks too', await ev(() => { navigate('transactions', true); const i = document.getElementById('qa-in'); i.value = 'petrol 500'; quickAddSave(); const n = ASK(); dupeClose(); padClose(); return [n, STATE.transactions.length]; }), [1, 5]);
    eq('voice asks too', await ev(() => { handleVoiceTranscript('Spent 377 on petrol'); const a = [ASK(), STATE.transactions.length]; handleVoiceTranscript('Spent 377 on petrol'); const b = [ASK(), STATE.transactions.length]; press(/Both are real/); return [a, b, STATE.transactions.length]; }), [[0, 6], [1, 6], 7]);
    await close(); ({ page, ev, close } = await open(b, have(), 'classic'));
    const form = (n, a) => ev(([n, a]) => { openAddTxModal('expense'); document.getElementById('tx-desc').value = n; document.getElementById('tx-amount').value = a; saveTx(); return [ASK(), STATE.transactions.length]; }, [n, a]);
    eq('classic form asks', await form('KFC', 412), [1, 1]);
    eq('classic: "Both are real"', await ev(() => { press(/Both are real/); return [L().length, dupesFound().length, document.getElementById('modal-overlay').style.display]; }), [2, 0, 'none']);
    eq('classic: "Same"', [await form('KFC', 412), await ev(() => { press(/Same: keep one/); return L().length; })], [[1, 2], 2]);
    await close();
  },

  // a statement of the bank, when you typed most of it yourself already
  async pdf(b) {
    const { ev, close } = await open(b, { transactions: [E('KFC', 412, 2, 'hand', { category: 'Food', source: 'bank:b1' }), E('EB bill', 1240, 3), E('Tea', 20, 2, 'hand', { category: 'Food' }), E('Rent', 8000, 5)] });
    let bal = 90000; const load = (rows, me = '4321') => ev(t => { openPdfImport(); _pdfResults = _parsePdfAsTable(t); _impMe = _tfStatement(t); renderPdfResults(); return ROWS('pf'); }, `ICICI Bank Statement\nAccount Number XXXXXXXX${me}\nDate Particulars Withdrawals Deposits Balance\n` + rows.map(([d, name, amt, ref]) => `${dmy(d)} UPI/${name}/${name.split(' ')[0].toLowerCase()}@ybl/Pay/${ref} ${amt.toFixed(2)} 0.00 ${(bal -= amt).toFixed(2)}`).join('\n'));
    const ROW = [[5, 'VELAVAN R', 8000, '512345678901'], [3, 'EB BILL TNPDCL', 1240, '512345678902'], [2, 'KUMAR S', 20, '512345678903'], [2, 'KUMAR S', 20, '512345678904'], [1, 'DEVYANI INTL', 412, '512345678905'], [1, 'BIGBASKET', 731, '512345678906']];
    eq('each row: ask, known, ask, new, ask, new', await load(ROW), ['ask', 'known', 'ask', '-', 'ask', '-']);
    eq('known rows are not in the total', await ev(() => document.getElementById('pdf-summary').innerText.replace(/\s+/g, ' ').replace(/^\S+ /, '')), 'Expense: ₹9,183 5 transactions 1 already in your list');
    eq('and need no category', await ev(() => document.getElementById('pdf-card-1').classList.contains('todo')), false);
    eq('Save asks about the three', await ev(() => { saveAllPdfTx(); return [ASK(), STATE.transactions.length, [...document.querySelectorAll('#dp-sheet .dp-e.on b')].map(x => x.innerText)]; }), [3, 4, ['Rent', 'Tea', 'KFC']]);
    await ev(() => { _dpAnswer(1, false); press(/^Save$/); });
    eq('saved: only what is new', await ev(() => [L(), SUM(), document.getElementById('modal-overlay').style.display]), [['BIGBASKET 731', 'EB bill 1240', 'KFC 412', 'KUMAR S 20', 'KUMAR S 20', 'Rent 8000', 'Tea 20'], 10443, 'none']);
    eq('your entries know the bank number now', await ev(() => ['Rent', 'EB bill', 'KFC', 'Tea'].map(n => STATE.transactions.find(t => t.description === n).ref || '')), ['512345678901', '512345678902', '512345678905', '']);
    eq('nothing left to review', await ev(() => dupesFound().length), 0);
    eq('the same file again: all known, nothing asked', [await load(ROW), await ev(() => { saveAllPdfTx(); return [ASK(), STATE.transactions.length]; })], [ROW.map(() => 'known'), [0, 7]]);
    eq('"Add anyway"', [await load([ROW[5]]), await ev(() => { document.querySelector('#pf-dup-0 button').click(); const r = ROWS('pf'); saveAllPdfTx(); return [r, ASK(), STATE.transactions.length]; })], [['known'], [['new'], 0, 8]]);
    // two real payments that look the same: the readers must not lose one
    const upi = id => ev(([d, a, b]) => _parseUpiStatementPdf(a.replace(/DAY/g, d) + b.replace(/DAY/g, d)).map(r => [r.amount, r.ref]), [new Date(day(1) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), ...['512345678921', '512345678922'].map(n => `DAY Paid to KUMAR S DEBIT ₹20\n01:22 pm ${id(n)}\nPaid by XXXXXXXX4321\n`)]);
    eq('PhonePe: the same payment twice in a day', await upi(n => `Transaction ID T${n}\nUTR No. ${n}`), [[20, '512345678921'], [20, '512345678922']]);
    eq('Google Pay: the same payment twice in a day', await upi(n => `UPI Transaction ID: ${n}`), [[20, '512345678921'], [20, '512345678922']]);
    eq('a statement without balances', await ev(d => _parsePdfAsTable(`Date Particulars Amount\n${d} UPI/KUMAR S/Pay/512345678921 20.00 Dr\n${d} UPI/KUMAR S/Pay/512345678922 20.00 Dr\n${d} UPI/KUMAR S/Pay/512345678922 20.00 Dr`).length, dmy(1)), 2);
    // the names are learned: VELAVAN R is your rent
    await ev(t => STATE.transactions.unshift(t), E('Rent', 8200, 1)); eq('next month it knows the name', await load([[1, 'VELAVAN R', 8200, '512345678911']]), ['known']);
    eq('you change the row: it looks again', await ev(() => { const a = document.getElementById('pf-amount-0'); a.value = 8100; a.dispatchEvent(new Event('input')); return ROWS('pf'); }), ['-']);
    eq('own transfers are not asked about', await load([[1, 'SBI Acct XX8765', 8200, '512345678912']]), ['-']);
    // another bank: the default account of what you typed proves nothing
    await ev(t => { closeModal(); STATE.transactions.unshift(t); }, E('Dress', 1299, 2, 'hand', { source: 'bank:b1' })); eq('paid from SBI, typed with ICICI', await load([[2, 'TRENDS', 1299, '512345678913']], '8765'), ['ask']);
    await close();
  },
  async sms(b) {
    const { ev, close } = await open(b), S = (name, amt, back, ref) => `ICICI Bank Acct XX4321 debited for Rs ${amt} on ${dmy(back)}; ${name} credited. UPI:${ref}. Call 18002662 for dispute.`;
    const load = L => ev(L => { openSmsParser(); _smsResults = L.map(s => parseBankSms(s)); renderSmsResults(); const r = ROWS('sr'); saveAllParsedSms(); return [r, ASK(), STATE.transactions.length]; }, L);
    eq('two real payments of ₹20 to one person on one day', await load([S('KUMAR S', '20.00', 1, '512345678901'), S('KUMAR S', '20.00', 1, '512345678902')]), [['-', '-'], 0, 2]);
    eq('the same SMS again', await load([S('KUMAR S', '20.00', 1, '512345678901'), S('KUMAR S', '20.00', 1, '512345678902')]), [['known', 'known'], 0, 2]);
    eq('the bank and the UPI app about one payment, in one paste', await load([S('ZUDIO', '899.00', 1, '512345678903'), `Rs 899.00 sent to ZUDIO STORE on ${dmy(1)}. UPI Ref No 512345678903`]), [['-', 'known'], 0, 3]);
    await close();
  },
  async others(b) {   // CSV, Excel, bulk entry, screenshot, repeating bills
    const { page, ev, close } = await open(b, { transactions: [E('KFC', 412, 2, 'hand', { category: 'Food' }), E('Rent', 8000, 5)] });
    const csv = t => ev(t => { openCsvImport(); _csvResults = parseCsvText(t); _impMe = ''; renderCsvResults(); return ROWS('cv'); }, 'Date,Narration,Debit,Credit\n' + t);
    eq('CSV', await csv(`${dmy(2)},UPI/DR/512345678901/KFC PERAMBUR/Pay,412,\n${dmy(4)},UPI/DR/512345678902/VELAVAN R/Pay,8000,\n${dmy(1)},UPI/DR/512345678903/ZEPTO/Pay,210,`), ['known', 'ask', '-']);
    eq('CSV: answered in the row, nothing more to ask', await ev(() => { document.querySelector('#cv-dup-1 button').click(); const r = ROWS('cv'); saveAllCsvTx(); return [r, ASK(), L()]; }), [['known', 'known', '-'], 0, ['KFC 412', 'Rent 8000', 'ZEPTO 210']]);
    await ev(() => openBulkEntry()); await page.fill('#bulk-date', day(1)); await page.fill('#br-desc-0', 'Groceries'); await page.fill('#br-amount-0', '210'); await page.fill('#br-desc-1', 'Tea'); await page.fill('#br-amount-1', '20');
    eq('bulk entry', await ev(() => { const r = ROWS('br'); saveBulkEntries(); const n = ASK(); press(/^Save$/); return [r.slice(0, 2), n, L()]; }), [['ask', '-'], 1, ['Groceries 210', 'KFC 412', 'Rent 8000', 'Tea 20']]);   // your word instead of the bank's
    const shot = rows => ev(rows => { openShotImport(); document.getElementById('si-answer').value = JSON.stringify(rows); shotImportRead(); return _si.rows.map(r => (r.on ? 1 : 0) + (r.dup ? (r.dup.same == null ? 'ask' : r.dup.same ? 'known' : 'new') : '-')); }, rows);
    eq('screenshot', await shot([{ date: day(2), name: 'KFC', amount: 412, type: 'expense' }, { date: day(4), name: 'S RAMESH', amount: 8000, type: 'expense' }, { date: day(0), name: 'Swiggy', amount: 263, type: 'expense' }]), ['0known', '1ask', '1-']);
    eq('screenshot: Save asks, then adds what is new', await ev(() => { shotImportSave(); const n = ASK(); press(/^Save$/); return [n, L()]; }), [1, ['Groceries 210', 'KFC 412', 'Rent 8000', 'Swiggy 263', 'Tea 20']]);
    eq('screenshot: tick a known one = add anyway', [await shot([{ date: day(0), name: 'Swiggy', amount: 263, type: 'expense' }]), await ev(() => { document.querySelector('.si-r input').click(); shotImportSave(); return [ASK(), STATE.transactions.length, dupesFound().length]; })], [['0known'], [0, 6, 0]]);
    await close();
  },
  // copies that are in the list already
  async review(b) {
    const T0 = [E('KFC', 412, 2, 'hand', { category: 'Food', source: 'bank:b1' }), E('EB bill', 1240, 3, 'hand', { category: 'Bills', source: 'bank:b1' }), E('EB bill', 1240, 3, 'hand', { category: 'Bills', source: 'bank:b1' }), E('Tea', 20, 1), E('Tea', 25, 4),
      E('DEVYANI INTL', 412, 1, 'pdf', { file: 9, ref: REF }), E('KUMAR S', 20, 1, 'pdf', { file: 9 }), E('KUMAR S', 25, 4, 'pdf', { file: 9 }), E('MEDPLUS PHARMACY', 500, 2, 'pdf', { file: 9 }), E('Petrol', 500, 2)].reverse();
    const { page, ev, close } = await open(b, { transactions: T0, settings: { theme: 'light', defaultAccount: 'bank:b1', carryForward: false } });
    await ev(() => { STATE.transactions.filter(t => t.source).forEach(_applyTxToAccount); saveState(); navigate('transactions', true); }); await page.waitForTimeout(300);
    const all = () => ev(() => JSON.stringify([STATE.transactions.map(({ _u, ...t }) => t).sort((a, b) => a.id.localeCompare(b.id)), STATE.bankAccounts[0].balance])), before = await all(); eq('before', await ev(() => [SUM(), STATE.bankAccounts[0].balance]), [4394, 47108]);
    eq('Home tells you', await ev(() => (document.querySelector('.dc-home b') || {}).textContent), '4 entries may be saved twice');
    await page.click('.dc-home'); const cards = () => ev(() => [...document.querySelectorAll('.dp-c')].map(c => [...c.querySelectorAll('.dp-e b')].map(x => x.innerText).sort().join(' / ')).sort());
    eq('three questions: the same two names count once', await cards(), ['DEVYANI INTL / KFC', 'EB bill / EB bill', 'KUMAR S / Tea']);
    eq('nothing is chosen for you when it is not sure', await ev(() => [document.querySelector('.dp-go').disabled, _dpS.list.map(x => x.same)]), [true, [null, null, null]]);
    const at = n => ev(n => _dpS.list.findIndex(x => x.items.some(h => h.a.description === n || h.b.description === n)), n);
    await ev(i => _dpAnswer(i, false), await at('Tea')); eq('"Both are real": the card goes', await cards(), ['DEVYANI INTL / KFC', 'EB bill / EB bill']);
    await page.click(`#dp-c-${await at('EB bill')} .dp-ans button`); await page.click(`#dp-c-${await at('KFC')} .dp-e:has-text("DEVYANI")`);
    eq('the button says how many', await ev(() => [document.querySelector('.dp-go').innerText, document.querySelector('.dp-ft span').innerText]), ['Remove 2 copies', '₹1,652 less expense']);
    await page.click('.dp-go'); await page.waitForTimeout(200);
    eq('the one you tapped stays and takes category and account of the other', await ev(() => { const t = STATE.transactions.find(t => t.amount === 412); return [t.description, t.category, t.source, t.ref, t.date]; }), ['DEVYANI INTL', 'Food', 'bank:b1', REF, day(1)]);
    eq('spending and balance are right', await ev(() => [SUM(), STATE.bankAccounts[0].balance, STATE.transactions.length]), [2742, 48348, 8]);
    eq('Home is quiet', await ev(() => !!document.querySelector('.dc-home')), false);
    await page.click('#undo-snack button'); eq('Undo: all as before', await all(), before);
    await page.reload(); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user); eq('after a restart it still knows that Tea and KUMAR S are two', await ev(() => dupesFound().map(h => h.a.amount).sort()), [1240, 412]);
    eq('Check my data lists it', await ev(() => dataCheckItems().filter(i => /^dup/.test(i.key)).map(i => [i.t, i.fix[0][1]])), [['2 entries may be saved twice', 'openDupes()']]);
    eq('"Looks right" hides it', await ev(() => { navigate('data-check'); dcIgnore(dataCheckItems().find(i => /^dup/.test(i.key)).key); return dataCheckItems().filter(i => /^dup/.test(i.key)).length; }), 0);
    // the list was replaced by a sync while the question was open
    eq('a sync in between does no harm', await ev(() => { openDupes(); STATE.transactions = JSON.parse(JSON.stringify(STATE.transactions)); const n = STATE.transactions.length; _dpAll(true); _dpDone(); return n - STATE.transactions.length; }), 2);
    // three or more exact copies keep their own fix
    eq('five exact copies: one tap deletes four', await ev(l => { STATE.transactions = l; STATE.dupeNames = {}; return [dupesFound().length, dataCheckItems().filter(i => /^dup/.test(i.key)).map(i => i.fix[0][0])]; }, [1, 2, 3, 4, 5].map(() => E('Wifi', 599, 3))), [0, ['Delete 4 copies']]);
    await close();
  },
};

(async () => {
  const browser = await chromium.launch(), only = (process.env.CASE || '').split(',').filter(Boolean);
  await Promise.all(Object.entries(CASES).filter(([k]) => !only.length || only.includes(k)).map(async ([k, f]) => { try { await f(browser); } catch (e) { fails.push(`${k}: ${e.message.split('\n').slice(0, 2).join(' ')}`); } }));
  await browser.close();
  console.log(fails.length ? `✗ ${fails.length} problems in ${n} checks\n  - ${fails.join('\n  - ')}` : `OK: ${n} duplicate checks passed`);
  process.exit(fails.length ? 1 : 0);
})();

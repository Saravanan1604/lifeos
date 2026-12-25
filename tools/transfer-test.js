// ============================================================
//  tools/transfer-test.js — your own money moving is never an expense.
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/transfer-test.js   (needs Node + Playwright)
//  Why it exists (build 754): ICICI → SBI and the credit card bill were
//  counted as spending, on the add screen, in every import and in repeating
//  bills. The same money was also counted as income in the other bank.
//  All names and numbers here are made up.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = []; let n = 0;
const eq = (name, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${name}\n      got  ${String(g).slice(0, 260)}\n      want ${String(w).slice(0, 260)}`); };
const day = back => new Date(Date.now() + 5.5 * 3600e3 - back * 864e5).toISOString().slice(0, 10);

const ME = () => ({ user: { name: 'Arun Prakash', email: 't', id: 't', offline: true }, settings: { theme: 'light', defaultAccount: 'bank:b1' }, transactions: [], bankTransfers: [],
  bankAccounts: [{ id: 'b1', bankName: 'ICICI', lastFour: '4321', balance: 50000 }, { id: 'b2', bankName: 'SBI', lastFour: '8765', balance: 20000 }],
  creditCards: [{ id: 'c1', bankName: 'ICICI', lastFour: '1009', outstanding: 12000, limit: 100000 }], cashAccounts: [{ id: 'k1', name: 'Cash', balance: 1500 }] });
const tx = (id, description, amount, o = {}) => ({ id, type: 'expense', amount, date: day(2), category: 'Other', description, icon: '💳', createdAt: '2026-12-01T10:00:00Z', ...o });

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
    const sum = t => STATE.transactions.filter(x => x.type === t).reduce((s, x) => s + +x.amount, 0);
    // what the app counts: spent, earned, own transfers · what the accounts hold: ICICI, SBI, card due, cash
    window.T = () => [sum('expense'), sum('income'), (STATE.bankTransfers || []).length];
    window.B = () => [...STATE.bankAccounts.map(a => a.balance), STATE.creditCards[0].outstanding, STATE.cashAccounts[0].balance];
    window.typeNote = (note, kind, amount) => { openTxPad(kind); const b = document.querySelector('#pad-note, .px-notes textarea, .pad-notes'); b.value = note; b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('blur')); _pad.expr = String(amount || 100); padSave(); try { closeModal(); padClose(); } catch (_) {} };
    window.press = re => { const b = [...document.querySelectorAll('#modal-overlay button, .modal-overlay button')].find(x => re.test(x.innerText) && x.offsetParent); if (!b) throw new Error('no button ' + re); b.click(); };
  });
  await page.waitForTimeout(600);
  return { page, ev: (f, a) => page.evaluate(f, a), close: () => ctx.close() };
}

// typed on the add screen → is it your own money?
const OWN = ['ICICI to SBI', 'icici to sbi transfer', 'SBI to ICICI', 'transfer to SBI', 'Sent to my SBI account', 'SBI ac 8765', 'Moved money to SBI', 'self transfer', 'Own account transfer', 'credit card bill', 'Credit card bill paid', 'ICICI credit card payment',
  'ICICI card bill', 'Paid ICICI credit card bill', 'CC bill', 'Amazon Pay card bill', 'icici la irundhu sbi ku', 'SBI ku panam anupinen', 'ATM withdrawal', 'cash withdrawal ICICI'];
const REAL = ['KFC', 'Kumar', 'Sent to Amma', 'Transfer to Kumar SBI', 'SBI Life insurance', 'ICICI Prudential premium', 'SBI car loan EMI', 'Personal loan EMI ICICI', 'KFC credit card', 'Petrol by ICICI card', 'Credit card annual fee', 'EB bill', 'Phone bill', 'Bill', 'Self drive car',
  'Cash to Appa', 'SBI mutual fund SIP', 'Friend card bill Kumar', 'Dinner bill paid', 'Arun Ice Creams', 'Prakash Stores', 'Own house paint', 'Bank locker rent', 'ICICI ATM charges', 'Greeting card', 'PAN card fees', 'SIM card', 'Exam fee SBI collect'];

const CASES = {
  async typing(b) {
    const { ev, close } = await open(b);
    for (const w of OWN) eq(`"${w}" is not spending`, await ev(w => { const a = T(); typeNote(w, 'expense'); const z = T(); return [z[0] - a[0], z[1] - a[1], z[2] - a[2]]; }, w), [0, 0, 1]);
    for (const w of ['from SBI', 'Received from my SBI account', 'transfer from SBI', 'SBI to ICICI']) eq(`"${w}" is not income`, await ev(w => { const a = T(); typeNote(w, 'income'); const z = T(); return [z[0] - a[0], z[1] - a[1], z[2] - a[2]]; }, w), [0, 0, 1]);
    for (const w of REAL) eq(`"${w}" is spending`, await ev(w => { STATE.transactions = []; const a = T(); typeNote(w, 'expense'); const z = T(); return [z[0] - a[0], z[2] - a[2]]; }, w), [100, 0]);
    for (const w of ['Salary', 'From Kumar', 'Amazon refund', 'SBI FD interest', 'Interest SBI']) eq(`"${w}" is income`, await ev(w => { STATE.transactions = []; const a = T(); typeNote(w, 'income'); const z = T(); return [z[1] - a[1], z[2] - a[2]]; }, w), [100, 0]);
    await close();
  },
  async screen(b) {   // the add screen with real taps and keys
    const { page, ev, close } = await open(b);
    const shown = () => ev(() => [(document.querySelector('.px-seg .on') || {}).innerText, [...document.querySelectorAll('.px-end .px-v > *')].map(x => x.firstChild.textContent).join(' > ')]);
    await ev(() => openTxPad('expense')); await page.click('#pad-note');
    await page.keyboard.type('icici to sbi', { delay: 20 }); eq('the Transfer tab opens while you type, both accounts are in', await shown(), ['Transfer', 'ICICI > SBI']);
    eq('the cursor stays in the note', await ev(() => [document.activeElement.id, document.activeElement.value]), ['pad-note', 'icici to sbi']);
    for (let i = 0; i < 12; i++) await page.keyboard.press('Backspace'); await page.keyboard.type('kfc'); eq('other words bring Expense back', [(await shown())[0], await ev(() => _pad.category)], ['Expense', 'Food']);
    await page.click('.px-seg button:has-text("Transfer")'); eq('a tab you tapped stays', await ev(() => { padNote('petrol'); return _pad.type; }), 'transfer');
    await page.click('.px-swap'); eq('swap', await shown(), ['Transfer', 'SBI > ICICI']); await page.click('.px-swap');
    await page.fill('.px-amt input', '5000'); await page.click('.px-save'); eq('saved: balances move, nothing is spent', [await ev(() => B()), await ev(() => T())], [[45000, 25000, 12000, 1500], [0, 0, 1]]);
    // edit, delete, undo
    await ev(() => openTransferModal({ id: STATE.bankTransfers[0].id })); eq('edit shows it', await shown(), ['Transfer', 'ICICI > SBI']);
    await page.fill('.px-amt input', '3000'); await page.click('.px-save'); eq('edited', [await ev(() => B()), await ev(() => T())], [[47000, 23000, 12000, 1500], [0, 0, 1]]);
    await ev(() => openTransferModal({ id: STATE.bankTransfers[0].id })); await page.click('.px-del'); eq('deleted', [await ev(() => B()), await ev(() => T())], [[50000, 20000, 12000, 1500], [0, 0, 0]]);
    await page.click('#undo-snack button'); eq('undo brings it back', [await ev(() => B()), await ev(() => T())], [[47000, 23000, 12000, 1500], [0, 0, 1]]);
    // the card bill: the full due in one tap
    await ev(() => openCardPay('c1')); eq('Pay on a card fills your bank, the card and what is due', [await shown(), await ev(() => _pad.expr)], [['Transfer', 'ICICI > ICICI card'], '12000']);
    await page.click('.px-save'); eq('the bill is paid, nothing is spent', [await ev(() => B()), await ev(() => T())], [[35000, 23000, 0, 1500], [0, 0, 2]]);
    // more than the balance: the app never says no, your bank already did it
    await ev(() => openTransferModal({ from: 'bank:b2', to: 'bank:b1', amount: 30000 })); await page.click('.px-save'); eq('a low balance does not stop it', await ev(() => T()), [0, 0, 3]);
    await close();
  },
  async change(b) {   // expense ↔ transfer
    const { page, ev, close } = await open(b);
    await ev(() => { openTxPad('expense'); _pad.source = 'bank:b1'; _pad.expr = '4000'; padNote('Kumar'); padSave(); }); eq('an expense from ICICI', [await ev(() => B()), await ev(() => T())], [[46000, 20000, 12000, 1500], [4000, 0, 0]]);
    await ev(() => openTxPad(null, STATE.transactions[0].id)); await page.click('.px-seg button:has-text("Transfer")'); await page.click('.px-save');
    eq('made a transfer later: it leaves the spending, SBI gets the money', [await ev(() => B()), await ev(() => T())], [[46000, 24000, 12000, 1500], [0, 0, 1]]);
    await ev(() => openTransferModal({ id: STATE.bankTransfers[0].id })); await page.click('.px-seg button:has-text("Expense")'); await page.click('.px-save');
    eq('and back to an expense', [await ev(() => B()), await ev(() => T())], [[46000, 20000, 12000, 1500], [4000, 0, 0]]);
    await close();
  },
  async ask(b) {   // not sure → one question, remembered
    const { page, ev, close } = await open(b);
    await ev(() => { openTxPad('expense'); _pad.expr = '900'; }); await page.fill('#pad-note', 'Arun Prakash'); eq('your own name: it asks', await ev(() => [_pad.type, !!document.querySelector('#pad-own .px-ask')]), ['expense', true]);
    await page.click('#pad-own button:has-text("Yes")'); await page.click('.px-save'); eq('Yes', await ev(() => T()), [0, 0, 1]);
    await ev(() => typeNote('Arun Prakash', 'expense', 800)); eq('next time it knows', await ev(() => T()), [0, 0, 2]);
    await ev(() => { STATE.ownNames = {}; openTxPad('expense'); }); await page.fill('#pad-note', 'Arun Prakash'); await page.click('#pad-own button:has-text("No")'); await page.fill('.px-amt input', '700'); await page.click('.px-save'); eq('No = a normal expense', await ev(() => T()), [700, 0, 2]);
    await ev(() => openTxPad('expense')); await page.fill('#pad-note', 'Arun Prakash'); eq('and it does not ask again', await ev(() => [_pad.type, !!document.querySelector('#pad-own .px-ask')]), ['expense', false]);
    await close();
  },
  async statements(b) {   // both banks' PDFs and the PhonePe list: the same money comes three times
    const { ev, close } = await open(b);
    const load = (how, text) => ev(([how, text]) => { openPdfImport(); _pdfResults = window[how](text); if (typeof _impMe !== 'undefined') _impMe = how === '_parsePdfAsTable' ? _tfStatement(text) : ''; renderPdfResults(); const s = document.getElementById('pdf-summary').innerText.replace(/\s+/g, ' '); saveAllPdfTx(); return s; }, [how, text]);
    const s1 = await load('_parsePdfAsTable', `ICICI Bank Statement\nAccount Number XXXXXXXX4321\nDate Particulars Withdrawals Deposits Balance
05/12/2026 UPI/KFC/kfc@ybl/Pay/HDFC BANK/512345678901 412.50 0.00 49,587.50
06/12/2026 UPI/ARUN PRAKASH/arun@oksbi/Pay/STATE BANK OF INDIA/512345678902 5,000.00 0.00 44,587.50
07/12/2026 BIL/INFT/000112/ICICI Bank Credit Card XX1009/ 12,000.00 0.00 32,587.50
08/12/2026 UPI/KUMAR/kumar@oksbi/Pay/STATE BANK OF INDIA/512345678903 300.00 0.00 32,287.50
09/12/2026 NEFT-SBIN0001234-ARUN PRAKASH-SBI 0.00 2,000.00 34,287.50
10/12/2026 NEFT-CITI-ACME SALARY DEC 0.00 40,000.00 74,287.50`);
    eq('ICICI: only KFC and Kumar are spending, only the salary is income', await ev(() => T()), [712.5, 40000, 3]);
    eq('the line under the list says so', [/Expense: ₹712\.5/.test(s1), /Income: ₹40,000/.test(s1), /Own money: ₹19,000/.test(s1)], [true, true, true]);
    await load('_parsePdfAsTable', `STATE BANK OF INDIA\nAccount Number : 00000012348765\nTxn Date Description Debit Credit Balance
06/12/2026 BY TRANSFER-UPI/CR/512345678902/ARUN PRA/ICIC/arun@ic/Pay 0.00 5,000.00 25,000.00
09/12/2026 TO TRANSFER-NEFT-ICIC0000001-ARUN PRAKASH 2,000.00 0.00 23,000.00
11/12/2026 TO TRANSFER-UPI/DR/512345678904/MAX FASH/HDFC/max@ybl/Pay 799.00 0.00 22,201.00`);
    eq('SBI: the same two transfers are known, Max is spending', await ev(() => T()), [1511.5, 40000, 3]);
    await load('_parseUpiStatementPdf', `Dec 06, 2026 Paid to Arun Prakash DEBIT ₹5,000\n01:22 pm Transaction ID T1\nUTR No. 512345678902\nPaid by XXXXXXXX4321\nDec 12, 2026 Transfer to State Bank of India - 8765 DEBIT ₹1,500\n02:10 pm Transaction ID T2\nUTR No. 512345678909\nPaid by XXXXXXXX4321\nDec 12, 2026 Paid to Trends DEBIT ₹899\n09:05 am Transaction ID T3\nUTR No. 512345678910\nPaid by XXXXXXXX4321`);
    eq('PhonePe: one new transfer, Trends is spending', await ev(() => T()), [2410.5, 40000, 4]);
    eq('from and to are known', await ev(() => STATE.bankTransfers.map(t => [t.date.slice(8), t.from, t.to, t.amount]).sort()), [['06', 'bank:b1', 'bank:b2', 5000], ['07', 'bank:b1', 'card:c1', 12000], ['09', 'bank:b2', 'bank:b1', 2000], ['12', 'bank:b1', 'bank:b2', 1500]]);
    eq('an import only tells what happened, balances stay', await ev(() => B()), [50000, 20000, 12000, 1500]);
    await close();
  },
  async review(b) {   // the list you check before saving
    const { page, ev, close } = await open(b);
    await ev(() => { openCsvImport(); _csvResults = parseCsvText('Date,Narration,Debit,Credit\n05/12/2026,UPI/DR/512345678901/ARUN PRAKASH/Pay,900,\n06/12/2026,UPI/CR/512345678902/ARUN PRAKASH/Pay,,400\n07/12/2026,KFC,350,\n08/12/2026,IMPS transfer to a/c XX8765,1000,\n09/12/2026,Credit card bill,2000,'); _impMe = ''; renderCsvResults(); });
    const types = () => ev(() => [0, 1, 2, 3, 4].map(i => document.getElementById('cv-type-' + i).value[0]).join(''));
    eq('sure ones are set, your name alone is asked', await types(), 'eiett');
    await ev(() => { const b = document.querySelector('#cv-own-0 button'); if (b) b.click(); }); eq('one Yes is enough for the same name', await types(), 'ttett');
    await ev(() => { const s = document.getElementById('cv-type-3'); s.value = 'expense'; s.dispatchEvent(new Event('change')); }); eq('and you can say no', await types(), 'tteet');
    await ev(() => saveAllCsvTx()); eq('saved', await ev(() => T()), [1350, 0, 3]);
    eq('next time', await ev(() => { openCsvImport(); _csvResults = parseCsvText('Date,Narration,Debit,Credit\n15/12/2026,UPI/DR/512345678911/ARUN PRAKASH/Pay,950,\n16/12/2026,IMPS transfer to a/c XX8765,1100,\n17/12/2026,KFC,150,'); renderCsvResults(); saveAllCsvTx(); return T(); }), [2600, 0, 4]);
    // bulk entry
    await ev(() => { closeModal(); openBulkEntry(); }); await page.fill('#br-desc-0', 'credit card bill'); await page.fill('#br-amount-0', '600'); await page.fill('#br-desc-1', 'Tea'); await page.fill('#br-amount-1', '20'); await ev(() => saveBulkEntries()); eq('bulk entry', await ev(() => T()), [2620, 0, 5]);
    // Excel
    eq('Excel', await ev(() => { openCsvImport(); _csvResults = parseSheetRows([['Date', 'Purpose', 'Expense', 'Income'], ['18/12/2026', 'SBI to ICICI', '700', ''], ['18/12/2026', 'Zudio', '300', '']]); renderCsvResults(); saveAllCsvTx(); return T(); }), [2920, 0, 6]);
    // screenshot (Gemini reads it)
    eq('screenshot: a transfer, a question, a shop', await ev(() => { openShotImport(); const a = document.getElementById('si-answer') || Object.assign(document.body.appendChild(document.createElement('textarea')), { id: 'si-answer' }); a.value = JSON.stringify([{ date: '2026-12-19', name: 'Transfer to SBI', amount: 800, type: 'expense' }, { date: '2026-12-19', name: 'My other a/c', amount: 90, type: 'expense' }, { date: '2026-12-19', name: 'Zepto', amount: 210, type: 'expense' }]); shotImportRead(); return _si.rows.map(r => [!!r.own, r.category]); }), [[true, 'Other'], [true, 'Other'], [false, 'Groceries']]);
    await ev(() => { _siEnd(1, 'no'); shotImportSave(); }); eq('screenshot saved', await ev(() => T()), [3220, 0, 7]);
    await close();
  },
  async sms(b) {   // the words of the banks
    const { ev, close } = await open(b);
    const S = [
      ['ICICI Bank Acct XX4321 debited for Rs 250.00 on 24-Dec-26; KFC credited. UPI:535812345678. Call 18002662 for dispute. SMS BLOCK 4321 to 9215676766.', ['expense', 250, '2026-12-24', 'KFC', '']],
      ['ICICI Bank Acct XX4321 debited for Rs 5000.00 on 24-Dec-26; SBI Acct XX8765 credited. UPI:535812345678. Call 18002662 for dispute.', ['expense', 5000, '2026-12-24', 'SBI Acct XX8765', 'own']],
      ['Dear Customer, Acct XX4321 is credited with Rs 500.00 on 24-Dec-26 from KAVITHA R. UPI:535812345678-ICICI Bank.', ['income', 500, '2026-12-24', 'KAVITHA R', '']],
      ['INR 640.00 spent using ICICI Bank Card XX1009 on 24-Dec-26 on BIGBASKET. Avl Limit: INR 88,000.00. If not you, call 1800 2662/SMS BLOCK 1009 to 9215676766', ['expense', 640, '2026-12-24', 'BIGBASKET', '']],
      ['Payment of Rs 12,000.00 has been received on your ICICI Bank Credit Card XX1009 through Bharat Bill Payment System on 22-DEC-26.', ['income', 12000, '2026-12-22', 'Credit received', 'card']],
      ['Dear UPI user A/C X8765 debited by 250.0 on date 24Dec26 trf to MAX FASHION Refno 535812345678. If not u? call 1800111109. -SBI', ['expense', 250, '2026-12-24', 'MAX FASHION', '']],
      ['Dear SBI User, your A/c X8765-credited by Rs.5000 on 24Dec26 transfer from ARUN PRAKASH Ref No 535812345678 -SBI', ['income', 5000, '2026-12-24', 'ARUN PRAKASH', 'own?']],
      ['Rs.640.00 spent on your SBI Credit Card ending 7788 at SWIGGY on 24/12/26. Trxn. not done by you? Report at https://sbicard.com/Dispute', ['expense', 640, '2026-12-24', 'SWIGGY', '']],
      ['Sent Rs.250.00 From HDFC Bank A/C *1234 To KFC On 24/12/26 Ref 535812345678 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808', ['expense', 250, '2026-12-24', 'KFC', '']],
      ['Rs 250.00 debited from a/c **1234 on 24-12-26 to VPA trends@ybl (UPI Ref No 535812345678). Not you? Call on 18002586161 to report', ['expense', 250, '2026-12-24', 'trends', '']],
      ['INR 250.00 debited A/c no. XX1234 24-12-26, 13:10:00 UPI/P2M/535812345678/ZUDIO Not you? SMS BLOCKUPI Cust ID to 919951860002 Axis Bank', ['expense', 250, '2026-12-24', 'ZUDIO', '']],
      ['Your A/c XX4321 is debited for Rs 2,000.00 on 24-Dec-26 towards ATM withdrawal. Avl Bal Rs 42,000.00', ['expense', 2000, '2026-12-24', 'ATM withdrawal', 'cash']],
    ];
    for (const [s, want] of S) eq(s.slice(0, 70), await ev(s => { const r = parseBankSms(s); if (!r) return null; const m = typeof ownMove === 'function' && ownMove(s, r.type, { sms: true, name: r.description }); return [r.type, r.amount, r.date, r.description, m ? m.kind + (m.sure ? '' : '?') : '']; }, s), want);
    eq('the list you check: clear names, the right type', await ev(L => { openSmsParser(); _smsResults = L.map(s => parseBankSms(s)); renderSmsResults(); return L.map((_, i) => ['desc', 'type', 'cat'].map(f => document.getElementById(`sr-${f}-${i}`).value)); }, [S[0][0], S[1][0], S[4][0]]), [['KFC', 'expense', 'Food'], ['ICICI → SBI', 'transfer', 'bank:b2'], ['ICICI card bill', 'transfer', '']]);
    eq('and saved', await ev(() => { saveAllParsedSms(); return T(); }), [250, 0, 2]);
    await close();
  },
  async quick(b) {   // quick add, voice, assistant
    const { page, ev, close } = await open(b);
    await ev(() => navigate('transactions')); await page.waitForTimeout(400);
    const quick = async w => { await page.fill('#qa-in', w); await page.keyboard.press('Enter'); await page.waitForTimeout(80); return ev(() => { try { padClose(); closeModal(); } catch (_) {} return T(); }); };
    eq('quick add: sbi to icici 5000', await quick('sbi to icici 5000'), [0, 0, 1]); eq('quick add: credit card bill 12000', await quick('credit card bill 12000'), [0, 0, 2]);
    eq('quick add: kfc credit card 500 is spending', await quick('kfc credit card 500'), [500, 0, 2]); eq('quick add: petrol 300', await quick('petrol 300'), [800, 0, 2]);
    eq('voice', await ev(() => ['transfer 5000 from ICICI to SBI', 'paid credit card bill 12000 rupees', 'add 100 rupees for kfc', 'sent 500 to Kumar'].map(t => { const r = parseTransactionCommand(t); return r && r.type; })), ['transfer', 'transfer', 'expense', 'expense']);
    await ev(() => handleVoiceTranscript('transfer 2000 from icici to sbi')); eq('voice saves it', await ev(() => T()), [800, 0, 3]);
    eq('assistant', await ev(() => ['i paid my credit card bill 12000', 'i spent 250 on petrol', 'moved 5000 from icici to sbi'].map(q => /openTransferModal/.test((moneyAnswer(q).action || {}).js))), [true, false, true]);
    await close();
  },
  async repeating(b) {
    const { ev, close } = await open(b, { settings: { theme: 'light', defaultAccount: 'bank:b1', carryForward: false }, recurring: [{ id: 'r1', type: 'expense', amount: 7000, category: 'Bills', description: 'ICICI credit card bill', frequency: 'monthly', day: +day(1).slice(8), nextDate: day(1), source: 'bank:b1', enabled: true },
      { id: 'r2', type: 'expense', amount: 900, category: 'Bills', description: 'Wifi bill', frequency: 'monthly', day: +day(1).slice(8), nextDate: day(1), source: 'bank:b1', enabled: true }] });
    eq('the card bill is posted as a transfer, the wifi bill as an expense', [await ev(() => T()), await ev(() => B())], [[900, 0, 1], [42100, 20000, 5000, 1500]]);
    eq('Pay now too', await ev(() => { billPayNow('r1'); billPayNow('r2'); return T(); }), [1800, 0, 2]);
    await close();
  },
  async old(b) {   // entries from before this build
    const T0 = [tx('a1', 'ICICI to SBI', 5000, { date: day(3), source: 'bank:b1' }), tx('a2', 'from ICICI', 5000, { type: 'income', date: day(3), category: 'Other Income' }), tx('a3', 'Credit card bill', 12000, { source: 'bank:b1' }), tx('a4', 'KFC', 300), tx('a5', 'ARUN PRAKASH', 900), tx('a6', 'BigBasket', 640, { source: 'card:c1' }), tx('a7', 'Salary', 5000, { type: 'income', date: day(3), category: 'Salary' })];
    const { page, ev, close } = await open(b, { transactions: T0, settings: { theme: 'light', defaultAccount: 'bank:b1', carryForward: false } });
    await ev(() => STATE.transactions.filter(t => t.source).forEach(_applyTxToAccount));
    eq('before', [await ev(() => T()), await ev(() => B())], [[18840, 10000, 0], [33000, 20000, 12640, 1500]]);
    await ev(() => navigate('transactions')); await page.waitForTimeout(400);
    eq('Home tells you', await ev(() => (document.querySelector('.dc-home b') || {}).textContent), '₹17,000 is not real spending');
    await page.click('.dc-home'); eq('found: two sure, one question', await ev(() => _own.map(g => [g.name, g.on, g.items.length, g.items[0].length])), [['Credit card bill', true, 1, 1], ['ICICI to SBI', true, 1, 2], ['ARUN PRAKASH', false, 1, 1]]);
    await page.click('#own-go'); eq('moved: the salary of the same amount stays, the card is paid, SBI has the money', [await ev(() => T()), await ev(() => B())], [[1840, 5000, 2], [33000, 25000, 640, 1500]]);
    await page.click('#undo-snack button'); eq('Undo: all as before', [await ev(() => T()), await ev(() => B())], [[18840, 10000, 0], [33000, 20000, 12640, 1500]]);
    await ev(() => { openOwnFix(); ownNot(2); }); eq('"Not mine" is remembered', await ev(() => ownFound().length), 2);
    await ev(() => ownApply()); await page.waitForTimeout(300); eq('after moving, Home is quiet', await ev(() => [...document.querySelectorAll('.dc-home b')].some(x => /not real/.test(x.textContent))), false);
    await close();
  },
  async list(b) {
    const { page, ev, close } = await open(b, { transactions: [tx('a4', 'KFC', 300, { date: day(0), category: 'Food' })], bankTransfers: [{ id: 'm1', from: 'bank:b1', to: 'bank:b2', kind: 'own', amount: 5000, date: day(0), note: '' }, { id: 'm2', fromId: 'b2', toId: 'b1', amount: 700, date: day(0), note: 'old one' }] });
    await ev(() => navigate('transactions')); await page.waitForTimeout(500);
    eq('transfers stand between the entries', await ev(() => [...document.querySelectorAll('.mm-own .mm-cat')].map(x => x.textContent).sort()), ['ICICI → SBI', 'SBI → ICICI']);
    eq('the day total counts only KFC', await ev(() => document.querySelector('.mm-day-total').textContent), '−₹300');
    eq('filter: only transfers', await ev(() => { _finType = 'transfer'; navigate('transactions', true); const n = document.querySelectorAll('.mm-row').length; _finType = 'all'; navigate('transactions', true); return n; }), 2);
    await page.click('.mm-own >> nth=0'); eq('a tap opens it', await ev(() => [_pad.type, !!_pad.tfId]), ['transfer', true]); await ev(() => padClose());
    await ev(() => deleteTransfer('m1')); eq('delete', await ev(() => [...document.querySelectorAll('.mm-own .mm-cat')].map(x => x.textContent)), ['SBI → ICICI']);
    await close();
  },
  async classic(b) {   // the old web pages
    const { page, ev, close } = await open(b, {}, 'classic');
    await ev(() => openAddTxModal('expense')); await page.fill('#tx-desc', 'ICICI to SBI'); await page.fill('#tx-amount', '5000'); await ev(() => saveTx()); eq('classic form', [await ev(() => T()), await ev(() => B())], [[0, 0, 1], [45000, 25000, 12000, 1500]]);
    await ev(() => openAddTxModal('expense')); await page.fill('#tx-desc', 'KFC'); await page.fill('#tx-amount', '100'); await ev(() => saveTx()); eq('KFC is spending', await ev(() => T()), [100, 0, 1]);
    await ev(() => openTransferModal({ to: 'card:c1', amount: 12000 })); await ev(() => saveTransfer()); eq('classic: card bill', [await ev(() => T()), await ev(() => B())], [[100, 0, 2], [33000, 25000, 0, 1500]]);
    await ev(() => { closeModal(); navigate('bank-tracker'); }); await page.waitForTimeout(400); eq('classic: the Transfer Log', await ev(() => { const s = document.getElementById('page-container').innerText; return [/ICICI → SBI/.test(s), /ICICI card bill/.test(s)]; }), [true, true]);
    await close();
  },
};

(async () => {
  const browser = await chromium.launch(), only = process.env.CASE;
  await Promise.all(Object.entries(CASES).filter(([k]) => !only || only.split(',').includes(k)).map(async ([k, f]) => { try { await f(browser); } catch (e) { n++; fails.push(`${k}: ${e.message.replace(/\s+/g, ' ').slice(0, 600)}`); } }));
  await browser.close();
  if (fails.length) { console.log(`${fails.length} problem(s) in ${n} checks:\n` + fails.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log(`OK: ${n} transfer checks passed`);
})();

// ============================================================
//  tools/category-test.js — the app must pick the right category by itself.
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/category-test.js   (needs Node + Playwright)
//  Why it exists (build 753): every new name was saved as "Food", PDF imports
//  put KFC, Max and Trends in "Other", bank-statement PDFs found nothing, and
//  a category you had changed was not used the next time.
//  To add a shop: put it in js/autocat.js and add an example here.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = []; let n = 0;
const eq = (name, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${name}\n      got  ${String(g).slice(0, 220)}\n      want ${String(w).slice(0, 220)}`); };

// what you type → the category (built-in categories, nothing taught yet)
const WORDS = `KFC:Food|McDonald's:Food|Domino's Pizza:Food|Swiggy:Food|Zomato order:Food|Tea:Food|Coffee:Food|Lunch:Food|Biryani:Food|Parotta:Food|Bakery:Food|Juice shop:Food|Hotel:Food|A2B:Food|Ice cream:Food|Saapadu:Food|Chocolate:Food
Max:Shopping|Max Fashion:Shopping|Trends:Shopping|Reliance Trends:Shopping|Zudio:Shopping|H&M:Shopping|Amazon:Shopping|Flipkart:Shopping|Myntra:Shopping|Shirt:Shopping|Shoes:Shopping|Saravana Stores:Shopping|Croma:Shopping|Gold chain:Shopping|Small shop:Shopping
DMart:Groceries|D-Mart:Groceries|BigBasket:Groceries|Blinkit:Groceries|Zepto:Groceries|Swiggy Instamart:Groceries|Reliance Fresh:Groceries|Vegetables:Groceries|Milk:Groceries|Maligai:Groceries|Egg:Groceries|Super market:Groceries|Anbu Stores:Groceries
Petrol:Fuel|Diesel:Fuel|Indian Oil:Fuel|HP petrol pump:Fuel|Raja Petrol Bunk:Fuel
Auto:Transport|Bus ticket:Transport|Uber:Transport|Ola:Transport|Rapido:Transport|Parking:Transport|Toll:Transport|FASTag recharge:Transport|Bike service:Transport|Train ticket:Transport
Flight ticket:Travel|MakeMyTrip:Travel|OYO:Travel|Hotel room:Travel
Medicine:Health|Apollo Pharmacy:Health|Doctor fees:Health|Blood test:Health|Max Hospital:Health|Gym fees:Health|Medical shop:Health
Mobile recharge:Bills|Jio:Bills|Airtel:Bills|Wifi bill:Bills|EB bill:Utilities|TNEB:Utilities|Current bill:Utilities|Gas cylinder:Utilities|Water bill:Utilities
Movie:Entertainment|Theatre:Entertainment|BookMyShow:Entertainment|Netflix:OTT|Hotstar:OTT|Google One:Subscriptions|ChatGPT:Subscriptions
School fees:Education|Xerox:Education|Books:Education|Public library:Education|Salon:Personal Care|Hair cut:Personal Care|Green Trends:Personal Care|Urban Company:Personal Care
House rent:Rent|Car loan EMI:EMI|LIC premium:Insurance|Max Life Insurance:Insurance|SBI Life:Insurance|SIP:SIP|Groww:Investment|Birthday gift:Gifts|Temple:Gifts
டீ:Food|சாப்பாடு:Food|பெட்ரோல்:Fuel|காய்கறி:Groceries|மருந்து:Health`.split(/[|\n]/).map(x => [x.slice(0, x.lastIndexOf(':')), x.slice(x.lastIndexOf(':') + 1)]);
// not sure → "Other", never a wrong guess
const UNSURE = ['Karthik', 'Priya K', 'Kiran', 'Kalyan', 'Kolathur', 'Olive', 'Parent meeting', 'Asdf'];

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
    localStorage.setItem('lifeos_v1', JSON.stringify(Object.assign({ user: { name: 'Test', email: 't', id: 't', offline: true }, settings: { theme: 'light' }, transactions: [] }, s)));
  }, [state || {}, kind]);
  await page.reload(); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user && typeof openTxPad === 'function');
  await page.evaluate(() => { window.Chart = window.Chart || Object.assign(function () { this.destroy = this.update = this.resize = () => {}; this.data = { datasets: [] }; this.options = {}; }, { defaults: { font: {}, plugins: { legend: { labels: {} }, tooltip: {} }, animation: {}, scale: { grid: {} } }, register() {}, getChart() {} }); });
  await page.waitForTimeout(700);
  return { page, close: () => ctx.close() };
}
const tx = (i, description, category, type = 'expense') => ({ id: 't' + i, type, amount: 100 + i, date: '2026-12-01', category, description, icon: '💳', createdAt: '2026-12-01T10:00:00Z' });
// types a note on the add screen like a person does; save = also tap Save
const type = (page, note, kind = 'expense', save) => page.evaluate(([note, kind, save]) => {
  openTxPad(kind); const b = document.querySelector('#pad-note, .px-notes textarea, .pad-notes');
  b.value = note; b.dispatchEvent(new Event('input')); b.dispatchEvent(new Event('blur'));
  if (save) { _pad.expr = '100'; padSave(); return STATE.transactions[0].category; }
  const c = _pad.category; padClose(); return c;
}, [note, kind, save]);

const CASES = {
  async typing(b) {
    const { page, close } = await open(b);
    for (const [w, want] of WORDS) eq(`add screen: "${w}"`, await type(page, w), want);
    const quick = await page.evaluate(list => list.map(w => _qaParse(w + ' 100').category), WORDS.map(x => x[0]).filter(w => !/\d/.test(w)));
    WORDS.filter(x => !/\d/.test(x[0])).forEach(([w, want], i) => eq(`quick add: "${w} 100"`, quick[i], want));
    await close();
  },
  async unsure(b) {
    const { page, close } = await open(b);
    for (const w of UNSURE) eq(`not sure: "${w}" saved`, await type(page, w, 'expense', true), 'Other');
    for (const [w, want] of [['Salary Dec', 'Salary'], ['Bonus', 'Salary'], ['Amazon refund', 'Other Income'], ['Interest', 'Interest'], ['Ravi', 'Other Income']]) eq(`income: "${w}"`, await type(page, w, 'income', true), want);
    // real keys: the category row follows while you type, and the box keeps the cursor
    await page.evaluate(() => openTxPad('expense'));
    const box = page.locator('#pad-note, .px-notes textarea').first(); await box.click(); await page.keyboard.type('kfc', { delay: 30 });
    eq('the screen shows Food while typing', await page.evaluate(() => [/Food/.test((document.getElementById('pad-cat') || {}).textContent), document.activeElement.tagName]), [true, 'TEXTAREA']);
    // your own pick stays, also when the note changes after it
    eq('hand-picked category stays', await page.evaluate(() => { const t = document.querySelector('#pad-note, .px-notes textarea'); padPickCategory(); [...document.querySelectorAll('.pad-cats button')].find(x => /Gifts/.test(x.textContent)).click(); const n = document.querySelector('#pad-note, .px-notes textarea'); n.value = 'kfc party'; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('blur')); const c = _pad.category; padClose(); return c; }), 'Gifts');
    await close();
  },
  async teach(b) {
    const { page, close } = await open(b, { transactions: [tx(1, 'Kumar Agency', 'Other'), tx(2, 'Petrol', 'Bike'), tx(3, 'Tea', 'Snacks'), tx(4, 'Tea kadai', 'Snacks'), tx(5, 'Gym fees', 'Fitness'), tx(6, 'Office cab', 'Other')],
      customCategories: [{ id: 'c1', name: 'Bike', icon: '🏍️', type: 'expense' }, { id: 'c2', name: 'Snacks', icon: '🍪', type: 'expense' }, { id: 'c3', name: 'Fitness', icon: '🏋️', type: 'expense' }, { id: 'c4', name: 'Pet Care', icon: '🐶', type: 'expense' }],
      categoryRules: { max: 'Food', petrol: 'Food', 'lunch box': 'Food', 'raj bhai': 'Gifts' } });
    await page.waitForTimeout(300);
    eq('an old "max" → Food note no longer wins', await type(page, 'Max'), 'Shopping');
    eq('what you really chose is kept', await type(page, 'Raj Bhai'), 'Gifts');
    eq('your own category for petrol', await type(page, 'Petrol'), 'Bike');
    eq('your own category for tea is used for a new tea shop', await type(page, 'Mani tea stall'), 'Snacks');
    eq('your own category name in the note', await type(page, 'pet care visit'), 'Pet Care');
    // choose once by hand → used next time, also inside a bank's long text, and older "Other" rows follow
    const r = await page.evaluate(() => {
      openTxPad('expense'); const t = document.querySelector('#pad-note, .px-notes textarea'); t.value = 'Kumar Agency'; t.dispatchEvent(new Event('input')); padPickCategory();
      [...document.querySelectorAll('.pad-cats button')].find(x => /Groceries/.test(x.textContent)).click(); _pad.expr = '50'; padSave();
      return [STATE.transactions[0].category, STATE.transactions.find(x => x.id === 't1').category];
    });
    eq('picked by hand, the older same name follows', r, ['Groceries', 'Groceries']);
    eq('the same name next time', await type(page, 'kumar agency'), 'Groceries');
    eq('the same name in a bank text', await page.evaluate(() => _parsePdfAsTable('05/12/2026 UPI/DR/534512345678/KUMAR AGENCY/HDFC/kumar@ybl/Pay 50.00 950.00').map(x => x.category)), ['Groceries']);
    // rename and merge: what you taught moves along
    eq('after renaming the category', await page.evaluate(() => { openEditCategoryModal('c1'); document.getElementById('cat-name').value = 'Vehicle'; updateCategory('c1'); const c = _qaParse('petrol 100').category; return c; }), 'Vehicle');
    eq('after merging a category', await page.evaluate(() => { setCategoryRule('raj bhai', 'Pet Care'); openMergeCategoriesModal(); document.getElementById('mrg-from').value = 'Pet Care'; document.getElementById('mrg-into').value = 'Gifts'; mergeCategories(); return [STATE.categoryRules['raj bhai'], _qaParse('raj bhai 100').category]; }), ['Gifts', 'Gifts']);
    // opening an old entry never changes its category
    eq('editing the note of an old entry keeps its category', await page.evaluate(() => { openTxPad(null, 't6'); const t = document.querySelector('#pad-note, .px-notes textarea'); t.value = 'Uber cab'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('blur')); padSave(); return STATE.transactions.find(x => x.id === 't6').category; }), 'Other');
    await close();
  },
  async imports(b) {
    const { page, close } = await open(b);
    const run = (fn, ...a) => page.evaluate(([fn, a]) => window[fn](...a).map(x => [x.date, x.type[0], x.amount, x.category, x.description]), [fn, a]);
    eq('PhonePe / GPay PDF', await run('_parseUpiStatementPdf', `Dec 05, 2026 Paid to KFC DEBIT ₹350\n01:22 pm Transaction ID T1\nDec 05, 2026 Paid to Max Fashion DEBIT ₹1,299\n02:10 pm Transaction ID T2\nDec 06, 2026 Paid to Trends DEBIT ₹899\n09:05 am Transaction ID T3
Dec 06, 2026 Paid to Selvi Tea Stall DEBIT ₹20\n08:00 am Transaction ID T4\nDec 07, 2026 Mobile recharged 98XXXXXX10 DEBIT ₹299\n10:00 am Transaction ID T5\nDec 08, 2026 Received from Kumar CREDIT ₹1,000\n11:00 am Transaction ID T6\nDec 09, 2026 Paid to Ravi DEBIT ₹75\n02:30 pm Transaction ID T7`),
      [['2026-12-05', 'e', 350, 'Food', 'KFC'], ['2026-12-05', 'e', 1299, 'Shopping', 'Max Fashion'], ['2026-12-06', 'e', 899, 'Shopping', 'Trends'], ['2026-12-06', 'e', 20, 'Food', 'Selvi Tea Stall'], ['2026-12-07', 'e', 299, 'Bills', '98XXXXXX10'], ['2026-12-08', 'i', 1000, 'Other Income', 'Kumar'], ['2026-12-09', 'e', 75, 'Other', 'Ravi']]);
    eq('bank PDF with separate debit and credit columns', await run('_parsePdfAsTable', `Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance\n01/12/26 UPI-KFC-KFC.PAYU@HDFCBANK-HDFC0000499- 0000512345678901 01/12/26 350.00 49,650.00\n512345678901-PAYMENT FROM PHONE\n02/12/26 POS 416021XXXXXX1234 RELIANCE TRENDS POS 0000000000001234 02/12/26 1,499.00 48,151.00\nDEBIT\n03/12/26 NEFT CR-CITI0000002-ACME LTD-SALARY DEC CITIN26512345 03/12/26 52,000.00 1,00,151.00`),
      [['2026-12-01', 'e', 350, 'Food', 'KFC'], ['2026-12-02', 'e', 1499, 'Shopping', 'RELIANCE TRENDS'], ['2026-12-03', 'i', 52000, 'Salary', 'ACME SALARY DEC']]);
    eq('bank PDF where the date is broken over two lines', await run('_parsePdfAsTable', `Txn Date Value Description Ref Debit Credit Balance\n1 Dec 1 Dec TO TRANSFER- TRANSFER 500.00 20,500.00\n2026 2026 UPI/DR/534512345678/INDIAN TO 4897\nOIL/HDFC/indianoil/Payment--\n2 Dec 2 Dec BY TRANSFER- TRANSFER 299.00 20,799.00\n2026 2026 UPI/CR/534512345679/AMAZON FROM 4897\nREFUND/UTIB/refund--`),
      [['2026-12-01', 'e', 500, 'Fuel', 'INDIAN OIL'], ['2026-12-02', 'i', 299, 'Other Income', 'AMAZON REFUND']]);
    eq('bank PDF, newest first, with a serial number', await run('_parsePdfAsTable', `1 05/12/2026 05/12/2026 UPI/SWIGGY/swiggy@icici/Food/ICICI 412.50 0.00 11,587.50\nBank/512345678910\n2 04/12/2026 04/12/2026 BIL/INFT/TNEB/EB BILL DEC 1,240.00 0.00 12,000.00\n3 03/12/2026 03/12/2026 Int.Pd:01-10-2026 to 30-11-2026 0.00 240.00 13,240.00`),
      [['2026-12-05', 'e', 412.5, 'Food', 'SWIGGY'], ['2026-12-04', 'e', 1240, 'Utilities', 'TNEB EB BILL DEC'], ['2026-12-03', 'i', 240, 'Interest', 'Int.Pd:01-10-2026 to 30-11-2026']]);
    eq('bank PDF with Dr / Cr', await run('_parsePdfAsTable', `05-12-2026 UPI/P2M/512345678911/ZUDIO/UPI/AXIS BANK 799.00 Dr 8,201.00\n06-12-2026 NEFT/CITIN123/OFFICE SALARY 30,000.00 Cr 38,201.00`).then(r => r.map(x => x.slice(0, 4))), [['2026-12-05', 'e', 799, 'Shopping'], ['2026-12-06', 'i', 30000, 'Salary']]);
    eq('CSV', await run('parseCsvText', 'Date,Narration,Debit,Credit\n05/12/2026,UPI/DR/512345678901/MAX RETAIL/HDFC/max@ybl/Pay,899,\n06/12/2026,Medplus,120,\n07/12/2026,Refund Flipkart,,250').then(r => r.map(x => x.slice(1, 5))), [['e', 899, 'Shopping', 'MAX RETAIL'], ['e', 120, 'Health', 'Medplus'], ['i', 250, 'Other Income', 'Refund Flipkart']]);
    eq('Excel with its own Category column', await page.evaluate(() => { STATE.customCategories = [{ id: 'c9', name: 'Office Lunch', icon: '🍱', type: 'expense' }]; if (typeof _acReset === 'function') _acReset(); return parseSheetRows([['Date', 'Purpose', 'Expense', 'Income', 'Category'], ['05/12/2026', 'Canteen', '80', '', 'Office Lunch'], ['05/12/2026', 'Kfc', '300', '', 'Others'], ['06/12/2026', 'Ravi', '40', '', 'Tea']]).map(x => x.category); }), ['Office Lunch', 'Food', 'Food']);
    eq('bank SMS', await page.evaluate(() => ['Rs.350 debited from A/c XX1234 on 05-12-26 to VPA kfc@ybl. Avl bal 2,000', 'INR 1,299.00 spent on HDFC Bank Card xx9922 at MAX FASHION on 05-12-26', 'Rs 500 debited at INDIAN OIL on 05-12-26', 'Rs.40 debited from A/c XX1234 towards Kolathur parents on 05-12-26'].map(t => parseBankSms(t).category)), ['Food', 'Shopping', 'Fuel', 'Other']);
    eq('screenshot (Gemini) import', await page.evaluate(() => { openShotImport(); const a = document.getElementById('si-answer') || Object.assign(document.body.appendChild(document.createElement('textarea')), { id: 'si-answer' }); a.value = '[{"date":"2026-12-05","type":"expense","amount":350,"name":"KFC","category":""},{"date":"2026-12-05","type":"expense","amount":90,"name":"Trends","category":"Other"}]'; shotImportRead(); return _si.rows.map(r => r.category); }), ['Food', 'Shopping']);
    await close();
  },
  async review(b) {   // the list you check before saving a PDF
    const { page, close } = await open(b);
    const r = await page.evaluate(() => {
      const show = () => { openPdfImport(); _pdfResults = _parseUpiStatementPdf('Dec 05, 2026 Paid to Ravi Corner DEBIT ₹60\nTransaction ID A1\nDec 06, 2026 Paid to Ravi Corner DEBIT ₹40\nTransaction ID A2\nDec 07, 2026 Paid to KFC DEBIT ₹300\nTransaction ID A3'); renderPdfResults(); };
      const cat = i => document.getElementById('pf-cat-' + i), out = {};
      show(); out.first = [0, 1, 2].map(i => cat(i).value); out.left = (document.getElementById('pdf-sorted') || {}).textContent;
      cat(0).value = 'Groceries'; cat(0).dispatchEvent(new Event('change')); out.same = [0, 1, 2].map(i => cat(i).value);
      document.getElementById('pf-type-2').value = 'income'; document.getElementById('pf-type-2').dispatchEvent(new Event('change')); out.income = cat(2).value;
      saveAllPdfTx(); out.saved = STATE.transactions.map(t => t.category); show(); out.next = [0, 1, 2].map(i => cat(i).value); return out;
    });
    eq('unknown names are counted', [r.first, /1 of 3/.test(r.left)], [['Other', 'Other', 'Food'], true]);
    eq('one pick sets the same names', r.same, ['Groceries', 'Groceries', 'Food']);
    eq('expense → income chooses again', r.income, 'Other Income');
    eq('saved', r.saved, ['Groceries', 'Groceries', 'Other Income']);
    eq('the next import knows it', r.next, ['Groceries', 'Groceries', 'Food']);
    await page.evaluate(() => { closeModal(); openBulkEntry(); });
    await page.fill('#br-desc-0', 'Petrol'); eq('bulk entry follows the name', await page.evaluate(() => document.getElementById('br-cat-0').value), 'Fuel');
    await close();
  },
  async classic(b) {   // the old web form, and voice
    const { page, close } = await open(b, {}, 'classic');
    await page.evaluate(() => openAddTxModal('expense')); await page.fill('#tx-desc', 'KFC');
    eq('classic form', await page.evaluate(() => document.getElementById('tx-cat').value), 'Food');
    await page.fill('#tx-desc', 'Trends'); eq('classic form follows the text', await page.evaluate(() => document.getElementById('tx-cat').value), 'Shopping');
    await page.fill('#tx-amount', '100'); await page.evaluate(() => saveTx()); eq('classic form saves it', await page.evaluate(() => STATE.transactions[0].category), 'Shopping');
    eq('voice', await page.evaluate(() => ['add 100 rupees for kfc', 'spent 500 on petrol', 'paid 90 for tea in food', 'add 40 for kolathur'].map(t => parseTransactionCommand(t).category)), ['Food', 'Fuel', 'Food', 'Other']);
    await close();
  },
};

(async () => {
  const browser = await chromium.launch(), only = process.env.CASE;
  await Promise.all(Object.entries(CASES).filter(([k]) => !only || only.split(',').includes(k)).map(async ([k, f]) => { try { await f(browser); } catch (e) { fails.push(`${k}: ${e.message.split('\n')[0]}`); } }));
  await browser.close();
  if (fails.length) { console.log(`${fails.length} problem(s) in ${n} checks:\n` + fails.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log(`OK: ${n} category checks passed`);
})();

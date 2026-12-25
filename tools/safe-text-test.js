// ============================================================
//  tools/safe-text-test.js — text you type (or import from a bank file or a
//  screenshot) must only ever be shown as text. Fills every name, note and
//  category with quotes and HTML, opens every page and pop-up, and fails if any
//  of it turns into page elements or breaks a button.
//  Runs on GitHub after every push. Run it yourself like smoke-test.js.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const PAGES = ['transactions', 'insights', 'investments', 'bank-tracker', 'upcoming', 'recurring', 'renewals', 'budget', 'spending',
  'settings', 'smart', 'dashboard', 'loan-detail', 'asset-detail', 'goals', 'notes', 'tags', 'purchases', 'split', 'categories',
  'yearly', 'habits', 'health', 'journal', 'achievements', 'ai-coach', 'help', 'data-check', 'finance', 'skills', 'career', 'debt-plan'];
const MODES = [['phone', devices['Pixel 7'], 'app'], ['desktop', { viewport: { width: 1400, height: 900 } }, 'desk'], ['classic web', { viewport: { width: 1400, height: 900 } }, 'classic']];

// Pop-ups: [name, how to open it]. Each one opens on top of the first entry, account, loan…
const POPUPS = {
  'entry card': 'openTxDetail(T.id)', 'edit entry': "openTxPad('expense', T.id)", 'edit entry (web)': 'openEditTxModal(T.id)', 'new entry': "openTxPad('expense')", 'new entry (web)': "openAddTxModal('expense')",
  'choose account': "openTxPad('expense'); padPickAccount()", 'choose category': "openTxPad('expense'); padPickCategory()", 'choose tag': "openTxPad('expense'); padPickTag()", 'quick category': 'openQuickCat(T.id)',
  'select': "navigate('transactions'); recStartSelect(T.id)", 'swiped row': "navigate('transactions'); _swButtons(document.querySelector('.mm-rowwrap'))", 'account for many': 'openSelAccount([T.id, STATE.transactions[1].id])', 'tag for many': 'openSelTag([T.id, STATE.transactions[1].id])', 'fix categories': "T.category = 'Other'; openFixCats(); _fxOpen(0)", 'recently deleted': 'delEntries(T.id); openBin()',
  'category page': "openCategoryDetail(T.category, 'spending')", 'tag page': 'openTagDetail(T.tag)', 'tag budget': 'openTagBudget(T.tag)', 'alerts': 'openNotifPanel()', 'search': "openGlobalSearch(); const g = document.querySelector('#gs-input, .gs-input, #modal-body input'); if (g) { g.value = 'neil'; g.dispatchEvent(new Event('input', { bubbles: true })); }",
  'filter': 'openRecordsFilter()', 'budget': 'openAddBudgetModal(0)', 'suggested budgets': 'openBudgetSuggest()', 'balance': 'openQuickBalanceModal((STATE.bankAccounts[0] || {}).id)', 'cash': 'openQuickCashModal()', 'card': 'openUpdateCCModal((STATE.creditCards[0] || {}).id)',
  'transfer': 'openTransferModal()', 'edit transfer': "openTransferModal({ id: 'bt' })", 'transfer account': "openTxPad('transfer'); padPickAccount('to')", 'own transfers': 'openOwnFix()', 'one-time money': "navigate('debt-plan'); dbtLump()", 'import list': "openCsvImport(); _csvResults = [{ type: 'expense', amount: 5, date: today(), description: T.description, raw: T.description, category: T.category }]; renderCsvResults()", 'copies in the list': 'copies(T); openDupes()', 'copy while typing': "copies(T); openTxPad('expense'); Object.assign(_pad, { expr: String(T.amount), notes: T.description, date: T.date }); padSave()", 'copies in an import': "copies(T); openCsvImport(); _csvResults = [1, 0].map(d => ({ type: 'expense', amount: T.amount, date: Money.ymd(new Date(new Date(T.date + 'T12:00:00') - d * 864e5)), description: T.description, raw: T.description, category: T.category })); renderCsvResults(); saveAllCsvTx()", 'account menu': "openAccountMenu('bank', 0)", 'edit asset': 'openEditInvModal(STATE.investments[0].id)', 'edit loan': 'openEditLoanModal(STATE.loans[0].id)', 'debt planner': 'openDebtPlanner()', 'health score': 'openHealthScore()', 'limits': 'openLimits()',
  'templates': 'openTemplateManager()', 'repeating': 'openRecurringManager()', 'new category': 'openAddCategoryModal()', 'edit category': 'openEditCategoryModal(STATE.customCategories[0].id)', 'merge categories': 'openMergeCategoriesModal()', 'edit goal': 'openEditGoalModal(STATE.goals[0].id)', 'new habit': 'openAddHabitModal()',
  'note': 'openNoteEditor((STATE.notes[0] || {}).id)', 'purchase': 'openPurchaseModal((STATE.purchases[0] || {}).id)', 'split': 'openSplitDetail((STATE.splits[0] || {}).id)', 'new split': 'openSplitModal()', 'morning': 'showMorningDigest()', 'month review': 'showMonthReview()', 'data check': 'openDataCheck()', 'command list': 'openCommandPalette()',
  'message': 'toast(T.description)', 'undo': 'showUndoSnack(T.description)', 'celebration': 'showMilestoneCelebration(T.description, T.description)', 'chart node': 'navigate("dashboard"); mrShowNode(T.category)', 'assistant': "navigate('assistant'); assistantAsk('biggest expenses this month')", 'coach': "navigate('ai-coach')",
};

// Puts O'Neil "Q" &#39;] <img …> into every text the user can type, on top of the demo data
function poison() {
  const bad = s => `${String(s || 'X').slice(0, 12)} O'Neil "Q" &#39;] <img src=x data-x onerror="window.__ran=1">`;
  const TEXT = ['name', 'description', 'notes', 'note', 'title', 'body', 'bankName', 'unit', 'category', 'subcategory', 'tag', 'seller', 'model', 'shop', 'company', 'role', 'symbol', 'bank', 'lender', 'person', 'merchant'];
  const cats = {}; const fix = o => { if (Array.isArray(o)) o.forEach(fix); else if (o && typeof o === 'object') Object.keys(o).forEach(k => {
    if (typeof o[k] === 'string' && k === 'category') o[k] = cats[o[k]] = cats[o[k]] || bad(o[k]); else if (typeof o[k] === 'string' && TEXT.includes(k) && o[k]) o[k] = bad(o[k]); else if (k === 'tags' && Array.isArray(o[k])) o[k] = o[k].map(bad); else fix(o[k]); }); };
  Object.keys(STATE).forEach(k => { if (!['user', 'settings', 'chatHistory', 'deletedIds', 'customPageLayouts', 'customPages', 'unlockedAchievements'].includes(k)) fix(STATE[k]); });
  STATE.customCategories = Object.values(cats).map((name, i) => ({ id: 'cc' + i, name, icon: '🍔', type: 'expense' }));
  if (STATE.transactions[0]) STATE.transactions.slice(0, 5).forEach(t => { t.tag = bad('trip'); });
  STATE.recurring = (STATE.recurring || []).concat({ id: 'rx', type: 'expense', amount: 5, category: Object.values(cats)[0], description: bad('Bill'), frequency: 'monthly', nextDate: _ymdLocal(new Date(Date.now() + 864e5)) });
  STATE.healthEntries = [{ id: 'he', date: today(), sleep: 7, sleepQuality: 3, steps: 5, water: 2, mood: 5, note: bad('ok') }].concat(STATE.healthEntries || []);
  STATE.notes = [{ id: 'nx', title: bad('Note'), body: bad('text'), date: today() }].concat(STATE.notes || []);
  STATE.journalEntries = [{ id: 'jx', date: today(), moodScore: 5, note: bad('day'), tags: [bad('tag')] }]; STATE.feedbackLog = [{ id: 'fx', msg: bad('msg'), date: today() }];
  const own = (STATE.bankAccounts || []).map(a => 'bank:' + a.id); STATE.bankTransfers = [{ id: 'bt', from: own[0], to: own[1] || '', amount: 5, date: today(), note: bad('move') }]; if (STATE.transactions[1]) ownLearn(STATE.transactions[1].description, '');
  window.copies = T => { STATE.transactions = [T, ...STATE.transactions.filter(t => t !== T && !/^cp/.test(t.id)), { ...T, id: 'cp1', via: 'pdf', description: bad('ZZTOP') }]; };   // the same payment again, with another name
  STATE.txTemplates = [{ id: 'tp', name: bad('Tea'), type: 'expense', amount: 5, category: Object.values(cats)[0], description: bad('Tea'), icon: '🍵' }];
}

(async () => {
  const browser = await chromium.launch(), found = new Map();
  const put = (k, where) => { if (!found.has(k)) found.set(k, new Set()); found.get(k).add(where); };
  const jobs = MODES.filter(m => m[0].includes(process.env.MODE || '')).flatMap(m => [[...m, 'pages'], [...m, 'pop-ups']]);
  await Promise.all(jobs.map(async ([mode, dev, kind, part]) => {
    const ctx = await browser.newContext({ ...dev, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' }), page = await ctx.newPage();
    page.on('dialog', d => d.accept());
    await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await page.goto(BASE);
    await page.evaluate(kind => { localStorage.clear(); if (kind === 'app') localStorage.setItem('_isApp', '1'); if (kind === 'classic') localStorage.setItem('lifeos_web_layout', 'classic');
      ['lifeos_tour3_done', 'lifeos_onboarded', 'lifeos_digest_' + new Date().toLocaleDateString('en-CA')].forEach(k => localStorage.setItem(k, '1'));
      localStorage.setItem('lifeos_v1', JSON.stringify({ user: { name: 'T', email: 't', id: 't' }, settings: { theme: 'light' }, transactions: [] })); }, kind);
    await page.reload(); await page.waitForTimeout(700);
    await page.evaluate(() => { window.Chart = window.Chart || Object.assign(function () { this.destroy = this.update = this.resize = () => {}; this.data = { datasets: [] }; this.options = {}; }, { defaults: { font: {}, plugins: { legend: { labels: {} }, tooltip: {} }, animation: {}, scale: { grid: {} } }, register() {}, getChart() {} }); });
    await page.evaluate(() => enableDemoMode()); await page.waitForTimeout(1500);
    await page.evaluate(`(${poison})()`);
    // Opens one page or pop-up, waits, and lists typed text that became HTML or broke a button
    const look = (name, open) => page.evaluate(async ([open, more, ms]) => {
      try { closeModal(); recCancelSelect(); } catch (_) {} document.querySelectorAll('#txpad, #txpad-overlay, #dp-sheet').forEach(e => e.remove());
      const T = STATE.transactions.find(t => t.tag && t.type === 'expense') || STATE.transactions[0];
      try { new Function('T', open)(T); } catch (e) { if (!/is not defined|Cannot read prop/.test(e.message)) return [['error: ' + e.message, '']]; if (more) console.log('SKIP ' + open.slice(0, 60) + ' — ' + e.message); }
      await new Promise(r => setTimeout(r, ms));
      const out = [], where = el => { const p = []; for (let e = el.parentElement; e && p.length < 3; e = e.parentElement) p.push(e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()); return p.reverse().join(' '); };
      document.querySelectorAll('[data-x]').forEach(el => { out.push(['HTML runs', where(el) + (more ? '  ' + el.parentElement.outerHTML.replace(/\s+/g, ' ').slice(0, 260) : '')]); el.remove(); });
      const seen = document.body.innerText.match(/.{0,30}&(amp|lt|gt|quot);.{0,20}/g); if (seen) out.push(['made safe twice', more ? [...new Set(seen)].slice(0, 2).join(' / ') : '']);
      document.querySelectorAll('[onclick],[onchange],[oninput]').forEach(el => ['onclick', 'onchange', 'oninput'].forEach(a => { const s = el.getAttribute(a); if (s) try { new Function(s); } catch (_) { out.push(['broken button', s.replace(/\s+/g, ' ').replace(/ O.*/, '…').slice(0, 60)]); } }));
      return out;
    }, [open, process.env.MORE, part === 'pages' ? 200 : 120]).then(bad => bad.forEach(([k, w]) => put(`${name}: ${k}  ${w}`, mode)));
    if (process.env.MORE) page.on('console', m => { if (/^SKIP/.test(m.text())) console.log(mode, m.text()); });
    if (part === 'pages') for (const pg of PAGES) await look(pg, pg === 'loan-detail' ? 'openLoanDetail(STATE.loans[0].id)' : pg === 'asset-detail' ? 'openAssetDetail(STATE.investments[0].id)' : pg === 'dashboard' ? 'window.openDeepDive ? openDeepDive(2) : navigate("dashboard")' : `navigate('${pg}')`);
    else for (const [name, open] of Object.entries(POPUPS)) await look(name, open);
    if (await page.evaluate(() => window.__ran)) put('typed text was run as code', mode);
    await ctx.close();
  }));
  await browser.close();
  if (found.size) { console.log(`✗ ${found.size} place(s) show typed text as HTML or break a button:\n  - ` + [...found].map(([k, v]) => `${k}  [${[...v].join(', ')}]`).join('\n  - ')); process.exit(1); }
  console.log(`✓ typed text is always shown as text (${PAGES.length} pages, ${Object.keys(POPUPS).length} pop-ups, ${MODES.length} layouts)`);
})();

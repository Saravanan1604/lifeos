// ============================================================
//  tools/balance-test.js — is every account balance still right after
//  adding, back-dating, editing, moving, deleting and undoing entries?
//  Runs on GitHub after every push. Run it yourself like smoke-test.js.
//  Rule it checks: balance = last balance you typed + every linked entry
//  and transfer after it.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const IGNORE = /onrender|googlesyndication|accounts\.google|gsi|Failed to fetch|NetworkError|net::ERR|Load failed|AbortError/i;

// Runs in the page before each case: bank ₹1000 and card ₹500 typed on 18 Dec, then 5 spends through the app's own add screen
function start() {
  const T = d => d + 'T06:00:00.000Z';
  Object.assign(STATE, { transactions: [], recurring: [], bankTransfers: [], deletedIds: [], cashAccounts: [], cashBalanceHistory: [],
    bankAccounts: [{ id: 'b1', bankName: 'One', balance: 1000 }, { id: 'b2', bankName: 'Two', balance: 300 }],
    creditCards: [{ id: 'c1', bankName: 'Card', limit: 10000, outstanding: 500 }],
    bankBalanceHistory: [{ id: 'h1', accountId: 'b1', balance: 1000, date: '2026-12-18', note: 'Account added', createdAt: T('2026-12-18') }, { id: 'h2', accountId: 'b2', balance: 300, date: '2026-12-18', note: 'Account added', createdAt: T('2026-12-18') }],
    creditCardHistory: [{ id: 'h3', cardId: 'c1', outstanding: 500, prevOutstanding: 500, date: '2026-12-18', note: 'Card added', createdAt: T('2026-12-18') }] });
  window.add = (note, amt, date, source, type) => { openTxPad(type || 'expense'); Object.assign(_pad, { expr: String(amt), notes: note, date, source, category: 'Food' }); padSave(); };
  window.tx = n => STATE.transactions.find(t => t.description === n);
  window.edit = (n, o) => { openTxPad(null, tx(n).id); Object.assign(_pad, o); padSave(); };
  window.type = (id, balance, date, at) => STATE.bankBalanceHistory.push({ id: genId(), accountId: id, balance, prevBalance: 0, date, note: 'Manual update', createdAt: at || new Date().toISOString() });
  window.undo = () => [...document.querySelectorAll('button')].filter(b => /undo/i.test(b.textContent)).pop().click();
  add('A', 100, '2026-12-20', 'bank:b1'); add('B', 50, '2026-12-21', 'bank:b1'); add('C', 30, '2026-12-22', 'bank:b1');
  add('X', 200, '2026-12-20', 'card:c1'); add('Y', 70, '2026-12-21', 'card:c1');
}
// [name, what to do, bank One, bank Two, card]
const CASES = [
  ['five spends', () => {}, 820, 300, 770],
  ['delete the oldest', () => { deleteTx(tx('A').id); deleteTx(tx('X').id); }, 920, 300, 570],
  ['delete the middle, then the newest', () => { deleteTx(tx('B').id); deleteTx(tx('C').id); }, 900, 300, 770],
  ['delete everything', () => ['A', 'B', 'C', 'X', 'Y'].forEach(n => deleteTx(tx(n).id)), 1000, 300, 500],
  ['edit only the note', () => { edit('A', { notes: 'A2' }); edit('X', { notes: 'X2' }); }, 820, 300, 770],
  ['edit an older amount', () => { edit('A', { expr: '150' }); edit('X', { expr: '250' }); }, 770, 300, 820],
  ['change the day of an entry', () => { edit('C', { date: '2026-12-19' }); edit('A', { date: '2026-12-23' }); }, 820, 300, 770],
  ['back-dated spend', () => add('D', 40, '2026-12-19', 'bank:b1'), 780, 300, 770],
  ['back-dated spend, then delete it', () => { add('D', 40, '2026-12-19', 'bank:b1'); deleteTx(tx('D').id); }, 820, 300, 770],
  ['spend from before the account was added', () => add('D', 40, '2026-12-10', 'bank:b1'), 820, 300, 770],
  ['move an entry to the card', () => edit('A', { source: 'card:c1' }), 920, 300, 870],
  ['move an entry to another bank', () => edit('A', { source: 'bank:b2' }), 920, 200, 770],
  ['delete, then undo', async () => { deleteTx(tx('A').id); await new Promise(r => setTimeout(r, 60)); undo(); }, 820, 300, 770],
  ['income and a card refund', () => { add('S', 500, '2026-12-20', 'bank:b1', 'income'); add('R', 20, '2026-12-20', 'card:c1', 'income'); }, 1320, 300, 750],
  ['typed balance wins over older entries', () => { type('b1', 5000, '2026-12-23'); deleteTx(tx('A').id); add('D', 40, '2026-12-19', 'bank:b1'); }, 5000, 300, 770],
  ['entries after a typed balance count (same day: whatever was saved last)', () => { type('b1', 5000, '2026-12-21', '2026-12-24T20:00:00.000Z'); }, 4970, 300, 770],
  ['spend more than the balance, then remove it', () => { add('Big', 5000, '2026-12-23', 'bank:b1'); deleteTx(tx('Big').id); }, 820, 300, 770],
  ['income added late for a day before a big spend', () => { add('Big', 900, '2026-12-23', 'bank:b1'); add('S', 500, '2026-12-22', 'bank:b1', 'income'); }, 420, 300, 770],
  ['transfer between banks, in the past', () => { openTransferModal(); const v = { 'tf-from': 'b1', 'tf-to': 'b2', 'tf-amount': '200', 'tf-date': '2026-12-19' }; for (const k in v) document.getElementById(k).value = v[k]; saveTransfer(); }, 620, 500, 770],
  ['transfer, then delete it', () => { openTransferModal(); const v = { 'tf-from': 'b1', 'tf-to': 'b2', 'tf-amount': '200', 'tf-date': '2026-12-19' }; for (const k in v) document.getElementById(k).value = v[k]; saveTransfer(); deleteTransfer(STATE.bankTransfers[0].id); }, 820, 300, 770],
  ['transfer saved by an older build, then delete it', () => { STATE.bankTransfers.push({ id: 'old', fromId: 'b1', toId: 'b2', amount: 200, date: '2026-12-23', note: '' });
    STATE.bankBalanceHistory.push({ id: 'o1', accountId: 'b1', balance: 620, prevBalance: 820, date: '2026-12-23', note: 'Transfer out → Two', createdAt: '2026-12-23T05:00:00.000Z' }, { id: 'o2', accountId: 'b2', balance: 500, prevBalance: 300, date: '2026-12-23', note: 'Transfer in ← One', createdAt: '2026-12-23T05:00:00.000Z' }); deleteTransfer('old'); }, 820, 300, 770],
  ['bulk delete', () => { _recSel = new Set([tx('A').id, tx('C').id, tx('Y').id]); recBulkDeleteConfirm(); }, 950, 300, 700],
  // What older builds left behind: chained in the order they were saved, a back-dated one never reached the balance
  ['older data: a back-dated spend that was lost now counts', () => { STATE.bankBalanceHistory = STATE.bankBalanceHistory.filter(h => h.accountId !== 'b1' || h.id === 'h1');
    [['C', 1000, 970, '2026-12-22', 1], ['B', 970, 920, '2026-12-21', 2], ['A', 970, 870, '2026-12-23', 3]].forEach(([n, prevBalance, balance, date, i]) => { tx(n).date = date; STATE.bankBalanceHistory.push({ id: 'o' + i, accountId: 'b1', balance, prevBalance, date, note: '', txId: tx(n).id, createdAt: `2026-12-23T0${i}:00:00.000Z` }); }); STATE.bankAccounts[0].balance = 870; }, 820, 300, 770],
  ['older data: account whose balance was never typed', () => { STATE.bankBalanceHistory = STATE.bankBalanceHistory.filter(h => h.id !== 'h1'); deleteTx(tx('A').id); add('D', 40, '2026-12-19', 'bank:b1'); deleteTx(tx('C').id); }, 910, 300, 770],
  ['imported entry that never touched the balance', () => { STATE.transactions.push({ id: 'imp', type: 'expense', amount: 60, date: '2026-12-21', category: 'Food', description: 'Imp', source: 'bank:b1' }); edit('Imp', { expr: '80' }); deleteTx('imp'); }, 820, 300, 770],
];

(async () => {
  const browser = await chromium.launch(), fails = [];
  const ctx = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  const page = await ctx.newPage(); let current = 'start';
  page.on('pageerror', e => { if (!IGNORE.test(e.message)) fails.push(`${current}: ${e.message}`); });
  page.on('dialog', d => d.accept());
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.clock.install({ time: new Date('2026-12-24T10:00:00+05:30') });
  await page.goto(BASE);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('_isApp', '1'); ['lifeos_tour3_done', 'lifeos_onboarded'].forEach(k => localStorage.setItem(k, '1'));
    localStorage.setItem('lifeos_v1', JSON.stringify({ user: { name: 'Test', email: 't', id: 't', offline: true }, settings: { theme: 'light' }, transactions: [] })); });
  await page.reload(); await page.waitForTimeout(800);
  for (const [name, run, one, two, card] of CASES) {
    current = name;
    const got = await page.evaluate(async ([start, run]) => {
      (0, eval)(`(${start})`)(); await (0, eval)(`(${run})`)();
      const read = () => [STATE.bankAccounts[0].balance, STATE.bankAccounts[1].balance, STATE.creditCards[0].outstanding];
      reconcileCurrentBalances(); const a = read(), h = JSON.stringify([STATE.bankBalanceHistory, STATE.creditCardHistory]);
      reconcileCurrentBalances(); return { a, again: JSON.stringify([STATE.bankBalanceHistory, STATE.creditCardHistory]) === h };
    }, [start.toString(), run.toString()]);
    const want = JSON.stringify([one, two, card]);
    if (JSON.stringify(got.a) !== want) fails.push(`${name}\n      got  ${JSON.stringify(got.a)}\n      want ${want}   (bank One, bank Two, card)`);
    if (!got.again) fails.push(`${name}: working it out twice changes the history`);
  }
  await browser.close();
  if (fails.length) { console.log(`✗ ${fails.length} balance problem(s) in ${CASES.length} cases:\n  - ` + fails.join('\n  - ')); process.exit(1); }
  console.log(`✓ balances are right (${CASES.length} cases)`);
})();

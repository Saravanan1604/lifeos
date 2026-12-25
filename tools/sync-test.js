// ============================================================
//  tools/sync-test.js — two devices, one account: does everything
//  arrive on both, does the newest edit win, and do the devices
//  stop talking when nothing changed? Uses a pretend server.
//  Runs on GitHub after every push. Run it yourself like smoke-test.js.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const IGNORE = /onrender|googlesyndication|accounts\.google|gsi|Failed to fetch|NetworkError|net::ERR|Load failed|AbortError/i;
const NOW = '2026-12-24T10:00:00+05:30', fails = []; let checks = 0;
const is = (p, name, got, want) => { checks++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) p.fails.push(`${name}\n      got  ${String(g).slice(0, 200)}\n      want ${w}`); };

// One case = its own server copy and two phones that start with the same data
async function pair(browser, start) {
  const srv = { state: JSON.parse(JSON.stringify(start || {})), pushes: 0 }, fails = [], t0 = Date.now();
  const clock = () => new Date(Date.parse(NOW) + Date.now() - t0);   // both phones have the same time, also on a slow machine
  const dev = async name => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
    const page = await ctx.newPage(), d = { page, ctx, online: false };
    page.on('dialog', x => x.accept());
    page.on('pageerror', e => { if (!IGNORE.test(e.message)) fails.push(`${name}: ${e.message}`); });
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    await page.route(/^https?:\/\/(?!localhost)/, r => {
      const q = r.request();
      if (d.asleep && /onrender/.test(q.url())) return;   // a server that never answers
      if (!/onrender/.test(q.url()) || !d.online) return r.abort();
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
      if (/\/sync$/.test(q.url())) { srv.state = JSON.parse(q.postData()).state; srv.pushes++; return r.fulfill({ headers: h, body: '{"ok":true}' }); }
      return r.fulfill({ headers: h, body: JSON.stringify({ user: { name: 'T', email: 't' }, state: srv.state }) });
    });
    await page.clock.install({ time: clock() });
    await page.goto(BASE);
    await page.evaluate(s => { localStorage.clear(); localStorage.setItem('_isApp', '1'); localStorage.setItem('lifeos_token', 'x');
      ['lifeos_tour3_done', 'lifeos_onboarded', 'lifeos_digest_2026-12-24'].forEach(k => localStorage.setItem(k, '1'));
      localStorage.setItem('lifeos_v1', JSON.stringify(Object.assign({ user: { name: 'T', email: 't', id: 't' }, settings: { theme: 'light', name: 'T' }, transactions: [] }, s))); }, start || {});
    d.open = async on => { d.online = !!on; await page.reload(); await page.waitForTimeout(on ? 900 : 600); d.online = false; };
    d.time = () => new Date(clock() - (d.late || 0));
    d.run = async (fn, arg) => { await page.clock.setSystemTime(d.time()); return page.evaluate(fn, arg); };
    d.sync = async () => { d.online = true; await page.clock.setSystemTime(d.time()); await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 100 && _syncBusy; i++) await w(20);
      clearTimeout(_pushTimer); _lastCloudHash = ''; _lastPullOk = 0; await pullFromCloud(); clearTimeout(_pushTimer); if (_isDirty()) await _pushToCloud(); clearTimeout(_pushTimer); }); d.online = false; };
    return d;
  };
  const [A, B] = await Promise.all([dev('A'), dev('B')]);
  await Promise.all([A.open(), B.open()]);
  return { A, B, srv, fails, close: () => Promise.all([A.ctx.close(), B.ctx.close()]) };
}
const DAY = '2026-12-24', acct = { bankAccounts: [{ id: 'b1', bankName: 'One', balance: 1000 }], bankBalanceHistory: [{ id: 'h1', accountId: 'b1', balance: 1000, date: '2026-12-01', note: 'Account added', createdAt: '2026-12-01T06:00:00.000Z' }] };
const quiet = async (name, p) => { const { A, B, srv } = p; await A.sync(); await B.sync(); await A.sync(); const n = srv.pushes; for (let i = 0; i < 3; i++) { await A.sync(); await B.sync(); } is(p, `${name}: no more uploads once both are equal`, srv.pushes - n, 0); };

const CASES = {
  'habit amounts, limits, templates, net worth': async p => {
    const { A, B, srv } = p, see = s => [((s.habitLogs || {}).w || {})['2026-12-24'], (s.settings || {}).dailyCap, (s.txTemplates || []).length, (s.netWorthHistory || []).filter(x => x.date === '2026-12-01').length];
    await A.run(() => { STATE.habits = [{ id: 'w', name: 'Water', icon: '💧', target: 8, unit: 'glasses' }]; STATE.habitLogs = { w: { '2026-12-24': 8 } }; STATE.settings.dailyCap = 250; STATE.txTemplates = [{ name: 'Tea', amount: 20 }]; STATE.netWorthHistory = [{ date: '2026-12-01', value: 100 }]; saveState(); });
    await A.sync(); await B.sync();
    is(p, 'reach the other phone', see(await B.run(() => STATE)), [8, 250, 1, 1]);
    await B.run(() => { STATE.transactions.push({ id: 'b2', type: 'expense', amount: 7, date: '2026-12-03', category: 'Food', description: 'y' }); saveState(); }); await B.sync();
    is(p, 'stay on the server after the other phone uploads', see(srv.state), [8, 250, 1, 1]);
    await A.sync(); await A.run(() => { STATE.settings.dailyCap = 300; STATE.habitLogs.w['2026-12-24'] = 0; STATE.txTemplates.splice(0, 1); saveState(); }); await A.sync(); await B.sync();
    is(p, 'a changed limit, an un-tick and a deleted template arrive', see(await B.run(() => STATE)), [0, 300, 0, 1]);
    await B.run(() => { STATE.settings.theme = 'dark'; saveState(); }); await B.sync(); await A.sync();
    is(p, 'the look (day / night) stays per device', await A.run(() => STATE.settings.theme), 'light');
    await quiet('habits and limits', p);
  },
  'achievements are given once': async p => {
    const { A, B } = p; const xp = await B.run(() => STATE.xp || 0);
    await B.run(() => { STATE.habits = [{ id: 'h', name: 'Walk' }]; STATE.habitCompletions = [{ id: 'c1', habitId: 'h', date: '2026-12-24' }]; checkAchievements(); saveState(); });
    const got = await B.run(() => [STATE.unlockedAchievements.length, STATE.xp]);
    await B.sync(); await B.run(() => { checkAchievements(); saveState(); });
    is(p, 'unlocked list and XP stay the same after a sync', await B.run(() => [STATE.unlockedAchievements.length, STATE.xp]), got);
    if (!(got[0] > 1 && got[1] > xp)) p.fails.push('achievement test did not unlock anything');
    await quiet('achievements', p);
  },
  'assistant chat': async p => {
    const { A, B } = p;
    await B.run(() => { STATE.chatHistory.push({ role: 'user', content: 'from B', time: '10:01', v2: true }); saveState(); }); await B.sync(); await A.sync();
    is(p, 'a question typed on one phone survives', await A.run(() => STATE.chatHistory.map(m => m.content)), ['old', 'from B']);
    await A.run(() => assistantClear()); await A.sync(); await B.sync(); await A.sync();
    is(p, 'Clear chat stays cleared', [await A.run(() => STATE.chatHistory.length), await B.run(() => STATE.chatHistory.length)], [0, 0]);
    await quiet('chat', p);
  },
  'category rules and tag budgets': async p => {
    const { A, B } = p;
    await A.run(() => { STATE.categoryRules['a|b swiggy'] = 'Travel'; STATE.tagBudgets = { trip: 500 }; saveState(); }); await A.sync(); await B.sync();
    is(p, 'the newest rule wins', await B.run(() => [STATE.categoryRules['a|b swiggy'], (STATE.tagBudgets || {}).trip]), ['Travel', 500]);
    await B.run(() => { delete STATE.tagBudgets.trip; saveState(); }); await B.sync(); await A.sync();
    is(p, 'a removed tag budget stays removed', await A.run(() => (STATE.tagBudgets || {}).trip || null), null);
    await quiet('rules', p);
  },
  'the clock of phone B is ten minutes behind': async p => {
    const { A, B } = p; B.late = 600e3;
    await A.run(() => { STATE.transactions = [{ id: 'k1', type: 'expense', amount: 5, date: '2026-12-24', category: 'Food', description: 'Tea' }, { id: 'k2', type: 'expense', amount: 9, date: '2026-12-24', category: 'Food', description: 'Tea' }]; STATE.tagBudgets = { trip: 500, home: 100 }; saveState(); });
    await A.sync(); await B.sync();
    await B.run(() => { STATE.transactions = STATE.transactions.filter(t => t.id !== 'k1'); STATE.transactions[0].amount = 12; delete STATE.tagBudgets.trip; STATE.tagBudgets.home = 200; saveState(); });
    await B.sync(); await A.sync();
    is(p, 'what B changed last counts: deleted, new amount, new budget', await A.run(() => [STATE.transactions.map(t => t.id + ':' + t.amount), STATE.tagBudgets]), [['k2:12'], { home: 200 }]);
    await A.run(() => { STATE.transactions.push({ id: 'k1', type: 'expense', amount: 5, date: '2026-12-24', category: 'Food', description: 'Tea' }); saveState(); }); await A.sync(); await B.sync();
    is(p, 'brought back on A: it is on B again', await B.run(() => STATE.transactions.map(t => t.id).sort()), ['k1', 'k2']);
    await B.run(() => { STATE.transactions = STATE.transactions.filter(t => t.id !== 'k1'); saveState(); }); await B.sync(); await A.sync();
    is(p, 'and deleted once more on B', await A.run(() => STATE.transactions.map(t => t.id)), ['k2']);
    await quiet('clock', p);
  },
  'the same bill is not added by both phones': async p => {
    const { A, B } = p, see = () => [STATE.transactions.filter(t => t.description === 'Rent').length, STATE.bankAccounts[0].balance, STATE.recurring[0].nextDate];
    is(p, 'phone A adds it offline', await A.run(see), [1, 900, '2027-01-24']); is(p, 'phone B adds it offline', await B.run(see), [1, 900, '2027-01-24']);
    await A.sync(); await B.sync(); await A.sync();
    is(p, 'after the sync there is one, charged once (A)', await A.run(see), [1, 900, '2027-01-24']); is(p, '… and on B', await B.run(see), [1, 900, '2027-01-24']);
    await quiet('bills', p);
  },
  'the credit card bill is a transfer, and only one': async p => {
    const { A, B } = p, see = () => [STATE.transactions.length, STATE.bankTransfers.length, STATE.bankAccounts[0].balance, STATE.creditCards[0].outstanding];
    is(p, 'both phones add it offline', [await A.run(see), await B.run(see)], [[0, 1, 900, 400], [0, 1, 900, 400]]);
    await A.sync(); await B.sync(); await A.sync();
    is(p, 'after the sync there is one, paid once', [await A.run(see), await B.run(see)], [[0, 1, 900, 400], [0, 1, 900, 400]]);
    await A.run(() => { ownLearn('Mani', 'bank:b1'); saveState(); }); await A.sync(); await B.sync();
    is(p, 'what you said about a name reaches the other phone', await B.run(() => STATE.ownNames.mani), 'bank:b1');
    await B.run(() => { deleteTransfer(STATE.bankTransfers[0].id); }); await B.sync(); await A.sync();
    is(p, 'deleted on one phone: gone on both, the money is back', [await A.run(see), await B.run(see)], [[0, 0, 1000, 500], [0, 0, 1000, 500]]);
    await quiet('card bill', p);
  },
  'the same payment typed on one phone, imported on the other': async p => {
    const { A, B } = p, put = t => { STATE.transactions.unshift({ id: genId(), type: 'expense', category: 'Food', createdAt: new Date().toISOString(), ...t }); saveState(); }, see = () => [STATE.transactions.length, dupesFound().length, STATE.bankAccounts[0].balance];
    await A.run(put, { description: 'Tea', amount: 20, date: '2026-12-22', time: '10:00' }); await A.run(put, { description: 'Rent', amount: 8000, date: '2026-12-20', time: '10:00' });
    await B.run(put, { description: 'KUMAR S', amount: 20, date: '2026-12-22', via: 'pdf', category: 'Other' }); await B.run(put, { description: 'VELAVAN R', amount: 8000, date: '2026-12-20', via: 'pdf', category: 'Other' }); await A.sync(); await B.sync(); await A.sync();
    is(p, 'both phones ask about the two', [await A.run(see), await B.run(see)], [[4, 2, 1000], [4, 2, 1000]]);
    await A.run(() => { const h = dupesFound().find(h => h.a.amount === 20 || h.b.amount === 20); dupeSay(h.a, h.b, false); saveState(); openDupes(); _dpAll(true); _dpDone(); }); await A.sync(); await B.sync();
    is(p, 'answered on one phone: the other does not ask again', [await A.run(see), await B.run(see), await B.run(() => Object.values(STATE.dupeNames).sort())], [[3, 0, 1000], [3, 0, 1000], ['no', 'no', 'same']]);
    await quiet('duplicates', p);
  },
  'deleted on one phone, brought back on the other': async p => {
    const { A, B } = p, see = () => [STATE.transactions.map(t => t.description).sort(), STATE.bankAccounts[0].balance, (STATE.trash || []).length];
    await A.run(() => [['Tea', 20], ['Petrol', 300]].forEach(([n, a]) => { openTxPad('expense'); Object.assign(_pad, { expr: String(a), notes: n, date: '2026-12-23', source: 'bank:b1', category: 'Food' }); padSave(); })); await A.sync(); await B.sync();
    await B.run(() => delEntries(STATE.transactions.map(t => t.id))); await B.sync(); await A.sync();
    is(p, 'gone on both, and in "Recently deleted" on both', [await A.run(see), await B.run(see)], [[[], 1000, 2], [[], 1000, 2]]);
    await A.run(() => binRestore('bin_' + STATE.trash.find(x => x.t.description === 'Petrol').t.id)); await A.sync(); await B.sync();
    is(p, 'back on both, paid once', [await A.run(see), await B.run(see)], [[['Petrol'], 700, 1], [['Petrol'], 700, 1]]);
    await B.run(() => delEntries(STATE.transactions[0].id)); await B.sync(); await A.sync(); await A.run(() => binEmpty()); await A.sync(); await B.sync();
    is(p, 'deleted again, then the bin is emptied', [await A.run(see), await B.run(see)], [[[], 1000, 0], [[], 1000, 0]]);
    await quiet('bin', p);
  },
  'pausing a bill or deleting it on one phone': async p => {
    const { A, B, srv } = p;
    await A.run(() => { const t = STATE.transactions.find(t => t.description === 'Rent'); if (t) deleteTx(t.id); STATE.recurring[0].enabled = false; saveState(); }); await A.sync(); await B.sync(); await A.sync();
    const rule = () => [STATE.recurring[0].enabled, STATE.transactions.length, STATE.bankAccounts[0].balance];
    is(p, 'phone B had already added it offline: the pause and the delete still win', [await A.run(rule), await B.run(rule)], [[false, 0, 1000], [false, 0, 1000]]);
    await B.run(s => { const st = JSON.parse(localStorage.getItem('lifeos_v1')); localStorage.setItem('lifeos_v1', JSON.stringify(Object.assign(st, JSON.parse(s)))); localStorage.removeItem('lifeos_dirty'); }, JSON.stringify({ transactions: [], deletedIds: [], recurring: BILL.recurring, bankAccounts: acct.bankAccounts, bankBalanceHistory: acct.bankBalanceHistory }));
    await B.open(true); await B.sync(); await A.sync();
    const see = () => [STATE.recurring[0].enabled, STATE.transactions.length, STATE.bankAccounts[0].balance];
    is(p, 'phone B, opened later, respects it', await B.run(see), [false, 0, 1000]); is(p, '… and so does A', await A.run(see), [false, 0, 1000]);
  },
  'the old repeating list, and a server that is asleep': async p => {
    const { A, B } = p, see = () => [STATE.transactions.filter(t => t.description === 'Milk (auto)').length, STATE.recurringTx[0].nextDate];
    await A.sync(); await B.sync(); await A.sync();
    is(p, 'the old list adds one entry, not one per phone', [await A.run(see), await B.run(see)], [[1, '2027-01-24'], [1, '2027-01-24']]);
    await quiet('old list', p);
    await A.run(() => { STATE.recurring = [{ id: 'z', type: 'expense', amount: 5, category: 'Bills', description: 'Late', frequency: 'monthly', nextDate: '2026-12-24', day: 24 }]; saveState(); });
    A.asleep = true; await A.page.reload(); await A.page.waitForTimeout(500); await A.page.clock.fastForward(6500); await A.page.waitForTimeout(200);
    is(p, 'a due bill is added after 6 seconds even if the server never answers', await A.run(() => STATE.transactions.filter(t => t.description === 'Late').length), 1);
  },
  'signing in on a new phone': async p => {
    const { A, B, srv } = p;
    await A.run(() => { Object.assign(STATE.settings, { name: 'Asha', dailyCap: 400, theme: 'light' }); STATE.habitLogs = { w: { '2026-12-24': 3 } }; saveState(); }); await A.sync();
    is(p, 'name, limits, entries and balances come along; the look stays', await B.run(cloud => { _adoptCloud(cloud, DB.defaults()); return [STATE.settings.name, STATE.settings.dailyCap, STATE.settings.theme, STATE.transactions.length, STATE.bankAccounts[0].balance, (STATE.habitLogs || {}).w['2026-12-24']]; }, srv.state), ['Asha', 400, 'amoled', 1, 900, 3]);
  },
  'both phones spend from one account while offline': async p => {
    const { A, B } = p, add = ([n, a, d]) => { openTxPad('expense'); Object.assign(_pad, { expr: String(a), notes: n, date: d, source: 'bank:b1', category: 'Food' }); padSave(); };
    await A.run(add, ['A', 100, '2026-12-22']); await B.run(add, ['B', 50, '2026-12-21']); await A.sync(); await B.sync(); await A.sync();
    is(p, 'both spends count', [await A.run(() => STATE.bankAccounts[0].balance), await B.run(() => STATE.bankAccounts[0].balance)], [850, 850]);
    await B.run(() => deleteTx(STATE.transactions.find(t => t.description === 'A').id)); await B.sync(); await A.sync();
    is(p, 'a delete gives the money back on both', [await A.run(() => STATE.bankAccounts[0].balance), await B.run(() => STATE.bankAccounts[0].balance), await A.run(() => STATE.transactions.length)], [950, 950, 1]);
    await quiet('account', p);
  },
};
const BILL = { ...acct, recurring: [{ id: 'r1', type: 'expense', amount: 100, category: 'Bills', description: 'Rent', source: 'bank:b1', frequency: 'monthly', nextDate: DAY, day: 24, createdAt: '2026-11-24T06:00:00.000Z', _u: 1 }] };
const START = { 'the old repeating list, and a server that is asleep': { recurringTx: [{ id: 'm1', type: 'expense', amount: 30, category: 'Food', description: 'Milk', frequency: 'monthly', nextDate: DAY, _u: 1 }] },
  'achievements are given once': { unlockedAchievements: ['first_tx'], transactions: [{ id: 't1', type: 'expense', amount: 1, date: '2026-12-01', category: 'Food' }] },
  'assistant chat': { chatHistory: [{ role: 'user', content: 'old', time: '9:00', v2: true }] }, 'category rules and tag budgets': { categoryRules: { 'a|b swiggy': 'Food' } },
  'the same payment typed on one phone, imported on the other': acct, 'deleted on one phone, brought back on the other': acct,
  'the same bill is not added by both phones': BILL, 'the credit card bill is a transfer, and only one': { ...BILL, creditCards: [{ id: 'c1', bankName: 'ICICI', lastFour: '1009', outstanding: 500, limit: 1000 }], recurring: [{ ...BILL.recurring[0], description: 'ICICI credit card bill' }] }, 'pausing a bill or deleting it on one phone': BILL, 'signing in on a new phone': { ...BILL, habits: [{ id: 'w', name: 'Water', target: 8 }] }, 'both phones spend from one account while offline': acct };

(async () => {
  const browser = await chromium.launch();
  const names = Object.keys(CASES).filter(n => n.includes(process.env.CASE || ''));
  const one = async n => { let p; const all = []; try { p = await pair(browser, START[n]); await CASES[n](p); } catch (e) { all.push(e.message.split('\n')[0]); }
    if (p) { all.unshift(...p.fails); await p.close(); } fails.push(...all.map(f => `[${n}] ${f}`)); };
  // three cases at a time
  const todo = names.slice(); await Promise.all([1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()); }));
  await browser.close();
  if (fails.length) { console.log(`✗ ${fails.length} sync problem(s), ${checks} checks:\n  - ` + fails.join('\n  - ')); process.exit(1); }
  console.log(`✓ sync is right (${checks} checks, two phones)`);
})();

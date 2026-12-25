// ============================================================
//  tools/date-test.js — dates must be right in India (UTC+5:30), day and night.
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/date-test.js       (needs Node + Playwright)
//  Why it exists (build 751): new Date().toISOString() is the UTC day, so in
//  India repeating entries moved a day early each time, a daily repeat posted
//  the same day 400 times, and entries after midnight got yesterday's date.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = []; let n = 0;
const eq = (name, got, want) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${name}\n      got  ${String(g).slice(0, 160)}\n      want ${w}`); };

async function open(browser, tz, at, state) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], timezoneId: tz, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(40000);
  page.on('dialog', d => d.accept());
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.clock.install({ time: new Date(at) });
  await page.goto(BASE);
  await page.evaluate(s => {
    localStorage.clear(); localStorage.setItem('_isApp', '1');
    ['lifeos_tour3_done', 'lifeos_onboarded'].forEach(k => localStorage.setItem(k, '1'));
    localStorage.setItem('lifeos_v1', JSON.stringify(Object.assign({ user: { name: 'Test', email: 't', id: 't', offline: true }, settings: { theme: 'light' }, transactions: [] }, s)));
  }, state || {});
  await page.reload(); await page.clock.runFor(3000);
  return { page, close: () => ctx.close(), reopen: async () => { await page.reload(); await page.clock.runFor(3000); } };
}
const chain = (page, date, freq, times, day) => page.evaluate(([d, f, k, day]) => { const a = []; for (let i = 0; i < k; i++) a.push(d = _advanceDate(d, f, day)); return a; }, [date, freq, times, day]);

(async () => {
  const browser = await chromium.launch();
  const jobs = [];

  // 1. every repeat type steps correctly, in India and in UTC and in a zone behind UTC
  for (const tz of ['Asia/Kolkata', 'UTC', 'America/New_York']) jobs.push((async () => {
    const { page, close } = await open(browser, tz, '2026-12-24T06:30:00Z');
    eq(`${tz} daily`, await chain(page, '2026-12-30', 'daily', 3), ['2026-12-31', '2027-01-01', '2027-01-02']);
    eq(`${tz} weekly`, await chain(page, '2026-12-21', 'weekly', 2), ['2026-12-28', '2027-01-04']);
    eq(`${tz} monthly on the 5th`, await chain(page, '2026-12-05', 'monthly', 4), ['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05']);
    eq(`${tz} monthly on the 31st stays at month end`, await chain(page, '2027-01-31', 'monthly', 4, 31), ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
    eq(`${tz} other steps`, await page.evaluate(() => ['2monthly', '3monthly', '6monthly', 'yearly', '2yearly', '3yearly', '5yearly', '10yearly'].map(f => _advanceDate('2026-12-05', f))),
      ['2027-02-05', '2027-03-05', '2027-06-05', '2027-12-05', '2028-12-05', '2029-12-05', '2031-12-05', '2036-12-05']);
    eq(`${tz} 29 Feb yearly`, await chain(page, '2028-02-29', 'yearly', 4, 29), ['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
    await close();
  })());

  // 2. a daily repeat posts once per day, however often the app is opened; unknown repeats never loop
  jobs.push((async () => {
    const a = await open(browser, 'Asia/Kolkata', '2026-12-24T06:30:00Z', {
      bankAccounts: [{ id: 'b1', bankName: 'Bank', balance: 1000 }],
      recurring: [{ id: 'r1', type: 'expense', amount: 20, category: 'Food', description: 'Tea', source: 'bank:b1', frequency: 'daily', nextDate: '2026-12-22' },
        { id: 'r2', type: 'expense', amount: 7, category: 'Bills', description: 'Odd', frequency: 'sometimes', nextDate: '2026-12-22' }] });
    const look = () => a.page.evaluate(() => ({ tea: STATE.transactions.filter(t => t.description === 'Tea').map(t => t.date).sort(), odd: STATE.transactions.filter(t => t.description === 'Odd').length, next: STATE.recurring[0].nextDate, bank: STATE.bankAccounts[0].balance }));
    const want = { tea: ['2026-12-22', '2026-12-23', '2026-12-24'], odd: 0, next: '2026-12-25', bank: 940 };
    eq('daily repeat, app opened once', await look(), want);
    await a.reopen(); eq('daily repeat, app opened again the same day', await look(), want);
    await a.close();
  })());

  // 3. old "Manage recurring" list: a daily repeat must not freeze the app
  jobs.push((async () => {
    const a = await open(browser, 'Asia/Kolkata', '2026-12-24T06:30:00Z');
    const r = await Promise.race([
      a.page.evaluate(() => { STATE.recurringTx = [{ id: 'x', type: 'expense', amount: 5, category: 'Food', description: 'Milk', frequency: 'daily', nextDate: '2026-12-23' }]; processRecurringTransactions(); return STATE.transactions.length; }),
      new Promise(res => setTimeout(() => res('frozen'), 8000))]);
    eq('old recurring list with a daily repeat', r, 2);
    if (r !== 'frozen') await a.close();
  })());

  // 4. after midnight in India (01:30 on 25 Dec = 20:00 UTC on 24 Dec): everything says the 25th
  jobs.push((async () => {
    const a = await open(browser, 'Asia/Kolkata', '2026-12-24T20:00:00Z', {
      transactions: [{ id: 't1', type: 'expense', amount: 90, date: '2026-12-25', category: 'Food', description: 'Night tea' }, { id: 't2', type: 'expense', amount: 110, date: '2026-12-01', category: 'Food', description: 'First of the month' }, { id: 't3', type: 'expense', amount: 100, date: '2026-11-30', category: 'Food', description: 'Last month' }],
      habits: [{ id: 'h1', name: 'Walk' }], streak: 4, lastActive: '2026-12-24' });
    eq('01:30 at night: today()', await a.page.evaluate(() => today()), '2026-12-25');
    eq('01:30 at night: date on the add screen', await a.page.evaluate(() => { openTxPad('expense'); return _pad.date; }), '2026-12-25');
    eq('01:30 at night: habit tick is saved on the 25th', await a.page.evaluate(() => { try { padClose(); } catch (_) {} toggleHabit('h1'); return STATE.habitCompletions.map(c => c.date); }), ['2026-12-25']);
    eq('01:30 at night: day streak goes up, not back to 1', await a.page.evaluate(() => [STATE.streak, STATE.lastActive]), [5, '2026-12-25']);
    eq('month comparison uses the 1st to the last day', await a.page.evaluate(() => buildPeriodComparisonChips('month').expenseChip.replace(/<[^>]+>/g, '')), '↑ 100% vs prev');
    await a.close();
  })());

  // 5. bank CSV dates are day-first and keep their day
  jobs.push((async () => {
    const a = await open(browser, 'Asia/Kolkata', '2026-12-24T06:30:00Z');
    eq('CSV dates', await a.page.evaluate(() => ['05 Jan 2025', '05/01/2025', '5-1-25', '2025-01-05', 'Jan 05, 2025', '05-Jan-2025', '05-Jan-25'].map(_parseCsvDate)), Array(7).fill('2025-01-05'));
    await a.close();
  })());

  const res = await Promise.allSettled(jobs);
  res.forEach(r => { if (r.status === 'rejected') fails.push('could not run: ' + String(r.reason && r.reason.message).split('\n')[0]); });
  if (fails.length) { console.log(`✗ ${fails.length} date problem(s), ${n} checks:\n  - ` + fails.join('\n  - ')); process.exit(1); }
  console.log(`✓ dates are right (${n} checks: India, UTC and New York, day and night)`);
  process.exit(0);
})();

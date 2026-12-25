// ============================================================
//  tools/debt-test.js — is the debt-free plan right for every kind of loan?
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/debt-test.js      (needs Node + Playwright)
//  Why it exists (build 757): hand loans and gold loans got an invented EMI and
//  an invented "Free by" date, and a renewed gold loan was shown as "Fully paid".
//  All names and numbers here are made up. The clock stands on 25 Dec 2026.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = []; let n = 0;
const ok = (name, good, info) => { n++; if (!good) fails.push(name + (info === undefined ? '' : `\n      ${String(info).slice(0, 400)}`)); };
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); ok(name, g === w, `got  ${g}\n      want ${w}`); };

// Months before 25 Dec 2026
const ago = m => new Date(Date.UTC(2026, 11 - m, 25)).toISOString().slice(0, 10);
const L = (id, o) => ({ id, name: id, type: 'Other', lender: '', principal: 0, outstanding: 0, emi: 0, interestRate: 0, interestPeriod: 'year', repayType: 'emi', autoCalc: false, emiDate: 0, tenure: 0, startDate: '', notes: '', ...o });
const BIKE = L('Bike', { type: 'Car Loan', principal: 120000, outstanding: 78000, emi: 4200, interestRate: 11, emiDate: 5, tenure: 36, startDate: ago(14) });
const GOLD = L('Gold', { type: 'Gold Loan', principal: 100000, outstanding: 100000, interestRate: 9, repayType: 'bullet', tenure: 12, startDate: ago(8) });
const HAND = L('Hand', { type: 'Money Borrowed', principal: 50000, outstanding: 50000, interestRate: 2, interestPeriod: 'month', repayType: 'interest-only', startDate: ago(20) });
const FRIEND = L('Friend', { type: 'Money Borrowed', principal: 20000, outstanding: 20000, interestPeriod: 'none' });

async function open(browser, loans, kind = 'app', more = {}, width = 0) {
  const phone = kind === 'app', dev = phone ? devices['Pixel 7'] : { viewport: { width: 1400, height: 900 } };
  const ctx = await browser.newContext({ ...dev, ...(width ? { viewport: { width, height: 850 } } : {}), serviceWorkers: 'block', timezoneId: 'Asia/Kolkata' });
  const page = await ctx.newPage(); page.setDefaultNavigationTimeout(40000);
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+05:30'));
  page.on('dialog', d => d.accept()); page.on('pageerror', e => ok('no script error', /onrender|Failed to fetch/.test(e.message), e.message));
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, r => r.abort());
  const st = { user: { name: 'Arun Prakash', email: 't', id: 't', offline: true }, settings: { theme: 'light' }, transactions: [], recurring: [], loans, ...more };
  await page.addInitScript(([st, kind]) => {
    if (localStorage.getItem('lifeos_v1')) return;
    if (kind === 'app') localStorage.setItem('_isApp', '1'); if (kind === 'classic') localStorage.setItem('lifeos_web_layout', 'classic');
    ['lifeos_tour3_done', 'lifeos_onboarded', 'lifeos_digest_2026-12-25'].forEach(k => localStorage.setItem(k, '1'));
    localStorage.setItem('lifeos_v1', JSON.stringify(st));
  }, [st, kind]);
  await page.goto(BASE); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user);
  return { page, ev: (f, a) => page.evaluate(f, a), close: () => ctx.close() };
}

// The plan again, written another way: principal and grown interest are two separate piles, and every rupee is booked.
function second(F, extra, order, lumps) {
  const X = F.map(f => ({ ...f, P: f.p, G: f.g, done: 0, int: f.g })), steady = X.reduce((s, x) => s + (x.k === 'emi' ? x.emi : x.p * x.r), 0);
  const rank = [...X].sort(order === 'small' ? (a, b) => a.p + a.g - b.p - b.g || b.r - a.r : (a, b) => b.r - a.r || a.p + a.g - b.p - b.g);
  let m = 0;
  while (m < 600 && X.some(x => !x.done)) {
    m++; let money = steady + extra + (lumps[m] || 0) + X.reduce((s, x) => s + (m <= x.left ? x.g / x.left : 0), 0);
    for (const x of X) {
      if (x.done) continue;
      const i = x.P * x.r; x.int += i; let pay = x.k === 'emi' ? Math.min(x.emi, x.P + i) : i + (m <= x.left ? Math.min(x.G, x.g / x.left) : 0);
      money -= pay; pay -= i; const g = Math.min(x.G, Math.max(0, pay)); x.G -= g; x.P -= pay - g;
    }
    for (const x of rank) { if (x.done || money <= 0) continue; const g = Math.min(x.G, money); x.G -= g; money -= g; const p = Math.min(x.P, money); x.P -= p; money -= p; }
    for (const x of X) if (!x.done && x.P + x.G < 0.5) { x.done = m; x.P = x.G = 0; }
  }
  const never = X.some(x => !x.done);
  return { never, months: never ? 0 : m, done: Object.fromEntries(X.map(x => [x.id, never ? 0 : x.done])), interest: never ? 0 : X.reduce((s, x) => s + x.int, 0) };
}
// Made-up loans: first the facts, then the record the app would have saved
function invent(seed) {
  let s = seed; const R = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const I = (a, b) => a + Math.floor(R() * (b - a + 1)), of = l => l[I(0, l.length - 1)], F = [], loans = [];
  for (let i = 0, c = I(1, 7); i < c; i++) {
    const id = 'x' + i, k = of(['emi', 'month', 'end', 'free']), p = I(10, 800) * 500, per = of(['year', 'month']), rate = per === 'month' ? of([1, 1.5, 2, 3]) : I(6, 24), r = k === 'free' ? 0 : rate * (per === 'month' ? 12 : 1) / 1200;
    if (k === 'emi') { const emi = Math.ceil(p * r + p / I(6, 60)) + 2; F.push({ id, k, p, g: 0, r, emi, left: 0 }); loans.push(L(id, { principal: p * 2, outstanding: p, emi, interestRate: rate, interestPeriod: per })); continue; }
    if (k !== 'end') { F.push({ id, k, p, g: 0, r, left: 0 }); loans.push(L(id, { principal: p, outstanding: p, interestRate: k === 'free' ? 0 : rate, interestPeriod: k === 'free' ? 'none' : per, repayType: of(k === 'free' ? ['emi', 'bullet'] : ['interest-only', 'emi']) })); continue; }
    const t = of([6, 12, 24, 36]), ago_ = I(0, 40), since = ago_ % t || (ago_ ? t - 1 : 0), left = t - since, auto = R() < 0.5 && ago_ % t > 0;
    F.push({ id, k, p, r, left, g: auto ? Math.round(p * (1 + r * since)) - p : p * r * since });
    loans.push(L(id, { type: 'Gold Loan', principal: p, outstanding: auto ? 0 : p, interestRate: rate, interestPeriod: per, repayType: 'bullet', tenure: t === 12 && R() < 0.5 ? 0 : t, startDate: ago(ago_), autoCalc: auto }));
    if (auto) loans[loans.length - 1].tenure = t;
  }
  const lumps = [], by = {}; for (let i = I(0, 2); i > 0; i--) { const m = I(1, 24), amt = I(5, 100) * 1000; by[m] = (by[m] || 0) + amt; lumps.push({ amt, ym: new Date(Date.UTC(2026, 11 + m, 1)).toISOString().slice(0, 7) }); }
  return { F, loans, cfg: { extra: of([0, 0, 500, 2000, 5000, 15000]), order: of(['rate', 'small']), lumps }, by };
}

const CASES = {
  async maths(browser) {
    const { ev, close } = await open(browser, []);
    const of = l => ev(l => { const d = debtOf(l); return [d.kind, Math.round(d.steady), Math.round(d.ask), d.due && [d.due.date, d.due.left, Math.round(d.due.amount)]]; }, l);
    eq('EMI loan', await of(BIKE), ['emi', 4200, 4200, null]);
    eq('hand loan: interest every month', await of(HAND), ['month', 1000, 1000, null]);
    eq('gold loan: 8 months gone, ₹9,000 due in 4 months', await of(GOLD), ['end', 750, 2250, ['2027-04-25', 4, 9000]]);
    eq('money from a friend asks for nothing', await of(FRIEND), ['free', 0, 0, null]);
    eq('gold loan saved with "EMI" and no EMI is still a gold loan', await of({ ...GOLD, repayType: 'emi' }), ['end', 750, 2250, ['2027-04-25', 4, 9000]]);
    eq('no start date: no due date, the rest works', await of({ ...GOLD, startDate: '' }), ['end', 750, 750, null]);
    eq('renewed twice: the date is the next one', await of({ ...GOLD, startDate: ago(27) }), ['end', 750, 1000, ['2027-09-25', 9, 9000]]);
    eq('due today', await of({ ...GOLD, startDate: ago(12) }), ['end', 750, 9000, ['2026-12-25', 1, 9000]]);
    eq('a 3-year term', await of({ ...GOLD, tenure: 36, startDate: ago(24) }), ['end', 750, 2250, ['2027-12-25', 12, 27000]]);
    eq('EMI smaller than the interest: asks for the interest', await of({ ...BIKE, emi: 500 }), ['month', 715, 715, null]);
    eq('EMI without interest', await of({ ...BIKE, interestRate: 0, repayType: 'interest-only' }), ['emi', 4200, 4200, null]);
    eq('last EMI is only what is left', (await of({ ...BIKE, outstanding: 1000 })).slice(0, 3), ['emi', 4200, 1009]);

    const out = l => ev(l => _loanOutstanding(l), l);
    eq('auto-calculate: a gold loan is not gone after its term', await out({ ...GOLD, autoCalc: true, startDate: ago(15) }), 102250);
    eq('auto-calculate: before the term as before', await out({ ...GOLD, autoCalc: true }), 106000);
    eq('auto-calculate: a hand loan stays until you pay it back', await out({ ...HAND, autoCalc: true, tenure: 12 }), 50000);
    eq('auto-calculate: an EMI loan still goes down by itself', await out({ ...BIKE, autoCalc: true }) < 90000, true);
    eq('interest that is already in the amount is not counted twice', await of({ ...GOLD, autoCalc: true }), ['end', 750, 2250, ['2027-04-25', 4, 9000]]);

    const plan = (loans, cfg) => ev(([loans, cfg]) => { STATE.loans = loans; const P = debtPlan({ extra: 0, order: 'rate', lumps: [], ...cfg }); return { never: P.never, months: P.months, interest: P.interest, done: Object.fromEntries(P.loans.map(d => [d.id, P.never ? 0 : d.done])), books: P.loans.every(d => P.never || Math.abs(d.paid - d.base - d.interest) < 1), line: P.line, ask: P.ask, out: P.out }; }, [loans, cfg]);
    const one = await plan([BIKE]), alone = await ev(l => { const s = _amortizeSchedule(78000, 11, 4200, 0, 0); return [s.months, Math.round(s.totalInterest)]; });
    eq('one EMI loan: the same as its own table', [one.months, Math.round(one.interest)], alone);
    // 50,000 at 2% a month with 12,000 a month: n = −ln(1 − 50,000·2% / 12,000) / ln(1.02) = 4.39… → 5
    eq('hand loan with ₹11,000 extra: the formula', (await plan([HAND], { extra: 11000 })).months, Math.ceil(-Math.log(1 - 50000 * .02 / 12000) / Math.log(1.02)));
    eq('only interest and no extra: no date', (({ never, months }) => [never, months])(await plan([HAND, GOLD])), [true, 0]);
    eq('no date, but the amount owed stays right', (({ line, out }) => [Math.round(line[0]), out])(await plan([HAND, GOLD])), [150000, 150000]);
    const roll = await plan([BIKE, HAND, GOLD, FRIEND]); eq('when the EMI ends, its money clears the rest', [roll.never, roll.done.Bike < roll.done.Hand && roll.done.Hand < roll.done.Gold], [false, true]);
    eq('highest interest first / smallest first', [(await plan([BIKE, HAND, GOLD, FRIEND], { extra: 5000 })).done, (await plan([BIKE, HAND, GOLD, FRIEND], { extra: 5000, order: 'small' })).done].map(d => Object.entries(d).sort((a, b) => a[1] - b[1]).map(x => x[0])[0]), ['Hand', 'Friend']);
    const l0 = await plan([HAND], { extra: 1000 }), l1 = await plan([HAND], { extra: 1000, lumps: [{ amt: 30000, ym: '2027-03' }] }), l2 = await plan([HAND], { extra: 1000, lumps: [{ amt: 30000, ym: '2026-01' }] });
    eq('one-time money helps, money from the past does not count', [l1.months < l0.months, l2.months === l0.months], [true, true]);
    eq('one-time money of this month counts now', (await plan([HAND], { lumps: [{ amt: 50000, ym: '2026-12' }] })).months, 1);
    eq('nothing owed', (({ never, months, ask }) => [never, months, ask])(await plan([{ ...BIKE, outstanding: 0 }])), [false, 0, 0]);
    eq('net-worth projection: gold and hand loans stay, the EMI loan ends', await ev(l => [0, 12, 60].map(m => Math.round(l.reduce((s, x) => s + debtLeftAfter(x, m), 0))), [BIKE, HAND, GOLD]), [228000, await ev(() => 150000 + Math.round(_amortizeSchedule(78000, 11, 4200, 0, 0).rows[11].balance)), 150000]);

    // 400 sets of invented loans, calculated twice
    const sets = Array.from({ length: 400 }, (_, i) => invent(i + 1));
    const got = await ev(S => S.map(({ loans, cfg }) => { STATE.loans = loans; const P = debtPlan(cfg), Q = debtPlan({ ...cfg, extra: cfg.extra + 1000 }), low = debtPlan({ ...cfg, order: 'rate' }), sm = debtPlan({ ...cfg, order: 'small' });
      return { never: P.never, months: P.months, interest: P.interest, done: Object.fromEntries(P.loans.map(d => [d.id, P.never ? 0 : d.done])), paid: P.never || P.loans.every(d => Math.abs(d.paid - d.base - d.interest) < 1), sooner: P.never || (!Q.never && Q.months <= P.months && Q.interest <= P.interest + 1), up: P.line.some((v, i) => i && v > P.line[i - 1] + 1 + (i === 1 ? P.loans.reduce((s, d) => s + d.grown, 0) : 0)), cheap: low.never ? sm.never : sm.never || low.interest - sm.interest }; }), sets.map(({ loans, cfg }) => ({ loans, cfg })));
    const bad = { same: [], paid: [], sooner: [], up: [], cheap: [] };
    sets.forEach((x, i) => { const g = got[i], w = second(x.F, x.cfg.extra, x.cfg.order, x.by);
      if (g.never !== w.never || g.months !== w.months || Math.abs(g.interest - w.interest) > 2 || JSON.stringify(g.done) !== JSON.stringify(Object.fromEntries(Object.keys(g.done).map(k => [k, w.done[k]])))) bad.same.push([i + 1, g.months, w.months, Math.round(g.interest), Math.round(w.interest)]);
      if (!g.paid) bad.paid.push(i + 1); if (!g.sooner) bad.sooner.push(i + 1); if (g.up) bad.up.push(i + 1); if (g.cheap === false || (g.cheap > 1 && !x.F.some(f => f.g))) bad.cheap.push([i + 1, Math.round(g.cheap)]); });
    eq('400 sets: both calculations agree', bad.same, []);
    eq('400 sets: paid = borrowed + interest', bad.paid, []);
    eq('400 sets: more extra is never later or dearer', bad.sooner, []);
    eq('400 sets: what you owe never goes up', bad.up, []);
    eq('400 sets: "highest interest" is never dearer than "smallest"', bad.cheap, []);
    ok('the sets are a good mix', sets.filter((x, i) => got[i].never).length > 20 && got.filter(g => g.months > 60).length > 20, sets.filter((x, i) => got[i].never).length + ' without a date');
    await close();
  },

  async dates(browser) {
    const { ev, page, close } = await open(browser, [BIKE, GOLD, HAND, FRIEND, { ...BIKE, id: 'Old', name: 'Old', outstanding: 0 }]);
    const up = d => ev(d => _upcomingItems(d).map(i => [i.date, i.name, i.amount]), d);
    eq('Bills & Due: the EMI date you typed, hand loan interest, no paid loans', await up(60), [['2026-12-25', 'Hand interest', 1000], ['2027-01-05', 'Bike EMI', 4200]]);
    eq('Bills & Due: the gold loan shows up when its date is near', (await up(130)).find(x => /Gold/.test(x[1])), ['2027-04-25', 'Gold interest', 9000]);
    eq('a repeating bill of the same amount is not listed twice', await ev(() => { STATE.recurring = [{ id: 'r', type: 'expense', amount: 4200, description: 'Bike', category: 'EMI', frequency: 'monthly', nextDate: '2027-01-05', enabled: true }]; const r = _upcomingItems(60).filter(i => i.amount === 4200).length; STATE.recurring = []; return r; }), 1);
    eq('forecast: every month', await ev(() => cashForecast(90).upcoming.map(e => [e.d, e.v, e.label]).filter(x => !/Hand/.test(x[2]))), [['2027-01-05', -4200, 'Bike EMI'], ['2027-02-05', -4200, 'Bike EMI'], ['2027-03-05', -4200, 'Bike EMI']]);
    eq('Renewals: the day to pay the interest and renew', await ev(() => _renewalItems().map(i => [i.date, i.name, i.kind])), [['2027-04-25', 'Gold', 'Pay ₹9,000 interest and renew']]);
    eq('health score and assistant count the interest too', await ev(() => Math.round(debtMonthly())), 5950);
    eq('Check my data: a loan paid back in parts is not a mistake, a missing digit is', await ev(l => { STATE.loans = [{ ...l, outstanding: 5000 }, { ...l, id: 'z', outstanding: 500000 }]; return dataCheckItems().filter(i => /^loan/.test(i.key)).length; }, HAND), 1);
    await page.clock.setFixedTime(new Date('2027-01-31T10:00:00+05:30'));
    eq('on the 31st the months are right too', await ev(() => [debtDate(0), debtDate(1), debtDate(2), debtDate(13)]), ['Jan 2027', 'Feb 2027', 'Mar 2027', 'Feb 2028']);
    await close();
  },

  async phone(browser) {
    const { ev, page, close } = await open(browser, [BIKE, GOLD, HAND, FRIEND], 'app', { creditCards: [{ id: 'c1', bankName: 'ICICI', lastFour: '1009', outstanding: 12000, limit: 100000 }] });
    const t = s => ev(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim(), s), date = () => t('#dpx-date');
    await ev(() => { navigate('investments'); invSetView('liabilities'); });
    eq('Assets: no invented dates', await ev(() => [...document.querySelectorAll('.pk-list .as-row')].map(r => r.innerText.replace(/\s+/g, ' ')).filter(x => /Hand|Gold/.test(x)).map(x => /interest (a month|on 25 Apr)/.test(x))), [true, true]);
    await page.click('.df-go'); eq('the card opens the page', await ev(() => currentPage), 'debt-plan');
    const d0 = await date(); eq('Assets and the plan show the same date', d0, await ev(() => debtDate(debtPlan().months)));
    eq('what to pay this month', await ev(() => [...document.querySelectorAll('#dpx-month .pk-row')].map(r => r.innerText.replace(/\s+/g, ' '))), ['Bike EMI · day 5 of the month ₹4,200', 'Gold Keep ready: ₹9,000 interest on 25 Apr 2027 ₹2,250', 'Hand Interest for this month ₹1,000']);
    await page.click('.dpx-ctl .ldx-chips button[data-v="5000"]');
    eq('an extra: sooner, and it says how much', [await date() !== d0, /sooner and ₹[\d,]+ less interest/.test(await t('#dpx-res')), await page.inputValue('#dpx-in')], [true, true, '5000']);
    eq('the extra goes to the dearest loan', await t('#dpx-month .dpx-x'), 'Your extra Goes to Hand ₹5,000');
    eq('it is saved and goes to your other devices', await ev(() => [STATE.settings.debtPlan.extra, _syncValues(STATE).has('settings\u001fdebtPlan')]), [5000, true]);
    await page.click('.dpx-ord button[data-o="small"]'); eq('smallest first', [await t('#dpx-month .dpx-x'), await ev(() => STATE.settings.debtPlan.order)], ['Your extra Goes to Friend ₹5,000', 'small']);
    await page.fill('#dpx-in', '7350'); eq('type any amount', await ev(() => [debtDate(debtPlan(_dbt).months) === document.getElementById('dpx-date').textContent, document.getElementById('dpx-range').value]), [true, '7500']);
    await page.press('#dpx-in', 'Tab'); eq('typed amount is saved as typed', await ev(() => STATE.settings.debtPlan.extra), 7350);
    const b = await page.locator('#dpx-range').boundingBox(); await page.locator('#dpx-range').click({ position: { x: b.width * .5, y: b.height / 2 } });
    eq('the slider', await ev(() => STATE.settings.debtPlan.extra), 10000);
    // one-time money
    await page.click('.dpx-lumps .add'); await page.fill('#dpl-amt', '30000'); await page.selectOption('#dpl-ym', '2027-04'); await page.click('.modal-actions .btn-primary');
    eq('one-time money is added', [await t('.dpx-lumps button'), await ev(() => STATE.settings.debtPlan.lumps)], ['₹30,000 Apr 2027', [{ amt: 30000, ym: '2027-04' }]]);
    await page.click('.dpx-lumps button'); await page.click('.modal-actions .btn-secondary'); eq('and removed', await ev(() => STATE.settings.debtPlan.lumps), []);
    await page.reload(); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user); await ev(() => navigate('debt-plan')); eq('after a restart your answers are there', [await page.inputValue('#dpx-in'), await ev(() => document.querySelector('.dpx-ord .on').dataset.o)], ['10000', 'small']);
    // from the loan and back
    await page.click('.dpx-st:has-text("Hand")'); eq('a step opens the loan', await ev(() => [currentPage, document.querySelector('.pk-ht h1').innerText]), ['loan-detail', 'Hand']);
    eq('hand loan: what it asks for, no invented EMI', await ev(() => [...document.querySelectorAll('.as-tile')].map(x => x.innerText.replace(/\s+/g, ' '))).then(l => [l[0], l.some(x => /EMI/.test(x))]), ['Interest a month ₹1,000 the loan amount stays', false]);
    await page.fill('#ld-lump', '20000'); eq('paying a part back: the new interest', /₹600 a month, not ₹1,000/.test(await t('#ldx-res')), true);
    await page.click('#ldx-apply'); eq('and it is taken off', await ev(() => STATE.loans.find(l => l.id === 'Hand').outstanding), 30000);
    await page.click('.as-tile:has-text("Cleared by")'); eq('the tile opens the plan', await ev(() => currentPage), 'debt-plan');
    // editing a loan from here stays here
    await ev(() => { STATE.loans.find(l => l.id === 'Bike').emi = 300; navigate('debt-plan', true); });
    eq('an EMI that is too small is shown', /less than the interest/.test(await t('.dpx-chk')), true);
    await page.click('.dpx-chk'); await page.fill('#ln-emi', '4200'); await page.click('.modal-actions .btn-primary'); await page.waitForTimeout(50);
    eq('after the fix you are still on the plan', await ev(() => [currentPage, !!document.querySelector('.dpx-chk')]), ['debt-plan', false]);
    await ev(() => { STATE.loans = STATE.loans.filter(l => /Hand|Gold/.test(l.id)); STATE.settings.debtPlan = null; navigate('debt-plan', true); });
    eq('only interest: no date, and the way out', [await date(), /With ₹1,000 extra a month you are free by/.test(await t('#dpx-res')), await t('#dpx-chart')], ['No date yet', true, '']);
    await ev(() => { STATE.loans = []; navigate('debt-plan', true); }); eq('no loans', /No loans/.test(await t('.pk-empty')), true);
    eq('search finds the page', await ev(() => { const r = PALETTE_COMMANDS.find(i => /debt-free plan/i.test(i.label)); navigate('goals'); r.fn(); return currentPage; }), 'debt-plan');
    await close();
  },

  // The page is easy to read and to hit on small and big screens, Day and Night
  async look(browser) {
    await Promise.all([[320, 'app', 'light'], [390, 'app', 'dark'], [0, 'desk', 'light'], [0, 'desk', 'dark']].map(async ([w, kind, theme]) => {
      const { ev, page, close } = await open(browser, [BIKE, { ...GOLD, name: 'A very long name of a gold loan at the co-operative bank' }, HAND, FRIEND], kind, { settings: { theme, debtPlan: { extra: 5000, order: 'rate', lumps: [{ amt: 50000, ym: '2027-04' }] } } }, w);
      await ev(() => navigate('debt-plan')); await page.waitForTimeout(500);
      const r = await ev(() => { const z = +getComputedStyle(document.documentElement).zoom || 1, small = [], tiny = [], cut = [], root = document.querySelector('.dpx');
        root.querySelectorAll('button, summary, input').forEach(b => { const q = b.getBoundingClientRect(); if (q.height && q.height < 39.5 && !b.closest('.pk-head')) small.push(b.innerText.slice(0, 20) + ' ' + Math.round(q.height)); });
        root.querySelectorAll('*').forEach(e => { if (![...e.childNodes].some(c => c.nodeType === 3 && c.data.trim())) return; const q = e.getBoundingClientRect(); if (parseFloat(getComputedStyle(e).fontSize) < 12) tiny.push(e.innerText.slice(0, 20)); if (q.right > innerWidth + 1 || q.left < -1) cut.push(e.innerText.slice(0, 20)); });
        return { small, tiny, cut, wide: document.documentElement.scrollWidth > innerWidth + 1 }; });
      eq(`${kind} ${w || 1400} ${theme}: big buttons, readable text, nothing cut`, r, { small: [], tiny: [], cut: [], wide: false });
      await close();
    }));
  },

  async classic(browser) {
    const { ev, page, close } = await open(browser, [BIKE, GOLD, HAND], 'classic');
    await ev(() => navigate('debt-plan')); await page.waitForTimeout(400); eq('classic web has no such page: it opens Assets', await ev(() => [currentPage, !!document.querySelector('#page-container .page-title, #page-container h1, #page-container .card')]), ['investments', true]);
    await ev(() => openDebtPlanner()); eq('and keeps its own planner', await page.locator('#dp-debt').count(), 1);
    await close();
  },
};

(async () => {
  const browser = await chromium.launch(), only = (process.env.CASE || '').split(',').filter(Boolean);
  await Promise.all(Object.entries(CASES).filter(([k]) => !only.length || only.includes(k)).map(async ([k, f]) => { try { await f(browser); } catch (e) { fails.push(`${k}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } }));
  await browser.close();
  console.log(fails.length ? `✗ ${fails.length} problems in ${n} checks\n  - ${fails.join('\n  - ')}` : `OK: ${n} debt plan checks passed`);
  process.exit(fails.length ? 1 : 0);
})();

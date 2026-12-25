// ============================================================
//  tools/select-test.js — choose, swipe, sort and delete entries (js/select.js), with real
//  finger touches: nothing moves on the page, every change can be undone, and the balances
//  of the accounts are right after each step and after each Undo.
//  Runs on GitHub after every push, next to smoke-test.js.
//  Run it yourself:  python -m http.server 3333   (in the project folder)
//                    node tools/select-test.js      (needs Node + Playwright)
//  Why it exists (build 756): selecting changed the whole page, the row buttons were 30 px,
//  "delete selected" did not give the money back to the account and could not be undone.
//  All names and numbers here are made up.
// ============================================================
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:3333/index.html';
const fails = [], names = []; let n = 0;
setTimeout(() => { console.log(`❌ stopped: still not done after 2 minutes. The last checks were: ${names.slice(-10).join(' · ')}${fails.length ? '\n   - ' + fails.join('\n   - ') : ''}`); process.exit(1); }, 120000).unref();
const eq = (name, got, want) => { n++; names.push(name); const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) fails.push(`${name}\n      got  ${String(g).slice(0, 300)}\n      want ${String(w).slice(0, 300)}`); };
const day = back => new Date(Date.now() + 5.5 * 3600e3 - back * 864e5).toISOString().slice(0, 10);

// ICICI 50,000 · SBI 20,000 · card 12,000 · cash 1,500 were typed 40 days ago; `link` = entries that moved a balance since then
const seed = () => {
  const old = day(40), at = old + 'T01:00:00.000Z', H = (id, k, v) => ({ id: 'h' + id, [k]: id, date: old, createdAt: at, ...v });
  const E = (id, description, amount, back, category, o = {}) => ({ id, type: 'expense', description, amount, date: day(back), time: `1${id.charCodeAt(1) % 10}:0${id.length}`, category, icon: '💳', source: '', createdAt: new Date(Date.now() - back * 864e5 - id.charCodeAt(1) * 6e4).toISOString(), ...o });
  return {
    user: { name: 'Arun Prakash', email: 't', id: 't', offline: true }, settings: { theme: 'light', recPeriod: 'all' },
    bankAccounts: [{ id: 'b1', bankName: 'ICICI', lastFour: '4321', balance: 50000 }, { id: 'b2', bankName: 'SBI', lastFour: '8765', balance: 20000 }],
    creditCards: [{ id: 'c1', bankName: 'ICICI', lastFour: '1009', outstanding: 12000, limit: 100000 }], cashAccounts: [{ id: 'k1', name: 'Cash', balance: 1500 }],
    bankBalanceHistory: [H('b1', 'accountId', { balance: 50000, prevBalance: 0 }), H('b2', 'accountId', { balance: 20000, prevBalance: 0 })], creditCardHistory: [], cashBalanceHistory: [],
    transactions: [
      E('e1', 'KFC', 412, 0, 'Other', { source: 'bank:b1' }), E('e2', 'Tea', 20, 0, 'Food'), E('e3', 'Trends', 1299, 0, 'Other', { source: 'card:c1' }),
      E('e4', 'Salary', 52000, 1, 'Salary', { type: 'income', source: 'bank:b1' }), E('e5', 'Max', 1850, 1, 'Food', { source: 'bank:b2' }), E('e6', 'KUMAR S', 500, 1, 'Other'),
      E('e7', 'KFC', 380, 2, 'Other', { via: 'pdf', time: undefined, source: 'bank:b1' }), E('e8', 'Movie', 420, 2, 'Entertainment', { tag: 'Goa trip' }), E('e9', 'ARUN PRAKASH', 1500, 3, 'Other'),
      ...Array.from({ length: 12 }, (_, i) => E('f' + i, 'Milk', 30, 4 + i, 'Groceries')),
    ],
  };
};

async function open(browser, kind = 'app') {
  const ctx = await browser.newContext(kind === 'app' ? { ...devices['Pixel 7'], timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' } : { viewport: { width: 1300, height: 900 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.setDefaultNavigationTimeout(40000);
  page.on('pageerror', e => fails.push(kind + ': script error: ' + e.message.split('\n')[0]));
  page.on('dialog', d => { fails.push(kind + ': a browser pop-up came: ' + d.message()); d.accept(); });
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.goto(BASE);
  await page.evaluate(([s, kind]) => {
    localStorage.clear(); if (kind === 'app') localStorage.setItem('_isApp', '1'); if (kind === 'classic') localStorage.setItem('lifeos_web_layout', 'classic');
    ['lifeos_tour3_done', 'lifeos_onboarded', 'lifeos_digest_' + new Date().toLocaleDateString('en-CA')].forEach(k => localStorage.setItem(k, '1'));
    localStorage.setItem('lifeos_v1', JSON.stringify(s));
  }, [seed(), kind]);
  await page.reload(); await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.user && typeof openFixCats === 'function');
  await page.evaluate(() => {
    window.Chart = window.Chart || Object.assign(function () { this.destroy = this.update = this.resize = () => {}; this.data = { datasets: [] }; this.options = {}; }, { defaults: { font: {}, plugins: { legend: { labels: {} }, tooltip: {} } }, register() {}, getChart() {} });
    STATE.transactions.filter(t => ['e1', 'e3', 'e4', 'e5'].includes(t.id)).forEach(_applyTxToAccount); saveState();
    window.B = () => [STATE.bankAccounts[0].balance, STATE.bankAccounts[1].balance, STATE.creditCards[0].outstanding, STATE.cashAccounts[0].balance];
    window.T = id => STATE.transactions.find(t => t.id === id) || {};
    window.cat = (...ids) => ids.map(id => T(id).category || '-').join(', ');
    window.sel = () => [..._recSel].sort().join(' ');
    window.undo = () => document.querySelector('#undo-snack button').click();
    window.calm = async change => {   // half a second after a change: did the list blink, shrink or slide?
      const at = () => { const e = document.querySelector('#page-container .mm-rowwrap, #page-container .tx-row'), b = e.getBoundingClientRect(); let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return [b.left, b.top, b.width, o * 100].map(Math.round).join(' '); };
      change(); await null; const seen = new Set([at()]), t = performance.now(); while (performance.now() - t < 500) { await new Promise(requestAnimationFrame); seen.add(at()); } return seen.size;
    };
    window.press = re => { const b = [...document.querySelectorAll('#dp-sheet button, #sel-bar button, #modal-overlay button, .mm-sb')].find(x => re.test((x.innerText || x.getAttribute('aria-label') || '').trim()) && x.offsetParent && !x.disabled); if (!b) throw new Error('no button ' + re); b.click(); };
    window.snap = () => { const o = t => Object.fromEntries(Object.entries(t).filter(([k, v]) => k !== '_u' && v !== undefined).sort()); return JSON.stringify([STATE.transactions.map(o).sort((a, b) => (a.id < b.id ? -1 : 1)), (STATE.bankTransfers || []).map(o), B(), STATE.categoryRules || {}]); };   // everything an Undo has to bring back
  });
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });   // rows must not glide away under the pretend finger
  await page.evaluate(() => navigate('transactions'));
  await page.waitForTimeout(400);
  const c = await ctx.newCDPSession(page), ev = (f, a) => page.evaluate(f, a), wait = async ms => { await page.waitForTimeout(ms); await ev(() => new Promise(f => requestIdleCallback(f, { timeout: 2000 }))); };   // …and until the page has nothing left to do
  const T = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const at = id => ev(async id => { const r = document.querySelector(`.mm-rowwrap[data-id="${id}"], .mm-rowwrap[data-tf="${id}"]`); await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))); r.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(f => setTimeout(f, 60)); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, id);
  const drag = async (id, dx, dy = 0, lift = true, steps = 8, rest = 300) => { const { x, y } = await at(id); await T('touchStart', [{ x, y }]); for (let i = 1; i <= steps; i++) { await T('touchMove', [{ x: x + dx * i / steps, y: y + dy * i / steps }]); await page.waitForTimeout(12); } if (lift) await T('touchEnd', []); await page.waitForTimeout(rest); if (rest > 99) await wait(0); };
  const hold = async (id, ms = 600) => { const { x, y } = await at(id); await T('touchStart', [{ x, y }]); await wait(ms); await T('touchEnd', []); await wait(120); };
  const still = id => ev(async id => { await Promise.all(document.getElementById(id).getAnimations().map(a => a.finished)); }, id);   // until it has stopped moving
  const tap = async id => { const { x, y } = await at(id); await page.touchscreen.tap(x, y); await wait(150); };
  return { page, ev, wait, still, drag, hold, tap, at, close: () => ctx.close() };
}
const START = [50000 - 412 + 52000, 20000 - 1850, 12000 + 1299, 1500];

(async () => {
  const browser = await chromium.launch();
  const jobs = {
    // ── fingers on the list ──
    touch: async () => {
      const { ev, wait, still, drag, hold, tap, close, page } = await open(browser);
      eq('balances at the start', await ev(() => B()), START);
      eq('the buttons have words and are big enough', await ev(() => [...document.querySelectorAll('.mm-sb')].map(b => { const r = b.getBoundingClientRect(); return [b.innerText.replace(/\s+/g, ' ').trim(), r.height >= 44, r.width >= 88]; })), [['Select', true, true], ['Fix 5', true, true], ['Filter', true, true]]);
      eq('one line tells what a row can do', await ev(() => !!document.getElementById('row-tip')), true);
      // hold
      const before = await ev(() => { document.querySelector('.mm-subhead').scrollIntoView(); return { top: Math.round(document.querySelector('.mm-list').getBoundingClientRect().top + scrollY), html: document.querySelectorAll('#page-container .mm-rowwrap').length }; });
      await hold('e2'); eq('press and hold selects', await ev(() => [_recSelectMode, sel()]), [true, 'e2']);
      eq('…and does not open the entry', await ev(() => !!document.getElementById('txpad')), false);
      eq('the tip is gone, without moving the list', await ev(() => [getComputedStyle(document.getElementById('row-tip')).visibility, localStorage.getItem('lifeos_rowtip')]), ['hidden', '1']);
      await tap('e1'); await tap('e3'); eq('a tap anywhere on a row ticks it', await ev(() => sel()), 'e1 e2 e3');
      eq('the bar adds up', await ev(() => document.querySelector('.sel-n').innerText.replace(/\s+/g, ' ')), '3 selected −₹1,731');
      eq('the day is ticked too', await ev(() => document.querySelector('.mm-day').classList.contains('sel')), true);
      await tap('e2'); eq('a second tap takes it out', await ev(() => [sel(), document.querySelector('.mm-day').classList.contains('sel')]), ['e1 e3', false]);
      eq('ticks are really shown', await ev(() => { const s = q => getComputedStyle(document.querySelector(q), '::before'); return [s('.mm-rowwrap[data-id="e1"] > .mm-row').width, s('.mm-rowwrap[data-id="e1"] > .mm-row').backgroundColor !== s('.mm-rowwrap[data-id="e2"] > .mm-row').backgroundColor]; }), ['24px', true]);
      const after = await ev(() => ({ html: document.querySelectorAll('#page-container .mm-rowwrap').length })); eq('no row comes or goes in select mode', after.html, before.html);
      eq('the list stays where it is', await ev(() => { recCancelSelect(); document.getElementById('row-tip')?.remove(); const y = () => Math.round(document.querySelector('.mm-list').getBoundingClientRect().top + scrollY), a = y(); recStartSelect('e1'); const b = y(); return b - a; }), 0);
      await still('sel-bar'); eq('the menu makes room for the bar', await ev(() => [getComputedStyle(document.getElementById('bottom-nav')).visibility, getComputedStyle(document.getElementById('fab-add')).visibility, document.getElementById('sel-bar').getBoundingClientRect().bottom === innerHeight]), ['hidden', 'hidden', true]);
      await ev(() => document.querySelectorAll('.mm-day')[1].scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(80); await page.locator('.mm-day').nth(1).tap({ timeout: 3000 }); eq('a tap on a day ticks the whole day', await ev(() => sel()), 'e1 e4 e5 e6');
      eq('the last row is not hidden behind the bar', await ev(async () => { scrollTo({ top: 1e6, behavior: 'instant' }); await new Promise(r => setTimeout(r, 100)); return [..._selRows()].pop().getBoundingClientRect().bottom <= document.getElementById('sel-bar').getBoundingClientRect().top; }), true);
      await ev(() => press(/^Select all$/)); eq('select all', await ev(() => [_recSel.size, document.querySelector('.sel-all').textContent]), [21, 'Select none']);
      await ev(() => press(/^Select none$/)); eq('select none ends it', await ev(() => [_recSelectMode, !!document.getElementById('sel-bar'), getComputedStyle(document.getElementById('bottom-nav')).visibility]), [false, false, 'visible']);
      await ev(() => press(/^Select$/)); eq('the Select button', await ev(() => [_recSelectMode, sel(), document.querySelector('.sel-n').innerText.trim(), document.querySelector('.sel-act').disabled]), [true, '', 'Tap the entries you want', true]);
      await tap('e6'); await page.evaluate(() => history.back()); await wait(200); eq('the phone\'s Back button ends it and stays on the page', await ev(() => [_recSelectMode, currentPage]), [false, 'transactions']);
      await ev(() => { recStartSelect('e6'); navigate('budget'); }); eq('another page ends it', await ev(() => [_recSelectMode, !!document.getElementById('sel-bar'), document.documentElement.classList.contains('selecting')]), [false, false, false]);
      await ev(() => { navigate('transactions'); recStartSelect('e6'); navigate('transactions', true); }); eq('a sync that draws the page again keeps your ticks', await ev(() => [sel(), !!document.querySelector('.mm-rowwrap[data-id="e6"] > .sel'), !!document.querySelector('.selmode')]), ['e6', true, true]);
      await ev(() => { STATE.transactions = STATE.transactions.filter(t => t.id !== 'e6'); navigate('transactions', true); }); eq('…and an entry that is gone is not ticked any more', await ev(() => _recSel.size), 0);
      await ev(() => recCancelSelect());
      // swipe
      await drag('e1', 130); eq('swipe right selects', await ev(() => [sel(), document.querySelector('.mm-rowwrap[data-id="e1"] > .mm-row').style.transform]), ['e1', '']);
      await ev(() => recCancelSelect());
      await drag('e1', 40); eq('a short swipe right does nothing', await ev(() => [_recSelectMode, !!document.getElementById('txpad')]), [false, false]);
      await drag('e1', -120); eq('swipe left shows Category and Delete', await ev(() => [...document.querySelectorAll('.mm-rowwrap[data-id="e1"] .mm-act')].map(b => { const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [b.innerText.trim(), r.width >= 70, b.contains(top)]; })), [['Category', true, true], ['Delete', true, true]]);
      eq('the page did not change', await ev(() => currentPage), 'transactions');
      const p3 = await ev(() => { const r = document.querySelector('.mm-rowwrap[data-id="e3"]').getBoundingClientRect(); return [r.left + 90, r.top + 20]; }); await page.touchscreen.tap(...p3); await wait(150); eq('a tap next to it only closes it', await ev(() => [_swOpen, !!document.getElementById('txpad'), document.querySelector('.mm-rowwrap[data-id="e1"] > .mm-row').style.transform]), [null, false, '']);
      await drag('e1', -120); await drag('e1', 90); eq('sliding it back closes it', await ev(() => [_swOpen, _recSelectMode]), [null, false]);
      await drag('e1', 6, -160); eq('scrolling over a row does nothing', await ev(() => [_recSelectMode, _swOpen, !!document.getElementById('txpad')]), [false, null, false]);
      await drag('e1', -30); eq('a short swipe left closes again', await ev(() => [_swOpen, !!document.getElementById('txpad')]), [null, false]);
      await tap('e1'); eq('a tap opens the entry', await ev(() => [_pad && _pad.id, !!document.querySelector('#txpad .px-del')]), ['e1', true]);
      await ev(() => document.querySelector('#txpad .px-del').click()); await wait(200); eq('delete on the edit screen', await ev(() => [!!T('e1').id, B(), !!document.getElementById('txpad')]), [false, [START[0] + 412, ...START.slice(1)], false]);
      await ev(() => undo()); eq('…and Undo', await ev(() => [T('e1').amount, B()]), [412, START]);
      await drag('e3', -120); await page.locator('.mm-rowwrap[data-id="e3"] .mm-act.del').tap(); await wait(200); eq('delete after a swipe', await ev(() => [!!T('e3').id, B()[2], document.querySelector('#undo-snack span').textContent]), [false, 12000, 'Entry deleted']);
      await ev(() => undo()); eq('…and Undo gives the card its bill back', await ev(() => [T('e3').category, B()]), ['Other', START]);
      // a quick thumb: the browser drops the click of a tap that comes right after a slide
      const quick = await ev(async () => { const n = []; const o = delEntries; window.delEntries = i => { n.push(i); o(i); }; return !!(window.__n = n); }); await drag('e3', -120, 0, true, 8, 40);
      const q = await ev(() => { const r = document.querySelector('.mm-rowwrap[data-id="e3"] .mm-act.del').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await page.touchscreen.tap(...q); await wait(200);
      eq('a tap right after the swipe counts, once', await ev(() => [__n, !!T('e3').id, !!document.getElementById('txpad')]), [quick && ['e3'], false, false]); await page.locator('#undo-snack button').tap(); await wait(100); eq('…and Undo works at once', await ev(() => B()), START);
      await drag('e3', -120); await page.locator('.mm-rowwrap[data-id="e3"] .mm-act.cat').tap(); await wait(200); eq('category after a swipe', await ev(() => document.querySelector('#dp-sheet .dp-hd small').textContent), 'Trends · ₹1,299');
      await ev(() => history.back()); await wait(150); eq('Back closes the sheet first', await ev(() => [!!document.getElementById('dp-sheet'), currentPage]), [false, 'transactions']);
      await close();
    },
    // ── one change for many, and Undo ──
    many: async () => {
      const { ev, close } = await open(browser), S0 = await ev(() => snap()), back = async name => { await ev(() => undo()); eq(name + ': Undo brings everything back', (await ev(() => snap())) === S0, true); };
      eq('the page stands still after a change', await ev(async () => [await calm(() => delEntries('e8')), await calm(undo)]), [1, 1]);
      const go = async (ids, re) => ev(([ids, re]) => { recCancelSelect(); ids.forEach(id => (_recSelectMode ? _selTick([id]) : recStartSelect(id))); press(new RegExp(re)); }, [ids, re]);
      // category
      await go(['e1', 'e6'], '^Category$'); eq('category for two', await ev(() => [document.querySelector('.dp-hd small').textContent, document.querySelector('.qc-same').innerText.replace(/\s+/g, ' ').trim()]), ['For 2 entries · −₹912', 'Also move the other 1 with the same name, and remember it for new ones']);
      await ev(() => press(/^Food$/)); eq('…moves them and the same name', await ev(() => [cat('e1', 'e6', 'e7'), document.querySelector('#undo-snack span').textContent, autoCategory('Kumar S', 'expense').cat, _recSelectMode, B()]), ['Food, Food, Food', '3 entries moved to Food', 'Food', false, START]); await back('category');
      eq('what it learned is forgotten too', await ev(() => (autoCategory('Kumar S', 'expense') || {}).cat || null), null);
      await go(['e1'], '^Category$'); await ev(() => { document.querySelector('.qc-same input').click(); press(/^Shopping$/); }); eq('without the tick only this one moves', await ev(() => cat('e1', 'e7')), 'Shopping, Other'); await back('one category');
      await go(['e1', 'e2', 'e4'], '^Category$'); eq('expense and income together', await ev(() => [...document.querySelectorAll('.sl-seg button')].map(b => b.innerText + (b.className ? '*' : ''))), ['2 expenses*', '1 income']);
      await ev(() => press(/^1 income$/)); eq('income has its own categories', await ev(() => [[...document.querySelectorAll('.qc-nm')].some(x => x.textContent === 'Food'), [...document.querySelectorAll('.qc-nm')].some(x => x.textContent === 'Freelance')]), [false, true]);
      await ev(() => press(/^Freelance$/)); eq('only the income moves', await ev(() => cat('e1', 'e2', 'e4')), 'Other, Food, Freelance'); await back('income category');
      // account
      await go(['e1', 'e3'], '^Account$'); eq('two that moved a balance: no question', await ev(() => !!document.getElementById('sl-bal')), false);
      await ev(() => press(/^SBI/)); eq('account for two', await ev(() => [T('e1').source, T('e3').source, B()]), ['bank:b2', 'bank:b2', [START[0] + 412, START[1] - 412 - 1299, 12000, 1500]]); await back('account');
      await go(['e2', 'e6'], '^Account$'); eq('never counted in a balance: it asks', await ev(() => [document.getElementById('sl-bal').checked, /−₹520/.test(document.querySelector('.qc-same').innerText)]), [true, true]);
      await ev(() => press(/^SBI/)); eq('…and takes it from the balance', await ev(() => [T('e2').source, B()[1]]), ['bank:b2', START[1] - 520]); await back('account with balance');
      await go(['e2'], '^Account$'); await ev(() => { document.getElementById('sl-bal').click(); press(/^SBI/); }); eq('…or leaves the balance alone', await ev(() => [T('e2').source, B()]), ['bank:b2', START]); await back('account without balance');
      await go(['e7'], '^Account$'); eq('from a PDF: the bank\'s balance is right already', await ev(() => document.getElementById('sl-bal').checked), false); await ev(() => dupeClose());
      await go(['e1'], '^Account$'); await ev(() => press(/^No account$/)); eq('no account', await ev(() => [T('e1').source, B()[0]]), ['', START[0] + 412]); await back('no account');
      // tag
      await go(['e1', 'e2'], '^Tag$'); await ev(() => { document.querySelector('.sl-form input').value = 'Goa <b>'; press(/^Save$/); }); eq('tag for two', await ev(() => [T('e1').tag, T('e2').tag, T('e3').tag || '']), ['Goa <b>', 'Goa <b>', '']);
      eq('a tag is shown as text', await ev(() => !!document.querySelector('.mm-tag b, #undo-snack b')), false); await back('tag');
      await go(['e8'], '^Tag$'); await ev(() => press(/^Remove the tag$/)); eq('tag removed', await ev(() => T('e8').tag), ''); await back('tag removed');
      // delete, own transfers too
      await ev(() => { openTransferModal({ from: 'bank:b1', to: 'bank:b2', amount: 5000, date: STATE.transactions[0].date }); padSave(); navigate('transactions', true); });
      const S1 = await ev(() => snap()), tf = await ev(() => STATE.bankTransfers[0].id); eq('a transfer', await ev(() => B().slice(0, 2)), [START[0] - 5000, START[1] + 5000]);
      await go(['e1', 'e3', tf], '^Delete$'); eq('delete two entries and a transfer', await ev(() => [STATE.transactions.length, STATE.bankTransfers.length, B(), STATE.trash.length, document.querySelector('#undo-snack span').textContent]), [19, 0, [START[0] + 412, START[1], 12000, 1500], 3, '3 entries deleted']);
      await ev(() => undo()); eq('Undo brings all three back', [(await ev(() => snap())) === S1, await ev(() => STATE.trash.length)], [true, 0]);
      await go(['e1', tf], '^Category$'); eq('a transfer has no category', await ev(() => document.querySelector('.dp-hd small').textContent), 'KFC · ₹412'); await ev(() => dupeClose());
      await go([tf], '^Category$'); eq('only a transfer: a short note, no sheet', await ev(() => !!document.getElementById('dp-sheet')), false);
      // Undo after something else changed meanwhile
      await go(['e1'], '^Category$'); await ev(() => { press(/^Food$/); T('e2').description = 'Tea and bun'; STATE.transactions.unshift({ id: 'n1', type: 'expense', amount: 5, date: STATE.transactions[0].date, category: 'Food', description: 'New' }); saveState(); undo(); }); eq('Undo leaves newer changes alone', await ev(() => [cat('e1', 'e7'), T('e2').description, T('n1').amount]), ['Other, Other', 'Tea and bun', 5]);
      await close();
    },
    // ── recently deleted, Fix categories, category page ──
    fix: async () => {
      const { ev, wait, drag, tap, close, page } = await open(browser);
      await ev(() => { delEntries(['e1', 'e5']); }); await ev(() => { delEntries('e2'); }); await ev(() => navigate('settings')); await wait(300);
      eq('Settings shows what you deleted', await ev(() => { const r = [...document.querySelectorAll('#page-container button, #page-container [onclick]')].find(x => /openBin/.test(x.getAttribute('onclick') || '')); return r ? /3/.test(r.innerText) : null; }), true);
      await ev(() => { navigate('transactions'); openRecordsFilter(); }); await wait(200); await ev(() => press(/^Recently deleted/)); eq('Filter has it too', await ev(() => [...document.querySelectorAll('#dp-sheet .sl-t b')].map(x => x.textContent).sort()), ['KFC', 'Max', 'Tea']);
      await ev(() => { [...document.querySelectorAll('#dp-sheet .sl-row')].find(r => /Max/.test(r.innerText)).querySelector('button').click(); }); eq('Restore one, with its balance', await ev(() => [T('e5').category, B(), STATE.trash.length]), ['Food', [START[0] + 412, ...START.slice(1)], 2]);
      await ev(() => { openBin(); press(/^Restore all$/); }); eq('Restore all', await ev(() => [STATE.transactions.length, B(), STATE.trash.length]), [21, START, 0]);
      await ev(() => { delEntries('e2'); STATE.trash.push({ id: 'bin_x', at: Date.now() - 31 * 864e5, t: { id: 'x', type: 'expense', amount: 1, date: '2026-01-01', description: 'Old' } }); openBin(); }); eq('30 days, not more', await ev(() => [...document.querySelectorAll('#dp-sheet .sl-t b')].map(x => x.textContent)), ['Tea']);
      await ev(() => { dupeClose(); binTidy(); }); eq('after 30 days it is really gone', await ev(() => STATE.trash.map(x => x.id)), ['bin_e2']);
      await ev(() => { openStorage(); [...document.querySelectorAll('#modal-overlay .sg-btn')].find(b => /Recently deleted/.test(b.innerText)).click(); }); eq('the storage screen leads to the bin', await ev(() => [!!document.querySelector('#dp-sheet .sl-row'), getComputedStyle(document.getElementById('modal-overlay')).display]), [true, 'none']);
      await ev(() => press(/^Delete all now$/)); eq('delete all asks once more', await ev(() => STATE.trash.length > 0), true); await ev(() => press(/^Sure\? Tap again$/)); eq('…then they are gone', await ev(() => [STATE.trash.length, !!T('e2').id]), [0, false]);
      // Fix
      const S0 = await ev(() => { saveState(); return snap(); });
      await ev(() => press(/^Fix/)); eq('Fix shows the names, the known ones ticked', await ev(() => _fx.list.map(g => [g.name, g.ids.length, g.cat, g.on, g.was])), [['KFC', 2, 'Food', true, ''], ['Trends', 1, 'Shopping', true, ''], ['KUMAR S', 1, '', false, ''], ['Max', 1, 'Shopping', false, 'Food']]);
      eq('own transfers are kept apart', await ev(() => [/Own transfers\?/.test(document.getElementById('dp-sheet').innerText), document.querySelector('.dp-ft').innerText.replace(/\s+/g, ' ').trim()]), [true, '3 entries move Move them']);
      await ev(() => { document.querySelectorAll('.fx-c')[2].click(); }); eq('Choose opens the categories in place', await ev(() => document.querySelectorAll('.fx-g .qc-grid').length), 1); await ev(() => press(/^Rent$/));
      eq('your choice is ticked', await ev(() => [_fx.list[2].cat, _fx.list[2].on, document.querySelector('.dp-ft b').textContent]), ['Rent', true, '4']);
      await ev(() => document.querySelectorAll('.fx-m')[1].click()); eq('a tap takes one out', await ev(() => [_fx.list[1].on, document.querySelector('.dp-ft b').textContent]), [false, '3']);
      await ev(() => press(/^Move them$/)); eq('Move', await ev(() => [cat('e1', 'e7', 'e3', 'e6', 'e5', 'e9'), document.querySelector('#undo-snack span').textContent, autoCategory('Kumar S', 'expense').by, fixCount()]), ['Food, Food, Other, Rent, Food, Other', '3 entries sorted', 'you', 2]);
      await ev(() => undo()); eq('Undo after Fix', (await ev(() => snap())) === S0, true);
      await ev(() => { openFixCats(); press(/^The others are right/); }); eq('"they are right" is remembered', await ev(() => [_fx.list.some(g => g.was), T('e5').category, autoCategory('Max', 'expense').cat]), [false, 'Food', 'Food']);
      await ev(() => { dupeClose(); openFixCats(); }); eq('…also next time', await ev(() => _fx.list.some(g => g.was)), false); await ev(() => dupeClose());
      await ev(() => { const c = { name: 'Snacks', icon: '🍿', type: 'expense' }; STATE.customCategories = [...(STATE.customCategories || []), c]; T('e3').category = 'Snacks'; _acReset(); openFixCats(); }); eq('a category you made is never doubted', await ev(() => _fx.list.some(g => g.name === 'Trends')), false); await ev(() => { dupeClose(); T('e3').category = 'Other'; });
      // a category's page
      await ev(() => openCategoryDetail('Groceries')); await wait(500); await tap('f3'); eq('a tap opens the entry there too', await ev(() => _pad && _pad.id), 'f3'); await ev(() => padClose()); await wait(300);
      await drag('f3', 130); await tap('f4'); eq('select on a category\'s page', await ev(() => [sel(), !!document.querySelector('.catdet.selmode')]), ['f3 f4', true]);
      await ev(() => press(/^Category$/)); await ev(() => { document.querySelector('.qc-same input').click(); press(/^Food$/); }); await wait(300); eq('they leave this page', await ev(() => [cat('f3', 'f4', 'f5'), currentPage, document.querySelectorAll('.mm-rowwrap').length, _recSelectMode]), ['Food, Food, Groceries', 'category-detail', 10, false]);
      await ev(() => undo()); await wait(300); eq('Undo on that page', await ev(() => [cat('f3', 'f4'), document.querySelectorAll('.mm-rowwrap').length]), ['Groceries, Groceries', 12]);
      // copies that go through the other screens can be brought back too
      await ev(() => { navigate('transactions'); STATE.transactions.push({ ...T('e6'), id: 'c2', createdAt: '' }, { ...T('e6'), id: 'c3', createdAt: '' }); dcDropCopies('e6'); }); eq('Check my data: copies go to the bin', await ev(() => [STATE.transactions.filter(t => t.description === 'KUMAR S').length, STATE.trash.length]), [1, 2]);
      await close();
    },
    // ── PC and the classic web layout ──
    pc: async () => {
      const { ev, page, wait, still, close } = await open(browser, 'desk');
      eq('pc: Home has one pair of columns, nothing outside', await ev(async () => { window.dispatchEvent(new Event('resize')); await new Promise(f => setTimeout(f, 200)); const r = document.querySelector('.mymoney-records'); return [r.querySelectorAll('.dk-grid').length, [...r.children].map(e => e.classList[0]).join(' ')]; }), [1, 'mm-monthbar dk-grid']);
      eq('pc: the page stands still after a change', await ev(async () => [await calm(() => delEntries('e8')), await calm(undo)]), [1, 1]);
      await page.hover('.mm-rowwrap[data-id="e2"]'); eq('mouse over a row shows three buttons', await ev(() => [...document.querySelectorAll('.mm-rowwrap[data-id="e2"] .mm-hov button')].map(b => b.title)), ['Select', 'Category', 'Delete']);
      await page.click('.mm-rowwrap[data-id="e2"] .mm-hov [title=Select]'); eq('select with the mouse', await ev(() => [sel(), !!document.getElementById('txpad')]), ['e2', false]);
      await page.click('.mm-rowwrap[data-id="e3"]'); eq('a click ticks', await ev(() => [sel(), document.querySelectorAll('.mm-hov').length]), ['e2 e3', 0]);
      await still('sel-bar'); eq('the bar is inside the page', await ev(() => { const r = document.getElementById('sel-bar').getBoundingClientRect(); return r.left > 240 && r.right < innerWidth && r.bottom < innerHeight; }), true);
      await page.click('#sel-bar .sel-x'); await page.hover('.mm-rowwrap[data-id="e2"]'); await page.click('.mm-rowwrap[data-id="e2"] .mm-hov [title=Delete]'); eq('delete with the mouse', await ev(() => !!T('e2').id), false); await page.click('#undo-snack button'); await ev(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(f, 60))))); eq('Undo with the mouse', await ev(() => T('e2').amount), 20);
      await page.hover('.mm-rowwrap[data-id="e1"]'); await page.click('.mm-rowwrap[data-id="e1"] .mm-hov [title=Category]'); await wait(100); await page.keyboard.press('Escape'); eq('Esc closes the sheet', await ev(() => !!document.getElementById('dp-sheet')), false);
      await ev(() => recStartSelect('e3')); await page.click('#sel-bar .sel-act:has-text("Category")'); await page.keyboard.press('Escape'); eq('Esc closes only the sheet', await ev(() => [!!document.getElementById('dp-sheet'), sel()]), [false, 'e3']); await page.keyboard.press('Escape'); eq('…the next Esc ends selecting', await ev(() => [_recSelectMode, !!document.getElementById('sel-bar')]), [false, false]);
      await page.click('.mm-rowwrap[data-id="e1"] .mm-mid'); eq('a click opens the entry', await ev(() => _pad && _pad.id), 'e1'); await close();
    },
    classic: async () => {
      const { ev, page, wait, close } = await open(browser, 'classic'), bar = t => page.click(`#fin-bulk-bar button:has-text("${t}")`), tick = async (...ids) => { for (const id of ids) await page.check('#chk-' + id); };
      eq('classic: the page stands still after a change', await ev(async () => [await calm(() => delEntries('e8')), await calm(undo)]), [1, 1]);
      await page.selectOption('#fin-type', 'expense'); const S0 = await ev(() => snap()), back = async name => { await page.click('#undo-snack button'); eq(name, (await ev(() => snap())) === S0, true); };
      await tick('e1', 'e3'); await bar('Delete'); eq('classic: delete selected gives the money back', await ev(() => [STATE.transactions.length, B()]), [19, [START[0] + 412, START[1], 12000, 1500]]);
      eq('classic: your filter stays', await ev(() => [_finType, document.getElementById('fin-type').value, currentPage, document.querySelectorAll('.fin-tx-chk').length]), ['expense', 'expense', 'transactions', 18]); await back('classic: Undo');
      await tick('e1'); await bar('Change Type'); await page.selectOption('#bulk-type', 'income'); await page.click('#modal-body .btn-primary'); eq('classic: change the type corrects the balance', await ev(() => [T('e1').type, B()[0]]), ['income', START[0] + 824]); await back('classic: Undo the type');
      await tick('e1', 'e6'); await bar('Change Ca'); await page.selectOption('#bulk-cat', 'Food'); await page.click('#modal-body .btn-primary'); eq('classic: category for many', await ev(() => cat('e1', 'e6')), 'Food, Food'); await back('classic: Undo the category');
      await page.click('#txrow-e5 [title=Delete]'); eq('classic: delete one', await ev(() => B()[1]), 20000); await back('classic: Undo one');
      await ev(() => navigate('categories')); await wait(300); await page.click('#page-container button:has-text("Fix")'); eq('classic: the Fix screen', await ev(() => [_fx.list.length, document.querySelector('.dp-box').getBoundingClientRect().height > 200]), [4, true]);
      await ev(() => press(/^Move them$/)); eq('classic: Fix moves them and stays on the page', await ev(() => [cat('e1', 'e3', 'e7'), currentPage]), ['Food, Shopping, Food', 'categories']);
      await close();
    },
  };
  await Promise.all(Object.entries(jobs).map(([k, f]) => f().catch(e => fails.push(`${k}: stopped: ${e.message.split('\n').slice(0, 3).join(' | ')}`))));
  await browser.close();
  if (fails.length) { console.log(`❌ ${fails.length} of ${n} checks:\n` + fails.map(f => '   - ' + f).join('\n')); process.exit(1); }
  console.log(`✅ choose, swipe, sort and delete: ${n} checks, all fine`);
})();

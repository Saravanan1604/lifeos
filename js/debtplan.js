// ============================================================
//  debtplan.js — build 757: one plan to be debt-free, for every kind of loan
//  Before, "Debt-free by" was right only for loans with an EMI. Hand loans and
//  gold loans got an invented EMI and an invented date, and a renewed gold loan
//  was shown as "Fully paid".
//
//  How it counts: every month the loans ask for a sum (EMIs, this month's
//  interest, a part of the yearly interest to keep ready). That sum plus the
//  extra you choose stays the same every month. What is left over goes to the
//  first loan in your order; when a loan is cleared its money moves to the next.
// ============================================================
const DEBT_MAX = 600;   // months. Longer than 50 years = no end.
const _dSum = (L, f) => L.reduce((s, x) => s + f(x), 0);
const _plusMonths = (day, n) => { const d = new Date(day + 'T00:00:00'), want = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(want, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return _ymdLocal(d); };

// What one loan asks for.
//   emi   — an EMI that also brings the loan down
//   month — interest every month, the principal stays (hand loan)
//   end   — interest once, when the term ends; then it is renewed (gold loan)
//   free  — no interest and no EMI (money from family or a friend)
// ask = this month · steady = a usual month · base = what the interest is counted on
// grown = interest that has grown but is not paid yet · due = the next interest date
function debtOf(l) {
  const out = Math.max(0, +_loanOutstanding(l) || 0), rate = _loanAnnualRate(l), r = rate / 1200, emi = +l.emi || 0, type = l.repayType || 'emi';
  const d = { id: l.id, name: l.name || l.type || 'Loan', type: l.type || 'Other', out, rate, r, grown: 0, due: null, rateTxt: r ? `${+l.interestRate}%/${l.interestPeriod === 'month' ? 'month' : 'year'}` : 'no interest' };
  if (emi > out * r + 1 && (type === 'emi' || !r)) return { ...d, kind: 'emi', emi, base: out, steady: emi, ask: Math.min(emi, out * (1 + r)) };
  const base = +l.principal > 0 ? Math.min(+l.principal, out) : out;
  d.kind = !r ? 'free' : type === 'bullet' || (type === 'emi' && !emi && /gold/i.test(d.type)) ? 'end' : 'month';
  d.low = type === 'emi' && emi > 0;   // an EMI smaller than the interest: the loan never gets smaller
  d.grown = out - base;
  if (d.kind === 'end' && l.startDate) {
    const every = +l.tenure > 0 ? Math.round(+l.tenure) : 12, today = _ymdLocal(new Date());
    let n = every; while (_plusMonths(l.startDate, n) < today && n < 2400) n += every;
    const date = _plusMonths(l.startDate, n), left = Math.max(1, Math.round((new Date(date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5 / 30.44));
    if (d.grown < 1) d.grown = base * r * Math.max(0, every - left);
    d.due = { date, left, amount: d.grown + base * r * left };
  }
  const steady = base * r;
  return { ...d, base, steady, ask: steady + (d.due ? d.grown / d.due.left : 0) };
}

function debtCfg() { return { extra: 0, order: 'rate', lumps: [], ...((STATE.settings || {}).debtPlan || {}) }; }
const _dMonthNo = ym => { const n = new Date(), [y, m] = String(ym).split('-').map(Number); return (y - n.getFullYear()) * 12 + m - 1 - n.getMonth(); };

function debtPlan(cfg = debtCfg()) {
  const L = (STATE.loans || []).map(debtOf).filter(d => d.out > 0.5).map(d => ({ ...d, bal: d.base + d.grown, paid: 0, interest: d.grown, done: 0 }));
  const extra = Math.max(0, +cfg.extra || 0), steady = _dSum(L, d => d.steady), lump = {};
  (cfg.lumps || []).forEach(x => { const m = _dMonthNo(x.ym); if (m >= 0 && +x.amt > 0) lump[m || 1] = (lump[m || 1] || 0) + +x.amt; });
  const line = [_dSum(L, d => d.out)];
  const queue = [...L].sort(cfg.order === 'small' ? (a, b) => a.bal - b.bal || b.rate - a.rate : (a, b) => b.rate - a.rate || a.bal - b.bal);
  let m = 0;
  while (m < DEBT_MAX && L.some(d => !d.done)) {
    m++;
    let left = steady + extra + (lump[m] || 0);
    const pay = (d, v) => { d.bal -= v; d.paid += v; left -= v; };
    L.forEach(d => {
      const soon = d.due && m <= d.due.left ? d.grown / d.due.left : 0;   // this year's interest that has grown already must be ready by its date
      left += soon;
      if (d.done) return;
      const i = Math.min(d.base, d.bal) * d.r;
      d.interest += i; d.bal += i;
      pay(d, Math.min(d.bal, d.kind === 'emi' ? d.emi : i + soon));
    });
    queue.forEach(d => { if (!d.done) pay(d, Math.min(left, d.bal)); });
    L.forEach(d => { if (!d.done && d.bal < 0.5) { d.bal = 0; d.done = m; } });
    line.push(_dSum(L, d => d.bal));
  }
  const never = L.some(d => !d.done);
  return { loans: queue, never, months: never ? 0 : m, line, extra, steady, ask: _dSum(L, d => d.ask), out: _dSum(L, d => d.out), interest: never ? 0 : _dSum(L, d => d.interest) };
}
const debtDate = months => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + months, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }); };

// Still owed after some months if you pay only what the loan asks for (net-worth projection)
function debtLeftAfter(l, months) {
  const d = debtOf(l);
  if (d.kind !== 'emi' || !months) return d.out;
  const rows = _amortizeSchedule(d.out, d.rate, d.emi, 0, 0).rows;
  return months >= rows.length ? 0 : rows[months - 1].balance;
}
// What all loans ask for in a usual month (health score, assistant)
const debtMonthly = () => _dSum((STATE.loans || []).map(debtOf).filter(d => d.out > 0.5), d => d.steady);
// What the loan asks for, in words
const debtAsk = d => d.kind === 'emi' ? `EMI ${fmt(Math.round(d.emi))}` : d.kind === 'free' ? 'No interest'
  : d.due ? `${fmt(Math.round(d.due.amount))} interest on ${new Date(d.due.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.due.left > 11 ? { year: 'numeric' } : {}) })}` : `${fmt(Math.round(d.steady))} interest a month`;
// The days a loan wants money on, between two days (Bills & Due, forecast)
function loanDues(l, from, to) {
  const d = debtOf(l), nm = l.name || l.type || 'Loan', out = [], add = (date, amount, what, sub) => { if (date >= from && date <= to) out.push({ date, amount: Math.round(amount), name: nm + what, sub, loanId: l.id }); };
  if (d.out <= 0.5) return out;   // paid
  if (d.due) { add(d.due.date, d.due.amount, ' interest', 'Pay, then renew the loan'); return out; }
  const emi = d.kind === 'emi' || d.low, v = emi ? +l.emi : l.repayType === 'interest-only' ? d.steady : 0;
  if (!(v > 0)) return out;
  const day = Math.min(28, +l.emiDate || (l.startDate ? +l.startDate.slice(8, 10) : 0) || 1), s = new Date(from + 'T00:00:00');
  for (let m = 0; ; m++) { const x = _ymdLocal(new Date(s.getFullYear(), s.getMonth() + m, day)); if (x > to) return out; add(x, v, emi ? ' EMI' : ' interest', emi ? 'Loan EMI' : 'Interest'); }
}

// ── The page (app and modern desktop; classic web keeps openDebtPlanner) ──
let _dbt = null;   // the answers on the screen; saved when you let go of the slider
const _dbtS = v => _asShort(v);

function renderDebtPlan() {
  const c = document.getElementById('page-container'); if (!c) return;
  if (!window.__IS_APP) { navigate('investments', true); return; }
  _dbt = debtCfg(); _dbt.lumps = _dbt.lumps.filter(x => _dMonthNo(x.ym) >= 0);
  const P = debtPlan(_dbt), E = _pk.e;
  const head = _pk.head({ title: 'Debt-free plan', sub: 'All your loans, one way out', back: "navigate('investments')", action: { label: 'Loan', on: 'openAddLoanModal()' } });
  if (!P.loans.length) {
    c.innerHTML = `<div class="pk dpx">${head}${_pk.empty({ ic: 'party-popper', t: 'No loans. Well done!', s: 'If you have an EMI, a gold loan or a hand loan, add it. Then you see the month you will be debt-free, and what a little extra changes.', btns: [['Add a loan', 'openAddLoanModal()', 1]] })}</div>`;
    return _pk.done(c);
  }
  const max = Math.max(20000, Math.ceil(P.steady / 2500) * 5000, Math.ceil(_dbt.extra / 5000) * 5000), spare = _dbtSpare();
  const chips = [[0, 'None'], [2000, '₹2K'], [5000, '₹5K'], [10000, '₹10K']].filter(x => !spare || x[0] !== spare); if (spare) chips.push([spare, `${_dbtS(spare)} · what you usually save`]);
  const cards = _dSum(STATE.creditCards || [], x => +x.outstanding || 0);
  const check = [];
  (STATE.loans || []).forEach(l => {
    const d = debtOf(l); if (d.out <= 0.5) return;
    if (d.low) check.push([d, `EMI ${fmt(Math.round(+l.emi))} is less than the interest (${fmt(Math.round(d.steady))} a month), so this loan never gets smaller. Check the EMI and the rate.`]);
    else if (!d.r && l.interestPeriod !== 'none') check.push([d, 'No interest rate typed. Add it, or choose "No interest".']);
    else if (d.kind === 'end' && !d.due) check.push([d, 'Add the start date to see when the interest is due.']);
  });
  c.innerHTML = `<div class="pk dpx">${head}<div class="dpx-cols"><div class="dpx-a">
    <div class="dpx-hero"><span class="dpx-lbl">Debt-free by</span><b id="dpx-date"></b><p id="dpx-sub"></p>
      <div class="dpx-road" id="dpx-road"><span></span>${P.loans.map(d => `<i data-id="${d.id}"></i>`).join('')}<em><i data-lucide="flag"></i></em></div>
      <div class="dpx-ends"><span>Now</span><span id="dpx-end"></span></div>
      <div class="pk-stats"><div><b>${_dbtS(P.out)}</b><small>You owe</small></div><div><b id="dpx-ask"></b><small>To pay this month</small></div><div><b id="dpx-int"></b><small>Interest left</small></div></div></div>
    <div class="pk-card dpx-ctl">
      <label class="dpx-q" for="dpx-in">How much extra can you pay each month?</label>
      <div class="dpx-amt"><span>₹</span><input id="dpx-in" type="number" inputmode="numeric" min="0" value="${_dbt.extra || ''}" placeholder="0" oninput="dbtExtra(this.value)" onchange="dbtSave()"/></div>
      <input id="dpx-range" type="range" min="0" max="${max}" step="500" value="${_dbt.extra}" aria-label="Extra each month" oninput="dbtExtra(this.value)" onchange="dbtSave()"/>
      <div class="ldx-chips">${chips.map(([v, t]) => `<button data-v="${v}" onclick="dbtExtra(${v});dbtSave()">${t}</button>`).join('')}</div>
      <div id="dpx-res"></div>
      ${P.loans.length > 1 ? `<p class="dpx-q">Which loan first?</p><div class="as-seg dpx-ord"><button data-o="rate" onclick="dbtOrder('rate')">Highest interest<small id="dpx-o-rate"></small></button><button data-o="small" onclick="dbtOrder('small')">Smallest loan<small id="dpx-o-small"></small></button></div>` : ''}
      <p class="dpx-q">One-time money <small>bonus, gift, sale</small></p>
      <div class="dpx-lumps">${_dbt.lumps.map((x, i) => `<button onclick="dbtLump(${i})"><b>${fmt(+x.amt)}</b>${new Date(x.ym + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}<i data-lucide="pencil"></i></button>`).join('')}<button class="add" onclick="dbtLump()"><i data-lucide="plus"></i>Add</button></div>
    </div>
    ${check.length ? `${_pk.sec('Check these')}<div class="pk-list">${check.map(([d, t]) => _pk.row({ ic: '<i data-lucide="alert-triangle"></i>', col: 'var(--cx-warn)', t: E(d.name), s: t, on: `openEditLoanModal('${d.id}')`, cls: 'dpx-chk' })).join('')}</div>` : ''}
    <div id="dpx-month"></div>
    ${cards > 0 ? `<button class="dpx-card" onclick="navigate('bank-tracker')"><i data-lucide="credit-card"></i><span><b>Card bills: ${fmt(Math.round(cards))}</b><small>Pay the full bill every month. Cards are not part of this plan.</small></span><i data-lucide="chevron-right"></i></button>` : ''}
  </div><div class="dpx-b"><div id="dpx-steps"></div><div id="dpx-chart"></div>
    <details class="dpx-how"><summary>How this is counted<i data-lucide="chevron-down"></i></summary><ul>
      <li>Every month you pay the same total: what the loans ask for, plus your extra.</li>
      <li>When one loan is cleared, its money goes to the next one.</li>
      <li>Hand loans and gold loans: interest is counted on the principal. It gets smaller only when you pay the principal.</li>
      <li>Gold loans: a part of the interest is kept ready every month, and the loan is renewed on its date.</li>
      <li>Some lenders take the principal only in one payment. Then keep the extra aside until you have it. Some charge a fee for paying early: ask first.</li>
      <li>This is an estimate from the loans you typed, not a bank statement.</li></ul></details>
  </div></div></div>`;
  _dbtDraw();
  _pk.done(c);
}

// The average left over in the last 3 full months, as an idea for the extra
function _dbtSpare() {
  const n = new Date(), t = [1, 2, 3].map(k => Money.monthTotals(_ymdLocal(new Date(n.getFullYear(), n.getMonth() - k, 1)).slice(0, 7)));
  if (t.some(x => !(x.income > 0))) return 0;
  const v = Math.floor(_dSum(t, x => x.income - x.expense) / 3 / 500) * 500;
  return v >= 500 ? v : 0;
}
function dbtExtra(v) {
  _dbt.extra = Math.max(0, Math.round(+v || 0));
  const i = document.getElementById('dpx-in'), r = document.getElementById('dpx-range');
  if (document.activeElement !== i) i.value = _dbt.extra || '';
  if (+r.value !== _dbt.extra) r.value = _dbt.extra;
  _dbtDraw(true);
}
function dbtOrder(o) { _dbt.order = o; dbtSave(); _dbtDraw(true); }
function dbtSave() { STATE.settings = STATE.settings || {}; STATE.settings.debtPlan = { extra: _dbt.extra, order: _dbt.order, lumps: _dbt.lumps }; saveState(); }

// Everything that changes with the answers. again = no entrance animation
function _dbtDraw(again) {
  const $ = id => document.getElementById(id), E = _pk.e, P = debtPlan(_dbt), more = _dbt.extra > 0 || _dbt.lumps.length;
  const Z = more ? debtPlan({ ..._dbt, extra: 0, lumps: [] }) : P;
  const stuck = _dSum(P.loans.filter(d => d.kind !== 'emi'), d => d.out);
  $('dpx-date').textContent = P.never ? 'No date yet' : debtDate(P.months);
  $('dpx-sub').textContent = P.never ? `${fmt(Math.round(stuck))} only asks for interest, so it never gets smaller. A little extra changes that.` : `${_fmtMonths(P.months)} to go · ${P.loans.length} loan${P.loans.length === 1 ? '' : 's'}`;
  $('dpx-ask').textContent = fmt(Math.round(P.ask + P.extra)); $('dpx-int').textContent = P.never ? '—' : _dbtS(P.interest);
  $('dpx-end').textContent = P.never ? 'Free' : debtDate(P.months);
  const road = $('dpx-road'); road.classList.toggle('off', P.never);
  P.loans.forEach(d => { const el = road.querySelector(`[data-id="${CSS.escape(d.id)}"]`); if (el) el.style.left = (d.done && !P.never ? d.done / P.months * 100 : 100) + '%'; });
  $('dpx-range').style.setProperty('--p', Math.min(100, _dbt.extra / +$('dpx-range').max * 100) + '%');
  document.querySelectorAll('.dpx-ctl .ldx-chips button').forEach(b => b.classList.toggle('on', +b.dataset.v === _dbt.extra));

  // what the answers change
  const res = $('dpx-res');
  if (more && !P.never) {
    const m = Z.months - P.months, sv = Z.interest - P.interest;
    res.innerHTML = `<div class="ldx-note good"><i data-lucide="party-popper"></i><span>${Z.never ? `Now there is an end: <b>${debtDate(P.months)}</b>. Without extra, ${fmt(Math.round(stuck))} stays for ever.` : m > 0 || sv >= 1 ? `${m > 0 ? `<b>${_fmtMonths(m)}</b> sooner and ` : ''}<b>${fmt(Math.round(sv))}</b> less interest than without extra.` : 'This is too small to change the month.'}</span></div>`;
  } else {
    const v = [1000, 2000, 5000, 10000, 20000, 50000].find(x => x > _dbt.extra && !debtPlan({ ..._dbt, extra: x }).never), T = v && debtPlan({ ..._dbt, extra: v });
    res.innerHTML = T ? `<p class="dpx-try">${P.never ? `With ${fmt(v)} extra a month you are free by <b>${debtDate(T.months)}</b>.` : `Even ${fmt(v)} extra a month makes it <b>${debtDate(T.months)}</b>.`}</p>` : '';
  }
  // the two orders side by side, with real numbers
  if ($('dpx-o-rate')) ['rate', 'small'].forEach(o => {
    const x = debtPlan({ ..._dbt, order: o }); $('dpx-o-' + o).textContent = x.never ? 'no date yet' : `${debtDate(x.months)} · ${_dbtS(x.interest)} interest`;
    const b = $('dpx-o-' + o).parentElement; b.classList.toggle('on', _dbt.order === o); b.setAttribute('aria-pressed', _dbt.order === o);
  });

  // this month
  const ic = d => ({ ic: `<i data-lucide="${_loanLucide(d.type)}"></i>`, col: typeColor('loan', d.type), t: E(d.name), on: `openLoanDetail('${d.id}')` });
  const day = d => +((STATE.loans || []).find(l => l.id === d.id) || {}).emiDate || 0;
  $('dpx-month').innerHTML = _pk.sec('To pay this month', `<b>${fmt(Math.round(P.ask + P.extra))}</b>`) + `<div class="pk-list ${again ? 'still' : ''}">${P.loans.filter(d => d.ask >= 1).sort((a, b) => b.ask - a.ask).map(d => _pk.row({ ...ic(d), r: fmt(Math.round(d.ask)),
    s: d.kind === 'emi' ? `EMI${day(d) ? ' · day ' + day(d) + ' of the month' : ''}` : d.kind === 'month' ? 'Interest for this month' : d.due ? `Keep ready: ${fmt(Math.round(d.due.amount))} interest on ${fmtDate(d.due.date)}` : 'Keep ready for the yearly interest' })).join('')}
    ${P.extra ? _pk.row({ ic: '<i data-lucide="zap"></i>', col: 'var(--cx-inc)', t: 'Your extra', s: `Goes to ${E(P.loans[0].name)}`, r: fmt(P.extra), cls: 'dpx-x' }) : ''}</div>`;

  // the loans one after the other
  const steps = [...P.loans].sort((a, b) => (a.done || 1e9) - (b.done || 1e9));
  $('dpx-steps').innerHTML = _pk.sec('Your steps', `<em>${steps.length}</em>`) + `<div class="dpx-steps ${again ? 'still' : ''}">${steps.map((d, i) => `<button class="dpx-st" style="--c:${typeColor('loan', d.type)};--d:${i * 70}ms" onclick="openLoanDetail('${d.id}')">
      <span class="n"><i data-lucide="${_loanLucide(d.type)}"></i></span><span class="m"><b>${E(d.name)}</b><small>${fmt(Math.round(d.out))} · ${d.rateTxt}</small></span>
      <span class="r"><b>${d.done && !P.never ? debtDate(d.done) : 'No date'}</b>${d.done && !P.never && d.steady >= 1 ? `<small>frees ${fmt(Math.round(d.steady))} a month</small>` : ''}</span></button>`).join('')}
    <div class="dpx-st end ${P.never ? 'off' : ''}" style="--d:${steps.length * 70}ms"><span class="n"><i data-lucide="${P.never ? 'flag' : 'party-popper'}"></i></span><span class="m"><b>Debt-free</b><small>${P.never ? 'Add a little extra to see the date' : `Then ${fmt(Math.round(P.steady + P.extra))} a month is yours to save`}</small></span><span class="r"><b>${P.never ? '' : debtDate(P.months)}</b></span></div></div>`;
  $('dpx-chart').innerHTML = P.never ? '' : _dbtChart(P, more ? Z : null, again);
  _lucideRefresh();
}

// What you owe, month by month. Z = the same loans without extra (dashed)
function _dbtChart(P, Z, again) {
  const zl = Z ? Z.line.slice(0, Z.never ? Math.ceil(P.months * 1.2) + 1 : Z.line.length) : [], N = Math.max(P.line.length, zl.length) - 1, W = 340, H = 160, top = Math.max(...P.line, ...zl) || 1;
  const X = i => i / N * W, Y = v => H - v / top * (H - 14), path = l => { const st = Math.max(1, Math.floor(l.length / 120)); return l.map((v, i) => i % st && i !== l.length - 1 ? '' : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(' '); };
  window.__dbtP = { P: P.line, Z: zl, N, H, top };
  const pl = path(P.line), yr = i => debtDate(i);
  return `<div class="pk-card dpx-ch ${again ? 'still' : ''}"><div class="ldx-ct"><span>What you owe</span>${Z ? '<span class="ldx-leg"><i class="l"></i>Your plan <i class="z"></i>Without extra</span>' : ''}</div>
    <div class="dpx-plot" role="img" aria-label="What you owe falls from ${fmt(Math.round(P.line[0]))} now to zero in ${debtDate(P.months)}" onpointermove="dbtScrub(event)" onpointerdown="dbtScrub(event)" onpointerleave="dbtScrub()">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="dpg" x1="0" x2="0" y1="0" y2="1"><stop offset="0"/><stop offset="1"/></linearGradient></defs>
        <line x1="0" x2="${W}" y1="${H}" y2="${H}" class="g"/><polygon points="0,${H} ${pl} ${X(P.months).toFixed(1)},${H}" class="a"/>${Z ? `<polyline points="${path(zl)}" class="z"/>` : ''}<polyline points="${pl}" class="l"/></svg>
      ${P.loans.map(d => `<u style="left:${(X(d.done) / W * 100).toFixed(2)}%;top:${(Y(P.line[d.done]) / H * 100).toFixed(2)}%"></u>`).join('')}<b class="y">${_dbtS(P.line[0])}</b><s id="dpx-x"></s><span id="dpx-tip"></span></div>
    <div class="dpx-ax"><span>Now</span><span>${yr(Math.round(N / 2))}</span><span>${yr(N)}</span></div></div>`;
}
function dbtScrub(e) {
  const x = document.getElementById('dpx-x'), t = document.getElementById('dpx-tip'), D = window.__dbtP; if (!x || !D) return;
  if (!e) { x.className = ''; t.className = ''; return; }
  const b = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(D.N, Math.round((e.clientX - b.left) / b.width * D.N))), pc = i / D.N * 100;
  x.style.left = pc + '%'; x.className = 'on';
  t.innerHTML = `<b>${i ? debtDate(i) : 'Now'}</b>${_dbtS(D.P[i] || 0)} left${D.Z.length ? `<em>${_dbtS(D.Z[i] || 0)} without extra</em>` : ''}`;
  t.style.left = Math.max(18, Math.min(82, pc)) + '%'; t.className = 'on';
}

function dbtLump(i) {
  const x = _dbt.lumps[i] || {}, n = new Date();
  const opt = Array.from({ length: 36 }, (_, k) => { const d = new Date(n.getFullYear(), n.getMonth() + k, 1), v = _ymdLocal(d).slice(0, 7); return `<option value="${v}" ${v === x.ym ? 'selected' : ''}>${d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</option>`; }).join('');
  openModal('One-time money', `<p class="dpx-mp">Money you can put into your loans once: a bonus, a gift, something you sell.</p>
    <div class="form-group"><label class="form-label" for="dpl-amt">Amount (₹)</label><input type="number" inputmode="numeric" id="dpl-amt" class="form-input" value="${x.amt || ''}" placeholder="e.g. 50000"/></div>
    <div class="form-group"><label class="form-label" for="dpl-ym">Month</label><select id="dpl-ym" class="form-input">${opt}</select></div>
    <div class="modal-actions">${x.ym ? `<button class="btn-secondary" onclick="dbtLumpSave(${i}, true)">Remove</button>` : '<button class="btn-secondary" onclick="closeModal()">Cancel</button>'}<button class="btn-primary" onclick="dbtLumpSave(${x.ym ? i : -1})">Save</button></div>`);
}
function dbtLumpSave(i, del) {
  const amt = Math.round(+document.getElementById('dpl-amt').value || 0), ym = document.getElementById('dpl-ym').value;
  if (!del && amt <= 0) { toast('Type the amount', 'error'); return; }
  if (i >= 0) _dbt.lumps.splice(i, 1);
  if (!del) _dbt.lumps.push({ amt, ym });
  _dbt.lumps.sort((a, b) => a.ym.localeCompare(b.ym));
  dbtSave(); closeModal(); renderDebtPlan();
}

// ── Assets → What you owe: the short version, opens the page ──
function _debtFreeCardHtml() {
  const P = debtPlan(); if (!P.loans.length) return '';
  const own = _dSum(STATE.investments || [], _assetCur) + _dSum([...(STATE.bankAccounts || []), ...(STATE.cashAccounts || [])], b => +b.balance || 0);
  return `<div class="ia-card debtfree-card" onclick="navigate('debt-plan')">
    <div class="df-top"><div><p class="df-lbl">Debt-free by</p><p class="df-val">${P.never ? 'No date yet' : debtDate(P.months)}</p></div>${P.never ? '' : `<div class="df-count"><b>${P.months}</b><span>month${P.months === 1 ? '' : 's'}<br/>to go</span></div>`}</div>
    <div class="df-sum"><div><span>To pay this month</span><b>${fmt(Math.round(P.ask + P.extra))}</b></div><div><span>Interest left</span><b>${P.never ? '—' : _dbtS(P.interest)}</b></div><div><span>Debt compared to what you own</span><b>${own > 0 ? Math.round(P.out / own * 100) + '%' : '—'}</b></div></div>
    <button class="df-go">Open my debt-free plan<i data-lucide="arrow-right"></i></button></div>`;
}

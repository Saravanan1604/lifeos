// ============================================================
//  limits.js — build 750: daily limits (opt-in, Settings → Daily limits)
//   • Daily spending cap: a fixed ₹ per day for everyday spends.
//     Fixed costs (EMI, rent, loans…) and groceries are not counted.
//   • Groceries: a weekly limit (Monday–Sunday), since one shop lasts days.
//   • Eating out: "No eating out today ✓" when today's entries have none.
//   Nothing changes for anyone who has not set a limit.
// ============================================================
const _LIM_FOOD = /^(food|dining|food & dining|restaurant|restaurants|eating out|hotel|swiggy|zomato)$/i;
const _LIM_GROC = /grocer/i;
const _limSum = L => L.reduce((s, t) => s + Money.amt(t), 0);

function limitsCfg() {
  const s = STATE.settings || {};
  return { cap: +s.dailyCap || 0, groc: +s.groceryWeek || 0, eat: !!s.trackEatOut };
}
function _limSpends(from, to) {
  return (STATE.transactions || []).filter(t => Money.isSpend(t) && (t.date || '').slice(0, 10) >= from && (t.date || '').slice(0, 10) <= to);
}
function _limWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  const e = new Date(x); e.setDate(e.getDate() + 6);
  return [_ymdLocal(x), _ymdLocal(e)];
}

// Today card: with a daily cap set, compare everyday spends (no fixed, no groceries) to the cap
const _homeTodayOrig = homeTodayHtml;
homeTodayHtml = function (F) {
  const L = limitsCfg();
  if (!L.cap) return _homeTodayOrig(F) + homeLimitsHtml();
  const tdy = _ymdLocal(new Date());
  const all = _limSpends(tdy, tdy);
  const list = all.filter(t => !Money.isFixed(t) && !(L.groc && _LIM_GROC.test(t.category || '')));
  const spent = _limSum(list), allow = L.cap, over = spent > allow, pct = Math.min(100, spent / allow * 100);
  const st = logStreak(), R = 26, C = 2 * Math.PI * R;
  const col = over ? 'var(--cx-exp)' : pct >= 80 ? 'var(--cx-warn)' : 'var(--cx-inc)';
  const not = L.groc ? 'groceries and fixed costs not counted' : 'fixed costs not counted';
  return `<div class="hx-card td">
    <div class="td-ring"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${R}" class="hx-ring-bg"/><circle cx="32" cy="32" r="${R}" class="hx-ring-fg" stroke="${col}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" data-off="${(C * (1 - pct / 100)).toFixed(1)}"/></svg><i data-lucide="${over ? 'alert-triangle' : 'sun'}"></i></div>
    <div class="td-m">
      <p class="td-l">Today</p>
      <b>${fmt(Math.round(spent))} <em>/ ${fmt(allow)}</em></b>
      <span>${over ? `${fmt(Math.round(spent - allow))} over your daily cap` : `${fmt(Math.floor(allow - spent))} left today`} · ${not}</span>
    </div>
    <div class="td-st ${st.today ? 'on' : ''}" title="Days in a row with at least one entry"><b>🔥 ${st.n}</b><span>${st.n === 1 ? 'day' : 'days'}</span></div>
    ${st.today ? '' : `<button class="td-add" onclick="openTxPad('expense')">${st.n ? 'Keep streak' : 'Log today'}</button>`}
  </div>` + homeLimitsHtml();
};

// Groceries this week + eating out today (only the parts that are switched on)
function homeLimitsHtml() {
  const L = limitsCfg(); if (!L.groc && !L.eat) return '';
  const now = new Date(), tdy = _ymdLocal(now), rows = [];
  if (L.groc) {
    const [a, b] = _limWeek(now), g = _limSum(_limSpends(a, b).filter(t => _LIM_GROC.test(t.category || ''))), over = g > L.groc;
    const pct = Math.min(100, g / L.groc * 100), col = over ? 'var(--cx-exp)' : pct >= 80 ? 'var(--cx-warn)' : 'var(--cx-inc)';
    rows.push(`<div class="lm-row"><span class="lm-ic"><i data-lucide="shopping-basket"></i></span><div class="lm-tx"><b>Groceries this week</b>
      <small>${fmt(Math.round(g))} of ${fmt(L.groc)} · ${over ? fmt(Math.round(g - L.groc)) + ' over' : fmt(Math.round(L.groc - g)) + ' left'}</small>
      <div class="lm-bar"><i style="width:${pct.toFixed(0)}%;background:${col}"></i></div></div></div>`);
  }
  if (L.eat) {
    const today = _limSpends(tdy, tdy), f = _limSum(today.filter(t => _LIM_FOOD.test((t.category || '').trim())));
    const ok = today.length && !f;
    rows.push(`<div class="lm-row"><span class="lm-ic ${f ? 'bad' : ok ? 'ok' : ''}"><i data-lucide="${f ? 'utensils' : ok ? 'check' : 'utensils'}"></i></span><div class="lm-tx"><b>No eating out today</b>
      <small>${f ? 'Eating out ' + fmt(Math.round(f)) + ' today' : ok ? 'Done · only home food today' : 'Nothing logged yet today'}</small></div></div>`);
  }
  return `<div class="hx-card lm"><div class="lm-hd"><span>Daily limits</span><button type="button" class="lm-ed" onclick="openLimits()">Edit</button></div>${rows.join('')}</div>`;
}

function openLimits() {
  const L = limitsCfg();
  openModal('Daily limits', `<div class="lm-form">
    <label>Daily spending cap (₹)<input id="lm-cap" type="number" inputmode="numeric" min="0" placeholder="e.g. 250" value="${L.cap || ''}"></label>
    <small>Everyday spends only. EMI, rent, loans and other fixed costs are not counted. Empty = off (Today uses your monthly budget).</small>
    <label>Groceries per week (₹)<input id="lm-groc" type="number" inputmode="numeric" min="0" placeholder="e.g. 1000" value="${L.groc || ''}"></label>
    <small>Monday to Sunday. When set, groceries leave the daily cap. Empty = off.</small>
    <label class="lm-chk"><input id="lm-eat" type="checkbox" ${L.eat ? 'checked' : ''}> Track "No eating out today"</label>
    <button type="button" class="btn btn-primary" onclick="saveLimits()">Save</button>
  </div>`);
}
function saveLimits() {
  const n = id => Math.max(0, Math.round(+(document.getElementById(id) || {}).value || 0));
  STATE.settings = STATE.settings || {};
  STATE.settings.dailyCap = n('lm-cap');
  STATE.settings.groceryWeek = n('lm-groc');
  STATE.settings.trackEatOut = !!(document.getElementById('lm-eat') || {}).checked;
  saveState();
  closeModal();
  if (typeof toast === 'function') toast('Daily limits saved', 'success');
  if (typeof navigate === 'function') navigate(currentPage || 'transactions', true);
}

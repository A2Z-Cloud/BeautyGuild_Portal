/* Staff Workspace Round 2, phase B: the pure rules behind the journey steps (W3) and the review, quote and payment page (W5).
 * No DOM here, so the node tests can run it. v12-journeys.js and widget.js call it. It does not call the portal. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BGR2Review = api;
})(this, function () {
  'use strict';
  const text = v => (v == null ? '' : String(v).trim());
  const staffRules = () => (typeof window !== 'undefined' && window.BGR2Staff) || null;

  /* ---- W3: interests, branch, start date ---- */
  // The fixed list the Contact's Interests field takes. The ids are the portal's own (membershipPlan.js).
  const INTERESTS = [
    { value: 'hair', label: 'Hair' },
    { value: 'beauty', label: 'Beauty' },
    { value: 'nails', label: 'Nails' },
    { value: 'holistic', label: 'Holistic' },
  ];
  // The first branch ticked from the interests, in the Guild's order (portal BRANCH_PRIORITY). There is no primary branch question.
  const BRANCH_PRIORITY = ['beauty', 'holistic', 'nails', 'hair'];
  const branchesForInterests = (interests = []) => BRANCH_PRIORITY.filter(id => (Array.isArray(interests) ? interests : []).includes(id));
  const branchOf = a => text(a && a.branch) || branchesForInterests(a && a.interests)[0] || '';
  const START_CAPTION = 'This can only be amended with management approval';
  const DAY = 86400000;
  const isoDay = d => new Date(d).toISOString().slice(0, 10);
  const todayISO = (now = Date.now) => isoDay(now());
  const startWindow = (now = Date.now) => ({ min: todayISO(now), max: isoDay(now() + 30 * DAY) });
  const startIssue = (value, now = Date.now) => {
    const v = text(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Enter the start date.';
    const w = startWindow(now);
    if (v < w.min) return 'The start date cannot be in the past.';
    if (v > w.max) return 'The start date can be up to 30 days ahead.';
    return '';
  };
  // Ways of working: several answers. An older draft kept one value.
  const workingList = w => (Array.isArray(w) ? w : w ? [w] : []).map(String).filter(Boolean);
  // The application type follows from the route taken: a membership picked to renew or upgrade, else new.
  const purchaseTypeOf = a => (a && a.previousId ? (a.changeType === 'upgrade' ? 'upgrade' : 'renewal') : 'new');

  /* ---- W5: money, lines, state ---- */
  const pounds = p => (Number.isFinite(Number(p)) ? '£' + (Number(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—');
  // "1 × £55.00": the quantity then the unit price. Never "× 1£55.00".
  const qtyText = (qty, unitPence) => (Number.isFinite(Number(qty)) ? Number(qty) : 1) + ' × ' + pounds(unitPence);
  const lineView = l => ({
    name: text(l.name) || 'Item',
    qty: qtyText(l.quantity || 1, l.unitPence != null ? l.unitPence : (Number(l.totalPence) / (Number(l.quantity) || 1))),
    total: pounds(l.totalPence),
  });

  // The state line: Not quoted, Quote out of date (an answer changed), Verified quote, Referred, Payment link sent, Paid.
  function quoteState(j, fingerprint) {
    if (j.paid || j.paymentAlreadyPaid) return { id: 'paid', label: 'Paid', tone: 'ok' };
    const q = j.liveQuote && j.liveQuote.quote;
    if (!q) return { id: 'not-quoted', label: 'Not quoted', tone: 'neutral' };
    if (j.lastQuoteInputs && fingerprint && j.lastQuoteInputs !== fingerprint) return { id: 'out-of-date', label: 'Quote out of date: an answer changed', tone: 'warn' };
    if (q.blocked || q.payable === false || (q.staff && q.staff.referral && q.staff.referral.blocksPayment) || declarationLock(j)) return { id: 'referred', label: 'Referred', tone: 'danger' };
    if (j.paymentLink) return { id: 'link-sent', label: 'Payment link sent', tone: 'info' };
    return { id: 'verified', label: 'Verified quote', tone: 'ok' };
  }

  // The payment link is locked, with the reason, while a referral is uncleared or the quote cannot be paid.
  function linkLock(j, fingerprint) {
    const q = j.liveQuote && j.liveQuote.quote;
    // The server refused an earlier attempt because a referral is not cleared. The lock stays, but pressing the button tries again (retry), because a
    // manager may have cleared it in the CRM since.
    if (j.referralLock) return { locked: true, retry: true, reason: j.referralLock };
    if (!q) return { locked: true, reason: 'Calculate a quote first.' };
    if (j.lastQuoteInputs && fingerprint && j.lastQuoteInputs !== fingerprint) return { locked: true, reason: 'An answer changed. Recalculate the quote first.' };
    const decl = declarationLock(j);
    if (decl) return { locked: true, reason: decl };
    const sv = q.staff && q.staff.referral;
    if (sv && sv.blocksPayment) return { locked: true, reason: 'Referred' + (sv.reasons && sv.reasons.length ? ': ' + sv.reasons.join(', ') : '') + '. A manager must clear the referral in the CRM before a link can be made.' };
    if (q.blocked) return { locked: true, reason: text(q.blocked.riskMessage || q.blocked.message || (q.blocked.reasons || []).join(' ')) || 'Referred: a manager must clear the referral in the CRM before a link can be made.' };
    if (q.payable === false) return { locked: true, reason: 'This quote cannot be paid for online.' };
    if (j.discountedQuote) return { locked: true, reason: 'A voucher or code discount cannot be applied to a payment link yet. Remove it and recalculate. A staff waiver can go on a link.' };
    if (!termsConfirmed(j.answers)) return { locked: true, reason: 'The Terms of Business and Code of Ethics have not been confirmed. Go back to the declarations step.' };
    return { locked: false, reason: '' };
  }
  // A declaration answered No is a referral. It is shown on the review and keeps the link locked, whatever else the quote says.
  function declarationLock(j) {
    const S = staffRules();
    const issues = S && S.DECLARATION_STATEMENTS ? S.declarationIssues(j.answers || {}, S.DECLARATION_STATEMENTS) : [];
    return issues.length ? 'A declaration was answered No (' + issues.map(i => 'declaration ' + (i.index + 1)).join(', ') + '). It is a referral: a manager must clear it before a payment link can be made.' : '';
  }
  // The referral text for a quote, for the banner and tab chip.
  function referralOf(q) {
    if (!q) return '';
    const sv = q.staff && q.staff.referral;
    if (sv && sv.blocksPayment) return 'Referred: ' + ((sv.reasons || []).join(', ') || 'a manager must clear it');
    return q.blocked ? text(q.blocked.riskMessage || q.blocked.message || (q.blocked.reasons || []).join(' ')) || 'Referred' : '';
  }
  // One confirmation only: the declarations step. There is no second tick on the payment panel.
  const termsConfirmed = a => !!a && (a.accepted === true || a.accepted === 'yes' || a.insEthicsAccepted === 'yes');

  // The payment link body. P3c: the cleared-referral check compares an answers hash that includes the start date, so the start date is always
  // sent explicitly (today if the agent never changed it), never left for the server to default.
  function linkRequest(base, a, now = Date.now) {
    const start = /^\d{4}-\d{2}-\d{2}$/.test(text(base.start)) ? base.start : /^\d{4}-\d{2}-\d{2}$/.test(text(a && a.start)) ? a.start : todayISO(now);
    const out = { ...base, start, accepted: termsConfirmed(a) ? 'yes' : '' };
    if (a && a.referralPolicyId) out.policyId = String(a.referralPolicyId);
    return out;
  }

  /* ---- W5: call recording pop-ups ---- */
  const RECORDING = {
    before: { title: 'Call recording', body: 'Please remember to turn off the call recording before the payment link is made.', yes: 'Recording is off, make the link', no: 'Not yet' },
    after: { title: 'Payment received', body: 'Please remember to turn the call recording back on.', yes: 'Done' },
  };

  /* ---- W5: readable review sections with Edit links ---- */
  const valueText = (f, raw) => {
    if (Array.isArray(raw)) return raw.map(x => (x && typeof x === 'object' ? [x.firstName, x.lastName || x.surname].filter(Boolean).join(' ') + (x.type ? ' (' + x.type + ')' : '') : labelFor(f, x))).filter(Boolean).join(', ');
    if (raw === true) return 'Yes';
    if (raw === false) return 'No';
    return labelFor(f, raw);
  };
  const labelFor = (f, v) => {
    const o = (f.options || []).map(x => (typeof x === 'string' ? { value: x, label: x } : x)).find(x => String(x.value) === String(v));
    return o ? o.label : text(v);
  };
  // steps: the visible steps; fields hidden by their own rule are skipped. Each section carries the step index so "Edit" can go back to it.
  function reviewSections(steps, answers, show = () => true) {
    const out = [];
    steps.forEach((s, i) => {
      const rows = (s.fields || [])
        .filter(f => show(f, answers) && f.type !== 'courses')
        .map(f => ({ name: f.name, label: text(f.label).replace(/\s*\*$/, ''), value: valueText(f, answers[f.name]) }))
        .filter(r => r.value !== '');
      if (rows.length) out.push({ id: s.id, title: s.title, step: i, rows });
    });
    return out;
  }
  const missingNames = (errors, fields) => Object.keys(errors || {}).map(k => text((fields.find(f => f.name === k) || {}).label || k).replace(/\s*\*$/, ''));

  /* ---- W5: payment polling ---- */
  // Polls GET /staff/payment-status (action payment_status) until paid, expired or the limit. `call` and `wait` are injected so it can be tested.
  // The Stripe session id inside a payment link (or the id itself). The CRM function takes the id, never the whole link.
  const sessionIdOf = link => (String(link || '').match(/cs_(?:test|live)_[A-Za-z0-9]{6,200}/) || [''])[0];
  async function pollPayment({ call, link, onUpdate = () => {}, wait, cancelled = () => false, intervalMs = 5000, maxTries = 120 }) {
    const sessionId = sessionIdOf(link);
    if (!sessionId) return { paid: false, error: 'No payment session in the link.' };
    for (let i = 0; i < maxTries; i += 1) {
      if (cancelled()) return { paid: false, cancelled: true };
      let status;
      try {
        status = await call('payment_status', { sessionId });
      } catch (e) {
        onUpdate({ error: String((e && e.message) || e) });
        status = null;
      }
      const p = status && status.payment;
      if (p) {
        onUpdate({ status: p.status, paid: p.paid });
        if (p.paid) return { paid: true, payment: p };
        if (p.status === 'expired') return { paid: false, expired: true, payment: p };
      }
      await wait(intervalMs);
    }
    return { paid: false, timedOut: true };
  }

  return { sessionIdOf, declarationLock, referralOf, INTERESTS, BRANCH_PRIORITY, branchesForInterests, branchOf, START_CAPTION, todayISO, startWindow, startIssue, workingList, purchaseTypeOf, pounds, qtyText, lineView, quoteState, linkLock, termsConfirmed, linkRequest, RECORDING, reviewSections, missingNames, pollPayment };
});

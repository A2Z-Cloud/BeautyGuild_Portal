'use strict';
// Payment from a stored policy (Staff Workspace Round 2 spec, decision D9). A policy that was referred and whose referral a manager has cleared
// in the CRM (Referral_Reason and Referral_Cleared_On) can be paid for through the staff payment link. The Stripe session is built from the
// cover rows already stored on Insurance_Extension (what the manager cleared), not from a new quote. A fresh quote from the answers is made too,
// and the link is refused with both totals when they differ by more than a penny, unless the caller sends acceptNewPrice: true (the link is then
// made at the STORED price; the audit note records both). The quote expiry is kept: a quote that has passed is refused, and the Stripe session
// never outlives it. Voucher and waiver discounts are not part of this (a link with one is still refused by the staff payment link).
const { HttpError } = require('./errors');
const { coverLabel } = require('./cover');
const { IPT_SKU } = require('./insurance');

const uri = value => encodeURIComponent(String(value));
const text = v => (v == null ? '' : String(v).trim());
const pence = v => Math.round(Number(v || 0) * 100);
const PAYABLE = new Set(['Referred', 'Ready for Payment']);
// Stripe needs a session to last at least 30 minutes.
const MIN_SESSION_MS = 31 * 60 * 1000;
// and at most 24 hours; the portal's own quotes use 23 hours 50 minutes.
const SESSION_MAX_MS = (23 * 60 + 50) * 60 * 1000;
const refuse = (status, code, message, details) => {
  throw new HttpError(status, code, message, details);
};

async function relatedIds(crm, req, module, field, policyId) {
  const rows = await crm(req, module + '/search?criteria=' + uri('(' + field + ':equals:' + policyId + ')'));
  return rows.filter(r => String(r[field]?.id || policyId) === String(policyId)).map(r => String(r.id));
}

// Reads and checks the stored policy. Returns what the session is built from. Nothing is written.
async function loadStoredPolicy({ crm, req, contactId, policyId, territoryField = '', now = Date.now }) {
  const fields = [
    'Contact',
    'Membership',
    'Application_Status',
    'Referral_Reason',
    'Referral_Cleared_On',
    'Quote_Expiry',
    'Stripe_Checkout_Session_ID',
    'Payment_Frequency',
    ...(territoryField ? [territoryField] : []),
  ];
  const policy = (await crm(req, 'Insurance_Policy/' + uri(policyId) + '?fields=' + uri(fields.join(','))))[0];
  if (!policy || String(policy.id) !== String(policyId) || String(policy.Contact?.id) !== String(contactId))
    refuse(404, 'NOT_FOUND', 'Policy not found.');
  const status = text(policy.Application_Status);
  if (status === 'Expired') refuse(409, 'QUOTE_EXPIRED', 'This quote has expired. Quote it again.');
  if (!PAYABLE.has(status)) refuse(409, 'NOT_PAYABLE', 'This policy cannot be paid for through a link.');
  const reason = text(policy.Referral_Reason);
  if (!reason)
    refuse(409, 'NOT_A_REFERRAL', 'This policy was not referred. Use the normal payment link with the answers.');
  if (!text(policy.Referral_Cleared_On))
    refuse(409, 'REFERRAL_NOT_CLEARED', 'The referral has not been cleared by a manager yet.', { reason });
  const today = new Date(now()).toISOString().slice(0, 10);
  const expiry = text(policy.Quote_Expiry).slice(0, 10) || null;
  if (expiry && expiry < today) refuse(409, 'QUOTE_EXPIRED', 'This quote has expired. Quote it again.');
  if (text(policy.Payment_Frequency) === 'Monthly')
    refuse(
      422,
      'MONTHLY_NOT_SUPPORTED',
      'A stored policy can be paid yearly only. Monthly payment is not supported here.',
    );
  // The session lasts a day at most (Stripe) and never beyond the quote's last day.
  let expiresAtMs = null;
  if (expiry) {
    expiresAtMs = Date.parse(expiry + 'T23:59:59Z');
    if (expiresAtMs - now() < MIN_SESSION_MS)
      refuse(
        409,
        'QUOTE_EXPIRING',
        'This quote expires too soon to pay for. Ask for it to be extended or quote it again.',
      );
  }
  const extensions = (
    await crm(req, 'Insurance_Extension/search?criteria=' + uri('(Policy:equals:' + policyId + ')'))
  ).filter(r => String(r.Policy?.id || policyId) === String(policyId));
  if (!extensions.length) refuse(409, 'NO_COVER_ROWS', 'This policy has no stored cover to pay for.');
  const rows = extensions.map(r => {
    const row = {
      id: String(r.id),
      code: text(r.Cover_Code),
      type: text(r.Cover_Type),
      label: coverLabel(r.Cover_Code, r.Cover_Type),
      netPence: pence(r.Premium_Net),
      iptPence: pence(r.IPT_Amount),
      grossPence: pence(r.Gross_Amount),
      sumInsured: r.Sum_Insured == null || r.Sum_Insured === '' ? null : Number(r.Sum_Insured),
    };
    if (!row.code || row.netPence <= 0 || Math.abs(row.netPence + row.iptPence - row.grossPence) > 1)
      refuse(409, 'COVER_ROWS_INCONSISTENT', 'The stored cover does not add up. Ask the Insurance team to check it.');
    return row;
  });
  const sum = key => rows.reduce((t, r) => t + r[key], 0);
  const [premisesIds, peopleIds, declarationIds] = await Promise.all([
    relatedIds(crm, req, 'Insured_Premises', 'Policy', policyId),
    relatedIds(crm, req, 'Insured_People', 'Policy', policyId),
    relatedIds(crm, req, 'Declarations', 'Insurance_Policy', policyId),
  ]);
  return {
    policyId: String(policyId),
    reason,
    expiry,
    expiresAtMs,
    sessionId: text(policy.Stripe_Checkout_Session_ID) || null,
    territory: territoryField ? text(policy[territoryField]).toLowerCase() : '',
    rows,
    netPence: sum('netPence'),
    iptPence: sum('iptPence'),
    grossPence: sum('grossPence'),
    ids: {
      policyId: String(policyId),
      premisesId: premisesIds[0] || null,
      insuredPeopleIds: peopleIds,
      extensionIds: rows.map(r => r.id),
      declarationsId: declarationIds[0] || null,
    },
  };
}

// Turns the priced request (checkout.js build) into the stored policy's payment. `b` was built from the staff member's answers with quote: true,
// so b.prepared.quote is the FRESH quote. Returns b changed in place: the cover rows and IPT lines are the stored ones (the employee fee lines
// stay as built, since they are the live membership price and not part of the cleared cover), the records already exist, and nothing is
// recorded again.
function applyStoredPolicy(b, stored, { acceptNewPrice = false, now = Date.now } = {}) {
  const fresh = b.prepared.quote;
  if (!fresh || b.service.title !== 'Insurance')
    refuse(422, 'INVALID_REQUEST', 'A stored policy is paid for as insurance, with the answers it was quoted from.');
  const diff = Math.abs(fresh.totalPence - stored.grossPence);
  const totals = { storedPence: stored.grossPence, freshPence: fresh.totalPence, differencePence: diff };
  stored.totals = { ...totals, accepted: diff > 1 };
  if (diff > 1 && acceptNewPrice !== true)
    refuse(
      409,
      'PRICE_CHANGED',
      'The price has changed since the referral was cleared: stored ' +
        (stored.grossPence / 100).toFixed(2) +
        ', quoted now ' +
        (fresh.totalPence / 100).toFixed(2) +
        '. Send acceptNewPrice to make the link at the stored price anyway.',
      totals,
    );
  const meta = b.prepared.metadata({ total: '0.00', insuranceIds: null, fees: b.fees });
  if (stored.territory && meta.territory && stored.territory !== meta.territory)
    refuse(422, 'TERRITORY_MISMATCH', "The country in the answers does not match the policy's territory.");
  const skuByCode = Object.fromEntries((fresh.rows || []).map(r => [r.code, r.sku]));
  // The line names a customer sees on the Stripe page: the quote's own label for the cover, else the stored cover's.
  const labelByCode = Object.fromEntries((fresh.rows || []).map(r => [r.code, r.label]));
  const yearly = b.lines.find(l => !l.fee && !l.item)?.interval || null;
  const lines = stored.rows.map(r => ({
    item: null,
    sku: skuByCode[r.code] || null,
    name: 'Insurance - ' + (labelByCode[r.code] || r.label),
    quantity: 1,
    priceId: null,
    unitPence: r.netPence,
    totalPence: r.netPence,
    interval: yearly,
    term: 'ongoing',
  }));
  if (stored.iptPence)
    lines.push({
      item: null,
      sku: IPT_SKU,
      name: 'Insurance Premium Tax (' + Math.round((stored.iptPence / stored.netPence) * 100) + '%)',
      quantity: 1,
      priceId: null,
      unitPence: stored.iptPence,
      totalPence: stored.iptPence,
      interval: yearly,
      term: 'ongoing',
    });
  b.lines = [...lines, ...b.lines.filter(l => l.fee)];
  b.totalPence = b.annualPence = b.lines.reduce((t, l) => t + l.totalPence, 0);
  const original = b.prepared.metadata;
  const pounds = p => (p / 100).toFixed(2);
  b.prepared = {
    ...b.prepared,
    blocked: null,
    refer: null,
    // The records already exist: hand their ids to the session instead of creating them again.
    beforePay: async () => stored.ids,
    existingSessionId: stored.sessionId,
    expiresAt: stored.expiresAtMs ? new Date(Math.min(stored.expiresAtMs, now() + SESSION_MAX_MS)) : null,
    metadata: args => ({
      ...original(args),
      insurance_amount: pounds(stored.grossPence),
      insurance_net_amount: pounds(stored.netPence),
      insurance_ipt_amount: pounds(stored.iptPence),
    }),
  };
  return b;
}

module.exports = { loadStoredPolicy, applyStoredPolicy };

'use strict';
// Read-only account foundation. The CRM renewal fields are proposals until Development integration confirms them.
// The auto-renewal preference is not read here: it belongs to /portal/auto-renew (autoRenew.js, K11), which knows the
// configured field name and its Yes/No values. This route picks the same records K11 does: the current membership
// (activeMembership) and the first in-force policy (POLICY_NOT_IN_FORCE), so drafts, quotes, referrals and lapsed
// records never show.
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { activeMembership, POLICY_NOT_IN_FORCE } = require('./catalogue');
const uri = value => encodeURIComponent(String(value));
const date = value => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : null);
const frequency = value => (value === 'Annual' || value === 'Monthly' ? value : null);
const MAPS = {
  membership: row => ({
    paymentFrequency: frequency(row.Membership_Subscription_Type),
    nextPaymentDate: date(row.Next_Payment_Date),
    termEnd: date(row.Expiry_Date),
  }),
  insurance: row => ({
    paymentFrequency: frequency(row.Payment_Frequency),
    nextPaymentDate: null,
    termEnd: date(row.Policy_End_Date),
  }),
};
function mapItem(kind, row) {
  return {
    id: String(row.id),
    kind,
    ...MAPS[kind](row),
    // Pending the K12/Creator contract: no balance, instalment count or history is inferred from a price or a
    // rolling subscription.
    instalments: null,
    outstandingBalancePence: null,
    paymentHistory: null,
  };
}
// The current policy row for a Contact: the first in-force one, read whole. Shared with the staff route (staffRenewals.js).
async function currentPolicy(req, call, contactId) {
  const rows = await call(
    req,
    'Insurance_Policy/search?criteria=' +
      uri('(Contact:equals:' + contactId + ')') +
      '&fields=Contact,Application_Status',
  );
  const inForce = rows.filter(
    p =>
      String(p.Contact?.id || contactId) === String(contactId) &&
      !POLICY_NOT_IN_FORCE.has(String(p.Application_Status || '').trim()),
  )[0];
  return inForce ? (await call(req, 'Insurance_Policy/' + uri(inForce.id)))[0] || null : null;
}
// What /portal/renewal-account returns for a Contact, with the CRM rows it was built from (so the staff route can add its own fields to them).
async function loadRenewalAccount(req, call, contactId) {
  const [member, policy] = await Promise.all([
    activeMembership(req, call, contactId),
    currentPolicy(req, call, contactId),
  ]);
  const deal = member ? (await call(req, 'Deals/' + uri(member.id)))[0] : null;
  const items = [];
  if (deal) items.push(mapItem('membership', deal));
  if (policy) items.push(mapItem('insurance', policy));
  return { items, deal: deal || null, policy: policy || null };
}
function registerRenewalAccountRoutes(
  app,
  { enabled, getCurrentUser, getCrmHeaders, crmApiDomain, fetchImpl = fetch },
) {
  const router = express.Router();
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  router.get('/', async (req, res, next) => {
    try {
      if (!enabled) throw new HttpError(503, 'RENEWALS_DISABLED', 'Renewal account details are not available yet.');
      const contact = await resolveContact(req, call, await getCurrentUser(req));
      res.json({ items: (await loadRenewalAccount(req, call, contact.id)).items });
    } catch (error) {
      next(error);
    }
  });
  app.use('/portal/renewal-account', router);
}
module.exports = { registerRenewalAccountRoutes, mapItem, loadRenewalAccount };

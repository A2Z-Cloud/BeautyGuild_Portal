'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const uri = value => encodeURIComponent(String(value));
const ownerId = row => String(row?.Contact?.id || '');
const inForce = (start, end, today) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(start || '')) &&
  /^\d{4}-\d{2}-\d{2}$/.test(String(end || '')) &&
  start <= today &&
  today <= end;
function eligibleMembership(rows, contactId, today) {
  return rows.find(
    row =>
      ownerId(row) === contactId &&
      row.Current_Membership_Status === 'Current' &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(row.Current_Membership_Expiry || '')) &&
      row.Current_Membership_Expiry >= today,
  );
}
function hasInsurance(rows, contactId, today) {
  return rows.some(
    row =>
      ownerId(row) === contactId &&
      row.Policy_Status === 'Active' &&
      String(row.Payment_Status || '').toLowerCase() === 'paid' &&
      inForce(row.Policy_Start_Date, row.Policy_End_Date, today),
  );
}
function registerProfessionalRegisterRoutes(
  app,
  { enabled, writesEnabled, module, getCurrentUser, getCrmHeaders, crmApiDomain, fetchImpl = fetch, now = Date.now },
) {
  const router = express.Router();
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const writer = createCrmWriter({ getCrmHeaders, crmApiDomain, fetchImpl });
  router.use(async (req, res, next) => {
    try {
      if (!enabled) throw new HttpError(503, 'REGISTER_DISABLED', 'The Professional Register is not available yet.');
      req.portalContact = await resolveContact(req, call, await getCurrentUser(req));
      next();
    } catch (error) {
      next(error);
    }
  });
  const safe = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (error) {
      next(error);
    }
  };
  async function eligibility(req) {
    const contactId = String(req.portalContact.id);
    const today = new Date(now()).toISOString().slice(0, 10);
    const [memberships, policies] = await Promise.all([
      call(
        req,
        'Membership/search?criteria=' +
          uri('(Contact:equals:' + contactId + ')') +
          '&fields=' +
          uri('Contact,Current_Membership_Status,Current_Membership_Expiry'),
      ),
      call(
        req,
        'Insurance_Policy/search?criteria=' +
          uri('(Contact:equals:' + contactId + ')') +
          '&fields=' +
          uri('Contact,Policy_Status,Payment_Status,Policy_Start_Date,Policy_End_Date'),
      ),
    ]);
    const membership = eligibleMembership(memberships, contactId, today);
    const insuranceInForce = hasInsurance(policies, contactId, today);
    return {
      canActivate: Boolean(membership && insuranceInForce),
      membershipId: membership ? String(membership.id) : null,
      insuranceInForce,
      reason: !membership ? 'MEMBERSHIP_NOT_CURRENT' : !insuranceInForce ? 'INSURANCE_EVIDENCE_PENDING' : null,
    };
  }
  async function ownEntry(req) {
    if (!module) return null;
    const contactId = String(req.portalContact.id);
    const rows = await call(
      req,
      module +
        '/search?criteria=' +
        uri('(Contact:equals:' + contactId + ')') +
        '&fields=' +
        uri('Contact,Membership,Published,Staff_Unpublish,Registration_Status,Registration_End_Date'),
    );
    const owned = rows.filter(row => ownerId(row) === contactId);
    if (owned.length > 1) throw new HttpError(409, 'DUPLICATE_ENTRY', 'The Guild needs to check your registration.');
    const entry = owned[0];
    return entry
      ? {
          id: String(entry.id),
          published: entry.Published === true && entry.Staff_Unpublish !== true,
          staffUnpublished: entry.Staff_Unpublish === true,
          status: entry.Registration_Status || null,
          endDate: entry.Registration_End_Date || null,
        }
      : null;
  }
  router.get(
    '/me',
    safe(async (req, res) => {
      const [eligibilityResult, entry] = await Promise.all([eligibility(req), ownEntry(req)]);
      res.json({ eligibility: eligibilityResult, entry });
    }),
  );
  router.post(
    '/activate',
    safe(async (req, res) => {
      if (!writesEnabled || !module)
        throw new HttpError(503, 'REGISTER_WRITES_DISABLED', 'Registration activation is not available yet.');
      const eligible = await eligibility(req);
      if (!eligible.canActivate)
        throw new HttpError(409, eligible.reason, 'Your registration cannot be activated yet.');
      const existing = await ownEntry(req);
      if (existing) return res.json({ entry: existing, existing: true });
      await writer.create(req, module, {
        Contact: req.portalContact.id,
        Membership: eligible.membershipId,
        Published: true,
        Activated_On: new Date(now()).toISOString().slice(0, 10),
        Last_Edited_By: 'Portal',
      });
      res.status(201).json({ entry: await ownEntry(req), existing: false });
    }),
  );
  app.use('/portal/register', router);
}
module.exports = { registerProfessionalRegisterRoutes, eligibleMembership, hasInsurance };

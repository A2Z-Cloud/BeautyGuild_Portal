'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const { syncToWebsite } = require('./websiteSync');
const uri = value => encodeURIComponent(String(value));
// The CRM fields the website feed needs for a register entry (professional-register-spec.md, section 10, D12): the
// eligibility fields (Published, Staff_Unpublish, Registration_Status) plus the mapping fields websiteSync.js's
// registerEntryPayload reads, and Website_ID to compare against after a push. Shared by this module's own
// push-on-save hook (T15b) and the A9 signed route (websiteSyncRoute.js), so neither reads a different set of fields.
const REGISTER_SYNC_FIELDS =
  'Published,Staff_Unpublish,Registration_Status,Website_ID,Name,Membership_Number,Branches,Photo';
// CRM record ids grow over time, so the shorter, then lexically smaller, id is the older record.
const byOldestId = (a, b) => String(a.id).length - String(b.id).length || String(a.id).localeCompare(String(b.id));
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
  {
    enabled,
    writesEnabled,
    module,
    membershipNumberField = '',
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain,
    fetchImpl = fetch,
    now = Date.now,
    config = {},
    log = console.log,
  },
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
          uri(
            'Contact,Current_Membership_Status,Current_Membership_Expiry' +
              (membershipNumberField ? ',' + membershipNumberField : ''),
          ),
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
      membershipNumber:
        membership && membershipNumberField && membership[membershipNumberField] != null
          ? String(membership[membershipNumberField])
          : null,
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
        uri('Contact,Membership,Registration_End_Date,' + REGISTER_SYNC_FIELDS),
    );
    // One entry per Contact. Two concurrent activations can still create two rows until a CRM unique rule on Contact is
    // verified (PR #170, Q9), so the oldest (lowest id) is used and the member is never trapped on a duplicate.
    const owned = rows.filter(row => ownerId(row) === contactId).sort(byOldestId);
    const entry = owned[0];
    return entry
      ? {
          id: String(entry.id),
          published: entry.Published === true && entry.Staff_Unpublish !== true,
          staffUnpublished: entry.Staff_Unpublish === true,
          status: entry.Registration_Status || null,
          endDate: entry.Registration_End_Date || null,
          // The raw CRM row, for the website push below (T15b): has the eligibility fields plus the mapping fields
          // registerEntryPayload reads (REGISTER_SYNC_FIELDS) and Website_ID, nothing this route's own response
          // shape above did not already read from CRM.
          record: entry,
        }
      : null;
  }
  // A member saves or activates an entry (D4, section 10, point 1): push at once if it is published - this is almost
  // always a no-op right after activate (see the comment in /activate below), but still wired in for correctness and
  // for any future place that re-reads an entry after a CRM-side change. WordPress being down must never block a
  // member save (section 10, Failures): the CRM write already happened before this is called, so a failure here is
  // logged and swallowed, never thrown. T15c (retries, Website_Sync_Status) is explicitly out of scope here.
  async function pushEntryToWebsite(req, entry) {
    if (!entry) return;
    try {
      const result = await syncToWebsite({
        kind: 'register_entry',
        record: entry.record,
        postType: config.websiteRegisterPostType,
        config,
        fetchImpl,
        now,
      });
      if (result.websiteId != null && String(result.websiteId) !== String(entry.record.Website_ID || ''))
        await writer.update(req, module, entry.id, { Website_ID: result.websiteId });
    } catch (err) {
      log(
        JSON.stringify({
          event: 'website_sync_push',
          source: 'register_activate',
          id: entry.id,
          outcome: 'error',
          code: err && err.code,
          message: err && err.message,
        }),
      );
    }
  }
  // The route's own response never includes the raw CRM record (REGISTER_SYNC_FIELDS) ownEntry also reads for the
  // website push below - that stays internal to this module.
  const publicEntry = entry =>
    entry
      ? {
          id: entry.id,
          published: entry.published,
          staffUnpublished: entry.staffUnpublished,
          status: entry.status,
          endDate: entry.endDate,
        }
      : null;
  router.get(
    '/me',
    safe(async (req, res) => {
      const [eligibilityResult, entry] = await Promise.all([eligibility(req), ownEntry(req)]);
      res.json({ eligibility: eligibilityResult, entry: publicEntry(entry) });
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
      if (existing) {
        await pushEntryToWebsite(req, existing);
        return res.json({ entry: publicEntry(existing), existing: true });
      }
      // Published is not set here: PR #170 section 5.3 says it follows the member's choice and section 6 says the
      // scheduled CRM function sets it. Membership_Number is copied only when its source field is configured.
      const createdId = await writer.create(req, module, {
        Contact: req.portalContact.id,
        Membership: eligible.membershipId,
        ...(eligible.membershipNumber ? { Membership_Number: eligible.membershipNumber } : {}),
        Activated_On: new Date(now()).toISOString().slice(0, 10),
        Last_Edited_By: 'Portal',
      });
      const entry = await ownEntry(req);
      await pushEntryToWebsite(req, entry);
      // A concurrent activation may have won: answer with the oldest entry either way.
      res
        .status(entry && entry.id === createdId ? 201 : 200)
        .json({ entry: publicEntry(entry), existing: !entry || entry.id !== createdId });
    }),
  );
  app.use('/portal/register', router);
}
module.exports = {
  registerProfessionalRegisterRoutes,
  eligibleMembership,
  hasInsurance,
  byOldestId,
  ownerId,
  REGISTER_SYNC_FIELDS,
};

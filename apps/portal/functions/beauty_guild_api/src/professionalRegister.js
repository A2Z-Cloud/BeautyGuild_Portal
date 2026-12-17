'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const { syncToWebsite } = require('./websiteSync');
const { syncSuccessFields, recordSyncFailure } = require('./websiteSyncState');
const { getWordPressMediaUrl } = require('./wordpress');
const toMediaId = value => {
  const n = Number(value);
  return value != null && value !== '' && Number.isFinite(n) ? n : null;
};
const uri = value => encodeURIComponent(String(value));
// The CRM fields the website feed needs for a register entry (professional-register-spec.md, section 10, D12): the
// eligibility fields (Published, Staff_Unpublish, Registration_Status) plus the mapping fields websiteSync.js's
// registerEntryPayload reads, and Website_ID to compare against after a push. Website_Sync_Status/Website_Sync_Error
// (T15c) are read so a failed push's escalation (websiteSyncState.js's recordSyncFailure) has the record's CURRENT
// state without a second CRM read. Shared by this module's own push-on-save hook (T15b), the A9 signed route
// (websiteSyncRoute.js) and its nightly reconcile route, so none of them reads a different set of fields.
// Photo_Media_ID (task T15/websiteMedia.js) is the WordPress media id of the register photo, the field
// registerEntryPayload's mediaId(record.Photo_Media_ID) now reads - the raw CRM file field, Photo, is not read here:
// nothing else in the portal shows it to staff (checked, 13 Dec 2026), so there is no reason for this list to carry
// a field only the CRM's own layout still uses.
const REGISTER_SYNC_FIELDS =
  'Published,Staff_Unpublish,Registration_Status,Website_ID,Name,Membership_Number,Branches,Photo_Media_ID,Registration_End_Date,' +
  'Website_Sync_Status,Website_Sync_Error';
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
// A member saves or activates an entry (D4, section 10, point 1): push at once if it is published - this is almost
// always a no-op right after activate (see the comment in /activate below), but still wired in for correctness and
// for any future place that re-reads an entry after a CRM-side change. WordPress being down must never block a
// member save (section 10, Failures): the CRM write already happened before this is called, so a failure here is
// logged and swallowed, never thrown - a failed push still writes the record's sync-state fields (T15c,
// websiteSyncState.js's recordSyncFailure, itself never throwing either), but that write's own failure is also
// only ever logged, never thrown.
//
// A standalone, exported function (not a closure over registerProfessionalRegisterRoutes's own call/writer/config/
// fetchImpl/now/log) so websiteMedia.js's upload/remove route (task T15/the website sync image upload) can trigger
// the exact same push after writing a media id, without a third copy of this logic. Takes its dependencies
// explicitly; `module` is the CRM module name (config.registerModule) rather than captured from a route's own
// closure, for the same reason. `req` is kept as its own leading argument, not folded into the deps object, because
// (unlike call/writer/config/fetchImpl/now/log, each stable for the life of the function this module registers) it
// is the one thing that genuinely differs on every single request - writer.update and getCrmHeaders both need the
// real Express req to reach Catalyst's own per-request connection, so there is no value this module could sensibly
// default it to.
async function pushEntryToWebsite(req, { call, writer, config, fetchImpl, now, log }, module, entry) {
  if (!entry || !entry.record) return;
  let result;
  try {
    result = await syncToWebsite({
      kind: 'register_entry',
      record: entry.record,
      postType: config.websiteRegisterPostType,
      config,
      fetchImpl,
      now,
    });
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
    await recordSyncFailure({
      req,
      writer,
      module,
      id: entry.id,
      currentStatus: entry.record.Website_Sync_Status,
      currentError: entry.record.Website_Sync_Error,
      message: err && err.message,
      now,
      log,
    });
    return;
  }
  // One combined write: the sync-state fields (T15c) alongside Website_ID where it changed, so a successful push
  // never costs a second CRM round trip. Nothing is written for a benign 'skipped' action (switch off, no post
  // type configured, or simply not eligible with no Website_ID yet) - nothing was actually pushed to WordPress.
  const fields = result.action !== 'skipped' ? syncSuccessFields(now) : {};
  // Website_ID is a Text field on the CRM (confirmed live, 15 Dec 2026), not Number: writing the raw numeric
  // WordPress post id here causes a silent INVALID_DATA failure, swallowed by this function's own try/catch, which
  // means Website_ID never saves, so every later save treats the record as never-synced and creates a second
  // WordPress post instead of updating the first (the live duplicate-entries report, 13-15 Dec 2026).
  if (result.websiteId != null && String(result.websiteId) !== String(entry.record.Website_ID || ''))
    fields.Website_ID = String(result.websiteId);
  if (Object.keys(fields).length) await writer.update(req, module, entry.id, fields);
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
  // The dependency bag pushEntryToWebsite (above) needs, built once here rather than at each of its two call sites.
  const syncDeps = { call, writer, config, fetchImpl, now, log };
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
  const ENTRY_FIELDS = 'Contact,Membership,Registration_End_Date,' + REGISTER_SYNC_FIELDS;
  const mapEntry = entry => ({
    id: String(entry.id),
    published: entry.Published === true && entry.Staff_Unpublish !== true,
    staffUnpublished: entry.Staff_Unpublish === true,
    status: entry.Registration_Status || null,
    endDate: entry.Registration_End_Date || null,
    // The raw CRM row, for the website push below (T15b): has the eligibility fields plus the mapping fields
    // registerEntryPayload reads (REGISTER_SYNC_FIELDS) and Website_ID, nothing this route's own response
    // shape above did not already read from CRM.
    record: entry,
  });
  async function ownEntry(req) {
    if (!module) return null;
    const contactId = String(req.portalContact.id);
    const rows = await call(
      req,
      module + '/search?criteria=' + uri('(Contact:equals:' + contactId + ')') + '&fields=' + uri(ENTRY_FIELDS),
    );
    // One entry per Contact. Two concurrent activations can still create two rows until a CRM unique rule on Contact is
    // verified (PR #170, Q9), so the oldest (lowest id) is used and the member is never trapped on a duplicate.
    const owned = rows.filter(row => ownerId(row) === contactId).sort(byOldestId);
    return owned[0] ? mapEntry(owned[0]) : null;
  }
  // A read by record id, which does not wait for the CRM's search index. Used right after a create, when the search can
  // still miss the new row (9 December test: the member's page kept showing Activate and the website push was skipped).
  async function entryById(req, id) {
    try {
      const rows = await call(req, module + '/' + uri(id) + '?fields=' + uri(ENTRY_FIELDS));
      const row = Array.isArray(rows) ? rows.find(r => String(r.id) === String(id)) : null;
      return row ? mapEntry(row) : null;
    } catch {
      return null;
    }
  }
  // The route's own response never includes the raw CRM record (REGISTER_SYNC_FIELDS) ownEntry also reads for the
  // website push below - that stays internal to this module. photoUrl is resolved from the WordPress media id
  // (task T15/website-sync-portal-spec.md section 3.1) at read time rather than stored on the CRM, since the spec
  // fixes the CRM field set to the media id alone - best-effort, same as every other WordPress lookup in this app.
  async function publicEntry(entry) {
    if (!entry) return null;
    const photoMediaId = toMediaId(entry.record.Photo_Media_ID);
    const photoUrl =
      photoMediaId != null
        ? await getWordPressMediaUrl(
            {
              baseUrl: config.wordpressBaseUrl,
              username: config.wordpressUsername,
              appPassword: config.wordpressAppPassword,
              fetchImpl,
            },
            photoMediaId,
          )
        : null;
    return {
      id: entry.id,
      published: entry.published,
      staffUnpublished: entry.staffUnpublished,
      status: entry.status,
      endDate: entry.endDate,
      photoUrl,
    };
  }
  router.get(
    '/me',
    safe(async (req, res) => {
      const [eligibilityResult, entry] = await Promise.all([eligibility(req), ownEntry(req)]);
      res.json({ eligibility: eligibilityResult, entry: await publicEntry(entry) });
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
        await pushEntryToWebsite(req, syncDeps, module, existing);
        return res.json({ entry: await publicEntry(existing), existing: true });
      }
      // Published is not set here: PR #170 section 5.3 says it follows the member's choice and section 6 says the
      // scheduled CRM function sets it. Membership_Number is copied only when its source field is configured.
      // Name is the module's one mandatory field (the CRM refuses the record without it, 9 December test), and it is the name the website shows.
      const entryName =
        [req.portalContact.First_Name, req.portalContact.Last_Name]
          .map(v => String(v || '').trim())
          .filter(Boolean)
          .join(' ') || 'Guild member';
      const createdId = await writer.create(req, module, {
        Name: entryName,
        Contact: req.portalContact.id,
        Membership: eligible.membershipId,
        ...(eligible.membershipNumber ? { Membership_Number: eligible.membershipNumber } : {}),
        Activated_On: new Date(now()).toISOString().slice(0, 10),
        Last_Edited_By: 'Portal',
      });
      const entry = (await ownEntry(req)) || (await entryById(req, createdId));
      await pushEntryToWebsite(req, syncDeps, module, entry);
      // A concurrent activation may have won: answer with the oldest entry either way.
      res
        .status(entry && entry.id === createdId ? 201 : 200)
        .json({ entry: await publicEntry(entry), existing: !entry || entry.id !== createdId });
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
  pushEntryToWebsite,
};

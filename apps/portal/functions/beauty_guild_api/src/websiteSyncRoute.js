'use strict';
// A9 (the CRM's nightly function, professional-register-spec.md section 10, decision D12) calls this route with just
// a record's module and id - it never sends field values, so CRM stays the source. A9 is a scheduled CRM system
// function, not a logged-in staff member acting through the Staff Workspace widget: there is no CRM user, profile or
// role for it to be checked against, so this route does NOT go through registerStaffRoutes/requireStaff (staff.js).
// It reuses the staff API's signing primitives - the same HMAC pattern, staff-api-handoff.md - but signs with its own
// secret (WEBSITE_SYNC_SECRET[_PREVIOUS], config.js), separate from STAFF_API_SECRET, so a leak of one secret cannot
// be used to call the other route. Mounted directly on the app (not nested under /staff) at POST /sync/website.
// Gated on the existing PORTAL_WEBSITE_SYNC_ENABLED switch, the same one syncToWebsite (websiteSync.js, T15a) and the
// push-on-save hooks use - there is no separate on/off switch for this route.
//
// T15c adds two things to this file: every push here now also writes Website_Sync_Status/Website_Synced_On/
// Website_Sync_Error (websiteSyncState.js), the same escalation design the push-on-save hooks use; and a second
// route, POST /sync/website/reconcile, for the CRM's OWN nightly scheduled function to call (section 10: "A nightly
// reconcile in the portal lists published and recently changed records and fixes any drift... retries Failed
// records") - this codebase has no portal-side cron anywhere, so it follows the exact same shape every other nightly
// job here does (A9 itself; checkout.js's renewal-rating route): a CRM-side scheduled function calling INTO a signed
// portal route. It reuses this file's own signing infrastructure and switch rather than adding a second secret or a
// second on/off control, since it is the same category of caller as A9.
const express = require('express');
const { HttpError } = require('./errors');
const { verifyStaffRequest, createNonceStore } = require('./staff');
const { createRateLimiter, clientKey } = require('./rateLimit');
const { syncToWebsite, mergeBusinessListingEligibility, isEligible } = require('./websiteSync');
const { syncSuccessFields, recordSyncFailure } = require('./websiteSyncState');
const { REGISTER_SYNC_FIELDS } = require('./professionalRegister');
const { ID, LISTING_FIELDS } = require('./businessListings');

const uri = value => encodeURIComponent(String(value));
const notAuthorised = () => new HttpError(401, 'STAFF_AUTH_FAILED', 'Not authorised.');
// module (request body) -> the kind syncToWebsite takes, and the WordPress post type config setting for it.
const MODULES = {
  Register_Entries: { kind: 'register_entry', postTypeKey: 'websiteRegisterPostType' },
  Business_Listings: { kind: 'business_listing', postTypeKey: 'websiteBusinessPostType' },
};
const MAX_BODY_BYTES = 4 * 1024;

// The reconcile sweep's own criteria (section 10, point 1 and Failures): the currently-eligible set (so a listing
// reverting to Simple after Enhanced_Until, or any other drift, gets re-pushed even with no status change), OR
// anything already flagged for a retry. Shared between the two SQL-like strings the reconcile route builds below -
// the Register_Entries one direct, the Business_Listings one via its owner ids (the merge, same as T15b's).
const REGISTER_ELIGIBLE_CRITERIA =
  '((Published:equals:true)and(Staff_Unpublish:not_equal:true))and(Registration_Status:equals:Current)';
const RETRY_CRITERIA = 'Website_Sync_Status:in:(Pending,Failed)';
const REGISTER_SWEEP_CRITERIA = '(' + REGISTER_ELIGIBLE_CRITERIA + ')or(' + RETRY_CRITERIA + ')';
const listingSweepCriteria = ownerIds =>
  ownerIds.length ? '(Listing_Owner:in:(' + ownerIds.join(',') + '))or(' + RETRY_CRITERIA + ')' : RETRY_CRITERIA;

// Real pagination (per_page=200, page, info.more_records) - unlike publicSchoolVerification.js's own bulk-list
// helper, which deliberately errors out past 200 rows because for a single contact's own records that many would be
// a true anomaly. The nightly sweep here is a genuine bulk operation, expected to grow past one page over time, so
// it loops instead. `limit` bounds the page loop itself (never fetches more than it would use).
const SWEEP_PAGE_SIZE = 200;
async function pageSearch(req, crmRaw, module, criteria, fields, limit) {
  const rows = [];
  let page = 1;
  for (;;) {
    const { data, info } = await crmRaw(
      req,
      module +
        '/search?criteria=' +
        uri(criteria) +
        '&fields=' +
        uri(fields) +
        '&page=' +
        page +
        '&per_page=' +
        SWEEP_PAGE_SIZE,
    );
    rows.push(...data);
    const more = Boolean(info && info.more_records);
    if (!more || rows.length >= limit) return { rows: rows.slice(0, limit), truncated: more && rows.length >= limit };
    page++;
  }
}

function registerWebsiteSyncRoute(
  app,
  {
    enabled,
    secrets = [],
    windowSeconds = 300,
    call,
    crmRaw,
    writer,
    config,
    fetchImpl = fetch,
    now = Date.now,
    log = console.log,
    // One HTTP request, with a server-side timeout: a cap, not a silent data-loss risk - anything past it is picked
    // up by the very next nightly reconcile run (the response's `truncated` flag says so). 500 is a deliberate,
    // pragmatic choice: generous for how many records this feed is expected to carry for a long while yet, small
    // enough that even every one of them needing a real WordPress round trip (postToWordPress's own 20s timeout,
    // websiteSync.js) stays well inside typical request/function time limits.
    sweepMaxRecords = 500,
  },
) {
  if (!enabled) return;
  if (!secrets.length) throw new Error('The website sync route is on but has no signing secret');
  const router = express.Router();
  const useNonce = createNonceStore({ ttlMs: (windowSeconds * 2 + 60) * 1000, now });
  // Best effort, per instance, like the rest of the staff-style signed routes: slows a flood or a run of failures.
  const limiter = createRateLimiter({ limit: 120, windowMs: 60 * 1000, now });
  const failures = createRateLimiter({ limit: 20, windowMs: 60 * 1000, now });
  const audit = entry => log(JSON.stringify({ event: 'website_sync_request', ...entry }));

  // The body is read raw, because the signature covers its exact bytes (same as staff.js).
  router.use((req, res, next) => express.raw({ type: () => true, limit: MAX_BODY_BYTES })(req, res, next));
  router.use((err, req, res, next) =>
    next(err && err.type === 'entity.too.large' ? new HttpError(413, 'TOO_LARGE', 'Request too large.') : err),
  );

  const authenticate = (req, res, next) => {
    const key = clientKey(req);
    if (!limiter(key))
      return next(new HttpError(429, 'RATE_LIMIT', 'Too many requests. Please wait a moment and try again.'));
    const checked = verifyStaffRequest({
      secrets,
      method: req.method,
      path: req.originalUrl,
      body: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
      headers: req.headers,
      nowMs: now(),
      windowSeconds,
    });
    const reject = reason => {
      audit({ route: req.path, outcome: 'refused', reason });
      return next(
        failures(key)
          ? notAuthorised()
          : new HttpError(429, 'RATE_LIMIT', 'Too many requests. Please wait a moment and try again.'),
      );
    };
    // W10: a bad or missing signature, a replay or a stale timestamp all answer with the same generic 401
    // verifyStaffRequest already produces for the staff routes - nothing further is read or pushed.
    if (!checked.ok) return reject(checked.reason);
    if (!useNonce(checked.nonce)) return reject('replay');
    req.websiteSyncCaller = checked.userId;
    return next();
  };

  // Re-reads one record fresh from CRM (never trusts a bulk search's own row - see the reconcile route below, whose
  // sweep lists only use a minimal field list to find candidates), pushes it, and writes back the result: Website_ID
  // plus the T15c sync-state fields on success (one combined write), or the escalation (websiteSyncState.js's
  // recordSyncFailure, which never throws) on a failed push. Shared by both routes below so this - the one
  // operation per record the spec describes - is written once.
  async function pushOne(req, moduleName, id) {
    const { kind, postTypeKey } = MODULES[moduleName];
    let record;
    if (moduleName === 'Register_Entries') {
      const rows = await call(req, 'Register_Entries/' + id + '?fields=' + uri(REGISTER_SYNC_FIELDS));
      const row = rows.find(r => String(r.id) === id);
      if (!row) return { found: false };
      record = row;
    } else {
      const rows = await call(req, 'Business_Listings/' + id + '?fields=' + uri(LISTING_FIELDS));
      const listingRow = rows.find(r => String(r.id) === id);
      if (!listingRow) return { found: false };
      const ownerId = listingRow.Listing_Owner && listingRow.Listing_Owner.id;
      const ownerRows = ownerId
        ? await call(
            req,
            'Register_Entries/' +
              ownerId +
              '?fields=' +
              uri('Published,Staff_Unpublish,Registration_Status,Website_ID'),
          )
        : [];
      const ownerRow = ownerRows.find(r => String(r.id) === String(ownerId));
      if (!ownerRow) return { found: false };
      record = mergeBusinessListingEligibility(listingRow, ownerRow);
    }

    let result;
    try {
      result = await syncToWebsite({ kind, record, postType: config[postTypeKey], config, fetchImpl, now });
    } catch (err) {
      await recordSyncFailure({
        req,
        writer,
        module: moduleName,
        id,
        currentStatus: record.Website_Sync_Status,
        currentError: record.Website_Sync_Error,
        message: err && err.message,
        now,
        log,
      });
      return { found: true, ok: false, action: null, websiteId: null, error: err };
    }
    const fields = result.action !== 'skipped' ? syncSuccessFields(now) : {};
    // Website_ID is a Text field on the CRM (confirmed live, 15 Dec 2026), not Number: writing the raw numeric
    // WordPress post id here causes a silent INVALID_DATA failure, which means Website_ID never saves, so every
    // later save treats the record as never-synced and creates a second WordPress post instead of updating the
    // first (the live duplicate-entries report, 13-15 Dec 2026).
    if (result.websiteId != null && String(result.websiteId) !== String(record.Website_ID || ''))
      fields.Website_ID = String(result.websiteId);
    if (Object.keys(fields).length) await writer.update(req, moduleName, id, fields);
    return { found: true, ok: true, action: result.action, websiteId: result.websiteId };
  }

  router.post('/', authenticate, async (req, res, next) => {
    try {
      let body;
      try {
        body = JSON.parse(Buffer.isBuffer(req.body) && req.body.length ? req.body.toString('utf8') : '{}');
      } catch {
        body = null;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new HttpError(400, 'INVALID_REQUEST', 'Send the request as a JSON object.');
      const moduleName = String(body.module || '');
      const id = String(body.id || '');
      if (!MODULES[moduleName] || !ID.test(id))
        throw new HttpError(400, 'INVALID_REQUEST', 'module and id are required.');

      const outcome = await pushOne(req, moduleName, id);
      if (!outcome.found) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
      if (!outcome.ok) {
        audit({ route: req.path, outcome: 'push_failed', module: moduleName, id });
        throw outcome.error instanceof HttpError
          ? outcome.error
          : new HttpError(502, 'WEBSITE_SYNC_FAILED', 'The website did not confirm the change.');
      }

      audit({ route: req.path, outcome: 'ok', module: moduleName, id, action: outcome.action });
      res.json({ ok: true, action: outcome.action, websiteId: outcome.websiteId });
    } catch (err) {
      next(err);
    }
  });

  // The nightly reconcile (section 10: "lists published and recently changed records and fixes any drift... The
  // nightly reconcile retries Failed records"). CRM sends nothing - same "never sends field values" principle as A9
  // itself - the body is ignored entirely. See REGISTER_SWEEP_CRITERIA/listingSweepCriteria and pageSearch above for
  // the sweep set and its pagination; pushOne above for what happens to each record found.
  router.post('/reconcile', authenticate, async (req, res, next) => {
    try {
      if (!crmRaw) throw new HttpError(503, 'SYNC_NOT_AVAILABLE', 'The reconcile sweep is not configured.');
      const { rows: registerRows, truncated: registerTruncated } = await pageSearch(
        req,
        crmRaw,
        'Register_Entries',
        REGISTER_SWEEP_CRITERIA,
        'Published,Staff_Unpublish,Registration_Status',
        sweepMaxRecords,
      );
      // Eligible owners come straight out of the register sweep's own results: REGISTER_SWEEP_CRITERIA's eligible
      // clause means every currently-eligible Register_Entries row is already in registerRows, regardless of its own
      // sync status - no second, owner-only CRM query is needed to find them.
      const eligibleOwnerIds = [...new Set(registerRows.filter(isEligible).map(row => String(row.id)))];
      const remainingBudget = Math.max(0, sweepMaxRecords - registerRows.length);
      const { rows: listingRows, truncated: listingTruncated } =
        remainingBudget > 0
          ? await pageSearch(
              req,
              crmRaw,
              'Business_Listings',
              listingSweepCriteria(eligibleOwnerIds),
              'Listing_Owner',
              remainingBudget,
            )
          : { rows: [], truncated: true };

      const sweep = async rows => {
        let synced = 0,
          failed = 0;
        for (const row of rows) {
          const moduleName = row.__module;
          const outcome = await pushOne(req, moduleName, String(row.id));
          if (outcome.found && outcome.ok) synced++;
          else if (outcome.found) failed++;
        }
        return { synced, failed };
      };
      const registerResult = await sweep(registerRows.map(row => ({ ...row, __module: 'Register_Entries' })));
      const listingResult = await sweep(listingRows.map(row => ({ ...row, __module: 'Business_Listings' })));

      audit({
        route: req.path,
        outcome: 'ok',
        registerSwept: registerRows.length,
        listingSwept: listingRows.length,
      });
      res.json({
        ok: true,
        registerEntries: { swept: registerRows.length, synced: registerResult.synced, failed: registerResult.failed },
        businessListings: { swept: listingRows.length, synced: listingResult.synced, failed: listingResult.failed },
        // true when either sweep stopped at sweepMaxRecords/remainingBudget with more pages left to fetch - the next
        // nightly run picks up where this one left off (nothing is lost, see the comment on sweepMaxRecords above).
        truncated: registerTruncated || listingTruncated,
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/sync/website', router);
}

module.exports = { registerWebsiteSyncRoute };

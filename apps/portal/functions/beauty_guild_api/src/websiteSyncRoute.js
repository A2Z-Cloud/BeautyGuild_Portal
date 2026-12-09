'use strict';
// A9 (the CRM's nightly function, professional-register-spec.md section 10, decision D12) calls this route with just
// a record's module and id - it never sends field values, so CRM stays the source. A9 is a scheduled CRM system
// function, not a logged-in staff member acting through the Staff Workspace widget: there is no CRM user, profile or
// role for it to be checked against, so this route does NOT go through registerStaffRoutes/requireStaff (staff.js).
// It reuses the staff API's signing primitives - the same HMAC pattern, staff-api-handoff.md - but signs with its own
// secret (WEBSITE_SYNC_SECRET[_PREVIOUS], config.js), separate from STAFF_API_SECRET, so a leak of one secret cannot
// be used to call the other route. Mounted directly on the app (not nested under /staff) at POST /sync/website.
// Gated on the existing PORTAL_WEBSITE_SYNC_ENABLED switch, the same one syncToWebsite (websiteSync.js, T15a) and the
// push-on-save hooks use - there is no separate on/off switch for this route. T15b; T15c (retries, the
// Website_Sync_Status/Website_Synced_On/Website_Sync_Error fields, the nightly reconcile) is out of scope here: a
// CRM read or WordPress push failure here is a normal thrown error, turned into an HTTP error response as usual.
const express = require('express');
const { HttpError } = require('./errors');
const { verifyStaffRequest, createNonceStore } = require('./staff');
const { createRateLimiter, clientKey } = require('./rateLimit');
const { syncToWebsite, mergeBusinessListingEligibility } = require('./websiteSync');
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

function registerWebsiteSyncRoute(
  app,
  {
    enabled,
    secrets = [],
    windowSeconds = 300,
    call,
    writer,
    config,
    fetchImpl = fetch,
    now = Date.now,
    log = console.log,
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
      const { kind, postTypeKey } = MODULES[moduleName];

      let record;
      if (moduleName === 'Register_Entries') {
        const rows = await call(req, 'Register_Entries/' + id + '?fields=' + uri(REGISTER_SYNC_FIELDS));
        const row = rows.find(r => String(r.id) === id);
        if (!row) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
        record = row;
      } else {
        const rows = await call(req, 'Business_Listings/' + id + '?fields=' + uri(LISTING_FIELDS));
        const listingRow = rows.find(r => String(r.id) === id);
        if (!listingRow) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
        const ownerId = listingRow.Listing_Owner && listingRow.Listing_Owner.id;
        const ownerRows = ownerId
          ? await call(
              req,
              'Register_Entries/' + ownerId + '?fields=' + uri('Published,Staff_Unpublish,Registration_Status'),
            )
          : [];
        const ownerRow = ownerRows.find(r => String(r.id) === String(ownerId));
        if (!ownerRow) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
        record = mergeBusinessListingEligibility(listingRow, ownerRow);
      }

      const result = await syncToWebsite({ kind, record, postType: config[postTypeKey], config, fetchImpl, now });
      if (result.websiteId != null && String(result.websiteId) !== String(record.Website_ID || ''))
        await writer.update(req, moduleName, id, { Website_ID: result.websiteId });

      audit({ route: req.path, outcome: 'ok', module: moduleName, id, action: result.action });
      res.json({ ok: true, action: result.action, websiteId: result.websiteId });
    } catch (err) {
      next(err);
    }
  });

  app.use('/sync/website', router);
}

module.exports = { registerWebsiteSyncRoute };

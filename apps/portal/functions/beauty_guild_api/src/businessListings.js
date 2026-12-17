'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');
const { createCrmWriter } = require('./crmWrite');
const { ABOUT_MAX, AREAS_MAX, NAME_MIN, NAME_MAX, EMAIL_MAX, validSocial } = require('./businessListingRules');
const { syncToWebsite, mergeBusinessListingEligibility } = require('./websiteSync');
const { syncSuccessFields, recordSyncFailure } = require('./websiteSyncState');
const { getWordPressMediaUrl } = require('./wordpress');
const uri = value => encodeURIComponent(String(value));
const ID = /^\d{10,25}$/;
const EDITABLE = new Set(['name', 'about', 'publicEmail', 'instagram', 'facebook', 'deliveryModes', 'areasCovered']);
const MODES = new Set(['Salon', 'Therapist home', 'Mobile']);
// Website_ID (task T15b, professional-register-spec.md section 10) is read here so a push-on-save can tell a create
// from an update, and so the A9 signed route (websiteSyncRoute.js) reads the same field list this module does.
// Website_Sync_Status/Website_Sync_Error (T15c) are read for the same reason REGISTER_SYNC_FIELDS reads them in
// professionalRegister.js: a failed push's escalation (websiteSyncState.js's recordSyncFailure) needs the record's
// CURRENT state without a second CRM read, and the nightly reconcile route reads this same field list too.
// Logo_Media_ID/Gallery_Media_IDs (task T15/websiteMedia.js) are the WordPress media ids businessListingPayload's
// mediaId() calls now read - the raw CRM file field, Logo, is not read here: nothing else in the portal shows it to
// staff (checked, 13 Dec 2026), so there is no reason for this list to carry a field only the CRM's own layout uses.
const LISTING_FIELDS =
  'Listing_Owner,Name,About,Public_Email,Instagram,Facebook,Delivery_Modes,Areas_Covered,Listing_Level,Enhanced_Until,Staff_Unpublish,Website_ID,' +
  // The rest is read for the website feed (websiteSync.js), not shown in the portal.
  'Town,Address_Display,Map_Display,Latitude,Longitude,Public_Phone,Website_URL,TikTok,Travel_Notes,Coverage_Radius_Miles,' +
  'Enquiries_Enabled,Hours_Note,Facilities,Opening_Hours,Custom_Treatments,Logo_Media_ID,Gallery_Media_IDs,' +
  'Website_Sync_Status,Website_Sync_Error';
function clean(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !EDITABLE.has(key)))
    throw new HttpError(422, 'INVALID_LISTING', 'Check the business details and try again.');
  const name = String(body.name || '').trim();
  const about = String(body.about || '').trim();
  const email = String(body.publicEmail || '').trim();
  const instagram = String(body.instagram || '').trim();
  const facebook = String(body.facebook || '').trim();
  const areas = String(body.areasCovered || '').trim();
  const modes = body.deliveryModes || [];
  if (!validSocial(instagram, 'instagram') || !validSocial(facebook, 'facebook'))
    throw new HttpError(
      422,
      'INVALID_SOCIAL_LINK',
      'Enter Instagram and Facebook as a handle or an https link to that site.',
    );
  if (
    name.length < NAME_MIN ||
    name.length > NAME_MAX ||
    about.length > ABOUT_MAX ||
    areas.length > AREAS_MAX ||
    email.length > EMAIL_MAX ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    !Array.isArray(modes) ||
    modes.some(mode => !MODES.has(mode)) ||
    new Set(modes).size !== modes.length
  )
    throw new HttpError(422, 'INVALID_LISTING', 'Check the business details and try again.');
  return {
    Name: name,
    About: about,
    Public_Email: email,
    Instagram: instagram,
    Facebook: facebook,
    Delivery_Modes: modes,
    Areas_Covered: areas,
    Last_Edited_By: 'Portal',
  };
}
function map(row) {
  return {
    id: String(row.id),
    name: row.Name || '',
    about: row.About || '',
    publicEmail: row.Public_Email || '',
    instagram: row.Instagram || '',
    facebook: row.Facebook || '',
    deliveryModes: Array.isArray(row.Delivery_Modes) ? row.Delivery_Modes : [],
    areasCovered: row.Areas_Covered || '',
    level: row.Listing_Level || 'Simple',
    enhancedUntil: row.Enhanced_Until || null,
    staffUnpublished: row.Staff_Unpublish === true,
  };
}
const toMediaId = value => {
  const n = Number(value);
  return value != null && value !== '' && Number.isFinite(n) ? n : null;
};
// map(), above, stays the plain, synchronous CRM-row shape every existing caller (including staffRegister.js) already
// has. This is the member-facing shape only (task T15/website-sync-portal-spec.md section 3.1): it adds the
// WordPress thumbnails, resolved from the media ids at read time (best-effort, same reasoning as
// professionalRegister.js's own publicEntry) rather than stored on the CRM, since the spec fixes the CRM field set
// to the media ids alone.
async function publicListing(row, wpDeps) {
  const logoMediaId = toMediaId(row.Logo_Media_ID);
  const galleryIds = String(row.Gallery_Media_IDs || '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean)
    .map(toMediaId)
    .filter(id => id != null);
  const [logoUrl, gallery] = await Promise.all([
    logoMediaId != null ? getWordPressMediaUrl(wpDeps, logoMediaId) : null,
    Promise.all(galleryIds.map(async mediaId => ({ mediaId, url: await getWordPressMediaUrl(wpDeps, mediaId) }))),
  ]);
  return { ...map(row), logoUrl, gallery };
}
// Changes need an activated entry that is current and not unpublished by staff (PR #170 D6, D10, D11). An empty
// Registration_Status counts as Not current (D6). Reads stay open so the member can still see their listings.
// A staff member (staffRegister.js) is not stopped by their own unpublish, and may edit a not-current entry with override: true.
function assertCanEdit(owner, { staff = false, override = false } = {}) {
  if (!owner) throw new HttpError(409, 'REGISTRATION_REQUIRED', 'Activate your register entry first.');
  if (owner.Staff_Unpublish === true && !staff)
    throw new HttpError(
      409,
      'REGISTRATION_UNPUBLISHED',
      'The Guild has unpublished your register entry. Please contact the Guild to change your business details.',
    );
  if (owner.Registration_Status !== 'Current' && !(staff && override))
    throw new HttpError(
      409,
      'REGISTRATION_NOT_CURRENT',
      'Your registration is not current, so your business details cannot be changed.',
    );
}
// A member saves a listing (D4, section 10, point 1): push at once if it is published. WordPress being down must
// never block the save (section 10, Failures) - the CRM write already happened before this runs, so a failure here
// is logged and swallowed, never thrown - a failed push still writes the record's sync-state fields (T15c,
// websiteSyncState.js's recordSyncFailure, itself never throwing either), but that write's own failure is also
// only ever logged, never thrown.
//
// A standalone, exported function (not a closure over registerBusinessListingRoutes's own call/writer/config/
// fetchImpl/now/log) so websiteMedia.js's upload/remove route (task T15/the website sync image upload) can trigger
// the exact same push after writing a media id, without a third copy of this logic. Takes its dependencies
// explicitly; `module` is the CRM module name (config.businessListingModule) rather than captured from a route's own
// closure, for the same reason. `req` is kept as its own leading argument, not folded into the deps object, for the
// same reason professionalRegister.js's pushEntryToWebsite does: call/writer/config/fetchImpl/now/log are stable for
// the life of the function this module registers, but req genuinely differs on every single request.
async function pushListingToWebsite(req, { call, writer, config, fetchImpl, now, log }, module, owner, id) {
  let listingRow = null;
  try {
    const rows = await call(req, module + '/' + id + '?fields=' + uri(LISTING_FIELDS));
    listingRow = rows.find(row => String(row.id) === String(id));
    if (!listingRow) return;
    const record = mergeBusinessListingEligibility(listingRow, owner);
    const result = await syncToWebsite({
      kind: 'business_listing',
      record,
      postType: config.websiteBusinessPostType,
      config,
      fetchImpl,
      now,
    });
    // One combined write: the sync-state fields (T15c) alongside Website_ID where it changed, so a successful push
    // never costs a second CRM round trip. Nothing is written for a benign 'skipped' action.
    const fields = result.action !== 'skipped' ? syncSuccessFields(now) : {};
    // Website_ID is a Text field on the CRM (confirmed live, 15 Dec 2026), not Number: writing the raw numeric
    // WordPress post id here causes a silent INVALID_DATA failure, swallowed by this function's own try/catch,
    // which means Website_ID never saves, so every later save treats the record as never-synced and creates a
    // second WordPress post instead of updating the first (the live duplicate-entries report, 13-15 Dec 2026).
    if (result.websiteId != null && String(result.websiteId) !== String(listingRow.Website_ID || ''))
      fields.Website_ID = String(result.websiteId);
    if (Object.keys(fields).length) await writer.update(req, module, id, fields);
  } catch (err) {
    log(
      JSON.stringify({
        event: 'website_sync_push',
        source: 'business_listing_save',
        id,
        outcome: 'error',
        code: err && err.code,
        message: err && err.message,
      }),
    );
    await recordSyncFailure({
      req,
      writer,
      module,
      id,
      currentStatus: listingRow ? listingRow.Website_Sync_Status : null,
      currentError: listingRow ? listingRow.Website_Sync_Error : null,
      message: err && err.message,
      now,
      log,
    });
  }
}
function registerBusinessListingRoutes(
  app,
  {
    enabled,
    writesEnabled,
    entryModule,
    module,
    maxListings = 0,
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
  router.use(express.json({ limit: '16kb' }));
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const writer = createCrmWriter({ getCrmHeaders, crmApiDomain, fetchImpl });
  const safe = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (error) {
      next(error);
    }
  };
  router.use(async (req, _res, next) => {
    try {
      if (!enabled || !entryModule || !module)
        throw new HttpError(503, 'BUSINESS_DISABLED', 'Business listings are not available yet.');
      req.portalContact = await resolveContact(req, call, await getCurrentUser(req));
      next();
    } catch (error) {
      next(error);
    }
  });
  async function ownerEntry(req) {
    const rows = await call(
      req,
      entryModule +
        '/search?criteria=' +
        uri('(Contact:equals:' + req.portalContact.id + ')') +
        '&fields=' +
        // Published is read here (not used by assertCanEdit) only so the website push below (T15b) has the owner's
        // eligibility fields without a second CRM read - businessListingPayload's own fields have no Published of its
        // own. Website_ID (task T15/section 3.3) is the owner's own register post id, read here so
        // mergeBusinessListingEligibility can carry it onto the listing record as main_member.
        uri('Contact,Registration_Status,Staff_Unpublish,Published,Website_ID'),
    );
    // As in professionalRegister.js: if two entries exist for one Contact, the oldest is used rather than trapping the member.
    const own = rows
      .filter(row => String(row.Contact?.id) === String(req.portalContact.id))
      .sort((a, b) => String(a.id).length - String(b.id).length || String(a.id).localeCompare(String(b.id)));
    return own[0] || null;
  }
  async function listings(req, owner) {
    if (!owner) return [];
    const rows = await call(
      req,
      module + '/search?criteria=' + uri('(Listing_Owner:equals:' + owner.id + ')') + '&fields=' + uri(LISTING_FIELDS),
    );
    return rows.filter(row => String(row.Listing_Owner?.id) === String(owner.id));
  }
  async function listingById(req, id) {
    try {
      const rows = await call(req, module + '/' + id + '?fields=' + uri(LISTING_FIELDS));
      return (Array.isArray(rows) ? rows : []).find(row => String(row.id) === String(id)) || null;
    } catch {
      return null;
    }
  }
  // The dependency bag pushListingToWebsite (below) needs, built once here rather than at each of its call sites.
  const syncDeps = { call, writer, config, fetchImpl, now, log };
  const wpDeps = {
    baseUrl: config.wordpressBaseUrl,
    username: config.wordpressUsername,
    appPassword: config.wordpressAppPassword,
    fetchImpl,
  };
  router.get(
    '/',
    safe(async (req, res) => {
      const owner = await ownerEntry(req);
      res.json({ listings: await Promise.all((await listings(req, owner)).map(row => publicListing(row, wpDeps))) });
    }),
  );
  router.post(
    '/',
    safe(async (req, res) => {
      if (!writesEnabled)
        throw new HttpError(503, 'BUSINESS_WRITES_DISABLED', 'Business changes are not available yet.');
      const owner = await ownerEntry(req);
      assertCanEdit(owner);
      const fields = clean(req.body);
      // No limit is in PR #170, so there is none unless PORTAL_REGISTER_MAX_LISTINGS is set.
      if (maxListings > 0 && (await listings(req, owner)).length >= maxListings)
        throw new HttpError(409, 'LISTING_LIMIT', 'You have reached the number of business listings allowed.');
      const id = await writer.create(req, module, { ...fields, Listing_Owner: owner.id });
      await pushListingToWebsite(req, syncDeps, module, owner, id);
      // The new listing, read by id (the CRM search can miss a row created a moment ago), so the page can show it at once.
      const created = await listingById(req, id);
      res.status(201).json({ id, ...(created ? { listing: await publicListing(created, wpDeps) } : {}) });
    }),
  );
  router.put(
    '/:id',
    safe(async (req, res) => {
      if (!writesEnabled)
        throw new HttpError(503, 'BUSINESS_WRITES_DISABLED', 'Business changes are not available yet.');
      if (!ID.test(req.params.id)) throw new HttpError(404, 'NOT_FOUND', 'Business listing not found.');
      const owner = await ownerEntry(req);
      assertCanEdit(owner);
      const row = (await listings(req, owner)).find(item => String(item.id) === req.params.id);
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Business listing not found.');
      await writer.update(req, module, req.params.id, clean(req.body));
      await pushListingToWebsite(req, syncDeps, module, owner, req.params.id);
      res.json({ id: req.params.id });
    }),
  );
  app.use('/portal/business', router);
}
module.exports = { registerBusinessListingRoutes, clean, map, assertCanEdit, ID, LISTING_FIELDS, pushListingToWebsite };

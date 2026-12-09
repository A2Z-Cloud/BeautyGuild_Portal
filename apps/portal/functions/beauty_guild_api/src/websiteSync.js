'use strict';
// The website feed: portal to WordPress (professional-register-spec.md, section 10, decision D12). This module is
// T15a: pure mapping and the WordPress push itself. It takes a CRM record already read by the caller and a kind,
// decides upsert/unpublish/no-op, and pushes. It does not read from or write to the CRM itself, and it does not
// decide WHEN to run - that is T15b (the signed route for the CRM's nightly function and the push on member save)
// and T15c (retries, the nightly reconcile). The caller is responsible for writing the returned websiteId back onto
// Website_ID, and (T15c) for the already-real Website_Sync_Status/Website_Synced_On/Website_Sync_Error fields and the
// staff retry action (staffRegister.js, G6, already merged) that marks a record Pending for this module to pick up -
// this module does not read or write those three fields itself.
const { HttpError } = require('./errors');

const ABOUT_MAX = 1000;

function authHeader(username, appPassword) {
  return 'Basic ' + Buffer.from(username + ':' + appPassword).toString('base64');
}

// Section 10, point 3: the portal does not decide who is published. Staff_Unpublish always wins, even over
// Published - this one check is also what gives W5 (never republished) for free, with no separate code path.
function isEligible(record) {
  return record.Published === true && record.Staff_Unpublish !== true && record.Registration_Status === 'Current';
}

function roundCoord(value) {
  return Math.round(Number(value) * 100) / 100;
}

// Map_Display: Hidden omits coordinates entirely; Approximate rounds to 2 decimal places (about 1.1km); Exact (or
// unset) sends them as given. Only meaningful for business listings - register entries have no address in the
// mapping table.
function mapFields(record) {
  const lat = record.Latitude,
    lng = record.Longitude;
  if (record.Map_Display === 'Hidden' || lat == null || lng == null) return {};
  if (record.Map_Display === 'Approximate') return { latitude: roundCoord(lat), longitude: roundCoord(lng) };
  return { latitude: Number(lat), longitude: Number(lng) };
}

// Address_Display: Full, Town or Area (spec table). Field names (Address_Line_1 etc.) are a reasonable placeholder,
// not confirmed with the website developer yet (Q6) - nothing elsewhere in this codebase names them either.
function addressText(record) {
  const full = [record.Address_Line_1, record.Address_Line_2, record.Town, record.County, record.Postcode]
    .filter(Boolean)
    .join(', ');
  if (record.Address_Display === 'Town') return [record.Town, record.County].filter(Boolean).join(', ');
  if (record.Address_Display === 'Area') return record.County || record.Town || '';
  return full;
}

// Paid-only fields (section 10): sent only while the listing is Enhanced and still within its paid term. Public_Phone
// and Website_URL are already named in the spec table; "extra photos" and "enquiries" have no CRM field anywhere else
// in this codebase yet, so Extra_Photos/Enquiries_Email are a placeholder guess, read defensively and omitted if absent.
function enhancedFields(record, today) {
  if (!isEnhancedNow(record, today)) return {};
  const out = {};
  if (record.Public_Phone) out.public_phone = record.Public_Phone;
  if (record.Website_URL) out.website_url = record.Website_URL;
  if (record.Extra_Photos) out.extra_photos = record.Extra_Photos;
  if (record.Enquiries_Email) out.enquiries_email = record.Enquiries_Email;
  return out;
}
function isEnhancedNow(record, today) {
  return record.Listing_Level === 'Enhanced' && String(record.Enhanced_Until || '') >= today;
}

// A CRM reference to a WordPress media id (Photo, Logo): only usable as `featured_media` when it already IS a
// WordPress media id (a plain number). A URL string cannot be turned into a media id without a fresh upload, which
// is the separate, existing uploadToWordPressMedia step in wordpress.js, out of scope here.
function mediaId(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function registerEntryPayload(record) {
  const branches = Array.isArray(record.Branches) ? record.Branches.join(', ') : String(record.Branches || '');
  const payload = {
    title: record.Name || '',
    meta: { membership_number: record.Membership_Number || '', branches },
  };
  const photo = mediaId(record.Photo);
  if (photo != null) payload.featured_media = photo;
  return payload;
}

// Treatments (Listing_Treatments, Custom_Treatments) are not sent: the spec's own Q7 says this needs Treatment IDs
// that do not exist yet. Opening hours and team are sent only when the CRM record already carries them - neither is
// built anywhere else in this codebase yet, so their real field names wait on the website developer too (Q6).
function businessListingPayload(record, today) {
  const payload = {
    title: record.Name || '',
    content: String(record.About || '').slice(0, ABOUT_MAX),
    meta: {
      delivery_modes: Array.isArray(record.Delivery_Modes) ? record.Delivery_Modes.join(', ') : '',
      areas_covered: record.Areas_Covered || '',
      instagram: record.Instagram || '',
      facebook: record.Facebook || '',
      listing_level: isEnhancedNow(record, today) ? 'Enhanced' : 'Simple',
      address: addressText(record),
      ...mapFields(record),
      ...enhancedFields(record, today),
    },
  };
  const logo = mediaId(record.Logo);
  if (logo != null) payload.featured_media = logo;
  if (record.Opening_Hours) payload.meta.opening_hours = record.Opening_Hours;
  if (record.Team) payload.meta.team = record.Team;
  return payload;
}

async function postToWordPress({ baseUrl, username, appPassword, fetchImpl, postType, id, body }) {
  let response;
  try {
    response = await fetchImpl(baseUrl + '/wp-json/wp/v2/' + postType + (id ? '/' + id : ''), {
      method: 'POST',
      headers: { Authorization: authHeader(username, appPassword), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(502, 'WEBSITE_UNAVAILABLE', 'The website could not be reached.');
  }
  const rawText = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // parsed stays null; handled by the check below, the same defensive pattern as wordpress.js
  }
  if (!response.ok || !parsed?.id)
    throw new HttpError(502, 'WEBSITE_SYNC_FAILED', 'The website did not confirm the change.');
  return parsed;
}

// kind: 'register_entry' or 'business_listing'. record: the CRM row, already read by the caller, with at least
// Published, Staff_Unpublish, Registration_Status, Website_ID and the fields the chosen kind's payload needs.
// postType: the WordPress post type slug for this kind (from config; sync is skipped if not set, since the real
// slugs are unconfirmed, Q6). Returns {action, websiteId} for the caller to act on (T15b writes websiteId back onto
// Website_ID) - this module never touches the CRM itself.
async function syncToWebsite({ kind, record, postType, config, fetchImpl = fetch, now = Date.now }) {
  if (!config.websiteSyncEnabled) return { action: 'skipped', reason: 'switch_off', websiteId: null };
  if (!postType) return { action: 'skipped', reason: 'post_type_not_configured', websiteId: null };
  const today = new Date(now()).toISOString().slice(0, 10);
  const websiteId = mediaId(record.Website_ID);
  const deps = {
    baseUrl: config.wordpressBaseUrl,
    username: config.wordpressUsername,
    appPassword: config.wordpressAppPassword,
    fetchImpl,
    postType,
  };
  if (!isEligible(record)) {
    if (websiteId == null) return { action: 'skipped', reason: 'not_eligible', websiteId: null };
    await postToWordPress({ ...deps, id: websiteId, body: { status: 'draft' } });
    return { action: 'unpublished', websiteId };
  }
  const payload = {
    ...(kind === 'register_entry' ? registerEntryPayload(record) : businessListingPayload(record, today)),
    status: 'publish',
  };
  if (websiteId != null) {
    await postToWordPress({ ...deps, id: websiteId, body: payload });
    return { action: 'updated', websiteId };
  }
  const created = await postToWordPress({ ...deps, id: null, body: payload });
  return { action: 'created', websiteId: created.id };
}

// Business_Listings carries its own Staff_Unpublish column, separate from the owner Register_Entries row's
// Staff_Unpublish (section 10, point 3) - either one alone must suppress the push, so the effective value is true if
// EITHER is true. Published and Registration_Status always come from the owner: the listing has no such fields of
// its own. Shared by T15b's two callers (the A9 route and the push-on-save hook in businessListings.js) so the merge
// is written once, not duplicated.
function mergeBusinessListingEligibility(listingRow, ownerRow) {
  return {
    ...listingRow,
    Published: ownerRow.Published,
    Registration_Status: ownerRow.Registration_Status,
    Staff_Unpublish: ownerRow.Staff_Unpublish === true || listingRow.Staff_Unpublish === true,
  };
}

module.exports = {
  syncToWebsite,
  isEligible,
  registerEntryPayload,
  businessListingPayload,
  addressText,
  mapFields,
  mergeBusinessListingEligibility,
};

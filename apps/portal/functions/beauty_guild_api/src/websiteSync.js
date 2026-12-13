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

// The mapping targets the website's ACF fields (acf.<field>), not post meta, and its taxonomies (bg_branch). Field names,
// values and limits come from the website developer's document and the live test site (paula356.sg-host.com), 9 Dec 2026.
// WordPress is display only: the CRM decides, this module only translates.

// bg_branch term ids and bg_treatment category term ids on the website.
const BRANCH_TERMS = {
  'Beauty Therapists': 27,
  'Nail Technicians': 28,
  'Hairdressers and Barbers': 29,
  'Holistic Therapists': 30,
};
const CATEGORY_TERMS = {
  Nails: 31,
  'Brows & Lashes': 41,
  'Hair Removal': 53,
  'Facials & Skincare': 62,
  Massage: 75,
  'Holistic Therapies': 86,
  'Body Treatments': 95,
  'Make-up & Tanning': 102,
  'Hair & Barbering': 109,
  'Wellbeing & Specialist Services': 124,
};
const DELIVERY = { Salon: 'salon', 'Therapist home': 'therapist_home', Mobile: 'mobile' };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const ymd = value =>
  String(value || '')
    .replace(/-/g, '')
    .slice(0, 8);
const lower = value => String(value || '').toLowerCase();
function clock(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value || '').trim());
  return m ? m[1].padStart(2, '0') + ':' + m[2] + ':00' : null;
}

// Map_Display: Hidden omits coordinates; Approximate rounds to 2 decimal places (about 1.1km); Exact (or unset) as given.
function mapFields(record) {
  const lat = record.Latitude,
    lng = record.Longitude;
  if (record.Map_Display === 'Hidden' || lat == null || lng == null) return {};
  if (record.Map_Display === 'Approximate') return { latitude: roundCoord(lat), longitude: roundCoord(lng) };
  return { latitude: Number(lat), longitude: Number(lng) };
}

// Kept for the staff views that still show the address as text.
function addressText(record) {
  const full = [record.Address_Line_1, record.Address_Line_2, record.Town, record.County, record.Postcode]
    .filter(Boolean)
    .join(', ');
  if (record.Address_Display === 'Town') return [record.Town, record.County].filter(Boolean).join(', ');
  if (record.Address_Display === 'Area') return record.County || record.Town || '';
  return full;
}

function isEnhancedNow(record, today) {
  return record.Listing_Level === 'Enhanced' && String(record.Enhanced_Until || '') >= today;
}

// A CRM reference to a WordPress media id: only usable when it already IS a WordPress media id (a plain number).
// A CRM file cannot become a media id without an upload (the separate uploadToWordPressMedia step), out of scope here.
function mediaId(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Register entry. The slug is the membership number. Town, postcode and business name are left empty on purpose (the
// website developer fills them from the business listing). registration_end_date is sent only when the member is not
// current: our Registration_End_Date is the membership expiry, which is always filled while current.
function registerEntryPayload(record) {
  const acf = {
    membership_number: record.Membership_Number || '',
    registration_status: record.Registration_Status === 'Current' ? 'current' : 'not_current',
    zohoid: String(record.id || ''),
  };
  if (acf.registration_status === 'not_current' && record.Registration_End_Date)
    acf.registration_end_date = ymd(record.Registration_End_Date);
  // Photo_Media_ID (task T15, websiteMedia.js) is the WordPress media id the portal itself uploaded and stored on the
  // CRM record - the raw CRM file field, Photo, cannot become a media id without that upload, so it is never read here.
  const photo = mediaId(record.Photo_Media_ID);
  if (photo != null) acf.therapist_photo = photo;
  const branches = (Array.isArray(record.Branches) ? record.Branches : [])
    .map(name => BRANCH_TERMS[name])
    .filter(Boolean);
  const payload = { title: record.Name || '', acf, bg_branch: branches };
  if (record.Membership_Number) payload.slug = String(record.Membership_Number);
  return payload;
}

function openingHours(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return DAYS.map(day => {
    const row = rows.find(r => r.Day === day);
    const opens = row && !row.Closed ? clock(row.Opens) : null;
    const closes = row && !row.Closed ? clock(row.Closes) : null;
    const closed = !row || row.Closed === true || !opens || !closes;
    return { day: day.slice(0, 3).toLowerCase(), closed, opens: closed ? null : opens, closes: closed ? null : closes };
  });
}

function customTreatments(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter(r => r.Name1 && CATEGORY_TERMS[r.Category])
    .slice(0, 5)
    .map(r => ({
      category: CATEGORY_TERMS[r.Category],
      name: r.Name1,
      description: r.Short_Description || '',
      duration: Number(r.Duration) || 0,
      price: Number(r.Price) || 0,
    }));
}

// Up to 4 gallery media ids, in order, parsed out of the CRM's comma-separated text field. Anything that does not
// parse as a plain WordPress media id (mediaId()) is dropped rather than sent through broken - a stray space or an
// empty slot from a removed id is more likely than a real corrupt value, and either way the website would rather
// have a short, valid gallery than a request WordPress refuses outright.
function galleryIds(value) {
  return String(value || '')
    .split(',')
    .map(part => mediaId(part.trim()))
    .filter(id => id != null)
    .slice(0, 4);
}

// Treatment prices (price_list) wait on the Treatment ids (Q7). Paid-only (Enhanced and within the paid term): contact
// links and phone. The About text is sent in full: the website applies its own limit.
function businessListingPayload(record, today) {
  const enhanced = isEnhancedNow(record, today);
  const acf = {
    listing_level: enhanced ? 'enhanced' : 'simple',
    about: String(record.About || ''),
    delivery_modes: (Array.isArray(record.Delivery_Modes) ? record.Delivery_Modes : [])
      .map(m => DELIVERY[m])
      .filter(Boolean),
    town: record.Town || '',
    address_display: lower(record.Address_Display) || 'full',
    map_display: lower(record.Map_Display) || 'exact',
    areas_covered: record.Areas_Covered || '',
    travel_notes: record.Travel_Notes || '',
    enquiries_enabled: record.Enquiries_Enabled === true,
    hours_note: record.Hours_Note || '',
    facilities: Array.isArray(record.Facilities) ? record.Facilities : [],
    zohoid: String(record.id || ''),
    ...mapFields(record),
  };
  if (record.Coverage_Radius_Miles) acf.coverage_radius_miles = Number(record.Coverage_Radius_Miles);
  const hours = openingHours(record.Opening_Hours);
  if (hours) acf.opening_hours = hours;
  const custom = customTreatments(record.Custom_Treatments);
  if (custom.length) acf.custom_treatments = custom;
  // Logo_Media_ID/Gallery_Media_IDs (task T15, websiteMedia.js) are the WordPress media ids the portal itself
  // uploaded and stored on the CRM record - the raw CRM file field, Logo, cannot become a media id without that
  // upload, so it is never read here.
  const logo = mediaId(record.Logo_Media_ID);
  if (logo != null) acf.logo = logo;
  const gallery = galleryIds(record.Gallery_Media_IDs);
  if (gallery.length) acf.gallery = gallery;
  // Section 3.3: main_member is the owner's own register post (its Website_ID), which the caller merges onto this
  // record alongside the eligibility fields (mergeBusinessListingEligibility, below) - left out entirely while the
  // owner has no Website_ID yet (not yet synced), per the spec: "let the nightly reconcile add them" once it exists.
  const mainMember = mediaId(record.Owner_Website_ID);
  if (mainMember != null) acf.main_member = mainMember;
  // guild_members (section 3.3) should hold the WordPress post ids of the listing's OTHER current team members
  // (professional-register-spec.md section 4 point 3, the Listing_Team module: Listing, Register_Entry,
  // Consent_Given_On). That module does not exist anywhere in this codebase - confirmed by grepping src/ and
  // apps/portal/src/ for Listing_Team, zero matches outside design docs - so there is nothing yet to read team
  // members from. Sent as an always-empty array rather than omitted (the website's own ACF field expects a list),
  // a deliberate, flagged gap pending that feature being built, not an oversight: see docs/delivery/
  // website-sync-portal-spec.md section 3.3 and the PR description for this change.
  acf.guild_members = [];
  if (enhanced) {
    if (record.Enhanced_Until) acf.enhanced_until = ymd(record.Enhanced_Until);
    if (record.Public_Email) acf.public_email = record.Public_Email;
    if (record.Public_Phone) acf.public_phone = record.Public_Phone;
    if (record.Website_URL) acf.website_url = record.Website_URL;
    if (record.Instagram) acf.instagram_url = record.Instagram;
    if (record.Facebook) acf.facebook_url = record.Facebook;
    if (record.TikTok) acf.tiktok_url = record.TikTok;
  }
  return { title: record.Name || '', acf };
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
//
// Owner_Website_ID (section 3.3, task T15) carries the owner's own register post id onto the listing record, under a
// name that cannot collide with the listing's own Website_ID (its own WordPress post id) - businessListingPayload
// reads it to build acf.main_member. Not a real two-module CRM field, just this merge's own, synthetic carrier.
function mergeBusinessListingEligibility(listingRow, ownerRow) {
  return {
    ...listingRow,
    Published: ownerRow.Published,
    Registration_Status: ownerRow.Registration_Status,
    Staff_Unpublish: ownerRow.Staff_Unpublish === true || listingRow.Staff_Unpublish === true,
    Owner_Website_ID: ownerRow.Website_ID,
  };
}

module.exports = {
  syncToWebsite,
  isEligible,
  isEnhancedNow,
  registerEntryPayload,
  businessListingPayload,
  addressText,
  mapFields,
  mergeBusinessListingEligibility,
};

'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { syncToWebsite, mergeBusinessListingEligibility } = require('../src/websiteSync');

const WP_BASE = 'https://paula356.sg-host.com';

function cfg(extra = {}) {
  return loadConfig({
    PORTAL_WEBSITE_SYNC_ENABLED: 'true',
    PORTAL_WEBSITE_REGISTER_POST_TYPE: 'register-entry',
    PORTAL_WEBSITE_BUSINESS_POST_TYPE: 'business-listing',
    WORDPRESS_BASE_URL: WP_BASE,
    WORDPRESS_USERNAME: 'BG A2ZCloud',
    WORDPRESS_APP_PASSWORD: 'app-pass',
    // Not used by syncToWebsite itself (T15a), but loadConfig now requires it whenever the switch above is on, because
    // the signed route A9 calls (T15b, websiteSyncRoute.js) shares the same switch and needs its own secret.
    WEBSITE_SYNC_SECRET: 'website-sync-test-secret-0123456789-abcdef',
    ...extra,
  });
}

// A fake WordPress: every POST to /wp-json/wp/v2/<post-type>(/<id>) succeeds and echoes back an id - a new one for a
// create, the same one for an update - the same style test/media.test.js already uses for the School Image upload.
function fakeWordPress({ nextId = 501 } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    const body = options.body ? JSON.parse(options.body) : {};
    calls.push({ url: u, method: options.method, body });
    if (!u.startsWith(WP_BASE)) throw new Error('unexpected fetch to ' + u);
    const match = u.match(/\/wp-json\/wp\/v2\/[^/]+\/(\d+)$/);
    const id = match ? Number(match[1]) : nextId;
    const responseBody = { id, status: body.status || 'publish', link: WP_BASE + '/?p=' + id };
    return { ok: true, status: 200, text: async () => JSON.stringify(responseBody), json: async () => responseBody };
  };
  return { fetchImpl, calls };
}

const registerEntry = (overrides = {}) => ({
  Published: true,
  Staff_Unpublish: false,
  Registration_Status: 'Current',
  Website_ID: '',
  Name: 'Jamie Lee',
  Membership_Number: 'BG-1001',
  Branches: ['Beauty Therapists', 'Nail Technicians'],
  id: '9001',
  ...overrides,
});

const businessListing = (overrides = {}) => ({
  Published: true,
  Staff_Unpublish: false,
  Registration_Status: 'Current',
  Website_ID: '',
  Name: 'Jamie Lee Beauty',
  About: 'A lovely salon.',
  Listing_Level: 'Simple',
  Enhanced_Until: '',
  ...overrides,
});

test('W1: published register entry with no Website_ID is created, id returned for the caller to save', async () => {
  const { fetchImpl, calls } = fakeWordPress({ nextId: 777 });
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry(),
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'created');
  assert.equal(result.websiteId, 777);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, WP_BASE + '/wp-json/wp/v2/register-entry');
  assert.equal(calls[0].body.status, 'publish');
  assert.equal(calls[0].body.title, 'Jamie Lee');
});

test('W2: an entry that already has a Website_ID is updated, not created again', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry({ Website_ID: '321' }),
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'updated');
  assert.equal(result.websiteId, 321);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, WP_BASE + '/wp-json/wp/v2/register-entry/321');
});

test('W3: Staff_Unpublish sets the post to draft, never deletes', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry({ Website_ID: '321', Staff_Unpublish: true }),
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'unpublished');
  assert.equal(result.websiteId, 321);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, WP_BASE + '/wp-json/wp/v2/register-entry/321');
  assert.equal(calls[0].body.status, 'draft');
});

test('W3b: Staff_Unpublish with no existing Website_ID does nothing (nothing to unpublish)', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry({ Staff_Unpublish: true }),
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'skipped');
  assert.equal(calls.length, 0);
});

test('W4: Registration_Status not current is set to draft the same day, no grace', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry({ Website_ID: '321', Registration_Status: 'Lapsed' }),
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'unpublished');
  assert.equal(calls[0].body.status, 'draft');
});

test('W5: a record with Staff_Unpublish set is never republished, even though Published is also true', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const record = registerEntry({ Website_ID: '321', Published: true, Staff_Unpublish: true });
  const first = await syncToWebsite({
    kind: 'register_entry',
    record,
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  const second = await syncToWebsite({
    kind: 'register_entry',
    record,
    postType: 'register-entry',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(first.action, 'unpublished');
  assert.equal(second.action, 'unpublished');
  assert.ok(calls.every(c => c.body.status === 'draft'));
});

test('W6: an Enhanced listing whose Enhanced_Until has passed drops the paid-only fields and reads as Simple', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({
      Listing_Level: 'Enhanced',
      Enhanced_Until: '2020-01-01',
      Public_Phone: '01234 567890',
      Website_URL: 'https://example.test',
    }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'created');
  assert.equal(calls[0].body.acf.listing_level, 'simple');
  assert.equal(calls[0].body.acf.public_phone, undefined);
  assert.equal(calls[0].body.acf.website_url, undefined);
});

test('W6b: a currently-Enhanced listing (Enhanced_Until today or later) keeps the paid-only fields', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const farFuture = '2099-01-01';
  const result = await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ Listing_Level: 'Enhanced', Enhanced_Until: farFuture, Public_Phone: '01234 567890' }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'created');
  assert.equal(calls[0].body.acf.listing_level, 'enhanced');
  assert.equal(calls[0].body.acf.public_phone, '01234 567890');
});

test('W7: a long About is sent in full (the website applies its own limit)', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const longAbout = 'x'.repeat(1500);
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ About: longAbout }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.about.length, 1500);
});

test('W8: Map_Display Hidden sends no coordinates', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ Map_Display: 'Hidden', Latitude: 51.5, Longitude: -0.12 }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.latitude, undefined);
  assert.equal(calls[0].body.acf.longitude, undefined);
});

test('W8b: Map_Display Approximate rounds the coordinates', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ Map_Display: 'Approximate', Latitude: 51.50123456, Longitude: -0.123456 }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.latitude, 51.5);
  assert.equal(calls[0].body.acf.longitude, -0.12);
});

test('W8c: Map_Display Exact sends the coordinates as given', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ Map_Display: 'Exact', Latitude: 51.50123456, Longitude: -0.123456 }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.latitude, 51.50123456);
  assert.equal(calls[0].body.acf.longitude, -0.123456);
});

test('W11: switch off sends nothing to WordPress at all', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry(),
    postType: 'register-entry',
    config: cfg({ PORTAL_WEBSITE_SYNC_ENABLED: 'false' }),
    fetchImpl,
  });
  assert.equal(result.action, 'skipped');
  assert.equal(calls.length, 0);
});

test('post type not configured sends nothing, even with the switch on', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const result = await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry(),
    postType: '',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(result.action, 'skipped');
  assert.equal(calls.length, 0);
});

test('W12: a register entry maps to ACF fields, the branch terms and the membership number slug', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry(),
    postType: 'bg_register',
    config: cfg(),
    fetchImpl,
  });
  const b = calls[0].body;
  assert.equal(b.slug, 'BG-1001');
  assert.deepEqual(b.acf, { membership_number: 'BG-1001', registration_status: 'current', zohoid: '9001' });
  assert.deepEqual(b.bg_branch, [27, 28]);
  assert.equal(b.meta, undefined);
  assert.equal(b.featured_media, undefined);
});

test('W13: a listing maps delivery modes, display choices, facilities and a full 7 day week', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({
      id: '55',
      Town: 'Hayes',
      Delivery_Modes: ['Salon', 'Therapist home'],
      Address_Display: 'Town',
      Map_Display: 'Hidden',
      Facilities: ['parking', 'wifi'],
      Enquiries_Enabled: true,
      Opening_Hours: [
        { Day: 'Monday', Closed: false, Opens: '09:00', Closes: '17:30' },
        { Day: 'Tuesday', Closed: true, Opens: '', Closes: '' },
      ],
      Custom_Treatments: [
        { Name1: 'Glow facial', Category: 'Facials & Skincare', Duration: '60', Price: '55', Short_Description: 'x' },
      ],
    }),
    postType: 'business',
    config: cfg(),
    fetchImpl,
  });
  const a = calls[0].body.acf;
  assert.deepEqual(a.delivery_modes, ['salon', 'therapist_home']);
  assert.equal(a.town, 'Hayes');
  assert.equal(a.address_display, 'town');
  assert.equal(a.map_display, 'hidden');
  assert.deepEqual(a.facilities, ['parking', 'wifi']);
  assert.equal(a.enquiries_enabled, true);
  assert.equal(a.opening_hours.length, 7);
  assert.deepEqual(a.opening_hours[0], { day: 'mon', closed: false, opens: '09:00:00', closes: '17:30:00' });
  assert.deepEqual(a.opening_hours[1], { day: 'tue', closed: true, opens: null, closes: null });
  assert.equal(a.opening_hours[6].closed, true);
  assert.deepEqual(a.custom_treatments, [
    { category: 62, name: 'Glow facial', description: 'x', duration: 60, price: 55 },
  ]);
  assert.equal(a.zohoid, '55');
});

test('W14: paid contact links go out only while Enhanced, with enhanced_until as Ymd', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({
      Listing_Level: 'Enhanced',
      Enhanced_Until: '2099-03-04',
      Instagram: 'https://i.test/a',
      TikTok: 'https://t.test/a',
    }),
    postType: 'business',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.enhanced_until, '20990304');
  assert.equal(calls[0].body.acf.instagram_url, 'https://i.test/a');
  assert.equal(calls[0].body.acf.tiktok_url, 'https://t.test/a');
});

// Part 4 (website-sync-portal-spec.md section 3.2): the mapping now reads the WordPress media id fields the portal's
// own upload route (websiteMedia.js) writes, not the raw CRM file fields - extends W12/W13.
test('W12b: a register entry maps its Photo_Media_ID to acf.therapist_photo, not the raw Photo file field', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry({ Photo_Media_ID: 4042, Photo: 'ignored-file-field-value' }),
    postType: 'bg_register',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.therapist_photo, 4042);
});

test('W12c: a register entry with no Photo_Media_ID sends no therapist_photo at all', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'register_entry',
    record: registerEntry(),
    postType: 'bg_register',
    config: cfg(),
    fetchImpl,
  });
  assert.equal('therapist_photo' in calls[0].body.acf, false);
});

test('W13b: a listing maps Logo_Media_ID to acf.logo and Gallery_Media_IDs to acf.gallery, capped at 4, in order', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({
      Logo_Media_ID: 501,
      Logo: 'ignored-file-field-value',
      Gallery_Media_IDs: '601,602,603,604,605',
    }),
    postType: 'business',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.acf.logo, 501);
  assert.deepEqual(calls[0].body.acf.gallery, [601, 602, 603, 604]);
});

test('W13c: a listing with an empty Gallery_Media_IDs sends no acf.gallery at all', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing(),
    postType: 'business',
    config: cfg(),
    fetchImpl,
  });
  assert.equal('gallery' in calls[0].body.acf, false);
});

// Part 5 (section 3.3): main_member/guild_members. The Listing_Team CRM module this would otherwise read a real
// team from does not exist anywhere in this codebase (confirmed by grepping src/ and apps/portal/src/) - so
// guild_members is always sent as an empty array, a deliberate, flagged gap, not a real team read. Only what Part 5
// actually built is tested here: main_member resolving from (or omitted without) the owner's own Website_ID.
test('P9: a listing whose owner already has a Website_ID sends it as acf.main_member; guild_members is always empty today', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const record = mergeBusinessListingEligibility(businessListing(), {
    Published: true,
    Registration_Status: 'Current',
    Staff_Unpublish: false,
    Website_ID: '8001',
  });
  await syncToWebsite({ kind: 'business_listing', record, postType: 'business', config: cfg(), fetchImpl });
  assert.equal(calls[0].body.acf.main_member, 8001);
  assert.deepEqual(calls[0].body.acf.guild_members, []);
});

test('P10: an owner with no Website_ID yet is left out of main_member entirely (the nightly reconcile adds it later)', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const record = mergeBusinessListingEligibility(businessListing(), {
    Published: true,
    Registration_Status: 'Current',
    Staff_Unpublish: false,
    Website_ID: '',
  });
  await syncToWebsite({ kind: 'business_listing', record, postType: 'business', config: cfg(), fetchImpl });
  assert.equal('main_member' in calls[0].body.acf, false);
  assert.deepEqual(calls[0].body.acf.guild_members, []);
});

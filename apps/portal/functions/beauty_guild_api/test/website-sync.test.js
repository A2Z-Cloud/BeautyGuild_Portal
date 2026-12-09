'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { syncToWebsite } = require('../src/websiteSync');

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
  Branches: ['Beauty', 'Nails'],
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
  assert.equal(calls[0].body.meta.listing_level, 'Simple');
  assert.equal(calls[0].body.meta.public_phone, undefined);
  assert.equal(calls[0].body.meta.website_url, undefined);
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
  assert.equal(calls[0].body.meta.listing_level, 'Enhanced');
  assert.equal(calls[0].body.meta.public_phone, '01234 567890');
});

test('W7: only the first 1000 characters of a long About are sent', async () => {
  const { fetchImpl, calls } = fakeWordPress();
  const longAbout = 'x'.repeat(1500);
  await syncToWebsite({
    kind: 'business_listing',
    record: businessListing({ About: longAbout }),
    postType: 'business-listing',
    config: cfg(),
    fetchImpl,
  });
  assert.equal(calls[0].body.content.length, 1000);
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
  assert.equal(calls[0].body.meta.latitude, undefined);
  assert.equal(calls[0].body.meta.longitude, undefined);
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
  assert.equal(calls[0].body.meta.latitude, 51.5);
  assert.equal(calls[0].body.meta.longitude, -0.12);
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
  assert.equal(calls[0].body.meta.latitude, 51.50123456);
  assert.equal(calls[0].body.meta.longitude, -0.123456);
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

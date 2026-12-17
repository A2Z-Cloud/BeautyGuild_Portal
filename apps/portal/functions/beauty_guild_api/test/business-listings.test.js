'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, request, IDS } = require('./helpers/world');
const { validSocial } = require('../src/businessListingRules');
const ME = IDS.me;
const OTHER = '1011174000000000099';
const ENTRY = '1011174000000000010';
const LISTING = '1011174000000000020';
const ENV = {
  PORTAL_RECORDS_ENABLED: 'true',
  PORTAL_REGISTER_ENABLED: 'true',
  PORTAL_REGISTER_MODULE: 'Register_Entries',
  PORTAL_BUSINESS_LISTINGS_ENABLED: 'true',
  PORTAL_BUSINESS_LISTING_WRITES_ENABLED: 'true',
  PORTAL_BUSINESS_LISTING_MODULE: 'Business_Listings',
};
const entry = (extra = {}) => ({ id: ENTRY, Contact: { id: ME }, Registration_Status: 'Current', ...extra });
function listingWorld({ entries = [entry()], listings = [] } = {}) {
  return world({ crm: { Register_Entries: entries, Business_Listings: listings } });
}
const call = (state, method = 'GET', path = '', body, env = {}) =>
  request(state, { method, path: '/portal/business' + path, body, env: { ...ENV, ...env } });
const fields = {
  name: 'Studio A',
  about: 'Beauty services',
  publicEmail: 'hello@example.test',
  instagram: '',
  facebook: '',
  deliveryModes: ['Salon'],
  areasCovered: 'Bristol',
};

test('business listing reads and writes are separately switched off', async () => {
  const off = listingWorld();
  const result = await call(off, 'GET', '', undefined, { PORTAL_BUSINESS_LISTINGS_ENABLED: 'false' });
  assert.equal(result.status, 503);
  assert.equal(off.crmReads.length, 0);
  const read = listingWorld();
  assert.equal((await call(read, 'POST', '', fields, { PORTAL_BUSINESS_LISTING_WRITES_ENABLED: 'false' })).status, 503);
  assert.equal(read.crmPosts.length, 0);
});

test('owner can create and edit basic fields; pricing and staff fields cannot be submitted', async () => {
  const state = listingWorld();
  assert.equal((await call(state, 'POST', '', fields)).status, 201);
  const [listing] = (await call(state)).body.listings;
  assert.equal(listing.name, 'Studio A');
  assert.equal((await call(state, 'PUT', '/' + listing.id, { ...fields, name: 'Studio B' })).status, 200);
  assert.equal(state.crm.Business_Listings[0].Name, 'Studio B');
  assert.equal((await call(state, 'PUT', '/' + listing.id, { ...fields, Listing_Level: 'Enhanced' })).status, 422);
  assert.equal(state.crm.Business_Listings[0].Listing_Level, undefined);
});

test('another member listing cannot be edited or read', async () => {
  const state = listingWorld({ listings: [{ id: LISTING, Listing_Owner: { id: OTHER }, Name: 'Other studio' }] });
  assert.deepEqual((await call(state)).body.listings, []);
  assert.equal((await call(state, 'PUT', '/' + LISTING, fields)).status, 404);
  assert.equal(state.crmPuts.length, 0);
});

test('a lapsed, empty-status or staff-unpublished entry cannot create or edit a listing (D6, D10, D11)', async () => {
  const own = () => [{ id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A' }];
  const cases = [
    [entry({ Registration_Status: 'Not current' }), 'REGISTRATION_NOT_CURRENT'],
    [entry({ Registration_Status: null }), 'REGISTRATION_NOT_CURRENT'],
    [entry({ Staff_Unpublish: true }), 'REGISTRATION_UNPUBLISHED'],
  ];
  for (const [blocked, code] of cases) {
    const state = listingWorld({ entries: [blocked], listings: own() });
    const created = await call(state, 'POST', '', fields);
    assert.equal(created.status, 409);
    assert.equal(created.body.code, code);
    const edited = await call(state, 'PUT', '/' + LISTING, fields);
    assert.equal(edited.status, 409);
    assert.equal(edited.body.code, code);
    assert.equal(state.crmPosts.length + state.crmPuts.length, 0);
    // The member can still see the listing.
    assert.equal((await call(state)).body.listings.length, 1);
  }
  const none = listingWorld({ entries: [] });
  assert.equal((await call(none, 'POST', '', fields)).body.code, 'REGISTRATION_REQUIRED');
});

test('Instagram and Facebook take a handle or an https link on their own site', async () => {
  for (const [value, network] of [
    ['@studio.a', 'instagram'],
    ['studio_a', 'instagram'],
    ['https://www.instagram.com/studio.a', 'instagram'],
    ['https://facebook.com/studioa', 'facebook'],
    ['https://m.facebook.com/studioa', 'facebook'],
  ])
    assert.equal(validSocial(value, network), true, value);
  for (const [value, network] of [
    ['javascript:alert(1)', 'instagram'],
    ['http://instagram.com/studio', 'instagram'],
    ['https://evil.example/instagram.com', 'instagram'],
    ['https://instagram.com.evil.example/x', 'instagram'],
    ['https://facebook.com/studio', 'instagram'],
    ['data:text/html,hi', 'facebook'],
    ['https://user:pw@facebook.com/x', 'facebook'],
    ['studio a', 'facebook'],
  ])
    assert.equal(validSocial(value, network), false, value);
  const state = listingWorld();
  const bad = await call(state, 'POST', '', { ...fields, instagram: 'javascript:alert(1)' });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, 'INVALID_SOCIAL_LINK');
  const badFacebook = await call(state, 'POST', '', { ...fields, facebook: 'https://evil.example/' });
  assert.equal(badFacebook.status, 422);
  assert.equal(state.crmPosts.length, 0);
  const good = await call(state, 'POST', '', {
    ...fields,
    instagram: '@studio.a',
    facebook: 'https://www.facebook.com/studioa',
  });
  assert.equal(good.status, 201);
});

test('the listing limit has no effect unless PORTAL_REGISTER_MAX_LISTINGS is set', async () => {
  const listings = () => [{ id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A' }];
  const open = listingWorld({ listings: listings() });
  assert.equal((await call(open, 'POST', '', fields)).status, 201);
  const capped = listingWorld({ listings: listings() });
  const refused = await call(capped, 'POST', '', fields, { PORTAL_REGISTER_MAX_LISTINGS: '1' });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'LISTING_LIMIT');
  assert.equal(capped.crmPosts.length, 0);
  const roomy = listingWorld({ listings: listings() });
  assert.equal((await call(roomy, 'POST', '', fields, { PORTAL_REGISTER_MAX_LISTINGS: '2' })).status, 201);
});

test('two register entries for one contact use the oldest instead of trapping the member', async () => {
  const state = listingWorld({
    entries: [entry({ id: '1011174000000000012' }), entry()],
    listings: [{ id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A' }],
  });
  const read = await call(state);
  assert.equal(read.status, 200);
  assert.equal(read.body.listings.length, 1);
});

// T15b, section 10: a member saves a listing - push at once if it is published. The merge (section 10, the eligibility
// merge) takes Published and Registration_Status from the owner entry, and Staff_Unpublish from either row.
const WP_BASE = 'https://paula356.sg-host.com';
const WEBSITE_ENV = {
  PORTAL_WEBSITE_SYNC_ENABLED: 'true',
  WEBSITE_SYNC_SECRET: 'push-on-save-test-secret-0123456789-abcdef',
  PORTAL_WEBSITE_BUSINESS_POST_TYPE: 'business-listing',
  WORDPRESS_BASE_URL: WP_BASE,
  WORDPRESS_USERNAME: 'BG A2ZCloud',
  WORDPRESS_APP_PASSWORD: 'app-pass',
};
// Wraps a state's CRM fetchImpl with a fake WordPress, the same style test/website-sync.test.js uses for T15a.
function withWordPress(state, { nextId = 901, fail = false } = {}) {
  const base = state.fetchImpl;
  const wpCalls = [];
  state.fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith(WP_BASE)) return base(url, init);
    if (fail) throw new Error('WordPress is down');
    const body = init.body ? JSON.parse(init.body) : {};
    wpCalls.push({ url: u, method: init.method, body });
    const match = u.match(/\/wp-json\/wp\/v2\/[^/]+\/(\d+)$/);
    const id = match ? Number(match[1]) : nextId;
    const responseBody = { id, status: body.status || 'publish' };
    return { ok: true, status: 200, text: async () => JSON.stringify(responseBody), json: async () => responseBody };
  };
  return wpCalls;
}
const publishedOwner = (overrides = {}) =>
  entry({ Published: true, Staff_Unpublish: false, Registration_Status: 'Current', ...overrides });

test('creating a listing under a published, current owner pushes to WordPress and writes Website_ID back', async () => {
  const state = listingWorld({ entries: [publishedOwner()] });
  const wpCalls = withWordPress(state, { nextId: 909 });
  const created = await call(state, 'POST', '', fields, WEBSITE_ENV);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(wpCalls.length, 1);
  assert.equal(wpCalls[0].body.title, 'Studio A');
  assert.equal(state.crmPuts.length, 1);
  assert.equal(state.crmPuts[0].module, 'Business_Listings');
  assert.equal(state.crmPuts[0].record.Website_ID, '909');
  // T15c: the same combined write also marks the record Synced, with no second CRM round trip.
  assert.equal(state.crmPuts[0].record.Website_Sync_Status, 'Synced');
  assert.equal(state.crmPuts[0].record.Website_Sync_Error, null);
  assert.ok(state.crmPuts[0].record.Website_Synced_On);
});

// The duplicate-entries bug reported from the live site (13 Dec 2026): editing an already-synced listing must POST
// to the existing WordPress post id (an update), never an id-less POST (which WordPress treats as a new post).
test('editing an already-synced listing updates the existing WordPress post rather than creating a new one', async () => {
  const state = listingWorld({ entries: [publishedOwner()] });
  const wpCalls = withWordPress(state, { nextId: 909 });
  const created = await call(state, 'POST', '', fields, WEBSITE_ENV);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(wpCalls.length, 1);
  assert.equal(state.crm.Business_Listings[0].Website_ID, '909');
  const [listing] = (await call(state, 'GET', '', undefined, WEBSITE_ENV)).body.listings;
  const edited = await call(state, 'PUT', '/' + listing.id, { ...fields, name: 'Studio B' }, WEBSITE_ENV);
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(wpCalls.length, 2, 'expected exactly one more WordPress call for the edit, not a second create');
  assert.match(wpCalls[1].url, /\/business-listing\/909$/, 'the edit must POST to the existing post id, not create');
  assert.equal(wpCalls[1].body.title, 'Studio B');
});

test('editing a listing under an owner that is not Published never calls WordPress', async () => {
  const state = listingWorld({
    entries: [entry({ Registration_Status: 'Current' })], // Published left unset: not eligible
    listings: [{ id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A' }],
  });
  const wpCalls = withWordPress(state);
  const edited = await call(state, 'PUT', '/' + LISTING, { ...fields, name: 'Studio B' }, WEBSITE_ENV);
  assert.equal(edited.status, 200);
  assert.equal(wpCalls.length, 0);
  assert.equal(
    state.crmPuts.find(p => p.record.Website_ID !== undefined),
    undefined,
  );
});

test('the listing has its own Staff_Unpublish column, and it alone suppresses the push even though the owner is published', async () => {
  // assertCanEdit only checks the OWNER entry's Staff_Unpublish (D6/D10/D11), not the listing's own column, so a
  // member can still save this listing - the merge (section 10) is what stops the push.
  const state = listingWorld({
    entries: [publishedOwner()],
    listings: [
      { id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A', Staff_Unpublish: true, Website_ID: '77' },
    ],
  });
  const wpCalls = withWordPress(state);
  const edited = await call(state, 'PUT', '/' + LISTING, fields, WEBSITE_ENV);
  assert.equal(edited.status, 200);
  assert.equal(wpCalls.length, 1);
  assert.equal(wpCalls[0].body.status, 'draft');
});

test('WordPress being down while saving a listing does not fail the member save, but is retried (T15c, W9)', async () => {
  const state = listingWorld({ entries: [publishedOwner()] });
  withWordPress(state, { fail: true });
  const created = await call(state, 'POST', '', fields, WEBSITE_ENV);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.ok(created.body.id);
  // No Website_ID write on this failure path, but the sync-state fields now record the first attempt: Pending (not
  // yet Failed - escalation needs MAX_ATTEMPTS), with the attempt-tagged error text.
  assert.equal(
    state.crmPuts.find(p => p.record && p.record.Website_ID !== undefined),
    undefined,
  );
  const statePut = state.crmPuts.find(p => p.record && p.record.Website_Sync_Status !== undefined);
  assert.equal(statePut.record.Website_Sync_Status, 'Pending');
  assert.match(statePut.record.Website_Sync_Error, /^\[attempt 1\]/);
});

test('creating a listing answers with it even when the CRM search has not indexed it yet', async () => {
  const state = listingWorld();
  state.searchLag = ['Business_Listings'];
  const created = await call(state, 'POST', '', fields);
  assert.equal(created.status, 201);
  assert.equal(created.body.listing.name, 'Studio A');
  assert.equal(created.body.listing.id, created.body.id);
  assert.deepEqual(
    (await call(state)).body.listings,
    [],
    'the search still misses it, so the page needs the answer above',
  );
});

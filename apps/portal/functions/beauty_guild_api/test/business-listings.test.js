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

'use strict';
// The website sync image upload route (docs/delivery/website-sync-portal-spec.md, section 3.1, Part 3 of the portal
// build): POST/DELETE /portal/website-media. Covers the spec's own test table (section 5) P1-P7 and P11 - P8 (a
// lapsed member's post goes to draft; its image stays in WordPress) is skipped: it is just existing unpublish
// behaviour (already covered by the T15 tests in website-sync.test.js/website-sync-route.test.js) plus "nothing new
// happens to the image," not worth a bespoke test here. P9/P10 (main_member/guild_members) are in website-sync.test.js
// alongside W12/W13, since they are about the mapping (websiteSync.js), not this route.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, request, IDS } = require('./helpers/world');

const ME = IDS.me;
const ENTRY = '1011174000000000301';
const OTHER_ENTRY = '1011174000000000399';
const LISTING = '1011174000000000302';
const OTHER_LISTING = '1011174000000000303';
const WP_BASE = 'https://paula356.sg-host.com';
const FAR_FUTURE = '2099-01-01';
const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const WEBSITE_ENV = {
  PORTAL_REGISTER_MODULE: 'Register_Entries',
  PORTAL_BUSINESS_LISTING_MODULE: 'Business_Listings',
  PORTAL_WEBSITE_SYNC_ENABLED: 'true',
  WEBSITE_SYNC_SECRET: 'website-media-test-secret-0123456789-abcdef',
  PORTAL_WEBSITE_REGISTER_POST_TYPE: 'register-entry',
  PORTAL_WEBSITE_BUSINESS_POST_TYPE: 'business-listing',
  WORDPRESS_BASE_URL: WP_BASE,
  WORDPRESS_USERNAME: 'BG A2ZCloud',
  WORDPRESS_APP_PASSWORD: 'app-pass',
};

const entry = (extra = {}) => ({
  id: ENTRY,
  Contact: { id: ME },
  Registration_Status: 'Current',
  Published: true,
  Staff_Unpublish: false,
  ...extra,
});
const enhancedListing = (extra = {}) => ({
  id: LISTING,
  Listing_Owner: { id: ENTRY },
  Name: 'Studio A',
  Listing_Level: 'Enhanced',
  Enhanced_Until: FAR_FUTURE,
  ...extra,
});
function mediaWorld({ entries = [entry()], listings = [] } = {}) {
  return world({ crm: { Register_Entries: entries, Business_Listings: listings } });
}

// A fake WordPress behind one fetchImpl: the media upload endpoint, the media delete endpoint, and the post-type
// push endpoint T15a/T15b already use (the same style test/business-listings.test.js's own withWordPress uses),
// extended here to also answer the two media endpoints websiteMedia.js calls.
function withWordPress(state, { failUpload = false, failPush = false, nextMediaId = 9001, nextPostId = 701 } = {}) {
  const base = state.fetchImpl;
  const calls = [];
  let mediaCounter = nextMediaId;
  state.fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith(WP_BASE)) return base(url, init);
    const method = init.method || 'GET';
    if (/\/wp-json\/wp\/v2\/media\/\d+/.test(u) && method === 'DELETE') {
      calls.push({ url: u, method, kind: 'delete' });
      return { ok: true, status: 200, json: async () => ({}) };
    }
    if (u.endsWith('/wp-json/wp/v2/media') && method === 'POST') {
      calls.push({ url: u, method, kind: 'upload' });
      if (failUpload) throw new Error('WordPress is down');
      const id = mediaCounter++;
      const body = { id, source_url: WP_BASE + '/wp-content/uploads/img' + id + '.png' };
      return { ok: true, status: 201, text: async () => JSON.stringify(body), json: async () => body };
    }
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ url: u, method, kind: 'push', body });
    if (failPush) throw new Error('WordPress is down');
    const match = u.match(/\/wp-json\/wp\/v2\/[^/]+\/(\d+)$/);
    const id = match ? Number(match[1]) : nextPostId;
    const responseBody = { id, status: body.status || 'publish' };
    return { ok: true, status: 200, text: async () => JSON.stringify(responseBody), json: async () => responseBody };
  };
  return calls;
}

// Makes the CRM's own write to one module fail (for P7), on top of whatever fetchImpl the state already has.
function failCrmWrite(state, moduleName) {
  const base = state.fetchImpl;
  state.fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if ((init.method || 'GET') === 'PUT' && u.includes('/crm/v3/' + moduleName + '/'))
      return { ok: false, status: 500, json: async () => ({ data: [{ status: 'error', message: 'boom' }] }) };
    return base(url, init);
  };
}

const upload = (target, overrides = {}) => ({
  method: 'POST',
  path: '/portal/website-media',
  body: { target, fileName: 'photo.png', mimeType: 'image/png', dataBase64: TINY_PNG_BASE64, ...overrides },
});
const call = (state, options, env = {}) => request(state, { ...options, env: { ...WEBSITE_ENV, ...env } });

test('P1: uploading a PNG for the register photo stores the media id and pushes the entry at once', async () => {
  const state = mediaWorld();
  const wpCalls = withWordPress(state);
  const result = await call(state, upload('register_photo'));
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body, { mediaId: 9001, url: WP_BASE + '/wp-content/uploads/img9001.png' });
  const photoPut = state.crmPuts.find(p => p.record.Photo_Media_ID !== undefined);
  assert.ok(photoPut, 'the media id was written to the CRM');
  assert.equal(photoPut.module, 'Register_Entries');
  assert.equal(photoPut.record.Photo_Media_ID, 9001);
  assert.equal(photoPut.record.Last_Edited_By, 'Portal');
  const push = wpCalls.find(c => c.kind === 'push');
  assert.ok(push, 'the entry was pushed to WordPress at once');
  assert.equal(push.body.acf.therapist_photo, 9001);
});

test('P2: replacing the register photo saves the new id and deletes the old WordPress media (Part 1)', async () => {
  const state = mediaWorld();
  const wpCalls = withWordPress(state);
  const first = await call(state, upload('register_photo'));
  assert.equal(first.status, 200);
  const second = await call(state, upload('register_photo'));
  assert.equal(second.status, 200);
  assert.notEqual(second.body.mediaId, first.body.mediaId);
  const deleteCall = wpCalls.find(c => c.kind === 'delete');
  assert.ok(deleteCall, 'the old media item was deleted');
  assert.ok(deleteCall.url.includes('/media/' + first.body.mediaId + '?'));
  assert.equal(state.crm.Register_Entries.find(r => r.id === ENTRY).Photo_Media_ID, second.body.mediaId);
});

test('P3: a non-image mime type, or a file over 8MB, is refused and nothing is uploaded', async () => {
  const state = mediaWorld();
  const wpCalls = withWordPress(state);
  const badType = await call(state, upload('register_photo', { mimeType: 'application/pdf' }));
  assert.equal(badType.status, 422);
  const big = Buffer.alloc(8.5 * 1024 * 1024, 1).toString('base64');
  const tooBig = await call(state, upload('register_photo', { dataBase64: big }));
  assert.equal(tooBig.status, 422);
  assert.equal(wpCalls.length, 0);
  assert.equal(state.crmPuts.length, 0);
});

test('P4: uploading for a listing owned by someone else is refused, nothing uploaded', async () => {
  const state = mediaWorld({
    listings: [
      {
        id: OTHER_LISTING,
        Listing_Owner: { id: OTHER_ENTRY },
        Name: 'Other studio',
        Listing_Level: 'Enhanced',
        Enhanced_Until: FAR_FUTURE,
      },
    ],
  });
  const wpCalls = withWordPress(state);
  const result = await call(state, upload('listing_logo', { listingId: OTHER_LISTING }));
  assert.equal(result.status, 404);
  assert.equal(wpCalls.length, 0);
  assert.equal(state.crmPuts.length, 0);
});

test('P5: a Simple listing cannot upload to its gallery; an Enhanced listing within term can, capped at 4', async () => {
  const simple = mediaWorld({
    listings: [{ id: LISTING, Listing_Owner: { id: ENTRY }, Name: 'Studio A', Listing_Level: 'Simple' }],
  });
  const simpleWp = withWordPress(simple);
  const refused = await call(simple, upload('listing_gallery', { listingId: LISTING }));
  assert.equal(refused.status, 422);
  assert.equal(refused.body.code, 'LISTING_NOT_ENHANCED');
  assert.equal(simpleWp.filter(c => c.kind === 'upload').length, 0);
  assert.equal(simple.crmPuts.length, 0);

  const enhanced = mediaWorld({ listings: [enhancedListing()] });
  const wpCalls = withWordPress(enhanced);
  for (let i = 0; i < 4; i++) {
    const r = await call(enhanced, upload('listing_gallery', { listingId: LISTING }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const fifth = await call(enhanced, upload('listing_gallery', { listingId: LISTING }));
  assert.equal(fifth.status, 409);
  assert.equal(fifth.body.code, 'GALLERY_FULL');
  assert.equal(wpCalls.filter(c => c.kind === 'upload').length, 4, 'the 5th refusal uploaded nothing new');
  const row = enhanced.crm.Business_Listings.find(r => r.id === LISTING);
  assert.equal(row.Gallery_Media_IDs.split(',').length, 4);
});

test('P6: WordPress being unreachable during upload is a clear error, nothing saved on the CRM', async () => {
  const state = mediaWorld();
  const wpCalls = withWordPress(state, { failUpload: true });
  const result = await call(state, upload('register_photo'));
  assert.equal(result.status, 502);
  assert.equal(result.body.code, 'MEDIA_UNAVAILABLE');
  assert.equal(state.crmPuts.length, 0);
  assert.equal(wpCalls.filter(c => c.kind === 'delete').length, 0);
});

test('P7: a successful upload whose CRM write then fails deletes the new WordPress media again, no orphan', async () => {
  const state = mediaWorld();
  const wpCalls = withWordPress(state);
  failCrmWrite(state, 'Register_Entries');
  const result = await call(state, upload('register_photo'));
  assert.equal(result.status, 502);
  const uploadCall = wpCalls.find(c => c.kind === 'upload');
  assert.ok(uploadCall, 'the upload itself went ahead');
  const deleteCall = wpCalls.find(c => c.kind === 'delete');
  assert.ok(deleteCall, 'the just-uploaded media was deleted again');
  assert.ok(deleteCall.url.includes('/media/9001'));
  assert.equal(state.crm.Register_Entries.find(r => r.id === ENTRY).Photo_Media_ID, undefined);
});

test('P11: removing the logo clears the CRM field, deletes the WordPress media and pushes the listing', async () => {
  const state = mediaWorld({ listings: [enhancedListing({ Logo_Media_ID: 5050 })] });
  const wpCalls = withWordPress(state);
  const result = await request(state, {
    method: 'DELETE',
    path: '/portal/website-media/listing_logo?listingId=' + LISTING,
    env: WEBSITE_ENV,
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body, { ok: true });
  assert.equal(state.crm.Business_Listings.find(r => r.id === LISTING).Logo_Media_ID, null);
  const deleteCall = wpCalls.find(c => c.kind === 'delete');
  assert.ok(deleteCall && deleteCall.url.includes('/media/5050'));
  const push = wpCalls.find(c => c.kind === 'push');
  assert.ok(push, 'the listing was pushed after the removal');
});

test('removing an image that was never set is a harmless no-op (idempotent)', async () => {
  const state = mediaWorld({ listings: [enhancedListing()] });
  const wpCalls = withWordPress(state);
  const result = await request(state, {
    method: 'DELETE',
    path: '/portal/website-media/listing_logo?listingId=' + LISTING,
    env: WEBSITE_ENV,
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true });
  assert.equal(wpCalls.length, 0, 'nothing was deleted or pushed for a field that was already empty');
});

test('uploads are off unless PORTAL_WEBSITE_SYNC_ENABLED is set, the same single switch as the rest of website sync', async () => {
  const state = mediaWorld();
  withWordPress(state);
  const result = await call(state, upload('register_photo'), { PORTAL_WEBSITE_SYNC_ENABLED: 'false' });
  assert.equal(result.status, 503);
  assert.equal(state.crmPuts.length, 0);
});

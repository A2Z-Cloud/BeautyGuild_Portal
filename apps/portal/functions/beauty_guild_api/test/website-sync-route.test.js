'use strict';
// T15b: the signed route A9 (the CRM's nightly function) calls (professional-register-spec.md section 10, D12).
// W10 is the spec's own test for this route; the rest are this module's own, tightly scoped to the route itself
// (reading the right record, the Business_Listings eligibility merge, writing Website_ID back, and the switch).
// W9 (retries) is explicitly T15c and out of scope here.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { signStaffRequest } = require('../src/staff');

const WP_BASE = 'https://paula356.sg-host.com';
const SECRET = 'a9-sync-route-test-secret-0123456789-abcdefgh';
const CALLER = '1011174000000009999'; // A9 has no CRM profile to check, so any fixed digit string works (see src/websiteSyncRoute.js)
const REG = '1011174000000000201';
const OWNER = '1011174000000000202';
const LISTING = '1011174000000000203';

const ENV = {
  PORTAL_WEBSITE_SYNC_ENABLED: 'true',
  WEBSITE_SYNC_SECRET: SECRET,
  PORTAL_WEBSITE_REGISTER_POST_TYPE: 'register-entry',
  PORTAL_WEBSITE_BUSINESS_POST_TYPE: 'business-listing',
  WORDPRESS_BASE_URL: WP_BASE,
  WORDPRESS_USERNAME: 'BG A2ZCloud',
  WORDPRESS_APP_PASSWORD: 'app-pass',
};

// A fake CRM (by-id reads and PUT writes only, the shape this route needs) and a fake WordPress, behind one fetchImpl.
function fakeWorld({ crm = {}, wpNextId = 701 } = {}) {
  const crmPuts = [],
    crmReads = [],
    wpCalls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(WP_BASE)) {
      const body = init.body ? JSON.parse(init.body) : {};
      wpCalls.push({ url: u, method: init.method, body });
      const match = u.match(/\/wp-json\/wp\/v2\/[^/]+\/(\d+)$/);
      const id = match ? Number(match[1]) : wpNextId;
      const responseBody = { id, status: body.status || 'publish' };
      return { ok: true, status: 200, text: async () => JSON.stringify(responseBody), json: async () => responseBody };
    }
    const crmPath = u.includes('/crm/v3/') ? u.split('/crm/v3/')[1] : '';
    const moduleName = crmPath.split(/[/?]/)[0];
    const rows = crm[moduleName] || [];
    if (init.method === 'PUT') {
      const id = crmPath.split('/')[1].split('?')[0];
      const record = JSON.parse(init.body).data[0];
      crmPuts.push({ module: moduleName, id, record });
      const row = rows.find(r => String(r.id) === id);
      if (row) Object.assign(row, record);
      return { ok: true, status: 200, json: async () => ({ data: [{ status: 'success', details: { id } }] }) };
    }
    crmReads.push(crmPath);
    return rows.length
      ? { ok: true, status: 200, json: async () => ({ data: rows }) }
      : { ok: true, status: 204, json: async () => null };
  };
  return { fetchImpl, crmPuts, crmReads, wpCalls };
}

async function withApp(world, fn, env = {}) {
  const app = createApp({
    config: loadConfig({ ...ENV, ...env }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    fetchImpl: world.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  let counter = 0;
  try {
    // Signed exactly the way A9 signs it (the staff API's own HMAC pattern, staff-api-handoff.md).
    const call = async (body, { secret = SECRET, user = CALLER, path = '/sync/website' } = {}) => {
      const text = JSON.stringify(body);
      const time = String(Math.floor(Date.now() / 1000));
      const nonce = (++counter).toString(16).padStart(32, '0');
      const signature = signStaffRequest({ secret, method: 'POST', path, body: text, time, nonce, userId: user });
      const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Staff-User': user,
          'X-Staff-Time': time,
          'X-Staff-Nonce': nonce,
          'X-Staff-Signature': signature,
        },
        body: text,
      });
      return { status: r.status, body: await r.json() };
    };
    await fn({ call, server });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

const registerEntry = (overrides = {}) => ({
  id: REG,
  Published: true,
  Staff_Unpublish: false,
  Registration_Status: 'Current',
  Website_ID: '',
  Name: 'Jamie Lee',
  Membership_Number: 'BG-1001',
  Branches: ['Beauty'],
  ...overrides,
});
const ownerEntry = (overrides = {}) => ({
  id: OWNER,
  Published: true,
  Staff_Unpublish: false,
  Registration_Status: 'Current',
  ...overrides,
});
const listing = (overrides = {}) => ({
  id: LISTING,
  Listing_Owner: { id: OWNER },
  Staff_Unpublish: false,
  Name: 'Jamie Lee Beauty',
  About: 'A lovely salon.',
  Listing_Level: 'Simple',
  Website_ID: '',
  ...overrides,
});

test('W10: a bad signature is rejected, and nothing is read from CRM or pushed to WordPress', async () => {
  const world = fakeWorld({ crm: { Register_Entries: [registerEntry()] } });
  await withApp(world, async ({ call }) => {
    const wrongSecret = await call({ module: 'Register_Entries', id: REG }, { secret: 'not-the-right-secret-xx' });
    assert.equal(wrongSecret.status, 401);
    assert.equal(wrongSecret.body.code, 'STAFF_AUTH_FAILED');
  });
  assert.equal(world.crmReads.length, 0);
  assert.equal(world.wpCalls.length, 0);
  assert.equal(world.crmPuts.length, 0);
});

test('W10: an unsigned request is refused the same way', async () => {
  const world = fakeWorld({ crm: { Register_Entries: [registerEntry()] } });
  const app = createApp({
    config: loadConfig(ENV),
    getCurrentUser: async () => ({ id: 'u', email: 'a@b.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    fetchImpl: world.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/sync/website', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ module: 'Register_Entries', id: REG }),
    });
    assert.equal(r.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.equal(world.wpCalls.length, 0);
});

test('a valid signed call re-reads a Register_Entries record, pushes it, and writes Website_ID back', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [registerEntry()] }, wpNextId: 777 });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Register_Entries', id: REG });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.action, 'created');
    assert.equal(r.body.websiteId, 777);
  });
  assert.equal(w.wpCalls.length, 1);
  assert.equal(w.wpCalls[0].body.title, 'Jamie Lee');
  assert.equal(w.crmPuts.length, 1);
  assert.equal(w.crmPuts[0].module, 'Register_Entries');
  assert.equal(w.crmPuts[0].id, REG);
  assert.equal(w.crmPuts[0].record.Website_ID, '777');
});

test('Register_Entries not eligible (Registration_Status not Current) is unpublished, not created', async () => {
  const w = fakeWorld({
    crm: { Register_Entries: [registerEntry({ Registration_Status: 'Lapsed', Website_ID: '55' })] },
  });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Register_Entries', id: REG });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.action, 'unpublished');
  });
  assert.equal(w.wpCalls[0].body.status, 'draft');
});

test('unknown module or a malformed id is refused before any CRM read', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [registerEntry()] } });
  await withApp(w, async ({ call }) => {
    const badModule = await call({ module: 'Contacts', id: REG });
    assert.equal(badModule.status, 400);
    const badId = await call({ module: 'Register_Entries', id: 'not-an-id' });
    assert.equal(badId.status, 400);
  });
  assert.equal(w.crmReads.length, 0);
  assert.equal(w.wpCalls.length, 0);
});

test('a record that does not exist answers 404 and pushes nothing', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [] } });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Register_Entries', id: REG });
    assert.equal(r.status, 404);
  });
  assert.equal(w.wpCalls.length, 0);
});

test('a Business_Listings record is merged with its owner entry before the eligibility check (section 10, the merge)', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [ownerEntry()], Business_Listings: [listing()] } });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Business_Listings', id: LISTING });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.action, 'created');
  });
  assert.equal(w.wpCalls.length, 1);
  assert.equal(w.wpCalls[0].body.title, 'Jamie Lee Beauty');
  assert.equal(w.crmPuts.length, 1);
  assert.equal(w.crmPuts[0].module, 'Business_Listings');
  assert.equal(w.crmPuts[0].id, LISTING);
});

test('the owner entry being Staff_Unpublish suppresses the listing push even though the listing itself is not', async () => {
  const w = fakeWorld({
    crm: {
      Register_Entries: [ownerEntry({ Staff_Unpublish: true })],
      Business_Listings: [listing({ Website_ID: '88' })],
    },
  });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Business_Listings', id: LISTING });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.action, 'unpublished');
  });
  assert.equal(w.wpCalls[0].body.status, 'draft');
});

test('the listing being Staff_Unpublish on its own suppresses the push even though the owner is published', async () => {
  const w = fakeWorld({
    crm: {
      Register_Entries: [ownerEntry()],
      Business_Listings: [listing({ Staff_Unpublish: true, Website_ID: '88' })],
    },
  });
  await withApp(w, async ({ call }) => {
    const r = await call({ module: 'Business_Listings', id: LISTING });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.action, 'unpublished');
  });
  assert.equal(w.wpCalls[0].body.status, 'draft');
});

test('the switch is the only on/off control: with it off, the route does not exist at all', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [registerEntry()] } });
  const app = createApp({
    config: loadConfig({ ...ENV, PORTAL_WEBSITE_SYNC_ENABLED: 'false' }),
    getCurrentUser: async () => ({ id: 'u', email: 'a@b.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    fetchImpl: w.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/sync/website', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ module: 'Register_Entries', id: REG }),
    });
    assert.equal(r.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.equal(w.wpCalls.length, 0);
});

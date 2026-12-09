'use strict';
// T15c: the retry/escalation design (websiteSyncState.js) and the nightly reconcile route (professional-register-spec.md
// section 10, D12). Spec test W9 ("WordPress down during a member save -> Save succeeds, status Pending, retried,
// then Failed with a staff task") is split across three files, each exercising the part of the real code path it is
// best placed to test: professional-register.test.js and business-listings.test.js already cover W9's first part - a
// member save with WordPress down succeeds and leaves the record Pending with a "[attempt 1]"-tagged error (see
// their "...does not fail the member save, but is retried (T15c, W9)" tests). This file picks up from there: driving
// the SAME record through the real nightly reconcile route (the thing the spec itself says "retries Failed
// records") until it escalates to Failed with a CRM Note, and confirming a further reconcile call never duplicates
// that Note. It also covers the reconcile route's own sweep and pagination mechanics, and the state fields a plain
// successful push now writes (a small extension of T15b's own route tests in website-sync-route.test.js).
const test = require('node:test'),
  assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { signStaffRequest } = require('../src/staff');

const WP_BASE = 'https://paula356.sg-host.com';
const SECRET = 'reconcile-route-test-secret-0123456789-abcdefgh';
const CALLER = '1011174000000009998'; // the CRM's own nightly scheduled function, no CRM profile to check (see websiteSyncRoute.js)
const REG = '1011174000000000301';
const REG2 = '1011174000000000302';
const OWNER = '1011174000000000303';
const LISTING = '1011174000000000304';

const ENV = {
  PORTAL_WEBSITE_SYNC_ENABLED: 'true',
  WEBSITE_SYNC_SECRET: SECRET,
  PORTAL_WEBSITE_REGISTER_POST_TYPE: 'register-entry',
  PORTAL_WEBSITE_BUSINESS_POST_TYPE: 'business-listing',
  WORDPRESS_BASE_URL: WP_BASE,
  WORDPRESS_USERNAME: 'BG A2ZCloud',
  WORDPRESS_APP_PASSWORD: 'app-pass',
};

// A fake CRM (by-id reads, /search with real pagination, PUT writes, Notes creates) and a fake WordPress (optionally
// down), behind one fetchImpl. searchPages: { Module: [page1Rows, page2Rows, ...] } lets a test prove the reconcile
// route's own pagination loop actually walks multiple pages, without needing 200+ fake rows - the last array element
// is the last page (info.more_records: false), every one before it says there is more.
function fakeWorld({ crm = {}, wpNextId = 701, wpFail = false, searchPages = {} } = {}) {
  const crmPuts = [],
    crmReads = [],
    crmNotes = [],
    wpCalls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(WP_BASE)) {
      if (wpFail) throw new Error('WordPress is down');
      const body = init.body ? JSON.parse(init.body) : {};
      wpCalls.push({ url: u, method: init.method, body });
      const match = u.match(/\/wp-json\/wp\/v2\/[^/]+\/(\d+)$/);
      const id = match ? Number(match[1]) : wpNextId;
      const responseBody = { id, status: body.status || 'publish' };
      return { ok: true, status: 200, text: async () => JSON.stringify(responseBody), json: async () => responseBody };
    }
    const crmPath = u.includes('/crm/v3/') ? u.split('/crm/v3/')[1] : '';
    const moduleName = crmPath.split(/[/?]/)[0];
    if (moduleName === 'Notes' && init.method === 'POST') {
      crmNotes.push(JSON.parse(init.body).data[0]);
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ status: 'success', details: { id: '9' + crmNotes.length } }] }),
      };
    }
    if (init.method === 'PUT') {
      const id = crmPath.split('/')[1].split('?')[0];
      const record = JSON.parse(init.body).data[0];
      crmPuts.push({ module: moduleName, id, record });
      const row = (crm[moduleName] || []).find(r => String(r.id) === id);
      if (row) Object.assign(row, record);
      return { ok: true, status: 200, json: async () => ({ data: [{ status: 'success', details: { id } }] }) };
    }
    if (crmPath.includes('/search')) {
      crmReads.push(decodeURIComponent(crmPath));
      const pageMatch = crmPath.match(/[?&]page=(\d+)/);
      const page = pageMatch ? Number(pageMatch[1]) : 1;
      let rows = [],
        more = false;
      if (searchPages[moduleName]) {
        const pages = searchPages[moduleName];
        rows = pages[page - 1] || [];
        more = page < pages.length;
      } else if (page === 1) {
        rows = crm[moduleName] || [];
      }
      return rows.length || more
        ? { ok: true, status: 200, json: async () => ({ data: rows, info: { more_records: more } }) }
        : { ok: true, status: 204, json: async () => null };
    }
    crmReads.push(decodeURIComponent(crmPath));
    const id = crmPath.split('/')[1]?.split('?')[0];
    const rows = (crm[moduleName] || []).filter(r => String(r.id) === id);
    return rows.length
      ? { ok: true, status: 200, json: async () => ({ data: rows }) }
      : { ok: true, status: 204, json: async () => null };
  };
  return { fetchImpl, crmPuts, crmReads, crmNotes, wpCalls, crm };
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
    // Signed exactly the way A9 (and, per T15c, the CRM's own nightly reconcile function) signs it - the staff API's
    // own HMAC pattern, staff-api-handoff.md. The reconcile route takes an empty/ignored body, like A9 itself.
    const call = async (path, body = {}, { secret = SECRET, user = CALLER } = {}) => {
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
    await fn({ call });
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

// --- W9 (continued from professional-register.test.js / business-listings.test.js): the nightly reconcile retries
// a Pending record, then escalates to Failed with a staff task, then never duplicates that task. ---

test('W9: the nightly reconcile retries a Pending record, then escalates to Failed with a CRM Note after the third attempt', async () => {
  // Starts exactly where professional-register.test.js's own W9 test leaves off: a member save already happened
  // with WordPress down, leaving the entry Pending with a "[attempt 1]" error.
  const entry = registerEntry({ Website_Sync_Status: 'Pending', Website_Sync_Error: '[attempt 1] WordPress is down' });
  const w = fakeWorld({ crm: { Register_Entries: [entry] }, wpFail: true });
  await withApp(w, async ({ call }) => {
    const second = await call('/sync/website/reconcile');
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(entry.Website_Sync_Status, 'Pending');
    assert.match(entry.Website_Sync_Error, /^\[attempt 2\]/);
    assert.equal(w.crmNotes.length, 0);

    const third = await call('/sync/website/reconcile');
    assert.equal(third.status, 200, JSON.stringify(third.body));
    assert.equal(entry.Website_Sync_Status, 'Failed');
    assert.match(entry.Website_Sync_Error, /^\[attempt 3\]/);
    assert.equal(w.crmNotes.length, 1);
    assert.equal(w.crmNotes[0].Note_Title, 'Website sync failed');
    assert.equal(w.crmNotes[0].Parent_Id.module.api_name, 'Register_Entries');
    assert.equal(w.crmNotes[0].Parent_Id.id, REG);
  });
});

test('W9: a further reconcile call on an already-Failed record retries it again but never creates a second Note', async () => {
  const entry = registerEntry({ Website_Sync_Status: 'Failed', Website_Sync_Error: '[attempt 3] WordPress is down' });
  const w = fakeWorld({ crm: { Register_Entries: [entry] }, wpFail: true });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile');
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
  assert.equal(entry.Website_Sync_Status, 'Failed');
  assert.match(entry.Website_Sync_Error, /^\[attempt 4\]/);
  assert.equal(w.crmNotes.length, 0);
});

// --- Basic sweep behaviour ---

test('reconcile: an eligible register entry with stale/no sync state is pushed and marked Synced', async () => {
  const entry = registerEntry();
  const w = fakeWorld({ crm: { Register_Entries: [entry] } });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.registerEntries.swept, 1);
    assert.equal(r.body.registerEntries.synced, 1);
    assert.equal(r.body.registerEntries.failed, 0);
  });
  assert.equal(w.wpCalls.length, 1);
  assert.equal(entry.Website_Sync_Status, 'Synced');
  assert.ok(entry.Website_Synced_On);
  assert.ok(entry.Website_ID);
});

test('reconcile: an ineligible but Pending register entry still gets its unpublish pushed', async () => {
  // Not eligible any more (Registration_Status lapsed), but still carries an existing Website_ID and a Pending
  // status from an earlier missed call - the retry clause (not the eligible clause) is what puts it in the sweep.
  const entry = registerEntry({
    Registration_Status: 'Lapsed',
    Website_ID: '55',
    Website_Sync_Status: 'Pending',
    Website_Sync_Error: null,
  });
  const w = fakeWorld({ crm: { Register_Entries: [entry] } });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.registerEntries.synced, 1);
  });
  assert.equal(w.wpCalls.length, 1);
  assert.equal(w.wpCalls[0].body.status, 'draft');
  assert.equal(entry.Website_Sync_Status, 'Synced');
});

test('reconcile: the sweep criteria name both the eligible clause and the retry clause', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [], Business_Listings: [] } });
  await withApp(w, async ({ call }) => {
    await call('/sync/website/reconcile');
  });
  const registerSearch = w.crmReads.find(p => p.startsWith('Register_Entries/search'));
  assert.ok(registerSearch, 'expected a Register_Entries search');
  assert.ok(registerSearch.includes('Published:equals:true'));
  assert.ok(registerSearch.includes('Staff_Unpublish:not_equal:true'));
  assert.ok(registerSearch.includes('Registration_Status:equals:Current'));
  assert.ok(registerSearch.includes('Website_Sync_Status:in:(Pending,Failed)'));
  const listingSearch = w.crmReads.find(p => p.startsWith('Business_Listings/search'));
  assert.ok(listingSearch, 'expected a Business_Listings search');
  assert.ok(listingSearch.includes('Website_Sync_Status:in:(Pending,Failed)'));
});

test('reconcile: an eligible owner puts their listings in the Business_Listings sweep by Listing_Owner, no listing-side status needed', async () => {
  const owner = registerEntry({ id: OWNER, Website_ID: '501' });
  const listing = {
    id: LISTING,
    Listing_Owner: { id: OWNER },
    Name: 'Jamie Lee Beauty',
    About: 'A lovely salon.',
    Listing_Level: 'Simple',
    Website_ID: '',
    Staff_Unpublish: false,
  };
  const w = fakeWorld({ crm: { Register_Entries: [owner], Business_Listings: [listing] } });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.businessListings.swept, 1);
    assert.equal(r.body.businessListings.synced, 1);
  });
  const listingSearch = w.crmReads.find(p => p.startsWith('Business_Listings/search'));
  assert.ok(listingSearch.includes('Listing_Owner:in:(' + OWNER + ')'));
  assert.equal(listing.Website_Sync_Status, 'Synced');
  assert.ok(listing.Website_ID);
});

test('reconcile: pagination walks multiple pages (info.more_records true, then false)', async () => {
  const page1 = [registerEntry({ id: REG })];
  const page2 = [registerEntry({ id: REG2, Name: 'Alex Kim' })];
  const w = fakeWorld({
    searchPages: { Register_Entries: [page1, page2] },
    crm: { Register_Entries: [...page1, ...page2] },
  });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.registerEntries.swept, 2);
    assert.equal(r.body.registerEntries.synced, 2);
  });
  assert.ok(w.crmReads.some(p => p.startsWith('Register_Entries/search') && /[?&]page=1(&|$)/.test(p)));
  assert.ok(w.crmReads.some(p => p.startsWith('Register_Entries/search') && /[?&]page=2(&|$)/.test(p)));
  assert.equal(w.wpCalls.length, 2);
});

test('reconcile: the switch is the only on/off control, same as the A9 route - off means the route does not exist', async () => {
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
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/sync/website/reconcile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(r.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.equal(w.wpCalls.length, 0);
});

test('reconcile: a bad signature is rejected before anything is read or pushed', async () => {
  const w = fakeWorld({ crm: { Register_Entries: [registerEntry()] } });
  await withApp(w, async ({ call }) => {
    const r = await call('/sync/website/reconcile', {}, { secret: 'not-the-right-secret-xx' });
    assert.equal(r.status, 401);
  });
  assert.equal(w.crmReads.length, 0);
  assert.equal(w.wpCalls.length, 0);
});

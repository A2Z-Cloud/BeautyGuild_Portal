'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, request, IDS } = require('./helpers/world');
const ME = IDS.me;
const OTHER = '1011174000000000099';
const TODAY = '2026-12-03';
const ENV = {
  PORTAL_RECORDS_ENABLED: 'true',
  PORTAL_REGISTER_ENABLED: 'true',
  PORTAL_REGISTER_MODULE: 'Register_Entries',
};
const membership = (extra = {}) => ({
  id: '1011174000000000011',
  Contact: { id: ME },
  Current_Membership_Status: 'Current',
  Current_Membership_Expiry: '2027-12-03',
  ...extra,
});
const policy = (extra = {}) => ({
  id: '1011174000000000021',
  Contact: { id: ME },
  Policy_Status: 'Active',
  Payment_Status: 'Paid',
  Policy_Start_Date: '2026-01-01',
  Policy_End_Date: '2026-12-31',
  ...extra,
});
function registerWorld({ memberships = [membership()], policies = [policy()], entries = [] } = {}) {
  const state = world({ crm: { Membership: memberships, Insurance_Policy: policies, Register_Entries: entries } });
  state.now = () => Date.parse(TODAY + 'T12:00:00Z');
  return state;
}
const me = (state, env = {}) => request(state, { path: '/portal/register/me', env: { ...ENV, ...env } });
const activate = (state, env = {}) =>
  request(state, {
    method: 'POST',
    path: '/portal/register/activate',
    env: { ...ENV, PORTAL_REGISTER_WRITES_ENABLED: 'true', ...env },
  });

test('register is off by default and makes no CRM calls', async () => {
  const state = registerWorld();
  const result = await request(state, { path: '/portal/register/me' });
  assert.equal(result.status, 503);
  assert.equal(result.body.code, 'REGISTER_DISABLED');
  assert.equal(state.crmReads.length, 0);
});

test('current membership and paid in-force Guild insurance allow activation', async () => {
  const state = registerWorld();
  const before = await me(state);
  assert.equal(before.body.eligibility.canActivate, true);
  assert.equal(before.body.entry, null);
  const created = await activate(state);
  assert.equal(created.status, 201);
  assert.equal(created.body.existing, false);
  assert.equal(state.crm.Register_Entries.length, 1);
  assert.equal(state.crmPosts[0].record.Membership, '1011174000000000011');
  // Name is mandatory in the CRM module: without it the CRM refuses the record (found in the 9 December Development test).
  assert.equal(typeof state.crmPosts[0].record.Name, 'string');
  assert.ok(state.crmPosts[0].record.Name.trim().length > 0);
  assert.equal(state.crmPosts[0].record.Last_Edited_By, 'Portal');
  assert.equal(state.crmPosts[0].record.Activated_On, TODAY);
  const again = await activate(state);
  assert.equal(again.status, 200);
  assert.equal(again.body.existing, true);
  assert.equal(state.crm.Register_Entries.length, 1);
});

test('activation leaves Published to the member and the CRM function (PR #170 sections 5.3 and 6)', async () => {
  const state = registerWorld();
  const created = await activate(state);
  assert.equal(created.status, 201);
  assert.equal('Published' in state.crmPosts[0].record, false);
  assert.equal(created.body.entry.published, false);
});

test('Membership_Number is copied only when its source field is configured', async () => {
  const off = registerWorld({ memberships: [membership({ Member_No: 'BG123' })] });
  await activate(off);
  assert.equal('Membership_Number' in off.crmPosts[0].record, false);
  assert.equal(off.crmReads.find(path => path.startsWith('Membership/')).includes('Member_No'), false);
  const on = registerWorld({ memberships: [membership({ Member_No: 'BG123' })] });
  await activate(on, { PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD: 'Member_No' });
  assert.equal(on.crmPosts[0].record.Membership_Number, 'BG123');
  assert.ok(on.crmReads.find(path => path.startsWith('Membership/')).includes('Member_No'));
});

test('a quote, lapsed membership or another contact never activates', async () => {
  const quote = registerWorld({ policies: [policy({ Payment_Status: 'Unpaid' })] });
  const quoted = await activate(quote);
  assert.equal(quoted.status, 409);
  assert.equal(quoted.body.code, 'INSURANCE_EVIDENCE_PENDING');
  const lapsed = registerWorld({
    memberships: [membership({ Current_Membership_Status: 'Expired', Current_Membership_Expiry: '2026-01-01' })],
  });
  const lapsedResult = await activate(lapsed);
  assert.equal(lapsedResult.status, 409);
  assert.equal(lapsedResult.body.code, 'MEMBERSHIP_NOT_CURRENT');
  const foreign = registerWorld({ memberships: [membership({ Contact: { id: OTHER } })] });
  assert.equal((await activate(foreign)).status, 409);
  for (const state of [quote, lapsed, foreign]) assert.equal(state.crmPosts.length, 0);
});

test('writes need their own switch and staff unpublish is preserved', async () => {
  const off = registerWorld();
  const result = await request(off, { method: 'POST', path: '/portal/register/activate', env: ENV });
  assert.equal(result.status, 503);
  assert.equal(off.crmPosts.length, 0);
  const state = registerWorld({
    entries: [{ id: '1011174000000000031', Contact: { id: ME }, Published: true, Staff_Unpublish: true }],
  });
  const again = await activate(state);
  assert.equal(again.status, 200);
  assert.equal(again.body.entry.published, false);
  assert.equal(again.body.entry.staffUnpublished, true);
  assert.equal(state.crmPosts.length, 0);
});

test('two entries for one contact (concurrent activation) return the oldest instead of trapping the member', async () => {
  const entries = [
    { id: '1011174000000000032', Contact: { id: ME }, Registration_Status: 'Current' },
    { id: '1011174000000000031', Contact: { id: ME }, Registration_Status: 'Current' },
  ];
  const state = registerWorld({ entries });
  const read = await me(state);
  assert.equal(read.status, 200);
  assert.equal(read.body.entry.id, '1011174000000000031');
  const again = await activate(state);
  assert.equal(again.status, 200);
  assert.equal(again.body.entry.id, '1011174000000000031');
  assert.equal(state.crmPosts.length, 0);
});

test('an activation that loses a race answers with the winning entry', async () => {
  const state = registerWorld();
  const base = state.fetchImpl;
  state.fetchImpl = async (url, init = {}) => {
    // Another request created the entry between this request's check and its write.
    if (init.method === 'POST' && String(url).endsWith('/Register_Entries'))
      state.crm.Register_Entries.push({ id: '1011174000000000030', Contact: { id: ME } });
    return base(url, init);
  };
  const result = await activate(state);
  assert.equal(result.status, 200);
  assert.equal(result.body.existing, true);
  assert.equal(result.body.entry.id, '1011174000000000030');
});

// T15b, section 10: a member saves or activates an entry - push at once if it is published. Right after a fresh
// activation Published is essentially always false (see the comment above /activate in professionalRegister.js), so
// these tests use the "existing entry" early-return path, which is also reached whenever activate is called again -
// to exercise the hook with an entry CRM has already published.
const WP_BASE = 'https://paula356.sg-host.com';
const WEBSITE_ENV = {
  PORTAL_WEBSITE_SYNC_ENABLED: 'true',
  WEBSITE_SYNC_SECRET: 'push-on-save-test-secret-0123456789-abcdef',
  PORTAL_WEBSITE_REGISTER_POST_TYPE: 'register-entry',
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
const publishedEntry = (overrides = {}) => ({
  id: '1011174000000000041',
  Contact: { id: ME },
  Published: true,
  Staff_Unpublish: false,
  Registration_Status: 'Current',
  Website_ID: '',
  Name: 'Jamie Lee',
  Membership_Number: 'BG-1001',
  Branches: ['Beauty'],
  ...overrides,
});

test('an eligible entry is pushed to WordPress on activate, and Website_ID is written back', async () => {
  const state = registerWorld({ entries: [publishedEntry()] });
  const wpCalls = withWordPress(state, { nextId: 888 });
  const result = await activate(state, WEBSITE_ENV);
  assert.equal(result.status, 200);
  assert.equal(result.body.existing, true);
  assert.equal(wpCalls.length, 1);
  assert.equal(wpCalls[0].body.title, 'Jamie Lee');
  assert.equal(state.crmPuts.length, 1);
  assert.equal(state.crmPuts[0].module, 'Register_Entries');
  assert.equal(state.crmPuts[0].record.Website_ID, '888');
  // T15c: the same combined write also marks the record Synced, with no second CRM round trip.
  assert.equal(state.crmPuts[0].record.Website_Sync_Status, 'Synced');
  assert.equal(state.crmPuts[0].record.Website_Sync_Error, null);
  assert.ok(state.crmPuts[0].record.Website_Synced_On);
});

test('an ineligible activation (not yet Published) never calls WordPress', async () => {
  const state = registerWorld();
  const wpCalls = withWordPress(state);
  const result = await activate(state, WEBSITE_ENV);
  assert.equal(result.status, 201);
  assert.equal(wpCalls.length, 0);
  assert.equal(state.crmPuts.length, 0);
});

test('WordPress being down during activate does not fail the member save, but is retried (T15c, W9)', async () => {
  const state = registerWorld({ entries: [publishedEntry()] });
  withWordPress(state, { fail: true });
  const result = await activate(state, WEBSITE_ENV);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.existing, true);
  assert.equal(result.body.entry.id, '1011174000000000041');
  // Website_ID is left untouched on this failure path, but the sync-state fields now record the first attempt:
  // Pending (not yet Failed - escalation needs MAX_ATTEMPTS), with the attempt-tagged error text.
  assert.equal(state.crmPuts.length, 1);
  assert.equal('Website_ID' in state.crmPuts[0].record, false);
  assert.equal(state.crmPuts[0].record.Website_Sync_Status, 'Pending');
  assert.match(state.crmPuts[0].record.Website_Sync_Error, /^\[attempt 1\]/);
});

test('activation answers with the new entry even when the CRM search has not indexed it yet', async () => {
  const state = registerWorld();
  state.searchLag = ['Register_Entries'];
  const created = await activate(state);
  assert.equal(created.status, 201);
  assert.equal(created.body.existing, false);
  assert.ok(created.body.entry, 'the page gets the entry, so it stops showing Activate');
  assert.equal(created.body.entry.id, state.crm.Register_Entries[0].id);
  assert.equal(state.crmPosts.length, 1);
});

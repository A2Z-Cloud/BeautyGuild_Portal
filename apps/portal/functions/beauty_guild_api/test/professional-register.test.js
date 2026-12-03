'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const ME = '1011174000000000001';
const OTHER = '1011174000000000002';
const TODAY = '2026-12-03';
const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => ({ data }) });
function world({ enabled = true, writes = false, module = 'Register_Entries', memberships, policies, entries } = {}) {
  const state = {
    calls: [],
    memberships: memberships || [
      { id: '11', Contact: { id: ME }, Current_Membership_Status: 'Current', Current_Membership_Expiry: '2027-12-03' },
    ],
    policies: policies || [
      {
        id: '21',
        Contact: { id: ME },
        Policy_Status: 'Active',
        Payment_Status: 'Paid',
        Policy_Start_Date: '2026-01-01',
        Policy_End_Date: '2026-12-31',
      },
    ],
    entries: entries || [],
  };
  state.app = createApp({
    config: loadConfig({
      PORTAL_RECORDS_ENABLED: 'true',
      PORTAL_REGISTER_ENABLED: String(enabled),
      PORTAL_REGISTER_WRITES_ENABLED: String(writes),
      PORTAL_REGISTER_MODULE: module,
    }),
    getCurrentUser: async () => ({ id: 'user', email: 'member@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'test' }),
    now: () => Date.parse(TODAY + 'T12:00:00Z'),
    fetchImpl: async (url, init = {}) => {
      const path = decodeURIComponent(String(url));
      state.calls.push({ path, method: init.method || 'GET' });
      if (path.includes('Contacts/search')) return json([{ id: ME, Email: 'member@example.test' }]);
      if (path.includes('Membership/search')) return json(state.memberships);
      if (path.includes('Insurance_Policy/search')) return json(state.policies);
      if (path.includes('Register_Entries/search'))
        return state.entries.length ? json(state.entries) : { ok: true, status: 204, json: async () => null };
      if (path.endsWith('/Register_Entries') && init.method === 'POST') {
        state.entries.push({ id: '31', ...JSON.parse(init.body).data[0] });
        state.entries[0].Contact = { id: ME };
        return { ok: true, status: 201, json: async () => ({ data: [{ status: 'success', details: { id: '31' } }] }) };
      }
      return json([]);
    },
  });
  return state;
}
async function request(state, path = '/me', method = 'GET') {
  const server = createServer(state.app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/portal/register' + path, { method });
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
test('register is off by default and makes no CRM calls', async () => {
  const state = world({ enabled: false });
  assert.equal((await request(state)).status, 503);
  assert.equal(state.calls.length, 0);
});
test('current membership and paid in-force Guild insurance allow activation', async () => {
  const state = world({ writes: true });
  const before = await request(state);
  assert.equal(before.body.eligibility.canActivate, true);
  assert.equal(before.body.entry, null);
  const created = await request(state, '/activate', 'POST');
  assert.equal(created.status, 201);
  assert.equal(created.body.entry.published, true);
  assert.equal(state.entries[0].Membership, '11');
  assert.equal((await request(state, '/activate', 'POST')).body.existing, true);
  assert.equal(state.entries.length, 1);
});
test('a quote, lapsed membership or another contact never activates', async () => {
  const quote = world({
    writes: true,
    policies: [
      {
        Contact: { id: ME },
        Policy_Status: 'Active',
        Payment_Status: 'Unpaid',
        Policy_Start_Date: '2026-01-01',
        Policy_End_Date: '2026-12-31',
      },
    ],
  });
  assert.equal((await request(quote, '/activate', 'POST')).status, 409);
  const lapsed = world({
    writes: true,
    memberships: [
      { id: '11', Contact: { id: ME }, Current_Membership_Status: 'Expired', Current_Membership_Expiry: '2026-01-01' },
    ],
  });
  assert.equal((await request(lapsed, '/activate', 'POST')).status, 409);
  const foreign = world({
    writes: true,
    memberships: [
      {
        id: '11',
        Contact: { id: OTHER },
        Current_Membership_Status: 'Current',
        Current_Membership_Expiry: '2027-12-03',
      },
    ],
  });
  assert.equal((await request(foreign, '/activate', 'POST')).status, 409);
});
test('writes need their own switch and staff unpublish is preserved', async () => {
  assert.equal((await request(world(), '/activate', 'POST')).status, 503);
  const state = world({
    writes: true,
    entries: [{ id: '31', Contact: { id: ME }, Published: true, Staff_Unpublish: true }],
  });
  const result = await request(state, '/activate', 'POST');
  assert.equal(result.body.entry.published, false);
  assert.equal(result.body.entry.staffUnpublished, true);
  assert.equal(state.entries.length, 1);
});

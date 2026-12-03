'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const ME = '1011174000000000001';
const OTHER = '1011174000000000002';
const json = data => ({ ok: true, status: 200, json: async () => ({ data }) });
async function run({ enabled = true, rows = {} } = {}) {
  const calls = [];
  const app = createApp({
    config: loadConfig({ PORTAL_RECORDS_ENABLED: 'true', PORTAL_RENEWAL_ACCOUNT_ENABLED: String(enabled) }),
    getCurrentUser: async () => ({ id: 'user', email: 'member@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'test' }),
    fetchImpl: async url => {
      const path = decodeURIComponent(String(url));
      calls.push(path);
      if (path.includes('Contacts/search')) return json([{ id: ME, Email: 'member@example.test' }]);
      if (path.includes('Deals/search')) return json(rows.deals || []);
      if (path.includes('Insurance_Policy/search')) return json(rows.policies || []);
      const one = path.match(/\/(Deals|Insurance_Policy)\/(\w+)/);
      if (one) return json([...(rows.deals || []), ...(rows.policies || [])].filter(r => r.id === one[2]));
      return json([]);
    },
  });
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/portal/renewal-account');
    return { status: response.status, body: await response.json(), calls };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
test('renewal account stays off until CRM integration is verified', async () => {
  const result = await run({ enabled: false });
  assert.equal(result.status, 503);
  assert.equal(result.calls.length, 0);
});
const deal = (id, extra = {}) => ({
  id,
  Contact_Name: { id: ME },
  Stage: 'Active',
  Membership_Type: 'Full',
  Start_Date: '2020-01-01',
  Expiry_Date: '2999-12-03',
  ...extra,
});
test('returns the current membership and in-force policy, leaving balance and history unknown', async () => {
  const result = await run({
    rows: {
      deals: [
        deal('11', { Membership_Subscription_Type: 'Monthly', Next_Payment_Date: '2027-01-03', Auto_Renew: 'No' }),
        deal('12', { Contact_Name: { id: OTHER } }),
      ],
      policies: [
        {
          id: '21',
          Contact: { id: ME },
          Application_Status: 'Active',
          Payment_Frequency: 'Annual',
          Policy_End_Date: '2999-12-03',
        },
      ],
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(
    result.body.items.map(i => i.kind + ':' + i.id),
    ['membership:11', 'insurance:21'],
  );
  const [membership, insurance] = result.body.items;
  assert.equal(membership.paymentFrequency, 'Monthly');
  assert.equal(membership.nextPaymentDate, '2027-01-03');
  assert.equal(membership.termEnd, '2999-12-03');
  assert.equal(membership.outstandingBalancePence, null);
  assert.equal(membership.instalments, null);
  assert.equal(membership.paymentHistory, null);
  assert.equal(insurance.nextPaymentDate, null);
  assert.equal(insurance.termEnd, '2999-12-03');
});
test('does not read or return the auto-renewal preference (that is /portal/auto-renew, K11)', async () => {
  const result = await run({ rows: { deals: [deal('11', { Auto_Renew: 'No', Renewal_Status: 'Due' })] } });
  assert.equal(result.body.items.length, 1);
  assert.equal('autoRenew' in result.body.items[0], false);
  assert.equal('renewalStatus' in result.body.items[0], false);
  assert.equal(
    result.calls.some(c => /Auto_Renew|Renewal_Status/.test(c)),
    false,
  );
});
test('hides draft, quoted, lapsed and future memberships and policies that are not in force', async () => {
  const result = await run({
    rows: {
      deals: [
        deal('31', { Stage: 'Draft' }),
        deal('32', { Stage: 'Quote' }),
        deal('33', { Expiry_Date: '2000-01-01' }),
        deal('34', { Start_Date: '2999-01-01' }),
      ],
      policies: ['Draft', 'Ready for Payment', 'Referred', 'Expired'].map((status, n) => ({
        id: '4' + n,
        Contact: { id: ME },
        Application_Status: status,
      })),
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.items, []);
});

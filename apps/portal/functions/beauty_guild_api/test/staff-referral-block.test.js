'use strict';
// P3: the staff payment link refuses a policy that has a Referral Reason and no Referral Cleared On (REFERRAL_NOT_CLEARED).
// Off unless PORTAL_STAFF_REFERRAL_BLOCK_ENABLED is true. There is no clearing route: a manager edits the CRM record.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, withApp, IDS } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');

const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const POLICY = '1011174000000000777';
const OTHER = '1011174000000000778';
const LINKS = { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' };
const ON = { ...LINKS, PORTAL_STAFF_REFERRAL_BLOCK_ENABLED: 'true' };
const PAY = {
  service: 'membership',
  level: 'associate',
  branch: 'hair',
  billing: 'annual',
  contactId: IDS.me,
  accepted: 'yes',
};

// A new customer with no membership, the CRM user behind a signed request, and the policies the tests name.
function customer(policies) {
  const w = world({ deals: [] });
  const base = w.fetchImpl;
  w.policyReads = [];
  w.fetchImpl = async (url, init = {}) => {
    url = decodeURIComponent(String(url));
    if (url.includes('/crm/v3/users/'))
      return json({
        users: [
          {
            id: STAFF,
            full_name: 'Sam Staff',
            email: 'sam@beautyguild.com',
            status: 'active',
            profile: { name: 'Standard' },
            role: { name: 'Processing' },
          },
        ],
      });
    if (url.match(/Contacts\/\d+\?fields=/))
      return json({ data: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] });
    const m = url.match(/Insurance_Policy\/(\d+)\?fields=/);
    if (m) {
      w.policyReads.push(url);
      const row = policies[m[1]];
      return row ? json({ data: [{ id: m[1], ...row }] }) : { status: 204, ok: true, json: async () => ({}) };
    }
    return base(url, init);
  };
  return w;
}
const link = async (w, env, body = PAY) => {
  let out;
  await withStaff(
    w,
    async ({ call }) => {
      out = await call('/staff/payment-link', body);
    },
    env,
  );
  return out;
};

test('an uncleared referral refuses the link with REFERRAL_NOT_CLEARED and the reasons, and makes no session', async () => {
  const w = customer({
    [POLICY]: {
      Contact: { id: IDS.me },
      Referral_Reason: ['Construction', 'Wage roll over 125,000'],
      Referral_Cleared_On: null,
    },
  });
  const r = await link(w, ON, { ...PAY, policyId: POLICY });
  assert.equal(r.status, 422, JSON.stringify(r.body));
  assert.equal(r.body.code, 'REFERRAL_NOT_CLEARED');
  assert.deepEqual(r.body.details.reasons, ['Construction', 'Wage roll over 125,000']);
  assert.equal(w.stripePosts.length, 0);
  assert.equal(w.crmPosts.length, 0, 'nothing is written');
});

test('a referral reason given as picklist objects, or as one value, is also refused', async () => {
  for (const reason of [[{ value: 'Construction' }], 'Other']) {
    const w = customer({ [POLICY]: { Contact: { id: IDS.me }, Referral_Reason: reason } });
    const r = await link(w, ON, { ...PAY, policyId: POLICY });
    assert.equal(r.body.code, 'REFERRAL_NOT_CLEARED', JSON.stringify(r.body));
  }
});

test('a cleared referral, or a policy with no referral reason, lets the link through', async () => {
  const w = customer({
    [POLICY]: {
      Contact: { id: IDS.me },
      Referral_Reason: ['Construction'],
      Referral_Cleared_On: '2026-12-08T10:00:00+00:00',
    },
    [OTHER]: { Contact: { id: IDS.me }, Referral_Reason: [] },
  });
  for (const policyId of [POLICY, OTHER]) {
    const r = await link(w, ON, { ...PAY, policyId });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
  }
});

test('no policy named: the link is made as before (the gate has nothing to check)', async () => {
  const w = customer({});
  const r = await link(w, ON);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(w.policyReads.length, 0);
});

test("another customer's policy, a missing policy and a bad id are refused without saying which", async () => {
  const w = customer({
    [POLICY]: { Contact: { id: '1011174000000000999' }, Referral_Reason: ['Construction'] },
  });
  const theirs = await link(w, ON, { ...PAY, policyId: POLICY });
  const missing = await link(w, ON, { ...PAY, policyId: OTHER });
  assert.equal(theirs.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(theirs.body, missing.body);
  assert.equal((await link(w, ON, { ...PAY, policyId: 'abc' })).status, 422);
  assert.equal(w.stripePosts.length, 0);
});

test('off by default: an uncleared referral is not looked at and the link is made as before', async () => {
  const w = customer({ [POLICY]: { Contact: { id: IDS.me }, Referral_Reason: ['Construction'] } });
  const r = await link(w, LINKS, { ...PAY, policyId: POLICY });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(w.policyReads.length, 0, 'the policy is not read');
});

test('the field names are settings', async () => {
  const w = customer({ [POLICY]: { Contact: { id: IDS.me }, Flag_X: ['Other'], Cleared_X: null } });
  const r = await link(
    w,
    { ...ON, PORTAL_STAFF_REFERRAL_REASON_FIELD: 'Flag_X', PORTAL_STAFF_REFERRAL_CLEARED_ON_FIELD: 'Cleared_X' },
    { ...PAY, policyId: POLICY },
  );
  assert.equal(r.body.code, 'REFERRAL_NOT_CLEARED');
  assert.match(w.policyReads[0], /fields=Contact,Flag_X,Cleared_X/);
});

test('customer routes are unchanged: a customer checkout ignores a policyId and the switch', async () => {
  const w = world({ deals: [] });
  const policyReads = [];
  const base = w.fetchImpl;
  w.fetchImpl = async (url, init) => {
    if (/Insurance_Policy\/\d+\?/.test(String(url))) policyReads.push(String(url));
    return base(url, init);
  };
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...PAY, contactId: undefined, policyId: POLICY, firstName: 'Nia', lastName: 'New' });
      assert.notEqual(r.body.code, 'REFERRAL_NOT_CLEARED', JSON.stringify(r.body));
    },
    ON,
  );
  assert.equal(policyReads.length, 0);
});

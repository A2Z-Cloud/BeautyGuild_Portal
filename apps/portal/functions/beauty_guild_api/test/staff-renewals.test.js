'use strict';
// G2: staff renewal account read and auto-renew toggle (src/staffRenewals.js), through the real app and a signed request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS } = require('./helpers/staff-world');

const DEAL = '1011174000000000003';
const POLICY = '1011174000000000009';
const ON = { PORTAL_STAFF_RENEWALS_ENABLED: 'true', PORTAL_AUTO_RENEW_ENABLED: 'true' };
const deal = (extra = {}) => ({
  id: DEAL,
  Contact_Name: { id: IDS.me },
  Stage: 'Active',
  Membership_Type: 'Full',
  Start_Date: '2020-01-01',
  Expiry_Date: '2999-12-03',
  Next_Payment_Date: '2999-01-15',
  Membership_Subscription_Type: 'Monthly',
  Auto_Renew: true,
  Renewal_Status: 'Retrying',
  Auto_Renew_Hold_Reason: 'Payment issue',
  Auto_Renew_Hold_Set_By: { name: 'Pat Processor', id: '1' },
  ...extra,
});
const policy = (extra = {}) => ({
  id: POLICY,
  Contact: { id: IDS.me },
  Application_Status: 'In Force',
  Payment_Frequency: 'Annual',
  Policy_End_Date: '2999-06-01',
  Auto_Renew: true,
  ...extra,
});
const crm = (d = deal(), p = policy()) => ({
  Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }],
  Deals: d ? [d] : [],
  Insurance_Policy: p ? [p] : [],
  Renewal_Preference_Log: [],
});
const puts = (w, module) => w.crmPuts.filter(p => p.module === module);
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');

test('the staff read returns the customer route items plus hold, retry state and who set the hold', async () => {
  const w = staffWorld({ crm: crm() });
  let staff;
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/renewals?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      staff = r.body;
    },
    ON,
  );
  const customer = await asCustomer(staffWorld({ crm: crm() }), {
    path: '/portal/renewal-account',
    env: { PORTAL_RENEWAL_ACCOUNT_ENABLED: 'true' },
  });
  assert.equal(customer.status, 200);
  const strip = ({ staff: _s, ...item }) => item;
  assert.deepEqual(staff.items.map(strip), customer.body.items, 'the same items as the customer route');
  const m = staff.items.find(i => i.kind === 'membership').staff;
  assert.equal(m.holdReason, 'Payment issue');
  assert.equal(m.holdSetBy, 'Pat Processor');
  assert.equal(m.renewalStatus, 'Retrying');
  assert.equal(m.autoRenew, true);
  assert.equal(staff.items.find(i => i.kind === 'membership').nextPaymentDate, '2999-01-15');
});

test('a staff toggle writes the same fields as the customer toggle, with source CRM, the staff user and a note', async () => {
  const w = staffWorld({ crm: crm() });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/renewals/auto-renew', {
        contactId: IDS.me,
        service: 'membership',
        autoRenew: false,
        reason: 'Customer asked on the phone',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.autoRenew, false);
      assert.equal(r.body.changed, true);
      assert.equal(r.body.auditNote, true);
    },
    ON,
  );
  const staffPut = puts(w, 'Deals')[0].record;
  assert.equal(staffPut.Auto_Renew, false, 'a checkbox value, never Yes or No');
  assert.equal(staffPut.Auto_Renew_Changed_Source, 'CRM');
  assert.ok(staffPut.Auto_Renew_Changed_On);
  const logRow = w.crm.Renewal_Preference_Log[0];
  assert.deepEqual(
    [logRow.Record_Id, logRow.Service, logRow.From_Value, logRow.To_Value, logRow.Source],
    [DEAL, 'membership', true, false, 'CRM'],
  );
  assert.equal(logRow.Changed_By, 'Sam Staff (CRM user 1011174000000000042)');
  const [note] = notes(w);
  assert.deepEqual(note.record.Parent_Id, { module: { api_name: 'Deals' }, id: DEAL });
  assert.equal(note.record.$se_module, 'Deals', 'this CRM refuses a Note without $se_module');
  assert.match(note.record.Note_Content, /membership auto-renew: on -> off/);
  assert.match(note.record.Note_Content, /Reason: Customer asked on the phone/);
  // Equivalence: the customer route writes the same fields to the same record (only the source differs).
  const cw = staffWorld({ crm: crm() });
  const c = await asCustomer(cw, {
    method: 'PUT',
    path: '/portal/auto-renew/',
    body: { service: 'membership', autoRenew: false },
    env: ON,
  });
  assert.equal(c.status, 200);
  const custPut = puts(cw, 'Deals')[0].record;
  assert.deepEqual(Object.keys(custPut).sort(), Object.keys(staffPut).sort());
  assert.equal(custPut.Auto_Renew_Changed_Source, 'Portal');
  assert.equal(cw.crm.Renewal_Preference_Log[0].Changed_By, undefined, 'the customer log row has no staff user');
});

test('an insurance toggle goes to the policy, and the history shows the change', async () => {
  const w = staffWorld({ crm: crm() });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/renewals/auto-renew', {
        contactId: IDS.me,
        service: 'insurance',
        autoRenew: false,
        reason: 'Moving provider',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const read = await call('/staff/renewals?contactId=' + IDS.me);
      assert.equal(read.body.autoRenewHistory[0].service, 'insurance');
      assert.equal(read.body.autoRenewHistory[0].changedBy, 'Sam Staff (CRM user 1011174000000000042)');
      assert.equal(read.body.items.find(i => i.kind === 'insurance').staff.autoRenew, false);
    },
    ON,
  );
  assert.equal(puts(w, 'Insurance_Policy').length, 1);
  assert.equal(puts(w, 'Deals').length, 0);
});

test('a reason, a service, a boolean and an active record are all required', async () => {
  const w = staffWorld({ crm: crm(null, null) });
  await withStaff(
    w,
    async ({ call }) => {
      const body = { contactId: IDS.me, service: 'membership', autoRenew: false, reason: 'x' };
      assert.equal((await call('/staff/renewals/auto-renew', { ...body, reason: '' })).body.code, 'REASON_REQUIRED');
      assert.equal(
        (await call('/staff/renewals/auto-renew', { ...body, service: 'both' })).body.code,
        'INVALID_AUTO_RENEW',
      );
      assert.equal(
        (await call('/staff/renewals/auto-renew', { ...body, autoRenew: 'no' })).body.code,
        'INVALID_AUTO_RENEW',
      );
      assert.equal((await call('/staff/renewals/auto-renew', body)).status, 404, 'no active membership');
    },
    ON,
  );
  assert.equal(w.crmPuts.length, 0);
});

test('role check: a user off the allow-list is refused and nothing is written', async () => {
  const w = staffWorld(
    { crm: crm() },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/renewals?contactId=' + IDS.me)).status, 401);
      const r = await call('/staff/renewals/auto-renew', {
        contactId: IDS.me,
        service: 'membership',
        autoRenew: false,
        reason: 'x',
      });
      assert.equal(r.status, 401);
    },
    ON,
  );
  assert.equal(w.crmPuts.length, 0);
});

test('off by default: 503 until PORTAL_STAFF_RENEWALS_ENABLED is true; the toggle also needs the auto-renew switch', async () => {
  const w = staffWorld({ crm: crm() });
  await withStaff(w, async ({ call }) => {
    assert.equal((await call('/staff/renewals?contactId=' + IDS.me)).status, 503);
  });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/renewals/auto-renew', {
        contactId: IDS.me,
        service: 'membership',
        autoRenew: false,
        reason: 'x',
      });
      assert.equal(r.status, 503);
      assert.equal(r.body.code, 'AUTO_RENEW_DISABLED');
    },
    { PORTAL_STAFF_RENEWALS_ENABLED: 'true' },
  );
  assert.equal(w.crmPuts.length, 0);
});

test('a failed audit note is reported, the change stays saved', async () => {
  const { json } = require('./helpers/staff-world');
  const w = staffWorld(
    { crm: crm() },
    {
      wrap: async (url, init) =>
        init.method === 'POST' && url.includes('/Notes') ? json({ data: [{ status: 'error' }] }, 400) : undefined,
    },
  );
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/renewals/auto-renew', {
        contactId: IDS.me,
        service: 'membership',
        autoRenew: false,
        reason: 'x',
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.auditNote, false);
    },
    ON,
  );
  assert.equal(puts(w, 'Deals').length, 1);
});

test('the customer routes are not changed by the staff switch', async () => {
  const w = staffWorld({ crm: crm() });
  const r = await asCustomer(w, { path: '/portal/auto-renew/', env: ON });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    membership: { autoRenew: true, changedOn: '' },
    insurance: { autoRenew: true, changedOn: '' },
  });
  assert.equal((await asCustomer(w, { path: '/portal/renewals', env: ON })).status, 404);
});

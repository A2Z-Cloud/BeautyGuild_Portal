'use strict';
// G7: staff payment links for a customer's other purchases, and the read-only vouchers and accreditation status (src/staffPayments.js, checkout.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS } = require('./helpers/staff-world');

const ENV = { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true', PORTAL_STAFF_PAYMENTS_ENABLED: 'true' };
const iso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const CONTACT = { id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' };
const DEAL = {
  id: IDS.deal,
  Contact_Name: { id: IDS.me },
  Stage: 'Active',
  Membership_Type: 'Full Member (Non-Salon)',
  Membership_Branch: 'Guild of Beauty Therapists',
  Start_Date: iso(-100),
  Expiry_Date: iso(264),
};
const build = (options = {}) => staffWorld({ ...options, crm: { Contacts: [CONTACT], ...(options.crm || {}) } });
const metadata = (w, k) => w.stripePosts[0].params.get('metadata[' + k + ']');
const LINK = '/staff/payment-link';

test('an accreditation payment link is the customer checkout for the customer, with the same metadata', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call(LINK, { contactId: IDS.me, service: 'accreditation', recordId: IDS.acc });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
    },
    ENV,
  );
  const p = w.stripePosts[0].params;
  assert.equal(p.get('customer_email'), 'alice@example.test');
  assert.equal(p.get('client_reference_id'), IDS.me);
  assert.equal(metadata(w, 'type'), 'accreditation');
  assert.equal(metadata(w, 'accreditation_id'), IDS.acc);
  assert.equal(metadata(w, 'contact_id'), IDS.me);
  assert.equal(p.toString().includes('Sam'), false, 'the staff member is not in the Stripe request');
  // The same request through the customer's own checkout gives the same session.
  const cw = build();
  const c = await asCustomer(cw, {
    method: 'POST',
    path: '/portal/checkout',
    body: { service: 'accreditation', recordId: IDS.acc },
    env: ENV,
  });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const strip = params =>
    [...params.entries()].filter(([k]) => !/quote_reference|expires_at|success_url|cancel_url/.test(k));
  assert.deepEqual(strip(cw.stripePosts[0].params), strip(p));
});

test('an additional venue payment link needs the venue to be an additional centre of the customer', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal(
        (
          await call(LINK, {
            contactId: IDS.me,
            service: 'additional_venue',
            recordId: IDS.acc,
            centreId: '1011174000000000077',
          })
        ).status,
        404,
      );
      assert.equal(w.stripePosts.length, 0);
      const r = await call(LINK, {
        contactId: IDS.me,
        service: 'additional_venue',
        recordId: IDS.acc,
        centreId: IDS.centre,
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    },
    ENV,
  );
  assert.equal(metadata(w, 'type'), 'additional_venue');
  assert.equal(metadata(w, 'centre_id'), IDS.centre);
});

test('an add-on payment link prices the add-ons and refuses what the customer is refused', async () => {
  const w = build({ deals: [DEAL] });
  await withStaff(
    w,
    async ({ call }) => {
      const base = { contactId: IDS.me, service: 'membership_addon', recordId: IDS.deal };
      assert.equal((await call(LINK, { ...base, addons: { badge: 11 } })).status, 422);
      assert.equal((await call(LINK, { ...base, addons: { unicorn: 1 } })).status, 422);
      assert.equal((await call(LINK, { ...base, recordId: '1011174000000000088', addons: { badge: 1 } })).status, 404);
      assert.equal(w.stripePosts.length, 0);
      const r = await call(LINK, { ...base, addons: { badge: 2, sticker: 1 } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    },
    ENV,
  );
  assert.equal(metadata(w, 'type'), 'membership_addon');
});

test('an extra branch payment link is pro-rated, and needs the membership changes switch', async () => {
  const w = build({ deals: [DEAL] });
  const body = { contactId: IDS.me, service: 'membership_change', recordId: IDS.deal, branches: 'nails' };
  await withStaff(w, async ({ call }) => assert.equal((await call(LINK, body)).status, 503), ENV);
  assert.equal(w.stripePosts.length, 0);
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call(LINK, body);
      assert.equal(r.status, 201, JSON.stringify(r.body));
    },
    { ...ENV, PORTAL_MEMBERSHIP_CHANGES_ENABLED: 'true' },
  );
  assert.equal(metadata(w, 'type'), 'membership_change');
  assert.equal(metadata(w, 'secondary_branches'), 'nails');
  assert.equal(metadata(w, 'prorata_days'), '265');
  assert.equal(metadata(w, 'membership_deal_id'), IDS.deal);
});

test('these links need their own switch, as well as the payment links switch; membership and insurance links are unchanged', async () => {
  const w = build({ deals: [] });
  await withStaff(
    w,
    async ({ call }) => {
      for (const body of [
        { service: 'accreditation', recordId: IDS.acc },
        { service: 'additional_venue', recordId: IDS.acc, centreId: IDS.centre },
        { service: 'membership_addon', recordId: IDS.deal, addons: { badge: 1 } },
        { service: 'membership_change', recordId: IDS.deal, branches: 'nails' },
      ]) {
        const r = await call(LINK, { contactId: IDS.me, ...body });
        assert.equal(r.status, 503, body.service);
        assert.equal(r.body.code, 'NOT_AVAILABLE');
      }
      // A membership link does not need the new switch.
      const m = await call(LINK, {
        contactId: IDS.me,
        service: 'membership',
        level: 'associate',
        branch: 'hair',
        billing: 'annual',
        accepted: 'yes',
      });
      assert.equal(m.status, 201, JSON.stringify(m.body));
    },
    { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' },
  );
  assert.equal(w.stripePosts.length, 1, 'only the membership link made a session');
});

test('role check: a user off the allow-list cannot make these links or read the customer', async () => {
  const w = staffWorld(
    { crm: { Contacts: [CONTACT] } },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call(LINK, { contactId: IDS.me, service: 'accreditation', recordId: IDS.acc })).status, 401);
      assert.equal((await call('/staff/vouchers?contactId=' + IDS.me)).status, 401);
      assert.equal((await call('/staff/accreditation?contactId=' + IDS.me)).status, 401);
    },
    ENV,
  );
  assert.equal(w.stripePosts.length, 0);
});

const VOUCHER = (extra = {}) => ({
  id: '5001',
  Voucher_Code: 'GTI-ABC',
  Voucher_Type: 'Personal £25 GTI',
  Assigned_Contact: { id: IDS.me },
  Discount_Value: 25,
  Valid_From: '2026-01-01T00:00:00+00:00',
  Valid_To: '2999-01-01T00:00:00+00:00',
  Active: true,
  Maximum_Total_Uses: 1,
  Current_Usage_Count: 0,
  ...extra,
});

test('the staff vouchers read equals the customer route, read only, and says whether the customer sees them', async () => {
  const crm = {
    Discount_Voucher: [
      VOUCHER(),
      VOUCHER({ id: '5002', Voucher_Code: 'OLD', Current_Usage_Count: 1 }),
      VOUCHER({ id: '5003', Assigned_Contact: { id: '999' } }),
    ],
  };
  const w = build({ crm });
  let staff;
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/vouchers?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      staff = r.body;
    },
    ENV,
  );
  const c = await asCustomer(build({ crm }), { path: '/portal/vouchers', env: { PORTAL_VOUCHERS_ENABLED: 'true' } });
  assert.equal(c.status, 200);
  assert.deepEqual(staff.vouchers, c.body.vouchers);
  assert.equal(staff.vouchers.length, 2, "another customer's voucher is not shown");
  assert.equal(staff.vouchers.find(v => v.status === 'Used').code, null);
  assert.equal(staff.customerSees, false);
  assert.equal(w.crmPuts.length + w.crmPosts.length, 0, 'read only');
});

test('the staff accreditation status equals the customer records list', async () => {
  const rows = [
    {
      id: '7001',
      Name: 'ACC-1',
      Applicant_Contact: { id: IDS.me },
      Application_Stage: 'Awaiting Payment',
      Payment_Status: 'Unpaid',
      Accreditation_Level: 'Standard',
      Created_Time: '2026-11-01T10:00:00+00:00',
    },
    {
      id: '7002',
      Name: 'ACC-2',
      Applicant_Contact: { id: IDS.me },
      Application_Stage: 'Draft',
      Payment_Status: 'Unpaid',
    },
    { id: '7003', Name: 'ACC-3', Applicant_Contact: { id: '999' }, Application_Stage: 'Awaiting Payment' },
  ];
  const w = build({ crm: { Training_Centre_Accred: rows } });
  let staff;
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/accreditation?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      staff = r.body;
    },
    ENV,
  );
  const c = await asCustomer(build({ crm: { Training_Centre_Accred: rows } }), {
    path: '/portal/records?kind=accreditation',
  });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.deepEqual(staff.records, c.body.records);
  assert.deepEqual(
    staff.records.map(r => r.id),
    ['7001'],
    'the draft and the other customer record are not shown',
  );
  assert.equal(staff.records[0].payableOnline, true);
});

test('the reads are off by default, and the customer routes are unchanged', async () => {
  const w = build({ crm: { Discount_Voucher: [VOUCHER()] } });
  await withStaff(w, async ({ call }) => {
    assert.equal((await call('/staff/vouchers?contactId=' + IDS.me)).status, 503);
    assert.equal((await call('/staff/accreditation?contactId=' + IDS.me)).status, 503);
  });
  const c = await asCustomer(w, { path: '/portal/vouchers', env: { PORTAL_VOUCHERS_ENABLED: 'true' } });
  assert.equal(c.body.vouchers[0].code, 'GTI-ABC');
  assert.equal(
    (await asCustomer(w, { path: '/portal/vouchers/staff', env: { PORTAL_VOUCHERS_ENABLED: 'true' } })).status,
    404,
  );
});

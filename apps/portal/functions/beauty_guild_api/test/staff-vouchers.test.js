'use strict';
// P5: a waiver on a staff payment link writes its Waive_Logs row (src/checkout.js, PORTAL_STAFF_VOUCHERS_ENABLED). A voucher is still refused on a link.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, withStaff, IDS } = require('./helpers/staff-world');

const CONTACT = { id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' };
const PAY = {
  service: 'membership',
  level: 'associate',
  branch: 'hair',
  billing: 'annual',
  contactId: IDS.me,
  accepted: 'yes',
};
const WAIVE = { waivers: [{ sku: 'MEM-JOIN', reason: 'Goodwill Gesture' }], applicationId: 'APP-1' };
const ON = {
  PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true',
  PORTAL_DISCOUNTS_ENABLED: 'true',
  PORTAL_STAFF_VOUCHERS_ENABLED: 'true',
};
const build = (extra = {}, wrap) =>
  staffWorld({ deals: [], crm: { Contacts: [CONTACT], Waive_Logs: [], ...extra } }, { wrap });

test('a waiver on a link records a Pending Waive_Logs row with the session and the staff member', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', { ...PAY, ...WAIVE });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
    },
    ON,
  );
  const rows = w.crmPosts.filter(p => p.module === 'Waive_Logs');
  assert.equal(rows.length, 1);
  const f = rows[0].record;
  assert.equal(f.Item, 'MEM-JOIN');
  assert.equal(f.Status, 'Pending');
  assert.equal(f.Contact, IDS.me);
  assert.equal(f.Application, 'APP-1');
  assert.equal(f.Reason, 'Goodwill Gesture');
  assert.equal(f.Staff_Member, 'staff:sam@beautyguild.com');
  assert.ok(f.Stripe_Checkout_Session);
  const meta = JSON.parse(w.stripePosts[0].params.get('metadata[discounts]'));
  assert.equal(meta[0].source, 'staff_waiver');
  assert.equal(
    w.stripePosts[0].params.toString().includes('Sam'),
    false,
    'the staff member is not in the Stripe request',
  );
});

test('a waiver is refused on a link while the switch is off, and nothing is made', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', { ...PAY, ...WAIVE });
      assert.equal(r.status, 422);
      assert.equal(r.body.code, 'DISCOUNTS_NOT_ON_LINKS');
    },
    { ...ON, PORTAL_STAFF_VOUCHERS_ENABLED: 'false' },
  );
  assert.equal(w.stripePosts.length, 0);
  assert.equal(w.crmPosts.filter(p => p.module === 'Waive_Logs').length, 0);
});

test('a voucher is still refused on a link, even with the switch on', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', { ...PAY, voucherCode: 'WELCOME', applicationId: 'APP-1' });
      assert.equal(r.status, 422);
      assert.equal(r.body.code, 'DISCOUNTS_NOT_ON_LINKS');
    },
    { ...ON, PORTAL_VOUCHER_REDEMPTION_ENABLED: 'true' },
  );
  assert.equal(w.stripePosts.length, 0);
});

test('a second joining fee waiver for the same person is refused and the earlier one is shown', async () => {
  const w = build({
    Waive_Logs: [
      {
        id: '1011174000000000555',
        Contact: { id: IDS.me },
        Item: 'MEM-JOIN',
        Application: 'APP-OLD',
        Reason: 'Complaint',
        Staff_Member: 'staff:kim@beautyguild.com',
        Date: '2026-09-01',
        Status: 'Paid',
      },
    ],
  });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', { ...PAY, ...WAIVE });
      assert.equal(r.status, 422, JSON.stringify(r.body));
      assert.equal(r.body.code, 'WAIVER_ALREADY_USED');
      assert.match(r.body.error, /kim@beautyguild\.com/);
    },
    ON,
  );
  assert.equal(w.stripePosts.length, 0);
});

test('if the waiver row cannot be written the session is expired and the link is refused', async () => {
  const expired = [];
  const w = build({}, async (url, init) => {
    if (String(url).includes('/crm/v3/Waive_Logs') && init.method === 'POST')
      return { status: 400, ok: false, json: async () => ({ data: [{ status: 'error', code: 'INVALID_DATA' }] }) };
    if (String(url).includes('/expire')) {
      expired.push(String(url));
      return { status: 200, ok: true, json: async () => ({}) };
    }
    return undefined;
  });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', { ...PAY, ...WAIVE });
      assert.equal(r.status, 502, JSON.stringify(r.body));
      assert.equal(r.body.code, 'CRM_UNAVAILABLE');
    },
    ON,
  );
  assert.equal(w.stripePosts.length, 1, 'the session existed');
  assert.equal(expired.length, 1, 'and was expired');
});

test('a link without a waiver writes no Waive_Logs row', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/payment-link', PAY)).status, 201);
    },
    ON,
  );
  assert.equal(w.crmPosts.filter(p => p.module === 'Waive_Logs').length, 0);
});

'use strict';
// G5: the staff payment link from a stored policy whose referral a manager has cleared (src/storedPolicy.js, decision D9).
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, withStaff, IDS } = require('./helpers/staff-world');

const POLICY = '1011174000000000900';
const TODAY = new Date().toISOString().slice(0, 10);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ENV = { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true', PORTAL_STAFF_STORED_POLICY_PAYMENT_ENABLED: 'true' };
const ANSWERS = {
  insRoute: 'non_salon',
  insMobile: true,
  insEquipmentTier: 5000,
  insStandardConstruction: 'yes',
  insDeclarations: ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'],
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
const BODY = (extra = {}) => ({
  contactId: IDS.me,
  service: 'insurance',
  country: 'United Kingdom',
  insurance: ANSWERS,
  policyId: POLICY,
  reason: 'Cleared by the Insurance manager',
  ...extra,
});
const FULL_DEAL = {
  id: IDS.deal,
  Contact_Name: { id: IDS.me },
  Stage: 'Active',
  Membership_Type: 'Full Member (Non-Salon)',
};
// The stored policy: referred, then cleared by a manager. Cover rows as createRecords stored them for INS_OK (net 97.50, IPT 11.70).
function stored(over = {}) {
  return {
    Insurance_Policy: [
      {
        id: POLICY,
        Contact: { id: IDS.me },
        Application_Status: 'Referred',
        Referral_Reason: 'Non standard construction over 15%',
        Referral_Cleared_On: '2026-12-01',
        Quote_Expiry: day(5),
        Payment_Frequency: 'Annual',
        ...over.policy,
      },
    ],
    Insurance_Extension: over.rows || [
      {
        id: 'e1',
        Policy: { id: POLICY },
        Cover_Code: 'MEDMAL',
        Cover_Type: 'MedMal',
        Premium_Net: 32.5,
        IPT_Amount: 3.9,
        Gross_Amount: 36.4,
      },
      {
        id: 'e2',
        Policy: { id: POLICY },
        Cover_Code: 'BUSINESS_EQUIPMENT',
        Cover_Type: 'Equipment',
        Sum_Insured: 5000,
        Premium_Net: 65,
        IPT_Amount: 7.8,
        Gross_Amount: 72.8,
      },
    ],
    Insured_Premises: [{ id: 'm1', Policy: { id: POLICY } }],
    Insured_People: [{ id: 'p1', Policy: { id: POLICY } }],
    Declarations: [{ id: 'd1', Insurance_Policy: { id: POLICY } }],
  };
}
const build = (over = {}, options = {}) =>
  staffWorld({
    deals: [FULL_DEAL],
    crm: {
      Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }],
      ...stored(over),
    },
    ...options,
  });
const lineNames = p =>
  [...p.keys()].filter(k => /\]\[price_data\]\[product_data\]\[name\]$/.test(k)).map(k => p.get(k));
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');

test('a cleared referral is paid from the stored cover rows, with the existing records and the metadata contract', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY());
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
      assert.equal(r.body.storedPolicy.storedPence, 10920);
      assert.equal(r.body.storedPolicy.freshPence, 10920);
      assert.equal(r.body.auditNote, true);
    },
    ENV,
  );
  const p = w.stripePosts[0].params;
  assert.deepEqual(lineNames(p), [
    'Insurance - Medical Malpractice',
    'Insurance - Business Equipment',
    'Insurance Premium Tax (12%)',
  ]);
  assert.deepEqual(
    [0, 1, 2].map(i => p.get('line_items[' + i + '][price_data][unit_amount]')),
    ['3250', '6500', '1170'],
  );
  assert.equal(p.get('mode'), 'subscription');
  assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'year');
  assert.equal(p.get('customer_email'), 'alice@example.test');
  assert.equal(p.get('client_reference_id'), IDS.me);
  // The metadata contract: the same keys as a customer's insurance purchase, pointing at the records that already exist.
  assert.equal(p.get('metadata[type]'), 'insurance');
  assert.equal(p.get('metadata[insurance_policy_id]'), POLICY);
  assert.equal(p.get('metadata[insurance_extension_ids]'), 'e1,e2');
  assert.equal(p.get('metadata[insured_premises_id]'), 'm1');
  assert.equal(p.get('metadata[insured_people_ids]'), 'p1');
  assert.equal(p.get('metadata[insurance_declarations_id]'), 'd1');
  assert.equal(p.get('metadata[insurance_amount]'), '109.20');
  assert.equal(p.get('metadata[territory]'), 'uk');
  assert.equal(p.get('metadata[source]'), 'portal_v2');
  assert.ok([...p.keys()].filter(k => k.startsWith('metadata[')).length <= 50);
  // The staff member is not in the Stripe request.
  assert.equal(p.toString().includes('Sam'), false);
  // No policy, cover or declaration records are created again: only the audit note is new.
  assert.deepEqual(
    w.crmPosts.map(c => c.module),
    ['Notes'],
  );
  assert.equal(
    w.crmPuts.some(x => x.module === 'Insurance_Policy' && x.record.Stripe_Checkout_Session_ID === 'cs_test_1'),
    true,
  );
  // The session never outlives the quote.
  const expires = Number(p.get('expires_at'));
  assert.ok(expires <= Date.parse(day(5) + 'T23:59:59Z') / 1000);
  const [note] = notes(w);
  assert.deepEqual(note.record.Parent_Id, { module: { api_name: 'Insurance_Policy' }, id: POLICY });
  assert.match(note.record.Note_Content, /Stored total: 109.20/);
  assert.match(note.record.Note_Content, /Sam Staff \(CRM user 1011174000000000042\)/);
});

test('referred then cleared: refused with the reason until a manager clears it, then allowed', async () => {
  const w = build({ policy: { Referral_Cleared_On: null } });
  await withStaff(
    w,
    async ({ call }) => {
      const before = await call('/staff/payment-link', BODY());
      assert.equal(before.status, 409);
      assert.equal(before.body.code, 'REFERRAL_NOT_CLEARED');
      assert.equal(before.body.details.reason, 'Non standard construction over 15%');
      assert.equal(w.stripePosts.length, 0);
      // The manager clears it in the CRM.
      w.crm.Insurance_Policy[0].Referral_Cleared_On = '2026-12-02';
      const after = await call('/staff/payment-link', BODY());
      assert.equal(after.status, 201, JSON.stringify(after.body));
    },
    ENV,
  );
  assert.equal(w.stripePosts.length, 1);
});

test('a policy that was never referred is not paid through this route', async () => {
  const w = build({
    policy: { Referral_Reason: '', Referral_Cleared_On: null, Application_Status: 'Ready for Payment' },
  });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY());
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'NOT_A_REFERRAL');
    },
    ENV,
  );
  assert.equal(w.stripePosts.length, 0);
});

test('price changed: refused with both totals; acceptNewPrice makes the link at the stored price and the note says so; a penny is allowed', async () => {
  // The stored cover was cleared at a different price from today's rates (MedMal 40.00 instead of 32.50).
  const rows = [
    {
      id: 'e1',
      Policy: { id: POLICY },
      Cover_Code: 'MEDMAL',
      Cover_Type: 'MedMal',
      Premium_Net: 40,
      IPT_Amount: 4.8,
      Gross_Amount: 44.8,
    },
    {
      id: 'e2',
      Policy: { id: POLICY },
      Cover_Code: 'BUSINESS_EQUIPMENT',
      Cover_Type: 'Equipment',
      Sum_Insured: 5000,
      Premium_Net: 65,
      IPT_Amount: 7.8,
      Gross_Amount: 72.8,
    },
  ];
  const w = build({ rows });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY());
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'PRICE_CHANGED');
      assert.equal(r.body.details.storedPence, 11760);
      assert.equal(r.body.details.freshPence, 10920);
      assert.match(r.body.error, /stored 117.60, quoted now 109.20/);
      assert.equal(w.stripePosts.length, 0);
      const ok = await call('/staff/payment-link', BODY({ acceptNewPrice: true }));
      assert.equal(ok.status, 201, JSON.stringify(ok.body));
      assert.equal(ok.body.storedPolicy.accepted, true);
    },
    ENV,
  );
  const p = w.stripePosts[0].params;
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '4000', 'the stored price, not the fresh one');
  assert.match(notes(w)[0].record.Note_Content, /Stored total: 117.60/);
  assert.match(notes(w)[0].record.Note_Content, /Quoted now: 109.20/);
  assert.match(notes(w)[0].record.Note_Content, /difference was accepted/);
  // One penny of rounding is not a change.
  const penny = build({ rows: [{ ...rows[0], Premium_Net: 32.5, IPT_Amount: 3.9, Gross_Amount: 36.41 }, rows[1]] });
  await withStaff(
    penny,
    async ({ call }) => {
      assert.equal((await call('/staff/payment-link', BODY())).status, 201);
    },
    ENV,
  );
});

test('an expired quote is refused, by its date and by its status', async () => {
  for (const over of [{ policy: { Quote_Expiry: day(-1) } }, { policy: { Application_Status: 'Expired' } }]) {
    const w = build(over);
    await withStaff(
      w,
      async ({ call }) => {
        const r = await call('/staff/payment-link', BODY());
        assert.equal(r.status, 409);
        assert.equal(r.body.code, 'QUOTE_EXPIRED');
      },
      ENV,
    );
    assert.equal(w.stripePosts.length, 0);
  }
  // An expiry of today is still valid, but one that runs out within the half hour cannot hold a Stripe session.
  const soon = build({ policy: { Quote_Expiry: TODAY } });
  await withStaff(
    soon,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY());
      assert.ok([201, 409].includes(r.status));
      if (r.status === 409) assert.equal(r.body.code, 'QUOTE_EXPIRING');
    },
    ENV,
  );
});

test("another customer's policy, a monthly policy, a territory mismatch and bad cover rows are refused", async () => {
  const other = build({ policy: { Contact: { id: '1011174000000000555' } } });
  await withStaff(
    other,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).status, 404),
    ENV,
  );
  const monthly = build({ policy: { Payment_Frequency: 'Monthly' } });
  await withStaff(
    monthly,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).body.code, 'MONTHLY_NOT_SUPPORTED'),
    ENV,
  );
  const territory = build({ policy: { Territory_Code: 'ci' } });
  await withStaff(
    territory,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).body.code, 'TERRITORY_MISMATCH'),
    { ...ENV, PORTAL_TERRITORY_FIELD: 'Territory_Code' },
  );
  const bad = build({
    rows: [
      { id: 'e1', Policy: { id: POLICY }, Cover_Code: 'MEDMAL', Premium_Net: 32.5, IPT_Amount: 3.9, Gross_Amount: 99 },
    ],
  });
  await withStaff(
    bad,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).body.code, 'COVER_ROWS_INCONSISTENT'),
    ENV,
  );
  const none = build({ rows: [] });
  await withStaff(
    none,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).body.code, 'NO_COVER_ROWS'),
    ENV,
  );
  for (const w of [other, monthly, territory, bad, none]) assert.equal(w.stripePosts.length, 0);
});

test('role check, own switch, and an unchanged ordinary link', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/payment-link', BODY(), { secret: 'x'.repeat(40) })).status, 401);
    },
    ENV,
  );
  // With the switch off a policyId is not paid from storage: the link is the ordinary one (answers priced, new records), or handled by the
  // referral block (P3) when that is on.
  const off = build();
  await withStaff(
    off,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY({ accepted: 'yes' }));
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.storedPolicy, undefined);
    },
    { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' },
  );
  assert.notEqual(
    off.stripePosts[0].params.get('metadata[insurance_extension_ids]'),
    'e1,e2',
    'the stored rows were not used',
  );
  assert.ok(
    off.crmPosts.some(c => c.module === 'Insurance_Policy'),
    'new records were created as for an ordinary link',
  );
  const block = build({ policy: { Referral_Cleared_On: null } });
  await withStaff(
    block,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY({ accepted: 'yes' }));
      assert.equal(r.status, 422);
      assert.equal(
        r.body.code,
        'REFERRAL_NOT_CLEARED',
        'the referral block (P3) answers when the stored-policy switch is off',
      );
    },
    { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true', PORTAL_STAFF_REFERRAL_BLOCK_ENABLED: 'true' },
  );
  const both = build();
  await withStaff(
    both,
    async ({ call }) => {
      const r = await call('/staff/payment-link', BODY());
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(
        r.body.storedPolicy.storedPence,
        10920,
        'the stored-policy path takes precedence when both switches are on',
      );
    },
    { ...ENV, PORTAL_STAFF_REFERRAL_BLOCK_ENABLED: 'true' },
  );
  const guest = build({}, {});
  const denied = staffWorld(
    { deals: [FULL_DEAL], crm: { Contacts: [{ id: IDS.me, Email: 'a@b.test' }], ...stored() } },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    denied,
    async ({ call }) => assert.equal((await call('/staff/payment-link', BODY())).status, 401),
    ENV,
  );
  assert.equal(w.stripePosts.length + denied.stripePosts.length + guest.stripePosts.length, 0);
  // Without a policyId the ordinary staff link is as before: the answers are priced and the records are created.
  const ordinary = staffWorld({
    deals: [FULL_DEAL],
    crm: { Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] },
  });
  await withStaff(
    ordinary,
    async ({ call }) => {
      const { policyId: _p, ...plain } = BODY();
      const r = await call('/staff/payment-link', { ...plain, accepted: 'yes' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.storedPolicy, undefined);
    },
    ENV,
  );
  assert.ok(
    ordinary.crmPosts.some(c => c.module === 'Insurance_Policy'),
    'an ordinary link still creates the records',
  );
});

test('a customer checkout ignores policyId and never reaches the stored-policy path', async () => {
  const { asCustomer } = require('./helpers/staff-world');
  const w = build();
  const r = await asCustomer(w, {
    method: 'POST',
    path: '/portal/checkout',
    body: {
      service: 'insurance',
      country: 'United Kingdom',
      accepted: 'yes',
      insurance: ANSWERS,
      policyId: POLICY,
      firstName: 'A',
      lastName: 'B',
    },
    env: { ...ENV, PORTAL_MEMBERSHIP_CHANGES_ENABLED: 'true' },
  });
  assert.ok([201, 409, 422].includes(r.status), String(r.status));
  assert.equal(
    w.stripePosts.length === 0 || w.stripePosts[0].params.get('metadata[insurance_extension_ids]') !== 'e1,e2',
    true,
  );
});

'use strict';
// P3b: a staff payment link that names a policy whose referral a manager has cleared is honoured exactly as recorded: REFER findings pass when the
// quote is the amount that was cleared; STOPs, missing answers, risk checks and a changed quote do not.
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDS, withApp } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');
const { staffInsuranceWorld, INS_NONSTD, quoteBody, json } = require('./helpers/staff-insurance-world');

const POLICY = '1011174000000000777';
const ON = {
  PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true',
  PORTAL_STAFF_REFERRAL_BLOCK_ENABLED: 'true',
};
const NON = { ...INS_NONSTD, insStandardConstruction: 'yes', insNonStandardOver15: '' };
// Five named people: today's REFER (more than 4).
const FIVE = {
  ...NON,
  insNamedPeopleCover: true,
  insNamedPeople: Array.from({ length: 5 }, (_, i) => ({ type: 'employee', firstName: 'P' + i, lastName: 'L' })),
};
const CLEARED_ON = '2026-12-08T10:00:00+00:00';

function world(policy) {
  const w = staffInsuranceWorld({ staffId: STAFF });
  const base = w.fetchImpl;
  w.puts = [];
  w.fetchImpl = async (url, init = {}) => {
    const u = decodeURIComponent(String(url));
    if (init.method === 'PUT') w.puts.push(JSON.parse(init.body).data[0]);
    if (u.match(/Insurance_Policy\/(\d+)\?fields=/) && (!init.method || init.method === 'GET'))
      return policy
        ? json({ data: [{ id: POLICY, Contact: { id: IDS.me }, ...policy }] })
        : { status: 204, ok: true, json: async () => ({}) };
    return base(url, init);
  };
  return w;
}
const send = async (w, route, body, env = ON) => {
  let out;
  await withStaff(w, async ({ call }) => (out = await call(route, body)), env);
  return out;
};
const link = (w, ins, extra = {}, env) =>
  send(w, '/staff/payment-link', quoteBody(ins, { accepted: 'yes', ...extra }), env);
// What is recorded when a staff link is first refused as a referral: the quoted amount and the answers hash, read from the policy that was written.
const recordedFor = async ins => {
  const w = world(null);
  await link(w, ins);
  const policy = w.crmPosts.find(p => p.module === 'Insurance_Policy').record;
  assert.match(policy.Referral_Answers_Hash, /^[0-9a-f]{64}$/);
  return { amount: policy.Quoted_Amount, hash: policy.Referral_Answers_Hash };
};
const quotedPrice = async ins => (await send(world(null), '/staff/quote', quoteBody(ins), ON)).body.quote.totalPence;
const referred = (rec, over = {}) => ({
  Application_Status: 'Referred',
  Risk_Status: 'Referred',
  Referral_Reason: ['More than 4 employees or subcontractors'],
  Referral_Cleared_On: CLEARED_ON,
  Quoted_Amount: rec.amount,
  Referral_Answers_Hash: rec.hash,
  ...over,
});

test('without a cleared policy a REFER is refused and recorded, as before', async () => {
  const w = world(null);
  const r = await link(w, FIVE);
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test('a cleared referral on a Referred policy is honoured: a link is made and the new policy is Ready for Payment', async () => {
  const rec = await recordedFor(FIVE);
  assert.ok(rec.amount > 0);
  const w = world(referred(rec));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(w.stripePosts.length, 1);
  const policies = w.crmPosts.filter(p => p.module === 'Insurance_Policy').map(p => p.record);
  assert.equal(policies.length, 1);
  assert.equal(policies[0].Application_Status, 'Ready for Payment');
  assert.ok(policies[0].Quoted_Amount >= rec.amount, 'the payable policy also carries the employee fees');
  const note = w.puts.find(p => p.Risk_Summary);
  assert.equal(note.Risk_Summary, 'Referral cleared on policy ' + POLICY);
});

test('an uncleared referral is still refused with REFERRAL_NOT_CLEARED', async () => {
  const w = world(referred(100, { Referral_Cleared_On: null }));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_NOT_CLEARED');
  assert.equal(w.stripePosts.length, 0);
});

test('a changed quote is not covered by the clearance: REFERRAL_QUOTE_CHANGED, nothing recorded or charged', async () => {
  const rec = await recordedFor(FIVE);
  const w = world(referred(rec, { Quoted_Amount: rec.amount - 10 }));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'REFERRAL_QUOTE_CHANGED');
  assert.equal(w.stripePosts.length, 0);
  assert.equal(w.crmPosts.length, 0);
});

test('hard stops are never cleared: a STOP finding still refuses and records a Stopped policy', async () => {
  const stop = { ...FIVE, insQualifiedForTreatments: 'no' };
  const rec = await recordedFor(stop);
  const w = world(referred(rec));
  const r = await link(w, stop, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(r.body.details.status, 'Stopped');
  assert.equal(w.stripePosts.length, 0);
});

test('missing answers are not covered by a clearance', async () => {
  const incomplete = { ...FIVE, insDeclarations: ['', '', '', '', '', '', ''] };
  const rec = await recordedFor(incomplete);
  const w = world(referred(rec));
  const r = await link(w, incomplete, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test('only a policy still Referred, and not Stopped, can be honoured', async () => {
  const rec = await recordedFor(FIVE);
  for (const over of [
    { Application_Status: 'Ready for Payment' },
    { Risk_Status: 'Stopped' },
    { Quoted_Amount: null },
  ]) {
    const w = world(referred(rec, over));
    const r = await link(w, FIVE, { policyId: POLICY });
    assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(over));
    assert.equal(w.stripePosts.length, 0);
  }
});

test('off by default: a policyId is ignored and the REFER stands', async () => {
  const rec = await recordedFor(FIVE);
  const w = world(referred(rec));
  const r = await link(w, FIVE, { policyId: POLICY }, { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test("another customer's cleared policy is not honoured", async () => {
  const rec = await recordedFor(FIVE);
  const w = world(referred(rec, { Contact: { id: '1011174000000000999' } }));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 404);
  assert.equal(w.stripePosts.length, 0);
});

// ---- P3c: the answers hash ----
test('unchanged answers pass, and the hash is the same however many times the same answers are sent', async () => {
  const a = await recordedFor(FIVE);
  const b = await recordedFor(FIVE);
  assert.equal(a.hash, b.hash);
  const w = world(referred(a));
  assert.equal((await link(w, FIVE, { policyId: POLICY })).status, 201);
});

test('changed answers at the same price are refused: REFERRAL_ANSWERS_CHANGED', async () => {
  const rec = await recordedFor(FIVE);
  // Same cover, same price: only a person's name differs.
  const renamed = {
    ...FIVE,
    insNamedPeople: FIVE.insNamedPeople.map((p, i) => (i === 0 ? { ...p, firstName: 'Someone' } : p)),
  };
  assert.equal(await quotedPrice(renamed), await quotedPrice(FIVE), 'the price really is unchanged');
  const w = world(referred(rec));
  const r = await link(w, renamed, { policyId: POLICY });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'REFERRAL_ANSWERS_CHANGED');
  assert.equal(w.stripePosts.length, 0);
  assert.equal(w.crmPosts.length, 0);
  // A different start date, or a different country, is also a different set of answers.
  for (const extra of [{ start: '2099-01-01' }, { country: 'Jersey' }]) {
    const x = await link(world(referred(rec)), FIVE, { policyId: POLICY, ...extra });
    assert.notEqual(x.status, 201, JSON.stringify(extra));
  }
});

test('a policy with no hash (referred before the field existed) is refused', async () => {
  const rec = await recordedFor(FIVE);
  for (const none of [null, '', undefined]) {
    const w = world(referred(rec, { Referral_Answers_Hash: none }));
    const r = await link(w, FIVE, { policyId: POLICY });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'REFERRAL_ANSWERS_CHANGED');
    assert.match(r.body.error, /without an answers check/);
    assert.equal(w.stripePosts.length, 0);
  }
});

test('the price check stays: the same answers at a different recorded amount are still REFERRAL_QUOTE_CHANGED', async () => {
  const rec = await recordedFor(FIVE);
  const r = await link(world(referred(rec, { Quoted_Amount: rec.amount + 1 })), FIVE, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_QUOTE_CHANGED');
});

test('the hash is written only for a staff referral with the switch on, and its field name is a setting', async () => {
  const off = world(null);
  await link(off, FIVE, {}, { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' });
  assert.equal(off.crmPosts.find(p => p.module === 'Insurance_Policy').record.Referral_Answers_Hash, undefined);
  const named = world(null);
  await link(named, FIVE, {}, { ...ON, PORTAL_STAFF_REFERRAL_ANSWERS_HASH_FIELD: 'Answers_Fp' });
  const policy = named.crmPosts.find(p => p.module === 'Insurance_Policy').record;
  assert.match(policy.Answers_Fp, /^[0-9a-f]{64}$/);
  assert.equal(policy.Referral_Answers_Hash, undefined);
  // A payable (not referred) link records no hash.
  const ok = world(null);
  assert.equal((await link(ok, NON)).status, 201);
  assert.equal(ok.crmPosts.find(p => p.module === 'Insurance_Policy').record.Referral_Answers_Hash, undefined);
});

test('customer routes are unchanged: a customer referral records no hash', async () => {
  const w = world(null);
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        service: 'insurance',
        country: 'United Kingdom',
        accepted: 'yes',
        firstName: 'Nia',
        lastName: 'New',
        insurance: FIVE,
      });
      assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(r.body));
    },
    ON,
  );
  const policy = w.crmPosts.find(p => p.module === 'Insurance_Policy').record;
  assert.equal(policy.Referral_Answers_Hash, undefined);
});

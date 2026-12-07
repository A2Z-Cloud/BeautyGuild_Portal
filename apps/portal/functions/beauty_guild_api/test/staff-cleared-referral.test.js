'use strict';
// P3b: a staff payment link that names a policy whose referral a manager has cleared is honoured exactly as recorded: REFER findings pass when the
// quote is the amount that was cleared; STOPs, missing answers, risk checks and a changed quote do not.
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDS } = require('./helpers/world');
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
// The amount that would be quoted (and so was recorded on the referred policy).
const quotedFor = async ins =>
  (await send(world(null), '/staff/quote', quoteBody(ins), ON)).body.quote.totalPence / 100;
const referred = (amount, over = {}) => ({
  Application_Status: 'Referred',
  Risk_Status: 'Referred',
  Referral_Reason: ['More than 4 employees or subcontractors'],
  Referral_Cleared_On: CLEARED_ON,
  Quoted_Amount: amount,
  ...over,
});

test('without a cleared policy a REFER is refused and recorded, as before', async () => {
  const w = world(null);
  const r = await link(w, FIVE);
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test('a cleared referral on a Referred policy is honoured: a link is made and the new policy is Ready for Payment', async () => {
  const amount = await quotedFor(FIVE);
  assert.ok(amount > 0);
  const w = world(referred(amount));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(w.stripePosts.length, 1);
  const policies = w.crmPosts.filter(p => p.module === 'Insurance_Policy').map(p => p.record);
  assert.equal(policies.length, 1);
  assert.equal(policies[0].Application_Status, 'Ready for Payment');
  assert.equal(policies[0].Quoted_Amount, amount);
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
  const amount = await quotedFor(FIVE);
  const w = world(referred(amount - 10));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'REFERRAL_QUOTE_CHANGED');
  assert.equal(w.stripePosts.length, 0);
  assert.equal(w.crmPosts.length, 0);
});

test('hard stops are never cleared: a STOP finding still refuses and records a Stopped policy', async () => {
  const stop = { ...FIVE, insQualifiedForTreatments: 'no' };
  const amount = await quotedFor(stop);
  const w = world(referred(amount));
  const r = await link(w, stop, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(r.body.details.status, 'Stopped');
  assert.equal(w.stripePosts.length, 0);
});

test('missing answers are not covered by a clearance', async () => {
  const incomplete = { ...FIVE, insDeclarations: ['', '', '', '', '', '', ''] };
  const amount = await quotedFor(incomplete);
  const w = world(referred(amount));
  const r = await link(w, incomplete, { policyId: POLICY });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test('only a policy still Referred, and not Stopped, can be honoured', async () => {
  const amount = await quotedFor(FIVE);
  for (const over of [
    { Application_Status: 'Ready for Payment' },
    { Risk_Status: 'Stopped' },
    { Quoted_Amount: null },
  ]) {
    const w = world(referred(amount, over));
    const r = await link(w, FIVE, { policyId: POLICY });
    assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(over));
    assert.equal(w.stripePosts.length, 0);
  }
});

test('off by default: a policyId is ignored and the REFER stands', async () => {
  const amount = await quotedFor(FIVE);
  const w = world(referred(amount));
  const r = await link(w, FIVE, { policyId: POLICY }, { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(w.stripePosts.length, 0);
});

test("another customer's cleared policy is not honoured", async () => {
  const amount = await quotedFor(FIVE);
  const w = world(referred(amount, { Contact: { id: '1011174000000000999' } }));
  const r = await link(w, FIVE, { policyId: POLICY });
  assert.equal(r.status, 404);
  assert.equal(w.stripePosts.length, 0);
});

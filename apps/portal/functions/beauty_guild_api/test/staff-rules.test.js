'use strict';
// P2: staff-mode rules (PORTAL_STAFF_RULES_ENABLED), staff routes only. A salon wage roll over 125,000 and 5 to 10 named people are accepted and
// flagged; extra salons and a second equipment address are stored as further premises rows; limits on cover still stop; customers keep today's rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const { withApp } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');
const { staffInsuranceWorld, INS_NONSTD, quoteBody } = require('./helpers/staff-insurance-world');
const insurance = require('../src/insurance');

const ON = { PORTAL_STAFF_RULES_ENABLED: 'true' };
const LINKS = { ...ON, PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' };
const world = () => staffInsuranceWorld({ staffId: STAFF });
const records = (w, module) => w.crmPosts.filter(p => p.module === module).map(p => p.record);
const send = async (w, route, body, env) => {
  let out;
  await withStaff(w, async ({ call }) => (out = await call(route, body)), env);
  return out;
};
const quote = (w, ins, env = ON) => send(w, '/staff/quote', quoteBody(ins), env);
const link = (w, ins, env = LINKS) => send(w, '/staff/payment-link', quoteBody(ins, { accepted: 'yes' }), env);

const DECL = ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'];
const CONFIRM = {
  insDeclarations: DECL,
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
// A non-salon application with standard construction.
const NON = { ...INS_NONSTD, insStandardConstruction: 'yes', insNonStandardOver15: '' };
// A salon with Employers' Liability, no contents (so no premises questions).
const SALON = {
  ...CONFIRM,
  insSalon: true,
  insTurnover: 100000,
  insSalonCount: 1,
  insSalonEL: true,
  insWageRoll: 50000,
};
const people = n => ({
  insNamedPeopleCover: true,
  insNamedPeople: Array.from({ length: n }, (_, i) => ({
    type: i % 2 ? 'subcontractor' : 'employee',
    firstName: 'P' + i,
    lastName: 'L' + i,
  })),
});
const addr = (l1, postcode) => ({ l1, town: 'Derby', postcode, country: 'United Kingdom' });

// ---- wage roll ----
test('T19: a salon wage roll over 125,000 is accepted and flagged for review, not refused (staff only)', async () => {
  for (const wage of [{ insWageRollOver125k: 'yes' }, { insWageRoll: 200000 }]) {
    const w = world();
    const q = await quote(w, { ...SALON, ...wage });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.equal(q.body.quote.payable, false, 'flagged: payment waits for a manager');
    assert.ok(q.body.quote.totalPence > 0, 'the quote is returned');
    assert.deepEqual(q.body.quote.staff.referral, { reasons: ['Wage roll over 125,000'], blocksPayment: true });
    const p = await link(world(), { ...SALON, ...wage });
    assert.equal(p.body.code, 'REFERRAL_REQUIRED');
    assert.equal(p.body.details.status, 'Referred', 'a referral, not a stop');
  }
  const w = world();
  await link(w, { ...SALON, insWageRoll: 200000 });
  const [policy] = records(w, 'Insurance_Policy');
  assert.deepEqual(policy.Referral_Reason, ['Wage roll over 125,000']);
  assert.equal(policy.Risk_Status, 'Referred');
  assert.equal(w.stripePosts.length, 0);
});

// ---- named people ----
test('T13 and T14: 5 to 10 named people are accepted and flagged; 4 is unchanged; 11 is not allowed', async () => {
  const ok = await quote(world(), { ...NON, ...people(4) });
  assert.equal(ok.body.quote.payable, true);
  assert.equal(ok.body.quote.staff.referral.blocksPayment, false);
  for (const n of [5, 10]) {
    const q = await quote(world(), { ...NON, ...people(n) });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.equal(q.body.quote.payable, false);
    assert.deepEqual(q.body.quote.staff.referral.reasons, ['More than 4 employees or subcontractors']);
  }
  const over = await quote(world(), { ...NON, ...people(11) });
  assert.equal(over.status, 422);
  assert.equal(over.body.code, 'TOO_MANY_PEOPLE');
});

test('paying with a fifth person needs the approval confirmation, and records it with its reference', async () => {
  const none = world();
  const refused = await link(none, { ...NON, ...CONFIRM, ...people(5) });
  assert.equal(refused.status, 422);
  assert.equal(refused.body.code, 'EXTRA_STAFF_APPROVAL_REQUIRED');
  assert.match(refused.body.error, /approval from management and Hiscox/);
  assert.equal(none.crmPosts.length, 0, 'nothing is recorded without the confirmation');

  const w = world();
  const r = await link(w, {
    ...NON,
    ...CONFIRM,
    ...people(6),
    insExtraStaffApproval: true,
    insApprovalReference: 'Jo Manager, Hiscox ref 8841',
  });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  const [policy] = records(w, 'Insurance_Policy');
  assert.equal(policy.Extra_Staff_Approval_Confirmed, true);
  assert.equal(policy.Approval_Reference, 'Jo Manager, Hiscox ref 8841');
  assert.deepEqual(policy.Referral_Reason, ['More than 4 employees or subcontractors']);
  assert.equal(records(w, 'Insured_People').length, 6);
  assert.equal(w.stripePosts.length, 0);
});

test('four people need no approval and are payable', async () => {
  const w = world();
  const r = await link(w, { ...NON, ...CONFIRM, ...people(4) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const [policy] = records(w, 'Insurance_Policy');
  assert.equal(policy.Extra_Staff_Approval_Confirmed, undefined);
  assert.equal(policy.Referral_Reason, undefined);
});

// ---- extra salons and equipment location ----
test('two or three salons are stored as extra premises rows with the role Additional salon, and flagged', async () => {
  for (const count of [2, 3]) {
    const w = world();
    const extra = [addr('2 High St', 'DE1 1AA'), addr('3 High St', 'DE1 1AB')].slice(0, count - 1);
    const r = await link(w, { ...SALON, insSalonCount: count, insExtraSalons: extra });
    assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(r.body));
    assert.equal(r.body.details.status, 'Referred');
    const rows = records(w, 'Insured_Premises');
    assert.equal(rows.length, count - 1);
    assert.ok(rows.every(x => x.Premises_Role === 'Additional salon'));
    assert.deepEqual(
      rows.map(x => x.Address_Line_1),
      extra.map(x => x.l1),
    );
    assert.deepEqual(records(w, 'Insurance_Policy')[0].Referral_Reason, ['Other']);
  }
});

test('more than three salons stays a STOP, and a payment needs an address for each extra salon', async () => {
  const w = world();
  const stop = await link(w, { ...SALON, insSalonCount: 4, insExtraSalons: [addr('a', 'DE1 1AA')] });
  assert.equal(stop.body.details.status, 'Stopped');
  assert.equal(records(w, 'Insured_Premises').length, 0, 'no extra rows for a stop');
  const none = world();
  const missing = await link(none, { ...SALON, insSalonCount: 3, insExtraSalons: [addr('a', 'DE1 1AA')] });
  assert.equal(missing.status, 422);
  assert.equal(missing.body.code, 'SALON_ADDRESS_REQUIRED');
  assert.equal(none.crmPosts.length, 0);
});

test('equipment kept at a second address is stored as a premises row with the role Equipment location, and flagged', async () => {
  const w = world();
  const ins = {
    ...NON,
    ...CONFIRM,
    insMultipleAddresses: 'yes',
    insEquipmentAddress: addr('Unit 5 Trade Park', 'NG1 2AB'),
  };
  const q = await quote(world(), ins);
  assert.equal(q.body.quote.payable, false);
  assert.deepEqual(q.body.quote.staff.extraPremises, ['Equipment location']);
  const r = await link(w, ins);
  assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(r.body));
  const rows = records(w, 'Insured_Premises');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].Premises_Role, 'Equipment location');
  assert.equal(rows[0].Address_Line_1, 'Unit 5 Trade Park');
  assert.deepEqual(records(w, 'Insurance_Policy')[0].Referral_Reason, ['Other']);
  const none = world();
  const missing = await link(none, { ...NON, ...CONFIRM, insMultipleAddresses: 'yes' });
  assert.equal(missing.body.code, 'EQUIPMENT_ADDRESS_REQUIRED');
  assert.equal(none.crmPosts.length, 0);
});

// ---- limits stay ----
test('entry above the cover limits is still refused in staff mode', async () => {
  const w = world();
  const turnover = await link(w, { ...SALON, insTurnover: 300000 });
  assert.equal(turnover.body.details.status, 'Stopped');
  const staff = { rules: {} };
  const ins = insurance.clean({
    ...SALON,
    insContents: true,
    insStock: 300000,
    insBuildingsCover: true,
    insBuildingsSI: 600000,
    insBiCover: true,
    insBiIncome: 400000,
    insPropertyAwayCover: true,
    insPropertyAwaySI: 30000,
    insSalonCount: 5,
    insTurnover: 300000,
  });
  const stops = insurance.evaluateRules(ins, 'United Kingdom', { staff }).stop.map(x => x.code);
  for (const code of [
    'SALON_TURNOVER_LIMIT',
    'SALON_COUNT_LIMIT',
    'CONTENTS_LIMIT',
    'BUILDINGS_LIMIT',
    'BI_LIMIT',
    'PROPERTY_AWAY_LIMIT',
  ])
    assert.ok(stops.includes(code), code);
});

test('T20: a declaration answered No is flagged with the reason Declaration answered No', async () => {
  const q = await quote(world(), { ...NON, insDeclarations: ['yes', 'no', 'no', 'no', 'no', 'yes', 'yes'] });
  assert.deepEqual(q.body.quote.staff.referral.reasons, ['Declaration answered No']);
  assert.equal(q.body.quote.payable, false);
});

// ---- customers and the switch ----
test('off by default: the wage roll is still a STOP, five people a plain REFER, and nothing extra is stored or shown', async () => {
  const w = world();
  const q = await quote(w, { ...SALON, insWageRoll: 200000 }, {});
  assert.equal(q.body.quote.payable, false);
  assert.equal(q.body.quote.staff, undefined);
  const stop = await link(w, { ...SALON, insWageRoll: 200000 }, { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' });
  assert.equal(stop.body.details.status, 'Stopped');
  const five = world();
  const r = await link(five, { ...NON, ...CONFIRM, ...people(5) }, { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' });
  assert.equal(r.body.code, 'REFERRAL_REQUIRED');
  assert.equal(records(five, 'Insurance_Policy')[0].Referral_Reason, undefined);
});

test("customer routes are unchanged: today's STOP and REFER, extra answers ignored, no role or referral fields written", async () => {
  const salon = {
    ...SALON,
    insWageRoll: 200000,
    insSalonCount: 2,
    insExtraSalons: [addr('x', 'DE1 1AA')],
    insExtraStaffApproval: true,
  };
  const w = world();
  await withApp(
    w,
    async ({ post, quote: customerQuote }) => {
      const q = await customerQuote({ service: 'insurance', country: 'United Kingdom', insurance: salon });
      const view = q.body.quote || q.body;
      assert.equal(view.payable, false);
      assert.equal(view.staff, undefined);
      const r = await post({
        service: 'insurance',
        country: 'United Kingdom',
        accepted: 'yes',
        firstName: 'Nia',
        lastName: 'New',
        insurance: salon,
      });
      assert.equal(r.body.code, 'REFERRAL_REQUIRED');
      assert.equal(r.body.details.status, 'Stopped', "a customer's wage roll over 125,000 is still a STOP");
    },
    LINKS,
  );
  assert.equal(records(w, 'Insured_Premises').length, 0);
  for (const policy of records(w, 'Insurance_Policy')) {
    assert.equal(policy.Referral_Reason, undefined);
    assert.equal(policy.Extra_Staff_Approval_Confirmed, undefined);
  }
  const rules = insurance.evaluateRules(insurance.clean({ ...SALON, insWageRoll: 200000 }), 'United Kingdom');
  assert.ok(rules.stop.some(x => x.code === 'WAGE_ROLL_LIMIT'));
  const five = insurance.evaluateRules(insurance.clean({ ...NON, ...people(5) }), 'United Kingdom');
  assert.ok(five.refer.some(x => x.code === 'NAMED_PEOPLE_LIMIT'));
});

test('the field names are settings', async () => {
  const w = world();
  await link(
    w,
    {
      ...NON,
      ...CONFIRM,
      ...people(5),
      insExtraStaffApproval: true,
      insApprovalReference: 'X1',
      insMultipleAddresses: 'yes',
      insEquipmentAddress: addr('Unit 9', 'NG1 2AB'),
    },
    {
      ...LINKS,
      PORTAL_STAFF_REFERRAL_REASON_FIELD: 'Why_Referred',
      PORTAL_STAFF_EXTRA_APPROVAL_FIELD: 'Approved_Extra',
      PORTAL_STAFF_APPROVAL_REFERENCE_FIELD: 'Approver',
      PORTAL_STAFF_PREMISES_ROLE_FIELD: 'Role_Of_Premises',
    },
  );
  const [policy] = records(w, 'Insurance_Policy');
  assert.ok(policy.Why_Referred && policy.Approved_Extra === true && policy.Approver === 'X1');
  assert.equal(records(w, 'Insured_Premises')[0].Role_Of_Premises, 'Equipment location');
});

'use strict';
// P1 (construction materials) and P2 (staff-mode rules) in the same staff quote and the same createRecords, with both switches on.
const test = require('node:test');
const assert = require('node:assert/strict');
const { STAFF, withStaff } = require('./helpers/staff-harness');
const { staffInsuranceWorld, ids, quoteBody } = require('./helpers/staff-insurance-world');

const BOTH = {
  PORTAL_STAFF_CONSTRUCTION_ENABLED: 'true',
  PORTAL_STAFF_RULES_ENABLED: 'true',
  PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true',
};
const CONFIRM = {
  insDeclarations: ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'],
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
const five = {
  insNamedPeopleCover: true,
  insNamedPeople: Array.from({ length: 5 }, (_, i) => ({ type: 'employee', firstName: 'P' + i, lastName: 'L' })),
};
const send = async (route, body, env = BOTH) => {
  const w = staffInsuranceWorld({ staffId: STAFF });
  let out;
  await withStaff(w, async ({ call }) => (out = await call(route, body)), env);
  return { w, ...out };
};
const rec = (w, m) => w.crmPosts.filter(p => p.module === m).map(p => p.record);

test('both switches: the quote carries the construction result and the staff-rule reasons together', async () => {
  const ins = { ...five, insWallMaterial: ids.straw, insRoofMaterial: ids.slate };
  const r = await send('/staff/quote', quoteBody(ins));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const s = r.body.quote.staff;
  assert.equal(s.construction.result, 'Declined');
  assert.deepEqual(s.referral.reasons.sort(), ['Construction', 'More than 4 employees or subcontractors']);
  assert.equal(r.body.quote.payable, false);
});

test('both switches: Non standard construction carries on, and only the staff-rule flag blocks', async () => {
  const r = await send('/staff/quote', quoteBody({ ...five, insWallMaterial: ids.cob, insRoofMaterial: ids.slate }));
  assert.equal(r.body.quote.staff.construction.result, 'Non standard');
  assert.deepEqual(r.body.quote.staff.referral.reasons, ['More than 4 employees or subcontractors']);
  const alone = await send('/staff/quote', quoteBody({ insWallMaterial: ids.cob, insRoofMaterial: ids.slate }));
  assert.equal(alone.body.quote.payable, true);
  assert.equal(alone.body.quote.staff.referral.blocksPayment, false);
});

test('both switches: one policy and one premises set carry every field', async () => {
  const ins = {
    ...CONFIRM,
    ...five,
    insWallMaterial: ids.brick,
    insRoofMaterial: ids.stramit,
    insExtraStaffApproval: true,
    insApprovalReference: 'Jo, Hiscox 12',
    insMultipleAddresses: 'yes',
    insEquipmentAddress: { l1: 'Unit 5', postcode: 'NG1 2AB', country: 'United Kingdom' },
  };
  const r = await send('/staff/payment-link', quoteBody(ins, { accepted: 'yes' }));
  assert.equal(r.body.code, 'REFERRAL_REQUIRED', JSON.stringify(r.body));
  assert.equal(r.w.stripePosts.length, 0);
  const [policy] = rec(r.w, 'Insurance_Policy');
  assert.deepEqual(policy.Referral_Reason.sort(), ['Construction', 'More than 4 employees or subcontractors', 'Other']);
  assert.equal(policy.Extra_Staff_Approval_Confirmed, true);
  assert.equal(policy.Approval_Reference, 'Jo, Hiscox 12');
  const rows = rec(r.w, 'Insured_Premises');
  assert.equal(rows.length, 2);
  const main = rows.find(x => x.Premises_Role === 'Main premises');
  assert.equal(main.Construction_Result, 'Referred');
  assert.equal(main.Wall_Material, ids.brick);
  assert.equal(rows.find(x => x.Premises_Role === 'Equipment location').Address_Line_1, 'Unit 5');
});

test('each switch alone still behaves as in its own PR', async () => {
  const construction = await send(
    '/staff/quote',
    quoteBody({ ...five, insWallMaterial: ids.straw, insRoofMaterial: ids.slate }),
    {
      PORTAL_STAFF_CONSTRUCTION_ENABLED: 'true',
    },
  );
  assert.deepEqual(
    construction.body.quote.staff.referral.reasons,
    ['Construction'],
    'no staff-rule reasons with rules off',
  );
  const rules = await send(
    '/staff/quote',
    quoteBody({ ...five, insWallMaterial: ids.straw, insRoofMaterial: ids.slate }),
    {
      PORTAL_STAFF_RULES_ENABLED: 'true',
    },
  );
  assert.equal(rules.body.quote.staff.construction, undefined, 'no construction result with construction off');
  // Materials are ignored with construction off, so today's flat non-standard REFER stands and, in staff-rules mode, reads as 'Other'.
  assert.deepEqual(rules.body.quote.staff.referral.reasons.sort(), [
    'More than 4 employees or subcontractors',
    'Other',
  ]);
});

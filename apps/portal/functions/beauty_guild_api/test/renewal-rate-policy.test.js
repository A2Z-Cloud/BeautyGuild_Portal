'use strict';
// POST /staff/renewal/rate with a policyId: the portal rebuilds the answers from the policy's own records (src/renewalAnswers.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, IDS } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');
const insurance = require('../src/insurance');

const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const empty = { status: 204, ok: true, json: async () => ({}) };
const POLICY = '1011174000000000555';
const ENV = { PORTAL_RENEWAL_RATING_ENABLED: 'true' };
const cover = (Cover_Code, Premium_Net, extra = {}) => ({
  id: 'c' + Cover_Code,
  Cover_Code,
  Premium_Net,
  Status: 'Active',
  ...extra,
});
const person = (n, type = 'Employees') => ({
  id: 'p' + n,
  Name: 'Person ' + n,
  First_Name: 'Person',
  Last_Name: String(n),
  Person_Type: type,
  Status: 'Active',
});
const DECL = {
  Previous_Claims_or_Losses: 'No',
  Bankrupt_or_Insolvent: 'No',
  Known_Claim_Circumstances: 'No',
  Criminal_Convictions: 'No',
  Insurance_Declined: 'No',
  Over_18_and_UK_Domiciled: 'Yes',
  Supported_Territories_Only: 'Yes',
  Qualifications_Held: 'Yes',
  Patch_Testing_Agreed: 'Yes',
};
const nonSalon = (over = {}) => ({
  policy: { Contact: { id: IDS.me }, Application_Status: 'Active', Policy_Type: 'Non Salon' },
  covers: [
    cover('MEDMAL', 32.5),
    cover('NAMED_EMPLOYEES', 32.5),
    cover('BUSINESS_EQUIPMENT', 97.5, { Sum_Insured: 5000 }),
    cover('EMPLOYERS_LIABILITY', 120),
  ],
  people: [person(1)],
  premises: [{ Country: 'United Kingdom', Standard_Construction: 'Yes', More_Than_15_Percent_Nonstandard: 'No' }],
  declarations: [DECL],
  ...over,
});
function crm(data) {
  const w = world({ deals: [] });
  const base = w.fetchImpl;
  w.fetchImpl = async (url, init = {}) => {
    const u = decodeURIComponent(String(url));
    if (u.includes('/crm/v3/users/'))
      return json({
        users: [
          {
            id: STAFF,
            full_name: 'Sam',
            email: 's@x.test',
            status: 'active',
            profile: { name: 'Standard' },
            role: { name: 'P' },
          },
        ],
      });
    if (u.match(/Contacts\/\d+\?fields=/))
      return json({ data: [{ id: IDS.me, Email: 'a@x.test', First_Name: 'A', Last_Name: 'T' }] });
    if (u.includes('Insurance_Policy/' + POLICY + '?')) return json({ data: [{ id: POLICY, ...data.policy }] });
    const list = rows =>
      rows && rows.length ? json({ data: rows.map((r, i) => ({ id: r.id || 'r' + i, ...r })) }) : empty;
    if (u.includes('Insurance_Extension/search')) return list(data.covers);
    if (u.includes('Insured_People/search')) return list(data.people);
    if (u.includes('Insured_Premises/search')) return list(data.premises);
    if (u.includes('Declarations/search')) return list(data.declarations);
    return base(url, init);
  };
  return w;
}
const rate = async (data, body = {}, env = ENV) => {
  const w = crm(data);
  let out;
  await withStaff(
    w,
    async ({ call }) => (out = await call('/staff/renewal/rate', { contactId: IDS.me, policyId: POLICY, ...body })),
    env,
  );
  return { w, ...out };
};
const expected = answers => insurance.calculateQuote(insurance.clean(answers), 'uk');

test('a non-salon policy is rated from its own records, exactly as the same answers would be', async () => {
  const r = await rate(nonSalon());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const want = expected({
    insNamedPeopleCover: true,
    insNamedPeople: [{ type: 'employee', firstName: 'Person', lastName: '1' }],
    insEquipmentTier: 5000,
    insStandardConstruction: 'yes',
    insNonStandardOver15: 'no',
    insNonSalonEL: true,
    insNonSalonELTier: 3,
  });
  assert.equal(r.body.source, 'policy');
  assert.equal(r.body.renewalPremiumPence, want.totalPence);
  assert.equal(r.body.quote.iptPence, want.iptPence);
  assert.equal(r.body.decision.overall, 'PASS');
  assert.equal(r.body.reviewRequired, false);
  assert.deepEqual(r.body.reviewReasons, []);
  assert.deepEqual(r.body.gaps, []);
  assert.ok(r.body.calculatedOn);
  assert.equal(r.w.crmPosts.length, 0, 'nothing is written');
});

test('the Employers Liability tier is derived from the premium charged, and the equipment tier from its premium when no sum is stored', async () => {
  for (const [premium, tier] of [
    [75, 1],
    [120, 3],
    [150, 5],
  ]) {
    const d = nonSalon({ covers: [cover('MEDMAL', 32.5), cover('EMPLOYERS_LIABILITY', premium)] });
    const r = await rate(d);
    assert.equal(
      r.body.quote.rows.find(x => x.code === 'EMPLOYERS_LIABILITY').premiumPence,
      premium * 100,
      'tier ' + tier,
    );
  }
  const noSum = nonSalon({ covers: [cover('MEDMAL', 32.5), cover('BUSINESS_EQUIPMENT', 150)] });
  assert.equal((await rate(noSum)).body.quote.rows.find(x => x.code === 'BUSINESS_EQUIPMENT').premiumPence, 15000);
});

test('what cannot be rebuilt is a blocking gap and the policy needs a manual review: an unknown EL premium, an unknown equipment level, no policy type', async () => {
  const el = await rate(nonSalon({ covers: [cover('MEDMAL', 32.5), cover('EMPLOYERS_LIABILITY', 99)] }));
  assert.equal(el.body.reviewRequired, true);
  assert.ok(el.body.reviewReasons.some(x => x.code === 'EL_TIER_UNKNOWN'));
  const eq = await rate(nonSalon({ covers: [cover('MEDMAL', 32.5), cover('BUSINESS_EQUIPMENT', 11)] }));
  assert.ok(eq.body.reviewReasons.some(x => x.code === 'EQUIPMENT_TIER_UNKNOWN'));
  const type = await rate(nonSalon({ policy: { Contact: { id: IDS.me }, Application_Status: 'Active' } }));
  assert.ok(type.body.reviewReasons.some(x => x.code === 'POLICY_TYPE_MISSING'));
});

test('missing premises or declarations are reported but do not by themselves need a review', async () => {
  const r = await rate(nonSalon({ premises: [], declarations: [] }));
  assert.equal(r.body.reviewRequired, false);
  assert.deepEqual(r.body.gaps.map(x => x.code).sort(), ['DECLARATIONS_MISSING', 'PREMISES_MISSING']);
  assert.ok(r.body.gaps.every(x => x.blocking === false));
});

test('an underwriting referral is flagged: more than 4 people, a declaration answered No, non-standard construction', async () => {
  const many = await rate(nonSalon({ people: [1, 2, 3, 4, 5].map(n => person(n)) }));
  assert.equal(many.body.decision.overall, 'REFER');
  assert.equal(many.body.reviewRequired, true);
  assert.ok(many.body.reviewReasons.some(x => x.code === 'NAMED_PEOPLE_LIMIT'));
  const decl = await rate(nonSalon({ declarations: [{ ...DECL, Previous_Claims_or_Losses: 'Yes' }] }));
  assert.ok(decl.body.reviewReasons.some(x => x.code === 'DECLARATION_1'));
  const nonStd = await rate(
    nonSalon({
      premises: [{ Country: 'United Kingdom', Standard_Construction: 'No', More_Than_15_Percent_Nonstandard: 'Yes' }],
    }),
  );
  assert.ok(nonStd.body.reviewReasons.some(x => x.code === 'NON_STANDARD_CONSTRUCTION'));
});

const salon = (over = {}) => ({
  policy: {
    Contact: { id: IDS.me },
    Application_Status: 'Active',
    Policy_Type: 'Salon',
    Annual_Turnover: 100000,
    Annual_Wage_Roll: 80000,
  },
  covers: [
    cover('MEDMAL', 75),
    cover('EMPLOYERS_LIABILITY', 160),
    cover('CONTENTS', 120, { Sum_Insured: 9000 }),
    cover('MONEY', 20),
  ],
  people: [person(1)],
  premises: [{ Country: 'United Kingdom', Standard_Construction: 'Yes', More_Than_15_Percent_Nonstandard: 'No' }],
  declarations: [DECL],
  ...over,
});

test("a salon is rated on turnover and wage roll, and its property covers keep last year's premium, shown as carried forward", async () => {
  const r = await rate(salon());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const want = expected({
    insSalon: true,
    insTurnover: 100000,
    insSalonEL: true,
    insWageRoll: 80000,
    insNamedPeopleCover: true,
    insNamedPeople: [{ type: 'employee', firstName: 'Person', lastName: '1' }],
    insSalonCount: 1,
  });
  const carried = r.body.quote.rows.filter(x => x.carriedForward);
  assert.deepEqual(carried.map(x => x.code).sort(), ['CONTENTS', 'MONEY']);
  const net = want.netPence + 12000 + 2000;
  assert.equal(r.body.quote.netPence, net);
  assert.equal(r.body.quote.iptPence, Math.round(net * 0.12));
  assert.equal(r.body.renewalPremiumPence, net + Math.round(net * 0.12));
  assert.equal(r.body.reviewRequired, false);
  assert.deepEqual(
    r.body.gaps.map(x => x.code),
    ['PROPERTY_CARRIED_FORWARD'],
  );
});

test('a salon with no wage roll recorded, or a wage roll over 125,000, needs a review', async () => {
  const none = await rate(
    salon({
      policy: { Contact: { id: IDS.me }, Application_Status: 'Active', Policy_Type: 'Salon', Annual_Turnover: 100000 },
    }),
  );
  assert.ok(none.body.reviewReasons.some(x => x.code === 'WAGE_ROLL_MISSING'));
  const big = await rate(
    salon({
      policy: {
        Contact: { id: IDS.me },
        Application_Status: 'Active',
        Policy_Type: 'Salon',
        Annual_Turnover: 100000,
        Annual_Wage_Roll: 200000,
      },
    }),
  );
  assert.equal(big.body.decision.overall, 'STOP');
  assert.ok(big.body.reviewReasons.some(x => x.code === 'WAGE_ROLL_LIMIT'));
});

test('covers and people that are cancelled or replaced are ignored', async () => {
  const d = nonSalon({
    covers: [...nonSalon().covers, cover('TEACHING', 75, { id: 'old', Status: 'Cancelled' })],
    people: [person(1), { ...person(2), Status: 'Removed' }],
  });
  const r = await rate(d);
  assert.equal(
    r.body.quote.rows.some(x => x.code === 'TEACHING'),
    false,
  );
  assert.equal(r.body.quote.rows.filter(x => x.code === 'NAMED_EMPLOYEES').length, 1);
});

test('the territory comes from the premises country when the job sends none: Jersey has no IPT', async () => {
  const jersey = nonSalon({
    premises: [{ Country: 'Jersey', Standard_Construction: 'Yes', More_Than_15_Percent_Nonstandard: 'No' }],
  });
  assert.equal((await rate(jersey)).body.quote.iptPence, 0);
  const sent = await rate(jersey, { territory: 'uk' });
  assert.ok(sent.body.quote.iptPence > 0, 'a territory the job sends wins');
});

test('answers still work as before and win when both are sent; neither is a 422', async () => {
  const answers = { insSalon: false, insNonSalonEL: true, insNonSalonELTier: 1 };
  const a = await rate(nonSalon(), { policyId: undefined, answers, territory: 'uk' });
  assert.equal(a.body.source, 'answers');
  assert.equal(a.body.renewalPremiumPence, expected(answers).totalPence);
  assert.equal(a.body.reviewRequired, false);
  const both = await rate(nonSalon(), { answers, territory: 'uk' });
  assert.equal(both.body.source, 'answers');
  const neither = await rate(nonSalon(), { policyId: undefined });
  assert.equal(neither.status, 422);
});

test("not this customer's policy, a policy not in force, a bad id and the switch off are all refused", async () => {
  assert.equal(
    (
      await rate(
        nonSalon({
          policy: { Contact: { id: '1011174000000000999' }, Application_Status: 'Active', Policy_Type: 'Non Salon' },
        }),
      )
    ).status,
    404,
  );
  for (const status of ['Referred', 'Draft', 'Expired']) {
    const r = await rate(
      nonSalon({ policy: { Contact: { id: IDS.me }, Application_Status: status, Policy_Type: 'Non Salon' } }),
    );
    assert.equal(r.status, 409, status);
    assert.equal(r.body.code, 'POLICY_NOT_IN_FORCE');
  }
  assert.equal((await rate(nonSalon(), { policyId: 'abc' })).status, 422);
  const off = await rate(nonSalon(), {}, {});
  assert.equal(off.status, 503);
});

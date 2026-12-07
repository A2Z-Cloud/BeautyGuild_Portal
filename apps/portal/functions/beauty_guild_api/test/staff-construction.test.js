'use strict';
// P1: the staff quote takes wall and roof materials (PORTAL_STAFF_CONSTRUCTION_ENABLED), resolved against Construction_Materials in the CRM.
const test = require('node:test');
const assert = require('node:assert/strict');
const { withApp } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');
const {
  staffInsuranceWorld,
  ids,
  INS_NONSTD,
  quoteBody,
  MATERIALS,
} = require('./helpers/staff-insurance-world');
const insurance = require('../src/insurance');
const construction = require('../src/construction');

const ON = { PORTAL_STAFF_CONSTRUCTION_ENABLED: 'true' };
const LINKS = { ...ON, PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' };
const world = () => staffInsuranceWorld({ staffId: STAFF });
const quote = async (w, insurance, env = ON, extra = {}) => {
  let out;
  await withStaff(w, async ({ call }) => (out = await call('/staff/quote', quoteBody(insurance, extra))), env);
  return out;
};
const equipmentLine = r => r.body.quote.lines.find(l => /Business Equipment/.test(l.name));
const codes = (w, module) => w.crmPosts.filter(p => p.module === module).map(p => p.record);

// ---- the pure result (construction.js) ----
const row = (name, outcome, extra = {}) => ({ id: '1', Name: name, Outcome: outcome, ...extra });
test('the worse outcome wins: Decline, then Refer, then Non standard, then Standard', () => {
  const r = (wall, roof) => construction.resolve({ wall: row('W', wall), roof: row('R', roof) });
  assert.equal(r('Standard', 'Standard').result, 'Standard');
  assert.equal(r('Standard', 'Non standard').result, 'Non standard');
  assert.equal(r('Non standard', 'Refer').result, 'Referred');
  assert.equal(r('Refer', 'Decline').result, 'Declined');
  assert.equal(r('Decline', 'Standard').result, 'Declined');
  assert.equal(r('Non standard', 'Non standard').nonStandard, true);
  assert.equal(r('Standard', 'Standard').nonStandard, false);
  assert.equal(r('Refer', 'Standard').refer, true);
  assert.equal(r('Non standard', 'Standard').refer, false);
  assert.equal(
    construction.resolve({ wall: row('W', 'Mystery'), roof: row('R', 'Standard') }).result,
    'Referred',
    'unreadable fails towards a manager',
  );
});
test('composite panels: rockwool, mineral wool, glass fibre or asbestos is Standard; anything else is Refer', () => {
  const composite = row('Composite panels/linings - insulation materials of x', 'Refer', {
    Needs_Insulation_Check: true,
  });
  const go = insulation =>
    construction.resolve({ wall: composite, roof: row('R', 'Standard'), wallInsulation: insulation });
  for (const i of ['Rockwool', 'mineral wool', 'GLASS FIBRE', 'Asbestos']) assert.equal(go(i).result, 'Standard', i);
  for (const i of ['PUR', 'PIR', 'EPS', 'Other', 'Not known', 'wool of the sheep', ''])
    assert.equal(go(i).result, 'Referred', i);
  assert.match(go('PIR').reason, /^Wall: Composite panels\/linings \(Refer, PIR\)$/);
  assert.match(go('').reason, /insulation not stated/);
});

// ---- the staff quote ----
test('T16: brick and block with a tile roof is Standard: standard equipment rate, payable, nothing flagged', async () => {
  const w = world();
  const r = await quote(w, { insWallMaterial: ids.brick, insRoofMaterial: ids.tile });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.quote.payable, true);
  assert.equal(r.body.quote.staff.construction.result, 'Standard');
  assert.equal(r.body.quote.staff.referral.blocksPayment, false);
  assert.equal(equipmentLine(r).name, 'Insurance - Business Equipment');
  const standard = insurance.calculateQuote(insurance.clean({ ...INS_NONSTD, insStandardConstruction: 'yes' }));
  assert.equal(equipmentLine(r).totalPence, standard.rows.find(x => x.code === 'BUSINESS_EQUIPMENT').premiumPence);
  assert.equal(w.crmPosts.length, 0, 'a quote writes nothing');
});

test('T17: walls cob, roof slate is Non standard: the non-standard rate, payable, no REFER', async () => {
  const w = world();
  const r = await quote(w, { insWallMaterial: ids.cob, insRoofMaterial: ids.slate });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.quote.payable, true);
  assert.equal(r.body.quote.staff.construction.result, 'Non standard');
  assert.equal(r.body.quote.staff.construction.reason, 'Wall: Cob (old construction method) (Non standard)');
  assert.equal(r.body.quote.staff.referral.blocksPayment, false);
  assert.match(equipmentLine(r).name, /non-standard construction/);
  const nonStd = insurance.calculateQuote(insurance.clean(INS_NONSTD), 'United Kingdom', {
    construction: { nonStandard: true },
  });
  assert.equal(equipmentLine(r).totalPence, nonStd.rows.find(x => x.code === 'BUSINESS_EQUIPMENT').premiumPence);
});

test('a Refer returns the quote but is a Construction referral that blocks payment', async () => {
  const r = await quote(world(), { insWallMaterial: ids.brick, insRoofMaterial: ids.stramit });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.quote.payable, false);
  assert.ok(r.body.quote.totalPence > 0, 'the quote is still returned');
  assert.equal(r.body.quote.staff.construction.result, 'Referred');
  assert.deepEqual(r.body.quote.staff.referral, { reasons: ['Construction'], blocksPayment: true });
  assert.equal(r.body.quote.staff.construction.reason, 'Roof: Stramit (Refer)');
});

test('T15: walls straw bale, roof slate is Declined: quote shown, payment blocked', async () => {
  const r = await quote(world(), { insWallMaterial: ids.straw, insRoofMaterial: ids.slate });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.quote.payable, false);
  assert.ok(r.body.quote.totalPence > 0);
  assert.equal(r.body.quote.staff.construction.result, 'Declined');
  assert.equal(r.body.quote.staff.referral.blocksPayment, true);
});

test('worse wins across wall and roof (cob + thatch is Declined; non standard + referred is Referred)', async () => {
  assert.equal(
    (await quote(world(), { insWallMaterial: ids.cob, insRoofMaterial: ids.thatch })).body.quote.staff.construction
      .result,
    'Declined',
  );
  const both = await quote(world(), { insWallMaterial: ids.cob, insRoofMaterial: ids.stramit });
  assert.equal(both.body.quote.staff.construction.result, 'Referred');
  assert.equal(
    both.body.quote.staff.construction.reason,
    'Roof: Stramit (Refer); Wall: Cob (old construction method) (Non standard)',
  );
});

test('T18: composite panels need the insulation answer: rockwool is Standard, PIR is Referred', async () => {
  const std = await quote(world(), {
    insWallMaterial: ids.wallComposite,
    insWallInsulation: 'Rockwool',
    insRoofMaterial: ids.tile,
  });
  assert.equal(std.body.quote.staff.construction.result, 'Standard');
  assert.equal(std.body.quote.payable, true);
  const pir = await quote(world(), {
    insWallMaterial: ids.wallComposite,
    insWallInsulation: 'PIR',
    insRoofMaterial: ids.tile,
  });
  assert.equal(pir.body.quote.staff.construction.result, 'Referred');
  assert.equal(pir.body.quote.payable, false);
  const none = await quote(world(), { insRoofMaterial: ids.roofComposite, insWallMaterial: ids.brick });
  assert.equal(none.body.quote.staff.construction.result, 'Referred');
});

test('the browser cannot supply an outcome: extra fields are ignored and the CRM row decides', async () => {
  const r = await quote(world(), {
    insWallMaterial: ids.straw,
    insRoofMaterial: ids.slate,
    insConstructionResult: 'Standard',
    insWallOutcome: 'Standard',
    insOutcome: 'Standard',
    Outcome: 'Standard',
  });
  assert.equal(r.body.quote.staff.construction.result, 'Declined');
});

test('an id that is not on the list is refused: wrong list, retired, unknown, malformed, or only one of the two', async () => {
  const bad = async over => (await quote(world(), over)).body;
  assert.equal(
    (await bad({ insWallMaterial: ids.slate, insRoofMaterial: ids.slate })).code,
    'INVALID_MATERIAL',
    'a roof as a wall',
  );
  assert.equal(
    (await bad({ insWallMaterial: ids.brick, insRoofMaterial: ids.brick })).code,
    'INVALID_MATERIAL',
    'a wall as a roof',
  );
  assert.equal(
    (await bad({ insWallMaterial: ids.brick, insRoofMaterial: ids.retired })).code,
    'INVALID_MATERIAL',
    'retired',
  );
  assert.equal(
    (await bad({ insWallMaterial: ids.brick, insRoofMaterial: '20000000000099999' })).code,
    'INVALID_MATERIAL',
    'unknown',
  );
  assert.equal(
    (await bad({ insWallMaterial: ids.brick, insRoofMaterial: '1; DROP' })).code,
    'INVALID_MATERIAL',
    'malformed',
  );
  assert.equal((await bad({ insWallMaterial: ids.brick })).code, 'CONSTRUCTION_INCOMPLETE');
});

test("no materials sent, or the 15% answer is No: today's rules apply and the CRM list is not read", async () => {
  const w = world();
  const flat = await quote(w, {});
  assert.equal(flat.status, 200);
  assert.equal(flat.body.quote.payable, false, 'today: more than 15% non-standard is a flat REFER');
  assert.equal(flat.body.quote.staff, undefined);
  const no = await quote(w, {
    insStandardConstruction: 'yes',
    insNonStandardOver15: '',
    insWallMaterial: ids.straw,
    insRoofMaterial: ids.thatch,
  });
  assert.equal(no.body.quote.payable, true);
  assert.equal(no.body.quote.staff, undefined);
  assert.equal(w.materialReads.length, 0);
});

test('off by default: the materials are ignored, the list is not read and a non-standard answer is still a REFER', async () => {
  const w = world();
  const r = await quote(w, { insWallMaterial: ids.brick, insRoofMaterial: ids.tile }, {});
  assert.equal(r.body.quote.payable, false);
  assert.equal(r.body.quote.staff, undefined);
  assert.equal(w.materialReads.length, 0);
});

test('the module and field names are settings', async () => {
  const w = world();
  w.materialReads = [];
  const base = w.fetchImpl;
  w.fetchImpl = async (url, init) => {
    url = decodeURIComponent(String(url));
    const m = url.match(/Hiscox_List\/(\d+)\?fields=(.*)$/);
    if (!m) return base(url, init);
    assert.equal(m[2], 'Label,Kind,Verdict,Insulation,Note,InUse');
    const o = Object.values(MATERIALS).find(x => x.id === m[1]);
    return {
      status: 200,
      ok: true,
      json: async () => ({
        data: [
          { id: o.id, Label: o.Name, Kind: o.Applies_To, Verdict: o.Outcome, Insulation: false, Note: '', InUse: true },
        ],
      }),
    };
  };
  const r = await quote(
    w,
    { insWallMaterial: ids.straw, insRoofMaterial: ids.slate },
    {
      ...ON,
      PORTAL_STAFF_CONSTRUCTION_MODULE: 'Hiscox_List',
      PORTAL_STAFF_MATERIAL_NAME_FIELD: 'Label',
      PORTAL_STAFF_MATERIAL_APPLIES_TO_FIELD: 'Kind',
      PORTAL_STAFF_MATERIAL_OUTCOME_FIELD: 'Verdict',
      PORTAL_STAFF_MATERIAL_INSULATION_FIELD: 'Insulation',
      PORTAL_STAFF_MATERIAL_NOTE_FIELD: 'Note',
      PORTAL_STAFF_MATERIAL_ACTIVE_FIELD: 'InUse',
    },
  );
  assert.equal(r.body.quote.staff.construction.result, 'Declined', JSON.stringify(r.body));
});

// ---- the payment link ----
const PAYING = { accepted: 'yes' };
const link = async (w, insurance, env = LINKS) => {
  let out;
  await withStaff(w, async ({ call }) => (out = await call('/staff/payment-link', quoteBody(insurance, PAYING))), env);
  return out;
};
const FIELDS = {
  wall: 'Wall_Material',
  roof: 'Roof_Material',
  result: 'Construction_Result',
  reason: 'Construction_Result_Reason',
};

test('a Declined or Referred construction cannot be paid for: the referral is recorded with its reason and no link is made', async () => {
  for (const [wall, roof, result, reason] of [
    [ids.straw, ids.slate, 'Declined', 'Wall: Straw bale (Decline)'],
    [ids.brick, ids.stramit, 'Referred', 'Roof: Stramit (Refer)'],
  ]) {
    const w = world();
    const r = await link(w, { insWallMaterial: wall, insRoofMaterial: roof });
    assert.equal(r.status, 422, JSON.stringify(r.body));
    assert.equal(r.body.code, 'REFERRAL_REQUIRED');
    assert.equal(w.stripePosts.length, 0);
    const [policy] = codes(w, 'Insurance_Policy');
    assert.equal(policy.Application_Status, 'Referred');
    assert.deepEqual(policy.Referral_Reason, ['Construction']);
    const [premises] = codes(w, 'Insured_Premises');
    assert.equal(premises[FIELDS.wall], wall);
    assert.equal(premises[FIELDS.roof], roof);
    assert.equal(premises[FIELDS.result], result);
    assert.equal(premises[FIELDS.reason], reason);
  }
});

test('Standard and Non standard construction are payable and the result is saved on the premises', async () => {
  for (const [wall, roof, result] of [
    [ids.brick, ids.tile, 'Standard'],
    [ids.cob, ids.slate, 'Non standard'],
  ]) {
    const w = world();
    const r = await link(w, { insWallMaterial: wall, insRoofMaterial: roof });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
    const [policy] = codes(w, 'Insurance_Policy');
    assert.equal(policy.Application_Status, 'Ready for Payment');
    assert.equal(policy.Referral_Reason, undefined, 'no referral reason');
    assert.equal(codes(w, 'Insured_Premises')[0][FIELDS.result], result);
  }
});

test('composite panel insulation is saved with the premises', async () => {
  const w = world();
  const r = await link(w, {
    insWallMaterial: ids.wallComposite,
    insWallInsulation: 'Rockwool',
    insRoofMaterial: ids.tile,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(codes(w, 'Insured_Premises')[0].Wall_Insulation_Type, 'Rockwool');
});

// ---- customers are unchanged ----
test("customer routes are unchanged: material ids are ignored, the list is not read and today's REFER stands", async () => {
  const w = staffInsuranceWorld({ staffId: STAFF });
  await withApp(
    w,
    async ({ quote: customerQuote }) => {
      const r = await customerQuote({
        service: 'insurance',
        country: 'United Kingdom',
        insurance: { ...INS_NONSTD, insWallMaterial: ids.brick, insRoofMaterial: ids.tile },
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const q = r.body.quote || r.body;
      assert.equal(q.payable, false, 'a customer with more than 15% non-standard is still referred');
      assert.equal(q.staff, undefined);
    },
    LINKS,
  );
  assert.equal(w.materialReads.length, 0);
});

test('the rates are unchanged for everyone when no construction is passed (calculateQuote and evaluateRules)', () => {
  const ins = insurance.clean(INS_NONSTD);
  assert.deepEqual(
    insurance.calculateQuote(ins, 'United Kingdom'),
    insurance.calculateQuote(ins, 'United Kingdom', { construction: null }),
  );
  const rules = insurance.evaluateRules(ins, 'United Kingdom');
  assert.ok(rules.results.some(x => x.code === 'NON_STANDARD_CONSTRUCTION'));
  assert.equal(rules.overall, 'REFER');
});

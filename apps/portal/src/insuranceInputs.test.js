import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CALL_OFFICE,
  GUILD_PHONE,
  INSURANCE_STEPS,
  TREATMENT_OPTIONS,
  coverAction,
  demandsAndNeeds,
  effective,
  stopMessages,
  toRequest,
  visibleFields,
  visibleSteps,
  withIpt,
} from './insuranceInputs.js';

const ids = v => visibleSteps(v).map(s => s.id),
  names = v => visibleFields(v).map(f => f.name);
const SALON = { insWorking: ['insSalon'] },
  NON = { insWorking: ['insMobile'] };

test('AL-INS-025 and 075: Declarations is the step name and each cover has its own step', () => {
  assert.equal(INSURANCE_STEPS.find(s => s.id === 'declarations').title, 'Declarations');
  assert.deepEqual(ids(NON), [
    'business',
    'people',
    'standardTreatments',
    'treatments',
    'teaching',
    'equipment',
    'el',
    'declarations',
    'demands',
  ]);
  assert.deepEqual(ids({ ...SALON, insContents: 'yes' }), [
    'business',
    'people',
    'standardTreatments',
    'treatments',
    'teaching',
    'el',
    'contents',
    'money',
    'buildings',
    'bi',
    'propertyAway',
    'declarations',
    'demands',
  ]);
});
test('AL-INS-026 to 038: declarations are statements, answered I agree or I do not agree, and agreeing is the answer the function expects', () => {
  const decl = INSURANCE_STEPS.find(s => s.id === 'declarations').fields.filter(f => f.name.startsWith('insDecl'));
  assert.equal(decl.length, 7);
  assert.equal(
    decl[0].label,
    'I have not made any claims in the past 5 years and I have never had any claims for any laser or IPL treatments.',
  );
  assert.equal(
    decl[6].label,
    'I do not conduct any business or have clients outside of the United Kingdom of Great Britain and Northern Ireland, the Channel Islands or Isle of Man.',
  );
  const agreed = Object.fromEntries(decl.map(f => [f.name, 'agree']));
  assert.deepEqual(toRequest({ ...NON, ...agreed }).insDeclarations, ['no', 'no', 'no', 'no', 'no', 'yes', 'yes']);
  assert.deepEqual(toRequest({ ...NON, insDecl1: 'disagree', insDecl6: 'disagree' }).insDeclarations, [
    'yes',
    '',
    '',
    '',
    '',
    'no',
    '',
  ]);
  const ethics = INSURANCE_STEPS.flatMap(s => s.fields).find(f => f.name === 'insEthicsAccepted');
  assert.ok(ethics.links['Beauty Guild Code of Ethics'].startsWith('https://'));
  assert.equal(
    INSURANCE_STEPS.flatMap(s => s.fields).find(f => f.name === 'insNonAdvisedAccepted').label,
    'I understand that the sale is non-advised and that no personal recommendation has been made.',
  );
});
test('AL-INS-037 and 046: the demands and needs statement lists only the covers chosen', () => {
  assert.deepEqual(demandsAndNeeds(NON).items, ['Public, Products and Professional Treatment liability risks']);
  assert.deepEqual(
    demandsAndNeeds({
      ...NON,
      insNonSalonEL: 'yes',
      insNonSalonELTier: '3',
      insEquipmentTier: '10000',
      insTreatmentExtensions: ['spmu'],
      insTeachingCover: 'standard',
    }).items,
    [
      'Public, Products and Professional Treatment liability risks',
      'Employers Liability covering up to 3 employees',
      'Business Equipment up to £10,000.00',
    ],
  );
  assert.deepEqual(
    demandsAndNeeds({
      ...SALON,
      insSalonEL: 'yes',
      insContents: 'yes',
      insStock: '400',
      insComputers: '200',
      insMoneyCover: 'yes',
      insBuildingsCover: 'yes',
      insBiCover: 'yes',
      insPropertyAwayCover: 'yes',
    }).items,
    [
      'Public, Products and Professional Treatment liability risks',
      'Employers Liability',
      'Contents up to £600.00',
      'Money Cover',
      'Buildings Cover',
      'Business Interruption Cover',
      'Property Away and in Transit Cover',
    ],
  );
  assert.ok(
    demandsAndNeeds(NON).intro.startsWith(
      'I understand that this product meets the demands and needs of a business in the hair or beauty industry',
    ),
  );
});
test('AL-INS-043: turnover is three bands and is sent as the band limit the function rates on', () => {
  const f = INSURANCE_STEPS[0].fields.find(x => x.name === 'insTurnover');
  assert.deepEqual(
    f.options.map(o => o.label),
    ['£0–£100,000', '£100,001–£175,000', '£175,001–£250,000'],
  );
  assert.equal(f.type, 'radio');
  assert.equal(toRequest({ ...SALON, insTurnover: '175000' }).insTurnover, 175000);
  assert.equal(toRequest(NON).insTurnover, undefined);
  assert.ok(f.info.join(' ').includes('call the office on ' + GUILD_PHONE));
});
test('AL-INS-044 and 049: wage roll is a yes/no for a salon, and the figure is only asked with Employers Liability', () => {
  assert.ok(names(SALON).includes('insWageRollOver125k'));
  assert.ok(!names(SALON).includes('insWageRoll'));
  assert.ok(!names(NON).includes('insWageRollOver125k'));
  assert.ok(names({ ...SALON, insSalonEL: 'yes' }).includes('insWageRoll'));
  assert.deepEqual(stopMessages({ ...SALON, insWageRollOver125k: 'yes' }), [CALL_OFFICE]);
  assert.deepEqual(stopMessages({ ...SALON, insWageRollOver125k: 'no' }), []);
  assert.deepEqual(stopMessages({ ...SALON, insSalonEL: 'yes', insWageRoll: '125001' }), [
    'Gross Annual Wage Roll cannot exceed £125,000. Please call our office on ' +
      GUILD_PHONE +
      ' for further assistance.',
  ]);
  assert.deepEqual(stopMessages({ ...SALON, insSalonEL: 'yes', insWageRoll: '125000' }), []);
  const r = toRequest({ ...SALON, insWageRollOver125k: 'no', insSalonEL: 'yes', insWageRoll: '60000' });
  assert.equal(r.insWageRollOver125k, 'no');
  assert.equal(r.insWageRoll, 60000);
  assert.equal(toRequest({ ...SALON, insWageRollOver125k: 'no', insWageRoll: '60000' }).insWageRoll, undefined);
});
test('AL-INS-073: the £10,000 single item limit is wording on the page, not a question or a block', () => {
  const v = { ...SALON, insContents: 'yes', insPropertyAwayCover: 'yes' };
  assert.ok(!names(v).includes('insPropertyAwayMaxItem'));
  assert.equal(stopMessages({ ...v, insPropertyAwayMaxItem: '50000' }).length, 0);
  const cover = visibleFields(v).find(f => f.name === 'insPropertyAwayCover');
  assert.ok(cover.yesNote.includes('The value of any single item to be insured cannot exceed £10,000'));
});
test('AL-INS-008 and 009: treatment and teaching prices show with IPT, and additional teaching needs an additional treatment', () => {
  assert.deepEqual(
    TREATMENT_OPTIONS.map(o => o.price),
    ['£33.60', '£200.76', '£15.85', '£200.76', '£200.76'],
  );
  assert.equal(withIpt(75), '£84.00');
  assert.equal(withIpt(150), '£168.00');
  const teaching = INSURANCE_STEPS.find(s => s.id === 'teaching').fields[0];
  assert.deepEqual(teaching.options.map(o => o.price).filter(Boolean), ['£84.00', '£168.00']);
  assert.ok(teaching.options.every(o => o.value === 'none' || o.info));
  assert.equal(teaching.optionWhen.additional({ insTreatmentExtensions: [] }), false);
  assert.equal(teaching.optionWhen.additional({ insTreatmentExtensions: ['spmu'] }), true);
  assert.equal(effective({ insTeachingCover: 'additional' }).insTeachingCover, '');
  assert.equal(toRequest({ ...NON, insTeachingCover: 'additional' }).insTeachingCover, '');
  assert.equal(
    toRequest({ ...NON, insTeachingCover: 'additional', insTreatmentExtensions: ['spmu'] }).insTeachingCover,
    'additional',
  );
});
test('AL-INS-012 and 020: the equipment and Employers Liability dropdowns do not show prices', () => {
  const sel = n => INSURANCE_STEPS.flatMap(s => s.fields).find(f => f.name === n);
  for (const o of [...sel('insEquipmentTier').options, ...sel('insNonSalonELTier').options])
    assert.ok(!/£\d+\.\d\d|premium|per /i.test(o.label), o.label);
});
test('R3-13: Employers Liability for non-salon is one radio field with a "Not Required" option, paired onto the Yes/No flag the pricing reads', () => {
  const f = INSURANCE_STEPS.flatMap(s => s.fields).find(x => x.name === 'insNonSalonELTier');
  assert.equal(f.type, 'radio');
  assert.equal(f.when(NON), true);
  assert.equal(f.when(SALON), false);
  assert.deepEqual(f.options, [
    { value: '1', label: 'Up to 1 Employee' },
    { value: '3', label: 'Up to 3 Employees' },
    { value: '5', label: 'Up to 5 Employees' },
    { value: 'none', label: 'Not Required' },
  ]);
  assert.equal(f.pairField, 'insNonSalonEL');
  assert.equal(f.pairValue('none'), 'no');
  assert.equal(f.pairValue('1'), 'yes');
  assert.equal(f.pairValue('5'), 'yes');
  assert.ok(!INSURANCE_STEPS.flatMap(s => s.fields).some(x => x.name === 'insNonSalonEL'));
});
test('AL-INS-013 and 058: standard construction is defined wherever it is asked', () => {
  const asked = INSURANCE_STEPS.flatMap(s => s.fields).filter(f => f.name === 'insStandardConstruction');
  assert.equal(asked.length, 2);
  for (const f of asked) assert.ok(f.info[0].startsWith('Standard construction is built of brick, stone or concrete'));
});
test('AL-INS-051 and 060: property questions and the flat roof wording', () => {
  const f = n => INSURANCE_STEPS.find(s => s.id === 'contents').fields.find(x => x.name === n);
  assert.equal(
    f('insFloodHistory').label,
    'Are you aware that the address or property has suffered previously from flooding?',
  );
  assert.equal(
    f('insSubsidenceHistory').label,
    'Are you aware that the address or property has suffered previously from subsidence?',
  );
  assert.equal(f('insBasement').label, 'Does the property have a basement?');
  assert.equal(f('insFlatRoof').label, 'Is your premises constructed with a flat roof?');
  assert.equal(
    f('insFlatRoof').yesNote[0],
    'We will not make any payment for damage caused by any deficiency of a flat roof unless:',
  );
  assert.deepEqual(f('insFlatRoof').yesNote[1].list, [
    'the roof is inspected once every 2 years by a competent person; and',
    'any defects are rectified within 14 days.',
  ]);
});
test('AL-INS-005 and 024: employing staff is a yes/no with the employment status pop-up and a limit of five including the policy holder', () => {
  const q = INSURANCE_STEPS.find(s => s.id === 'people').fields;
  assert.equal(
    q[0].label,
    'Do you employ staff or engage subcontractors on a full time, part time or "as and when needed" basis?',
  );
  assert.equal(q[0].info[2].href, 'https://www.gov.uk/guidance/check-employment-status-for-tax');
  assert.equal(q[1].max, 4);
  assert.equal(
    q[1].hint,
    'This policy covers a maximum of 5 including the policy holder. If you would like to add more employees, contact the office on 01332 224830.',
  );
});
test('AL-INS-004: the quote summary can edit or remove a cover', () => {
  const v = {
    ...SALON,
    insContents: 'yes',
    insSalonEL: 'yes',
    insTreatmentExtensions: ['spmu', 'dermaplaning'],
    insTeachingCover: 'standard',
    insNamedPeopleCover: 'yes',
    insNamedPeople: [
      { type: 'employee', firstName: 'Ada', lastName: 'Lee' },
      { type: 'subcontractor', firstName: 'Bo', lastName: 'Ng' },
    ],
  };
  assert.deepEqual(coverAction('Insurance - Contents', v).remove(), {
    insContents: 'no',
    insMoneyCover: 'no',
    insBuildingsCover: 'no',
    insBiCover: 'no',
    insPropertyAwayCover: 'no',
  });
  assert.equal(coverAction('Insurance - Contents', v).section, 'contents');
  assert.deepEqual(coverAction("Insurance - Employers' Liability", v).remove(), { insSalonEL: 'no' });
  assert.deepEqual(coverAction("Insurance - Employers' Liability", NON).remove(), { insNonSalonEL: 'no' });
  assert.deepEqual(coverAction('Insurance - Dermaplaning', v).remove(), { insTreatmentExtensions: ['spmu'] });
  assert.deepEqual(coverAction('Insurance - Teaching + Student Cover', v).remove(), { insTeachingCover: 'none' });
  assert.deepEqual(
    coverAction('Insurance - Named subcontractor cover (Bo Ng)', v)
      .remove()
      .insNamedPeople.map(p => p.firstName),
    ['Ada'],
  );
  assert.equal(coverAction('Insurance - Medical Malpractice', v).remove, undefined);
  assert.equal(coverAction('Insurance Premium Tax (12%)', v), null);
});
test('the cover wording the customer gave is on screen, with policy documents named', () => {
  const text = JSON.stringify(INSURANCE_STEPS) + JSON.stringify(INSURANCE_STEPS.find(s => s.id === 'el').intro(SALON));
  for (const s of [
    "Employers' Liability covers the compensation and legal costs",
    'This covers all forms of money such as cash',
    'Covers damage to your building, including rebuilding it',
    "This covers the reduction in turnover if you can't trade",
    'Property away and in transit insurance protects you',
    'You must provide a fair presentation of the risk',
    'Select this level of cover if you are only teaching treatments',
  ])
    assert.ok(text.includes(s), s);
  assert.ok(!text.includes('Fixed premium'));
  assert.ok(!text.includes('Contents unlocks'));
  assert.ok(!/—/.test(text));
});
test('Money, Buildings, Business Interruption and Property Away are only offered with Contents cover', () => {
  const later = ['money', 'buildings', 'bi', 'propertyAway'];
  const withoutContents = visibleSteps({ ...SALON }).map(s => s.id);
  assert.ok(!later.some(id => withoutContents.includes(id)));
  assert.ok(withoutContents.includes('contents'));
  const withContents = visibleSteps({ ...SALON, insContents: 'yes' }).map(s => s.id);
  assert.ok(later.every(id => withContents.includes(id)));
  // A stale yes from before Contents was taken off is not sent.
  const r = toRequest({
    ...SALON,
    insContents: 'no',
    insMoneyCover: 'yes',
    insBuildingsCover: 'yes',
    insBiCover: 'yes',
    insPropertyAwayCover: 'yes',
  });
  assert.deepEqual(
    [r.insMoneyCover, r.insBuildingsCover, r.insBiCover, r.insPropertyAwayCover],
    [false, false, false, false],
  );
  assert.equal(toRequest({ ...SALON, insContents: 'yes', insMoneyCover: 'yes' }).insMoneyCover, true);
});

const STOP_TEXT = what => what + ' Please call our office on ' + GUILD_PHONE + ' for further assistance.';
test('limits stop the journey with the Guild wording, and no limit message shows at the limit', () => {
  const salon = { ...SALON, insContents: 'yes' };
  assert.deepEqual(stopMessages({ ...salon, insSalonCount: '3' }), []);
  assert.equal(stopMessages({ ...salon, insSalonCount: '4' }).length, 1);
  assert.match(stopMessages({ ...salon, insSalonCount: '4' })[0], /unable to offer you a quote for insurance/);
  const big = { ...salon, insComputers: '100000', insEquipment: '100000', insStock: '50001' };
  assert.deepEqual(stopMessages(big), [STOP_TEXT('Total sum insured for contents cover cannot exceed £250,000.')]);
  assert.deepEqual(stopMessages({ ...big, insStock: '50000' }), []);
  const bld = { ...salon, insBuildingsCover: 'yes', insBuildingsSI: '400000', insFixturesSI: '100001' };
  assert.deepEqual(stopMessages(bld), [STOP_TEXT('Total sum insured for buildings cover cannot exceed £500,000.')]);
  assert.deepEqual(stopMessages({ ...bld, insFixturesSI: '100000' }), []);
  const bi = { ...salon, insBiCover: 'yes', insBiIncome: '250000', insBiDebtsCover: 'yes', insBiDebts: '50001' };
  assert.deepEqual(stopMessages(bi), [
    STOP_TEXT('Total sum insured for business interruption cover cannot exceed £300,000.'),
  ]);
  assert.deepEqual(stopMessages({ ...bi, insBiDebts: '50000' }), []);
  assert.deepEqual(
    stopMessages({ ...bi, insBiDebtsCover: 'no', insBiDebts: '90000' }),
    [],
    'debts only count when asked',
  );
  const away = { ...salon, insPropertyAwayCover: 'yes', insPropertyAwaySI: '25001' };
  assert.deepEqual(stopMessages(away), [
    STOP_TEXT('Total sum insured for property away and in transit cover cannot exceed £25,000.'),
  ]);
  assert.deepEqual(stopMessages({ ...away, insPropertyAwaySI: '25000' }), []);
  assert.deepEqual(stopMessages({ ...salon, insBuildingsCover: 'yes', insBuildingsSubsidenceDeclaration: 'no' }), [
    CALL_OFFICE,
  ]);
});
test('the outstanding debts question is for the screen only: the amount is what is sent', () => {
  const v = { ...SALON, insContents: 'yes', insBiCover: 'yes', insBiIncome: '10000' };
  assert.ok(names(v).includes('insBiDebtsCover'));
  assert.ok(!names(v).includes('insBiDebts'));
  assert.ok(names({ ...v, insBiDebtsCover: 'yes' }).includes('insBiDebts'));
  const r = toRequest({ ...v, insBiDebtsCover: 'yes', insBiDebts: '5000' });
  assert.equal(r.insBiDebts, 5000);
  assert.equal(Object.hasOwn(r, 'insBiDebtsCover'), false);
});
test('the two treatment questions sit under Treatments we cover and must both be Yes', () => {
  const step = INSURANCE_STEPS.find(s => s.id === 'standardTreatments');
  assert.deepEqual(
    step.fields.map(f => f.name),
    ['insQualifiedForTreatments', 'insPatchTesting'],
  );
  assert.ok(step.fields.every(f => f.mustBe === 'yes'));
  assert.deepEqual(
    INSURANCE_STEPS.find(s => s.id === 'treatments').fields.map(f => f.name),
    ['insTreatmentExtensions'],
  );
  assert.ok(
    TREATMENT_OPTIONS.every(o => o.wording[0].length > 50),
    'each advanced treatment carries its wording',
  );
});
test('business equipment is a list of levels with Not required last, and is still sent as a number', () => {
  const f = visibleFields(NON).find(x => x.name === 'insEquipmentTier');
  assert.equal(f.type, 'radio');
  assert.equal(f.options.at(-1).label, 'Not required');
  assert.equal(toRequest({ ...NON, insEquipmentTier: '10000' }).insEquipmentTier, 10000);
  assert.equal(toRequest({ ...NON, insEquipmentTier: '0' }).insEquipmentTier, 0);
});
test('the maximum of 5 note shows only when four people are listed', () => {
  const f = visibleFields({ ...NON, insNamedPeopleCover: 'yes' }).find(x => x.name === 'insNamedPeople');
  assert.equal(f.hintWhen([{}, {}, {}]), false);
  assert.equal(f.hintWhen([{}, {}, {}, {}]), true);
});
test('P6: non-salon wording says how many employees EL covers and Business Equipment, never Contents', () => {
  const items = tier =>
    demandsAndNeeds({ ...NON, insNonSalonEL: 'yes', insNonSalonELTier: tier, insEquipmentTier: '5000' }).items;
  assert.ok(items('1').includes('Employers Liability covering up to 1 employee'));
  assert.ok(items('5').includes('Employers Liability covering up to 5 employees'));
  assert.ok(items('5').every(i => !i.startsWith('Contents')));
  // No tier known (a change to an existing policy): no number is invented.
  assert.ok(demandsAndNeeds({ ...NON, insNonSalonEL: 'yes' }).items.includes('Employers Liability'));
  // Salons are unchanged: their Contents cover is real Contents.
  assert.ok(
    demandsAndNeeds({ ...SALON, insSalonEL: 'yes', insContents: 'yes', insStock: '100' }).items.includes(
      'Employers Liability',
    ),
  );
});

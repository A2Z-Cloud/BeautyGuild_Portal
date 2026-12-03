'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ENDORSEMENTS,
  THRESHOLD,
  evaluateFloodSubsidenceRules,
  requiredFloodSubsidenceChecks,
} = require('../src/floodSubsidenceRenewalRules');

const base = overrides => ({
  contentsSelected: true,
  businessType: 'new_business',
  floodHistory: 'no',
  basement: 'no',
  subsidenceHistory: 'no',
  postcodeChecksSupported: true,
  totals: { contents: 0, buildings: 0, businessInterruption: 0 },
  postcodeResults: { flood: 'clear', subsidence: 'clear' },
  ...overrides,
});
const evaluate = overrides => evaluateFloodSubsidenceRules(base(overrides));
const codes = result => result.referrals.map(item => item.code);

test('exports the £50,000 threshold and exact endorsement wording', () => {
  assert.equal(THRESHOLD, 50000);
  assert.equal(ENDORSEMENTS.flood.code, '4447');
  assert.match(ENDORSEMENTS.flood.wording, /damage caused by flood\.$/);
  assert.equal(ENDORSEMENTS.subsidence.code, '4448');
  assert.match(ENDORSEMENTS.subsidence.wording, /damage caused by subsidence\.$/);
});

test('T1: £40,000 with no history is clear and runs no postcode checks', () => {
  const result = evaluate({ totals: { contents: 40000 } });
  assert.equal(result.decision, 'clear');
  assert.deepEqual(result.checks, {
    basementRequired: false,
    floodPostcodeRequired: false,
    subsidencePostcodeRequired: false,
  });
});

test('T2: new flood history without a basement applies endorsement 4447', () => {
  const result = evaluate({ floodHistory: 'yes' });
  assert.equal(result.decision, 'endorse');
  assert.deepEqual(result.endorsements, [ENDORSEMENTS.flood]);
  assert.equal(result.checks.basementRequired, true);
});

test('T3: flood history with a basement refers', () => {
  const result = evaluate({ floodHistory: 'yes', basement: 'yes' });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_HISTORY_WITH_BASEMENT']);
  assert.deepEqual(result.endorsements, []);
});

test('T4: flood history on renewal refers even without a basement', () => {
  const result = evaluate({ businessType: 'renewal', floodHistory: 'yes' });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_HISTORY_RENEWAL']);
});

test('T4: a renewal with flood history refers without a basement answer', () => {
  const input = base({ businessType: 'renewal', floodHistory: 'yes', totals: { contents: 60000 } });
  delete input.basement;
  const result = evaluateFloodSubsidenceRules(input);
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_HISTORY_RENEWAL']);
  assert.equal(result.checks.basementRequired, false);
  assert.equal(result.checks.floodPostcodeRequired, false);
  assert.deepEqual(requiredFloodSubsidenceChecks(input), {
    basementRequired: false,
    floodPostcodeRequired: false,
    subsidencePostcodeRequired: false,
  });
});

test('a renewal without flood history still needs the basement answer over the threshold', () => {
  const input = base({ businessType: 'renewal', totals: { contents: 60000 } });
  delete input.basement;
  assert.throws(() => evaluateFloodSubsidenceRules(input), /basement/);
});

test('T5: new subsidence history applies endorsement 4448', () => {
  const result = evaluate({ subsidenceHistory: 'yes' });
  assert.equal(result.decision, 'endorse');
  assert.deepEqual(result.endorsements, [ENDORSEMENTS.subsidence]);
});

test('T6: subsidence history on renewal refers', () => {
  const result = evaluate({ businessType: 'renewal', subsidenceHistory: 'yes' });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['SUBSIDENCE_HISTORY_RENEWAL']);
});

test('T7: flood total over £50,000 with a basement refers before a postcode check', () => {
  const result = evaluate({
    totals: { contents: 20000, buildings: 20000, businessInterruption: 20000 },
    basement: 'yes',
  });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_THRESHOLD_WITH_BASEMENT']);
  assert.equal(result.checks.floodPostcodeRequired, false);
});

test('T8: a listed flood postcode refers when the flood total is over £50,000', () => {
  const result = evaluate({ totals: { contents: 60000 }, postcodeResults: { flood: 'listed' } });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_POSTCODE_LISTED']);
  assert.equal(result.checks.floodPostcodeRequired, true);
});

test('T9: clear postcode results carry on when both totals are over £50,000', () => {
  const result = evaluate({
    totals: { contents: 10000, buildings: 30000, businessInterruption: 30000 },
    postcodeResults: { flood: 'clear', subsidence: 'clear' },
  });
  assert.equal(result.decision, 'clear');
  assert.equal(result.checks.floodPostcodeRequired, true);
  assert.equal(result.checks.subsidencePostcodeRequired, true);
});

test('K8 can determine which postcode checks to run before supplying their results', () => {
  assert.deepEqual(
    requiredFloodSubsidenceChecks(
      base({ totals: { contents: 10000, buildings: 30000, businessInterruption: 30000 }, postcodeResults: undefined }),
    ),
    { basementRequired: true, floodPostcodeRequired: true, subsidencePostcodeRequired: true },
  );
  assert.deepEqual(
    requiredFloodSubsidenceChecks(base({ totals: { contents: 60000 }, basement: 'yes', postcodeResults: undefined })),
    { basementRequired: true, floodPostcodeRequired: false, subsidencePostcodeRequired: false },
  );
});

test('T10: £60,000 of contents alone does not trigger a subsidence postcode check', () => {
  const result = evaluate({ totals: { contents: 60000 }, postcodeResults: { flood: 'clear' } });
  assert.equal(result.decision, 'clear');
  assert.equal(result.totals.flood, 60000);
  assert.equal(result.totals.subsidence, 0);
  assert.equal(result.checks.subsidencePostcodeRequired, false);
});

test('T11: a listed subsidence postcode refers when buildings and BI exceed £50,000', () => {
  const result = evaluate({
    totals: { buildings: 30000, businessInterruption: 30000 },
    postcodeResults: { flood: 'clear', subsidence: 'listed' },
  });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['SUBSIDENCE_POSTCODE_LISTED']);
});

test('T12: Channel Islands and Isle of Man skip postcode checks but keep history rules', () => {
  const clear = evaluate({ totals: { contents: 60000 }, postcodeChecksSupported: false });
  assert.equal(clear.decision, 'clear');
  assert.equal(clear.postcodeChecksSkipped, true);
  assert.equal(clear.checks.floodPostcodeRequired, false);

  const endorsed = evaluate({ postcodeChecksSupported: false, subsidenceHistory: 'yes' });
  assert.equal(endorsed.decision, 'endorse');
  assert.deepEqual(endorsed.endorsements, [ENDORSEMENTS.subsidence]);
  assert.equal(endorsed.postcodeChecksSkipped, false);
});

test('T13: an unavailable required postcode check fails closed to referral', () => {
  const result = evaluate({ totals: { contents: 60000 }, postcodeResults: { flood: 'unavailable' } });
  assert.equal(result.decision, 'refer');
  assert.deepEqual(codes(result), ['FLOOD_POSTCODE_UNAVAILABLE']);
});

test('T14: no contents means no questions, endorsements, referrals or postcode checks', () => {
  const result = evaluateFloodSubsidenceRules({
    contentsSelected: false,
    businessType: 'new_business',
    floodHistory: 'yes',
    basement: 'yes',
    subsidenceHistory: 'yes',
    totals: { contents: 100000, buildings: 100000, businessInterruption: 100000 },
  });
  assert.equal(result.decision, 'clear');
  assert.deepEqual(result.checks, {
    basementRequired: false,
    floodPostcodeRequired: false,
    subsidencePostcodeRequired: false,
  });
});

test('T15: a renewal whose postcode is newly on a list refers', () => {
  const flood = evaluate({
    businessType: 'renewal',
    totals: { contents: 60000 },
    postcodeResults: { flood: 'listed', subsidence: 'clear' },
  });
  assert.equal(flood.decision, 'refer');
  assert.deepEqual(codes(flood), ['FLOOD_POSTCODE_LISTED']);

  const subsidence = evaluate({
    businessType: 'renewal',
    totals: { buildings: 30000, businessInterruption: 30000 },
    postcodeResults: { flood: 'clear', subsidence: 'listed' },
  });
  assert.equal(subsidence.decision, 'refer');
  assert.deepEqual(codes(subsidence), ['SUBSIDENCE_POSTCODE_LISTED']);
});

test('the threshold is strictly over £50,000 for each separately calculated total', () => {
  const result = evaluate({ totals: { contents: 50000 } });
  assert.equal(result.decision, 'clear');
  assert.equal(result.checks.floodPostcodeRequired, false);
});

test('invalid or missing required answers and postcode outcomes are rejected', () => {
  assert.throws(() => evaluate({ floodHistory: '' }), /floodHistory/);
  assert.throws(() => evaluate({ totals: { contents: 60000 }, postcodeResults: {} }), /postcodeResults\.flood/);
  assert.throws(() => evaluate({ businessType: 'quote' }), /businessType/);
});

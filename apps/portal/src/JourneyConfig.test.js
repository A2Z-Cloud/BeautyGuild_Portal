import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCREDITATION_COUNTRIES, COUNTRY_OPTIONS, MEMBERSHIP_COUNTRY_OPTIONS } from './JourneyConfig.js';

test('MEMBERSHIP_COUNTRY_OPTIONS drops "Other" and keeps every named territory; ACCREDITATION_COUNTRIES keeps "Other"', () => {
  assert.ok(COUNTRY_OPTIONS.includes('Gibraltar'));
  assert.ok(COUNTRY_OPTIONS.includes('Other'));
  assert.ok(!MEMBERSHIP_COUNTRY_OPTIONS.includes('Other'));
  assert.ok(MEMBERSHIP_COUNTRY_OPTIONS.includes('Gibraltar'));
  assert.ok(MEMBERSHIP_COUNTRY_OPTIONS.includes('United Kingdom'));
  assert.equal(MEMBERSHIP_COUNTRY_OPTIONS.length, COUNTRY_OPTIONS.length - 1);
  assert.ok(
    ACCREDITATION_COUNTRIES.includes('Other'),
    'accreditation keeps "Other" for an unlisted training centre country',
  );
});

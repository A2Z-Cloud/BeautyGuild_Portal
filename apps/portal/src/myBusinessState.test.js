import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as client from './businessListingRules.js';
import {
  businessRedirect,
  listingLevelText,
  listingProblem,
  saveErrorMessage,
  shouldLoadBusinesses,
  SOCIAL_MESSAGE,
  withCreatedListing,
} from './myBusinessState.js';

const require = createRequire(import.meta.url);
const server = require('../functions/beauty_guild_api/src/businessListingRules.js');

test('switched off: redirect home and read nothing', () => {
  assert.equal(businessRedirect(false), '/');
  assert.equal(shouldLoadBusinesses(false), false);
  assert.equal(shouldLoadBusinesses(undefined), false);
  assert.equal(businessRedirect(true), null);
  assert.equal(shouldLoadBusinesses(true), true);
});

test('Instagram and Facebook: the client and server rules agree', () => {
  const samples = [
    '',
    '@studio.a',
    'studio_a',
    'https://www.instagram.com/studio.a',
    'https://facebook.com/studioa',
    'javascript:alert(1)',
    'http://instagram.com/studio',
    'https://instagram.com.evil.example/x',
    'data:text/html,hi',
    'studio a',
    'x'.repeat(201),
  ];
  for (const value of samples)
    for (const network of ['instagram', 'facebook'])
      assert.equal(client.validSocial(value, network), server.validSocial(value, network), network + ' ' + value);
  for (const key of ['ABOUT_MAX', 'AREAS_MAX', 'NAME_MIN', 'NAME_MAX', 'EMAIL_MAX', 'SOCIAL_MAX'])
    assert.equal(client[key], server[key], key);
  assert.equal(listingProblem({ instagram: 'javascript:alert(1)', facebook: '' }), SOCIAL_MESSAGE);
  assert.equal(listingProblem({ instagram: '@studio', facebook: 'https://facebook.com/studio' }), '');
});

test('save errors show our own 409 and 422 wording, never other server text', () => {
  const lapsed = {
    status: 409,
    message: 'Your registration is not current, so your business details cannot be changed.',
  };
  assert.equal(saveErrorMessage(lapsed), lapsed.message);
  assert.equal(saveErrorMessage({ status: 422, message: SOCIAL_MESSAGE }), SOCIAL_MESSAGE);
  assert.equal(saveErrorMessage({ status: 502, message: 'CRM detail' }), 'We could not save your business details.');
  assert.equal(saveErrorMessage(undefined), 'We could not save your business details.');
});

test('listing level uses UK dates', () => {
  assert.equal(listingLevelText({ level: 'Simple' }), 'Simple listing');
  assert.equal(
    listingLevelText({ level: 'Enhanced', enhancedUntil: '2027-12-03' }),
    'Enhanced listing until 3 Dec 2027',
  );
});

test('a listing the CRM search has not indexed yet is added from the save answer, once', () => {
  const created = { id: '55', listing: { id: '55', name: 'R3 Test Salon' } };
  assert.deepEqual(withCreatedListing([], created), [created.listing]);
  assert.deepEqual(withCreatedListing([created.listing], created), [created.listing]);
  assert.deepEqual(withCreatedListing([{ id: '1' }], null), [{ id: '1' }]);
  assert.deepEqual(withCreatedListing(undefined, { id: '55' }), []);
});

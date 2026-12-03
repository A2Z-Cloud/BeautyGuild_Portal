'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { territoryOf, offersFullJourney } = require('../src/territory');

test('territoryOf: uk, ci, iom, gi and international, in any case', () => {
  const cases = [
    ['', 'uk'],
    ['United Kingdom', 'uk'],
    ['uk', 'uk'],
    ['Great Britain', 'uk'],
    ['England', 'uk'],
    ['scotland', 'uk'],
    ['Wales', 'uk'],
    ['Northern Ireland', 'uk'],
    ['Jersey', 'ci'],
    ['Guernsey', 'ci'],
    ['Channel Islands', 'ci'],
    ['Isle of Man', 'iom'],
    ['Gibraltar', 'gi'],
    ['France', 'international'],
    ['Ireland', 'international'],
    ['Other', 'international'],
  ];
  for (const [country, expected] of cases) assert.equal(territoryOf(country), expected, country);
});

test('offersFullJourney: uk, ci and iom only (decisions D3, D4, D7)', () => {
  for (const t of ['uk', 'ci', 'iom']) assert.equal(offersFullJourney(t), true, t);
  for (const t of ['gi', 'international']) assert.equal(offersFullJourney(t), false, t);
});

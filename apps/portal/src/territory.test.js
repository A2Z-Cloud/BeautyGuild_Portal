import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { hasFullJourney, offersFullJourney, territoryOf } from './territory.js';

const require = createRequire(import.meta.url);
const server = require('../functions/beauty_guild_api/src/territory.js');

test('territoryOf: uk, ci, iom, gi and international, in any case, agreeing with the server copy', () => {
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
  for (const [country, expected] of cases) {
    assert.equal(territoryOf(country), expected, country);
    assert.equal(server.territoryOf(country), expected, country);
  }
});

test('offersFullJourney: uk, ci and iom only (decisions D3, D4, D7), client and server agree', () => {
  for (const t of ['uk', 'ci', 'iom']) {
    assert.equal(offersFullJourney(t), true, t);
    assert.equal(server.offersFullJourney(t), true, t);
  }
  for (const t of ['gi', 'international']) {
    assert.equal(offersFullJourney(t), false, t);
    assert.equal(server.offersFullJourney(t), false, t);
  }
});

test('hasFullJourney goes straight from the country the member typed', () => {
  assert.equal(hasFullJourney('Isle of Man'), true);
  assert.equal(hasFullJourney('Gibraltar'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CONSENT_TEXT_VERSION, OPT_OUT_TEXT, optOutTextFor } from './autoRenewText.js';

const require = createRequire(import.meta.url);
const server = require('../functions/beauty_guild_api/src/autoRenewText.js');

test('the opt-out wording and its version are the same text on both sides', () => {
  assert.equal(CONSENT_TEXT_VERSION, server.CONSENT_TEXT_VERSION);
  assert.deepEqual(OPT_OUT_TEXT, server.OPT_OUT_TEXT);
});

test('optOutTextFor picks the right one of the four variants (auto-renewals-spec.md, section 10 item 1)', () => {
  for (const service of ['membership', 'insurance'])
    for (const billing of ['annual', 'monthly']) {
      const text = optOutTextFor(service, billing);
      assert.equal(text, server.optOutTextFor(service, billing));
      assert.ok(text.toLowerCase().includes(service === 'membership' ? 'membership' : 'policy'), service);
    }
  // Anything other than 'monthly' reads as annual, matching how billing fields default elsewhere in the portal.
  assert.equal(optOutTextFor('membership', ''), optOutTextFor('membership', 'annual'));
});

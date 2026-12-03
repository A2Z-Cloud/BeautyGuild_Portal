import test from 'node:test';
import assert from 'node:assert/strict';
import { signupRedirectUrl } from './catalystAuth.js';

test('sign-up redirects back to each supported application route', () => {
  for (const route of [
    '/membership/new',
    '/insurance/new',
    '/accreditation/new',
    '/membership/buy',
    '/insurance/buy',
  ]) {
    assert.equal(signupRedirectUrl(route, 'https://portal.example.test', '/'), 'https://portal.example.test/#' + route);
  }
  assert.equal(
    signupRedirectUrl('/accreditation/new', 'https://portal.example.test', '/portal/'),
    'https://portal.example.test/portal/#/accreditation/new',
  );
});

test('sign-up redirect rejects external, malformed and unrelated routes', () => {
  for (const route of ['https://evil.example', '//evil.example', '/records', '/membership/buy?next=evil', ''])
    assert.equal(signupRedirectUrl(route, 'https://portal.example.test', '/'), 'https://portal.example.test/#/');
});

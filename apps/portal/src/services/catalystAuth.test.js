import test from 'node:test';
import assert from 'node:assert/strict';
import { signupRedirectUrl } from './catalystAuth.js';
import { RETURN_ROUTES, signupCopy, validReturn } from '../returnRoutes.js';

test('sign-up redirects back to each supported application route', () => {
  assert.deepEqual(
    [...RETURN_ROUTES],
    ['/membership/new', '/insurance/new', '/accreditation/new', '/membership/buy', '/insurance/buy'],
  );
  for (const route of RETURN_ROUTES)
    assert.equal(signupRedirectUrl(route, 'https://portal.example.test', '/'), 'https://portal.example.test/#' + route);
  assert.equal(
    signupRedirectUrl('/accreditation/new', 'https://portal.example.test', '/portal/'),
    'https://portal.example.test/portal/#/accreditation/new',
  );
});

test('sign-up redirect rejects external, malformed and unrelated routes', () => {
  for (const route of ['https://evil.example', '//evil.example', '/records', '/membership/buy?next=evil', '', null])
    assert.equal(signupRedirectUrl(route, 'https://portal.example.test', '/'), 'https://portal.example.test/#/');
});

test('the account pages and the sign-up redirect share one return list', () => {
  for (const route of RETURN_ROUTES) assert.equal(validReturn(route), route);
  for (const route of ['/records', 'https://evil.example', undefined]) assert.equal(validReturn(route), '/');
});

test('switch off: the original sign-up copy, whatever the return route', () => {
  for (const route of ['/', '/accreditation/new']) {
    const copy = signupCopy(route, false);
    assert.equal(copy.intro, 'We will email you a link to finish setting up your account.');
    assert.equal(copy.done, 'Thank you. Check your email for a link to finish setting up your account.');
  }
});

test('switch on: only an application route promises to return to the application', () => {
  for (const route of RETURN_ROUTES) assert.match(signupCopy(route, true).done, /bring you back to your application/);
  for (const route of ['/', '/records', undefined]) assert.doesNotMatch(signupCopy(route, true).done, /application/);
});

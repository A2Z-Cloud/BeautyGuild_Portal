import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activationFailure,
  registrationRedirect,
  registrationView,
  shouldLoadRegistration,
} from './registrationState.js';

const eligible = { canActivate: true, membershipId: '11', insuranceInForce: true, reason: null };

test('switched off: redirect home and read nothing', () => {
  assert.equal(registrationRedirect(false), '/');
  assert.equal(shouldLoadRegistration(false), false);
  assert.equal(shouldLoadRegistration(undefined), false);
  assert.equal(registrationRedirect(true), null);
  assert.equal(shouldLoadRegistration(true), true);
});

test('eligibility states: membership, pending evidence, ready and awaiting', () => {
  assert.equal(registrationView(null), null);
  const lapsed = {
    entry: null,
    eligibility: { canActivate: false, membershipId: null, reason: 'MEMBERSHIP_NOT_CURRENT' },
  };
  assert.equal(registrationView(lapsed).kind, 'membership');
  const quoteOnly = {
    entry: null,
    eligibility: {
      canActivate: false,
      membershipId: '11',
      insuranceInForce: false,
      reason: 'INSURANCE_EVIDENCE_PENDING',
    },
  };
  assert.equal(registrationView(quoteOnly).kind, 'pending');
  assert.equal(registrationView({ entry: null, eligibility: eligible }, { writesEnabled: true }).kind, 'ready');
  assert.equal(registrationView({ entry: null, eligibility: eligible }).kind, 'awaiting');
  // Older answers without a reason still read correctly.
  assert.equal(
    registrationView({ entry: null, eligibility: { membershipId: '11', insuranceInForce: false } }).kind,
    'pending',
  );
});

test('a refused activation shows pending evidence, not a generic failure', () => {
  const failure = activationFailure({ code: 'INSURANCE_EVIDENCE_PENDING' });
  assert.deepEqual(failure, { reason: 'INSURANCE_EVIDENCE_PENDING', error: '' });
  assert.equal(
    registrationView({ entry: null, eligibility: eligible }, { writesEnabled: true, reason: failure.reason }).kind,
    'pending',
  );
  assert.equal(activationFailure({ code: 'MEMBERSHIP_NOT_CURRENT' }).reason, 'MEMBERSHIP_NOT_CURRENT');
  assert.match(activationFailure({ code: 'HTTP_ERROR' }).error, /could not activate/);
  assert.equal(activationFailure(undefined).reason, null);
});

test('entries: UK dates, staff unpublish and a neutral note when unpublished otherwise', () => {
  const live = registrationView({ entry: { published: true, status: 'Current', endDate: '2027-12-03' } });
  assert.equal(live.kind, 'entry');
  assert.equal(live.endDate, '3 Dec 2027');
  assert.equal(live.note, '');
  const staff = registrationView({ entry: { published: false, staffUnpublished: true } });
  assert.match(staff.note, /Guild has unpublished/);
  assert.equal(staff.endDate, 'Not available yet');
  assert.equal(staff.status, 'Awaiting CRM status');
  const own = registrationView({ entry: { published: false, staffUnpublished: false } });
  assert.equal(own.title, 'Your entry is not published');
  assert.doesNotMatch(own.note, /Guild has unpublished/);
});

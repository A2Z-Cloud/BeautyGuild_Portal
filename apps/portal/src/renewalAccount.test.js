import test from 'node:test';
import assert from 'node:assert/strict';
import { autoRenewControl, preferenceLabel, renewalRows } from './renewalAccount.js';

test('renewal dates show in UK format, unknown dates stay "Not available yet"', () => {
  const rows = Object.fromEntries(
    renewalRows({ kind: 'membership', paymentFrequency: 'Annual', nextPaymentDate: '2027-01-03', termEnd: null }, null),
  );
  assert.equal(rows['Next payment date'], '3 Jan 2027');
  assert.equal(rows['Current term ends'], 'Not available yet');
  assert.equal(rows['Payment plan'], 'Annual');
  assert.equal('Instalments' in rows, false);
});

test('monthly plans list instalments and balance as not available until the K12 contract', () => {
  const rows = Object.fromEntries(
    renewalRows({ kind: 'insurance', paymentFrequency: 'Monthly', termEnd: '2027-12-03' }, null),
  );
  assert.equal(rows['Current term ends'], '3 Dec 2027');
  assert.equal(rows.Instalments, 'Not available yet');
  assert.equal(rows['Outstanding balance'], 'Not available yet');
  assert.equal(rows['Payment history'], 'Not available yet');
});

test('the preference comes from the K11 auto-renew response, unknown when that is off or missing', () => {
  assert.equal(preferenceLabel({ membership: { autoRenew: false } }, 'membership'), 'Off');
  assert.equal(preferenceLabel({ insurance: { autoRenew: true } }, 'insurance'), 'On');
  assert.equal(preferenceLabel({ membership: null }, 'membership'), 'Not available yet');
  assert.equal(preferenceLabel(null, 'insurance'), 'Not available yet');
});

test('the auto-renew control offers the opposite of the current preference and warns before turning off', () => {
  const on = autoRenewControl({ kind: 'membership' }, { membership: { autoRenew: true } });
  assert.equal(on.next, false);
  assert.equal(on.service, 'membership');
  assert.equal(on.button, 'Turn off auto-renewal');
  assert.match(on.confirm, /not cancelled/);
  const off = autoRenewControl({ kind: 'insurance' }, { insurance: { autoRenew: false } });
  assert.equal(off.next, true);
  assert.equal(off.service, 'insurance');
  assert.equal(off.confirm, null);
});

test('no auto-renew control when the preference could not be read', () => {
  assert.equal(autoRenewControl({ kind: 'membership' }, null), null);
  assert.equal(autoRenewControl({ kind: 'membership' }, { membership: null }), null);
});

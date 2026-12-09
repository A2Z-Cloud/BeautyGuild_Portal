import test from 'node:test';
import assert from 'node:assert/strict';
import { insuranceFolders, MAX_INSURANCE_FOLDERS } from './accountDocuments.js';

const rec = (id, extra = {}) => ({
  id,
  kind: 'insurance',
  title: 'Non-salon insurance',
  startDate: '2026-12-08',
  endDate: '2027-12-07',
  canPay: false,
  ...extra,
});

test('paid insurance records get a folder labelled with their period; unpaid quotes do not', () => {
  const out = insuranceFolders([rec('1'), rec('2', { canPay: true }), rec('3', { kind: 'membership' })]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, '1');
  assert.match(out[0].title, /^Non-salon insurance, .*2026.* to .*2027/);
});

test('a record without dates keeps a plain title, and bad input gives no folders', () => {
  assert.deepEqual(
    insuranceFolders([rec('1', { startDate: null, endDate: null })]).map(f => f.title),
    ['Non-salon insurance'],
  );
  assert.deepEqual(insuranceFolders(undefined), []);
  assert.deepEqual(insuranceFolders([null, {}]), []);
});

test('the list is capped', () => {
  const many = Array.from({ length: 25 }, (_, i) => rec(String(i + 1)));
  assert.equal(insuranceFolders(many).length, MAX_INSURANCE_FOLDERS);
});

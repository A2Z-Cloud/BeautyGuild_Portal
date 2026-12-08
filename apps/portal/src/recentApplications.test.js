import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECENT_APPLICATION_TTL_MS,
  SAVED_BY_ID_ON,
  recentApplicationIds as readIds,
  rememberRecentApplication as remember,
  recentApplicationHints as readHints,
} from './recentApplications.js';

// The switch is off in tests (no VITE_PORTAL_SAVED_BY_ID), so these helpers turn it on explicitly.
const recentApplicationIds = (storage, now) => readIds(storage, now, true);
const rememberRecentApplication = (id, storage, now) => remember(id, storage, now, true);

const memory = () => {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
};

test('remembers unique accreditation ids for five minutes', () => {
  const storage = memory();
  rememberRecentApplication('1011174000000000001', storage, 1000);
  rememberRecentApplication('1011174000000000002', storage, 2000);
  rememberRecentApplication('1011174000000000001', storage, 3000);
  assert.deepEqual(recentApplicationIds(storage, 4000), ['1011174000000000001', '1011174000000000002']);
  assert.deepEqual(recentApplicationIds(storage, 3000 + RECENT_APPLICATION_TTL_MS + 1), []);
});

test('ignores invalid ids and damaged or blocked storage', () => {
  const storage = memory();
  rememberRecentApplication('not-a-crm-id', storage, 1000);
  assert.deepEqual(recentApplicationIds(storage, 1000), []);
  storage.setItem('bg_recent_application_ids', '{bad');
  assert.deepEqual(recentApplicationIds(storage, 1000), []);
  const blocked = {
    getItem: () => {
      throw Error('blocked');
    },
    setItem: () => {
      throw Error('blocked');
    },
  };
  assert.deepEqual(recentApplicationIds(blocked, 1000), []);
  assert.doesNotThrow(() => rememberRecentApplication('1011174000000000001', blocked, 1000));
});

test('with the switch off nothing is remembered and no ids are sent', () => {
  assert.equal(SAVED_BY_ID_ON, false);
  const storage = memory();
  remember('1011174000000000001', storage, 1000);
  assert.equal(storage.getItem('bg_recent_application_ids'), null);
  rememberRecentApplication('1011174000000000001', storage, 1000);
  assert.deepEqual(readIds(storage, 2000), []);
  assert.deepEqual(recentApplicationIds(storage, 2000), ['1011174000000000001']);
});

test('keeps the centre, link and course ids for "Edit application", for the same five minutes', () => {
  const storage = memory();
  remember('1011174000000000001', storage, 1000, true, {
    related: { centreId: '1011174000000000011', linkId: '1011174000000000012' },
    courseIds: ['1011174000000000021', 'not-an-id'],
  });
  assert.deepEqual(readHints('1011174000000000001', storage, 2000, true), {
    centreId: '1011174000000000011',
    linkId: '1011174000000000012',
    courseIds: ['1011174000000000021'],
  });
  // A later save with no ids keeps what was remembered; another id and an expired entry give nothing.
  remember('1011174000000000001', storage, 3000, true, {});
  assert.equal(readHints('1011174000000000001', storage, 4000, true).centreId, '1011174000000000011');
  assert.deepEqual(readHints('1011174000000000099', storage, 4000, true), {});
  assert.deepEqual(readHints('1011174000000000001', storage, 3000 + RECENT_APPLICATION_TTL_MS + 1, true), {});
  assert.deepEqual(readHints('1011174000000000001', storage, 4000, false), {});
});

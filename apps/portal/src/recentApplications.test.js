import test from 'node:test';
import assert from 'node:assert/strict';
import { RECENT_APPLICATION_TTL_MS, recentApplicationIds, rememberRecentApplication } from './recentApplications.js';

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

'use strict';
// The staff open-tab list kept on the server per staff user (src/staffTabs.js), through the real app and a signed request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, withStaff, STAFF, STAFF_USER } = require('./helpers/staff-world');

const ON = { PORTAL_STAFF_TABS_ENABLED: 'true' };
// A fake Catalyst Cache: values by key, with the hours each was kept for.
function fakeStore() {
  const data = new Map();
  const puts = [];
  const getTabStore = () => ({
    async get(k) {
      return data.has(k) ? data.get(k) : null;
    },
    async put(k, v, h) {
      puts.push([k, h]);
      data.set(k, v);
    },
  });
  return { data, puts, extra: { getTabStore } };
}
const tab = (n, over = {}) => ({
  entity: 'Contacts',
  id: '10117400000000000' + String(n).padStart(2, '0'),
  label: 'Customer ' + n,
  contactId: '10117400000000000' + String(n).padStart(2, '0'),
  ...over,
});

test('save then read gives the same list back, per staff user, kept for 48 hours', async () => {
  const s = fakeStore();
  await withStaff(
    staffWorld(),
    async ({ call }) => {
      assert.deepEqual((await call('/staff/tabs')).body.tabs, [], 'nothing saved yet');
      const saved = await call('/staff/tabs', {
        tabs: [tab(1), tab(2, { entity: 'Deals', contactId: '' })],
        activeKey: 'Deals:1011740000000000002',
      });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      assert.equal(saved.body.keptHours, 48);
      const read = await call('/staff/tabs');
      assert.deepEqual(
        read.body.tabs.map(t => t.entity + ':' + t.id),
        ['Contacts:1011740000000000001', 'Deals:1011740000000000002'],
      );
      assert.equal(read.body.activeKey, 'Deals:1011740000000000002');
      assert.ok(read.body.savedAt > 0);
      assert.equal(read.body.tabs[1].contactId, '');
    },
    ON,
    s.extra,
  );
  assert.deepEqual(s.puts[0], ['staff-tabs-' + STAFF, 48]);
});

test('each staff user has their own list', async () => {
  const s = fakeStore();
  const other = '1011174000000000099';
  await withStaff(
    staffWorld(),
    async ({ call }) => {
      await call('/staff/tabs', { tabs: [tab(1)], activeKey: '' });
    },
    ON,
    s.extra,
  );
  await withStaff(
    staffWorld({}, { staffUser: { ...STAFF_USER, id: other } }),
    async ({ call }) => {
      assert.deepEqual(
        (await call('/staff/tabs', undefined, { user: other })).body.tabs,
        [],
        'another user sees nothing',
      );
    },
    ON,
    s.extra,
  );
  assert.deepEqual([...s.data.keys()], ['staff-tabs-' + STAFF]);
});

test('only well-formed references are stored: a bad id, a bad module, more than ten, an unknown active tab', async () => {
  const s = fakeStore();
  await withStaff(
    staffWorld(),
    async ({ call }) => {
      assert.equal((await call('/staff/tabs', { tabs: [tab(1, { id: 'abc' })] })).body.code, 'INVALID_TAB');
      assert.equal((await call('/staff/tabs', { tabs: [tab(1, { entity: '<script>' })] })).body.code, 'INVALID_TAB');
      assert.equal(
        (await call('/staff/tabs', { tabs: Array.from({ length: 11 }, (_, i) => tab(i + 1)) })).body.code,
        'TOO_MANY_TABS',
      );
      assert.equal((await call('/staff/tabs', { nope: 1 })).status, 422);
      assert.equal(s.puts.length, 0, 'nothing stored after a refusal');
      const r = await call('/staff/tabs', {
        tabs: [tab(1, { label: 'x'.repeat(200), extra: 'drop me', contactId: 'bad' }), tab(1)],
        activeKey: 'Nope:1',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.tabs.length, 1, 'a duplicate is dropped');
      assert.equal(r.body.tabs[0].label.length, 60);
      assert.equal(r.body.tabs[0].contactId, '', 'a bad contact id is dropped');
      assert.equal('extra' in r.body.tabs[0], false);
      assert.equal(r.body.activeKey, 'Contacts:1011740000000000001', 'falls back to the first tab');
    },
    ON,
    s.extra,
  );
});

test('a damaged entry reads as no tabs, and a store failure is a 502 with no detail', async () => {
  const s = fakeStore();
  s.data.set('staff-tabs-' + STAFF, '{not json');
  await withStaff(
    staffWorld(),
    async ({ call }) => assert.deepEqual((await call('/staff/tabs')).body.tabs, []),
    ON,
    s.extra,
  );
  const broken = {
    getTabStore: () => ({
      get: async () => {
        throw new Error('cache down: secret');
      },
      put: async () => {
        throw new Error('cache down: secret');
      },
    }),
  };
  await withStaff(
    staffWorld(),
    async ({ call }) => {
      const r = await call('/staff/tabs');
      assert.equal(r.status, 502);
      assert.equal(JSON.stringify(r.body).includes('secret'), false);
      assert.equal((await call('/staff/tabs', { tabs: [tab(1)] })).body.code, 'TABS_UNAVAILABLE');
    },
    ON,
    broken,
  );
});

test('role check, off by default, and without the store', async () => {
  const s = fakeStore();
  const guest = staffWorld({}, { staffUser: { ...STAFF_USER, profile: { name: 'Guest' }, role: { name: 'x' } } });
  await withStaff(
    guest,
    async ({ call }) => {
      assert.equal((await call('/staff/tabs')).status, 401);
      assert.equal((await call('/staff/tabs', { tabs: [tab(1)] })).status, 401);
    },
    ON,
    s.extra,
  );
  assert.equal(s.puts.length, 0);
  await withStaff(
    staffWorld(),
    async ({ call }) => {
      const r = await call('/staff/tabs');
      assert.equal(r.status, 503);
      assert.equal(r.body.code, 'NOT_AVAILABLE');
    },
    {},
    s.extra,
  );
  await withStaff(staffWorld(), async ({ call }) => assert.equal((await call('/staff/tabs')).status, 503), ON);
});

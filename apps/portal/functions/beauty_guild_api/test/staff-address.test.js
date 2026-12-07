'use strict';
// Staff address lookup (Loqate), the same code as the customer's /address routes, through a signed staff request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, json, STAFF_USER } = require('./helpers/staff-world');

const KEY = 'SECRET-LOQATE-KEY-123';
const ON = { PORTAL_STAFF_ADDRESS_ENABLED: 'true', LOQATE_API_KEY: KEY, LOQATE_MAX_RESULTS: '2' };
function world(opts = {}) {
  const seen = [];
  const w = staffWorld(
    {},
    {
      ...opts,
      wrap: async url => {
        if (!url.includes('api.addressy.com')) return undefined;
        seen.push(url);
        if (url.includes('/Find/'))
          return json({
            Items: [
              { Id: 'GB|1', Type: 'Postcode', Text: 'LS1 1AB', Description: 'Leeds', Extra: 'x' },
              { Id: 'GB|2', Type: 'Address', Text: '1 High St', Description: 'Leeds' },
              { Id: 'GB|3', Type: 'Address', Text: '2 High St', Description: 'Leeds' },
            ],
          });
        if (url.includes('/Retrieve/'))
          return json({
            Items: [
              {
                Line1: '1 High Street',
                City: 'Leeds',
                ProvinceName: 'West Yorkshire',
                PostalCode: 'LS1 1AB',
                CountryName: 'United Kingdom',
              },
            ],
          });
        return undefined;
      },
    },
  );
  w.seen = seen;
  return w;
}

test('find returns the customer route result (capped), and the key is never in it', async () => {
  const w = world();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/address/find?text=' + encodeURIComponent('LS1 1AB'));
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(
        r.body.items.map(i => i.Id),
        ['GB|1', 'GB|2'],
        'capped by LOQATE_MAX_RESULTS',
      );
      assert.deepEqual(Object.keys(r.body.items[0]).sort(), ['Description', 'Id', 'Text', 'Type']);
      assert.equal(JSON.stringify(r.body).includes(KEY), false);
      const inside = await call('/staff/address/find?text=LS1&container=' + encodeURIComponent('GB|1'));
      assert.equal(inside.status, 200);
    },
    ON,
  );
  assert.ok(w.seen[1].includes('Container=GB%7C1'));
});

test('retrieve returns the mapped address', async () => {
  await withStaff(
    world(),
    async ({ call }) => {
      const r = await call('/staff/address/retrieve?id=' + encodeURIComponent('GB|2'));
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.address, {
        addressLine1: '1 High Street',
        addressLine2: '',
        addressLine3: '',
        town: 'Leeds',
        county: 'West Yorkshire',
        postcode: 'LS1 1AB',
        country: 'United Kingdom',
      });
    },
    ON,
  );
});

test('the same input checks as the customer route', async () => {
  const w = world();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/address/find?text=ab')).status, 400);
      assert.equal((await call('/staff/address/find?text=' + 'x'.repeat(101))).status, 400);
      assert.equal((await call('/staff/address/find?text=LS1&container=' + encodeURIComponent('bad id!'))).status, 400);
      assert.equal((await call('/staff/address/retrieve?id=' + encodeURIComponent('bad id!'))).status, 400);
      assert.equal((await call('/staff/address/retrieve')).status, 400);
    },
    ON,
  );
  assert.equal(w.seen.length, 0, 'nothing reached Loqate');
});

test('role check and off by default', async () => {
  const guest = world({ staffUser: { ...STAFF_USER, profile: { name: 'Guest' }, role: { name: 'x' } } });
  await withStaff(
    guest,
    async ({ call }) => assert.equal((await call('/staff/address/find?text=LS1')).status, 401),
    ON,
  );
  assert.equal(guest.seen.length, 0);
  const off = world();
  await withStaff(
    off,
    async ({ call }) => {
      const r = await call('/staff/address/find?text=LS1');
      assert.equal(r.status, 503);
      assert.equal(r.body.code, 'NOT_AVAILABLE');
    },
    { LOQATE_API_KEY: KEY },
  );
  assert.equal(off.seen.length, 0);
});

test('a Loqate failure is a 502 with no detail, and the customer address route is unchanged', async () => {
  const w = staffWorld({}, { wrap: async url => (url.includes('api.addressy.com') ? json({}, 500) : undefined) });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/address/find?text=LS1');
      assert.equal(r.status, 502);
      assert.equal(JSON.stringify(r.body).includes(KEY), false);
    },
    ON,
  );
  const c = await asCustomer(world(), { path: '/address/find?text=LS1+1AB', env: { LOQATE_API_KEY: KEY } });
  assert.equal(c.status, 200);
  assert.equal((await asCustomer(world(), { path: '/address/staff', env: ON })).status, 404);
});

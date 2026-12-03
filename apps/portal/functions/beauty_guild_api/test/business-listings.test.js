'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const ME = '1011174000000000001';
const OTHER = '1011174000000000002';
const ENTRY = '1011174000000000010';
const LISTING = '1011174000000000020';
const json = data => ({ ok: true, status: 200, json: async () => ({ data }) });
function world({ enabled = true, writes = true, entries, listings } = {}) {
  const state = { calls: [], entries: entries || [{ id: ENTRY, Contact: { id: ME } }], listings: listings || [] };
  state.app = createApp({
    config: loadConfig({
      PORTAL_RECORDS_ENABLED: 'true',
      PORTAL_REGISTER_ENABLED: 'true',
      PORTAL_REGISTER_MODULE: 'Register_Entries',
      PORTAL_BUSINESS_LISTINGS_ENABLED: String(enabled),
      PORTAL_BUSINESS_LISTING_WRITES_ENABLED: String(writes),
      PORTAL_BUSINESS_LISTING_MODULE: 'Business_Listings',
    }),
    getCurrentUser: async () => ({ id: 'user', email: 'member@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'test' }),
    fetchImpl: async (url, init = {}) => {
      const path = decodeURIComponent(String(url));
      const method = init.method || 'GET';
      state.calls.push({ path, method, body: init.body ? JSON.parse(init.body) : null });
      if (path.includes('Contacts/search')) return json([{ id: ME, Email: 'member@example.test' }]);
      if (path.includes('Register_Entries/search')) return json(state.entries);
      if (path.includes('Business_Listings/search')) return json(state.listings);
      if (path.endsWith('/Business_Listings') && method === 'POST') {
        state.listings.push({ id: LISTING, ...JSON.parse(init.body).data[0], Owner: { id: ENTRY } });
        return {
          ok: true,
          status: 201,
          json: async () => ({ data: [{ status: 'success', details: { id: LISTING } }] }),
        };
      }
      if (path.endsWith('/Business_Listings/' + LISTING) && method === 'PUT') {
        Object.assign(state.listings[0], JSON.parse(init.body).data[0]);
        return { ok: true, status: 200, json: async () => ({ data: [{ status: 'success' }] }) };
      }
      return json([]);
    },
  });
  return state;
}
async function request(state, method = 'GET', path = '', body) {
  const server = createServer(state.app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/portal/business' + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
const fields = {
  name: 'Studio A',
  about: 'Beauty services',
  publicEmail: 'hello@example.test',
  instagram: '',
  facebook: '',
  deliveryModes: ['Salon'],
  areasCovered: 'Bristol',
};
test('business listing reads and writes are separately switched off', async () => {
  const off = world({ enabled: false });
  assert.equal((await request(off)).status, 503);
  assert.equal(off.calls.length, 0);
  const read = world({ writes: false });
  assert.equal((await request(read, 'POST', '', fields)).status, 503);
});
test('owner can create and edit basic fields; pricing and staff fields cannot be submitted', async () => {
  const state = world();
  assert.equal((await request(state, 'POST', '', fields)).status, 201);
  assert.equal((await request(state)).body.listings[0].name, 'Studio A');
  assert.equal((await request(state, 'PUT', '/' + LISTING, { ...fields, name: 'Studio B' })).status, 200);
  assert.equal(state.listings[0].Name, 'Studio B');
  assert.equal((await request(state, 'PUT', '/' + LISTING, { ...fields, Listing_Level: 'Enhanced' })).status, 422);
  assert.equal(state.listings[0].Listing_Level, undefined);
});
test('another member listing cannot be edited or read', async () => {
  const state = world({ listings: [{ id: LISTING, Owner: { id: OTHER }, Name: 'Other studio' }] });
  assert.deepEqual((await request(state)).body.listings, []);
  assert.equal((await request(state, 'PUT', '/' + LISTING, fields)).status, 404);
});

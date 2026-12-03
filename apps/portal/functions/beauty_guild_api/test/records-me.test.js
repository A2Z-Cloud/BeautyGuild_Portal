'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { mapDetails } = require('../src/records');

const ME = '1011174000000000001';
const json = body => ({ status: 200, ok: true, json: async () => body });
async function withApp(rows, fn, extraEnv = {}, searchRows = {}) {
  const seen = [];
  const app = createApp({
    config: loadConfig({ PORTAL_RECORDS_ENABLED: 'true', ...extraEnv }),
    getCurrentUser: async () => ({ id: 'u1', email: 'ada@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'x' }),
    fetchImpl: async url => {
      url = String(url);
      seen.push(decodeURIComponent(url));
      if (url.includes('Contacts/search')) return json({ data: [{ id: ME, Email: 'ada@example.test' }] });
      if (url.includes('Contacts/' + ME)) return json({ data: rows });
      const search = Object.keys(searchRows).find(m => url.includes(m + '/search'));
      return json({ data: search ? searchRows[search] : [] });
    },
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    await fn(async (path = 'me') => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/records/' + path);
      return { status: r.status, body: await r.json() };
    }, seen);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
test('dashboard stage is gated and missing CRM stage falls back to existing cards', async () => {
  await withApp([{ id: ME, Dashboard_Stage: '1', Dashboard_Subgroup: '1b' }], async (get, seen) => {
    const r = await get('summary');
    assert.equal(r.body.stage, null);
    assert.equal(
      seen.some(x => x.includes('Dashboard_Stage')),
      false,
    );
  });
  await withApp(
    [{ id: ME, Dashboard_Stage: '1', Dashboard_Subgroup: '1b' }],
    async get => {
      const r = await get('summary');
      assert.equal(r.body.stage, '1');
      assert.equal(r.body.subgroup, '1b');
    },
    { PORTAL_DASHBOARD_STAGES_ENABLED: 'true' },
  );
  await withApp([{ id: ME }], async get => assert.equal((await get('summary')).body.stage, null), {
    PORTAL_DASHBOARD_STAGES_ENABLED: 'true',
  });
});

test('an invalid dashboard stage value falls back to the existing cards', async () => {
  for (const value of ['3', '9', 'abc', '1a', ' 2'])
    await withApp(
      [{ id: ME, Dashboard_Stage: value, Correspondence_Country: 'Gibraltar' }],
      async get => {
        const r = await get('summary');
        assert.equal(r.body.stage, null);
        assert.equal(r.body.country, null);
        assert.deepEqual(r.body.tileRecords, []);
      },
      { PORTAL_DASHBOARD_STAGES_ENABLED: 'true' },
    );
});

test('the stage read returns the country and marks only current records as current', async () => {
  await withApp(
    [{ id: ME, Dashboard_Stage: '2', Correspondence_Country: ' Gibraltar ' }],
    async get => {
      const r = await get('summary');
      assert.equal(r.body.country, 'Gibraltar');
      assert.deepEqual(
        r.body.tileRecords.map(x => [x.kind, x.status, x.current]),
        [
          ['membership', 'Active', true],
          ['membership', 'Expired', false],
          ['accreditation', 'Verified', true],
          ['accreditation', 'Unverified', false],
        ],
      );
    },
    { PORTAL_DASHBOARD_STAGES_ENABLED: 'true' },
    {
      Deals: [
        { id: '1011174000000000101', Contact_Name: { id: ME }, Stage: 'Active', Expiry_Date: '2027-01-01' },
        { id: '1011174000000000102', Contact_Name: { id: ME }, Stage: 'Expired', Expiry_Date: '2026-01-01' },
      ],
      Training_Centre_Accred: [
        { id: '1011174000000000103', Applicant_Contact: { id: ME }, Accreditation_Status: 'Verified' },
        { id: '1011174000000000104', Applicant_Contact: { id: ME }, Accreditation_Status: 'Unverified' },
      ],
    },
  );
  await withApp(
    [{ id: ME, Dashboard_Stage: '8' }],
    async get => assert.equal((await get('summary')).body.country, null),
    {
      PORTAL_DASHBOARD_STAGES_ENABLED: 'true',
    },
  );
});

test('my details are the signed-in contact only, with the V1 fields, trimmed and empty-safe', async () => {
  await withApp(
    [
      {
        id: ME,
        Salutation: 'Ms',
        First_Name: ' Ada ',
        Last_Name: 'Lovelace',
        Email: 'ada@example.test',
        Phone: null,
        Mobile: '07700 900123',
        Correspondence_Address_Line_1: '1 Test Street',
        Correspondence_Postcode: 'SP1 2AP',
        Correspondence_Country: 'United Kingdom',
        Interests: ['Beauty', 'Nails'],
      },
    ],
    async (get, seen) => {
      const r = await get();
      assert.equal(r.status, 200);
      assert.equal(r.body.details.firstName, 'Ada');
      assert.equal(r.body.details.phone, '');
      assert.equal(r.body.details.mobile, '07700 900123');
      assert.equal(r.body.details.addressLine1, '1 Test Street');
      assert.equal(r.body.details.addressLine2, '');
      assert.deepEqual(r.body.details.interests, ['Beauty', 'Nails']);
      assert.ok(
        seen.some(
          u =>
            u.includes('Contacts/' + ME + '?fields=') &&
            u.includes('Correspondence_Postcode') &&
            u.includes('Interests'),
        ),
      );
    },
  );
});
test('a contact record that is not the signed-in contact is never returned', async () => {
  await withApp([{ id: '1011174000000000999', First_Name: 'Someone', Last_Name: 'Else' }], async get => {
    assert.equal((await get()).status, 404);
  });
});
test('mapDetails tolerates missing values', () => {
  assert.deepEqual(mapDetails({}).interests, []);
  assert.equal(mapDetails({}).firstName, '');
});

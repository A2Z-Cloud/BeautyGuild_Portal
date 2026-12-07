'use strict';
// G8: the school routes for staff (src/staffSchools.js): the customer's own handlers for a chosen Contact, the pending-verification list and verify.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS, json } = require('./helpers/staff-world');

const SCHOOL = IDS.acc;
const ACCOUNT = '1011174000000000201';
const MAIN = '1011174000000000401';
const VENUE = '1011174000000000402';
const PENDING = '1011174000000000403';
const ENV = {
  PORTAL_STAFF_SCHOOLS_ENABLED: 'true',
  PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
  PORTAL_SCHOOL_WRITES_ENABLED: 'true',
  PORTAL_VENUE_MAP_PIN_ENABLED: 'true',
  PORTAL_VENUE_PUBLIC_CONTACT_ENABLED: 'true',
  SCHOOL_PUBLIC_EMAIL_FIELD: 'Public_Email',
  SCHOOL_PUBLIC_MOBILE_FIELD: 'Public_Mobile',
};
// A small stateful stand-in for the school modules of the CRM.
function schoolWorld(over = {}, options = {}) {
  const db = {
    centres: {
      [MAIN]: { id: MAIN, Name: 'Grace School', Centre_Status: 'Verified', Town: 'Derby' },
      [VENUE]: { id: VENUE, Name: 'Grace Leeds', Centre_Status: 'Verified', Town: 'Leeds', Postcode: 'LS1 1AB' },
      [PENDING]: {
        id: PENDING,
        Name: 'New Brows Academy',
        Centre_Status: 'Pending Verification',
        Town: 'Bath',
        Account: { id: ACCOUNT, name: 'New Brows' },
      },
    },
    accounts: { [ACCOUNT]: { id: ACCOUNT, Status: 'Unverified', Registration_Code: '', ...over.account } },
  };
  const w = staffWorld(
    {
      crm: { Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] },
      ...options,
    },
    {
      wrap: async (url, init = {}) => {
        const u = decodeURIComponent(url);
        const m = u.match(/\/crm\/v3\/(Training_Centres|Accounts|Accreditation_Centre_Link)(?:\/(search)|\/(\d+))?/);
        if (!m) return undefined;
        const [, module, search, id] = m;
        if (module === 'Accreditation_Centre_Link' && search)
          return json({
            data: [
              { id: 'l1', Training_Centre: { id: MAIN }, Centre_Relationship_Type: 'Main Centre' },
              { id: 'l2', Training_Centre: { id: VENUE }, Centre_Relationship_Type: 'Additional Centre' },
            ],
          });
        if (module === 'Training_Centres') {
          if (init.method === 'PUT') {
            Object.assign(db.centres[id], JSON.parse(init.body).data[0]);
            w.crmPuts.push({ module, id, record: JSON.parse(init.body).data[0] });
            return json({ data: [{ status: 'success', details: { id } }] });
          }
          if (search)
            return json({ data: Object.values(db.centres).filter(c => u.includes(':equals:' + c.Centre_Status)) });
          return json({ data: db.centres[id] ? [db.centres[id]] : [] });
        }
        if (module === 'Accounts') {
          if (init.method === 'PUT') {
            Object.assign(db.accounts[id], JSON.parse(init.body).data[0]);
            w.crmPuts.push({ module, id, record: JSON.parse(init.body).data[0] });
            return json({ data: [{ status: 'success', details: { id } }] });
          }
          if (search) {
            const code = (u.match(/Registration_Code:equals:(\d+)/) || [])[1];
            return json({ data: Object.values(db.accounts).filter(a => a.Registration_Code === code) });
          }
          return json({ data: db.accounts[id] ? [db.accounts[id]] : [] });
        }
        return undefined;
      },
    },
  );
  w.db = db;
  return w;
}
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');
const centrePuts = (w, id) => w.crmPuts.filter(p => p.module === 'Training_Centres' && p.id === id).map(p => p.record);
const base = '/staff/management/schools/' + SCHOOL;

test('staff read the same school profile and venues the customer sees', async () => {
  const w = schoolWorld();
  let staff;
  await withStaff(
    w,
    async ({ call }) => {
      const list = await call('/staff/management/schools?contactId=' + IDS.me);
      assert.equal(list.status, 200, JSON.stringify(list.body));
      const venues = await call(base + '/venues?contactId=' + IDS.me);
      assert.equal(venues.status, 200, JSON.stringify(venues.body));
      staff = venues.body;
      assert.equal((await call(base + '/profile?contactId=' + IDS.me)).status, 200);
    },
    ENV,
  );
  const c = await asCustomer(w, { path: '/portal/management/schools/' + SCHOOL + '/venues', env: ENV });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const { requestId: _r, ...rest } = staff;
  assert.deepEqual(rest, c.body);
});

test('a venue public email, mobile and pin edit goes through the customer validation, needs a reason, and is audited', async () => {
  const w = schoolWorld();
  await withStaff(
    w,
    async ({ call }) => {
      const url = base + '/venues/' + VENUE;
      const body = {
        contactId: IDS.me,
        reason: 'School rang',
        publicEmail: 'leeds@example.test',
        publicMobile: '07700 900123',
      };
      const ok = await call(url + '/public-contact', body, { method: 'PUT' });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.equal(ok.body.auditNote, true);
      assert.equal(
        (await call(url + '/public-contact', { ...body, publicEmail: 'nope' }, { method: 'PUT' })).body.code,
        'INVALID_VENUE',
      );
      assert.equal(
        (await call(url + '/public-contact', { ...body, reason: '' }, { method: 'PUT' })).body.code,
        'REASON_REQUIRED',
      );
      const pin = await call(
        url + '/pin',
        { contactId: IDS.me, reason: 'Moved the pin', latitude: 53.8, longitude: -1.55 },
        { method: 'PUT' },
      );
      assert.equal(pin.status, 200, JSON.stringify(pin.body));
      assert.equal(
        (await call(url + '/pin', { contactId: IDS.me, reason: 'x', latitude: 200, longitude: 0 }, { method: 'PUT' }))
          .status,
        422,
      );
    },
    ENV,
  );
  assert.deepEqual(centrePuts(w, VENUE).length, 2, 'the refused edits wrote nothing');
  assert.equal(centrePuts(w, VENUE)[0].Public_Email, 'leeds@example.test');
  assert.equal(centrePuts(w, VENUE)[1].Latitude, '53.8');
  assert.deepEqual(
    notes(w).map(n => n.record.Note_Title),
    ['Venue public email and mobile changed', 'Venue map pin changed'],
  );
  assert.deepEqual(notes(w)[0].record.Parent_Id, { module: { api_name: 'Training_Centres' }, id: VENUE });
  assert.match(notes(w)[0].record.Note_Content, /Reason: School rang/);
  // Equivalence: the customer's own route writes the same fields.
  const cw = schoolWorld();
  const c = await asCustomer(cw, {
    method: 'PUT',
    path: '/portal/management/schools/' + SCHOOL + '/venues/' + VENUE + '/public-contact',
    body: { publicEmail: 'leeds@example.test', publicMobile: '07700 900123' },
    env: ENV,
  });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.deepEqual(centrePuts(cw, VENUE)[0], centrePuts(w, VENUE)[0]);
});

test('only the listed school paths are open to staff, and the customer writes switch applies', async () => {
  const w = schoolWorld();
  await withStaff(
    w,
    async ({ call }) => {
      for (const [path, method] of [
        [base + '/tutors?contactId=' + IDS.me, 'GET'],
        ['/staff/management/invoices?contactId=' + IDS.me, 'GET'],
        [base + '/venues/' + VENUE + '?contactId=' + IDS.me, 'DELETE'],
        [base + '/venues', 'POST'],
        [base + '/profile', 'PUT'],
      ])
        assert.equal(
          (
            await call(path, method === 'GET' || method === 'DELETE' ? undefined : { contactId: IDS.me, reason: 'x' }, {
              method,
            })
          ).status,
          404,
          method + ' ' + path,
        );
      // A venue of another school is not found, as for a customer.
      const other = await call('/staff/management/schools/1011174000000000999/venues?contactId=' + IDS.me);
      assert.equal(other.status, 404);
    },
    ENV,
  );
  assert.equal(w.crmPuts.length, 0);
  const noWrites = schoolWorld();
  await withStaff(
    noWrites,
    async ({ call }) => {
      const r = await call(
        base + '/venues/' + VENUE + '/pin',
        { contactId: IDS.me, reason: 'x', latitude: 1, longitude: 1 },
        { method: 'PUT' },
      );
      assert.equal(r.status, 503);
      assert.equal(r.body.code, 'SCHOOL_WRITES_DISABLED');
    },
    { ...ENV, PORTAL_SCHOOL_WRITES_ENABLED: 'false' },
  );
  assert.equal(noWrites.crmPuts.length, 0);
});

test('the pending-verification list shows only centres waiting for verification', async () => {
  const w = schoolWorld();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/schools/pending-verification');
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(
        r.body.centres.map(c => [c.id, c.name, c.town, c.account.name]),
        [[PENDING, 'New Brows Academy', 'Bath', 'New Brows']],
      );
    },
    ENV,
  );
});

test('verify sets the centre active and the account Verified, keeps the code the CRM assigned, and is audited', async () => {
  const w = schoolWorld({ account: { Registration_Code: '24681' } });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/schools/verify', { centreId: PENDING, reason: 'Checked the documents' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.centre, { id: PENDING, name: 'New Brows Academy', status: 'Verified' });
      assert.equal(r.body.account.status, 'Verified');
      assert.equal(r.body.registrationCode, '24681');
      assert.equal(r.body.codeGenerated, false);
      assert.equal(r.body.codeShownToPublic, true);
      // A second verify is refused: it is no longer pending.
      assert.equal(
        (await call('/staff/schools/verify', { centreId: PENDING, reason: 'again' })).body.code,
        'NOT_PENDING',
      );
    },
    { ...ENV, SCHOOL_REGISTRATION_CODE_ENABLED: 'true' },
  );
  assert.equal(w.db.centres[PENDING].Centre_Status, 'Verified');
  assert.equal(w.db.accounts[ACCOUNT].Status, 'Verified');
  assert.equal(w.db.accounts[ACCOUNT].Registration_Code, '24681', 'the existing code is not touched');
  assert.match(notes(w)[0].record.Note_Content, /Centre_Status: Pending Verification -> Verified/);
  assert.match(notes(w)[0].record.Note_Content, /already assigned/);
});

test('verify without a code is refused unless staff ask for one, which is a unique five-digit code written before the status', async () => {
  const w = schoolWorld();
  const env = { ...ENV, SCHOOL_REGISTRATION_CODE_ENABLED: 'true' };
  await withStaff(
    w,
    async ({ call }) => {
      const no = await call('/staff/schools/verify', { centreId: PENDING, reason: 'ok' });
      assert.equal(no.status, 409);
      assert.equal(no.body.code, 'CODE_MISSING');
      assert.equal(w.crmPuts.length, 0);
      const yes = await call('/staff/schools/verify', { centreId: PENDING, reason: 'ok', generateCode: true });
      assert.equal(yes.status, 200, JSON.stringify(yes.body));
      assert.match(yes.body.registrationCode, /^\d{5}$/);
      assert.equal(yes.body.codeGenerated, true);
    },
    env,
  );
  assert.deepEqual(
    w.crmPuts.map(p => p.module),
    ['Accounts', 'Training_Centres', 'Accounts'],
    'the code first, the account Verified last',
  );
  assert.equal(w.crmPuts[0].record.Registration_Code, w.db.accounts[ACCOUNT].Registration_Code);
  // With the code switch off, verify touches no code and shows none.
  const off = schoolWorld();
  await withStaff(
    off,
    async ({ call }) => {
      const r = await call('/staff/schools/verify', { centreId: PENDING, reason: 'ok' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.registrationCode, null);
      assert.equal(r.body.codeShownToPublic, false);
    },
    ENV,
  );
  assert.equal(
    off.crmPuts.some(p => 'Registration_Code' in p.record),
    false,
  );
});

test('verify needs a reason, a pending centre and an account; role check; off by default', async () => {
  const w = schoolWorld();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/schools/verify', { centreId: PENDING })).body.code, 'REASON_REQUIRED');
      assert.equal((await call('/staff/schools/verify', { centreId: 'abc', reason: 'x' })).status, 422);
      assert.equal((await call('/staff/schools/verify', { centreId: VENUE, reason: 'x' })).body.code, 'NOT_PENDING');
    },
    ENV,
  );
  assert.equal(w.crmPuts.length, 0);
  const denied = schoolWorld({}, {});
  const guest = { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } };
  const d = staffWorld({ crm: { Contacts: [{ id: IDS.me, Email: 'a@b.test' }] } }, { staffUser: guest });
  await withStaff(
    d,
    async ({ call }) => {
      assert.equal((await call('/staff/schools/pending-verification')).status, 401);
      assert.equal((await call('/staff/schools/verify', { centreId: PENDING, reason: 'x' })).status, 401);
      assert.equal((await call(base + '/venues?contactId=' + IDS.me)).status, 401);
    },
    ENV,
  );
  assert.equal(d.crmPuts.length, 0);
  await withStaff(denied, async ({ call }) => {
    assert.equal((await call('/staff/schools/pending-verification')).status, 503);
    assert.equal(
      (await call(base + '/venues?contactId=' + IDS.me)).status,
      404,
      'no staff school routes until the switch is on',
    );
  });
});

test('the customer school routes are unchanged by the staff switch', async () => {
  const w = schoolWorld();
  const r = await asCustomer(w, {
    path: '/portal/management/schools/' + SCHOOL + '/venues?contactId=' + '999',
    env: ENV,
  });
  assert.equal(r.status, 200, 'a contactId from a customer is ignored: the signed-in member is used');
  assert.equal(
    (await asCustomer(w, { path: '/portal/management/schools/pending-verification', env: ENV })).status,
    404,
  );
});

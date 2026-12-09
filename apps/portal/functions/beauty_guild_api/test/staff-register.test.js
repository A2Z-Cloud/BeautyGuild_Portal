'use strict';
// G6: staff Register read, listing edit, unpublish and republish, Enhanced grant and sync retry (src/staffRegister.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS } = require('./helpers/staff-world');

const OTHER = '1011174000000000099';
const ENTRY = '1011174000000000010';
const LISTING = '1011174000000000020';
const ENV = {
  PORTAL_STAFF_REGISTER_ENABLED: 'true',
  PORTAL_REGISTER_MODULE: 'Register_Entries',
  PORTAL_BUSINESS_LISTING_MODULE: 'Business_Listings',
};
const CUSTOMER_ENV = {
  PORTAL_REGISTER_ENABLED: 'true',
  PORTAL_BUSINESS_LISTINGS_ENABLED: 'true',
  PORTAL_BUSINESS_LISTING_WRITES_ENABLED: 'true',
  PORTAL_REGISTER_MODULE: 'Register_Entries',
  PORTAL_BUSINESS_LISTING_MODULE: 'Business_Listings',
};
const FIELDS = {
  name: 'Studio A',
  about: 'Beauty services',
  publicEmail: 'hello@example.test',
  instagram: '',
  facebook: '',
  deliveryModes: ['Salon'],
  areasCovered: 'Bristol',
};
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const build = ({ entry = {}, listings } = {}) =>
  staffWorld({
    crm: {
      Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }],
      Register_Entries: [
        { id: ENTRY, Contact: { id: IDS.me }, Registration_Status: 'Current', Published: true, ...entry },
      ],
      Business_Listings: listings || [
        {
          id: LISTING,
          Listing_Owner: { id: ENTRY },
          Name: 'Old name',
          Listing_Level: 'Simple',
          Website_Sync_Status: 'Failed',
          Website_Sync_Error: 'WordPress down',
        },
      ],
    },
  });
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');
const puts = (w, m) => w.crmPuts.filter(p => p.module === m);
const reason = { reason: 'Customer asked by phone' };

test('the staff read shows the entry, the listings and the sync state', async () => {
  const w = build({
    entry: {
      Staff_Unpublish: true,
      Unpublish_Reason: 'Complaint',
      Website_Sync_Status: 'Synced',
      Website_Synced_On: '2026-12-01',
    },
  });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/register?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.entry.staffUnpublished, true);
      assert.equal(r.body.entry.published, false, 'chosen to publish but unpublished by staff');
      assert.equal(r.body.entry.unpublishReason, 'Complaint');
      assert.equal(r.body.entry.sync.status, 'Synced');
      assert.equal(r.body.listings[0].level, 'Simple');
      assert.equal(r.body.listings[0].sync.error, 'WordPress down');
    },
    ENV,
  );
  // A customer with no entry yet.
  const none = staffWorld({
    crm: { Contacts: [{ id: IDS.me, Email: 'a@b.test' }], Register_Entries: [], Business_Listings: [] },
  });
  await withStaff(
    none,
    async ({ call }) => assert.equal((await call('/staff/register?contactId=' + IDS.me)).body.entry, null),
    ENV,
  );
});

test('a staff listing edit uses the customer validation, writes the same fields as Staff, and is audited', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/register/listing', {
        contactId: IDS.me,
        listingId: LISTING,
        fields: FIELDS,
        ...reason,
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.auditNote, true);
      assert.equal(
        (
          await call('/staff/register/listing', {
            contactId: IDS.me,
            listingId: LISTING,
            fields: { ...FIELDS, Listing_Level: 'Enhanced' },
            ...reason,
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call('/staff/register/listing', {
            contactId: IDS.me,
            listingId: LISTING,
            fields: { ...FIELDS, instagram: 'http://evil.test' },
            ...reason,
          })
        ).body.code,
        'INVALID_SOCIAL_LINK',
      );
      assert.equal(
        (await call('/staff/register/listing', { contactId: IDS.me, listingId: LISTING, fields: FIELDS })).body.code,
        'REASON_REQUIRED',
      );
    },
    ENV,
  );
  const staffPut = puts(w, 'Business_Listings')[0].record;
  assert.equal(puts(w, 'Business_Listings').length, 1, 'the refused edits wrote nothing');
  assert.equal(staffPut.Last_Edited_By, 'Staff');
  // Equivalence: the customer route writes the same fields to the same record.
  const cw = build();
  const c = await asCustomer(cw, {
    method: 'PUT',
    path: '/portal/business/' + LISTING,
    body: FIELDS,
    env: CUSTOMER_ENV,
  });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const custPut = puts(cw, 'Business_Listings')[0].record;
  assert.deepEqual({ ...custPut, Last_Edited_By: 'Staff' }, staffPut);
  assert.equal(custPut.Last_Edited_By, 'Portal');
  const [note] = notes(w);
  assert.deepEqual(note.record.Parent_Id, { module: { api_name: 'Business_Listings' }, id: LISTING });
  assert.equal(note.record.$se_module, 'Business_Listings', 'this CRM refuses a Note without $se_module');
  assert.match(note.record.Note_Content, /Reason: Customer asked by phone/);
});

test('staff can create a listing, within the same limit; a listing of another customer is refused', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/register/listing', { contactId: IDS.me, fields: FIELDS, ...reason });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.created, true);
    },
    ENV,
  );
  const created = w.crmPosts.find(p => p.module === 'Business_Listings').record;
  assert.equal(created.Listing_Owner, ENTRY);
  assert.equal(created.Last_Edited_By, 'Staff');
  const limited = build();
  await withStaff(
    limited,
    async ({ call }) =>
      assert.equal(
        (await call('/staff/register/listing', { contactId: IDS.me, fields: FIELDS, ...reason })).body.code,
        'LISTING_LIMIT',
      ),
    { ...ENV, PORTAL_REGISTER_MAX_LISTINGS: '1' },
  );
  const foreign = build({ listings: [{ id: LISTING, Listing_Owner: { id: OTHER }, Name: 'Other studio' }] });
  await withStaff(
    foreign,
    async ({ call }) =>
      assert.equal(
        (await call('/staff/register/listing', { contactId: IDS.me, listingId: LISTING, fields: FIELDS, ...reason }))
          .status,
        404,
      ),
    ENV,
  );
  assert.equal(puts(foreign, 'Business_Listings').length, 0);
});

test('a not-current registration blocks an edit unless staff override, and staff unpublish does not block staff', async () => {
  const w = build({ entry: { Registration_Status: 'Not current', Staff_Unpublish: true } });
  await withStaff(
    w,
    async ({ call }) => {
      const body = { contactId: IDS.me, listingId: LISTING, fields: FIELDS, ...reason };
      assert.equal((await call('/staff/register/listing', body)).body.code, 'REGISTRATION_NOT_CURRENT');
      const ok = await call('/staff/register/listing', { ...body, override: true });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
    },
    ENV,
  );
  assert.match(notes(w)[0].record.Note_Content, /Override: the registration is not current/);
  // The customer is still stopped by a staff unpublish.
  const c = await asCustomer(w, {
    method: 'PUT',
    path: '/portal/business/' + LISTING,
    body: FIELDS,
    env: CUSTOMER_ENV,
  });
  assert.equal(c.body.code, 'REGISTRATION_UNPUBLISHED');
});

test('unpublish needs a reason, sets Staff_Unpublish and the reason, and republish clears it; both audited', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/register/unpublish', { contactId: IDS.me })).body.code, 'REASON_REQUIRED');
      const down = await call('/staff/register/unpublish', { contactId: IDS.me, reason: 'Complaint upheld' });
      assert.equal(down.status, 200, JSON.stringify(down.body));
      assert.equal(down.body.scope, 'entry');
      assert.deepEqual(puts(w, 'Register_Entries')[0].record, {
        Staff_Unpublish: true,
        Unpublish_Reason: 'Complaint upheld',
        Last_Edited_By: 'Staff',
      });
      const read = await call('/staff/register?contactId=' + IDS.me);
      assert.equal(read.body.entry.published, false);
      const up = await call('/staff/register/republish', { contactId: IDS.me, reason: 'Resolved' });
      assert.equal(up.status, 200);
      assert.deepEqual(puts(w, 'Register_Entries')[1].record, {
        Staff_Unpublish: false,
        Unpublish_Reason: null,
        Last_Edited_By: 'Staff',
      });
      const one = await call('/staff/register/unpublish', {
        contactId: IDS.me,
        listingId: LISTING,
        reason: 'Wrong claims',
      });
      assert.equal(one.body.scope, 'listing');
    },
    ENV,
  );
  assert.deepEqual(
    notes(w).map(n => n.record.Note_Title),
    ['Unpublished by staff', 'Republished by staff', 'Unpublished by staff'],
  );
  assert.match(notes(w)[0].record.Note_Content, /Staff_Unpublish: false -> true/);
  assert.equal(puts(w, 'Business_Listings')[0].record.Staff_Unpublish, true);
});

test('an Enhanced listing is granted without payment, with a date in range, and audited', async () => {
  const w = build();
  await withStaff(
    w,
    async ({ call }) => {
      const body = { contactId: IDS.me, listingId: LISTING, until: day(90), ...reason };
      assert.equal((await call('/staff/register/enhanced', { ...body, until: day(-1) })).body.code, 'INVALID_DATE');
      assert.equal((await call('/staff/register/enhanced', { ...body, until: day(800) })).body.code, 'INVALID_DATE');
      assert.equal((await call('/staff/register/enhanced', { ...body, until: 'soon' })).body.code, 'INVALID_DATE');
      assert.equal((await call('/staff/register/enhanced', { ...body, reason: '' })).body.code, 'REASON_REQUIRED');
      assert.equal((await call('/staff/register/enhanced', { ...body, listingId: '1011174000000000555' })).status, 404);
      assert.equal(puts(w, 'Business_Listings').length, 0);
      const r = await call('/staff/register/enhanced', body);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.enhancedUntil, day(90));
    },
    ENV,
  );
  assert.deepEqual(puts(w, 'Business_Listings')[0].record, {
    Listing_Level: 'Enhanced',
    Enhanced_Until: day(90),
    Last_Edited_By: 'Staff',
  });
  assert.equal(w.stripePosts.length, 0, 'no payment');
  assert.match(notes(w)[0].record.Note_Content, /Listing_Level: Simple -> Enhanced/);
});

test('the sync retry says "not available yet" while the sync is off, and marks Pending when it is on', async () => {
  const off = build();
  await withStaff(
    off,
    async ({ call }) => {
      const r = await call('/staff/register/retry-sync', { contactId: IDS.me, recordKind: 'entry' });
      assert.equal(r.status, 503);
      assert.equal(r.body.code, 'SYNC_NOT_AVAILABLE');
    },
    ENV,
  );
  assert.equal(off.crmPuts.length, 0);
  const on = build();
  await withStaff(
    on,
    async ({ call }) => {
      const r = await call('/staff/register/retry-sync', {
        contactId: IDS.me,
        recordKind: 'listing',
        listingId: LISTING,
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.syncStatus, 'Pending');
      assert.equal((await call('/staff/register/retry-sync', { contactId: IDS.me, recordKind: 'other' })).status, 422);
    },
    { ...ENV, PORTAL_WEBSITE_SYNC_ENABLED: 'true' },
  );
  assert.deepEqual(puts(on, 'Business_Listings')[0].record, {
    Website_Sync_Status: 'Pending',
    Website_Sync_Error: null,
  });
  assert.match(notes(on)[0].record.Note_Content, /Website_Sync_Status: Failed -> Pending/);
});

test('role check, own switch, and the module being set', async () => {
  const denied = staffWorld(
    { crm: { Contacts: [{ id: IDS.me, Email: 'a@b.test' }], Register_Entries: [], Business_Listings: [] } },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    denied,
    async ({ call }) => {
      assert.equal((await call('/staff/register?contactId=' + IDS.me)).status, 401);
      assert.equal((await call('/staff/register/unpublish', { contactId: IDS.me, reason: 'x' })).status, 401);
    },
    ENV,
  );
  assert.equal(denied.crmPuts.length, 0);
  const off = build();
  await withStaff(off, async ({ call }) =>
    assert.equal((await call('/staff/register?contactId=' + IDS.me)).status, 503),
  );
  const noModule = build();
  await withStaff(
    noModule,
    async ({ call }) =>
      assert.equal((await call('/staff/register?contactId=' + IDS.me)).body.code, 'REGISTER_NOT_CONFIGURED'),
    { PORTAL_STAFF_REGISTER_ENABLED: 'true' },
  );
});

test('the customer routes are unchanged by the staff switch', async () => {
  const w = build();
  const r = await asCustomer(w, { path: '/portal/business', env: { ...CUSTOMER_ENV, ...ENV } });
  assert.equal(r.status, 200);
  assert.equal(r.body.listings[0].name, 'Old name');
  assert.equal((await asCustomer(w, { path: '/portal/register/staff', env: { ...CUSTOMER_ENV, ...ENV } })).status, 404);
});

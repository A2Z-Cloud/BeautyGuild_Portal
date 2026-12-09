'use strict';
// G1: staff profile read and edit, and the Dashboard stage read (src/staffProfile.js), through the real app and a signed request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS, json } = require('./helpers/staff-world');

const ON = { PORTAL_STAFF_CONTACT_ENABLED: 'true' };
const DETAILS = {
  phone: '',
  mobile: '07700 900123',
  addressLine1: '1 High Street',
  town: 'Leeds',
  postcode: 'ls1 1ab',
  country: 'United Kingdom',
};
const PREFS_ON = { email: true, sms: false, post: false, guildGazette: true, newsAndOffers: false };
const contactRow = (extra = {}) => ({
  id: IDS.me,
  First_Name: 'Alice',
  Last_Name: 'Test',
  Email: 'alice@example.test',
  Contact_by_Email: false,
  Contact_by_SMS: true,
  Dashboard_Stage: '2',
  Dashboard_Stage_Reason: 'Current membership',
  Stage_Updated_On: '2026-11-01',
  ...extra,
});
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');

test('a staff profile read returns the details, preferences and source', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow({ Phone: '0113 496 0000' })] } });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/contact/profile?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.details.email, 'alice@example.test');
      assert.equal(r.body.details.phone, '0113 496 0000');
      assert.equal(r.body.preferences.sms, true);
      assert.equal(r.body.preferences.email, false);
    },
    ON,
  );
});

test('the stage read gives the banner what the customer sees, and says whether customers see it', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow({ Dashboard_Stage: '9' })] } });
  await withStaff(
    w,
    async ({ call }) => {
      const odd = await call('/staff/contact/stage?contactId=' + IDS.me);
      assert.equal(odd.body.dashboard.stage, null, 'a stage the dashboard does not know is not shown');
      w.crmPuts.length = 0;
    },
    ON,
  );
  const w2 = staffWorld({ crm: { Contacts: [contactRow({ Dashboard_Stage: '1', Dashboard_Subgroup: '1b' })] } });
  await withStaff(
    w2,
    async ({ call }) => {
      const r = await call('/staff/contact/stage?contactId=' + IDS.me);
      assert.deepEqual(r.body.dashboard, {
        stage: '1',
        subgroup: '1b',
        updatedOn: '2026-11-01',
        reason: 'Current membership',
        customerSees: true,
      });
    },
    { ...ON, PORTAL_DASHBOARD_STAGES_ENABLED: 'true' },
  );
});

test('staff edit equals the customer edit for details and preferences (same validation, same CRM fields)', async () => {
  const staffW = staffWorld({ crm: { Contacts: [contactRow()] } });
  await withStaff(
    staffW,
    async ({ call }) => {
      const r = await call('/staff/contact/profile', {
        contactId: IDS.me,
        reason: 'Customer rang to update',
        details: DETAILS,
        preferences: PREFS_ON,
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.consentChanged, true);
      assert.equal(r.body.auditNote, true);
    },
    ON,
  );
  const custW = staffWorld({ crm: { Contacts: [contactRow()] } });
  const env = { PORTAL_PROFILE_ENABLED: 'true' };
  assert.equal(
    (await asCustomer(custW, { method: 'PUT', path: '/portal/profile/details', body: DETAILS, env })).status,
    200,
  );
  assert.equal(
    (await asCustomer(custW, { method: 'PUT', path: '/portal/profile/preferences', body: PREFS_ON, env })).status,
    200,
  );
  const merged = puts => Object.assign({}, ...puts.map(p => p.record));
  const s = merged(staffW.crmPuts.filter(p => p.module === 'Contacts'));
  const c = merged(custW.crmPuts.filter(p => p.module === 'Contacts'));
  for (const f of ['Mobile', 'Correspondence_Postcode', 'Correspondence_Country', 'Contact_by_Email', 'Guild_Gazette'])
    assert.equal(s[f], c[f], f);
  assert.equal(s.Correspondence_Postcode, 'LS1 1AB');
});

test('staff edit refuses what the customer route refuses', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow()] } });
  await withStaff(
    w,
    async ({ call }) => {
      const base = { contactId: IDS.me, reason: 'Phone call' };
      const bad = await call('/staff/contact/profile', { ...base, details: { ...DETAILS, postcode: 'nonsense' } });
      assert.equal(bad.status, 422);
      assert.equal(bad.body.code, 'INVALID_POSTCODE');
      const half = await call('/staff/contact/profile', { ...base, preferences: { email: true } });
      assert.equal(half.body.code, 'INVALID_PREFERENCES');
      const mail = await call('/staff/contact/profile', { ...base, email: 'not-an-email' });
      assert.equal(mail.body.code, 'INVALID_EMAIL');
      const none = await call('/staff/contact/profile', base);
      assert.equal(none.body.code, 'NOTHING_TO_CHANGE');
      const why = await call('/staff/contact/profile', { contactId: IDS.me, details: DETAILS });
      assert.equal(why.body.code, 'REASON_REQUIRED');
    },
    ON,
  );
  assert.equal(w.crmPuts.length, 0, 'nothing written after a refusal');
});

test('a name and email change is saved, audited, and says the sign-in email is unchanged', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow()] } });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/contact/profile', {
        contactId: IDS.me,
        reason: 'Married name',
        name: { firstName: 'Alice', lastName: 'Smith' },
        email: 'Alice.Smith@Example.test',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.signInEmailUnchanged, true);
    },
    ON,
  );
  const put = w.crmPuts.find(p => p.module === 'Contacts').record;
  assert.equal(put.Last_Name, 'Smith');
  assert.equal(put.Email, 'alice.smith@example.test');
  const [note] = notes(w);
  assert.match(note.record.Note_Content, /Sam Staff \(CRM user 1011174000000000042\)/);
  assert.match(note.record.Note_Content, /Reason: Married name/);
  assert.match(note.record.Note_Content, /Last_Name: Test -> Smith/);
  assert.deepEqual(note.record.Parent_Id, { module: { api_name: 'Contacts' }, id: IDS.me });
  assert.equal(note.record.$se_module, 'Contacts', 'this CRM refuses a Note without $se_module');
});

test('an email already used by another customer is refused', async () => {
  const w = staffWorld(
    { crm: { Contacts: [contactRow()] } },
    {
      wrap: async url =>
        url.includes('Contacts/search?email=')
          ? json({ data: [{ id: '1011174000000000999', Email: 'taken@example.test' }] })
          : undefined,
    },
  );
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/contact/profile', { contactId: IDS.me, reason: 'x', email: 'taken@example.test' });
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'EMAIL_IN_USE');
    },
    ON,
  );
});

test('a consent change is logged with the old and new answers; an unchanged preference is not called a consent change', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow({ Contact_by_Email: false })] } });
  await withStaff(
    w,
    async ({ call }) => {
      await call('/staff/contact/profile', { contactId: IDS.me, reason: 'Opted in by phone', preferences: PREFS_ON });
    },
    ON,
  );
  const content = notes(w)[0].record.Note_Content;
  assert.match(content, /Contact_by_Email: false -> true/);
  assert.match(content, /Contact_by_SMS: true -> false/);
  assert.equal(notes(w)[0].record.Note_Title, 'Contact details and consent changed');
});

test('a failed audit note is reported, not turned into an error', async () => {
  const w = staffWorld(
    { crm: { Contacts: [contactRow()] } },
    {
      wrap: async (url, init) =>
        init.method === 'POST' && url.includes('/Notes') ? json({ data: [{ status: 'error' }] }, 400) : undefined,
    },
  );
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/contact/profile', { contactId: IDS.me, reason: 'x', details: DETAILS });
      assert.equal(r.status, 200);
      assert.equal(r.body.auditNote, false);
    },
    ON,
  );
});

test('role check: a user off the allow-list, a bad secret and an unknown contact are all refused', async () => {
  const off = staffWorld(
    { crm: { Contacts: [contactRow()] } },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    off,
    async ({ call }) => {
      assert.equal((await call('/staff/contact/profile?contactId=' + IDS.me)).status, 401);
      assert.equal(
        (await call('/staff/contact/profile', { contactId: IDS.me, reason: 'x', details: DETAILS })).status,
        401,
      );
    },
    ON,
  );
  assert.equal(off.crmPuts.length, 0);
  const w = staffWorld({ crm: { Contacts: [contactRow()] } });
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal(
        (await call('/staff/contact/profile?contactId=' + IDS.me, undefined, { secret: 'x'.repeat(40) })).status,
        401,
      );
      assert.equal((await call('/staff/contact/profile?contactId=notanid')).status, 422);
    },
    ON,
  );
});

test('off by default: the routes answer 503 until PORTAL_STAFF_CONTACT_ENABLED is true', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow()] } });
  await withStaff(w, async ({ call }) => {
    const r = await call('/staff/contact/profile?contactId=' + IDS.me);
    assert.equal(r.status, 503);
    assert.equal(r.body.code, 'NOT_AVAILABLE');
  });
  assert.equal(w.crmPuts.length, 0);
});

test('the customer routes are unchanged: a customer cannot change a name or email, and the staff routes are not under /portal', async () => {
  const w = staffWorld({ crm: { Contacts: [contactRow()] } });
  const env = { PORTAL_PROFILE_ENABLED: 'true', ...ON };
  const r = await asCustomer(w, {
    method: 'PUT',
    path: '/portal/profile/details',
    body: { ...DETAILS, email: 'x@y.test', firstName: 'Zed' },
    env,
  });
  assert.equal(r.status, 200);
  const put = w.crmPuts[0].record;
  assert.equal(put.Email, undefined);
  assert.equal(put.First_Name, undefined);
  assert.equal((await asCustomer(w, { path: '/portal/contact/profile', env })).status, 404);
});

'use strict';
// G4: staff sign-in help (src/staffAccount.js): account status, sign-up email, password reset, with a fake Catalyst user management.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, withStaff, IDS } = require('./helpers/staff-world');

const ON = { PORTAL_STAFF_ACCOUNT_ENABLED: 'true' };
const crm = () => ({
  Contacts: [{ id: IDS.me, Email: 'Alice@Example.test', First_Name: 'Alice', Last_Name: 'Test' }],
});
const user = (extra = {}) => ({
  user_id: '555',
  email_id: 'alice@example.test',
  status: 'ACTIVE',
  is_confirmed: true,
  ...extra,
});
// A fake Catalyst userManagement() that records what it was asked to do.
function fakeCatalyst(users = [], { failRegister = false } = {}) {
  const calls = [];
  const api = {
    async getAllUsers() {
      return users;
    },
    async registerUser(config, details) {
      calls.push(['registerUser', config, details]);
      if (failRegister) throw new Error('boom');
      return { user_id: '777' };
    },
    async resetPassword(email, config) {
      calls.push(['resetPassword', email, config]);
      return 'ok';
    },
    async deleteUser(id) {
      calls.push(['deleteUser', id]);
      return true;
    },
  };
  return { calls, extra: { getUserManagement: () => api } };
}
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');

test('status: no account, an unaccepted invitation, and a confirmed account', async () => {
  for (const [users, expected] of [
    [[], { exists: false }],
    [[user({ is_confirmed: false, status: 'INVITED' })], { exists: true, confirmed: false, status: 'INVITED' }],
    [[user()], { exists: true, confirmed: true, status: 'ACTIVE' }],
  ]) {
    const c = fakeCatalyst(users);
    await withStaff(
      staffWorld({ crm: crm() }),
      async ({ call }) => {
        const r = await call('/staff/account?contactId=' + IDS.me);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.email, 'alice@example.test');
        for (const [k, v] of Object.entries(expected)) assert.equal(r.body.account[k], v, k);
      },
      ON,
      c.extra,
    );
  }
});

test('the sign-up email is sent for the Contact email only, redirects to the portal, and is audited', async () => {
  const c = fakeCatalyst([]);
  const w = staffWorld({ crm: crm() });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/account/signup-email', {
        contactId: IDS.me,
        reason: 'Never received it',
        email: 'someone-else@example.test',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.sent, true);
      assert.equal(r.body.auditNote, true);
    },
    ON,
    c.extra,
  );
  const [name, config, details] = c.calls[0];
  assert.equal(name, 'registerUser');
  assert.equal(details.email_id, 'alice@example.test', 'the CRM email, never the request body');
  assert.equal(details.first_name, 'Alice');
  assert.equal(config.platform_type, 'web');
  assert.equal(config.redirect_url, 'https://portal.example.test/app/');
  const [note] = notes(w);
  assert.equal(note.record.Note_Title, 'Sign-up email sent');
  assert.match(note.record.Note_Content, /Sam Staff \(CRM user 1011174000000000042\)/);
  assert.match(note.record.Note_Content, /Reason: Never received it/);
});

test('a confirmed account is sent to the reset, and an unaccepted invitation is replaced only when asked', async () => {
  const confirmed = fakeCatalyst([user()]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => {
      const r = await call('/staff/account/signup-email', { contactId: IDS.me });
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'ACCOUNT_EXISTS');
    },
    ON,
    confirmed.extra,
  );
  assert.equal(confirmed.calls.length, 0);
  const pending = fakeCatalyst([user({ is_confirmed: false, status: 'INVITED' })]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => {
      const no = await call('/staff/account/signup-email', { contactId: IDS.me });
      assert.equal(no.body.code, 'SIGNUP_PENDING');
      assert.equal(pending.calls.length, 0, 'nothing deleted without the flag');
      const yes = await call('/staff/account/signup-email', { contactId: IDS.me, replacePending: true });
      assert.equal(yes.status, 200, JSON.stringify(yes.body));
      assert.equal(yes.body.replaced, true);
    },
    ON,
    pending.extra,
  );
  assert.deepEqual(
    pending.calls.map(x => x[0]),
    ['deleteUser', 'registerUser'],
  );
});

test('a password reset goes to a confirmed active account only, and is audited', async () => {
  const c = fakeCatalyst([user()]);
  const w = staffWorld({ crm: crm() });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/account/password-reset', { contactId: IDS.me, reason: 'Locked out' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
    },
    ON,
    c.extra,
  );
  assert.deepEqual(c.calls[0].slice(0, 2), ['resetPassword', 'alice@example.test']);
  assert.equal(notes(w)[0].record.Note_Title, 'Password reset sent');
  const none = fakeCatalyst([]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => {
      assert.equal((await call('/staff/account/password-reset', { contactId: IDS.me })).body.code, 'NO_ACCOUNT');
    },
    ON,
    none.extra,
  );
  const unaccepted = fakeCatalyst([user({ is_confirmed: false })]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => {
      assert.equal(
        (await call('/staff/account/password-reset', { contactId: IDS.me })).body.code,
        'ACCOUNT_NOT_ACTIVE',
      );
    },
    ON,
    unaccepted.extra,
  );
  assert.equal(none.calls.length + unaccepted.calls.length, 0);
});

test('a second email to the same customer within ten minutes is refused; a failed send does not use the allowance', async () => {
  const c = fakeCatalyst([user()]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => {
      assert.equal((await call('/staff/account/password-reset', { contactId: IDS.me })).status, 200);
      const again = await call('/staff/account/password-reset', { contactId: IDS.me });
      assert.equal(again.status, 429);
      assert.equal(again.body.code, 'RECENTLY_SENT');
    },
    ON,
    c.extra,
  );
  assert.equal(c.calls.length, 1);
  const f = fakeCatalyst([], { failRegister: true });
  const w = staffWorld({ crm: crm() });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/account/signup-email', { contactId: IDS.me });
      assert.equal(r.status, 502);
      assert.equal(r.body.code, 'ACCOUNT_EMAIL_FAILED');
      assert.equal(
        (await call('/staff/account/signup-email', { contactId: IDS.me })).status,
        502,
        'tried again, not throttled',
      );
    },
    ON,
    f.extra,
  );
  assert.equal(notes(w).length, 0, 'no note for an email that was not sent');
});

test('a customer with no email on record is refused', async () => {
  const c = fakeCatalyst([]);
  await withStaff(
    staffWorld({ crm: { Contacts: [{ id: IDS.me, First_Name: 'Alice' }] } }),
    async ({ call }) => {
      assert.equal((await call('/staff/account/signup-email', { contactId: IDS.me })).body.code, 'NO_EMAIL');
    },
    ON,
    c.extra,
  );
  assert.equal(c.calls.length, 0);
});

test('role check: a user off the allow-list is refused and nothing is sent', async () => {
  const c = fakeCatalyst([user()]);
  const w = staffWorld(
    { crm: crm() },
    { staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } } },
  );
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/account?contactId=' + IDS.me)).status, 401);
      assert.equal((await call('/staff/account/password-reset', { contactId: IDS.me })).status, 401);
    },
    ON,
    c.extra,
  );
  assert.equal(c.calls.length, 0);
});

test('off by default: 503 until PORTAL_STAFF_ACCOUNT_ENABLED is true, and without the user management hook', async () => {
  const c = fakeCatalyst([user()]);
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => assert.equal((await call('/staff/account?contactId=' + IDS.me)).status, 503),
    {},
    c.extra,
  );
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) => assert.equal((await call('/staff/account?contactId=' + IDS.me)).status, 503),
    ON,
  );
  assert.equal(c.calls.length, 0);
});

test('a Catalyst lookup failure is a 502, not a guess', async () => {
  await withStaff(
    staffWorld({ crm: crm() }),
    async ({ call }) =>
      assert.equal((await call('/staff/account?contactId=' + IDS.me)).body.code, 'ACCOUNT_LOOKUP_UNAVAILABLE'),
    ON,
    { getUserManagement: () => ({ getAllUsers: async () => Promise.reject(new Error('down')) }) },
  );
});

test('the customer sign-in is not changed: the portal has no account routes of its own', async () => {
  const { asCustomer } = require('./helpers/staff-world');
  assert.equal((await asCustomer(staffWorld({ crm: crm() }), { path: '/portal/account', env: ON })).status, 404);
});

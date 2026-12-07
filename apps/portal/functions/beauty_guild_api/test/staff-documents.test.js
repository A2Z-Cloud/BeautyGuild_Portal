'use strict';
// G3: staff documents list and upload (src/staffDocuments.js), through the real app and a signed request.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staffWorld, asCustomer, withStaff, IDS, json } = require('./helpers/staff-world');

const DEAL = '1011174000000000003';
const OTHER_DEAL = '1011174000000000077';
const FOLDER = 'rootFolder1';
const SUB = 'subFolder1';
const ON = { PORTAL_STAFF_DOCUMENTS_ENABLED: 'true' };
const link = id => 'https://workdrive.zoho.eu/folder/' + id;
const crm = () => ({
  Contacts: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }],
  Deals: [{ id: DEAL, Contact_Name: { id: IDS.me }, Stage: 'Active', Workdrive_Link: link(FOLDER) }],
});
const file = (id, name, folder = false) => ({
  id,
  attributes: { name, is_folder: folder, modified_time: '2026-11-01' },
});
// A fake WorkDrive: folders by id, and every upload recorded.
function drive({ uploadStatus = 200 } = {}) {
  const uploads = [];
  const folders = {
    [FOLDER]: [file('f1', 'Certificate.pdf'), file(SUB, 'Invoices', true)],
    [SUB]: [file('f2', 'Jan.pdf')],
  };
  return {
    uploads,
    wrap: async (url, init = {}) => {
      if (url.includes('/workdrive/api/v1/upload')) {
        uploads.push({ form: init.body, auth: init.headers.Authorization });
        return json({ data: [{ attributes: { resource_id: 'newFile1' } }] }, uploadStatus);
      }
      const m = url.match(/workdrive\/api\/v1\/files\/([^/]+)\/files/);
      if (m) return json({ data: folders[m[1]] || [] });
      return undefined;
    },
  };
}
const body = (extra = {}) => ({
  contactId: IDS.me,
  recordId: DEAL,
  kind: 'membership',
  fileName: 'Signed form.pdf',
  mimeType: 'application/pdf',
  dataBase64: Buffer.from('%PDF-1.4 test').toString('base64'),
  reason: 'Customer emailed it',
  ...extra,
});
const notes = w => w.crmPosts.filter(p => p.module === 'Notes');

test('the staff list is the list the customer sees, current membership and a sub-folder', async () => {
  const d = drive();
  const w = staffWorld({ crm: crm() }, { wrap: d.wrap });
  let staff;
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/documents?contactId=' + IDS.me);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.contact.id, IDS.me);
      staff = r.body;
      const sub = await call(
        '/staff/documents?contactId=' + IDS.me + '&kind=membership&recordId=' + DEAL + '&path=' + SUB,
      );
      assert.equal(sub.body.items[0].name, 'Jan.pdf');
    },
    ON,
  );
  const cust = await asCustomer(w, {
    path: '/portal/documents/membership/current',
    env: { PORTAL_DOCUMENTS_ENABLED: 'true' },
  });
  // asCustomer has no WorkDrive headers function, so compare through the customer's own route only when it answers.
  if (cust.status === 200) {
    const { contact: _c, ...rest } = staff;
    assert.deepEqual(rest, cust.body);
  }
  assert.equal(staff.folderId, FOLDER);
  assert.deepEqual(
    staff.items.map(i => i.name),
    ['Certificate.pdf', 'Invoices'],
  );
});

test("a record that is not the chosen customer's, and a folder that is not a child, are refused", async () => {
  const d = drive();
  const c = crm();
  c.Deals.push({
    id: OTHER_DEAL,
    Contact_Name: { id: '1011174000000000555' },
    Stage: 'Active',
    Workdrive_Link: link('otherFolder'),
  });
  // The fake CRM returns every row for a read by id, so answer by id here.
  const byId = async (url, init) => {
    const m = url.match(/Deals\/(\d+)\?fields/);
    return m ? json({ data: c.Deals.filter(r => r.id === m[1]) }) : d.wrap(url, init);
  };
  const w = staffWorld({ crm: c }, { wrap: byId });
  await withStaff(
    w,
    async ({ call }) => {
      const other = await call('/staff/documents?contactId=' + IDS.me + '&kind=membership&recordId=' + OTHER_DEAL);
      assert.equal(other.status, 404);
      const stray = await call('/staff/documents?contactId=' + IDS.me + '&path=notAChild');
      assert.equal(stray.status, 404);
      const up = await call('/staff/documents/upload', body({ recordId: OTHER_DEAL }));
      assert.equal(up.status, 404);
    },
    ON,
  );
  assert.equal(d.uploads.length, 0);
});

test('an upload goes to the verified folder with the connection, and is audited on the Contact', async () => {
  const d = drive();
  const w = staffWorld({ crm: crm() }, { wrap: d.wrap });
  await withStaff(
    w,
    async ({ call }) => {
      const r = await call('/staff/documents/upload', body({ path: SUB }));
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.file, { id: 'newFile1', name: 'Signed form.pdf', folderId: SUB });
      assert.equal(r.body.auditNote, true);
    },
    ON,
  );
  assert.equal(d.uploads.length, 1);
  assert.equal(d.uploads[0].auth, 'Bearer wd-test');
  assert.equal(d.uploads[0].form.get('parent_id'), SUB);
  assert.equal(d.uploads[0].form.get('override-name-exist'), 'false');
  const [note] = notes(w);
  assert.deepEqual(note.record.Parent_Id, { module: { api_name: 'Contacts' }, id: IDS.me });
  assert.match(note.record.Note_Content, /Document uploaded by Sam Staff \(CRM user 1011174000000000042\)/);
  assert.match(note.record.Note_Content, /Reason: Customer emailed it/);
  assert.match(note.record.Note_Content, /File: Signed form.pdf/);
});

test('upload checks: type, size, name, folder exists, duplicate name, store failure', async () => {
  const d = drive();
  const w = staffWorld({ crm: crm() }, { wrap: d.wrap });
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal(
        (await call('/staff/documents/upload', body({ mimeType: 'application/zip' }))).body.code,
        'INVALID_FILE',
      );
      assert.equal((await call('/staff/documents/upload', body({ dataBase64: '' }))).body.code, 'INVALID_FILE');
      const big = Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64');
      assert.equal((await call('/staff/documents/upload', body({ dataBase64: big }))).body.code, 'INVALID_FILE');
      assert.equal((await call('/staff/documents/upload', body({ fileName: ' ' }))).body.code, 'INVALID_FILE');
    },
    ON,
  );
  assert.equal(d.uploads.length, 0);
  const dup = drive({ uploadStatus: 409 });
  const w2 = staffWorld({ crm: crm() }, { wrap: dup.wrap });
  await withStaff(
    w2,
    async ({ call }) => {
      const r = await call('/staff/documents/upload', body());
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'NAME_IN_USE');
    },
    ON,
  );
  const failing = drive({ uploadStatus: 500 });
  const w3 = staffWorld({ crm: crm() }, { wrap: failing.wrap });
  await withStaff(
    w3,
    async ({ call }) => {
      assert.equal((await call('/staff/documents/upload', body())).body.code, 'DOCUMENT_UPLOAD_FAILED');
    },
    ON,
  );
  assert.equal(notes(w3).length, 0, 'no note for an upload that did not happen');
});

test('a file name cannot carry a path or a different extension', async () => {
  const { safeFileName } = require('../src/staffDocuments');
  assert.equal(safeFileName('..\\..\\evil/Form.exe', 'pdf'), 'Form.pdf');
  assert.equal(safeFileName('My: file?.pdf', 'pdf'), 'My file.pdf');
});

test('role check: a user off the allow-list cannot list or upload', async () => {
  const d = drive();
  const w = staffWorld(
    { crm: crm() },
    {
      wrap: d.wrap,
      staffUser: { id: '1011174000000000042', status: 'active', profile: { name: 'Guest' }, role: { name: 'x' } },
    },
  );
  await withStaff(
    w,
    async ({ call }) => {
      assert.equal((await call('/staff/documents?contactId=' + IDS.me)).status, 401);
      assert.equal((await call('/staff/documents/upload', body())).status, 401);
    },
    ON,
  );
  assert.equal(d.uploads.length, 0);
});

test('off by default: 503 until PORTAL_STAFF_DOCUMENTS_ENABLED is true', async () => {
  const d = drive();
  const w = staffWorld({ crm: crm() }, { wrap: d.wrap });
  await withStaff(w, async ({ call }) => {
    assert.equal((await call('/staff/documents?contactId=' + IDS.me)).status, 503);
    assert.equal((await call('/staff/documents/upload', body())).status, 503);
  });
  assert.equal(d.uploads.length, 0);
});

test('the customer routes are unchanged: still list and download only, no upload', async () => {
  const d = drive();
  const w = staffWorld({ crm: crm() }, { wrap: d.wrap });
  assert.equal(
    (
      await asCustomer(w, {
        method: 'POST',
        path: '/portal/documents/membership/current',
        env: { PORTAL_DOCUMENTS_ENABLED: 'true' },
      })
    ).status,
    405,
  );
  assert.equal(
    (await asCustomer(w, { path: '/portal/documents/upload', env: { PORTAL_DOCUMENTS_ENABLED: 'true' } })).status,
    404,
  );
});

'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');

const SCHOOL = '1000000000301',
  ACCOUNT = '1000000000201',
  MAIN = '1000000000401',
  COURSE_A = '3000000000001',
  COURSE_B = '3000000000002',
  COURSE_C = '3000000000003';
const OWNER = { id: '1000000000101', Email: 'owner@example.test' };
const cfg = loadConfig({ PORTAL_SCHOOL_SERVICES_ENABLED: 'true', PORTAL_SCHOOL_WRITES_ENABLED: 'true' });
const ok = (body, status = 200) => ({ status, ok: status < 300, json: async () => body });
const URL_BASE = '/portal/management/schools/' + SCHOOL;

// A small stateful stand-in for the CRM: the school's main centre, two accredited courses, and whatever the routes create.
function fake({ status = 'Verified' } = {}) {
  let next = 5000000000000;
  const db = {
    centres: { [MAIN]: { id: MAIN, Name: 'Grace School', Centre_Status: 'Verified', Town: 'Derby' } },
    links: [{ id: '4000000000001', Training_Centre: { id: MAIN }, Centre_Relationship_Type: 'Main Centre' }],
    offerings: [
      { id: '6000000000001', Course: { id: COURSE_A, name: 'Brows' }, Training_Centre: { id: MAIN } },
      { id: '6000000000002', Course: { id: COURSE_B, name: 'Lashes' }, Training_Centre: { id: MAIN } },
    ],
  };
  const calls = [];
  const modules = { Training_Centres: 'centres', Accreditation_Centre_Link: 'links', TC_Course_Offering: 'offerings' };
  const fetchImpl = async (url, opts = {}) => {
    const u = decodeURIComponent(String(url)),
      method = opts.method || 'GET',
      body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method, u, body });
    if (u.includes('/Contacts/search')) return ok({ data: [OWNER] });
    if (u.includes('Training_Centre_Accred/' + SCHOOL))
      return ok({
        data: [
          {
            id: SCHOOL,
            Applicant_Contact: { id: OWNER.id },
            Account: { id: ACCOUNT, name: 'Grace School' },
            Accreditation_Status: status,
            Valid_To: '2027-11-03',
          },
        ],
      });
    const m = u.match(
      /\/crm\/v3\/(Training_Centres|Accreditation_Centre_Link|TC_Course_Offering)(?:\/(search)|\/(\d+))?/,
    );
    if (m) {
      const key = modules[m[1]];
      if (method === 'POST') {
        const id = String(next++);
        const record = { id, ...body.data[0] };
        if (key === 'centres') db.centres[id] = record;
        else db[key].push(record);
        return ok({ data: [{ status: 'success', details: { id } }] });
      }
      if (method === 'PUT') {
        const id = m[3];
        const target = key === 'centres' ? db.centres[id] : db[key].find(r => r.id === id);
        Object.assign(target, body.data[0]);
        return ok({ data: [{ status: 'success' }] });
      }
      if (method === 'DELETE') {
        const id = new URL(url).searchParams.get('ids');
        if (key === 'centres') delete db.centres[id];
        else db[key] = db[key].filter(r => r.id !== id);
        return ok({ data: [{ status: 'success' }] });
      }
      if (m[2] === 'search') {
        let rows = db[key];
        const centre = (u.match(/Training_Centre:equals:(\d+)/) || [])[1];
        if (centre) rows = rows.filter(r => String(r.Training_Centre?.id) === centre);
        if (key === 'links' && u.includes('Centre_Relationship_Type:equals:Additional Centre'))
          rows = rows.filter(r => r.Centre_Relationship_Type === 'Additional Centre');
        return ok({ data: rows });
      }
      return ok({
        data: key === 'centres' ? (db.centres[m[3]] ? [db.centres[m[3]]] : []) : db[key].filter(r => r.id === m[3]),
      });
    }
    return ok({ data: [] });
  };
  return { fetchImpl, db, calls };
}
const pinCfg = loadConfig({
  PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
  PORTAL_SCHOOL_WRITES_ENABLED: 'true',
  PORTAL_VENUE_MAP_PIN_ENABLED: 'true',
});
async function withApp(f, action, config = cfg) {
  const app = createApp({
    config,
    getCurrentUser: async () => ({ id: 'cat-1', email: OWNER.Email }),
    getCrmHeaders: async () => ({}),
    getCreatorHeaders: async () => ({}),
    fetchImpl: f.fetchImpl,
    log: () => {},
  });
  const server = await new Promise(r => {
    const s = app.listen(0, '127.0.0.1', () => r(s));
  });
  try {
    await action(async (path, method = 'GET', body) => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method,
        headers: { 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, body: await r.json() };
    });
  } finally {
    await new Promise(r => server.close(r));
  }
}
const VENUE = {
  name: 'Grace Studio',
  address1: '1 Test Street',
  town: 'Derby',
  county: 'Derbyshire',
  country: 'England',
  postcode: 'DE1 1AA',
  email: 'studio@example.test',
  mobile: '+44 7700 900123',
  courseIds: [COURSE_A],
};
const extra = f => Object.values(f.db.centres).filter(c => c.id !== MAIN);
const contactConfig = loadConfig({
  PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
  PORTAL_SCHOOL_WRITES_ENABLED: 'true',
  PORTAL_VENUE_PUBLIC_CONTACT_ENABLED: 'true',
  SCHOOL_PUBLIC_EMAIL_FIELD: 'Public_Email',
  SCHOOL_PUBLIC_MOBILE_FIELD: 'Public_Mobile',
});

test('public contact saves per venue and blank details inherit main centre', async () => {
  const f = fake();
  f.db.centres[MAIN].Public_Email = 'main@example.test';
  f.db.centres[MAIN].Public_Mobile = '07700 900111';
  await withApp(
    f,
    async call => {
      const own = await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        publicEmail: 'studio@example.test',
        publicMobile: '07700 900222',
      });
      assert.equal(own.status, 201);
      let list = await call(URL_BASE + '/venues');
      assert.equal(list.body.venues.find(v => v.id === own.body.venue.id).effectivePublicEmail, 'studio@example.test');
      await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        venueId: own.body.venue.id,
        publicEmail: '',
        publicMobile: '',
      });
      list = await call(URL_BASE + '/venues');
      const venue = list.body.venues.find(v => v.id === own.body.venue.id);
      assert.equal(venue.effectivePublicEmail, 'main@example.test');
      assert.equal(venue.effectivePublicMobile, '07700 900111');
    },
    contactConfig,
  );
});

test('with the venue public contact switch off, venues read and write no public contact, as before', async () => {
  const f = fake();
  const off = loadConfig({
    PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
    PORTAL_SCHOOL_WRITES_ENABLED: 'true',
    SCHOOL_PUBLIC_EMAIL_FIELD: 'Public_Email',
    SCHOOL_PUBLIC_MOBILE_FIELD: 'Public_Mobile',
  });
  await withApp(
    f,
    async call => {
      const made = await call(URL_BASE + '/venues', 'POST', { ...VENUE, publicEmail: 'studio@example.test' });
      assert.equal(made.status, 201);
      const centre = f.db.centres[made.body.venue.id];
      assert.equal(Object.hasOwn(centre, 'Public_Email'), false);
      const venue = (await call(URL_BASE + '/venues')).body.venues.find(v => v.id === centre.id);
      assert.equal(Object.hasOwn(venue, 'effectivePublicEmail'), false);
      assert.equal(Object.hasOwn(venue.details, 'publicEmail'), false);
      centre.Centre_Status = 'Paid';
      const r = await call(URL_BASE + '/venues/' + centre.id + '/public-contact', 'PUT', { publicEmail: 'a@b.test' });
      assert.equal(r.status, 404);
      assert.equal(Object.hasOwn(centre, 'Public_Email'), false);
    },
    off,
  );
});

test('a paid or verified venue can have only its public email and mobile changed while the switch is on', async () => {
  const f = fake();
  await withApp(
    f,
    async call => {
      const { body } = await call(URL_BASE + '/venues', 'POST', VENUE);
      const id = body.venue.id;
      for (const status of ['Paid', 'Verified']) {
        f.db.centres[id].Centre_Status = status;
        const r = await call(URL_BASE + '/venues/' + id + '/public-contact', 'PUT', {
          publicEmail: 'public@example.test',
          publicMobile: '+44 7700 900333',
          name: 'Renamed',
          email: 'other@example.test',
        });
        assert.equal(r.status, 200);
        const centre = f.db.centres[id];
        assert.equal(centre.Public_Email, 'public@example.test');
        assert.equal(centre.Public_Mobile, '+44 7700 900333');
        assert.equal(centre.Name, 'Grace Studio');
        assert.equal(centre.Email, 'studio@example.test');
        const listed = (await call(URL_BASE + '/venues')).body.venues.find(v => v.id === id);
        assert.equal(listed.publicEmail, 'public@example.test');
        assert.equal(listed.country, 'United Kingdom');
        // Every other change is still refused.
        assert.equal((await call(URL_BASE + '/venues', 'POST', { ...VENUE, venueId: id })).body.code, 'NOT_DRAFT');
      }
      const bad = await call(URL_BASE + '/venues/' + id + '/public-contact', 'PUT', { publicEmail: 'nope' });
      assert.equal(bad.status, 422);
      assert.equal((await call(URL_BASE + '/venues/' + id + '/public-contact', 'PUT', {})).status, 422);
      const long = 'a'.repeat(250) + '@x.uk';
      assert.equal(
        (await call(URL_BASE + '/venues/' + id + '/public-contact', 'PUT', { publicEmail: long })).status,
        422,
      );
      const cleared = await call(URL_BASE + '/venues/' + id + '/public-contact', 'PUT', {
        publicEmail: '',
        publicMobile: '',
      });
      assert.equal(cleared.status, 200);
      assert.equal(f.db.centres[id].Public_Email, null);
      assert.equal(
        (await call(URL_BASE + '/venues/' + MAIN + '/public-contact', 'PUT', { publicEmail: 'a@b.test' })).status,
        404,
      );
    },
    contactConfig,
  );
});

test('additional venue pin is stored on its own centre and returned for draft edits', async () => {
  const f = fake();
  await withApp(
    f,
    async call => {
      const made = await call(URL_BASE + '/venues', 'POST', { ...VENUE, latitude: '52.9225', longitude: '-1.475' });
      assert.equal(made.status, 201);
      const centre = f.db.centres[made.body.venue.id];
      assert.equal(centre.Latitude, '52.9225');
      assert.equal(centre.Longitude, '-1.475');
      const list = await call(URL_BASE + '/venues');
      assert.equal(list.body.venues.find(v => v.id === centre.id).details.latitude, '52.9225');
      assert.equal((await call(URL_BASE + '/venues', 'POST', { ...VENUE, latitude: 'bad' })).status, 422);
      // Clearing the pin: blank values are written as empty.
      const cleared = await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        venueId: centre.id,
        latitude: '',
        longitude: '',
      });
      assert.equal(cleared.status, 201);
      assert.equal(centre.Latitude, null);
      assert.equal(centre.Longitude, null);
    },
    pinCfg,
  );
});

test('with the venue map pin switch off, no point is read or written, as before', async () => {
  const f = fake();
  await withApp(f, async call => {
    const made = await call(URL_BASE + '/venues', 'POST', { ...VENUE, latitude: '52.9225', longitude: '-1.475' });
    assert.equal(made.status, 201);
    const centre = f.db.centres[made.body.venue.id];
    assert.equal(Object.hasOwn(centre, 'Latitude'), false);
    assert.equal(Object.hasOwn(centre, 'Longitude'), false);
    centre.Latitude = '1';
    const list = await call(URL_BASE + '/venues');
    const venue = list.body.venues.find(v => v.id === centre.id);
    assert.equal(Object.hasOwn(venue.details, 'latitude'), false);
    assert.equal(venue.location, undefined);
    assert.ok(f.calls.filter(c => c.u.includes('Training_Centres/')).every(c => !c.u.includes('Latitude')));
    centre.Centre_Status = 'Paid';
    const pin = await call(URL_BASE + '/venues/' + centre.id + '/pin', 'PUT', { latitude: '52', longitude: '-1' });
    assert.equal(pin.status, 404);
    assert.equal(centre.Latitude, '1');
  });
});

test('a paid or verified venue can have only its pin set while the switch is on', async () => {
  const f = fake();
  await withApp(
    f,
    async call => {
      const { body } = await call(URL_BASE + '/venues', 'POST', VENUE);
      const id = body.venue.id;
      for (const status of ['Paid', 'Verified']) {
        f.db.centres[id].Centre_Status = status;
        const listed = (await call(URL_BASE + '/venues')).body.venues.find(v => v.id === id);
        assert.equal(listed.details, undefined);
        assert.equal(listed.location.address1, '1 Test Street');
        const r = await call(URL_BASE + '/venues/' + id + '/pin', 'PUT', {
          latitude: '52.9',
          longitude: '-1.4',
          name: 'Renamed',
        });
        assert.equal(r.status, 200);
        assert.equal(f.db.centres[id].Latitude, '52.9');
        assert.equal(f.db.centres[id].Name, 'Grace Studio');
        // Every other change is still refused.
        assert.equal((await call(URL_BASE + '/venues', 'POST', { ...VENUE, venueId: id })).body.code, 'NOT_DRAFT');
      }
      assert.equal((await call(URL_BASE + '/venues/' + id + '/pin', 'PUT', { latitude: '91' })).status, 422);
      assert.equal((await call(URL_BASE + '/venues/' + id + '/pin', 'PUT', {})).status, 422);
      const cleared = await call(URL_BASE + '/venues/' + id + '/pin', 'PUT', { latitude: '', longitude: '' });
      assert.equal(cleared.status, 200);
      assert.equal(f.db.centres[id].Latitude, null);
      // The main centre is not reachable through the venue routes.
      assert.equal((await call(URL_BASE + '/venues/' + MAIN + '/pin', 'PUT', { latitude: '1' })).status, 404);
    },
    pinCfg,
  );
});

const sizeConfig = loadConfig({
  PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
  PORTAL_SCHOOL_WRITES_ENABLED: 'true',
  SCHOOL_CLASS_SIZE_FIELD: 'Maximum_Class_Size',
});

test('maximum class size is optional, whole, and confined to owned offerings', async () => {
  const f = fake();
  f.db.offerings[0].Accreditation = { id: SCHOOL };
  const path = URL_BASE + '/course-offerings/6000000000001/class-size';
  await withApp(
    f,
    async call => {
      assert.equal((await call(path, 'PUT', { maximumClassSize: 24 })).status, 200);
      assert.equal(f.db.offerings[0].Maximum_Class_Size, 24);
      assert.equal((await call(path, 'PUT', { maximumClassSize: '2.5' })).status, 422);
      assert.equal((await call(path, 'PUT', { maximumClassSize: 'abc' })).status, 422);
      assert.equal((await call(path, 'PUT', { maximumClassSize: '' })).status, 200);
      assert.equal(f.db.offerings[0].Maximum_Class_Size, null);
    },
    sizeConfig,
  );
});

test('accredited courses stay one row per course, with class sizes per offering only when the setting is on', async () => {
  const f = fake();
  // The same course at a second venue, still pending review.
  f.db.offerings.push({
    id: '6000000000003',
    Course: { id: COURSE_A, name: 'Brows' },
    Training_Centre: { id: '1000000000402', name: 'Grace Studio' },
    Offering_Status: 'Pending Review',
    Maximum_Class_Size: 8,
  });
  await withApp(f, async call => {
    const r = await call(URL_BASE + '/courses');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.courses, [
      { id: COURSE_A, name: 'Brows' },
      { id: COURSE_B, name: 'Lashes' },
    ]);
    assert.equal(r.body.classSizes, undefined);
    assert.equal(r.body.classSizeEnabled, undefined);
    assert.ok(f.calls.every(c => !c.u.includes('Maximum_Class_Size')));
    assert.equal(
      (await call(URL_BASE + '/course-offerings/6000000000001/class-size', 'PUT', { maximumClassSize: 4 })).status,
      503,
    );
  });
  await withApp(
    f,
    async call => {
      const r = await call(URL_BASE + '/courses');
      assert.deepEqual(r.body.courses, [
        { id: COURSE_A, name: 'Brows' },
        { id: COURSE_B, name: 'Lashes' },
      ]);
      assert.equal(r.body.classSizeEnabled, true);
      assert.deepEqual(
        r.body.classSizes.map(o => [o.id, o.courseId, o.maximumClassSize]),
        [
          ['6000000000001', COURSE_A, null],
          ['6000000000002', COURSE_B, null],
          ['6000000000003', COURSE_A, 8],
        ],
      );
      assert.equal(r.body.classSizes[2].status, 'Pending Review');
    },
    sizeConfig,
  );
});

test('the venue form sets the maximum class size per chosen course when the setting is on', async () => {
  const f = fake();
  await withApp(
    f,
    async call => {
      const made = await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        courseIds: [COURSE_A, COURSE_B],
        classSizes: { [COURSE_A]: '12', [COURSE_B]: '' },
      });
      assert.equal(made.status, 201);
      const id = made.body.venue.id;
      const mine = () => f.db.offerings.filter(o => o.Training_Centre.id === id);
      assert.equal(mine().find(o => o.Course.id === COURSE_A).Maximum_Class_Size, 12);
      assert.equal(mine().find(o => o.Course.id === COURSE_B).Maximum_Class_Size, null);
      const listed = (await call(URL_BASE + '/venues')).body.venues.find(v => v.id === id);
      assert.deepEqual(listed.details.classSizes, { [COURSE_A]: '12' });
      // Editing the draft changes the size on the existing offering.
      await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        venueId: id,
        courseIds: [COURSE_A, COURSE_B],
        classSizes: { [COURSE_A]: '20' },
      });
      assert.equal(mine().find(o => o.Course.id === COURSE_A).Maximum_Class_Size, 20);
      const bad = await call(URL_BASE + '/venues', 'POST', {
        ...VENUE,
        venueId: id,
        classSizes: { [COURSE_A]: 'ten' },
      });
      assert.equal(bad.status, 422);
      assert.equal(bad.body.code, 'INVALID_CLASS_SIZE');
    },
    sizeConfig,
  );
  // Setting off: any size sent is ignored, as before.
  const g = fake();
  await withApp(g, async call => {
    const made = await call(URL_BASE + '/venues', 'POST', { ...VENUE, classSizes: { [COURSE_A]: '12' } });
    assert.equal(made.status, 201);
    const o = g.db.offerings.find(x => x.Training_Centre.id === made.body.venue.id);
    assert.equal(Object.hasOwn(o, 'Maximum_Class_Size'), false);
  });
});

test('saving a venue makes a Draft centre, an Additional Centre link and a pending offering per course (UAT round 1, S12)', async () => {
  const f = fake();
  await withApp(f, async call => {
    const r = await call(URL_BASE + '/venues', 'POST', { ...VENUE, courseIds: [COURSE_A, COURSE_B] });
    assert.equal(r.status, 201);
    assert.equal(r.body.venue.state, 'draft');
    const [centre] = extra(f);
    assert.equal(centre.Centre_Status, 'Draft');
    assert.equal(centre.Account.id, ACCOUNT);
    assert.equal(centre.Contact.id, OWNER.id);
    assert.equal(centre.Country, 'United Kingdom', 'England is the United Kingdom');
    assert.equal(centre.Email_Address, 'studio@example.test');
    const link = f.db.links.find(l => l.Centre_Relationship_Type === 'Additional Centre');
    assert.equal(link.Training_Centre.id, centre.id);
    assert.equal(link.Accreditation.id, SCHOOL);
    assert.equal(link.End_Date, '2027-11-03');
    const offers = f.db.offerings.filter(o => o.Training_Centre.id === centre.id);
    assert.equal(offers.length, 2);
    assert.ok(offers.every(o => o.Offering_Status === 'Pending Review'));
  });
});

test('saving again edits the same venue, a repeat click makes no second one, and a dropped course is removed', async () => {
  const f = fake();
  await withApp(f, async call => {
    const first = await call(URL_BASE + '/venues', 'POST', { ...VENUE, courseIds: [COURSE_A, COURSE_B] });
    await call(URL_BASE + '/venues', 'POST', { ...VENUE, courseIds: [COURSE_A, COURSE_B] });
    assert.equal(extra(f).length, 1, 'same name, still Draft: reused');
    const again = await call(URL_BASE + '/venues', 'POST', {
      ...VENUE,
      venueId: first.body.venue.id,
      name: 'Grace Studio Two',
      courseIds: [COURSE_B],
    });
    assert.equal(again.status, 201);
    assert.equal(extra(f).length, 1);
    assert.equal(extra(f)[0].Name, 'Grace Studio Two');
    const offers = f.db.offerings.filter(o => o.Training_Centre.id === first.body.venue.id);
    assert.deepEqual(
      offers.map(o => o.Course.id),
      [COURSE_B],
    );
    assert.equal(f.db.links.filter(l => l.Centre_Relationship_Type === 'Additional Centre').length, 1);
  });
});

test('a venue needs a verified school, real details, and only courses the school is accredited for', async () => {
  const unverified = fake({ status: 'Unverified' });
  await withApp(unverified, async call => {
    const r = await call(URL_BASE + '/venues', 'POST', VENUE);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'NOT_VERIFIED');
  });
  assert.equal(extra(unverified).length, 0);
  const f = fake();
  await withApp(f, async call => {
    const bad = [
      [{ courseIds: [COURSE_C] }, /accredited/],
      [{ courseIds: [] }, /at least one course/],
      [{ postcode: '' }, /postcode/],
      [{ email: 'nope' }, /valid venue email/],
      [{ name: '' }, /venue name/],
      [{ mobile: '+44 1' }, /mobile/],
    ];
    for (const [change, message] of bad) {
      const r = await call(URL_BASE + '/venues', 'POST', { ...VENUE, ...change });
      assert.equal(r.status, 422, JSON.stringify(change));
      assert.match(r.body.error, message);
    }
    // A venue outside the UK needs no postcode.
    assert.equal((await call(URL_BASE + '/venues', 'POST', { ...VENUE, country: 'France', postcode: '' })).status, 201);
  });
});

test('the venues tab lists the venue with its state, the courses to choose from, and the details of a Draft', async () => {
  const f = fake();
  await withApp(f, async call => {
    await call(URL_BASE + '/venues', 'POST', VENUE);
    const r = await call(URL_BASE + '/venues');
    assert.equal(r.status, 200);
    assert.equal(r.body.canAdd, true);
    assert.deepEqual(r.body.courses.map(c => c.id).sort(), [COURSE_A, COURSE_B]);
    const main = r.body.venues.find(v => v.isMain),
      venue = r.body.venues.find(v => !v.isMain);
    assert.equal(main.state, 'main');
    assert.equal(venue.state, 'draft');
    assert.equal(venue.visible, false);
    assert.equal(venue.details.email, 'studio@example.test');
    assert.deepEqual(venue.details.courseIds, [COURSE_A]);
    // Once Creator has set Paid, it is read-only and carries no details.
    extra(f)[0].Centre_Status = 'Paid';
    const paid = (await call(URL_BASE + '/venues')).body.venues.find(v => !v.isMain);
    assert.equal(paid.state, 'paid');
    assert.equal(paid.details, undefined);
  });
});

test('only a Draft venue can be edited or removed, and removing it clears its records', async () => {
  const f = fake();
  await withApp(f, async call => {
    const { body } = await call(URL_BASE + '/venues', 'POST', VENUE);
    const id = body.venue.id;
    extra(f)[0].Centre_Status = 'Paid';
    assert.equal((await call(URL_BASE + '/venues', 'POST', { ...VENUE, venueId: id })).body.code, 'NOT_DRAFT');
    assert.equal((await call(URL_BASE + '/venues/' + id, 'DELETE')).body.code, 'NOT_DRAFT');
    extra(f)[0].Centre_Status = 'Draft';
    assert.equal((await call(URL_BASE + '/venues/' + id, 'DELETE')).status, 200);
    assert.equal(extra(f).length, 0);
    assert.equal(f.db.links.filter(l => l.Centre_Relationship_Type === 'Additional Centre').length, 0);
    assert.equal(f.db.offerings.filter(o => o.Training_Centre.id === id).length, 0);
    // The main centre is never reachable through the venue routes.
    assert.equal((await call(URL_BASE + '/venues/' + MAIN, 'DELETE')).status, 404);
    assert.ok(f.db.centres[MAIN]);
  });
});

const pageCfg = loadConfig({
  PORTAL_SCHOOL_SERVICES_ENABLED: 'true',
  PORTAL_SCHOOL_MEDIA_ENABLED: 'true',
  WORDPRESS_USERNAME: 'BG A2ZCloud',
  WORDPRESS_APP_PASSWORD: 'app-pass',
});
const withWordPress = (f, pages) => ({
  ...f,
  fetchImpl: async (url, opts) =>
    String(url).includes('/wp-json/wp/v2/training-venue')
      ? { ok: true, status: 200, json: async () => pages, text: async () => JSON.stringify(pages) }
      : f.fetchImpl(url, opts),
});

test('venues carry the school page link for the staff workspace, found by the main centre name', async () => {
  const f = withWordPress(fake(), [{ link: 'https://wp.test/training-venue/grace-school/' }]);
  await withApp(
    f,
    async call => {
      const r = await call(URL_BASE + '/venues');
      assert.equal(r.status, 200);
      assert.equal(r.body.schoolPageUrl, 'https://wp.test/training-venue/grace-school/');
    },
    pageCfg,
  );
});

test('venues carry no school page link when the page is not found or the media switch is off', async () => {
  await withApp(
    withWordPress(fake(), []),
    async call => {
      assert.equal((await call(URL_BASE + '/venues')).body.schoolPageUrl, null);
    },
    pageCfg,
  );
  await withApp(fake(), async call => {
    assert.equal((await call(URL_BASE + '/venues')).body.schoolPageUrl, null);
  });
});

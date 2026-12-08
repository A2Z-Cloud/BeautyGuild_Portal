'use strict';
// Accreditation application: the V1 record set, plus the About/Website/socials/Facilities fields added to Training_Centres.
// A draft is the real set of CRM records V1 writes (Account, Training_Centres, Training_Centre_Accred at stage Draft,
// Accreditation_Centre_Link, TC_Course_Offering) and the applicant's phone and address on the Contact. Nothing is kept
// in a Note and Journey_ID is not used. Resume re-reads those records. The Contact comes from the verified email
// (resolveContact) and every record is checked against it; record ids sent by the browser are only ever hints that are
// fetched and verified, never trusted.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { phoneIssue } = require('./phone');
const { FACILITY_FIELDS } = require('./facilities');
const { isPaidStatus } = require('./catalogue');

const CRMID = /^\d{10,25}$/;
const DRAFT = 'Draft';
const AWAITING = 'Awaiting Payment';
const STANDARD = 'Standard Accreditation Annual';
const INTERNATIONAL = 'International Accreditation Annual';
const UK = new Set(['united kingdom', 'uk', 'great britain', 'england', 'scotland', 'wales', 'northern ireland']);
const START_WINDOW_DAYS = 30;
const q = v => encodeURIComponent(String(v));
const fail = (code, message, status = 422) => {
  throw new HttpError(status, code, message);
};

const ACC_FIELDS = [
  'Account',
  'Applicant_Contact',
  'Application_Stage',
  'Membership',
  'Accreditation_Level',
  'Valid_From',
  'Valid_To',
  'Number_of_Tutors',
  'Declaration_1_qualified_for_six_months',
  'Declaration_2_teaching_qualification',
  'Declaration_3_evidence_available',
  'Other_Tutors_Used',
  'Tutor_qualification_declaration_question',
  'Additional_Centres_Used',
  'Terms_Privacy_Accepted',
  'Payment_Status',
  'Stripe_Checkout_Session_ID',
  'Modified_Time',
  'Created_Time',
].join(',');
const CENTRE_FIELDS =
  'Name,Account,Contact,Email,Phone_Number,Mobile_Phone_Number,Address_Line_1,Address_Line_2,Address_Line_3,Town,County,Country,Postcode,' +
  'Latitude,Longitude,Contact_Name,Website,About_the_School,Facebook,Instagram,TikTok,LinkedIn,School_Image,School_Logo,' +
  'Parking,Changing_Area,Eating_Area,Disabled_Access,Free_Wifi,Air_Conditioning,Refreshments_Provided,Public_Transport_Nearby';
const FACILITY_KEYS = new Set(Object.keys(FACILITY_FIELDS));
const CONTACT_FIELDS =
  'Salutation,First_Name,Last_Name,Email,Phone,Mobile,Interests,Correspondence_Address_Line_1,Correspondence_Address_Line_2,Correspondence_Address_Line_3,Correspondence_Town,Correspondence_County,Correspondence_Postcode,Correspondence_Country';

const isUk = country =>
  UK.has(
    String(country || '')
      .trim()
      .toLowerCase(),
  );
// The accreditation applies to the training centre, so its country (not the applicant's home address) decides the level.
const levelFor = country => (country && !isUk(country) ? INTERNATIONAL : STANDARD);
const normCountry = country => (isUk(country) ? 'United Kingdom' : country);
const todayIso = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
// A one-year period runs to the day before the anniversary of its start date.
function annualPeriodEnd(startIso) {
  const d = new Date(startIso + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const placeholderName = contactId => 'Draft application - ' + contactId;
const stripPlaceholder = name => (name && /^Draft application - /.test(name) ? null : name || null);
// One saved-applications list entry for a Training_Centre_Accred Draft, shared by the search list and the by-id merge in crmDrafts.js.
const draftListItem = r => ({
  id: String(r.id),
  service: 'accreditation',
  journeyId: null,
  step: 0,
  updatedAt: r.Modified_Time || r.Created_Time || null,
  title: stripPlaceholder(r.Account?.name),
  status: 'Draft',
});
const yesNo = v =>
  v === true || v === 'Yes' || v === 'yes' ? 'Yes' : v === false || v === 'No' || v === 'no' ? 'No' : undefined;
const fromYesNo = v => (v === 'Yes' || v === true ? 'yes' : v === 'No' || v === false ? 'no' : '');

function str(value, max = 255) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' && typeof value !== 'number')
    fail('INVALID_ANSWERS', 'One of your answers is not valid.');
  // eslint-disable-next-line no-control-regex
  const s = String(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > max) fail('INVALID_ANSWERS', 'One of your answers is too long.');
  return s;
}
const flag = v => (v === 'yes' || v === true ? true : v === 'no' || v === false ? false : null);
// A latitude or longitude: a finite number within range, as text with up to seven decimals (about a centimetre), or '' for anything else.
function coordinate(value, max) {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= max ? String(Number(n.toFixed(7))) : '';
}
function strArray(value, allowed) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail('INVALID_ANSWERS', 'One of your answers is not valid.');
  return [...new Set(value.map(v => String(v)))].filter(v => allowed.has(v));
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
// The other tutors the applicant lists (UAT: names and emails up front, as V1 Step 9). A draft keeps the complete rows; a
// submit needs every row complete, with a valid email and no email used twice.
function readTutors(rows, { final, otherTutors }) {
  if (!otherTutors || rows === undefined || rows === null || rows === '') return [];
  if (!Array.isArray(rows) || rows.length > 50) fail('INVALID_ANSWERS', 'The tutor list is not valid.');
  const out = [],
    seen = new Set();
  for (const row of rows) {
    const firstName = str(row?.firstName, 60),
      surname = str(row?.surname, 60),
      email = str(row?.email, 254).toLowerCase();
    if (!firstName && !surname && !email) {
      if (final) fail('TUTORS_REQUIRED', 'Enter the first name, surname and email address of each tutor.');
      continue;
    }
    if (!firstName || !surname || !EMAIL.test(email)) {
      if (final) fail('TUTORS_REQUIRED', 'Enter the first name, surname and a valid email address for each tutor.');
      continue;
    }
    if (seen.has(email)) {
      if (final) fail('TUTORS_DUPLICATE', 'Each tutor needs a different email address.');
      continue;
    }
    seen.add(email);
    out.push({ firstName, surname, email });
  }
  return out;
}
// Reads the journey answers into one tidy shape. `final` adds the rules for submitting.
function readAnswers(a, { final = false, now = Date.now(), otherCourseField = '' } = {}) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) fail('INVALID_ANSWERS', 'Application answers are missing.');
  const country = a.country === 'Other' ? str(a.countryOther, 80) : str(a.country, 80);
  const contactCountry = a.contactCountry === 'Other' ? str(a.contactCountryOther, 80) : str(a.contactCountry, 80);
  const courseIds = Array.isArray(a.courseIds) ? a.courseIds.map(x => String(x)) : [];
  if (courseIds.length > 150 || courseIds.some(x => !CRMID.test(x)))
    fail('INVALID_COURSE', 'One of the selected courses is not valid.');
  const startDate = str(a.startDate, 10) || todayIso(now);
  const earliest = todayIso(now),
    latest = todayIso(now + START_WINDOW_DAYS * 864e5);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    Number.isNaN(Date.parse(startDate)) ||
    startDate < earliest ||
    startDate > latest
  ) {
    fail('INVALID_START_DATE', 'Choose a start date between today and one month from today.');
  }
  const otherTutors = flag(a.otherTutors);
  let tutorCount;
  if (otherTutors && a.tutorCount !== undefined && a.tutorCount !== '') {
    tutorCount = Number(a.tutorCount);
    if (!Number.isInteger(tutorCount) || tutorCount < 0 || tutorCount > 500)
      fail('INVALID_ANSWERS', 'Enter the number of tutors as a whole number.');
  }
  const tutors = readTutors(a.tutors, { final, otherTutors });
  if (tutors.length && tutorCount === undefined) tutorCount = tutors.length;
  const m = {
    tutors,
    phone: str(a.phone, 40),
    mobile: str(a.mobile, 40),
    address: {
      l1: str(a.address1),
      l2: str(a.address2),
      l3: str(a.address3),
      town: str(a.town),
      county: str(a.county),
      postcode: str(a.postcode, 20),
      country: contactCountry,
    },
    school: {
      name: str(a.centre, 100),
      email: str(a.centreEmail),
      phone: str(a.centrePhone, 40),
      mobile: str(a.centreMobile, 40),
      l1: str(a.centreAddress1),
      l2: str(a.centreAddress2),
      l3: str(a.centreAddress3),
      town: str(a.centreTown),
      county: str(a.centreCounty),
      postcode: str(a.centrePostcode, 20),
      country,
      // Where the school confirmed its centre is on the map (kept as text in the CRM). Blank unless it is a real point.
      latitude: coordinate(a.centreLatitude, 90),
      longitude: coordinate(a.centreLongitude, 180),
      contact: str(a.centreContact, 100),
      website: str(a.centreWebsite, 255),
      about: str(a.centreAbout, 2000),
      facebook: str(a.centreFacebook, 255),
      instagram: str(a.centreInstagram, 255),
      tiktok: str(a.centreTiktok, 255),
      linkedIn: str(a.centreLinkedIn, 255),
      facilities: strArray(a.centreFacilities, FACILITY_KEYS),
      imageUrl: str(a.centreImageUrl, 500),
      logoUrl: str(a.centreLogoUrl, 500),
    },
    declarations: [flag(a.qualifiedSixMonths), flag(a.teachingQualification), flag(a.evidenceAvailable)],
    otherTutors,
    tutorQualified: flag(a.tutorQualified),
    tutorCount,
    otherVenues: flag(a.additionalVenues),
    termsAccepted: a.terms === true || a.terms === 'true' ? true : a.terms === false ? false : null,
    courseIds: [...new Set(courseIds)],
    otherCourse: otherCourseField ? str(a.otherCourse, 200) : '',
    startDate,
  };
  if (m.school.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.school.email))
    fail('INVALID_EMAIL', 'Enter a valid centre email address.');
  for (const [label, value] of [
    ['your telephone', m.phone],
    ['your mobile', m.mobile],
    ['the centre telephone', m.school.phone],
    ['the centre mobile', m.school.mobile],
  ]) {
    const issue = phoneIssue(value);
    if (issue) fail('INVALID_PHONE', 'Check ' + label + ' number. ' + issue);
  }
  if (final) {
    const s = m.school;
    if (!m.mobile) fail('MOBILE_REQUIRED', 'Enter your mobile number.');
    if (!s.email) fail('CENTRE_REQUIRED', 'Enter the training centre email address.');
    if (!s.mobile) fail('CENTRE_REQUIRED', 'Enter the training centre mobile number.');
    if (!s.name) fail('CENTRE_REQUIRED', 'Enter your training school name.');
    if (!s.country) fail('CENTRE_REQUIRED', 'Choose your training centre country.');
    if (!s.l1 || !s.town) fail('CENTRE_REQUIRED', 'Enter your training centre address.');
    if (isUk(s.country) && !s.postcode) fail('CENTRE_REQUIRED', 'Enter your training centre postcode.');
    if (m.declarations.some(v => v !== true))
      fail('DECLARATIONS_REQUIRED', 'All three declarations must be confirmed to apply for accreditation.');
    if (m.termsAccepted !== true) fail('TERMS_REQUIRED', 'Accept the application terms to continue.');
    if (!m.courseIds.length && !m.otherCourse)
      fail(
        'COURSES_REQUIRED',
        otherCourseField
          ? 'Choose a GTi course or enter the course you want accredited.'
          : 'Choose at least one GTi course.',
      );
    if (m.otherTutors === null || m.otherVenues === null)
      fail('TUTORS_REQUIRED', 'Answer the tutor and venue questions.');
    if (m.otherTutors && (!m.tutors.length || (m.tutorCount && m.tutors.length !== m.tutorCount)))
      fail('TUTORS_REQUIRED', 'Enter the first name, surname and email address of each tutor.');
  }
  return m;
}

function createAccreditation({
  request,
  listCourses,
  expirePaymentSession,
  otherCourseField = '',
  log = console.log,
  now = Date.now,
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  retryDelayMs = 1500,
}) {
  let stagesChecked = 0;
  const data = r => (Array.isArray(r?.data) ? r.data : []);
  // CRM search lags real writes by up to about 30 seconds; a fetch by id does not. Retry only on an empty result.
  async function searchWithRetry(req, path, attempts = 3) {
    for (let i = 0; i < attempts; i++) {
      const rows = data(await request(req, 'GET', path));
      if (rows.length || i === attempts - 1) return rows;
      await sleep(retryDelayMs);
    }
    return [];
  }
  const search = async (req, path) => data(await request(req, 'GET', path));
  async function get(req, module, id, fields) {
    if (!CRMID.test(String(id))) return null;
    return data(await request(req, 'GET', module + '/' + id + '?fields=' + q(fields)))[0] || null;
  }
  async function create(req, module, record) {
    const out = await request(req, 'POST', module, { data: [record] });
    const id = out.data?.[0]?.details?.id;
    if (out.data?.[0]?.status !== 'success' || !id) fail('CREATE_UNCONFIRMED', 'CRM did not confirm the save.', 502);
    return String(id);
  }
  async function update(req, module, id, record) {
    const out = await request(req, 'PUT', module + '/' + id, { data: [record] });
    if (out.data?.[0]?.status !== 'success') fail('SAVE_INCOMPLETE', 'CRM did not confirm the save.', 502);
  }
  async function remove(req, module, ids) {
    if (!ids.length) return;
    const out = await request(req, 'DELETE', module + '?ids=' + q(ids.join(',')));
    const failed = (Array.isArray(out.data) ? out.data : []).filter(
      r => r.status !== 'success' && r.code !== 'RECORD_DOES_NOT_EXIST',
    );
    if (failed.length) fail('DELETE_UNCONFIRMED', 'CRM did not confirm discard.', 502);
  }
  // Fail closed unless the CRM stage list has the two stages this journey writes.
  async function ensureStages(req) {
    if (stagesChecked && now() - stagesChecked < 300000) return;
    const out = await request(req, 'GET', 'settings/fields?module=Training_Centre_Accred');
    const stage = (out.fields || []).find(f => f.api_name === 'Application_Stage');
    const values = (stage?.pick_list_values || []).map(x => x.actual_value || x.display_value);
    if (!values.includes(DRAFT) || !values.includes(AWAITING))
      fail('STAGE_NOT_READY', 'CRM accreditation stages are not configured.', 503);
    stagesChecked = now();
  }
  async function getOwned(req, id, person, { requireDraft = false } = {}) {
    const row = await get(
      req,
      'Training_Centre_Accred',
      id,
      ACC_FIELDS + (otherCourseField ? ',' + otherCourseField : ''),
    );
    if (!row?.id || String(row.Applicant_Contact?.id) !== String(person.id))
      fail('NOT_FOUND', 'Application not found.', 404);
    if (requireDraft && row.Application_Stage !== DRAFT)
      fail('NOT_DRAFT', 'This application can no longer be edited.', 409);
    return row;
  }
  const ownedCentre = (centre, person, accountId) =>
    Boolean(centre?.id) &&
    String(centre.Contact?.id) === String(person.id) &&
    (!accountId || String(centre.Account?.id) === String(accountId));
  // Finds the main-centre link and training centre of an accreditation. Hints from the browser are fetched and checked first.
  async function findRelated(req, acc, person, hints = {}) {
    const accountId = acc.Account?.id;
    let link = null,
      centre = null;
    if (hints.linkId) {
      const row = await get(
        req,
        'Accreditation_Centre_Link',
        hints.linkId,
        'Name,Accreditation,Training_Centre,Centre_Relationship_Type',
      );
      if (row && String(row.Accreditation?.id) === String(acc.id) && row.Centre_Relationship_Type === 'Main Centre')
        link = row;
    }
    if (!link) {
      const rows = await searchWithRetry(
        req,
        'Accreditation_Centre_Link/search?criteria=' +
          q('((Accreditation:equals:' + acc.id + ')and(Centre_Relationship_Type:equals:Main Centre))') +
          '&fields=' +
          q('Name,Accreditation,Training_Centre,Centre_Relationship_Type'),
      );
      link = rows.find(r => String(r.Accreditation?.id) === String(acc.id)) || null;
    }
    const centreId = link?.Training_Centre?.id || hints.centreId;
    if (centreId) {
      centre = await get(req, 'Training_Centres', centreId, CENTRE_FIELDS);
      if (centre && !ownedCentre(centre, person, accountId))
        fail('RECORD_MISMATCH', 'This application needs the Guild to review it.', 409);
    }
    // A save that stopped after the centre was created but before the link: find the centre through the Account.
    if (!centre && accountId) {
      const rows = await searchWithRetry(
        req,
        'Training_Centres/search?criteria=' + q('(Account:equals:' + accountId + ')') + '&fields=' + q(CENTRE_FIELDS),
      );
      centre = rows.find(r => ownedCentre(r, person, accountId)) || null;
    }
    return { link, centre };
  }
  async function verifyCourses(req, ids) {
    if (!ids.length) return;
    const known = new Set((await listCourses(req)).map(c => String(c.id)));
    if (ids.some(id => !known.has(id))) fail('INVALID_COURSE', 'One of the selected courses is not available.');
  }
  async function writeContact(req, person, m) {
    const record = {
      Phone: m.phone || undefined,
      Mobile: m.mobile || undefined,
      Correspondence_Address_Line_1: m.address.l1 || undefined,
      Correspondence_Address_Line_2: m.address.l2 || undefined,
      Correspondence_Address_Line_3: m.address.l3 || undefined,
      Correspondence_Postcode: m.address.postcode || undefined,
      Correspondence_Town: m.address.town || undefined,
      Correspondence_County: m.address.county || undefined,
      Correspondence_Country: normCountry(m.address.country) || undefined,
    };
    if (Object.values(record).some(Boolean)) await update(req, 'Contacts', person.id, record);
  }
  function centreRecord(m, person, accountId, isNew) {
    const s = m.school;
    // On an update, an emptied field is cleared (null); on create it is simply left out.
    const v = x => x || (isNew ? undefined : null);
    return {
      Latitude: v(s.latitude),
      Longitude: v(s.longitude),
      Name: s.name || placeholderName(person.id),
      Account: { id: accountId },
      Contact: { id: person.id },
      Email: v(s.email),
      // The WordPress sync reads this field, not Email.
      Email_Address: v(s.email),
      Phone_Number: v(s.phone),
      Mobile_Phone_Number: v(s.mobile),
      Address_Line_1: v(s.l1),
      Address_Line_2: v(s.l2),
      Address_Line_3: v(s.l3),
      Town: v(s.town),
      County: v(s.county),
      Country: v(normCountry(s.country)),
      Postcode: v(s.postcode),
      Contact_Name: v(s.contact),
      Website: v(s.website),
      About_the_School: v(s.about),
      Facebook: v(s.facebook),
      Instagram: v(s.instagram),
      TikTok: v(s.tiktok),
      LinkedIn: v(s.linkedIn),
      School_Image: v(s.imageUrl),
      School_Logo: v(s.logoUrl),
      ...Object.fromEntries(Object.entries(FACILITY_FIELDS).map(([key, field]) => [field, s.facilities.includes(key)])),
      ...(isNew ? { Centre_Status: 'Unverified' } : {}),
    };
  }
  function accRecord(m, person, accountId, isNew) {
    const [d1, d2, d3] = m.declarations;
    return {
      Applicant_Contact: { id: person.id },
      Account: { id: accountId },
      Accreditation_Level: levelFor(m.school.country),
      Accreditation_Status: isNew ? 'Unverified' : undefined,
      Valid_From: m.startDate,
      Valid_To: annualPeriodEnd(m.startDate),
      ...(otherCourseField ? { [otherCourseField]: m.otherCourse || null } : {}),
      Declaration_1_qualified_for_six_months: yesNo(d1),
      Declaration_2_teaching_qualification: yesNo(d2),
      Declaration_3_evidence_available: yesNo(d3),
      Other_Tutors_Used: m.otherTutors === null ? undefined : m.otherTutors,
      Tutor_qualification_declaration_question: m.otherTutors ? yesNo(m.tutorQualified) : undefined,
      Number_of_Tutors: m.otherTutors && m.tutorCount ? m.tutorCount : undefined,
      Additional_Centres_Used: yesNo(m.otherVenues),
      Terms_Privacy_Accepted: m.termsAccepted === null ? undefined : m.termsAccepted,
      ...(isNew ? { Payment_Status: 'Not Paid' } : {}),
    };
  }
  // Keeps one TC_Course_Offering per selected course. Pending offerings the applicant has since unselected are removed.
  async function syncCourses(req, m, accId, centreId, linkId, validTo, isNewAcc) {
    const name = (m.school.name || 'Draft application') + ' - Course Offering';
    let existing = [];
    if (!isNewAcc) {
      const path =
        'TC_Course_Offering/search?criteria=' +
        q('((Accreditation:equals:' + accId + ')and(Training_Centre:equals:' + centreId + '))') +
        '&fields=' +
        q('Course,Offering_Status');
      existing = await search(req, path);
      if (!existing.length && m.courseIds.length) existing = await searchWithRetry(req, path);
    }
    const have = new Set(existing.map(r => String(r.Course?.id)).filter(Boolean));
    const want = new Set(m.courseIds);
    for (const id of m.courseIds) {
      if (have.has(id)) continue;
      await create(req, 'TC_Course_Offering', {
        Name: name,
        Course: { id },
        Training_Centre: { id: centreId },
        Accreditation: { id: accId },
        Accreditation_Centre_Link: { id: linkId },
        Offering_Status: 'Pending Review',
        Valid_From: m.startDate,
        Valid_To: validTo,
      });
    }
    const stale = existing
      .filter(
        r =>
          r.Course?.id &&
          !want.has(String(r.Course.id)) &&
          (!r.Offering_Status || r.Offering_Status === 'Pending Review'),
      )
      .map(r => String(r.id));
    await remove(req, 'TC_Course_Offering', stale);
  }
  const currentMembership = (deal, today) =>
    deal.Stage === 'Active' &&
    ['associate', 'full', 'international'].some(p =>
      String(deal.Membership_Type || '')
        .toLowerCase()
        .startsWith(p),
    ) &&
    !(deal.Start_Date && deal.Start_Date > today) &&
    !(deal.Expiry_Date && deal.Expiry_Date < today);
  // The applicant's own current membership, to link on the accreditation (a member has one). A failed lookup never blocks the save.
  async function currentMembershipId(req, personId) {
    try {
      const today = todayIso(now());
      const deals = await search(
        req,
        'Deals/search?criteria=' +
          q('(Contact_Name:equals:' + personId + ')') +
          '&fields=' +
          q('Stage,Membership_Type,Start_Date,Expiry_Date'),
      );
      const current = deals
        .filter(d => currentMembership(d, today))
        .sort((a, b) => String(b.Start_Date || '').localeCompare(String(a.Start_Date || '')));
      return current.length ? String(current[0].id) : null;
    } catch (err) {
      log('membership link lookup failed', err && err.code, err && err.message);
      return null;
    }
  }
  // Links each listed tutor to the school as V1 does: the tutor's Contact is reused (or created) and a Tutor_Relationships row
  // links it. A tutor starts Inactive unless they already hold a current membership. One tutor failing never blocks the save.
  // Tutors removed from the list are unlinked, but only on the Account this journey created for the application.
  async function syncTutors(req, m, accountId, person) {
    if (m.otherTutors === null) return;
    const wanted = m.otherTutors ? m.tutors.filter(t => t.email !== String(person.Email || '').toLowerCase()) : [];
    const existing = await search(
      req,
      'Tutor_Relationships/search?criteria=' +
        q('(Account:equals:' + accountId + ')') +
        '&fields=' +
        q('Tutor_Contact,Status'),
    );
    const linked = new Set(existing.map(r => String(r.Tutor_Contact?.id)));
    const keep = new Set();
    for (const t of wanted) {
      try {
        const found = (await search(req, 'Contacts/search?email=' + q(t.email) + '&fields=Email')).filter(
          c =>
            String(c.Email || '')
              .trim()
              .toLowerCase() === t.email,
        );
        if (found.length > 1) {
          log('tutor email matches several contacts', t.email);
          continue;
        }
        let id = found[0]?.id ? String(found[0].id) : null;
        const isExisting = Boolean(id);
        if (!id) id = await create(req, 'Contacts', { Email: t.email, First_Name: t.firstName, Last_Name: t.surname });
        keep.add(id);
        if (linked.has(id)) continue;
        let status = 'Inactive';
        if (isExisting) {
          const today = todayIso(now());
          const deals = await search(
            req,
            'Deals/search?criteria=' +
              q('(Contact_Name:equals:' + id + ')') +
              '&fields=' +
              q('Stage,Membership_Type,Start_Date,Expiry_Date'),
          );
          if (deals.some(d => currentMembership(d, today))) status = 'Active';
        }
        await create(req, 'Tutor_Relationships', {
          Name: t.firstName + ' ' + t.surname,
          Account: { id: accountId },
          Tutor_Contact: { id },
          Status: status,
        });
      } catch (err) {
        log('tutor link failed', t.email, err && err.code, err && err.message);
      }
    }
    const stale = existing
      .filter(r => r.Tutor_Contact?.id && !keep.has(String(r.Tutor_Contact.id)))
      .map(r => String(r.id));
    await remove(req, 'Tutor_Relationships', stale);
  }
  // The tutors linked to this application's Account, as the rows the form shows.
  async function readLinkedTutors(req, acc) {
    if (!acc.Account?.id) return [];
    const rels = await search(
      req,
      'Tutor_Relationships/search?criteria=' +
        q('(Account:equals:' + acc.Account.id + ')') +
        '&fields=' +
        q('Tutor_Contact'),
    );
    const rows = [];
    for (const r of rels.slice(0, 50)) {
      const c = r.Tutor_Contact?.id
        ? await get(req, 'Contacts', r.Tutor_Contact.id, 'First_Name,Last_Name,Email')
        : null;
      if (c?.Email)
        rows.push({ firstName: c.First_Name || '', surname: c.Last_Name || '', email: String(c.Email).toLowerCase() });
    }
    return rows;
  }
  // One path for save and submit. The stage only moves to Awaiting Payment once every related record is written.
  async function persist(req, person, m, acc, hints, { submit }) {
    const validTo = annualPeriodEnd(m.startDate);
    await writeContact(req, person, m);
    let accountId = acc?.Account?.id;
    const schoolName = m.school.name;
    if (!accountId)
      accountId = await create(req, 'Accounts', { Account_Name: schoolName || placeholderName(person.id) });
    else if (schoolName && acc.Account?.name === placeholderName(person.id)) {
      // Only the placeholder this journey created is ever renamed, never a school's real Account.
      await update(req, 'Accounts', accountId, { Account_Name: schoolName });
    }
    const related = acc ? await findRelated(req, acc, person, hints) : { link: null, centre: null };
    let centreId = related.centre?.id;
    if (centreId) await update(req, 'Training_Centres', centreId, centreRecord(m, person, accountId, false));
    else centreId = await create(req, 'Training_Centres', centreRecord(m, person, accountId, true));
    const isNew = !acc;
    let accId = acc?.id;
    const record = accRecord(m, person, accountId, isNew);
    // A member's accreditation is linked to their membership (Guild, 5 November 2026). Someone buying a membership in the same payment has
    // none yet: the payment app links it once the membership exists. A later save moves a stale link (for example after an upgrade).
    const membershipId = await currentMembershipId(req, person.id);
    if (membershipId) record.Membership = { id: membershipId };
    if (isNew) accId = await create(req, 'Training_Centre_Accred', { ...record, Application_Stage: DRAFT });
    else await update(req, 'Training_Centre_Accred', accId, record);
    const linkName = (schoolName || placeholderName(person.id)) + ' - Main Centre';
    let linkId = related.link?.id;
    if (linkId) {
      if (related.link.Name !== linkName) await update(req, 'Accreditation_Centre_Link', linkId, { Name: linkName });
    } else {
      linkId = await create(req, 'Accreditation_Centre_Link', {
        Name: linkName,
        Accreditation: { id: accId },
        Training_Centre: { id: centreId },
        Centre_Relationship_Type: 'Main Centre',
        Start_Date: m.startDate,
        End_Date: validTo,
      });
    }
    await syncCourses(req, m, accId, centreId, linkId, validTo, isNew);
    await syncTutors(req, m, accountId, person);
    if (submit) {
      await update(req, 'Training_Centre_Accred', accId, {
        Application_Stage: AWAITING,
        Terms_Accepted_Date: new Date(now()).toISOString().split('.')[0] + '+00:00',
        Purchase_Type: 'New Accreditation',
        Application_Source: 'Portal',
        Payment_Status: 'Not Paid',
      });
    }
    return {
      id: String(accId),
      accountId: String(accountId),
      centreId: String(centreId),
      linkId: String(linkId),
      validFrom: m.startDate,
      validTo,
      level: levelFor(m.school.country),
      schoolName: stripPlaceholder(schoolName),
    };
  }

  return {
    async reopen(req, id, person, hints = {}) {
      const acc = await getOwned(req, id, person);
      if (acc.Application_Stage !== AWAITING || isPaidStatus(acc.Payment_Status))
        fail('NOT_EDITABLE', 'This application cannot be edited after payment.', 409);
      await expirePaymentSession(id, acc.Stripe_Checkout_Session_ID);
      const latest = await getOwned(req, id, person);
      if (latest.Application_Stage !== AWAITING || isPaidStatus(latest.Payment_Status))
        fail('NOT_EDITABLE', 'This application cannot be edited after payment.', 409);
      await update(req, 'Training_Centre_Accred', id, {
        Application_Stage: DRAFT,
        Payment_Status: 'Not Paid',
        Stripe_Checkout_Session_ID: null,
      });
      return this.read(req, id, person, hints);
    },
    async save(req, body, person, existingId) {
      await ensureStages(req);
      const m = readAnswers(body.answers, { now: now(), otherCourseField });
      await verifyCourses(req, m.courseIds);
      const acc = existingId ? await getOwned(req, existingId, person, { requireDraft: true }) : null;
      const out = await persist(req, person, m, acc, body.related || {}, { submit: false });
      return {
        id: out.id,
        service: 'accreditation',
        journeyId: body.journeyId,
        revision: 1,
        step: body.step,
        savedAt: new Date(now()).toISOString(),
        answers: body.answers,
        related: { centreId: out.centreId, linkId: out.linkId },
      };
    },
    async submit(req, body, person, existingId) {
      await ensureStages(req);
      const acc = existingId ? await getOwned(req, existingId, person) : null;
      if (acc && acc.Application_Stage !== DRAFT) {
        // A retry after a successful submit, or a return to pay: nothing is written again.
        if (acc.Application_Stage === AWAITING && !isPaidStatus(acc.Payment_Status))
          return { accreditation: summary(acc) };
        fail('NOT_DRAFT', 'This application can no longer be edited.', 409);
      }
      const m = readAnswers(body.answers, { final: true, now: now(), otherCourseField });
      await verifyCourses(req, m.courseIds);
      const out = await persist(req, person, m, acc, body.related || {}, { submit: true });
      return {
        accreditation: {
          id: out.id,
          level: out.level,
          international: out.level === INTERNATIONAL,
          applicationStage: AWAITING,
          validFrom: out.validFrom,
          validTo: out.validTo,
          schoolName: out.schoolName,
          related: { centreId: String(out.centreId), linkId: String(out.linkId) },
          courseIds: m.courseIds,
        },
      };
    },
    // `hints` are the centre, link and course ids the browser remembered from the save a moment ago. A CRM search can miss rows created in the last
    // minute or two, so with the ids the rows are fetched directly (findRelated checks each belongs to this application) and the form is not blank.
    async read(req, id, person, hints = {}) {
      const acc = await getOwned(req, id, person);
      if (acc.Application_Stage !== DRAFT) fail('NOT_DRAFT', 'This application can no longer be edited.', 409);
      const { link, centre } = await findRelated(req, acc, person, hints);
      const offerings = await searchWithRetry(
        req,
        'TC_Course_Offering/search?criteria=' + q('(Accreditation:equals:' + acc.id + ')') + '&fields=Course',
        2,
      );
      const contact = await get(req, 'Contacts', person.id, CONTACT_FIELDS);
      const tutors = await readLinkedTutors(req, acc);
      const answers = {
        ...contactAnswers(contact),
        centre: stripPlaceholder(centre?.Name) || '',
        country: centre?.Country || '',
        centreEmail: centre?.Email || '',
        centrePhone: centre?.Phone_Number || '',
        centreMobile: centre?.Mobile_Phone_Number || '',
        centreAddress1: centre?.Address_Line_1 || '',
        centreAddress2: centre?.Address_Line_2 || '',
        centreAddress3: centre?.Address_Line_3 || '',
        centreTown: centre?.Town || '',
        centreCounty: centre?.County || '',
        centrePostcode: centre?.Postcode || '',
        centreLatitude: centre?.Latitude || '',
        centreLongitude: centre?.Longitude || '',
        centreContact: centre?.Contact_Name || '',
        centreWebsite: centre?.Website || '',
        centreAbout: centre?.About_the_School || '',
        centreFacebook: centre?.Facebook || '',
        centreInstagram: centre?.Instagram || '',
        centreTiktok: centre?.TikTok || '',
        centreLinkedIn: centre?.LinkedIn || '',
        centreFacilities: Object.entries(FACILITY_FIELDS)
          .filter(([, field]) => centre?.[field])
          .map(([key]) => key),
        centreImageUrl: centre?.School_Image || '',
        centreLogoUrl: centre?.School_Logo || '',
        qualifiedSixMonths: fromYesNo(acc.Declaration_1_qualified_for_six_months),
        teachingQualification: fromYesNo(acc.Declaration_2_teaching_qualification),
        evidenceAvailable: fromYesNo(acc.Declaration_3_evidence_available),
        otherTutors: fromYesNo(acc.Other_Tutors_Used),
        tutorQualified: fromYesNo(acc.Tutor_qualification_declaration_question),
        tutorCount: acc.Number_of_Tutors ?? (tutors.length || ''),
        tutors,
        additionalVenues: fromYesNo(acc.Additional_Centres_Used),
        terms: acc.Terms_Privacy_Accepted === true,
        courseIds: offerings.length
          ? offerings.map(o => String(o.Course?.id)).filter(Boolean)
          : (Array.isArray(hints.courseIds) ? hints.courseIds : []).map(String).filter(i => CRMID.test(i)),
        ...(otherCourseField ? { otherCourse: acc[otherCourseField] || '' } : {}),
        startDate: acc.Valid_From || '',
      };
      return {
        id: String(acc.id),
        service: 'accreditation',
        journeyId: crypto.randomUUID(),
        revision: 1,
        step: 0,
        savedAt: acc.Modified_Time || acc.Created_Time || null,
        answers,
        related: { centreId: centre?.id ? String(centre.id) : null, linkId: link?.id ? String(link.id) : null },
      };
    },
    async discard(req, id, person) {
      const acc = await getOwned(req, id, person, { requireDraft: true });
      const offerings = await search(
        req,
        'TC_Course_Offering/search?criteria=' + q('(Accreditation:equals:' + acc.id + ')') + '&fields=Course',
      );
      await remove(
        req,
        'TC_Course_Offering',
        offerings.map(o => String(o.id)).filter(i => CRMID.test(i)),
      );
      const links = await search(
        req,
        'Accreditation_Centre_Link/search?criteria=' + q('(Accreditation:equals:' + acc.id + ')') + '&fields=Name',
      );
      await remove(
        req,
        'Accreditation_Centre_Link',
        links.map(l => String(l.id)).filter(i => CRMID.test(i)),
      );
      // The Account and Training Centre are left alone: they may be shared records. Only this application's own rows go.
      await remove(req, 'Training_Centre_Accred', [String(acc.id)]);
    },
    async list(req, person) {
      const rows = [];
      for (let page = 1; page <= 10; page++) {
        const batch = await search(
          req,
          'Training_Centre_Accred/search?criteria=' +
            q('((Applicant_Contact:equals:' + person.id + ')and(Application_Stage:equals:' + DRAFT + '))') +
            '&fields=' +
            q('Account,Applicant_Contact,Application_Stage,Modified_Time,Created_Time') +
            '&page=' +
            page +
            '&per_page=200',
        );
        rows.push(...batch);
        if (batch.length < 200) break;
        if (page === 10) fail('DRAFT_LIST_LIMIT', 'Too many drafts to list safely.', 503);
      }
      return rows
        .filter(r => String(r.Applicant_Contact?.id) === String(person.id) && r.Application_Stage === DRAFT)
        .map(draftListItem);
    },
  };
}

function summary(acc) {
  return {
    id: String(acc.id),
    level: acc.Accreditation_Level,
    international: acc.Accreditation_Level === INTERNATIONAL,
    applicationStage: acc.Application_Stage,
    validFrom: acc.Valid_From || null,
    validTo: acc.Valid_To || null,
    schoolName: stripPlaceholder(acc.Account?.name),
  };
}
// The applicant's details as held on the CRM Contact (resume shows the current Contact values).
function contactAnswers(c) {
  const v = x => (x === undefined || x === null ? '' : String(x));
  return {
    title: v(c?.Salutation),
    firstName: v(c?.First_Name),
    lastName: v(c?.Last_Name),
    email: v(c?.Email),
    phone: v(c?.Phone),
    mobile: v(c?.Mobile),
    address1: v(c?.Correspondence_Address_Line_1),
    address2: v(c?.Correspondence_Address_Line_2),
    address3: v(c?.Correspondence_Address_Line_3),
    town: v(c?.Correspondence_Town),
    county: v(c?.Correspondence_County),
    postcode: v(c?.Correspondence_Postcode),
    contactCountry: v(c?.Correspondence_Country),
  };
}

module.exports = {
  createAccreditation,
  readAnswers,
  annualPeriodEnd,
  levelFor,
  isUk,
  stripPlaceholder,
  draftListItem,
  START_WINDOW_DAYS,
};

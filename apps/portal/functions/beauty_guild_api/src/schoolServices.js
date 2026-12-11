'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { resolveContact } = require('./records');
const { isPaidStatus, isPayableAccreditation } = require('./catalogue');
const { assess, isRegistrationCodeField } = require('./publicSchoolVerification');
const { FACILITY_FIELDS } = require('./facilities');
const { findSchoolPageUrl } = require('./wordpress');
const { phoneIssue } = require('./phone');
const ID = /^\d{10,25}$/;
// Centre_Status for an additional venue: saved as Draft, Paid once Creator has the payment, Verified once the Guild checks it.
const VENUE_STATES = { Draft: 'draft', Paid: 'paid', Verified: 'verified' };
const ACCREDITED = /^(verified|accredited)$/i;
const VENUE_FIELDS =
  'Name,Town,Address_Line_1,Address_Line_2,Address_Line_3,County,Country,Postcode,Email,Phone_Number,Mobile_Phone_Number,Contact_Name';
// A point on the map, written only when the page sends it: numbers in range, or cleared when sent blank. Returns the CRM fields to set.
function mapPoint(body, code) {
  const record = {};
  for (const [key, field, max] of [
    ['latitude', 'Latitude', 90],
    ['longitude', 'Longitude', 180],
  ]) {
    if (!Object.hasOwn(body, key)) continue;
    const raw = body[key];
    if (raw === null || raw === '') {
      record[field] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || Math.abs(n) > max) fail(field + ' is not a valid map point.', 422, code);
    record[field] = String(Number(n.toFixed(7)));
  }
  return record;
}
const UK_COUNTRIES = new Set(['united kingdom', 'uk', 'england', 'scotland', 'wales', 'northern ireland']);
const esc = v => encodeURIComponent(String(v));
const fail = (message, status = 502, code = 'SERVICE_UNAVAILABLE') => {
  throw new HttpError(status, code, message);
};
// Creator names the fields made from a label as the label with underscores (Books_Invoice_Number); the older ones are lower case.
// Read either, so a change of spelling in Creator cannot blank the page.
const pick = (r, ...names) => {
  for (const n of names) if (r[n] !== undefined && r[n] !== null && r[n] !== '') return r[n];
  return null;
};
// The Creator file field that holds the invoice PDF Creator fetched from Books (Invoice Records > Invoice PDF).
const PDF_FIELD = 'Invoice_PDF';
const MAX_PDF = 5 * 1024 * 1024;
const money = v => (v === null || !Number.isFinite(Number(v)) ? null : Number(v));
function mapInvoice(r) {
  const descriptor = r.product_description;
  return {
    id: String(r.ID),
    // The Books invoice number is the one the member sees on their invoice. Older rows have none yet, so fall back to Creator's own number.
    invoiceNumber: pick(r, 'Books_Invoice_Number', 'books_invoice_number', 'invoice_number'),
    hasPdf: Boolean(pick(r, PDF_FIELD, 'invoice_pdf')),
    netAmount: money(pick(r, 'Net_Amount', 'net_amount')),
    vatAmount: money(pick(r, 'VAT_Amount', 'vat_amount')),
    type:
      descriptor && descriptor.length <= 40
        ? descriptor
        : r.crm_membership_id
          ? 'Membership'
          : String(r.related_crm_records || '').includes('accreditation_id')
            ? 'Accreditation'
            : null,
    invoiceDate: r.invoice_date || null,
    dueDate: r.due_date || null,
    paymentDate: r.payment_date || null,
    amount: r.payment_amount !== undefined && r.payment_amount !== null ? Number(r.payment_amount) : null,
    status: r.invoice_status || null,
  };
}
function createSchoolApi({
  getCrmHeaders,
  getCreatorHeaders,
  crmApiDomain,
  creatorApiDomain,
  creatorAccountOwner,
  creatorAppLinkName,
  creatorPaymentsAppLinkName = creatorAppLinkName,
  creatorInvoiceReport,
  fetchImpl = fetch,
}) {
  async function call(req, domain, path, headers) {
    let r;
    try {
      r = await fetchImpl(domain + path, { headers, signal: AbortSignal.timeout(15000) });
    } catch {
      fail('The service could not be reached.');
    }
    if (r.status === 204) return { data: [] };
    const body = await r.json().catch(() => null);
    if (!r.ok || !body) fail('The service did not return the requested records.');
    return body;
  }
  const crm = async (req, path) => {
    const r = await call(req, crmApiDomain, '/crm/v3/' + path, await getCrmHeaders(req));
    return r.data || [];
  };
  const creator = async (req, report, criteria, app = creatorAppLinkName) => {
    const path =
      '/creator/v2.1/data/' +
      esc(creatorAccountOwner) +
      '/' +
      esc(app) +
      '/report/' +
      esc(report) +
      '?field_config=all&max_records=200&criteria=' +
      esc(criteria);
    let response;
    try {
      response = await fetchImpl(creatorApiDomain + path, {
        headers: await getCreatorHeaders(req),
        signal: AbortSignal.timeout(16000),
      });
    } catch {
      fail('Creator records are unavailable.');
    }
    const body = await response.json().catch(() => null);
    if (body?.code === 9280) return [];
    if (!response.ok || body?.code !== 3000 || !Array.isArray(body?.data)) fail('Creator records are unavailable.');
    return body.data;
  };
  // Same identity rule as member records: the verified Catalyst email must match exactly one CRM Contact.
  async function contact(req, user) {
    return resolveContact(req, crm, user);
  }
  async function acc(req, id, contactId) {
    if (!ID.test(String(id))) fail('Training centre not found.', 404, 'NOT_FOUND');
    const r = (
      await crm(
        req,
        'Training_Centre_Accred/' +
          id +
          '?fields=' +
          esc(
            'Applicant_Contact,Account,Accreditation_Status,Accreditation_Level,Application_Stage,Valid_To,Number_of_Tutors,Payment_Status',
          ),
      )
    )[0];
    if (!r || String(r.Applicant_Contact?.id) !== String(contactId))
      fail('Training centre not found.', 404, 'NOT_FOUND');
    return r;
  }
  async function deal(req, id, contactId) {
    if (!ID.test(String(id))) fail('Membership not found.', 404, 'NOT_FOUND');
    const r = (
      await crm(
        req,
        'Deals/' +
          id +
          '?fields=' +
          esc(
            'Contact_Name,Deal_Name,Stage,Membership_Type,Membership_Branch,Expiry_Date,Start_Date,Amount,Payment_Status',
          ),
      )
    )[0];
    if (!r || String(r.Contact_Name?.id) !== String(contactId)) fail('Membership not found.', 404, 'NOT_FOUND');
    return r;
  }
  async function invoices(req, criteria) {
    const rows = await creator(req, creatorInvoiceReport, criteria, creatorPaymentsAppLinkName);
    // Newest first. Creator ids grow with time, and a Books number such as INV-000123 is not a number, so sort on the id (ids are too long for Number).
    return rows
      .map(mapInvoice)
      .sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));
  }

  // The PDF of ONE invoice, for the member it belongs to. The invoice is looked up with the member's own contact id, so another
  // member's invoice id returns "not found". The file is read from Creator, so the member never needs a Books login.
  async function invoicePdf(req, id, contactId) {
    const notFound = () => fail('Invoice not found.', 404, 'NOT_FOUND');
    if (!ID.test(String(id)) || !ID.test(String(contactId))) notFound();
    const rows = await creator(
      req,
      creatorInvoiceReport,
      '(ID == ' + id + ' && crm_contact_id == "' + contactId + '")',
      creatorPaymentsAppLinkName,
    );
    const row = rows.find(r => String(r.ID) === String(id));
    if (!row || !pick(row, PDF_FIELD, 'invoice_pdf')) notFound();
    // If the report returns the contact, it must be this member's, whatever the search did.
    const owner = pick(row, 'crm_contact_id');
    if (owner !== null && String(owner?.ID ?? owner) !== String(contactId)) notFound();
    const url =
      creatorApiDomain +
      '/creator/v2.1/data/' +
      esc(creatorAccountOwner) +
      '/' +
      esc(creatorPaymentsAppLinkName) +
      '/report/' +
      esc(creatorInvoiceReport) +
      '/' +
      esc(id) +
      '/' +
      esc(PDF_FIELD) +
      '/download';
    const unavailable = () => fail('The invoice could not be downloaded. Please try again.');
    let response;
    try {
      response = await fetchImpl(url, { headers: await getCreatorHeaders(req), signal: AbortSignal.timeout(20000) });
    } catch {
      unavailable();
    }
    if (!response.ok) unavailable();
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_PDF) fail('This invoice is too large to download.', 413, 'FILE_TOO_LARGE');
    // Only a real PDF goes to the member: anything else (an error page, say) is refused.
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') unavailable();
    const number = String(mapInvoice(row).invoiceNumber || id).replace(/[^A-Za-z0-9._-]/g, '');
    return { buffer, name: 'Invoice-' + number + '.pdf' };
  }

  async function crmCreate(req, module, data) {
    const url = crmApiDomain + '/crm/v3/' + module;
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { ...(await getCrmHeaders(req)), 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [data] }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      fail('CRM could not save this record.');
    }
    const body = await response.json().catch(() => null);
    const row = body?.data?.[0];
    if (!response.ok || row?.status !== 'success' || !row?.details?.id)
      fail('CRM did not confirm the record was saved.');
    return row.details.id;
  }
  async function crmUpdate(req, module, id, data) {
    const url = crmApiDomain + '/crm/v3/' + module + '/' + esc(id);
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'PUT',
        headers: { ...(await getCrmHeaders(req)), 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [data] }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      fail('CRM could not save this record.');
    }
    const body = await response.json().catch(() => null);
    const row = body?.data?.[0];
    if (!response.ok || row?.status !== 'success') fail('CRM did not confirm the record was saved.');
  }
  async function crmDelete(req, module, id) {
    let response;
    try {
      response = await fetchImpl(crmApiDomain + '/crm/v3/' + module + '?ids=' + esc(id), {
        method: 'DELETE',
        headers: await getCrmHeaders(req),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      fail('CRM could not remove this record.');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.data?.[0]?.status !== 'success') fail('CRM did not confirm the record was removed.');
  }
  async function creatorCreate(req, form, data) {
    const url =
      creatorApiDomain +
      '/creator/v2.1/data/' +
      esc(creatorAccountOwner) +
      '/' +
      esc(creatorAppLinkName) +
      '/form/' +
      esc(form);
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { ...(await getCreatorHeaders(req)), 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      fail('Creator could not save this record.');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.code !== 3000 || !body.data?.ID) fail('Creator did not confirm the record was saved.');
    return String(body.data.ID);
  }
  return { crm, creator, contact, acc, deal, invoices, invoicePdf, crmCreate, crmUpdate, crmDelete, creatorCreate };
}
// The school routes as a router, so the staff routes (staffSchools.js) can mount the customer's own handlers for a Contact the staff member chose:
// a staff request arrives with req.staffContact set by the staff guard, which stands in for the signed-in member.
function createSchoolRouter({
  enabled,
  writesEnabled,
  getCurrentUser,
  getCrmHeaders,
  getCreatorHeaders,
  config,
  fetchImpl = fetch,
}) {
  const router = express.Router(),
    api = createSchoolApi({
      getCrmHeaders,
      getCreatorHeaders,
      crmApiDomain: config.crmApiDomain,
      creatorApiDomain: config.creatorApiDomain,
      creatorAccountOwner: config.creatorAccountOwner,
      creatorAppLinkName: config.creatorAppLinkName,
      creatorPaymentsAppLinkName: config.creatorPaymentsAppLinkName,
      creatorInvoiceReport: config.creatorInvoiceReport,
      fetchImpl,
    });
  // The public email and mobile fields on the training centre, named by settings and checked as CRM API names before they are used.
  const apiName = v => (/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(String(v || '')) ? String(v) : '');
  const publicEmailField = apiName(config.schoolPublicEmailField),
    publicMobileField = apiName(config.schoolPublicMobileField);
  const venueMapPin = config.venueMapPinEnabled === true;
  const venueFields = VENUE_FIELDS + (venueMapPin ? ',Latitude,Longitude' : '');
  // The same two fields on each venue, only with the venue public contact switch on.
  const venueContact = config.venuePublicContactEnabled === true;
  const venueEmailField = venueContact ? publicEmailField : '',
    venueMobileField = venueContact ? publicMobileField : '';
  const classSizeField = apiName(config.schoolClassSizeField);
  const handle = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  router.use(express.json({ limit: '24kb' }));
  // Server-side identity verification is required for every member/school/invoice route.
  router.use(async (req, res, next) => {
    try {
      if (!enabled) fail('School and invoice services have not been configured.', 503, 'SCHOOL_DISABLED');
      req.memberContact = req.staffContact || (await api.contact(req, await getCurrentUser(req)));
      next();
    } catch (e) {
      next(e);
    }
  });
  router.get(
    '/schools',
    handle(async (req, res) => {
      const rows = await api.crm(
        req,
        'Training_Centre_Accred/search?criteria=' +
          esc('(Applicant_Contact:equals:' + req.memberContact.id + ')') +
          '&fields=' +
          esc(
            'Applicant_Contact,Account,Accreditation_Status,Accreditation_Level,Valid_To,Application_Stage,Payment_Status',
          ) +
          '&per_page=200',
      );
      const mine = rows.filter(x => String(x.Applicant_Contact?.id) === String(req.memberContact.id));
      // How many qualifications each application has, so the portal can say whether any are still outstanding.
      const counts = {};
      if (mine.length) {
        const quals = await api.crm(
          req,
          'Qualifications/search?criteria=' +
            esc('(Contact:equals:' + req.memberContact.id + ')') +
            '&fields=' +
            esc('Primary_Accreditation') +
            '&per_page=200',
        );
        for (const q of quals) {
          const k = String(q.Primary_Accreditation?.id || '');
          if (k) counts[k] = (counts[k] || 0) + 1;
        }
      }
      const schools = mine.map(a => ({
        id: String(a.id),
        name: a.Account?.name || 'Training centre',
        accountId: a.Account?.id || null,
        status: a.Accreditation_Status || a.Application_Stage || 'Unknown',
        stage: a.Application_Stage || null,
        level: a.Accreditation_Level || null,
        validTo: a.Valid_To || null,
        paymentStatus: a.Payment_Status || null,
        paid: isPaidStatus(a.Payment_Status),
        payable: isPayableAccreditation(a),
        qualificationCount: counts[String(a.id)] || 0,
      }));
      res.json({ schools });
    }),
  );
  // Registered before the catch-all section route below, which would otherwise swallow it as an unknown section.
  router.get(
    '/schools/:id/course-options',
    handle(async (req, res) => {
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      const offerings = await api.crm(
        req,
        'TC_Course_Offering/search?criteria=' +
          esc('(Accreditation:equals:' + a.id + ')') +
          '&fields=' +
          esc('Course,Training_Centre,Accreditation'),
      );
      const tutors = a.Account?.id
        ? await api.crm(
            req,
            'Tutor_Relationships/search?criteria=' +
              esc('((Account:equals:' + a.Account.id + ')and(Status:equals:Active))') +
              '&fields=' +
              esc('Tutor_Contact'),
          )
        : [];
      res.json({
        offerings: offerings
          .filter(o => o.Course?.id && o.Training_Centre?.id)
          .map(o => ({
            id: o.id,
            name: o.Course.name,
            trainingCentre: o.Training_Centre.name,
            trainingCentreId: String(o.Training_Centre.id),
          })),
        tutors: tutors.filter(t => t.Tutor_Contact?.id).map(t => ({ id: t.id, name: t.Tutor_Contact.name })),
      });
    }),
  );
  router.get(
    '/schools/:id/:section',
    handle(async (req, res) => {
      const { id, section } = req.params;
      const a = await api.acc(req, id, req.memberContact.id);
      const accountId = a.Account?.id;
      if (section === 'profile') {
        const links = await api.crm(
          req,
          'Accreditation_Centre_Link/search?criteria=' +
            esc('((Accreditation:equals:' + id + ')and(Centre_Relationship_Type:equals:Main Centre))') +
            '&fields=' +
            esc('Training_Centre'),
        );
        const centreId = links[0]?.Training_Centre?.id;
        const centre = centreId
          ? (
              await api.crm(
                req,
                'Training_Centres/' +
                  centreId +
                  '?fields=' +
                  esc(
                    'Name,Address_Line_1,Address_Line_2,Address_Line_3,Town,County,Country,Postcode,Latitude,Longitude,Centre_Status,Contact_Name,Website,About_the_School,' +
                      'Facebook,Instagram,TikTok,LinkedIn,School_Image,School_Logo,' +
                      [publicEmailField, publicMobileField]
                        .filter(Boolean)
                        .map(f => f + ',')
                        .join('') +
                      Object.values(FACILITY_FIELDS).join(','),
                  ),
              )
            )[0]
          : null;
        const facilities = centre
          ? Object.entries(FACILITY_FIELDS)
              .filter(([, f]) => centre[f])
              .map(([k]) => k)
          : [];
        const account = accountId
          ? (await api.crm(req, 'Accounts/' + accountId + '?fields=' + esc('Referral_Code,Referral_Code_Active')))[0]
          : null;
        const wordpressUrl =
          config.schoolMediaEnabled && centre?.Name
            ? await findSchoolPageUrl(
                {
                  baseUrl: config.wordpressBaseUrl,
                  username: config.wordpressUsername,
                  appPassword: config.wordpressAppPassword,
                  fetchImpl,
                },
                centre.Name,
              )
            : null;
        return res.json({
          profile: {
            id,
            name: centre?.Name || a.Account?.name || 'Training centre',
            addressLine1: centre?.Address_Line_1 || null,
            addressLine2: centre?.Address_Line_2 || null,
            addressLine3: centre?.Address_Line_3 || null,
            town: centre?.Town || null,
            county: centre?.County || null,
            country: centre?.Country || null,
            postcode: centre?.Postcode || null,
            // Where the centre is on the map (text in the CRM), for the Location tab and the website map.
            latitude: centre?.Latitude || null,
            longitude: centre?.Longitude || null,
            status: a.Accreditation_Status,
            expires: a.Valid_To,
            level: a.Accreditation_Level,
            referralCode: account?.Referral_Code || null,
            referralActive: account?.Referral_Code_Active || false,
            paymentStatus: a.Payment_Status || null,
            paid: isPaidStatus(a.Payment_Status),
            payable: isPayableAccreditation(a),
            contactName: centre?.Contact_Name || null,
            website: centre?.Website || null,
            about: centre?.About_the_School || null,
            facebook: centre?.Facebook || null,
            instagram: centre?.Instagram || null,
            tiktok: centre?.TikTok || null,
            linkedIn: centre?.LinkedIn || null,
            imageUrl: centre?.School_Image || null,
            logoUrl: centre?.School_Logo || null,
            // Shown on the website. Only offered once the CRM fields are named in the settings.
            publicContact: Boolean(publicEmailField || publicMobileField),
            publicEmail: (publicEmailField && centre?.[publicEmailField]) || null,
            publicMobile: (publicMobileField && centre?.[publicMobileField]) || null,
            facilities,
            wordpressUrl,
          },
        });
      }
      if (section === 'courses') {
        const offerings = await api.crm(
          req,
          'TC_Course_Offering/search?criteria=' +
            esc('(Accreditation:equals:' + id + ')') +
            '&fields=' +
            esc('Course,Training_Centre' + (classSizeField ? ',Offering_Status,' + classSizeField : '')),
        );
        const unique = [
          ...new Map(
            offerings
              .filter(o => o.Course?.id)
              .map(o => [o.Course.id, { id: o.Course.id, name: o.Course.name || 'Course' }]),
          ).values(),
        ];
        // With the class size setting on, the size per course offering (one per course at each venue), apart from the courses list.
        const classSizes = classSizeField
          ? offerings
              .filter(o => o.Course?.id)
              .map(o => ({
                id: String(o.id),
                courseId: String(o.Course.id),
                name: o.Course.name || 'Course',
                venue: o.Training_Centre?.name || 'Training centre',
                status: o.Offering_Status || null,
                maximumClassSize: o[classSizeField] ?? null,
              }))
          : undefined;
        const active = await api.crm(
          req,
          'Courses/search?criteria=' +
            esc('((Status:equals:Active)and(Course_Type:equals:GTI))') +
            '&fields=' +
            esc('Name,Duration,CPD_Points,Course_Category,Treatment_Group'),
        );
        const taken = new Set(unique.map(c => String(c.id)));
        return res.json({
          courses: unique,
          ...(classSizeField ? { classSizeEnabled: true, classSizes } : {}),
          available: active
            .filter(c => !taken.has(String(c.id)))
            .map(c => ({
              id: c.id,
              name: c.Name,
              duration: c.Duration,
              cpdPoints: c.CPD_Points,
              category: c.Course_Category || null,
              treatmentGroup: c.Treatment_Group || null,
            })),
        });
      }
      if (section === 'venues') {
        const links = await api.crm(
          req,
          'Accreditation_Centre_Link/search?criteria=' +
            esc('(Accreditation:equals:' + id + ')') +
            '&fields=' +
            esc('Training_Centre,Centre_Relationship_Type'),
        );
        const offerings = await api.crm(
          req,
          'TC_Course_Offering/search?criteria=' +
            esc('(Accreditation:equals:' + id + ')') +
            '&fields=' +
            esc('Training_Centre,Course' + (classSizeField ? ',' + classSizeField : '')),
        );
        const centres = await Promise.all(
          links
            .filter(l => l.Training_Centre?.id)
            .map(async l => {
              const c = (
                await api.crm(
                  req,
                  'Training_Centres/' +
                    l.Training_Centre.id +
                    '?fields=' +
                    esc(
                      venueFields +
                        ',Centre_Status' +
                        (venueEmailField ? ',' + venueEmailField : '') +
                        (venueMobileField ? ',' + venueMobileField : ''),
                    ),
                )
              )[0];
              if (!c) return null;
              const isMain = l.Centre_Relationship_Type === 'Main Centre';
              const mine = offerings.filter(o => String(o.Training_Centre?.id) === String(c.id));
              return {
                id: c.id,
                name: c.Name,
                town: c.Town || null,
                isMain,
                courseCount: mine.length,
                visible: c.Centre_Status === 'Verified',
                status: c.Centre_Status || null,
                ...(venueEmailField || venueMobileField
                  ? {
                      publicEmail: (venueEmailField && c[venueEmailField]) || null,
                      publicMobile: (venueMobileField && c[venueMobileField]) || null,
                      // The venue's country, so the public mobile's country code follows it on a paid or verified venue.
                      country: c.Country || '',
                    }
                  : {}),
                state: isMain ? 'main' : VENUE_STATES[c.Centre_Status] || 'other',
                // A draft venue carries its details so the form can be reopened and finished.
                ...(!isMain && c.Centre_Status === 'Draft'
                  ? {
                      details: {
                        name: c.Name || '',
                        address1: c.Address_Line_1 || '',
                        address2: c.Address_Line_2 || '',
                        address3: c.Address_Line_3 || '',
                        town: c.Town || '',
                        county: c.County || '',
                        country: c.Country || '',
                        postcode: c.Postcode || '',
                        email: c.Email || '',
                        ...(venueEmailField || venueMobileField
                          ? {
                              publicEmail: (venueEmailField && c[venueEmailField]) || '',
                              publicMobile: (venueMobileField && c[venueMobileField]) || '',
                            }
                          : {}),
                        phone: c.Phone_Number || '',
                        mobile: c.Mobile_Phone_Number || '',
                        contactName: c.Contact_Name || '',
                        ...(venueMapPin ? { latitude: c.Latitude || '', longitude: c.Longitude || '' } : {}),
                        courseIds: mine.map(o => String(o.Course?.id)).filter(Boolean),
                        ...(classSizeField
                          ? {
                              classSizes: Object.fromEntries(
                                mine
                                  .filter(o => o.Course?.id && o[classSizeField] != null)
                                  .map(o => [String(o.Course.id), String(o[classSizeField])]),
                              ),
                            }
                          : {}),
                      },
                    }
                  : {}),
                // With the map pin switch on, a paid or verified venue carries its address and pin so only the pin can be set.
                ...(venueMapPin && !isMain && c.Centre_Status !== 'Draft'
                  ? {
                      location: {
                        address1: c.Address_Line_1 || '',
                        town: c.Town || '',
                        county: c.County || '',
                        country: c.Country || '',
                        postcode: c.Postcode || '',
                        latitude: c.Latitude || '',
                        longitude: c.Longitude || '',
                      },
                    }
                  : {}),
              };
            }),
        );
        // The courses this school is accredited for: a venue can only offer these.
        const accredited = [
          ...new Map(
            offerings
              .filter(o => o.Course?.id)
              .map(o => [String(o.Course.id), { id: String(o.Course.id), name: o.Course.name || 'Course' }]),
          ).values(),
        ];
        const venueRows = centres.filter(Boolean).sort((x, y) => Number(y.isMain) - Number(x.isMain));
        const mainCentre = venueRows.find(x => x.isMain);
        return res.json({
          venues:
            venueEmailField || venueMobileField
              ? venueRows.map(x => ({
                  ...x,
                  effectivePublicEmail: x.publicEmail || mainCentre?.publicEmail || null,
                  effectivePublicMobile: x.publicMobile || mainCentre?.publicMobile || null,
                }))
              : venueRows,
          canAdd: writesEnabled && ACCREDITED.test(String(a.Accreditation_Status || '')),
          courses: accredited,
          // The school's public page on the website (found by the main centre's name, as the profile does), so the staff
          // workspace can offer "View school page". null when it is not set up, not found, or the switch is off.
          schoolPageUrl:
            config.schoolMediaEnabled && mainCentre?.name
              ? await findSchoolPageUrl(
                  {
                    baseUrl: config.wordpressBaseUrl,
                    username: config.wordpressUsername,
                    appPassword: config.wordpressAppPassword,
                    fetchImpl,
                  },
                  mainCentre.name,
                )
              : null,
        });
      }
      if (section === 'tutors') {
        if (!accountId) return res.json({ tutors: [] });
        const relationships = await api.crm(
          req,
          'Tutor_Relationships/search?criteria=' +
            esc('(Account:equals:' + accountId + ')') +
            '&fields=' +
            esc('Tutor_Contact,Tutor_Relationship,Status'),
        );
        const tutorRows = await Promise.all(
          relationships
            .filter(t => t.Tutor_Contact)
            .slice(0, 100)
            .map(async t => {
              const dealId = t.Tutor_Relationship?.id;
              let member = null;
              if (dealId) {
                const deal = (await api.crm(req, 'Deals/' + dealId + '?fields=' + esc('Member_Profile')))[0];
                if (deal?.Member_Profile?.id)
                  member = (
                    await api.crm(
                      req,
                      'Membership/' +
                        deal.Member_Profile.id +
                        '?fields=' +
                        esc('Name,Current_Membership_Status,Current_Membership_Expiry'),
                    )
                  )[0];
              }
              const status = !member
                ? 'Pending membership'
                : member.Current_Membership_Status === 'Expired'
                  ? 'Expired'
                  : member.Current_Membership_Status === 'Current'
                    ? 'Current'
                    : 'Pending membership';
              return {
                id: t.id,
                name: t.Tutor_Contact.name || 'Tutor',
                active: t.Status === 'Active',
                membershipDealId: dealId || null,
                membershipNumber: member?.Name || null,
                membershipExpiry: member?.Current_Membership_Expiry || null,
                status,
              };
            }),
        );
        return res.json({ tutors: tutorRows });
      }
      if (section === 'qualifications') {
        const rows = await api.crm(
          req,
          'Qualifications/search?criteria=' +
            esc('(Contact:equals:' + req.memberContact.id + ')') +
            '&fields=' +
            esc('Name,Primary_Accreditation,Date_Completed_Month,Date_Completed_Year,Verification_Status'),
        );
        return res.json({
          qualifications: rows
            .filter(x => String(x.Primary_Accreditation?.id) === String(id))
            .map(x => ({
              id: x.id,
              name: x.Name,
              month: x.Date_Completed_Month,
              year: x.Date_Completed_Year,
              status: x.Verification_Status,
            })),
        });
      }
      if (section === 'sessions') {
        if (!accountId) return res.json({ sessions: [] });
        const rows = await api.creator(req, 'Course_Sessions_Report', 'account1=="' + accountId + '"');
        const bookings = await api.creator(req, 'All_Diary_Date_Bookings', 'training_school=="' + accountId + '"');
        const counts = {};
        for (const b of bookings) {
          if (['Cancelled', 'Refunded'].includes(b.booking_status)) continue;
          const key = b.course_session?.ID;
          if (key) counts[key] = (counts[key] || 0) + (Number(b.number_of_students) || 1);
        }
        return res.json({
          sessions: rows.map(s => ({
            id: s.ID,
            name: s.course_session_name || null,
            availabilityType: s.availability_type || null,
            start: s.session_start_date_time || null,
            end: s.session_end_date_time || null,
            maximumPlaces: s.maximum_places == null ? null : Number(s.maximum_places),
            placesBooked: counts[s.ID] || 0,
            status: s.status || null,
            price: s.total_advertised_price || null,
            tutorName: s.tutor?.zc_display_value || null,
          })),
        });
      }
      if (section === 'invoices') {
        // Preserve V1 behaviour: the school invoice tab uses the member's Creator account invoices.
        return res.json({
          invoices: await api.invoices(req, 'crm_contact_id == "' + req.memberContact.id + '"'),
          scope: 'account',
          note: 'This is the member account invoice list, as in V1.',
        });
      }
      if (section === 'verification') {
        // The same assessment the public page uses, for this school's own accreditation records.
        if (!accountId)
          return res.json({
            school: { name: a.Account?.name || 'Training centre', registrationNumber: null },
            verification: {
              status: 'not_accredited',
              isCurrentlyAccredited: false,
              expiryDate: null,
              checkedAt: new Date().toISOString(),
            },
          });
        const rows = await api.crm(
          req,
          'Training_Centre_Accred/search?criteria=' +
            esc('(Account:equals:' + accountId + ')') +
            '&fields=' +
            esc('Name,Account,Accreditation_Status,Application_Stage,Valid_From,Valid_To'),
        );
        const own = rows.filter(r => String(r.Account?.id) === String(accountId));
        let registrationNumber = null;
        const field = config.schoolRegistrationField;
        if (
          field &&
          !isRegistrationCodeField(
            field,
            config.schoolRegistrationCodeField ?? 'Registration_Code',
            config.schoolRegistrationCodeEnabled,
          ) &&
          /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(field) &&
          (!config.schoolRegistrationCodeEnabled || config.schoolRegistrationModule === 'Accounts')
        ) {
          if (config.schoolRegistrationModule === 'Training_Centre_Accred') {
            // The reference is per accreditation record and changes at renewal: show the current one (latest end date among granted records).
            const granted = own
              .filter(
                r =>
                  ['verified', 'expired', 'closed'].includes(String(r.Accreditation_Status || '').toLowerCase()) &&
                  r[field],
              )
              .sort((x, y) => String(y.Valid_To || '').localeCompare(String(x.Valid_To || '')));
            registrationNumber = granted[0] ? String(granted[0][field]).trim() || null : null;
          } else if (config.schoolRegistrationModule === 'Accounts') {
            const acct = (
              await api.crm(
                req,
                'Accounts/' +
                  accountId +
                  '?fields=' +
                  esc(field + (config.schoolRegistrationCodeEnabled ? ',Status' : '')),
              )
            )[0];
            registrationNumber =
              acct &&
              (!config.schoolRegistrationCodeEnabled || String(acct.Status || '').toLowerCase() === 'verified') &&
              acct[field]
                ? String(acct[field]).trim() || null
                : null;
          } else if (config.schoolRegistrationModule === 'Training_Centres') {
            const links = await api.crm(
              req,
              'Accreditation_Centre_Link/search?criteria=' +
                esc('((Accreditation:equals:' + id + ')and(Centre_Relationship_Type:equals:Main Centre))') +
                '&fields=' +
                esc('Training_Centre'),
            );
            const centreId = links[0]?.Training_Centre?.id;
            const centre =
              centreId && ID.test(String(centreId))
                ? (await api.crm(req, 'Training_Centres/' + centreId + '?fields=' + esc(field)))[0]
                : null;
            registrationNumber = centre && centre[field] ? String(centre[field]).trim() || null : null;
          }
        }
        const checkedAt = new Date();
        return res.json({
          school: { name: a.Account?.name || 'Training centre', registrationNumber },
          verification: {
            ...assess(own, checkedAt.toISOString().slice(0, 10), config.schoolActiveStatus || 'Verified'),
            checkedAt: checkedAt.toISOString(),
          },
        });
      }
      fail('Unknown school section.', 404, 'NOT_FOUND');
    }),
  );
  router.get(
    '/schools/:id/sessions/:sessionId/bookings',
    handle(async (req, res) => {
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      if (!a.Account?.id || !ID.test(req.params.sessionId)) fail('Session not found.', 404, 'NOT_FOUND');
      const rows = await api.creator(req, 'All_Diary_Date_Bookings', 'course_session==' + req.params.sessionId);
      return res.json({
        bookings: rows
          .filter(b => String(b.training_school?.ID) === String(a.Account.id))
          .map(b => ({
            id: b.ID,
            name: b.student_contact?.zc_display_value || null,
            places: Number(b.number_of_students) || 1,
            status: b.booking_status || null,
            message: b.student_message_special_requirements || null,
          })),
      });
    }),
  );
  router.get(
    '/invoices',
    handle(async (req, res) => {
      res.json({ invoices: await api.invoices(req, 'crm_contact_id == "' + req.memberContact.id + '"') });
    }),
  );
  router.get(
    '/invoices/:id/pdf',
    handle(async (req, res) => {
      const file = await api.invoicePdf(req, req.params.id, req.memberContact.id);
      res.set('Content-Type', 'application/pdf');
      // ?inline=1 opens it in the browser tab; otherwise it downloads.
      res.set(
        'Content-Disposition',
        (req.query.inline === '1' ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(file.name),
      );
      res.set('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    }),
  );
  router.get(
    '/memberships/:id/invoices',
    handle(async (req, res) => {
      await api.deal(req, req.params.id, req.memberContact.id);
      res.json({ invoices: await api.invoices(req, 'crm_membership_id == "' + req.params.id + '"') });
    }),
  );
  router.get(
    '/memberships/:id/extensions',
    handle(async (req, res) => {
      await api.deal(req, req.params.id, req.memberContact.id);
      const rows = await api.crm(
        req,
        'Membership_Extension/search?criteria=' + esc('(Membership_Extension:equals:' + req.params.id + ')'),
      );
      res.json({
        extensions: rows.map(x => ({
          id: x.id,
          type: x.Extension_Type || null,
          branch: typeof x.Membership_Branch === 'string' ? x.Membership_Branch : null,
          quantity: x.Quantity || null,
          basePrice: x.Base_Price || null,
          finalPrice: x.Final_Price || null,
          status: x.Status || null,
        })),
      });
    }),
  );

  // V1-verified WRITE subset. Disabled separately from read-side school services.
  const shortText = (v, max, label, code) => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string' || v.trim().length > max)
      fail(label + ' must be text of up to ' + max + ' characters.', 422, code);
    return v.trim();
  };
  const validDate = (v, label) => {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) fail(label + ' is not a valid date.', 422, 'INVALID_DATE');
    return d;
  };
  const requireWrites = (req, res, next) =>
    writesEnabled ? next() : next(new HttpError(503, 'SCHOOL_WRITES_DISABLED', 'School changes are not enabled.'));
  // Maximum class size: blank for none, or a whole number of at least 1. No upper limit until the Guild sets one (spec 176, Q5).
  const classSize = raw => {
    if (raw === '' || raw === null || raw === undefined) return null;
    if (
      !(typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) &&
      !(typeof raw === 'string' && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)))
    )
      fail('Enter a whole number of at least 1 for maximum class size.', 422, 'INVALID_CLASS_SIZE');
    return Number(raw);
  };
  router.put(
    '/schools/:id/course-offerings/:offeringId/class-size',
    requireWrites,
    handle(async (req, res) => {
      if (!classSizeField) fail('Class size changes are not enabled.', 503, 'CLASS_SIZE_DISABLED');
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      if (!ID.test(req.params.offeringId)) fail('Course offering not found.', 404, 'NOT_FOUND');
      const offering = (await api.crm(req, 'TC_Course_Offering/' + req.params.offeringId + '?fields=Accreditation'))[0];
      if (String(offering?.Accreditation?.id) !== String(acc.id)) fail('Course offering not found.', 404, 'NOT_FOUND');
      const value = classSize(req.body?.maximumClassSize);
      await api.crmUpdate(req, 'TC_Course_Offering', offering.id, { [classSizeField]: value });
      res.json({ maximumClassSize: value });
    }),
  );
  const DELIVERY = ['Face to Face In the Classroom', 'Face to Face via Live Video Link', 'Online only', 'Other'];
  const ASSESS = [
    'Face to Face In the Classroom',
    'Face to Face via Live Video Link',
    'Case Studies - Submitting Photographs',
    'Case Studies - Submitting Videos',
    'Other',
  ];
  // A school edits its own profile content once accredited - everything except its registration details
  // (name/address/status), which still need the Accreditation team. The image/logo URLs are uploaded
  // separately (POST /portal/media/upload, which never touches CRM) and arrive here as plain strings.
  router.put(
    '/schools/:id/profile',
    requireWrites,
    handle(async (req, res) => {
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      const links = await api.crm(
        req,
        'Accreditation_Centre_Link/search?criteria=' +
          esc('((Accreditation:equals:' + acc.id + ')and(Centre_Relationship_Type:equals:Main Centre))') +
          '&fields=' +
          esc('Training_Centre'),
      );
      const centreId = links[0]?.Training_Centre?.id;
      if (!centreId) fail('No training centre is linked to this accreditation yet.', 409, 'CENTRE_REQUIRED');
      const body = req.body || {};
      const facilities = Array.isArray(body.facilities) ? body.facilities : [];
      if (facilities.some(f => !FACILITY_FIELDS[f]))
        fail('One of the facilities is not recognised.', 422, 'INVALID_FACILITY');
      // A WordPress media attachment id (returned by POST /portal/media/upload) - needed because the WordPress
      // ACF image fields expect an attachment id, not a URL. Stored alongside the URL, never instead of it.
      const mediaId = (v, label) => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n <= 0) fail(label + ' is not valid.', 422, 'INVALID_PROFILE');
        return String(n);
      };
      const record = {
        Contact_Name: shortText(body.contactName, 100, 'Main contact name', 'INVALID_PROFILE') ?? null,
        Website: shortText(body.website, 255, 'Website', 'INVALID_PROFILE') ?? null,
        About_the_School: shortText(body.about, 2000, 'About the school', 'INVALID_PROFILE') ?? null,
        Facebook: shortText(body.facebook, 255, 'Facebook', 'INVALID_PROFILE') ?? null,
        Instagram: shortText(body.instagram, 255, 'Instagram', 'INVALID_PROFILE') ?? null,
        TikTok: shortText(body.tiktok, 255, 'TikTok', 'INVALID_PROFILE') ?? null,
        LinkedIn: shortText(body.linkedIn, 255, 'LinkedIn', 'INVALID_PROFILE') ?? null,
        School_Image: shortText(body.imageUrl, 500, 'School image', 'INVALID_PROFILE') ?? null,
        // Preserve existing WordPress ACF attachment IDs on ordinary text edits.
        // Only explicitly submitted IDs can replace or clear the corresponding CRM field.
        ...(Object.hasOwn(body, 'imageId') ? { School_Image_ID: mediaId(body.imageId, 'School image') } : {}),
        School_Logo: shortText(body.logoUrl, 500, 'School logo', 'INVALID_PROFILE') ?? null,
        ...(Object.hasOwn(body, 'logoId') ? { School_Logo_ID: mediaId(body.logoId, 'School logo') } : {}),
        ...Object.fromEntries(Object.entries(FACILITY_FIELDS).map(([key, field]) => [field, facilities.includes(key)])),
      };
      // The point on the map: written only when the page sends it, as numbers in range, or cleared when sent blank.
      Object.assign(record, mapPoint(body, 'INVALID_PROFILE'));
      // The public email and mobile are only written when the settings name the CRM fields and the page sent them.
      if (publicEmailField && Object.hasOwn(body, 'publicEmail')) {
        const email = shortText(body.publicEmail, 254, 'Public email', 'INVALID_PROFILE');
        if (email && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email))
          fail('Enter a valid public email address.', 422, 'INVALID_PROFILE');
        record[publicEmailField] = email ?? null;
      }
      if (publicMobileField && Object.hasOwn(body, 'publicMobile')) {
        const mobile = shortText(body.publicMobile, 40, 'Public mobile', 'INVALID_PROFILE');
        const issue = mobile && phoneIssue(mobile);
        if (issue) fail('Public mobile: ' + issue, 422, 'INVALID_PROFILE');
        record[publicMobileField] = mobile ?? null;
      }
      await api.crmUpdate(req, 'Training_Centres', centreId, record);
      res.json({ ok: true });
    }),
  );
  // ---- Additional venues (UAT round 1, S12) ----
  // A venue is a Training_Centres record tied to the accreditation by an Accreditation_Centre_Link of type Additional Centre, with one
  // TC_Course_Offering per course. It is saved as Centre_Status Draft so the member can come back and pay; Creator sets Paid once the
  // payment arrives and the Guild sets Verified. Only a Draft can be edited or removed.
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const venueText = (v, max, label, required = false) => {
    const t = String(v ?? '')
      .replace(/[\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) {
      if (required) fail('Enter ' + label + '.', 422, 'INVALID_VENUE');
      return '';
    }
    if (t.length > max) fail(label.charAt(0).toUpperCase() + label.slice(1) + ' is too long.', 422, 'INVALID_VENUE');
    return t;
  };
  // A venue's own public email and mobile, written only with the switch on, the fields named and the page sending them. Blank clears.
  function venuePublicContact(body) {
    const record = {};
    if (venueEmailField && Object.hasOwn(body, 'publicEmail')) {
      const email = venueText(body.publicEmail, 254, 'public email');
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        fail('Enter a valid public email address.', 422, 'INVALID_VENUE');
      record[venueEmailField] = email || null;
    }
    if (venueMobileField && Object.hasOwn(body, 'publicMobile')) {
      const mobile = venueText(body.publicMobile, 40, 'public mobile');
      const issue = mobile && phoneIssue(mobile);
      if (issue) fail('Public mobile: ' + issue, 422, 'INVALID_VENUE');
      record[venueMobileField] = mobile || null;
    }
    return record;
  }
  function readVenue(body, accredited) {
    const country = venueText(body.country, 80, 'the venue country', true);
    const uk = UK_COUNTRIES.has(country.toLowerCase());
    const v = {
      name: venueText(body.name, 120, 'the venue name', true),
      address1: venueText(body.address1, 120, 'the venue address', true),
      address2: venueText(body.address2, 120, 'address line 2'),
      address3: venueText(body.address3, 120, 'address line 3'),
      town: venueText(body.town, 80, 'the venue town or city', true),
      county: venueText(body.county, 80, 'the venue county'),
      country: uk ? 'United Kingdom' : country,
      postcode: venueText(body.postcode, 20, 'the venue postcode', uk),
      email: venueText(body.email, 120, 'the venue email address', true),
      phone: venueText(body.phone, 30, 'the venue telephone'),
      mobile: venueText(body.mobile, 30, 'the venue mobile', true),
      contactName: venueText(body.contactName, 100, 'the venue contact name'),
    };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) fail('Enter a valid venue email address.', 422, 'INVALID_VENUE');
    for (const [label, value] of [
      ['the venue mobile', v.mobile],
      ['the venue telephone', v.phone],
    ]) {
      const issue = value && phoneIssue(value);
      if (issue) fail('Check ' + label + ' number. ' + issue, 422, 'INVALID_VENUE');
    }
    const ids = Array.isArray(body.courseIds) ? [...new Set(body.courseIds.map(String))] : [];
    if (!ids.length) fail('Choose at least one course that runs at this venue.', 422, 'INVALID_VENUE');
    if (ids.some(x => !accredited.has(x)))
      fail('A venue can only offer courses your school is accredited for.', 422, 'INVALID_VENUE');
    return { ...v, courseIds: ids };
  }
  const accreditedCourses = async (req, accId) =>
    new Set(
      (
        await api.crm(
          req,
          'TC_Course_Offering/search?criteria=' + esc('(Accreditation:equals:' + accId + ')') + '&fields=Course',
        )
      )
        .map(o => String(o.Course?.id || ''))
        .filter(Boolean),
    );
  async function venueFor(req, accId, venueId) {
    if (!ID.test(String(venueId))) fail('Venue not found.', 404, 'NOT_FOUND');
    const links = await api.crm(
      req,
      'Accreditation_Centre_Link/search?criteria=' +
        esc('((Accreditation:equals:' + accId + ')and(Training_Centre:equals:' + venueId + '))') +
        '&fields=' +
        esc('Name,Training_Centre,Centre_Relationship_Type'),
    );
    const link = links.find(
      l => String(l.Training_Centre?.id) === String(venueId) && l.Centre_Relationship_Type === 'Additional Centre',
    );
    if (!link) fail('Venue not found.', 404, 'NOT_FOUND');
    const centre = (await api.crm(req, 'Training_Centres/' + venueId + '?fields=Name,Centre_Status'))[0];
    if (!centre) fail('Venue not found.', 404, 'NOT_FOUND');
    return { link, centre };
  }
  const venueOfferings = (req, accId, venueId) =>
    api.crm(
      req,
      'TC_Course_Offering/search?criteria=' +
        esc('((Accreditation:equals:' + accId + ')and(Training_Centre:equals:' + venueId + '))') +
        '&fields=' +
        esc('Course,Offering_Status' + (classSizeField ? ',' + classSizeField : '')),
    );
  router.post(
    '/schools/:id/venues',
    requireWrites,
    handle(async (req, res) => {
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      if (!ACCREDITED.test(String(a.Accreditation_Status || '')))
        fail('You can add a venue once your school has been verified.', 409, 'NOT_VERIFIED');
      if (!a.Account?.id) fail('School account not found.', 409, 'ACCOUNT_REQUIRED');
      const body = req.body || {};
      const v = readVenue(body, await accreditedCourses(req, a.id));
      // The maximum class size per chosen course, set up with the venue's offerings. Only with the class size setting on.
      const sizes = {};
      if (classSizeField && body.classSizes && typeof body.classSizes === 'object')
        for (const courseId of v.courseIds)
          if (Object.hasOwn(body.classSizes, courseId)) sizes[courseId] = classSize(body.classSizes[courseId]);
      const record = {
        Name: v.name,
        Email: v.email,
        // The WordPress sync reads this field, not Email.
        Email_Address: v.email,
        Phone_Number: v.phone || null,
        Mobile_Phone_Number: v.mobile,
        Address_Line_1: v.address1,
        Address_Line_2: v.address2 || null,
        Address_Line_3: v.address3 || null,
        Town: v.town,
        County: v.county || null,
        Country: v.country,
        Postcode: v.postcode || null,
        Contact_Name: v.contactName || null,
      };
      // The venue's own pin, only with the map pin switch on. Off: any point sent is ignored, as before.
      if (venueMapPin) Object.assign(record, mapPoint(body, 'INVALID_VENUE'));
      Object.assign(record, venuePublicContact(body));
      let venueId = body.venueId ? String(body.venueId) : '',
        linkId = '';
      if (venueId) {
        const found = await venueFor(req, a.id, venueId);
        if (found.centre.Centre_Status !== 'Draft')
          fail('This venue has been paid for and can no longer be changed here.', 409, 'NOT_DRAFT');
        linkId = String(found.link.id);
        await api.crmUpdate(req, 'Training_Centres', venueId, record);
      } else {
        // A repeat click must not make a second venue: an unpaid venue of the same name is reused.
        const links = await api.crm(
          req,
          'Accreditation_Centre_Link/search?criteria=' +
            esc('((Accreditation:equals:' + a.id + ')and(Centre_Relationship_Type:equals:Additional Centre))') +
            '&fields=' +
            esc('Training_Centre'),
        );
        for (const l of links) {
          if (!l.Training_Centre?.id) continue;
          const c = (await api.crm(req, 'Training_Centres/' + l.Training_Centre.id + '?fields=Name,Centre_Status'))[0];
          if (c?.Centre_Status === 'Draft' && String(c.Name || '').toLowerCase() === v.name.toLowerCase()) {
            venueId = String(c.id);
            linkId = String(l.id);
            break;
          }
        }
        if (venueId) await api.crmUpdate(req, 'Training_Centres', venueId, record);
        else {
          venueId = await api.crmCreate(req, 'Training_Centres', {
            ...record,
            Account: { id: a.Account.id },
            Contact: { id: req.memberContact.id },
            Centre_Status: 'Draft',
          });
          linkId = await api.crmCreate(req, 'Accreditation_Centre_Link', {
            Name: (a.Account?.name || 'School') + ' - Additional Centre',
            Accreditation: { id: a.id },
            Training_Centre: { id: venueId },
            Centre_Relationship_Type: 'Additional Centre',
            Start_Date: todayIso(),
            ...(a.Valid_To ? { End_Date: a.Valid_To } : {}),
          });
        }
      }
      // One course offering per chosen course. A Draft venue has only its own, so any no longer chosen are removed.
      const have = await venueOfferings(req, a.id, venueId);
      const haveIds = new Set(have.map(o => String(o.Course?.id)));
      for (const courseId of v.courseIds) {
        if (haveIds.has(courseId)) {
          const o = have.find(x => String(x.Course?.id) === courseId);
          if (Object.hasOwn(sizes, courseId) && (o[classSizeField] ?? null) !== sizes[courseId])
            await api.crmUpdate(req, 'TC_Course_Offering', o.id, { [classSizeField]: sizes[courseId] });
          continue;
        }
        await api.crmCreate(req, 'TC_Course_Offering', {
          ...(Object.hasOwn(sizes, courseId) ? { [classSizeField]: sizes[courseId] } : {}),
          Name: v.name + ' - Course Offering',
          Course: { id: courseId },
          Training_Centre: { id: venueId },
          Accreditation: { id: a.id },
          Accreditation_Centre_Link: { id: linkId },
          Offering_Status: 'Pending Review',
          Valid_From: todayIso(),
          ...(a.Valid_To ? { Valid_To: a.Valid_To } : {}),
        });
      }
      for (const o of have)
        if (o.Course?.id && !v.courseIds.includes(String(o.Course.id)))
          await api.crmDelete(req, 'TC_Course_Offering', o.id);
      res.status(201).json({ venue: { id: venueId, name: v.name, state: 'draft' } });
    }),
  );
  // The map pin alone, on any of the school's additional venues, including a paid or verified one (spec 176, section 4: the venue
  // editor saves the pin). Nothing else about a venue that is no longer Draft can be changed here.
  router.put(
    '/schools/:id/venues/:venueId/pin',
    requireWrites,
    handle(async (req, res) => {
      if (!venueMapPin) fail('The venue map pin is not enabled.', 404, 'NOT_FOUND');
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      const body = req.body || {};
      const record = mapPoint(body, 'INVALID_VENUE');
      if (!Object.keys(record).length) fail('Send the map point to save.', 422, 'INVALID_VENUE');
      await venueFor(req, a.id, req.params.venueId);
      await api.crmUpdate(req, 'Training_Centres', req.params.venueId, record);
      res.json({ ok: true });
    }),
  );
  // The public email and mobile alone, on any of the school's additional venues, including a paid or verified one (spec 176,
  // section 3: the venue editor gains the two fields). Nothing else about a venue that is no longer Draft can be changed here.
  router.put(
    '/schools/:id/venues/:venueId/public-contact',
    requireWrites,
    handle(async (req, res) => {
      if (!venueEmailField && !venueMobileField) fail('Venue public contact is not enabled.', 404, 'NOT_FOUND');
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      const record = venuePublicContact(req.body || {});
      if (!Object.keys(record).length) fail('Send the public email or mobile to save.', 422, 'INVALID_VENUE');
      await venueFor(req, a.id, req.params.venueId);
      await api.crmUpdate(req, 'Training_Centres', req.params.venueId, record);
      res.json({ ok: true });
    }),
  );
  router.delete(
    '/schools/:id/venues/:venueId',
    requireWrites,
    handle(async (req, res) => {
      const a = await api.acc(req, req.params.id, req.memberContact.id);
      const { link, centre } = await venueFor(req, a.id, req.params.venueId);
      if (centre.Centre_Status !== 'Draft')
        fail('Only a venue that has not been paid for can be removed.', 409, 'NOT_DRAFT');
      for (const o of await venueOfferings(req, a.id, req.params.venueId))
        await api.crmDelete(req, 'TC_Course_Offering', o.id);
      await api.crmDelete(req, 'Accreditation_Centre_Link', link.id);
      await api.crmDelete(req, 'Training_Centres', req.params.venueId);
      res.json({ ok: true });
    }),
  );
  router.post(
    '/schools/:id/qualifications',
    requireWrites,
    handle(async (req, res) => {
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      if (!acc.Account?.id) fail('School account not found.', 409, 'ACCOUNT_REQUIRED');
      const body = req.body || {},
        name = String(body.name || '').trim(),
        month = String(body.month || '').trim(),
        year = Number(body.year);
      if (
        !name ||
        name.length > 180 ||
        !/^(?:[1-9]|1[0-2])$/.test(month) ||
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 2200
      )
        fail('A qualification name and valid completion month and year are required.', 422, 'INVALID_QUALIFICATION');
      const now = new Date();
      if (year > now.getFullYear() || (year === now.getFullYear() && Number(month) > now.getMonth() + 1))
        fail('The completion date must be this month or earlier, not in the future.', 422, 'INVALID_QUALIFICATION');
      const centre = String(body.trainingCentre || '').trim();
      if (!centre || centre.length > 200)
        fail('Enter where you completed your qualification, up to 200 characters.', 422, 'INVALID_QUALIFICATION');
      if (
        !Array.isArray(body.delivery) ||
        !body.delivery.length ||
        body.delivery.some(x => !DELIVERY.includes(x)) ||
        !Array.isArray(body.assessment) ||
        !body.assessment.length ||
        body.assessment.some(x => !ASSESS.includes(x))
      )
        fail('Choose valid practical delivery and assessment methods.', 422, 'INVALID_QUALIFICATION');
      const deliveryOther = shortText(body.deliveryOther, 200, 'The other delivery method', 'INVALID_QUALIFICATION');
      const assessmentOther = shortText(
        body.assessmentOther,
        200,
        'The other assessment method',
        'INVALID_QUALIFICATION',
      );
      if (body.delivery.includes('Other') && !String(body.deliveryOther || '').trim())
        fail('Specify the other delivery method.', 422, 'INVALID_QUALIFICATION');
      if (body.assessment.includes('Other') && !String(body.assessmentOther || '').trim())
        fail('Specify the other assessment method.', 422, 'INVALID_QUALIFICATION');
      const record = {
        Name: name,
        Contact: req.memberContact.id,
        Account: acc.Account.id,
        Primary_Accreditation: acc.id,
        Date_Completed_Month: month,
        Date_Completed_Year: year,
        Practical_Delivery_Type: body.delivery,
        Practical_Delivery_Other: deliveryOther,
        Practical_Assessment_Type: body.assessment,
        Practical_Assessment_Other: assessmentOther,
        Verification_Status: 'Not Verified',
      };
      // Free text, never linked to the accredited school. Sent only once the CRM field exists and its API name is configured.
      if (config.qualificationCentreField) record[config.qualificationCentreField] = centre;
      // Refuse an identical qualification so a double click or retry cannot create it twice.
      const existing = await api.crm(
        req,
        'Qualifications/search?criteria=' +
          esc('(Contact:equals:' + req.memberContact.id + ')') +
          '&fields=' +
          esc('Name,Primary_Accreditation,Date_Completed_Month,Date_Completed_Year'),
      );
      if (
        existing.some(
          x =>
            String(x.Primary_Accreditation?.id) === String(acc.id) &&
            String(x.Name || '')
              .trim()
              .toLowerCase() === name.toLowerCase() &&
            String(x.Date_Completed_Month) === month &&
            String(x.Date_Completed_Year) === String(year),
        )
      )
        fail('This qualification has already been added.', 409, 'DUPLICATE_QUALIFICATION');
      const id = await api.crmCreate(req, 'Qualifications', record);
      res.status(201).json({ qualification: { id, name, month, year, status: 'Not Verified' } });
    }),
  );
  function toCreatorDateTime(value) {
    if (!value) return undefined;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) fail('Invalid session date.', 422, 'INVALID_DATE');
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const pad = n => String(n).padStart(2, '0');
    return (
      pad(d.getDate()) +
      '-' +
      mon[d.getMonth()] +
      '-' +
      d.getFullYear() +
      ' ' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes()) +
      ':' +
      pad(d.getSeconds())
    );
  }
  router.post(
    '/schools/:id/sessions',
    requireWrites,
    handle(async (req, res) => {
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      if (!acc.Account?.id) fail('Accreditation is not linked to a school.', 409, 'ACCOUNT_REQUIRED');
      const body = req.body || {},
        offeringId = String(body.courseOfferingId || '');
      if (!ID.test(offeringId)) fail('Choose an accredited course offering.', 422, 'INVALID_OFFERING');
      if (!['Fixed Date', 'Flexible Availability', 'Request-a-Date'].includes(body.availabilityType))
        fail('Choose a valid session type.', 422, 'INVALID_SESSION_TYPE');
      const offering = (
        await api.crm(
          req,
          'TC_Course_Offering/' + offeringId + '?fields=' + esc('Course,Training_Centre,Accreditation'),
        )
      )[0];
      if (String(offering?.Accreditation?.id) !== String(acc.id) || !offering.Training_Centre?.id)
        fail('Course offering not found for this school.', 404, 'NOT_FOUND');
      let startAt, endAt;
      if (body.availabilityType === 'Fixed Date') {
        if (!body.sessionStart) fail('A start date is required.', 422, 'INVALID_DATE');
        startAt = validDate(body.sessionStart, 'The start date');
        if (startAt.getTime() < Date.now() - 5 * 60 * 1000)
          fail('The start date cannot be in the past.', 422, 'INVALID_DATE');
        if (body.sessionEnd) {
          endAt = validDate(body.sessionEnd, 'The end date');
          if (endAt <= startAt) fail('The end date must be after the start date.', 422, 'INVALID_DATE');
        }
      }
      let price;
      if (
        body.totalAdvertisedPrice !== undefined &&
        body.totalAdvertisedPrice !== null &&
        body.totalAdvertisedPrice !== ''
      ) {
        price = Number(body.totalAdvertisedPrice);
        if (!Number.isFinite(price) || price < 0 || price > 100000)
          fail('Enter a price between 0 and 100000.', 422, 'INVALID_PRICE');
      }
      const flexibleDescription = shortText(
        body.flexibleDescription,
        500,
        'The availability description',
        'INVALID_SESSION',
      );
      let availableDays = [];
      if (body.availableDays !== undefined) {
        if (
          !Array.isArray(body.availableDays) ||
          body.availableDays.length > 7 ||
          body.availableDays.some(d => typeof d !== 'string' || d.length > 20)
        )
          fail('Choose valid available days.', 422, 'INVALID_SESSION');
        availableDays = body.availableDays;
      }
      let bookingClosing;
      if (body.bookingClosing) bookingClosing = validDate(body.bookingClosing, 'The booking closing date');
      const max = body.maximumPlaces == null || body.maximumPlaces === '' ? undefined : Number(body.maximumPlaces);
      if (max !== undefined && (!Number.isInteger(max) || max < 1 || max > 1000))
        fail('Invalid maximum places.', 422, 'INVALID_PLACES');
      if (body.tutorId) {
        if (!ID.test(String(body.tutorId))) fail('Tutor selection is invalid.', 422, 'INVALID_TUTOR');
        const tutor = (
          await api.crm(req, 'Tutor_Relationships/' + body.tutorId + '?fields=' + esc('Account,Status'))
        )[0];
        if (!tutor || String(tutor.Account?.id) !== String(acc.Account.id) || tutor.Status !== 'Active')
          fail('Tutor is not linked to this school.', 404, 'NOT_FOUND');
      }
      const data = {
        course_offering: offeringId,
        training_centre: offering.Training_Centre.id,
        account1: acc.Account.id,
        tutor: body.tutorId || undefined,
        availability_type: body.availabilityType,
        status: 'Open',
        course_session_name: [offering.Training_Centre.name, offering.Course?.name].filter(Boolean).join(' - '),
        maximum_places: max,
        instant_booking_available: Boolean(body.instantBookingAvailable),
        request_a_date_available1: Boolean(body.requestADateAvailable),
        total_advertised_price: price,
      };
      if (body.availabilityType === 'Fixed Date') {
        data.session_start_date_time = toCreatorDateTime(startAt);
        data.session_end_date_time = toCreatorDateTime(endAt);
      } else {
        data.flexible_availability_description = flexibleDescription;
        data.available_days = availableDays;
        data.weekend_availability = Boolean(body.weekendAvailability);
        data.evening_availability1 = Boolean(body.eveningAvailability);
        data.booking_closing_date_and_time = toCreatorDateTime(bookingClosing);
      }
      // Refuse an identical session (same name, type and start) so a retry cannot create it twice.
      const sameSchool = await api.creator(req, 'Course_Sessions_Report', 'account1=="' + acc.Account.id + '"');
      if (
        sameSchool.some(
          x =>
            String(x.course_session_name || '') === data.course_session_name &&
            String(x.availability_type || '') === data.availability_type &&
            String(x.session_start_date_time || '') === String(data.session_start_date_time || ''),
        )
      )
        fail('This course date has already been added.', 409, 'DUPLICATE_SESSION');
      const id = await api.creatorCreate(req, 'Course_Sessions', data);
      res.status(201).json({ session: { id } });
    }),
  );
  // ---- Tutors and student bookings (ported from V1, with ownership, validation, duplicate and capacity checks)
  const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
  const cleanName = (v, label) => {
    const t =
      typeof v === 'string'
        ? v
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        : '';
    if (t.length < 2 || t.length > 120) fail(label + ' must be between 2 and 120 characters.', 422, 'INVALID_NAME');
    return t;
  };
  const cleanEmail = v => {
    const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
    if (t.length > 254 || !EMAIL.test(t)) fail('Enter a valid email address.', 422, 'INVALID_EMAIL');
    return t;
  };
  const splitName = name => {
    const [first, ...rest] = name.split(' ');
    return { First_Name: first, Last_Name: rest.join(' ') || first };
  };
  // The Contact for an email: reuse the one that exists, refuse when several share it, create it when none does.
  async function findOrCreateContact(req, email, name) {
    const rows = (await api.crm(req, 'Contacts/search?email=' + esc(email) + '&fields=' + esc('Email'))).filter(
      c =>
        String(c.Email || '')
          .trim()
          .toLowerCase() === email,
    );
    if (rows.length > 1)
      fail('More than one record uses this email address. Please contact the Guild.', 409, 'CONTACT_AMBIGUOUS');
    if (rows.length === 1) return { id: String(rows[0].id), existing: true };
    return { id: await api.crmCreate(req, 'Contacts', { Email: email, ...splitName(name) }), existing: false };
  }
  const TIERS = ['associate', 'full', 'international'];
  const currentMembership = (deal, today) =>
    deal.Stage === 'Active' &&
    TIERS.some(p =>
      String(deal.Membership_Type || '')
        .toLowerCase()
        .startsWith(p),
    ) &&
    !(deal.Start_Date && deal.Start_Date > today) &&
    !(deal.Expiry_Date && deal.Expiry_Date < today);
  router.post(
    '/schools/:id/tutors',
    requireWrites,
    handle(async (req, res) => {
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      if (!acc.Account?.id) fail('This school has no linked account yet.', 409, 'ACCOUNT_REQUIRED');
      const name = cleanName(req.body?.name, 'The tutor name'),
        email = cleanEmail(req.body?.email);
      const tutor = await findOrCreateContact(req, email, name);
      if (tutor.existing) {
        const already = (
          await api.crm(
            req,
            'Tutor_Relationships/search?criteria=' +
              esc('((Account:equals:' + acc.Account.id + ')and(Tutor_Contact:equals:' + tutor.id + '))') +
              '&fields=' +
              esc('Status'),
          )
        )[0];
        if (already) return res.json({ alreadyLinked: true, status: already.Status || null, tutor: { name } });
      }
      // A tutor becomes Active only if they already hold a current Guild membership; everyone else starts Inactive.
      let status = 'Inactive';
      if (tutor.existing) {
        const today = new Date().toISOString().slice(0, 10);
        const deals = await api.crm(
          req,
          'Deals/search?criteria=' +
            esc('(Contact_Name:equals:' + tutor.id + ')') +
            '&fields=' +
            esc('Stage,Membership_Type,Start_Date,Expiry_Date'),
        );
        if (deals.some(d => currentMembership(d, today))) status = 'Active';
      }
      await api.crmCreate(req, 'Tutor_Relationships', {
        Name: name,
        Account: acc.Account.id,
        Tutor_Contact: tutor.id,
        Status: status,
      });
      res.status(201).json({ alreadyLinked: false, status, tutor: { name } });
    }),
  );
  function toCreatorDate(value, label) {
    if (value === undefined || value === null || value === '') return undefined;
    const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m && new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00Z');
    if (!m || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value)
      fail(label + ' is not a valid date.', 422, 'INVALID_DATE');
    return (
      Number(m[3]) +
      '-' +
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] +
      '-' +
      m[1]
    );
  }
  router.post(
    '/schools/:id/sessions/:sessionId/bookings',
    requireWrites,
    handle(async (req, res) => {
      const acc = await api.acc(req, req.params.id, req.memberContact.id);
      const sessionId = req.params.sessionId;
      if (!acc.Account?.id || !ID.test(sessionId)) fail('Course date not found.', 404, 'NOT_FOUND');
      const body = req.body || {};
      const studentName = cleanName(body.studentName, 'The student name'),
        studentEmail = cleanEmail(body.studentEmail);
      const places =
        body.numberOfStudents === undefined || body.numberOfStudents === '' ? 1 : Number(body.numberOfStudents);
      if (!Number.isInteger(places) || places < 1 || places > 50)
        fail('Places must be a whole number from 1 to 50.', 422, 'INVALID_PLACES');
      const message = shortText(body.message, 500, 'The message', 'INVALID_BOOKING');
      const from = toCreatorDate(body.preferredDateFrom, 'The earliest date'),
        to = toCreatorDate(body.preferredDateTo, 'The latest date');
      let days;
      if (body.preferredDays !== undefined) {
        if (
          !Array.isArray(body.preferredDays) ||
          body.preferredDays.length > 7 ||
          body.preferredDays.some(d => typeof d !== 'string' || d.length > 20)
        )
          fail('Choose valid days.', 422, 'INVALID_BOOKING');
        days = body.preferredDays;
      }
      const session = (await api.creator(req, 'Course_Sessions_Report', 'ID==' + sessionId))[0];
      if (!session || String(session.account1?.ID) !== String(acc.Account.id))
        fail('Course date not found.', 404, 'NOT_FOUND');
      const existing = await api.creator(req, 'All_Diary_Date_Bookings', 'course_session==' + sessionId);
      const live = existing.filter(
        b =>
          !['Cancelled', 'Refunded'].includes(b.booking_status) &&
          String(b.training_school?.ID) === String(acc.Account.id),
      );
      const booked = live.reduce((n, b) => n + (Number(b.number_of_students) || 1), 0);
      const max =
        session.maximum_places == null || session.maximum_places === '' ? null : Number(session.maximum_places);
      if (Number.isFinite(max) && booked + places > max)
        fail('There are not enough places left on this course date.', 409, 'NO_PLACES');
      const student = await findOrCreateContact(req, studentEmail, studentName);
      if (live.some(b => String(b.student_contact?.ID) === student.id))
        fail('This student already has a booking on this course date.', 409, 'DUPLICATE_BOOKING');
      const instant =
        session.availability_type === 'Fixed Date' && String(session.instant_booking_available) === 'true';
      const data = {
        training_school: acc.Account.id,
        course_session: sessionId,
        student_contact: student.id,
        number_of_students: places,
        student_message_special_requirements: message,
        booking_status: instant ? 'Confirmed' : 'Date Requested',
      };
      if (instant) {
        const [d, t] = String(session.session_start_date_time || '').split(' ');
        data.agreed_course_date = d || undefined;
        data.agreed_start_time = t || undefined;
      } else {
        data.preferred_date_from = from;
        data.preferred_date_to1 = to;
        data.preferred_days1 = days;
      }
      const id = await api.creatorCreate(req, 'Diary_Date_Bookings', data);
      res.status(201).json({ booking: { id, status: data.booking_status } });
    }),
  );
  return router;
}
function registerSchoolRoutes(app, options) {
  app.use('/portal/management', createSchoolRouter(options));
}
module.exports = { registerSchoolRoutes, createSchoolRouter, createSchoolApi, mapInvoice };

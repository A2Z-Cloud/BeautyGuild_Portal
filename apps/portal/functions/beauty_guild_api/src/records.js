'use strict';
const express = require('express');
const { HttpError } = require('./errors');
const { loadCover } = require('./cover');
const { isPaidStatus } = require('./catalogue');
const ID = /^\d{10,25}$/;
const recentIds = value =>
  [
    ...new Set(
      String(value || '')
        .split(',')
        .filter(id => ID.test(id)),
    ),
  ].slice(0, 20);
const DEFINITIONS = {
  membership: {
    module: 'Deals',
    draftField: 'Application_Status',
    owner: 'Contact_Name',
    fields: [
      'Deal_Name',
      'Stage',
      'Membership_Type',
      'Membership_Branch',
      'Expiry_Date',
      'Start_Date',
      'Contact_Name',
      'Amount',
      'Payment_Status',
      'Created_Time',
    ],
    label: 'Deal_Name',
    status: 'Stage',
  },
  accreditation: {
    module: 'Training_Centre_Accred',
    draftField: 'Application_Stage',
    owner: 'Applicant_Contact',
    fields: [
      'Name',
      'Account',
      'Accreditation_Status',
      'Application_Stage',
      'Accreditation_Level',
      'Valid_From',
      'Valid_To',
      'Applicant_Contact',
      'Payment_Status',
      'Created_Time',
    ],
    label: 'Account',
    status: 'Accreditation_Status',
  },
  insurance: {
    module: 'Insurance_Policy',
    draftField: 'Application_Status',
    owner: 'Contact',
    fields: [
      'Application_Status',
      'Policy_Type',
      'Policy_Start_Date',
      'Policy_End_Date',
      'Contact',
      'Created_Time',
      'Quoted_Amount',
      'Quote_Expiry',
      'Stripe_Checkout_Session_ID',
      'Risk_Status',
    ],
    label: 'Policy_Type',
    status: 'Application_Status',
  },
};
const DRAFT_STAGE = 'Draft';
const UNDER_REVIEW = 'With the Insurance team';
const uri = s => encodeURIComponent(String(s));
// The member's own contact details, used to fill in forms. Same Contact fields V1 read for its wizards.
const MY_FIELDS = [
  'Salutation',
  'First_Name',
  'Last_Name',
  'Email',
  'Phone',
  'Mobile',
  'Interests',
  'Correspondence_Address_Line_1',
  'Correspondence_Address_Line_2',
  'Correspondence_Address_Line_3',
  'Correspondence_Town',
  'Correspondence_County',
  'Correspondence_Postcode',
  'Correspondence_Country',
];
const text = v => (v == null ? '' : String(v).trim());
function mapDetails(row) {
  return {
    title: text(row.Salutation),
    firstName: text(row.First_Name),
    lastName: text(row.Last_Name),
    email: text(row.Email),
    phone: text(row.Phone),
    mobile: text(row.Mobile),
    addressLine1: text(row.Correspondence_Address_Line_1),
    addressLine2: text(row.Correspondence_Address_Line_2),
    addressLine3: text(row.Correspondence_Address_Line_3),
    town: text(row.Correspondence_Town),
    county: text(row.Correspondence_County),
    postcode: text(row.Correspondence_Postcode),
    country: text(row.Correspondence_Country),
    interests: Array.isArray(row.Interests) ? row.Interests.map(text).filter(Boolean) : [],
  };
}
function createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl = fetch }) {
  // Everything call() does, but keeping the CRM's own `info` object (page_token/more_records) too - call() still
  // discards it, unchanged, for every one of its many existing callers. Only the T15c nightly reconcile route
  // (websiteSyncRoute.js) needs more_records, to page through a genuine bulk sweep rather than one contact's own
  // handful of rows, so it is the only caller of raw().
  async function raw(req, path) {
    const headers = await getCrmHeaders(req);
    let r;
    try {
      r = await fetchImpl(crmApiDomain + '/crm/v3/' + path, { headers, signal: AbortSignal.timeout(10000) });
    } catch {
      throw new HttpError(502, 'CRM_UNAVAILABLE', 'Records are temporarily unavailable.');
    }
    if (r.status === 204) return { data: [], info: null };
    if (!r.ok) {
      throw new HttpError(502, 'CRM_UNAVAILABLE', 'Records are temporarily unavailable.');
    }
    let body;
    try {
      body = await r.json();
    } catch {
      throw new HttpError(502, 'CRM_UNAVAILABLE', 'Records are temporarily unavailable.');
    }
    if (!Array.isArray(body?.data)) throw new HttpError(502, 'CRM_UNAVAILABLE', 'Records are temporarily unavailable.');
    return { data: body.data, info: body.info || null };
  }
  async function call(req, path) {
    return (await raw(req, path)).data;
  }
  return { call, raw };
}
async function resolveContact(req, call, user) {
  if (!user?.id || !user.email) throw new HttpError(401, 'SIGN_IN_REQUIRED', 'Sign in to see your records.');
  const rows = await call(req, 'Contacts/search?email=' + uri(user.email) + '&fields=Email,First_Name,Last_Name');
  const matches = rows.filter(
    x =>
      String(x.Email || '')
        .trim()
        .toLowerCase() === user.email.toLowerCase(),
  );
  if (matches.length === 0) throw new HttpError(404, 'CONTACT_UNLINKED', 'No Guild contact is linked to your account.');
  if (matches.length !== 1)
    throw new HttpError(
      409,
      'CONTACT_AMBIGUOUS',
      'Your account needs manual verification before records can be shown.',
    );
  return matches[0];
}
// Insurance policies are named by their type in CRM ("Salon", "Non Salon"); give them a readable title.
function recordTitle(kind, base) {
  const text = String(base || '').trim();
  if (!text) return kind + ' record';
  if (kind === 'insurance' && !/insurance/i.test(text))
    return text.replace(/^Non[ -]?Salon$/i, 'Non-salon') + ' insurance';
  return text;
}
// A quote waiting for payment: what was quoted, whether its payment link can still be used, and Expired once the day has passed.
// The CRM status changes to Expired when someone tries to pay for a quote whose Stripe session has run out.
function insuranceQuoteFields(r) {
  // Under review: no amount, no payment, no documents; the status is shown as the team holding it.
  if (r.Application_Status === 'Referred')
    return { quotedAmount: null, quoteExpiry: null, status: UNDER_REVIEW, underReview: true, canPay: false };
  const waiting = r.Application_Status === 'Ready for Payment',
    lapsed = waiting && r.Quote_Expiry && String(r.Quote_Expiry) < new Date().toISOString().slice(0, 10);
  const amount = r.Quoted_Amount == null || r.Quoted_Amount === '' ? null : Number(r.Quoted_Amount);
  return {
    quotedAmount: Number.isFinite(amount) ? amount : null,
    quoteExpiry: r.Quote_Expiry || null,
    ...(lapsed ? { status: 'Expired' } : {}),
    canPay: Boolean(waiting && !lapsed && r.Stripe_Checkout_Session_ID),
  };
}
// An accreditation application that has been saved for payment and not paid: the person can go back and pay online.
const PAYABLE_ACCREDITATION_STAGES = new Set(['Awaiting Payment', 'Payment Failed', 'Payment Processing']);
const accreditationPayable = r =>
  PAYABLE_ACCREDITATION_STAGES.has(String(r.Application_Stage || '')) && !isPaidStatus(r.Payment_Status);
function mapRecord(kind, r) {
  const d = DEFINITIONS[kind];
  return {
    id: String(r.id),
    kind,
    title: recordTitle(kind, typeof r[d.label] === 'object' ? r[d.label]?.name : r[d.label]),
    reference: kind === 'accreditation' && r.Name ? String(r.Name) : String(r.id),
    status: r[d.status] || r.Application_Stage || 'Unknown',
    updated: r.Modified_Time || r.Created_Time || null,
    startDate: r.Start_Date || r.Valid_From || r.Policy_Start_Date || null,
    endDate: r.Expiry_Date || r.Valid_To || r.Policy_End_Date || null,
    paymentStatus: r.Payment_Status || null,
    type: r.Membership_Type || r.Accreditation_Level || r.Policy_Type || null,
    ...(kind === 'insurance' ? insuranceQuoteFields(r) : {}),
    ...(kind === 'accreditation'
      ? {
          payableOnline: accreditationPayable(r),
          editableUnpaid: r.Application_Stage === 'Awaiting Payment' && !isPaidStatus(r.Payment_Status),
        }
      : {}),
  };
}
// The record lists, shared by the customer's routes and the staff routes (staffPayments.js): every function takes the Contact it lists for.
function createRecordLists({ call, hideDrafts = false, draftStatus = 'Draft' }) {
  // Saved drafts live in the same CRM modules; they are never shown as real memberships, policies or accreditations.
  // Each module marks a draft in its own field: Deals and Insurance_Policy use Application_Status, Training_Centre_Accred uses
  // Application_Stage. V1 saves accreditation applications at stage Draft, so those are hidden even before V2 drafts are switched on.
  // An insurance application the Insurance team is reviewing (Referred) is shown to its owner, read-only, as "With the Insurance team".
  // A Stopped one is also stored at Application_Status Referred (Risk_Status Stopped) and stays hidden.
  const stopped = (row, d) =>
    d.module === 'Insurance_Policy' && row.Application_Status === 'Referred' && row.Risk_Status === 'Stopped';
  const isDraft = (row, d) =>
    Boolean(row) &&
    (stopped(row, d) ||
      (d.draftField === 'Application_Stage'
        ? row.Application_Stage === DRAFT_STAGE
        : hideDrafts && row[d.draftField] === draftStatus));
  const fieldList = d => [
    ...new Set([
      ...d.fields,
      'Modified_Time',
      ...(hideDrafts || d.draftField === 'Application_Stage' || d.module === 'Insurance_Policy' ? [d.draftField] : []),
    ]),
  ];
  async function list(req, kind, contactId, directIds = []) {
    const d = DEFINITIONS[kind],
      items = [];
    const criteria = '(' + d.owner + ':equals:' + contactId + ')';
    let complete = false;
    for (let page = 1; page <= 10; page++) {
      const result = await call(
        req,
        d.module +
          '/search?criteria=' +
          uri(criteria) +
          '&fields=' +
          uri(fieldList(d).join(',')) +
          '&page=' +
          page +
          '&per_page=200',
      );
      for (const record of result)
        if (String(record[d.owner]?.id) === String(contactId) && !isDraft(record, d))
          items.push(mapRecord(kind, record));
      if (result.length < 200) {
        complete = true;
        break;
      }
    }
    if (!complete) throw new HttpError(503, 'RECORDS_PAGE_LIMIT', 'This record list requires further pagination.');
    // CRM search can lag a write. For five minutes the client sends ids it just saved or submitted;
    // direct reads are merged only after the ordinary ownership and draft checks pass.
    // Ids the search already returned need no direct read.
    const found = new Set(items.map(item => String(item.id)));
    const missing = kind === 'accreditation' ? directIds.filter(id => !found.has(id)) : [];
    if (missing.length) {
      const rows = await Promise.all(
        missing.map(id =>
          call(req, d.module + '/' + id + '?fields=' + uri(fieldList(d).join(','))).then(
            found => found[0] || null,
            () => null,
          ),
        ),
      );
      for (const row of rows)
        if (row && String(row[d.owner]?.id) === String(contactId) && !isDraft(row, d)) items.push(mapRecord(kind, row));
    }
    return [...new Map(items.map(item => [item.id, item])).values()];
  }
  return { stopped, isDraft, fieldList, list };
}
function registerRecordRoutes(
  app,
  {
    enabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain,
    fetchImpl = fetch,
    hideDrafts = false,
    draftStatus = 'Draft',
    savedByIdEnabled = false,
    dashboardStagesEnabled = false,
    schoolActiveStatus = 'Verified',
  },
) {
  const router = express.Router();
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const lists = createRecordLists({ call, hideDrafts, draftStatus });
  const { isDraft, fieldList } = lists;
  const list = (req, kind, directIds = []) => lists.list(req, kind, req.portalContact.id, directIds);
  router.use(async (req, res, next) => {
    try {
      if (!enabled) throw new HttpError(503, 'RECORDS_DISABLED', 'Member records are not configured.');
      const user = await getCurrentUser(req);
      req.portalContact = await resolveContact(req, call, user);
      next();
    } catch (e) {
      next(e);
    }
  });
  const safe = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
  router.get(
    '/',
    safe(async (req, res) => {
      const kind = req.query.kind;
      if (kind && !DEFINITIONS[kind]) throw new HttpError(400, 'INVALID_SERVICE', 'Unknown service.');
      const kinds = kind ? [kind] : Object.keys(DEFINITIONS);
      const ids = savedByIdEnabled ? recentIds(req.query.recentIds) : [];
      const groups = await Promise.all(kinds.map(k => list(req, k, ids)));
      const records = groups.flat().sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      res.json({ records });
    }),
  );
  router.get(
    '/summary',
    safe(async (req, res) => {
      const groups = await Promise.all(Object.keys(DEFINITIONS).map(k => list(req, k)));
      const records = groups.flat();
      let stage = null,
        subgroup = null,
        country = null;
      if (dashboardStagesEnabled) {
        try {
          const contact = (
            await call(
              req,
              'Contacts/' +
                req.portalContact.id +
                '?fields=' +
                uri('Dashboard_Stage,Dashboard_Subgroup,Correspondence_Country'),
            )
          )[0];
          if (
            String(contact?.id) === String(req.portalContact.id) &&
            /^[124578]$/.test(String(contact.Dashboard_Stage || ''))
          )
            stage = String(contact.Dashboard_Stage);
          if (stage === '1' && /^1[abc]$/.test(String(contact?.Dashboard_Subgroup || '')))
            subgroup = String(contact.Dashboard_Subgroup);
          if (stage) country = text(contact.Correspondence_Country) || null;
        } catch {
          // CRM fields may not be populated yet; keep the existing dashboard available.
        }
      }
      res.json({
        stage,
        subgroup,
        // The Contact's country, for the insurance tile's territory rule (spec section 3.2). null means Unknown.
        country,
        // current: a membership Deal at Stage Active, or a school record at the Guild's active status (Verified by default).
        // The 30-day amber message only looks at current records (D11).
        tileRecords: stage
          ? records
              .filter(r => r.kind === 'membership' || r.kind === 'accreditation')
              .map(r => ({
                kind: r.kind,
                endDate: r.endDate,
                status: r.status,
                current: r.status === (r.kind === 'membership' ? 'Active' : schoolActiveStatus),
              }))
          : [],
        summary: {
          total: records.length,
          memberships: groups[0].length,
          accreditations: groups[1].length,
          insurance: groups[2].length,
        },
        recent: records.sort((a, b) => String(b.updated).localeCompare(String(a.updated))).slice(0, 8),
      });
    }),
  );
  router.get(
    '/me',
    safe(async (req, res) => {
      const row = (await call(req, 'Contacts/' + req.portalContact.id + '?fields=' + uri(MY_FIELDS.join(','))))[0];
      if (!row || String(row.id) !== String(req.portalContact.id))
        throw new HttpError(404, 'NOT_FOUND', 'Details not found.');
      res.json({ details: mapDetails(row) });
    }),
  );
  // The member's current cover for one of their memberships, read only (see cover.js).
  router.get(
    '/membership/:id/cover',
    safe(async (req, res) => {
      if (!ID.test(req.params.id)) throw new HttpError(404, 'NOT_FOUND', 'Membership not found.');
      res.json({
        cover: await loadCover({
          call,
          req,
          contactId: req.portalContact.id,
          dealId: req.params.id,
          isDraft: row => isDraft(row, DEFINITIONS.membership),
        }),
      });
    }),
  );
  router.get(
    '/:kind/:id',
    safe(async (req, res) => {
      const { kind, id } = req.params;
      if (!DEFINITIONS[kind] || !ID.test(id)) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
      const d = DEFINITIONS[kind];
      const rows = await call(req, d.module + '/' + id + '?fields=' + uri(fieldList(d).join(',')));
      const row = rows[0];
      if (!row || String(row[d.owner]?.id) !== String(req.portalContact.id) || isDraft(row, d))
        throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
      res.json({ record: mapRecord(kind, row) });
    }),
  );
  app.use('/portal/records', router);
}
module.exports = {
  mapDetails,
  registerRecordRoutes,
  createRecordLists,
  resolveContact,
  mapRecord,
  DEFINITIONS,
  createCrmClient,
};

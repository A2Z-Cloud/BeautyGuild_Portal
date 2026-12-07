'use strict';
// Staff version of the customer's profile (profile.js): read and edit a Contact's name, email, mobile, correspondence address and contact
// preferences on the customer's behalf, and read the customer's Dashboard stage for the workspace banner. The phone, address and preference
// rules are the customer's own (profile.js exports them); a staff member may also change the name and email, which the customer cannot.
// A consent change is logged on the Contact as a CRM Note with the old and new answers.
const { HttpError } = require('./errors');
const { PREFERENCE_FIELDS, mapPreferences, preferenceRecord, detailsRecord, shortText } = require('./profile');
const { clean } = require('./staffAudit');

const uri = value => encodeURIComponent(String(value));
const text = v => (v == null ? '' : String(v).trim());
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DETAIL_FIELDS = [
  'Phone',
  'Mobile',
  'Correspondence_Address_Line_1',
  'Correspondence_Address_Line_2',
  'Correspondence_Address_Line_3',
  'Correspondence_Town',
  'Correspondence_County',
  'Correspondence_Postcode',
  'Correspondence_Country',
];
const IDENTITY_FIELDS = ['First_Name', 'Last_Name', 'Email'];
const STAGE_FIELDS = ['Dashboard_Stage', 'Dashboard_Subgroup', 'Stage_Updated_On', 'Dashboard_Stage_Reason'];
const PREFERENCE_COLUMNS = Object.values(PREFERENCE_FIELDS);
const ALL_FIELDS = [
  ...IDENTITY_FIELDS,
  ...DETAIL_FIELDS,
  ...PREFERENCE_COLUMNS,
  'Preferences_Updated_On',
  'Preferences_Source',
];
// The Contact source value for a change made by staff. The picklist value is an assumption; a refusal never undoes a saved change.
const STAFF_SOURCE_VALUE = 'CRM';
const bad = (message, code = 'INVALID_PROFILE') => {
  throw new HttpError(422, code, message);
};

function mapDetails(row) {
  return {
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
  };
}

// The stage as the customer's own dashboard reads it (records.js): only 1, 2, 4, 5, 7 or 8 count, and a subgroup only with stage 1.
function mapStage(row, customerSees) {
  const stage = /^[124578]$/.test(text(row.Dashboard_Stage)) ? text(row.Dashboard_Stage) : null;
  const subgroup = stage === '1' && /^1[abc]$/.test(text(row.Dashboard_Subgroup)) ? text(row.Dashboard_Subgroup) : null;
  return {
    stage,
    subgroup,
    updatedOn: text(row.Stage_Updated_On) || null,
    reason: text(row.Dashboard_Stage_Reason) || null,
    // false while the dashboard stages are switched off for customers: the stage is still shown to staff.
    customerSees: Boolean(customerSees),
  };
}

function createStaffProfile({ call, crmWriter, staffContact, audit, now = Date.now, dashboardStagesEnabled = false }) {
  async function readRow(req, contactId, fields) {
    const row = (await call(req, 'Contacts/' + contactId + '?fields=' + uri(fields.join(','))))[0];
    if (!row || String(row.id) !== String(contactId)) throw new HttpError(404, 'NOT_FOUND', 'Customer not found.');
    return row;
  }
  return {
    async staffProfileRead(req, { contactId }) {
      const contact = await staffContact(req, contactId);
      const row = await readRow(req, contact.id, ALL_FIELDS);
      return {
        contact: { id: String(contact.id) },
        details: mapDetails(row),
        preferences: mapPreferences(row),
        preferencesSource: text(row.Preferences_Source) || null,
      };
    },
    async staffStageRead(req, { contactId }) {
      const contact = await staffContact(req, contactId);
      const row = await readRow(req, contact.id, STAGE_FIELDS);
      return { contact: { id: String(contact.id) }, dashboard: mapStage(row, dashboardStagesEnabled) };
    },
    // body: { contactId, reason, name?: { firstName, lastName }, email?, details?: {...as the customer's}, preferences?: {...as the customer's} }.
    // At least one of name, email, details and preferences. Every part is validated before anything is written.
    async staffProfileEdit(req, { contactId, body, actor }) {
      const contact = await staffContact(req, contactId);
      const reason = clean(body.reason, 500);
      if (!reason) bad('Say why the details are being changed.', 'REASON_REQUIRED');
      const record = {};
      const changes = [];
      const before = await readRow(req, contact.id, ALL_FIELDS);
      if (body.name !== undefined) {
        const n = body.name && typeof body.name === 'object' ? body.name : {};
        record.First_Name = shortText(n.firstName, 40, 'First name') || null;
        record.Last_Name = shortText(n.lastName, 80, 'Last name', true);
      }
      let emailChanged = false;
      if (body.email !== undefined) {
        const email = shortText(body.email, 100, 'Email', true).toLowerCase();
        if (!EMAIL.test(email)) bad('Enter a valid email address.', 'INVALID_EMAIL');
        if (email !== text(before.Email).toLowerCase()) {
          const others = await call(req, 'Contacts/search?email=' + uri(email) + '&fields=Email');
          if (others.some(r => String(r.id) !== String(contact.id) && text(r.Email).toLowerCase() === email))
            throw new HttpError(409, 'EMAIL_IN_USE', 'Another customer already uses this email address.');
          emailChanged = true;
        }
        record.Email = email;
      }
      if (body.details !== undefined)
        Object.assign(record, detailsRecord(body.details && typeof body.details === 'object' ? body.details : {}));
      let consent = null;
      if (body.preferences !== undefined) {
        consent = preferenceRecord(
          body.preferences && typeof body.preferences === 'object' ? body.preferences : {},
          now,
        );
        Object.assign(record, consent);
      }
      if (!Object.keys(record).length) bad('Nothing to change.', 'NOTHING_TO_CHANGE');
      for (const [field, value] of Object.entries(record)) {
        if (field === 'Preferences_Updated_On') continue;
        const old = PREFERENCE_COLUMNS.includes(field) ? before[field] === true : text(before[field]);
        const next = typeof value === 'boolean' ? value : text(value);
        if (old !== next)
          changes.push(
            field + ': ' + String(old === '' ? '(empty)' : old) + ' -> ' + String(next === '' ? '(empty)' : next),
          );
      }
      await crmWriter.update(req, 'Contacts', contact.id, record);
      if (consent) {
        try {
          await crmWriter.update(req, 'Contacts', contact.id, { Preferences_Source: STAFF_SOURCE_VALUE });
        } catch {
          /* the consent itself is saved */
        }
      }
      const consentChanged = changes.some(c => PREFERENCE_COLUMNS.some(f => c.startsWith(f + ':')));
      const auditNote = await audit.note(req, {
        module: 'Contacts',
        id: contact.id,
        title: consentChanged ? 'Contact details and consent changed' : 'Contact details changed',
        lines: changes.length ? changes : ['No value changed.'],
        actor,
        reason,
      });
      return {
        contact: { id: String(contact.id) },
        saved: Object.keys(record).filter(f => f !== 'Preferences_Updated_On'),
        consentChanged,
        // The customer signs in with the email Catalyst holds. Changing the Contact email does not change that sign-in.
        signInEmailUnchanged: emailChanged,
        auditNote,
      };
    },
  };
}

module.exports = { createStaffProfile, mapDetails, mapStage };

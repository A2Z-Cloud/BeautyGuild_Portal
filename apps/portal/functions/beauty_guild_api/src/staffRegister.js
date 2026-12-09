'use strict';
// Staff version of the Professional Register screens (professionalRegister.js, businessListings.js) for a customer the staff member chose
// (group G6, spec W9 tier 2). Reads show the entry and listings with the staff-only state: Staff_Unpublish and its reason, the listing level
// and Enhanced_Until, and the website sync state. Edits go through the customer's own validation (businessListings.clean) and are saved with
// Last_Edited_By 'Staff'. Staff can also unpublish (with a required reason) and republish, grant an Enhanced listing without payment, and ask
// for a website sync retry. The sync itself is built (T15a to T15c): the retry marks the record Pending for the nightly reconcile
// in websiteSyncRoute.js to pick up, and answers "not available yet", changing nothing, until PORTAL_WEBSITE_SYNC_ENABLED is true.
// The CRM write is the only thing that happens here; Staff_Unpublish is only ever set or cleared by
// a staff member through these routes (the function that syncs never clears it, D11). Every change is a CRM Note on the record.
const { HttpError } = require('./errors');
const { clean: cleanListing, map: mapListing, assertCanEdit, ID, LISTING_FIELDS } = require('./businessListings');
const { byOldestId, ownerId } = require('./professionalRegister');
const { clean } = require('./staffAudit');

const uri = value => encodeURIComponent(String(value));
const text = v => (v == null ? '' : String(v).trim());
const ENTRY_FIELDS =
  'Contact,Membership,Published,Staff_Unpublish,Unpublish_Reason,Registration_Status,Registration_End_Date,Activated_On,Last_Edited_By,Website_Sync_Status,Website_Synced_On,Website_Sync_Error';
const SYNC_FIELDS = 'Website_Sync_Status,Website_Synced_On,Website_Sync_Error';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fail = (status, code, message) => {
  throw new HttpError(status, code, message);
};
const syncOf = row => ({
  status: text(row.Website_Sync_Status) || null,
  syncedOn: text(row.Website_Synced_On) || null,
  error: text(row.Website_Sync_Error) || null,
});

function createStaffRegister({
  call,
  crmWriter,
  staffContact,
  audit,
  entryModule,
  listingModule,
  maxListings = 0,
  syncEnabled = false,
  now = Date.now,
}) {
  const needModules = () => {
    if (!entryModule || !listingModule)
      throw new HttpError(503, 'REGISTER_NOT_CONFIGURED', 'The Professional Register is not configured yet.');
  };
  async function entryFor(req, contactId, fields = ENTRY_FIELDS) {
    const rows = await call(
      req,
      entryModule + '/search?criteria=' + uri('(Contact:equals:' + contactId + ')') + '&fields=' + uri(fields),
    );
    return rows.filter(r => ownerId(r) === String(contactId)).sort(byOldestId)[0] || null;
  }
  async function listingsFor(req, entry, fields = LISTING_FIELDS) {
    if (!entry) return [];
    const rows = await call(
      req,
      listingModule + '/search?criteria=' + uri('(Listing_Owner:equals:' + entry.id + ')') + '&fields=' + uri(fields),
    );
    return rows.filter(r => String(r.Listing_Owner?.id) === String(entry.id));
  }
  const reasonOf = body => {
    const reason = clean(body.reason, 500);
    if (!reason) fail(422, 'REASON_REQUIRED', 'Say why this is being changed.');
    return reason;
  };
  const stampStaff = { Last_Edited_By: 'Staff' };
  return {
    async staffRegisterRead(req, { contactId }) {
      needModules();
      const contact = await staffContact(req, contactId);
      const entry = await entryFor(req, contact.id);
      const listings = await listingsFor(
        req,
        entry,
        LISTING_FIELDS + ',Unpublish_Reason,Last_Edited_By,' + SYNC_FIELDS,
      );
      return {
        contact: { id: String(contact.id) },
        entry: entry
          ? {
              id: String(entry.id),
              status: text(entry.Registration_Status) || null,
              endDate: text(entry.Registration_End_Date) || null,
              published: entry.Published === true && entry.Staff_Unpublish !== true,
              chosenToPublish: entry.Published === true,
              staffUnpublished: entry.Staff_Unpublish === true,
              unpublishReason: text(entry.Unpublish_Reason) || null,
              lastEditedBy: text(entry.Last_Edited_By) || null,
              sync: syncOf(entry),
            }
          : null,
        listings: listings.map(row => ({
          ...mapListing(row),
          unpublishReason: text(row.Unpublish_Reason) || null,
          lastEditedBy: text(row.Last_Edited_By) || null,
          sync: syncOf(row),
        })),
      };
    },
    // body: { contactId, listingId? (omit to create), fields: { name, about, publicEmail, instagram, facebook, deliveryModes, areasCovered }, reason, override? }
    async staffListingSave(req, { contactId, body, actor }) {
      needModules();
      const contact = await staffContact(req, contactId);
      const reason = reasonOf(body);
      const entry = await entryFor(req, contact.id, 'Contact,Registration_Status,Staff_Unpublish');
      assertCanEdit(entry, { staff: true, override: body.override === true });
      // The customer's own validation; the portal's 'Last_Edited_By' is replaced by Staff.
      const fields = { ...cleanListing(body.fields), ...stampStaff };
      const rows = await listingsFor(req, entry, 'Listing_Owner,Name');
      let id = text(body.listingId);
      let verb = 'updated';
      if (id) {
        if (!ID.test(id) || !rows.some(r => String(r.id) === id)) fail(404, 'NOT_FOUND', 'Business listing not found.');
        await crmWriter.update(req, listingModule, id, fields);
      } else {
        if (maxListings > 0 && rows.length >= maxListings)
          fail(409, 'LISTING_LIMIT', 'This member has reached the number of business listings allowed.');
        id = await crmWriter.create(req, listingModule, { ...fields, Listing_Owner: entry.id });
        verb = 'created';
      }
      const auditNote = await audit.note(req, {
        module: listingModule,
        id,
        title: 'Business listing ' + verb,
        lines: [
          'Name: ' + fields.Name,
          'Fields saved: ' +
            Object.keys(fields)
              .filter(k => k !== 'Last_Edited_By')
              .join(', '),
          ...(body.override === true && entry.Registration_Status !== 'Current'
            ? ['Override: the registration is not current.']
            : []),
        ],
        actor,
        reason,
      });
      return { contact: { id: String(contact.id) }, listingId: String(id), created: verb === 'created', auditNote };
    },
    // body: { contactId, reason, listingId? } with action 'unpublish' or 'republish'. No listingId acts on the entry.
    async staffSetUnpublished(req, { contactId, body, actor }, unpublish) {
      needModules();
      const contact = await staffContact(req, contactId);
      const reason = reasonOf(body);
      const entry = await entryFor(req, contact.id, 'Contact,Staff_Unpublish');
      if (!entry) fail(409, 'REGISTRATION_REQUIRED', 'This customer has no register entry.');
      let module = entryModule,
        id = String(entry.id),
        row = entry;
      if (body.listingId) {
        id = text(body.listingId);
        row = ID.test(id)
          ? (await listingsFor(req, entry, 'Listing_Owner,Staff_Unpublish')).find(r => String(r.id) === id)
          : null;
        if (!row) fail(404, 'NOT_FOUND', 'Business listing not found.');
        module = listingModule;
      }
      const was = row.Staff_Unpublish === true;
      await crmWriter.update(req, module, id, {
        Staff_Unpublish: unpublish,
        Unpublish_Reason: unpublish ? reason : null,
        ...stampStaff,
      });
      const auditNote = await audit.note(req, {
        module,
        id,
        title: unpublish ? 'Unpublished by staff' : 'Republished by staff',
        lines: [
          'Staff_Unpublish: ' + was + ' -> ' + unpublish,
          'Applies to: ' + (module === entryModule ? 'the register entry' : 'the business listing'),
        ],
        actor,
        reason,
      });
      return {
        contact: { id: String(contact.id) },
        scope: module === entryModule ? 'entry' : 'listing',
        id,
        staffUnpublished: unpublish,
        auditNote,
      };
    },
    // body: { contactId, listingId, until: 'YYYY-MM-DD', reason }. No payment is taken or recorded.
    async staffGrantEnhanced(req, { contactId, body, actor }) {
      needModules();
      const contact = await staffContact(req, contactId);
      const reason = reasonOf(body);
      const until = text(body.until);
      const today = new Date(now()).toISOString().slice(0, 10);
      const latest = new Date(now() + 731 * 864e5).toISOString().slice(0, 10);
      if (!DAY.test(until) || until < today || until > latest)
        fail(422, 'INVALID_DATE', 'Choose an end date from today to two years ahead.');
      const entry = await entryFor(req, contact.id, 'Contact,Staff_Unpublish');
      const id = text(body.listingId);
      const row =
        entry && ID.test(id)
          ? (await listingsFor(req, entry, 'Listing_Owner,Listing_Level,Enhanced_Until')).find(r => String(r.id) === id)
          : null;
      if (!row) fail(404, 'NOT_FOUND', 'Business listing not found.');
      const before = { level: text(row.Listing_Level) || 'Simple', until: text(row.Enhanced_Until) || '(none)' };
      await crmWriter.update(req, listingModule, id, {
        Listing_Level: 'Enhanced',
        Enhanced_Until: until,
        ...stampStaff,
      });
      const auditNote = await audit.note(req, {
        module: listingModule,
        id,
        title: 'Enhanced listing granted without payment',
        lines: ['Listing_Level: ' + before.level + ' -> Enhanced', 'Enhanced_Until: ' + before.until + ' -> ' + until],
        actor,
        reason,
      });
      return { contact: { id: String(contact.id) }, listingId: id, level: 'Enhanced', enhancedUntil: until, auditNote };
    },
    // body: { contactId, recordKind: 'entry' | 'listing', listingId?, reason? }
    async staffRetrySync(req, { contactId, body, actor }) {
      if (!syncEnabled)
        throw new HttpError(503, 'SYNC_NOT_AVAILABLE', 'Website sync is not available yet. Nothing was changed.');
      needModules();
      const contact = await staffContact(req, contactId);
      const entry = await entryFor(req, contact.id, 'Contact,' + SYNC_FIELDS);
      if (!entry) fail(409, 'REGISTRATION_REQUIRED', 'This customer has no register entry.');
      let module = entryModule,
        id = String(entry.id),
        row = entry;
      if (body.recordKind === 'listing') {
        id = text(body.listingId);
        row = ID.test(id)
          ? (await listingsFor(req, entry, 'Listing_Owner,' + SYNC_FIELDS)).find(r => String(r.id) === id)
          : null;
        if (!row) fail(404, 'NOT_FOUND', 'Business listing not found.');
        module = listingModule;
      } else if (body.recordKind !== 'entry') fail(422, 'INVALID_REQUEST', 'Choose the entry or a listing.');
      const was = text(row.Website_Sync_Status) || '(none)';
      await crmWriter.update(req, module, id, { Website_Sync_Status: 'Pending', Website_Sync_Error: null });
      const auditNote = await audit.note(req, {
        module,
        id,
        title: 'Website sync retry requested',
        lines: ['Website_Sync_Status: ' + was + ' -> Pending'],
        actor,
        reason: body.reason,
      });
      return {
        contact: { id: String(contact.id) },
        id,
        scope: module === entryModule ? 'entry' : 'listing',
        syncStatus: 'Pending',
        auditNote,
      };
    },
  };
}

module.exports = { createStaffRegister };

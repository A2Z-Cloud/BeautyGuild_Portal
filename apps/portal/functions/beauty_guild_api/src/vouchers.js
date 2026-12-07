'use strict';
// The signed-in member's own personal £25 GTi voucher(s), read from the CRM Discount_Voucher module. Read only:
// Creator creates and voids them (docs/delivery/vouchers-phase-4-gti-voucher.md). Off unless PORTAL_VOUCHERS_ENABLED.
// Field names are the real ones from the Guild CRM. Voucher_Code is an existing text field (255); the CRM does not yet enforce that it is unique.
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmClient, resolveContact } = require('./records');

const PERSONAL_TYPE = 'Personal £25 GTI';
// Discount_Voucher has no title or explanation field, so the Dashboard text for this voucher type is fixed here
// (the same wording Enki shows today).
const TITLE = '£25 Off GTi Course Voucher';
const EXPLANATION = 'Get £25 off your next GTi Course by using the discount code.';
const FIELDS = [
  'Voucher_Code',
  'Voucher_Type',
  'Assigned_Contact',
  'Discount_Value',
  'Valid_From',
  'Valid_To',
  'Active',
  'Maximum_Total_Uses',
  'Current_Usage_Count',
];
const uri = s => encodeURIComponent(String(s));
const text = v => (v == null ? '' : String(v).trim());

// Active is a Boolean (false once voided). Used is derived from the counts. Expired is Valid_To (a DateTime) in the past.
function voucherState(row, nowMs) {
  if (row.Active !== true) return 'Void';
  const max = Number(row.Maximum_Total_Uses);
  if (Number.isFinite(max) && max > 0 && Number(row.Current_Usage_Count || 0) >= max) return 'Used';
  const end = row.Valid_To ? Date.parse(row.Valid_To) : NaN;
  if (Number.isFinite(end) && end < nowMs) return 'Expired';
  return 'Active';
}

function mapVoucher(row, nowMs) {
  const value = Number(row.Discount_Value);
  const state = voucherState(row, nowMs);
  return {
    id: String(row.id),
    // The code is shown only while it can be spent; a used, void or expired code is no use to the member.
    title: TITLE,
    explanation: EXPLANATION,
    code: state === 'Active' ? text(row.Voucher_Code) || null : null,
    value: Number.isFinite(value) ? value : null,
    validFrom: row.Valid_From ? String(row.Valid_From).slice(0, 10) : null,
    validUntil: row.Valid_To ? String(row.Valid_To).slice(0, 10) : null,
    status: state,
    usable: state === 'Active',
  };
}

// The member's active personal vouchers, as /portal/vouchers returns them. Shared with the staff read (staffPayments.js).
async function listVouchers(call, req, { module = 'Discount_Voucher', contactId, now = Date.now }) {
  const criteria =
    '((Assigned_Contact:equals:' +
    contactId +
    ')and(Voucher_Type:equals:' +
    PERSONAL_TYPE +
    ')and(Active:equals:true))';
  const rows = await call(
    req,
    module + '/search?criteria=' + uri(criteria) + '&fields=' + uri(['id', ...FIELDS].join(',')) + '&per_page=50',
  );
  // Never trust the search alone: only this Contact's active personal vouchers are returned.
  return rows
    .filter(
      r =>
        String(r.Assigned_Contact?.id) === String(contactId) && r.Voucher_Type === PERSONAL_TYPE && r.Active === true,
    )
    .map(r => mapVoucher(r, now()))
    .sort((a, b) => String(b.validUntil).localeCompare(String(a.validUntil)));
}

function registerVoucherRoutes(
  app,
  {
    enabled,
    getCurrentUser,
    getCrmHeaders,
    crmApiDomain,
    fetchImpl = fetch,
    module = 'Discount_Voucher',
    now = Date.now,
  },
) {
  const router = express.Router();
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  router.use(async (req, res, next) => {
    try {
      if (!enabled) throw new HttpError(503, 'VOUCHERS_DISABLED', 'Vouchers are not configured.');
      const user = await getCurrentUser(req);
      req.portalContact = await resolveContact(req, call, user);
      next();
    } catch (e) {
      next(e);
    }
  });
  router.get('/', async (req, res, next) => {
    try {
      const vouchers = await listVouchers(call, req, { module, contactId: req.portalContact.id, now });
      res.json({ vouchers });
    } catch (e) {
      next(e);
    }
  });
  app.use('/portal/vouchers', router);
}

module.exports = { registerVoucherRoutes, listVouchers, mapVoucher, voucherState, PERSONAL_TYPE, TITLE, EXPLANATION };

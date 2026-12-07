'use strict';
// Staff reads that go with paying for a customer's other purchases (group G7, spec W9 tier 2): their vouchers (as /portal/vouchers) and their
// accreditation status (the records the customer's own status screen lists, /portal/records?kind=accreditation). Read only: nothing is
// redeemed, created or changed. The payment links themselves are in checkout.js (staffPaymentLink), behind the same switch.
const { listVouchers } = require('./vouchers');

function createStaffPayments({ call, lists, staffContact, voucherModule, vouchersEnabled = false, now = Date.now }) {
  return {
    async staffVouchers(req, { contactId }) {
      const contact = await staffContact(req, contactId);
      return {
        contact: { id: String(contact.id) },
        // false while the customer-facing vouchers are switched off: the customer sees none, staff still see what exists.
        customerSees: Boolean(vouchersEnabled),
        vouchers: await listVouchers(call, req, { module: voucherModule, contactId: contact.id, now }),
      };
    },
    // The accreditation records, as the customer's status screen lists them (drafts and stopped records hidden the same way).
    async staffAccreditationStatus(req, { contactId }) {
      const contact = await staffContact(req, contactId);
      return { contact: { id: String(contact.id) }, records: await lists.list(req, 'accreditation', contact.id) };
    },
  };
}

module.exports = { createStaffPayments };

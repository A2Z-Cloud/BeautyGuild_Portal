'use strict';
// Staff version of the renewal account and the auto-renew switch (renewalAccount.js, autoRenew.js), for a customer the staff member chose.
// The read calls the same loader as /portal/renewal-account and adds what only staff need: the renewal status (retry state), the hold reason
// and who set it, and the auto-renew choice with its change history. The toggle calls the same service as /portal/auto-renew, so the same
// fields are written; it differs only by a required reason, source `CRM` (not `Portal`), the staff user on the log row, and an audit Note.
// The instalment count, balance and payment history are what the customer route returns today (null: they wait for the Creator contract).
const { HttpError } = require('./errors');
const { loadRenewalAccount } = require('./renewalAccount');
const { createAutoRenewService } = require('./autoRenew');
const { clean } = require('./staffAudit');

const uri = value => encodeURIComponent(String(value));
const text = v => (v == null ? '' : String(v).trim());
const nameOf = v => (v && typeof v === 'object' ? text(v.name || v.full_name) : text(v));

function createStaffRenewals({ call, crmWriter, staffContact, audit, autoRenewOptOut, now = Date.now }) {
  const service = createAutoRenewService({ call, writer: crmWriter, autoRenewOptOut, now });
  const staffFields = row => ({
    autoRenew: service.isOn(row[autoRenewOptOut.autoRenewField]),
    autoRenewChangedOn: text(row[autoRenewOptOut.changedOnField]) || null,
    autoRenewChangedSource: text(row[autoRenewOptOut.changedSourceField]) || null,
    renewalStatus: text(row.Renewal_Status) || null,
    subscriptionStatus: text(row.Stripe_Subscription_Status) || null,
    holdReason: text(row.Auto_Renew_Hold_Reason) || null,
    holdSetBy: nameOf(row.Auto_Renew_Hold_Set_By) || null,
    holdSetOn: text(row.Auto_Renew_Hold_Set_On) || null,
  });
  async function history(req, recordIds) {
    const rows = [];
    for (const id of recordIds) {
      try {
        rows.push(
          ...(await call(
            req,
            autoRenewOptOut.preferenceLogModule +
              '/search?criteria=' +
              uri('(' + autoRenewOptOut.logRecordField + ':equals:' + id + ')'),
          )),
        );
      } catch {
        /* the log module may not exist yet: no history, not an error */
      }
    }
    return rows
      .map(r => ({
        recordId: text(r[autoRenewOptOut.logRecordField]),
        service: text(r[autoRenewOptOut.logServiceField]),
        from: r[autoRenewOptOut.logFromField] === true,
        to: r[autoRenewOptOut.logToField] === true,
        changedOn: text(r[autoRenewOptOut.logChangedOnField]),
        source: text(r[autoRenewOptOut.logSourceField]),
        changedBy: text(r[autoRenewOptOut.logChangedByField]) || null,
      }))
      .sort((a, b) => b.changedOn.localeCompare(a.changedOn))
      .slice(0, 20);
  }
  return {
    async staffRenewalAccount(req, { contactId }) {
      const contact = await staffContact(req, contactId);
      const { items, deal, policy } = await loadRenewalAccount(req, call, contact.id);
      const rows = { membership: deal, insurance: policy };
      return {
        contact: { id: String(contact.id) },
        // The customer route's own items, then the staff-only fields for the same record.
        items: items.map(item => ({ ...item, staff: staffFields(rows[item.kind]) })),
        autoRenewHistory: await history(
          req,
          items.map(i => i.id),
        ),
      };
    },
    // body: { contactId, service: 'membership' | 'insurance', autoRenew: boolean, reason }
    async staffAutoRenewSet(req, { contactId, body, actor }) {
      if (!autoRenewOptOut.enabled)
        throw new HttpError(503, 'AUTO_RENEW_DISABLED', 'Auto-renewal preferences are not available yet.');
      const contact = await staffContact(req, contactId);
      const which =
        body.service === 'membership' || body.service === 'insurance'
          ? body.service
          : (() => {
              throw new HttpError(422, 'INVALID_AUTO_RENEW', 'Choose membership or insurance.');
            })();
      if (typeof body.autoRenew !== 'boolean') throw new HttpError(422, 'INVALID_AUTO_RENEW', 'Choose on or off.');
      const reason = clean(body.reason, 500);
      if (!reason) throw new HttpError(422, 'REASON_REQUIRED', 'Say why auto-renew is being changed.');
      const result = await service.set(req, {
        contactId: contact.id,
        service: which,
        autoRenew: body.autoRenew,
        source: 'CRM',
        changedBy: clean(actor.name || 'Staff', 80) + ' (CRM user ' + actor.id + ')',
      });
      const auditNote = await audit.note(req, {
        module: result.module,
        id: result.recordId,
        title: 'Auto-renew changed',
        lines: [which + ' auto-renew: ' + (result.from ? 'on' : 'off') + ' -> ' + (result.to ? 'on' : 'off')],
        actor,
        reason,
      });
      return {
        contact: { id: String(contact.id) },
        service: which,
        autoRenew: result.to,
        changed: result.from !== result.to,
        auditNote,
      };
    },
  };
}

module.exports = { createStaffRenewals };

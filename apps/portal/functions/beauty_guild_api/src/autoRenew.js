'use strict';
// The signed-in member's own auto-renewal preference for their current membership and insurance policy
// (auto-renewals-spec.md, D9, section 5, section 10 item 2). This only changes what happens at the next
// renewal; it never cancels, changes or refunds the current term - that stays with My membership/My cover.
const express = require('express');
const { HttpError } = require('./errors');
const { createCrmWriter } = require('./crmWrite');
const { createCrmClient, resolveContact } = require('./records');
const { activeMembership, POLICY_NOT_IN_FORCE } = require('./catalogue');

const esc = encodeURIComponent;
const crmDateTime = date => date.toISOString().replace(/\.\d{3}Z$/, '+00:00');

function bad(message, code = 'INVALID_AUTO_RENEW') {
  throw new HttpError(422, code, message);
}

// The read and the change, shared with the staff route (staffRenewals.js) so both obey the same rules and write the same fields.
// `source` is who made the change: 'Portal' for the customer, 'CRM' for staff. `changedBy` (staff only) is written on the log row.
function createAutoRenewService({ call, writer, autoRenewOptOut, now = Date.now }) {
  // Auto_Renew is a CRM checkbox (true or false). A legacy 'No' text value still reads as off.
  const isOn = value => !(value === false || value === 'No' || value === 'false');
  const view = row => ({
    autoRenew: isOn(row[autoRenewOptOut.autoRenewField]),
    changedOn: String(row[autoRenewOptOut.changedOnField] || ''),
  });
  async function activePolicy(req, contactId) {
    const rows = await call(
      req,
      'Insurance_Policy/search?criteria=' + esc('(Contact:equals:' + contactId + ')') + '&fields=Application_Status',
    );
    const inForce = rows.filter(p => !POLICY_NOT_IN_FORCE.has(String(p.Application_Status || '').trim()))[0];
    return inForce ? (await call(req, 'Insurance_Policy/' + inForce.id))[0] : null;
  }
  async function recordFor(req, service, contactId) {
    if (service === 'membership') {
      const member = await activeMembership(req, call, contactId);
      if (!member) return null;
      return { module: 'Deals', row: (await call(req, 'Deals/' + member.id))[0] };
    }
    const row = await activePolicy(req, contactId);
    return row ? { module: 'Insurance_Policy', row } : null;
  }
  return {
    isOn,
    async read(req, contactId) {
      const member = await activeMembership(req, call, contactId);
      const policy = await activePolicy(req, contactId);
      return {
        membership: member ? view((await call(req, 'Deals/' + member.id))[0]) : null,
        insurance: policy ? view(policy) : null,
      };
    },
    async set(req, { contactId, service, autoRenew, source, changedBy }) {
      const found = await recordFor(req, service, contactId);
      if (!found) throw new HttpError(404, 'NOT_FOUND', 'No active ' + service + ' was found to update.');
      const wasOn = isOn(found.row[autoRenewOptOut.autoRenewField]);
      const changedAt = crmDateTime(new Date(now()));
      await writer.update(req, found.module, found.row.id, {
        [autoRenewOptOut.autoRenewField]: Boolean(autoRenew),
        [autoRenewOptOut.changedOnField]: changedAt,
        [autoRenewOptOut.changedSourceField]: source,
      });
      // One row per change (spec section 5). Field names here are placeholders pending the CRM developer brief - best
      // effort, since the preference itself is already saved above whether or not the log module exists yet.
      try {
        await writer.create(req, autoRenewOptOut.preferenceLogModule, {
          [autoRenewOptOut.logRecordField]: found.row.id,
          [autoRenewOptOut.logServiceField]: service,
          [autoRenewOptOut.logFromField]: wasOn,
          [autoRenewOptOut.logToField]: Boolean(autoRenew),
          [autoRenewOptOut.logChangedOnField]: changedAt,
          [autoRenewOptOut.logSourceField]: source,
          ...(changedBy ? { [autoRenewOptOut.logChangedByField]: changedBy } : {}),
        });
      } catch {
        /* the preference change itself is saved */
      }
      return { module: found.module, recordId: String(found.row.id), from: wasOn, to: Boolean(autoRenew) };
    },
  };
}

function registerAutoRenewRoutes(
  app,
  { enabled, autoRenewOptOut, getCurrentUser, getCrmHeaders, crmApiDomain, fetchImpl = fetch, now = Date.now },
) {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));
  const { call } = createCrmClient({ getCrmHeaders, crmApiDomain, fetchImpl });
  const writer = createCrmWriter({ getCrmHeaders, crmApiDomain, fetchImpl });
  router.use(async (req, res, next) => {
    try {
      if (!enabled || !autoRenewOptOut?.enabled)
        throw new HttpError(503, 'AUTO_RENEW_DISABLED', 'Auto-renewal preferences are not available yet.');
      req.portalContact = await resolveContact(req, call, await getCurrentUser(req));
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
  const service = createAutoRenewService({ call, writer, autoRenewOptOut, now });
  router.get(
    '/',
    safe(async (req, res) => {
      res.json(await service.read(req, req.portalContact.id));
    }),
  );
  router.put(
    '/',
    safe(async (req, res) => {
      const body = req.body || {};
      const which =
        body.service === 'membership' || body.service === 'insurance'
          ? body.service
          : bad('Choose membership or insurance.');
      if (typeof body.autoRenew !== 'boolean') bad('Choose on or off.');
      await service.set(req, {
        contactId: req.portalContact.id,
        service: which,
        autoRenew: body.autoRenew,
        source: 'Portal',
      });
      res.json({ autoRenew: body.autoRenew });
    }),
  );
  app.use('/portal/auto-renew', router);
}

module.exports = { registerAutoRenewRoutes, createAutoRenewService };

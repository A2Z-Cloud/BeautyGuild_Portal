'use strict';
// Staff version of the school screens (group G8, spec W9 tier 3).
//  - The customer's own school routes (schoolServices.js, createSchoolRouter) are mounted at /staff/management for a Contact the staff member
//    chose: GET schools, a school's profile and venues, and the venue map pin and public email and mobile, through the customer's validation.
//    Only these paths are open to staff (anything else is a 404); every write needs a reason and leaves a CRM Note on the venue.
//  - A pending-verification list (Centre_Status 'Pending Verification') and a verify action.
// Not built: course dates and class size (they stay in the CRM, as the spec says), and "opening details", because the portal's school code has no
// such field (nothing about opening hours exists in schoolServices.js), so there is nothing to mirror.
const crypto = require('node:crypto');
const { HttpError } = require('./errors');
const { clean } = require('./staffAudit');

const uri = value => encodeURIComponent(String(value));
const text = v => (v == null ? '' : String(v).trim());
const ID = /^\d{10,25}$/;
const PENDING = 'Pending Verification';
// Method and path (relative to /staff/management) a staff member may use, and for a write, which record the note hangs off.
const ALLOWED = [
  { method: 'GET', re: /^\/schools$/ },
  { method: 'GET', re: /^\/schools\/\d{10,25}\/(profile|venues)$/ },
  { method: 'PUT', re: /^\/schools\/\d{10,25}\/venues\/(\d{10,25})\/(pin|public-contact)$/, write: true },
];
const fail = (status, code, message) => {
  throw new HttpError(status, code, message);
};

function createStaffSchools({
  call,
  crmWriter,
  staffContact,
  audit,
  schoolRouter,
  activeStatus = 'Verified',
  registrationCodeEnabled = false,
  registrationCodeField = 'Registration_Code',
  writesEnabled = false,
  randomInt = crypto.randomInt,
}) {
  const guard = async (req, res, next) => {
    try {
      const rule = ALLOWED.find(r => r.method === req.method && r.re.test(req.path));
      if (!rule) return next(new HttpError(404, 'NOT_FOUND', 'Not found.'));
      const hasBody = req.method === 'PUT';
      let body = {};
      if (hasBody) {
        try {
          body = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '');
        } catch {
          body = null;
        }
        if (!body || typeof body !== 'object' || Array.isArray(body))
          fail(400, 'INVALID_REQUEST', 'Send the request as a JSON object.');
      }
      const reason = clean(body.reason, 500);
      if (rule.write) {
        // The customer's writes switch applies to staff too: the same rules, so the same off switch.
        if (!writesEnabled) fail(503, 'SCHOOL_WRITES_DISABLED', 'School changes are not enabled.');
        if (!reason) fail(422, 'REASON_REQUIRED', 'Say why this is being changed.');
      }
      const contactId = String(hasBody ? body.contactId : req.query.contactId || '');
      req.staffContact = await staffContact(req, contactId);
      // The customer's handlers read the body parsed, and a `reason` or `contactId` in it is not one of their fields.
      const { reason: _r, contactId: _c, ...rest } = body;
      req.body = rest;
      req._body = true;
      if (rule.write) {
        const venueId = req.path.match(rule.re)[1];
        const what = req.path.endsWith('/pin') ? 'map pin' : 'public email and mobile';
        const json = res.json.bind(res);
        res.json = async payload => {
          let out = payload;
          if (res.statusCode < 400)
            out = {
              ...payload,
              auditNote: await audit.note(req, {
                module: 'Training_Centres',
                id: venueId,
                title: 'Venue ' + what + ' changed',
                lines: ['Fields sent: ' + Object.keys(rest).join(', ')],
                actor: { id: req.staff.id, name: req.staff.name },
                reason,
              }),
            };
          return json(out);
        };
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
  async function codeInUse(req, code) {
    const rows = await call(
      req,
      'Accounts/search?criteria=' + uri('(' + registrationCodeField + ':equals:' + code + ')') + '&fields=id',
    );
    return rows.length > 0;
  }
  return {
    guard,
    schoolRouter,
    // Pending-verification list (the verification team's queue). Needs no contactId.
    async staffPendingVerification(req) {
      const rows = await call(
        req,
        'Training_Centres/search?criteria=' +
          uri('(Centre_Status:equals:' + PENDING + ')') +
          '&fields=' +
          uri('Name,Town,Postcode,Account,Centre_Status,Created_Time') +
          '&per_page=200',
      );
      return {
        centres: rows
          .filter(r => text(r.Centre_Status) === PENDING)
          .map(r => ({
            id: String(r.id),
            name: text(r.Name),
            town: text(r.Town) || null,
            postcode: text(r.Postcode) || null,
            account: r.Account?.id ? { id: String(r.Account.id), name: text(r.Account.name) } : null,
            createdOn: text(r.Created_Time) || null,
          })),
      };
    },
    // body: { centreId, reason, generateCode? }. Sets the centre to the active status and the school's Account to Verified, the gate the code
    // is shown behind (T7, T8, T9). The code is the one the CRM already assigned to the Account (automation A1, five digits, unique). If there is
    // none, the verify is refused unless the staff member sends generateCode: true, which makes a random unused five-digit code.
    async staffVerifyCentre(req, { body, actor }) {
      const centreId = text(body.centreId);
      if (!ID.test(centreId)) fail(422, 'INVALID_REQUEST', 'Choose a centre to verify.');
      const reason = clean(body.reason, 500);
      if (!reason) fail(422, 'REASON_REQUIRED', 'Say why this centre is being verified.');
      const centre = (
        await call(req, 'Training_Centres/' + centreId + '?fields=' + uri('Name,Centre_Status,Account'))
      )[0];
      if (!centre || String(centre.id) !== centreId) fail(404, 'NOT_FOUND', 'Centre not found.');
      if (text(centre.Centre_Status) !== PENDING)
        fail(409, 'NOT_PENDING', 'This centre is not waiting for verification.');
      const accountId = centre.Account?.id ? String(centre.Account.id) : '';
      if (!ID.test(accountId)) fail(409, 'ACCOUNT_REQUIRED', 'This centre has no school account.');
      const account = (
        await call(req, 'Accounts/' + accountId + '?fields=' + uri('Status,' + registrationCodeField))
      )[0];
      if (!account) fail(404, 'NOT_FOUND', 'School account not found.');
      let code = text(account[registrationCodeField]);
      let generated = false;
      if (registrationCodeEnabled && !code) {
        if (body.generateCode !== true)
          fail(
            409,
            'CODE_MISSING',
            'The school has no registration code yet. The CRM assigns one when the account is created. Send generateCode to make one now.',
          );
        for (let attempt = 0; attempt < 10 && !code; attempt += 1) {
          const candidate = String(randomInt(10000, 100000));
          if (!(await codeInUse(req, candidate))) code = candidate;
        }
        if (!code) fail(503, 'CODE_UNAVAILABLE', 'A registration code could not be made. Try again.');
        generated = true;
        // The code is written first, so it is never visible without existing.
        await crmWriter.update(req, 'Accounts', accountId, { [registrationCodeField]: code });
      }
      await crmWriter.update(req, 'Training_Centres', centreId, { Centre_Status: activeStatus });
      const accountWasVerified = text(account.Status).toLowerCase() === 'verified';
      if (!accountWasVerified) await crmWriter.update(req, 'Accounts', accountId, { Status: 'Verified' });
      const auditNote = await audit.note(req, {
        module: 'Training_Centres',
        id: centreId,
        title: 'Centre verified',
        lines: [
          'Centre_Status: ' + PENDING + ' -> ' + activeStatus,
          'Account Status: ' + (text(account.Status) || '(none)') + ' -> Verified',
          registrationCodeEnabled
            ? 'Registration code: ' + code + (generated ? ' (made now)' : ' (already assigned)')
            : 'Registration code switch is off: no code touched.',
        ],
        actor,
        reason,
      });
      return {
        centre: { id: centreId, name: text(centre.Name), status: activeStatus },
        account: { id: accountId, status: 'Verified' },
        registrationCode: registrationCodeEnabled ? code : null,
        codeGenerated: generated,
        // The customer and public pages show the code only with SCHOOL_REGISTRATION_CODE_ENABLED on, and only once the Account is Verified.
        codeShownToPublic: Boolean(registrationCodeEnabled && code),
        auditNote,
      };
    },
  };
}

module.exports = { createStaffSchools, PENDING };

'use strict';
// Staff sign-in help (group G4): does this customer have a portal account, send them the sign-up email, send a password reset.
//
// What Catalyst Authentication lets a function do (zcatalyst-sdk-node 3.4, userManagement()):
//   getAllUsers()        list the project's users. There is NO lookup by email, so the account is found by listing and matching the email.
//   registerUser()       adds a user and sends Catalyst's sign-up (invitation) email. For an email that already has an account it is refused.
//   resetPassword()      sends Catalyst's reset email, for a confirmed user.
//   deleteUser()         removes a user.
// There is NO "resend the invitation" call. So: no account -> registerUser sends the sign-up email; an account that never confirmed cannot be
// re-sent to, and is only replaced (deleteUser then registerUser) when the staff member sends `replacePending: true`, because that deletes a user
// who has never signed in. An account that has confirmed is told to use the password reset instead. The email always comes from the Contact in the
// CRM, never from the request, so staff cannot send to another address. Each send is audited as a CRM Note and limited to one per customer per
// ten minutes.
const { HttpError } = require('./errors');

const lower = v =>
  String(v || '')
    .trim()
    .toLowerCase();
const TEN_MINUTES = 10 * 60 * 1000;

function createStaffAccount({ getUserManagement, staffContact, audit, publicOrigin, now = Date.now }) {
  const lastSent = new Map();
  const redirectUrl = () => String(publicOrigin || '').replace(/\/+$/, '') + '/app/';
  async function contactWithEmail(req, contactId) {
    const contact = await staffContact(req, contactId);
    const email = lower(contact.Email);
    if (!email) throw new HttpError(422, 'NO_EMAIL', 'This customer has no email address on record.');
    return { contact, email };
  }
  async function findAccount(req, email) {
    let users;
    try {
      users = await getUserManagement(req).getAllUsers();
    } catch {
      throw new HttpError(502, 'ACCOUNT_LOOKUP_UNAVAILABLE', 'Sign-in accounts cannot be checked right now.');
    }
    const found = (Array.isArray(users) ? users : []).find(u => lower(u.email_id) === email);
    return found || null;
  }
  const view = user =>
    user
      ? {
          exists: true,
          userId: String(user.user_id),
          status: String(user.status || ''),
          confirmed: user.is_confirmed === true,
          invitedOn: user.invited_time || null,
          createdOn: user.created_time || null,
        }
      : { exists: false };
  function throttle(contactId) {
    const t = now();
    if (lastSent.get(contactId) > t - TEN_MINUTES)
      throw new HttpError(
        429,
        'RECENTLY_SENT',
        'An email was sent to this customer a few minutes ago. Please wait before sending another.',
      );
    lastSent.set(contactId, t);
  }
  const unavailable = () => new HttpError(502, 'ACCOUNT_EMAIL_FAILED', 'Catalyst did not send the email.');
  return {
    async staffAccountStatus(req, { contactId }) {
      const { contact, email } = await contactWithEmail(req, contactId);
      return { contact: { id: String(contact.id) }, email, account: view(await findAccount(req, email)) };
    },
    // body: { contactId, replacePending?: boolean, reason? }
    async staffSignupEmail(req, { contactId, body, actor }) {
      const { contact, email } = await contactWithEmail(req, contactId);
      const account = await findAccount(req, email);
      if (account && account.is_confirmed === true)
        throw new HttpError(
          409,
          'ACCOUNT_EXISTS',
          'This customer already has an account. Send a password reset instead.',
        );
      if (account && body.replacePending !== true)
        throw new HttpError(
          409,
          'SIGNUP_PENDING',
          'An invitation was already sent and not accepted. Catalyst cannot resend it. Send replacePending to replace it with a new one.',
        );
      throttle(String(contact.id));
      const um = getUserManagement(req);
      try {
        if (account) await um.deleteUser(account.user_id);
        await um.registerUser(
          { platform_type: 'web', redirect_url: redirectUrl() },
          {
            first_name: String(contact.First_Name || '').trim() || email,
            last_name: String(contact.Last_Name || '').trim(),
            email_id: email,
          },
        );
      } catch {
        lastSent.delete(String(contact.id));
        throw unavailable();
      }
      const auditNote = await audit.note(req, {
        module: 'Contacts',
        id: contact.id,
        title: 'Sign-up email sent',
        lines: ['Sent to ' + email + (account ? ' (replaced an unaccepted invitation)' : '')],
        actor,
        reason: body.reason,
      });
      return { contact: { id: String(contact.id) }, sent: true, replaced: Boolean(account), auditNote };
    },
    // body: { contactId, reason? }
    async staffPasswordReset(req, { contactId, body, actor }) {
      const { contact, email } = await contactWithEmail(req, contactId);
      const account = await findAccount(req, email);
      if (!account)
        throw new HttpError(404, 'NO_ACCOUNT', 'This customer has no account yet. Send the sign-up email instead.');
      if (account.is_confirmed !== true || String(account.status).toUpperCase() !== 'ACTIVE')
        throw new HttpError(
          409,
          'ACCOUNT_NOT_ACTIVE',
          'This account has not been accepted or is not active, so it cannot be reset.',
        );
      throttle(String(contact.id));
      try {
        await getUserManagement(req).resetPassword(email, { platform_type: 'web', redirect_url: redirectUrl() });
      } catch {
        lastSent.delete(String(contact.id));
        throw unavailable();
      }
      const auditNote = await audit.note(req, {
        module: 'Contacts',
        id: contact.id,
        title: 'Password reset sent',
        lines: ['Sent to ' + email],
        actor,
        reason: body.reason,
      });
      return { contact: { id: String(contact.id) }, sent: true, auditNote };
    },
  };
}

module.exports = { createStaffAccount };

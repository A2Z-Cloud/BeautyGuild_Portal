// My registration (T12, PR #170): what the page shows for the signed-in member's register entry or activation.
// Kept apart from the component so the switch-off redirect and the eligibility states are tested without a browser.
import { formatDate } from './format.js';

// With the Professional Register switch off the page sends the member home and reads nothing.
export const registrationRedirect = enabled => (enabled ? null : '/');
export const shouldLoadRegistration = enabled => enabled === true;

export const PENDING_EVIDENCE = 'INSURANCE_EVIDENCE_PENDING';
export const MEMBERSHIP_NOT_CURRENT = 'MEMBERSHIP_NOT_CURRENT';

// data is the GET /portal/register/me answer. reason, when given, is the code from a refused activation, which wins over
// the eligibility read so the member sees why straight away.
export function registrationView(data, { writesEnabled = false, reason = null } = {}) {
  if (!data) return null;
  const { entry, eligibility } = data;
  if (entry)
    return {
      kind: 'entry',
      title: entry.published ? 'Your entry is published' : 'Your entry is not published',
      status: entry.status || 'Awaiting CRM status',
      endDate: entry.endDate ? formatDate(entry.endDate) : 'Not available yet',
      note: entry.staffUnpublished
        ? 'The Guild has unpublished this entry. Please contact them for details.'
        : entry.published
          ? ''
          : 'Your entry is not on the public register at the moment.',
      photoUrl: entry.photoUrl || null,
    };
  const code =
    reason ||
    eligibility?.reason ||
    (!eligibility?.membershipId ? MEMBERSHIP_NOT_CURRENT : !eligibility?.insuranceInForce ? PENDING_EVIDENCE : null);
  if (code === MEMBERSHIP_NOT_CURRENT) return { kind: 'membership' };
  if (code === PENDING_EVIDENCE) return { kind: 'pending' };
  if (code) return { kind: 'unavailable' };
  return { kind: writesEnabled ? 'ready' : 'awaiting' };
}

// A refused activation keeps its reason when it is one the page explains; anything else gets one safe message.
export function activationFailure(error) {
  const code = error?.code;
  if (code === PENDING_EVIDENCE || code === MEMBERSHIP_NOT_CURRENT) return { reason: code, error: '' };
  return { reason: null, error: 'We could not activate your registration. Please try again later.' };
}

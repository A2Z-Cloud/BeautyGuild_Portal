// Pure helpers for the Renewals and payments section on the Account page (RenewalAccount.jsx).
import { formatDate } from './format.js';

const NOT_YET = 'Not available yet';
const shown = value => value || NOT_YET;
const shownDate = value => (value ? formatDate(value) : NOT_YET);

// The preference comes from GET /portal/auto-renew (K11), shaped { membership: { autoRenew }, insurance: { autoRenew } }.
// Anything missing (switch off, no record, failed read) stays "Not available yet".
export function preferenceLabel(preferences, kind) {
  const value = preferences?.[kind]?.autoRenew;
  return typeof value === 'boolean' ? (value ? 'On' : 'Off') : NOT_YET;
}

// The rows shown for one renewal item, in order. Instalments, balance and history wait for the K12 contract.
export function renewalRows(item, preferences) {
  const rows = [
    ['Auto-renewal preference', preferenceLabel(preferences, item.kind)],
    ['Payment plan', shown(item.paymentFrequency)],
    ['Next payment date', shownDate(item.nextPaymentDate)],
    ['Current term ends', shownDate(item.termEnd)],
  ];
  if (item.paymentFrequency === 'Monthly') rows.push(['Instalments', NOT_YET], ['Outstanding balance', NOT_YET]);
  rows.push(['Payment history', NOT_YET]);
  return rows;
}

import { formatDate } from './format.js';

// Which insurance records get a documents folder on My documents. An unpaid quote (canPay) has no documents yet, so it is left out.
// Newest first as the server sends them; capped so a member with many old quotes does not trigger a request for each.
export const MAX_INSURANCE_FOLDERS = 10;
export function insuranceFolders(records) {
  return (Array.isArray(records) ? records : [])
    .filter(r => r && r.id && r.kind === 'insurance' && !r.canPay)
    .slice(0, MAX_INSURANCE_FOLDERS)
    .map(r => {
      const period = r.startDate && r.endDate ? ', ' + formatDate(r.startDate) + ' to ' + formatDate(r.endDate) : '';
      return { id: String(r.id), title: (r.title || 'Insurance') + period };
    });
}

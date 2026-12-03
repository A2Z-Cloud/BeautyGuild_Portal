import { offersFullJourney, territoryOf } from './territory.js';

// Provisional first-phase copy, including the amber, red and "Confirm your country" messages. The Guild owns final
// headings, captions and links (dashboard spec PR #169, Q8).
const BASE = [
  {
    kind: 'membership',
    title: 'Membership',
    caption: 'View your membership and options.',
    action: 'View membership',
    to: '/membership',
    theme: 'pink',
  },
  {
    kind: 'accreditation',
    title: 'Accreditation',
    caption: 'Manage your training centre application.',
    action: 'View accreditation',
    to: '/accreditation',
    theme: 'cream',
  },
  {
    kind: 'insurance',
    title: 'Insurance',
    caption: 'Explore cover for your business.',
    action: 'View insurance',
    to: '/insurance',
    theme: 'violet',
  },
];
const STAGE_CAPTIONS = {
  1: ['Your Guild membership options.', 'Manage your accredited school.', 'Review your insurance options.'],
  2: ['Manage your current membership.', 'Explore school accreditation.', 'Review your insurance options.'],
  4: ['View membership options.', 'Review your former school accreditation.', 'Review your insurance options.'],
  5: ['View membership options.', 'Explore school accreditation.', 'Review your insurance options.'],
  7: ['View membership options.', 'Explore school accreditation.', 'Review your earlier insurance quote.'],
  8: ['Join the Guild or view options.', 'Apply for school accreditation.', 'Find insurance cover.'],
};
const SCHOOL_SUBGROUP_CAPTIONS = {
  '1a': 'Your school listing needs attention.',
  '1b': 'Add an upcoming published course date.',
  '1c': 'Your school listing and course dates are live.',
};
export const isSupportedStage = value => Object.hasOwn(STAGE_CAPTIONS, String(value));
export function dueWithin30Days(value, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const end = Date.parse(value + 'T00:00:00Z');
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Number.isFinite(end) && end >= today && end - today <= 30 * 86400000;
}
const dayOf = value =>
  /^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? Date.parse(String(value).slice(0, 10) + 'T00:00:00Z') : NaN;
const todayOf = now => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
// Ended: the end date has passed, or the CRM says Expired, Lapsed or Closed (spec section 2, stages 4 and 5).
const ended = (r, now) => dayOf(r.endDate) < todayOf(now) || /^(expired|lapsed|closed)$/i.test(String(r.status || ''));
// The tile message for one kind (D11): amber when a current record ends within 30 days and no later current record of the
// same kind has replaced it, red when the member had one and none is current any more, otherwise none.
export function renewalTone(kind, records = [], now = new Date()) {
  const mine = records.filter(r => r && r.kind === kind);
  const live = mine.filter(r => r.current === true && !ended(r, now));
  if (live.length) {
    const due = live.filter(r => dueWithin30Days(r.endDate, now));
    const renewed = r => live.some(o => o !== r && dayOf(o.endDate) > dayOf(r.endDate));
    return due.some(r => !renewed(r)) ? 'amber' : null;
  }
  return mine.some(r => ended(r, now)) ? 'red' : null;
}
// Territory (spec section 3.2): Gibraltar, International and Other see no insurance tile; with no country on the Contact the
// insurance tile asks the member to confirm it first. UK, Channel Islands and Isle of Man are unchanged.
const territoryFor = country => (String(country || '').trim() ? territoryOf(country) : 'unknown');
const MESSAGES = {
  amber: kind => ({
    caption: 'Due to expire within 30 days. Renew your ' + kind + '.',
    action: 'Renew ' + kind,
    to: '/records?type=' + kind,
  }),
  red: kind => ({
    caption: 'Your ' + kind + ' has expired. Renew your ' + kind + '.',
    action: 'Renew ' + kind,
    to: '/records?type=' + kind,
  }),
};
export function stageTiles(stage, subgroup, records = [], now = new Date(), country = '') {
  if (!isSupportedStage(stage)) return null;
  const captions = STAGE_CAPTIONS[String(stage)];
  const territory = territoryFor(country);
  return BASE.map((tile, i) => {
    let caption = captions[i];
    if (String(stage) === '1' && tile.kind === 'accreditation' && SCHOOL_SUBGROUP_CAPTIONS[subgroup])
      caption = SCHOOL_SUBGROUP_CAPTIONS[subgroup];
    if (tile.kind === 'insurance') {
      if (territory === 'unknown')
        return {
          ...tile,
          caption: 'Confirm your country',
          action: 'Confirm your country',
          to: '/account',
          tone: 'green',
        };
      return { ...tile, caption, tone: 'green' };
    }
    const tone = renewalTone(tile.kind, records, now);
    return tone ? { ...tile, ...MESSAGES[tone](tile.kind), tone } : { ...tile, caption, tone: 'green' };
  }).filter(tile => tile.kind !== 'insurance' || territory === 'unknown' || offersFullJourney(territory));
}

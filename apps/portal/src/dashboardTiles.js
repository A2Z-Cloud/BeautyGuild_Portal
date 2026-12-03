// Provisional first-phase copy. The Guild owns final headings, captions and links.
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
export function stageTiles(stage, subgroup, records = [], now = new Date()) {
  if (!isSupportedStage(stage)) return null;
  const captions = STAGE_CAPTIONS[String(stage)];
  return BASE.map((tile, i) => {
    const due = tile.kind !== 'insurance' && records.some(r => r.kind === tile.kind && dueWithin30Days(r.endDate, now));
    return {
      ...tile,
      caption: due ? 'Due to expire within 30 days. Renew your ' + tile.kind + '.' : captions[i],
      action: due ? 'Renew ' + tile.kind : tile.action,
      to: due ? '/records?type=' + tile.kind : tile.to,
      tone: due ? 'amber' : 'green',
      ...(String(stage) === '1' && tile.kind === 'accreditation' && SCHOOL_SUBGROUP_CAPTIONS[subgroup]
        ? {
            caption: due
              ? 'Due to expire within 30 days. Renew your accreditation.'
              : SCHOOL_SUBGROUP_CAPTIONS[subgroup],
          }
        : {}),
    };
  });
}

// Saved applications merged by id (T2). Off by default: with VITE_PORTAL_SAVED_BY_ID unset nothing is remembered and no
// recentIds are sent, so the lists come from CRM search only, as before. Pair with the function's PORTAL_SAVED_BY_ID_ENABLED.
export const SAVED_BY_ID_ON = Boolean(import.meta.env && import.meta.env.VITE_PORTAL_SAVED_BY_ID === 'true');
const KEY = 'bg_recent_application_ids';
export const RECENT_APPLICATION_TTL_MS = 5 * 60 * 1000;
const MAX_IDS = 20;

const browserStorage = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};

function read(storage, now) {
  try {
    const rows = JSON.parse(storage?.getItem(KEY) || '[]');
    if (!Array.isArray(rows)) return [];
    return rows.filter(
      row =>
        row &&
        /^\d{10,25}$/.test(String(row.id || '')) &&
        row.service === 'accreditation' &&
        Number.isFinite(row.savedAt) &&
        now - row.savedAt <= RECENT_APPLICATION_TTL_MS &&
        now >= row.savedAt - 60000,
    );
  } catch {
    return [];
  }
}

export function recentApplicationIds(storage = browserStorage(), now = Date.now(), enabled = SAVED_BY_ID_ON) {
  if (!enabled) return [];
  const rows = read(storage, now);
  try {
    storage?.setItem(KEY, JSON.stringify(rows));
  } catch {
    /* storage can be blocked */
  }
  return [...new Set(rows.map(row => String(row.id)))];
}

// `extra` is { related: { centreId, linkId }, courseIds } from the save, kept for the same five minutes so "Edit application" can fetch those
// records by id: a CRM search can miss rows created a minute or two ago, which left the form blank.
const CRM_ID = /^\d{10,25}$/;
const cleanIds = list =>
  Array.isArray(list)
    ? list
        .map(String)
        .filter(i => CRM_ID.test(i))
        .slice(0, 50)
    : [];
export function rememberRecentApplication(
  id,
  storage = browserStorage(),
  now = Date.now(),
  enabled = SAVED_BY_ID_ON,
  extra = {},
) {
  if (!enabled) return;
  if (!CRM_ID.test(String(id || ''))) return;
  const rows = read(storage, now).filter(row => String(row.id) !== String(id));
  const previous = read(storage, now).find(row => String(row.id) === String(id)) || {};
  const centreId = String(extra?.related?.centreId || previous.centreId || '');
  const linkId = String(extra?.related?.linkId || previous.linkId || '');
  const courseIds = cleanIds(extra?.courseIds).length ? cleanIds(extra.courseIds) : cleanIds(previous.courseIds);
  rows.unshift({
    id: String(id),
    service: 'accreditation',
    savedAt: now,
    ...(CRM_ID.test(centreId) ? { centreId } : {}),
    ...(CRM_ID.test(linkId) ? { linkId } : {}),
    ...(courseIds.length ? { courseIds } : {}),
  });
  try {
    storage?.setItem(KEY, JSON.stringify(rows.slice(0, MAX_IDS)));
  } catch {
    /* storage can be blocked */
  }
}

// What the browser remembers about an application it saved in the last five minutes, to send with "Edit application".
export function recentApplicationHints(id, storage = browserStorage(), now = Date.now(), enabled = SAVED_BY_ID_ON) {
  if (!enabled) return {};
  const row = read(storage, now).find(r => String(r.id) === String(id));
  if (!row) return {};
  return {
    ...(CRM_ID.test(String(row.centreId || '')) ? { centreId: String(row.centreId) } : {}),
    ...(CRM_ID.test(String(row.linkId || '')) ? { linkId: String(row.linkId) } : {}),
    ...(cleanIds(row.courseIds).length ? { courseIds: cleanIds(row.courseIds) } : {}),
  };
}

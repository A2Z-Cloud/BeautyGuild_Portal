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

export function rememberRecentApplication(id, storage = browserStorage(), now = Date.now(), enabled = SAVED_BY_ID_ON) {
  if (!enabled) return;
  if (!/^\d{10,25}$/.test(String(id || ''))) return;
  const rows = read(storage, now).filter(row => String(row.id) !== String(id));
  rows.unshift({ id: String(id), service: 'accreditation', savedAt: now });
  try {
    storage?.setItem(KEY, JSON.stringify(rows.slice(0, MAX_IDS)));
  } catch {
    /* storage can be blocked */
  }
}

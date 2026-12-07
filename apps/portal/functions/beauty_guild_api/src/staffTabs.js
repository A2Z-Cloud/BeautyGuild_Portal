'use strict';
// The Staff Workspace's open-tab list, kept on the server for each staff user (spec W1: "if browser storage does not work inside the CRM Web Tab,
// store the tab list on the server per staff user, not in the CRM"). It holds only record references and short labels, never customer data
// beyond a name label, in a Catalyst Cache segment keyed by the CRM user id. The cache keeps an entry for at most 48 hours from the last save, so it
// is a convenience for restoring tabs after a reload or a new browser, not a permanent record.
const { HttpError } = require('./errors');

const MAX_TABS = 10;
const ENTITY = /^[A-Za-z_]{2,40}$/;
const ID = /^\d{8,30}$/;
const KEEP_HOURS = 48;
const clean = (v, n) =>
  String(v == null ? '' : v)
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, n);

// Only well-formed references are kept; anything else in the body is dropped, never stored.
function cleanTabs(body) {
  if (!body || !Array.isArray(body.tabs)) throw new HttpError(422, 'INVALID_REQUEST', 'Send the open tabs as a list.');
  if (body.tabs.length > MAX_TABS) throw new HttpError(422, 'TOO_MANY_TABS', 'No more than ' + MAX_TABS + ' tabs.');
  const seen = new Set();
  const tabs = [];
  for (const t of body.tabs) {
    const entity = clean(t && t.entity, 40);
    const id = clean(t && t.id, 30);
    if (!ENTITY.test(entity) || !ID.test(id))
      throw new HttpError(422, 'INVALID_TAB', 'A tab is not a valid record reference.');
    const key = entity + ':' + id;
    if (seen.has(key)) continue;
    seen.add(key);
    const contactId = clean(t.contactId, 30);
    tabs.push({ entity, id, label: clean(t.label, 60) || entity, contactId: ID.test(contactId) ? contactId : '' });
  }
  const activeKey = clean(body.activeKey, 80);
  return { tabs, activeKey: seen.has(activeKey) ? activeKey : tabs.length ? tabs[0].entity + ':' + tabs[0].id : '' };
}

// getStore(req) gives { get(key), put(key, value, hours) } for that request.
function createStaffTabs({ getStore, now = Date.now }) {
  const keyOf = req => 'staff-tabs-' + String(req.staff.id);
  return {
    async staffTabsRead(req) {
      let raw = null;
      try {
        raw = await getStore(req).get(keyOf(req));
      } catch {
        throw new HttpError(502, 'TABS_UNAVAILABLE', 'The saved tabs could not be read.');
      }
      if (!raw) return { tabs: [], activeKey: '', savedAt: null };
      try {
        const v = JSON.parse(raw);
        return { ...cleanTabs(v), savedAt: Number.isFinite(v.savedAt) ? v.savedAt : null };
      } catch {
        // A damaged entry is the same as none: the widget starts with no tabs.
        return { tabs: [], activeKey: '', savedAt: null };
      }
    },
    async staffTabsSave(req, { body }) {
      const value = { ...cleanTabs(body), savedAt: now() };
      try {
        await getStore(req).put(keyOf(req), JSON.stringify(value), KEEP_HOURS);
      } catch {
        throw new HttpError(502, 'TABS_UNAVAILABLE', 'The tabs could not be saved.');
      }
      return { ...value, keptHours: KEEP_HOURS };
    },
  };
}

module.exports = { createStaffTabs, cleanTabs, MAX_TABS };

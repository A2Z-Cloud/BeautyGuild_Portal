/* Staff Workspace Round 2, phase E: small wording rules for lists (W8 items 11 to 13). Pure, no DOM. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BGR2Lists = api;
})(this, function () {
  'use strict';
  const KIND = { Insurance_Policy: 'policy', Deals: 'membership', Membership: 'membership profile', Training_Centre_Accred: 'accreditation', Contacts: 'customer', Accounts: 'school', Training_Centres: 'centre' };
  // "No premises on this policy" instead of "No linked records were returned".
  function emptyText(listLabel, entity) {
    const what = String(listLabel || 'records').trim().toLowerCase();
    return 'No ' + what + ' on this ' + (KIND[entity] || 'record') + '.';
  }
  // 200 is the most the page fetches, so a full page reads "200 or more", never "200".
  function countText(n, more, limit = 200) {
    if (more && n >= limit) return limit + ' or more';
    return String(n);
  }
  // My tasks: overdue, due today, later, no due date.
  const GROUPS = ['Overdue', 'Due today', 'Later', 'No due date'];
  function taskGroup(info) {
    if (!info || info.text === 'No due date') return 'No due date';
    if (info.cls === 'danger') return 'Overdue';
    if (info.cls === 'warning') return 'Due today';
    return 'Later';
  }
  // Rows in group order, keeping the soonest-first order inside each group; each row says whether it opens a new group.
  function groupTasks(rows, infoOf) {
    const order = new Map(GROUPS.map((g, i) => [g, i]));
    const tagged = rows.map((r, i) => ({ r, i, g: taskGroup(infoOf(r)) }));
    tagged.sort((a, b) => order.get(a.g) - order.get(b.g) || a.i - b.i);
    return tagged.map((t, i) => ({ row: t.r, group: t.g, first: i === 0 || tagged[i - 1].g !== t.g }));
  }
  // "3 records", or "50 on this page. More may exist." (the CRM does not say how many there are in total).
  function pageCountText(n, page, hasNext) {
    if (!hasNext && page <= 1) return n + (n === 1 ? ' record' : ' records');
    return n + ' on page ' + page + (hasNext ? '. More may exist.' : '. That is the last page.');
  }
  // One value to compare: a lookup is its name, a number is a number, an ISO date is a date, the rest is lower-case text. Blank always sorts last.
  function sortKey(v) {
    if (v == null || v === '') return { blank: true };
    if (typeof v === 'object') return sortKey(v.name != null ? v.name : v.display_value != null ? v.display_value : v.id);
    if (typeof v === 'number') return { n: v };
    if (typeof v === 'boolean') return { s: v ? '1' : '0' };
    const s = String(v).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return { n: Number(s) };
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { s };
    return { s: s.toLowerCase() };
  }
  function sortRows(rows, col, dir) {
    const sign = dir === 'desc' ? -1 : 1;
    return rows
      .map((r, i) => ({ r, i, k: sortKey(r[col]) }))
      .sort((a, b) => {
        if (a.k.blank || b.k.blank) return a.k.blank && b.k.blank ? a.i - b.i : a.k.blank ? 1 : -1;
        const c = a.k.n !== undefined && b.k.n !== undefined ? a.k.n - b.k.n : String(a.k.n !== undefined ? a.k.n : a.k.s).localeCompare(String(b.k.n !== undefined ? b.k.n : b.k.s), 'en');
        return c ? c * sign : a.i - b.i;
      })
      .map(x => x.r);
  }
  // The next sort when a heading is pressed: ascending, then descending, then back to the CRM's own order.
  function nextSort(current, col) {
    if (!current || current.col !== col) return { col, dir: 'asc' };
    return current.dir === 'asc' ? { col, dir: 'desc' } : null;
  }
  // The saved filter for a list, kept in browser storage with a safe fallback.
  function savedFilter(storage, kind, fallback = 'all') {
    try {
      const v = storage && storage.getItem('bg-staff-filter-' + kind);
      return v === 'attention' || v === 'all' ? v : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function saveFilter(storage, kind, value) {
    try {
      if (storage && (value === 'attention' || value === 'all')) storage.setItem('bg-staff-filter-' + kind, value);
    } catch (_) {
      /* the choice lasts for this session only */
    }
  }
  // The columns worth showing for a related list, so the key fields are not hidden behind sideways scrolling.
  const RELATED_COLUMNS = {
    Insurance_Extension: ['Cover_Type', 'Cover_Code', 'Sum_Insured', 'Premium_Net', 'IPT_Amount', 'Gross_Amount', 'Status'],
    Insured_People: ['Name', 'Person_Type', 'Status'],
    Insured_Premises: ['Name', 'Address_Line_1', 'Town', 'Postcode', 'Country'],
    Declarations: ['Name', 'Referral_Required', 'Cover_Summary'],
    Risk_Screenings: ['Name', 'Check', 'Result', 'Screened_At', 'Investigation_Status'],
    Policy_Revisions: ['Name', 'Status', 'Created_Time'],
    Membership_Extension: ['Extension_Type', 'Membership_Branch', 'Quantity', 'Final_Price', 'Status'],
    TC_Course_Offering: ['Name', 'Course', 'Offering_Status', 'Valid_From', 'Valid_To'],
    Accreditation_Centre_Link: ['Name', 'Training_Centre', 'Centre_Relationship_Type', 'Start_Date', 'End_Date'],
    Tutor_Relationships: ['Tutor_Contact', 'Status'],
    Training_Centres: ['Name', 'Town', 'Postcode', 'Centre_Status'],
  };
  return { pageCountText, sortKey, sortRows, nextSort, savedFilter, saveFilter, RELATED_COLUMNS, emptyText, countText, taskGroup, groupTasks, GROUPS };
});

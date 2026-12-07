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
  return { emptyText, countText, taskGroup, groupTasks, GROUPS };
});

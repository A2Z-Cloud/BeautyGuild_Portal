'use strict';
// Round 2, phase A: the tab shell model (W1), the referred rule, the banner (W2) and the sidebar and search layout (W2, W8).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shell = require('../app/r2-shell.js');

const rec = n => ({ entity: 'Contacts', id: '10000000000' + String(n).padStart(2, '0'), label: 'Customer ' + n, contactId: '10000000000' + String(n).padStart(2, '0') });
const fakeStorage = () => {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => void (m[k] = String(v)), removeItem: k => void delete m[k], m };
};

test('opening the same record twice gives one tab and focuses it', () => {
  const t = shell.createTabs({ storage: fakeStorage() });
  const a = t.open(rec(1));
  t.open(rec(2));
  const again = t.open(rec(1));
  assert.equal(again.existed, true);
  assert.equal(t.count(), 2);
  assert.equal(t.active().key, a.tab.key);
  // The key is the module plus the record id: the same id in another module is another tab.
  t.open({ entity: 'Deals', id: rec(1).id, label: 'Membership' });
  assert.equal(t.count(), 3);
});

test('a warning from eight tabs and a refusal at ten', () => {
  const t = shell.createTabs({ storage: fakeStorage() });
  const warned = [];
  for (let i = 1; i <= 10; i += 1) warned.push(t.open(rec(i)).warning);
  assert.deepEqual(warned, [false, false, false, false, false, false, false, true, true, true]);
  assert.equal(t.atWarning(), true);
  assert.equal(t.atCap(), true);
  const refused = t.open(rec(11));
  assert.deepEqual([refused.ok, refused.reason], [false, 'cap']);
  assert.equal(t.count(), 10);
  // Closing one makes room.
  t.close(t.all()[0].key);
  assert.equal(t.open(rec(11)).ok, true);
});

test('one colour per customer, the same every time, from the contact id', () => {
  assert.equal(shell.colourFor('1000000000001'), shell.colourFor('1000000000001'));
  const colours = new Set(Array.from({ length: 40 }, (_, i) => shell.colourFor('10000000000' + i)));
  assert.ok(colours.size >= 6, 'the palette is used');
  const t = shell.createTabs({ storage: fakeStorage() });
  const a = t.open({ entity: 'Contacts', id: '1000000000001', contactId: '1000000000001' }).tab;
  const b = t.open({ entity: 'Insurance_Policy', id: '1000000000009', contactId: '1000000000001' }).tab;
  assert.equal(a.colour, b.colour, "a customer's tabs share a colour");
});

test('the unsaved dot, closing with unsaved changes, and the refresh rule', () => {
  let clock = 1000;
  const t = shell.createTabs({ storage: fakeStorage(), now: () => clock });
  const a = t.open(rec(1)).tab;
  t.setDirty(a.key, true);
  assert.equal(t.needsConfirm(a.key), true);
  t.setDirty(a.key, false);
  assert.equal(t.needsConfirm(a.key), false);
  t.refreshed(a.key);
  assert.equal(t.needsRefresh(a.key), false);
  clock += shell.STALE_MS + 1;
  assert.equal(t.needsRefresh(a.key), true, 'older than two minutes refreshes on focus');
  t.refreshed(a.key);
  t.markStale(a.key);
  assert.equal(t.needsRefresh(a.key), true, 'changed elsewhere');
});

test('the referred chip: Referred or Stopped, or a referral reason not yet cleared', () => {
  const P = 'Insurance_Policy';
  assert.equal(shell.isReferred(P, { Application_Status: 'Referred' }), true);
  assert.equal(shell.isReferred(P, { Risk_Status: 'Stopped' }), true);
  assert.equal(shell.isReferred(P, { Referral_Reason: ['Construction'] }), true);
  assert.equal(shell.isReferred(P, { Referral_Reason: ['Construction'], Referral_Cleared_On: '2026-12-01' }), false);
  assert.equal(shell.isReferred(P, { Application_Status: 'Ready for Payment' }), false);
  assert.equal(shell.isReferred('Contacts', { Application_Status: 'Referred' }), false);
  const t = shell.createTabs({ storage: fakeStorage() });
  const tab = t.open({ entity: P, id: '1000000000009', referred: true }).tab;
  assert.match(shell.stripHtml(t, false), /r2-referred/);
  t.setReferred(tab.key, false);
  assert.doesNotMatch(shell.stripHtml(t, false), /r2-referred/);
});

test('restore: tabs come back from storage, bad entries are dropped, and blocked storage still works', () => {
  const store = fakeStorage();
  const a = shell.createTabs({ storage: store });
  a.open(rec(1));
  a.open(rec(2));
  a.activate(a.all()[0].key);
  const b = shell.createTabs({ storage: store });
  assert.equal(b.restore().length, 2);
  assert.equal(b.active().id, rec(1).id);
  store.m[shell.STORE_KEY] = JSON.stringify({ activeKey: 'x', tabs: [{ entity: 'Contacts', id: 'abc' }, { entity: '<script>', id: '1000000000001' }, { entity: 'Deals', id: '1000000000002' }] });
  const c = shell.createTabs({ storage: store });
  assert.deepEqual(c.restore().map(x => x.key), ['Deals:1000000000002']);
  // Storage that throws (a blocked iframe): the model works for the session.
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  const d = shell.createTabs({ storage: blocked });
  assert.equal(d.persistent, false);
  assert.equal(d.open(rec(1)).ok, true);
  assert.equal(d.restore().length, 1, 'the in-memory list lasts for the session');
});

test('overflow keeps the active tab visible and lists the rest under +n', () => {
  const t = shell.createTabs({ storage: fakeStorage() });
  for (let i = 1; i <= 9; i += 1) t.open(rec(i));
  t.activate(t.all()[8].key);
  const { visible, overflow } = t.split(6);
  assert.equal(visible.length, 6);
  assert.ok(visible.includes(t.active()));
  assert.equal(overflow.length, 3);
  assert.match(shell.stripHtml(t, false), /\+3/);
  assert.match(shell.stripHtml(t, false), /9 of 10 tabs open/);
});

test('the banner names who staff are acting for, with one set of actions and New application', () => {
  const html = shell.bannerHtml({ contact: { id: '1000000000001', First_Name: 'Alice', Last_Name: 'Test', Email: 'a@example.test', Mobile: '07700 900123' }, membershipType: 'Full Member' });
  assert.match(html, /Acting for/);
  assert.match(html, /Alice Test/);
  assert.match(html, /Full Member/);
  for (const a of ['note', 'task', 'docs-open', 'new-application']) assert.match(html, new RegExp('data-action="' + a + '"'));
  assert.equal(shell.bannerHtml({ contact: null }), '');
  assert.doesNotMatch(shell.bannerHtml({ contact: { id: '1', First_Name: '<b>x</b>' } }), /<b>x<\/b>/, 'escaped');
});

test('the page has search in the title row, a collapsible sidebar, one Memberships item and no stacked search band', () => {
  const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
  const topbar = html.slice(html.indexOf('<header class="topbar">'), html.indexOf('</header>'));
  assert.match(topbar, /id="globalSearch"/);
  assert.match(topbar, /id="r2Collapse"/);
  assert.doesNotMatch(html, /class="search-panel"/);
  assert.match(html, /id="r2TabStrip"/);
  assert.match(html, /data-view="membership" data-also="insurance"/);
  assert.doesNotMatch(html, /data-view="insurance"><span/);
});

test('the widget no longer shows the repeated back buttons or identity strip, and has the new actions', () => {
  const w = fs.readFileSync(path.join(__dirname, '../app/widget.js'), 'utf8');
  assert.doesNotMatch(w, /All customers<\/button>/);
  assert.doesNotMatch(w, /CURRENT CUSTOMER/);
  assert.match(w, /action==='new-application'/);
  assert.match(w, /action==='journey-jump'/);
  assert.match(w, /window\.BGR2Host=/);
});

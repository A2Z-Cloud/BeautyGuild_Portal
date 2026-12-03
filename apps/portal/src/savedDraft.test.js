import test from 'node:test';
import assert from 'node:assert/strict';
import {
  draftRef,
  finishPaidDraft,
  joinDraft,
  buyDraft,
  combinedDraft,
  combinedFromLegacy,
  noConfirmations,
  restoreDraftToTab,
  saveDraft,
  takeSavePending,
  setSavePending,
} from './savedDraft.js';
import { readStored, writeStored } from './storedState.js';
import { CONFIRMATIONS } from './insuranceInputs.js';
import { startLimits } from './startDate.js';

function fakeStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
    data,
  };
}
const ticked = Object.fromEntries(CONFIRMATIONS.map(k => [k, true]));
const F = {
  level: 'full_salon',
  branch: 'beauty',
  branches: ['hair'],
  billing: 'monthly',
  addons: { badge: 2 },
  insurance: false,
  accepted: true,
  start: '2099-01-01',
};
const D = {
  firstName: 'Nia',
  lastName: 'Bright',
  tradingName: '',
  tradingEdited: false,
  address1: '1 High St',
  address2: '',
  town: 'Leeds',
  county: '',
  postcode: 'LS1 1AA',
  manual: true,
  lookup: '',
};
const IV = { insWorking: ['salon'], insTurnover: 1000, ...ticked };
const fakeApi = (over = {}) => {
  const calls = [];
  return {
    calls,
    createDraft: async b => {
      calls.push(['create', b]);
      return { id: '111', journeyId: b.journeyId, revision: 1 };
    },
    updateDraft: async (s, id, b) => {
      calls.push(['update', s, id, b]);
      return { id, journeyId: b.journeyId, revision: b.revision + 1 };
    },
    discardDraft: async (s, id) => {
      calls.push(['discard', s, id]);
      return { discarded: true };
    },
    ...over,
  };
};

test('the saved Join answers never include the agreement box, confirmations, payment data, or insurance answers without insurance', () => {
  const m = joinDraft({ f: F, d: D, iv: IV, country: 'England' });
  assert.equal(m.service, 'membership');
  assert.deepEqual(Object.keys(m.answers), ['membership']);
  const text = JSON.stringify(m);
  assert.ok(!text.includes('accepted'));
  assert.ok(!text.includes('insInformationAccurate'));
  assert.ok(!/card|stripe|checkout/i.test(text));
  const c = joinDraft({ f: { ...F, insurance: true }, d: D, iv: IV, country: 'England' });
  assert.equal(c.service, 'combined');
  assert.deepEqual(c.answers.insurance, { iv: { insWorking: ['salon'], insTurnover: 1000 }, country: 'England' });
  assert.deepEqual(c.answers.membership.f, {
    level: 'full_salon',
    branch: 'beauty',
    branches: ['hair'],
    billing: 'monthly',
    addons: { badge: 2 },
    insurance: true,
    start: '2099-01-01',
  });
  assert.equal(c.answers.membership.d.postcode, 'LS1 1AA');
});
test('the saved Buy insurance answers carry country, start date and answers without confirmations', () => {
  const b = buyDraft({ values: IV, country: 'Wales', start: '2099-02-02' });
  assert.equal(b.service, 'insurance');
  assert.deepEqual(b.answers.insurance, {
    iv: { insWorking: ['salon'], insTurnover: 1000 },
    country: 'Wales',
    start: '2099-02-02',
  });
  assert.deepEqual(noConfirmations(undefined), {});
});
test('resuming a Join draft restores the answers, clears agreement and confirmations, and keeps a reference for saving again', () => {
  const s = fakeStorage();
  s.setItem('bg_buy_stale', 'x');
  const draft = {
    id: '9',
    service: 'combined',
    journeyId: 'j',
    revision: 3,
    answers: {
      membership: { f: { ...F, insurance: true, accepted: true }, d: D },
      insurance: { iv: IV, country: 'England' },
    },
  };
  assert.equal(restoreDraftToTab(draft, s), '/membership/buy');
  const f = readStored('membership', {}, s);
  assert.equal(f.accepted, false);
  assert.equal(f.insurance, true);
  assert.equal(f.level, 'full_salon');
  assert.equal(f.start, '2099-01-01');
  assert.deepEqual(readStored('membership_details', {}, s), D);
  const k = readStored('membership_insurance', {}, s);
  assert.equal(k.country, 'England');
  for (const c of CONFIRMATIONS) assert.equal(k.iv[c], undefined);
  assert.ok(!s.data.has('bg_buy_stale'), 'earlier answers are cleared first');
  assert.deepEqual(draftRef(s), { id: '9', service: 'combined', journeyId: 'j', revision: 3 });
});
test('a membership-only draft turns insurance off, and a start date in the past is dropped', () => {
  const s = fakeStorage(),
    draft = {
      id: '9',
      service: 'membership',
      journeyId: 'j',
      revision: 1,
      answers: { membership: { f: { ...F, insurance: true, start: '2000-01-01' }, d: D } },
    };
  restoreDraftToTab(draft, s);
  const f = readStored('membership', {}, s);
  assert.equal(f.insurance, false);
  assert.equal(f.start, '');
  assert.ok(!s.data.has('bg_buy_membership_insurance'));
});
test('resuming an insurance draft opens Buy insurance with its answers; older drafts are left to the old form', () => {
  const s = fakeStorage(),
    draft = {
      id: '7',
      service: 'insurance',
      journeyId: 'j',
      revision: 2,
      answers: { insurance: { iv: IV, country: 'Wales', start: startLimits().min } },
    };
  assert.equal(restoreDraftToTab(draft, s), '/insurance/buy');
  const v = readStored('insurance', {}, s);
  assert.equal(v.country, 'Wales');
  assert.equal(v.values.insInformationAccurate, undefined);
  assert.equal(v.values.insTurnover, 1000);
  assert.equal(restoreDraftToTab({ id: '1', service: 'membership', answers: { level: 'x' } }, fakeStorage()), null);
  assert.equal(restoreDraftToTab({ id: '1', service: 'insurance', answers: { a: 1 } }, fakeStorage()), null);
});
test('the first save creates a draft with a fresh journey id and the name for a new Contact; the next save updates it with the revision', async () => {
  const s = fakeStorage(),
    api = fakeApi(),
    payload = {
      service: 'insurance',
      answers: { insurance: { iv: {}, country: 'Wales', start: '' } },
      names: { firstName: 'Nia', lastName: 'Bright' },
    };
  await saveDraft(api, payload, s);
  assert.equal(api.calls[0][0], 'create');
  assert.match(api.calls[0][1].journeyId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(api.calls[0][1].contact, { firstName: 'Nia', lastName: 'Bright' });
  assert.equal(draftRef(s).revision, 1);
  await saveDraft(api, payload, s);
  assert.deepEqual(api.calls[1].slice(0, 3), ['update', 'insurance', '111']);
  assert.equal(api.calls[1][3].revision, 1);
  assert.equal(api.calls[1][3].journeyId, api.calls[0][1].journeyId);
  assert.equal(draftRef(s).revision, 2);
});
test('a conflict is thrown for the page to explain, and the saved reference is kept', async () => {
  const s = fakeStorage();
  writeStored('draft', { id: '5', service: 'insurance', journeyId: 'j', revision: 1 }, s);
  const err = Object.assign(new Error('changed'), { status: 409, code: 'REVISION_CONFLICT' });
  await assert.rejects(
    saveDraft(
      fakeApi({
        updateDraft: async () => {
          throw err;
        },
      }),
      { service: 'insurance', answers: {} },
      s,
    ),
    e => e.code === 'REVISION_CONFLICT',
  );
  assert.equal(draftRef(s).id, '5');
});
test('changing between membership and combined replaces the draft; a draft that is gone is started again', async () => {
  const s = fakeStorage(),
    api = fakeApi();
  writeStored('draft', { id: '5', service: 'membership', journeyId: 'j', revision: 1 }, s);
  await saveDraft(api, { service: 'combined', answers: {} }, s);
  assert.deepEqual(
    api.calls.map(c => c[0]),
    ['create', 'discard'],
  );
  assert.deepEqual(api.calls[1], ['discard', 'membership', '5']);
  const gone = fakeApi({
    updateDraft: async () => {
      throw Object.assign(new Error('x'), { status: 404, code: 'NOT_FOUND' });
    },
  });
  await saveDraft(gone, { service: 'combined', answers: {} }, s);
  assert.equal(gone.calls[0][0], 'create');
  assert.notEqual(gone.calls[0][1].journeyId, 'j');
});
test('the pending save after sign-in is taken once', () => {
  const s = fakeStorage();
  assert.equal(takeSavePending(s), false);
  setSavePending(true, s);
  assert.equal(takeSavePending(s), true);
  assert.equal(takeSavePending(s), false);
});
test('after a successful payment the matching draft is discarded and the tab is cleared; a different kind is left', async () => {
  const s = fakeStorage(),
    api = fakeApi();
  writeStored('draft', { id: '5', service: 'combined', journeyId: 'j', revision: 1 }, s);
  writeStored('membership', { a: 1 }, s);
  assert.equal(await finishPaidDraft(api, 'membership', s), true);
  assert.deepEqual(api.calls, [['discard', 'combined', '5']]);
  assert.equal(s.data.size, 0);
  const other = fakeApi(),
    t = fakeStorage();
  writeStored('draft', { id: '6', service: 'insurance', journeyId: 'j', revision: 1 }, t);
  assert.equal(await finishPaidDraft(other, 'membership', t), false);
  assert.equal(other.calls.length, 0);
  assert.equal(
    await finishPaidDraft(
      fakeApi({
        discardDraft: async () => {
          throw new Error('x');
        },
      }),
      'insurance',
      (() => {
        const u = fakeStorage();
        writeStored('draft', { id: '6', service: 'insurance' }, u);
        return u;
      })(),
    ),
    false,
  );
});

// Emailed sign-up link: answers wait in localStorage and are restored once in the new tab.
import { clearWaiting, readWaiting, restoreWaiting, safeEntries, snapshotStored, writeWaiting } from './savedDraft.js';
const T0 = 1_700_000_000_000,
  HOUR = 36e5;
const entries = () => ({
  membership: { ...F },
  membership_details: D,
  membership_insurance: { iv: IV, country: 'England' },
});
test('the snapshot copies the buy answers but not the pending flag, and strips agreement and confirmations', () => {
  const s = fakeStorage();
  writeStored('membership', F, s);
  writeStored('membership_insurance', { iv: IV, country: 'England' }, s);
  writeStored('save_pending', { pending: true }, s);
  s.setItem('other', 'x');
  const snap = snapshotStored(s);
  assert.deepEqual(Object.keys(snap).sort(), ['membership', 'membership_insurance']);
  const safe = safeEntries(snap);
  assert.equal(safe.membership.accepted, false);
  for (const c of CONFIRMATIONS) assert.equal(safe.membership_insurance.iv[c], undefined);
  const l = fakeStorage();
  writeWaiting('/membership/buy', snap, l, T0);
  const text = l.getItem('bg_save_waiting');
  assert.ok(!text.includes('insInformationAccurate'));
  assert.ok(!text.includes('"accepted":true'));
});
test('waiting answers come back only for the matching page, once, and within 24 hours', () => {
  const l = fakeStorage();
  assert.equal(readWaiting('/membership/buy', l, T0), null);
  writeWaiting('/membership/buy', entries(), l, T0);
  assert.equal(readWaiting('/insurance/buy', l, T0 + HOUR), null, 'another page does not restore it');
  assert.ok(l.getItem('bg_save_waiting'), 'and does not remove it');
  assert.equal(readWaiting('/membership/buy', l, T0 + 23 * HOUR).service, 'membership');
  assert.equal(readWaiting('/membership/buy', l, T0 + 25 * HOUR), null);
  assert.equal(l.getItem('bg_save_waiting'), null, 'expired answers are removed');
});
test('restoring writes the tab state, flags one save, and cannot restore twice', () => {
  const l = fakeStorage(),
    s = fakeStorage();
  writeWaiting('/membership/buy', entries(), l, T0);
  assert.equal(restoreWaiting('/insurance/buy', s, l, T0), false);
  assert.equal(s.data.size, 0);
  assert.equal(restoreWaiting('/membership/buy', s, l, T0), true);
  assert.equal(readStored('membership', {}, s).level, 'full_salon');
  assert.equal(readStored('membership', {}, s).accepted, false);
  assert.equal(takeSavePending(s), true);
  assert.equal(restoreWaiting('/membership/buy', fakeStorage(), l, T0), false, 'already restored');
});
test('damaged waiting data is removed and clearing removes it', () => {
  const l = fakeStorage();
  l.setItem('bg_save_waiting', '{nope');
  assert.equal(readWaiting('/membership/buy', l, T0), null);
  assert.equal(l.getItem('bg_save_waiting'), null);
  writeWaiting('/insurance/buy', { insurance: { values: IV, country: 'Wales', start: '' } }, l, T0);
  clearWaiting(l);
  assert.equal(l.getItem('bg_save_waiting'), null);
  const blocked = {
    getItem() {
      throw new Error('b');
    },
    setItem() {
      throw new Error('b');
    },
    removeItem() {
      throw new Error('b');
    },
  };
  assert.doesNotThrow(() => {
    writeWaiting('/membership/buy', {}, blocked);
    readWaiting('/membership/buy', blocked);
    clearWaiting(blocked);
  });
});

test('a school code is saved with the other Join answers, and left out when there is none', () => {
  assert.equal(
    joinDraft({ f: { ...F, code: 'ABC123' }, d: D, iv: IV, country: 'England' }).answers.membership.f.code,
    'ABC123',
  );
  assert.ok(!('code' in joinDraft({ f: { ...F, code: '' }, d: D, iv: IV, country: 'England' }).answers.membership.f));
});

// ---- The combined journey's drafts (no level: the answers decide it) ----
const C = {
  country: 'England',
  insuranceRequired: 'yes',
  working: ['insMobile'],
  branch: 'beauty',
  branches: ['hair'],
  billing: 'annual',
  addons: { badge: 1 },
  accepted: true,
  start: '2099-01-01',
  step: 'review',
};
const CIV = { insWorking: ['insMobile'], insTurnover: 1000, ...ticked };
test('a combined draft saves the answers, never a level, the agreement box or confirmations', () => {
  const x = combinedDraft({ f: C, d: D, iv: CIV });
  assert.equal(x.service, 'combined');
  const c = x.answers.membership.c;
  assert.deepEqual(
    { country: c.country, insuranceRequired: c.insuranceRequired, working: c.working },
    { country: 'England', insuranceRequired: 'yes', working: ['insMobile'] },
  );
  const text = JSON.stringify(x);
  assert.ok(!/"level"|accepted|"f":/.test(text), text);
  for (const k of CONFIRMATIONS) assert.equal(x.answers.insurance.iv[k], undefined);
  assert.equal(x.answers.insurance.country, 'England');
  assert.ok(!('code' in c));
  assert.equal(combinedDraft({ f: { ...C, code: 'ACC-1' }, d: D, iv: CIV }).answers.membership.c.code, 'ACC-1');
});
test('without insurance (UK no, or outside uk/ci/iom) the draft is membership only', () => {
  for (const f of [
    { ...C, insuranceRequired: 'no' },
    { ...C, country: 'France', insuranceRequired: 'yes' },
  ]) {
    const x = combinedDraft({ f, d: D, iv: CIV });
    assert.equal(x.service, 'membership');
    assert.equal(x.answers.insurance, undefined);
  }
});
test('resuming a combined draft restores the answers into the combined journey, with agreement cleared', () => {
  const s = fakeStorage(),
    draft = { id: '9', journeyId: 'j', revision: 2, ...combinedDraft({ f: C, d: D, iv: CIV }) };
  assert.equal(restoreDraftToTab(draft, s, { combined: true }), '/membership/buy');
  const f = readStored('combined', {}, s);
  assert.equal(f.accepted, false);
  assert.equal(f.step, 'about_you');
  assert.deepEqual(f.working, ['insMobile']);
  assert.equal(f.insuranceRequired, 'yes');
  assert.equal(f.start, '2099-01-01');
  assert.deepEqual(readStored('membership_details', {}, s), D);
  const k = readStored('combined_insurance', {}, s);
  assert.equal(k.iv.insWorking, undefined, 'how you work is restored once, from working');
  assert.equal(k.iv.insTurnover, 1000);
  assert.ok(!s.data.has('bg_buy_membership'));
  assert.deepEqual(draftRef(s), { id: '9', service: 'combined', journeyId: 'j', revision: 2 });
});
test('a past start date is dropped when a combined draft is resumed', () => {
  const s = fakeStorage();
  restoreDraftToTab(
    { id: '1', journeyId: 'j', revision: 1, ...combinedDraft({ f: { ...C, start: '2000-01-01' }, d: D, iv: CIV }) },
    s,
    {
      combined: true,
    },
  );
  assert.equal(readStored('combined', {}, s).start, '');
});
test('an older draft (with a level) opened in the combined journey becomes answers', () => {
  const s = fakeStorage();
  const old = (level, iv, insured = true) => ({
    id: '5',
    journeyId: 'j',
    revision: 1,
    service: insured ? 'combined' : 'membership',
    answers: {
      membership: { f: { ...F, level, insurance: insured }, d: D },
      ...(insured ? { insurance: { iv, country: 'Wales' } } : {}),
    },
  });
  assert.equal(
    restoreDraftToTab(old('full_salon', { insWorking: ['insSalon'] }), s, { combined: true }),
    '/membership/buy',
  );
  let f = readStored('combined', {}, s);
  assert.deepEqual([f.country, f.insuranceRequired, f.working, f.branch], ['Wales', 'yes', ['insSalon'], 'beauty']);
  // A mix of ways of working is kept.
  restoreDraftToTab(old('full_non_salon', { insWorking: ['insMobile', 'insSalon'] }), s, { combined: true });
  f = readStored('combined', {}, s);
  assert.deepEqual([f.insuranceRequired, f.working], ['yes', ['insMobile', 'insSalon']]);
  // Associate: no insurance, and no country was saved, so it is filled from the Guild's record.
  restoreDraftToTab(old('associate', {}, false), s, { combined: true });
  f = readStored('combined', {}, s);
  assert.deepEqual([f.country, f.insuranceRequired, f.working], ['', 'no', []]);
  assert.equal(combinedFromLegacy({ ...F, level: 'associate' }, null).insuranceRequired, 'no');
});
test('with the combined journey off, its drafts are left alone and an older draft opens the old page', () => {
  const s = fakeStorage();
  assert.equal(
    restoreDraftToTab({ id: '1', journeyId: 'j', revision: 1, ...combinedDraft({ f: C, d: D, iv: CIV }) }, s),
    null,
  );
  assert.equal(
    restoreDraftToTab(
      { id: '2', service: 'membership', journeyId: 'j', revision: 1, answers: { membership: { f: F, d: D } } },
      s,
    ),
    '/membership/buy',
  );
  assert.equal(readStored('membership', {}, s).level, 'full_salon');
});
test('waiting answers for the combined journey never carry the agreement box or confirmations', () => {
  const safe = safeEntries({ combined: { ...C }, combined_insurance: { iv: CIV } });
  assert.equal(safe.combined.accepted, false);
  for (const k of CONFIRMATIONS) assert.equal(safe.combined_insurance.iv[k], undefined);
  assert.equal(safe.combined_insurance.iv.insTurnover, 1000);
});

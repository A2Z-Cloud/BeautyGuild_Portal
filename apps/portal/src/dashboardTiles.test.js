import test from 'node:test';
import assert from 'node:assert/strict';
import { stageTiles, dueWithin30Days, renewalTone } from './dashboardTiles.js';

test('unknown stages fall back; supported stages preserve fixed tile and keyboard order', () => {
  assert.equal(stageTiles(null), null);
  for (const stage of ['1', '2', '4', '5', '7', '8'])
    assert.deepEqual(
      stageTiles(stage).map(x => x.kind),
      ['membership', 'accreditation', 'insurance'],
    );
  assert.match(stageTiles('1', '1b')[1].caption, /upcoming published course date/);
});
test('only an end date within the next 30 days gets the amber renewal override', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  assert.equal(dueWithin30Days('2027-01-02', now), true);
  assert.equal(dueWithin30Days('2027-01-03', now), false);
  assert.equal(dueWithin30Days('2026-12-02', now), false);
  const tiles = stageTiles(
    '2',
    null,
    [{ kind: 'membership', endDate: '2027-01-02', status: 'Active', current: true }],
    now,
  );
  assert.equal(tiles[0].tone, 'amber');
  assert.equal(tiles[1].tone, 'green');
});

const NOW = new Date('2026-12-03T12:00:00Z');
const UK = 'United Kingdom';
const membership = (endDate, extra = {}) => ({
  kind: 'membership',
  endDate,
  status: 'Active',
  current: true,
  ...extra,
});

test('an end date equal to today is still due (amber), not expired', () => {
  assert.equal(dueWithin30Days('2026-12-03', NOW), true);
  assert.equal(renewalTone('membership', [membership('2026-12-03')], NOW), 'amber');
  const tile = stageTiles('2', null, [membership('2026-12-03')], NOW, UK)[0];
  assert.equal(tile.tone, 'amber');
  assert.equal(tile.action, 'Renew membership');
});

test('invalid stage values fall back to the existing cards', () => {
  for (const value of [undefined, '', '3', '6', '9', 'abc', '1a', 2.5, {}]) assert.equal(stageTiles(value), null);
  assert.notEqual(stageTiles(2), null);
});

test('the amber warning ignores records that are not current', () => {
  const records = [membership('2026-12-20', { status: 'Awaiting Payment', current: false })];
  assert.equal(renewalTone('membership', records, NOW), null);
  assert.equal(stageTiles('2', null, records, NOW, UK)[0].tone, 'green');
});

test('the amber warning is not shown once a later renewed record of the same kind exists', () => {
  const records = [membership('2026-12-20'), membership('2027-12-20')];
  assert.equal(renewalTone('membership', records, NOW), null);
  // A later record of another kind does not count.
  const other = [membership('2026-12-20'), { kind: 'accreditation', endDate: '2027-12-20', current: true }];
  assert.equal(renewalTone('membership', other, NOW), 'amber');
});

test('the red expired message shows only when nothing of that kind is current', () => {
  const lapsed = [membership('2026-11-01')];
  assert.equal(renewalTone('membership', lapsed, NOW), 'red');
  const tile = stageTiles('5', null, lapsed, NOW, UK)[0];
  assert.equal(tile.tone, 'red');
  assert.match(tile.caption, /has expired/);
  assert.equal(
    renewalTone('accreditation', [{ kind: 'accreditation', status: 'Expired', endDate: null, current: false }], NOW),
    'red',
  );
  assert.equal(renewalTone('membership', [...lapsed, membership('2027-06-01')], NOW), null);
  assert.equal(renewalTone('membership', [], NOW), null);
});

test('territory: no insurance tile for Gibraltar, International and Other; Unknown confirms the country', () => {
  for (const country of ['Gibraltar', 'France', 'Other'])
    assert.deepEqual(
      stageTiles('2', null, [], NOW, country).map(t => t.kind),
      ['membership', 'accreditation'],
    );
  for (const country of [UK, 'Jersey', 'Isle of Man']) {
    const insurance = stageTiles('2', null, [], NOW, country)[2];
    assert.equal(insurance.kind, 'insurance');
    assert.equal(insurance.caption, 'Review your insurance options.');
  }
  for (const country of [null, '', '  ']) {
    const insurance = stageTiles('2', null, [], NOW, country)[2];
    assert.equal(insurance.caption, 'Confirm your country');
    assert.equal(insurance.to, '/account');
  }
});

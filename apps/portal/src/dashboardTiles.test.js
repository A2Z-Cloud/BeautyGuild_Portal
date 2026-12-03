import test from 'node:test';
import assert from 'node:assert/strict';
import { stageTiles, dueWithin30Days } from './dashboardTiles.js';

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
  const tiles = stageTiles('2', null, [{ kind: 'membership', endDate: '2027-01-02' }], now);
  assert.equal(tiles[0].tone, 'amber');
  assert.equal(tiles[1].tone, 'green');
});

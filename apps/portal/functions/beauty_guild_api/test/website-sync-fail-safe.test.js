'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');

const withQuietLog = fn => {
  const original = console.error;
  const lines = [];
  console.error = (...a) => lines.push(a);
  try {
    return fn(lines);
  } finally {
    console.error = original;
  }
};

test('website sync on with no secret: the config loads, sync is off, and the reason is logged', () => {
  withQuietLog(lines => {
    const config = loadConfig({ PORTAL_WEBSITE_SYNC_ENABLED: 'true' });
    assert.equal(config.websiteSyncEnabled, false);
    assert.deepEqual([...config.websiteSyncRouteSecrets], []);
    assert.equal(lines.length, 1);
    assert.match(JSON.stringify(lines[0]), /WEBSITE_SYNC_SECRET is not set/);
  });
});

test('website sync on with a short secret: sync is off and the secret is never logged', () => {
  withQuietLog(lines => {
    const config = loadConfig({ PORTAL_WEBSITE_SYNC_ENABLED: 'true', WEBSITE_SYNC_SECRET: 'too-short' });
    assert.equal(config.websiteSyncEnabled, false);
    assert.deepEqual([...config.websiteSyncRouteSecrets], []);
    assert.doesNotMatch(JSON.stringify(lines), /too-short/);
  });
});

test('website sync on with a good secret stays on, and off stays off without logging', () => {
  withQuietLog(lines => {
    const secret = 'a'.repeat(40);
    const on = loadConfig({ PORTAL_WEBSITE_SYNC_ENABLED: 'true', WEBSITE_SYNC_SECRET: secret });
    assert.equal(on.websiteSyncEnabled, true);
    assert.deepEqual([...on.websiteSyncRouteSecrets], [secret]);
    const off = loadConfig({});
    assert.equal(off.websiteSyncEnabled, false);
    assert.equal(lines.length, 0);
  });
});

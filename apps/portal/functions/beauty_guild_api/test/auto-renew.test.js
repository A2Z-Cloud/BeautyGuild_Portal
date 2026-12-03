'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');

const ME = '1011174000000000001';
const DEAL = '1011174000000000003';
const POLICY = '1011174000000000009';
const NOW = Date.parse('2026-12-03T09:00:00.000Z');
const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const ON = { PORTAL_RECORDS_ENABLED: 'true', PORTAL_AUTO_RENEW_ENABLED: 'true' };
const today = '2026-12-03';

async function withApp(env, fn, { deal = null, policy = null } = {}) {
  const writes = [],
    creates = [];
  const app = createApp({
    config: loadConfig(env),
    now: () => NOW,
    getCurrentUser: async () => ({ id: 'u1', email: 'ada@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'x' }),
    fetchImpl: async (url, init = {}) => {
      url = String(url);
      if (init.method === 'PUT') {
        const data = JSON.parse(init.body).data[0];
        writes.push({ url, data });
        return json({ data: [{ status: 'success', details: { id: ME } }] });
      }
      if (init.method === 'POST') {
        const data = JSON.parse(init.body).data[0];
        creates.push({ url, data });
        return json({ data: [{ status: 'success', details: { id: 'log-1' } }] });
      }
      if (url.includes('Contacts/search')) return json({ data: [{ id: ME, Email: 'ada@example.test' }] });
      if (url.includes('Deals/search'))
        return json({
          data: deal
            ? [{ id: DEAL, Contact_Name: { id: ME }, Stage: 'Active', Membership_Type: 'Full', Start_Date: today }]
            : [],
        });
      if (url.includes('Deals/' + DEAL)) return json({ data: [{ id: DEAL, ...deal }] });
      if (url.includes('Insurance_Policy/search'))
        return json({ data: policy ? [{ id: POLICY, Application_Status: 'In Force' }] : [] });
      if (url.includes('Insurance_Policy/' + POLICY)) return json({ data: [{ id: POLICY, ...policy }] });
      return json({ data: [] });
    },
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const send = async (method, body) => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/auto-renew/', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  try {
    await fn(send, writes, creates);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('auto-renew preferences are off unless both switches are on', async () => {
  await withApp({ PORTAL_RECORDS_ENABLED: 'true' }, async send => {
    assert.equal((await send('GET')).status, 503);
  });
  await withApp({ PORTAL_AUTO_RENEW_ENABLED: 'true' }, async send => {
    assert.equal((await send('GET')).status, 503);
  });
});

test('GET reads the current preference for whichever of membership and insurance is active', async () => {
  await withApp(
    ON,
    async send => {
      const r = await send('GET');
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.membership, { autoRenew: true, changedOn: '' });
      assert.deepEqual(r.body.insurance, { autoRenew: false, changedOn: '2026-01-01T00:00:00+00:00' });
    },
    { deal: {}, policy: { Auto_Renew: 'No', Auto_Renew_Changed_On: '2026-01-01T00:00:00+00:00' } },
  );
});

test('GET returns null for a service with nothing active', async () => {
  await withApp(ON, async send => {
    const r = await send('GET');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.membership, null);
    assert.equal(r.body.insurance, null);
  });
});

test('PUT turns a membership off and logs the change, without touching renewal dates or payment history', async () => {
  await withApp(
    ON,
    async (send, writes, creates) => {
      const r = await send('PUT', { service: 'membership', autoRenew: false });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body, { autoRenew: false });
      const w = writes.find(w => w.url.includes('Deals/' + DEAL));
      assert.equal(w.data.Auto_Renew, false);
      assert.equal(w.data.Auto_Renew_Changed_Source, 'Portal');
      assert.equal(w.data.Auto_Renew_Changed_On, '2026-12-03T09:00:00+00:00');
      const log = creates.find(c => c.url.includes('Renewal_Preference_Log'));
      assert.equal(log.data.Service, 'membership');
      assert.equal(log.data.From_Value, true);
      assert.equal(log.data.To_Value, false);
    },
    { deal: {} },
  );
});

test('PUT turning insurance back on is a 404 when there is no in-force policy', async () => {
  await withApp(ON, async send => {
    const r = await send('PUT', { service: 'insurance', autoRenew: true });
    assert.equal(r.status, 404, JSON.stringify(r.body));
  });
});

test('a bad or missing choice is rejected before any CRM write', async () => {
  await withApp(
    ON,
    async (send, writes) => {
      assert.equal((await send('PUT', { service: 'other', autoRenew: true })).status, 422);
      assert.equal((await send('PUT', { service: 'membership' })).status, 422);
      assert.equal(writes.length, 0);
    },
    { deal: {} },
  );
});

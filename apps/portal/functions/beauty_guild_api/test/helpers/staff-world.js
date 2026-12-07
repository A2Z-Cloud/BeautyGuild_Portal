'use strict';
// Shared by the staff portal-parity tests (staff-*.test.js): the fake world with the CRM user behind a signed request added, and the customer's
// own signed-in request for the equivalence cases. `crm` is the in-memory CRM ({ Module: rows }).
const { world, IDS } = require('./world');
const { STAFF, withStaff } = require('./staff-harness');
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');

const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const STAFF_USER = {
  id: STAFF,
  full_name: 'Sam Staff',
  email: 'sam@beautyguild.com',
  status: 'active',
  profile: { name: 'Standard' },
  role: { name: 'Processing' },
};

function staffWorld(options = {}, { staffUser = STAFF_USER, wrap } = {}) {
  const w = world(options);
  const base = w.fetchImpl;
  w.fetchImpl = async (url, init = {}) => {
    if (String(url).includes('/crm/v3/users/')) return json({ users: [staffUser] });
    if (wrap) {
      const answer = await wrap(String(url), init, w);
      if (answer !== undefined) return answer;
    }
    return base(url, init);
  };
  return w;
}

// One signed-in CUSTOMER request against the same fake world (for staff-versus-customer equivalence checks).
async function asCustomer(w, { method = 'GET', path, body, env = {}, now }) {
  const app = createApp({
    config: loadConfig({
      PORTAL_BILLING_ENABLED: 'true',
      STRIPE_SECRET_KEY: 'sk_test_example_only',
      PORTAL_PUBLIC_ORIGIN: 'https://portal.example.test',
      PORTAL_RISK_SANCTIONS: 'false',
      PORTAL_RECORDS_ENABLED: 'true',
      ...env,
    }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    fetchImpl: w.fetchImpl,
    ...(now ? { now } : {}),
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

module.exports = { staffWorld, asCustomer, withStaff, STAFF, STAFF_USER, IDS, json };

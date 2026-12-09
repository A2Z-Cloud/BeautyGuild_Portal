'use strict';
// A small fake world for tests that need the whole checkout: a fake CRM and a fake Stripe that finds prices by
// lookup key. Used by metadata-contract.test.js. (checkout.test.js keeps its own, richer copy.)
const { createApp } = require('../../src/app');
const { loadConfig } = require('../../src/config');

const ENV = {
  PORTAL_BILLING_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_example_only',
  PORTAL_PUBLIC_ORIGIN: 'https://portal.example.test',
  PORTAL_RISK_SANCTIONS: 'false',
  PORTAL_MEMBERSHIP_CHANGES_ENABLED: 'true',
};
// code -> price, as in Stripe test mode: [amount in pence, billing interval or null]
const PRICE_TABLE = {
  'ACC-STD': [35400, null],
  'ACC-ASSOC': [40900, null],
  'ACC-INTL': [35000, null],
  'ACC-INTL-MEM': [40500, null],
  'ACC-VENUE': [6000, null],
  'MEM-ASSOC-Y': [5500, 'year'],
  'MEM-FULLNS-Y': [5500, 'year'],
  'MEM-FULLS-Y': [5500, 'year'],
  'MEM-INTL-Y': [5500, 'year'],
  'MEM-JOIN': [1000, null],
  'MEM-BRANCH': [1500, null],
  'MEM-BUNDLE': [1000, null],
  'MEM-CERT': [400, null],
  'MEM-BADGE': [400, null],
  'MEM-STICKER': [400, null],
  'MEM-ADMIN': [150, 'month'],
};
const IDS = {
  me: '1011174000000000001',
  acc: '1011174000000000002',
  deal: '1011174000000000003',
  centre: '1011174000000000004',
};

// crm: { Module: rows } keeps an in-memory CRM module. Its /search returns the rows (the routes filter by owner themselves),
// a POST appends the record with a new id (lookup ids become { id }), and a PUT /Module/{id} updates the row. Every POST is
// also recorded in state.crmPosts. Used by the Professional Register and business listing tests.
// liveStripe: true sends every Stripe request to the real Stripe API (test mode, with the key in env.STRIPE_SECRET_KEY) and records
// the sessions it made in state.liveSessions; the CRM stays fake.
function world({
  deals = [],
  acc = {},
  unlinked = false,
  liveStripe = false,
  schools = [],
  previousDeal = {},
  associateSession = null,
  associateInvoices = null,
  crm = {},
} = {}) {
  const state = { stripePosts: [], crmPosts: [], crmPuts: [], liveSessions: [], couponPosts: [], crm, crmReads: [] };
  const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
  state.fetchImpl = async (url, init = {}) => {
    url = String(url);
    // The Associate being upgraded is paid by a fake customer, so its lookups cannot be answered by real Stripe. Even with liveStripe they come
    // from the fake (reads only); the credit coupon and the Checkout Session are still made by the real Stripe.
    if (liveStripe && (init.method || 'GET') === 'GET' && url.startsWith('https://api.stripe.com/')) {
      if (associateSession && url.startsWith('https://api.stripe.com/v1/subscriptions/search'))
        return json({ data: [{ id: 'sub_prev' }] });
      if (associateSession && url.startsWith('https://api.stripe.com/v1/checkout/sessions?'))
        return json({ data: [associateSession] });
      if (associateInvoices && url.startsWith('https://api.stripe.com/v1/invoices?'))
        return json({ data: associateInvoices });
      if (associateInvoices && url.includes('/v1/prices/price_assoc_mem'))
        return json({ id: 'price_assoc_mem', lookup_key: 'MEM-ASSOC-Y', recurring: { interval: 'month' } });
    }
    if (liveStripe && url.startsWith('https://api.stripe.com/')) {
      if (init.method === 'POST' && url.endsWith('/checkout/sessions'))
        state.stripePosts.push({ params: new URLSearchParams(init.body) });
      const r = await fetch(url, init);
      const text = await r.text();
      if (init.method === 'POST' && url.endsWith('/checkout/sessions') && r.ok)
        state.liveSessions.push(JSON.parse(text).id);
      return { status: r.status, ok: r.ok, json: async () => JSON.parse(text) };
    }
    if (url.startsWith('https://api.stripe.com/v1/prices?')) {
      const code = new URL(url).searchParams.get('lookup_keys[]');
      const row = PRICE_TABLE[code];
      return json({
        data: row
          ? [
              {
                id: 'price_' + code.replace(/[^A-Za-z0-9]/g, '') + '00000',
                active: true,
                currency: 'gbp',
                unit_amount: row[0],
                recurring: row[1] ? { interval: row[1], interval_count: 1 } : null,
              },
            ]
          : [],
      });
    }
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      state.stripePosts.push({ params: new URLSearchParams(init.body) });
      return json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    }
    // An upgrade reads the Associate's paid checkout session (found through the Contact's subscriptions) and makes a credit coupon.
    if (associateSession && url.startsWith('https://api.stripe.com/v1/subscriptions/search'))
      return json({ data: [{ id: 'sub_prev' }] });
    if (associateSession && url.startsWith('https://api.stripe.com/v1/checkout/sessions?'))
      return json({ data: [associateSession] });
    // A monthly Associate: its paid instalments, whose lines name a recurring membership price.
    if (associateInvoices && url.startsWith('https://api.stripe.com/v1/invoices?'))
      return json({ data: associateInvoices });
    if (associateInvoices && url.includes('/v1/prices/price_assoc_mem'))
      return json({ id: 'price_assoc_mem', lookup_key: 'MEM-ASSOC-Y', recurring: { interval: 'month' } });
    if (url === 'https://api.stripe.com/v1/coupons') {
      state.couponPosts.push({ params: new URLSearchParams(init.body) });
      return json({ id: 'coupon_test_' + state.couponPosts.length });
    }
    if (url.includes('/checkout/sessions/')) return json({}, 404);
    const crmPath = url.includes('/crm/v3/') ? url.split('/crm/v3/')[1] : '';
    const crmModule = crmPath.split(/[/?]/)[0];
    if (crm[crmModule]) {
      const rows = crm[crmModule];
      if (init.method === 'POST') {
        const record = JSON.parse(init.body).data[0];
        state.crmPosts.push({ module: crmModule, record });
        const id = '9' + String(state.crmPosts.length).padStart(18, '0');
        const lookups = Object.fromEntries(
          ['Contact', 'Owner', 'Listing_Owner', 'Membership']
            .filter(key => typeof record[key] === 'string')
            .map(key => [key, { id: record[key] }]),
        );
        rows.push({ ...record, ...lookups, id });
        return json({ data: [{ status: 'success', details: { id } }] });
      }
      if (init.method === 'PUT') {
        const id = crmPath.split('/')[1];
        const record = JSON.parse(init.body).data[0];
        state.crmPuts.push({ module: crmModule, id, record });
        Object.assign(rows.find(row => String(row.id) === id) || {}, record);
        return json({ data: [{ status: 'success', details: { id } }] });
      }
      // A read by record id (not the search) finds the row at once. state.searchLag = ['Module'] makes that module's /search return
      // nothing, like the CRM's search index right after a create.
      const byId = crmPath.match(/^[A-Za-z_]+\/(\d{10,25})(?:\?|$)/);
      if (byId) {
        const row = rows.find(r => String(r.id) === byId[1]);
        return row ? json({ data: [row] }) : json(null, 204);
      }
      if (state.searchLag && state.searchLag.includes(crmModule) && crmPath.includes('/search')) return json(null, 204);
      state.crmReads.push(decodeURIComponent(crmPath));
      return rows.length ? json({ data: rows }) : json(null, 204);
    }
    if (init.method === 'POST' && url.includes('/crm/v3/')) {
      const module = url.split('/crm/v3/')[1];
      state.crmPosts.push({ module, record: JSON.parse(init.body).data[0] });
      return json({
        data: [{ status: 'success', details: { id: '9' + String(state.crmPosts.length).padStart(18, '0') } }],
      });
    }
    if (init.method === 'PUT') return json({ data: [{ status: 'success' }] });
    if (url.includes('Contacts/search'))
      return json({
        data: unlinked ? [] : [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }],
      });
    if (url.includes('Insurance_Policy/')) return json({ data: [] });
    if (url.includes('Training_Centre_Accred/search')) return json({ data: schools });
    if (url.includes('Training_Centre_Accred/' + IDS.acc))
      return json({
        data: [
          {
            id: IDS.acc,
            Applicant_Contact: { id: IDS.me },
            Accreditation_Level: 'Standard',
            Application_Stage: 'Awaiting Payment',
            Payment_Status: 'Unpaid',
            ...acc,
          },
        ],
      });
    if (url.includes('Accreditation_Centre_Link/search'))
      return json({ data: [{ Training_Centre: { id: IDS.centre }, Centre_Relationship_Type: 'Additional Centre' }] });
    if (url.includes('Training_Centres/' + IDS.centre))
      return json({ data: [{ id: IDS.centre, Centre_Status: 'Draft' }] });
    if (url.includes('Deals/search')) return json({ data: deals });
    if (url.includes('Deals/' + IDS.deal))
      return json({
        data: [{ id: IDS.deal, Contact_Name: { id: IDS.me }, Member_Profile: { id: 'prof1' }, ...previousDeal }],
      });
    return json({ data: [] });
  };
  return state;
}

// One signed-in request against the real app, wired to the fake world: request(state, { method, path, body, env }).
async function request(state, { method = 'GET', path, body, env = {} }) {
  const app = createApp({
    config: loadConfig({ ...ENV, ...env }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    fetchImpl: state.fetchImpl,
    now: state.now,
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

// Runs fn({ post }) against the real app, wired to the fake world. post(body) is a signed-in POST /portal/checkout.
async function withApp(state, fn, env = {}) {
  const app = createApp({
    config: loadConfig({ ...ENV, ...env }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer test' }),
    getAnalyticsHeaders: async () => ({ Authorization: 'a' }),
    getCreatorHeaders: async () => ({ Authorization: 'c' }),
    fetchImpl: state.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const post = async body => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    };
    const quote = async body => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    };
    await fn({ post, quote });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

module.exports = { world, withApp, request, IDS, PRICE_TABLE };

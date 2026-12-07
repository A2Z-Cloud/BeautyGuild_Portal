'use strict';
// P4: a staff payment link returns the customer to a neutral "Payment received" page (PORTAL_STAFF_PAYMENT_RETURN_ENABLED) and the widget can poll
// GET /staff/payment-status. Customers' checkout is identical either way.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, withApp, IDS } = require('./helpers/world');
const { STAFF, withStaff } = require('./helpers/staff-harness');

const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const LINKS = { PORTAL_STAFF_PAYMENT_LINKS_ENABLED: 'true' };
const ON = { ...LINKS, PORTAL_STAFF_PAYMENT_RETURN_ENABLED: 'true' };
const PAY = {
  service: 'membership',
  level: 'associate',
  branch: 'hair',
  billing: 'annual',
  contactId: IDS.me,
  accepted: 'yes',
};
const ORIGIN = 'https://portal.example.test';
const SESSIONS = {
  cs_test_paid0001: {
    id: 'cs_test_paid0001',
    status: 'complete',
    payment_status: 'paid',
    amount_total: 17420,
    currency: 'gbp',
    client_reference_id: IDS.me,
    metadata: { type: 'insurance' },
    customer_email: 'alice@example.test',
    url: null,
  },
  cs_test_open0001: {
    id: 'cs_test_open0001',
    status: 'open',
    payment_status: 'unpaid',
    amount_total: 5500,
    currency: 'gbp',
    client_reference_id: IDS.me,
    metadata: { type: 'membership' },
    url: 'https://checkout.stripe.com/c/pay/cs_test_open0001',
  },
  cs_test_gone0001: {
    id: 'cs_test_gone0001',
    status: 'expired',
    payment_status: 'unpaid',
    amount_total: 5500,
    currency: 'gbp',
    client_reference_id: IDS.me,
    metadata: { type: 'membership' },
  },
};
function customer() {
  const w = world({ deals: [] });
  const base = w.fetchImpl;
  w.fetchImpl = async (url, init = {}) => {
    url = String(url);
    if (url.includes('/crm/v3/users/'))
      return json({
        users: [
          {
            id: STAFF,
            full_name: 'Sam Staff',
            email: 'sam@beautyguild.com',
            status: 'active',
            profile: { name: 'Standard' },
            role: { name: 'Processing' },
          },
        ],
      });
    if (url.match(/Contacts\/\d+\?fields=/))
      return json({ data: [{ id: IDS.me, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] });
    const m = url.match(/\/v1\/checkout\/sessions\/(cs_test_\w+)$/);
    if (m && (!init.method || init.method === 'GET')) return SESSIONS[m[1]] ? json(SESSIONS[m[1]]) : json({}, 404);
    return base(url, init);
  };
  return w;
}
const call = async (w, route, body, env) => {
  let out;
  await withStaff(w, async ({ call: c }) => (out = await c(route, body)), env);
  return out;
};

test('a staff link sends the customer to the neutral Payment received page, with nothing about them in the address', async () => {
  const w = customer();
  const r = await call(w, '/staff/payment-link', PAY, ON);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const p = w.stripePosts[0].params;
  assert.equal(p.get('success_url'), ORIGIN + '/app/#/payment-received?result=success&service=membership');
  assert.equal(p.get('cancel_url'), ORIGIN + '/app/#/payment-received?result=cancelled&service=membership');
  for (const text of ['alice', 'Alice', IDS.me, 'staff'])
    assert.equal(p.get('success_url').includes(text), false, text);
});

test('off by default: a staff link still returns to the member portal payment-return page', async () => {
  const w = customer();
  assert.equal((await call(w, '/staff/payment-link', PAY, LINKS)).status, 201);
  const p = w.stripePosts[0].params;
  assert.equal(p.get('success_url'), ORIGIN + '/app/#/payment-return?result=success&service=membership');
  assert.equal(p.get('cancel_url'), ORIGIN + '/app/#/payment-return?result=cancelled&service=membership');
});

test('the return path is a setting and must be a path', async () => {
  const w = customer();
  assert.equal(
    (await call(w, '/staff/payment-link', PAY, { ...ON, PORTAL_STAFF_PAYMENT_RETURN_PATH: '/thanks/' })).status,
    201,
  );
  assert.equal(w.stripePosts[0].params.get('success_url'), ORIGIN + '/thanks/?result=success&service=membership');
  const { loadConfig } = require('../src/config');
  assert.throws(() => loadConfig({ PORTAL_STAFF_PAYMENT_RETURN_PATH: 'https://evil.example/x' }), /must be a path/);
  assert.throws(() => loadConfig({ PORTAL_STAFF_PAYMENT_RETURN_PATH: '//evil.example' }), /must be a path|PATH/);
});

test('customer checkout is identical with the staff return switched on', async () => {
  const w = world({ deals: [] });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        service: 'membership',
        level: 'associate',
        branch: 'beauty',
        billing: 'annual',
        accepted: 'yes',
        firstName: 'Nia',
        lastName: 'New',
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    },
    ON,
  );
  const p = w.stripePosts[0].params;
  assert.equal(p.get('success_url'), ORIGIN + '/app/#/payment-return?result=success&service=membership');
  assert.equal(p.get('cancel_url'), ORIGIN + '/app/#/payment-return?result=cancelled&service=membership');
});

test('the status route says paid, waiting or expired for a link, by its url or its session id, and writes nothing', async () => {
  const w = customer();
  const by = async q => (await call(w, '/staff/payment-status?' + q, undefined, ON)).body;
  const paid = await by(
    'link=' + encodeURIComponent('https://checkout.stripe.com/c/pay/cs_test_paid0001#fidkdWxOYHwnPyd1blpxYHZxWjA0'),
  );
  assert.deepEqual(paid.payment, {
    sessionId: 'cs_test_paid0001',
    status: 'paid',
    paid: true,
    amountTotalPence: 17420,
    currency: 'GBP',
    contactId: IDS.me,
    service: 'insurance',
  });
  assert.ok(paid.requestId);
  const open = await by('sessionId=cs_test_open0001');
  assert.equal(open.payment.status, 'waiting');
  assert.equal(open.payment.paid, false);
  assert.equal((await by('sessionId=cs_test_gone0001')).payment.status, 'expired');
  assert.equal(w.crmPosts.length, 0);
  assert.equal(w.stripePosts.length, 0);
});

test('the status route answers only what the widget needs: no email, no checkout url, no secrets', async () => {
  const w = customer();
  const text = JSON.stringify((await call(w, '/staff/payment-status?sessionId=cs_test_paid0001', undefined, ON)).body);
  for (const leak of ['alice@example.test', 'checkout.stripe.com', 'sk_test', 'customer_email'])
    assert.equal(text.includes(leak), false, leak);
});

test('the status route is off by default, needs a link or id, and is signed like every staff route', async () => {
  const w = customer();
  const off = await call(w, '/staff/payment-status?sessionId=cs_test_paid0001', undefined, {});
  assert.equal(off.status, 503);
  assert.equal(off.body.code, 'NOT_AVAILABLE');
  assert.equal((await call(w, '/staff/payment-status', undefined, ON)).status, 422);
  assert.equal((await call(w, '/staff/payment-status?sessionId=nope', undefined, ON)).status, 422);
  assert.equal(
    (await call(w, '/staff/payment-status?sessionId=cs_test_missing01', undefined, ON)).status,
    502,
    'Stripe could not find it',
  );
  let unsigned;
  await withStaff(
    w,
    async ({ call: c }) =>
      (unsigned = await c('/staff/payment-status?sessionId=cs_test_paid0001', undefined, { secret: 'x'.repeat(40) })),
    ON,
  );
  assert.equal(unsigned.status, 401);
  // A live key is refused, as for every checkout.
  assert.equal(
    (
      await call(w, '/staff/payment-status?sessionId=cs_test_paid0001', undefined, {
        ...ON,
        STRIPE_SECRET_KEY: 'sk_live_no',
      })
    ).status,
    503,
  );
});

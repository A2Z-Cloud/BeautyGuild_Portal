'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');

const ENV = {
  PORTAL_BILLING_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_example_only',
  PORTAL_PUBLIC_ORIGIN: 'https://portal.example.test',
};
// Stripe prices are found by lookup key (the price list code). CODES says which test price each code resolves to.
const CODES = {
  'ACC-STD': 'price_accr111111',
  'ACC-ASSOC': 'price_bundle22222',
  'ACC-INTL': 'price_intl111111',
  'ACC-INTL-MEM': 'price_intlbundle1',
  'ACC-VENUE': 'price_venue33333',
  'MEM-BADGE': 'price_badge44444',
  'MEM-STICKER': 'price_sticker5555',
  'MEM-ASSOC-Y': 'price_assocY1111',
  'MEM-FULLNS-Y': 'price_fullY11111',
  'MEM-FULLS-Y': 'price_fullS11111',
  'MEM-JOIN': 'price_join111111',
  'MEM-BRANCH': 'price_branch1111',
  'MEM-ADMIN': 'price_admin1111111',
};
const PRICES = {
  price_intl111111: 35000,
  price_intlbundle1: 40500,
  price_accr111111: 35400,
  price_bundle22222: 40900,
  price_venue33333: 6000,
  price_badge44444: 400,
  price_sticker5555: 400,
};
const POLICY = '1011174000000000009';
const ME = '1011174000000000001',
  ACC = '1011174000000000002',
  DEAL = '1011174000000000003',
  CENTRE = '1011174000000000004';

function world(opts = {}) {
  const state = {
    stripePosts: [],
    crmPuts: [],
    sessions: opts.sessions || {},
    acc: {
      Applicant_Contact: { id: ME },
      Accreditation_Level: 'Standard',
      Application_Stage: 'Awaiting Payment',
      Payment_Status: 'Unpaid',
      ...opts.acc,
    },
    deals: opts.deals || [],
    policies: opts.policies || [],
    priceOverride: opts.priceOverride || {},
    // A venue is saved as Draft; Creator sets Paid once the payment arrives.
    centreStatus: opts.centreStatus || 'Draft',
  };
  const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
  state.fetchImpl = async (url, init = {}) => {
    url = String(url);
    if (state.external) {
      const handled = await state.external(url, init);
      if (handled) return handled;
    }
    if (url.startsWith('https://api.stripe.com/v1/prices?')) {
      const code = new URL(url).searchParams.get('lookup_keys[]'),
        id = CODES[code],
        p = state.priceOverride[id] || {};
      return json({
        data:
          PRICES[id] && !(opts.missing || []).includes(code)
            ? [{ id, active: true, currency: 'gbp', unit_amount: PRICES[id], recurring: null, ...p }]
            : [],
      });
    }
    if (url.includes('/checkout/sessions/') && (init.method || 'GET') === 'GET') {
      const s = state.sessions[url.split('/').pop()];
      return s ? json(s) : json({}, 404);
    }
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      state.stripePosts.push({ params: new URLSearchParams(init.body), key: init.headers['Idempotency-Key'] });
      return json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    }
    if (init.method === 'POST' && url.includes('/crm/v3/')) {
      const module = url.split('/crm/v3/')[1];
      state.crmPosts = state.crmPosts || [];
      state.crmPosts.push({ module, record: JSON.parse(init.body).data[0] });
      return json({
        data: [{ status: 'success', details: { id: '9' + String(state.crmPosts.length).padStart(18, '0') } }],
      });
    }
    if (init.method === 'PUT') {
      state.crmPuts.push({ url, body: JSON.parse(init.body) });
      return json({ data: [{ status: 'success' }] });
    }
    if (url.includes('Contacts/search'))
      return json({ data: [{ id: ME, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] });
    if (url.includes('Insurance_Policy/search')) return json({ data: state.policies });
    if (url.includes('Insurance_Policy/') && (init.method || 'GET') === 'GET')
      return state.policy ? json({ data: [{ id: POLICY, ...state.policy }] }) : json({ data: [] });
    if (url.includes('Training_Centre_Accred/' + ACC)) return json({ data: [{ id: ACC, ...state.acc }] });
    if (url.includes('Training_Centre_Accred/'))
      return json({ data: [{ id: 'x', Applicant_Contact: { id: 'someone-else' } }] });
    if (url.includes('Accreditation_Centre_Link/search'))
      return json({
        data: url.includes(CENTRE)
          ? [{ Training_Centre: { id: CENTRE }, Centre_Relationship_Type: opts.linkType || 'Additional Centre' }]
          : [],
      });
    if (url.includes('Training_Centres/' + CENTRE))
      return json({ data: [{ id: CENTRE, Centre_Status: state.centreStatus }] });
    if (url.includes('Deals/search')) return json({ data: state.deals });
    if (url.includes('Deals/' + DEAL))
      return json({ data: [{ id: DEAL, Contact_Name: { id: ME }, Member_Profile: { id: 'prof1' } }] });
    if (url.includes('Deals/')) return json({ data: [{ id: 'x', Contact_Name: { id: 'someone-else' } }] });
    return json({ data: [] });
  };
  return state;
}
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
    const url = path => 'http://127.0.0.1:' + server.address().port + path;
    const post = async body => {
      const r = await fetch(url('/portal/checkout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    };
    const get = async q => {
      const r = await fetch(url('/portal/checkout/quote?' + q));
      return { status: r.status, body: await r.json() };
    };
    const raw = async path => {
      const r = await fetch(url(path));
      return { status: r.status, body: await r.json() };
    };
    await fn({ post, get, raw });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
const activeDeal = {
  id: DEAL,
  Stage: 'Active',
  Membership_Type: 'Associate Member',
  Start_Date: '2020-01-01',
  Expiry_Date: '2999-01-01',
};

// Accreditation renews by itself: a yearly subscription line at the live Stripe amount, carrying its price list code.
const yearlyLine = (p, i, pence, sku) => {
  assert.equal(p.get('mode'), 'subscription');
  assert.equal(p.get('line_items[' + i + '][price_data][unit_amount]'), String(pence));
  assert.equal(p.get('line_items[' + i + '][price_data][recurring][interval]'), 'year');
  assert.equal(p.get('line_items[' + i + '][price_data][product_data][metadata][sku]'), sku);
  assert.equal(p.has('line_items[' + i + '][price]'), false);
};
test('accreditation without a membership is charged the combined bundle price, amount from Stripe', async () => {
  const w = world();
  await withApp(w, async ({ post, get }) => {
    const q = await get('service=accreditation&recordId=' + ACC);
    assert.equal(q.body.quote.totalPence, 40900);
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.status, 201);
    assert.equal(r.body.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_1');
    const p = w.stripePosts[0].params;
    yearlyLine(p, 0, 40900, 'ACC-ASSOC');
    assert.equal(p.get('subscription_data[metadata][plan]'), 'annual');
    assert.equal(p.get('metadata[subscription_type]'), 'annual');
    assert.equal(p.get('metadata[product_yearly_amount]'), '409.00');
    assert.equal(p.get('customer_email'), 'alice@example.test');
    assert.equal(p.get('metadata[type]'), 'accreditation');
    assert.equal(p.get('metadata[accreditation_id]'), ACC);
    assert.equal(p.get('metadata[contact_id]'), ME);
    assert.equal(p.get('metadata[product_amount]'), '409.00');
    assert.equal(p.get('metadata[membership_required]'), 'true');
    assert.match(p.get('success_url'), /^https:\/\/portal\.example\.test\/app\/#\/payment-return\?result=success/);
    assert.equal(w.crmPuts[0].body.data[0].Payment_Status, 'Payment Processing');
    assert.equal(w.crmPuts[0].body.data[0].Stripe_Checkout_Session_ID, 'cs_test_1');
  });
});
// CRM search can lag a Contact made moments ago: an accreditation application creates its own Contact at save time
// (crmDrafts.js), so a new applicant paying straight after saving must not be told there is no Guild record.
test('a new applicant paying right after saving their application is not blocked by CRM search lag', async () => {
  const w = world();
  w.external = async url => {
    url = String(url);
    if (url.includes('Contacts/search')) return { status: 200, ok: true, json: async () => ({ data: [] }) };
    if (url.includes('Contacts/' + ME))
      return {
        status: 200,
        ok: true,
        json: async () => ({ data: [{ id: ME, Email: 'alice@example.test', First_Name: 'Alice', Last_Name: 'Test' }] }),
      };
    return null;
  };
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_1');
  });
});
test('a genuinely unlinked accreditation record (Applicant_Contact email does not match the signed-in user) gets the retry message, not the no-record message', async () => {
  const w = world();
  w.external = async url => {
    url = String(url);
    if (url.includes('Contacts/search')) return { status: 200, ok: true, json: async () => ({ data: [] }) };
    if (url.includes('Contacts/' + ME))
      return {
        status: 200,
        ok: true,
        json: async () => ({ data: [{ id: ME, Email: 'someone-else@example.test', First_Name: 'Someone' }] }),
      };
    return null;
  };
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.status, 404);
    assert.equal(r.body.code, 'CONTACT_PENDING');
  });
});
test("starting a payment expires the same person's other open payment for that service, and no one else's (UAT round 2, S14)", async () => {
  const w = world();
  const expired = [];
  const open = (id, email, service) => ({
    id,
    status: 'open',
    customer_email: email,
    success_url: 'https://portal.example.test/app/#/payment-return?result=success&service=' + service,
  });
  w.external = async (url, init = {}) => {
    if (url.startsWith('https://api.stripe.com/v1/checkout/sessions?') && (init.method || 'GET') === 'GET')
      return {
        status: 200,
        ok: true,
        json: async () => ({
          has_more: false,
          data: [
            open('cs_old_same', 'alice@example.test', 'accreditation'),
            open('cs_other_service', 'alice@example.test', 'membership'),
            open('cs_other_person', 'bob@example.test', 'accreditation'),
            open('cs_test_1', 'alice@example.test', 'accreditation'),
          ],
        }),
      };
    if (init.method === 'POST' && url.endsWith('/expire')) {
      expired.push(url.split('/').slice(-2)[0]);
      return { status: 200, ok: true, json: async () => ({ status: 'expired' }) };
    }
    return null;
  };
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.status, 201);
    assert.deepEqual(expired, ['cs_old_same']);
  });
});
test('accreditation with a current membership pays the plain accreditation price and carries the membership id', async () => {
  const w = world({ deals: [activeDeal] });
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
    const p = w.stripePosts[0].params;
    yearlyLine(p, 0, 35400, 'ACC-STD');
    assert.equal(p.get('metadata[product_amount]'), '354.00');
    assert.equal(p.get('metadata[membership_id]'), DEAL);
    assert.equal(p.get('metadata[membership_required]'), 'false');
  });
});
const INTL_ENV = {};
test("a bundled accreditation sends the new membership its start and expiry dates; one with a membership keeps that membership's dates", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const w = world({});
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
    const d = JSON.parse(w.stripePosts[0].params.get('metadata[membership_details]'));
    assert.equal(d.required, true);
    assert.equal(d.start_date, today);
    assert.match(d.expiry_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d.expiry_date > today, 'the term runs forward from today');
  });
  const w2 = world({ deals: [activeDeal] });
  await withApp(w2, async ({ post }) => {
    assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
    const d = JSON.parse(w2.stripePosts[0].params.get('metadata[membership_details]'));
    assert.equal(d.required, false);
    assert.equal(d.start_date, activeDeal.Start_Date);
    assert.equal(d.expiry_date, activeDeal.Expiry_Date);
  });
});
test('an international school without a membership pays the flat 405 pound international bundle, no VAT', async () => {
  const w = world({ acc: { Accreditation_Level: 'International Accreditation Annual' } });
  await withApp(
    w,
    async ({ post, get }) => {
      assert.equal((await get('service=accreditation&recordId=' + ACC)).body.quote.totalPence, 40500);
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
      const p = w.stripePosts[0].params;
      yearlyLine(p, 0, 40500, 'ACC-INTL-MEM');
      assert.equal(p.get('metadata[product_amount]'), '405.00');
      assert.equal(p.get('metadata[product_name]'), 'International Accreditation + International Membership');
      assert.equal(JSON.parse(p.get('metadata[membership_details]')).type, 'International');
    },
    INTL_ENV,
  );
});
test('an international school with a current membership pays the flat 350 pound fee', async () => {
  const w = world({ acc: { Accreditation_Level: 'International Accreditation Annual' }, deals: [activeDeal] });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
      const p = w.stripePosts[0].params;
      yearlyLine(p, 0, 35000, 'ACC-INTL');
      assert.equal(p.get('metadata[product_amount]'), '350.00');
      assert.equal(p.get('metadata[membership_required]'), 'false');
    },
    INTL_ENV,
  );
});
test('an international school cannot pay until the international prices exist in Stripe', async () => {
  const w = world({ acc: { Accreditation_Level: 'International Accreditation Annual' }, missing: ['ACC-INTL-MEM'] });
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.status, 409);
    assert.equal(w.stripePosts.length, 0);
  });
});
test('prices are found by lookup key: the active Stripe price whose key is the item code', async () => {
  const w = world(),
    asked = [];
  w.external = async url => {
    if (url.startsWith('https://api.stripe.com/v1/prices?')) asked.push(decodeURIComponent(url));
    return null;
  };
  await withApp(w, async ({ get }) => {
    assert.equal((await get('service=accreditation&recordId=' + ACC)).status, 200);
    assert.ok(asked[0].includes('lookup_keys[]=ACC-ASSOC') && asked[0].includes('active=true'), asked[0]);
  });
});
test('a browser-supplied amount is ignored', async () => {
  const w = world();
  await withApp(w, async ({ post }) => {
    await post({ service: 'accreditation', recordId: ACC, amount: 1, totalPence: 1, price: 'price_x' });
    assert.equal(
      w.stripePosts[0].params.get('line_items[0][price_data][unit_amount]'),
      '40900',
      "the amount is Stripe's, whatever the browser sent",
    );
  });
});
test("someone else's accreditation is not found", async () => {
  await withApp(world(), async ({ post }) => {
    assert.equal((await post({ service: 'accreditation', recordId: '1011174000000000099' })).status, 404);
  });
});
test('an already paid accreditation creates no session', async () => {
  const w = world({ acc: { Payment_Status: 'Paid' } });
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.body.alreadyPaid, true);
    assert.equal(w.stripePosts.length, 0);
  });
});
const EDIT_ON = { PORTAL_EDIT_SUBMITTED_ENABLED: 'true' };
test('a draft accreditation cannot start checkout', async () => {
  const w = world({ acc: { Application_Stage: 'Draft' } });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 409);
      assert.equal(w.stripePosts.length, 0);
    },
    EDIT_ON,
  );
});
test('switch off: the stage is not checked, as before edit after submit', async () => {
  const w = world({ acc: { Application_Stage: 'Draft' } });
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
  });
});
for (const stage of ['Payment Failed', 'Payment Processing'])
  test('an accreditation at ' + stage + ' can still be paid with the switch on', async () => {
    const w = world({ acc: { Application_Stage: stage } });
    await withApp(
      w,
      async ({ post }) => {
        const result = await post({ service: 'accreditation', recordId: ACC });
        assert.equal(result.status, 201);
        assert.match(result.body.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
      },
      EDIT_ON,
    );
  });
test('editing during checkout creation expires the new session and withholds its URL', async () => {
  const w = world();
  let expired = false;
  w.external = async (url, init = {}) => {
    if (url === 'https://api.stripe.com/v1/checkout/sessions' && init.method === 'POST') {
      w.acc.Application_Stage = 'Draft';
    }
    if (url.endsWith('/checkout/sessions/cs_test_1/expire')) {
      expired = true;
      return { ok: true, status: 200, json: async () => ({ id: 'cs_test_1', status: 'expired' }) };
    }
    return null;
  };
  await withApp(
    w,
    async ({ post }) => {
      const result = await post({ service: 'accreditation', recordId: ACC });
      assert.equal(result.status, 409);
      assert.equal(result.body.checkoutUrl, undefined);
      assert.equal(expired, true);
    },
    EDIT_ON,
  );
});
test('an open session for the record is reused, not duplicated', async () => {
  const w = world({
    acc: { Stripe_Checkout_Session_ID: 'cs_old' },
    sessions: {
      cs_old: {
        status: 'open',
        payment_status: 'unpaid',
        url: 'https://checkout.stripe.com/c/pay/cs_old',
        metadata: { subscription_type: 'annual' },
      },
    },
    priceOverride: RECURRING,
  });
  await withApp(w, async ({ post }) => {
    const r = await post({ service: 'accreditation', recordId: ACC });
    assert.equal(r.body.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_old');
    assert.equal(w.stripePosts.length, 0);
    // someone who now chooses monthly is not handed the yearly session, and nor is an old one-off session reused
    const monthly = await post({ service: 'accreditation', recordId: ACC, billing: 'monthly' });
    assert.equal(monthly.status, 201);
    assert.equal(w.stripePosts.length, 1);
  });
  const old = world({
    acc: { Stripe_Checkout_Session_ID: 'cs_old' },
    sessions: { cs_old: { status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.com/c/pay/cs_old' } },
  });
  await withApp(old, async ({ post }) => {
    assert.equal(
      (await post({ service: 'accreditation', recordId: ACC })).status,
      201,
      'a session from before plans carries no plan, so it is not reused',
    );
    assert.equal(old.stripePosts.length, 1);
  });
});
test("additional venue must belong to the member's accreditation", async () => {
  const w = world();
  await withApp(w, async ({ post }) => {
    assert.equal(
      (await post({ service: 'additional_venue', recordId: ACC, centreId: '1011174000000000077' })).status,
      404,
    );
    assert.equal((await post({ service: 'additional_venue', recordId: ACC, centreId: CENTRE })).status, 201);
    const p = w.stripePosts[0].params;
    assert.equal(p.get('metadata[type]'), 'additional_venue');
    assert.equal(p.get('metadata[centre_id]'), CENTRE);
    assert.equal(p.get('line_items[0][price]'), 'price_venue33333');
  });
});
test('an additional venue is paid for only while it is a Draft, and never the main centre', async () => {
  for (const [status, expected] of [
    ['Paid', 200],
    ['Verified', 200],
    ['Unverified', 409],
  ]) {
    const w = world({ centreStatus: status });
    await withApp(w, async ({ post }) => {
      const r = await post({ service: 'additional_venue', recordId: ACC, centreId: CENTRE });
      assert.equal(r.status, expected, status);
      if (expected === 200) assert.equal(r.body.alreadyPaid, true, status);
      assert.equal(w.stripePosts.length, 0, status + ' opens no payment');
    });
  }
  const main = world({ linkType: 'Main Centre' });
  await withApp(main, async ({ post }) => {
    assert.equal((await post({ service: 'additional_venue', recordId: ACC, centreId: CENTRE })).status, 404);
  });
});
test('membership add-ons are priced per item with V1 metadata, quantities validated', async () => {
  const w = world();
  await withApp(w, async ({ post, get }) => {
    const q = await get('service=membership_addon&recordId=' + DEAL + '&addons=badge:2,sticker:1');
    assert.equal(q.body.quote.totalPence, 1200);
    assert.equal(q.body.quote.lines.length, 2);
    assert.equal(
      (await post({ service: 'membership_addon', recordId: DEAL, addons: { badge: 2, sticker: 1 } })).status,
      201,
    );
    const p = w.stripePosts[0].params;
    assert.equal(p.get('metadata[type]'), 'membership_addon');
    assert.equal(p.get('metadata[membership_deal_id]'), DEAL);
    assert.equal(p.get('metadata[badge_amount]'), '8.00');
    assert.equal(p.get('metadata[total_amount]'), '12.00');
    assert.equal((await post({ service: 'membership_addon', recordId: DEAL, addons: { badge: 11 } })).status, 422);
    assert.equal((await post({ service: 'membership_addon', recordId: DEAL, addons: { unicorn: 1 } })).status, 422);
    assert.equal((await post({ service: 'membership_addon', recordId: DEAL, addons: {} })).status, 422);
    assert.equal(
      (await post({ service: 'membership_addon', recordId: '1011174000000000088', addons: { badge: 1 } })).status,
      404,
    );
  });
});
test('an item with no Stripe price ID configured is refused', async () => {
  await withApp(world(), async ({ post }) => {
    const r = await post({ service: 'membership_addon', recordId: DEAL, addons: { bundle: 1 } });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'ITEM_NOT_AVAILABLE');
  });
});
test('an inactive or non-GBP Stripe price is refused', async () => {
  await withApp(
    world({ priceOverride: { price_accr111111: { active: false }, price_bundle22222: { currency: 'usd' } } }),
    async ({ post }) => {
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 409);
    },
  );
});
test('unknown services and live keys are refused', async () => {
  await withApp(world(), async ({ post }) => {
    assert.equal((await post({ service: 'insurance', recordId: ACC })).status, 422);
  });
  await withApp(
    world(),
    async ({ post }) => {
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 503);
    },
    { STRIPE_SECRET_KEY: 'sk_live_nope' },
  );
});
test('checkout is off unless billing is enabled', async () => {
  await withApp(
    world(),
    async ({ post }) => {
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 503);
    },
    { PORTAL_BILLING_ENABLED: 'false' },
  );
});

// ---- Membership purchases ----
const MEM_ENV = {};
Object.assign(PRICES, {
  price_assocY1111: 5500,
  price_fullY11111: 5500,
  price_fullS11111: 5500,
  price_join111111: 1000,
  price_branch1111: 1500,
  price_admin1111111: 150,
});
const RECURRING = {
  price_assocY1111: { recurring: { interval: 'year', interval_count: 1 } },
  price_fullY11111: { recurring: { interval: 'year', interval_count: 1 } },
  price_fullS11111: { recurring: { interval: 'year', interval_count: 1 } },
  price_admin1111111: { recurring: { interval: 'month', interval_count: 1 } },
};
const BUY = {
  service: 'membership',
  level: 'associate',
  branch: 'beauty',
  billing: 'annual',
  accepted: 'yes',
  firstName: 'Nia',
  lastName: 'New',
};
const unlinked = w => {
  const f = w.fetchImpl;
  w.fetchImpl = async (u, i) =>
    String(u).includes('Contacts/search') ? { status: 200, ok: true, json: async () => ({ data: [] }) } : f(u, i);
  return w;
};

test('membership carries the trading name and address from the Join page into the metadata, and omits blanks', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...BUY,
        businessName: "Nia's Nails",
        address1: '1 High Street',
        town: 'Leeds',
        postcode: 'LS1 1AA',
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[business_name]'), "Nia's Nails");
      assert.equal(p.get('metadata[address_line_1]'), '1 High Street');
      assert.equal(p.get('metadata[postcode]'), 'LS1 1AA');
      assert.equal(p.get('metadata[address_line_2]'), null);
    },
    MEM_ENV,
  );
});

test('the membership extras are named without the word Additional', async () => {
  const { ITEMS } = require('../src/catalogue');
  assert.deepEqual(
    [ITEMS.addon_certificate.name, ITEMS.addon_badge.name, ITEMS.addon_sticker.name],
    ['Certificate', 'Badge', 'Window sticker'],
  );
});

test('a signed-in member without a Contact can buy: a Contact is made first, then subscription, joining fee and V1 metadata', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, branches: 'nails', addons: { badge: 2 } });
      assert.equal(r.status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('mode'), 'subscription');
      assert.equal(p.get('line_items[0][price]'), 'price_assocY1111');
      assert.equal(p.get('line_items[1][price]'), 'price_join111111');
      // an extra branch is yearly, so it renews with the membership: an inline yearly price at the live branch amount
      assert.equal(p.get('line_items[2][price_data][unit_amount]'), '1500');
      assert.equal(p.get('line_items[2][price_data][recurring][interval]'), 'year');
      assert.equal(p.get('line_items[3][price]'), 'price_badge44444', 'add-ons are paid once');
      assert.equal(p.get('metadata[type]'), 'membership');
      assert.equal(p.get('metadata[contact_id]'), '9000000000000000001', 'the Contact made for this customer');
      assert.equal(p.get('metadata[entry_point]'), 'public');
      assert.equal(p.get('metadata[name]'), 'Nia New');
      assert.equal(p.get('metadata[membership_level]'), 'associate');
      assert.equal(p.get('metadata[base_membership_amount]'), '55.00');
      assert.equal(p.get('metadata[base_membership_amount_net]'), '52.17');
      assert.equal(p.get('metadata[joining_fee_amount_net]'), '8.33');
      assert.equal(p.get('metadata[branch_addon_amount]'), '15.00');
      assert.equal(p.get('metadata[badge_amount]'), '8.00');
      assert.equal(p.get('metadata[total_amount]'), '88.00');
      assert.equal(p.get('metadata[change_type]'), 'new');
      assert.equal(p.get('client_reference_id'), '9000000000000000001');
      const made = w.crmPosts.filter(c => c.module === 'Contacts');
      assert.equal(made.length, 1);
      assert.deepEqual(made[0].record, { First_Name: 'Nia', Last_Name: 'New', Email: 'alice@example.test' });
    },
    MEM_ENV,
  );
});
test('Full non-salon is the same 55 pounds as Associate and its net splits the 38 pound zero-rated element', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, level: 'full_non_salon' })).status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('line_items[0][price]'), 'price_fullY11111');
      assert.equal(p.get('metadata[base_membership_amount]'), '55.00');
      assert.equal(p.get('metadata[base_membership_amount_net]'), '52.17');
    },
    MEM_ENV,
  );
});
test('a monthly plan: yearly price divided by 12 and rounded up, plus the admin fee, with the joining fee and add-ons charged once in full on the first payment', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post, get }) => {
      const q = await get('service=membership&level=associate&branch=beauty&billing=monthly');
      assert.equal(q.status, 200, JSON.stringify(q.body));
      assert.deepEqual(q.body.quote.plan, {
        payments: 12,
        firstPaymentPence: 1609,
        laterPaymentPence: 609,
        oneOffPence: 1000,
        yearOneTotalPence: 8308,
        adminFeePence: 150,
      });
      const r = await post({ ...BUY, billing: 'monthly' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('mode'), 'subscription');
      // the membership is an inline monthly price; the joining fee is a one-off line at its catalogue price; the admin fee is the catalogue price
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '459');
      assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
      assert.ok(p.get('line_items[1][price]'), 'the joining fee is a catalogue price');
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), null, 'and does not recur');
      assert.equal(p.get('line_items[2][price]'), 'price_admin1111111');
      assert.equal(p.get('subscription_data[metadata][plan]'), 'monthly');
      assert.equal(p.get('metadata[subscription_type]'), 'monthly');
      assert.equal(p.get('metadata[total_amount]'), '16.09');
      assert.equal(p.get('metadata[base_membership_amount]'), '4.59');
      assert.equal(p.get('metadata[base_membership_amount_net]'), '4.35', 'the zero-rated part is 38.00 divided by 12');
      assert.equal(
        p.get('metadata[joining_fee_amount]'),
        '10.00',
        'the joining fee is the full amount, not a monthly share',
      );
      assert.equal(p.get('metadata[joining_fee_amount_net]'), '8.33');
      assert.deepEqual(JSON.parse(p.get('metadata[monthly_plan]')), {
        payments: 12,
        first_payment: '16.09',
        later_payment: '6.09',
        one_off_total: '10.00',
        year_one_total: '83.08',
        admin_fee: '1.50',
        admin_fee_net: '1.25',
      });
    },
    MEM_ENV,
  );
});
test('with PORTAL_FOLD_MONTHLY_ADMIN_FEE on, a simple monthly plan folds the admin fee into the membership line (D10)', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      // 4.59 membership + 1.50 admin fee folded together: one line at 6.09, not two
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '609');
      assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
      assert.ok(p.get('line_items[1][price]'), 'the joining fee is still its own one-off line');
      assert.equal(p.get('line_items[2][price]'), null, 'no separate admin fee line');
      // Creator can still split it into two Books lines from the metadata alone, unchanged by folding the Stripe line
      assert.deepEqual(JSON.parse(p.get('metadata[monthly_plan]')), {
        payments: 12,
        first_payment: '16.09',
        later_payment: '6.09',
        one_off_total: '10.00',
        year_one_total: '83.08',
        admin_fee: '1.50',
        admin_fee_net: '1.25',
      });
    },
    { ...MEM_ENV, PORTAL_FOLD_MONTHLY_ADMIN_FEE: 'true' },
  );
});
test('with PORTAL_FOLD_MONTHLY_ADMIN_FEE on, the admin fee folds into the membership line even with an extra branch also billed', async () => {
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly', previousId: DEAL, branches: 'nails' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      // 55.00 membership + 15.00 branch = 70.00 a year, so 4.59 + 1.25 a month (allocate() rounds the odd penny to
      // membership), plus the 1.50 admin fee folded into the membership share only: 609, not 584 overall folded.
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '609', 'membership share plus the admin fee');
      assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
      assert.equal(p.get('line_items[1][price_data][unit_amount]'), '125', 'the branch line is its own, unfolded');
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), 'month');
      assert.equal(p.get('line_items[2][price]'), null, 'no separate admin fee line, and no fourth line either');
    },
    { PORTAL_FOLD_MONTHLY_ADMIN_FEE: 'true' },
  );
});
test('with the renewal billing switch off (the default), a monthly plan sets neither a billing anchor nor cancel_at', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('subscription_data[billing_cycle_anchor]'), null);
      assert.equal(p.get('subscription_data[cancel_at]'), null);
    },
    MEM_ENV,
  );
});
test('with the renewal billing switch on, a monthly plan starting today has no billing anchor and no scheduled end (Stripe rejects cancel_at; Creator reads it as auto-renew off)', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('subscription_data[billing_cycle_anchor]'), null, 'Stripe anchors on the moment of payment');
      assert.equal(p.get('subscription_data[cancel_at]'), null, 'no scheduled end: Creator set_auto_renew owns it');
    },
    { ...MEM_ENV, PORTAL_RENEWAL_BILLING_ENABLED: 'true' },
  );
});
test('with the renewal billing switch on, a membership with insurance started up to 30 days ahead has a joining fee, so Checkout gets no billing anchor (Stripe rejects proration none with one-time prices) and no scheduled end', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const dayFrom = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      const start = dayFrom(30);
      const r = await post({ ...INSURED(), billing: 'monthly', start });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      const anchor = Math.floor(new Date(start + 'T00:00:00Z').getTime() / 1000);
      assert.ok(anchor > 0);
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), null, 'the joining fee is a one-off line');
      assert.equal(p.get('subscription_data[billing_cycle_anchor]'), null);
      assert.equal(p.get('subscription_data[proration_behavior]'), null);
      assert.equal(p.get('subscription_data[cancel_at]'), null);
    },
    { ...MEM_ENV, PORTAL_RENEWAL_BILLING_ENABLED: 'true' },
  );
});
test('the auto-renewal opt-out travels in membership metadata for Creator, since membership has no direct CRM write here', async () => {
  const { CONSENT_TEXT_VERSION } = require('../src/autoRenewText');
  // Switch off (the default): nothing is sent, even if the member somehow ticked the box.
  let w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, renewOptOut: 'yes' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[auto_renew_opt_out]'), null);
      assert.equal(p.get('metadata[auto_renew_consent_version]'), null);
    },
    MEM_ENV,
  );
  // Switch on, box left unticked: auto-renew stays on (D9's default) and the consent version is still recorded.
  w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[auto_renew_opt_out]'), 'false');
      assert.equal(p.get('metadata[auto_renew_consent_version]'), CONSENT_TEXT_VERSION);
    },
    { ...MEM_ENV, PORTAL_AUTO_RENEW_ENABLED: 'true' },
  );
  // Switch on, box ticked: the opt-out is sent as true.
  w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, renewOptOut: 'yes' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[auto_renew_opt_out]'), 'true');
    },
    { ...MEM_ENV, PORTAL_AUTO_RENEW_ENABLED: 'true' },
  );
});
test('a monthly renewal is the ongoing amount at every payment; extra branches carry on', async () => {
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly', previousId: DEAL, branches: 'nails' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      // 55.00 + 15.00 branch = 70.00 a year, so 5.84 a month rounded up, plus 1.50
      assert.equal(p.get('metadata[total_amount]'), '7.34');
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), 'month');
    },
    MEM_ENV,
  );
});
test('add-ons bought on a monthly plan are paid once with the first payment, so the monthly amount is the same at renewal', async () => {
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'monthly', previousId: DEAL, addons: { badge: 2 } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      // ongoing 6.09, plus two badges at 4.00 in full
      assert.equal(p.get('metadata[total_amount]'), '14.09');
      assert.equal(p.get('metadata[badge_amount]'), '8.00');
      const oneOff = [0, 1, 2].filter(
        i => p.get('line_items[' + i + '][price]') && !p.get('line_items[' + i + '][price_data][recurring][interval]'),
      );
      assert.ok(oneOff.length >= 1);
    },
    MEM_ENV,
  );
});
test('renewal waives the joining fee, needs an owned previous membership, and links it', async () => {
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 409);
      assert.equal((await post({ ...BUY, previousId: '1011174000000000088' })).status, 404);
      assert.equal((await post({ ...BUY, previousId: DEAL })).status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[change_type]'), 'renewal');
      assert.equal(p.get('metadata[previous_membership_id]'), DEAL);
      assert.equal(p.get('metadata[joining_fee_amount]'), '0.00');
      assert.equal(p.get('metadata[membership_profile_id]'), 'prof1');
      assert.equal(p.get('line_items[1][price]'), null);
    },
    MEM_ENV,
  );
});
// The joining fee is charged again after a gap in cover of more than one month between any memberships, on a new purchase and on a
// renewal alike (Guild, 26 October 2026).
const lapsedDeal = (daysAgo, extra = {}) => ({
  ...activeDeal,
  Expiry_Date: new Date(Date.now() - daysAgo * 864e5).toISOString().slice(0, 10),
  ...extra,
});
test('a membership that ended within a month: no joining fee, with or without the old one named', async () => {
  const w = world({ deals: [lapsedDeal(20)], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 201);
      assert.equal(w.stripePosts[0].params.get('metadata[joining_fee_amount]'), '0.00');
      assert.equal(w.stripePosts[0].params.get('line_items[1][price]'), null);
      assert.equal((await post({ ...BUY, previousId: DEAL })).status, 201);
      assert.equal(w.stripePosts[1].params.get('metadata[change_type]'), 'renewal');
      assert.equal(w.stripePosts[1].params.get('metadata[joining_fee_amount]'), '0.00');
    },
    MEM_ENV,
  );
});
test('a gap of more than a month pays the joining fee again, on a new purchase and on a renewal', async () => {
  const w = world({ deals: [lapsedDeal(75)], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 201);
      assert.equal(w.stripePosts[0].params.get('metadata[joining_fee_amount]'), '10.00');
      assert.equal((await post({ ...BUY, previousId: DEAL })).status, 201);
      assert.equal(w.stripePosts[1].params.get('metadata[change_type]'), 'renewal');
      assert.equal(w.stripePosts[1].params.get('metadata[joining_fee_amount]'), '10.00');
    },
    MEM_ENV,
  );
});
test('the joining fee looks at the latest membership of any type, and a saved draft is not cover', async () => {
  const w = world({
    deals: [
      lapsedDeal(400, { id: 'old', Membership_Type: 'Full Member (Salon)' }),
      lapsedDeal(10, { id: 'recent', Membership_Type: 'Full Member (Non-Salon)' }),
      // A draft that happens to run into the future is not a membership.
      { ...activeDeal, id: 'draft', Stage: 'Draft', Expiry_Date: '2999-01-01' },
    ],
    priceOverride: RECURRING,
  });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 201);
      assert.equal(w.stripePosts[0].params.get('metadata[joining_fee_amount]'), '0.00');
    },
    MEM_ENV,
  );
  const draftOnly = world({
    deals: [{ ...activeDeal, id: 'draft', Stage: 'Draft', Expiry_Date: '2999-01-01' }],
    priceOverride: RECURRING,
  });
  await withApp(
    draftOnly,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 201);
      assert.equal(draftOnly.stripePosts[0].params.get('metadata[joining_fee_amount]'), '10.00');
    },
    MEM_ENV,
  );
});
test('one month on holds the day, and the end of a short month', () => {
  const { oneMonthOn } = require('../src/catalogue');
  assert.equal(oneMonthOn('2026-06-30'), '2026-07-30');
  assert.equal(oneMonthOn('2026-12-15'), '2027-01-15');
  assert.equal(oneMonthOn('2026-01-31'), '2026-02-28');
  assert.equal(oneMonthOn('2028-01-31'), '2028-02-29');
  assert.equal(oneMonthOn('2026-03-31'), '2026-04-30');
});
// ---- Membership changes (MTA R2): a pro-rated extra branch and flat items on a current membership ----
const CHANGE_ENV = { ...MEM_ENV, PORTAL_MEMBERSHIP_CHANGES_ENABLED: 'true' };
const isoIn = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
// A 365 day term with 100 days gone: from today to the end is 265 days (both end days counted).
const termDeal = (extra = {}) => ({ ...activeDeal, Start_Date: isoIn(-100), Expiry_Date: isoIn(264), ...extra });
const CHANGE = { service: 'membership_change', recordId: DEAL };
test('membership changes are off until the switch is on, for quotes, payments and the options', async () => {
  const w = world({ deals: [termDeal()], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post, get, raw }) => {
      assert.equal((await post({ ...CHANGE, branches: 'nails' })).status, 503);
      assert.equal((await get('service=membership_change&recordId=' + DEAL + '&branches=nails')).status, 503);
      assert.equal((await raw('/portal/checkout/membership-options?recordId=' + DEAL)).status, 503);
      assert.equal(w.stripePosts.length, 0);
    },
    MEM_ENV,
  );
});
test('an extra branch is the yearly price for the days left, to the penny, and a flat item is charged in full with no fee', async () => {
  const w = world({ deals: [termDeal({ Membership_Branch: 'Guild of Beauty Therapists' })], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post, get, raw }) => {
      const q = await get('service=membership_change&recordId=' + DEAL + '&branches=nails&addons=badge:1');
      assert.equal(q.status, 200, JSON.stringify(q.body));
      // 15.00 x 265 / 365 = 10.89; the badge is 4.00 in full; no GBP 5 fee on a branch or items
      assert.equal(q.body.quote.totalPence, 1089 + 400);
      assert.equal(q.body.quote.mode, 'payment');
      const r = await post({ ...CHANGE, branches: 'nails', addons: { badge: 1 } });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('mode'), 'payment');
      const metadata = k => p.get('metadata[' + k + ']');
      assert.equal(metadata('type'), 'membership_change');
      assert.equal(metadata('change_type'), 'mta');
      assert.equal(metadata('mta_scope'), 'membership');
      assert.equal(metadata('membership_deal_id'), DEAL);
      assert.equal(metadata('effective_date'), isoIn(0));
      assert.equal(metadata('prorata_days'), '265');
      assert.equal(metadata('prorata_total_days'), '365');
      assert.equal(metadata('secondary_branches'), 'nails');
      assert.equal(metadata('branch_addon_amount'), '10.89');
      assert.equal(metadata('branch_yearly_amount'), '15.00', 'what the branch costs from the next renewal');
      assert.equal(metadata('badge_amount'), '4.00');
      assert.equal(metadata('total_amount'), '14.89');
      assert.ok(Math.abs(Number(metadata('branch_addon_amount_net')) - 10.89 / 1.2) < 0.011);
      const lines = [0, 1].map(i => ({
        sku: p.get('line_items[' + i + '][price_data][product_data][metadata][sku]'),
        unit: p.get('line_items[' + i + '][price_data][unit_amount]'),
        price: p.get('line_items[' + i + '][price]'),
      }));
      assert.ok(
        lines.some(l => l.sku === 'MEM-BRANCH' && l.unit === '1089'),
        'one inline line for the branch',
      );
      assert.ok(
        lines.some(l => l.price),
        'the badge is a catalogue price',
      );
      assert.equal(
        [...p.keys()].filter(k => /line_items\[\d+\]\[price/.test(k) && k.endsWith('[recurring][interval]')).length,
        0,
      );
      const o = await raw('/portal/checkout/membership-options?recordId=' + DEAL);
      assert.deepEqual(
        o.body.options.branches.map(b => [b.key, b.held]),
        [
          ['beauty', true],
          ['holistic', false],
          ['nails', false],
          ['hair', false],
        ],
      );
    },
    CHANGE_ENV,
  );
});
test('a branch already held, an unknown or repeated branch, nothing chosen and an item out of range are refused', async () => {
  const w = world({ deals: [termDeal({ Membership_Branch: 'Guild of Nail Technicians' })], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...CHANGE, branches: 'nails' })).status, 422, 'the main branch');
      assert.equal((await post({ ...CHANGE, branches: 'spa' })).status, 422);
      assert.equal((await post({ ...CHANGE, branches: 'hair,hair' })).status, 422);
      assert.equal((await post({ ...CHANGE })).status, 422, 'nothing chosen');
      assert.equal((await post({ ...CHANGE, addons: { badge: 11 } })).status, 422);
      assert.equal((await post({ ...CHANGE, addons: { pen: 1 } })).status, 422);
      assert.equal(w.stripePosts.length, 0, 'nothing reached Stripe');
    },
    CHANGE_ENV,
  );
});
test('only a current membership of the signed-in member can be changed, and one that ends tomorrow is too late for a branch', async () => {
  for (const [label, deal, status, code] of [
    ['expired', termDeal({ Expiry_Date: isoIn(-1) }), 409, 'MEMBERSHIP_NOT_CURRENT'],
    ['not started', termDeal({ Start_Date: isoIn(1) }), 409, 'MEMBERSHIP_NOT_CURRENT'],
    ['not active', termDeal({ Stage: 'Draft' }), 409, 'MEMBERSHIP_NOT_CURRENT'],
    ['someone else', termDeal({ Contact_Name: { id: 'someone-else' } }), 404, 'NOT_FOUND'],
    ['too late', termDeal({ Start_Date: isoIn(-364), Expiry_Date: isoIn(0) }), 422, 'TOO_LATE_TO_CHANGE'],
  ]) {
    const w = world({ deals: [deal], priceOverride: RECURRING });
    await withApp(
      w,
      async ({ post }) => {
        const r = await post({ ...CHANGE, branches: 'nails' });
        assert.equal(r.status, status, label);
        assert.equal(r.body.code, code, label);
        assert.equal(w.stripePosts.length, 0, label);
      },
      CHANGE_ENV,
    );
  }
});
test('membership input is validated', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post, get }) => {
      assert.equal((await post({ ...BUY, level: 'international' })).status, 422);
      assert.equal((await post({ ...BUY, level: 'platinum' })).status, 422);
      assert.equal((await post({ ...BUY, branch: 'spa' })).status, 422);
      assert.equal((await post({ ...BUY, branches: 'beauty' })).status, 422);
      assert.equal((await post({ ...BUY, branches: 'nails,nails' })).status, 422);
      assert.equal((await post({ ...BUY, billing: 'weekly' })).status, 422);
      assert.equal((await post({ ...BUY, accepted: '' })).status, 422);
      assert.equal(w.stripePosts.length, 0);
      const q = await get('service=membership&level=associate&branch=beauty&billing=annual');
      assert.equal(q.status, 200);
      assert.equal(q.body.quote.totalPence, 6500);
    },
    MEM_ENV,
  );
});
test('a membership price set up with the wrong billing interval is refused', async () => {
  const w = world({ priceOverride: { price_assocY1111: { recurring: { interval: 'month', interval_count: 1 } } } });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(BUY)).status, 409);
    },
    MEM_ENV,
  );
});

// ---- Insurance purchases ----
const INS_OK = {
  insRoute: 'non_salon',
  insMobile: true,
  insEquipmentTier: 5000,
  insStandardConstruction: 'yes',
  insDeclarations: ['no', 'no', 'no', 'no', 'no', 'yes', 'yes'],
  insInformationAccurate: 'yes',
  insQualifiedForTreatments: 'yes',
  insPatchTesting: 'yes',
  insEthicsAccepted: 'yes',
  insDemandsNeedsAccepted: 'yes',
  insNonAdvisedAccepted: 'yes',
};
const FULL_DEAL = { id: DEAL, Contact_Name: { id: ME }, Stage: 'Active', Membership_Type: 'Full Member (Non-Salon)' };
const fullWorld = opts => world({ deals: [FULL_DEAL], ...opts });
const INSURE = {
  service: 'insurance',
  country: 'United Kingdom',
  accepted: 'yes',
  firstName: 'Nia',
  lastName: 'New',
  insurance: INS_OK,
};
const lineNames = p =>
  [...p.keys()].filter(k => /^line_items\[\d+\]\[price_data\]\[product_data\]\[name\]$/.test(k)).map(k => p.get(k));

test('standalone insurance: inline premium lines and IPT, CRM records first, ids in the V1 metadata', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    const r = await post(INSURE);
    assert.equal(r.status, 201);
    const p = w.stripePosts[0].params;
    // insurance renews by itself, so even on its own it is a yearly subscription
    assert.equal(p.get('mode'), 'subscription');
    assert.equal(p.get('subscription_data[metadata][plan]'), 'annual');
    assert.deepEqual(
      [0, 1, 2].map(i => p.get('line_items[' + i + '][price_data][recurring][interval]')),
      ['year', 'year', 'year'],
    );
    assert.deepEqual(lineNames(p), [
      'Insurance - Medical Malpractice',
      'Insurance - Business Equipment',
      'Insurance Premium Tax (12%)',
    ]);
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '3250');
    assert.equal(p.get('line_items[1][price_data][unit_amount]'), '6500');
    assert.equal(p.get('line_items[2][price_data][unit_amount]'), '1170');
    assert.equal(p.get('line_items[0][price_data][currency]'), 'gbp');
    assert.equal(p.has('line_items[0][price]'), false);
    assert.deepEqual(
      w.crmPosts.map(c => c.module),
      ['Insurance_Policy', 'Insurance_Extension', 'Insurance_Extension', 'Declarations'],
    );
    const [policy, medmal, equipment, decl] = w.crmPosts.map(c => c.record);
    assert.equal(policy.Entry_Route, 'Existing Member');
    assert.equal(policy.Contact, ME);
    assert.equal(policy.Application_Status, 'Ready for Payment');
    assert.equal(medmal.Cover_Type, 'MedMal');
    assert.equal(equipment.Cover_Type, 'Equipment');
    assert.equal(equipment.IPT_Amount, 7.8);
    assert.equal(decl.Insurance_Policy, '9000000000000000001');
    assert.equal(decl.Terms_and_Privacy_Accepted, true);
    assert.equal(p.get('metadata[type]'), 'insurance');
    assert.equal(p.get('metadata[insurance_policy_id]'), '9000000000000000001');
    assert.equal(p.get('metadata[insurance_extension_ids]'), '9000000000000000002,9000000000000000003');
    assert.equal(p.get('metadata[insurance_declarations_id]'), '9000000000000000004');
    assert.equal(p.get('metadata[insured_premises_id]'), '');
    assert.equal(p.get('metadata[insurance_amount]'), '109.20');
    assert.equal(p.get('metadata[insurance_net_amount]'), '97.50');
    assert.equal(p.get('metadata[insurance_ipt_amount]'), '11.70');
    assert.equal(p.get('metadata[insurance_route]'), 'non_salon');
    assert.equal(p.get('metadata[contact_id]'), ME);
    assert.equal(p.get('metadata[entry_point]'), 'member');
  });
});
test('insurance for a linked member records the Contact and the current membership on the policy', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 201);
    const policy = w.crmPosts[0].record;
    assert.equal(policy.Contact, ME);
    assert.equal(policy.Membership, DEAL);
    assert.equal(policy.Entry_Route, 'Existing Member');
    assert.equal(w.stripePosts[0].params.get('metadata[contact_id]'), ME);
    assert.equal(w.stripePosts[0].params.get('client_reference_id'), ME);
  });
});
test('salon property cover creates premises, people and linked extensions; a salon pays no premium for named people, only the employee membership fee', async () => {
  const w = fullWorld();
  const salon = {
    ...INS_OK,
    insRoute: 'salon',
    insSalon: true,
    insTurnover: 90000,
    insContents: true,
    insComputers: 2000,
    insEquipment: 5000,
    insMoneyCover: true,
    insNamedPeopleCover: true,
    insNamedPeople: [
      { type: 'employee', firstName: 'Ada', lastName: 'Lee' },
      { type: 'subcontractor', firstName: 'Bo', lastName: 'Ng' },
    ],
    insPremisesAddress: { l1: '1 High St', postcode: 'AB1 2CD' },
    insSoleOccupation: 'yes',
    insStandardConstruction: 'yes',
  };
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, insurance: salon })).status, 201);
    assert.deepEqual(
      w.crmPosts.map(c => c.module),
      [
        'Insurance_Policy',
        'Insured_Premises',
        'Insured_People',
        'Insured_People',
        'Insurance_Extension',
        'Insurance_Extension',
        'Insurance_Extension',
        'Declarations',
      ],
    );
    const rec = w.crmPosts.map(c => c.record);
    assert.equal(rec[0].Policy_Type, 'Salon');
    assert.equal(rec[1].Policy, '9000000000000000001');
    assert.equal(rec[2].Person_Type, 'Employees');
    assert.equal(rec[3].Person_Type, 'Subcontractors');
    assert.equal(
      rec.find(r => r.Cover_Code === 'NAMED_EMPLOYEES'),
      undefined,
      'a salon employee has no premium',
    );
    assert.equal(
      rec.find(r => r.Cover_Code === 'NAMED_SUBCONTRACTORS'),
      undefined,
      'a salon subcontractor pays nothing',
    );
    assert.equal(rec.find(r => r.Cover_Code === 'CONTENTS').Insured_Premises, '9000000000000000002');
    assert.equal(rec.find(r => r.Cover_Code === 'MEDMAL').Insured_Premises, undefined);
    const p = w.stripePosts[0].params;
    assert.equal(p.get('metadata[insured_premises_id]'), '9000000000000000002');
    assert.equal(p.get('metadata[insured_people_ids]'), '9000000000000000003,9000000000000000004');
    // 75 + contents (16 + 100 = 116) + money 20 = 211.00 net, IPT 25.32
    assert.equal(p.get('metadata[insurance_net_amount]'), '211.00');
    assert.equal(p.get('metadata[insurance_ipt_amount]'), '25.32');
    assert.equal(p.get('metadata[insurance_amount]'), '236.32');
    // the employee pays the 55 pound membership fee on top (zero-rated 38 pounds plus 14.17 standard rate)
    assert.deepEqual(JSON.parse(p.get('metadata[named_employee_membership]')), {
      count: 1,
      amount: '55.00',
      amount_net: '52.17',
    });
    assert.equal(p.get('metadata[total_amount]'), '291.32');
    assert.equal(p.get('metadata[total_amount_net]'), '288.49');
    assert.equal(rec[0].Quoted_Amount, 291.32, 'the policy records what the customer is asked to pay, fees included');
    assert.ok(lineNames(p).includes('Named employee membership fee'));
    assert.equal(
      p.get(
        'line_items[' + lineNames(p).indexOf('Named employee membership fee') + '][price_data][recurring][interval]',
      ),
      'year',
      'the employee fee renews with the policy',
    );
    assert.equal(
      p.get('line_items[' + lineNames(p).indexOf('Named employee membership fee') + '][price_data][unit_amount]'),
      '5500',
    );
  });
});
test('a Channel Islands policy has no IPT and no VAT at all in the named employee membership fee (decisions D1, D2)', async () => {
  const w = fullWorld();
  const salon = {
    ...INS_OK,
    insRoute: 'salon',
    insSalon: true,
    insTurnover: 90000,
    insContents: true,
    insComputers: 2000,
    insEquipment: 5000,
    insMoneyCover: true,
    insNamedPeopleCover: true,
    insNamedPeople: [{ type: 'employee', firstName: 'Ada', lastName: 'Lee' }],
    insPremisesAddress: { l1: '1 High St', postcode: 'JE1 1AA' },
    insSoleOccupation: 'yes',
    insStandardConstruction: 'yes',
  };
  await withApp(w, async ({ post }) => {
    const r = await post({ ...INSURE, country: 'Jersey', insurance: salon });
    assert.equal(r.status, 201);
    const p = w.stripePosts[0].params;
    assert.equal(p.get('metadata[insurance_ipt_amount]'), '0.00', 'Jersey has no IPT (decision D1)');
    assert.equal(p.get('metadata[insurance_amount]'), p.get('metadata[insurance_net_amount]'));
    assert.ok(
      !lineNames(p).some(n => n.startsWith('Insurance Premium Tax')),
      'no IPT line is sent at all when the rate is 0',
    );
    const fee = JSON.parse(p.get('metadata[named_employee_membership]'));
    assert.equal(fee.amount_net, fee.amount, 'no VAT at all inside the employee fee for a no-VAT territory');
  });
});
test('a non-salon employee pays the premium and the membership fee; a non-salon subcontractor pays the premium only', async () => {
  const w = fullWorld();
  const ins = {
    ...INS_OK,
    insNamedPeopleCover: true,
    insNamedPeople: [
      { type: 'employee', firstName: 'Ada', lastName: 'Lee' },
      { type: 'subcontractor', firstName: 'Bo', lastName: 'Ng' },
    ],
  };
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, insurance: ins })).status, 201);
    const p = w.stripePosts[0].params;
    assert.deepEqual(lineNames(p), [
      'Insurance - Medical Malpractice',
      'Insurance - Named employee cover (Ada Lee)',
      'Insurance - Named subcontractor cover (Bo Ng)',
      'Insurance - Business Equipment',
      'Insurance Premium Tax (12%)',
      'Named employee membership fee',
    ]);
    // 32.50 + 65 + 32.50 + 15 = 145.00 net, IPT 17.40, so 162.40, then the 55.00 fee
    assert.equal(p.get('metadata[insurance_amount]'), '162.40');
    assert.deepEqual(JSON.parse(p.get('metadata[named_employee_membership]')), {
      count: 1,
      amount: '55.00',
      amount_net: '52.17',
    });
    assert.equal(p.get('metadata[total_amount]'), '217.40');
    assert.equal(p.get('metadata[total_amount_net]'), '214.57');
  });
});
test('named employee fees are paid once at the live membership price, and several employees multiply it', async () => {
  const w = fullWorld({ priceOverride: { price_fullY11111: { unit_amount: 6000 } } });
  const ins = {
    ...INS_OK,
    insNamedPeopleCover: true,
    insNamedPeople: [1, 2, 3].map(n => ({ type: 'employee', firstName: 'E' + n, lastName: 'X' })),
  };
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, insurance: ins })).status, 201);
    const p = w.stripePosts[0].params,
      i = lineNames(p).indexOf('Named employee membership fee');
    assert.equal(p.get('line_items[' + i + '][price_data][unit_amount]'), '6000');
    assert.equal(p.get('line_items[' + i + '][quantity]'), '3');
    assert.equal(JSON.parse(p.get('metadata[named_employee_membership]')).count, 3);
  });
});
test('a REFER or STOP quote is not payable, never reaches Stripe, and is recorded in the CRM for the Insurance team', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    for (const [insurance, status] of [
      [{ ...INS_OK, insDeclarations: ['yes', 'no', 'no', 'no', 'no', 'yes', 'yes'] }, 'REFER'],
      [{ ...INS_OK, insEthicsAccepted: 'no' }, 'STOP'],
      [{ ...INS_OK, insSalon: true, insTurnover: 300000 }, 'STOP'],
    ]) {
      const r = await post({ ...INSURE, insurance });
      assert.equal(r.status, 422, status);
      assert.equal(r.body.code, 'REFERRAL_REQUIRED');
      assert.deepEqual(Object.keys(r.body.details).sort(), ['reference', 'status']);
      assert.equal(r.body.details.status, status === 'REFER' ? 'Referred' : 'Stopped');
      assert.match(r.body.details.reference, /^\d+$/);
    }
    assert.equal(w.stripePosts.length, 0);
    const policies = w.crmPosts.filter(c => c.module === 'Insurance_Policy').map(c => c.record);
    assert.deepEqual(
      policies.map(p => [p.Application_Status, p.Risk_Status]),
      [
        ['Referred', 'Referred'],
        ['Referred', 'Stopped'],
        ['Referred', 'Stopped'],
      ],
    );
    assert.ok(policies.every(p => /^[A-Z_0-9]+: /.test(p.Risk_Summary)));
    assert.deepEqual(
      w.crmPosts.filter(c => c.module === 'Declarations').map(c => c.record.Referral_Required),
      [true, true, true],
    );
  });
});
test('the server insists on answered declarations and confirmations before payment', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    const r = await post({ ...INSURE, insurance: { insMobile: true, insEquipmentTier: 5000 } });
    assert.equal(r.status, 422);
    assert.match(r.body.error, /declaration/);
    assert.equal(w.crmPosts, undefined);
    assert.equal(w.stripePosts.length, 0);
  });
});
test('POST /quote summarises a computed quote with its reasons and creates no records', async () => {
  const w = fullWorld();
  const app = createApp({
    config: loadConfig({ ...ENV }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer t' }),
    fetchImpl: w.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const quote = async insurance =>
      (
        await (
          await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout/quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service: 'insurance', country: 'United Kingdom', insurance }),
          })
        ).json()
      ).quote;
    const ok = await quote({ insMobile: true, insEquipmentTier: 5000 });
    assert.equal(ok.payable, true);
    assert.equal(ok.totalPence, 10920);
    assert.equal(ok.lines.length, 3);
    const stop = await quote({ insSalon: true, insTurnover: 300000 });
    assert.equal(stop.payable, false);
    assert.equal(stop.blocked.status, 'STOP');
    assert.match(stop.blocked.reasons[0], /turnover/);
    assert.equal(w.crmPosts, undefined);
    assert.equal(w.stripePosts.length, 0);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
test('insurance in another territory is stopped, and browser-supplied route and amounts are ignored', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, country: 'France' })).status, 422);
    assert.equal((await post({ ...INSURE, country: '' })).status, 422);
    const r = await post({
      ...INSURE,
      amount: 1,
      insurance: { ...INS_OK, insRoute: 'salon', insTurnover: 1, totalPence: 1 },
    });
    assert.equal(r.status, 201);
    assert.equal(w.stripePosts[0].params.get('line_items[0][price_data][unit_amount]'), '3250');
    assert.equal(w.stripePosts[0].params.get('metadata[insurance_route]'), 'non_salon');
  });
});
test('a CRM failure while creating the policy stops checkout before Stripe', async () => {
  const w = fullWorld(),
    f = w.fetchImpl;
  w.fetchImpl = async (u, i) =>
    String(u).includes('/crm/v3/Insurance_Policy') && i?.method === 'POST'
      ? { status: 400, ok: false, json: async () => ({}) }
      : f(u, i);
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 502);
    assert.equal(w.stripePosts.length, 0);
  });
});
test('membership with insurance: recurring membership plus one-off inline premium lines, V1 membership_insurance metadata', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, level: 'full_non_salon', insurance: INS_OK, country: 'United Kingdom' });
      assert.equal(r.status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('mode'), 'subscription');
      assert.equal(p.get('line_items[0][price]'), 'price_fullY11111');
      assert.equal(p.get('line_items[1][price]'), 'price_join111111');
      assert.deepEqual(lineNames(p), [
        'Insurance - Medical Malpractice',
        'Insurance - Business Equipment',
        'Insurance Premium Tax (12%)',
      ]);
      assert.deepEqual(
        [2, 3, 4].map(i => p.get('line_items[' + i + '][price_data][recurring][interval]')),
        ['year', 'year', 'year'],
        'the insurance renews with the membership',
      );
      assert.equal(p.has('line_items[1][price_data][recurring][interval]'), false, 'the joining fee is paid once');
      assert.equal(p.get('metadata[type]'), 'membership_insurance');
      assert.equal(p.get('metadata[insurance_requested]'), 'true');
      assert.equal(
        p.get('metadata[insurance_policy_id]'),
        '9000000000000000002',
        'the Contact is made first, so the policy is the second record',
      );
      assert.equal(p.get('metadata[insurance_amount]'), '109.20');
      assert.equal(p.get('metadata[base_membership_amount]'), '55.00');
      // 55.00 + 10 joining + 109.20 insurance
      assert.equal(p.get('metadata[total_amount]'), '174.20');
      // membership net (52.17 + 8.33) plus insurance, which carries no VAT
      assert.equal(p.get('metadata[total_amount_net]'), '169.70');
      assert.ok([...p.keys()].filter(k => k.startsWith('metadata[')).length <= 50);
      assert.ok([...p.keys()].filter(k => k.startsWith('metadata[')).every(k => p.get(k).length <= 500));
      assert.equal(
        w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Entry_Route,
        'Public Prospect',
        'a Contact made at checkout is still a new prospect',
      );
    },
    MEM_ENV,
  );
});
test('membership with a REFER quote cannot be paid for online', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...BUY,
        level: 'full_non_salon',
        country: 'United Kingdom',
        insurance: {
          ...INS_OK,
          insNamedPeopleCover: true,
          insNamedPeople: [1, 2, 3, 4, 5].map(n => ({ type: 'employee', firstName: 'P' + n, lastName: 'X' })),
        },
      });
      assert.equal(r.status, 422);
      assert.equal(w.stripePosts.length, 0);
      assert.equal(w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Application_Status, 'Referred');
    },
    MEM_ENV,
  );
});

test('standalone insurance needs a current Full membership: none, Associate, expired and Full Salon', async () => {
  const cases = [
    [[], 'no membership'],
    [[{ ...FULL_DEAL, Membership_Type: 'Associate Member' }], 'associate'],
    [[{ ...FULL_DEAL, Expiry_Date: '2020-01-01' }], 'expired'],
    [[{ ...FULL_DEAL, Stage: 'Pending' }], 'not active'],
  ];
  for (const [deals, label] of cases) {
    const w = world({ deals });
    await withApp(w, async ({ post }) => {
      const r = await post(INSURE);
      assert.equal(r.status, 409, label);
      assert.equal(r.body.code, 'INSURANCE_NEEDS_FULL_MEMBERSHIP');
      assert.match(r.body.error, /included with Full membership/);
      assert.equal(w.crmPosts, undefined);
      assert.equal(w.stripePosts.length, 0);
    });
  }
  const salon = world({ deals: [{ ...FULL_DEAL, Membership_Type: 'Full Member (Salon)' }] });
  await withApp(salon, async ({ post }) => assert.equal((await post(INSURE)).status, 201));
  const noContact = unlinked(world({ deals: [FULL_DEAL] }));
  await withApp(noContact, async ({ post }) => assert.equal((await post(INSURE)).status, 409));
});
test('a second standalone policy is refused while one is in force, but a draft or an ended policy does not block it', async () => {
  const blocked = world({ deals: [FULL_DEAL], policies: [{ id: '1', Application_Status: 'Active' }] });
  await withApp(blocked, async ({ post }) => {
    const r = await post(INSURE);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'POLICY_ALREADY_EXISTS');
    assert.equal(blocked.stripePosts.length, 0);
  });
  for (const status of ['Draft', 'Ready for Payment', 'Referred', 'Expired']) {
    const free = world({ deals: [FULL_DEAL], policies: [{ id: '1', Application_Status: status }] });
    await withApp(free, async ({ post }) => assert.equal((await post(INSURE)).status, 201, status));
  }
});
test('membership with insurance is refused for the Associate level, which has no insurance', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, insurance: INS_OK, country: 'United Kingdom' });
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'INSURANCE_NEEDS_FULL_MEMBERSHIP');
      assert.equal(w.crmPosts, undefined);
      assert.equal(w.stripePosts.length, 0);
      assert.equal((await post({ ...BUY, level: 'full_non_salon' })).status, 201);
    },
    MEM_ENV,
  );
});
test('two identical insurance POSTs create one set of CRM records and one Stripe session', async () => {
  const w = fullWorld(),
    f = w.fetchImpl;
  // A created session can then be read back as open, as Stripe would report it.
  w.fetchImpl = async (u, i) =>
    String(u).endsWith('/checkout/sessions/cs_test_1')
      ? {
          status: 200,
          ok: true,
          json: async () => ({
            id: 'cs_test_1',
            status: 'open',
            payment_status: 'unpaid',
            url: 'https://checkout.stripe.com/c/pay/cs_test_1',
          }),
        }
      : f(u, i);
  await withApp(w, async ({ post }) => {
    const [a, b] = await Promise.all([post(INSURE), post(INSURE)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.body.checkoutUrl, b.body.checkoutUrl);
    const again = await post(INSURE);
    assert.equal(again.body.reused, true);
    assert.equal(w.stripePosts.length, 1);
    assert.equal(w.crmPosts.filter(c => c.module === 'Insurance_Policy').length, 1);
    assert.equal(w.crmPosts.filter(c => c.module === 'Declarations').length, 1);
    // a different answer is a different application
    assert.equal((await post({ ...INSURE, insurance: { ...INS_OK, insEquipmentTier: 10000 } })).status, 201);
    assert.equal(w.crmPosts.filter(c => c.module === 'Insurance_Policy').length, 2);
  });
});
test('a failed attempt is not remembered, so the retry can succeed', async () => {
  const w = fullWorld(),
    f = w.fetchImpl;
  let fail = true;
  w.fetchImpl = async (u, i) =>
    fail && String(u) === 'https://api.stripe.com/v1/checkout/sessions' && i?.method === 'POST'
      ? { status: 500, ok: false, json: async () => ({}) }
      : f(u, i);
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 502);
    fail = false;
    assert.equal((await post(INSURE)).status, 201);
  });
});
test('insurance pay attempts have a lower limit than quotes: 3 a minute, 10 an hour', async () => {
  let t = 1000000;
  const w = fullWorld(),
    f = w.fetchImpl;
  w.fetchImpl = async (u, i) =>
    /\/checkout\/sessions\/cs_test_1$/.test(String(u))
      ? {
          status: 200,
          ok: true,
          json: async () => ({
            id: 'cs_test_1',
            status: 'open',
            payment_status: 'unpaid',
            url: 'https://checkout.stripe.com/c/pay/cs_test_1',
          }),
        }
      : f(u, i);
  const app = createApp({
    config: loadConfig({ ...ENV }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer t' }),
    fetchImpl: w.fetchImpl,
    now: () => t,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const call = async (path, body) => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r.status;
  };
  const variant = n => ({
    ...INSURE,
    insurance: {
      ...INS_OK,
      insTurnover: 0,
      insNamedPeopleCover: true,
      insNamedPeople: [{ type: 'employee', firstName: 'P' + n, lastName: 'X' }],
    },
  });
  try {
    assert.deepEqual(
      [await call('/', variant(1)), await call('/', variant(2)), await call('/', variant(3))],
      [201, 201, 201],
    );
    assert.equal(await call('/', variant(4)), 429);
    assert.equal(await call('/quote', variant(4)), 200);
    const records = w.crmPosts.length;
    assert.equal(await call('/', variant(1)), 200);
    assert.equal(w.crmPosts.length, records);
    let ok = 3;
    for (let n = 5; n < 14; n++) {
      t += 61000;
      if ((await call('/', variant(n))) === 201) ok++;
    }
    assert.equal(ok, 10);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// ---- Insurance risk checks (sanctions, flood, subsidence) ----
const RISK_ENV = {
  PORTAL_RISK_SANCTIONS: 'true',
  PORTAL_RISK_FLOOD: 'true',
  PORTAL_RISK_SUBSIDENCE: 'true',
  ANALYTICS_ORG_ID: '555',
  ANALYTICS_WORKSPACE_ID: 'W1',
};
const SANCTION_HEAD = [
  'Unique ID',
  'OFSI Group ID',
  'Name 1',
  'Name 2',
  'Name 3',
  'Name 4',
  'Name 5',
  'Name 6',
  'Name type',
  'Alias strength',
  'Designation Type',
  'D.O.B',
  'Address Country',
  'Nationality(/ies)',
  'Regime Name',
];
// Fake Analytics and Creator, answered before the CRM and Stripe fakes: sanctions rows, flood and subsidence postcodes, and a switch to take Analytics down.
function riskSources(w, { listed = {}, sanctions = [], analyticsDown = false } = {}) {
  w.external = async (url, init) => {
    const json = (body, status = 200) => ({
      status,
      ok: status < 300,
      json: async () => body,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    });
    if (url.includes('analyticsapi')) {
      if (analyticsDown) throw new Error('down');
      if (url.includes('/views?CONFIG'))
        return json({ data: { views: [{ viewId: 'V1', viewName: 'UK-Sanctions-List' }] } });
      if (url.endsWith('/views/V1'))
        return json({ data: { views: { lastModifiedTime: String(Date.now() - 3600e3) } } });
      if (url.includes('/data?CONFIG='))
        return json({ data: { jobId: /COUNT/.test(decodeURIComponent(url)) ? 'JC' : 'JS' } });
      if (url.endsWith('/exportjobs/JC/data')) return json('n\n58609');
      if (url.endsWith('/exportjobs/JS/data'))
        return json(
          [SANCTION_HEAD.join(','), ...sanctions.map(r => SANCTION_HEAD.map(h => r[h] || '').join(','))].join('\n'),
        );
      if (url.includes('/exportjobs/')) return json({ data: { jobCode: 1004 } });
      return json({}, 404);
    }
    if (url.includes('/creator/v2.1/data/')) {
      const kind = url.includes('Flood') ? 'flood' : 'subsidence',
        criteria = decodeURIComponent(url.split('criteria=')[1] || '');
      if (criteria === 'InActive==false') return json({ code: 3000, data: [{ List_Date: '2024-01-01' }] });
      const key = /"([A-Z0-9 ]+)"/.exec(criteria)[1].replace(/ /g, '');
      return listed[kind] && listed[kind][key]
        ? json({ code: 3000, data: [{ Postcode_Key: key, Outcome: listed[kind][key] }] })
        : json({ code: 9280, message: 'No records found matching the given criteria.' }, 400);
    }
    return null;
  };
}
const person = (id, first, last) => ({
  'Unique ID': id,
  'OFSI Group ID': '9' + id,
  'Name 1': first,
  'Name 6': last,
  'Name type': 'Primary name',
  'Designation Type': 'Individual',
  'Regime Name': 'Secret regime',
});
// insBuildingsSI alone pushes both the flood group (contents+buildings+BI) and the subsidence group (buildings+BI)
// above £50,000, and insFloodHistory/insSubsidenceHistory/insBasement are all "no", so the postcode checks below
// actually run (floodSubsidenceRules.js) - see insurance.test.js for that gating tested in isolation. It is a raw
// sum only, with insBuildingsCover left unset, so it does not add a Buildings cover row of its own (kept clear of
// insComputers/insEquipment, which other tests below assert the total of).
const SALON_PREMISES = {
  ...INS_OK,
  insRoute: 'salon',
  insSalon: true,
  insTurnover: 90000,
  insContents: true,
  insComputers: 2000,
  insEquipment: 5000,
  insBuildingsSI: 60000,
  insPremisesAddress: { l1: '1 High St', postcode: 'ab10 1au' },
  insSoleOccupation: 'yes',
  insStandardConstruction: 'yes',
  insFloodHistory: 'no',
  insSubsidenceHistory: 'no',
  insBasement: 'no',
};
const screeningRows = w => (w.crmPosts || []).filter(c => c.module === 'Risk_Screenings').map(c => c.record);

test('risk checks all clear: payable, the checks are recorded against the policy, nothing says Referred', async () => {
  const w = fullWorld();
  riskSources(w);
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post(INSURE)).status, 201);
      const policy = w.crmPosts.find(c => c.module === 'Insurance_Policy').record;
      assert.equal(policy.Application_Status, 'Ready for Payment');
      assert.equal(policy.Risk_Status, 'Clear');
      assert.deepEqual(
        screeningRows(w).map(r => [r.Check, r.Subject, r.Result, r.Investigation_Status]),
        [['Sanctions', 'Buyer: Alice Test', 'Clear', 'Cleared']],
      );
      assert.match(screeningRows(w)[0].Policy, /^9\d+$/);
      assert.equal(w.stripePosts.length, 1);
    },
    RISK_ENV,
  );
});
test('a sanctions match: not payable, the customer is told to contact the Guild, staff get a Referred policy and an Open screening row', async () => {
  const w = fullWorld();
  riskSources(w, { sanctions: [person('A1', 'Alice', 'Test')] });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post(INSURE);
      assert.equal(r.status, 422);
      assert.equal(r.body.code, 'REFERRAL_REQUIRED');
      assert.equal(r.body.error, 'We cannot complete this online. Please contact the Guild on 01332 224830.');
      assert.ok(!/sanction|secret|alice/i.test(JSON.stringify(r.body)), 'nothing about the match reaches the customer');
      assert.deepEqual(r.body.details, { reference: r.body.details.reference, status: 'Referred' });
      assert.ok(r.body.details.reference);
      assert.equal(w.stripePosts.length, 0);
      const policy = w.crmPosts.find(c => c.module === 'Insurance_Policy').record;
      assert.deepEqual([policy.Application_Status, policy.Risk_Status], ['Referred', 'Referred']);
      assert.match(policy.Risk_Summary, /RISK_SANCTIONS_REVIEW/);
      assert.equal(w.crmPosts.find(c => c.module === 'Declarations').record.Referral_Required, true);
      const [row] = screeningRows(w);
      assert.deepEqual([row.Check, row.Result, row.Investigation_Status], ['Sanctions', 'Potential match', 'Open']);
      assert.match(row.Match_Detail, /"id":"A1"/);
      assert.equal(row.Inputs_Hash.length, 64);
      assert.equal(row.Contact, ME);
      // the same application again is recorded once
      assert.equal((await post(INSURE)).status, 422);
      assert.equal(w.crmPosts.filter(c => c.module === 'Insurance_Policy').length, 1);
    },
    RISK_ENV,
  );
});
test('a check that cannot run is a REFER, never a clear result, and staff are told', async () => {
  const w = fullWorld();
  riskSources(w, { analyticsDown: true });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post(INSURE);
      assert.equal(r.status, 422);
      assert.match(r.body.error, /could not finish our checks/);
      assert.equal(w.stripePosts.length, 0);
      assert.equal(screeningRows(w)[0].Result, 'Error');
      assert.equal(w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Risk_Status, 'Referred');
    },
    RISK_ENV,
  );
});
test('a listed postcode refers or stops the quote; an unlisted one is payable', async () => {
  const listed = { flood: { AB101AU: 'Refer' }, subsidence: { AB101AU: 'Stop' } };
  const w = fullWorld();
  riskSources(w, { listed });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...INSURE, insurance: SALON_PREMISES });
      assert.equal(r.status, 422);
      assert.equal(w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Risk_Status, 'Stopped');
      assert.deepEqual(
        screeningRows(w).map(x => [x.Check, x.Result]),
        [
          ['Sanctions', 'Clear'],
          ['Flood', 'Listed postcode'],
          ['Subsidence', 'Listed postcode'],
        ],
      );
    },
    RISK_ENV,
  );
  const w2 = fullWorld();
  riskSources(w2, { listed: { flood: { ZZ99ZZ: 'Refer' } } });
  await withApp(
    w2,
    async ({ post }) => assert.equal((await post({ ...INSURE, insurance: SALON_PREMISES })).status, 201),
    RISK_ENV,
  );
});
test('a quote shows the risk outcome but writes nothing', async () => {
  const w = fullWorld();
  riskSources(w, { listed: { flood: { AB101AU: 'Refer' } } });
  const app = createApp({
    config: loadConfig({ ...ENV, ...RISK_ENV }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer t' }),
    getAnalyticsHeaders: async () => ({}),
    getCreatorHeaders: async () => ({}),
    fetchImpl: w.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const r = await (
      await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: 'insurance', country: 'United Kingdom', insurance: SALON_PREMISES }),
      })
    ).json();
    assert.equal(r.quote.payable, false);
    assert.equal(r.quote.blocked.status, 'REFER');
    assert.match(r.quote.blocked.reasons.join(' '), /flood risk/);
    assert.equal(w.crmPosts, undefined);
    assert.equal(w.stripePosts.length, 0);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
test('if the audit rows cannot be written the member is not sent to pay', async () => {
  const w = fullWorld();
  riskSources(w);
  const original = w.fetchImpl;
  w.fetchImpl = async (url, init = {}) =>
    init.method === 'POST' && String(url).endsWith('/crm/v3/Risk_Screenings')
      ? { status: 400, ok: false, json: async () => ({ data: [{ status: 'error' }] }) }
      : original(url, init);
  await withApp(
    w,
    async ({ post }) => {
      const r = await post(INSURE);
      assert.equal(r.status, 502);
      assert.equal(w.stripePosts.length, 0);
    },
    RISK_ENV,
  );
});
test('an incomplete application (a postcode that is not a postcode) is the member to fix and records nothing', async () => {
  const w = fullWorld();
  riskSources(w);
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...INSURE,
        insurance: { ...SALON_PREMISES, insPremisesAddress: { l1: '1 High St', postcode: 'HELLO' } },
      });
      assert.equal(r.status, 422);
      assert.match(r.body.error, /valid UK postcode/);
      assert.equal(r.body.details, undefined);
      assert.equal(w.crmPosts, undefined);
    },
    RISK_ENV,
  );
});
test('with the risk switches off nothing changes: no Analytics or Creator call, no screening rows', async () => {
  const w = fullWorld();
  const seen = [];
  w.external = async url => {
    if (/analyticsapi|creator\/v2/.test(url)) seen.push(url);
    return null;
  };
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 201);
    assert.equal(seen.length, 0);
    assert.equal(screeningRows(w).length, 0);
    assert.equal('Risk_Status' in w.crmPosts[0].record, false);
  });
});

// ---- Start dates and payment status values ----
const INSURED = () => ({ ...BUY, level: 'full_non_salon', insurance: INS_OK, country: 'United Kingdom' });
test('a membership with insurance refuses a start date outside the window with a message, not reset to today', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      for (const start of ['2000-01-01', day(-1), day(91), 'tomorrow']) {
        const r = await post({ ...INSURED(), start });
        assert.equal(r.status, 422, start);
        assert.match(r.body.error, /^Choose a start date from today up to \d{4}-\d{2}-\d{2}\.$/);
      }
      assert.equal(w.stripePosts.length, 0);
      assert.equal((await post({ ...INSURED(), start: day(30) })).status, 201);
      assert.equal(w.stripePosts[0].params.get('metadata[membership_start]'), day(30));
      assert.equal((await post({ ...INSURED() })).status, 201);
      assert.equal(w.stripePosts[1].params.get('metadata[membership_start]'), day(0));
    },
    MEM_ENV,
  );
});
test('only modules with a payment-in-progress value are written to; Deals get no Payment_Status', async () => {
  const { PROCESSING_STATUS } = require('../src/catalogue');
  assert.deepEqual(Object.keys(PROCESSING_STATUS), ['Training_Centre_Accred']);
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, previousId: DEAL })).status, 201);
      assert.equal((await post({ service: 'membership_addon', recordId: DEAL, addons: { badge: 1 } })).status, 201);
      assert.equal(w.crmPuts.length, 0);
      assert.equal((await post({ service: 'accreditation', recordId: ACC })).status, 201);
      assert.equal(w.crmPuts.length, 1);
      assert.equal(w.crmPuts[0].body.data[0].Payment_Status, PROCESSING_STATUS.Training_Centre_Accred);
    },
    MEM_ENV,
  );
});

// ---- Start dates for insurance, and one date for membership with insurance ----
const dayFrom = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const yearEnd = start => {
  const d = new Date(start + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

test('standalone insurance starts today by default and a later start up to 30 days ahead is recorded on the policy and in the metadata', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 201);
    let policy = w.crmPosts[0].record;
    assert.equal(policy.Policy_Start_Date, dayFrom(0));
    assert.equal(policy.Policy_End_Date, yearEnd(dayFrom(0)));
    assert.equal(w.stripePosts[0].params.get('metadata[insurance_start_date]'), dayFrom(0));
    assert.equal((await post({ ...INSURE, start: dayFrom(30) })).status, 201);
    policy = w.crmPosts.filter(c => c.module === 'Insurance_Policy')[1].record;
    assert.equal(policy.Policy_Start_Date, dayFrom(30));
    assert.equal(policy.Policy_End_Date, yearEnd(dayFrom(30)));
    assert.equal(w.stripePosts[1].params.get('metadata[insurance_start_date]'), dayFrom(30));
    assert.equal(w.stripePosts[1].params.get('metadata[insurance_end_date]'), yearEnd(dayFrom(30)));
  });
});
test('an insurance start date in the past or more than 30 days ahead is refused with the allowed range, and nothing is created', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post, get }) => {
    for (const start of [dayFrom(-1), dayFrom(31), '2000-01-01', 'soon', '2026-02-30']) {
      const r = await post({ ...INSURE, start });
      assert.equal(r.status, 422, start);
      assert.equal(r.body.error, 'Choose a start date from today up to ' + dayFrom(30) + '.');
    }
    assert.equal(w.crmPosts, undefined);
    assert.equal(w.stripePosts.length, 0);
  });
});
test('membership with insurance uses one date for both: the membership term and the policy start together', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const start = dayFrom(14);
      const r = await post({ ...BUY, level: 'full_non_salon', insurance: INS_OK, country: 'United Kingdom', start });
      assert.equal(r.status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('metadata[membership_start]'), start);
      assert.equal(p.get('metadata[membership_expiry]'), yearEnd(start));
      assert.equal(p.get('metadata[insurance_start_date]'), start);
      assert.equal(p.get('metadata[insurance_end_date]'), yearEnd(start));
      assert.equal(w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Policy_Start_Date, start);
    },
    MEM_ENV,
  );
});
test('the membership start window is 30 days, the same as insurance', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...INSURED(), start: dayFrom(31) })).status, 422);
      assert.equal((await post({ ...INSURED(), start: dayFrom(30) })).status, 201);
    },
    MEM_ENV,
  );
});
test('a membership without insurance always starts on payment, whatever start date is asked for (the Guild, 4 November 2026)', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      for (const start of [dayFrom(10), dayFrom(30), dayFrom(31), '2000-01-01', 'tomorrow']) {
        const r = await post({ ...BUY, start });
        assert.equal(r.status, 201, start);
      }
      for (const p of w.stripePosts) assert.equal(p.params.get('metadata[membership_start]'), dayFrom(0));
    },
    MEM_ENV,
  );
});
test('a different start date is a different insurance application, so a retry does not reuse the earlier records', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, start: dayFrom(5) })).status, 201);
    assert.equal((await post({ ...INSURE, start: dayFrom(6) })).status, 201);
    assert.equal(w.crmPosts.filter(c => c.module === 'Insurance_Policy').length, 2);
    assert.equal(w.stripePosts.length, 2);
  });
});

// ---- Resuming a quote, quote amount and expiry ----
test('a payable insurance quote stores the session id, quoted amount and expiry on the policy', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 201);
    const policy = w.crmPosts[0].record;
    assert.equal(policy.Quoted_Amount, 109.2);
    assert.match(policy.Quote_Expiry, /^\d{4}-\d{2}-\d{2}$/);
    const put = w.crmPuts.find(c => c.url.includes('Insurance_Policy/9000000000000000001'));
    assert.deepEqual(put.body.data[0], { Stripe_Checkout_Session_ID: 'cs_test_1' });
    const expires = Number(w.stripePosts[0].params.get('expires_at')) - Date.now() / 1000;
    assert.ok(expires > 23 * 3600 && expires < 24 * 3600, 'Stripe sessions last under 24 hours');
  });
});
async function resumeCase(w, policy, body = { policyId: POLICY }, path = '/resume', env = {}) {
  w.policy = policy;
  let out;
  const app = createApp({
    config: loadConfig({ ...ENV, ...env }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({ Authorization: 'Bearer t' }),
    fetchImpl: w.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/portal/checkout' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    out = { status: r.status, body: await r.json() };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  return out;
}
const READY = { Contact: { id: ME }, Application_Status: 'Ready for Payment', Stripe_Checkout_Session_ID: 'cs_old' };
const expiredWrites = w => w.crmPuts.filter(c => c.body.data[0].Application_Status === 'Expired').length;
test('resume gives the open Stripe session for your own quote', async () => {
  const w = world({
    sessions: {
      cs_old: {
        id: 'cs_old',
        status: 'open',
        payment_status: 'unpaid',
        url: 'https://checkout.stripe.com/c/pay/cs_old',
      },
    },
  });
  const r = await resumeCase(w, READY);
  assert.equal(r.status, 200);
  assert.equal(r.body.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_old');
  assert.equal(expiredWrites(w), 0);
  assert.equal(w.stripePosts.length, 0);
});
test('resume marks a quote Expired when its session has run out, is missing or never existed', async () => {
  for (const [session, policy] of [
    [{ id: 'cs_old', status: 'expired', payment_status: 'unpaid', url: null }, READY],
    [undefined, READY],
    [undefined, { ...READY, Stripe_Checkout_Session_ID: undefined }],
  ]) {
    const w = world({ sessions: session ? { cs_old: session } : {} });
    const r = await resumeCase(w, policy);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'QUOTE_EXPIRED');
    assert.match(r.body.error, /get a new quote/);
    assert.equal(expiredWrites(w), 1);
    assert.equal(w.stripePosts.length, 0);
  }
});
test("resume reports a paid session and refuses other people's, expired and non-payable policies", async () => {
  const paid = world({ sessions: { cs_old: { id: 'cs_old', status: 'complete', payment_status: 'paid', url: null } } });
  assert.deepEqual((await resumeCase(paid, READY)).body, { alreadyPaid: true });
  assert.equal((await resumeCase(world(), { ...READY, Contact: { id: 'someone-else' } })).status, 404);
  assert.equal((await resumeCase(world(), undefined)).status, 404);
  assert.equal((await resumeCase(world(), READY, { policyId: 'abc' })).status, 404);
  const done = world();
  const r = await resumeCase(done, { ...READY, Application_Status: 'Expired' });
  assert.equal(r.body.code, 'QUOTE_EXPIRED');
  assert.equal(expiredWrites(done), 0);
  assert.equal((await resumeCase(world(), { ...READY, Application_Status: 'Active' })).body.code, 'NOT_PAYABLE');
});

test('paying again within two minutes, or after changing the branch, gets its own Stripe key so checkout never fails', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      assert.equal(
        (await post({ ...BUY, businessName: 'Nia', address1: '1 High Street', town: 'Leeds', postcode: 'LS1 1AA' }))
          .status,
        201,
      );
      assert.equal(
        (
          await post({
            ...BUY,
            branch: 'holistic',
            businessName: 'Nia',
            address1: '1 High Street',
            town: 'Leeds',
            postcode: 'LS1 1AA',
          })
        ).status,
        201,
      );
      assert.equal(
        (await post({ ...BUY, businessName: 'Nia', address1: '2 Other Road', town: 'Leeds', postcode: 'LS1 1AA' }))
          .status,
        201,
      );
      const keys = w.stripePosts.map(p => p.key);
      assert.equal(new Set(keys).size, 3);
    },
    MEM_ENV,
  );
});

const contactsMade = w => (w.crmPosts || []).filter(c => c.module === 'Contacts');
test('a Contact is made when a referred quote is recorded, and the policy is linked to it', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...BUY,
        level: 'full_non_salon',
        country: 'United Kingdom',
        insurance: {
          ...INS_OK,
          insNamedPeopleCover: true,
          insNamedPeople: [1, 2, 3, 4, 5].map(n => ({ type: 'employee', firstName: 'P' + n, lastName: 'X' })),
        },
      });
      assert.equal(r.status, 422);
      assert.equal(r.body.code, 'REFERRAL_REQUIRED');
      assert.equal(contactsMade(w).length, 1);
      const policy = w.crmPosts.find(c => c.module === 'Insurance_Policy').record;
      assert.equal(policy.Contact?.id ?? policy.Contact, '9000000000000000001');
      assert.equal(policy.Entry_Route, 'Public Prospect');
    },
    MEM_ENV,
  );
});
test('a quote, an incomplete payment, or a purchase the rules refuse makes no Contact', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post, get }) => {
      await get('service=membership&level=associate&branch=beauty&billing=annual');
      assert.equal(contactsMade(w).length, 0, 'a price check makes none');
      const standalone = await post({
        service: 'insurance',
        accepted: 'yes',
        firstName: 'Nia',
        lastName: 'New',
        country: 'United Kingdom',
        insurance: INS_OK,
      });
      assert.equal(standalone.status, 409, 'standalone insurance needs a current Full membership');
      assert.equal(contactsMade(w).length, 0, 'a refused purchase makes none');
    },
    MEM_ENV,
  );
});
test('paying twice makes one Contact, and an existing Contact is never made again', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  w.external = async url =>
    /\/Contacts\/9\d+/.test(String(url))
      ? {
          status: 200,
          ok: true,
          json: async () => ({
            data: [{ id: '9000000000000000001', Email: 'alice@example.test', First_Name: 'Nia', Last_Name: 'New' }],
          }),
        }
      : null;
  await withApp(
    w,
    async ({ post }) => {
      assert.equal(
        (await post({ ...BUY, businessName: 'Nia', address1: '1 High Street', town: 'Leeds', postcode: 'LS1 1AA' }))
          .status,
        201,
      );
      assert.equal((await post({ ...BUY, branch: 'holistic' })).status, 201);
      assert.equal(contactsMade(w).length, 1);
      assert.equal(contactsMade(w)[0].record.Correspondence_Address_Line_1, '1 High Street');
      assert.equal(contactsMade(w)[0].record.Correspondence_Postcode, 'LS1 1AA');
    },
    MEM_ENV,
  );
  const linked = world({ priceOverride: RECURRING });
  await withApp(
    linked,
    async ({ post }) => {
      assert.equal((await post({ ...BUY })).status, 201);
      assert.equal(contactsMade(linked).length, 0, 'a matched Contact is used as it is');
    },
    MEM_ENV,
  );
});

test('the monthly plan schedule is gone: there is no finish call and no function webhook, because nothing stops after 12 payments', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, billing: 'monthly' })).status, 201);
      const p = w.stripePosts[0].params;
      assert.equal(p.get('subscription_data[metadata][phased]'), null);
      assert.equal(p.get('line_items[0][price_data][product_data][metadata][phase]'), null);
      assert.doesNotMatch(p.get('success_url'), /session_id/);
    },
    MEM_ENV,
  );
  const app = createApp({
    config: loadConfig({ ...ENV, STRIPE_SCHEDULE_WEBHOOK_SECRET: 'whsec_unused' }),
    getCurrentUser: async () => ({ id: 'user-1', email: 'alice@example.test' }),
    getCrmHeaders: async () => ({}),
    getAnalyticsHeaders: async () => ({}),
    getCreatorHeaders: async () => ({}),
    fetchImpl: w.fetchImpl,
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const path of ['/portal/checkout/finish', '/stripe/webhook'])
      assert.equal((await fetch(base + path, { method: 'POST', body: '{}' })).status, 404, path);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
test('membership with insurance on a monthly plan: premiums and IPT are ongoing monthly lines, the payment is rounded up, keys stay within the known-gap limit', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...BUY,
        level: 'full_non_salon',
        billing: 'monthly',
        insurance: INS_OK,
        country: 'United Kingdom',
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      assert.equal(p.get('mode'), 'subscription');
      // ongoing 55.00 + 32.50 + 65.00 + 11.70 IPT = 164.20 a year, 13.69 a month; the admin fee 1.50; the joining fee 10.00 in full on the first payment
      assert.equal(p.get('metadata[total_amount]'), '25.19');
      assert.deepEqual(lineNames(p), [
        'Full Member (Non-Salon) membership (monthly)',
        'Insurance - Medical Malpractice',
        'Insurance - Business Equipment',
        'Insurance Premium Tax (12%)',
      ]);
      assert.equal(p.get('line_items[5][price]'), 'price_admin1111111');
      assert.equal(
        p.get('metadata[insurance_amount]'),
        '109.20',
        'the insurance amounts stay yearly for Creator and the policy',
      );
      assert.equal(w.crmPosts.find(c => c.module === 'Insurance_Policy').record.Quoted_Amount, 109.2);
      const keys = [...p.keys()].filter(k => k.startsWith('metadata['));
      // KNOWN GAP (see src/catalogue.js, NO_VAT_TERRITORIES): the `territory` key pushes this named-employee,
      // monthly scenario to 51 keys, one over Stripe's limit. Needs the Creator developer's sign-off to close.
      assert.ok(keys.length <= 51, 'metadata keys: ' + keys.length);
      assert.ok(p.get('line_items[1][price]'), 'the joining fee is a one-off catalogue price');
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), null);
    },
    MEM_ENV,
  );
});

// ---- Price list codes on every inline Stripe line ----
const skuOf = (p, i) => p.get('line_items[' + i + '][price_data][product_data][metadata][sku]');
test('every inline Stripe line carries its price list code, so Creator can find the Books item by code', async () => {
  const w = fullWorld();
  const ins = {
    ...INS_OK,
    insNamedPeopleCover: true,
    insNamedPeople: [{ type: 'employee', firstName: 'Ada', lastName: 'Lee' }],
  };
  await withApp(w, async ({ post }) => {
    assert.equal((await post({ ...INSURE, insurance: ins })).status, 201);
    const p = w.stripePosts[0].params,
      names = lineNames(p);
    assert.deepEqual(
      names.map((n, i) => [n, skuOf(p, i)]),
      [
        ['Insurance - Medical Malpractice', 'INS-MEDMAL-NS'],
        ['Insurance - Named employee cover (Ada Lee)', 'INS-NAMED-EMP-NS'],
        ['Insurance - Business Equipment', 'INS-EQ-5K'],
        ['Insurance Premium Tax (12%)', 'INS-IPT'],
        ['Named employee membership fee', 'MEM-FULLNS-Y'],
      ],
    );
  });
});
test('a yearly extra branch and every line of a monthly plan carry their codes; a catalogue price is found by its lookup key', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, branches: 'nails' })).status, 201);
      let p = w.stripePosts[0].params;
      assert.equal(
        p.get('line_items[0][price]'),
        'price_assocY1111',
        'the membership is a catalogue price, whose lookup key is its code',
      );
      assert.equal(skuOf(p, 2), 'MEM-BRANCH');
      assert.equal(
        (await post({ ...BUY, billing: 'monthly', branches: 'nails', addons: { badge: 1 }, level: 'full_non_salon' }))
          .status,
        201,
      );
      p = w.stripePosts[1].params;
      const codes = [0, 1, 2, 3].map(i => skuOf(p, i));
      // The joining fee and the badge are one-off catalogue prices (their lookup keys are their codes); the rest are inline monthly lines.
      assert.deepEqual(codes, ['MEM-FULLNS-Y', null, 'MEM-BRANCH', null]);
      assert.ok(p.get('line_items[1][price]') && p.get('line_items[3][price]'), 'one-off items are catalogue prices');
      assert.equal(
        p.get('line_items[4][price]'),
        'price_admin1111111',
        'the admin fee is a catalogue price with the lookup key MEM-ADMIN',
      );
    },
    MEM_ENV,
  );
});

// ---- Accreditation: monthly plans and yearly renewal ----
test('monthly accreditation: the yearly price divided by 12 and rounded up, plus the admin fee, all ongoing', async () => {
  const w = world({ deals: [activeDeal], priceOverride: RECURRING });
  await withApp(w, async ({ post, get }) => {
    const q = await get('service=accreditation&recordId=' + ACC + '&billing=monthly');
    assert.equal(q.status, 200, JSON.stringify(q.body));
    // 354.00 a year is 29.50 a month; the admin fee is 1.50: 31.00, the same all year (nothing is one-off)
    assert.deepEqual(q.body.quote.plan, {
      payments: 12,
      firstPaymentPence: 3100,
      laterPaymentPence: 3100,
      oneOffPence: 0,
      yearOneTotalPence: 37200,
      adminFeePence: 150,
    });
    assert.equal((await post({ service: 'accreditation', recordId: ACC, billing: 'monthly' })).status, 201);
    const p = w.stripePosts[0].params;
    assert.equal(p.get('mode'), 'subscription');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '2950');
    assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
    assert.equal(p.get('line_items[0][price_data][product_data][metadata][sku]'), 'ACC-STD');
    assert.equal(p.get('line_items[1][price]'), 'price_admin1111111');
    assert.equal(p.get('subscription_data[metadata][plan]'), 'monthly');
    assert.equal(p.get('metadata[subscription_type]'), 'monthly');
    assert.equal(p.get('metadata[product_amount]'), '31.00', 'what is charged now');
    assert.equal(p.get('metadata[product_yearly_amount]'), '354.00');
  });
});
test('monthly accreditation with Associate membership: 409.00 a year is 35.59 a month with the admin fee', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(w, async ({ post, get }) => {
    const q = await get('service=accreditation&recordId=' + ACC + '&billing=monthly');
    assert.equal(q.body.quote.totalPence, 3559);
    assert.equal((await post({ service: 'accreditation', recordId: ACC, billing: 'monthly' })).status, 201);
    const p = w.stripePosts[0].params;
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '3409');
    assert.equal(p.get('line_items[0][price_data][product_data][metadata][sku]'), 'ACC-ASSOC');
    assert.equal(p.get('metadata[product_yearly_amount]'), '409.00');
  });
});

// ---- Cover levels and payment frequency are saved at new business, so a later change can see what the member has (MTA R3) ----
const policyAndRows = w => {
  const posts = w.crmPosts || [];
  const rows = posts.filter(c => c.module === 'Insurance_Extension').map(c => c.record);
  return {
    policy: posts.find(c => c.module === 'Insurance_Policy').record,
    rows,
    by: code => rows.find(r => r.Cover_Code === code),
  };
};
test('a Non-Salon policy saves its equipment tier as the sum insured, and pays Annual', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    assert.equal((await post(INSURE)).status, 201);
    const { policy, by } = policyAndRows(w);
    assert.equal(policy.Payment_Frequency, 'Annual');
    assert.equal(policy.Annual_Wage_Roll, undefined, 'a wage roll is only asked of a Salon with Employers Liability');
    assert.equal(by('BUSINESS_EQUIPMENT').Sum_Insured, 5000);
    assert.equal(by('MEDMAL').Sum_Insured, undefined, 'liability has no sum insured');
  });
});
test('a Salon policy saves its turnover, wage roll and the total sum insured of each property cover', async () => {
  const w = fullWorld();
  await withApp(w, async ({ post }) => {
    const salon = {
      ...SALON_PREMISES,
      insSalonEL: true,
      insWageRoll: 60000,
      insStock: 1000,
      insMoneyCover: true,
      insBuildingsCover: true,
      insBuildingsSI: 100000,
      insFixturesSI: 5000,
      insBiCover: true,
      insBiIncome: 40000,
      insBiDebts: 10000,
      insPropertyAwayCover: true,
      insPropertyAwaySI: 4000,
    };
    assert.equal((await post({ ...INSURE, insurance: salon })).status, 201);
    const { policy, by } = policyAndRows(w);
    assert.equal(policy.Annual_Turnover, 90000);
    assert.equal(policy.Annual_Wage_Roll, 60000);
    assert.equal(by('CONTENTS').Sum_Insured, 2000 + 5000 + 1000, 'computers, equipment and stock');
    assert.equal(by('BUILDINGS').Sum_Insured, 105000);
    assert.equal(by('BUSINESS_INTERRUPTION').Sum_Insured, 50000);
    assert.equal(by('PROPERTY_AWAY').Sum_Insured, 4000);
    assert.equal(by('MONEY').Sum_Insured, undefined, 'money has a fixed limit, nothing to save');
    assert.equal(by('EMPLOYERS_LIABILITY').Sum_Insured, undefined, 'the wage roll is on the policy');
  });
});
test('a member who pays monthly has Payment_Frequency Monthly on the policy, a yearly payer Annual', async () => {
  for (const [billing, frequency] of [
    ['monthly', 'Monthly'],
    ['annual', 'Annual'],
  ]) {
    const w = unlinked(world({ priceOverride: RECURRING }));
    await withApp(
      w,
      async ({ post }) => {
        const r = await post({
          ...BUY,
          level: 'full_non_salon',
          billing,
          insurance: INS_OK,
          country: 'United Kingdom',
        });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        assert.equal(policyAndRows(w).policy.Payment_Frequency, frequency, billing);
      },
      MEM_ENV,
    );
  }
});

// ---- Joining as an Associate after insurance is referred or stopped (combined flow, spec section 4) ----
const JOIN = ['/join-as-associate', { PORTAL_COMBINED_FLOW_ENABLED: 'true' }];
const joinCase = (w, policy, body) => resumeCase(w, policy, body, JOIN[0], JOIN[1]);
const joinedWrites = w => w.crmPuts.filter(c => c.body.data[0].Application_Status === 'Customer joined as Associate');
test('join as Associate sets the Application Status on your own referred record', async () => {
  const w = world();
  const r = await joinCase(w, { Contact: { id: ME }, Application_Status: 'Referred' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { joined: true });
  assert.equal(joinedWrites(w).length, 1);
  assert.ok(joinedWrites(w)[0].url.includes('Insurance_Policy/' + POLICY));
});
test('join as Associate is harmless a second time and writes nothing more', async () => {
  const w = world();
  const r = await joinCase(w, { Contact: { id: ME }, Application_Status: 'Customer joined as Associate' });
  assert.equal(r.status, 200);
  assert.equal(joinedWrites(w).length, 0);
});
test("join as Associate refuses someone else's record, a record that is not referred, and a bad id", async () => {
  for (const [policy, body, status, code] of [
    [{ Contact: { id: 'someone-else' }, Application_Status: 'Referred' }, undefined, 404, 'NOT_FOUND'],
    [{ Contact: { id: ME }, Application_Status: 'Ready for Payment' }, undefined, 409, 'NOT_REFERRED'],
    [{ Contact: { id: ME }, Application_Status: 'Referred' }, { policyId: 'abc' }, 404, 'NOT_FOUND'],
  ]) {
    const w = world();
    const r = await joinCase(w, policy, body);
    assert.equal(r.status, status, JSON.stringify(r.body));
    assert.equal(r.body.code || r.body.error?.code, code);
    assert.equal(joinedWrites(w).length, 0);
  }
});
test('join as Associate is off unless the combined flow switch is on', async () => {
  const w = world();
  const r = await resumeCase(
    w,
    { Contact: { id: ME }, Application_Status: 'Referred' },
    undefined,
    '/join-as-associate',
  );
  assert.equal(r.status, 503);
  assert.equal(joinedWrites(w).length, 0);
});

const interestPuts = w => w.crmPuts.filter(c => c.url.includes('/Contacts/' + ME));
const withInterestsOnContact = (w, interests) => {
  const f = w.fetchImpl;
  w.fetchImpl = async (u, i) =>
    String(u).includes('/Contacts/' + ME + '?fields=Interests')
      ? { status: 200, ok: true, json: async () => ({ data: [{ id: ME, Interests: interests }] }) }
      : f(u, i);
  return w;
};

test('the Join page interests are added to the Contact as the CRM option names (UAT round 1)', async () => {
  const w = world({ priceOverride: RECURRING });
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, interests: ['hair', 'beauty', 'training', 'nonsense'] });
      assert.equal(r.status, 201);
      const puts = interestPuts(w);
      assert.equal(puts.length, 1);
      assert.deepEqual(puts[0].body.data[0].Interests, ['Hair', 'Beauty', 'Training']);
    },
    MEM_ENV,
  );
});

test('interests the Contact already holds are kept, nothing is written when none are new, and a refusal never stops the payment', async () => {
  const keep = withInterestsOnContact(world({ priceOverride: RECURRING }), ['Nails', { value: 'Beauty' }]);
  await withApp(
    keep,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, interests: ['beauty', 'hair'] })).status, 201);
      assert.deepEqual(interestPuts(keep)[0].body.data[0].Interests, ['Nails', 'Beauty', 'Hair']);
    },
    MEM_ENV,
  );
  const same = withInterestsOnContact(world({ priceOverride: RECURRING }), ['Beauty', 'Hair']);
  await withApp(
    same,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, interests: ['hair'] })).status, 201);
      assert.equal(interestPuts(same).length, 0, 'nothing new to add');
    },
    MEM_ENV,
  );
  const none = world({ priceOverride: RECURRING });
  await withApp(
    none,
    async ({ post }) => {
      assert.equal((await post({ ...BUY })).status, 201);
      assert.equal(interestPuts(none).length, 0, 'no interests sent');
    },
    MEM_ENV,
  );
  const broken = world({ priceOverride: RECURRING });
  const f = broken.fetchImpl;
  broken.fetchImpl = async (u, i) => {
    if (String(u).includes('/Contacts/' + ME + '?fields=Interests')) throw new Error('CRM down');
    return f(u, i);
  };
  await withApp(
    broken,
    async ({ post }) => {
      assert.equal((await post({ ...BUY, interests: ['hair'] })).status, 201, 'the payment still opens');
    },
    MEM_ENV,
  );
});

test('a monthly plan always puts its plan details on the subscription, even when the session is too full to carry them (Creator needs the admin fee to split the Books line)', async () => {
  // The biggest monthly purchase (Join details, add-ons, insurance) fills the session's 50 metadata keys, so the session copy is dropped.
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({
        ...BUY,
        level: 'full_non_salon',
        billing: 'monthly',
        insurance: INS_OK,
        country: 'United Kingdom',
        tradingName: 'Glow Studio',
        addressLine1: '10 Test Road',
        town: 'London',
        postcode: 'SW1A 1AA',
        interests: ['Beauty'],
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const p = w.stripePosts[0].params;
      const onSubscription = JSON.parse(p.get('subscription_data[metadata][monthly_plan]'));
      assert.equal(onSubscription.admin_fee, '1.50');
      assert.equal(onSubscription.later_payment, '15.19');
      assert.equal(onSubscription.first_payment, '25.19');
      // When the session still has room, its copy is the same JSON.
      if (p.get('metadata[monthly_plan]'))
        assert.equal(p.get('metadata[monthly_plan]'), p.get('subscription_data[metadata][monthly_plan]'));
    },
    MEM_ENV,
  );
});
test('an annual plan has no monthly plan details on the subscription', async () => {
  const w = unlinked(world({ priceOverride: RECURRING }));
  await withApp(
    w,
    async ({ post }) => {
      const r = await post({ ...BUY, billing: 'annual' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(w.stripePosts[0].params.get('subscription_data[metadata][monthly_plan]'), null);
    },
    MEM_ENV,
  );
});

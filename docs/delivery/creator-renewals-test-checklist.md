# Creator renewals: test checklist (T1 to T10)

**Status:** Draft v1.0, 3 December 2026. Development and Stripe **test mode** only. Tests the work in [creator-renewals-build-spec.md](creator-renewals-build-spec.md) against the brief's section 8 (`creator-renewals-brief.md`).
For each test record: the Stripe ids (subscription, invoice, event), the Stripe Webhook Log id, the Creator records, the CRM record ids, the Books record ids, the result, and a screenshot or log line.

## 1. The test clock

A Stripe **test clock** moves time forward for the customers attached to it, so a renewal can be tested in minutes.

**The portal cannot attach a customer to a clock yet** (its checkout sends only the email). Two ways to run the tests:

- **Preferred:** a small test-only portal change that accepts a Stripe customer id (not built, ask A2Z).
- **Until then:** create the Checkout Session yourself. In test mode with a test secret key (never a live key, never committed):

```bash
# 1. A clock, and a customer attached to it (note the ids)
curl https://api.stripe.com/v1/test_helpers/test_clocks -u "$STRIPE_TEST_KEY:" -d frozen_time=$(date +%s) -d name="renewal test"
curl https://api.stripe.com/v1/customers -u "$STRIPE_TEST_KEY:" -d email=tester+renewal@example.test -d test_clock=clock_xxx

# 2. A Checkout Session for that customer. Copy the metadata and the recurring line items from a REAL portal test session
#    (GET /v1/checkout/sessions/cs_xxx, expand line_items), and add customer=cus_xxx. Open the returned url and pay with 4242 4242 4242 4242.
curl https://api.stripe.com/v1/checkout/sessions -u "$STRIPE_TEST_KEY:" -d mode=subscription -d customer=cus_xxx ... (metadata[...]=..., line_items[...]=...)

# 3. Advance time (frozen_time is epoch seconds), then wait for the webhooks and look at Creator
curl https://api.stripe.com/v1/test_helpers/test_clocks/clock_xxx/advance -u "$STRIPE_TEST_KEY:" -d frozen_time=<epoch>
```

The CRM records the metadata points to (Contact, policy, Deal) must exist in the **Development** CRM. Advance time in steps and let the events arrive between steps. Delete the clock afterwards (it removes its customers).

**Failed payments:** pay the first invoice with `4242`, then switch the customer's default payment method to `4000 0000 0000 0341` (attaches, then fails) before advancing past the renewal. **Retry gaps:** set Revenue recovery to custom retries of 3, 4 and 7 days first.

## 2. Setup checks (before T1)

- [ ] Forms, fields and app variables from build spec section 3 exist. The Bdx Rates form has a row for `uk`, `ci` and `iom`.
- [ ] Stripe sends `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `.deleted` to the Creator endpoint.
- [ ] The write key is a **test** key. A call with a live-looking key returns the "TEST key only" error.
- [ ] The four custom APIs exist, and the CRM function signs with the same secret.

## 3. The ten tests

| # | Scenario | Steps | Expected: Stripe | Expected: Creator and CRM | Expected: Books and ledger |
|---|---|---|---|---|---|
| **T1** | Annual insurance renewal succeeds on day 0 | Pay the first invoice. Advance the clock to the renewal date | The cycle invoice is paid | Term extended once. New policy record. `Renewal_Status` Renewed on the Deal, new policy and Subscription. Log row Processed | One Books invoice and payment. **One** ledger row, `Ledger_Key` `Renewal\|<new policy id>`, effective date = the renewal date |
| **T2** | Fails, then succeeds on day 7 | Switch to the failing card. Advance to the renewal date, then to day 7 after switching to `4242` | `invoice.payment_failed` on day 0 and day 3, paid on day 7 | After the failure: `Renewal_Status` Retrying, attempt number and next retry shown, nothing cancelled. After success: Renewed | **One** ledger row. Effective date = the renewal date, processed date = day 7 |
| **T3** | Every retry fails | Keep the failing card. Advance past day 14 | Last `invoice.payment_failed` has no `next_payment_attempt`. Subscription cancelled (Q3 default) | `Renewal_Status` Failed on the Subscription, Deal and policy. Policy_Status set to the cancelled value. Staff task from CRM A8. `customer.subscription.deleted` marks Expired | **No** ledger row. No Books payment |
| **T4** | Monthly renewal | A monthly plan. Advance through instalment 1 of the renewal, then 2 to 12 | A new term of 12 instalments ending at the term end | First instalment: term extended, Renewed, **one** ledger row. Instalments 2 to 12: payments recorded, no new term, no ledger row | One ledger row in total. Each instalment posts to Books |
| **T5** | Turn auto-renew off on a monthly plan | Call `/renewals/auto-renew` (off, term end) mid-term. Advance through the remaining instalments. Then call it (on) before the end on a second plan | `cancel_at` = the end of the term end day. Instalments due before it still collect. On clears `cancel_at` | Subscription `Auto_Renew` false. A change made in the Stripe Dashboard writes `Auto_Renew` to the CRM with source Stripe. Our own change writes nothing back | The remaining instalments post normally |
| **T6** | Hold set before renewal | Call `/renewals/pause` before the renewal date. Advance past it. Then `/renewals/resume` | While held, the renewal invoice stays **draft** and is not charged. After resume, exactly **one** invoice is collected | `Collection_Status` Paused then Active, `Renewal_Status` On hold then Collecting | One Books invoice, after the release |
| **T7** | Re-rate then renewal | Call `/renewals/price` with new lines about 35 days before. Advance to the renewal | The **current** invoice is unchanged. The next carries the new lines, with no proration | `Price_Schedule_ID` and `Price_Request_Key` saved. A repeat of the same call returns `already_done` | The Books lines match the new price, split by section, and total Stripe's amount |
| **T8** | Monthly Associate | A monthly Associate membership | One Stripe line, £6.09 | Records normal | Books shows **two** lines (the item and `MEM-ADMIN` £1.50 gross, £1.25 net), total £6.09 |
| **T9** | Channel Islands renewal | A `ci` member renews | No VAT in the gross, no `INS-IPT` line | `Vat_Treatment` none and Territory `ci` stored on the Invoice Record | Posted to the `-ZERO` item at the full amount, no 38/55 split, no VAT. Ledger row has IPT 0 and the Bdx Rates commission for `ci` |
| **T10** | Same event twice, or out of order | Replay a `invoice.paid` log row and an `invoice.payment_failed` row (set the row back to Received). Deliver an `invoice.paid` before its subscription record exists | Nothing new | No second term, extension, voucher, Invoice Record or Payment. Status unchanged | No second Books invoice or payment. Still **one** ledger row |

## 4. Endpoint and safety checks (run with T5 to T7)

- [ ] A request with no signature, a wrong signature, and a timestamp more than 15 minutes old each return the **same** error, and change nothing.
- [ ] A write key that does not start `sk_test_` or `rk_test_` is refused.
- [ ] `Stripe.write_stripe_api` refuses a refund path, a delete, and an invoice change that is not `auto_advance`.
- [ ] A repeated call returns `already_done` and the Stripe change is made once (check the Stripe request log for the idempotency key).
- [ ] Each endpoint returns the result map: status, subscription id, policy id, effective date, processed date, renewal status.

## 5. Report back

For each test: Pass or Fail, ids, and evidence. A failed test goes back with the log row id and the exact line if Creator reported an error. T3 and T7 depend on Stripe behaviour that is **inferred**: report exactly what Stripe did, even if it differs, because the defaults in the build spec change from that.

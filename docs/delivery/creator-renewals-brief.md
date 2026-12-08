# Beauty Guild: Creator brief for automatic renewals

**Status:** Draft v1.1, 3 December 2026, for the Creator developer to review and agree. v1.1 slims the Bdx ledger (CR7) after the review of the Hiscox Bdx and Claims build spec.

## 1. Purpose and status

This lists what the Creator Payments app must do for automatic renewals (Associate membership and insurance, annual and monthly). It builds on how Creator works today ([creator-payments-app.md](creator-payments-app.md) and [creator-handover-price-list-v2.md](creator-handover-price-list-v2.md)), and on the renewals specification (`auto-renewals-spec.md`, in an open pull request). Decisions were made by A2Z on 2 December 2026. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

It changes three things recorded as open or "as built" in `creator-payments-app.md`: renewals no longer repeat year one (they are re-rated), renewals no longer fall a year after payment (they fall on the policy date), and failed payments and cancellations are no longer "statuses only". The 30 November Creator closure pack does **not** cover next-renewal repricing, so none of this is in it.

**Evidence labels.** Repo: found in the repo docs. Decided: agreed with A2Z on 2 December. Proposal: our design. Inferred: how Stripe behaves, to confirm in test mode.

## 2. What stays the same

- The flow stays: Stripe event, then the Webhook Log, then fetch the object from Stripe by id, then the CRM update, then Books. Each step records what it did so it can be retried (Repo).
- A subscription activates on its first paid invoice (`billing_reason=subscription_create`). Later invoices (`subscription_cycle`) extend dates and record the payment (Repo).
- Events arrive out of order, and every handler is idempotent on the Stripe event or invoice id (Repo).
- The API version stays pinned through one constant.

## 3. Who does what

| Part | Owner |
|---|---|
| Create the Checkout Session and subscription: billing date on the policy date where Checkout allows it (an all-recurring basket), a rolling subscription with **no scheduled end**, one combined monthly line, `monthly_plan` details in metadata | Portal function (`checkout.js`) |
| Retry schedule (days 3, 7 and 14) and Stripe's own failed-payment emails | Stripe settings, or Creator if Stripe cannot (Q3) |
| Calculating the premium, IPT and pro rata: the rating engine, at quote time. Creator records these figures from the Stripe lines and never recalculates them | Portal function |
| Webhook processing, CRM writes, Books posting, the Bdx ledger row, pause and resume, repricing, back-dated cancellation | **Creator (this brief)** |
| Renewal re-rate job, eligibility check, staff alerts and tasks | CRM automations A5 to A8 (`crm-configuration.md`) |
| Who sends the 28-day, 7-day, success and failure emails | Open (Q1) |

## 4. Decisions that shape Creator (from the renewals spec)

- **D1** Insurance is re-rated about 35 days before renewal. The CRM stores `Renewal_Premium`. Creator puts the new price on the subscription before the 28-day email.
- **D2** The renewal charge falls on the policy date. A monthly plan's first payment is at commencement.
- **D3 (withdrawn 8 December 2026)** A monthly plan is rolling, with no scheduled end while auto-renew is on. Creator's `set_auto_renew` sets the end when auto-renew is turned off. Stripe Checkout rejects `cancel_at`, and a scheduled end at creation would make `sync_auto_renew` flip every monthly member to auto-renew off.
- **D4** A failed renewal is retried on days 3, 7 and 14 after the renewal date, then goes to staff review.
- **D5** Cover carries on for 14 days while retries run. If every retry fails, cover is cancelled with effect from the renewal date. Hiscox must agree. Fallback is no grace.
- **D7** One Bdx renewal row per policy, written on the first successful payment of the renewal.
- **D8** A referral hold pauses collection until staff clear it.
- **D10** On every monthly plan the £1.50 admin fee is folded into the main Stripe line. Premium and IPT lines stay itemised.

## 5. Changes Creator must make

| # | Change | What Creator does | Acceptance test |
|---|---|---|---|
| CR1 | **Renewal payment** | On `invoice.paid` with `billing_reason=subscription_cycle`, extend the term from the renewal date, set `Renewal_Status` to Renewed, and record the payment. The first successful payment of the renewal (the annual charge, or the first monthly instalment) also writes the renewal transaction (CR7) **once**. Later monthly instalments only record the payment | Annual renewal: one term extension, one transaction row. Monthly: first instalment writes the row, instalments 2 to 12 do not |
| CR2 | **Failed payment** | On `invoice.payment_failed`, set `Renewal_Status` to Retrying, write the failure and attempt number to the Invoice Record, and leave a flag staff can see. Do not cancel during the retry window | A failure on day 0 sets Retrying and cancels nothing |
| CR3 | **Final failure** | When the last retry has failed (Creator detects it, Q3): set `Renewal_Status` to Failed, cancel cover back-dated to the renewal date, write no renewal transaction. The 14 days is a setting, so the fallback of no grace is a config change. A later monthly instalment that fails all retries mid-term is a cancellation with a return, following the round 3 cancellation design (Q4) | All retries fail: policy cancelled from the renewal date, no renewal row, staff flagged |
| CR4 | **Auto-renew off and on** | Sync `Auto_Renew` with source Stripe when a subscription's scheduled end changes. Expose an endpoint, `set_auto_renew(subscription_id, on or off, term_end)`, for the CRM staff toggle (A7). Off ends the subscription at the term end date, never at the next billing period, so due monthly instalments still collect | Off on a monthly plan: the remaining instalments collect, then it ends. Back on before the end clears the scheduled end |
| CR5 | **Hold** | Expose `pause_collection(subscription_id, reason)` and `resume_collection(subscription_id)`, called by CRM automation A6. Pause collection on the subscription so invoices are kept as drafts (Inferred, confirm in test mode) | A held renewal creates no charge. Resume collects it |
| CR6 | **Repricing** | Expose `set_renewal_price(subscription_id, lines)`, called after the CRM re-rate. Update the next cycle's insurance premium and IPT lines, and the monthly amount by the existing formula, without touching the current cycle or prorating. The mechanism (a schedule phase or a price update) is decided after the Stripe checks | After repricing, the next invoice carries the new price and the current one is unchanged |
| CR7 | **Bdx ledger row** | Write one row to the transaction ledger planned for new business, MTAs and cancellations, recording only the facts known at payment: the Stripe invoice id, the policy, revision and extension rows it relates to, the Hiscox transaction type (New Business, Renewal, Endorsement or Cancellation), the **processed date** (the payment date), the **effective date** (the renewal date), the Broker Reference ID, the commission rate and amount, the IPT rate and amount used, the **net payable to Hiscox** and the **total payable by the client**, and the territory. Commission and IPT come from dated configuration by territory, not constants (37.5% commission and 12% IPT in the sample; Channel Islands and Isle of Man carry zero IPT). Premiums, limits, addresses and dates are not copied: Analytics reads them from the CRM extension and revision rows (`crm-configuration.md`, section 4.5). One row per renewed policy | One row per renewed policy. Effective date is the renewal date. Totals reconcile to the invoice |
| CR8 | **One combined monthly line** | When Stripe shows one line (item plus admin fee), read `monthly_plan.admin_fee` and post two Books lines: the item at its monthly share and `MEM-ADMIN` (£1.25 plus VAT, the £1.50 price). Invoice total equals Stripe's | A monthly Associate shows £6.09 on Stripe and two lines in Books |
| CR9 | **Territory and no-VAT lines** | Read `territory` and `vat_treatment` from metadata. For `none`, post each line to a no-VAT, zero-rated Books item, with no 38/55 split. Store both on the Invoice Record. Verify Books accepts a per-line tax override (`territory-ipt-vat-spec.md`, C1 to C6) Applies to membership and insurance lines only: accreditation (`ACC-`) keeps today's treatment and needs no territory (D13). | A Channel Islands renewal posts no VAT and no IPT. An accreditation purchase with no territory posts as today |

## 6. Interfaces

| In | Creator action | Writes |
|---|---|---|
| Stripe `invoice.paid` (`subscription_cycle`) | CR1 | CRM: term, `Renewal_Status`, payment. Books invoice. Ledger row |
| Stripe `invoice.payment_failed` | CR2, then CR3 on the last attempt | CRM: `Renewal_Status`, policy status. Invoice Record |
| Stripe `customer.subscription.updated` or `deleted` | CR4 | CRM: `Auto_Renew`, `Auto_Renew_Changed_Source` |
| CRM automation A5 | CR6 | Stripe subscription price |
| CRM automation A6 | CR5 | Stripe subscription pause or resume |
| CRM automation A7 | CR4 | Stripe subscription end date |

The CRM-to-Creator endpoints take a shared secret, following the staff API pattern in `staff-api-handoff.md`. Keep Development and Production secrets separate.

## 7. CRM fields Creator reads and writes

Names are in `crm-configuration.md`: `Auto_Renew`, `Auto_Renew_Changed_On`, `Auto_Renew_Changed_Source`, `Auto_Renew_Hold_Reason`, `Renewal_Status`, `Renewal_Premium`, `Renewal_Calculated_On`, `Territory_Code`, `Policy_Status` (values include Active, Expired and Cancelled (REC)), and the Insurance Extension tax fields. Creator needs read and write access to the new fields on its CRM connection.

## 8. Tests

Use a Stripe test clock, which the closure pack notes the portal cannot yet attach.

| # | Scenario | Expected |
|---|---|---|
| T1 | Annual insurance renewal succeeds on day 0 | CR1: term extended, one ledger row, Renewed |
| T2 | Fails, then succeeds on day 7 | One row, effective date is the renewal date, processed date is day 7 |
| T3 | Every retry fails | CR3: Failed, cancelled from the renewal date, no row, staff flagged |
| T4 | Monthly renewal | First instalment writes the row, later instalments do not, and the subscription carries on (no scheduled end) |
| T5 | Turn auto-renew off on a monthly plan | Due instalments collect, then it ends. Back on clears the end |
| T6 | Hold set before renewal | No charge. Resume collects |
| T7 | Re-rate then renewal | The invoice carries the repriced lines, split by section |
| T8 | Monthly Associate | One Stripe line, two Books lines |
| T9 | Channel Islands renewal | Zero IPT, no VAT, zero-rated Books item |
| T10 | Same event delivered twice, or out of order | Nothing duplicated |

## 9. Out of scope

Creating the Checkout Session, the billing date, the fixed 12 payments and the combined line (portal function). The CRM re-rate, hold and staff automations. The Stripe Dashboard settings (retry gaps, the per-month display).

## 10. Open questions

| # | Question | Owner |
|---|---|---|
| Q1 | Who sends the 28-day, 7-day, success and failure emails: CRM workflows, the portal or Creator? | A2Z, Guild |
| Q2 | Can Creator agree CR8 (two Books lines from one Stripe line) and CR9 (per-line tax override in Books)? | Creator developer |
| Q3 | Can Stripe run the retries on days 3, 7 and 14, and how does Creator detect the final failure? | A2Z, Creator developer |
| Q4 | Cancellation with a return when a later monthly instalment fails all retries | Hiscox, A2Z |
| Q5 | Does Hiscox accept the 14-day grace (D5) and one renewal row (D7)? | Hiscox |
| Q6 | What does the Broker Reference ID suffix mean, and which month's Bdx does a late-paid renewal fall in? | Hiscox |
| Q7 | Does pausing collection keep invoices as drafts for our setup, and how is the repriced next cycle applied? | Creator developer, A2Z |
| Q8 | Do the MTA fee, cancellation fee and admin fee appear in the Bdx, or only premium and IPT? | Hiscox |
| Q9 | Does a cancellation return IPT as well as premium, and what is the sign rule for the net payable on a negative row? | Hiscox, A2Z |
| Q10 | Which of our cover types fall into Hiscox's MM, GL and PI group (`crm-configuration.md`, section 4.5)? | Hiscox |

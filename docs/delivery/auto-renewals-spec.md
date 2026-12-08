# Beauty Guild: automatic renewals specification

**Status:** Draft v1.0, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies automatic renewal for Associate membership and insurance, annual and monthly: the renewal cycle, pricing, collection, failed payments, holds, the Bdx transaction, and the portal and CRM changes. It follows the Guild's Auto-renewals spec (four sheets: Insurance annual, Insurance monthly, Associate annual, Associate monthly) and the Hiscox Bdx and Claims Build Spec of 30 November 2026. Decisions below were made by A2Z on 2 December 2026, one at a time. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

The decision numbers here are new to this document. They replace D7 to D11 in the earlier working draft.

Field names for new CRM fields are proposed. The CRM was checked on 2 December (metadata only): none of the renewal fields exist yet, and section 5 lists existing fields to reuse.

**Evidence labels.** Guild: stated by the Guild. Decided: agreed with A2Z on 2 December. Repo: found on main (commit 8b40fd1). Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | Insurance is re-rated about 5 weeks before expiry. CRM schedules the job and stores `Renewal_Premium`. The existing rating engine in the portal function does the calculation, so there is one set of rates. Associate has a fixed price | Decided |
| D2 | The renewal charge falls on the policy date (not a year after payment), for annual and monthly. A monthly plan's first payment is at commencement | Decided |
| D3 | ~~A monthly plan is a fixed 12 payments ending at the term end~~ **Withdrawn 8 December 2026.** A monthly plan is a rolling subscription with no scheduled end while auto-renew is on. Stripe Checkout rejects `subscription_data[cancel_at]`, and Creator reads any scheduled end as auto-renew OFF (`sync_auto_renew`) and an ended subscription as Cancelled (`process_subscription_event`). The only scheduled end is the one Creator's `set_auto_renew` sets when auto-renew is turned off. This follows the Guild's D9 and MTA-D22 | Withdrawn |
| D4 | A failed renewal is retried on days 3, 7 and 14 after the renewal date, with staff review after the last. The Guild approves the schedule | Decided |
| D5 | Cover carries on for 14 days while retries run. If every retry fails, cover is cancelled with effect from the renewal date. Hiscox must agree. Fallback is no grace (cover ends at the old expiry) | Decided, to confirm with Hiscox |
| D6 | First release sends email only. SMS is a later phase | Decided |
| D7 | The Bdx records one renewal row per policy, with the full annual premium split by section. It is written on the first successful payment of the renewal (the annual charge, or the first monthly instalment). Instalments are collection only and are not Bdx rows | Decided, to confirm with Hiscox |
| D8 | When the pre-renewal eligibility check flags an insurance policy, collection is paused. Staff record the reason and clear the hold in CRM | Decided |
| D9 | Auto-renewal is on by default with a tickable opt-out at purchase. Turning it off does not cancel the current term | Guild |
| D10 | On every monthly plan the £1.50 admin fee is folded into the main line (membership, or accreditation on a monthly accreditation renewal), so Stripe shows one value for that line, for example £6.09 for a monthly Associate. Insurance premium and IPT lines stay itemised. The split travels in the monthly plan details so Creator still posts the admin fee to Books as its own item (`MEM-ADMIN`). Creator must agree (tracker QA-5, Creator 7.6) | Decided |

## 3. Current behaviour (Repo)

- Every purchase is a Stripe subscription that renews by default, yearly or monthly (`creator-payments-app.md`).
- There is no opt-out checkbox, stored preference, portal toggle, renewal email or audit record. A search of the portal and function code found no auto-renewal references.
- Creator renews dates on a later paid invoice and repeats the same amounts with no re-rating (`creator-handover-price-list-v2.md`).
- A monthly plan is the yearly price plus £1.50, divided by 12 and rounded up, with the joining fee and add-ons on the first payment. It is open-ended: there is no schedule of 12 instalments (MTA-D22).
- The renewal charge date is a year after payment, not the policy date, up to 30 days apart.
- Renewals open 30 days before a policy ends, and a change in that last month goes to the office (MTA-D23, `catalogue.js`).
- Switching between annual and monthly is not built. Membership changes are switched off.

## 4. Requirements by product (Guild)

| Requirement | Insurance annual | Insurance monthly | Associate annual | Associate monthly |
|---|---|---|---|---|
| On by default, tickable opt-out at purchase | Yes | Yes | Yes | Yes |
| Portal toggle, staff toggle in CRM, two-way sync | Yes | Yes | Yes | Yes |
| Record date, time, source and user for each change | Yes | Yes | Yes | Yes |
| Confirmation email when changed | Yes | Yes | Yes | Yes |
| Turning off does not cancel the current term | Yes | Yes, and due instalments continue | Yes | Yes |
| Turning on needs a valid recurring payment authority | Yes | Yes | Yes | Yes |
| Reminders at 4 weeks and 1 week, success and failure | Yes | Yes | Yes | Yes (at term end, not monthly) |
| Underwriting eligibility check and referral hold before renewal | Yes | Yes | No | No |
| Show instalments, next payment date, history, balance, masked payment method | No | Yes | No | Yes |
| Switch annual and monthly in the portal | Yes | Yes | Not stated | Not stated |
| Existing V1 members opt in at their next manual renewal | Yes | Yes | Yes | Yes |

The Guild's spec lists SMS alongside email. D6 defers SMS. Reporting needed: auto-renew on or off, upcoming renewals, successful renewals, failed payments.

**Accreditation.** Monthly payment for accreditation is for renewals only, not new applications (Guild, 19 November). The Guild's auto-renewal sheets cover insurance and Associate only, so whether accreditation renewals also renew automatically is open (Q11). The Guild also wants the monthly breakdown removed from the Stripe page when accreditation is paid annually, if possible (tracker QA-6).

## 5. Data model (proposal)

On the membership Deal and on `Insurance_Policy`:

| Field | Purpose |
|---|---|
| `Auto_Renew` | Default true |
| `Auto_Renew_Changed_On`, `Auto_Renew_Changed_Source` | Source is Portal, CRM, Stripe or Checkout |
| `Auto_Renew_Hold_Reason` | Underwriting referral, Payment issue, Cancellation requested or Manual review. Separate from a customer's choice to opt out |
| `Renewal_Premium`, `Renewal_Calculated_On` | Set by the re-rate job (D1) |
| `Renewal_Status` | Scheduled, Re-rated, On hold, Collecting, Retrying, Renewed, Failed |
| `Consent_Text_Version`, `Consent_Given_On` | The wording the customer agreed to |

Existing fields to reuse (CRM checked 2 December): on Deals `Next_Payment_Date`, `Membership_Subscription_Type` (Annual, Monthly), `Stripe_Subscription_Status`, `Salon_Monthly_Admin_Fee`, `Non_Salon_Monthly_Admin_Fee` and `Purchase_Type`; on `Insurance_Policy` `Payment_Frequency`, `Business_Type`, `Reprice_Required`, `Previous_Policy`, `Next_Action` and `Next_Action_Date`.

A `Renewal_Preference_Log` module has one row per change: from, to, date and time, source and user. Field history is not available for these fields, so the module is required (CRM field names in `crm-configuration.md`). This meets the audit requirement. Opting out by choice and being ineligible are separate values.

## 6. The renewal cycle

Days are measured from the renewal date (the policy date, D2).

| When | What happens |
|---|---|
| About 35 days before | For insurance, CRM runs the re-rate (D1) and the eligibility check. The result is stored. If the check flags the policy, collection is paused and the hold reason is set (D8) |
| 28 days before | Email 1: renewal details, price breakdown, review cover, monthly option (insurance) |
| 7 days before | Email 2: reminder |
| Day 0 | The renewal is collected. Success: renewal row (section 9), success email with documents. Failure: failure email, staff flag in CRM |
| Day 3, 7 | Retry. Failure: reminder email, then final notice |
| Day 14 | Last attempt. Failure: marked Failed, goes to staff review, cover cancelled from the renewal date (D5) |

For a monthly plan, a failed instalment follows the same schedule. Success at any step stops the sequence. Outstanding reminders stop once renewed. Opted-out customers keep the existing manual renewal communications.

## 7. Stripe changes (proposal; all inferred from how subscriptions work)

- **Turning off.** End the subscription at the term end date, not at the next billing period. On an annual plan these coincide. On a monthly plan, "period end" would stop instalments mid-term, so use the term end date explicitly.
- **Turning on.** Clear the scheduled end. If the subscription has already ended, a new checkout is needed.
- **Billing date (D2).** The subscription's billing anchor is the policy date. This changes checkout for insurance bought up to 30 days ahead. A monthly member's first payment moves to commencement.
- **No fixed end (D3 withdrawn).** The subscription has no `cancel_at` while auto-renew is on. The portal shows instalments paid so far, not a count to twelve. Turning auto-renew off sets `cancel_at` to the end of the term day through Creator's `set_auto_renew`, so instalments due before then still collect.
- **Re-rated price (D1).** The renewal price on the subscription is updated before email 1. The monthly amount follows the existing formula applied to the renewal premium.
- **Retries (D4).** Stripe may not support custom retry gaps exactly. If it cannot, retries run from CRM or Creator. To confirm.
- **Hold (D8).** Pause collection on the subscription until staff clear the hold. Not confirmed for our setup.
- **Month-end dates.** Stripe typically bills on the last day of a shorter month. The rule for the 29th to 31st needs writing down once confirmed (Q6).
- **Monthly plan display (D10).** The portal sends one combined line for the main item, with the admin fee carried in the `monthly_plan` details (`admin_fee`), so the Stripe page shows one monthly value. Creator posts two Books lines from the details: the item at its monthly share and `MEM-ADMIN` (£1.25 plus VAT, the £1.50 Stripe price). First payments still carry the joining fee and add-ons as today.
- **Yearly accreditation text.** The Guild wants the monthly figure (for example "£29.50/month billed annually") removed from the Stripe page when paying annually, if possible (19 November, tracker QA-6). It is Stripe's own "per month" display of yearly prices, an account-level setting under Checkout settings in the Stripe Dashboard ([Stripe docs](https://docs.stripe.com/payments/checkout/yearly-price-display)). The documentation shows no per-session control, so switching it off removes it for every yearly price. Sessions with a billing cycle anchor, a free trial or a mix of recurring and one-time prices are not eligible for it anyway. The exact toggle and whether it applies separately in test and live mode are to confirm in the Dashboard (Q12).

### 7.1 T10 Stripe investigation, 3 December 2026

This investigation used Stripe's current documentation and the repository's Stripe contract suite. The Stripe Dashboard and a test secret key were not available in this workspace, so the account settings and real Checkout rendering below remain explicit verification gates rather than assumed results.

| Check | Finding | Build consequence | Verification still needed |
|---|---|---|---|
| Retry days 3, 7 and 14 (Q10) | Stripe custom retry rules allow up to three retries, each a chosen number of days after the preceding attempt. Configure gaps of **3, 4 and 7 days** to produce attempts on days 3, 7 and 14. Smart Retries does not guarantee those exact days. The 3/4/7 gaps are read from the documentation only | Stripe can own D4; CRM or Creator should consume `invoice.payment_failed`, `attempt_count` and `next_payment_attempt`, not run duplicate retries | In test mode, inspect **Billing > Revenue recovery > Retries**: confirm the Dashboard offers a custom schedule with three retries and per-retry gaps, save 3/4/7 and fail a test invoice to see attempts on days 3, 7 and 14 |
| Referral hold (Q10) | `pause_collection` is supported through the API and Dashboard. The subscription stays active and invoices continue to be generated. `keep_as_draft` preserves held invoices; `mark_uncollectible` and `void` do not suit a temporary underwriting hold | Set `pause_collection[behavior]=keep_as_draft` before collection. On clearance, unset `pause_collection`, then turn `auto_advance` back on for each held draft invoice before collecting it | Create a test subscription, pause it before an invoice, advance time, clear the hold and confirm exactly one invoice is collected |
| Billing dates 29 to 31 (Q6) | Stripe bills on the anchor day where it exists and the last day of a shorter month otherwise. Its example is 31 January, 28/29 February, 31 March and 30 April. Stripe recommends `billing_cycle_anchor_config` for short months and leap years | The portal can keep the policy day as the anchor; write the last-day behaviour into customer and staff wording | Confirm a monthly test subscription for each of days 29, 30 and 31 with a test clock |
| Fixed 12 payments (D3) | A fixed term still needs an explicit end (`cancel_at` or a subscription schedule); pausing collection does not stop the term clock | K12/Creator must choose the fixed-term mechanism and ensure a hold does not accidentally create a thirteenth instalment | Run a 12-instalment test clock through completion and through one held period |
| Checkout Session parameters (D2, D3) | The portal creates subscriptions through Checkout Sessions (`checkout.js`), not the Subscriptions API. The documentation read for T10 covers `billing_cycle_anchor_config` and `cancel_at` on subscriptions; whether a Checkout Session accepts them under `subscription_data` was not confirmed | If Checkout does not accept them, the anchor and fixed end must be set after the session completes (subscription update or schedule), which changes K12's design | In test mode, create a Checkout Session with `subscription_data.billing_cycle_anchor_config` and with `subscription_data.cancel_at`, and record whether each is accepted or rejected |
| **Result (8 December 2026, real Stripe test mode)** | Checkout **rejects** `subscription_data[cancel_at]` (unknown parameter). It **accepts** `billing_cycle_anchor` with `proration_behavior: none` for an all-recurring basket, but **rejects** `proration_behavior: none` when the basket has a one-time price (the joining fee and add-ons are one-time lines). | The portal sends no `cancel_at`, and sends the anchor only for an all-recurring basket; a basket with one-off lines bills from the payment date. Moving that first monthly payment to the policy date needs a decision (a trial to the start date, or Creator re-anchoring) | Contract scenarios `renewal billing` in `stripe-contract.test.js` |
| Yearly price shown monthly (Q12) | Stripe documents this as a Checkout display setting, not a per-session parameter. The repository has no override | Treat it as an account-level choice and regression-test every yearly product if changed | Status: Dashboard access still required, so not yet confirmed. Inspect and screenshot the setting in test and live mode, then open a yearly accreditation Checkout Session in test mode. Do not change live mode during this check |

**Repository check.** `npm run test:stripe` contains four real test-mode contract cases (price catalogue, purchase metadata and both coupon durations). All four are skipped without `STRIPE_TEST_KEY`; no secret key was available during T10. No code or Stripe setting was changed.

Sources: [billing cycle anchors](https://docs.stripe.com/billing/subscriptions/billing-cycle), [custom and Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries), [pause payment collection](https://docs.stripe.com/billing/subscriptions/pause-payment), [yearly price display](https://docs.stripe.com/payments/checkout/yearly-price-display).

## 8. CRM and function split (D1)

- CRM owns the timing: a scheduled function finds policies about 35 days from renewal, and staff can run it manually.
- The function calls the portal's rating function (`insurance.js`) and stores `Renewal_Premium`, so a renewal price equals what a new quote would show and the Bdx premium split comes from the same place.
- Whether a CRM function can call an external route this way depends on the edition and limits. Not verified. If it cannot, a nightly Catalyst job does the same and writes to the same fields.
- The same pattern as the Dashboard stage function (`dashboard-stages-spec.md`).

## 9. Bdx and Creator (D7)

Creator writes a renewal transaction record when the first renewal payment succeeds. It holds what the Bdx needs (Hiscox Bdx and Claims Build Spec):

| Group | Content |
|---|---|
| Identity | Broker Reference ID (membership number plus a suffix), Primary Membership ID |
| Transaction | Hiscox transaction type Renewal, processed date (the payment date), effective start and end (the renewal date), term start and end, days covered |
| Money | Gross annual and transaction premium, commission (37.5% in the sample), IPT amount and rate, net to Hiscox, total payable by client |
| Cover sections | Limits and premium for each section (the split from the rating engine) |

- Creator calculates the split once. Analytics only selects and lays out.
- The sample IPT is a fixed 12%. Channel Islands and Isle of Man members have no IPT (`territory-ipt-vat-spec.md`), so their renewal rows carry zero IPT, with the Bdx tax country as the member's country.
- A late-paid renewal has an effective date in one month and a processed date in the next. Which month's Bdx it falls in is on the list to verify with Hiscox (Q5).
- If every retry fails (D5), no renewal row is written.
- If a later monthly instalment fails all retries and the policy is cancelled mid-term, a cancellation row (negative premium, reason) follows the cancellation work in round 3. To confirm (Q8).
- The transaction ledger is already planned for new business, MTAs and cancellations. Renewals should be designed into it now, not added later.

## 10. Portal and checkout changes (proposal)

1. Review and pay: the opt-out checkbox with product-specific wording (four variants in the Guild's spec), unticked by default, with the consent version stored. For monthly, the customer separately accepts membership terms and authorises recurring monthly payments. Guild.
2. Account: an auto-renewal section with the toggle, next renewal date and expected amount, masked payment method and update route, and payment history. For monthly: the instalments, next payment date and outstanding balance.
3. Renewal journey for existing manual members: present the option, record agreement, set up a recurring authority.
4. Switching annual and monthly with prices recalculated (not built today).
5. A change in the last 30 days before the end still goes to the office (MTA-D23).

## 11. Communications

- Insurance: email 1 at 4 weeks, email 2 at 1 week, email 3 on success with documents, a failure email, and turned-off and turned-on confirmations. Associate: the same shape without underwriting content. No posted letters for Associates.
- Emails only (D6).
- Placeholders still open in the Guild's spec: which documents attach per policy type, the Hiscox referral route, and the FCA footer wording.

## 12. Reporting

Auto-renew on or off, upcoming renewals, successful renewals, failed payments, and holds. Built in Analytics from the CRM fields in section 5.

## 13. Conflicts resolved

| Spec | Built today | Resolution |
|---|---|---|
| Renewal premium confirmed before renewal | Year-one amounts repeat | D1 |
| Collect on the policy date | A year after payment | D2 |
| First monthly payment at commencement | Taken at purchase | D2 |
| 12 instalments with outstanding balance | Rolling monthly subscription | D3 |
| Opt-out must not stop due instalments | Ending at the next period would | Section 7 |
| SMS | No SMS channel | D6 |
| Switch annual and monthly in the portal | Not built | Section 10 |
| V1 members opt in at the next renewal | Their saved payment methods are not described | Q4 |

## 14. Tests

| # | Case | Expected |
|---|---|---|
| T1 | Re-rate job on a policy 35 days from renewal | `Renewal_Premium` stored, matches a new quote for the same risk |
| T2 | Eligibility check flags a policy | Collection paused, hold reason set, no charge |
| T3 | Staff clear a hold | Collection resumes |
| T4 | Annual renewal succeeds on day 0 | Renewal row written, success email sent |
| T5 | Payment fails, then succeeds on day 7 | Retries on schedule, one renewal row, effective date is the renewal date |
| T6 | All retries fail | Marked Failed, cover cancelled from the renewal date, no renewal row, staff flagged |
| T7 | Monthly plan | 12 payments, ends at the term end, balance shown correctly |
| T8 | Turn auto-renew off on a monthly plan | The remaining instalments still collect, then it ends |
| T9 | Turn it back on before the end | Scheduled end cleared |
| T10 | Opt-out ticked at purchase | Preference stored, log row written, manual renewal communications used |
| T11 | Channel Islands member renewal | Zero IPT on the renewal row |
| T12 | Late-paid renewal crossing a month end | Row has the renewal date as effective and the payment date as processed |
| T13 | Price higher than last year | Email 1 shows the new price (Q3) |

## 15. Build order and dependencies

1. Confirm Q1 to Q8 where the build needs them, and check the CRM fields in the Guild's Development CRM.
2. Add CRM fields, the log module and the renewal status.
3. Opt-out checkbox, stored preference and portal toggle (the smallest visible change).
4. Creator: renewal transaction record, billing anchor, fixed 12 payments.
5. The re-rate job and the eligibility check.
6. Failure handling: retries, emails, holds and review.
7. Reminder emails, then reporting.

Dependencies: Creator items QA-1 and QA-7 (closure pack, 30 November), the transaction ledger from the round 3 MTA and cancellation work, and the territory specification.

## 16. Open questions

| # | Question | Owner | Default |
|---|---|---|---|
| Q1 | Compliance sign-off of the auto-renewal wording and opt-out box (the Guild's spec says "subject to final approval") | Guild | Blocks go-live, not build |
| Q2 | What does cover do during a referral hold? D5's 14 days covers failed payments only | Guild, Hiscox | Not assumed to match D5 |
| Q3 | Is there a limit or notice when the re-rated price is higher than last year? | Guild | A notice in email 1, no cap |
| Q4 | Do V1 members have a reusable Stripe payment method? | Guild | Assume no, so they opt in at the next manual renewal |
| Q5 | Which month's Bdx does a late-paid renewal fall in: effective date, processed date or the later? | Hiscox | The later of the two |
| Q6 | How does Stripe bill on the 29th to 31st? | A2Z | Documented, not yet verified in test mode (see 7.1) |
| Q7 | Which documents attach to the success email, what is the Hiscox referral route, and what is the FCA footer wording? | Guild | Placeholders |
| Q8 | Cancellation row in the Bdx when a later monthly instalment fails all retries | Hiscox, A2Z | Follow the round 3 cancellation design |
| Q9 | Does Hiscox accept D5 (14 days' grace, back-dated cancellation) and D7 (one renewal row, written on first successful payment)? | Hiscox | Fallback: no grace |
| Q10 | Can Stripe run the D4 retry gaps, and can it pause collection for D8? Can a CRM function call the rating route? | A2Z | Stripe supports the retries and hold as set out in 7.1; the CRM-to-rating call remains open |
| Q11 | Should accreditation renewals (annual, or monthly at renewal) renew automatically, and under which of the rules in this spec? | Guild | Out of scope until answered |
| Q12 | Confirm in the Stripe Dashboard (Checkout settings), in test and live mode, that the per-month display of yearly prices can be switched off, and that nothing else relies on it | A2Z | Switch it off for the whole account |
| Q13 | Can Creator post the item and `MEM-ADMIN` as two Books lines from one combined Stripe line and the `monthly_plan` details? | Creator developer | Required for D10 |

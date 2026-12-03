# Beauty Guild: Creator renewals build spec (CR1 to CR9)

**Status:** Draft v1.0, 3 December 2026, for the Creator developer. Development and Stripe test mode only. Nothing here is deployed or installed.
**Builds:** [creator-renewals-brief.md](creator-renewals-brief.md) v1.1 (PR 179). **Scripts:** [creator-renewals-functions/](creator-renewals-functions/). **Tests:** [creator-renewals-test-checklist.md](creator-renewals-test-checklist.md).
**Field names** follow `crm-configuration.md` (PR 177). Creator conventions follow [creator-payments-app.md](creator-payments-app.md): Stripe event, event log, verify with Stripe, Creator records, CRM, Books, terminal log status; every step retry-safe.

## 1. How to use this

1. The **saved Creator code is authoritative**. Compare each patch with the saved function and tell us if it differs.
2. Open questions are **not blockers**. Each has a **default** below. Build the default, and we change one place if the answer differs.
3. Evidence labels: **Repo** (found in docs or code), **Decided** (A2Z, 2 December), **Default** (our proposal while the question is open), **Inferred** (how Stripe behaves, confirm in test mode).
4. Do the work in the order in section 9.

## 2. Defaults for the open questions

| Q | Default to build | If the answer differs |
|---|---|---|
| Q1 emails | Creator sends **no** renewal emails. It sets the CRM fields that CRM workflows A7 and A8 react to | Add a send step after CR1 and CR2 |
| Q2 CR8 | Read `monthly_plan.admin_fee` from session metadata (first payment) or the Subscription snapshot (renewals). The main share is the line minus the admin fee. **Fail closed** (Books not posted, log row Failed) if `monthly_plan` is missing or does not reconcile to the line | Change the source in `Books.expand_combined_lines` only |
| Q2 CR9 | **Derive** `vat_treatment` from `territory` (`uk`, `iom` standard; `ci`, `gi`, `international` none), as the portal does. No new key. Post no-VAT lines on the existing `-ZERO` Books items at the full amount, so no per-line tax override is needed for memberships. Other no-VAT lines use a tax override to `Renewals.zero_tax_id` | If Books rejects the override (C1 to C6 in `territory-ipt-vat-spec.md`), finance names a zero-rated item for each code |
| Q3 retries | Stripe runs the retries (gaps 3, 4 and 7 days). Creator never retries. **Final failure** is `invoice.payment_failed` with `next_payment_attempt` empty. Stripe's setting after the last retry is **cancel the subscription**, so the existing `customer.subscription.deleted` handler marks Expired | If Stripe marks it unpaid instead, also treat `customer.subscription.updated` with status `unpaid` as final |
| Q4 mid-term instalment | A later monthly instalment that fails all retries: Creator sets `Renewal_Status` Failed and flags staff. It writes **no** cancellation and **no** return | Wire to the round 3 cancellation design |
| Q5 grace | Setting `Renewals.grace_days` = 14. Cover is cancelled only at final failure. `0` means treat the **first** failure as final | Change the setting |
| Q6 Bdx month | The ledger stores both dates and leaves `Bdx_Month` empty. Creator assigns no month | Fill `Bdx_Month` in one function |
| Q7 pause and price | Pause: `keep_as_draft`. Resume: unset the pause, then turn `auto_advance` on for each draft. Price: a **subscription schedule** with a new phase from the renewal date, no proration (annual: one iteration, monthly: 12) | Swap the mechanism inside `Creator.set_renewal_price` |
| Q8 ledger fees | The ledger holds premium and IPT only. MTA, cancellation and admin fees are excluded | Add a fee column |
| Q9 sign rule | Not needed here: this brief writes no negative rows | Cancellations work |
| Q10 cover groups | Not Creator's. `Hiscox_Group` stays empty | Add a mapping table |

## 3. Creator forms and fields

Add to the **Subscription** form:

| Label | API name | Type |
|---|---|---|
| Auto Renew | `Auto_Renew` | Checkbox |
| Renewal Status | `Renewal_Status` | Choice: Scheduled, Re-rated, On hold, Collecting, Retrying, Renewed, Failed |
| Collection Status | `Collection_Status` | Choice: Active, Paused |
| Hold Reason | `Hold_Reason` | Single line |
| Territory | `Territory` | Single line |
| Term End | `Term_End` | Date |
| Retry Attempt | `Retry_Attempt` | Number |
| Next Retry At | `Next_Retry_At` | Date-time |
| Last Renewal Invoice | `Last_Renewal_Invoice` | Single line |
| Price Schedule ID | `Price_Schedule_ID` | Single line |
| Price Request Key | `Price_Request_Key` | Single line |

Add to **Invoice Records**: `Attempt_Number` (number), `Failure_Reason` (single line), `Next_Payment_Attempt` (date-time), `Vat_Treatment` (single line), `Territory` (single line).

New form **Transaction Ledger** (CR7), `Ledger_Key` **unique**: `Ledger_Key`, `Transaction_Type` (New Business, Renewal, Endorsement, Cancellation), `Stripe_Invoice_ID`, `Policy_ID`, `Previous_Policy_ID`, `Revision_ID`, `Broker_Reference_ID`, `Primary_Membership_ID`, `Hiscox_Policy_Reference`, `Territory`, `Processed_Date`, `Effective_Date`, `Term_Start`, `Term_End`, `Days_Covered` (number), `Gross_Premium`, `IPT_Rate`, `IPT_Amount`, `Commission_Rate`, `Commission_Amount`, `Net_Payable_To_Hiscox`, `Total_Payable_By_Client` (all decimals), `Currency`, `Bdx_Month`, `Hiscox_Group`.

New form **Bdx Rates** (dated configuration, no constants): `Territory`, `Effective_From` (date), `Commission_Rate` (decimal, percent), `IPT_Rate` (decimal, percent). Seed: uk from 1 Jan 2026 at 37.5 and 12; ci and iom at 37.5 and 0 (Hiscox to confirm).

**App variables:** `Stripe.stripe_write_secret` (restricted **test** key: subscriptions, subscription schedules and invoices write), `Renewals.crm_shared_secret` (separate for Development and Production), `Renewals.grace_days` (14), `Renewals.zero_tax_id` (Books tax id for no-VAT lines), `Renewals.signature_window_seconds` (900).

CRM fields Creator reads or writes: `Auto_Renew`, `Auto_Renew_Changed_On`, `Auto_Renew_Changed_Source`, `Renewal_Status`, `Renewal_Premium`, `Territory`, `Hiscox_Policy_Reference`, `Policy_Status`, `Policy_Start_Date`, `Policy_End_Date`, and on the Deal `Start_Date`, `Expiry_Date`. Creator's CRM connection needs read and write on the new fields.

## 4. Stripe

Subscribe the Creator endpoint to `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted` (the first, third and fourth already exist). Revenue recovery: custom retries with gaps **3, 4 and 7 days**, then cancel the subscription (Q3 default, Dashboard path in `auto-renewals-spec.md` 7.1). Create a **restricted test** key for writes (section 7).

## 5. Dispatcher routes

In `Stripe.process_log_row`, see [Stripe.process_log_row.renewal-routes.deluge](creator-renewals-functions/Stripe.process_log_row.renewal-routes.deluge): `invoice.payment_failed` goes to `Creator.process_renewal_failure`, which hands anything that is not a renewal to the existing `Creator.process_payment_failure`.

## 6. The nine changes

| # | Function and file | Trigger | What it does | Writes |
|---|---|---|---|---|
| CR1 | `CRM.complete_renewal`, called from `Creator.process_recurring_payment` after the term is extended and the new policy exists | `invoice.paid`, `subscription_cycle`, new term | Set `Renewal_Status` Renewed (Deal, new policy, Subscription). For insurance, write the ledger row once (CR7). Instalments inside the term write nothing | CRM, Subscription, ledger |
| CR2 | `Creator.process_renewal_failure` | `invoice.payment_failed` on a renewal | `Renewal_Status` Retrying, attempt number, next retry on the Subscription and Invoice Record. No cancellation | CRM, Creator |
| CR3 | same function, final branch | `next_payment_attempt` empty | `Renewal_Status` Failed, policy cancelled from the renewal date, **no ledger row**. Grace is the setting | CRM, Creator |
| CR4 | `Creator.set_auto_renew` (endpoint), `CRM.sync_auto_renew` (from Stripe) | CRM A7, and `customer.subscription.updated` | Off: `cancel_at` = the term end date, never the next billing period. On: clear it. Stripe-side changes write `Auto_Renew` to the CRM with source `Stripe` | Stripe, Subscription, CRM |
| CR5 | `Creator.pause_collection`, `Creator.resume_collection` (endpoints) | CRM A6 | Pause with `keep_as_draft`. Resume, then `auto_advance` on each draft | Stripe, Subscription |
| CR6 | `Creator.set_renewal_price` (endpoint) | CRM A5 | New phase from the renewal date, no proration, current cycle untouched | Stripe, Subscription |
| CR7 | `Creator.write_renewal_ledger_row` | From CR1 | One row per renewed policy, keyed `Renewal|<policy id>` | Transaction Ledger |
| CR8 | `Books.expand_combined_lines` | Before `Books.build_invoice_lines` | One Stripe monthly line becomes the item and `MEM-ADMIN` (£1.50 gross, £1.25 net). Total equals Stripe | Books |
| CR9 | same function | Same | For `none` VAT treatment, post on the `-ZERO` item at the full amount (no 38/55 split) | Books |

Also (from the T14 interface review): on first payment, write `Auto_Renew` and `Consent_Text_Version` on the Deal from `auto_renew_opt_out` and `auto_renew_consent_version`. Snippet in [CRM.sync_auto_renew.deluge](creator-renewals-functions/CRM.sync_auto_renew.deluge).

### Rules for every function here

- **Idempotent.** A repeated or out-of-order event changes nothing the second time (keys: Stripe invoice id, `Ledger_Key`, `Price_Request_Key`).
- **Stripe writes only through `Stripe.write_stripe_api`** (allowlist, test keys only). `Stripe.call_stripe_api` stays read-only.
- Write the CRM picklist values exactly as spelt. `Policy_Status` cancelled value is set in one variable at the top of CR3: confirm its spelling with the CRM owner.
- A step that fails sets the log row `Failed` with the reason, so it shows in the Failed view and can be retried.

## 7. The three CRM endpoints and the shared secret

Create four **Creator custom APIs** (Creator, Workflows, Custom API), each calling one function. Creator requires a key on a custom API: use the public key, which is **not** the secret. The real control is the signature below.

| Endpoint | Function | Parameters |
|---|---|---|
| `POST /renewals/auto-renew` | `Creator.set_auto_renew` | `subscription_id`, `state` (`on` or `off`), `term_end` (yyyy-MM-dd), `timestamp`, `signature` |
| `POST /renewals/pause` | `Creator.pause_collection` | `subscription_id`, `reason`, `timestamp`, `signature` |
| `POST /renewals/resume` | `Creator.resume_collection` | `subscription_id`, `timestamp`, `signature` |
| `POST /renewals/price` | `Creator.set_renewal_price` | `subscription_id`, `effective_date`, `lines` (JSON text), `timestamp`, `signature` |

**Signature.** `signature = hmacsha256(secret, action + "|" + subscription_id + "|" + extra + "|" + timestamp)`, where `action` is `auto_renew`, `pause`, `resume` or `price`, and `extra` is `state|term_end`, the reason, empty, or `effective_date|lines`. Pipes, not newlines (a newline can stay as two characters in Deluge). The CRM function must use the same Deluge call so hex or base64 output matches. `timestamp` is epoch seconds and must be within `signature_window_seconds`. The CRM clock was an hour out on 28 October, so the CRM function reads the time from Creator if the check fails on time. A wrong or missing signature returns the **same** error for every cause. Never log the secret. Check: [Creator.verify_crm_request.deluge](creator-renewals-functions/Creator.verify_crm_request.deluge).

**Every endpoint returns** (idempotent, as the portal account view needs): `{"status":"ok|already_done|error","subscription_id":..,"policy_id":..,"effective_date":..,"processed_date":..,"renewal_status":..,"message":..}`.

**Lines for CR6** (`lines`): `[{"sku":"INS-MEDMAL-NS","name":"...","amount_pence":12000,"quantity":1,"interval":"year"}]`, one per recurring line of the **next** cycle (premium sections and `INS-IPT`, plus the main line). The CRM builds them from the portal's rating route.

## 8. Books posting, step by step (CR8 and CR9)

1. Before `Books.build_invoice_lines`, call `Books.expand_combined_lines(stripe_lines, monthly_plan, territory)`. It returns `{"status":"success","lines":[..]}` or an error. On error, stop and set the log row Failed (fail closed).
2. It finds the one main line (a `MEM-*Y` or `ACC-*` code) when `monthly_plan.admin_fee` is above zero, and splits it into the main line (line less admin fee) and a synthetic `MEM-ADMIN` line of £1.50. Both carry `sku_override`.
3. If `territory` is `ci`, `gi` or `international`, it marks each line `no_vat` and renames a splittable code to its `-ZERO` item.
4. Patches to two saved functions (in [Books.expand_combined_lines.deluge](creator-renewals-functions/Books.expand_combined_lines.deluge)): `Stripe.get_line_sku` honours `sku_override`, and `Books.build_invoice_lines` carries `no_vat` and overrides `tax_id`.
5. The Books total must equal Stripe's (the existing check). Test T8 and T9 prove it.

## 9. Order of work

1. Forms, fields, variables, Stripe settings (sections 3 and 4).
2. `Stripe.write_stripe_api` and `Creator.verify_crm_request`.
3. CR8 and CR9 (Books), then retest an existing monthly payment (nothing else depends on it).
4. CR7 then CR1, with the `process_recurring_payment` patch.
5. CR2 and CR3.
6. CR4, CR5 and CR6 (endpoints), with the CRM team calling them from A5 to A7.
7. Run the test checklist with a test clock.

## 10. Not decided here

Q1, Q4, Q5, Q6, Q8, Q9 and Q10 stay open with the defaults above. The portal still needs the fixed 12 payments, the policy-date billing anchor and a reserved `monthly_plan` slot (PR 196 lists them). Until the portal sends `monthly_plan`, CR8 fails closed on monthly renewals by design.

# Part 4: the renewals changes (CR1 to CR9)

Builds [creator-renewals-brief.md](../creator-renewals-brief.md) v1.1 (PR 179). The scripts are in [scripts/](scripts/) and the call-site changes in [02-patches.md](02-patches.md). Forms, fields and variables are in [01-setup.md](01-setup.md). Field names follow `crm-configuration.md`.

**Evidence labels:** **Repo** (found in docs or code), **Decided** (A2Z, 2 December), **Default** (our proposal while a question is open), **Inferred** (how Stripe behaves, to prove in test mode).

## 1. Defaults for the open questions

None of these is a blocker. Build the default, and we change one place if the answer differs.

| Q | Default to build | If the answer differs |
|---|---|---|
| Q1 emails | Creator sends **no** renewal emails. It sets the CRM fields that CRM workflows A7 and A8 react to | Add a send step after CR1 and CR2 |
| Q2 CR8 | Read `monthly_plan.admin_fee` from session metadata (first payment) or the Subscription snapshot (renewals). The main share is the line less the admin fee. **Fail closed** (Books not posted, log row Failed) if `monthly_plan` is missing or does not reconcile to the line | Change the source in script 10 only |
| Q2 CR9 | **Derive** `vat_treatment` from `territory` (`uk`, `iom` standard; `ci`, `gi`, `international` none), as the portal does. No new key. Post no-VAT lines on the existing `-ZERO` Books items at the full amount, so no per-line tax override is needed for memberships. Other no-VAT lines use a tax override to `Renewals.zero_tax_id` | If Books rejects the override (C1 to C6 in `territory-ipt-vat-spec.md`), Finance names a zero-rated item for each code |
| Q3 retries | Stripe runs the retries (gaps 3, 4 and 7 days). Creator never retries. **Final failure** is `invoice.payment_failed` with `next_payment_attempt` empty. Stripe's setting after the last retry is **cancel the subscription**, so the existing `customer.subscription.deleted` handler marks Expired | If Stripe marks it unpaid instead, also treat `customer.subscription.updated` with status `unpaid` as final |
| Q4 mid-term instalment | A later monthly instalment that fails all retries: Creator sets `Renewal_Status` Failed and flags staff. It writes **no** cancellation and **no** return | Wire to the round 3 cancellation design |
| Q5 grace | `Renewals.grace_days` = 14. Cover is cancelled only at final failure. `0` means treat the **first** failure as final | Change the setting |
| Q6 Bdx month | The ledger stores both dates and leaves `Bdx_Month` empty. Creator assigns no month | Fill `Bdx_Month` in one function |
| Q7 pause and price | Pause: `keep_as_draft`. Resume: unset the pause, then turn `auto_advance` on for each draft. Price: a **subscription schedule** with a new phase from the renewal date, no proration (annual: one iteration, monthly: 12) | Swap the mechanism inside script 09 |
| Q8 ledger fees | The ledger holds premium and IPT only. MTA, cancellation and admin fees are excluded | Add a fee column |
| Q9 sign rule | Not needed here: this work writes no negative rows | Cancellations work |
| Q10 cover groups | Not Creator's. `Hiscox_Group` stays empty | Add a mapping table |

## 2. The nine changes

| # | Function (script) | Trigger | What it does | Writes |
|---|---|---|---|---|
| CR1 | `CRM.complete_renewal` (04), called from `process_recurring_payment` (P8) | `invoice.paid`, `subscription_cycle`, new term | Set `Renewal_Status` Renewed (Deal, new policy, Subscription). For insurance, write the ledger row once (CR7). Instalments inside the term write nothing | CRM, Subscription, ledger |
| CR2 | `Creator.process_renewal_failure` (05) | `invoice.payment_failed` on a renewal | `Renewal_Status` Retrying, attempt number, next retry on the Subscription and Invoice Record. No cancellation | CRM, Creator |
| CR3 | same function, final branch | `next_payment_attempt` empty | `Renewal_Status` Failed, policy cancelled from the renewal date, **no ledger row**. Grace is the setting | CRM, Creator |
| CR4 | `Creator.set_auto_renew` (06), `CRM.sync_auto_renew` (07) | CRM A7, and `customer.subscription.updated` | Off: `cancel_at` = the term end date, never the next billing period. On: clear it. Stripe-side changes write `Auto_Renew` to the CRM with source `Stripe` | Stripe, Subscription, CRM |
| CR5 | `Creator.pause_collection`, `Creator.resume_collection` (08) | CRM A6 | Pause with `keep_as_draft`. Resume, then `auto_advance` on each draft | Stripe, Subscription |
| CR6 | `Creator.set_renewal_price` (09) | CRM A5 | New phase from the renewal date, no proration, current cycle untouched | Stripe, Subscription |
| CR7 | `Creator.write_renewal_ledger_row` (03) | From CR1 | One row per renewed policy, keyed `Renewal\|<policy id>`. Figures come from the policy's **active** Insurance_Extension rows, the same source Analytics reads | Transaction Ledger |
| CR8 | `Books.expand_combined_lines` (10) | Before `Books.build_invoice_lines` (P6, P7, P8) | One Stripe monthly line becomes the item and `MEM-ADMIN` (£1.50 gross, £1.25 net). Total equals Stripe | Books |
| CR9 | same function | Same | For `none` VAT treatment, post on the `-ZERO` item at the full amount (no 38/55 split) Applies to membership and insurance lines only: accreditation (`ACC-`) keeps today's treatment and needs no territory (D13). | Books |

The ledger defaults (Q8, Q9): commission = net premium × the dated rate; net payable to Hiscox = net premium less commission plus IPT; total payable by the client = net premium plus IPT, with no fees.

## 3. The three CRM endpoints and the shared secret

Four Creator custom APIs, each calling one function (setup in [01-setup.md](01-setup.md) section 6):

| Endpoint | Function | Parameters |
|---|---|---|
| `POST /renewals/auto-renew` | `Creator.set_auto_renew` | `subscription_id`, `state` (`on` or `off`), `term_end` (yyyy-MM-dd), `timestamp`, `signature` |
| `POST /renewals/pause` | `Creator.pause_collection` | `subscription_id`, `reason`, `timestamp`, `signature` |
| `POST /renewals/resume` | `Creator.resume_collection` | `subscription_id`, `timestamp`, `signature` |
| `POST /renewals/price` | `Creator.set_renewal_price` | `subscription_id`, `effective_date`, `lines` (JSON text), `timestamp`, `signature` |

**Signature.** `signature = hmacsha256(secret, action + "|" + subscription_id + "|" + extra + "|" + timestamp)`, where `action` is `auto_renew`, `pause`, `resume` or `price`, and `extra` is `state|term_end`, the reason, empty, or `effective_date|lines`. Pipes, not newlines (a newline can stay as two characters in Deluge). The CRM function must use the same Deluge call so hex or base64 output matches. `timestamp` is epoch seconds within `Renewals.signature_window_seconds`. The CRM clock was an hour out on 28 October, so the CRM function reads the time from Creator if the check fails on time. A wrong or missing signature returns the **same** error for every cause. Never log the secret. The check is script 02.

**Every endpoint returns** (idempotent, as the portal account view needs): `{"status":"ok|already_done|error","subscription_id":..,"policy_id":..,"effective_date":..,"processed_date":..,"renewal_status":..,"message":..}`.

**Lines for CR6** (`lines`): `[{"sku":"INS-MEDMAL-NS","name":"...","amount_pence":12000,"quantity":1,"interval":"year"}]`, one per recurring line of the **next** cycle (premium sections, `INS-IPT`, and the main line), amount per interval. The CRM builds them from the portal's rating route. A Stripe product with `metadata.sku` must already exist for each code: a missing one is an error, never created.

## 4. Books posting, step by step (CR8 and CR9)

1. Before `Books.build_invoice_lines`, call `Books.expand_combined_lines(stripe_lines, monthly_plan, territory)`. On error, stop and set the log row Failed (fail closed). That is the call added in P6, P7 and P8.
2. It finds the one main line (a `MEM-*Y` or `ACC-*` code) when `monthly_plan.admin_fee` is above zero, and splits it into the main line (line less admin fee) and a synthetic `MEM-ADMIN` line of £1.50. Both carry `sku_override`.
3. If `territory` is `ci`, `gi` or `international`, it marks each line `no_vat` and renames a membership code to its `-ZERO` item.
4. `Stripe.get_line_sku` honours `sku_override` (P4), and `Books.build_invoice_lines` carries `no_vat` and overrides `tax_id` (P5).
5. The Books total must equal Stripe's (the existing check). Tests T8 and T9 prove it.

## 5. What the portal still owes (not Creator work)

Until these are built, CR8 and CR9 fail closed or rely on defaults (PR 196 lists them): the policy-date billing anchor and the fixed 12 payments, a reserved `monthly_plan` metadata slot (a missing or truncated one fails closed), the two `auto_renew_*` keys in `metadataContract.js`, and `territory` on the renewal invoice or subscription.

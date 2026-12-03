# Part 0: start here

**From:** Tega Oghoro, A2Z Cloud. **For:** the Creator developer. **Date:** 3 December 2026.

This is everything I need done in the Creator payments app, in one place and in the order to do it. It lists only **definite** work. Anything waiting on a decision from the Guild, Finance, Hiscox or the CRM owner is in [Part 6](05-not-in-this-pack.md), not here. Open questions on the renewals work each have a **default** to build (see [03-renewals-spec.md](03-renewals-spec.md)): none of them stops you starting.

## 1. How to use this pack

1. **The saved Creator code is the source of truth.** The GitHub copies are reference only. Open the saved function, compare it with the block here, and apply the change. Do not paste a whole function over a saved one unless it is a **new** function. If your saved code differs from a Find block, make the same change in the same place and tell me what was different.
2. Variable and field names in the code are API names. Dates are `yyyy-MM-dd`. Money is in pounds unless a name ends in `pence`.
3. CRM values are written **exactly as spelt** in `crm-configuration.md`.
4. Send me a result for every test in [04-tests.md](04-tests.md), as you go.

## 2. Where we are

**Installed in Creator, which I am treating as installed and not as passed:** the payments pipeline (webhook log, dispatcher, first payments, renewals, failed payments, subscription events, CRM fulfilment, Books posting), the discount functions, the GTi voucher calls (B01 and B02), the insurance MTA functions (`process_insurance_change`, `apply_policy_revision`, `apply_scheduled_revisions`, `expire_insurance_change`, `process_membership_change`), the insurance policy link fix and its repair function, the accreditation Membership link, the invoice PDF, and the Books invoice number, net and VAT on Invoice Records. You do not need to reinstall any of them.

**Saved is not the same as passed.** The only result I have is that an accreditation with a bundled membership creates its Deal with dates and links it. Everything else needs a test result.

## 3. The order of work

Create the new functions **first**, then patch the saved ones. Creator will not save a function that calls one that does not exist yet, so a patch that calls a new function must come after it.

| Step | What | Where | Notes |
|---|---|---|---|
| **A** | Forms, fields, app variables, Stripe settings | [01-setup.md](01-setup.md) | Includes one new CRM field |
| **B** | Create the 11 new functions, in number order | [scripts/](scripts/) | `01` to `11`. Each says its namespace, name, parameters and return type |
| **C** | Patch the saved functions, P1 to P12 in order | [02-patches.md](02-patches.md) | **P12 (the dispatcher) is last.** One edit carries every route |
| **D** | Schedules and custom APIs | [01-setup.md](01-setup.md) section 6 | The daily schedule, and four endpoints for the CRM |
| **E** | Test | [04-tests.md](04-tests.md) | Closure tests first, then renewals T1 to T10 |

**Closure work goes before renewals work.** The renewals changes sit on top of the same functions (`process_recurring_payment`, `process_accreditation_payment`, the dispatcher and the Books line builder). Finish and test steps A to C for the closure items (P1 to P3, P7, P11) before relying on the renewals ones.

## 4. Functions touched by more than one part (already combined)

| Function | Changes | Patch |
|---|---|---|
| `Stripe.process_log_row` | The expired-checkout route (closure) and the `invoice.payment_failed` route (renewals) | **P12**, one block, last |
| `Creator.process_accreditation_payment` | Stop setting Verified (closure) and prepare the Books lines (renewals) | **P7** |
| `CRM.fulfil_membership_purchase` | The session reference on extensions (closure) and `Auto_Renew` with consent (renewals) | **P10** |
| `Creator.process_recurring_payment` | Prepare the Books lines and complete the renewal (both renewals) | **P8** |

## 5. Rules these changes keep

- Every external write is safe to run twice. Each change is written to be.
- The order stays: Stripe event, event log, verify the object with Stripe, Creator records, CRM, Books, then the final log status.
- Never create a Books item from Creator. Find items by price list code.
- Stripe writes go only through `Stripe.write_stripe_api` (test keys, an allowlist, an idempotency key). `Stripe.call_stripe_api` stays read-only.
- `Accreditation_Status`, and an insurance policy's `Payment_Status`, `Application_Status` and `Policy_Status`, are never changed by an MTA or by an accreditation payment. The one exception is the renewal failure (CR3), which sets the cancelled `Policy_Status`.
- The portal switches for insurance changes, membership changes, bespoke voucher redemption and auto-renew stay **off** until I say so.
- Faults to avoid in Deluge (we hit all of these): do not store the result of an `insert into`, do not write a bare `invokeurl`, do not do arithmetic inside a map written inline, do not reassign a loop variable, and compare dates as dates, not text.

## 6. Reporting back

For each test: Pass or Fail, the Stripe id, the Webhook Log id, what happened, and a screenshot or the `info` output. If Creator reports an error, send the function name and the **exact text of the line** it points to: the editor counts from the first line of the body, so the number alone does not help.

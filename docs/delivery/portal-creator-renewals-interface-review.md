# T14: portal to Creator renewals interface review

**Status:** Review for PR #179; no Creator implementation or live configuration. Development and Stripe test mode only.

## Confirmed portal ownership

The portal creates the Checkout Session. K12 must supply the policy-date billing anchor, a fixed twelve-payment monthly term, and one combined monthly Stripe line with premium and IPT detail retained in metadata. The portal rates premium, IPT and pro rata; Creator records the resulting invoice facts and does not re-rate. `checkout.js` currently sends `plan` and `contact_id` on subscription metadata and a JSON `monthly_plan` on session metadata when there is room. The fixed term and renewal anchors are **not implemented** in the current checkout code.

Session metadata is limited to 50 filled keys by `metadataContract.js`; `monthly_plan` is conditional. CR8 must not rely on it without a reserved metadata slot or an agreed alternative source. Before K10/K12 changes, agree an explicit versioned `monthly_plan` contract containing the admin fee and the component amounts Creator needs to split the combined line into Books items. Keep `territory` and `vat_treatment` available to CR9, and confirm their presence on the renewal invoice or subscription rather than only the original Checkout Session.

## Creator boundary

PR #179 assigns `invoice.paid`, payment failures, pause/resume, repricing, CRM status changes, Books posting and the Bdx ledger to Creator. CRM automation invokes the hold, price and auto-renew interfaces using a separate Development secret. Creator should return an idempotent result with the Stripe subscription/invoice id, policy id, effective date, processed date and current renewal status so the portal's account view can display a consistent state. The exact endpoint payloads and error/status model are still to be agreed with the Creator developer; this review does not claim those endpoints exist.

## Decisions before K12 or activation

1. Agree CR8's component metadata and Books split from one Stripe line, including the admin fee. A missing or truncated `monthly_plan` must fail closed for Books posting.
2. Agree whether `territory` and `vat_treatment` are copied to subscription/invoice metadata and whether Books supports the no-VAT line override (CR9).
3. Confirm the method for fixed twelve payments, policy-date anchor and renewal repricing without changing the current cycle. A hold with draft invoices needs a tested resume/recovery path.
4. Define the exact final-failure signal after retries on days 3, 7 and 14, and obtain Hiscox's grace/back-date decision before CR3.
5. Define the account-view read contract for instalments, next payment, balance, history and auto-renew, shared by T11 and K12. Creator's CRM writes must have an unambiguous source and timestamp.
6. Confirm the email owner, cancellation returns, Bdx effective/processed month and transaction idempotency keys in PR #179 before Creator work starts.

## Test hand-off

Use test clocks and test-mode invoices for annual and monthly renewal, late success, final failure, hold/resume, repricing, no-VAT territory and duplicate events. Compare Stripe totals to Books and one ledger row per renewed policy. Existing portal tests do not cover the Creator implementation. PR #187 records the Stripe test-mode constraints; account-specific checks remain pending access.

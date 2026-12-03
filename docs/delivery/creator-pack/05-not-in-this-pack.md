# Part 6: not in this pack

These are real work, and none is forgotten. Each depends on a decision or a data contract that is not settled, so they are **not** definite and are not in the order of work. Each will come as a separate pack once its decision is made.

| Item | What is missing | Waiting on |
|---|---|---|
| **Cancellations and refunds** (refund events, Books credit notes, the subscription-ended guard) | Per-refund, per-SKU allocation: the portal stores only aggregate refund components in `Membership_Cancellations.Lines_JSON`, which cannot itemise a refund that spans several original payments. The Books refund account, and the VAT on the £10 cancellation fee | Catalyst developer and Finance. **No financial write is enabled with guessed allocations** |
| **Voucher reversal and reserved vouchers** | Whether a refund returns a use, and where the lock that protects a voucher's last use lives (a unique key per checkout does not stop two open checkouts taking it) | A2Z, Portal and Creator |
| **Per-revision Books lines for insurance MTAs** | The portal must supply a revision-to-line mapping, or the CRM `Policy_Revisions` values must be proved reliable. Until then Books shows one invoice per payment | Portal, Creator and Finance |
| **Policy premium totals** | Whether a CRM roll-up or workflow owns the stored totals (recommended), or Creator does. Do not build a second calculator | CRM owner |
| **Next-renewal repricing after an MTA** (a branch or insurance change) | Who writes the new Stripe price, and when. The renewals work (CR6) builds the mechanism for the CRM re-rate; applying it after an MTA is a separate decision | Portal and Creator |
| **Online MTA payments live** | The CRM automation check (draft rows cannot activate cover or send documents) and the tests in `creator-payments-app.md` 6.8. `PORTAL_INSURANCE_CHANGES_PAYMENT` stays off | CRM owner |
| **Go-live** | Live restricted Stripe key, `expected_livemode = true`, a live webhook endpoint, live Books, and the **cutover from the old V1 handler** (both must never process real payments together) | A2Z |
| **Open questions Q1, Q4, Q6, Q8, Q9, Q10** | Answers from the Guild and Hiscox. The pack builds the default for each | A2Z, Guild, Hiscox |

**Not a Creator matter, but the pack depends on it:** the portal's fixed 12 payments, the policy-date billing anchor, a reserved `monthly_plan` slot, the two `auto_renew_*` metadata keys, `territory` on the renewal invoice or subscription, and a way to attach a customer to a Stripe test clock (PR 196 lists them).

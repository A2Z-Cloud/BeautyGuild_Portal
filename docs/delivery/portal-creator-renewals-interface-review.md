# T14: portal to Creator renewals interface review

**Status:** Review for PR #179; no Creator implementation or live configuration. Development and Stripe test mode only.

## Confirmed portal ownership

The portal creates the Checkout Session. K12 must supply the policy-date billing anchor, a fixed twelve-payment monthly term, and the D10 monthly line layout: only the £1.50 admin fee is folded into the main line (membership, or accreditation on a monthly accreditation renewal), while the insurance premium and IPT lines stay itemised on the Stripe page. The admin fee split travels in `monthly_plan` (`admin_fee`) so Creator can still post `MEM-ADMIN` as its own Books item. The portal rates premium, IPT and pro rata; Creator records the resulting invoice facts and does not re-rate. `checkout.js` currently sends `plan` and `contact_id` on subscription metadata and a JSON `monthly_plan` on session metadata when there is room. The fixed term and renewal anchors are **not implemented** in the current checkout code.

Session metadata is limited to 50 filled keys by `metadataContract.js`; `monthly_plan` is conditional. CR8 must not rely on it without a reserved metadata slot or an agreed alternative source. Before K10/K12 changes, agree an explicit versioned `monthly_plan` contract containing the admin fee and the main item's monthly share, which Creator needs to split the combined main line into two Books items.

**Contract gap against CR9.** The Creator brief (CR9) says Creator reads `territory` and `vat_treatment` from metadata. The portal sends no `vat_treatment` key: `metadataContract.js` (the `territory` entry) says VAT treatment is not sent separately, to save Stripe keys, and follows from territory (`standard` for `uk` and `iom`, `none` for `ci`, `gi` and `international`). Either CR9 changes to derive VAT treatment from `territory` using that rule, or a `vat_treatment` key is added within the 50-key budget. Also confirm `territory` is present on the renewal invoice or subscription, not only the original Checkout Session.

**Auto-renew keys (K11, #199).** When `PORTAL_AUTO_RENEW_ENABLED` is on, a membership Checkout Session carries `auto_renew_opt_out` (`'true'` or `'false'`) and `auto_renew_consent_version` (the consent wording version, `CONSENT_TEXT_VERSION`) in session metadata (`catalogue.js`). The portal does not write the membership Deal before payment, so Creator must use these two keys to write `Auto_Renew` (`'No'` when opted out, otherwise `'Yes'`, in the field named by `PORTAL_AUTO_RENEW_FIELD`) and the consent version onto the Deal it creates. Insurance policies get the same fields written by the portal directly (`insurance.js`). Neither key is listed in `metadataContract.js` yet, and PR #179 does not mention them: both need adding.

## Creator boundary

PR #179 assigns `invoice.paid`, payment failures, pause/resume, repricing, CRM status changes, Books posting and the Bdx ledger to Creator. CRM automation invokes the hold, price and auto-renew interfaces using a separate Development secret. Creator should return an idempotent result with the Stripe subscription/invoice id, policy id, effective date, processed date and current renewal status so the portal's account view can display a consistent state. The exact endpoint payloads and error/status model are still to be agreed with the Creator developer; this review does not claim those endpoints exist.

## Decisions before K12 or activation

Numbered against the open questions in the Creator brief (PR #179, section 10). Items marked "new" are not yet in that list and should be added.

1. **Q2 (CR8).** Agree CR8's component metadata and Books split from one Stripe line, including the admin fee. A missing or truncated `monthly_plan` must fail closed for Books posting.
2. **Q2 (CR9).** Resolve the `vat_treatment` gap above (derive from `territory` or add the key), agree whether `territory` is copied to subscription or invoice metadata, and confirm Books supports the per-line no-VAT override.
3. **Q7.** Confirm the method for fixed twelve payments, policy-date anchor and renewal repricing without changing the current cycle. A hold with draft invoices needs a tested resume and recovery path.
4. **Q3 and Q5.** Define the exact final-failure signal after retries on days 3, 7 and 14, and obtain Hiscox's grace and back-date decision before CR3.
5. **New.** Define the account-view read contract for instalments, next payment, balance and history, shared by T11 and K12. The auto-renew preference itself is already K11's (`/portal/auto-renew`). Creator's CRM writes must have an unambiguous source and timestamp.
6. **New.** Creator writes `Auto_Renew` and the consent version on the membership Deal from `auto_renew_opt_out` and `auto_renew_consent_version` (see above).
7. **Q1, Q4, Q6 and Q9.** Confirm the email owner (Q1), cancellation returns and their sign rule (Q4, Q9) and the Bdx month for a late-paid renewal (Q6) before Creator work starts.
8. **New.** Agree transaction idempotency keys for Creator's handling of duplicate Stripe events.
9. **Q8 and Q10.** Hiscox only (Bdx fee lines, cover type groups); no change to the portal to Creator interface.

## Test hand-off

Use test clocks and test-mode invoices for annual and monthly renewal, late success, final failure, hold/resume, repricing, no-VAT territory and duplicate events. Compare Stripe totals to Books and one ledger row per renewed policy. Existing portal tests do not cover the Creator implementation. PR #187 records the Stripe test-mode constraints; account-specific checks remain pending access.

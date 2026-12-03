# Creator renewals: the scripts (CR1 to CR9)

Drafted 3 December 2026 for the Creator developer, from [creator-renewals-brief.md](../creator-renewals-brief.md) v1.1. Read [creator-renewals-build-spec.md](../creator-renewals-build-spec.md) first: it has the forms, fields, variables, defaults for the open questions and the order of work. Tests: [creator-renewals-test-checklist.md](../creator-renewals-test-checklist.md).

**Status: DRAFT. Not pasted into Creator, not run.** Development and Stripe test mode only. Each script says what it assumes. Where saved Creator code differs, the saved code wins: tell us what was different.

| File | CR | What it is |
|---|---|---|
| [Stripe.write_stripe_api.deluge](Stripe.write_stripe_api.deluge) | 4, 5, 6 | New function. The only Stripe writer: test keys only, an allowlist of paths, an idempotency key on every call |
| [Creator.verify_crm_request.deluge](Creator.verify_crm_request.deluge) | 4, 5, 6 | New function. The shared-secret check for the CRM endpoints |
| [Stripe.process_log_row.renewal-routes.deluge](Stripe.process_log_row.renewal-routes.deluge) | 2, 3 | Dispatcher patch: `invoice.payment_failed` goes to the renewal handler |
| [CRM.complete_renewal.deluge](CRM.complete_renewal.deluge) | 1 | New function, plus the call-site patch for `process_recurring_payment` |
| [Creator.process_renewal_failure.deluge](Creator.process_renewal_failure.deluge) | 2, 3 | New function. Retrying, and the final failure |
| [Creator.set_auto_renew.deluge](Creator.set_auto_renew.deluge) | 4 | New endpoint function (CRM to Stripe) |
| [CRM.sync_auto_renew.deluge](CRM.sync_auto_renew.deluge) | 4 | New function (Stripe to CRM), plus two patches (`process_subscription_event`, the Deal at first payment) |
| [Creator.pause_collection.deluge](Creator.pause_collection.deluge) | 5 | Two endpoint functions: `pause_collection` and `resume_collection` |
| [Creator.set_renewal_price.deluge](Creator.set_renewal_price.deluge) | 6 | New endpoint function. A subscription schedule phase, no proration |
| [Creator.write_renewal_ledger_row.deluge](Creator.write_renewal_ledger_row.deluge) | 7 | Two new functions: `get_bdx_rates` and `write_renewal_ledger_row` |
| [Books.expand_combined_lines.deluge](Books.expand_combined_lines.deluge) | 8, 9 | New function, plus patches to `Stripe.get_line_sku` and `Books.build_invoice_lines` |

## Conventions kept

- One log row, one status, every step idempotent. A failed step sets the log row Failed with the reason.
- Every Stripe write goes through `Stripe.write_stripe_api`. `Stripe.call_stripe_api` stays read-only.
- No inline arithmetic inside map literals, no stored `insert` result, no bare `invokeurl`, no loop variable reassigned (the Deluge faults we hit on this project).
- CRM values are written exactly as spelt in `crm-configuration.md`. One spelling is still to confirm: the cancelled `Policy_Status` (a variable at the top of `process_renewal_failure`).

## Assumptions to check as you paste

Field names on the Creator Subscription and Invoice Records forms (`customer_name`, `customer_email`, `CRM_Contact_ID`, `invoice_status`) follow the earlier handlers. The CRM date-time format for `Auto_Renew_Changed_On`. The sign of `daysBetween` in the ledger. That the CRM accepts `Renewal_Status` updates with the workflow trigger. That Stripe accepts `from_subscription` for a Checkout-made subscription, and that held invoices stay draft (tests T6 and T7).

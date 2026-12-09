# A7: the CRM auto-renew workflow

Draft and untested. This makes a change to the **Auto_Renew** checkbox in the CRM reach Stripe, through `Creator.set_auto_renew` (CR4, `scripts/06`). The function is `scripts/12-CRM.a7_auto_renew_change.deluge`.

## What was missing

Creator already syncs Stripe to the CRM (`CRM.sync_auto_renew`, patch P9). Nothing did the other direction: a staff edit in the CRM, or a customer's change in the portal, only wrote the checkbox. Stripe kept renewing. (The portal's switch writes the CRM only, by design: `autoRenew.js`.)

## Two facts the design rests on

1. **The CRM holds no Stripe subscription id.** The function asks Creator's `Subscription` report for the row whose `CRM_Membership_ID` (Deal) or `CRM_Insurance_Policy_ID` (policy) matches, and takes `Stripe_Subscription_ID` and `Term_End` from it.
2. **The portal writes the checkbox, its own log row and the source `Portal`, but does not call Stripe.** So A7 must push portal changes too, and must not write a second log row for them.

## Build it (CRM administrator)

1. **CRM variables** (Setup, Developer Hub, Variables; separate values for Development and Production): `creator_a7_url` (the `POST /renewals/auto-renew` custom API URL with its public key), `creator_shared_secret` (the same value as Creator's `Renewals.crm_shared_secret`), `creator_reports_url` (the Creator v2.1 data API base for the Payments app).
2. **Connection** `creator_connection`, a Zoho Creator connection that can read the `Subscription` report.
3. **Function** `a7_auto_renew_change(module_name, record_id)`: paste `scripts/12`. Replace the three `thisapp_` names with the variables above (Deluge reads CRM variables with `zoho.crm.getOrgVariable("name")`).
4. **Workflow rules**, one on **Deals** and one on **Insurance_Policy**:
   - When: a record is edited, field **Auto_Renew** is modified (any change).
   - Condition: none beyond that. The function decides who changed it.
   - Action: Function `a7_auto_renew_change`, with module name `Deals` or `Insurance_Policy` and the record id.
5. Do **not** enable "trigger workflow" on the writes Creator makes to the Deal (`CRM.sync_auto_renew`); the function also ignores a Stripe or Checkout change made in the last 120 seconds, as a second guard.
6. The confirmation email in the spec is a separate workflow email on the same field. It is not part of this function.

## How it avoids a loop

| Change | Seen as | A7 does |
|---|---|---|
| Creator sync from Stripe (source Stripe, just now) | system | nothing |
| Checkout sets the choice (source Checkout, just now) | system | nothing |
| Portal switch (source Portal, just now) | portal | pushes to Stripe, no log row |
| Staff edits the checkbox in the CRM | staff | pushes to Stripe, then sets source CRM, changed on, and one `Renewal_Preference_Log` row |

Writing `Auto_Renew_Changed_On` and `Auto_Renew_Changed_Source` does not re-run the rule, because the rule watches `Auto_Renew` only.

## Tests

| # | Do this | Expect |
|---|---|---|
| A7-1 | In the CRM, untick Auto_Renew on a Deal with an active monthly subscription | Stripe shows `cancel_at` at the term end date, the Deal shows source CRM and a new log row, and `Creator.Subscription.Auto_Renew` is false |
| A7-2 | Tick it again | `cancel_at` cleared in Stripe, a second log row |
| A7-3 | Untick it in the portal (My account) | Stripe `cancel_at` set, one log row (the portal's), source stays Portal |
| A7-4 | Change the schedule in the Stripe Dashboard | Creator's sync sets the Deal with source Stripe. A7 does nothing and there is no loop |
| A7-5 | Untick on a record with no Subscription in Creator (an unpaid draft) | Nothing changes in Stripe, an `info` line, the checkbox stays as set |
| A7-6 | Make Creator refuse (wrong secret) | A Task "Auto-renew did not reach Stripe" on the record |

## Open points for the CRM and Creator developers

- **Report name and field names** (`Subscription_Report`, `Stripe_Subscription_ID`, `Term_End` date format) follow the Creator forms but are unchecked from the CRM side.
- **Does an API write trigger the workflow?** The portal writes through the CRM API. Confirm the rule fires for API edits (test A7-3). If not, the portal route must call Creator itself.
- **CRM clock:** if the signature fails on time, read the time from Creator, as `verify_crm_request` notes.

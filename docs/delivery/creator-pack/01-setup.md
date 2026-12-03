# Part 1: setup (step A, and the configuration in step D)

Do this once, before creating the functions. Everything is Development and Stripe test mode.

## 1. CRM

| Where | Add | Used by |
|---|---|---|
| **Membership_Extension** | A single line text field, label `Stripe Checkout Session ID`, API name `Stripe_Checkout_Session_ID`. If the module already has a suitable text field for a payment reference, tell me its API name and use that instead | P2, P3 (no duplicate add-ons on a retry) |

The renewals fields (`Auto_Renew`, `Renewal_Status`, `Renewal_Premium`, `Territory_Code` and the rest) are in `crm-configuration.md` and are built by the CRM developer. Creator's CRM connection needs **read and write** on them. The CRM territory field is `Territory_Code` (Zoho reserves the label Territory). The form fields below named `Territory` are Creator's own.

## 2. Creator forms and fields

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

New form **Transaction Ledger** (the Bdx ledger, CR7), with `Ledger_Key` **unique**: `Ledger_Key`, `Transaction_Type` (New Business, Renewal, Endorsement, Cancellation), `Stripe_Invoice_ID`, `Policy_ID`, `Previous_Policy_ID`, `Revision_ID`, `Broker_Reference_ID`, `Primary_Membership_ID`, `Hiscox_Policy_Reference`, `Territory`, `Processed_Date`, `Effective_Date`, `Term_Start`, `Term_End`, `Days_Covered` (number), `Gross_Premium`, `IPT_Rate`, `IPT_Amount`, `Commission_Rate`, `Commission_Amount`, `Net_Payable_To_Hiscox`, `Total_Payable_By_Client` (all decimals), `Currency`, `Bdx_Month`, `Hiscox_Group`.

New form **Bdx Rates** (dated configuration, no constants): `Territory`, `Effective_From` (date), `Commission_Rate` (decimal, percent), `IPT_Rate` (decimal, percent). Seed: `uk` from 1 Jan 2026 at 37.5 and 12; `ci` and `iom` at 37.5 and 0 (Hiscox to confirm).

Confirm on the existing forms: the **Skipped** choice exists on the Status field of **Stripe Webhook Log**.

## 3. App variables

| Variable | Value |
|---|---|
| `Stripe.stripe_write_secret` | A **restricted test** key with write access to subscriptions, subscription schedules and invoices only. A key that does not start `sk_test_` or `rk_test_` is refused by the code |
| `Renewals.crm_shared_secret` | 32 random bytes, hex (`openssl rand -hex 32`). A **different** secret for Development and Production. Shared only with the CRM function |
| `Renewals.grace_days` | `14` (`0` means treat the first failure as final) |
| `Renewals.zero_tax_id` | The Books tax id for a zero-rated, no-VAT line |
| `Renewals.signature_window_seconds` | `900` |

The existing read key (`Stripe.stripe_secret`) is unchanged.

## 4. Stripe (test mode)

- **Webhook events** to the Creator endpoint: `checkout.session.completed`, `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`. Add `checkout.session.expired` and confirm `Stripe Webhook Log` receives it.
- **Revenue recovery:** custom retries with gaps of **3, 4 and 7 days** (attempts on days 3, 7 and 14), then **cancel the subscription** (the Q3 default).
- **A restricted key** for writes (section 3).

## 5. Creator configuration

| Job | Where |
|---|---|
| The form workflow on **Stripe Webhook Log** (on create, on success) runs `Stripe.process_log_row(input.ID)`. Confirm it fires for a row inserted by the receiver function. If it does not, call `process_log_row` at the end of the receiver | Workflows |
| A **schedule** that runs `Creator.apply_scheduled_revisions` once a day, early morning UK time (Creator's lowest frequency is daily). Confirm the daily housekeeping and reconciliation schedules also exist | Schedules |

## 6. Custom APIs for the CRM (step D, after the functions exist)

Four Creator custom APIs, each calling one function. Creator needs a key on a custom API: use the **public key**, which is not the secret. The real control is the signature. Full detail, the signature rule and the response shape are in [03-renewals-spec.md](03-renewals-spec.md) section 3.

| Endpoint | Function |
|---|---|
| `POST /renewals/auto-renew` | `Creator.set_auto_renew` |
| `POST /renewals/pause` | `Creator.pause_collection` |
| `POST /renewals/resume` | `Creator.resume_collection` |
| `POST /renewals/price` | `Creator.set_renewal_price` |

# Part 7: Round 3 test findings and patches (step F)

**From:** Tega Oghoro, A2Z Cloud. **For:** the Creator developer. **Date:** 9 December 2026. **Development and Stripe test mode only.**

On 8 December I paid one monthly Associate-with-insurance checkout with a test card and read the result in Creator, the CRM and the portal. The pipeline works end to end. Reading the saved Creator code and the Books invoice afterwards turned up six things to change. Each has the exact lines. **Nothing in this document has been applied to Creator.** Apply the patches in the same way as Part 3: compare each Find block with your saved code first, and tell me where yours differs.

## 1. What the test showed

Test payment: Full Member (Non-Salon) with insurance, monthly, £25.19 first payment then £15.19 a month, paid 8 December 2026 at 20:35.

| Where | Result |
|---|---|
| Stripe log | `checkout.session.completed` **Processed**. `invoice.paid` and `customer.subscription.created` **Skipped** by design ("First invoice: handled from its checkout.session.completed row" and "The Subscription record is made from the checkout row") |
| Creator `Subscription` #127 | Active, Monthly, first payment 25.19, term 08-Dec-2026 to 07-Dec-2027. `Cancel_At_Period_End` false, `Term_End` blank (no scheduled end), no `Sync_Error`. **`Auto_Renew` false. `Later_Payment_Amount` blank** (F4) |
| CRM Deal | Stage Active, `Payment_Status` Paid, `Stripe_Subscription_ID` set. `Auto_Renew` ticked (the CRM field default). **`Auto_Renew_Changed_Source`, `Auto_Renew_Changed_On`, `Consent_Text_Version` and `Consent_Given_On` all blank** (F3) |
| CRM policy BG000179 | Application Status Completed, Paid, Monthly, 8 Dec 2026 to 7 Dec 2027, Risk Status Clear. The portal writes `Auto_Renew` on the policy itself at checkout (`insurance.js`), so no Creator change is needed |
| Books invoice INV-000161 | Posted and Paid, £25.19. **No separate admin fee line**: the folded £6.08 membership line is split zero-rate £4.20 and standard-rate £1.88, so VAT is £1.98 where it should be about £2.16. The smaller monthly accreditation invoice INV-000160 is right (it has a "Monthly Payment Admin Fee" line of £1.50 with VAT £0.25) because its session still carried `monthly_plan`. The session for #127 had 56 keys and **no `monthly_plan`** (F5) |
| Stripe log, expired sessions | A dozen `checkout.session.expired` rows from 20:14 to 20:33 are still **Processing** with no error message (F1) |

**The portal no longer sends `cancel_at`.** Stripe Checkout rejects it ("Received unknown parameter: subscription_data[cancel_at]"), and your own functions treat any scheduled end as "auto-renew off" (`CRM.sync_auto_renew`) and an ended subscription as Cancelled (`Creator.process_subscription_event`). So the fixed 12 payments (D3) is withdrawn, and a monthly subscription has **no scheduled end while auto-renew is on**. `Creator.set_auto_renew` is the only thing that sets one. Tests T4 and T5 in [04-tests.md](04-tests.md) read accordingly: a monthly plan carries on, and an end appears only after auto-renew is turned off.

## 2. F1 (do first): two handlers never run, because of their status guard

`Stripe.process_log_row` and the workflow "Process Stripe Webhook Log" only call a handler when the row is **Processing** (the workflow runs "if Status == Processing"). Every handler that worked (`process_recurring_payment`, `process_payment_failure`, `process_refund_event`, `expire_insurance_change`, `process_subscription_event`) therefore accepts **Processing or Failed**. Two of the new handlers accept **Received or Failed**, so they return "skipped" without changing the row, and the row stays at Processing for ever.

**Effect.** No `checkout.session.expired` row is handled: Pending waivers are never made Void and Reserved voucher redemptions are never released. No renewal `invoice.payment_failed` row is handled: CR3 (renewal final failure) and the retry notes never run.

### 2.1 `Creator.handle_checkout_expired`, stage 0

Find:

```deluge
		if((current_status != "Received" && current_status != "Failed") || event_type != "checkout.session.expired")
```

Replace with:

```deluge
		if((current_status != "Processing" && current_status != "Failed") || event_type != "checkout.session.expired")
```

### 2.2 `Creator.process_renewal_failure`, stage 0

Find:

```deluge
		if((log_rows.Status != "Received" && log_rows.Status != "Failed") || log_rows.Event_Type != "invoice.payment_failed")
```

Replace with:

```deluge
		if((log_rows.Status != "Processing" && log_rows.Status != "Failed") || log_rows.Event_Type != "invoice.payment_failed")
```

The later `log_rows.Status="Processing"` claim line in each function is harmless and can stay.

### 2.3 Rows already stuck

After 2.1 and 2.2, run each row that is still **Processing** (event type `checkout.session.expired` or `invoice.payment_failed`) through the dispatcher once, from a one-off script or the function tester: `thisapp.Stripe.process_log_row(<row ID>);`. Both handlers are safe to run again.

## 3. F2: voucher usage count counts the wrong rows

In the saved `Creator.handle_checkout_expired`, stage 4. The saved code has no brackets, so `&&` binds before `||` and the query matches every Reserved row of every voucher. The pack's own copy (`scripts/11`) already has the brackets.

Find:

```deluge
			counting_rows = Voucher_Redemptions[Voucher == voucher_id && Status == "Used" || Status == "Reserved"];
```

Replace with:

```deluge
			counting_rows = Voucher_Redemptions[Voucher == voucher_id && (Status == "Used" || Status == "Reserved")];
```

## 4. F3: the auto-renew choice and its consent never reach the Deal (P10 part b is not applied)

The portal does not write the membership Deal before payment, so Creator writes the opt-out and consent from the session metadata. That is P10(b) in [02-patches.md](02-patches.md), and it is **not in the saved** `CRM.fulfil_membership_purchase` or `CRM.get_or_create_crm_deal`. Today the Deal's `Auto_Renew` is ticked only because the CRM field defaults to ticked, so **a member who ticks "do not renew automatically" still shows as renewing**, and there is no record of when or how the choice was made.

The session metadata already carries the two keys (`auto_renew_opt_out`, `auto_renew_consent_version`), so the note in P10 about the portal not sending them is out of date.

In the `deal_map` block of **both** functions, straight after the line that puts `Membership_Subscription_Type`, add:

```deluge
		// The member's auto-renew choice and consent (P10 b). The portal does not write the Deal before payment.
		opted_out = ifnull(metadata.get("auto_renew_opt_out"),"false").toString() == "true";
		deal_map.put("Auto_Renew",!opted_out);
		deal_map.put("Auto_Renew_Changed_On",zoho.currenttime.toString("yyyy-MM-dd'T'HH:mm:ssXXX"));
		deal_map.put("Auto_Renew_Changed_Source","Checkout");
		deal_map.put("Consent_Text_Version",ifnull(metadata.get("auto_renew_consent_version"),"").toString());
		deal_map.put("Consent_Given_On",zoho.currenttime.toString("yyyy-MM-dd'T'HH:mm:ssXXX"));
```

This version adds `Auto_Renew_Changed_On`, which the P10 text left out. In the saved code the line to anchor on is `deal_map.put("Membership_Subscription_Type",ifnull(metadata.get("subscription_type"),"").toString().proper());` (line 66 of `fulfil_membership_purchase`, line 112 of `get_or_create_crm_deal`).

## 5. F4: the Creator Subscription row ignores the member's choice and the monthly amount

The `Subscription` form's `Auto_Renew` has `initial value = false`, and `get_or_create_subscription_record` never sets it, so every new subscription says auto-renew is **off**. Because the CRM says on, the next `customer.subscription.updated` event makes `CRM.sync_auto_renew` find a mismatch and write `Auto_Renew` true with source "Stripe", which is wrong history. `Later_Payment_Amount` is never filled either.

### 5.1 `Creator.get_or_create_subscription_record`

Update the header comment's key list to add `auto_renew, later_payment_amount`. Then in the `insert into Subscription` block, find:

```deluge
First_Payment_Amount=data.get("first_payment_amount")
```

Replace with:

```deluge
First_Payment_Amount=data.get("first_payment_amount")
Later_Payment_Amount=data.get("later_payment_amount")
Auto_Renew=ifnull(data.get("auto_renew"),true)
```

A caller that sends neither key still gets auto-renew on and a blank later amount.

### 5.2 The two callers

In `Creator.process_membership_payment` (saved lines 152 to 165) and `Creator.process_accreditation_payment` (saved lines 102 to 115), `monthly_plan` is already parsed earlier in each function. Directly before the line `sub_result = thisapp.Creator.get_or_create_subscription_record(sub_data);`, add:

```deluge
		// The member's auto-renew choice, and the monthly amount after the first payment (both from the session metadata).
		opted_out = ifnull(metadata.get("auto_renew_opt_out"),"false").toString() == "true";
		sub_data.put("auto_renew",!opted_out);
		later_payment = ifnull(monthly_plan.get("later_payment"),"").toString();
		if(later_payment != "")
		{
			sub_data.put("later_payment_amount",later_payment.toDecimal());
		}
```

`monthly_plan.later_payment` is a string in pounds (for example `15.19`). It is only present on monthly plans, and not at all when the session metadata is near Stripe's 50 key limit (the plan is then on the subscription, not the session), so the amount may be blank on a very large basket: leave it blank rather than fail.

If P10 is applied, the variable `opted_out` is declared in a different function from the one in 5.2, so there is no clash. Declare it once per function.

## 6. F5: use `monthly_plan` from the subscription when the session has none

A large monthly basket (membership, insurance, Join page details) fills Stripe's 50 metadata keys, so the portal leaves `monthly_plan` out of the **session**. `Books.expand_combined_lines` then has no `admin_fee`, the £1.50 admin fee is not split into its own line, and the VAT is wrong (see the Books row in section 1). Later monthly invoices read the same stored snapshot (`Subscription.Checkout_Metadata_JSON`), so they are wrong too.

The portal now puts `monthly_plan` on the **subscription** metadata for every monthly plan (portal PR 267), which has its own 50 keys. Creator should read it from there when the session lacks it, and add it to the metadata it stores, so every later invoice finds it. This needs portal PR 267 to be deployed first. Subscriptions created before it have no `monthly_plan` anywhere and cannot be fixed this way.

### 6.1 `Creator.process_membership_payment` and `Creator.process_accreditation_payment`

`subscription_id` is already set (`subscription_id = session.get("subscription");`, saved line 82 in the first function and 61 in the second) before the `monthly_plan` block. In each function, find:

```deluge
monthly_plan = Map();
if(ifnull(metadata.get("monthly_plan"),"") != "")
{
	monthly_plan = metadata.get("monthly_plan").toMap();
}
```

Replace with:

```deluge
// A large basket cannot carry monthly_plan on the session (Stripe's 50 key limit). The portal keeps it on the subscription.
// Add it to the metadata so the stored snapshot (Checkout_Metadata_JSON) has it for every later invoice too.
if(ifnull(metadata.get("monthly_plan"),"") == "" && subscription_id != null)
{
	plan_subscription = thisapp.Stripe.call_stripe_api("https://api.stripe.com/v1/subscriptions/" + subscription_id,"GET",null);
	plan_json = ifnull(ifnull(plan_subscription.get("metadata"),Map()).get("monthly_plan"),"").toString();
	if(plan_json != "")
	{
		metadata.put("monthly_plan",plan_json);
	}
}
monthly_plan = Map();
if(ifnull(metadata.get("monthly_plan"),"") != "")
{
	monthly_plan = metadata.get("monthly_plan").toMap();
}
```

`metadata` is stored later as `Checkout_Metadata_JSON` (`sub_data.put("metadata_json",metadata.toString());`), which is what `process_recurring_payment` reads as `snapshot`, so that function needs no change. If the Stripe read fails, `plan_subscription.get("metadata")` is null and the block does nothing, which is today's behaviour.

An invoice that has already been posted without the admin fee line (INV-000161) is not corrected by this. Credit and re-issue it in Books if the test data matters.

## 7. Still open (not for Creator to do now)

1. **No CRM automation calls `Creator.set_auto_renew`.** I scrolled the whole CRM workflow rule list: none is on `Auto_Renew`, so turning auto-renew off in the portal or the CRM changes only the CRM, and Stripe keeps charging. The brief calls this A7. It is a CRM workflow on the Deal and the policy, "Auto_Renew edited" then a signed call to `POST /renewals/auto-renew` (see `03-renewals-spec.md` section 3). `set_auto_renew` and `sync_auto_renew` are still marked draft and untested.
2. **A future-dated start with a joining fee.** Checkout will not take `proration_behavior: none` with a one-time price, so the first monthly payment cannot be moved to the policy date there. The portal bills from the payment date in that case. A trial to the start date would work in Checkout, but the first invoice after a trial has `billing_reason=subscription_cycle`, which `process_recurring_payment` (CR1) would read as a renewal. Decide with the Guild before changing anything.

## 8. Tests to run after applying

Send me the result of each. Use test card `4242 4242 4242 4242` unless stated.

| # | What to do | Expected |
|---|---|---|
| R3-1 | Expire a checkout: start a payment in the portal, then start a second payment for the same service so Stripe expires the first | The `checkout.session.expired` row goes to **Processed**. A Pending waiver saved for that session is **Void** |
| R3-2 | Re-run stuck rows (2.3) | Each goes to Processed or, with a reason in the error message, Failed. None stays at Processing |
| R3-3 | A failed renewal payment (card `4000 0000 0000 0341` on a test clock renewal) | `invoice.payment_failed` goes to **Processed** through `process_renewal_failure`, and the retry notes appear |
| R3-4 | Pay a monthly checkout and leave the auto-renew tick box **unticked** | `Subscription.Auto_Renew` true, `Later_Payment_Amount` equals the portal's "then £x a month", Deal `Auto_Renew` true, source **Checkout**, consent version and dates filled |
| R3-5 | Pay a monthly checkout with the box **ticked** ("do not renew automatically") | `Subscription.Auto_Renew` false, Deal `Auto_Renew` **false**, source **Checkout**. No `cancel_at` on the Stripe subscription |
| R3-6 | After R3-4, change anything on the subscription in Stripe so a `customer.subscription.updated` event fires | `sync_auto_renew` reports `in_sync`. Nothing is written back to the Deal |
| R3-7 | Create a Reserved voucher redemption for two vouchers, then expire a session that reserved one | Only that voucher's `Current_Usage_Count` changes |
| R3-8 | After portal PR 267 is deployed, pay the biggest monthly basket (membership, insurance, Join page details) | The session has no `monthly_plan`, the subscription does. The Books invoice has a separate **Monthly Payment Admin Fee £1.50 with VAT £0.25**, the membership lines add up to the monthly share without it, and the next monthly invoice (test clock) is split the same way |

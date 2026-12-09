# Part 3: patches to the saved functions (step C)

Twelve patches (P1 to P12, plus the Round 3 follow-ups in Part 7), one block per function, in the order to apply them. Create all the new functions in [scripts/](scripts/) **first**. Compare each Find block with your saved code before changing anything.

| # | Function | Change | Needs script |
|---|---|---|---|
| P1 | `Creator.get_or_create_invoice_record` | Accept a payment with no Stripe invoice | |
| P2 | `CRM.create_membership_extension` | Save the checkout session on each row | |
| P3 | `Creator.process_membership_change` | No duplicate flat add-ons on a retry | |
| P4 | `Stripe.get_line_sku` | Honour a SKU override | |
| P5 | `Books.build_invoice_lines` | Carry `no_vat`, apply a zero tax override | |
| P6 | `Creator.process_membership_payment` | Prepare the Books lines (CR8, CR9) | 10 |
| P7 | `Creator.process_accreditation_payment` | Stop setting Verified, and prepare the Books lines | 10 |
| P8 | `Creator.process_recurring_payment` | Prepare the Books lines, and complete the renewal (CR1) | 04, 10 |
| P9 | `Creator.process_subscription_event` | Sync auto-renew from Stripe (CR4) | 07 |
| P10 | `CRM.fulfil_membership_purchase`, `CRM.get_or_create_crm_deal` | Session reference on extensions, and `Auto_Renew` with consent | |
| P11 | `CRM.apply_policy_revision` | A removed cover row is Cancelled, and where `Document_Status` lives | |
| P12 | `Stripe.process_log_row` | **Last.** The expired-checkout route and the payment-failed route | 05, 11 |
| P13 to P17 | See [06-round3-findings-and-patches.md](06-round3-findings-and-patches.md) | Round 3 test findings, 9 December: the status guard on `handle_checkout_expired` and `process_renewal_failure` (do first), the voucher count brackets, P10(b) still to apply, and `Auto_Renew` and the later amount on the Subscription row | |

**P2, P3 and P10 together.** P2 adds a tenth parameter to `create_membership_extension`, so every caller must pass it in the same sitting or Creator reports a wrong number of parameters. Search the whole app for `create_membership_extension(`. The callers are in P3 and P10.

---

## P1. `Creator.get_or_create_invoice_record`: payments with no invoice

A one-off payment (an additional venue, an insurance change, a membership change) has no Stripe invoice. Those handlers send `invoice_id` blank and a `payment_intent_id`. If your saved copy already keys a blank `invoice_id` on `payment_intent_id`, skip this.

**Find:**

```deluge
		inv_key = ifnull(data.get("invoice_id"),"").toString();
		if(inv_key == "")
		{
			return {"status":"error","message":"invoice_id is required (one-off payments without a Stripe invoice need a different key)"};
		}
```

**Replace with:**

```deluge
		// A subscription payment is keyed on its Stripe invoice id.
		// A one-off payment has no invoice, so it is keyed on its payment intent id (pi_...).
		// The same Stripe_Invoice_ID field holds either, so a retry always finds the same row.
		inv_key = ifnull(data.get("invoice_id"),"").toString();
		if(inv_key == "")
		{
			inv_key = ifnull(data.get("payment_intent_id"),"").toString();
		}
		if(inv_key == "")
		{
			return {"status":"error","message":"Neither invoice_id nor payment_intent_id was supplied, so there is no key for this payment."};
		}
```

---

## P2. `CRM.create_membership_extension`: save the checkout session on each row

Needs the CRM field from [01-setup.md](01-setup.md) section 1. **Replace the whole function.** Parameters, in order: `string deal_id`, `string extension_type`, `string crm_branch`, `int quantity`, `decimal final_price`, `string start_date`, `string end_date`, `string ext_status`, `string ext_payment_status`, **`string session_ref`** (new). Return type: map.

```deluge
map CRM.create_membership_extension(string deal_id, string extension_type, string crm_branch, int quantity, decimal final_price, string start_date, string end_date, string ext_status, string ext_payment_status, string session_ref)
{
	ext = Map();
	ext.put("Name","Membership - " + extension_type);
	ext.put("Extension_Type",extension_type);
	if(crm_branch != null && crm_branch != "")
	{
		ext.put("Membership_Branch",crm_branch);
	}
	ext.put("Quantity",quantity);
	ext.put("Membership_Extension",deal_id);
	ext.put("Status",ext_status);
	ext.put("Payment_Status",ext_payment_status);
	ext.put("Start_Date",start_date);
	ext.put("End_Date",end_date);
	ext.put("Base_Price",(final_price / quantity).round(2));
	ext.put("Final_Price",final_price);
	// The checkout session that paid for this row, so a retry can find what this payment already made
	if(session_ref != null && session_ref != "")
	{
		ext.put("Stripe_Checkout_Session_ID",session_ref);
	}
	ext_response = zoho.crm.createRecord("Membership_Extension",ext);
	if(ext_response != null && ext_response.get("id") != null)
	{
		return {"status":"success","id":ext_response.get("id")};
	}
	return {"status":"error","message":ifnull(ext_response,"no response").toString()};
}
```

---

## P3. `Creator.process_membership_change`: no duplicate flat add-ons

If a flat add-on is created and a later write fails, a retry must not create it again. In `process_membership_change`, find the block that starts with the comment `// ---- Stage 3: CRM.` and ends just before `// ---- Stage 4: Books`. **Replace that whole block** with the one below. Also **delete**, if your saved code has them from the earlier draft, the `inv_pre = Invoice_Records[ID == inv_rec_id];` guard and the `marker_rec.crm_membership_id=deal_id;` loop. Keep the final `inv_rec.crm_membership_id=deal_id;` loop near the end. The block uses the `branch_map` the function defines at the top.

```deluge
		// ---- Stage 3: CRM. Membership_Extension rows that do not exist yet. ----
		// Every row made here carries this payment's checkout session id (Membership_Extension.Stripe_Checkout_Session_ID).
		// A retry looks for rows with this session id first, so it creates only what is missing, and nothing twice.
		//
		// Rows the member already has on the Deal: a branch the member already holds is not added again.
		existing_keys = List();
		existing_ext = zoho.crm.searchRecords("Membership_Extension","(Membership_Extension.id:equals:" + deal_id + ")");
		if(existing_ext != null)
		{
			for each  ext_row in existing_ext
			{
				existing_keys.add(ifnull(ext_row.get("Extension_Type"),"").toString() + "|" + ifnull(ext_row.get("Membership_Branch"),"").toString());
			}
		}
		// Rows this payment already made (a retry)
		session_keys = List();
		session_ext = zoho.crm.searchRecords("Membership_Extension","(Stripe_Checkout_Session_ID:equals:" + session_id + ")");
		if(session_ext != null)
		{
			for each  s_row in session_ext
			{
				session_keys.add(ifnull(s_row.get("Extension_Type"),"").toString() + "|" + ifnull(s_row.get("Membership_Branch"),"").toString());
			}
		}
		created_count = 0;
		failures = List();
		secondary_branches = ifnull(metadata.get("secondary_branches"),"").toString();
		if(secondary_branches != "")
		{
			branch_list = secondary_branches.toList(",");
			// The amount is shared across the branches bought in this payment
			per_branch = (ifnull(metadata.get("branch_addon_amount"),"0").toDecimal() / branch_list.size()).round(2);
			for each  sb in branch_list
			{
				crm_branch = branch_map.get(sb.trim());
				branch_key = "Branch|" + ifnull(crm_branch,"");
				if(crm_branch != null && !existing_keys.contains(branch_key) && !session_keys.contains(branch_key))
				{
					branch_result = thisapp.CRM.create_membership_extension(deal_id,"Branch",crm_branch,1,per_branch,effective_date,membership_expiry,"Active","Paid",session_id);
					if(branch_result.get("status") == "success")
					{
						created_count = created_count + 1;
					}
					else
					{
						failures.add(branch_result.toString());
					}
				}
			}
		}
		addons_map = Map();
		if(ifnull(metadata.get("addons"),"").toString() != "")
		{
			addons_map = metadata.get("addons").toMap();
		}
		addon_types = Map();
		addon_types.put("bundle","Bundle");
		addon_types.put("certificate","Certificate");
		addon_types.put("badge","Badge");
		addon_types.put("sticker","Sticker");
		for each  addon_key in addon_types.keys()
		{
			addon_qty = ifnull(addons_map.get(addon_key),0).toString().toLong();
			addon_label = addon_types.get(addon_key);
			// A flat item bought mid-term is a NEW purchase each time, so the member already having one does not stop it.
			// Only a row already made by THIS payment (this session id) stops it, which is what makes a retry safe.
			if(addon_qty > 0 && !session_keys.contains(addon_label + "|"))
			{
				addon_amount = ifnull(metadata.get(addon_key + "_amount"),"0").toDecimal();
				addon_result = thisapp.CRM.create_membership_extension(deal_id,addon_label,"",addon_qty.toLong(),addon_amount,effective_date,membership_expiry,"Active","Paid",session_id);
				if(addon_result.get("status") == "success")
				{
					created_count = created_count + 1;
				}
				else
				{
					failures.add(addon_result.toString());
				}
			}
		}
		if(failures.size() > 0)
		{
			thisapp.Stripe.set_log_status(log_id,"Failed","Some Membership_Extension records failed (a retry creates only the missing ones): " + failures.toString());
			return {"status":"error","message":failures.toString()};
		}
```

---

## P4. `Stripe.get_line_sku`: honour a SKU override

At the very top of the function, add (the combined-line and no-VAT pre-pass sets `sku_override` on the synthetic lines it makes):

```deluge
	if(line.get("sku_override") != null)
	{
		return {"status":"success","sku":line.get("sku_override"),"source":"override"};
	}
```

---

## P5. `Books.build_invoice_lines`: carry `no_vat` and apply a zero tax override

Two edits.

**(a)** In Pass 1, in the `items.add({...})` map, add the key `"no_vat":ifnull(line.get("no_vat"),false)`.

**(b)** In Pass 3, directly **after** the lines that put `tax_id` on `books_line` (the ones that read `item.get("tax_id")`), add:

```deluge
					// No-VAT territory (CR9): a zero tax override. A membership line already sits on a zero-rated -ZERO item,
					// so this matters for other no-VAT lines (for example MEM-ADMIN).
					if(it.get("no_vat") == true && ifnull(thisapp.variables.Renewals.zero_tax_id,"") != "")
					{
						books_line.put("tax_id",thisapp.variables.Renewals.zero_tax_id);
					}
```

Check Books accepts a per-line tax override (`territory-ipt-vat-spec.md` C1 to C6, test T9).

---

## P6. `Creator.process_membership_payment`: prepare the Books lines (CR8, CR9)

Directly **before** the call to `Books.build_invoice_lines` (and before the discount entries block that feeds it), add:

```deluge
		// CR8 and CR9: split a combined monthly line into the item and the admin fee, and mark no-VAT territories.
		// Fails closed: if the lines cannot be prepared, nothing is posted to Books.
		monthly_plan = Map();
		if(ifnull(metadata.get("monthly_plan"),"") != "")
		{
			monthly_plan = metadata.get("monthly_plan").toMap();
		}
		territory = ifnull(metadata.get("territory"),"").toString();
		expanded = thisapp.Books.expand_combined_lines(stripe_lines,monthly_plan,territory);
		if(expanded.get("status") != "success")
		{
			thisapp.Stripe.set_log_status(log_id,"Failed","Books lines could not be prepared: " + expanded.get("message"));
			return {"status":"error","message":"Books lines failed"};
		}
		stripe_lines = expanded.get("lines");
```

Also store `Territory` and `Vat_Treatment` (`none` for `ci`, `gi` and `international`, otherwise `standard`) on the Invoice Record and the Subscription record when they are created. Creator also writes the territory to the CRM: set `Territory_Code` on the Deal (membership) from the Stripe `territory` metadata when the Deal is created or updated, and on the `Insurance_Policy` if the portal has left it blank.

---

## P7. `Creator.process_accreditation_payment`: stop setting Verified, and prepare the Books lines

**(a) Do not set Verified.** The Guild verifies an accreditation by hand after payment (UAT item 7.1). The portal creates every new accreditation as `Unverified`, so leaving the field alone keeps it that way. In Stage 3, in the `crm_payload` block, **delete this one line**:

```deluge
			crm_payload.put("Accreditation_Status","Verified");
```

Everything else in that block stays (`Application_Stage` Paid, `Payment_Status` Paid, the session id, the log id). Check with the CRM workflow owner that no workflow depends on the status becoming Verified at payment: the update is sent with `{"trigger":{"workflow"}}`.

**(b) Prepare the Books lines.** Directly before the call to `Books.build_invoice_lines`, add the same block as P6 (it uses this function's `metadata`, `stripe_lines` and `log_id`).

---

## P8. `Creator.process_recurring_payment`: prepare the lines, and complete the renewal (CR1)

**(a) Prepare the Books lines.** Directly before the call to `Books.build_invoice_lines`, add the P6 block, but read `monthly_plan` and `territory` from the **Subscription snapshot** (the `metadata_json` the first payment stored, parsed with `toMap()`), then the Subscription's `Territory` field, then the CRM policy or Deal `Territory`, in that order.

**(b) Complete the renewal.** Inside the block that runs for a **new term** (the one guarded by `if(renewals_done >= 1)`), after the membership has been extended and the insurance policy renewed, add the call below. Use the variables your saved function holds: the Subscription record id, the invoice map, the log id, the purchase type, the Deal id, the id of the policy record made for the new term (the result of `CRM.renew_insurance_policy`), the id of the policy it replaced, and the new term's start and end dates. An instalment inside the term, and any invoice that does not start a new term, must **not** reach this call.

```deluge
		renewal_done = thisapp.CRM.complete_renewal(sub_rec_id.toString(),invoice,log_id,purchase_type,membership_id,new_policy_id,current_policy_id,renewal_term_start,new_term_end);
		if(renewal_done.get("status") != "success")
		{
			thisapp.Stripe.set_log_status(log_id,"Failed","Renewal completion failed: " + renewal_done.get("message"));
			return {"status":"error","message":"Renewal completion failed"};
		}
```

---

## P9. `Creator.process_subscription_event`: sync auto-renew from Stripe (CR4)

In the final "Updated (and anything else)" branch, **after** the `for each sub_rec in Subscription[ID == sub_rec_id]` loop that sets `Cancel_At_Period_End`, add:

```deluge
		sync_result = thisapp.CRM.sync_auto_renew(sub_rec_id.toString(),subscription,log_id);
		if(sync_result.get("status") != "success")
		{
			thisapp.Stripe.set_log_status(log_id,"Failed","Auto-renew sync failed: " + sync_result.get("message"));
			return {"status":"error","message":"Auto-renew sync failed"};
		}
```

---

## P10. `CRM.fulfil_membership_purchase` (and `CRM.get_or_create_crm_deal`)

Two things, both in these functions.

**(a) Pass the session id to `create_membership_extension`** (needed by P2). In `fulfil_membership_purchase`, every call gets `,session_id` as the last argument. The branch call becomes:

```deluge
branch_result = thisapp.CRM.create_membership_extension(deal_id,"Branch",crm_branch,1,per_branch,membership_start,membership_expiry,"Active","Paid",session_id);
```

and the add-on call becomes:

```deluge
addon_result = thisapp.CRM.create_membership_extension(deal_id,addon_label,"",addon_qty.toLong(),addon_amount,membership_start,membership_expiry,"Active","Paid",session_id);
```

**(b) Write the auto-renew preference and consent on the Deal.** The portal does not write the membership Deal before payment, so Creator writes them from the session metadata (the T14 interface review). In the `deal_map` block of **both** functions, add (`Auto_Renew` is a checkbox in the CRM, `crm-configuration.md` 4.2; if the portal setting `PORTAL_AUTO_RENEW_FIELD` names a different field, use that):

```deluge
			opted_out = ifnull(metadata.get("auto_renew_opt_out"),"false").toString() == "true";
			deal_map.put("Auto_Renew",!opted_out);
			deal_map.put("Auto_Renew_Changed_Source","Checkout");
			deal_map.put("Consent_Text_Version",ifnull(metadata.get("auto_renew_consent_version"),""));
			deal_map.put("Consent_Given_On",zoho.currenttime.toString("yyyy-MM-dd'T'HH:mm:ssXXX"));
```

Also set the Creator `Subscription.Auto_Renew` after `get_or_create_subscription_record` returns (`!opted_out`). The two `auto_renew_*` keys are not in `metadataContract.js` yet: that is a portal change, and until it is made the keys are blank and the Deal gets `Auto_Renew` on.

---

## P11. `CRM.apply_policy_revision`: removed cover, and where `Document_Status` lives

**(a) A removed cover row is `Cancelled`, a replaced one `Superseded`.** At the moment every ended cover row is set to `Superseded`.

**Edit 1.** Directly above the comment `// 3a. The Draft cover rows made for this revision become Active.`, add:

```deluge
		// The ids of the cover rows that a new row in this revision replaces. They are Superseded. Any other cover row this
		// revision ends is a removal, and is Cancelled.
		replaced_ids = List();
```

**Edit 2.** In the 3a loop, find:

```deluge
			superseded = ext.get("Supersedes_Extension");
			if(superseded != null && superseded.get("id") != null && ext.get("Effective_From") != null)
			{
```

and replace with:

```deluge
			superseded = ext.get("Supersedes_Extension");
			if(superseded != null && superseded.get("id") != null)
			{
				replaced_ids.add(superseded.get("id").toString());
			}
			if(superseded != null && superseded.get("id") != null && ext.get("Effective_From") != null)
			{
```

**Edit 3.** In step 3c, find:

```deluge
				if(ending.get("module") == "Insurance_Extension")
				{
					ending_map.put("Status","Superseded");
				}
```

and replace with:

```deluge
				if(ending.get("module") == "Insurance_Extension")
				{
					if(replaced_ids.contains(ending.get("id").toString()))
					{
						ending_map.put("Status","Superseded");
					}
					else
					{
						ending_map.put("Status","Cancelled");
					}
				}
```

**(b) Where `Document_Status` lives.** The function assumes the field is on `Policy_Revisions`. **Look in the CRM (Setup, Modules, the module's fields), confirm which module holds the endorsement `Document_Status`, and tell me.** Leave the variable `document_status_module = "Policy_Revisions";` as it is if that is right. Then find the step 5 update:

```deluge
		doc_response = zoho.crm.updateRecord(document_status_module,revision_id.toLong(),{"Document_Status":"Regenerate"},{"trigger":{"workflow"}});
```

and replace with:

```deluge
		// The id to update depends on the module that holds Document_Status
		document_record_id = revision_id;
		if(document_status_module == "Insurance_Policy")
		{
			document_record_id = ifnull(ifnull(revision.get("Policy"),Map()).get("id"),"").toString();
		}
		doc_response = zoho.crm.updateRecord(document_status_module,document_record_id.toLong(),{"Document_Status":"Regenerate"},{"trigger":{"workflow"}});
```

---

## P12. `Stripe.process_log_row`: the routes (last)

One edit carries every route from both parts. Apply it **after** scripts 05 and 11 exist.

**Find** the route that sends `checkout.session.expired` to `Creator.expire_insurance_change`, and the route that sends `invoice.payment_failed` to `Creator.process_payment_failure`. Replace both with:

```deluge
		// An expired checkout. The handler decides by the session's type: an insurance change still goes to
		// expire_insurance_change (which it calls itself), anything else has its waiver voided.
		if(event_type == "checkout.session.expired")
		{
			return thisapp.Creator.handle_checkout_expired(log_id);
		}
		//
		// A failed payment. A renewal has its own handler; it hands everything else to the existing process_payment_failure.
		if(event_type == "invoice.payment_failed")
		{
			return thisapp.Creator.process_renewal_failure(log_id);
		}
```

If either route does not exist yet in your dispatcher, paste the matching block above the final "Everything else ... has no handler yet" lines. Leave the other routes as they are: `invoice.paid` with `subscription_cycle` already goes to `process_recurring_payment` (P8 adds CR1 inside it), and `customer.subscription.updated` already goes to `process_subscription_event` (P9 adds the sync inside it).

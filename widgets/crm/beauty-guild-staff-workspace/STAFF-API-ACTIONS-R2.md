# Staff API actions added or changed by Round 2 (for Meghana)

The widget calls the portal only through the CRM function `staff_api_call(action, body)`, which maps each action name to one fixed route (see `docs/delivery/staff-api-handoff.md`). A GET action sends its body fields as the query string, as `cover` and `membership_options` already do. This file lists what phase B (journey, review, payment) needs. Phases C and D add to it.

## New actions

| Action | Method | Route | Body (query for a GET) | Returns | Used for |
|---|---|---|---|---|---|
| `payment_status` | GET | `/staff/payment-status` | `link` (the Stripe link the widget was given) or `sessionId` | `{ payment: { sessionId, status: waiting, paid or expired, paid, amountTotalPence, currency, contactId, service } }` | The review page polls it every 5 seconds after a link is made, until paid or expired. Route is built (PR #219, `PORTAL_STAFF_PAYMENT_RETURN_ENABLED`). |
| `address_find` | GET | `/staff/address/find` | `text` (3 to 100 characters), optional `container` | `{ items: [{ Id, Type, Text, Description }] }` | Address lookup on the Membership details step. |
| `address_retrieve` | GET | `/staff/address/retrieve` | `id` | `{ address: { addressLine1, addressLine2, addressLine3, town, county, postcode, country } }` | Fills the address fields when an address is picked. |

**The two address routes do not exist yet.** The portal has `/address/find` and `/address/retrieve` (Loqate), but they are public customer routes, not signed staff routes, so the widget cannot reach them. They need thin staff versions (signed, role checked, same Loqate code) before the lookup works. Until then the widget shows "Address lookup is not available yet. Type the address in the fields below." and carries on, so nothing is blocked.

## Existing actions, new behaviour

| Action | Change |
|---|---|
| `quote` (POST `/staff/quote`) | The body no longer sends a chosen primary `branch`. `branch` is derived from the Interests answers in the Guild order (Beauty, Holistic, Nails, Hair) and `interests` (comma separated: `hair,beauty,nails,holistic`) is added. For a membership with insurance, `answers.working` is now a list. `billing` is chosen on the review page. |
| `payment_link` (POST `/staff/payment-link`) | The body always carries an explicit `start` (YYYY-MM-DD, today if the agent never changed it), because the cleared-referral answers hash includes it (P3c, PR #230). `accepted: 'yes'` follows the single Terms of Business tick on the declarations step. When a link was refused as a referral, the widget keeps the `details.reference` policy id and sends it as `policyId` on the next try, so a cleared referral is honoured (P3b, PR #221). |
| any | The widget now reads `code` and `details` from an error response (the function must return the portal's error body, `{ error, code, details }`, unchanged for the widget to see `REFERRAL_NOT_CLEARED` and `REFERRAL_REQUIRED`). |

## Nothing to add for

`drafts_save`, `drafts_update`, `membership_options`, `cover`, `accreditation_submit`: unchanged.

## Phase C (construction, staff rules): no new actions

Phase C adds no action names. It uses the existing `quote` and `payment_link` actions with extra answers inside `insurance`, as the P1 (#217) and P2 (#218) routes read them:

| Answer in `insurance` | When | Notes |
|---|---|---|
| `insWallMaterial`, `insRoofMaterial` | "more than 15% non-standard" is Yes | `Construction_Materials` record ids. The route resolves them against the CRM list. The widget never sends an outcome or result. |
| `insWallInsulation`, `insRoofInsulation` | the chosen material has `Needs_Insulation_Check` | One of Rockwool, Mineral wool, Glass fibre, Asbestos, PUR, PIR, EPS, Other, Not known. |
| `insNamedPeople` | up to 10 | |
| `insExtraStaffApproval`, `insApprovalReference` | from the fifth person | `true` and a reference of up to 100 characters. |
| `insExtraSalons` | 2 or 3 salons | One `{ l1, l2, town, county, postcode, country }` per extra salon. |
| `insEquipmentAddress` | equipment kept at more than one address | The same address shape. |

The response's `quote.staff` (`construction`, `referral.reasons`, `referral.blocksPayment`, `extraPremises`) is what the review, the journey notice, the tab chip and the banner show.

The widget reads the `Construction_Materials` list (`Applies_To`, `Outcome`, `Needs_Insulation_Check`, `Sort_Order`, `Active`) directly through the CRM Web Tab's own `ZOHO.CRM.API.searchRecord`, not through `staff_api_call`. The staff profile needs read access to that module.

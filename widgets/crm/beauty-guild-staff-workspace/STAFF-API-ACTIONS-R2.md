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

# Staff API actions added or changed by Round 2 (for Meghana)

**Read this first.** The widget calls the portal only through the CRM function `staff_api_call(action, body, params)`, which maps each action name to one fixed method and route. The updated function, with every action below, is `staff_api_call.deluge` in this folder: **replace the function in the CRM with it.** The identity lookup, server time, nonce and signature lines are the ones already live, unchanged.

What changed in the function compared with the one live now:
1. **More actions** (46 in all, 29 of them from Round 2).
2. **Typed query fields.** The live function requires every query value to be 10 to 25 digits, which rejects text, optional fields and ids that are not CRM ids. A query field is now `name:type`, with a trailing `?` when it may be missing. Types: `id` (10 to 25 digits), `rid` (digits or the word `current`), `kind` (membership, insurance or accreditation), `path` (folder ids joined by dots, at most 8), `session` (a Stripe Checkout session id), `ref` (an address lookup id such as `GB|GB|ABCD|123`) and `text` (3 to 100 characters). Values are encoded one way (a space is `%20`), because the signature covers the exact text sent.
3. **Placeholders in a route.** A `:name` in a route (the school venue routes) is filled from `params` by `path_names`, each checked as 10 to 25 digits. An action without a placeholder appends its values as before (the drafts routes).
4. **The widget now sends `params`.** The previous widget code sent only `action` and `body`, so a GET action (`cover`, `membership_options`, `drafts_list`) never reached the function's query check. The widget now sends the request's fields in `params` for every GET and DELETE action and for the ids in a path, and keeps the body for a POST or PUT (a large body is not sent twice). `tests/r2-function.test.cjs` checks the function file and the widget agree on every action, method, route and field.

**Size limit to check:** `document_upload` carries a file as base64 (the portal accepts up to 8 MB on that route). Whether a custom function argument can be that large is not confirmed; the upload may need a smaller limit or a different route.

## New actions

| Action | Method | Route | Body (query for a GET) | Returns | Used for |
|---|---|---|---|---|---|
| `payment_status` | GET | `/staff/payment-status` | `sessionId` (the widget takes it out of the link) | `{ payment: { sessionId, status: waiting, paid or expired, paid, amountTotalPence, currency, contactId, service } }` | The review page polls it every 5 seconds after a link is made, until paid or expired. Route is built (PR #219, `PORTAL_STAFF_PAYMENT_RETURN_ENABLED`). |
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

## Phase D (customer-tab sections, W9): 24 new actions

All of these are routes already built and merged in G1 to G4 and G6 to G8. A GET sends the listed fields as the query string. A `:name` in a route is filled by the CRM function from the body field of the same name (it must be 10 to 25 digits; reject anything else), and the signature covers the final path. The CRM function must also return the portal's error body (`error`, `code`, `details`) unchanged.

| Action | Method | Route | Query or body |
|---|---|---|---|
| `contact_profile` | GET | `/staff/contact/profile` | contactId |
| `contact_profile_save` | POST | `/staff/contact/profile` | JSON body (see below) |
| `contact_stage` | GET | `/staff/contact/stage` | contactId |
| `renewals` | GET | `/staff/renewals` | contactId |
| `auto_renew_set` | POST | `/staff/renewals/auto-renew` | JSON body (see below) |
| `documents` | GET | `/staff/documents` | contactId, kind, recordId, path |
| `document_upload` | POST | `/staff/documents/upload` | JSON body (see below) |
| `account_status` | GET | `/staff/account` | contactId |
| `account_signup_email` | POST | `/staff/account/signup-email` | JSON body (see below) |
| `account_password_reset` | POST | `/staff/account/password-reset` | JSON body (see below) |
| `register` | GET | `/staff/register` | contactId |
| `register_listing_save` | POST | `/staff/register/listing` | JSON body (see below) |
| `register_unpublish` | POST | `/staff/register/unpublish` | JSON body (see below) |
| `register_republish` | POST | `/staff/register/republish` | JSON body (see below) |
| `register_enhanced` | POST | `/staff/register/enhanced` | JSON body (see below) |
| `register_retry_sync` | POST | `/staff/register/retry-sync` | JSON body (see below) |
| `staff_vouchers` | GET | `/staff/vouchers` | contactId |
| `staff_accreditation` | GET | `/staff/accreditation` | contactId |
| `school_list` | GET | `/staff/management/schools` | contactId |
| `school_venues` | GET | `/staff/management/schools/:schoolId/venues` | contactId |
| `school_venue_pin` | PUT | `/staff/management/schools/:schoolId/venues/:venueId/pin` | JSON body (see below) |
| `school_venue_contact` | PUT | `/staff/management/schools/:schoolId/venues/:venueId/public-contact` | JSON body (see below) |
| `school_pending` | GET | `/staff/schools/pending-verification` |  |
| `school_verify` | POST | `/staff/schools/verify` | JSON body (see below) |

Bodies (POST and PUT), all with the CRM `contactId` except `school_pending` and `school_verify`:

| Action | Body |
|---|---|
| `contact_profile_save` | `reason` (required) and any of `name { firstName, lastName }`, `email`, `details { phone, mobile, addressLine1..3, town, county, postcode, country }`, `preferences { email, sms, post, guildGazette, newsAndOffers }`. Only the groups that changed are sent. |
| `auto_renew_set` | `service` (membership or insurance), `autoRenew` (true or false), `reason` |
| `document_upload` | `kind`, `recordId`, optional `path`, `fileName`, `mimeType`, `dataBase64` (under 5 MB), `reason` |
| `account_signup_email` | `reason`, optional `replacePending: true` |
| `account_password_reset` | `reason` |
| `register_listing_save` | optional `listingId` (omit to create), `fields { name, about, publicEmail, instagram, facebook, deliveryModes, areasCovered }`, `reason`, optional `override: true` |
| `register_unpublish`, `register_republish` | `reason`, optional `listingId` (else the entry) |
| `register_enhanced` | `listingId`, `until` (YYYY-MM-DD), `reason` |
| `register_retry_sync` | `recordKind` (entry or listing), optional `listingId`, optional `reason` |
| `school_venue_pin` | `schoolId`, `venueId` (in the route), `latitude`, `longitude`, `reason` |
| `school_venue_contact` | `schoolId`, `venueId` (in the route), `publicEmail`, `publicMobile`, `reason` |
| `school_verify` | `centreId`, `reason`, optional `generateCode: true` |

Notes for the function: the two school PUT actions carry `contactId` and `reason` in the body (the portal reads them there and removes them before its own validation). `document_upload` carries a file as base64: the portal accepts a body up to 8 MB on that one route only, and whether the CRM function and the Deluge call can pass a body that size is not confirmed, so the upload may need a smaller limit. `payment_link` is also used for an accreditation payment link (`service: "accreditation"`, `recordId`).

## Phase E: no new actions

Phase E uses `payment_link` for three more purchases, with the customer checkout's own fields (portal PR #227, `PORTAL_STAFF_PAYMENTS_ENABLED`):

| Purchase | Body |
|---|---|
| Add-ons | `service: "membership_addon"`, `recordId` (the membership Deal), `addons { bundle, certificate, badge, sticker }` (whole numbers, 0 to 10, zero left out) |
| Extra branches | `service: "membership_change"`, `recordId`, `branches` (comma separated: beauty, holistic, nails, hair). Also needs `PORTAL_MEMBERSHIP_CHANGES_ENABLED` |
| Additional venue | `service: "additional_venue"`, `recordId` (the accreditation), `centreId` (the unpaid venue) |

`address_find` and `address_retrieve` (phase B) now have their portal routes: PR #237, `PORTAL_STAFF_ADDRESS_ENABLED`.

## Phase F (open tabs kept on the server): 2 new actions

Portal PR #239, `PORTAL_STAFF_TABS_ENABLED`. The tab list is kept per staff user (a Catalyst Cache entry, at most 48 hours from the last save). The widget saves it a moment after each change and reads it on load; if the feature is off (503 `NOT_AVAILABLE`) it stops asking for the session and the browser copy is all there is.

| Action | Method | Route | Query or body |
|---|---|---|---|
| `tabs_load` | GET | `/staff/tabs` | none. Returns `{ tabs: [{ entity, id, label, contactId }], activeKey, savedAt }` |
| `tabs_save` | POST | `/staff/tabs` | `{ tabs, activeKey }` (up to 10 tabs) |

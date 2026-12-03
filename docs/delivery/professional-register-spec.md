# Beauty Guild: Professional Register and business listings specification

**Status:** Draft v1.0, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies the Professional Register (a member's public entry) and business listings (a salon or therapist business, free or paid), built in CRM and published to the Guild website. It follows the Guild's Professional Register document, the treatment sheet and the Dashboard brief, and the decisions below made by A2Z on 2 December 2026. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

The Guild's CRM was checked on 2 December (metadata only): no register, business listing or treatments module exists, so all of them are new. A Qualifications module and `Is_GTI_Member` on Member Profile exist. New field names are proposals. The Directory Specification that the Register document mentions has not been received.

**Evidence labels.** Guild: stated by the Guild. Decided: agreed with A2Z on 2 December. Repo: found on main (commit 8b40fd1). Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | A register entry is not automatic. A member opts in by activating it | Decided |
| D2 | Activation needs insurance evidence for every member (Associate and Full), and insurance evidence means the member has active insurance, purchased through the Guild. Nothing else is uploaded or checked. The portal and CRM already know whether a member has bought it | Decided, 2 December |
| D3 | A paid (enhanced) listing is specified here as a product. The price is not yet known and must be supplied before build | Decided |
| D4 | Members edit their entry and listing in the portal, and staff can edit in CRM. CRM is the source of truth, and every portal change is written to CRM | Decided |
| D5 | The register is built in CRM and the website reads from CRM | Guild, 27 November |
| D6 | Registration status is computed from the membership, never typed. Empty means Not current | Proposal |
| D7 | On membership expiry the individual's public entry is removed with no grace period | Guild |
| D8 | Insurance gates activation only. If a member's insurance later ends, the entry stays published while the membership is current (leaning no, 2 December; Guild to confirm) | Decided, to confirm |
| D9 | Staff can grant an enhanced listing directly in CRM by setting the listing level and end date, without a payment | Decided, 2 December |
| D10 | Any member with an activated entry may own a business listing, because neither the Register document nor the Dashboard brief restricts it by membership type | Decided, 2 December |
| D11 | Staff can unpublish any entry or listing in CRM by setting an unpublish override. The scheduled function never republishes something staff have unpublished | Decided, 2 December |
| D12 | The portal function writes register entries and business listings to the Guild website (WordPress). CRM stays the source of truth and decides who is published, and the portal only pushes what CRM says. This refines D5: the website shows what the portal has pushed from CRM | Decided, 3 December |

## 3. CRM design (proposal)

| Module | Purpose | Main fields |
|---|---|---|
| `Register_Entries` | One per member who has activated | `Contact`, `Membership` (lookup to the membership record), `Membership_Number`, `Photo` (square 600 x 600, JPG or PNG), `Branches` (Beauty Therapists, Hairdressers and Barbers, Holistic Therapists, Nail Technicians), `Registration_Status`, `Registration_End_Date`, `Published`, `Staff_Unpublish`, `Unpublish_Reason`, `Activated_On`, `Website_ID`, `Last_Edited_By` (Portal or Staff) |
| `Business_Listings` | One per business | `Name`, `Owner` (lookup to `Register_Entries`), `Listing_Level` (Simple or Enhanced), `Enhanced_Until`, `Staff_Unpublish`, `Unpublish_Reason`, `Logo` (600 x 600), `About` (max 5,000, free shows the first 1,000), `Public_Email`, `Public_Phone` (paid), `Website_URL` (paid), `Instagram`, `Facebook`, `TikTok` (paid), `Delivery_Modes` (Salon, Therapist home, Mobile), `Areas_Covered` (500), `Coverage_Radius_Miles` (1 to 100), `Travel_Notes` (500), address lines, `Town`, `County`, `Postcode`, `Country` (default United Kingdom), `Address_Display` (Full, Town, Area), `Map_Display` (Exact, Approximate, Hidden), `Latitude`, `Longitude`, `Facilities` (14 options, paid), `Enquiries_Enabled` (paid), `Photos` (up to 4, 2MB each, paid), `Hours_Note` (120), `Website_ID`, `Last_Edited_By` |
| `Listing_Treatments` | Rows on a listing | `Listing`, `Treatment` (lookup), `Duration` (paid), `Price_Type` (Fixed, From, POA; From and POA paid), `Price` |
| `Custom_Treatments` | Up to five per paid listing | `Category`, `Name` (60), `Short_Description` (200), `Duration`, `Price` |
| `Opening_Hours` | Seven rows, paid | `Day`, `Closed`, `Opens`, `Closes` |
| `Listing_Team` | Links a listing to register entries | `Listing`, `Register_Entry`, `Consent_Given_On`. The owner is included |
| `Treatments` (reference) | The 95 treatments | `Category`, `Name`, `Description`, `Listing_Rule`, `Treatment_ID` |

The school Location work already holds `Public_Email`, `Public_Mobile`, `Latitude`, `Longitude` and a Loqate pin (Repo, `uat-tracker.md` W04 and W07), so the listing's address and map reuse it. The membership record to link is the Member Profile (API name `Membership`; the CRM labels `Deals` as Membership). It holds `Current_Membership_Status` and `Current_Membership_Expiry`, and a direct `Contact` lookup.

**Existing entries.** The Guild says register and directory entries are kept today in the CRM and in the members' portal, and GTi courses sit there too (Round 2 answers, 19 November). Screenshots are to follow. Whether the new modules reuse, migrate or sit beside the existing records is open (Q10).

## 4. Rules

1. **Free versus paid.** CRM holds everything. The website shows paid-only fields only while the listing is Enhanced. After `Enhanced_Until` the listing reverts to Simple automatically. Guild.
2. **Custom treatments.** Paid only, maximum five, each needs category, name and short description, and stays specific to the business. Guild.
3. **Team members.** The owner adds staff by membership number. The system checks the number belongs to a current member and records that member's consent before they show on the business. Proposal, because listing a person publicly is personal data processing.
4. **Directory selection does not establish insurance cover.** Show this wording wherever a treatment is chosen. Guild.
5. **Publication.** On membership expiry the individual's entry is removed and ineligible member links are removed from business pages. Former members see republication options only after eligibility is restored. Guild.
6. **Who can own a listing.** The Register document says a member who owns a business fills in business details, which creates the listing. Nothing in it or the Dashboard brief limits this to Full members, so any member with an activated entry can own one (D10).

## 5. Activation (D1, D2)

1. The member chooses "Activate register entry" on the Dashboard or My registration screen. This is the action in the Dashboard brief that moves a member to stages 2a to 2c.
2. The portal checks for insurance evidence: the member has active Guild insurance (purchased and in force). In CRM that is an `Insurance_Policy` record for the Contact that has been paid for, with today between `Policy_Start_Date` and `Policy_End_Date` (Repo, field names in `records.js`). Setting `Payment_Status` to Paid fires the `A2Z - INS Policy Activation` workflow, which, if its gates pass, sets `Policy_Status` Active and `Application_Status` Completed with the dates (Repo, `widgets/crm/beauty-guild-staff-workspace/SPECIFICATION.md`). Insurance evidence is therefore `Policy_Status` Active with `Payment_Status` Paid and today within the policy dates. There is no upload and no staff check.
3. If cover is in force, the entry is created and `Published` follows the member's choice. If not, the member is shown "pending evidence" and offered insurance, and a live quote can lead straight to purchase.
4. The entry stays hidden if the membership is not current (section 6).

## 6. Derived status (D6)

- `Registration_Status` is computed: Current means the member's `Membership` record has `Current_Membership_Status` Current. Anything else, including an empty value, is Not current.
- A scheduled CRM function runs daily and also when a membership or policy changes. It sets the status, the end date and `Published`.
- `Published` is true only when the member has chosen to publish, the membership is current, and `Staff_Unpublish` is not set (D11). Staff set `Staff_Unpublish` in CRM to take an entry or listing down. The function never clears it.
- Insurance gates activation only (D8). If cover later ends, the entry stays published while the membership is current. The same pattern as the Dashboard stage function (`dashboard-stages-spec.md`).
- Reason: the Register document's "empty status counts as current" would leave a lapsed member listed if an update ever failed.

## 7. Enhanced listing product (D3)

| Item | Proposal |
|---|---|
| Product | Enhanced listing, one year, per business listing |
| Price | Not yet known. Needed from the Guild before build |
| Catalogue | A Books item, a Stripe lookup key and an SKU, in the style of the existing price list (for example `LST-ENH-Y`, name to confirm). None exists today |
| Purchase | Portal checkout, using the same route as other products. Staff can also grant a listing in CRM (D9) |
| Effect | Payment sets `Listing_Level` to Enhanced and `Enhanced_Until` to the end of the term. Creator posts the invoice as for other products |
| Renewal | Whether it renews automatically is open. It would fall under the auto-renewals specification (Q3) |
| Territory and VAT | Follows `territory-ipt-vat-spec.md`: no VAT inside the price for Channel Islands, Gibraltar and International members, VAT as UK for the Isle of Man. Whether those members can buy a listing is open (Q5) |

## 8. Editing (D4)

- Members edit in the portal. Staff edit in CRM. Both write to the same records.
- Every portal save goes through the portal API to CRM. Nothing is held only in the portal.
- `Last_Edited_By` shows whether the last change was by the member or by staff. If staff edit a field, the member sees the new value next time. No merge is needed because the last write wins.
- Fields a member must not change (`Staff_Unpublish`, `Registration_Status`, `Listing_Level`, `Enhanced_Until`) are not writable from the portal.

## 9. Portal screens (proposal)

- **My registration:** view the entry, photo, branches, status, insurance cover status and publish toggle. Activation lives here.
- **My business:** the listing form with free and paid sections, treatments picker, custom treatments, opening hours, photos and team members.
- Reuse the existing upload route and the school map component. Photo limits are set per slot (logo 600 x 600, gallery 2MB each). The portal's general upload limit is 8MB today (Repo, tracker W05).

## 10. Website feed (portal to WordPress)

Decision D12. This section is the design for Karthik (task T15). It can be built and tested against a fake WordPress, as the function tests already do for the CRM, before the website developer answers Q6.

**What exists today (Repo).** The function already talks to WordPress with an Application Password for school images (`wordpress.js`, `WORDPRESS_BASE_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD`) and looks up the school page in the `training-venue` post type. The code comment says a CRM-to-WordPress Deluge sync uses the same password. Whether the register and business types accept writes is not evidenced (Q6).

**Flow.**

```
CRM (decides Published) -> portal function (maps and pushes) -> WordPress (shows) -> Website_ID saved back to CRM
```

1. **When the portal pushes.**
   - A member saves or activates an entry or listing in the portal (D4): push at once if it is published.
   - CRM changes `Published`, `Staff_Unpublish`, `Registration_Status` or `Enhanced_Until`, including the nightly function A9: A9 calls a signed portal route with the record id (the Staff API signing pattern in `staff-api-handoff.md`), and the portal re-reads the record from CRM and pushes. A9 never sends field values, so CRM stays the source.
   - A nightly reconcile in the portal lists published and recently changed records and fixes any drift (for example a missed call, or a listing reverting to Simple after `Enhanced_Until`).
2. **What it does.** One operation per record, always after reading the record from CRM:
   - **Upsert** when it should be published: create the WordPress post if `Website_ID` is empty, otherwise update it. Save the post id to `Website_ID`.
   - **Unpublish** when it should not be: set the post to draft. Never delete. A9 and the reconcile never republish a record with `Staff_Unpublish` set (D11).
   - **Republish** when it is published again: set the post back to publish.
3. **Who is published.** The portal does not decide this. It pushes a record only when CRM has `Published` set, `Staff_Unpublish` not set and `Registration_Status` Current. An ineligible member link is removed from a business page (rule 5 in section 4).

**Field mapping (proposal, names to confirm with the website developer, Q6).**

| CRM | WordPress | Notes |
|---|---|---|
| `Register_Entries`: `Name`, `Membership_Number`, `Branches`, `Photo` | Register entry post: title, meta for number and branches, featured image | Photo goes through the existing media upload, then the media id is attached |
| `Business_Listings`: `Name`, `About`, `Logo`, `Listing_Level`, delivery modes, areas covered, social links, treatments, opening hours, team | Business post: title, content, meta and taxonomies | Free shows the first 1,000 characters of `About` |
| Paid-only fields: `Public_Phone`, `Website_URL`, extra photos, enquiries | Sent only while `Listing_Level` is Enhanced and `Enhanced_Until` is today or later | After that the next push strips them and the level reads Simple |
| Address, `Address_Display`, `Map_Display`, `Latitude`, `Longitude` | Address text and map position | Full, Town or Area for the address. Exact, Approximate (rounded) or Hidden for the map. Search and the map read the same coordinates |
| Treatments (`Listing_Treatments`, `Custom_Treatments`) | Treatment terms and custom rows | Needs the Treatment IDs (Q7) |
| `Website_ID` | The WordPress post id | Written back to CRM after the first create |

**Sync state in CRM (new fields, proposal).** On `Register_Entries` and `Business_Listings`: `Website_Sync_Status` (picklist: Synced, Pending, Failed), `Website_Synced_On` (date and time) and `Website_Sync_Error` (single line). Staff can see a failed push and retrigger it. These are not in the current CRM build.

**Failures.** WordPress being down must never block a member save. The CRM write comes first, then the push. A failed push retries with a growing delay (for example 1, 5 and 30 minutes), then sets `Website_Sync_Status` to Failed and creates a staff task. The nightly reconcile retries Failed records.

**Security.** The Application Password stays in function settings. Use a WordPress user whose role can write only these two post types, not the school-image user, if the website developer agrees (Q6).

**Switches and settings (all off or empty by default).** `PORTAL_WEBSITE_SYNC_ENABLED`, plus settings for the two post type slugs, the base URL (the existing `WORDPRESS_BASE_URL`) and the CRM field names. A client flag is not needed because members see nothing change.

**Tests (against a fake WordPress).**

| # | Case | Expected |
|---|---|---|
| W1 | Published entry with no `Website_ID` | Post created, id saved to `Website_ID`, status Synced |
| W2 | Same entry edited | Existing post updated, no second post |
| W3 | Staff set `Staff_Unpublish` | Post set to draft, not deleted |
| W4 | Membership expires (Registration_Status Not current) | Post set to draft the same day, with no grace (D7) |
| W5 | Nightly run on a record with `Staff_Unpublish` set | Never republished |
| W6 | Enhanced listing passes `Enhanced_Until` | Paid-only fields removed, level Simple |
| W7 | Free listing with a long About | Only the first 1,000 characters are sent |
| W8 | `Map_Display` Hidden or Approximate | No coordinates, or rounded ones |
| W9 | WordPress down during a member save | Save succeeds, status Pending, retried, then Failed with a staff task |
| W10 | A9 calls the route with a bad signature | Rejected, nothing pushed |
| W11 | Switch off | Nothing is sent to WordPress |

**Build (T15, Karthik), in three small PRs.** T15a: the WordPress client and mapping, with the fake WordPress and tests W1 to W8 and W11. T15b: the signed route for A9 and the push on portal save, with W10. T15c: retries, sync state fields, nightly reconcile and W9. Depends on the Register modules (T12 foundations are merged) and the CRM sync fields. The live push waits for Q6.

## 11. Link to the Dashboard

The register unlocks the stage 2 and stage 5 subgroups (2a to 2c, 5a to 5c) and the Register tile. The Dashboard stage function reads `Register_Entries` and `Business_Listings` once they exist. Until then stage 2 and stage 5 have no subgroup (`dashboard-stages-spec.md`).

## 12. Treatment list

- The sheet has 95 treatments in 10 categories: Nails 9, Brows and Lashes 12, Hair Removal 8, Facials and Skincare 17, Massage 10, Holistic Therapies 8, Body Treatments 6, Make-up and Tanning 6, Hair and Barbering 14, Wellbeing and Specialist Services 5.
- The Register document requires a Treatment ID on each price row, but the sheet has no ID column. We assign IDs, or the website's existing IDs are supplied (Q7).
- Compare higher-risk items with the insurance "Treatments we cover" list so the directory does not imply cover: microneedling, microblading, semi-permanent make-up, ear piercing, electrolysis, dermaplaning, skin peels, intimate waxing, yoga and pilates.

## 13. Tests

| # | Case | Expected |
|---|---|---|
| T1 | Current member with insurance in force activates | Entry created |
| T2 | Current member with only a quote, or no insurance, activates | Pending evidence, no public entry, insurance offered |
| T3 | Membership expires overnight | Entry unpublished by the next run |
| T3a | Insurance ends after activation, membership still current | Entry stays published (D8) |
| T3b | Staff set `Staff_Unpublish` on a current member | Entry unpublished and stays so after the next run |
| T4 | Status field empty | Treated as Not current |
| T5 | Free listing with paid fields filled in | Paid fields stored, not shown |
| T6 | Enhanced listing passes `Enhanced_Until` | Reverts to Simple automatically |
| T7 | Sixth custom treatment | Refused |
| T8 | Owner adds a staff member by number | Needs a current member and their consent |
| T9 | Staff edit a field in CRM | Portal shows the new value, `Last_Edited_By` is Staff |
| T10 | Member tries to change `Listing_Level` | Not writable |
| T11 | Photo over the slot limit | Refused with a clear message |
| T12 | Former member returns | Republication offered only after eligibility is restored |

## 14. Build order

1. Resolve Q3a with the Guild and get the Directory Specification.
2. Create the CRM modules and fields in the Development CRM, and check each against the live CRM.
3. Build the derived status function and the Treatments reference with IDs.
4. Portal: My registration and activation.
5. Portal: My business, treatments, hours, photos, team members.
6. Enhanced listing product and checkout.
7. Website feed (section 10, T15a to T15c). Build against a fake WordPress now. Go live once the website developer confirms the write route (Q6).
8. Dashboard subgroups for stages 2 and 5.

## 15. Open questions

| # | Question | Owner |
|---|---|---|
| Q3 | Answered 2 December: `Policy_Status` is Active, Expired or Cancelled (REC) (35, 14 and 6 policies today), with Draft and Scheduled also in the picklist. Active plus dates in force is the evidence | A2Z |
| Q3a | Enhanced listing: price, term and whether it renews automatically. Staff grants are done in CRM (D9) | Guild |
| Q5 | Can Channel Islands, Isle of Man, Gibraltar and International members buy a listing? | Guild |
| Q6 | Do the WordPress register and business content types accept writes by API? What are the post type slugs and fields, and can the write user be limited to those types? | Website developer |
| Q7 | Treatment IDs: do we assign them, or does the website supply its own? And who owns and refreshes the treatment list? | Guild |
| Q8 | The Directory Specification has not been received | Guild |
| Q9 | Done 2 December: no existing module or field clashes with the new names. Remaining: confirm the names with an admin before creating them | A2Z |
| Q10 | What register and directory entries exist today in the CRM and the members' portal, and are they migrated into the new modules or replaced? Send the screenshots | Guild, A2Z |

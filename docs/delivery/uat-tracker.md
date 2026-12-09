# UAT tracker: open items between rounds

The one place to see what is still open from the Guild's UAT feedback, so nothing is lost between rounds. Update it in the same pull request as any change that closes, moves or adds an item.

**How to read it**
- **Under QA:** built or agreed on our side, but it needs the payments automation (Creator) or a real test before we can close it.
- **Under review:** we have not committed to it yet. It is being looked at, and may become a build, a decision or a "not planned".
- **Waiting on the Guild:** we need something from them.
- **Closed:** done and retested by the Guild. Move closed rows to the bottom with the date.

Sources: UAT workbook `Beauty-Guild Portal UAT v1.1 - Guild Comments.xlsx` (round 1, tabs S01, S02, S10, S12, S17). Specs: [uat-round1-fixes-spec.md](uat-round1-fixes-spec.md), [associate-journey-changes-spec.md](associate-journey-changes-spec.md). Creator detail: [creator-payments-app.md](creator-payments-app.md), section 7.

## Round 1: updated 4 November 2026

### Under QA (needs Creator, or a real test)

| ID | Item | Where it came from | What has to happen | Notes |
|---|---|---|---|---|
| QA-1 | Accreditation shows Verified straight after payment, should be Pending verification | S10 step 6 | Creator must not set `Accreditation_Status` to Verified on payment. The portal only reads it. | Creator 7.1 |
| QA-2 | International school payment sticks on "Opening payment securely" | S10 step 4 | Reproduce first time with and without International membership. | Creator 7.3 |
| QA-3 | Additional venue payment | S12 | Creator sets the venue's `Centre_Status` from Draft to Paid on `checkout.session.completed` (`type=additional_venue`), records the invoice, pushes to Books. | Creator 7.4. Portal side live (PR 139). Testers must not pay twice: until Paid, the tab says "confirming" for an hour. |
| QA-4 | Add a venue needs Draft and Paid on the Centre Status picklist | S12 | Check both options exist on the Training Centre Centre Status field. | A missing option makes Save venue fail. |
| QA-5 | Monthly Associate Stripe page shows £4.59 and a £1.50 admin line, the Guild wants one £6.09 line | S02 steps 2 to 4 | Portal side built behind `PORTAL_FOLD_MONTHLY_ADMIN_FEE` (off by default): folds the fee into the membership or accreditation line, `monthly_plan` metadata unchanged so Creator can still post `MEM-ADMIN` as its own Books line. Switch on once Creator confirms it can post two Books lines from one combined Stripe line (auto-renewals-spec.md D10, Q13). | Creator 7.6. Not changed until agreed. |
| QA-6 | Yearly accreditation page shows "£29.50/month billed annually" | S17 step 4 | T10 confirms from Stripe documentation that this is an account-level Checkout display setting with no repository override. Stripe Dashboard/test-key access was unavailable, so test/live toggle state and real Checkout rendering still need an account owner to verify; do not change live mode during this check. | Creator 7.7; renewals spec 7.1 |
| QA-7 | Accreditation dates: start when the Guild verifies, not on application | S10 | Decide who sets the real valid-from and valid-to, and when. The portal sends today as a provisional date. | Creator 7.2 |
| QA-8 | One-off purchase types not yet verified with a real payment | Creator notes | Monthly accreditation and the one-off venue. | Creator 7.5 |
| QA-9 | Interests written back to the Contact | S01 | After a real test payment, check the Contact's Interests picklist updated. `Training` must be an option on the Contact `Interests` field. | PR 137. Best effort: a refused value never blocks payment. |
| QA-10 | Other course text saved | S10 step 15 | Type a course, save, reload: it should come back from the `Other_Course` field on the accreditation record. | PR 141. Switch on in Development. |
| QA-11 | Stripe test subscriptions auto-cancel after 90 days | S02 | Nothing to fix. Creator must not treat Stripe's test clean-up as a live cancellation. | Creator 7.8 |

### Under review (not committed)

| ID | Item | Where it came from | Current thinking |
|---|---|---|---|
| REV-1 | GDPR preferences page | S01 step 13 (screenshot 2) | Built on the Account page (5 November): E-Mail, SMS, By Post, Guild Gazette, News and Special Offers, saved to the Contact with the date. Training Course Alerts is left out. Also asked on the Join journey (19 November, commit `8b40fd1`): see R2-18. Still to do: load the V1 preferences into the new Contact fields before go-live so nobody looks opted out. Needs a real test with a linked Contact. |
| REV-2 | Create the account with a password on page one | S01 step 10 | T3 keeps Catalyst's required two-step flow and clarifies it on the page. The branded Development email copy and verification steps are ready in `docs/runbooks/catalyst-signup-email.md`; Catalyst console access and a real inbox are still needed to apply and test it. |
| REV-3 | Edit an application after "Continue to payment" | S10 step 3 | Behind `PORTAL_EDIT_SUBMITTED_ENABLED` and `VITE_PORTAL_EDIT_SUBMITTED` (off by default): a submitted unpaid accreditation can return to Draft after its recorded and older open accreditation Stripe sessions expire (additional venue sessions are left alone) (T6, review pending); paid and uncertain payments are refused. Development concurrency test with a real Stripe session remains. |
| REV-4 | Saved applications slow to appear | S10 step 12 | Built in T2: the browser keeps a saved or submitted accreditation id for five minutes, and Saved applications/My records merge an ownership-checked direct CRM read by id with search results. Behind a switch, off by default: `VITE_PORTAL_SAVED_BY_ID` in the client build and `PORTAL_SAVED_BY_ID_ENABLED` in the function. Unit and fake-CRM tests pass; turn both on in Development and confirm that direct reads are immediate. |
| REV-5 | Previous card layout for the course list | S10 step 15 | Not planned yet. |
| REV-6 | Return to the application after creating an account | S01 step 5 | Built in T3 behind `VITE_PORTAL_SIGNUP_REDIRECT` (off by default): the validated application route is sent as Catalyst's per-sign-up `redirect_url`, with unit tests for every supported route and open-redirect fallbacks. Needs one real Development sign-up email per journey before the tracker can close. UAT check: answers are kept in this tab's `sessionStorage`, so if the email link opens a new tab they may be gone; record per route and mail client whether they survive (runbook step 4). |
| REV-7 | Course details (practical hours, prerequisites, Korean Eyelash Extensions) | S10 step 15 | The data comes from the CRM Courses records. We review it and update it in the CRM; the portal then shows it. |
| REV-8 | Pay choice on the Full membership details step | S01 step 11 | Closed by R2-14: the step is gone and the choice is on the price panel. |

### Waiting on the Guild

| ID | Item | Notes |
|---|---|---|
| G-1 | Teaching Certificate page link | A "No" on the second declaration links to the GTi courses page for now. |
| G-2 | Mobile view testing | Now only a check that the new price panel pay switch works on a phone. |
| G-3 | Insurance tabs (S03 to S09 as tested) and accreditation monthly (S11) comments | Promised for the day after the first round. |

### Done in round 1 (live on Development)
Wording, layout, review Edit buttons, straight to payment, address picker, start date removed, United Kingdom listed once, declaration messages, dashboard loading state, Associate journey changes (interests, branch default with Training pointing to Beauty, no Membership details step for Associate, review summary with Edit and Remove, code heading, capital letters and dark pink), Add a venue form (saved as a draft, pay later), Other course box, and start dates only with insurance. See the PRs: 133, 134, 135, 136, 137, 138, 139, 140 and 141.

## Round 2: workbook v2 received, updated 4 November 2026

Source: `Beauty-Guild Portal UAT v1.1 - Guild Comments v2 041126.xlsx` and Helen's email. S05, S06, S11 and S16 (orange tabs) are still with the Guild. S08 is not needed (no standalone insurance). The Guild tested earlier builds, so S10, S12 and S17 still carry round 1 comments that are already fixed.

### Built in the round 2 pull request (retest on the next build)

| ID | Item | Where it came from | What changed |
|---|---|---|---|
| R2-1 | Example numbers in the phone boxes | S10, S13 | Removed (the mobile one was a dummy, the telephone one was the Guild's number). |
| R2-2 | Choose the phone country code before typing, keep it after an error, no "UK" in the message | S10 | The chosen code is kept, and the message reads "Enter a valid number with at least 9 digits after the country code." |
| R2-3 | Address finder shows the full list straight away | S04 | The "x addresses" group opens by itself. |
| R2-4 | Beauty ticked by default, missing interest highlighted | S14, S01 | Beauty is ticked on a new journey. |
| R2-5 | Duplicate "How you work" heading | S03 | One heading. |
| R2-6 | How you work as a multiple choice | S03 | Any mix is non-salon unless "I own/operate a salon" is ticked. Server and client agree (tested). Reverses spec 2.3. |
| R2-7 | Salon wage roll question: No on the left, Yes on the right | S07 | Done. |
| R2-8 | Terms box highlighted when not ticked | S03 | The Pay button now explains and highlights the box. |
| R2-9 | Price panel order | S03 | Renewing lines (/yr, /mo) first, one-off payments last. |
| R2-10 | Branches in four boxes across the full width | S03 | Done (check on a phone). |
| R2-11 | Policy link text "Click here to view the policy wording" | S03, S04 | Done. The links stay empty until the Guild's documents arrive (see G-4). |
| R2-12 | Treatment declarations always asked, above additional treatments | S07 | Qualified and patch test are asked of every application. The server now requires them too. |
| R2-13 | Declaration tick boxes look like the Yes/No boxes | S03 | Done. |
| R2-14 | No Membership details step for Full | S03 | Removed. Start date sits under "Do you require insurance" (insurance only). Annual or monthly is on the price panel. Closes REV-8. |
| R2-15 | Saved applications: "In progress" status and a holding message | S13 | Done. The slow list itself is still REV-4. |
| R2-16 | School verification page not found | S15 | The page is at `/#/verify`. A "Check a Guild accredited school" link is now on the sign-in page. Tell the Guild the address in the next email. |
| R2-17 | Paying twice from two tabs (S14, failed) | S14 | Starting a payment now expires the same person's other open payment for that service, so only one can be paid. Tested. |
| R2-18 | Contact preferences on the Join journey | Client's Round 2 open items list, item 14 | Built (19 November, commit `8b40fd1`). The same checkboxes as the Account page on the About you step, using the Account page's labels and CRM fields. They are saved on a brand-new Contact at payment and never change an existing member's saved preferences. Retest with a new sign-up and with an existing member. |
| R2-19 | Accreditation wizard: wording, layout and mobile fixes | Client's Round 2 open items list, items 64, 65, 67 to 71 and 74 | Built (19 November, commit `c50fe9c`). Title field and its intro text removed. Step counter, eyebrow and prefill note hidden on mobile only. The "Signed in as / Sign out" line removed from the wizard. County and Postcode relabelled for non-UK addresses, with the postcode lookup hint hidden. Training Centre fields reordered. Courses step copy reworked and the "View course requirements" link removed. Declarations copy and the teaching-qualification link text updated, and legal links joined with "&". Checkout and Dashboard wording updated for a pending-verification application. Retest on desktop and phone, with a UK and a non-UK address. |

### Checked, no change needed

| ID | Item | Finding |
|---|---|---|
| C-1 | Named employee should not pay the joining fee (S07) | The code charges the named employee the membership fee only. The joining fee is one line for the member. Ask Helen which line she saw. |
| C-2 | Correspondence country list has only a few countries (S10) | The full list (200 countries) went live on 3 November (PR 135), after the Guild tested. Retest. |

### Fix our own workbook (expected values)

| ID | Item |
|---|---|
| W-1 | S02: C8 to C10 should be £6.09 a month and £16.09 first payment. |
| W-2 | S03: totals in steps 4, 5 and 6 include the £32.50 premium and £3.90 IPT (£120.40, £128.40). Monthly steps 9 and 10: £24.37 first, £10.37 after. |
| W-3 | S04: steps 1 and 3 (£168 includes the £75 premium and £9 IPT). |
| W-4 | S09 step 3 still says "[TO CONFIRM: which declaration]". |
| W-5 | S15: add the verify page address. |

### New under QA or under review

| ID | Item | Where it came from | Current thinking |
|---|---|---|---|
| QA-12 | Proper VAT invoice with a breakdown (accreditation, membership, VAT), downloadable | S12 or S13 step 4 | Creator and Books. Add to Creator 7. |
| REV-9 | What "My documents" should show (it says "Open folder", then "no documents found") | S13 | Wording improved ("Your documents will appear here once the Guild has added them" / "Nothing has been added to this folder yet"). Still open: each record having its WorkDrive folder created and linked (an ops/CRM-admin task, not portal code), and hiding draft placeholder files from members (blocked on confirming how they're recognised, by file name or by folder). |
| REV-10 | Edit account details (phone and others) | S13 | Built on the Account page (5 November): mobile, phone and postal address. Name and email stay with the Guild (email is the sign-in), as in V1. Needs a real test with a linked Contact. |
| REV-11 | Standalone insurance code | S08 | Not needed. Remove the standalone insurance code after UAT. The `/insurance` redirects are already in place. |
| REV-12 | Caption changes, price panel and Review and pay page changes, accreditation monthly pricing, phone view | Orange tabs | The Guild is sending separate documents. |
| REV-13 | Clean test accounts | Helen's email | New sign-ups with new email addresses work (aliases like name+uat1 are fine). Accounts that already have a Contact need the Contact created. Test data needs clearing afterwards. |

### Waiting on the Guild

| ID | Item | Notes |
|---|---|---|
| G-4 | Policy wording documents (links) | Needed from the Guild (Tega is providing): 1 Medmal policy wording (also linked from "insurance policy" under Treatments we cover); 2 Non-salon contents cover wording; 3 Non-salon EL cover wording; 4 Non-salon property definitions; 5 General terms and conditions; 6 Salon Employers Liability policy summary and wording; 7 Salon contents; 8 Salon money; 9 Salon buildings; 10 Salon business interruption; 11 Salon property away; 12 Salon property definitions. Links go in `POLICY_WORDING` in `apps/portal/src/insuranceInputs.js` (items 1 to 3 and 6 to 11); items 4, 5 and 12 are named in `apps/portal/src/legal.js` and are not linked yet. |

## Round 3: Helen's journey comments and the Dashboard comments, 5 November 2026

Source: `Beauty-Guild Portal UAT v1.1  - Membership journey and Dashboard Comments.xlsx` (General feedback rows 5 to 26). Helen's comments cover the Associate and Full journeys; PA, NS and QT sent the Dashboard comments.

### Built (retest on the next build)

| ID | Item | What changed |
|---|---|---|
| R3-1 | Pink links, bold red errors, no asterisks | Every link in the Join journey is pink. Errors are bold red. The asterisks are gone from the insurance questions. |
| R3-2 | Missing answers on About you | The missing country, insurance and interest answers are also listed at the bottom, beside the missing details. |
| R3-3 | Branches, bundle line, price panel | Branches sit two over two. The bundle line sits under its text. The price panel keeps its space while it updates, so it no longer jumps. |
| R3-4 | "Too many requests" when adding extras | Pricing allows 90 requests a minute, not 20 or 30. |
| R3-5 | Insurance caption | "You will be covered for up to £3 million for any one claim and £6 million in the aggregate." |
| R3-6 | Business information | The max-5 note shows only at four people. The subcontractor note shows only on Yes, with the Employees and Subcontractors wording. The Treatments we cover text is the new wording with pink links. The qualification and patch test questions sit under it and must be Yes. Advanced Treatments (renamed) each have an "i" with the Guild's wording, which also opens when ticked. Teaching and Student Cover has the new question and options. |
| R3-7 | Cover options, non-salon | Business Equipment is a list of levels with Not required last, with the description between the question and the levels. The construction questions and the Employers Liability wording are updated. |
| R3-8 | Cover options, salon | New question wording throughout. Limits stop the journey with a call-the-office message and no price: wage roll £125,000, contents £250,000 in total, buildings £500,000, business interruption £300,000 (income plus debts), property away £25,000, four or more salons. A declared flood or subsidence history no longer stops the journey on its own (superseded by [flood-subsidence-rules-spec.md](flood-subsidence-rules-spec.md), see R3-22); only a basement still does. Outstanding debts is a Yes/No question first. |
| R3-9 | Policy document names | The Salon and Non-Salon prefixes are gone from the Review and Pay list. |
| R3-10 | Rate bug | A No to "more than 15% non-standard construction" now gets the normal business equipment rate (the higher rate applies only to Yes, which is referred). The MTA rating follows the same rule. |
| R3-11 | Dashboard basics | Signed-out visitors go to the sign-in page. The heading is "Hi, First name". The caption and the "Guild Services" labels are removed. |
| R3-21 | Course dates for a school with several venues | Publishing a course session asks for the venue first when the school has more than one, then lists only the courses offered at that venue. A school with one venue sees its courses as before. |
| R3-14 | Business address for contents, and moving the premises questions to Cover options | The separate "Your premises" step is gone. The premises address and questions (occupation, construction, flat roof, flood, subsidence, basement) now live on Cover options, in the Contents step, shown only once contents cover is selected (K7, [territory-ipt-vat-spec.md](territory-ipt-vat-spec.md) section 5, decision D9) - not for buildings/money/BI/property away cover alone as before. The address doubles as the contents cover business address; no new CRM field was needed. |
| R3-22 | Flood and subsidence history no longer refers on their own (supersedes AL-INS-053/054/057) | A basement always refers, regardless of history. Without one, a declared flood or subsidence history carries an endorsement instead (4447 flood, 4448 subsidence): the customer sees the wording on Cover options and on Review and pay, and must tick to confirm they have read it before paying. With no declared history, a postcode check against the Creator exception lists only runs once the relevant sums insured exceed £50,000 (K8, [flood-subsidence-rules-spec.md](flood-subsidence-rules-spec.md)). The endorsement is saved onto the policy behind a switch, off by default, since `Flood_Exclusion_Applied`/`Subsidence_Exclusion_Applied`/`Exclusion_Acknowledged_On` don't exist on `Insurance_Policy` in the live CRM yet (K9). The renewal re-run and the wording on quote/policy documents are not built: there is no renewal journey in this repo yet, and document generation is outside it. The renewal rules (D3), the Channel Islands and Isle of Man postcode skip (D4), referral when a check cannot run, and the endorsement wording are written and tested as a separate pure module (T1, `floodSubsidenceRenewalRules.js`, spec tests T1 to T15). Nothing calls it yet: folding it into K8's rule needs Karthik's agreement. |
| R3-13 | Employers Liability as radio buttons with Not required | The tier mismatch is resolved: the Guild confirmed 1, up to 3 and up to 5 employees (the rating's existing tiers were already right). The non-salon question is now one radio field with "Not Required" alongside the three tiers (K2), replacing the earlier separate Yes/No plus a tier dropdown. The radio drives the same underlying Yes/No flag the pricing and the MTA "remove cover" action already read (`insuranceInputs.js`, `InsuranceFields.jsx`), so neither needed to change. |

### Left for now (needs the Guild or more work)

| ID | Item | Why |
|---|---|---|
| R3-12 | Isle of Man, Jersey and Guernsey offered insurance; Gibraltar added; the "Other" country | Country-list part built (K1, [territory-ipt-vat-spec.md](territory-ipt-vat-spec.md)): Gibraltar added, "Other" dropped from the membership/insurance country list only. The rest of this row (the full insurance journey for Channel Islands/Isle of Man, decision D7) is K4, not yet built. |
| R3-15 | Calendar for the start date | Styling of the date picker. Not started. |
| R3-16 | Document names when downloaded | These are the WorkDrive file names: the Guild or A2Z renames the files (the link stays the same). |
| R3-17 | Terms of Business 3 November version | Confirmed by A2Z (5 November): the linked file is the 3 November version. Nothing to do. |
| R3-18 | S01 step names | Helen renamed steps on S01 (About Your Work, Register your account, Your address). Ask whether this is a new Associate order. |
| R3-19 | Dashboard personalised panels, GTi and Registers panels, new icons | T9 first-phase stage tiles (1, 2, 4, 5, 7, 8), subgroup 1a–1c, CRM read fallback, 30-day amber (current records only, not once renewed) and red expired messages, and the territory rules (no insurance tile for Gibraltar, International and Other; "Confirm your country" when unknown) built behind matching server/client switches (`PORTAL_DASHBOARD_STAGES_ENABLED`, `VITE_PORTAL_DASHBOARD_STAGES`), off pending the proposed `Dashboard_Stage`/`Dashboard_Subgroup` CRM fields, QA-1/QA-7 and Guild tile-copy sign-off (Q8). Spec: dashboard-stages-spec.md. GTi/Register records and icons remain deferred. |
| R3-20 | Interest icons | The Guild offered to send them. |
| T12 | Professional Register and business listings ([PR #170](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/170)) | Foundation built, switched off (`PORTAL_REGISTER_ENABLED`, `PORTAL_REGISTER_WRITES_ENABLED`, `PORTAL_REGISTER_MODULE`, all off or empty by default, so the portal is unchanged). Activation checks a current membership and paid, in-force Guild insurance, creates one `Register_Entries` row and leaves `Published` to the member and the scheduled CRM function. Waits on the Development CRM modules and fields, a unique rule on Contact, and the open questions in PR #170 (Q3a, Q5, Q6, Q7, Q10). |

## Website UAT (school profile), 5 November 2026

From the Guild's website UAT workbook (4 November), as the internal action log W01 to W12.

| ID | Item | State |
|---|---|---|
| W01 | A picture uploads as soon as it is chosen, with a preview, so only Save changes is left. | Built (PR for review) |
| W02 | Remove image, and the website falls back to the Guild placeholder. | Built. Clears the CRM fields; the placeholder is the website's. |
| W03 | The WordPress media library mention is gone, with size guidance (school image 1600 x 900, logo 600 x 600, JPG or PNG). | Built |
| W04 | Main contact is on Overview. A public email and mobile are on Contact and social, and per venue. | Main centre: built behind two settings (`SCHOOL_PUBLIC_EMAIL_FIELD`, `SCHOOL_PUBLIC_MOBILE_FIELD`). Additional venues (T5, review pending): the venue form, and a paid or verified venue's own public contact editor, read and write the same Training Centres fields, behind `VITE_PORTAL_VENUE_PUBLIC_CONTACT` and `PORTAL_VENUE_PUBLIC_CONTACT_ENABLED`, off by default. The portal venue list shows the main centre fallback for blank values. Website developer must confirm and implement its own per-venue display and fallback. Settings and switches stay off until Development integration is verified. |
| W05 | "Please try again" on the 8MB message. | Built |
| W06 | UK numbers show 0 and not +44 on the website; international schools keep the country code. | The Guild fixes this in the CRM (5 November). Nothing in the portal. |
| W07 | Latitude and longitude, so the website map shows. | Built (PRs for review). The application's centre step and the school profile's Location tab show a softened map with a Guild pink pin looked up through Loqate (as V1 does); the school drags the pin, and it is saved in the `Latitude` and `Longitude` fields on the training centre. Existing schools set theirs on the Location tab. Additional venues (T4, review pending): the Add venue form reuses the map and saves the venue's own pin, and a paid or verified venue can have only its pin set. Behind `VITE_PORTAL_VENUE_MAP_PIN` and `PORTAL_VENUE_MAP_PIN_ENABLED`, off by default. Development integration and website map check pending. |
| W08, W09, W12 | Course Level, Insurance eligible = Yes, and the registration code format. | W12: account registration code, including a staff-assigned brand name, is withheld from school and public verification unless Account.Status is Verified when `SCHOOL_REGISTRATION_CODE_ENABLED=true` (T7, review pending). Mapping `Registration_Code` alone does not activate it. Switch remains off pending CRM field, generation, migration, uniqueness and Development integration. W08/W09 remain website sync and Guild decisions. |
| W10 | Maximum class size per course offering. | Portal read/edit added for each venue's course offering (T8, review pending), optional whole number at least 1: on the Courses tab (its own table, the Accredited courses list is unchanged) and on the Add venue form per chosen course. Behind `VITE_PORTAL_CLASS_SIZE` and `SCHOOL_CLASS_SIZE_FIELD`, both off by default. Disabled until `SCHOOL_CLASS_SIZE_FIELD=Maximum_Class_Size` is verified in Development CRM. Not yet in the accreditation application's course step (main centre); website display and Guild upper limit remain open. |
| W11 | The public page link wording. | Built: "View School Page", as the tester wrote it. |

### Insurance changes (MTA): portal fixes, 5 November 2026

From the Creator session's review of the portal against the Guild's CRM picklists.

| Item | State |
|---|---|
| A cover row with status `Expired (REC).` (the Guild's picklist spelling) counted as current cover. | Fixed: the "(REC)" tag and full stop are ignored when matching. |
| A `Scheduled` row (dated in the future) counted as current cover. | Fixed: it is not current until it starts. |
| The cover type for an ad hoc row was `Ad Hoc Adjustment`, but the picklist value is `Ad Hoc Adjustment (REC).` | Fixed: written exactly as spelt. Change `AD_HOC_COVER_TYPE` in `insurance.js` if the picklist value is corrected. |
| `Cover_Option` on Insurance Extension. | A picklist with placeholder values only ("Equipment band or EL band", "Valid options by cover."). No real Employers' Liability tiers, so changes to a held Employers' Liability cover go to the office. |

## Renewals work (auto-renewals-spec.md, PR #171)

| ID | Item | State |
|---|---|---|
| T11 | Account page: Renewals and payments section (read only) | Built behind `PORTAL_RENEWAL_ACCOUNT_ENABLED` and `VITE_PORTAL_RENEWAL_ACCOUNT`, both off. Shows the current membership and in-force policy only: payment plan, next payment date and term end in UK date format. The auto-renewal preference is read from K11's `/portal/auto-renew`. Instalments, outstanding balance and payment history show "Not available yet" until the K12/Creator contract is agreed. To test once on: a member with a current membership and an in-force policy sees one card each; drafts, quotes, referred and lapsed records do not appear. |

## Round 4: specifications written 2 December 2026 (status 3 December)

Six specifications were written on 2 December. Portal-side work from them is merged behind switches that are off by default (see each row); CRM, Creator and website work is not built. One row per spec below, and the detail, tests and open questions stay in the spec. A row is split into retest items when its build starts. Rows R3-12, R3-14 and R3-19 above are updated in the spec pull requests.

Specs: [territory-ipt-vat-spec.md](territory-ipt-vat-spec.md), [dashboard-stages-spec.md](dashboard-stages-spec.md), [professional-register-spec.md](professional-register-spec.md), [auto-renewals-spec.md](auto-renewals-spec.md), [uat-journey-and-documents-spec.md](uat-journey-and-documents-spec.md), [flood-subsidence-rules-spec.md](flood-subsidence-rules-spec.md).

### To build and retest

| ID | Item | Spec | State |
|---|---|---|---|
| R4-1 | Territory, IPT and VAT: five territories in the journey, IPT by territory, premises questions only with contents, territory on the quote and in Stripe metadata, Creator and Books posting, CRM territory fields | Territory | Portal side built in K1, K4 to K6 ([#180](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/180), [#181](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/181), [#182](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/182), [#183](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/183)). Retest. Creator and Books work not built (QA when built) |
| R4-2 | Dashboard stages 1, 2, 4, 5, 7 and 8, computed in CRM and read by the portal | Dashboard | Portal read and tiles built in T9 ([#198](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/198)), switch off. CRM stage fields and function not built. Stages 1 and 4 need Creator items QA-1 and QA-7 first |
| R4-3 | Professional Register and business listings: CRM modules, opt-in activation with active insurance, portal screens, enhanced listing product, website feed | Register | Foundations built in T12 ([#202](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/202), [#200](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/200), [#201](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/201)), switches off. Website feed mapping/push module built in T15a ([#266](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/266)), switch off; the route that calls it (T15b) and retries/reconcile (T15c) not built yet. CRM modules, treatments, team members and the enhanced listing checkout still not built. Checkout needs the listing price |
| R4-4 | Automatic renewals: re-rate in CRM, charge on the policy date, fixed 12 monthly payments, retries, referral hold, opt-out and toggle, Bdx renewal row | Renewals | Portal side built in K10 to K12 ([#195](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/195), [#199](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/199), [#204](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/204)) and the T11 read-only account section ([#203](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/203)), switches off. CRM re-rate, Creator work and Hiscox agreement outstanding |
| R4-5 | Application, account and documents: branded sign-up email and redirect back to the application, edit-to-Draft after submit, saved applications merged by id, My documents wording and folders | Journey and documents | Built in T2, T3 and T6 ([#186](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/186), [#188](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/188), [#197](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/197)) (switches off) and K3 ([#205](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/205)). Covers REV-2, REV-3, REV-4, REV-6, REV-9, QA-12 and R3-16; T3 needs a real sign-up test |
| R4-6 | Flood and subsidence rules for contents cover: endorsements 4447 and 4448 with a tick, £50,000 thresholds, renewal re-run | Flood and subsidence | Built in K7 to K9 ([#184](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/184), [#189](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/189), [#194](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/194)) and T1 renewal rules module ([#185](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/185), not yet wired). Moves the premises questions to Cover options. Retest |

### Waiting on the Guild, Hiscox, finance or others

| ID | Item | Who |
|---|---|---|
| R4-W1 | Add Gibraltar to the CRM country list | Guild |
| R4-W2 | Buildings cover without contents: is no subsidence question acceptable? | Guild, Hiscox |
| R4-W3 | Wording of the postcode-check notice for the Channel Islands and Isle of Man | Guild |
| R4-W4 | Agree how tax sits on each invoice line | Finance |
| R4-W5 | Confirm Books accepts a per-line tax override. Land QA-1 and QA-7 before Dashboard stages 1 and 4 | Creator developer |
| R4-W6 | Dashboard: website entry status and the 1b and 1c threshold, the four non-student membership types, the Supplier filter, Channel Islands and Isle of Man quote win-back, and tile copy for each stage | Guild |
| R4-W7 | Register: enhanced listing price, term and renewal, whether insurance ending unpublishes an entry, treatment IDs and ownership, and the Directory Specification | Guild |
| R4-W8 | Register: do the WordPress register and business types accept writes by API? | Website developer |
| R4-W9 | Renewals: compliance sign-off of the wording, cover during a referral hold, notice when the price rises, V1 payment methods, documents, referral route and FCA footer | Guild |
| R4-W10 | Renewals: accept the 14-day grace and one Bdx renewal row, the Bdx month rule, and the cancellation row for a later failed instalment | Hiscox |
| R4-W11 | Flood and subsidence: the two £50,000 thresholds count different covers, buildings cover without contents, the Channel Islands and Isle of Man notice wording, and where endorsements sit in the Bdx | Guild, Hiscox |
| R4-W12 | Journey and documents: accept a two-step sign-up, a file naming pattern for WorkDrive, and who creates the document folders | Guild |


## Switches that are on in Development

| Switch | Where | State |
|---|---|---|
| Combined Membership and Insurance journey, Associate upgrade | client build and function | On |
| Add a venue (`VITE_PORTAL_ADD_VENUE`) | client build, plus the school writes switch in the function | On |
| Other course (`VITE_PORTAL_OTHER_COURSE`, `ACC_OTHER_COURSE_FIELD=Other_Course`) | client build and function | On |
| Contact preferences and details (`VITE_PORTAL_PROFILE`, `PORTAL_PROFILE_ENABLED`) | client build and function | On once the Contact fields exist: `Contact_by_Email`, `Contact_by_SMS`, `Contact_by_Post`, `Guild_Gazette`, `News_and_Special_Offers`, `Preferences_Updated_On`, `Preferences_Source` |
| Membership changes | client build and function | Off: Creator cannot process that payment type yet |

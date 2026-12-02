# Beauty Guild: Dashboard stages specification (first phase)

**Status:** Draft v1.0, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies the Dashboard stage engine for Portal V2: which stage each Contact is in, where the stage is computed, and how the portal uses it. It covers stages 1, 2 (coarse), 4, 5 (coarse), 7 and 8. Stages 3 and 6 (GTi students) wait for the GTi records to be mapped: the Guild says they live in the CRM and the members' portal, and screenshots are to follow. Subgroups for stages 2 and 5 wait for the Professional Register. Decisions below were made by A2Z on 2 December 2026. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

**Checked against.** Field names below were checked against the portal code on main (commit 8b40fd1). They were not checked in the live Beauty Guild CRM: the CRM connectors available when this was written point at A2Z's own CRM, which has none of the Guild modules. A field check in the Guild's Development CRM is still to do (section 12).

**Evidence labels.** Guild: stated in the Guild's Dashboard brief. Decided: agreed with A2Z on 2 December. Repo: found on main (commit 8b40fd1). Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | CRM computes one general stage per Contact and stores it on the Contact. The portal reads it and does no eligibility logic | Decided |
| D2 | The first stage that applies wins, checked in order 1 to 8 | Guild |
| D3 | First phase includes coarse stage 2 (current non-student membership) and coarse stage 5 (lapsed non-student membership, neutral copy). Without them a current member with a lapsed school would be shown as stage 4 | Decided |
| D4 | Stage 1 applies to the applicant on a currently Verified school record. Other school staff are not managers for now | Decided |
| D5 | A CRM field holds the school's website entry status. Subgroups 1a to 1c are built from it. The repo already uses `Centre_Status` on `Training_Centres` (Verified means visible), so confirm whether that serves before adding a new field (Q1) | Decided, refined |
| D6 | Stages 1 and 4 go live only after Creator items QA-1 and QA-7 are fixed (both in the 30 November Creator closure pack), or a staff-set marker (`Guild_Verified_On`) is added and the rules trust that instead. Venues already keep Paid and Verified as separate statuses, so accreditation should follow the same pattern | Decided, refined |
| D7 | Stage 7 is an issued quote that was never converted, with no higher stage. Win-back is about 12 months after the latest issued quote | Decided |
| D8 | UK, Channel Islands, Isle of Man, International and Unknown contacts all use the same stage logic. Insurance win-back is suppressed for Gibraltar, International and Other | Decided |
| D9 | Stage 8 is the default for everyone else, including GTi students until their records are mapped | Decided |
| D11 | "Due to expire" means 30 days before expiry, for membership and accreditation. This matches the renewal window and the first reminder email. The Dashboard keeps its green (suggestion), amber (due to expire) and red (expired) messages | Guild, 19 November |
| D10 | The tile matrix (headings, captions, buttons, links, order) is owned and signed off by the Guild and built in the portal as configuration | Decided |

## 3. Stage model

| Stage | Rule | Data source | In this phase |
|---|---|---|---|
| 1 Current accredited school | Applicant on a school record that is currently accredited. Subgroups 1a (entry inactive), 1b (live, too few upcoming dates), 1c (live, enough dates) | Accreditation record. Website entry field (new). Published course dates (Repo, R3-21) | Stage yes. Subgroups once D5 field is populated |
| 2 Current member | Current non-student membership. Subgroups by register and listing | Membership Deal (Repo) | Coarse, no subgroup |
| 3 Current GTi student | Current student entitlement | GTi records in the CRM and the members' portal (screenshots to follow) | Deferred. Falls to stage 8 |
| 4 Former accredited school | Accreditation was effective and has lapsed | Accreditation record | Yes |
| 5 Former member | Lapsed non-student membership | Membership Deal | Coarse, neutral copy, no subgroup |
| 6 Former GTi student | Entitlement ended | GTi records in the CRM and the members' portal (screenshots to follow) | Deferred. Falls to stage 8 |
| 7 Past insurance quote | Issued, unconverted quote, no higher stage | Insurance quote records | Yes |
| 8 All other contacts | Default, including new portal users | None | Yes |

Stage 7 and stage 2 use the `Insurance_Policy` and `Membership` records as set out in section 3.1.

A current member with a lapsed school falls into stage 2, because 2 is checked before 4. A person with a current school and a lapsed membership falls into stage 1. Every underlying status stays in CRM for targeting and reporting. Guild.

### 3.1 Rules in detail

**Stage 1.** The Contact is the `Applicant_Contact` on a `Training_Centre_Accred` record whose `Accreditation_Status` is Verified (the portal's `schoolActiveStatus` default) and whose `Valid_To` has not passed. New records are created Unverified (Repo, `accreditationDrafts.js`). Repo: the portal already requires the applicant to equal the signed-in Contact (`schoolServices.js`). Proposal.

**Stage 2 (coarse).** The member's `Membership` record has `Current_Membership_Status` Current. The portal already reads `Current_Membership_Status` and `Current_Membership_Expiry` from `Membership`, reached from the Deal's `Member_Profile` lookup (Repo, `schoolServices.js`). The Deal carries `Stage`, `Membership_Type`, `Start_Date`, `Expiry_Date` and `Contact_Name`. Non-student means Associate, Full Non-Salon, Full Salon or International (Inferred, Q7). How `Membership` links to the Contact directly is to confirm (Q10).

**Stage 4.** No stage 1 or 2 match, and the Contact is the applicant on a school record that was effective and is now lapsed: status Expired or Closed, or `Valid_To` in the past after being Verified. "Effective" means a Guild verification, not a payment (see section 8).

**Stage 5 (coarse).** No stage 1, 2 or 4 match, and a non-student `Membership` record whose `Current_Membership_Status` is Expired. Copy is neutral because the state at lapse is not stored. Guild: missing history uses neutral copy.

**Stage 7.** No higher stage, and an `Insurance_Policy` record for the Contact whose `Application_Status` is Ready for Payment or Expired, with a `Quoted_Amount`. There is no separate quotes module: a quote and its policy are the same record (Repo, `records.js`). `Referred` (with no amount) is not an issued quote. CRM only sets Expired when someone tries to pay after the Stripe session has run out, so a quote past `Quote_Expiry` can still read Ready for Payment: the function tests `Quote_Expiry` itself. Converted means the record has been paid: setting `Payment_Status` to Paid fires the `A2Z - INS Policy Activation` workflow, which, if its gates pass, sets `Policy_Status` Active and `Application_Status` Completed (Repo, `widgets/crm/beauty-guild-staff-workspace/SPECIFICATION.md`). Cover in force (`Policy_Status` Active, today within the policy dates) rules stage 7 out. A quote with no Contact cannot be staged at login and is only used for mailing.

**Stage 8.** Nothing above matched.

### 3.2 Territory

The Dashboard uses the territory model in `territory-ipt-vat-spec.md`.

| Territory | Dashboard treatment |
|---|---|
| UK, Channel Islands, Isle of Man | Normal stage logic, insurance offered |
| Gibraltar, International, Other | Same stage logic. Show "View membership options". Suppress insurance quotes, reminders and stage 7 win-back |
| Unknown | "Confirm your country" before any quote |

## 4. CRM design

### 4.1 Fields on the Contact (proposal)

| Field | Type | Purpose |
|---|---|---|
| `Dashboard_Stage` | Pick list 1 to 8 | The stage |
| `Dashboard_Subgroup` | Pick list | 1a to 1c now. 2a to 2c and 5a to 5c later |
| `Stage_Updated_On` | Date and time | Last change, for reporting |
| `Dashboard_Stage_Reason` | Single line | Plain reason, so staff can see why a person is in a stage |

### 4.2 Field on the school record (proposal)

`Website_Entry_Status` on `Training_Centre_Accred`: Inactive or Live. The repo shows `Training_Centres.Centre_Status` (Draft, Paid, Verified, with Verified meaning the venue is visible online) already controls venue visibility, so this new field may be unnecessary. Q1 decides. Who sets it, and whether it later moves to the register listing, is open. Until the field is populated, `Dashboard_Subgroup` stays blank for stage 1 and the portal shows today's accreditation card.

### 4.3 The function (proposal)

A custom function in CRM, written in Deluge. For one Contact it reads the membership Deal, school records where they are the applicant, and their insurance quotes. It checks stages 1 to 8 in order, stops at the first match, and writes the stage only if it has changed, stamping `Stage_Updated_On`. The function is the only writer of these fields.

### 4.4 When it runs

| Trigger | How |
|---|---|
| A change to a Contact, membership Deal, school record or quote | CRM workflow rules call the function for the affected Contact |
| A date passing (`Valid_To`, `Quote_Expiry`, the 12-month win-back window, a course date) | A nightly scheduled run. It picks up only Contacts whose dates crossed that day, because Deluge functions have run-time and call limits and a sweep of every Contact may not fit |
| Staff want a recompute | A button or manual run on the Contact |

If the CRM edition does not support scheduled functions, a nightly Catalyst job calls the same function through the CRM API. The portal and mailing lists see no difference. Not verified against the live CRM (Q3).

### 4.5 Source control and testing

Deluge code is not part of the repo build or its tests. We therefore commit the function source and the test table in section 9 under `docs/delivery/` and run each test Contact in the Development CRM before go-live. Proposal.

## 5. Portal changes (proposal)

1. Add the four Contact fields to the records field list so the Dashboard can read them.
2. `LiveDashboard` reads `Dashboard_Stage` and `Dashboard_Subgroup`, then renders the tiles for that stage from the tile matrix. It makes no eligibility decisions.
3. Tile matrix as configuration in the portal (for example `dashboardTiles.js`): heading, caption, button, link and order per stage and subgroup. Wording changes need no CRM change. The Guild owns the content and signs off the copy, and we build it.
4. Tile overrides keep working as in the Guild brief: membership tile (active cover, no cover, live quote), accreditation tile (manage, renew, continue application, view status). A membership or accreditation within 30 days of expiry shows the amber "due to expire" message and the renew button (D11).
5. Switch `PORTAL_DASHBOARD_STAGES_ENABLED`. Off, or `Dashboard_Stage` empty (not yet computed), the Dashboard shows today's three cards. This keeps the build safe to ship before CRM is populated.
6. Signed-out visitors still go to sign-in (R3-11). The non-API demo dashboard is unchanged.
7. Accessibility from the brief: desktop left to right then down, mobile stacked in the same order, keyboard order the same.

## 6. Mailing and campaign rules

- Past quote win-back: about 12 months after the latest issued quote, once per quote cycle. A newer quote resets the date. Exclude converted quotes, contacts with active cover and contacts not eligible for insurance (section 3.2). Uses stage 7 only. Guild.
- Respect contact permissions and suppression. The Contact preference fields exist and the Join journey captures them (Repo, commit 8b40fd1).
- Keep the Supplier filter. The brief does not define "Supplier" (Q6).

## 7. Out of scope for this phase

- Stages 3 and 6 (GTi students): blocked by the qualifying GTi result and mapping the GTi records, which the Guild says are in the CRM and the members' portal (screenshots to follow).
- Subgroups 2a to 2c and 5a to 5c: need the Professional Register and the state at lapse.
- The GTi and Register tiles, and the new icons (tracker R3-19, R3-20).
- Other staff at a school counting as managers (D4 revisits this).

## 8. Prerequisites

| Item | Why | Where |
|---|---|---|
| QA-1 | Creator sets Verified straight after payment, so an unverified school would show as stage 1 | Creator closure pack, 30 November |
| QA-7 | `Valid_To` is provisional until the Guild verifies, so stage 4 timing would be wrong | Creator closure pack, 30 November |
| Website entry field populated | Needed for subgroups 1a to 1c | CRM and Guild |

## 9. Tests

One test Contact per row, run in the Development CRM and recorded in the Dashboard section of the UAT tracker.

| # | Contact | Expected stage |
|---|---|---|
| T1 | Verified school, in date, applicant | 1 |
| T2 | Verified school, entry Inactive | 1a |
| T3 | Verified school, entry Live, no upcoming dates | 1b |
| T4 | Verified school, entry Live, one or more upcoming dates | 1c |
| T5 | Paid school application, not yet Verified | Not 1 |
| T6 | Current member only | 2 |
| T7 | Current member with a lapsed school | 2 |
| T8 | Lapsed school, no membership | 4 |
| T9 | Lapsed membership only | 5 |
| T10 | Expired quote, no policy | 7 |
| T11 | Quote converted to a policy | Not 7 |
| T12 | Newer quote replaces an older one | 7, win-back date resets |
| T13 | New portal user, nothing else | 8 |
| T14 | Current school and lapsed membership | 1 |
| T15 | International and Gibraltar contacts with a quote | No insurance win-back |
| T16 | Unknown country, wanting a quote | "Confirm your country" |
| T17 | `Valid_To` passes overnight | Moves to 4 after the nightly run |
| T18 | `Dashboard_Stage` empty | Today's three-card Dashboard |

## 10. Build order

1. Confirm CRM mechanics (Q3) and the quote module (Q4).
2. Add the CRM fields and the website entry field.
3. Write the CRM function and workflow rules. Test T1 to T17 in Development.
4. Add the nightly run.
5. Portal: read the fields, tile matrix configuration, switch.
6. Guild signs off the tile copy.
7. Turn the switch on once QA-1 and QA-7 are closed.

## 11. Open questions

| # | Question | Owner |
|---|---|---|
| Q1 | Is `Training_Centres.Centre_Status` the website entry status already? If not, who sets the new `Website_Entry_Status`, and does it stay on the school record or move to the register listing? | Guild, A2Z |
| Q2 | Confirm the threshold for 1b against 1c: default is one upcoming published course date | Guild |
| Q3 | Does the CRM edition support scheduled functions, and what are the function run-time and call limits? | A2Z |
| Q4 | Which `Policy_Status` values follow Active when a policy ends or is cancelled? Active is confirmed (Repo), the end states are not | A2Z |
| Q5 | The brief says win-back excludes contacts "without confirmed UK eligibility". Channel Islands and Isle of Man are now offered insurance. Confirm they are eligible | Guild |
| Q6 | What does the Supplier filter mean? | Guild |
| Q7 | Confirm the four membership types that count as non-student | Guild |
| Q8 | Guild sign-off of the tile copy for each stage | Guild |
| Q9 | Quotes with no Contact: confirm they are mailing-only | A2Z |
| Q10 | How does the `Membership` record link to the Contact directly (it is reached today through the Deal's `Member_Profile`)? Is a Guild-verified marker needed on the school record (D6)? | A2Z |

## 12. Checked against the repo, not yet live

| Area | Fields found in the portal code |
|---|---|
| School record (`Training_Centre_Accred`) | `Name`, `Account`, `Accreditation_Status` (Unverified on creation), `Application_Stage` (Draft, Awaiting Payment), `Accreditation_Level`, `Valid_From`, `Valid_To`, `Applicant_Contact`, `Payment_Status`, `Membership` lookup to Deals |
| Venue (`Training_Centres`) | `Centre_Status` (Draft, Paid, Unverified, Verified) |
| Membership (`Membership`) | `Current_Membership_Status` (Current, Expired), `Current_Membership_Expiry` |
| Membership Deal (`Deals`) | `Deal_Name`, `Stage`, `Membership_Type`, `Membership_Branch`, `Start_Date`, `Expiry_Date`, `Contact_Name`, `Amount`, `Payment_Status`, `Application_Status`, `Member_Profile` |
| Quote and policy (`Insurance_Policy`) | `Application_Status` (Draft, Ready for Payment, Expired, Referred, and a joined-as-Associate value), `Policy_Type`, `Policy_Start_Date`, `Policy_End_Date`, `Contact`, `Quoted_Amount`, `Quote_Expiry`, `Risk_Status`, `Stripe_Checkout_Session_ID` |

To do in the Guild's Development CRM before build: confirm each field exists with these values, confirm the Contact preference and Territory fields, and confirm there is no `Dashboard_*` field already.
| Q11 | Send the screenshots of the GTi courses and professional register entries in the members' portal, so stages 3 and 6 and the register mapping can be specified | Guild |

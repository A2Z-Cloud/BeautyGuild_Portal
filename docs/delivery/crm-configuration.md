# Beauty Guild: CRM configuration needed for the portal work

**Status:** Draft v1.0, 2 December 2026. Built from the nine specifications and the read-only CRM check of 2 December. New field and module names are proposals from the specs. Do the work in the Development CRM first.

## How to use this

Work down the phases. Phase 1 unblocks the easy portal builds. Each row says what to create and which spec it comes from. Items marked **Admin** need someone with Setup access to confirm or change.

## Phase 1: unblocks the easy builds

| Module | Change | Why (spec) |
|---|---|---|
| Contacts and Training Centres | Add **Isle of Man** to the country list (Contacts `Correspondence_Country`, Training Centres `Country`). Gibraltar, Jersey and Guernsey are already there. "Other" is not in the list | Territory D11, P3 |
| Accounts | Create `Registration_Code` (single line, unique). Do not reuse `Referral_Code` | School profile D4 to D7 |
| TC Course Offering | Create `Maximum_Class_Size` (whole number, optional) | School profile D3 |
| Training Centres | Nothing to create: `Public_Email`, `Public_Mobile`, `Shown_on_Website` and `WordPress_Post_ID` already exist | School profile D1, Dashboard D5 |
| Portal settings (Catalyst, not CRM) | `SCHOOL_PUBLIC_EMAIL_FIELD=Public_Email`, `SCHOOL_PUBLIC_MOBILE_FIELD=Public_Mobile`, `PUBLIC_SCHOOL_REGISTRATION_MODULE=Accounts`, `PUBLIC_SCHOOL_REGISTRATION_FIELD=Registration_Code` | School profile |

## Phase 2: territory, flood and documents

| Module | Change | Why (spec) |
|---|---|---|
| Deals (membership) | `Territory` (picklist: uk, ci, iom, gi, international) | Territory M1 |
| Insurance Policy | `Territory` (same picklist) | Territory M1 |
| Insurance Policy | `Flood_Exclusion_Applied`, `Subsidence_Exclusion_Applied` (checkboxes), `Exclusion_Acknowledged_On` (date and time) | Flood section 5 |
| Insurance Policy | `Hiscox_Policy_Reference` (single line). Closest today is `Schedule_Policy_Number` | Bdx and Claims spec, Territory M4 |
| Insurance Extension | No new fields. `IPT_Rate`, `IPT_Amount`, `VAT_Classification` (with Zero Rate) already exist. The portal writes them per territory | Territory M2 |
| Insurance Extension | **Admin:** replace the placeholder `Cover_Option` values ("Equipment band or EL band", "Valid options by cover.") with the real equipment and Employers' Liability bands (up to 1, up to 3, up to 5 employees). Values to agree with the Guild | Tracker R3-13 |

## Phase 3: Dashboard and renewals

| Module | Change | Why (spec) |
|---|---|---|
| Contacts | `Dashboard_Stage` (picklist 1 to 8), `Dashboard_Subgroup` (picklist 1a to 1c now, 2a to 2c and 5a to 5c later), `Stage_Updated_On` (date and time), `Dashboard_Stage_Reason` (single line) | Dashboard section 4.1 |
| Deals (membership) | `Auto_Renew` (checkbox, default on), `Auto_Renew_Changed_On` (date and time), `Auto_Renew_Changed_Source` (picklist: Portal, CRM, Stripe, Checkout), `Auto_Renew_Hold_Reason` (picklist: Underwriting referral, Payment issue, Cancellation requested, Manual review), `Renewal_Status` (picklist: Scheduled, Re-rated, On hold, Collecting, Retrying, Renewed, Failed), `Consent_Text_Version` (single line), `Consent_Given_On` (date and time) | Renewals section 5 |
| Insurance Policy | The same renewal fields as Deals, plus `Renewal_Premium` (currency) and `Renewal_Calculated_On` (date and time) | Renewals section 5 |
| New module | `Renewal_Preference_Log`: lookup to the Deal or policy, from, to, changed on, source, changed by | Renewals section 5 |

Existing fields the renewals work reuses: Deals `Next_Payment_Date`, `Membership_Subscription_Type`, `Stripe_Subscription_Status`, `Salon_Monthly_Admin_Fee`, `Non_Salon_Monthly_Admin_Fee`; Insurance Policy `Payment_Frequency`, `Business_Type`, `Reprice_Required`, `Previous_Policy`, `Next_Action`, `Next_Action_Date`.

## Phase 4: Register and claims

| Module | Change | Why (spec) |
|---|---|---|
| New modules | `Register_Entries`, `Business_Listings`, `Listing_Treatments`, `Custom_Treatments`, `Opening_Hours`, `Listing_Team`, `Treatments` (reference, with IDs). Field lists are in the Register spec, section 3, with `Staff_Unpublish` and `Unpublish_Reason` on entries and listings | Register |
| New modules | `Claims` (the 24 fields in the Bdx and Claims spec, with Claimant Name and Loss Narrative restricted by profile), `Import_Batch`, and a staging module with Match Status (Matched, Needs approval, Approved, Rejected). Cases stays untouched | Bdx and Claims spec |

## Admin clean-ups (stored data does not match the picklists)

| Where | Issue |
|---|---|
| Deals `Stage` and `Membership_Type` | Stored values (Draft, Awaiting Payment, Paid, Active, Expired, Cancelled; "Associate Member", "Full Member Non-Salon") are not in the returned picklists. Check the pipeline and layouts, and reconcile |
| Training Centres `Centre_Status` | Stored `Active`, `Inactive` and `Pending Verification` are not in the picklist. Ask the Guild what they mean |
| Courses `Treatment_Group` | `Hair` is stored on 8 courses but is not in the picklist |
| Placeholders | `Deals.Application_Status` ("Option 2"), `Courses.Theory_Practical` ("Option 1", "Option 2") |
| Contacts `Email_Opt_Out` | Labelled Marketing Consent. Confirm what it means against the preference fields |

## Workflows and automations (highlights)

| # | Automation | Trigger | What it does | Needs |
|---|---|---|---|---|
| 1 | **Registration code** | School (Account) created | Assigns the next unique five-digit code. Staff can overwrite. Old Enki codes end, a gap, then the new series | Function |
| 2 | **WorkDrive folders** | Contact, Deal, policy, accreditation or Account created | Creates a folder and fills `Workdrive_Link`. Only a third to half of records have one today | Function, WorkDrive connection |
| 3 | **Dashboard stage** | Change to a Contact, Member Profile, Deal, accreditation or policy, plus a nightly run | Computes the stage and writes the four Contact fields | Function, **Schedules** (Admin) |
| 4 | **Review the existing `A2Z - INS` workflows** | Payment Status set to Paid; Policy Status set to Active | Make sure renewal payments do not activate cover early, and that draft placeholder documents do not reach members | Existing workflows (Admin) |
| 5 | **Renewal re-rate and eligibility check** | About 35 days before renewal | Calls the portal's rating route, stores `Renewal_Premium`, runs the flood and eligibility rules, sets a hold if flagged | Function, **Schedules**, external call (**Connections**) |
| 6 | **Hold pauses collection** | `Auto_Renew_Hold_Reason` set or cleared | Tells Creator or Stripe to pause or resume collection | Webhook or Connection |
| 7 | **Auto-renew change** | `Auto_Renew` edited | Writes the log row, syncs to Stripe through Creator, sends the confirmation email | Workflow, webhook, email template |
| 8 | **Failed renewal flag** | `Renewal_Status` becomes Retrying or Failed | Alerts staff and creates a review task | Workflow |
| 9 | **Register status** | Daily, and when a membership or policy changes | Computes registration status and publishing, never overriding `Staff_Unpublish` | Function, Schedules |
| 10 | **Claims import** | Staff attach the monthly CSV to an Import Batch | Upserts on Claim Reference, matches on membership number, sends unmatched rows to an approval queue, writes a summary | Function, custom button |
| 11 | **Quote expiry (optional)** | Nightly | Marks Ready for Payment quotes past `Quote_Expiry` as Expired. The Dashboard function checks the date itself, so this is housekeeping | Schedules |

Not a workflow: loading the V1 preferences into the Contact preference fields (source "V1 website") is part of your migration.

## Admin checks still open

The CRM check could not read these. Check them in Setup before relying on automations 3, 5, 6 and 9:

- Whether scheduled functions are available (Setup > Automation > Schedules), and the function run-time and call limits.
- Whether functions can call external URLs (Setup > Developer Hub > Connections).
- The exact names, triggers and actions of the `A2Z - INS Policy Activation` and `A2Z - INS Documents on Activation` workflows.
- Field permissions: staff-only fields (`Staff_Unpublish`, `Registration_Code`), and Claimant Name and Loss Narrative restricted by profile.

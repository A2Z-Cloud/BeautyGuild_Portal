# CRM pack: membership numbers, register branches and the website push

Draft and untested, 9 December 2026, for the CRM administrator. It is the CRM half of the website feed (`professional-register-spec.md`, section 10). The portal half is the ACF remapping (a separate PR) and the post type settings (PR 292).

## What this adds

| # | What | Script | Why |
|---|---|---|---|
| 1 | **Membership number rule** | `01-CRM.assign_membership_number.deluge` | `Guild_Membership_Number` is blank on every Member Profile (0 of 143). WordPress keys the register on it (URL, entry number, adding team members), and the Hiscox Bdx uses it as the Primary Membership ID |
| 2 | **Register branches and number sync** | `02-CRM.register_sync.deluge` | `Register_Entries.Branches` is empty, so a member would show on the website under no branch. It is derived from the membership, with no member input |
| 3 | **Signed calls to the portal** | `03-CRM.website_push.deluge` | The CRM tells the portal which record changed (A9). The portal pushes to WordPress. Nothing in the CRM calls the portal today |
| 4 | **Listing push** | `04-CRM.listing_sync.deluge` | The same for Business Listings (level, paid until, staff unpublish) |

The CRM never sends field values. The portal re-reads the record, so the CRM stays the source of truth and WordPress stays display only.

## 1. The membership number rule

- **When:** the first time the membership is **Current** (paid, not at application) and `Guild_Membership_Number` is empty. Once only. It never changes. Staff may overwrite it by hand, and the field is already **unique**.
- **Which number:** `next` = the larger of `membership_number_start` and (the highest 6 digit number already issued) + 1. There is no counter to maintain, and imported legacy numbers raise the series by themselves. If two profiles race for one number, the unique rule refuses the second and the function retries with the next (up to five times).
- **Before you switch the rule on, import the legacy numbers.** Otherwise existing members would be given new numbers. In Development all 143 profiles are blank, which is why this needs a Guild answer first (section 6).

## 2. Setup, in order

1. **Org variables** (Setup, Developer Hub, Variables). Development and Production hold separate values.

   | Variable | Value |
   |---|---|
   | `membership_number_start` | 6 digits, from the Guild (section 6). Leave unset until then: the function then does nothing |
   | `website_sync_secret` | Karthik gives it. The same value as the portal's `WEBSITE_SYNC_SECRET`. Never log it |
   | `website_sync_user_id` | Optional: a CRM user id to sign as. The route only checks the format. Defaults to the user running the rule |
   | `staff_api_base_url` | Already exists: the portal function URL ending `/server/beauty_guild_api` |

2. **New fields for the image feature** (see PR 295, create them first): `Register_Entries.Photo_Media_ID` (number), `Business_Listings.Logo_Media_ID` (number), `Business_Listings.Gallery_Media_IDs` (text, comma separated, max 4).
3. **Connection** `crm_connection`: a Zoho CRM connection with the COQL read scope (used only to find the highest number).
4. **Functions.** Create them in this order, because they call each other: `CRM.website_sync_call`, `CRM.website_push`, `CRM.website_reconcile` (all three from script 03), then `CRM.register_sync` (02), `CRM.listing_sync` (04), `CRM.assign_membership_number` (01). In the CRM they are named `A2Z - Website Push` and so on, to match the existing `A2Z - ...` functions.
5. **Workflow rules.**

   | Rule | Module | Trigger | Action |
   |---|---|---|---|
   | `A2Z - Membership Number` | Member Profile | Created or edited, when `Current_Membership_Status` is Current and `Guild_Membership_Number` is empty | `assign_membership_number(profile id)` |
   | `A2Z - Register Status` (existing, A9) | Register Entries | Created or edited (as now) | Add a **second instant action**, after the existing one: `register_sync(entry id, false)` |
   | `A2Z - Listing website sync` | Business Listings | Edited: `Listing_Level`, `Enhanced_Until` or `Staff_Unpublish` | `listing_sync(listing id)` |
   | `A2Z - Extension branch change` | Membership Extension | Edited: `Status`, `Extension_Type` or `Membership_Branch` | Run the existing `A2Z - Member Profile Register Status` wrapper for the member (see step 6) |

6. **The two existing nightly functions** (`A2Z - Register Status Nightly` and `A2Z - Member Profile Register Status`). After each call to `A2Z - Register Status`, add: `thisapp.CRM.register_sync(entry_id, true);`. With `true` the push always runs, because the nightly run has no "who changed it" to look at. This is how an expired membership reaches the website.
7. **Schedule** `A2Z - Website reconcile`: daily, calling `CRM.website_reconcile()`. It retries Pending and Failed records and fixes drift.

## 3. Two protections, and why they are there

- **Loop guard.** The portal writes `Website_ID` and the sync fields back to the CRM after a push. That edit would run the rule again and push again, forever. So the functions skip when `Website_Synced_On` is within the last 20 seconds. The workflow rule on Business Listings also lists only the fields the CRM controls, never the sync fields.
- **Portal edits are not pushed twice.** When a member saves in the portal (`Last_Edited_By` Portal), the portal pushes it itself. If the CRM also pushed, two requests could race on a new record and make two WordPress posts. So the CRM functions skip these. The cost: a CRM-driven change on an entry whose last editor was the portal (for example an expiry) relies on the nightly function (`force` true) and the reconcile. That is why step 6 matters.

## 4. Tests

| # | Do this | Expect |
|---|---|---|
| CRM-1 | A new member's membership becomes Current | The profile gets `next`. Saving again changes nothing |
| CRM-2 | Two profiles become Current together | Two different numbers (the retry) |
| CRM-3 | Legacy numbers imported first, then a new member | The new number is above the highest legacy one |
| CRM-4 | The test member (Beauty branch plus an Active Holistic extra) | `Branches` is Beauty Therapists, Holistic Therapists. Set the extra to Inactive and it drops out |
| CRM-5 | A member on Guild of Therapy Lecturers only | `Branches` empty (Guild to confirm) |
| CRM-6 | The entry has no number, the profile has one | The entry gets the number |
| CRM-7 | Staff set `Staff_Unpublish` on an entry | The portal pushes. WordPress sets the post to draft. `Website_Sync_Status` is Synced |
| CRM-8 | A member edits in the portal | The portal pushes. The CRM function does not (one push, one post) |
| CRM-9 | A push writes the sync fields back | No second push (the loop guard) |
| CRM-10 | A membership expires overnight | The nightly function pushes, and the post goes to draft |
| CRM-11 | Staff set a listing to Enhanced until a date | The listing push runs. After the date, the reconcile reverts it |
| CRM-12 | Wrong `website_sync_secret` | The portal refuses (401) and nothing changes. The function logs it |

## 5. What this does not do

- **Treatment prices.** The portal sends the listing without `price_list` until the Treatments module is loaded (95 treatments under 10 categories, the website's 105 terms; `Treatment_ID` set to the website term id). The treatment ids are parked.
- **Listing content edited by staff** in the CRM is pushed by the nightly reconcile, not at once.
- **Lapsed owners.** The portal merges the owner's status into the listing, and the nightly reconcile fixes any listing that is still up.

## 6. Decisions needed from the Guild

| # | Question | Needed for |
|---|---|---|
| 1 | The highest membership number ever issued in Enki | `membership_number_start` (set it above that, with a gap) |
| 2 | Confirm 6 digits | The function and the Bdx |
| 3 | Import the legacy numbers into the existing profiles, and by when | Switching the rule on safely |
| 4 | Is Guild of Therapy Lecturers a register branch? | `Branches` (today: no) |

## Shared interface (identical in PR 293 and PR 295)

Karthik builds both halves, so these names and rules are fixed in one place. If one changes, change it in both documents.

| Item | Agreed value |
|---|---|
| Route the CRM calls | `POST /sync/website` with `{"module":"Register_Entries"\|"Business_Listings","id":"<CRM id>"}`. Nightly: `POST /sync/website/reconcile` with `{}` |
| Signing | The Staff API pattern: headers `X-Staff-User`, `X-Staff-Time`, `X-Staff-Nonce`, `X-Staff-Signature`. Time from `GET /staff/time`. Signed text: `METHOD`, path, body sha256, time, nonce, user id, joined by real newlines |
| Secret | Portal setting `WEBSITE_SYNC_SECRET` (and `_PREVIOUS` when rotating). CRM org variable `website_sync_secret`. The same value. Not the staff API secret. Verified live in Development on 10 Dec 2026 |
| Portal answers | `{"ok":true,"action":"created\|updated\|unpublished\|republished\|skipped","websiteId":n}`, or an error with a `code` |
| Who writes to the CRM | The portal writes back `Website_ID`, `Website_Sync_Status` (Synced, Pending, Failed), `Website_Synced_On` and `Website_Sync_Error`. The CRM never sends field values |
| Who pushes what | **Member saves in the portal:** the portal pushes itself. Every portal write sets `Last_Edited_By` to `Portal`. **Staff or workflow changes in the CRM:** the CRM calls the route. The CRM functions skip a record whose `Last_Edited_By` is `Portal` or whose `Website_Synced_On` is within 20 seconds (the loop guard) |
| Images | The portal uploads to WordPress and stores the media id on the CRM (fields below). The CRM never handles image files for the website. The sync sends the ids as ACF image fields |
| New CRM fields | `Register_Entries.Photo_Media_ID` (number), `Business_Listings.Logo_Media_ID` (number), `Business_Listings.Gallery_Media_IDs` (text, comma separated, max 4). Created by the CRM administrator **before** the portal upload route is switched on |
| Branch values | The CRM `Branches` values are exactly `Beauty Therapists`, `Hairdressers and Barbers`, `Holistic Therapists`, `Nail Technicians`. The portal maps them to website terms 27, 29, 30, 28. The CRM function writes these exact strings |
| Treatments | 95 treatments under 10 categories, which is the website's 105 `bg_treatment` terms. `Treatment_ID` in the CRM holds the website term id. Parked until the Guild loads them |
| Dependencies, in order | 1. CRM media id fields. 2. `WORDPRESS_APP_PASSWORD` and the two post type settings in `feature-flags.env` (`bg_register`, `business`), then a Development deploy. 3. Portal upload route (295). 4. CRM functions and rules (293). 5. Membership number rule switched on only after the Guild answers G1 to G3 |
| Shared test | CRM-7 (staff unpublish) and P1 (photo upload) are run together once the website is connected: after both, the post is published with its photo, and a staff unpublish turns it to draft |

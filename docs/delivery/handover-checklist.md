# Beauty Guild Portal V2: final handover

**Status:** v2.0, 3 December 2026. Development and Stripe test mode only. All documents are in `docs/delivery/` on `main`.

**One place:** section 10 links every document.

**For the team:** Karthik (portal), Meghana (CRM and QA) and Dani (Creator). Tega owns the Guild and Hiscox questions (section 8), so the team does not need to chase them.

## 1. Where we are

- **Portal:** K1 to K12 are merged, along with T1 to T10, T12a to T12c and T14. T9, T11 and T12 are gated foundations behind switches, not finished features. `npm run check` and the function tests pass on `main`. New behaviour is off until its switch is turned on.
- **Deployed:** the Development function runs `main` at commit `92de56d` or later, with the class size, Register module, business listing module and `Territory_Code` settings set.
- **CRM:** most fields and the five Register modules are built (CRM field build log, 3 December). The automations are not built.
- **Creator:** the brief and the build pack are written. Nothing is installed.
- **Not built:** the Register to WordPress sync (designed, section 6), the CRM sync fields and the go-live runbook.

## 2. Who does what

| Person | Do | Read first |
|---|---|---|
| Karthik and Meghana | Field review (section 3) | This document, section 3 |
| Karthik and Dani | Finish Creator (section 4) | `creator-pack/00-start-here.md` |
| Meghana | CRM automations (section 5) | `crm-configuration.md` |
| Karthik | Register to WordPress, T15a to T15c (section 6) | `professional-register-spec.md`, section 10 |
| Karthik, Dani and Meghana | Test, QA, fix (section 7) | `uat-templates/round-4-test-case-template.md` |
| Meghana | Reissue the UAT Round 4 summary and sheet (section 7) | `uat-templates/` |

Sections 3 to 5 run in parallel with no order between them. Testing follows as each area is ready.

## 3. Field review, CRM against portal (Karthik and Meghana)

Done so far, from the CRM field build log compared with the portal code:

| Result | Status |
|---|---|
| `Auto_Renew`, `Flood_Exclusion_Applied` and `Subsidence_Exclusion_Applied` are checkboxes. The portal now writes true or false | Fixed and deployed (PR 209) |
| The business listing lookup is `Listing_Owner`, not `Owner` | Fixed and deployed (PR 209) |
| The CRM territory field is `Territory_Code`. The portal writes it on the policy. Creator writes it on the Deal | Done, setting on in Development |
| The portal writes each auto-renew change to a `Renewal_Preference_Log` module and ignores a failure. The module does not exist | **Meghana creates it** (`crm-configuration.md`, section 4.2) |
| All other renewal, consent, Dashboard, Register and listing fields match the portal defaults | No action |

**To do together:**

1. **Confirm `PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD`.** Karthik and Meghana agree which field on the Member Profile (the `Name` autonumber is the proposal) fills `Register_Entries.Membership_Number`. Then set it in `feature-flags.env` and redeploy.
2. Create the CRM sync fields for the website feed (section 6) on `Register_Entries` and `Business_Listings`.
3. Agree the claims design: the existing Claim Import Batches and Queue modules, or the new modules in `crm-configuration.md`. This affects automation A10.
4. Leftovers from the CRM build: an integration profile so `Registration_Code` and `Staff_Unpublish` can be staff-only, limits on photos, About and Hours, a Country default on Business Listings, the field types left open (Duration, Opens, Closes, Listing Rule, Activated On), and whether existing Deals and policies get `Auto_Renew` ticked and `Territory_Code` filled in. The 14 Facilities values come from the Guild (Tega).

## 4. Finish Creator (Karthik and Dani)

| What | Where |
|---|---|
| What Creator must do (CR1 to CR9, tests, Q1 to Q10) | `creator-renewals-brief.md` |
| Build pack: setup, patches, renewals spec, tests, scripts | `creator-pack/` |
| Portal side of the interface | PR 196 |

Dani decides: Q2 (two Books lines from one Stripe line, and a per-line tax override for the no-VAT territories), Q3 (retries on days 3, 7 and 14, and detecting the final failure) and Q7 (pause keeps invoices as drafts, and how a repriced cycle is applied). The scripts are drafts and have not been run. Run the setup checks first.

## 5. CRM automations (Meghana)

Source: `crm-configuration.md`, section 5, A1 to A11. Build by phase: 1 (A1), 2 (A2, A4), 3 (A3, A5 to A8, A11), 4 (A9, A10).

Admin checks first: Schedules, function time limits, Connections (external calls), subform limits, and the existing `A2Z - INS` workflows. A5 needs a CRM function to call the portal's rating route, which is part of K12 (merged). A nightly job has no logged-in user, so it needs a system caller. The Staff API (`staff-api-handoff.md`) is the model: a signed call from a Deluge function. A9 also calls the new website sync route (T15b).

## 6. Register to WordPress (Karthik)

Designed in `professional-register-spec.md`, section 10 (decision D12): CRM decides who is published, and the portal pushes to WordPress. Three small PRs (T15a to T15c in `portal-work-breakdown.md`), built against a fake WordPress first. T15c needs the CRM sync fields `Website_Sync_Status`, `Website_Synced_On` and `Website_Sync_Error` (Meghana creates them). The live push waits for the website developer to answer Q6: the post type slugs, the fields, and whether the write user can be limited. Tega is asking.

## 7. Test, QA and the UAT reissue

- **Test cases:** `uat-templates/round-4-test-cases.csv` has 108 cases from the Round 4 specs, with result columns. How to run it: `uat-templates/round-4-test-case-template.md`.
- **Summary:** `uat-templates/round-4-internal-summary-template.md`. Meghana fills it in and reissues it after each run.
- **Creator tests:** the 10 renewals tests and the setup checks are in `creator-pack/04-tests.md`. They need a Stripe test clock.
- **Stripe test-mode checks (T10):** retries, pause, repricing, the per-month display setting and month-end still need someone with Stripe Dashboard access.
- Karthik and Dani test and fix. Meghana runs QA. Everyone tightens and fixes bugs. Each pull request updates only its own row in `uat-tracker.md`.

## 8. For Tega only: Guild, Hiscox and other answers

These are not blockers for the team. Tega owns them. The team builds with the default shown in each spec.

| Topic | Who | Where |
|---|---|---|
| Enhanced listing price, term and renewal; whether insurance ending unpublishes an entry; treatment IDs and owner; the Directory Specification; the tile copy for each Dashboard stage; website entry status and the 1b and 1c threshold; the Facilities values | Guild | Register spec Q3a, Q5, Q7, Q8; Dashboard spec |
| Renewals wording sign-off, cover during a referral hold, notice when the price rises, who sends the renewal emails | Guild | Renewals spec; Creator brief Q1 |
| The 14-day grace period and one Bdx renewal row, the Bdx month rule, the cancellation row for a later failed instalment, fees in the Bdx, IPT on cancellations, cover type grouping, endorsements in the Bdx | Hiscox | Creator brief Q4 to Q10; flood spec Q4 |
| The two flood thresholds, buildings cover without contents, the Channel Islands and Isle of Man notice wording | Guild, Hiscox | Flood spec Q1 to Q3 |
| Journey wording: a two-step sign-up, the WorkDrive file naming pattern, who creates the document folders | Guild | Journey spec |
| Claims match: by membership number or by Hiscox policy reference | Tega | `crm-configuration.md`, section 4.4 |
| WordPress write route (Q6) | Website developer | Register spec |
| Stripe Dashboard checks (T10) | Anyone with access | Renewals spec |

## 9. Still to do before go-live

- **T13:** remove the standalone insurance code (needs UAT sign-off first).
- **T11 and T12:** finish the renewal account section and the Register screens (foundations only so far).
- **Go-live runbook:** not written. The REV-1, REV-11 and REV-13 decisions are in the UAT tracker only as notes.
- **Switches:** every new feature stays off until it is tested, then each is turned on in Development with the Guild's agreement.

## 10. Everything in one place

Start here. Every document the team needs is linked below, and all are on `main`.

| For | Document |
|---|---|
| **All** | This handover; [portal-work-breakdown.md](portal-work-breakdown.md) (tasks K1 to K12, T1 to T15c); [uat-tracker.md](uat-tracker.md) |
| **CRM (Meghana)** | [crm-configuration.md](crm-configuration.md) (fields, modules, automations A1 to A11, admin checks) |
| **Creator (Dani, Karthik)** | [creator-renewals-brief.md](creator-renewals-brief.md); the build pack in [creator-pack/](creator-pack/README.md): [00-start-here](creator-pack/00-start-here.md), [01-setup](creator-pack/01-setup.md), [02-patches](creator-pack/02-patches.md), [03-renewals-spec](creator-pack/03-renewals-spec.md), [04-tests](creator-pack/04-tests.md), [05-not-in-this-pack](creator-pack/05-not-in-this-pack.md) and the scripts in [creator-pack/scripts/](creator-pack/scripts/); how Creator works today: [creator-payments-app.md](creator-payments-app.md), [creator-handover-price-list-v2.md](creator-handover-price-list-v2.md) |
| **Portal specifications** | [territory-ipt-vat-spec.md](territory-ipt-vat-spec.md); [dashboard-stages-spec.md](dashboard-stages-spec.md); [professional-register-spec.md](professional-register-spec.md) (includes the WordPress feed, section 10); [auto-renewals-spec.md](auto-renewals-spec.md); [uat-journey-and-documents-spec.md](uat-journey-and-documents-spec.md); [flood-subsidence-rules-spec.md](flood-subsidence-rules-spec.md); [school-profile-and-registration-spec.md](school-profile-and-registration-spec.md) |
| **Staff API (model for the CRM calls)** | [staff-api-handoff.md](staff-api-handoff.md) |
| **Testing (Meghana)** | [round-4-test-cases.csv](uat-templates/round-4-test-cases.csv); [round-4-test-case-template.md](uat-templates/round-4-test-case-template.md); [round-4-internal-summary-template.md](uat-templates/round-4-internal-summary-template.md) |

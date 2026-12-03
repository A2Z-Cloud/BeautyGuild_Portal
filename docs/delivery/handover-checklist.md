# Beauty Guild Portal V2: handover checklist

**Status:** Draft v1.0, 3 December 2026. Development and Stripe test mode only. Docs are in `docs/delivery/`.

**Where we are.** The portal tasks K1 to K12 are merged to `main`, along with T1 to T10, T12a to T12c and T14. T9, T11 and T12 are gated foundations behind switches, not finished features. `npm run check` and the function tests pass on `main`. All new behaviour is off until its switch is turned on.

**Order.** Items 1 to 3 run in parallel with no order between them. Items 4 and 5 follow as each area is ready.

## 1. Karthik and Meghana: field review, CRM against portal

Source: the CRM field build log (3 December) compared with the portal code on `main`.

| Result | Detail | Status |
|---|---|---|
| Checkbox values | `Auto_Renew`, `Flood_Exclusion_Applied` and `Subsidence_Exclusion_Applied` are checkboxes, but the portal wrote Yes or No | Fixed in PR 209 |
| Business listing owner | The CRM field is `Listing_Owner` (`Owner` is a Zoho system field) | Fixed in PR 209 |
| Renewal preference log | The portal writes to `Renewal_Preference_Log` and ignores a failure. The CRM has no such module and no field history | Meghana creates the module (`crm-configuration.md`, section 4.2) |
| Territory field | The CRM field is `Territory_Code`. The portal writes it on the policy when `PORTAL_TERRITORY_FIELD=Territory_Code` is set. Creator writes it on the Deal | Portal change in PR 209, Creator pack updated (PR 208), CRM brief updated (PR 177) |
| Everything else | The renewal, consent, Dashboard, Register and listing fields match the portal's defaults | No action |

**Settings to switch on in Development** once PR 209 is deployed: `SCHOOL_CLASS_SIZE_FIELD=Maximum_Class_Size`, `PORTAL_REGISTER_MODULE=Register_Entries`, `PORTAL_BUSINESS_LISTING_MODULE=Business_Listings`, `PORTAL_TERRITORY_FIELD=Territory_Code`, and `PORTAL_REGISTER_MEMBERSHIP_NUMBER_FIELD` (the Member Profile source field, still to confirm).

**Open on the CRM side:** the 14 Facilities values (Guild), an integration profile so `Registration_Code` and `Staff_Unpublish` can be staff-only, limits on photos, About and Hours, a Country default on Business Listings, the field types left open (Duration, Opens, Closes, Listing Rule, Activated On), whether existing Deals and policies get Auto_Renew ticked and Territory_Code filled in, and the claims design (existing Claim Import Batches and Queue, or the new modules).

## 2. Karthik and Dani: finish Creator

| What | Where |
|---|---|
| What Creator must do (CR1 to CR9, tests, Q1 to Q10) | `creator-renewals-brief.md` |
| Build pack, scripts and tests | `docs/delivery/creator-pack/` (PR 208, start at `00-start-here.md`) |
| Portal side of the interface | PR 196 |

Decisions needed from Dani: Q2 (two Books lines from one Stripe line, and a per-line tax override for the no-VAT territories), Q3 (retries on days 3, 7 and 14, and detecting the final failure) and Q7 (pause keeps invoices as drafts, and how a repriced cycle is applied). The scripts are drafts and have not been run.

## 3. Meghana: finish the CRM automations

Source: `crm-configuration.md` (PR 177, v1.3), section 5, A1 to A11. Order by phase: 1 (A1), 2 (A2, A4), 3 (A3, A5 to A8, A11), 4 (A9, A10).

Admin checks first: Schedules, function time limits, Connections (external calls), subform limits, and the existing `A2Z - INS` workflows. A5 needs a CRM function to call the portal's rating route, which is part of K12 (now merged). A nightly job has no logged-in user, so it needs a system caller. The Staff API (`staff-api-handoff.md`) is the model: a signed call from a Deluge function.

## 4. Karthik and Dani test, Meghana QA, everyone fixes

Tests: `creator-pack/04-tests.md` (10 scenarios on a Stripe test clock), the tests in each spec, `npm run check` in `apps/portal` and `npm test` in the function. The Stripe test-mode checks (T10) still need someone with Dashboard access: retries, pause, repricing, the per-month display setting and month-end.

## 5. Meghana: reissue UAT Round 4 summary and sheet

Round 4 rows are in `uat-tracker.md`: R4-1 to R4-6 and R4-W1 to R4-W12. Each PR updates only its own row.

## Gaps before handover is complete

1. **Register to WordPress (owner: Karthik).** The Register spec (section 10) only says a feed is feasible. Decision D5 says the website reads from the CRM, which conflicts with pushing through the portal. It needs one answer, a design section and a task (proposed T15). Blocked by Q6 (do the WordPress content types accept writes by API?), the missing Directory Specification and the treatment IDs.
2. **T11 and T12** are foundations only: the renewal account section and the Register screens are not finished.
3. **T13** (remove the standalone insurance code) waits for UAT sign-off.
4. **Go-live runbook** is not written. REV-1, REV-11 and REV-13 decisions exist only in chat.
5. **Guild and Hiscox answers** still open: enhanced listing price, whether a lapse unpublishes, tile copy, flood thresholds, notice wording, the Bdx month rule, the grace period and one renewal row, cover type grouping, and the claims match (membership number or Hiscox policy reference).

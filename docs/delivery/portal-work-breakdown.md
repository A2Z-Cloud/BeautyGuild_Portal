# Beauty Guild: portal work breakdown (for the portal developer)

**Status:** Draft v1.0, 3 December 2026, for A2Z Cloud and the portal developer to agree.

## 1. Purpose

This turns the specifications written on 2 December into portal work packages (WPs) that can be started while the CRM work runs in parallel. It is high level. Each WP points to its spec for the detail, says what it needs from the CRM, and says where it can be built ahead of the CRM. Sizes are rough estimates from the code each WP touches, not quotes: **easy** is about half a day to a day and a half, **medium** is about two to five days, **high** is one to three weeks or more.

Specs (in open pull requests until merged): [territory-ipt-vat-spec.md](territory-ipt-vat-spec.md), [dashboard-stages-spec.md](dashboard-stages-spec.md), [professional-register-spec.md](professional-register-spec.md), [auto-renewals-spec.md](auto-renewals-spec.md), [uat-journey-and-documents-spec.md](uat-journey-and-documents-spec.md), [flood-subsidence-rules-spec.md](flood-subsidence-rules-spec.md), [school-profile-and-registration-spec.md](school-profile-and-registration-spec.md). CRM work: [crm-configuration.md](crm-configuration.md).

## 2. How to work

- Work from a clean worktree of `origin/main`, one branch per WP, one small pull request per WP. Never work or deploy from a shared folder.
- Put every new behaviour behind a switch, off by default. Existing pattern: `VITE_PORTAL_*` in the client build and a matching setting in the function. Proposed new switches: `PORTAL_TERRITORIES_ENABLED`, `PORTAL_DASHBOARD_STAGES_ENABLED`, and one per renewals and Register feature.
- Run the checks before opening a PR: `npm run check` in `apps/portal` (format, lint, typecheck, tests, build) and `npm test` in `apps/portal/functions/beauty_guild_api`.
- Add the tests listed in the spec for the WP. Update the matching row in `uat-tracker.md` in the same PR (the tracker's own rule).
- Build the client with the full live build flags, or the Development build falls back to demo mode. Deploy from a clean worktree and check the live commit afterwards.
- Development and Stripe test mode only.

## 3. Work packages

### A. Can start now (no CRM dependency)

| WP | Package | Size | Spec | Notes |
|---|---|---|---|---|
| WP1 | **Small fixes:** drop "Other" and add Isle of Man in the journey country lists (and the lookup and accreditation fallbacks), Employers' Liability tiers (up to 1, 3, 5), My documents wording, Dashboard 30-day wording, date picker styling, step names | Easy | Territory P3, tracker R3-13, R3-15, R3-18 | Merge first: it touches `JourneyConfig.js` and `insuranceInputs.js`, which later WPs also touch |
| WP2 | **Application and account journey:** edit-to-Draft with the payment session cancelled, saved-applications list merged by id, branded sign-up email and redirect back to the application | Medium | Journey and documents, section 3 | The Catalyst email template is configuration, not code. Needs a real sign-up email to test the redirect |
| WP3 | **Map pin on additional venues** | Medium | School profile, section 4 | Reuses the existing map component |
| WP4 | **Premises questions and business address onto Cover options** (replacing the Your premises step) | Medium | Flood, D5 and section 5; Territory section 5 | `insuranceInputs.js` (867 lines), the server's `propertyRequired`, saved drafts |
| WP5 | **Territory lookup and IPT by territory:** one lookup shared by client and server (replacing `UK_GROUP`, with the parity test kept), `iptRate(territory)`, hide the IPT row, "No VAT" note, Territory in Stripe metadata | Medium | Territory, P1 to P9, S2 to S4 | Send Territory in metadata first. Storing it in the CRM waits for CRM Phase 2. `IPT_RATE` is used in five server files |
| WP6 | **Flood and subsidence rules:** a single rules function with thresholds and endorsements 4447 and 4448, the pop-up and tick, renewal re-run | High | Flood spec | Pure logic and its 16 tests can start now. The UI follows WP4. Saving the exclusion flags waits for CRM Phase 2 |
| WP7 | **Dashboard, portal side:** tile matrix as configuration, reading the stage with a fallback to today's three cards, 30-day overrides, switch | Medium | Dashboard, section 5 | Build against a stubbed stage. The real stage waits for CRM Phase 3 |
| WP8 | **Opt-out checkbox, consent and the portal toggle** (UI and API) | Medium | Renewals, D9 and section 10 | Saving the preference waits for CRM Phase 3 fields. Wording needs compliance sign-off |
| WP9 | **One value on monthly plans:** fold the admin fee into the main line, with the split in the plan details | Medium | Renewals, D10 | Needs Creator to agree it can post two Books lines from one line (Q13) |
| WP10 | **Stripe test-mode checks (no code):** the per-month text setting, whether retries can run on days 3, 7 and 14, pausing collection, billing anchor, fixed 12 payments, month-end billing | Easy | Renewals, Q10, Q12 | Answers questions that shape WP11 |

### B. Starts after CRM Phase 1

| WP | Package | Size | Spec | Needs from the CRM |
|---|---|---|---|---|
| WP11 | **School profile:** per-venue public email and mobile, registration code read (Accounts, gated on verification), maximum class size per offering | Easy to medium | School profile | Isle of Man in the list, `Registration_Code` with its generator, `Maximum_Class_Size` |

### C. Starts after later CRM phases or other teams

| WP | Package | Size | Needs |
|---|---|---|---|
| WP12 | **Renewals, portal part:** renewal rating route, the account section (instalments, next payment, balance, history), annual and monthly switch, referral hold hand-off, emails | High | CRM Phase 3 (renewal fields, re-rate and hold automations), Creator (billing date, fixed 12 payments, renewal Bdx row), Stripe checks (WP10), Hiscox answers |
| WP13 | **Professional Register:** activation, My registration, My business, the listing product, the website feed | High | CRM Phase 4 modules, the listing price, the website developer |
| WP14 | **Remove the standalone insurance code**, keeping the redirects | Easy | UAT sign-off |

## 4. Which WPs touch the same files

Territory (WP5), premises (WP4), flood rules (WP6), monthly display (WP9) and opt-out (WP8) all touch `CombinedMembership.jsx` (1,039 lines), `checkout.js` (1,432), `catalogue.js` (1,215) or `insuranceInputs.js`. Build and merge them **one after another**, not in parallel, or they will conflict.

Recommended order: **WP1, then WP5, WP4, WP6, WP9, WP8.** WP2, WP3, WP7 and WP10 touch mostly separate files and can run alongside.

## 5. Suggested sprints

| Sprint | Packages | Why |
|---|---|---|
| 1 (parallel) | WP1, WP2, WP3, WP7 (stubbed), WP10 | No CRM dependency and low conflict. Gets the Guild's visible fixes into UAT |
| 2 | WP5, then WP4 | Territory first, because it changes the quote and checkout the others sit on |
| 3 | WP6, WP9, WP8 | Rules, monthly display, opt-out. Each waits on a CRM phase or Creator for its final step |
| 4 | WP11 (once CRM Phase 1 is done) | Quick once the fields exist |
| Later | WP12, WP13, WP14 | Depend on later CRM phases, Creator, Hiscox and the Guild |

## 6. What each WP needs from the CRM

| WP | CRM item | Phase | Can start before it? |
|---|---|---|---|
| WP1, WP2, WP3, WP4, WP10 | None | | Yes |
| WP5 | `Territory` on Deals and Insurance_Policy | 2 | Yes, send in Stripe metadata first |
| WP6 | `Flood_Exclusion_Applied`, `Subsidence_Exclusion_Applied`, `Exclusion_Acknowledged_On` | 2 | Yes, the rules and UI first |
| WP7 | `Dashboard_Stage`, `Dashboard_Subgroup`, automation A3 | 3 | Yes, with a stub |
| WP8 | `Auto_Renew`, consent and source fields | 3 | UI and API first |
| WP11 | Isle of Man, `Registration_Code` and A1, `Maximum_Class_Size` | 1 | No |
| WP12 | Renewal fields and automations A5 to A8 | 3 | Partly |
| WP13 | Register modules and A9 | 4 | No |

## 7. Questions that affect the portal work

| Question | Affects | Owner |
|---|---|---|
| Can Creator post two Books lines from one combined Stripe line? (renewals Q13) | WP9 | Creator developer |
| Notice wording for the Channel Islands and Isle of Man (flood Q3) | WP4, WP6 | Guild |
| Do the two flood and subsidence thresholds count different covers on purpose? (flood Q1) | WP6 | Guild, Hiscox |
| Wording sign-off for the auto-renewal opt-out | WP8 | Guild compliance |
| Tile copy for each Dashboard stage (Dashboard Q8) | WP7 | Guild |
| Enhanced listing price and renewal | WP13 | Guild |
| What each unlisted country does when the address lookup does not find it, now "Other" is gone | WP1 | A2Z |

## 8. Done means

A WP is done when its switch is off by default, the spec's tests pass, `npm run check` and the function tests pass, the tracker row is updated, and the PR links its spec. Turning a switch on in Development is a separate step agreed with the Guild.

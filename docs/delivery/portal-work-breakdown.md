# Beauty Guild: portal work breakdown and task split

**Status:** v1.2, 3 December 2026. Karthik's chain (K1 to K12) is merged into `main`. Tega's tasks T1 to T12 are merged, switched off; T13 is deferred to UAT sign-off and T14 awaits the Creator developer's review.

## 1. Purpose

This turns the specifications written on 2 December into 26 tasks, split between Karthik and Tega so both can work at once without colliding. Each task is one pull request (T10 and T14 are no-code or document work). Sizes are rough estimates from the code each task touches, not quotes: **Easy** is about half a day to a day and a half, **Medium** is about two to five days, **High** is one to three weeks or more.

**CRM is not a blocker.** Anything that reads or writes a new CRM field is built behind a switch with the field name in a setting, and tested against the fake CRM the function tests already use (`test/helpers/world.js`). The switch stays off until the CRM work lands, and each switch is then turned on in Development with an integration check. CRM work is in [crm-configuration.md](crm-configuration.md).

**Specs:** 168, 169, 170, 171, 174, 175, 176 and 179 are merged into `docs/delivery/`.
[168 territory](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/168), [169 Dashboard](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/169), [170 Register](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/170), [171 renewals](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171), [173 tracker](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/173), [174 journey and documents](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/174), [175 flood rules](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175), [176 school profile](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/176), [179 Creator renewals brief](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/179).

## 2. How to work

- Work from a clean worktree of `origin/main`, one branch per task, one small pull request per task. Never work or deploy from a shared folder.
- New behaviour goes behind a switch, off by default. Existing pattern: `VITE_PORTAL_*` in the client build and a matching setting in the function. Proposed new switches: `PORTAL_TERRITORIES_ENABLED`, `PORTAL_DASHBOARD_STAGES_ENABLED`, and one per renewals and Register feature.
- Run the checks before opening a PR: `npm run check` in `apps/portal` (format, lint, typecheck, tests, build) and `npm test` in `apps/portal/functions/beauty_guild_api`.
- Add the tests listed in the spec for the task. Update only that task's row in `uat-tracker.md`, in the same PR.
- Build the client with the full live build flags, or the Development build falls back to demo mode. Deploy from a clean worktree and check the live commit afterwards.
- Development and Stripe test mode only.

In the tables, **Parallel = Y** means the task can be started now alongside others. **N** means it waits for the PR named, because it builds on that code or shares its files.

## 3. Karthik: the insurance and checkout chain (12 tasks, in this order)

| PR | Workstream | Level | Description | Spec | Parallel | Depends on |
|---|---|---|---|---|---|---|
| K1 | Territory | Easy | Country lists, drop "Other", add Isle of Man, lookup and accreditation fallbacks | [168](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/168) | Y | Nothing. Merge first |
| K2 | Insurance | Easy | Employers' Liability tiers (up to 1, 3, 5) | [173](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/173) row R3-13 | Y | Nothing |
| K3 | Housekeeping | Easy | My documents wording, date picker, step names | [174](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/174) | N | K1 |
| K4 | Territory | Medium | One territory lookup for client and server, journey routing | [168](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/168) | N | K1 |
| K5 | Territory | Medium | IPT by territory, hide the IPT row, "No VAT" note | [168](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/168) | N | K4 |
| K6 | Territory | Medium | Territory in the quote, checkout and Stripe metadata | [168](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/168) | N | K5 |
| K7 | Insurance | Medium | Premises questions and business address onto Cover options | [175](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175) | N | K6 |
| K8 | Flood rules | High | Pop-up and tick, wire the rules into the quote, review page | [175](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175) | N | K7 and T1 |
| K9 | Flood rules | Medium | Save exclusion flags, renewal hook, policy wording | [175](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175) | N | K8 |
| K10 | Payments | Medium | One value on monthly plans (admin fee folded into the main line) | [171](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171) | N | K6, and Creator agreeing (Q13) |
| K11 | Payments | Medium | Opt-out checkbox, consent, preference toggle | [171](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171) | N | K10, and compliance wording |
| K12 | Payments | High | Renewals, checkout side: billing date, fixed 12 payments, rating route, hold hand-off | [171](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171) | N | K10, K11, T14 |

### 3.1 Merged (3 December 2026)

| PR | Merged as |
|---|---|
| K1 | [#180](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/180) |
| K2 | [#206](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/206) |
| K3 | [#205](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/205) |
| K4 | [#181](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/181) |
| K5 | [#182](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/182) |
| K6 | [#183](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/183) |
| K7 | [#184](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/184) |
| K8 | [#189](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/189) |
| K9 | [#194](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/194) |
| K10 | [#195](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/195) |
| K11 | [#199](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/199) |
| K12 | [#204](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/204) |

## 4. Tega: parallel work (14 tasks)

| PR | Workstream | Level | Description | Spec | Parallel | Depends on |
|---|---|---|---|---|---|---|
| T1 | Flood rules | Medium | Rules function and tests, new file, no UI | [175](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175) | Y | Nothing. Merge before K8 |
| T2 | Application | Medium | Saved applications merged by id | [174](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/174) | Y | Nothing |
| T3 | Application | Medium | Branded sign-up email and redirect to the application | [174](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/174) | Y | A real sign-up to test |
| T4 | School | Medium | Map pin on additional venues | [176](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/176) | Y | Nothing |
| T5 | School | Easy | Per-venue public email and mobile, plus the settings | [176](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/176) | Y | Nothing. The fields exist |
| T6 | Application | Medium | Edit-to-Draft after submit, payment session cancelled | [174](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/174) | Y | Merge after K1 |
| T7 | School | Easy | Registration code, shown only once verified | [176](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/176) | Y | Nothing (fake CRM) |
| T8 | School | Easy | Maximum class size on course dates | [176](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/176) | Y | Nothing (fake CRM) |
| T9 | Dashboard | Medium | Tile matrix, stage read with fallback, 30-day overrides, switch | [169](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/169) | N | T2 (both edit `records.js`) |
| T10 | Payments | Easy | Stripe test-mode checks, results added to the renewals spec (no code) | [171](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171) | Y | Stripe Dashboard access |
| T11 | Payments | Medium | Renewals, account section: instalments, next payment, balance, history, annual and monthly switch | [171](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/171) | Y | The API contract agreed with K12 |
| T12 | Register | High | Activation, My registration, My business, listing product | [170](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/170) | Y | The listing price, for the checkout step only |
| T13 | Housekeeping | Easy | Remove the standalone insurance code, keep the redirects | [173](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/173) row REV-11 | Y to prepare | UAT sign-off before merging |
| T14 | Payments | Medium | Creator renewals brief (document) | [179](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/179) | Y | Written. Needs the Creator developer to review. K12 needs it |

## 4a. Karthik: Register to WordPress (3 tasks, added 3 December)

Design in [professional-register-spec.md](professional-register-spec.md), section 10 (decision D12). Build against a fake WordPress first. The live push waits for the website developer (Q6).

| PR | Workstream | Level | Description | Spec | Parallel | Depends on |
|---|---|---|---|---|---|---|
| T15a | Register | Medium | WordPress client and field mapping, with a fake WordPress and tests W1 to W8 and W11 | Register, section 10 | Y | T12 foundations (merged) |
| T15b | Register | Medium | Signed route for CRM A9, and the push when a member saves | Register, section 10 | N | T15a |
| T15c | Register | Medium | Retries, sync state fields, nightly reconcile, staff task on failure | Register, section 10 | N | T15b, and the CRM sync fields |

**Totals:** 29 tasks (26 plus T15a to T15c), 16 can start now (Y) and 13 wait on another PR (N).

## 5. Rules so you don't collide

1. **T1 merges before K8.** Overtaken: K8 merged first, so T1 ships as a separate, dormant module (`floodSubsidenceRenewalRules.js`) and folding it into K8's rules is a follow-up agreed with Karthik. Agree its inputs and outputs from [PR 175](https://github.com/A2Z-Cloud/BeautyGuild_Portal/pull/175) first.
2. **T6 touches `checkout.js`**, which Karthik owns. Overtaken: K5 merged first; Karthik has confirmed T6's `checkout.js` changes do not conflict with the K chain. Merge it after K1 and before K5, and keep the change to the existing session-expiry helper (`expireOtherOpenSessions`).
3. **One owner per file at a time.** Karthik owns `CombinedMembership.jsx`, `checkout.js`, `catalogue.js`, `insurance.js`, `insuranceInputs.js`, `JourneyConfig.js`, `plans.js` and `PricePanel.jsx`. Tega owns the journey, venue, Dashboard and Register files: `accreditationDrafts.js`, `Journey.jsx`, `records.js`, `CatalystAuthViews.jsx`, `VenuesTab.jsx`, `venueInputs.js`, `LocationConfirm.jsx`, `SchoolWorkspace.jsx`, `schoolServices.js`, `Dashboard.jsx`.
4. **Each PR edits only its own tracker row** in `uat-tracker.md`.
5. **The strict chain** is K1, K4, K5, K6, K7, K8, K9, K10, K11, K12. They share the big files, so they are never worked in parallel.

## 6. Questions that affect the tasks

| Question | Affects | Owner |
|---|---|---|
| Can Creator post two Books lines from one combined Stripe line? (renewals Q13) | K10 | Creator developer |
| Notice wording for the Channel Islands and Isle of Man (flood Q3) | K7, K8 | Guild |
| Do the two flood thresholds count different covers on purpose? (flood Q1) | T1, K8 | Guild, Hiscox |
| Wording sign-off for the auto-renewal opt-out | K11 | Guild compliance |
| Who sends the renewal emails? (Creator brief Q1) | K12, T14 | A2Z, Guild |
| Tile copy for each Dashboard stage (Dashboard Q8) | T9 | Guild |
| Enhanced listing price and renewal | T12 | Guild |
| What an address lookup does for a country not in the list, now "Other" is gone | K1 | A2Z |

## 7. Done means

A task is done when its switch is off by default, the spec's tests pass, `npm run check` and the function tests pass, its tracker row is updated, and the PR links its spec. Turning a switch on in Development is a separate step agreed with the Guild.

# Beauty Guild: Round 4 test cases and how to run them

**Status:** v1.0, 3 December 2026, for Meghana (QA) to run, with Karthik and Dani fixing. Development and Stripe test mode only.

## 1. What this is

`round-4-test-cases.csv` is the test sheet. It has 109 cases taken straight from the Round 4 specifications, one row per case, with empty columns for the result. Open it in Google Sheets or Excel. The Creator tests are the same cases as `creator-pack/04-tests.md`, with the steps and the expected result for Creator, the CRM and Books joined into one row. Use that file for the detailed steps.

| Area | ID prefix | Cases | Spec |
|---|---|---|---|
| Territory, IPT and VAT | TER | 14 | `territory-ipt-vat-spec.md` |
| Dashboard stages | DASH | 18 | `dashboard-stages-spec.md` |
| Application, account and documents | JRN | 12 | `uat-journey-and-documents-spec.md` |
| Automatic renewals (CRM and portal) | REN | 13 | `auto-renewals-spec.md` |
| Professional Register | REG | 14 | `professional-register-spec.md` |
| Flood and subsidence | FLD | 16 | `flood-subsidence-rules-spec.md` |
| Register to WordPress | WP | 11 | `professional-register-spec.md`, section 10 |
| Creator renewals (Stripe test clock) | CRE | 11 | `creator-pack/04-tests.md` |

## 2. Columns

| Column | Fill in |
|---|---|
| Test ID, Area, Spec, Scenario, Expected result | Pre-filled. Do not edit. If a case is wrong, raise a defect against the spec |
| Preconditions and test data | The member, policy, switches and Stripe test card used, so someone else can repeat it |
| Environment (build commit) | The live commit from `scripts/verify-function.sh`, or the client build id |
| Tester, Date run | Your name and the date |
| Result | `Pass`, `Fail`, `Blocked` or `Not run`. Use `Blocked` when something outside the test is missing (a CRM field, a switch, an answer from the Guild) and say what in Notes |
| Evidence | A link to a screenshot, the Stripe event or the CRM record |
| Defect ref | The GitHub issue or PR that fixes it |
| Retest result | Result after the fix, with the commit |
| Notes | Anything the next person needs |

## 3. Before you start

1. Confirm the live function commit and that it matches `main` (`scripts/verify-function.sh`).
2. Write down which switches are on. Most Round 4 features are off by default, so a case that needs one is `Blocked` until it is on. The current list is at the foot of `uat-tracker.md`.
3. Use Stripe **test** cards only. Use the Development CRM, never the Guild's real CRM.
4. Run the Creator setup checks (`creator-pack/04-tests.md`, section 1) before any `CRE` case.

## 4. Suggested order

1. `TER` and `FLD`: portal only, can start now.
2. `JRN`: portal and CRM.
3. `DASH` and `REG`: need the CRM stage fields, Register modules and automations A3 and A9.
4. `REN` and `CRE`: need the CRM renewals fields and automations, the Creator pack installed and a Stripe test clock.
5. `WP`: needs the website sync (T15) built. Until then mark `Blocked`.

## 5. When a case fails

1. Set Result to `Fail` and add the evidence.
2. Open a GitHub issue with the Test ID in the title, the steps, expected and actual results, and the evidence link.
3. Put the issue number in Defect ref.
4. After the fix is deployed, rerun the case and fill in Retest result with the commit.

Do not edit the tracker rows for other people's work. Each pull request updates its own row in `uat-tracker.md`.

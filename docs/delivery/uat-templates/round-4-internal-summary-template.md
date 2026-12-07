# Beauty Guild: UAT Round 4 internal summary

**Status:** Template v1.0, 3 December 2026. Copy this file, fill it in after each run and reissue it. Internal only: do not send to the Guild without review. Development and Stripe test mode only.

**Run:** (date range) **Build:** (function commit, client build id) **Tester:** (name) **Version of this summary:** (v1, v2 and so on)

## 1. Headline

Two or three sentences: what was tested, how it went, and the one thing the reader most needs to know.

**Recommendation:** (Ready to share with the Guild / Fix first / Blocked) and why, in one line.

## 2. Results by area

Counts come from `round-4-test-cases.csv` (count the Result column by Area).

| Area | Cases | Pass | Fail | Blocked | Not run | Retest passed |
|---|---|---|---|---|---|---|
| Territory, IPT and VAT (TER) | 14 | | | | | |
| Dashboard stages (DASH) | 18 | | | | | |
| Application, account and documents (JRN) | 12 | | | | | |
| Automatic renewals (REN) | 13 | | | | | |
| Professional Register (REG) | 14 | | | | | |
| Flood and subsidence (FLD) | 16 | | | | | |
| Register to WordPress (WP) | 11 | | | | | |
| Creator renewals (CRE) | 11 | | | | | |
| **Total** | **109** | | | | | |

## 3. Defects found

| Defect | Test ID | Severity (High, Medium, Low) | Owner | Status (Open, Fixed, Retested) | Link |
|---|---|---|---|---|---|
| | | | | | |

Severity: High stops a journey or gets money, tax or cover wrong. Medium is wrong but has a workaround. Low is wording or layout.

## 4. Blocked cases

| Test ID | What is missing | Who unblocks it |
|---|---|---|
| | (a CRM field, a switch, a Creator change, an answer from the Guild or Hiscox) | |

## 5. Switches and environment

| Item | State during this run |
|---|---|
| Live function commit | |
| Switches on in Development | |
| CRM build (modules and automations in place) | |
| Creator pack installed | |
| Stripe test clock used | |

## 6. Waiting on others

Copy the rows of `uat-tracker.md` Round 4 "Waiting on the Guild, Hiscox, finance or others" that still apply, with any change since the last version.

## 7. Changes since the last version

What moved from Fail to Pass, what is newly blocked, and anything added to the sheet.

## 8. Next steps

| Action | Owner | By when |
|---|---|---|
| | | |

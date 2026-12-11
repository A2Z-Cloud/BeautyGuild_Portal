# Hiscox Bdx report: build specification

**Status:** draft v1.0, 9 December 2026, for the Creator developer, the CRM developer and the Analytics developer to review and start.
**Replaces:** the Bdx part of `5017 Beauty Guild Hiscox Bdx and Claims Build Spec` (30 November). The claims import is not in this document.
**Sources:** Hiscox's own template `Bordereau Example.xlsx` (the Bordereau, Data examples and Endorsements tabs, including Hiscox's guidance under each header), the anonymised October 2026 Guild Members sample (38 rows), `crm-configuration.md` section 4.5, `creator-pack/03-renewals-spec.md` (CR7), and a read-only check of the live CRM and Creator payments app on 9 December 2026.

## 1. What this report is

A monthly file the Guild sends to Hiscox, **by the 10th of each month**, listing every insurance premium transaction of the previous reporting month. One row per policy transaction line (decision D1). Layout, header names and order must match Hiscox's template exactly: 80 columns (the template sheet has an 81st, unnamed column that is ignored).

| | |
|---|---|
| Direction | Guild to Hiscox, outbound |
| Built in | Analytics, as a query table over Creator and CRM data |
| Premium rule | Calculated **once**, in Creator, when the transaction is taken. Analytics selects and lays out. It never recalculates pro rata amounts |
| Row types in the sample | 17 Renewal, 7 New Business, 12 Endorsement, 2 Cancellation |

## 2. Where the data lives (and what is missing today)

```
Portal / Staff Workspace  -->  Stripe Checkout  -->  Creator (webhook, invoice, ledger)  -->  Analytics (Bdx query table)  -->  Excel  -->  Hiscox
                                                                      ^                              ^
                                                                      |                              |
                                                       CRM (policy, covers, people, premises, contact)
```

| Data | Home | State on 9 December 2026 |
|---|---|---|
| Money, dates, rates, month, Broker Reference ID for each transaction | Creator form **Transaction Ledger** (28 fields), dated rates in **Bdx Rates** | **Form exists. The report is empty: nothing writes a row yet.** Only a draft renewal writer exists (`scripts/03`, untested). New business, MTA and cancellation write nothing |
| Insured name and addresses | CRM Contact (`First_Name`, `Last_Name`, `Correspondence_*`), `Insured_Premises` address | Exists |
| Cover sections, sums insured, premiums | CRM `Insurance_Extension` (`Cover_Type`, `Cover_Code`, `Cover_Option`, `Sum_Insured`, `Premium_Net`, `IPT_Rate`, `IPT_Amount`, `Gross_Amount`, `Effective_From`, `Effective_To`, `Status`, `Supersedes_Extension`) | Exists. Sub-limit mapping needs a workshop (section 6) |
| Policy facts | CRM `Insurance_Policy` (`Business_Type`, `Policy_Type`, `Policy_Start_Date`, `Policy_End_Date`, `Territory_Code`, `Payment_Frequency`, `Documents_Generated_At`, `Hiscox_Policy_Reference`) | Exists |
| MTA and cancellation facts | CRM `Policy_Revisions` (`Change_Type`, `Requested_Effective_Date`, `Applied_Effective_Date`, `Premium_Delta_Net`, `IPT_Delta`, `MTA_Fee`, `Cancellation_Reason`) | Exists, except the Hiscox cancellation reason list |
| Membership number | CRM Member Profile (module `Membership`): `Guild_Membership_Number` (text) and the `Name` autonumber | Exists. Confirm which one is the number members know (section 6) |

## 3. Rules

### 3.1 Identity

| Column | Rule |
|---|---|
| Primary Membership ID (79) | The membership number. Set once for the life of the member. Source `Membership.Guild_Membership_Number` |
| Broker Reference ID (2) | Hiscox calls it the Secondary Membership ID: Primary Membership ID, a hyphen, then a counter. **First time the member joins: `-0`. Renewals with no gap in cover: the counter stays the same. After a gap in cover and a new policy: the counter goes up by one.** Creator works it out when it writes the ledger row, by comparing this policy's `Policy_Start_Date` with the previous policy's `Policy_End_Date` (a gap is more than one day). The ledger already holds `Previous Policy ID` for this |
| Tertiary Membership ID (80) | Unique for every policy term (Hiscox). Decided 9 Dec 2026: the CRM membership number (D5) |
| Hiscox Policy ID (3) | Blank. Hiscox fills it. (`Hiscox_Policy_Reference` on the policy is for claims matching, not this column) |

This answers the open "meaning of the Broker Reference ID suffix" question from the 30 November spec.

### 3.2 Transaction type

| Our record | Hiscox transaction type |
|---|---|
| `Insurance_Policy.Business_Type` New Business, no revision | New Business |
| `Insurance_Policy.Business_Type` Renewal (the new term starts the day after the old term ends) | Renewal |
| `Policy_Revisions.Change_Type` MTA that adds or changes cover (premium delta above zero) | Endorsement |
| `Policy_Revisions.Change_Type` Cancellation, including a cancellation of one cover | Cancellation |
| Insurance upgrade or downgrade, and an MTA with a negative delta that is not a cancellation | Hiscox to confirm (D3) |

Hiscox's template says "currently" four values and that this may change.

### 3.3 Dates

| Column | Rule |
|---|---|
| Term Start / Term End (17, 18) | Always the start and end of the **main policy**, even for an MTA or cancellation |
| Transaction Effective Start (22) | The date the transaction takes effect: renewal term start, MTA or cancellation effective date |
| Transaction Effective End (23) | Always equal to Term End |
| Transaction Processed Date (21) | The date the payment went through (Stripe payment time), not the effective date |
| Number of Days Covered (19) | Term End minus Effective Start (sample: 364 for a full year, 215 for an endorsement taken 22 Oct 2026 on a term ending 25 May 2027). For an MTA or cancellation it is the adjusted figure. **The sample shows 364 on both cancellations, which does not follow Hiscox's own note, see D6** |
| Date Policy Document Issued (20) | `Insurance_Policy.Documents_Generated_At`. For an MTA, the date the revision documents were issued (field needed, see section 7) |
| Policy Term Start Date (78) | Blank in the sample |
| Which reporting month a transaction falls in | Open, D2. The ledger stores both dates and `Bdx Month` is filled by one function once decided |

### 3.4 Money (all in GBP, all from the ledger)

Checked against the sample (New Business row 211062-1): gross transaction premium 32.50; commission 12.1875 (37.5%); IPT 3.90 (12%); net payable to Hiscox 24.2125; total payable by client 36.40.

| Column | Rule |
|---|---|
| Gross Transaction Premium (26) | The premium for this line, **excluding IPT**, from Creator. For a monthly payer it is the whole-term premium, reported once at the first successful payment (renewals: one row, decision D7 in `auto-renewals-spec.md`) |
| Gross Annual Premium (25) | The policy's gross premium at the reporting date: the sum of its active covers, so it rises line by line as endorsements are added. **A cancellation always shows 0** |
| Commission Percentage (28) and Due (27) | From the dated `Bdx Rates` row for the territory on the processed date: 37.5 now, never hard-coded. Due = transaction premium x rate |
| Tax Amount (30) and Rate (33) | IPT at 12% (0.12) **for the United Kingdom only**. Channel Islands and Isle of Man: rate 0, no tax. From `Bdx Rates`, never hard-coded |
| Tax Country (32) | The member's country (United Kingdom, Channel Islands or Isle of Man only) |
| Total Payable by Client (31) | Gross Transaction Premium + Tax Amount |
| Net Amount Payable to Hiscox (29) | Gross Transaction Premium - Commission Due + Tax Amount |
| Cancellations | Every money column is the negative of the amount being returned. Gross Annual Premium is 0 |
| Fees | The Guild's own fees (MTA fee, cancellation fee, monthly admin fee, joining fee) are **not** insurance premium and are not in the Bdx. Hiscox to confirm (D4) |

Any value that Creator calculates and the Bdx repeats must reconcile to Stripe and Books (section 8, check R2).

### 3.5 Constants and settings (kept in `Bdx Rates`, not in code)

Row Type `P`; Business Description `GBT Member`; Beauty Member `N`; Currency `GBP`; Member Level `Full Member` for a non-salon policy and `Full Member Salon` for a salon policy (from `Insurance_Policy.Policy_Type`); limits of indemnity: Medical Malpractice 6,000,000, Public Liability 6,000,000, Professional Indemnity 0, Employers Liability 10,000,000. Hiscox says all of these must be changeable.

## 4. The 80 columns

Status key: **Ready** (source exists), **Rule** (computed in Creator or a setting), **Build** (a field or mapping must be made), **Open** (needs a decision), **Blank** (always empty).

| # | Header | Source or rule | Status |
|---|---|---|---|
| 1 | Row Type | Constant `P` | Rule |
| 2 | Broker Reference ID | Section 3.1 | Rule |
| 3 | Hiscox Policy ID | Blank, Hiscox fills | Blank |
| 4 | Insureds First Name | Contact `First_Name` | Ready |
| 5 | Insureds Second Name | Contact `Last_Name` | Ready |
| 6 | Client Contact Address Line 1 | Contact `Correspondence_Address_Line_1` | Ready |
| 7 | Client Contact Address Line 2 | Contact `Correspondence_Address_Line_2` | Ready |
| 8 | Client Contact Address City | Contact `Correspondence_Town` | Ready |
| 9 | Client Contact Address Postcode | Contact `Correspondence_Postcode` | Ready |
| 10 | Client Contact Address Country | Contact `Correspondence_Country`. Only United Kingdom, Channel Islands, Isle of Man | Ready |
| 11 | Business Description | Constant `GBT Member` | Rule |
| 12 | Extension | The endorsement name(s) from the Hiscox list (36 values on the Endorsements tab), comma separated. From `Insurance_Extension.Cover_Type`, `Cover_Code`, `Cover_Option` through a mapping table | Build |
| 13 | Member Level | Section 3.5 | Rule |
| 14 | Beauty Member | Constant `N` | Rule |
| 15 | Reason for Cancellation | A Hiscox reason, chosen by the person processing the cancellation. `Cancellation_Reason` holds only Cancelled and Cooling Off Period | Build |
| 16 | Hiscox Transaction Type | Section 3.2 | Rule |
| 17 | Term Start Date | Policy start | Ready |
| 18 | Term End Date | Policy end | Ready |
| 19 | Number of Days Covered | Section 3.3 | Rule |
| 20 | Date Policy Document Issued to Customer | Section 3.3 | Build |
| 21 | Transaction Processed Date | Ledger `Processed Date` | Rule |
| 22 | Transaction Effective Start Date | Ledger `Effective Date` | Rule |
| 23 | Transaction Effective End Date | Equals column 18 | Rule |
| 24 | Currency | Constant `GBP` | Rule |
| 25 | Gross Annual Premium | Section 3.4. **Not on the ledger today** | Build |
| 26 | Gross Transaction Premium | Ledger `Gross Premium` (excluding IPT) | Rule |
| 27 | Commission Due to Intermediary | Ledger `Commission Amount` | Rule |
| 28 | Commission Percentage | Ledger `Commission Rate` | Rule |
| 29 | Net Amount Payable to Hiscox | Ledger `Net Payable To Hiscox` | Rule |
| 30 | Tax Amount | Ledger `IPT Amount` | Rule |
| 31 | Total Payable by Client | Ledger `Total Payable By Client` | Rule |
| 32 | Tax Country | Section 3.4 | Rule |
| 33 | Rate of Tax in Selected Country | Ledger `IPT Rate`, as a decimal (0.12) | Rule |
| 34 to 38 | Risk Address Line 1, Line 2, City, Postcode, Country | `Insured_Premises` (`Address_Line_1`, `Address_Line_2`, `Town`, `Postcode`, `Country`) **whenever the policy has contents cover** (also buildings). Blank otherwise | Ready |
| 39 | Medical Malpractice Limit of Indemnity | Setting, 6,000,000 | Rule |
| 40 | Public Liability Limit of Indemnity | Setting, 6,000,000 | Rule |
| 41 | Professional Indemnity Limit of Indemnity | Setting, 0 | Rule |
| 42 | MM, GL and PI combined Annual Premium | Sum of active covers in the MM/GL/PI section (`MedMal`, `Named Person`, `Treatment`, `Teaching`). Section grouping in 5 | Build |
| 43 | MM, GL and PI combined Transaction Premium | The same covers, this transaction | Build |
| 44 | Employers Liability Limit of Indemnity | Setting, 10,000,000, shown only when the policy has EL | Rule |
| 45 | Employers Liability Annual Premium | `Cover_Type` Employers Liability | Build |
| 46 | Employers Liability Transaction Premium | As above, this transaction | Build |
| 47 | Is EL Cover Being Terminated for this Employer | Yes when a revision removes EL | Build |
| 48 | ERN Details To Follow | Optional. No ERN field was found in the CRM | Open |
| 49 | HMRC Employer Reference Number | Optional. No field in the CRM | Open |
| 50, 51 | ERN Exempt, ERN Exempt Reason | Blank | Blank |
| 52 to 56 | Buildings: Sum Insured, Fixtures And Fittings, Rent Receivable, Annual Premium, Transaction Premium | `Cover_Type` Buildings, `Sum_Insured`, sub-limits from `Cover_Option` or `Cover_Code` (workshop) | Build |
| 57 to 64 | Contents: General, Computers And Ancillary Equipment, Beauty Therapist Styling Equipment, Business Stock, Tenants Improvements, Rent Payable (sums insured), Annual Premium, Transaction Premium | `Cover_Type` Contents and Equipment, same workshop | Build |
| 65 to 68 | Business Interruption: Loss Of Income, Outstanding Debts (sums insured), Annual Premium, Transaction Premium | `Cover_Type` Business Interruption | Build |
| 69 to 71 | Property Away UK: Sum Insured, Annual Premium, Transaction Premium | `Cover_Type` Property Away | Build |
| 72 to 74 | Money Cover: Sum Insured, Annual Premium, Transaction Premium | `Cover_Type` Money | Build |
| 75 | Notes | Blank | Blank |
| 76, 77 | Error Found by Hiscox, Error Details | Blank on the way out. Whether they come back, D8 | Blank |
| 78 | Policy Term Start Date | Blank in the sample | Blank |
| 79 | Primary Membership ID | Section 3.1 | Ready |
| 80 | Tertiary Membership ID | D5 | Rule: the CRM membership number (confirm with Hiscox) |

## 5. Cover sections (for columns 42 to 74)

| Our `Cover_Type` | Hiscox section |
|---|---|
| MedMal, Named Person, Treatment, Teaching | MM, GL and PI combined |
| Employers Liability | Employers Liability |
| Contents, Equipment | Contents |
| Buildings | Buildings |
| Business Interruption | Business Interruption |
| Property Away | Property Away UK |
| Money | Money Cover |
| Ad Hoc Adjustment (REC) | "Insurance Adjustment", section Misc. Hiscox to say which columns it falls in (D9) |

Hiscox's own Endorsements tab files "Employers Liability Five Employees" under Medmal and "Employers Liability One Employee" under Employers Liability. That looks like a typo in their list. Ask Hiscox (D9).

## 6. What has to be built

| # | Work | Where | Notes |
|---|---|---|---|
| BDX-1 | **Write a ledger row for every premium transaction**: new business, renewal, MTA, cancellation. Today nothing writes one | Creator | Triggers: `process_membership_payment` and the insurance payment path (new business), `Creator.write_renewal_ledger_row` (renewal, draft), the `insurance_change` path (MTA), the cancellation path. One row per transaction line, written once, keyed so a replayed webhook cannot duplicate it |
| BDX-2 | Add the missing ledger fields: `Gross Annual Premium`, and the section premiums (annual and transaction) for the sections in 5 | Creator | Preferred: a child form **Ledger Lines**, one row per cover or endorsement, so both layouts in D1 work |
| BDX-3 | Compute the Broker Reference ID counter (gap in cover rule) when writing the row | Creator | Needs the previous policy |
| BDX-4 | Fill `Bdx Month` in one function, once D2 is answered | Creator | |
| BDX-5 | Endorsement mapping table: our covers and options to Hiscox's 36 endorsement names and sections | Creator or CRM | Maintained by the Guild |
| BDX-6 | Cover sub-limit mapping workshop: how `Cover_Option` and `Cover_Code` carry the six contents, three buildings and two business interruption sub-limits | CRM and Creator | The portal's property inputs decide this |
| BDX-7 | `Hiscox_Cancellation_Reason` picklist on `Policy_Revisions`, required before a cancellation can be processed (Hiscox's note asks for exactly this). Do not change `Cancellation_Reason` | CRM | Values from Hiscox |
| BDX-8 | Revision document issue date on `Policy_Revisions` for column 20 | CRM | |
| BDX-9 | Analytics query table `Bdx_Monthly` in Hiscox's exact header names and order, filtered by `Bdx Month`, plus the monthly Excel export | Analytics | Excel sheet named `Bordereau`, header row 1, no guidance row |
| BDX-10 | Scheduled export to Guild staff before the 10th, a checks sheet (section 8) and a recorded sign-off | Analytics | |
| BDX-11 | Complete the invoice record write so the ledger can reconcile to Books: net, VAT, dates and Books number are blank on the MTA and membership change records found in testing (`creator-pack/08-membership-change-findings.md`) | Creator | Reconciliation depends on it |

## 7. Decisions needed (Guild and Hiscox)

| # | Decision | Owner | Default if no answer |
|---|---|---|---|
| D1 | **Layout:** one line per cover or endorsement (current practice, gross annual premium climbs line by line), or one line per member with every section on it (Hiscox says this may change) | Hiscox, Guild | Current practice, built so either works |
| D2 | Which month a transaction sits in: effective date, processed date, or the later of the two. Example: a renewal processed 29 Sep, effective 1 Oct, appears in the October sample | Hiscox | The later of the two |
| D3 | Transaction type for an insurance upgrade, a downgrade, and a negative MTA that is not a cancellation | Hiscox | Endorsement, negative amounts |
| D4 | Fees (MTA, cancellation, admin, joining) are not in the Bdx | Hiscox | Excluded |
| D5 | Source of the Tertiary Membership ID (unique per policy term; the sample holds six digit numbers, for example 423240) | Guild, Hiscox | **Decided 9 Dec 2026:** use the CRM membership number, as we build for ongoing members, not external data. Hiscox to confirm it is acceptable (the sample holds six digit numbers, which matches the new 6 digit series) |
| D6 | Days Covered on a cancellation (the sample says 364, Hiscox's note says adjusted) | Hiscox | Adjusted |
| D7 | Monthly payers: one row for the whole term at the first payment, not one per instalment | Hiscox | One row at first payment |
| D8 | Do the Error Found by Hiscox and Error Details columns come back, and who loads them | Hiscox | Not loaded |
| D9 | Where "Ad Hoc Adjustment" and the Employers Liability endorsement names belong | Hiscox | Misc, as listed |
| D10 | Who checks the Bdx before it goes to Hiscox, and who sends it | Guild | A named finance user |
| D11 | The cancellation reason list | Hiscox, Guild | Hiscox to supply |

## 8. Checks before it is sent

| # | Check | Pass |
|---|---|---|
| R1 | Row count by transaction type for the month matches the ledger | Equal |
| R2 | For each row, Total Payable by Client equals the Stripe amount for the insurance lines of that payment, and the Books invoice net and IPT | Equal to the penny |
| R3 | Net Payable = Gross Transaction Premium - Commission + Tax, and Total = Gross + Tax, on every row | Equal |
| R4 | Tax is 0 on every Channel Islands and Isle of Man row, 12% on every UK row | True |
| R5 | Every Cancellation row has a reason, a negative premium and Gross Annual Premium 0 | True |
| R6 | Every row's Tax Country is one of United Kingdom, Channel Islands, Isle of Man | True |
| R7 | No duplicate (Broker Reference ID, Transaction Type, Effective Start Date, Processed Date) | None |
| R8 | A policy with contents or buildings cover has a Risk Address | True |
| R9 | Column headers and order equal Hiscox's template | Equal |

## 9. Tests

| # | Scenario | Expect |
|---|---|---|
| B1 | Pay a new membership with insurance (annual) | One New Business row, Broker Reference `<number>-0`, amounts as 3.4, ledger row exists |
| B2 | Same on a monthly plan | One New Business row for the whole term, not 12 |
| B3 | Renew with no gap | Renewal row, same counter |
| B4 | Renew after a gap | Counter up by one |
| B5 | Pay an insurance MTA (for example BG000168 REV-5, effective 10 Dec 2026) | An Endorsement row: processed date 9 Dec, effective 10 Dec, days covered to term end, Gross Annual Premium higher than before |
| B6 | Cancel a cover | A Cancellation row, negative amounts, Gross Annual Premium 0, a Hiscox reason |
| B7 | Channel Islands member | Tax 0, tax country Channel Islands |
| B8 | Replay the same webhook | No second ledger row |
| B9 | Change the IPT or commission rate in `Bdx Rates` with a new effective date | New rows use it, old rows keep theirs |
| B10 | Generate the month and open it beside Hiscox's template | Same headers, same order, passes R1 to R9 |

## 10. Order of work

1. Decide D1 and D2 with Hiscox (and confirm D5) (they change structure). In parallel, BDX-7 and BDX-8 in the CRM.
2. BDX-1 to BDX-4 in Creator, starting with new business and MTA (the paths now live and tested), then cancellation.
3. BDX-5 and BDX-6 (mappings) with the Guild.
4. BDX-9 and BDX-10 in Analytics, then B1 to B10 against the October sample.
5. A dry run for one month, with Hiscox, before the first real submission.

Effort is for the pre-sales lead to set, following the A2Z RoM rules.

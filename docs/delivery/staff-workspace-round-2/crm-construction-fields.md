# Beauty Guild: CRM fields for construction types and staff referrals

**Status:** Draft v1.0, 7 December 2026, for Meghana to review. Proposal only: nothing is built in the portal or the widget yet. Development CRM only. Source: Helen's Round 2 comments on the Staff Workspace (10 November) and the Hiscox construction list.

**Rules for everything below.** Create exactly these API names. After creating a field, give the integration profile read and write access. Do not rename existing fields. Names are proposals until the portal team confirms.

## 1. New module: `Construction_Materials` (reference list)

One row per material. Staff can update the list without a code change, in the same way as `Treatments`. The data is in `Beauty-Guild-Construction-Materials.csv` (45 rows: 22 walls and 23 roofs). Import it after creating the fields.

| Label | API name | Type | Values and settings |
|---|---|---|---|
| Material | `Name` | Single line | Primary field. Not unique on its own, because Stramit and Glass appear as both a wall and a roof |
| Applies To | `Applies_To` | Pick list | `Wall`, `Roof` |
| Outcome | `Outcome` | Pick list | `Standard`, `Non standard`, `Refer`, `Decline` |
| Needs Insulation Check | `Needs_Insulation_Check` | Checkbox | Ticked for "Composite panels/linings" (wall and roof) |
| Underwriter Note | `Underwriter_Note` | Multi-line (small) | For example the insulation note, or "due to theft risk" for a lead roof |
| Sort Order | `Sort_Order` | Number | Order in the drop-down |
| Active | `Active` | Checkbox | Ticked by default. Untick to retire a material without deleting it |

Check the count after the import: walls 6 Standard, 10 Non standard, 5 Refer, 1 Decline; roofs 7 Standard, 10 Non standard, 5 Refer, 1 Decline.

## 2. New fields on `Insured_Premises`

`Standard_Construction`, `More_Than_15_Percent_Nonstandard` and the flat roof field already exist. Do not change them.

| Label | API name | Type | Values and settings |
|---|---|---|---|
| Wall Material | `Wall_Material` | Lookup | To `Construction_Materials`. Filter to Applies To = Wall and Active |
| Roof Material | `Roof_Material` | Lookup | To `Construction_Materials`. Filter to Applies To = Roof and Active |
| Wall Insulation Type | `Wall_Insulation_Type` | Pick list | `Rockwool`, `Mineral wool`, `Glass fibre`, `Asbestos`, `PUR`, `PIR`, `EPS`, `Other`, `Not known`. Only asked for composite panels |
| Roof Insulation Type | `Roof_Insulation_Type` | Pick list | Same values |
| Construction Result | `Construction_Result` | Pick list | `Standard`, `Non standard`, `Referred`, `Declined`. Written by the portal, not typed by staff. No default |
| Construction Result Reason | `Construction_Result_Reason` | Single line | For example "Roof: Thatched (Decline)" |
| Premises Role | `Premises_Role` | Pick list | `Main premises`, `Additional salon`, `Equipment location`. Default `Main premises` |

`Premises_Role` serves two of Helen's requests: the second and third salon addresses (salon route), and the extra equipment address ("kept at more than one address"). Both are shown in the policy notes and need to be stored as separate premises rows.

## 3. New fields on `Insurance_Policy` (referral and approvals)

First check the existing `Risk_Status` picklist values and how `Application_Status` `Referred` is used today. Reuse them if they cover this.

| Label | API name | Type | Values and settings |
|---|---|---|---|
| Referral Reason | `Referral_Reason` | Multi-select | `Construction`, `Wage roll over 125,000`, `More than 4 employees or subcontractors`, `Declaration answered No`, `Flood or subsidence`, `Other` |
| Referral Cleared By | `Referral_Cleared_By` | Lookup | To Users |
| Referral Cleared On | `Referral_Cleared_On` | Date/time | |
| Referral Clear Note | `Referral_Clear_Note` | Multi-line (small) | What the underwriter or manager said |
| Extra Staff Approval Confirmed | `Extra_Staff_Approval_Confirmed` | Checkbox | Agent confirms management and Hiscox approved a fifth or later employee or subcontractor |
| Approval Reference | `Approval_Reference` | Single line | The approver's name, email or reference |

A policy with a Referral Reason and no Referral Cleared On must not be payable. The portal function enforces that. The CRM only holds the facts. Restrict `Referral_Cleared_By`, `Referral_Cleared_On` and `Referral_Clear_Note` to a manager profile, because Standard staff should not clear their own referrals.

## 4. Not needed in the CRM

- **Mini tabs:** no CRM fields. The tab list lives in the widget, and application tabs reuse the existing shared drafts route in the portal. If browser storage turns out not to work inside the CRM Web Tab, the list goes in a Catalyst Data Store table, still not in the CRM.
- **Call recording reminders:** widget pop-ups only.
- **Interests (Helen's row 3):** the portal already collects them. Check where they are stored before adding anything.

## 5. Questions for you

1. Do `Risk_Status` and `Application_Status` already give a "referred, not yet cleared" state that fits section 3?
2. Which CRM profile can clear a referral: Administrator only, or a new manager profile?
3. Can `Insured_Premises` hold several rows per policy today (the main premises plus two salons and an equipment address)? The portal reads the first row, so tell Karthik if there is a limit.
4. Does the picklist filter on the two lookups (wall and roof) work in this CRM edition, or should we use two separate modules?

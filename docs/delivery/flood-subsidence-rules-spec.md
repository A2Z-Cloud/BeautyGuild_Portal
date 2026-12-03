# Beauty Guild: flood and subsidence rules specification (contents cover)

**Status:** Draft v1.0, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies how the insurance journey handles flood and subsidence for contents cover: the questions, the thresholds, endorsements 4447 and 4448, referrals, and what happens at renewal. It follows the Guild's final answers of 19 November 2026 (Round 2 questions workbook, question 5) and replaces the premises-question parts of `territory-ipt-vat-spec.md` section 5 where they differ. Decisions below were made by A2Z on 2 December 2026, one at a time. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

**Evidence labels.** Guild: stated in the Guild's 19 November answers. Repo: found on main (commit 8b40fd1). Decided: agreed with A2Z on 2 December. Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | For new business with a flood or subsidence history, the endorsement is saved on the policy as a flag, the Guild's wording is shown in a pop-up, and the customer must tick to confirm they have read it before paying. The wording also goes on the quote and policy documents | Decided |
| D2 | The £50,000 threshold is built as the Guild wrote it: flood counts contents, buildings and business interruption together, and subsidence counts buildings and business interruption only. The difference goes to the Guild and Hiscox as a question (Q1) | Decided |
| D3 | At renewal the check re-runs everything: the history on file, the postcode against the current flood and subsidence lists, and the current sums insured over £50,000. Any referral puts the renewal on hold | Decided |
| D4 | For Channel Islands and Isle of Man premises the history, basement and endorsement rules apply as normal. Only the postcode list checks are skipped, because the lists are UK only, and the page says so (`territory-ipt-vat-spec.md`, D8) | Proposal, from existing decisions |
| D5 | All the premises questions and the business address appear on Cover options once contents cover is selected, in the contents section. The address is collected once and saved to `Insured_Premises` | Guild |
| D6 | Nothing is asked about flood or subsidence when contents cover is not selected. What buildings cover without contents should do is open (Q2) | Guild, to confirm |

## 3. The rules

### 3.1 Questions, when contents cover is selected (D5)

| Question | Notes |
|---|---|
| Has the property previously suffered from flooding? | Always asked |
| Does the property have a basement? | Only as set out in 3.2 |
| Has the property previously suffered from subsidence, landslip, heave, structural movement or ever been subject to structural repair? | Always asked |
| My business premises are occupied solely by me for the purposes of the business or with an element of residential accommodation | Within the contents section |
| My business premises are not left unoccupied for more than 30 consecutive days | Within the contents section |
| My premises are of Standard Construction? | Within the contents section |
| Is your premises constructed with a Flat Roof? | Within the contents section |

### 3.2 Flood

| Situation | New business | Renewal |
|---|---|---|
| Flood history Yes, basement Yes | Refer | Refer |
| Flood history Yes, basement No | Endorsement 4447 applied, wording shown, customer ticks and carries on (D1) | Refer |
| Flood history No, total sums insured over £50,000 | Ask about a basement. Yes: refer. No: check the postcode against the flood list. Listed: refer. Not listed: carry on | Same rules, re-run (D3) |
| Flood history No, total at or under £50,000 | Carry on, no basement question or postcode check | Same |

Endorsement 4447 reads: "Removal of cover: flood. Notwithstanding any other provision in this section, we will not make any payment for damage caused by flood."

The flood total is contents, buildings and business interruption added together (D2).

### 3.3 Subsidence

| Situation | New business | Renewal |
|---|---|---|
| Subsidence history Yes | Endorsement 4448 applied, wording shown, customer ticks and carries on (D1) | Refer |
| Subsidence history No, total over £50,000 | Check the postcode against the subsidence list. Listed: refer. Not listed: carry on | Same rules, re-run (D3) |
| Subsidence history No, total at or under £50,000 | Carry on, no postcode check | Same |

Endorsement 4448 reads: "Removal of cover: subsidence. Notwithstanding any other provision in this section, we will not make any payment for damage caused by subsidence."

The subsidence total is buildings and business interruption only (D2).

### 3.4 Totals

The code already adds up each cover for its limit checks, and the thresholds reuse those figures (Repo, `insurance.js`): contents total, buildings plus fixtures plus rent receivable, and business interruption income plus debts.

## 4. What exists today (Repo)

- Flood and subsidence postcode checks run against two exception lists held in Zoho Creator, and fail closed: if a check cannot run, the result is a referral. They are switched on by `PORTAL_RISK_FLOOD` and `PORTAL_RISK_SUBSIDENCE` (`riskChecks.js`, `config.js`).
- A flood history "yes", a basement "yes" and a subsidence history "yes" each refer on their own, for new business and renewal alike (`insurance.js`, from UAT items AL-INS-053, AL-INS-054, AL-INS-057).
- There is no £50,000 threshold in the code, and endorsements 4447 and 4448 are not in the repo.
- The answers sit on `Insured_Premises` (and partly on `Declarations`), not on `Insurance_Policy`: `Previous_Flooding`, `Previous_Subsidence`, `Basement_or_Semi_Basement`, `Not_Unoccupied_Over_30_Days`, `Standard_Construction`, `Flat_Roof_Present`, `Buildings_Subsidence_Declaration`, plus `More_Than_15_Percent_Nonstandard` and `Sole_Occupation_Confirmed` (CRM checked 2 December). New business versus renewal is `Insurance_Policy.Business_Type`. There is no separate contents address: the premises address is used.

## 5. Changes (proposal)

1. **Rules in one place.** A single function in the insurance rules takes the answers, the totals, the postcode results and whether it is new business or renewal, and returns clear, endorse or refer. The portal and the renewal check both call it.
2. **Flood history Yes.** New business without a basement returns "endorse 4447" and no longer refers. A basement "yes" still refers. Renewal refers.
3. **Subsidence history Yes.** New business returns "endorse 4448". Renewal refers.
4. **Basement question.** Asked only after a flood "yes", or when there is no history and the total is over £50,000.
5. **Postcode checks.** Run only when there is no history and the relevant total is over £50,000. Skipped for Channel Islands and Isle of Man premises, with the notice (D4).
6. **Pop-up and tick.** The wording is shown with a required tick before payment (D1). The review page repeats the endorsement.
7. **Policy flags.** New fields on `Insurance_Policy`: `Flood_Exclusion_Applied`, `Subsidence_Exclusion_Applied` and `Exclusion_Acknowledged_On`. None exist today: the only endorsement fields are for laser and IPL (CRM checked 2 December). The wording is added to the quote and policy documents. Names are proposals.
8. **Renewal.** The pre-renewal eligibility check in `auto-renewals-spec.md` calls the same function. A referral pauses collection (renewals D8).
9. **Cover options.** The premises questions and the business address move into the contents section of Cover options (D5), replacing the separate Your premises step. The address is collected once.
10. **Server.** `propertyRequired` follows the same rule, so required-field checks and the client agree.

## 6. Tests

| # | Case | Expected |
|---|---|---|
| T1 | Contents, no flood or subsidence history, total £40,000 | No further questions, no postcode checks, carry on |
| T2 | Flood Yes, no basement, new business | Pop-up with 4447 wording, tick required, flag saved, carry on |
| T3 | Flood Yes, basement Yes | Refer |
| T4 | Flood Yes, renewal | Refer, collection paused |
| T5 | Subsidence Yes, new business | Pop-up with 4448 wording, tick required, flag saved |
| T6 | Subsidence Yes, renewal | Refer |
| T7 | No history, contents, buildings and BI total £60,000, basement Yes | Refer |
| T8 | No history, total £60,000, no basement, postcode on the flood list | Refer |
| T9 | No history, total £60,000, postcode on neither list | Carry on |
| T10 | Subsidence: contents £60,000 only, buildings and BI nil | No subsidence postcode check (D2) |
| T11 | Subsidence: buildings and BI £60,000, postcode on the subsidence list | Refer |
| T12 | Channel Islands premises, no history, total £60,000 | Postcode checks skipped, notice shown, history rules still apply |
| T13 | Check cannot run (list unavailable) | Refer, not clear |
| T14 | Contents not selected | None of the questions appear |
| T15 | Renewal with a changed postcode or a postcode newly on a list | Refer, collection paused |
| T16 | Customer tries to pay without ticking the endorsement | Not allowed |

## 7. Build order

1. Resolve Q1 to Q3.
2. The single rules function and its tests.
3. Cover options: questions, address, pop-up and tick.
4. Policy fields, documents and the Bdx (Q4).
5. Hook the function into the renewal eligibility check.

Depends on `territory-ipt-vat-spec.md` and `auto-renewals-spec.md`, which are in open pull requests.

## 8. Open questions

| # | Question | Owner | Default |
|---|---|---|---|
| Q1 | Is the flood total (contents, buildings, business interruption) against the subsidence total (buildings and business interruption only) intended? | Guild, Hiscox | Build as written |
| Q2 | Buildings cover without contents: is no subsidence question acceptable, and does the buildings subsidence declaration stay? | Guild, Hiscox | Nothing is asked without contents (D6) |
| Q3 | Wording of the notice for Channel Islands and Isle of Man that the postcode lists cannot be checked | Guild | A2Z drafts it |
| Q4 | Where do endorsements 4447 and 4448 live on the policy in CRM, and does the Hiscox Bdx carry them? | A2Z, Hiscox | Policy flags (section 5), Bdx to confirm |
| Q5 | Who keeps the flood and subsidence postcode lists in Creator current? | Guild, A2Z | Unchanged |
| Q6 | Is a referral at every renewal for endorsed policies acceptable to the Insurance team? | Guild, Hiscox | Yes, follows the Guild's rule |

# Beauty Guild: territory, IPT and VAT specification

**Status:** Draft v1.1, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies how Portal V2 treats members and policies in the Channel Islands, Isle of Man, Gibraltar and International territories, and the premises question rule. It supersedes the earlier working draft of this subject. Decisions below were made by A2Z on 1 and 2 December 2026 using the Guild's replies of 27 and 30 November. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

**Evidence labels.** Guild: stated by the Guild. Decided: agreed with A2Z on 1 December. Repo: found on main (commit 8b40fd1). Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | Channel Islands: no IPT, no VAT | Guild |
| D2 | Isle of Man: no IPT, VAT chargeable as in the UK | Guild |
| D3 | Gibraltar: no VAT, no insurance. Treated as International | Guild, Decided |
| D4 | International: no VAT, no insurance | Guild, Decided |
| D5 | Channel Islands, Gibraltar and International pay the same gross price as the UK for everything (membership £55, joining fee £10, branches, badges, certificates, stickers, admin fee). No VAT is inside those prices | Decided |
| D6 | Stripe catalogue amounts do not change. Territory and VAT treatment travel as metadata and Creator posts to Books accordingly | Decided |
| D7 | Channel Islands and Isle of Man members are offered the full journey and insurance online (Associate, Full Non-Salon, Full Salon), with the same rating and cover limits as the UK | Decided |
| D8 | The flood and subsidence postcode checks are skipped for Channel Islands and Isle of Man premises, and the page says so | Decided |
| D9 | Flood, subsidence, flat roof and the related premises questions show only when contents cover is selected. This includes the buildings subsidence declaration. Buildings cover without contents does not trigger them | Guild, Decided |
| D10 | In Books, lines with no VAT inside are zero rated (not out of scope). Books can set zero rate, to be verified in the Creator build (C4) | Decided, 2 December |
| D11 | Gibraltar, Jersey and Guernsey are already in the CRM country list. Isle of Man is missing from the Contact and venue list and the Guild or an admin adds it. "Other" and "Channel Islands" are not in the list | Decided, CRM checked 2 December |
| D12 | The bordereau Tax Country is the member's actual country (for example Jersey for a Jersey policy), and Hiscox rates the Channel Islands and Isle of Man as the UK | Decided, 2 December (confirmed) |
| D13 | Channel Islands and Isle of Man schools keep the current accreditation treatment. No change to the accreditation journey or fees | Decided, 2 December |
| D14 | The "Other" country option is removed from the country list for new people (Guild, 19 November: "We don't need 'Other'"). Any existing record that says "Other" is treated as International | Guild, Decided, 2 December |

## 3. Territory model

Five territories, derived on the server from the country. The client never supplies the territory as a trusted value.

| Territory | Countries | Journey | Insurance | IPT | VAT |
|---|---|---|---|---|---|
| `uk` | United Kingdom, England, Scotland, Wales, Northern Ireland, Great Britain | Full | Yes | 12% | As today |
| `ci` | Jersey, Guernsey, Channel Islands | Full | Yes | 0 | None inside prices |
| `iom` | Isle of Man | Full | Yes | 0 | As today |
| `gi` | Gibraltar (new in the country lists) | Simple three steps | No | n/a | None inside prices |
| `international` | Every other country, including any existing record that says "Other" | Simple three steps | No | n/a | None inside prices |

**Repo today.** `insurance.js` `territory()` returns `uk`, `ci`, `iom` or `other` (other is refused with `UNSUPPORTED_TERRITORY`). `membershipDecision.js` `UK_GROUP` holds only the four nations plus the UK, so the Channel Islands and Isle of Man become International today (Guild decision of 30 October, now reversed). The client duplicates the set in `membershipPlan.js`. `MEM-INTL-Y` is £55 with the £38 and £14.17 split, so £2.83 VAT is posted today (a defect against D4).

## 4. Portal and function changes

| # | Change | Files (Repo) |
|---|---|---|
| P1 | One shared territory lookup returning `uk`, `ci`, `iom`, `gi` or `international`. Replace `UK_GROUP` and `inUkGroup` with it. Keep the insurance `territory()` result consistent with it | `membershipDecision.js`, `insurance.js`, `membershipPlan.js` (client copy) |
| P2 | Full steps and the insurance question for `uk`, `ci`, `iom`. Simple steps and the no-insurance notice for `gi` and `international` | `membershipDecision.js`, `JourneyConfig.js`, `CombinedMembership.jsx` |
| P3 | Add Isle of Man to the Contact and venue country list (Gibraltar, Jersey and Guernsey are already there) and remove "Other" for new people (D14). Existing records that say "Other" read as `international` | `JourneyConfig.js`, country list source |
| P4 | `IPT_RATE` becomes `iptRate(territory)`: 0.12 for `uk`, 0 for `ci` and `iom`. Every use takes the territory | `insurance.js` (lines around 306, 583, 590), `catalogue.js` (403, 1030), `insuranceChange.js` (332), `insuranceRevisions.js` (171, 180), `cancellations.js` (14) |
| P5 | With IPT 0, send no `INS-IPT` inline line (the code already skips a zero line) and hide the IPT row on the price panel and Review and pay page | `catalogue.js`, price panel components |
| P6 | Territory travels on the quote and checkout, and the quote response returns it so the panel and Stripe agree | `checkout.js`, quote route |
| P7 | The VAT note: show "No VAT" on the price panel for `ci`, `gi`, `international`. No change for `iom` | Price panel |
| P8 | Insurance declarations name the Channel Islands and Isle of Man already (Repo). Re-read them for online use before UAT | `insuranceInputs.js`, `legal.js` |
| P9 | Existing policies, MTA and cancellations use the territory stored on the policy, not the current address | `insuranceChange.js`, `insuranceRevisions.js`, `cancellations.js` |

**Refunds and rounding.** Cancellations and MTAs round refunds down and amounts kept up (D5 in the cancellations spec, Repo). With IPT 0 the IPT part is 0.00 and must not produce a stray penny.

## 5. Premises questions (R3-14, decision D9)

**Superseded in part.** The Guild's final answers of 19 November put the premises questions and the business address on Cover options, in the contents section, and set the detailed flood and subsidence rules (referrals, endorsements 4447 and 4448, the £50,000 thresholds). Those are specified in `flood-subsidence-rules-spec.md`, which takes precedence over the rules below where they differ.

| # | Change |
|---|---|
| Q1 | The "Your premises" step shows only when Contents is selected. Today it shows for any property cover on the salon route (contents, money, buildings, business interruption, property away) |
| Q2 | Flood history, subsidence history, flat roof, basement and the buildings subsidence declaration are asked only under that step |
| Q3 | The flood and subsidence postcode checks run only when contents is selected, and only for `uk`. For `ci` and `iom` the check is skipped and the page says "We cannot check flood or subsidence risk by postcode for this address." (wording to be confirmed) |
| Q4 | `propertyRequired` on the server follows the same rule, so required-field checks and the client agree |
| Q5 | The premises address is collected once as the contents address and saved to `Insured_Premises`. Confirm the live record has the fields needed (tracker R3-14 says a new CRM field may be needed) |
| Q6 | Update `insuranceInputs.test.js` for the new rule |

**Flag for the Guild and Hiscox.** With D9, a salon that selects buildings cover without contents is not asked any subsidence question, although R3-8 treats a "No" to the subsidence question as a stop. Confirm this is acceptable underwriting before build (open question G3).

## 6. Stripe (test mode only)

| # | Change |
|---|---|
| S1 | No new prices and no changes to catalogue amounts (D5, D6) |
| S2 | Add `territory` (`uk`, `ci`, `iom`, `gi`, `international`) and `vat_treatment` (`standard`, `none`) to session, subscription and invoice-line metadata. Update `metadataContract.js`, regenerate `docs/api-contracts/stripe-metadata.md` with `npm run docs:metadata`, and check each purchase type stays under Stripe's 50-key limit |
| S3 | `insurance_ipt_amount` is `0.00` for `ci` and `iom`, and no `INS-IPT` line is sent |
| S4 | Monthly plans keep the same rule (`ceil(yearly in pence / 12)` plus £1.50 admin fee). Renewals repeat territory and treatment from the subscription metadata snapshot |
| S5 | Stripe Tax stays off. Confirm it is off in the test account. Nothing in the repo depends on it |
| S6 | International accreditation (`ACC-INTL`, £350) is already VAT free. No change |

## 7. Creator and Books

| # | Change |
|---|---|
| C1 | Creator reads `vat_treatment`. For `none` it posts each line to a no-VAT Books item and does not apply the £38 zero-rated and remainder standard-rated split |
| C2 | For `iom` and `uk` the standard split stays |
| C3 | No IPT line is posted when `insurance_ipt_amount` is 0.00 |
| C4 | Zero rate in Books (D10). What the repo shows: the Creator item lookup returns `item_id`, `rate`, `tax_id` and `tax_name` from the Books item by SKU (`creator-payments-app.md`), so tax is held on the Books item today. A membership is already two Books items, `MEM-*-Y-ZERO` and `MEM-*-Y-STD`. Zero Rate already exists as a Books tax (International Accreditation uses it, Repo). What could not be checked (2 December): the Creator code that builds the Books invoice lines is not in the repo or in the 30 November closure pack. The repo holds only the item lookup, `Books.get_books_item`, in `creator-payments-app.md`, and the voucher functions in `docs/delivery/vouchers-phase-4/` do not touch tax. The saved code inside Creator is the source of truth, so this has to be read there. Inferred, not verified: the Zoho Books invoice line item accepts its own `tax_id`, so a line can override the item default. Proposal: for a no-VAT territory, post the whole £55 membership to the `-ZERO` item, and for every other SKU (joining fee, branch, badge, certificate, sticker, admin fee, MTA fee) keep the item and set the Zero Rate `tax_id` on the line. No new items, no `-NV` SKUs. Creator looks items up and must never create them. **Check with the Creator developer:** (a) does the invoice line call set `tax_id` per line, (b) the Zero Rate tax id, (c) a test invoice of £55 membership plus £10 joining fee in each no-VAT territory totals £65.00 with no VAT |
| C5 | The Invoice Record stores territory and VAT treatment so VAT and IPT can be reported by territory |
| C6 | Add this to the Creator work list. It is not in the 30 November closure pack, which holds only definite changes |

## 8. CRM

| # | Change (proposal, field names to confirm against the live Beauty Guild CRM, which has not been checked) |
|---|---|
| M1 | Store `Territory_Code` (not `Territory`: Zoho reserves that label) on the membership (Deals) and on `Insurance_Policy` at purchase, so renewals and reports do not recalculate. No Territory field exists today on Contacts, Deals or the policy (CRM checked 2 December), so it is created on Deals and `Insurance_Policy`. `Insured_Premises.Country` already lists Gibraltar, Jersey, Guernsey and Isle of Man |
| M2 | IPT and VAT are held on `Insurance_Extension`, line by line (`IPT_Rate`, `IPT_Amount`, `VAT_Rate`, `VAT_Amount`, `VAT_Classification`), not on `Insurance_Policy`. Write `IPT_Rate` per territory (today fixed at 0.12) and `IPT_Amount` 0.00 where there is none. `VAT_Classification` already has Zero Rate (D10) |
| M3 | The Guild or an admin adds Isle of Man to the Contact and venue country list, and "Other" is dropped for new people (D14). A2Z adds the territory grouping. Existing records are not changed and read as International |
| M4 | Bordereau: the Hiscox bordereau carries Tax Country and Rate of Tax (Guild file). No such fields exist on the policy. Derive the tax country from `Insured_Premises.Country` and the rate from the extension lines, with real values for Channel Islands and Isle of Man (rate 0) rather than defaulting to 12%. No Hiscox policy reference field exists either (closest: `Schedule_Policy_Number`) |

## 9. Rollout

1. A single switch, `PORTAL_TERRITORIES_ENABLED`, off by default, covers the new journey for `ci`, `iom` and `gi`. Until it is on, behaviour is as today. (Proposal.)
2. The International VAT correction is a Creator and Books posting change and does not need the switch.
3. Build in this order: P1 to P3 (territory), P4 to P7 (IPT and display), S2 and metadata, C1 to C5 (Creator and Books), Q1 to Q6 (premises), then tests and UAT.

## 10. Tests and UAT cases

| Case | Expected |
|---|---|
| Channel Islands, Full Salon with contents, annual | Full journey, no IPT line, no VAT in the £55, premises step shown, flood and subsidence checks skipped with the notice, Stripe total equals the quote, Books posts no-VAT items |
| Channel Islands, monthly | Admin fee £1.50, no VAT inside, first payment includes the joining fee, renewals repeat the treatment |
| Isle of Man, Full Non-Salon, annual | No IPT, VAT split as UK |
| Gibraltar, any level | Simple steps, no insurance, £55, no VAT posted |
| Existing "Other" record and International | Simple steps, £55, no VAT posted (corrects the £2.83) |
| UK, contents only | Premises step shown, flood and subsidence asked, checks run |
| UK, buildings only | Premises step hidden, no flood or subsidence question |
| UK, contents plus buildings | Premises step shown once |
| Insurance change (MTA) on a Channel Islands policy | IPT stays 0 |
| Cancellation refund on a Channel Islands policy | No IPT refund, no stray penny |
| Renewal of a Channel Islands policy | Same territory and treatment |
| Accreditation, school in Channel Islands | Unchanged (D13) |
| Stripe invoice against Books invoice | Totals match to the penny for each territory |
| Bordereau row for a Channel Islands policy | Tax Country and Rate of Tax 0 |

## 11. Open questions

| # | Question | Who |
|---|---|---|
| F1 | Answered: zero rated (D10). Remaining: finance to agree the tax-on-the-line approach rather than new items (C4) | Finance |
| G1 | Answered (D12). Optional check that the bordereau accepts the country name in Tax Country | Closed |
| G2 | Answered: yes, schools keep the current accreditation treatment (D13) | Closed |
| G3 | Buildings cover without contents: confirm no subsidence question is acceptable (section 5) | Guild, Hiscox |
| G4 | Wording of the postcode-check notice for the Channel Islands and Isle of Man | Guild |
| A1 | Done 2 December (CRM check): no Territory field on Contacts, Deals or the policy, and Isle of Man is missing from the Contact and venue list. Remaining: confirm the `Insured_Premises` fields in section 5 | A2Z |
| A2 | Existing test invoices for International members were posted with VAT. Decide whether to correct them in Development or ignore them | A2Z |

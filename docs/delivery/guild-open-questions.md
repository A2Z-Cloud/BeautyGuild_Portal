# Open questions for the Guild and Hiscox

10 December 2026. For Mohammad to ask. Each question says what the answer changes and what work depends on it, with the default we build if there is no answer. We do not wait for answers: we build on the default and change it later where we can.

## 1. Guild questions

| # | Question | What it changes | Work that depends on it | Default if no answer |
|---|---|---|---|---|
| G1 | What is the **highest membership number ever issued** in Enki? | The start of the new number series | CRM membership number rule (PR 293). Website register slug. Hiscox "Primary Membership ID" | Rule stays switched off. No numbers assigned |
| G2 | Confirm membership numbers are **6 digits** | The number format and the check in the rule | Same as G1 | 6 digits |
| G3 | Will the Guild **import the legacy numbers** into the existing member profiles, and by when? (143 profiles in Development are blank) | Whether existing members keep their numbers | The rule must not be switched on until this is done, or existing members get new numbers | Rule stays off until imported |
| G4 | Is **Guild of Therapy Lecturers** a register branch on the website? | The branch list on the register | Register branches (PR 293) and the website register page | Not a register branch |
| G5 | When will the **treatment list** be loaded, with the website's term id for each treatment? (CRM Treatments module is empty; the website has 105 terms) | Treatment prices on business listings | Website feed `price_list` (PR 295), My business treatment picker | Listings go to the website without a price list |
| G6 | Who owns the **production WordPress** address, and who creates the application password for the website feed? | Where the feed pushes | Go live of the website feed (PR 295) | Test site only (paula356.sg-host.com) |
| G7 | When a member replaces a photo, should the **old image be deleted** from the website library? | Whether replaced images are removed | Image upload (PR 295) | Delete the old image |
| G8 | Does **every member** get a register entry, or only those with insurance? (The developer's document says every member. Our spec says opt in, with insurance.) | Who is activated on the register and shown on the website | Register activation rules, the register page, the feed | Opt in, with insurance (as the spec) |
| G9 | When a member **lapses**, should the website post be hidden (draft) at once, or stay with a "not current" flag? | What the public sees | Website feed rule for lapsed members | Hidden at once (draft) |
| G10 | Which **links are paid-only**: only TikTok, or also Instagram and Facebook? (The developer's document says all three.) | The paid and free fields on a listing | My business form, the feed | Instagram, Facebook and TikTok paid-only |
| G11 | Should **registration end date** be sent only when a member is no longer current? | What the website shows for end date | Website feed | Only when not current |
| G12 | Sign off the **auto-renewal wording** and the opt-out box on the portal | The text members see | Portal wording, UAT | Current wording |
| G13 | Confirm the **rolling monthly plans**, the joining fee, the **enhanced listing price and term renewal**, and cover during a **referral hold** | Pricing and business rules | Stripe prices before go live, the renewal job | Current build |
| G14 | UAT: who tests for the Guild, and the **sign-off date** | The go live date | Production checks (live Stripe prices, Books, CRM workflows) | None |

## 2. Hiscox questions (the Bdx report)

From `hiscox-bdx-report-spec.md` (PR 284). Nazneen builds on the defaults, so none of these block the build.

| # | Question | Ask | What it changes | Default |
|---|---|---|---|---|
| D1 | One line per cover or endorsement, or one line per member? | Hiscox, Guild | The report layout | Current practice (per cover), built so either works |
| D2 | Which month does a transaction fall in: effective, processed, or the later of the two? | Hiscox | The month a row appears | The later of the two |
| D3 | What type is an insurance upgrade, a downgrade, or a negative MTA that is not a cancellation? | Hiscox | The Transaction Type column | Endorsement, negative amounts |
| D4 | Confirm the Guild's fees (MTA, cancellation, admin, joining) stay out of the Bdx | Hiscox | Premium totals | Excluded |
| D5 | Confirm the **Tertiary Membership ID** can be the CRM membership number | Hiscox | Column 80 | The CRM membership number (decided 9 Dec) |
| D6 | Days Covered on a cancellation: 364 (the sample) or adjusted | Hiscox | The days column | Adjusted |
| D7 | Monthly payers: one row for the whole term at first payment? | Hiscox | Row count for monthly | One row at first payment |
| D8 | Do the "Error Found by Hiscox" columns come back, and who loads them? | Hiscox | Two columns | Not loaded |
| D9 | Where do "Ad Hoc Adjustment" and the Employers Liability endorsements belong? | Hiscox | Section placement | Misc, as listed |
| D10 | Who checks the Bdx before it goes, and who sends it? | Guild | The month-end process | A named finance user |
| D11 | The cancellation reason list | Hiscox, Guild | The Cancellation Reason column | Hiscox to supply |
| D12 | Are the optional ERN and HMRC Employer Reference columns needed? | Hiscox | Two columns | Left blank |

## 3. What each answer unblocks

| If the Guild answers | Then we can |
|---|---|
| G1 to G3 | Switch on the membership number rule, give the register its slug, fill the Hiscox Primary Membership ID |
| G5 | Load the Treatments module and send treatment prices to the website |
| G6 | Run the first push to the real website |
| G8 to G11 | Fix the register and feed rules (small code changes, flagged in `website-sync-portal-spec.md`) |
| G12 to G14 | Finish UAT and plan go live |

## 4. Our own go-live checks (not Guild questions)

- Stripe live keys, prices and items correct; no API keys exposed.
- Every live CRM workflow running; Books invoices running.
- Stripe key moved from a Creator variable to a connection (after UAT).
- WordPress target set, and the regression test run on every page.

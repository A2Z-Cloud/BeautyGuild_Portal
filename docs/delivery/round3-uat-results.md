# Round 3 UAT results and open items

**Date:** 9 December 2026. **Environment:** Catalyst Development, Stripe test mode, the Guild's Development CRM and Creator payments app. Nothing here touches Production.
**Live at the time of writing:** function `5d3b587e`, client bundle `index-glkpYNVD`. Everything merged to `main` is deployed. The Slate staff widget deploys from its own branch (`feature/beauty-guild-staff-workspace-slate`).

## 1. Verdict

Ready for the Guild's own testing in Development. Every customer journey we exercised works. The items still open are owned by other people (Creator, the CRM administrator, the website developer, Hiscox and the Guild) and are listed in section 5. This is **not** a production readiness statement (section 8).

## 2. What was tested

| Area | How | Result |
|---|---|---|
| Annual and monthly membership checkout (including the QA-5 admin fee fold) | Real Stripe Checkout, quotes through the staff API | Works. Monthly: £16.09 first payment, £6.09 after, £1.50 admin fee inside it |
| Monthly insurance checkout, biggest monthly basket | Real Stripe sessions | Works after three fixes (PR 264, 267) |
| Vouchers and waivers | Staff API and the Staff Workspace form | TESTV10 takes £10 off the joining fee. Expired and unknown codes rejected. Waiver works. Needed PR 272 and 275 |
| Auto-renew toggle (customer) | Live portal | Works (PR 262). Stripe is not changed by it until A7 exists (section 5) |
| Edit application | Live portal | Fixed (PR 263) |
| Membership change (add a branch) | Paid £14.96 by Stripe | Works end to end. Two Creator gaps (section 5) |
| Insurance MTA (staff assisted, BG000168 REV-5) | Paid £95.65 by Stripe | Payment, webhook and revision status work. REV-5 is **Scheduled** for 10 Dec. Applying it is unchecked |
| Customer online MTA | Live portal | Not testable with the test customer (monthly payer, office only by design). Needs an annual customer |
| Professional register: activate, publish | Live portal and CRM | Works after PR 280 and 281 |
| Business listing: add and show | Live portal and CRM | Works after PR 282 |
| Staff register actions: read, unpublish, republish, grant Enhanced, retry sync | Signed staff API | All work. Audit notes saved after PR 283 |
| Portal menu | Live portal | My registration and My business added, Help removed (PR 285) |
| All 20 customer pages | Live portal | Load without errors |
| Real-Stripe contract tests | `STRIPE_TEST_KEY=sk_test_... npm run test:stripe` | 4 of 4 pass, including the Associate upgrade (PR 287) |
| Function suite, client suite | `npm test` | 830 and 221 pass, 0 fail |

## 3. Bugs found and fixed

| Finding | Cause | PR |
|---|---|---|
| Monthly insurance checkout returned 502 | Stripe refused `subscription_data[cancel_at]`, then the billing anchor with a one-off line | 264 |
| Biggest monthly basket returned 502 | 51 metadata keys (Stripe allows 50) | 267 |
| Edit application opened blank | The CRM search had not indexed the new record | 263 |
| Voucher quote failed ("Creator records are unavailable") | Lookup fields filtered without `.ID` | 272 |
| Voucher and waiver quote did nothing in the form | The widget never sent `applicationId` | 274, 275 |
| Development outage after a deploy | Website sync switched on with no secret crashed startup | 273, 276 |
| Register activation returned 502 | `Name` is mandatory on `Register_Entries` and was not sent | 280 |
| Register page kept showing Activate after activating | CRM search lag. Also skipped the first website push | 281 |
| New business listing not shown after saving | CRM search lag | 282 |
| Every staff audit note failed silently (`auditNote: false`) | The CRM refuses a Note without `$se_module` (four places) | 283 |
| Real-Stripe contract test failed on the upgrade scenario | Test fixture limit (fake Associate session unreachable with live Stripe) | 287 |
| Settings dropped at deploy, sign-up and menu gaps | Allow-list, hidden menu items, switches off | 261, 278, 285 |

## 4. Switches (Development)

All 15 portal switches are on, plus the monthly admin fee fold, membership changes, class size and sign-up redirect. Website sync is on with its secret set. It now turns itself off, and logs why, if the secret is missing.

## 5. Open items and owners

| Item | Owner | State |
|---|---|---|
| Voucher usage count: bracket the query in `Creator.handle_checkout_expired` stage 4 | Dani | Still unbracketed in the saved code. Patch text is in PR 265 and the one line is in section 6 |
| Creator invoice records for membership and insurance changes miss Books number, net, VAT, dates and URL, and show a stray customer name. The Deal's branch line does not change | Dani | PR 279, open |
| Auto-renew change in the CRM or portal does not reach Stripe | CRM administrator | A7 workflow drafted in PR 277, open, untested |
| Register and listing pushes to WordPress are skipped | Website developer | `PORTAL_WEBSITE_REGISTER_POST_TYPE` and the business listing post type are unset (open Q6) |
| Hiscox Bdx report | Creator, CRM, Analytics, Hiscox, Guild | Spec in PR 284. The Transaction Ledger in Creator is empty: nothing writes a row yet. 11 decisions open |
| Guild questions: auto-renewal wording sign-off, cover during a referral hold, price rise notice, V1 payment methods, email documents, accreditation renewals, register and directory data, Directory Specification, Enhanced listing price, CI and IoM listings, treatment IDs | Guild | Listed in `auto-renewals-spec.md` and `professional-register-spec.md` |
| Future-dated start with a joining fee, and rolling monthly plans | Guild, A2Z | Decisions needed |

## 6. The one-line Creator fix (F2)

In stage 4 of `Creator.handle_checkout_expired`, change

    counting_rows = Voucher_Redemptions[Voucher == voucher_id && Status == "Used" || Status == "Reserved"];

to

    counting_rows = Voucher_Redemptions[Voucher == voucher_id && (Status == "Used" || Status == "Reserved")];

## 7. Not tested

- Whether Creator applies REV-5 on its effective date (10 Dec 2026) and the policy shows the new premium.
- A customer online insurance MTA (needs an annual policy holder).
- A real Associate to Full upgrade in Development. The contract test covers the Stripe side only. Helen UATDelaney (MP-0129, Deal 1011174000006538005) is a paid annual Associate and a good candidate.
- The first save of a new listing and the first activation for a customer with neither (the test customer already has both). The unit tests cover both.
- The sign-up redirect end to end, and the school class size field.
- Website push to WordPress (blocked, section 5), and the A7 workflow.
- The Staff Workspace menu in the CRM.

## 8. Before Production

None of the following is done by this work: the Creator patches applied in the Production app, the live Stripe prices and terms, live secrets kept separate from Development, the live CRM workflows (including A7), the WordPress target, and a regression run on the live build.

## 9. Housekeeping

- Delete the Round 3 test data in the Guild CRM: voucher GR0002, contact "Voucher Test" and its draft, ACC-0208, "Retest Edit Centre", "Smoke Test Venue", the register entry `1011174000006743007`, listing "R3 Test Salon" `1011174000006793001`, the test notes (including "Round 3 audit note test A and B"), orphan "Ready for Payment" policies, and the Tega Test and Dani Test contacts.
- Rotate the Development `WEBSITE_SYNC_SECRET`. It was printed in a working session on 9 December.
- Rotate the WordPress application password. It was removed from the code (PR 268) but is in the git history.
- Confirm who owns the Loqate account (the key works in Development and may be a trial key).
- The `staff-fix-test` branch contains a stray `apps/portal/.catalystrc`. Remove it before that branch is ever merged.
- `apps/portal/package.json` has two `test` keys (existing). Both were updated together.

## 10. Re-running the checks

    cd apps/portal/functions/beauty_guild_api && npm test                       # 830 tests
    cd apps/portal && npm test                                                  # 221 tests
    STRIPE_TEST_KEY=sk_test_... npm run test:stripe                              # real Stripe, test mode, nothing charged
    curl https://beautyguildportal-20117268527.development.catalystserverless.eu/server/beauty_guild_api/health   # live commit

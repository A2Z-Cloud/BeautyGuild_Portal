# Beauty Guild: Staff Workspace round 2 specification

**Status:** Draft v1.0, 7 December 2026, for A2Z Cloud review. A proposal for build, not an approved scope. Development CRM and Stripe test mode only. Nothing is built from this document yet.

## 1. Purpose and sources

This specifies the changes to the Staff Workspace (the CRM widget on Slate) that follow from three sources:

1. **Helen's Round 2 feedback**, 24 rows dated 10 November 2026 (the general feedback sheet).
2. **The Hiscox construction types list** (22 wall and 23 roof materials).
3. **A live review of the workspace on 7 December 2026**, including a full run of the non-salon journey to the payment panel (stopping before any payment link) and a walk through the membership, insurance, accreditation, customer and task pages.

**Evidence labels.** Seen: observed live on 7 December. Code: found on the Slate branch (`feature/beauty-guild-staff-workspace-slate`, last commit 11 November). Guild: stated by Helen. Hiscox: from the Hiscox list. Decided: agreed with A2Z on 7 December. Proposal: our design.

**Not covered by the live run.** The salon route (rows 18 to 24), adding employees, the associate route, the real payment link and where payment returns to, and the MTA and cancellation flows beyond their first screens (both are marked Preview).

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | The workspace opens several records at once as tabs. A tab is any record view (customer, membership, policy, accreditation, school, application), and tabs can belong to different customers | Decided |
| D2 | The cap is 10 open tabs. A warning shows at 8. At 10, opening another asks the agent to close one. Ten is a stretch, so a realistic use is 3 to 6 | Decided |
| D3 | Layout follows option C: the tab strip sits under the page title, tabs share a colour per customer, and one persistent banner names the customer being acted for | Decided |
| D4 | The journey definitions are loaded from one source shared with the portal, not copied. The current copy is a snapshot from late October and is out of date (insurance questions 35 KB against 48 KB in the portal today) | Proposal |
| D5 | A construction result of Refer or Decline lets the quote continue but blocks the payment link until a manager clears it. The worse outcome wins: Decline, then Refer, then Non standard, then Standard | Guild, with Hiscox list |
| D6 | The CRM holds the construction list as a reference module, so Hiscox changes need no code. Fields are in the CRM construction fields note | Proposal |
| D8 | W9 tiers 1 to 3 are all in the first release. The tier number is only the build order, not a cut line | Decided, 7 December |
| D9 | A staff payment link can honour a stored policy whose referral a manager has cleared. **Built as P3b (PR 221, stacked on P3 PR 216):** the link names a `policyId`, the policy must still be Referred with `Referral_Cleared_On` set and a `Quoted_Amount`, only REFER findings pass (never a STOP or a risk check), and the new quote's premium, IPT and fees must equal the recorded `Quoted_Amount` to the penny or it is refused (`REFERRAL_QUOTE_CHANGED`). Open: a stricter answers fingerprint (`Referral_Answers_Hash` on the policy) so different answers at the same price are refused. This is also the base for P5 (waivers on links) | Decided and built, fingerprint to decide |
| D7 | The wall and roof material questions are **staff only**. Customers never see them in the portal and keep today's yes or no questions. The staff and customer paths therefore differ on purpose | Decided, 7 December |

## 3. What exists today (Seen)

- **Shell.** Zoho CRM chrome, then the widget's own sidebar (Overview, Applications, My tasks, Customers, Membership, Insurance, Accreditation, New application). Navigation is one record at a time, with "Previous record or list" and "All ... records" buttons.
- **Customer profile.** Name and chips, three summary cards (Membership, Insurance, Accreditation), the contact block, latest activity and a record navigator. The same customer details and the same actions (Add note, Create task, Generate documents) appear several times on one page.
- **Membership page.** Four status cards, a Membership panel (with "Show 15 earlier") and an Insurance panel side by side, an Extensions panel and a Services panel (Renew, New membership, Cancellation or downgrade quote, Voucher or waiver). Cancellation and MTA open four-step dialogs marked Preview and say nothing is quoted or sent.
- **Record pages.** Latest activity, Populated and All CRM fields, a right-hand navigator with record sections and related lists with counts. The new CRM fields already show (Auto Renew, Flood Exclusion Applied, Subsidence Exclusion Applied, Dashboard Stage and its reason).
- **Journey.** Eight steps for membership with insurance: About you, How you work, Business and treatments, Insurance cover options, Insurance declarations, Membership details, Additional branches and add-ons, Membership declarations, then Review and payment. A price summary panel is always on the right. Save to CRM and Resume draft are on every step.
- **Quote.** "Calculate live quotation" returned a verified quote (£55.00, £10.00, £32.50, £65.00, IPT 12% £11.70, total £174.20).
- **Lists.** Customers, Membership and Insurance lists (100 loaded, "more may exist", Search all CRM). Applications has pills for Membership, Insurance, Accreditation and Customers. My tasks showed 200 open tasks, all overdue.

**Defects and rough edges seen**
1. The review step is a raw list of answers with internal values ("beauty", "insWorkingFromHome", "5000", "agree") inside a scrolling box within the page.
2. Quote lines read "x 1£55.00" with no space.
3. The quote appears twice (price panel and a text block).
4. "Existing membership" repeats at the top of every step and costs about 140 pixels each time.
5. The step strip scrolls sideways and the last steps are cut off.
6. In the record navigator, the highlighted item sometimes does not match the open list (two items highlighted, or the previous item).
7. Several related list tables are cut off sideways and hide the key columns.
8. A membership card reads "Member status: Not recorded" while the membership is Paid and Active.
9. Native dropdowns (country, equipment sum, staff waiver) cannot be driven by keyboard in test.

## 4. Workstreams

### W1. Tab shell (D1 to D3)
- A tab key is the module plus the record id. Opening an open record focuses its tab.
- A tab shows a colour dot (one colour per customer, derived from the contact id), a short label and a close button. Overflow goes into a "+n" menu.
- The tab strip replaces "Previous record or list" and "All ... records". Search and New stay as the first tab and a plus button.
- Only the active tab refreshes. Others refresh when focused if older than 2 minutes, and show a refresh icon when the record changed elsewhere.
- States on a tab: unsaved changes (amber dot), referred and payment blocked (red triangle), changed elsewhere (refresh icon).
- Application tabs save through the shared drafts route so a reload does not lose them. View tabs restore from a stored list.
- **Check before build:** whether browser storage works inside the CRM Web Tab iframe. If not, store the tab list on the server per staff user (not in the CRM).
- Actions that "open CRM" (Send email, More CRM actions, mail merge) still open a browser tab. Mark them with an external-link icon.

### W2. Customer and navigation clean-up
- One persistent banner per customer tab: "Acting for [name]", membership type, email, phone, and the actions (Add note, Create task, Documents, New application). Remove the repeated identity strips and duplicate buttons.
- Put search in the title row and drop the stacked bands above the content.
- Combine Membership and Insurance into one sidebar item ("Memberships") with a type filter. Keep Accreditation separate. Add "New application" to the banner on every customer tab.
- Make the sidebar collapsible (already in the V1.2 brief).
- Fix the navigator highlight, the cut-off related list columns and the status card.

### W3. Journey: shared definitions and step changes (rows 2 to 16)
1. Load the questions, conditions and wording from the portal source (D4). Karthik's work on K1 to K12 comes across for free (territories, premises questions, flood rules, EL tiers).
2. Step 1: add Interests (the Contact field exists), remove Primary branch, add the start date.
3. Application type is set by the route, not chosen. Payment frequency moves to the quote page.
4. Start date: today by default, editable up to 30 days ahead, with the caption "This can only be amended with management approval".
5. Address lookup (reuse the portal's Loqate route). Mobile mandatory with an asterisk. A missing-field message names the field and highlights it.
6. How you work: allow several answers.
7. Business and treatments: the portal's wording and layout, the employees and subcontractors list, the treatment list tick with the script wording, the qualifications and patch testing declarations shown always, advanced treatment extensions with requirements and prices including IPT, teaching cover with prices.
8. Cover options: the portal's wording for business equipment and Employers' Liability.
9. Additional branches and add-ons: the portal page exactly (no bare text boxes).
10. Declarations: the portal's demands and needs statement for the covers chosen, including how many employees EL covers. Membership declarations: one line with three links, worded "Do you agree to our Terms of Business, Privacy Policy and Guild Code of Ethics which can all be found on our website at beautyguild.com?"

### W4. Rules and referrals (rows 11, 12, 17 to 19, 24)
- **Employees and subcontractors:** the portal allows 4. Staff may add up to 10. From the fifth, a pop-up each time says "Please ensure you have had approval from management and Hiscox before adding another employee or subcontractor to this policy". Store the approval confirmation (CRM fields).
- **Construction:** "More than 15% non-standard" opens wall and roof drop-downs from the CRM list. Result by D5. Referred or declined sets the policy referral reason and blocks payment.
- **Equipment at more than one address:** a pop-up takes the extra address and stores it as a premises row with role Equipment location. It also goes in the policy notes.
- **Salon route:** turnover, wage roll over £125,000 and the number of salons. For 2 or 3 salons, address fields appear and are stored as premises rows. A wage roll over £125,000 is accepted but flagged for manager and Hiscox review, not refused.
- **Limits:** stop entry above the cover limits at the point of typing.
- **Declarations answered No:** show them on the review and block payment.
- **Referrals:** a quote may proceed, payment may not, until a manager clears the referral (reason, who, when, note).

### W5. Review, quote and payment page (rows 7, 17, 24)
- The review becomes an editable summary in readable labels, in sections, that lets the agent add, change or remove any item and recalculate. No internal values, no nested scroll.
- Monthly or annual on this page.
- Remove the second confirmation of Code of Ethics and Terms of Business.
- Explain or remove "Validate inputs" (today it only checks the voucher and waiver form).
- A fixed, prominent "Calculate quote" bar that stays on screen as the agent scrolls.
- Show the quote once. Fix the "x 1£55.00" formatting.
- Call recording: when "Create payment link" is pressed, a pop-up "Please remember to turn off the call recording" must be acknowledged before the link is made. When payment is received, a pop-up "Please remember to turn the call recording back on".
- After payment the agent returns to the customer's tab in the workspace, not the member portal. The payment status refreshes automatically.
- The tab shows the customer name on the payment confirmation ("For [name]") before the link is sent.

### W6. Portal changes (Karthik)
The material questions are staff only (D7), so the customer journey does not change for construction. The function behind the staff routes does. What the code does today (Code, `insurance.js` and `checkout.js` on `main`):
- more than 4 named people returns REFER (the code already accepts up to 10);
- a salon wage roll over £125,000 returns STOP ("Please call the office");
- 2 or 3 salons return REFER, more than 3 salons return STOP;
- non-standard construction over 15% returns REFER (equipment is also priced at a non-standard rate);
- equipment kept at more than one address returns REFER;
- the staff payment link calls the same pay function as a customer, so any REFER or STOP means no payment, and a customer success page is the member portal (`/app/#/payment-return`);
- a voucher or waiver cannot be applied to a payment link yet.

| # | Change | Size |
|---|---|---|
| P1 | **Staff quote takes wall and roof materials.** Resolve them server-side against the CRM reference list (never trust the id from the browser), work out the result (D5), price Non standard at the non-standard rate and carry on, and mark Refer or Decline as a referral that blocks payment but still returns the quote. Today non-standard is a flat REFER | Medium |
| P2 | **Staff-mode rules.** On the staff routes only: wage roll over £125,000 is flagged for review, not a STOP. People 5 to 10 are accepted with a recorded approval confirmation. Two or three salons and a second equipment address are stored as extra premises rows with a role, and flagged. Customers keep today's rules | Medium |
| P3 | **Referral blocks the payment link.** The staff payment link refuses while the policy has an uncleared referral reason, with a code and the reason. A manager clears the referral in the CRM (profile-restricted fields), so no new route is needed unless you want one. I did not find a path in the code that takes a cleared referral on to payment, so confirm this with Karthik first | Easy to medium |
| P4 | **Payment return.** A real customer pays on their own device, so redirecting to the workspace cannot work. Instead the staff link gets a neutral "Payment received" page for the customer (no sign-in), and the widget watches the CRM payment status, then shows the call recording pop-up and refreshes the tab | Easy to medium |
| P5 | **Discounts on links.** A voucher or waiver cannot go on a payment link today (`DISCOUNTS_NOT_ON_LINKS`), because the waiver log and voucher reservation are not built (`vouchers-staff-route-spec.md`). Row 7 assumes they can. Build those first, or tell the agents the quote can show a waiver but the link cannot carry it | Medium to high |
| P6 | **Customer wording (the only customer-visible change).** Add the number of employees covered to the EL line of the demands and needs statement, and say "Business Equipment" instead of "Contents" for non-salon (Helen row 13) | Easy |
| P7 | **Shared definitions.** Keep `insuranceInputs.js`, `accreditationInputs.js`, `logic.js`, `phones.js`, `startDate.js` and `legal.js` free of browser and React imports. Replace the copied snapshot in the widget with a sync script and add a check that fails when the snapshot differs from `main` (`PORTAL-DEFS-SYNC.md` in PR 92 already describes the idea) | Easy |

### W7. CRM (Meghana)
See [crm-construction-fields.md](crm-construction-fields.md): the `Construction_Materials` module, premises and policy fields for construction, premises role, referral reason and clearing, and extra staff approval.

### W8. UI improvements
The tab shell (W1), the customer banner (W2) and the review page (W5) are part of this. This section lists the rest, from the 7 December review. Each item is a proposal, in priority order.

**A. Layout and density (highest value for agents on a call)**
1. **Cut the stacked bands.** Today a customer page has the Zoho header, the page title, a search bar, the back buttons, a "current customer" strip and the profile header before any data. Merge to: title row with search, tab strip, one customer banner. Target: the first useful field is visible without scrolling on a 1080-pixel-high laptop.
2. **Collapsible sidebar.** Collapses to icons, remembers the choice, and frees about 170 pixels at the width the CRM Web Tab gives us.
3. **Journey step strip.** Wrap or compress it so all eight steps are visible, show done, current and to-do states, and let the agent jump back to a completed step. Today the strip scrolls sideways and hides the last steps.
4. **Show "Existing membership" only when the customer has one.** It is a 140-pixel box repeated on every step for a new customer.
5. **Sticky actions.** A bottom bar with Back, Continue, Save to CRM and the price summary total that stays on screen, so the agent never scrolls to find Continue.
6. **Price summary.** Keep it (it works well), make it sticky beside the form, and show the running total once a quote exists.

**B. Review and quote**
7. Readable labels and section headings instead of internal values; no scroll box inside the page.
8. One quote, shown once. Fix "x 1£55.00" to "1 x £55.00".
9. A clear state line: Not quoted, Quote out of date (an answer changed), Verified quote, Referred, Payment link sent, Paid.

**C. Lists and tables**
10. Choose the columns for each related list (the key fields for Insurance Extensions are hidden behind sideways scrolling), and keep the Name and Action columns visible when scrolling.
11. Show the total count and "more may exist" clearly, with sorting and a saved filter. Make "Requires attention" the first view for staff queues.
12. A friendly empty state ("No premises on this policy") instead of "No linked records were returned".
13. My tasks: group by overdue, due today and later, show 200 as "200 or more", and open the related record in a tab.

**D. Record pages**
14. Fix the navigator highlight so only the open section is selected, and keep it in view while scrolling.
15. A status card should say what is wrong, not "Not recorded" (for example "Member status missing on the Member Profile").
16. Replace repeated "Open in CRM" style buttons with one actions menu; keep Add note and Create task as visible buttons.
17. Collapse empty field groups in "All CRM fields" and keep "Populated fields" as the default.

**E. Feedback and states**
18. A visible save state on every journey step (Saved at 14:02, Unsaved changes, Saving failed) so Save to CRM is not guesswork.
19. Loading skeletons instead of blank panels, a named error with a Retry that says what failed, and a "Connected as [user]" indicator that turns amber when the CRM connection drops.
20. Confirm destructive or sending actions with the customer's name (payment link, cancellation confirm).

**F. Accessibility and input**
21. Every control reachable by keyboard, a visible focus ring, and tab order that follows the page.
22. Dropdowns (country, equipment sum, waiver reason) work with the keyboard and type-ahead. Prefer a short radio list when there are five options or fewer.
23. Date fields default sensibly (today) and accept typing.
24. Minimum text size 12 pixels, and contrast checked on the pink and lilac panels.

**G. Visual consistency**
25. Keep the Beauty Guild look (pink, lilac, rounded tiles). Use one primary button per view, secondary for the rest.
26. Sentence case and plain wording everywhere, and no internal field names on screen.
27. One date format (7 Dec 2026) throughout.

**Acceptance.** An agent can open three customers in tabs, complete a non-salon quote and reach the payment panel using only visible controls, without sideways scrolling, without a scroll box inside the page, and with the customer's name visible at every step. Check at 1280 and 1440 pixels wide.

### W9. Portal parity: what customers can do that staff may need to do for them
**Scope.** Tiers 1 to 3 are all in the first release (D8). The tier is the order of build.

**Principle.** Anything a customer can do in the portal, staff can do on their behalf through a staff version of the same server route, so the rules stay identical. Staff get extra override flags with an audit note, never a separate rulebook (this is how the staff quote and payment link already work). The widget stays thin.

The customer screens are in `apps/portal/src` (Dashboard, Account, Buy and Combined journeys, Accreditation, Membership cover, Insurance change, Renewal account, Documents, Vouchers, My registration, My business, School workspace, Venues, Saved drafts). Compared with what the workspace has today:

| Customer can do in the portal | Workspace today | Staff need it? | Proposal | Tier |
|---|---|---|---|---|
| Start a membership and insurance application | Built (journey) | Yes | Round 2 changes above | 1 |
| Resume a saved draft | Built ("Find saved drafts") | Yes | Keep. Show the draft's step and age in the tab | 1 |
| Change an insurance policy (MTA) | Preview only | Yes, daily | Staff insurance-change routes already exist. Build the four steps | 1 |
| See renewals: instalments, next payment, balance, history | Not shown | Yes, for payment calls | Customer tab section: next payment, instalments left, retry status, history, from the renewal account route | 1 |
| Switch auto-renew on or off, see why a renewal is held | CRM field only | Yes | Toggle with a reason, shows the hold reason and who set it (the CRM and Creator already take the change) | 1 |
| Edit contact details and preferences | "Edit in CRM" opens a new browser tab | Yes | Inline edit for name, email, mobile, address (with lookup) and preferences, with consent logged | 1 |
| See and download My documents | "Generate documents" uses CRM mail merge | Yes | A Documents section (the same list and folders the customer sees), plus Generate. Upload on behalf | 1 |
| Sign in and password help | Nothing | Yes | Resend the sign-up email, send a password reset, show whether the customer has a portal account | 1 |
| Register: activate, My registration, My business (listing, treatments, hours, photos, team) | Not shown (CRM modules only) | Yes | A Register section on the customer tab: entry status, published or not, listing level, website sync state. Staff can edit on the member's behalf (saved as edited by Staff), unpublish with a reason, grant an Enhanced listing without payment, and retry the website sync | 2 |
| Accreditation status and application | Journey built, record page seen | Yes | Review as part of the second pass | 2 |
| Pay for something (membership, insurance, extras, venue) | Payment link for membership and insurance | Yes | Extend the payment link to extras and venues once the customer routes support staff mode | 2 |
| Discounts and vouchers (view own, redeem) | Voucher or waiver preview | Yes | Depends on P5 (discounts on payment links) | 2 |
| School profile, venues, map pin, public contact, class size, courses | Not in the workspace | Sometimes | School tab: view and verify, edit venue contact and map pin. Course dates stay in the CRM | 3 |
| Public school verification and registration code | CRM process | Yes (verification team) | A "Pending verification" queue with the verify action and the generated code | 3 |
| See their Dashboard stage and tiles | Stage fields visible in All CRM fields | Helpful | Show the stage and reason in the banner ("Stage 2: current membership") so agents know what the customer sees | 1 |

**Dependencies.** The renewal account section (T11) and the Register screens (T12) are foundations only on `main`, so those staff sections wait for them. The staff versions of the customer routes are portal work (a W6 follow-on): a `staff` variant of `/portal/renewal-account`, `/portal/register`, `/portal/business`, `/portal/documents`, `/portal/profile` that takes a contact id and the staff identity and writes `Last_Edited_By` as Staff.

**Not for the workspace.** Sign-up itself, accepting terms as the customer, entering card details, and answering the customer's own declarations. Staff can send a link or record what the customer said on a call, but a declaration answered by staff is shown as "entered by staff", not as the customer's own.

## 5. Helen's rows

| Row | Item | State on 7 December | Workstream |
|---|---|---|---|
| 1 | Combine Membership and Insurance, new application button | Partly | W2 |
| 2, 8 | Follow the portal journey exactly | Partly (stale copy) | W3 |
| 3, 9 | Interests, drop primary branch, start date on step 1 | Open | W3 |
| 4, 14, 21 | Membership details changes | Open | W3 |
| 5, 15, 22 | Branches and add-ons as the portal | Open | W3 |
| 6, 16, 23 | Declarations wording and links | Open | W3 |
| 7, 17, 24 | Editable review, quote and payment | Open | W5 |
| 10 | Several ways of working | Open | W3 |
| 11 | Treatments, employees, declarations | Open | W3, W4 |
| 12 | Wording, construction materials, extra address | Open | W3, W4 |
| 13 | Demands and needs statement | Open | W3, W6 |
| 18 | Salon questions and addresses | Not checked | W4 |
| 19 | Salon wording, wage roll flag, limits, subsidence and business interruption wording | Not checked | W3, W4 |
| 20 | Salon demands and needs | Not checked | W3 |
| Extra | Mini tabs | Open | W1 |
| Extra | UI improvements | Open | W2, W5, W8 |
| Extra | Portal parity (register, renewals, documents and more) | Open | W9 |

## 6. Order of work

1. W3 step 1 and W3 item 1 first: shared definitions, so every later step is built on current questions.
2. W1 and W2 in parallel with W3. The tab shell does not depend on the journey.
3. W4 after the CRM fields exist (W7) and the construction answers from Hiscox.
4. W8 UI items 1 to 6 alongside W1 and W2, because they change the same layout. The rest follow.
5. W9 tier 1 after W1 to W3, because it adds sections to the customer tab. Tier 2 and 3 follow T11 and T12.
6. W5 after W3, with the call recording and return-to-workspace behaviour tested end to end in test mode.

## 7. Tests

| # | Case | Expected |
|---|---|---|
| T1 | Open the same record twice | One tab, focused |
| T2 | Open 8 records | Warning at 8 |
| T3 | Open an 11th | Asked to close one |
| T4 | Two customers open, send a payment link on the second | Confirmation names the second customer |
| T5 | Edit a draft, switch tab, switch back | The edit is still there, with an unsaved dot until saved |
| T6 | Record changed in the CRM while on another tab | Refresh icon, refreshed on focus |
| T7 | Open the journey twice for different customers | Two separate application tabs |
| T8 | Step 1 | No primary branch. Interests present. Start date is today |
| T9 | Start date more than 30 days ahead | Not accepted |
| T10 | Mobile left empty | Named and highlighted |
| T11 | Address lookup | Fills the address fields |
| T12 | Choose two ways of working | Accepted |
| T13 | Add a fifth employee | Pop-up each time |
| T14 | More than 10 employees | Not allowed |
| T15 | Walls Straw bale, roof Slate | Declined. Quote shown, payment blocked |
| T16 | Walls Brick and block, roof Tile | Standard rates |
| T17 | Walls Cob, roof Slate | Non-standard rates |
| T18 | Composite panels with rockwool | Treated as standard once the insulation is chosen |
| T19 | Wage roll above £125,000 | Accepted, flagged for review |
| T20 | A declaration answered No | Shown on the review, payment blocked |
| T21 | Create a payment link | Call recording pop-up first |
| T22 | Payment received | Second pop-up, and the agent returns to the customer's tab |
| T23 | Manager clears a referral | Payment link allowed, with who and when stored |
| T24 | Standard staff try to clear a referral | Not allowed |
| T25 | Review page | No internal values, no nested scroll, one quote |

## 8. Open questions

| # | Question | Owner |
|---|---|---|
| Q1 | Composite panels, asbestos roof, glass, Decline versus Refer, and Other: confirm the Hiscox list (the CRM construction fields note has the five points) | Hiscox |
| Q2 | Answered 7 December: staff only (D7) | Tega |
| Q3 | Who clears a referral: Administrator only, or a new manager profile? | Tega, Guild |
| Q4 | Is a per-customer colour enough, or should application tabs look different from record tabs? | Tega |
| Q5 | Does browser storage work in the CRM Web Tab iframe? If not, the tab list is stored on the server | Karthik |
| Q6 | The salon route, the associate route and real payment return need a second review pass | A2Z |
| Q7 | Should existing members' first Associate journey also lose the pay frequency from step 2? (Helen row 4 refers to the associate route, not the non-salon one tested) | Guild |
| Q8 | Answered 8 December: it lives here, in `docs/delivery/staff-workspace-round-2/` on `main` | Tega |

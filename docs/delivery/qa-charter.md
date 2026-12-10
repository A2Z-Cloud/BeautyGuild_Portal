# Break-it QA charter (Portal V2, Round 3)

10 December 2026. For Mohammad to turn into test cases and hand out. QA tester: Hydin. Staff workspace (CRM widget): a second tester, to be named.

## 1. How this differs from UAT

UAT asks "does the journey work for a member". QA asks "what happens when someone does the wrong thing, twice, or in the wrong order". The process is the same:

- **Same sheet and columns as UAT:** ID, stream, steps, expected, actual, evidence, severity, status. QA cases use the prefix `QA-` (for example `QA-PAY-04`) so they never mix with the Guild's UAT results.
- **The safe outcome is written before testing.** Each case states what must happen (for example "one charge, one membership") so a pass is clear.
- **Evidence:** a screenshot, plus the system that proves it (Stripe test dashboard, CRM record, Creator record, Catalyst log line).
- **Faults go to Tega or Dani** with the case ID. The tester does not fix anything.
- **Sessions:** 60 to 90 minutes on one stream, then a short summary (cases run, passed, failed, new risks).

## 2. Rules for the tester

- **Development and Stripe test mode only.** Never the live portal or a live card. Test cards: `4242 4242 4242 4242` (pays), `4000 0000 0000 0002` (declined), `4000 0025 0000 3155` (3D Secure).
- **Use your own test accounts, named `QA ...`,** so they can be found and deleted. Do not edit the Guild's UAT records.
- **Do not share or paste secrets** (keys, passwords, signed links) into the sheet or chat.
- **Stop and tell Tega** if a real person's data appears, or if anything touches a live system.

## 3. Severity

| Level | Meaning | Examples |
|---|---|---|
| S1 | Money, data or access is wrong | Charged twice, a member sees another member's data, a paid membership not created |
| S2 | A journey is blocked or gives the wrong result | Voucher accepted twice, a page loops, a record not saved |
| S3 | Confusing but safe | Unclear message, layout broken on a phone |
| S4 | Cosmetic | Spacing, wording |

## 4. Priority order

1. Streams A, B, C (money).
2. Stream F (access, data exposure) and stream G (the website feed, once WordPress is connected).
3. The rest.

## 5. The streams

Mohammad generates cases per stream from the break-it ideas below. Each stream lists what to prove and where to look.

### A. Sign up, account and sign in
- **What it does:** create an account, sign in, session, reset password, the account details held on the CRM contact.
- **Break it:** duplicate email, email with capitals or spaces, weak or very long password, sign in from two browsers, session left idle then submit, the back button after sign out, open a signed-in page signed out.
- **Safe outcome:** one contact per person, no page open when signed out, a clear message for every refusal.
- **Check in:** CRM Contacts (no duplicates).

### B. Checkout and payments
- **What it does:** annual and monthly membership on Stripe, the 1.50 admin fee, renewals, auto-renew.
- **Break it:** declined card, 3D Secure failed or abandoned, close the Stripe tab then return, pay twice (two tabs, double click), back button after paying, refresh on the thank you page, a monthly plan then turn auto-renew off.
- **Safe outcome:** no membership without a payment, never two memberships or two charges for one purchase.
- **Check in:** Stripe test dashboard, Creator (payment log), Zoho Books invoice, CRM membership.

### C. Vouchers and waivers
- **What it does:** voucher codes (such as 10 pounds off), waivers, the quote.
- **Break it:** used code, expired code, wrong plan, wrong case (`abc` and `ABC`), the same code in two tabs at once, code then change plan, code with spaces, blank code, very long code, calculate the quote repeatedly.
- **Safe outcome:** a code can be used only as allowed, the quote matches the amount Stripe charges.
- **Check in:** quote against the Stripe amount, Creator voucher count.

### D. Insurance and mid-term changes
- **What it does:** add insurance, change cover mid-term (MTA), cancel a cover, and the documents.
- **Break it:** change effective on today and a past date, two changes in a row, a change while a payment is pending, cancel then change, a change on a monthly plan, a negative amount (downgrade).
- **Safe outcome:** the premium, the effective date and the invoice agree. A scheduled change happens on its date.
- **Check in:** CRM revision record, Creator ledger row, Books invoice, Stripe.

### E. Membership changes
- **What it does:** add a branch, change plan, cancel, pause.
- **Break it:** add a branch twice, cancel then add, change plan during a referral hold, a lapsed member trying to change.
- **Safe outcome:** the CRM membership and extras match what was paid.
- **Check in:** CRM membership and membership extension records.

### F. Access and data exposure
- **What it does:** each member sees only their own data.
- **Break it:** change the id in an address to open someone else's listing, entry or document; open a staff route as a member; send a request with another member's id; open a link from a signed-out browser.
- **Safe outcome:** refused (not found or forbidden), nothing from another member shown.
- **Check in:** the response, and the Catalyst log.

### G. Professional register and My business (and the website feed)
- **What it does:** activate a register entry, save a business listing, uploads, the feed to WordPress.
- **Break it:** About over 5,000 characters, HTML, emoji and quotes in names, an opening hours row with closes before opens, an image that is a PDF, a renamed file, over 8MB, upload then close the tab, a simple listing trying paid fields, a lapsed member's listing, staff unpublish then member saves.
- **Safe outcome:** invalid input refused with a clear message and nothing saved; a lapsed or unpublished record is not shown on the website.
- **Check in:** CRM record, then the website post (once connected, see PR 295).

### H. Documents
- **What it does:** My Documents and the insurance folders, downloads, generated documents.
- **Break it:** open a document just after payment (before it exists), download twice, a folder that is empty, a very slow connection.
- **Safe outcome:** a clear "not ready yet", never a broken page.
- **Check in:** WorkDrive.

### I. Training centre and school workspace
- **What it does:** courses, venues, course dates, school images.
- **Break it:** a course with no date, a past date, a duplicate venue, an image upload that is too big.
- **Check in:** the website post for the course or venue.

### J. Whole portal
- **Refresh and repeat:** refresh every page 10 times, double-click every button. Expect one API call and one result, not ten. Tega raised this: ask Dev (Karthik) to count calls in the Catalyst log during the test.
- **Mobile and narrow screens:** checkout, My business, Documents, the menu.
- **Slow and offline:** a throttled connection, going offline mid-save.
- **CRM lag:** save then read straight away (the "page did not update" issue).

### K. Staff workspace (CRM widget), second tester
- **What it does:** staff search a member, see their register entry and listing, unpublish and retry the website push, add notes, quotes, vouchers and insurance changes.
- **Break it:** each action with the wrong role, a retry clicked twice, a note with odd characters, unpublish then republish, a record with a missing field, a search with no match, a very long list (scrolling), an action while the member is also saving in the portal.
- **Safe outcome:** staff actions are audited (a note on the record), every action is allowed only for the right role, and a double click does not repeat the action.
- **Check in:** the CRM record and its notes.

## 6. Case template (for the generated cases)

| Field | Example |
|---|---|
| ID | `QA-PAY-04` |
| Stream | B, Checkout and payments |
| Setup | A QA account with no membership |
| Steps | 1. Choose annual. 2. Pay with the 3D Secure card and fail the check. 3. Press back. |
| Safe outcome | No membership. The member can try again. No charge. |
| Where to look | Stripe, CRM membership |
| Result | Pass or fail, severity if failed |

## 7. Exit

QA is done when every stream has been run at least once, all S1 and S2 faults are fixed and re-tested, and the S3 and S4 faults are listed for the Guild.

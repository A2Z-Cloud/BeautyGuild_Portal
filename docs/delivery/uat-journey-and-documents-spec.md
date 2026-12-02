# Beauty Guild: application, account and documents specification (open UAT items)

**Status:** Draft v1.0, 2 December 2026, for A2Z Cloud review.

## 1. Purpose and status

This specifies how seven open items from `uat-tracker.md` are handled: REV-2, REV-3, REV-4 and REV-6 (the application and account journey), and REV-9, QA-12 and R3-16 (documents and invoices). Decisions were made by A2Z on 2 December 2026, one at a time, after checking the portal code and the Catalyst documentation. It is a proposal for build, not an approved scope. Development and Stripe test mode only.

**Evidence labels.** Repo: found on main (commit 8b40fd1). Docs: Catalyst documentation. Decided: agreed with A2Z on 2 December. Proposal: our design. Inferred: a conclusion without direct evidence.

## 2. Decisions

| # | Item | Decision |
|---|---|---|
| D1 | REV-2 | Keep the emailed link for choosing a password. There is no password on page one. The email is branded and says clearly what to do next |
| D2 | REV-6 | The sign-up link carries a redirect back to the applicant's application. To confirm with a real sign-up email |
| D3 | REV-3 | Choosing Edit on a submitted, unpaid application returns it to Draft and cancels any open payment session. Submitting again recalculates the price |
| D4 | REV-4 | A just-saved application is read by its id and merged into the list, so it appears at once |
| D5 | REV-9 | My documents keeps the folder view. The structure is whatever is in WorkDrive. The portal improves its wording and hides draft placeholders |
| D6 | QA-12 | No new build. The portal already downloads the invoice PDF that Creator saves from Books. Retest with a real payment |
| D7 | R3-16 | Downloaded file names are WorkDrive names. They are renamed in WorkDrive to an agreed pattern. No portal change |

## 3. Application and account journey

### 3.1 Sign-up (REV-2, REV-6)

**Current behaviour (Repo).** The live sign-up page asks for first name, surname and email, calls the portal's register route, and says "Check your email for a link to finish setting up your account" (`CatalystAuthViews.jsx`). The password box on the other sign-up page is the offline preview and is not part of the live flow.

**What Catalyst allows (Docs).** The sign-up call takes name, email, platform type and a redirect URL, with no password. Every way of adding a user ends with an emailed link where the person sets their password. The email subject, body, design and sender can be customised through Email Templates. A redirect URL can be sent per sign-up. Whether a password can be supplied programmatically is not stated in the parts of the documentation read. About a third of it was not read.

**Changes (Proposal).**
1. Customise the Catalyst verification email: Guild wording, branding, and a plain instruction on what happens next.
2. Send a redirect URL with the register request so that, after setting a password, the applicant returns to their application. The portal already carries a return route on its sign-up links.
3. Page text states the two steps: details now, password from the email.
4. Tell the Guild that page one asks for name and email and the password is set from the email (Q5).

### 3.2 Editing after "Continue to payment" (REV-3)

**Current behaviour (Repo).** Submitting moves an application from Draft to Awaiting Payment. The server then refuses to open it for editing (`NOT_DRAFT`). Submitting again returns the saved summary and writes nothing (`accreditationDrafts.js`).

**Changes (Proposal).**
1. A new Edit action on an application at Awaiting Payment with Payment Status not paid. It sets `Application_Stage` back to Draft.
2. Any open Stripe Checkout session for that application is expired, so the old amount cannot be paid.
3. The wizard reopens with the saved answers. Submitting again recalculates the level and price (International accreditation is £350, so an edit that changes the country changes the amount).
4. A paid application cannot be edited this way. If payment completes while someone is editing, the edit is refused.

### 3.3 Saved applications slow to appear (REV-4)

**Current behaviour.** The list uses CRM search, which the tracker says can trail real writes by up to about 30 seconds.

**Changes (Proposal).**
1. When an application is saved or submitted, the browser remembers its id for the session.
2. The list request sends those ids. The server reads each record directly by id, checks `Applicant_Contact` is the signed-in Contact, and merges it with the search results, removing duplicates by id.
3. The merge applies for a short window (default five minutes, Q7) or until search returns the record.
4. Reading by id is assumed to be immediate. That is an inference to confirm (Q2).

## 4. Documents and invoices

### 4.1 My documents (REV-9)

**Current behaviour (Repo).** The portal shows the files in a WorkDrive folder whose link is stored on the member's CRM record, including subfolders up to eight levels deep, with downloads up to 20MB (`documents.js`, `DocumentsPanel.jsx`). With no folder linked it says "There is no documents folder linked yet". An empty folder says "Nothing has been uploaded here yet".

**Changes (Proposal).**
1. Clearer wording, for example "Your documents will appear here once the Guild has added them".
2. Each member, policy and school record that should show documents has its WorkDrive folder created and linked. Who creates it is open (Q4). CRM checked 2 December: `Workdrive_Link` is filled on only 48 of 154 Contacts, 34 of 176 Accounts, 76 of 166 membership Deals, 18 of 148 policies and 30 of 92 accreditations, so folder creation is a real build item.
3. Draft placeholders are not shown to members. The CRM policy-activation automation creates files marked "DRAFT - TEMPLATE AWAITING APPROVAL" in WorkDrive (Staff Workspace specification, INS-G09). How they are recognised, by file name or by folder, is to confirm (Q3).
4. The structure and names shown are WorkDrive's. No document types are hard-coded in the portal.

### 4.2 Invoices (QA-12)

The portal downloads the invoice PDF that Creator saves on the Invoice Record from Books (Repo, `schoolServices.js`, PR 153). The Creator closure pack of 30 November tests that the PDF is saved. Books builds the invoice, so the tax breakdown should come from Books (Inferred). No new build. Retest with a real payment: open the PDF and check it shows accreditation, membership and VAT. The territory specification changes what the lines show for Channel Islands, Gibraltar and International members.

### 4.3 Downloaded names (R3-16)

The names are WorkDrive file names, which the portal cannot change. The Guild and A2Z agree a naming pattern and rename in WorkDrive (Q6).

## 5. Tests

| # | Case | Expected |
|---|---|---|
| T1 | New sign-up | Branded email arrives and the link lets them set a password |
| T2 | Set a password from an application sign-up | They land back on their application, with answers intact |
| T3 | Edit a submitted, unpaid application | It returns to Draft, the old payment session cannot be paid, and the wizard reopens |
| T4 | Resubmit after changing the school's country | Price is recalculated |
| T5 | Edit a paid application | Refused |
| T6 | Pay in one tab while editing in another | Edit refused once paid |
| T7 | Save an application and open the list straight away | It appears at once |
| T8 | Another person's application id in the list request | Not returned |
| T9 | Member with no linked folder | New wording, no error |
| T10 | Member with nested folders | Structure matches WorkDrive |
| T11 | A draft placeholder file in a member's folder | Not shown |
| T12 | Real payment, then download the invoice | PDF shows the breakdown |

## 6. Build order

1. Resolve Q1 to Q4.
2. Email template and the sign-up redirect, then a real sign-up test.
3. Edit-to-Draft action and the payment session cancellation.
4. List merge by id.
5. My documents wording, folder links and draft hiding.
6. Retest invoices with a real payment, and agree file names.

## 7. Open questions

| # | Question | Owner | Default |
|---|---|---|---|
| Q1 | Does the register route pass a redirect URL, and can it carry the return route? | A2Z | Add it if not |
| Q2 | Is reading a record by id immediate in the Guild's CRM? | A2Z | Assume yes, confirm in test |
| Q3 | How are draft placeholder files recognised, and which folder do they go to? | A2Z | Hide by name |
| Q4 | Who creates and links WorkDrive folders for each record type? | A2Z, Guild | Automation on record creation |
| Q5 | Does the Guild accept a two-step sign-up (details, then a password from the email)? | Guild | Explain and confirm |
| Q6 | What file naming pattern do the Guild and A2Z want in WorkDrive? | Guild | To propose |
| Q7 | How long does a just-saved application stay merged into the list? | A2Z | Five minutes |

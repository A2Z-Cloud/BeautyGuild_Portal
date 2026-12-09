# Membership change payment: two gaps found in Round 3 testing (9 December 2026)

For Dani (Creator). Found by paying a real membership change in Development (Stripe test mode). Both are in how Creator handles a `membership_change` checkout. Nothing here was changed by the tester.

## What was tested

Test customer on a Full Member Non-Salon membership (Deal `1011174000006555038`). In the portal, Manage membership, Add a branch, ticked Guild of Holistic Therapists. Quote £14.96 (364 of 365 days). Paid by Stripe Checkout, session `cs_test_a0t4zfKG...`, metadata `type=membership_change`. Stripe shows it `complete` and `paid`, with no pending webhooks.

## What worked

| Check | Result |
|---|---|
| Stripe session | complete, paid, £14.96 |
| CRM extra | Branch, Guild of Holistic Therapists, quantity 1, £14.96, Active |
| Portal Invoices page | "Membership change, £14.96, Paid", with a download link |
| Books | an invoice exists: the Creator record holds a Books invoice id and the PDF `INV-000163.pdf` |

## Gap 1: the Creator invoice record is only partly filled in

Creator `All Invoice Records`, record **38**, Product Description "Membership change". Compare with record 37 (Membership, Annual) and 36, which are complete.

| Field | Record 38 | Records 36 and 37 |
|---|---|---|
| Books Invoice ID | filled | filled |
| Invoice PDF | `INV-000163.pdf` | filled |
| Invoice Status | Paid | Paid |
| Books Invoice Number | **blank** | `INV-000161`, `INV-000162` |
| Net Amount | **blank** | filled |
| VAT Amount | **blank** | filled |
| Invoice Date, Due Date | **blank** | filled |
| Books Invoice URL | **blank** | filled |
| Customer Name | **"mm"** | the customer's name |

Effect: the portal Invoices page shows the row as `#38` (the record number) instead of `INV-000163`, and has no totals or dates to show. The customer name looks like a stray value, not the Stripe or CRM name.

**Ask.** Find the write path for `membership_change` in Creator (it is probably separate from `process_membership_payment`) and make it fill the same fields as a membership invoice: Books invoice number, net, VAT, invoice and due dates, the secure payment URL, and the customer name from the CRM Contact. Then re-pay a branch change to check.

**Same gap on an insurance change.** The BG000168 MTA (REV-5, £95.65, Stripe session `cs_test_b0qrq9kt...`) was paid later the same day. Stripe delivered `checkout.session.completed` (no pending webhooks), REV-5 moved from Awaiting Payment to **Scheduled** (its effective date is 10 Dec 2026), and Creator wrote record **40**, "Insurance change (1 start date(s))", Paid, with a Books invoice id and `INV-000165.pdf`. It has the same blanks as record 38 (Books number, net, VAT, dates, URL) and a stray customer name ("johannes oghoro", not the policyholder Test Dec 7). So the fix is for the shared invoice-record write, not only `membership_change`.

## Gap 2: the membership's branch line did not change

After payment the portal's Branches and extras page reads "Branches on this membership: Guild of Beauty Therapists" while the table below it lists the Holistic extra as Active. The portal reads that line from the Deal's branch field(s).

**Ask.** Say whether Creator is meant to update the Deal's branch field when a branch is added by a membership change. If yes, add it to the `membership_change` path. If the extras row is the only record by design, tell us, and the portal line will be changed to read the extras instead.

## Retest (after the fix)

| # | Do this | Expect |
|---|---|---|
| MC-1 | Add a second branch by a membership change and pay | A complete invoice record: Books number, net, VAT, both dates, URL, the right customer name |
| MC-2 | Open the portal Invoices page | The row reads `INV-...`, not `#NN`, with the right amount |
| MC-3 | Open Branches and extras | The branch line and the extras table agree |
| MC-5 | Pay an insurance change (MTA) | Record has the same full set of fields, with the policyholder's name. On the effective date the revision moves from Scheduled to applied and the policy shows the new premium (not yet checked: REV-5 takes effect 10 Dec 2026) |
| MC-4 | Check Books | One invoice, the branch line at £14.96 (or the quoted amount) with VAT as the quote shows |

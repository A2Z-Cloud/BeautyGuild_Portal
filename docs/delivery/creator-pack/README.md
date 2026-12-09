# Beauty Guild Payments (Creator): the Creator pack

**Version 1.0, 3 December 2026.** One pack for the Creator developer. It replaces the three separate documents that overlapped (the 30 November closure pack, and the renewals build spec, scripts and test checklist drafted from `creator-renewals-brief.md`). Development and Stripe test mode only. Nothing here is installed, deployed or run.

| Part | File | What it is |
|---|---|---|
| 0 | [00-start-here.md](00-start-here.md) | Where we are, the rules, **the order of work**, and what is deliberately left out |
| 1 | [01-setup.md](01-setup.md) | Forms, fields, app variables, Stripe settings, schedules and custom APIs, once |
| 2 | [scripts/](scripts/) | The new functions, numbered in the order to create them |
| 3 | [02-patches.md](02-patches.md) | Every change to a **saved** function, one block per function, with the overlaps already combined |
| 4 | [03-renewals-spec.md](03-renewals-spec.md) | What each renewal change (CR1 to CR9) must do, the defaults for the open questions, the CRM endpoints and the Books steps |
| 5 | [04-tests.md](04-tests.md) | One test sheet: what is already installed, the closure changes, and renewals T1 to T10 with a test clock |
| 6 | [05-not-in-this-pack.md](05-not-in-this-pack.md) | What is not here, and the decision each item waits for |
| 7 | [06-round3-findings-and-patches.md](06-round3-findings-and-patches.md) | **9 December.** What a real test payment showed in Creator, the CRM and the portal, and five patches (P13 to P17) to the saved code, starting with a status guard that stops two handlers running |

**Reference documents** (not repeated here): [creator-payments-app.md](../creator-payments-app.md), [creator-renewals-brief.md](../creator-renewals-brief.md), [vouchers-creator-spec.md](../vouchers-creator-spec.md), [mta-r3-plan.md](../mta-r3-plan.md), `auto-renewals-spec.md` (PR 187), `territory-ipt-vat-spec.md` (PR 168) and `crm-configuration.md` (PR 177, field names), which are in open pull requests and not yet on `main`.

**Read 00 first.** It tells you the order, and why the new functions are created **before** the saved ones are patched.

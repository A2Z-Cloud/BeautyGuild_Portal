# Staff Workspace round 2

**Status:** v1.0, 8 December 2026. Proposal for review and build. Development CRM and Stripe test mode only.

What this folder holds, in reading order:

| File | What it is | For |
|---|---|---|
| [staff-workspace-round-2-spec.md](staff-workspace-round-2-spec.md) | The specification: decisions, what exists today, nine workstreams (W1 to W9), Helen's 24 rows, order of work, 25 tests, open questions | Everyone |
| [crm-construction-fields.md](crm-construction-fields.md) | The CRM modules and fields for construction types, referrals and extra premises | Meghana |
| [construction-materials.csv](construction-materials.csv) | The Hiscox wall and roof materials (22 and 23 rows) with their outcome, ready to import | Meghana |
| [sketches.html](sketches.html) | Static mockups of the agreed layout (option C), in the real Beauty Guild look, and of the improved journey and review screens | Karthik, Meghana, the Guild |
| [prototype.html](prototype.html) | A clickable prototype: tabs, steps, construction outcomes, quote recalculation, the locked payment link, the call recording reminders. Prices are illustrative | Everyone |

Open the two HTML files in a browser. They load the icon font from a public CDN, so they need an internet connection.

**How it connects to the rest**
- The portal side of this work is merged: PRs 214 to 224 (staff quote with construction materials, staff-mode rules, referral block, cleared-referral payment, payment return, and the staff versions of the contact, renewals, documents and sign-in help routes). All behind switches that are off by default.
- The widget lives on the Slate branch and is built in separate PRs that target that branch. Nothing here changes the live widget.
- Round 4 test cases and the handover are in [../handover-checklist.md](../handover-checklist.md) and [../uat-templates/](../uat-templates/).

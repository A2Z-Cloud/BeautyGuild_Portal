# CRM Staff Workspace: widget, deployment and the Staff API

10 December 2026. An overview for anyone picking this up (QA, Mohammad, Megna, Dani). It points to the detailed documents rather than repeating them. Sources checked: `docs/api-contracts/staff-api.md`, `docs/delivery/staff-api-handoff.md`, and on the Slate branch the widget's `SLATE-DEPLOYMENT.md`, `README.md`, `STAFF-API-ACTIONS-R2.md`, `staff_api_call.deluge` and `sync-portal-defs.sh`.

## 1. What it is

The **Staff Workspace** is a widget inside Zoho CRM (a Web Tab). Guild staff use it to look after members without leaving the CRM: find a member, see their register entry, listing, documents and renewals, raise quotes and payment links, add insurance changes and cancellations, apply vouchers, unpublish or retry a website push, and add notes. Every action is written to the CRM as an audit note.

It is **not** the member portal. The member portal is the React app in `apps/portal`. The widget is a separate, plain HTML, CSS and JavaScript app that re-uses the portal's rules (prices, validation, quotes) by calling the portal's server function.

## 2. The three pieces

```
Staff member in Zoho CRM
   |  (opens the Staff Workspace Web Tab)
   v
WIDGET (static app, hosted on Catalyst Slate)          source: Slate branch, widgets/crm/beauty-guild-staff-workspace/app
   |  ZOHO.CRM SDK: reads CRM records directly; for portal actions it calls
   v
CRM function  standalone.staff_api_call(action, body, params)    source: staff_api_call.deluge
   |  adds the logged-in staff user, signs the request with a secret held in the CRM
   v
PORTAL FUNCTION  beauty_guild_api  (Catalyst), routes under /staff/...      source: main, apps/portal/functions/beauty_guild_api/src/staff*.js
   |  checks the signature and the staff role, then does the work (pricing, Stripe links, CRM writes, website push)
   v
CRM, Stripe, Creator, WordPress ...
```

The widget runs in a browser and **cannot hold a secret**. That is why it never calls the portal directly. A CRM function holds the secret, signs each request, and the portal function proves the request came from that function.

## 3. The Staff API (how the widget is connected to the portal)

- **One CRM function, fixed actions.** `staff_api_call(action, body, params)` maps each action name to one method and one route (46 actions after Round 2). An action not in the list cannot be called. Query values are type checked, and `:name` placeholders in a route are filled from `params`.
- **Signed request.** Four headers: `X-Staff-User` (the logged-in CRM user id), `X-Staff-Time`, `X-Staff-Nonce` and `X-Staff-Signature` (HMAC-SHA256 over method, path, body hash, time, nonce and user). Time comes from the portal's own clock (`/staff/time`), because the Deluge clock can be hours out. Full detail and test vectors: `docs/api-contracts/staff-api.md`.
- **What the portal checks, in order:** the switch is on, the signature, the time window, the nonce (no replay), then that the CRM user holds an allowed profile or role. Every call is audited.
- **Settings on the portal function:** `PORTAL_STAFF_API_ENABLED` (default off: the routes do not exist), `STAFF_API_SECRET` (and `_PREVIOUS` for rotation), `PORTAL_STAFF_API_ROLES` (empty allows nobody), `PORTAL_STAFF_API_WINDOW_SECONDS`. Set through `deploy-functions.sh` and `feature-flags.env`, never committed. Use a different secret per environment.
- **CRM side settings:** the CRM variables `staff_api_base_url` and `staff_api_secret` (the secret value matches `STAFF_API_SECRET`).
- **Routes by area:** `/staff/me`, `/staff/quote`, `/staff/payment-link`, `/staff/payment-status`, `/staff/cancellation`, `/staff/insurance-change/revision`, `/staff/membership-options`, `/staff/cover`, `/staff/vouchers`, `/staff/renewals`, `/staff/documents`, `/staff/account`, `/staff/contact/...`, `/staff/register/...` (listing, enhanced, unpublish, republish, retry-sync), `/staff/schools/...`, `/staff/tabs` and the address lookups.
- **Shared rules, not copies.** The widget carries a copy of the portal's definitions in `app/portal-defs/`, refreshed with `sync-portal-defs.sh` from a checkout of `main`, so the widget and portal validate the same way.
- **Website push uses the same pattern.** The CRM calls `/sync/website` signed in the same way, but with its own secret (`WEBSITE_SYNC_SECRET`), so one leaked secret does not open the other route. See `crm-register-pack/` (PR 293).

## 4. How the widget is deployed (Catalyst Slate, from a branch)

The widget is **not on `main`**. Its source lives on one long-running branch: **`feature/beauty-guild-staff-workspace-slate`**.

| Slate setting | Value |
|---|---|
| Repository | `A2Z-Cloud/BeautyGuild_Portal` |
| Branch | `feature/beauty-guild-staff-workspace-slate` |
| Framework | Static (plain HTML, CSS, JavaScript) |
| Root path | `widgets/crm/beauty-guild-staff-workspace/app` (**not** `apps/portal`) |
| Install and build | None |
| Auto Deploy | On for that branch |

**To release a widget change:**
1. Branch from the Slate branch (not from `main`), make the change under `widgets/crm/beauty-guild-staff-workspace/`.
2. Open the PR **into the Slate branch**. Merging it (or pushing to the branch) triggers Slate Auto Deploy.
3. Wait for the Slate deployment, then check the widget inside CRM with a hard refresh (browser and CDN caching can serve old assets).
4. In CRM the widget is a Web Tab (Setup, Developer Hub, Widgets) pointing at the Slate HTTPS root URL.

Things that catch people out:
- **Wrong base branch.** A PR opened against `main` deploys nothing. This happened once (PR 274 then PR 275). Check the base branch before merging.
- **Stray files.** Do not `git add -A` in a checkout that holds local config such as `.catalystrc`.
- **`index.html` and `widget.html`** are both kept; `index.html` is the Slate entry. Keep them in step.
- **A new action needs both sides.** The route on the portal (main, deployed with `deploy-functions.sh` from a clean worktree of `origin/main`, then check `/health` for the live commit) **and** the action in the CRM function `staff_api_call`, and then the widget code. If one is missing the action fails.
- **Do not deploy the portal function from the shared working folder.** Use a clean worktree of `origin/main`.

## 5. Where to look

| Need | Document |
|---|---|
| Every route, errors, rotation, test vectors | `docs/api-contracts/staff-api.md` |
| Wiring the CRM function, the Deluge signing code | `docs/delivery/staff-api-handoff.md` |
| Slate settings in full | Slate branch: `widgets/crm/beauty-guild-staff-workspace/SLATE-DEPLOYMENT.md` |
| The 46 actions and what changed in Round 2 | Slate branch: `STAFF-API-ACTIONS-R2.md`, `staff_api_call.deluge` |
| Staff voucher and MTA routes | `docs/api-contracts/vouchers-staff-route-spec.md`, Slate branch: `STAFF-MTA-VOUCHER-IMPLEMENTATION.md` |
| Customer UAT journeys for the widget | Slate branch: `CUSTOMER-UAT-JOURNEYS-2026-11-06.md` |

## 6. Not checked here

This overview was written from the repository documents and the code, not by opening the live CRM Setup pages (they are permission-denied for the working login). The exact CRM function name in Setup, the Web Tab name and the current role list should be confirmed by the CRM administrator before anyone relies on them.

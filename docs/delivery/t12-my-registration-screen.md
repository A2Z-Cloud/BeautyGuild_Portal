# T12 My registration screen

This PR adds a switched-off My registration page on the activation contract branch. `VITE_PORTAL_REGISTER=true` exposes the page and the account link only after the backend `PORTAL_REGISTER_ENABLED` read is verified. `VITE_PORTAL_REGISTER_WRITES=true` exposes activation only after the backend write switch, Register CRM module and unique Contact rule are verified. Without an entry, the page explains the current membership and active Guild insurance prerequisites. An existing staff-unpublished entry stays unpublished.

Photo, branches, the publish toggle and other edits wait for the confirmed CRM fields and website publication contract. The Dashboard Register tile and stage 2/5 subgroups wait for T9 and the CRM stage function; this page does not infer eligibility from a Dashboard stage. The screen does not expose a fake business listing or Checkout price.

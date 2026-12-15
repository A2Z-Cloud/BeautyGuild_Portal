#!/usr/bin/env bash
# Build the portal client in LIVE mode and deploy it to the Catalyst Development web client hosting.
#
# Why a script: the client reads its settings at build time. A build without these VITE_ flags is a demo build
# ("Catalyst Authentication is not connected", "Prices and payment are not available yet"), and deploying one takes sign-in
# and prices away from every tester. So the flags live here, and the script refuses to deploy a build that is not live.
# None of these are secrets: no Zoho, Stripe, Catalyst or OAuth secret may ever be put in a VITE_ variable.
#
# Usage: scripts/deploy-client.sh               build, check, deploy
#        scripts/deploy-client.sh --build-only  build and check, do not deploy
set -euo pipefail

cd "$(dirname "$0")/.."

export VITE_PUBLIC_BASE=/app/
export VITE_DATA_MODE=api
export VITE_API_BASE_URL=/server/beauty_guild_api
export VITE_ENABLED_LEGACY_APIS=courses,address
export VITE_CATALYST_AUTH=true
export VITE_PORTAL_RECORDS=true
export VITE_PORTAL_DOCUMENTS=true
# The member's own contact preferences and phone and address on the Account page. Keep in step with the function's PORTAL_PROFILE_ENABLED.
export VITE_PORTAL_PROFILE="${VITE_PORTAL_PROFILE:-true}"
export VITE_PORTAL_SCHOOL_SERVICES=true
export VITE_PORTAL_SCHOOL_WRITES=true
# Add a venue to a verified school, saved as a draft and paid for later (docs/delivery/uat-round1-fixes-spec.md, section H). The venue payment is
# under QA with Creator, which sets the venue to Paid. VITE_PORTAL_ADD_VENUE=false scripts/deploy-client.sh switches it off.
export VITE_PORTAL_ADD_VENUE="${VITE_PORTAL_ADD_VENUE:-true}"
# The Other course box on the accreditation Courses step. The function's ACC_OTHER_COURSE_FIELD (Other_Course) names the CRM field that holds it:
# keep the two in step. VITE_PORTAL_OTHER_COURSE=false scripts/deploy-client.sh switches it off.
export VITE_PORTAL_OTHER_COURSE="${VITE_PORTAL_OTHER_COURSE:-true}"
export VITE_PORTAL_SCHOOL_MEDIA=true
export VITE_PORTAL_BILLING=true
export VITE_PORTAL_CRM_DRAFTS=true
export VITE_PORTAL_CRM_ACCREDITATION=true
export VITE_PORTAL_PUBLIC_QUOTES=true
export VITE_PUBLIC_SCHOOL_VERIFICATION=true
# Insurance changes (MTA R3-4) on the Development client. The server switches (PORTAL_INSURANCE_CHANGES_*) are separate, and a change
# only saves or takes payment when those are on too. Membership changes (VITE_PORTAL_MEMBERSHIP_CHANGES) are on from 9 December, in step with the function's PORTAL_MEMBERSHIP_CHANGES_ENABLED.
# VITE_PORTAL_MEMBERSHIP_CHANGES=false scripts/deploy-client.sh switches them off.
export VITE_PORTAL_INSURANCE_CHANGES=true
export VITE_PORTAL_MEMBERSHIP_CHANGES="${VITE_PORTAL_MEMBERSHIP_CHANGES:-true}"
# Switched on in Development on 9 December: the class size field on the school edit page (the function's SCHOOL_CLASS_SIZE_FIELD is set), and the
# sign-up email returning the customer to their application. Each can be switched off with VITE_PORTAL_<name>=false scripts/deploy-client.sh.
export VITE_PORTAL_CLASS_SIZE="${VITE_PORTAL_CLASS_SIZE:-true}"
export VITE_PORTAL_SIGNUP_REDIRECT="${VITE_PORTAL_SIGNUP_REDIRECT:-true}"
# Associate to Full upgrade with the unused fee credited. On by default (3 November). Build with VITE_PORTAL_MEMBERSHIP_UPGRADE=false scripts/deploy-client.sh to switch it off, and keep it
# in step with the function's PORTAL_MEMBERSHIP_UPGRADE_ENABLED (a client with it on and a function with it off just shows the full price).
export VITE_PORTAL_MEMBERSHIP_UPGRADE="${VITE_PORTAL_MEMBERSHIP_UPGRADE:-true}"
# One Membership and Insurance card, and the standalone insurance pages redirect into the membership journey. On by default (3 November). Build with
# VITE_PORTAL_COMBINED_FLOW=false scripts/deploy-client.sh to switch it off, and keep it in step with the function's PORTAL_COMBINED_FLOW_ENABLED.
export VITE_PORTAL_COMBINED_FLOW="${VITE_PORTAL_COMBINED_FLOW:-true}"

# The plain "Payment received" page a customer lands on after paying a link a staff member sent (PR 219). Keep in step with the function's
# PORTAL_STAFF_PAYMENT_RETURN_ENABLED. On by default (7 December). VITE_PORTAL_STAFF_PAYMENT_RETURN=false scripts/deploy-client.sh switches it off.
export VITE_PORTAL_STAFF_PAYMENT_RETURN="${VITE_PORTAL_STAFF_PAYMENT_RETURN:-true}"

# Switched on in Development on 8 December, in step with the function's PORTAL_<name>_ENABLED settings (dashboard stages, edit submitted, auto-renew, renewal account,
# register, business listings, venue map pin and public contact, saved by ID). Each can be switched off with VITE_PORTAL_<name>=false scripts/deploy-client.sh.
export VITE_PORTAL_DASHBOARD_STAGES="${VITE_PORTAL_DASHBOARD_STAGES:-true}"
export VITE_PORTAL_EDIT_SUBMITTED="${VITE_PORTAL_EDIT_SUBMITTED:-true}"
export VITE_PORTAL_AUTO_RENEW="${VITE_PORTAL_AUTO_RENEW:-true}"
export VITE_PORTAL_RENEWAL_ACCOUNT="${VITE_PORTAL_RENEWAL_ACCOUNT:-true}"
export VITE_PORTAL_REGISTER="${VITE_PORTAL_REGISTER:-true}"
export VITE_PORTAL_REGISTER_WRITES="${VITE_PORTAL_REGISTER_WRITES:-true}"
export VITE_PORTAL_BUSINESS_LISTINGS="${VITE_PORTAL_BUSINESS_LISTINGS:-true}"
export VITE_PORTAL_BUSINESS_LISTING_WRITES="${VITE_PORTAL_BUSINESS_LISTING_WRITES:-true}"
# Register photo / business logo and gallery uploads (website-sync-portal-spec.md section 3.1), in step with the
# function's websiteSyncEnabled switch - the backend route answers a safe 503 on its own if that is off, so this is
# safe to default on. VITE_PORTAL_WEBSITE_MEDIA=false scripts/deploy-client.sh switches it off.
export VITE_PORTAL_WEBSITE_MEDIA="${VITE_PORTAL_WEBSITE_MEDIA:-true}"
export VITE_PORTAL_VENUE_MAP_PIN="${VITE_PORTAL_VENUE_MAP_PIN:-true}"
export VITE_PORTAL_VENUE_PUBLIC_CONTACT="${VITE_PORTAL_VENUE_PUBLIC_CONTACT:-true}"
export VITE_PORTAL_SAVED_BY_ID="${VITE_PORTAL_SAVED_BY_ID:-true}"

# vite build (not npm run build) so the flags above are exactly what is compiled; public/client-package.json is copied into dist/ by the build.
npx vite build

# Refuse to ship a demo build: the compiled bundle must carry the live data mode.
if ! grep -q 'DATA_MODE:"api"' dist/assets/*.js; then
  echo "Refusing to deploy: dist/ is not a live build (VITE_DATA_MODE=api is not compiled in)." >&2
  exit 1
fi
[ -f dist/client-package.json ] || { echo "Refusing to deploy: dist/client-package.json is missing." >&2; exit 1; }

if [ "${1:-}" = "--build-only" ]; then
  echo "Built a live client in dist/. Not deployed (--build-only)."
  exit 0
fi

catalyst deploy --only client

echo "Deployed. Check the live portal before telling anyone: the sign-in page should embed the Catalyst form"
echo "(an iframe to /accounts/p/.../signin) and no 'opening soon' or 'not connected' messages should show."

#!/usr/bin/env bash
# Refresh app/portal-defs/ from a checkout of main with the portal's own script, then apply the one widget-side difference:
# the portal calls the shared validation file logic.mjs, but this app must not serve .mjs files (the Slate static host and the
# CRM Web Tab need a JavaScript content type, and tests/uat-readiness.test.cjs forbids .mjs), so it is renamed to logic.js
# and its one import is rewritten. Usage: sync-portal-defs.sh <path-to-main-checkout>
set -euo pipefail
main="${1:?path to a checkout of main}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app="$here/app"
bash "$main/apps/portal/scripts/sync-widget-defs.sh" "$app"
mv "$app/portal-defs/logic.mjs" "$app/portal-defs/logic.js"
sed -i.bak "s#'./logic.mjs'#'./logic.js'#" "$app/portal-defs/accreditationInputs.js" && rm "$app/portal-defs/accreditationInputs.js.bak"
echo "portal-defs refreshed (logic.mjs renamed to logic.js). The portal's --check will report logic.mjs as renamed; that is expected."

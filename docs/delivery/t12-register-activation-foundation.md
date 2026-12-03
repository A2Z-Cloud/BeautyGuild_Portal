# T12 Professional Register activation foundation

This PR supplies an authenticated eligibility read and a separately gated activation write. It checks the signed-in Contact's current Member Profile and paid, active, in-date Guild insurance. A quote, an expired membership or another Contact's records cannot activate an entry. Repeated activation returns the existing entry and never clears a staff unpublish override.

Both `PORTAL_RECORDS_ENABLED` and `PORTAL_REGISTER_ENABLED` are required to read. Activation also needs `PORTAL_REGISTER_WRITES_ENABLED` and an explicit `PORTAL_REGISTER_MODULE` mapping. All are off or empty by default. `Register_Entries` and its fields are proposals in PR #170; no live CRM module is assumed. Use the fake CRM tests until Development CRM fields, module permissions and a unique Contact constraint are verified. CRM automation owns derived registration status and expiry, and must unpublish a lapsed member.

Open decisions: whether insurance ending after activation affects publication; migration of existing register entries; the Directory Specification; website publication contract. No website write, treatment ID, team consent, enhanced listing price or Checkout call is introduced here.
